import { Resend } from 'resend';

const resend = new Resend(process.env.RESEND_API_KEY || 're_dummy_key_for_build');

export const FROM_EMAIL = process.env.FROM_EMAIL || 'Vestro Wear House <support@vestrowearhouse.shop>';
export const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || 'support@vestrowearhouse.shop';

export const sendEmail = async (to, subject, html, options = {}) => {
  try {
    if (!process.env.RESEND_API_KEY) {
      throw new Error('RESEND_API_KEY environment variable is required');
    }

    const recipients = Array.isArray(to) ? to : [to];
    const payload = {
      from: options.from || FROM_EMAIL,
      to: recipients,
      subject,
      html,
      reply_to: options.replyTo || SUPPORT_EMAIL,
    };
    if (options.text) {
      payload.text = options.text;
    }

    const { data, error } = await resend.emails.send(payload);
    if (error) {
      const err = new Error(error.message || 'Resend rejected the email request');
      err.statusCode = error.statusCode || error.name;
      throw err;
    }

    console.log('[Email] Sent via Resend:', data?.id || 'ok');
    return data;
  } catch (error) {
    console.error('[Email] Send error:', error?.message || error);
    throw error;
  }
};

export const sendWelcomeEmail = async (email, name) => {
  const { welcomeEmailHTML } = await import('./emailTemplates.js');
  const html = welcomeEmailHTML(name);
  return sendEmail(email, 'Welcome to Vestro Wear House!', html);
};

export const sendLoginWelcomeEmail = async (email, name, loginTime, device, ipAddress) => {
  const { loginWelcomeEmailHTML } = await import('./emailTemplates.js');
  const html = loginWelcomeEmailHTML(name, loginTime, device, ipAddress);
  return sendEmail(email, 'New Sign-In to Vestro Wear House', html);
};

export const sendOtpEmail = async (email, name, otp) => {
  const { otpEmailHTML } = await import('./emailTemplates.js');
  const html = otpEmailHTML(name, otp);
  return sendEmail(email, 'Your Password Reset Code - Vestro Wear House', html);
};

export const sendResetSuccessEmail = async (email, name) => {
  const { resetSuccessHTML } = await import('./emailTemplates.js');
  const html = resetSuccessHTML(name);
  return sendEmail(email, 'Password Updated - Vestro Wear House', html);
};

export const sendOrderConfirmationEmail = async (email, order) => {
  if (!email) return null;
  const { orderConfirmationEmailHTML } = await import('./emailTemplates.js');
  const orderNum = order?.order_number || order?.orderNumber || '';
  const html = orderConfirmationEmailHTML(order);
  return sendEmail(email, `Order Confirmed ${orderNum ? `(${orderNum}) ` : ''}- Vestro Wear House`, html);
};

export const sendOrderStatusEmail = async (email, order, status) => {
  if (!email) return null;
  const { orderStatusEmailHTML } = await import('./emailTemplates.js');
  const orderNum = order?.order_number || order?.orderNumber || '';
  const cleanStatus = String(status || order?.status || '').toUpperCase();
  const html = orderStatusEmailHTML(order, status);
  return sendEmail(email, `Order ${orderNum} Update: ${cleanStatus} - Vestro Wear House`, html);
};

export const sendContactConfirmationEmail = async (email, details) => {
  if (!email) return null;
  const { contactConfirmationEmailHTML } = await import('./emailTemplates.js');
  const html = contactConfirmationEmailHTML(details);
  return sendEmail(email, 'We Received Your Message - Vestro Wear House', html);
};

export const sendReturnConfirmationEmail = async (email, details) => {
  if (!email) return null;
  const { returnRequestEmailHTML } = await import('./emailTemplates.js');
  const html = returnRequestEmailHTML(details);
  return sendEmail(email, `Return/Exchange Request (${details?.returnNumber || ''}) - Vestro Wear House`, html);
};

export const sendAdminWebmailEmail = async ({ to, subject, message, plainText, replyTo } = {}) => {
  const { adminWebmailHTML } = await import('./emailTemplates.js');
  const html = adminWebmailHTML({ subject, message });
  const data = await sendEmail(to, subject, html, { text: plainText, replyTo });
  return {
    success: true,
    messageId: data?.id || null,
    from: FROM_EMAIL,
  };
};

export async function resolveOrderCustomerEmail(supabase, order) {
  const shippingEmail = String(order?.shipping_address?.email || '').trim();
  if (shippingEmail && shippingEmail.includes('@')) return shippingEmail;
  if (supabase && order?.user_id) {
    try {
      const { data } = await supabase
        .from('users')
        .select('email')
        .eq('id', order.user_id)
        .maybeSingle();
      if (data?.email) return String(data.email).trim();
    } catch {}
  }
  return '';
}

export default sendEmail;
