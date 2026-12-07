import Link from 'next/link';
import BrandLogo from './BrandLogo';
import { Instagram, Facebook, Youtube, Phone, Mail, MapPin } from 'lucide-react';

const DEFAULT_FOOTER_SETTINGS = {
  site_name: 'Vestro Wear House',
  site_tagline:
    'Contemporary streetwear silhouettes crafted with heavyweight combed cotton.',
  email: 'support@vestrowearhouse.com',
  phone: '+880 1345-447500',
  address: 'Dhaka, Bangladesh',
  facebook_url: 'https://www.facebook.com/vestrowearhouse',
  instagram_url: 'https://www.instagram.com/vestrowearhouse',
  youtube_url: 'https://www.youtube.com/@vestrowearhouse',
};

export default function Footer({ settings: incomingSettings = null }) {
  const settings = { ...DEFAULT_FOOTER_SETTINGS, ...(incomingSettings || {}) };
  const siteName = settings.site_name || DEFAULT_FOOTER_SETTINGS.site_name;
  const tagline = settings.site_tagline || DEFAULT_FOOTER_SETTINGS.site_tagline;

  return (
    <footer id="site-footer" className="bg-black text-zinc-300 border-t border-zinc-800/80 mt-12 sm:mt-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        
        {/* 1. Brand & Socials */}
        <div className="lg:col-span-4 space-y-3">
          <BrandLogo size="md" textColor="text-white" logoSrc={settings.logo_url} siteName={siteName} />
          <p className="text-xs leading-relaxed text-zinc-400 max-w-sm">
            {tagline}
          </p>
          <div className="flex items-center gap-2.5 pt-1">
            {settings.facebook_url && settings.facebook_url !== '#' && (
              <a
                href={settings.facebook_url}
                target="_blank"
                rel="noopener noreferrer"
                className="w-8 h-8 rounded-full bg-zinc-900 border border-zinc-800 hover:bg-white hover:text-black hover:border-white flex items-center justify-center transition-all"
                aria-label="Facebook"
              >
                <Facebook className="w-3.5 h-3.5" />
              </a>
            )}
            {settings.instagram_url && settings.instagram_url !== '#' && (
              <a
                href={settings.instagram_url}
                target="_blank"
                rel="noopener noreferrer"
                className="w-8 h-8 rounded-full bg-zinc-900 border border-zinc-800 hover:bg-white hover:text-black hover:border-white flex items-center justify-center transition-all"
                aria-label="Instagram"
              >
                <Instagram className="w-3.5 h-3.5" />
              </a>
            )}
            {settings.youtube_url && settings.youtube_url !== '#' && (
              <a
                href={settings.youtube_url}
                target="_blank"
                rel="noopener noreferrer"
                className="w-8 h-8 rounded-full bg-zinc-900 border border-zinc-800 hover:bg-white hover:text-black hover:border-white flex items-center justify-center transition-all"
                aria-label="Youtube"
              >
                <Youtube className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>

        {/* 2. Shop & Support Links (side-by-side even on mobile) */}
        <div className="lg:col-span-5 grid grid-cols-2 gap-6">
          <div>
            <p className="text-[11px] font-bold tracking-[0.2em] uppercase text-white mb-3">Shop</p>
            <ul className="space-y-2 text-xs text-zinc-400">
              <li><Link href="/new" className="hover:text-white transition-colors">New Drops</Link></li>
              <li><Link href="/shop" className="hover:text-white transition-colors">All Apparel</Link></li>
              <li><Link href="/category/t-shirts" className="hover:text-white transition-colors">T-Shirts</Link></li>
              <li><Link href="/category/cotton-hoodie" className="hover:text-white transition-colors">Hoodies</Link></li>
              <li><Link href="/category/cargo-pants" className="hover:text-white transition-colors">Cargos & Bottoms</Link></li>
            </ul>
          </div>

          <div>
            <p className="text-[11px] font-bold tracking-[0.2em] uppercase text-white mb-3">Customer Care</p>
            <ul className="space-y-2 text-xs text-zinc-400">
              <li><Link href="/track-order" className="hover:text-white transition-colors">Track Order</Link></li>
              <li><Link href="/delivery-policy" className="hover:text-white transition-colors">Shipping & COD</Link></li>
              <li><Link href="/return-policy" className="hover:text-white transition-colors">Returns & Exchange</Link></li>
              <li><Link href="/about" className="hover:text-white transition-colors">Brand Story</Link></li>
              <li><Link href="/contact" className="hover:text-white transition-colors">Contact Us</Link></li>
            </ul>
          </div>
        </div>

        {/* 3. Compact Direct Support Box */}
        <div className="lg:col-span-3 bg-zinc-900/70 border border-zinc-800 rounded-xl p-4 space-y-2.5">
          <p className="text-[11px] font-bold tracking-[0.2em] uppercase text-white">Support Desk</p>
          <a
            href={`tel:${settings.phone}`}
            className="flex items-center gap-2 text-xs font-bold text-white hover:underline"
          >
            <Phone className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            <span>{settings.phone}</span>
          </a>
          <a
            href={`mailto:${settings.email}`}
            className="flex items-center gap-2 text-xs text-zinc-300 hover:text-white hover:underline break-all"
          >
            <Mail className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            <span>{settings.email}</span>
          </a>
          {settings.address && (
            <p className="flex items-start gap-2 text-[11px] text-zinc-400 leading-snug">
              <MapPin className="w-3.5 h-3.5 text-zinc-400 shrink-0 mt-0.5" />
              <span>{settings.address}</span>
            </p>
          )}
          <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 pt-1 border-t border-zinc-800">
            Open Daily · 10 AM – 10 PM
          </p>
        </div>
      </div>

      {/* Compact Legal Bar */}
      <div className="border-t border-zinc-900 py-4 pb-20 lg:pb-4 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] tracking-[0.14em] uppercase text-zinc-400">
          <span>© 2026 {siteName.toUpperCase()} · ALL RIGHTS RESERVED</span>
          <div className="flex items-center gap-4">
            <Link href="/privacy" className="hover:text-white transition-colors">Privacy</Link>
            <Link href="/terms" className="hover:text-white transition-colors">Terms</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
