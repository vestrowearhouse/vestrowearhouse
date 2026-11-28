/**
 * Ensures all indexes exist on MongoDB `activity_logs` collection
 * and imports any pre-existing Supabase `activity_logs` records (once).
 */
const mongoose = require('mongoose');
require('dotenv').config({ path: '.env.local' });

async function setupMongoActivityLogs() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI is missing in .env.local');
    process.exit(1);
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  const col = mongoose.connection.db.collection('activity_logs');

  // Create indexes matching lib/models.js ActivityLogSchema
  const indexSpecs = [
    { key: { createdAt: -1 }, name: 'idx_createdAt_desc' },
    { key: { category: 1, createdAt: -1 }, name: 'idx_category_createdAt' },
    { key: { action: 1, createdAt: -1 }, name: 'idx_action_createdAt' },
    { key: { severity: 1, createdAt: -1 }, name: 'idx_severity_createdAt' },
    { key: { status: 1, createdAt: -1 }, name: 'idx_status_createdAt' },
    { key: { actor_id: 1, createdAt: -1 }, name: 'idx_actor_id_createdAt' },
    { key: { actor_name: 1, createdAt: -1 }, name: 'idx_actor_name_createdAt' },
    { key: { ip_address: 1, createdAt: -1 }, name: 'idx_ip_address_createdAt' },
    { key: { target_id: 1, createdAt: -1 }, name: 'idx_target_id_createdAt' },
    { key: { request_id: 1 }, name: 'idx_request_id' },
  ];

  for (const spec of indexSpecs) {
    await col.createIndex(spec.key, { name: spec.name, background: true });
  }

  // Migrate any existing rows from Supabase public.activity_logs (idempotent via legacy_supabase_id)
  let migrated = 0;
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const { createClient } = require('@supabase/supabase-js');
    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const { data: sbRows, error: sbErr } = await sb.from('activity_logs').select('*').order('created_at', { ascending: true }).limit(500);
    if (!sbErr && Array.isArray(sbRows) && sbRows.length > 0) {
      for (const row of sbRows) {
        const exists = await col.findOne({ 'details.legacy_supabase_id': String(row.id) });
        if (exists) continue;
        const d = row.details || {};
        await col.insertOne({
          actor_id: row.actor_id || d.actor_id || null,
          actor_name: row.actor_name || d.actor_name || d.actor || 'System',
          actor_role: row.actor_role || d.actor_role || 'system',
          action: (row.action || d.action || row.action_type || 'SYSTEM_ACTION').toUpperCase(),
          category: (row.category || d.category || row.table_name || 'system').toLowerCase(),
          severity: row.severity || d.severity || 'info',
          status: row.status || d.status || 'success',
          description: row.description || d.description || `${row.action_type} on ${row.table_name}`,
          target_type: row.target_type || d.target_type || row.table_name || 'system',
          target_id: row.target_id || d.target_id || row.record_id || null,
          before_data: row.before_data || d.before_data || null,
          after_data: row.after_data || d.after_data || null,
          ip_address: row.ip_address || d.ip_address || d.ip || 'unknown',
          user_agent: row.user_agent || d.user_agent || 'unknown',
          request_id: row.request_id || d.request_id || null,
          details: { ...d, legacy_supabase_id: String(row.id) },
          createdAt: row.created_at ? new Date(row.created_at) : new Date(),
          updatedAt: row.created_at ? new Date(row.created_at) : new Date(),
        });
        migrated++;
      }
    }
  }

  const indexes = await col.indexes();
  const totalCount = await col.countDocuments();
  console.log(JSON.stringify({ success: true, indexesCreated: indexes.length, migratedFromSupabase: migrated, totalMongoLogs: totalCount }, null, 2));
  await mongoose.disconnect();
}

setupMongoActivityLogs().catch((err) => {
  console.error('MongoDB setup failed:', err);
  process.exit(1);
});
