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

// ─── Brand Schema (Catalog Brands Stored in MongoDB) ─────────────────────────
const BrandSchema = new mongoose.Schema({
  name_bn: { type: String, default: '' },
  name_en: { type: String, required: true, trim: true },
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
  logo: { type: String, default: '' },
  description: { type: String, default: '' },
  is_featured: { type: Boolean, default: false, index: true },
  is_active: { type: Boolean, default: true, index: true },
}, {
  timestamps: true,
  collection: 'brands',
});

// ─── Inventory Threshold Schema (Per-Product Low Stock Thresholds in MongoDB) ─
const InventoryThresholdSchema = new mongoose.Schema({
  product_id: { type: String, required: true, unique: true },
  low_stock_threshold: { type: Number, default: 5, min: 0 },
  updated_by: { type: String, default: null },
}, {
  timestamps: true,
  collection: 'inventory_thresholds',
});

// ─── Newsletter Subscriber Schema (Stored in MongoDB: newsletters) ───────────
const SubscriberSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  is_subscribed: { type: Boolean, default: true, index: true },
  subscribed_at: { type: Date, default: Date.now, index: true },
  unsubscribed_at: { type: Date, default: null },
  source: { type: String, default: 'manual' },
}, {
  timestamps: true,
  collection: 'newsletters',
});

// ─── Returns & Refunds Schema (Stored in MongoDB: returns) ───────────────────
const ReturnItemSchema = new mongoose.Schema({
  product_id: { type: String, default: null },
  name: { type: String, default: 'Item' },
  sku: { type: String, default: '' },
  quantity: { type: Number, default: 1, min: 1 },
  unit_price: { type: Number, default: 0 },
  condition_note: { type: String, default: '' },
}, { _id: true });

const ReturnTimelineSchema = new mongoose.Schema({
  status: { type: String, required: true },
  note: { type: String, default: '' },
  actor: { type: String, default: 'admin' },
  at: { type: Date, default: Date.now },
}, { _id: false });

const ReturnRequestSchema = new mongoose.Schema({
  return_number: { type: String, required: true, unique: true },
  order_id: { type: String, required: true, index: true },
  order_number: { type: String, default: '', index: true },
  user_id: { type: String, default: null, index: true },
  customer_name: { type: String, default: '' },
  customer_phone: { type: String, default: '' },
  order_total: { type: Number, default: 0 },
  reason: { type: String, default: '' },
  note: { type: String, default: '' },
  status: {
    type: String,
    enum: ['requested', 'approved', 'rejected', 'picked_up', 'received', 'refunded'],
    default: 'requested',
    index: true,
  },
  refund_amount: { type: Number, default: 0 },
  refund_method: {
    type: String,
    enum: ['bkash', 'nagad', 'bank', 'store_credit', ''],
    default: '',
  },
  refund_ref: { type: String, default: '' },
  items: [ReturnItemSchema],
  timeline: [ReturnTimelineSchema],
}, {
  timestamps: true,
  collection: 'returns',
});

ReturnRequestSchema.index({ status: 1, createdAt: -1 });
ReturnRequestSchema.index({ createdAt: -1 });

// ─── Marketing Campaigns Schema (Stored in MongoDB: marketing_campaigns) ────
const CampaignSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  channel: {
    type: String,
    enum: ['email', 'sms', 'both'],
    default: 'email',
    index: true,
  },
  subject: { type: String, default: '', trim: true },
  message: { type: String, default: '', trim: true },
  audience_type: {
    type: String,
    enum: ['subscribers', 'registered_users', 'all'],
    default: 'subscribers',
  },
  status: {
    type: String,
    enum: ['draft', 'active', 'paused', 'scheduled', 'completed'],
    default: 'draft',
    index: true,
  },
  budget: { type: Number, default: 0, min: 0 },
  spent: { type: Number, default: 0, min: 0 },
  conversions: { type: Number, default: 0, min: 0 },
  scheduled_at: { type: Date, default: null },
  created_by: { type: String, default: '' },
}, {
  timestamps: true,
  collection: 'marketing_campaigns',
});

CampaignSchema.index({ status: 1, createdAt: -1 });

// ─── Cache Purge Event Schema (Stored in MongoDB: cache_events) ─────────────
const CacheEventSchema = new mongoose.Schema({
  action: { type: String, required: true, index: true }, // 'clear_all' | 'clear_path' | ...
  scope: { type: String, required: true, index: true },  // 'all' | 'homepage' | 'custom_url' | ...
  target: { type: String, default: '/' },
  urls: [{ type: String }],
  actor_id: { type: String, default: null, index: true },
  actor_name: { type: String, default: 'Admin' },
  actor_role: { type: String, default: 'admin' },
  status: {
    type: String,
    enum: ['success', 'failed'],
    default: 'success',
    index: true,
  },
  error: { type: String, default: null },
  duration_ms: { type: Number, default: 0 },
  timestamp: { type: Date, default: Date.now, index: true },
}, {
  timestamps: true,
  collection: 'cache_events',
});

CacheEventSchema.index({ status: 1, timestamp: -1 });
CacheEventSchema.index({ scope: 1, timestamp: -1 });

// ─── Cache Settings Schema (Stored in MongoDB: cache_settings) ──────────────
const ScheduledPurgeSchema = new mongoose.Schema({
  label: { type: String, required: true, trim: true },
  scope: {
    type: String,
    enum: ['homepage', 'products', 'banners', 'all'],
    default: 'all',
  },
  runAt: { type: Date, required: true },
  status: {
    type: String,
    enum: ['pending', 'executed', 'failed'],
    default: 'pending',
  },
  executedAt: { type: Date, default: null },
  error: { type: String, default: null },
  createdBy: { type: String, default: '' },
}, { _id: true });

const CacheSettingsSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, default: 'default' },
  autoPurgeEnabled: { type: Boolean, default: true },
  warmUpAfterPurge: { type: Boolean, default: false },
  ttlSettings: {
    homeSeconds: { type: Number, default: 300, min: 0, max: 86400 },
    productsSeconds: { type: Number, default: 300, min: 0, max: 86400 },
    bannersSeconds: { type: Number, default: 300, min: 0, max: 86400 },
    flashSaleSeconds: { type: Number, default: 60, min: 0, max: 86400 },
    settingsSeconds: { type: Number, default: 86400, min: 0, max: 604800 },
  },
  scheduledPurges: [ScheduledPurgeSchema],
  updatedBy: { type: String, default: '' },
}, {
  timestamps: true,
  collection: 'cache_settings',
});

// ─── Export Models (with Next.js hot-reload guard) ──────────────────────────
export const Review = mongoose.models.Review || mongoose.model('Review', ReviewSchema);
export const Question = mongoose.models.Question || mongoose.model('Question', QuestionSchema);
export const ActivityLog = mongoose.models.ActivityLog || mongoose.model('ActivityLog', ActivityLogSchema);
export const PageLog = mongoose.models.PageLog || mongoose.model('PageLog', PageLogSchema);
export const WebsiteLog = mongoose.models.WebsiteLog || mongoose.model('WebsiteLog', WebsiteLogSchema);
export const RouteErrorLog = mongoose.models.RouteErrorLog || mongoose.model('RouteErrorLog', RouteErrorLogSchema);
export const RouteRedirect = mongoose.models.RouteRedirect || mongoose.model('RouteRedirect', RouteRedirectSchema);
export const Brand = mongoose.models.Brand || mongoose.model('Brand', BrandSchema);
export const InventoryThreshold = mongoose.models.InventoryThreshold || mongoose.model('InventoryThreshold', InventoryThresholdSchema);
export const Subscriber = mongoose.models.Subscriber || mongoose.model('Subscriber', SubscriberSchema);
export const ReturnRequest = mongoose.models.ReturnRequest || mongoose.model('ReturnRequest', ReturnRequestSchema);
export const Campaign = mongoose.models.Campaign || mongoose.model('Campaign', CampaignSchema);
export const CacheEvent = mongoose.models.CacheEvent || mongoose.model('CacheEvent', CacheEventSchema);
export const CacheSettings = mongoose.models.CacheSettings || mongoose.model('CacheSettings', CacheSettingsSchema);

// ─── Customer Profile Extensions & Address Book (MongoDB: customer_profiles) ──
const SavedAddressSchema = new mongoose.Schema({
  label: { type: String, enum: ['Home', 'Office', 'Other'], default: 'Home' },
  recipientName: { type: String, default: '', trim: true },
  phone: { type: String, default: '', trim: true },
  division: { type: String, default: '', trim: true },
  district: { type: String, default: '', trim: true },
  thana: { type: String, default: '', trim: true },
  street: { type: String, required: true, trim: true },
  postalCode: { type: String, default: '', trim: true },
  isDefault: { type: Boolean, default: false },
}, { timestamps: true });

const ProductAlertSchema = new mongoose.Schema({
  productId: { type: String, required: true },
  slug: { type: String, default: '' },
  name: { type: String, default: 'Product' },
  image: { type: String, default: '' },
  alertType: { type: String, enum: ['price_drop', 'back_in_stock'], required: true },
  initialPrice: { type: Number, default: 0 },
  active: { type: Boolean, default: true },
}, { timestamps: true, _id: false });

const CustomerProfileSchema = new mongoose.Schema({
  userId: { type: String, required: true, unique: true, index: true },
  birthday: { type: String, default: '' },
  gender: {
    type: String,
    enum: ['', 'male', 'female', 'non_binary', 'prefer_not_to_say'],
    default: '',
  },
  sizePreferences: {
    topSize: { type: String, default: '' },
    bottomSize: { type: String, default: '' },
    fit: { type: String, default: '' },
  },
  addresses: [SavedAddressSchema],
  notificationPrefs: {
    orderUpdates: { type: Boolean, default: true },
    promotions: { type: Boolean, default: true },
    priceDrops: { type: Boolean, default: true },
    backInStock: { type: Boolean, default: true },
  },
  readBroadcastIds: [{ type: String }],
  productAlerts: [ProductAlertSchema],
  referralCode: { type: String, trim: true, uppercase: true, sparse: true, unique: true, index: true },
  referredByUserId: { type: String, default: null, index: true },
  referredByCode: { type: String, default: '', trim: true, uppercase: true },
  referredAt: { type: Date, default: null },
  referralCount: { type: Number, default: 0, min: 0 },
  tokenInvalidBefore: { type: Number, default: 0 },
  pendingEmailChange: {
    newEmail: { type: String, default: '' },
    otpHash: { type: String, default: '' },
    expiresAt: { type: Date, default: null },
  },
  deleteOtp: {
    codeHash: { type: String, default: '' },
    expiresAt: { type: Date, default: null },
  },
}, {
  timestamps: true,
  collection: 'customer_profiles',
});

export const CustomerProfile = mongoose.models.CustomerProfile || mongoose.model('CustomerProfile', CustomerProfileSchema);

// ─── Customer Support Tickets (MongoDB: support_tickets) ─────────────────────
const SupportTicketReplySchema = new mongoose.Schema({
  senderRole: { type: String, enum: ['user', 'admin'], required: true },
  senderName: { type: String, default: 'Support Team' },
  message: { type: String, required: true, trim: true, maxlength: 2000 },
  createdAt: { type: Date, default: Date.now },
}, { _id: true });

const SupportTicketSchema = new mongoose.Schema({
  ticketNumber: { type: String, required: true, unique: true, index: true },
  userId: { type: String, required: true, index: true },
  userName: { type: String, default: 'Customer' },
  userEmail: { type: String, default: '' },
  orderId: { type: String, default: null },
  orderNumber: { type: String, default: '' },
  category: {
    type: String,
    enum: ['order', 'sizing', 'return', 'payment', 'delivery', 'other'],
    default: 'order',
  },
  subject: { type: String, required: true, trim: true, maxlength: 140 },
  message: { type: String, required: true, trim: true, maxlength: 2000 },
  status: {
    type: String,
    enum: ['open', 'in_progress', 'resolved', 'closed'],
    default: 'open',
    index: true,
  },
  adminReply: { type: String, default: '' },
  repliedAt: { type: Date, default: null },
  replies: [SupportTicketReplySchema],
}, {
  timestamps: true,
  collection: 'support_tickets',
});

SupportTicketSchema.index({ userId: 1, createdAt: -1 });
SupportTicketSchema.index({ status: 1, createdAt: -1 });

export const SupportTicket = mongoose.models.SupportTicket || mongoose.model('SupportTicket', SupportTicketSchema);

// ─── CMS Pages (MongoDB: pages) ─────────────────────────────────────────────
// Static/legal pages edited from /admin/pages and rendered at /p/[slug].
// Content lives in MongoDB so the Postgres database stays small.
const PageSchema = new mongoose.Schema({
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
  title_en: { type: String, required: true, trim: true },
  title_bn: { type: String, default: '', trim: true },
  content_en: { type: String, default: '' },
  content_bn: { type: String, default: '' },
  meta_title: { type: String, default: '', trim: true },
  meta_description: { type: String, default: '', trim: true },
  is_active: { type: Boolean, default: true, index: true },
}, {
  timestamps: true,
  collection: 'pages',
});

PageSchema.index({ is_active: 1, updatedAt: -1 });

export const Page = mongoose.models.Page || mongoose.model('Page', PageSchema);

// ─── Shipping Zones (MongoDB: shipping_zones) ───────────────────────────────
// Coverage based rates. `areas` holds lowercase district/city keywords that the
// checkout matches against the customer's division + district.
const ShippingZoneSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
  description: { type: String, default: '', trim: true },
  areas: [{ type: String, lowercase: true, trim: true }],
  cost: { type: Number, default: 0, min: 0 },
  estimatedDeliveryDays: { type: String, default: '', trim: true },
  isActive: { type: Boolean, default: true, index: true },
  isDefault: { type: Boolean, default: false },
  sortOrder: { type: Number, default: 0 },
}, {
  timestamps: true,
  collection: 'shipping_zones',
});

ShippingZoneSchema.index({ isActive: 1, sortOrder: 1 });

// ─── Shipping Methods (MongoDB: shipping_methods) ───────────────────────────
// Delivery options shown to the customer (standard / express / pickup).
const ShippingMethodSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  description: { type: String, default: '', trim: true },
  type: {
    type: String,
    enum: ['flat_rate', 'free_shipping', 'weight_based', 'local_pickup'],
    default: 'flat_rate',
  },
  extraCharge: { type: Number, default: 0, min: 0 },
  minimumOrderAmount: { type: Number, default: 0, min: 0 },
  estimatedDeliveryDays: { type: String, default: '', trim: true },
  isActive: { type: Boolean, default: true, index: true },
  isDefault: { type: Boolean, default: false },
  sortOrder: { type: Number, default: 0 },
}, {
  timestamps: true,
  collection: 'shipping_methods',
});

// ─── Shipping Settings (MongoDB: shipping_settings) — singleton ─────────────
const ShippingSettingSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, default: 'default' },
  freeShippingThreshold: { type: Number, default: 0, min: 0 },
  codEnabled: { type: Boolean, default: true },
  pickupEnabled: { type: Boolean, default: true },
  returnWindowDays: { type: Number, default: 7, min: 0 },
  note: { type: String, default: '', trim: true },
  updatedBy: { type: String, default: '' },
}, {
  timestamps: true,
  collection: 'shipping_settings',
});

// ─── Contact Messages (MongoDB: contact_messages) ───────────────────────────
// Inbox for the admin Contact page + inbound email webhook.
// Lives in MongoDB on purpose: message bodies grow without bound and must never
// touch the Postgres quota.
const ContactMessageSchema = new mongoose.Schema({
  name: { type: String, default: 'Anonymous', trim: true },
  email: { type: String, default: '', trim: true, lowercase: true },
  phone: { type: String, default: '', trim: true },
  subject: { type: String, default: '(No Subject)', trim: true },
  message: { type: String, default: '' },
  status: {
    type: String,
    enum: ['unread', 'read', 'replied', 'archived'],
    default: 'unread',
    index: true,
  },
  source: { type: String, default: 'inbound_email', trim: true },
  meta: { type: mongoose.Schema.Types.Mixed, default: {} },
  readAt: { type: Date, default: null },
  repliedAt: { type: Date, default: null },
}, {
  timestamps: true,
  collection: 'contact_messages',
});

ContactMessageSchema.index({ status: 1, createdAt: -1 });
ContactMessageSchema.index({ email: 1, createdAt: -1 });

export const ContactMessage = mongoose.models.ContactMessage || mongoose.model('ContactMessage', ContactMessageSchema);

// ─── Live Chat (MongoDB: chat_sessions / chat_messages) ─────────────────────
// Support conversations are ephemeral: a session is discarded 24 hours after
// the last message. That makes them a poor fit for Postgres (constant churn,
// unbounded message bodies) and a perfect fit for MongoDB.
//
// Expiry uses a TTL index instead of relying on the daily cron, so cleanup
// happens within a minute of the deadline rather than up to 24 hours later.
const CHAT_TTL_SECONDS = 24 * 60 * 60;

const ChatSessionSchema = new mongoose.Schema({
  sessionToken: { type: String, required: true, unique: true },
  status: {
    type: String,
    enum: ['ai', 'human', 'closed'],
    default: 'ai',
  },
  sessionType: { type: String, enum: ['customer', 'vendor'], default: 'customer' },
  userId: { type: String, default: null, index: true },

  // Set to (now + 24h) on every message; the TTL index below deletes the doc.
  expiresAt: { type: Date, required: true },
}, {
  timestamps: true,
  collection: 'chat_sessions',
});

ChatSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
ChatSessionSchema.index({ status: 1, updatedAt: -1 });

const ChatMessageSchema = new mongoose.Schema({
  // Session id as a string, so the API can pass it around without casting.
  sessionId: { type: String, required: true },
  sender: { type: String, enum: ['user', 'ai', 'admin'], required: true },
  content: { type: String, required: true, maxlength: 8000 },

  // Mirrors the parent session's expiry so both disappear together.
  expiresAt: { type: Date, required: true },
}, {
  timestamps: { createdAt: true, updatedAt: false },
  collection: 'chat_messages',
});

ChatMessageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
ChatMessageSchema.index({ sessionId: 1, createdAt: -1 });

export const ChatSession = mongoose.models.ChatSession || mongoose.model('ChatSession', ChatSessionSchema);
export const ChatMessage = mongoose.models.ChatMessage || mongoose.model('ChatMessage', ChatMessageSchema);

/** Shared expiry helper so sessions and messages never drift apart. */
export function chatExpiryDate(from = new Date()) {
  return new Date(from.getTime() + CHAT_TTL_SECONDS * 1000);
}

export { CHAT_TTL_SECONDS };

// ─── Site Config (MongoDB: site_config) — singleton ────────────────────────
// Stores extended storefront, payment (bKash), SEO, and robots.txt settings
// that aren't columns on Postgres `public.settings`.
const SiteConfigSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, default: 'default' },
  bkash_number: { type: String, default: '01847853887', trim: true },
  whatsapp_url: { type: String, default: '', trim: true },
  seo_title: { type: String, default: '', trim: true },
  meta_description: { type: String, default: '', trim: true },
  seo_keywords: { type: String, default: '', trim: true },
  robots_txt: { type: String, default: '' },
  updatedBy: { type: String, default: '' },
}, {
  timestamps: true,
  collection: 'site_config',
});

// ─── Outbound Webmail Logs (MongoDB: sent_emails) ───────────────────────────
const SentEmailSchema = new mongoose.Schema({
  to: { type: String, required: true, trim: true, lowercase: true },
  from: { type: String, default: 'support@vestrowearhouse.shop', trim: true },
  subject: { type: String, default: '(No Subject)', trim: true },
  text: { type: String, default: '' },
  html: { type: String, default: '' },
  messageId: { type: String, default: '' },
  relatedMessageId: { type: String, default: '' },
  sentBy: { type: String, default: 'admin', trim: true },
  status: { type: String, default: 'sent', trim: true },
}, {
  timestamps: true,
  collection: 'sent_emails',
});

SentEmailSchema.index({ createdAt: -1 });

export const ShippingZone = mongoose.models.ShippingZone || mongoose.model('ShippingZone', ShippingZoneSchema);
export const ShippingMethod = mongoose.models.ShippingMethod || mongoose.model('ShippingMethod', ShippingMethodSchema);
export const ShippingSetting = mongoose.models.ShippingSetting || mongoose.model('ShippingSetting', ShippingSettingSchema);
export const SiteConfig = mongoose.models.SiteConfig || mongoose.model('SiteConfig', SiteConfigSchema);
export const SentEmail = mongoose.models.SentEmail || mongoose.model('SentEmail', SentEmailSchema);

// ─── Customer Referrals (MongoDB: referrals) ─────────────────────────────────
const ReferralSchema = new mongoose.Schema({
  referrerUserId: { type: String, required: true, index: true },
  referrerCode: { type: String, required: true, uppercase: true, trim: true },
  referredUserId: { type: String, required: true, unique: true, index: true },
  referredName: { type: String, default: 'New Member', trim: true },
  referredEmailMasked: { type: String, default: '', trim: true },
  signupMethod: { type: String, enum: ['email', 'google'], default: 'email' },
  status: { type: String, enum: ['joined', 'qualified'], default: 'joined' },
}, {
  timestamps: true,
  collection: 'referrals',
});

ReferralSchema.index({ referrerUserId: 1, createdAt: -1 });

export const Referral = mongoose.models.Referral || mongoose.model('Referral', ReferralSchema);
