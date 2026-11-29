'use client';

import { memo, useEffect, useMemo, useState, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const defaultFashionBanners = [
  {
    id: 'vestro-hero-1',
    kicker: 'BANGLADESH',
    title: 'VESTRO',
    subtitle: 'WEAR HOUSE',
    description: 'Shoes and clothing. One shop.',
    image: 'https://images.unsplash.com/photo-1509631179647-0177331693ae?q=80&w=1200&auto=format&fit=crop',
    link: '/shop',
    primaryCta: 'Shop all',
    secondaryCta: 'New arrival',
    secondaryLink: '/new',
  },
  {
    id: 'vestro-hero-2',
    kicker: 'STREET ARCHIVE',
    title: 'OVERSIZED',
    subtitle: 'HEAVYWEIGHT FLEECE',
    description: 'Crafted with 380 GSM French terry & relaxed boxy cuts.',
    image: 'https://images.unsplash.com/photo-1556905055-8f358a7a47b2?q=80&w=1200&auto=format&fit=crop',
    link: '/category/hoodies-sweats',
    primaryCta: 'Shop hoodies',
    secondaryCta: 'New arrival',
    secondaryLink: '/new',
  },
  {
    id: 'vestro-hero-3',
    kicker: 'AUTUMN / WINTER',
    title: 'URBAN CUTS',
    subtitle: 'JACKETS & TEES',
    description: 'Modern silhouettes designed for daily rotation in Dhaka.',
    image: 'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?q=80&w=1200&auto=format&fit=crop',
    link: '/category/t-shirts',
    primaryCta: 'Shop tees',
    secondaryCta: 'New arrival',
    secondaryLink: '/new',
  },
];

function HeroBanner({ banners: incomingBanners = [], autoPlayInterval = 6000 }) {
  const banners = useMemo(() => {
    if (Array.isArray(incomingBanners) && incomingBanners.length > 0) {
      return incomingBanners
        .map((b) => ({
          id: b._id || b.id,
          kicker: b.badge || 'BANGLADESH',
          title: b.title || 'VESTRO',
          subtitle: b.subtitle || 'WEAR HOUSE',
          description: b.description || 'Shoes and clothing. One shop.',
          image: b.image,
          link: b.link || '/shop',
          primaryCta: b.button_text || 'Shop all',
          secondaryCta: 'New arrival',
          secondaryLink: '/new',
        }))
        .filter((b) => Boolean(b.image));
    }
    return defaultFashionBanners;
  }, [incomingBanners]);

  const [currentSlide, setCurrentSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartXRef = useRef(null);

  useEffect(() => {
    if (banners.length <= 1 || isPaused) return;
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % banners.length);
    }, autoPlayInterval);
    return () => clearInterval(timer);
  }, [banners.length, autoPlayInterval, isPaused]);

  const goToPrev = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setCurrentSlide((prev) => (prev - 1 + banners.length) % banners.length);
  };

  const goToNext = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setCurrentSlide((prev) => (prev + 1) % banners.length);
  };

  const handleTouchStart = (e) => {
    touchStartXRef.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e) => {
    if (touchStartXRef.current === null) return;
    const touchEndX = e.changedTouches[0].clientX;
    const diff = touchStartXRef.current - touchEndX;
    if (diff > 50) {
      goToNext();
    } else if (diff < -50) {
      goToPrev();
    }
    touchStartXRef.current = null;
  };

  const activeBanner = banners[currentSlide] || banners[0];

  return (
    <section className="w-full bg-white pt-1.5 sm:pt-4 pb-3 sm:pb-8">
      {/* Contained, sleek luxury hero card with balanced height */}
      <div className="max-w-[1240px] mx-auto px-3 sm:px-6">
        <div 
          className="relative rounded-2xl md:rounded-3xl overflow-hidden bg-[#141414] border border-neutral-800 shadow-xl"
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <div className="grid grid-cols-1 md:grid-cols-12 items-stretch min-h-0 md:h-[400px] lg:h-[430px]">
            
            {/* Left Side: Brand Identity & Dual Action Buttons (~44% width) */}
            <div className="md:col-span-5 relative bg-[#141414] px-4 py-4 sm:p-7 md:p-8 lg:p-11 flex flex-col justify-center text-white overflow-hidden order-2 md:order-1">
              
              {/* Subtle V-Wing Watermark in Background */}
              <div className="absolute right-[-15%] bottom-[-15%] w-[200px] h-[200px] md:w-[280px] md:h-[280px] pointer-events-none opacity-[0.035] select-none text-white">
                <svg viewBox="0 0 100 100" fill="currentColor" className="w-full h-full">
                  <path d="M15 15 L50 90 L85 15 L65 15 L50 60 L35 15 Z" />
                </svg>
              </div>

              {/* Top Kicker */}
              <span className="text-[9px] sm:text-[11px] font-bold tracking-[0.24em] md:tracking-[0.28em] text-neutral-400 uppercase mb-1 md:mb-2 block">
                {activeBanner.kicker || 'BANGLADESH'}
              </span>

              {/* Main Headline / Brand Title */}
              <h1 className="text-xl sm:text-3xl lg:text-5xl font-black uppercase tracking-tight text-white leading-tight md:leading-none">
                {activeBanner.title || 'VESTRO'}
              </h1>

              {/* Subtitle Label */}
              <p className="text-[10px] sm:text-xs md:text-[13px] font-bold tracking-[0.2em] md:tracking-[0.3em] uppercase text-neutral-400 mt-0.5 md:mt-1 mb-2 md:mb-3 line-clamp-2 md:line-clamp-none">
                {activeBanner.subtitle || 'WEAR HOUSE'}
              </p>

              {/* Tagline / Subtitle description */}
              <p className="hidden sm:block text-xs sm:text-[13px] text-neutral-300 max-w-sm mb-4 md:mb-6 leading-relaxed font-normal">
                {activeBanner.description || 'Shoes and clothing. One shop.'}
              </p>

              {/* Dual Action Buttons */}
              <div className="flex flex-wrap items-center gap-2 sm:gap-3 z-10 mt-1 md:mt-0">
                <Link
                  href={activeBanner.link || '/shop'}
                  className="px-4 py-1.5 sm:px-6 sm:py-2.5 rounded-full bg-white text-black text-[11px] sm:text-xs md:text-[13px] font-bold uppercase tracking-wider hover:bg-neutral-200 active:scale-95 transition-all text-center shadow-md cursor-pointer"
                >
                  {activeBanner.primaryCta || 'Shop all'}
                </Link>
                <Link
                  href={activeBanner.secondaryLink || '/new'}
                  className="px-4 py-1.5 sm:px-6 sm:py-2.5 rounded-full border border-neutral-600 hover:border-white text-white text-[11px] sm:text-xs md:text-[13px] font-semibold uppercase tracking-wider hover:bg-white/10 active:scale-95 transition-all text-center cursor-pointer"
                >
                  {activeBanner.secondaryCta || 'New arrival'}
                </Link>
              </div>
            </div>

            {/* Right Side: Model Photograph (~56% width) */}
            <div className="md:col-span-7 relative h-[165px] sm:h-[210px] md:h-auto md:min-h-full w-full overflow-hidden bg-neutral-900 order-1 md:order-2">
              {banners.map((b, idx) => {
                const isActive = idx === currentSlide;
                return (
                  <div
                    key={b.id || idx}
                    className={`absolute inset-0 transition-opacity duration-700 ease-in-out ${
                      isActive ? 'opacity-100 z-10' : 'opacity-0 pointer-events-none z-0'
                    }`}
                  >
                    <Image
                      src={b.image}
                      alt={b.title || 'Vestro Streetwear Apparel'}
                      fill
                      priority={idx === 0}
                      className="object-cover object-top md:object-center"
                      sizes="(max-width: 768px) 100vw, 700px"
                    />

                    {/* Left subtle shadow blend for seamless transition with branding card */}
                    <div className="hidden md:block absolute inset-y-0 left-0 w-12 bg-gradient-to-r from-[#141414] to-transparent pointer-events-none z-10" />
                  </div>
                );
              })}

              {/* Sleek Carousel Indicators & Controls */}
              {banners.length > 1 && (
                <div className="absolute bottom-2.5 right-2.5 sm:bottom-4 sm:right-4 z-20 flex items-center gap-1.5 bg-black/60 backdrop-blur-md px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-full border border-white/15 shadow-md">
                  <button
                    onClick={goToPrev}
                    aria-label="Previous slide"
                    className="text-white/70 hover:text-white transition-colors p-0.5 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>

                  <div className="flex items-center gap-1 px-1">
                    {banners.map((_, i) => (
                      <button
                        key={i}
                        onClick={() => setCurrentSlide(i)}
                        aria-label={`Slide ${i + 1}`}
                        className={`block rounded-full transition-all cursor-pointer ${
                          i === currentSlide ? 'w-3.5 h-1 bg-white' : 'w-1 h-1 bg-white/40 hover:bg-white/70'
                        }`}
                      />
                    ))}
                  </div>

                  <button
                    onClick={goToNext}
                    aria-label="Next slide"
                    className="text-white/70 hover:text-white transition-colors p-0.5 cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

          </div>
        </div>
      </div>
    </section>
  );
}

export default memo(HeroBanner);
