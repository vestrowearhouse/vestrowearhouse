'use client';

import { useState } from 'react';
import { Loader2, CheckCircle2, AlertCircle } from 'lucide-react';

export default function ContactFormClient() {
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    message: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState({ type: '', text: '' });

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (status.type === 'error') setStatus({ type: '', text: '' });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setStatus({ type: '', text: '' });

    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.success) {
        setStatus({
          type: 'success',
          text: data.message || 'Your message has been sent! We will get back to you soon.',
        });
        setForm({ name: '', email: '', phone: '', message: '' });
      } else {
        setStatus({
          type: 'error',
          text: data.error || 'Failed to send message. Please check your details and try again.',
        });
      }
    } catch {
      setStatus({
        type: 'error',
        text: 'Network error. Please try again or reach us on WhatsApp.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {status.text && (
        <div
          className={`p-3.5 border text-xs font-semibold flex items-start gap-2.5 ${
            status.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {status.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          )}
          <span>{status.text}</span>
        </div>
      )}

      <div>
        <label className="block text-xs font-bold uppercase tracking-wider text-neutral-800 mb-1">
          Your Name <span className="text-red-500">*</span>
        </label>
        <input
          type="text"
          name="name"
          value={form.name}
          onChange={handleChange}
          required
          disabled={submitting}
          className="w-full px-4 py-2.5 bg-white border border-neutral-300 text-xs font-semibold text-neutral-900 focus:border-black focus:outline-none disabled:opacity-60"
          placeholder="FULL NAME"
        />
      </div>

      <div>
        <label className="block text-xs font-bold uppercase tracking-wider text-neutral-800 mb-1">
          Email Address
        </label>
        <input
          type="email"
          name="email"
          value={form.email}
          onChange={handleChange}
          disabled={submitting}
          className="w-full px-4 py-2.5 bg-white border border-neutral-300 text-xs font-semibold text-neutral-900 focus:border-black focus:outline-none disabled:opacity-60"
          placeholder="YOUR@EMAIL.COM"
        />
      </div>

      <div>
        <label className="block text-xs font-bold uppercase tracking-wider text-neutral-800 mb-1">
          Phone Number
        </label>
        <input
          type="tel"
          name="phone"
          value={form.phone}
          onChange={handleChange}
          disabled={submitting}
          className="w-full px-4 py-2.5 bg-white border border-neutral-300 text-xs font-semibold text-neutral-900 focus:border-black focus:outline-none disabled:opacity-60"
          placeholder="01XXXXXXXXX"
        />
      </div>

      <div>
        <label className="block text-xs font-bold uppercase tracking-wider text-neutral-800 mb-1">
          Message <span className="text-red-500">*</span>
        </label>
        <textarea
          rows={4}
          name="message"
          value={form.message}
          onChange={handleChange}
          required
          disabled={submitting}
          className="w-full px-4 py-2.5 bg-white border border-neutral-300 text-xs font-semibold text-neutral-900 focus:border-black focus:outline-none disabled:opacity-60"
          placeholder="WRITE YOUR INQUIRY..."
        />
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="w-full py-3.5 bg-black text-white text-xs font-bold uppercase tracking-[0.2em] hover:bg-neutral-800 transition-colors disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
      >
        {submitting ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Sending...</span>
          </>
        ) : (
          'Send Message'
        )}
      </button>
    </form>
  );
}
