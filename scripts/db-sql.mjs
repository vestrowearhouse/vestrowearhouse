#!/usr/bin/env node
/**
 * Run arbitrary SQL against the Supabase Postgres database.
 *
 * Uses the Supabase Management API (needs a Personal Access Token), because the
 * anon / service_role keys can only do CRUD over PostgREST — they cannot run DDL.
 *
 * Setup (one time):
 *   1. Open https://supabase.com/dashboard/account/tokens
 *   2. "Generate new token" -> copy the sbp_... value
 *   3. Add this line to .env.local (never commit it):
 *        SUPABASE_ACCESS_TOKEN=sbp_xxxxxxxxxxxxxxxx
 *
 * Usage:
 *   node scripts/db-sql.mjs "select count(*) from products;"
 *   node scripts/db-sql.mjs --file database/migrations/2026_01_brands.sql
 *   node scripts/db-sql.mjs --file some.sql --yes      (needed for DROP/TRUNCATE)
 */

import fs from 'fs';
import path from 'path';

// ── Load .env.local without extra dependencies ──────────────────────────────
function loadEnv(file = '.env.local') {
  const full = path.join(process.cwd(), file);
  if (!fs.existsSync(full)) return;
  for (const line of fs.readFileSync(full, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$/);
    if (m && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
}
loadEnv();

const TOKEN = process.env.SUPABASE_ACCESS_TOKEN;
const RAW_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || '';

function projectRef() {
  try {
    return new URL(RAW_URL).hostname.split('.')[0];
  } catch {
    return '';
  }
}

const REF = process.env.SUPABASE_PROJECT_REF || projectRef();

// ── Arguments ───────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
let sql = '';
let confirmed = false;

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--file') {
    sql = fs.readFileSync(path.join(process.cwd(), args[++i] || ''), 'utf8');
  } else if (args[i] === '--yes' || args[i] === '-y') {
    confirmed = true;
  } else {
    sql += (sql ? ' ' : '') + args[i];
  }
}

if (!TOKEN) {
  console.error('✗ SUPABASE_ACCESS_TOKEN missing. Add it to .env.local');
  console.error('  Get one at https://supabase.com/dashboard/account/tokens');
  process.exit(1);
}
if (!REF) {
  console.error('✗ Could not detect project ref from NEXT_PUBLIC_SUPABASE_URL.');
  console.error('  Set SUPABASE_PROJECT_REF in .env.local instead.');
  process.exit(1);
}
if (!sql.trim()) {
  console.error('✗ No SQL given. Pass it as an argument or with --file.');
  process.exit(1);
}

// ── Guard destructive statements ────────────────────────────────────────────
const destructive = /\b(drop\s+table|drop\s+column|drop\s+schema|truncate|delete\s+from)\b/i.test(sql);
if (destructive && !confirmed) {
  console.error('✗ This SQL drops/truncates data. Re-run with --yes if you are sure.');
  process.exit(1);
}

// ── Execute ─────────────────────────────────────────────────────────────────
const started = Date.now();
const res = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${TOKEN}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ query: sql }),
});

const text = await res.text();
let body;
try {
  body = JSON.parse(text);
} catch {
  body = text;
}

if (!res.ok) {
  console.error(`✗ SQL failed (${res.status})`);
  console.error(typeof body === 'string' ? body : body?.message || JSON.stringify(body, null, 2));
  process.exit(1);
}

const ms = Date.now() - started;
if (Array.isArray(body)) {
  console.log(`✓ OK — ${body.length} row(s) in ${ms}ms`);
  if (body.length) console.table(body.slice(0, 50));
  if (body.length > 50) console.log(`(${body.length - 50} more rows not shown)`);
} else {
  console.log(`✓ OK in ${ms}ms`, body ? JSON.stringify(body) : '');
}
