/**
 * One-off migration: move legacy "system-inbox" rows out of Postgres
 * `categories` into MongoDB `contact_messages`.
 *
 * Background: before the Contact inbox had its own table, inbound emails were
 * stuffed into `categories` with a `system-inbox-*` slug. This script copies
 * them into MongoDB so Postgres can stay clean.
 *
 * Usage:
 *   node scripts/migrate-inbox-to-mongo.mjs            # copy only
 *   node scripts/migrate-inbox-to-mongo.mjs --dry-run  # report, write nothing
 *   node scripts/migrate-inbox-to-mongo.mjs --delete-source
 *                                                      # copy, then remove the
 *                                                      # legacy category rows
 *
 * Safe to re-run: rows are upserted by legacy id, so duplicates never appear.
 */
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';

const args = new Set(process.argv.slice(2));
const DRY_RUN = args.has('--dry-run');
const DELETE_SOURCE = args.has('--delete-source');

function loadEnv() {
  const env = {};
  for (const file of ['.env.local', '.env']) {
    const full = path.join(process.cwd(), file);
    if (!fs.existsSync(full)) continue;
    for (const line of fs.readFileSync(full, 'utf8').split(/\r?\n/)) {
      if (!line || line.trim().startsWith('#')) continue;
      const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$/);
      if (!match) continue;
      const key = match[1];
      let value = match[2].trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (env[key] === undefined) env[key] = value;
    }
  }
  return env;
}

const env = loadEnv();
const MONGODB_URI = env.MONGODB_URI;
const SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY =
  env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

function fail(message) {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

if (!SUPABASE_URL || !SUPABASE_KEY) fail('Supabase URL / key missing in .env.local');

function parseDetails(row) {
  let details = {};
  if (row.custom_code) {
    try {
      details = JSON.parse(row.custom_code) || {};
    } catch {
      details = {};
    }
  }
  return {
    name: String(details.name || row.name || 'Anonymous').slice(0, 120),
    email: String(details.email || '').toLowerCase().slice(0, 254),
    phone: String(details.phone || '').slice(0, 40),
    subject: String(details.subject || row.description || '(No Subject)').slice(0, 200),
    message: String(details.message || '').slice(0, 20000),
    status: ['unread', 'read', 'replied', 'archived'].includes(details.status)
      ? details.status
      : 'unread',
    createdAt: row.created_at ? new Date(row.created_at) : new Date(),
  };
}

async function fetchLegacyRows() {
  const base =
    `${SUPABASE_URL}/rest/v1/categories` +
    '?select=%COLUMNS%' +
    '&slug=like.system-inbox-*' +
    '&order=created_at.asc' +
    '&limit=1000';

  const headers = {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
  };

  // `custom_code` only exists on some deployments; retry without it.
  const attempts = [
    'id,name,slug,description,custom_code,created_at',
    'id,name,slug,description,created_at',
  ];

  let lastError = '';
  for (const columns of attempts) {
    const res = await fetch(base.replace('%COLUMNS%', columns), { headers });
    if (res.ok) {
      const rows = await res.json();
      return Array.isArray(rows) ? rows : [];
    }
    lastError = await res.text().catch(() => '');
    // 42703 = undefined_column → try the narrower column list.
    if (!lastError.includes('42703')) break;
  }

  fail(`Supabase read failed: ${lastError.slice(0, 300)}`);
}

async function deleteLegacyRows(ids) {
  if (!ids.length) return 0;
  const url = `${SUPABASE_URL}/rest/v1/categories?id=in.(${ids.join(',')})`;
  const res = await fetch(url, {
    method: 'DELETE',
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      Prefer: 'return=minimal',
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    console.warn(`⚠ Could not delete legacy rows (HTTP ${res.status}): ${text.slice(0, 200)}`);
    return 0;
  }
  return ids.length;
}

async function main() {
  console.log('\n── Legacy inbox → MongoDB ──────────────────────────────');
  console.log(`mode: ${DRY_RUN ? 'DRY RUN (no writes)' : DELETE_SOURCE ? 'COPY + DELETE SOURCE' : 'COPY ONLY'}`);

  const rows = await fetchLegacyRows();
  console.log(`legacy rows found: ${rows.length}`);

  if (!rows.length) {
    console.log('✔ Nothing to migrate. Postgres inbox is already clean.\n');
    return;
  }

  const docs = rows.map((row) => {
    const parsed = parseDetails(row);
    return {
      schemaVersion: 1,
      source: 'legacy_system_inbox',
      name: parsed.name,
      email: parsed.email,
      phone: parsed.phone,
      subject: parsed.subject,
      message: parsed.message,
      status: parsed.status,
      meta: { legacyCategoryId: String(row.id) },
      createdAt: parsed.createdAt,
      updatedAt: new Date(),
    };
  });

  if (DRY_RUN) {
    console.log('\nWould insert:');
    docs.slice(0, 10).forEach((doc) => {
      console.log(`  • ${doc.createdAt.toISOString()}  ${doc.name} <${doc.email}>  ${doc.subject}`);
    });
    if (docs.length > 10) console.log(`  … and ${docs.length - 10} more`);
    console.log('\n(dry run — nothing written)\n');
    return;
  }

  if (!MONGODB_URI) fail('MONGODB_URI missing in .env.local');

  await mongoose.connect(MONGODB_URI, {
    family: 4,
    serverSelectionTimeoutMS: 15000,
  });

  const collection = mongoose.connection.collection('contact_messages');

  const operations = docs.map((doc) => ({
    updateOne: {
      filter: { 'meta.legacyCategoryId': doc.meta.legacyCategoryId },
      update: { $set: doc },
      upsert: true,
    },
  }));

  const result = await collection.bulkWrite(operations, { ordered: false });
  console.log(
    `✔ written: ${result.upsertedCount} new, ${result.modifiedCount} updated, ${result.matchedCount} matched`
  );

  if (DELETE_SOURCE) {
    const removed = await deleteLegacyRows(rows.map((row) => row.id));
    console.log(`✔ removed ${removed}/${rows.length} legacy rows from Postgres "categories"`);
  } else {
    console.log('ℹ Legacy rows left in Postgres. Re-run with --delete-source to remove them.');
  }

  await mongoose.disconnect();
  console.log('');
}

main().catch(async (error) => {
  console.error('\n✖ Migration failed:', error?.message || error);
  try {
    await mongoose.disconnect();
  } catch {}
  process.exit(1);
});
