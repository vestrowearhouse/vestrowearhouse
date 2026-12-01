/**
 * Normalises a MongoDB `pages` document into the snake_case shape the admin
 * UI and the public page component already expect.
 *
 * Keeping this in one place means the list endpoint, the single-page endpoint
 * and the public renderer can never drift apart.
 */
export function serializePage(doc) {
  if (!doc) return null;
  const id = String(doc._id);

  return {
    id,
    _id: id,
    slug: doc.slug || '',
    title_en: doc.title_en || '',
    title_bn: doc.title_bn || '',
    content_en: doc.content_en || '',
    content_bn: doc.content_bn || '',
    meta_title: doc.meta_title || '',
    meta_description: doc.meta_description || '',
    is_active: doc.is_active !== false,
    view_count: Number(doc.view_count || 0),
    created_at: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
    updated_at: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
  };
}

/** Fields an admin is allowed to write — everything else is ignored. */
export const PAGE_EDITABLE_FIELDS = [
  'slug',
  'title_en',
  'title_bn',
  'content_en',
  'content_bn',
  'meta_title',
  'meta_description',
  'is_active',
];

/** Build a URL-safe slug from free text (keeps Bengali characters intact). */
export function slugifyPage(input) {
  return String(input || '')
    .toLowerCase()
    .trim()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9\u0980-\u09FF]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}
