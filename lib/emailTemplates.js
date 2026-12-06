const baseUrl = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.NEXT_PUBLIC_BASE_URL ||
  'https://www.vestrowearhouse.shop'
).replace(/\/+$/, '');

const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || 'support@vestrowearhouse.shop';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatTaka(amount) {
  const num = Number(amount || 0);
  return `৳${Number.isFinite(num) ? num.toLocaleString('en-US') : '0'}`;
}

function vestroEmailShell({ badge = 'VESTRO WEAR HOUSE', title, subtitle = '', bodyHtml }) {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)} | Vestro Wear House</title>
</head>
<body style="margin:0;padding:0;background-color:#f2f2ef;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#171717;line-height:1.6;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f2f2ef;padding:28px 14px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#ffffff;border:1px solid #e5e5e5;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="background:#0a0a0a;padding:28px 28px;text-align:center;">
              <p style="margin:0 0 8px 0;font-size:10px;font-weight:800;letter-spacing:0.22em;text-transform:uppercase;color:#a3a3a3;">${escapeHtml(badge)}</p>
              <h1 style="margin:0;color:#ffffff;font-size:22px;font-weight:900;letter-spacing:0.06em;text-transform:uppercase;">${escapeHtml(title)}</h1>
              ${subtitle ? `<p style="margin:8px 0 0 0;color:#d4d4d4;font-size:13px;">${escapeHtml(subtitle)}</p>` : ''}
            </td>
          </tr>
          <tr>
            <td style="padding:30px 28px;color:#262626;font-size:14px;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="background:#fafafa;border-top:1px solid #e5e5e5;padding:20px 28px;text-align:center;font-size:12px;color:#737373;">
              <p style="margin:0;font-weight:700;color:#171717;letter-spacing:0.06em;text-transform:uppercase;">Vestro Wear House</p>
              <p style="margin:4px 0 10px 0;">Dhaka, Bangladesh &bull; <a href="${baseUrl}" style="color:#171717;text-decoration:none;font-weight:600;">vestrowearhouse.shop</a></p>
              <p style="margin:0;font-size:11px;color:#a3a3a3;">
                <a href="${baseUrl}/track-order" style="color:#525252;text-decoration:none;">Track Order</a> &bull;
                <a href="${baseUrl}/contact" style="color:#525252;text-decoration:none;">Contact Support</a> &bull;
                <a href="${baseUrl}/privacy" style="color:#525252;text-decoration:none;">Privacy</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export const welcomeEmailHTML = (name) =>
  vestroEmailShell({
    badge: 'Vestro Wear House • Welcome',
    title: `Welcome, ${name || 'Member'}`,
    subtitle: 'Your streetwear account is ready',
    bodyHtml: `
      <p style="margin-top:0;">Thank you for joining <strong>Vestro Wear House</strong>. Explore heavyweight essentials and curated urban drops across Bangladesh.</p>
      <ul style="padding-left:18px;color:#404040;margin:18px 0;">
        <li>Exclusive Streetwear &amp; Seasonal Drops</li>
        <li>Fast Checkout &amp; Live Order Tracking</li>
        <li>Nationwide Cash on Delivery &amp; 7-Day Exchange</li>
      </ul>
      <div style="text-align:center;margin:28px 0 10px;">
        <a href="${baseUrl}/shop" style="background:#000000;color:#ffffff;padding:13px 28px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:800;text-transform:uppercase;letter-spacing:0.1em;font-size:12px;">Explore Collections</a>
      </div>
    `,
  });

export const otpEmailHTML = (name, otp) =>
  vestroEmailShell({
    badge: 'Security Verification',
    title: 'Password Reset Code',
    subtitle: 'Use this one-time code to reset your password',
    bodyHtml: `
      <p style="margin-top:0;">Hi <strong>${escapeHtml(name || 'Customer')}</strong>,</p>
      <p>Enter the 6-digit verification code below to reset your Vestro Wear House password:</p>
      <div style="background:#fafafa;border:2px dashed #171717;border-radius:8px;font-size:32px;font-weight:900;color:#000000;letter-spacing:8px;margin:22px auto;padding:16px 24px;text-align:center;font-family:monospace;">
        ${escapeHtml(otp)}
      </div>
      <p style="color:#dc2626;font-weight:700;font-size:12px;text-align:center;margin:0 0 16px;">Valid for 5–10 minutes only</p>
      <p style="color:#737373;font-size:12px;margin-bottom:0;">If you did not request a password reset, you can safely ignore this email.</p>
    `,
  });

export const resetSuccessHTML = (name) =>
  vestroEmailShell({
    badge: 'Security Notice',
    title: 'Password Updated',
    subtitle: 'Your account password has been changed',
    bodyHtml: `
      <p style="margin-top:0;">Hi <strong>${escapeHtml(name || 'Customer')}</strong>,</p>
      <p>Your Vestro Wear House password has been successfully updated.</p>
      <div style="text-align:center;margin:26px 0 8px;">
        <a href="${baseUrl}/login" style="background:#000000;color:#ffffff;padding:12px 26px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;font-size:12px;">Sign In Now</a>
      </div>
      <p style="color:#737373;font-size:12px;margin-bottom:0;">If you didn't make this change, contact us immediately at <a href="mailto:${SUPPORT_EMAIL}" style="color:#171717;">${SUPPORT_EMAIL}</a>.</p>
    `,
  });

export const emailVerificationHTML = (name, verificationLink) =>
  vestroEmailShell({
    badge: 'Account Verification',
    title: 'Verify Your Email',
    subtitle: `Welcome to Vestro Wear House, ${name || 'Member'}`,
    bodyHtml: `
      <p style="margin-top:0;">Thanks for signing up! Please confirm your email address to activate full account access.</p>
      <div style="text-align:center;margin:28px 0;">
        <a href="${escapeHtml(verificationLink)}" style="background:#000000;color:#ffffff;padding:13px 28px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;font-size:12px;">Verify Email Address</a>
      </div>
      <p style="color:#737373;font-size:12px;margin-bottom:0;">If you didn't create an account, you can safely ignore this email.</p>
    `,
  });

export const loginWelcomeEmailHTML = (name, loginTime, device, ipAddress) =>
  vestroEmailShell({
    badge: 'Account Activity',
    title: `Welcome Back, ${name || 'Member'}`,
    subtitle: 'Your Vestro Wear House sign-in was successful',
    bodyHtml: `
      <div style="background:#fafafa;border:1px solid #e5e5e5;border-left:4px solid #000000;padding:16px;border-radius:6px;margin-bottom:18px;">
        <p style="margin:4px 0;"><strong>Login Time:</strong> ${escapeHtml(loginTime || new Date().toLocaleString())}</p>
        <p style="margin:4px 0;"><strong>Device:</strong> ${escapeHtml(device || 'Unknown')}</p>
        <p style="margin:4px 0;"><strong>IP Address:</strong> ${escapeHtml(ipAddress || 'Not available')}</p>
      </div>
      <p style="color:#525252;font-size:13px;">If you do not recognize this sign-in, please reset your password immediately.</p>
      <div style="text-align:center;margin:24px 0 6px;">
        <a href="${baseUrl}/shop" style="background:#000000;color:#ffffff;padding:12px 26px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;font-size:12px;">Continue Shopping</a>
      </div>
    `,
  });

export const orderConfirmationEmailHTML = (order = {}) => {
  const addr = order.shipping_address || {};
  const customerName = addr.fullName || addr.recipientName || 'Valued Customer';
  const orderNumber = order.order_number || order.orderNumber || `#${String(order.id || '').slice(0, 8)}`;
  const items = Array.isArray(order.items) ? order.items : [];
  const paymentLabel = String(order.payment_method || 'cod').toUpperCase() === 'BKASH' ? 'bKash' : 'Cash on Delivery (COD)';

  const itemsRows = items
    .map((item) => {
      const qty = Math.max(1, Number(item.quantity || item.qty || 1));
      const price = Number(item.price || item.sellingPrice || 0);
      const attrs = item.selectedAttributes || item.attributes || {};
      const variantText =
        typeof attrs === 'object' && attrs
          ? Object.values(attrs).filter(Boolean).join(' / ')
          : '';
      return `
        <tr>
          <td style="padding:10px 0;border-bottom:1px solid #f0f0f0;font-size:13px;">
            <strong style="color:#171717;">${escapeHtml(item.name || 'Item')}</strong>
            ${variantText ? `<div style="color:#737373;font-size:11px;">${escapeHtml(variantText)}</div>` : ''}
          </td>
          <td style="padding:10px 8px;border-bottom:1px solid #f0f0f0;font-size:13px;text-align:center;color:#525252;">x${qty}</td>
          <td style="padding:10px 0;border-bottom:1px solid #f0f0f0;font-size:13px;text-align:right;font-weight:700;color:#171717;">${formatTaka(price * qty)}</td>
        </tr>
      `;
    })
    .join('');

  return vestroEmailShell({
    badge: `Order Confirmed • ${orderNumber}`,
    title: 'Thank You For Your Order',
    subtitle: `Order ${orderNumber} has been received`,
    bodyHtml: `
      <p style="margin-top:0;">Hi <strong>${escapeHtml(customerName)}</strong>,</p>
      <p>We have received your order and our team is preparing it for dispatch.</p>

      <div style="background:#fafafa;border:1px solid #e5e5e5;border-radius:8px;padding:16px;margin:18px 0;">
        <p style="margin:0 0 8px 0;font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.12em;color:#737373;">Order Summary</p>
        <table width="100%" cellpadding="0" cellspacing="0">
          ${itemsRows}
        </table>
        <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px;font-size:13px;">
          <tr>
            <td style="padding:3px 0;color:#525252;">Subtotal</td>
            <td style="padding:3px 0;text-align:right;">${formatTaka(order.subtotal)}</td>
          </tr>
          <tr>
            <td style="padding:3px 0;color:#525252;">Delivery (${escapeHtml(addr.deliveryZoneName || addr.district || 'Courier')})</td>
            <td style="padding:3px 0;text-align:right;">${Number(order.shipping_cost || 0) === 0 ? 'FREE' : formatTaka(order.shipping_cost)}</td>
          </tr>
          ${
            Number(order.discount || 0) > 0
              ? `<tr><td style="padding:3px 0;color:#16a34a;">Discount${order.coupon_code ? ` (${escapeHtml(order.coupon_code)})` : ''}</td><td style="padding:3px 0;text-align:right;color:#16a34a;">-${formatTaka(order.discount)}</td></tr>`
              : ''
          }
          <tr>
            <td style="padding:10px 0 0;border-top:1px solid #d4d4d4;font-weight:900;font-size:15px;color:#000;">Total</td>
            <td style="padding:10px 0 0;border-top:1px solid #d4d4d4;text-align:right;font-weight:900;font-size:15px;color:#000;">${formatTaka(order.total)}</td>
          </tr>
        </table>
      </div>

      <div style="background:#ffffff;border:1px solid #e5e5e5;border-radius:8px;padding:14px 16px;font-size:13px;margin-bottom:22px;">
        <p style="margin:0 0 6px 0;"><strong>Payment Method:</strong> ${escapeHtml(paymentLabel)}</p>
        <p style="margin:0 0 6px 0;"><strong>Phone:</strong> ${escapeHtml(addr.phone || '')}</p>
        <p style="margin:0;"><strong>Delivery Address:</strong> ${escapeHtml([addr.address, addr.district, addr.division].filter(Boolean).join(', '))}</p>
      </div>

      <div style="text-align:center;margin:24px 0 6px;">
        <a href="${baseUrl}/track-order?order=${encodeURIComponent(orderNumber)}" style="background:#000000;color:#ffffff;padding:13px 28px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;font-size:12px;">Track Your Order</a>
      </div>
    `,
  });
};

const ORDER_STATUS_META = {
  confirmed: {
    label: 'Order Confirmed',
    headline: 'Your Order Has Been Confirmed',
    note: 'Your order is confirmed and scheduled for packing at our Dhaka warehouse.',
  },
  processing: {
    label: 'Packing in Progress',
    headline: 'Your Order Is Being Packed',
    note: 'Our fulfillment team is quality-checking and packing your items.',
  },
  shipped: {
    label: 'Dispatched via Courier',
    headline: 'Your Parcel Is On The Way!',
    note: 'Your order has been handed over to our delivery partner.',
  },
  delivered: {
    label: 'Delivered',
    headline: 'Your Order Has Been Delivered',
    note: 'Thank you for shopping with Vestro Wear House. Enjoy your new pieces!',
  },
  cancelled: {
    label: 'Order Cancelled',
    headline: 'Your Order Has Been Cancelled',
    note: 'This order has been cancelled. If you have questions or already paid via bKash, contact support.',
  },
};

export const orderStatusEmailHTML = (order = {}, rawStatus = '') => {
  const statusKey = String(rawStatus || order.status || '').toLowerCase();
  const meta = ORDER_STATUS_META[statusKey] || {
    label: statusKey ? statusKey.toUpperCase() : 'ORDER UPDATE',
    headline: 'Order Status Updated',
    note: `Your order status has been updated to ${statusKey || 'updated'}.`,
  };
  const addr = order.shipping_address || {};
  const customerName = addr.fullName || addr.recipientName || 'Valued Customer';
  const orderNumber = order.order_number || order.orderNumber || `#${String(order.id || '').slice(0, 8)}`;

  return vestroEmailShell({
    badge: `${orderNumber} • ${meta.label}`,
    title: meta.headline,
    subtitle: `Order Reference: ${orderNumber}`,
    bodyHtml: `
      <p style="margin-top:0;">Hi <strong>${escapeHtml(customerName)}</strong>,</p>
      <p>${escapeHtml(meta.note)}</p>
      <div style="background:#fafafa;border:1px solid #e5e5e5;border-radius:8px;padding:16px;margin:18px 0;font-size:13px;">
        <p style="margin:4px 0;"><strong>Order Number:</strong> ${escapeHtml(orderNumber)}</p>
        <p style="margin:4px 0;"><strong>Current Status:</strong> ${escapeHtml(meta.label)}</p>
        <p style="margin:4px 0;"><strong>Order Total:</strong> ${formatTaka(order.total)}</p>
      </div>
      <div style="text-align:center;margin:24px 0 6px;">
        <a href="${baseUrl}/track-order?order=${encodeURIComponent(orderNumber)}" style="background:#000000;color:#ffffff;padding:13px 28px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;font-size:12px;">View Live Status</a>
      </div>
    `,
  });
};

export const contactConfirmationEmailHTML = ({ name, subject } = {}) =>
  vestroEmailShell({
    badge: 'Customer Support',
    title: 'Message Received',
    subtitle: 'We will get back to you shortly',
    bodyHtml: `
      <p style="margin-top:0;">Hi <strong>${escapeHtml(name || 'Customer')}</strong>,</p>
      <p>Thank you for contacting <strong>Vestro Wear House</strong>. Our support team has received your inquiry${subject ? ` regarding <em>"${escapeHtml(subject)}"</em>` : ''} and will reply soon.</p>
      <p style="color:#525252;font-size:13px;">For urgent delivery updates, you can also track your order directly or message us via live chat.</p>
      <div style="text-align:center;margin:24px 0 6px;">
        <a href="${baseUrl}/track-order" style="background:#000000;color:#ffffff;padding:12px 26px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;font-size:12px;">Track Order</a>
      </div>
    `,
  });

export const returnRequestEmailHTML = ({ returnNumber, orderNumber, customerName, reason } = {}) =>
  vestroEmailShell({
    badge: 'Returns & Exchange',
    title: 'Request Submitted',
    subtitle: `Reference: ${returnNumber || ''}`,
    bodyHtml: `
      <p style="margin-top:0;">Hi <strong>${escapeHtml(customerName || 'Customer')}</strong>,</p>
      <p>We have received your return/exchange request for order <strong>${escapeHtml(orderNumber || '')}</strong>.</p>
      <div style="background:#fafafa;border:1px solid #e5e5e5;border-radius:8px;padding:16px;margin:18px 0;font-size:13px;">
        <p style="margin:4px 0;"><strong>Request ID:</strong> ${escapeHtml(returnNumber || 'Pending')}</p>
        <p style="margin:4px 0;"><strong>Order Number:</strong> ${escapeHtml(orderNumber || '')}</p>
        <p style="margin:4px 0;"><strong>Reason:</strong> ${escapeHtml(reason || '')}</p>
      </div>
      <p style="color:#525252;font-size:13px;">Our quality-check team will review your request and follow up shortly.</p>
    `,
  });

export const adminWebmailHTML = ({ subject, message } = {}) =>
  vestroEmailShell({
    badge: 'Customer Care & Support',
    title: subject || 'Vestro Wear House Support',
    bodyHtml: `
      <div style="font-size:14px;color:#262626;line-height:1.7;">
        ${message || ''}
      </div>
    `,
  });
