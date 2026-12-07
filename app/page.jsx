import Link from 'next/link';
import Image from 'next/image';
import HeroBanner from './components/HeroBanner';
import Features from './components/Features';
import ProductCard from './components/ProductCard';
import NewAndPopularSection from './components/NewAndPopularSection';
import { getCacheFriendlySupabase, getCachedSiteSettings, SITE_URL } from '@/lib/siteSettings';
import { unstable_cache } from 'next/cache';

// Edge-cached ISR (revalidated immediately on admin edits via revalidateTag('homepage-data') / revalidatePath('/'))
export const revalidate = 60;

async function fetchLiveSupabaseData() {
  const supabase = getCacheFriendlySupabase();

  if (!supabase) {
    return {
      categoriesRes: null,
      featuredRes: null,
      arrivalsRes: null,
      allProductsRes: null,
      bannersRes: null,
    };
  }

  const PRODUCT_CARD_FIELDS = 'id, name, sellingPrice, regularPrice, price, oldPrice, stockStatus, featuredImage, images, isFeatured, isNewArrival, isBestSeller, slug, rating, review_count, sold_count, category';

  const [categoriesRes, layoutRes, featuredRes, arrivalsRes, allProductsRes, bannersRes] = await Promise.all([
    supabase
      .from('categories')
      .select('id, name, slug, image, icon, parent_id, sort_order, isFeatured, status')
      .not('slug', 'like', 'system-%')
      .not('slug', 'in', '("system-category-layout","system-flash-sale-config","system-quick-channels")')
      .eq('status', 'active')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false })
      .limit(100),
    supabase
      .from('categories')
      .select('description')
      .eq('slug', 'system-category-layout')
      .maybeSingle(),
    supabase
      .from('products')
      .select(PRODUCT_CARD_FIELDS)
      .neq('isActive', false)
      .eq('isFeatured', true)
      .order('created_at', { ascending: false })
      .limit(16),
    supabase
      .from('products')
      .select(PRODUCT_CARD_FIELDS)
      .neq('isActive', false)
      .eq('isNewArrival', true)
      .order('created_at', { ascending: false })
      .limit(12),
    supabase
      .from('products')
      .select(PRODUCT_CARD_FIELDS)
      .neq('isActive', false)
      .order('created_at', { ascending: false })
      .limit(48),
    supabase
      .from('banners')
      .select('id, title, subtitle, image, mobile_image, link, button_text, position, status')
      .eq('status', 'active')
      .order('position', { ascending: true })
      .limit(6),
  ]);

  return { categoriesRes, layoutRes, featuredRes, arrivalsRes, allProductsRes, bannersRes };
}

const getCachedHomePageRaw = unstable_cache(
  fetchLiveSupabaseData,
  ['homepage-live-data-v2'],
  { revalidate: 60, tags: ['homepage-data'] }
);

async function getHomePageData() {
  try {
    const {
      categoriesRes,
      layoutRes,
      featuredRes,
      arrivalsRes,
      allProductsRes,
      bannersRes,
    } = await getCachedHomePageRaw();

    let featuredLayout = [];
    if (layoutRes?.data?.description) {
      try {
        const parsed = JSON.parse(layoutRes.data.description);
        if (Array.isArray(parsed?.featured)) {
          featuredLayout = parsed.featured;
        }
      } catch (_) { }
    }

    return {
      categories: categoriesRes?.data || [],
      featuredLayout,
      featured: featuredRes?.data || [],
      arrivals: arrivalsRes?.data || [],
      allProducts: allProductsRes?.data || [],
      banners: bannersRes?.data || [],
    };
  } catch (error) {
    console.error('Error fetching homepage data:', error);
    return {
      categories: [],
      featuredLayout: [],
      featured: [],
      arrivals: [],
      allProducts: [],
      banners: [],
    };
  }
}

// Fallback curated category tiles if database has empty/no categories yet
const defaultCategories = [
  {
    id: 'cat-1',
    name: 'Topwear',
    slug: 'topwear',
    image: 'https://res.cloudinary.com/bisrlbp9/image/upload/v1795970623/vestro-wear/categories/szxwtkwcl58kdxuyjfqi.jpg',
  },
  {
    id: 'cat-2',
    name: 'Winterwear',
    slug: 'winterwear',
    image: 'https://res.cloudinary.com/bisrlbp9/image/upload/v1795970656/vestro-wear/categories/b6pi9qk0tjtcf5ds0q1n.jpg',
  },
  {
    id: 'cat-3',
    name: 'Bottomwear',
    slug: 'bottomwear',
    image: 'https://res.cloudinary.com/bisrlbp9/image/upload/v1795970658/vestro-wear/categories/ks2zm2mmfr0mqb7ywvjj.jpg',
  },
  {
    id: 'cat-4',
    name: 'Footwear & Accessories',
    slug: 'footwear-accessories',
    image: 'https://res.cloudinary.com/bisrlbp9/image/upload/v1795970660/vestro-wear/categories/sufscx90h3orcujsrqu1.jpg',
  },
];

export default async function HomePage() {
  const [data, siteSettings] = await Promise.all([
    getHomePageData(),
    getCachedSiteSettings().catch(() => null),
  ]);
  const logoPath = siteSettings?.logo_url || '/vestro-logo-dark.png';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: siteSettings?.site_name || 'Vestro Wear House',
    url: SITE_URL,
    logo: logoPath.startsWith('http') ? logoPath : `${SITE_URL}${logoPath.startsWith('/') ? '' : '/'}${logoPath}`,
    description: siteSettings?.site_tagline || 'Premium Fashion & Urban Streetwear Destination in Bangladesh.',
    address: {
      '@type': 'PostalAddress',
      addressCountry: 'BD',
      addressLocality: siteSettings?.address || 'Dhaka',
    },
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer service',
      email: siteSettings?.email || 'support@vestrowearhouse.shop',
      telephone: siteSettings?.phone || '+880 1345-447500',
      availableLanguage: ['English', 'Bengali'],
    },
  };
  const rawCategories = data.categories || [];
  const featuredLayout = data.featuredLayout || [];

  // Resolve up to 4 Featured Categories from Admin Panel:
  // 1) Explicit slots from /admin/categories Homepage Layout
  // 2) Active categories flagged isFeatured=true (sorted by sort_order)
  // 3) Remaining active top-level categories
  let featuredCategories = [];
  if (rawCategories.length > 0) {
    const byId = new Map(rawCategories.map((c) => [c.id, c]));
    const pickedIds = new Set();

    featuredLayout.slice(0, 4).forEach((slot) => {
      const slotId = typeof slot === 'string' ? slot : slot?.id;
      const customImage = typeof slot === 'object' ? slot?.image : '';
      if (slotId && byId.has(slotId) && !pickedIds.has(slotId)) {
        const cat = byId.get(slotId);
        featuredCategories.push({
          ...cat,
          image: customImage || cat.image,
        });
        pickedIds.add(slotId);
      }
    });

    rawCategories
      .filter((c) => c.isFeatured && !pickedIds.has(c.id))
      .forEach((c) => {
        if (featuredCategories.length < 4) {
          featuredCategories.push(c);
          pickedIds.add(c.id);
        }
      });

    rawCategories
      .filter((c) => !c.parent_id && !pickedIds.has(c.id))
      .forEach((c) => {
        if (featuredCategories.length < 4) {
          featuredCategories.push(c);
          pickedIds.add(c.id);
        }
      });
  }

  const displayCategories = featuredCategories.length > 0 ? featuredCategories : defaultCategories;

  // Build New & Popular filter tabs starting from Featured Categories + remaining top-level categories
  const tabCategoryMap = new Map();
  displayCategories.forEach((c) => {
    if (c?.id) tabCategoryMap.set(c.id, c);
  });
  rawCategories
    .filter((c) => !c.parent_id && !tabCategoryMap.has(c.id))
    .forEach((c) => {
      if (tabCategoryMap.size < 6) {
        tabCategoryMap.set(c.id, c);
      }
    });
  const tabCategories = Array.from(tabCategoryMap.values());

  const featuredProducts = data.featured || [];
  const newArrivals = data.arrivals || [];
  const allProducts = data.allProducts || [];
  const banners = data.banners || [];

  // Combined product list for tabs
  const combinedCatalog = allProducts.length > 0
    ? allProducts
    : [...featuredProducts, ...newArrivals];

  return (
    <div className="min-h-screen bg-[#f2f2ef]">
      {/* Hidden H1 for SEO */}
      <h1 className="sr-only">Vestro Wear House - Premium Fashion & Streetwear in Bangladesh</h1>

      {/* JSON-LD Schema */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      {/* 1. Full-Bleed Luxury Streetwear Hero Banner Slider */}
      <HeroBanner banners={banners} />

      {/* 2. Trust & Features Strip */}
      <Features />

      {/* 3. Featured Categories (Onfire 4:5 Portrait Grid) */}
      <section className="py-8 sm:py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">

          {/* Section Divider */}
          <div className="mb-6 sm:mb-10 flex items-center gap-4 sm:gap-6">
            <div className="h-px flex-1 bg-neutral-200"></div>
            <h2 className="text-center text-[12px] sm:text-[13px] font-bold tracking-[0.24em] text-neutral-900 uppercase">
              FEATURED CATEGORIES
            </h2>
            <div className="h-px flex-1 bg-neutral-200"></div>
          </div>

          {/* Category Cards: 2 cols on mobile, 4 cols on desktop */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-5">
            {displayCategories.slice(0, 4).map((cat, idx) => {
              const catImage = cat.image || defaultCategories[idx % defaultCategories.length].image;
              return (
                <Link
                  key={cat.id || cat.slug || idx}
                  href={`/category/${cat.slug}`}
                  className="group relative block aspect-[4/5] overflow-hidden bg-neutral-100"
                >
                  <Image
                    src={catImage}
                    alt={cat.name}
                    fill
                    sizes="(max-width: 640px) 50vw, 25vw"
                    className="object-cover h-full w-full transition-transform duration-700 ease-out group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-3 sm:p-5 text-white">
                    <p className="text-xs sm:text-sm font-bold uppercase tracking-[0.14em] drop-shadow-xs truncate whitespace-nowrap">
                      {cat.name}
                    </p>
                    <span className="text-[10px] sm:text-[11px] text-neutral-300 tracking-wider group-hover:underline truncate whitespace-nowrap block">
                      Shop Collection →
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>

        </div>
      </section>

      {/* 4. New And Popular Interactive Catalog (Onfire Tabbed Grid) */}
      <NewAndPopularSection
        products={combinedCatalog}
        categories={tabCategories}
        allCategories={rawCategories}
      />

      {/* 5. New Arrivals Showcase */}
      {newArrivals.length > 0 && (
        <section className="py-8 sm:py-14">
          <div className="max-w-7xl mx-auto px-4 sm:px-6">

            <div className="mb-6 sm:mb-10 flex items-center gap-4 sm:gap-6">
              <div className="h-px flex-1 bg-neutral-200"></div>
              <h2 className="text-center text-[12px] sm:text-[13px] font-bold tracking-[0.24em] text-neutral-900 uppercase">
                NEW ARRIVALS
              </h2>
              <div className="h-px flex-1 bg-neutral-200"></div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-x-3.5 gap-y-7 sm:gap-x-5 sm:gap-y-10">
              {newArrivals.slice(0, 8).map((product, idx) => (
                <ProductCard
                  key={product._id || product.id || idx}
                  product={product}
                />
              ))}
            </div>

          </div>
        </section>
      )}

    </div>
  );
}
