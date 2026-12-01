/**
 * Reports which tables actually exist in the live Supabase project, with row
 * counts, and compares them against the nightly backup list.
 *
 * Why: `lib/backup-tables.js` used to be written from `schema.sql`, which
 * described tables that were never applied to production. The backup engine
 * tolerated the misses but flagged them as failures on every run.
 *
 * Usage:
 *   node scripts/audit-live-tables.mjs            # human readable
 *   node scripts/audit-live-tables.mjs --json     # machine readable
 *
 * Read-only: it issues GET requests only.
 */
import fs from 'node:fs';
import path from 'node:path';

const JSON_OUT = process.argv.slice(2).includes('--json');

function loadEnv() {
  const env = {};
  for (const file of ['.env.local', '.env']) {
    const full = path.join(process.cwd(), file);
    if (!fs.existsSync(full)) continue;
    for (const line of fs.readFileSync(full, 'utf8').split(/\r?\n/)) {
      if (!line || line.trim().startsWith('#')) continue;
      const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$/);
      if (!match) continue;
      let value = match[2].trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (env[match[1]] === undefined) env[match[1]] = value;
    }
  }
  return env;
}

const env = loadEnv();
const BASE = env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!BASE || !KEY) {
  console.error('✖ NEXT_PUBLIC_SUPABASE_URL / service role key missing in .env.local');
  process.exit(1);
}

const HEADERS = { apikey: KEY, Authorization: `Bearer ${KEY}` };

/** The REST root returns an OpenAPI document listing every exposed table. */
async function getSchema() {
  const res = await fetch(`${BASE}/rest/v1/`, { headers: HEADERS });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`REST root failed (HTTP ${res.status}): ${detail.slice(0, 200)}`);
  }
  const spec = await res.json();
  return spec.definitions || spec.components?.schemas || {};
}

async function countRows(table) {
  const res = await fetch(`${BASE}/rest/v1/${table}?select=*&limit=1`, {
    headers: { ...HEADERS, Prefer: 'count=exact' },
  });
  if (!res.ok) return null;
  const range = res.headers.get('content-range') || '';
  const value = Number(range.split('/')[1]);
  return Number.isFinite(value) ? value : null;
}

/**
 * The backup engine pages with `.order(pk)`, which fails hard if the column is
 * missing. Probe it the same way so a bad `pk` is caught here, not at 21:00.
 */
async function checkOrder(table, pk) {
  const res = await fetch(
    `${BASE}/rest/v1/${table}?select=*&order=${encodeURIComponent(pk)}.asc&limit=1`,
    { headers: HEADERS }
  );
  if (res.ok) return { ok: true };
  const detail = await res.text().catch(() => '');
  return { ok: false, error: detail.slice(0, 160) };
}

/** Load the declared lists exactly as the app sees them. */
async function loadBackupConfig() {
  const url = new URL('../lib/backup-tables.js', import.meta.url).href;
  const mod = await import(url);
  return {
    backedUp: (mod.BACKUP_TABLES || []).map((t) => ({ name: t.name, pk: t.pk || 'id' })),
    skipped: (mod.BACKUP_SKIPPED_TABLES || []).map((t) => t.name),
  };
}

async function main() {
  const schema = await getSchema();
  const live = Object.keys(schema).sort();
  const hasColumn = (table, column) =>
    Boolean(schema[table]?.properties && column in schema[table].properties);

  const { backedUp, skipped } = await loadBackupConfig();
  const backedUpNames = backedUp.map((t) => t.name);
  const declared = [...backedUpNames, ...skipped];

  const missing = backedUpNames.filter((name) => !live.includes(name));
  const unbacked = live.filter((name) => !declared.includes(name));
  const noPk = backedUp.filter(
    (t) => live.includes(t.name) && !hasColumn(t.name, t.pk)
  );

  const counts = {};
  for (const table of live) {
    // Sequential on purpose: keeps the request rate gentle on the free tier.
    counts[table] = await countRows(table);
  }

  const orderFailures = [];
  for (const { name, pk } of backedUp) {
    if (!live.includes(name)) continue;
    const result = await checkOrder(name, pk);
    if (!result.ok) orderFailures.push({ table: name, pk, error: result.error });
  }

  if (JSON_OUT) {
    console.log(
      JSON.stringify(
        { live, backedUp, skipped, missing, unbacked, noPk, orderFailures, counts },
        null,
        2
      )
    );
    return;
  }

  console.log('\n── Live Supabase tables ───────────────────────────────');
  for (const table of live) {
    const rows = counts[table];
    const tag = backedUpNames.includes(table)
      ? 'backup'
      : skipped.includes(table)
        ? 'skip  '
        : '??????';
    console.log(
      `  ${tag}  ${table.padEnd(24)} ${rows === null ? '?' : rows} rows`
    );
  }

  console.log('\n── Comparison ─────────────────────────────────────────');
  console.log(`  backed up: ${backedUpNames.length}   intentionally skipped: ${skipped.length}`);

  if (missing.length) {
    console.log('\n  ✖ declared for backup but missing from the database:');
    missing.forEach((name) => console.log(`      - ${name}`));
  } else {
    console.log('\n  ✔ every declared backup table exists');
  }

  if (unbacked.length) {
    console.log('\n  ⚠ live tables in neither list (decide: back up or skip):');
    unbacked.forEach((name) => console.log(`      + ${name}`));
  } else {
    console.log('\n  ✔ every live table is accounted for');
  }

  if (noPk.length) {
    console.log('\n  ✖ declared primary key does not exist (paging would fail):');
    noPk.forEach((t) => console.log(`      - ${t.name}.${t.pk}`));
  }

  if (orderFailures.length) {
    console.log('\n  ✖ ordering by the declared pk fails (backup would error):');
    orderFailures.forEach((f) =>
      console.log(`      - ${f.table}.${f.pk}  →  ${f.error}`)
    );
  } else {
    console.log('\n  ✔ every backup table can be paged by its declared pk');
  }

  console.log('');
}

main().catch((error) => {
  console.error('\n✖ Audit failed:', error?.message || error);
  process.exit(1);
});
