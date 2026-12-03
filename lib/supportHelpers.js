/**
 * Consistent JSON serializer for MongoDB `SupportTicket` documents.
 */
export function serializeSupportTicket(doc) {
  if (!doc) return null;

  const rawReplies = Array.isArray(doc.replies)
    ? doc.replies.map((r) => ({
        id: String(r._id || `${r.senderRole}-${r.createdAt || ''}`),
        senderRole: r.senderRole === 'admin' ? 'admin' : 'user',
        senderName: r.senderName || (r.senderRole === 'admin' ? 'Vestro Support' : doc.userName || 'Customer'),
        message: r.message || '',
        createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : null,
      }))
    : [];

  // Backward compatibility: surface legacy adminReply when replies[] wasn't populated yet
  if (rawReplies.length === 0 && doc.adminReply) {
    rawReplies.push({
      id: 'legacy-admin-reply',
      senderRole: 'admin',
      senderName: 'Vestro Support',
      message: doc.adminReply,
      createdAt: doc.repliedAt ? new Date(doc.repliedAt).toISOString() : null,
    });
  }

  return {
    id: String(doc._id),
    ticketNumber: doc.ticketNumber,
    userId: String(doc.userId || ''),
    userName: doc.userName || 'Customer',
    userEmail: doc.userEmail || '',
    orderId: doc.orderId || null,
    orderNumber: doc.orderNumber || '',
    category: doc.category || 'order',
    subject: doc.subject || '',
    message: doc.message || '',
    status: doc.status || 'open',
    adminReply: doc.adminReply || '',
    repliedAt: doc.repliedAt ? new Date(doc.repliedAt).toISOString() : null,
    replies: rawReplies,
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
  };
}
