/**
 * Supabase tables for the nightly backup engine (Supabase -> MongoDB).
 *
 * This list must mirror the tables that actually exist in production.
 * `scripts/audit-live-tables.mjs` verifies it against the live project and
 * reports both directions (declared-but-missing, live-but-unbacked).
 *
 * Deliberately excluded: the append-only log/analytics tables in
 * BACKUP_SKIPPED_TABLES below. They grow with traffic, carry little restore
 * value, and would eat into the 100 MB MongoDB safety budget.
 *
 * Notes on the shape:
 *   - `pk` is used to page through rows in a stable order. It must be a real
 *     unique column — most tables use `id`, but a few reference tables do not
 *     have one (carts keys on `session_id`, colours/sizes/SKU tables on `code`
 *     or `sku`). `scripts/audit-live-tables.mjs` verifies all of them.
 *   - Tables that live in MongoDB now (pages, contact_messages, brands,
 *     shipping_*) are not here on purpose — they are not in Postgres at all.
 *   - `product_reviews` / `product_questions` still exist in Postgres but are
 *     no longer written to (reviews and Q&A moved to MongoDB). They are kept
 *     in the list so any legacy rows are still captured.
 */

export const BACKUP_TABLES = [
  // ── Catalogue ────────────────────────────────────────────────────────────
  { name: 'products', pk: 'id' },
  { name: 'categories', pk: 'id' },
  { name: 'banners', pk: 'id' },

  // ── Sales ────────────────────────────────────────────────────────────────
  { name: 'orders', pk: 'id' },
  { name: 'carts', pk: 'session_id' },
  { name: 'wishlists', pk: 'id' },
  { name: 'coupons', pk: 'id' },
  { name: 'marketing_campaigns', pk: 'id' },

  // ── People & access ──────────────────────────────────────────────────────
  { name: 'users', pk: 'id' },          // credentials stripped before storing
  { name: 'admins', pk: 'id' },         // credentials stripped before storing

  // ── Store configuration / reference data ─────────────────────────────────
  { name: 'settings', pk: 'id' },
  { name: 'colors', pk: 'code' },
  { name: 'sizes', pk: 'code' },
  { name: 'sku_categories', pk: 'code' },
  { name: 'sku_registry', pk: 'sku' },

  // ── Support inbox (24h TTL, small by design) ─────────────────────────────
  { name: 'messages', pk: 'id' },
  { name: 'notifications', pk: 'id' },

  // ── Legacy PG tables, no longer written (kept for existing rows) ─────────
  { name: 'product_reviews', pk: 'id' },
  { name: 'product_questions', pk: 'id' },
];

/**
 * Live tables that are intentionally NOT backed up.
 * Volume grows with traffic, and none of them are needed to restore the shop.
 * Exported so the audit script can tell "skipped on purpose" from "forgotten".
 */
export const BACKUP_SKIPPED_TABLES = [
  { name: 'page_views', reason: 'Raw analytics — grows with every page view.' },
  { name: 'activity_logs', reason: 'Append-only admin audit trail.' },
  { name: 'page_logs', reason: 'Diagnostic log of page render errors.' },
  { name: 'build_logs', reason: 'Diagnostic build output.' },
  {
    name: 'chat_sessions',
    reason: 'Live chat moved to MongoDB (24h TTL) — this Postgres table is now unused.',
  },
  {
    name: 'chat_messages',
    reason: 'Live chat moved to MongoDB (24h TTL) — this Postgres table is now unused.',
  },
];

/** Every table the engine is allowed to touch, in order. */
export const ALL_KNOWN_TABLES = [
  ...BACKUP_TABLES.map((t) => t.name),
  ...BACKUP_SKIPPED_TABLES.map((t) => t.name),
];

export default BACKUP_TABLES;
