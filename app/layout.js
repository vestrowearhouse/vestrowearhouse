import './globals.css';
import { Inter } from 'next/font/google';
import { Suspense } from 'react';
import { AuthProvider } from './context/AuthContext';
import UserLayoutWrapper from './components/UserLayoutWrapper';
import dynamic from 'next/dynamic';
import CustomAnalytics from './components/CustomAnalytics';
import Script from 'next/script';
import { SITE_URL, getCachedSiteSettings, getCachedNavCategories } from '@/lib/siteSettings';

// নতুন Vestro AI বসানোর সুইচ।
// env দিলে সেটাই ব্যবহার হবে; না দিলে নিচের ডিফল্ট (Render-এ চলা বট) ব্যবহার হবে।
// বট বন্ধ করতে চাইলে এখানে '' করে দিন — তখন পুরনো AIChatbot ফিরে আসবে।
const AI_WIDGET_URL = (
  process.env.NEXT_PUBLIC_AI_WIDGET_URL || 'https://vestro-ai-pw59.onrender.com'
).replace(/\/+$/, '');

// Load Inter font with display:swap to prevent render blocking
// adjustFontFallback: true reduces CLS caused by font-swap by auto-adjusting
// the fallback font's metrics to match Inter as closely as possible
const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  preload: true,
  variable: '--font-inter',
  adjustFontFallback: true,
});

// Lazily load chatbot and non-critical helpers – they are never visible on first paint
const AIChatbot = dynamic(() => import('./components/AIChatbot'), { ssr: false });
const WhatsAppFloatingButton = dynamic(() => import('./components/WhatsAppFloatingButton'), { ssr: false });
const ServiceWorkerRegister = dynamic(() => import('./components/ServiceWorkerRegister'), { ssr: false });
const ChunkErrorHandler = dynamic(() => import('./components/ChunkErrorHandler'), { ssr: false });

// Cache the layout for 1 hour - invalidated immediately via revalidateTag('site-settings')
export const revalidate = 3600;

export async function generateMetadata() {
  const settings = await getCachedSiteSettings().catch(() => null);
  const siteName = settings?.site_name || 'Vestro Wear House';
  const defaultTitle = settings?.seo_title || `${siteName} - Premium Fashion & Lifestyle Destination`;
  const description =
    settings?.meta_description ||
    settings?.site_tagline ||
    'Explore premium clothing, fashion, streetwear, and lifestyle apparel at Vestro Wear House. Fast nationwide delivery and secure checkout.';
  const keywords =
    settings?.seo_keywords ||
    'vestro wear house, fashion, apparel, clothing, streetwear, lifestyle, online shopping, Bangladesh';

  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: defaultTitle,
      template: `%s | ${siteName}`,
    },
    description,
    keywords,
    authors: [{ name: siteName }],
    creator: siteName,
    publisher: siteName,
    formatDetection: { email: false, address: false, telephone: false },
    alternates: {
      canonical: SITE_URL,
    },
    manifest: '/manifest.json',
    icons: {
      icon: [
        { url: '/tab-icon.png?v=circle-v1', sizes: '32x32', type: 'image/png' },
        { url: '/tab-icon.png?v=circle-v1', sizes: '16x16', type: 'image/png' },
        { url: '/tab-icon.png?v=circle-v1', sizes: '192x192', type: 'image/png' },
        { url: '/tab-icon.png?v=circle-v1', sizes: '512x512', type: 'image/png' },
      ],
      shortcut: '/tab-icon.png?v=circle-v1',
      apple: [
        { url: '/tab-icon.png?v=circle-v1', sizes: '180x180', type: 'image/png' },
      ],
    },
    appleWebApp: {
      capable: true,
      statusBarStyle: 'default',
      title: siteName,
    },
    other: {
      'mobile-web-app-capable': 'yes',
    },
    openGraph: {
      title: defaultTitle,
      description,
      url: SITE_URL,
      siteName,
      locale: 'en_US',
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title: siteName,
      description,
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        'max-video-preview': -1,
        'max-image-preview': 'large',
        'max-snippet': -1,
      },
    },
  };
}

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: '#000000',
};

export default async function RootLayout({ children }) {
  const [rawSettings, initialCategories] = await Promise.all([
    getCachedSiteSettings().catch(() => null),
    getCachedNavCategories().catch(() => []),
  ]);
  const footerSettings = rawSettings
    ? {
      site_name: rawSettings.site_name,
      site_tagline: rawSettings.site_tagline,
      email: rawSettings.email,
      phone: rawSettings.phone,
      address: rawSettings.address,
      facebook_url: rawSettings.facebook_url,
      instagram_url: rawSettings.instagram_url,
      youtube_url: rawSettings.youtube_url,
      whatsapp_url: rawSettings.whatsapp_url,
      logo_url: rawSettings.logo_url,
      free_shipping_threshold: rawSettings.free_shipping_threshold,
    }
    : null;

  return (
    <html lang="en" className={inter.variable}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="Content-Type" content="text/html; charset=utf-8" />
        {/* Resource hints — connect early only to active image CDN */}
        <link rel="preconnect" href="https://res.cloudinary.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://res.cloudinary.com" />
        <link rel="dns-prefetch" href="https://lh3.googleusercontent.com" />
        {/* Force browser to fetch the new pure white circle bg + black V logo favicon */}
        <link rel="icon" type="image/png" sizes="32x32" href="/tab-icon.png?v=circle-v1" />
        <link rel="icon" type="image/png" sizes="16x16" href="/tab-icon.png?v=circle-v1" />
        <link rel="shortcut icon" href="/tab-icon.png?v=circle-v1" />
        <link rel="apple-touch-icon" sizes="180x180" href="/tab-icon.png?v=circle-v1" />
        {/*
          NOTE: Do NOT manually preload the hero image here.
          Next.js automatically adds the correct /_next/image preload
          when priority={true} is set on the <Image> component in HeroBanner.jsx.
        */}
      </head>
      <body>
        <AuthProvider>
          <UserLayoutWrapper footerSettings={footerSettings} initialCategories={initialCategories}>
            <main className="min-h-screen pb-16 md:pb-0">
              {children}
            </main>
          </UserLayoutWrapper>
          {AI_WIDGET_URL ? (
            <Script
              src={`${AI_WIDGET_URL}/widget.js`}
              data-api={AI_WIDGET_URL}
              data-title="Vestro Wear House"
              data-color="#0f172a"
              data-welcome="আসসালামু আলাইকুম! 👋 Vestro Wear House-এর সহকারী বলছি। পণ্য, দাম, ডেলিভারি বা অর্ডার — কী জানতে চান?"
              strategy="lazyOnload"
            />
          ) : (
            <AIChatbot />
          )}
          <WhatsAppFloatingButton initialWhatsappUrl={rawSettings?.whatsapp_url || ''} />
        </AuthProvider>
        <Suspense fallback={null}>
          <CustomAnalytics />
        </Suspense>
        <ChunkErrorHandler />
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
