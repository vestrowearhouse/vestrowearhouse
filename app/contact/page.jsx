import { Mail, Phone, MapPin } from 'lucide-react';
import { getMergedSiteSettings } from '@/lib/siteSettings';
import ContactFormClient from '../components/ContactFormClient';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Contact Us | Vestro Wear House',
  description: 'Contact Vestro Wear House for order help, size consultation, and customer support.',
};

export default async function ContactPage() {
  const settings = await getMergedSiteSettings();

  return (
    <div className="min-h-screen bg-[#f2f2ef]">
      {/* Hero Header */}
      <div className="border-b border-neutral-200 bg-white py-14 sm:py-20 text-center shadow-[0_1px_4px_rgba(0,0,0,0.03)]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6">
          <p className="text-[11px] font-bold tracking-[0.26em] uppercase text-neutral-400 mb-2">
            HELP & INQUIRIES
          </p>
          <h1 className="text-3xl sm:text-5xl font-black uppercase tracking-tight text-neutral-900">
            CONTACT US
          </h1>
          <p className="text-xs sm:text-sm text-neutral-500 mt-3 max-w-lg mx-auto">
            Our support team is on standby 10:00 AM – 10:00 PM daily for size consultation, order status, and exchanges.
          </p>
        </div>
      </div>

      {/* Contact Content */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
        <div className="grid md:grid-cols-2 gap-10 sm:gap-14">

          {/* Contact Details */}
          <div className="space-y-8">
            <div>
              <h2 className="text-xl font-black uppercase tracking-wider text-neutral-900 mb-2">
                Get In Touch
              </h2>
              <p className="text-xs text-neutral-500">
                Reach out directly via WhatsApp for fastest instant response or email us for order modifications.
              </p>
            </div>

            <div className="space-y-6 border border-neutral-200 bg-white p-6 sm:p-8 shadow-xs">
              <div className="flex items-start gap-4">
                <div className="p-3 bg-black text-white">
                  <Phone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-900">Phone & WhatsApp</h3>
                  <a
                    href={settings.whatsapp_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-semibold text-neutral-700 hover:text-black transition-colors block mt-0.5"
                  >
                    {settings.phone}
                  </a>
                </div>
              </div>

              <div className="flex items-start gap-4">
                <div className="p-3 bg-black text-white">
                  <Mail className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-900">Email Inquiries</h3>
                  <a
                    href={`mailto:${settings.email}`}
                    className="text-sm font-semibold text-neutral-700 hover:text-black transition-colors block mt-0.5"
                  >
                    {settings.email}
                  </a>
                </div>
              </div>

              <div className="flex items-start gap-4">
                <div className="p-3 bg-black text-white">
                  <MapPin className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-900">Warehouse Address</h3>
                  <p className="text-sm text-neutral-700 mt-0.5">
                    {settings.address}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Contact Form */}
          <div className="border border-neutral-200 p-6 sm:p-8 bg-white shadow-xs">
            <h2 className="text-xl font-black uppercase tracking-wider text-neutral-900 mb-2">
              Send A Message
            </h2>
            <p className="text-xs text-neutral-500 mb-6">
              Fill out the form below and we will get back to you shortly.
            </p>
            <ContactFormClient />
          </div>

        </div>
      </div>
    </div>
  );
}
