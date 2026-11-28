/**
 * Mongoose Models for MongoDB Atlas
 * 
 * Collections:
 * - Reviews (product reviews with Cloudinary media)
 * - Questions (product Q&A with vendor/admin replies)
 * - ActivityLog (admin action logs)
 * - PageLog (page view / analytics logs)
 * - WebsiteLog (server error / request logs)
 */
import mongoose from 'mongoose';

// ─── Reply Sub-Schema ───────────────────────────────────────────────────────
const ReplySchema = new mongoose.Schema({
  body: { type: String, required: true },
  author: { type: String, default: 'Shop' },     // display name
  role: { type: String, enum: ['admin', 'vendor', 'user'], default: 'vendor' },
  authorId: { type: String },                     // uid / vendor_id / user_id
  createdAt: { type: Date, default: Date.now },
}, { _id: true });

// ─── Media Sub-Schema (Cloudinary) ─────────────────────────────────────────
const MediaSchema = new mongoose.Schema({
  url: { type: String, required: true },          // Cloudinary secure_url
  publicId: { type: String },                     // Cloudinary public_id (for deletion)
  type: { type: String, enum: ['image', 'video'], default: 'image' },
  thumbnail: { type: String },                    // video thumbnail
}, { _id: false });

// ─── Product Review Schema ──────────────────────────────────────────────────
const ReviewSchema = new mongoose.Schema({
  productId: { type: String, required: true, index: true },    // Supabase products.id
  productSlug: { type: String, index: true },
  shopId: { type: String, index: true },           // vendor/shop ID for vendor replies

  // Reviewer
  userId: { type: String, index: true },
  userName: { type: String, required: true },
  userEmail: { type: String },
  userAvatar: { type: String },

  // Review Content
  rating: { type: Number, required: true, min: 1, max: 5 },
  title: { type: String, maxlength: 200 },
  body: { type: String, maxlength: 5000 },

  // Media (Cloudinary)
  media: [MediaSchema],

  // Status & Moderation
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending',
    index: true,
  },
  flagged: { type: Boolean, default: false },
  flagReason: { type: String },

  // Replies (admin + vendor)
  replies: [ReplySchema],

  // Helpful votes
  helpfulCount: { type: Number, default: 0 },
  helpfulVoters: [{ type: String }],              // userIds who voted helpful

  // Purchase verification
  verifiedPurchase: { type: Boolean, default: false },
  orderId: { type: String },

}, {
  timestamps: true,
  collection: 'reviews',
});

// Compound index for listing reviews by product, sorted by date
ReviewSchema.index({ productId: 1, status: 1, createdAt: -1 });
ReviewSchema.index({ shopId: 1, status: 1, createdAt: -1 });

// ─── Product Question Schema ────────────────────────────────────────────────
const QuestionSchema = new mongoose.Schema({
  productId: { type: String, required: true, index: true },
  productSlug: { type: String, index: true },
  shopId: { type: String, index: true },

  // Asker
  userId: { type: String, index: true },
  userName: { type: String, required: true },
  userEmail: { type: String },
  userAvatar: { type: String },

  // Question
  question: { type: String, required: true, maxlength: 2000 },

  // Status
  status: {
    type: String,
    enum: ['pending', 'answered', 'rejected'],
    default: 'pending',
    index: true,
  },

  // Replies (vendor, admin, community)
  replies: [ReplySchema],

  // Media attachments
  media: [MediaSchema],

  // Helpful votes
  helpfulCount: { type: Number, default: 0 },
  helpfulVoters: [{ type: String }],

}, {
  timestamps: true,
  collection: 'questions',
});

QuestionSchema.index({ productId: 1, status: 1, createdAt: -1 });
QuestionSchema.index({ shopId: 1, status: 1, createdAt: -1 });

// ─── Activity Log Schema (Append-Only Audit Trail) ──────────────────────────
const ActivityLogSchema = new mongoose.Schema({
  actor_id: { type: String, index: true },
  actor_name: { type: String, default: 'System' },
  actor_role: { type: String, default: 'system' },
  action: { type: String, required: true, index: true },
  category: { type: String, default: 'system', index: true },
  severity: { type: String, enum: ['info', 'warning', 'critical'], default: 'info', index: true },
  status: { type: String, enum: ['success', 'failed'], default: 'success', index: true },
  description: { type: String },
  target_type: { type: String },
  target_id: { type: String, index: true },
  before_data: { type: mongoose.Schema.Types.Mixed },
  after_data: { type: mongoose.Schema.Types.Mixed },
  ip_address: { type: String, index: true },
  user_agent: { type: String },
  request_id: { type: String, index: true },
  details: { type: mongoose.Schema.Types.Mixed },
}, {
  timestamps: true,
  collection: 'activity_logs',
});

ActivityLogSchema.index({ createdAt: -1 });
ActivityLogSchema.index({ category: 1, createdAt: -1 });
ActivityLogSchema.index({ action: 1, createdAt: -1 });
ActivityLogSchema.index({ severity: 1, createdAt: -1 });
ActivityLogSchema.index({ status: 1, createdAt: -1 });
ActivityLogSchema.index({ actor_id: 1, createdAt: -1 });
ActivityLogSchema.index({ actor_name: 1, createdAt: -1 });
ActivityLogSchema.index({ ip_address: 1, createdAt: -1 });
ActivityLogSchema.index({ target_id: 1, createdAt: -1 });

// Enforce append-only immutability at the Mongoose layer
for (const op of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'deleteOne', 'deleteMany', 'findOneAndDelete']) {
  ActivityLogSchema.pre(op, function () {
    throw new Error(`ActivityLog is append-only: ${op} is strictly prohibited`);
  });
}

// ─── Page Log Schema ────────────────────────────────────────────────────────
const PageLogSchema = new mongoose.Schema({
  path: { type: String, required: true, index: true },
  referrer: { type: String },
  userId: { type: String },
  sessionId: { type: String },
  ip: { type: String },
  country: { type: String },
  device: { type: String },
  browser: { type: String },
  os: { type: String },
  duration: { type: Number },                    // ms on page
  exitPage: { type: Boolean, default: false },
}, {
  timestamps: true,
  collection: 'page_logs',
});

PageLogSchema.index({ path: 1, createdAt: -1 });
PageLogSchema.index({ createdAt: -1 });

// ─── Website / Error Log Schema ─────────────────────────────────────────────
const WebsiteLogSchema = new mongoose.Schema({
  level: { type: String, enum: ['info', 'warn', 'error', 'debug'], default: 'info' },
  message: { type: String, required: true },
  source: { type: String },                      // e.g., API route path
  stack: { type: String },                       // error stack trace
  requestId: { type: String },
  userId: { type: String },
  meta: { type: mongoose.Schema.Types.Mixed },
}, {
  timestamps: true,
  collection: 'website_logs',
});

WebsiteLogSchema.index({ level: 1, createdAt: -1 });
WebsiteLogSchema.index({ createdAt: -1 });
// Auto-expire logs after 90 days
WebsiteLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 90 });

// ─── Route Error Log Schema (404 / 500 / Client / API Telemetry) ───────────
const RouteErrorLogSchema = new mongoose.Schema({
  source: { type: String, enum: ['page', 'api', 'client'], required: true, index: true },
  status_code: { type: Number, required: true, index: true },
  method: { type: String, default: 'GET', index: true },
  path: { type: String, required: true, index: true },
  normalized_path: { type: String, required: true, index: true },
  error_type: { type: String, default: 'UnknownError', index: true },
  error_message: { type: String, default: '' },
  stack_trace: { type: String, default: null },
  referrer: { type: String, default: null },
  user_agent: { type: String, default: '' },
  device_type: { type: String, enum: ['desktop', 'mobile', 'tablet', 'bot', 'unknown'], default: 'unknown', index: true },
  is_bot_estimated: { type: Boolean, default: false, index: true },
  masked_ip: { type: String, default: 'unknown' },
  request_id: { type: String, index: true },
  deployment_version: { type: String, default: 'local' },
  group_key: { type: String, required: true, index: true },
  resolution_status: { type: String, enum: ['open', 'resolved', 'ignored'], default: 'open', index: true },
  resolved_at: { type: Date, default: null },
  resolved_by: { type: String, default: null },
  archived: { type: Boolean, default: false, index: true },
  archived_at: { type: Date, default: null },
  archived_by: { type: String, default: null },
}, {
  timestamps: true,
  collection: 'route_error_logs',
});

RouteErrorLogSchema.index({ archived: 1, createdAt: -1 });
RouteErrorLogSchema.index({ archived: 1, status_code: 1, createdAt: -1 });
RouteErrorLogSchema.index({ archived: 1, source: 1, createdAt: -1 });
RouteErrorLogSchema.index({ archived: 1, group_key: 1, createdAt: -1 });
RouteErrorLogSchema.index({ archived: 1, resolution_status: 1, createdAt: -1 });
RouteErrorLogSchema.index({ archived: 1, device_type: 1, createdAt: -1 });
RouteErrorLogSchema.index({ archived: 1, is_bot_estimated: 1, createdAt: -1 });
RouteErrorLogSchema.index({ path: 1, createdAt: -1 });

// ─── Route Redirect Schema (301 / 302 Rules Managed from 404 Logs) ──────────
const RouteRedirectSchema = new mongoose.Schema({
  source_path: { type: String, required: true, unique: true },
  destination_path: { type: String, required: true },
  status_code: { type: Number, enum: [301, 302], default: 302 },
  enabled: { type: Boolean, default: true, index: true },
  hit_count: { type: Number, default: 0 },
  last_hit_at: { type: Date, default: null },
  note: { type: String, default: '' },
  created_by: { type: String, default: null },
  updated_by: { type: String, default: null },
}, {
  timestamps: true,
  collection: 'route_redirects',
});

// ─── Export Models (with Next.js hot-reload guard) ──────────────────────────
export const Review = mongoose.models.Review || mongoose.model('Review', ReviewSchema);
export const Question = mongoose.models.Question || mongoose.model('Question', QuestionSchema);
export const ActivityLog = mongoose.models.ActivityLog || mongoose.model('ActivityLog', ActivityLogSchema);
export const PageLog = mongoose.models.PageLog || mongoose.model('PageLog', PageLogSchema);
export const WebsiteLog = mongoose.models.WebsiteLog || mongoose.model('WebsiteLog', WebsiteLogSchema);
export const RouteErrorLog = mongoose.models.RouteErrorLog || mongoose.model('RouteErrorLog', RouteErrorLogSchema);
export const RouteRedirect = mongoose.models.RouteRedirect || mongoose.model('RouteRedirect', RouteRedirectSchema);
