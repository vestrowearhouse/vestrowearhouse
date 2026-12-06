'use client';

import { memo, useEffect, useMemo, useState, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ChevronLeft, ChevronRight, ArrowRight } from 'lucide-react';

const defaultFashionBanners = [
  {
    id: 'vestro-hero-1',
    kicker: 'BANGLADESH · DROP 01',
    title: 'NEW DROP: VESTRO ESSENTIALS',
    subtitle: '',
    description: 'Discover the latest streetwear silhouettes crafted with premium heavyweight cotton.',
    image: 'https://images.unsplash.com/photo-1509631179647-0177331693ae?q=80&w=1200&auto=format&fit=crop',
    link: '/shop',
    primaryCta: 'Explore Collection',
    secondaryCta: 'New Arrival',
    secondaryLink: '/new',
  },
  {
    id: 'vestro-hero-2',
    kicker: 'STREET ARCHIVE',
    title: 'OVERSIZED HEAVYWEIGHT FLEECE',
    subtitle: '',
    description: 'Crafted with 380 GSM French terry and relaxed boxy cuts for daily rotation.',
    image: 'https://images.unsplash.com/photo-1556905055-8f358a7a47b2?q=80&w=1200&auto=format&fit=crop',
    link: '/category/hoodies-sweats',
    primaryCta: 'Shop Hoodies',
    secondaryCta: 'New Arrival',
    secondaryLink: '/new',
  },
  {
    id: 'vestro-hero-3',
    kicker: 'SEASONAL EDIT',
    title: 'URBAN CUTS: TEES & OUTERWEAR',
    subtitle: '',
    description: 'Minimalist silhouettes engineered for crisp comfort and effortless layering.',
    image: 'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?q=80&w=1200&auto=format&fit=crop',
    link: '/category/t-shirts',
    primaryCta: 'Shop Tees',
    secondaryCta: 'New Arrival',
    secondaryLink: '/new',
  },
];

function normalizeBannerCopy(b) {
  const rawSubtitle = typeof b.subtitle === 'string' ? b.subtitle.trim() : '';
  const rawDescription = typeof b.description === 'string' ? b.description.trim() : '';

  // Avoid showing two stacked paragraphs when subtitle itself is already the banner description
  let shortLabel = '';
  let bodyCopy = rawDescription;

  if (!bodyCopy && rawSubtitle) {
    if (rawSubtitle.length > 28) {
      bodyCopy = rawSubtitle;
    } else {
      shortLabel = rawSubtitle;
      bodyCopy = 'Crafted streetwear silhouettes engineered for everyday comfort across Bangladesh.';
    }
  } else if (rawSubtitle && rawSubtitle.toLowerCase() !== rawDescription.toLowerCase()) {
    shortLabel = rawSubtitle;
  }

  return { shortLabel, bodyCopy };
}

function HeroBanner({ banners: incomingBanners = [], autoPlayInterval = 6000 }) {
  const banners = useMemo(() => {
    if (Array.isArray(incomingBanners) && incomingBanners.length > 0) {
      const mapped = incomingBanners
        .map((b) => {
          const { shortLabel, bodyCopy } = normalizeBannerCopy(b);
          return {
            id: b._id || b.id,
            kicker: b.badge || 'BANGLADESH · CURATED EDIT',
            title: b.title || 'NEW DROP: VESTRO ESSENTIALS',
            subtitle: shortLabel,
            description: bodyCopy,
            image: b.image,
            mobileImage: b.mobile_image || b.image,
            link: b.link || '/shop',
            primaryCta: b.button_text || 'Explore Collection',
            secondaryCta: 'New Arrival',
            secondaryLink: '/new',
          };
        })
        .filter((b) => Boolean(b.image));
      if (mapped.length > 0) return mapped;
    }
    return defaultFashionBanners;
  }, [incomingBanners]);

  const [currentSlide, setCurrentSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [mountedSlides, setMountedSlides] = useState(() => new Set([0]));
  const touchStartXRef = useRef(null);

  useEffect(() => {
    setMountedSlides((prev) => {
      if (prev.has(currentSlide)) return prev;
      const next = new Set(prev);
      next.add(currentSlide);
      return next;
    });
  }, [currentSlide]);

  useEffect(() => {
    if (banners.length <= 1) return;
    const warmTimer = setTimeout(() => {
      setMountedSlides(new Set(banners.map((_, idx) => idx)));
    }, 2500);
    return () => clearTimeout(warmTimer);
  }, [banners]);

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

  const safeIndex = currentSlide < banners.length ? currentSlide : 0;
  // Left editorial panel remains fixed across slides; only the right showcase slides
  const staticBanner = banners[0] || defaultFashionBanners[0];

  return (
    <section className="w-full bg-white pt-3 sm:pt-5 pb-4 sm:pb-8">
      {/* Flush alignment with Navbar & Features grid (max-w-7xl px-4 sm:px-6) */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div
          className="relative rounded-2xl overflow-hidden bg-[#0D0D0D] border border-neutral-200/80 shadow-[0_8px_30px_rgba(0,0,0,0.06)]"
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <div className="grid grid-cols-1 md:grid-cols-12 items-stretch md:h-[420px] lg:h-[460px]">
            {/* Left Column: Brand & Drop Typography (desktop) + Compact CTA bar (mobile) */}
            <div className="md:col-span-5 relative bg-[#0D0D0D] px-4 py-3.5 sm:px-6 sm:py-4 md:p-8 lg:p-11 flex flex-col justify-between text-white overflow-hidden order-2 md:order-1">
              {/* Subtle Monogram Watermark */}
              <div
                aria-hidden="true"
                className="hidden md:block absolute -right-10 -bottom-10 w-[220px] h-[220px] md:w-[270px] md:h-[270px] pointer-events-none opacity-[0.03] select-none text-white"
              >
                <svg viewBox="0 0 100 100" fill="currentColor" className="w-full h-full">
                  <path d="M15 15 L50 90 L85 15 L65 15 L50 60 L35 15 Z" />
                </svg>
              </div>

              {/* Center-aligned Main Copy */}
              <div className="relative z-10 my-auto">
                {/* Editorial Kicker Line (Desktop/Tablet only) */}
                <div className="hidden md:flex items-center gap-2.5 mb-3">
                  <span className="w-5 h-px bg-neutral-500" aria-hidden="true" />
                  <span className="text-[10px] sm:text-[11px] font-bold tracking-[0.26em] text-neutral-400 uppercase">
                    {staticBanner.kicker}
                  </span>
                </div>

                {/* Headline (Desktop/Tablet only) */}
                <h2 className="hidden md:block text-2xl sm:text-3xl lg:text-[40px] font-black uppercase tracking-[-0.02em] text-white leading-[1.06] max-w-md">
                  {staticBanner.title}
                </h2>

                {/* Optional concise sub-label (Desktop/Tablet only) */}
                {staticBanner.subtitle && (
                  <p className="hidden md:block text-[11px] sm:text-xs font-bold tracking-[0.22em] uppercase text-neutral-400 mt-2">
                    {staticBanner.subtitle}
                  </p>
                )}

                {/* Single Refined Description (Desktop/Tablet only) */}
                {staticBanner.description && (
                  <p className="hidden md:block text-xs sm:text-[13px] text-neutral-300/90 max-w-sm mt-3 sm:mt-4 leading-relaxed font-normal">
                    {staticBanner.description}
                  </p>
                )}

                {/* Action Buttons */}
                <div className="grid grid-cols-1 sm:inline-grid sm:grid-cols-2 gap-2.5 sm:gap-3 mt-0 md:mt-6 w-full sm:w-auto">
                  <Link
                    href={staticBanner.link || '/shop'}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg border border-white bg-white text-black text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.14em] whitespace-nowrap hover:bg-neutral-200 hover:border-neutral-200 active:scale-[0.98] transition-all shadow-sm"
                  >
                    <span>{staticBanner.primaryCta || 'Explore Collection'}</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                  </Link>
                  <Link
                    href={staticBanner.secondaryLink || '/new'}
                    className="w-full inline-flex items-center justify-center px-5 py-3 rounded-lg border border-white/30 hover:border-white text-white text-[11px] sm:text-xs font-bold uppercase tracking-[0.14em] whitespace-nowrap hover:bg-white/10 active:scale-[0.98] transition-all"
                  >
                    {staticBanner.secondaryCta || 'New Arrival'}
                  </Link>
                </div>
              </div>

              {/* Subtle Static Editorial Bottom Bar (Desktop) */}
              <div className="hidden md:flex items-center justify-between pt-4 mt-4 border-t border-white/10 text-[10px] font-semibold uppercase tracking-[0.2em] text-neutral-500 relative z-10">
                <span>Vestro Studio</span>
                <span>Heavyweight Essentials</span>
              </div>
            </div>

            {/* Right Column: Sliding Lookbook Photography Only */}
            <div className="group/photo md:col-span-7 relative h-[220px] sm:h-[280px] md:h-auto md:min-h-full w-full overflow-hidden bg-neutral-100 md:border-l md:border-white/10 order-1 md:order-2">
              {banners.map((b, idx) => {
                const isActive = idx === safeIndex;
                const shouldRender = idx === 0 || isActive || mountedSlides.has(idx);
                if (!shouldRender) return null;
                return (
                  <Link
                    key={b.id || idx}
                    href={b.link || '/shop'}
                    tabIndex={isActive ? 0 : -1}
                    aria-hidden={!isActive}
                    className={`block absolute inset-0 transition-all duration-700 ease-out ${
                      isActive ? 'opacity-100 scale-100 z-10' : 'opacity-0 scale-[1.02] pointer-events-none z-0'
                    }`}
                  >
                    <Image
                      src={b.image}
                      alt={b.title || 'Vestro Streetwear Apparel'}
                      fill
                      priority={idx === 0}
                      fetchPriority={idx === 0 ? 'high' : 'auto'}
                      loading={idx === 0 ? 'eager' : 'lazy'}
                      quality={80}
                      className="object-cover object-top md:object-[center_20%] transition-transform duration-700 ease-out group-hover/photo:scale-[1.02]"
                      sizes="(max-width: 640px) calc(100vw - 32px), (max-width: 768px) calc(100vw - 48px), 760px"
                    />
                  </Link>
                );
              })}

              {/* Minimal Corner Gradient only when controls are present */}
              {banners.length > 1 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/25 via-transparent to-transparent z-10"
                />
              )}

              {/* Carousel Controls + Slide Counter on Right Showcase */}
              {banners.length > 1 && (
                <div className="absolute bottom-3 right-3 sm:bottom-4 sm:right-4 z-20 flex items-center gap-0.5 bg-black/80 backdrop-blur-md px-1.5 py-1 rounded-lg border border-white/15 shadow-lg">
                  <button
                    type="button"
                    onClick={goToPrev}
                    aria-label="Previous slide"
                    className="min-w-[24px] min-h-[24px] flex items-center justify-center text-white/80 hover:text-white transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>

                  <div className="flex items-center">
                    {banners.map((_, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setCurrentSlide(i)}
                        aria-label={`Slide ${i + 1}`}
                        className="min-w-[24px] min-h-[24px] flex items-center justify-center cursor-pointer group"
                      >
                        <span
                          className={`block rounded-full transition-all duration-300 ${
                            i === safeIndex ? 'w-4 h-1.5 bg-white' : 'w-1.5 h-1.5 bg-white/45 group-hover:bg-white/80'
                          }`}
                        />
                      </button>
                    ))}
                  </div>

                  <span className="text-[10px] font-semibold tabular-nums text-white/90 px-1.5 border-l border-white/15">
                    {String(safeIndex + 1).padStart(2, '0')}/{String(banners.length).padStart(2, '0')}
                  </span>

                  <button
                    type="button"
                    onClick={goToNext}
                    aria-label="Next slide"
                    className="min-w-[24px] min-h-[24px] flex items-center justify-center text-white/80 hover:text-white transition-colors cursor-pointer"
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
