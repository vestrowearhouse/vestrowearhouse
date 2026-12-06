'use client';

import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

export default function ChatMarkdown({ content, router }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        a: ({ node, href, children, ...props }) => {
          const isInternal = href && (href.startsWith('/') || href.startsWith('#'));
          const isProduct = href && href.startsWith('/product');
          return (
            <a
              {...props}
              href={href}
              onClick={(e) => {
                if (isInternal && href.startsWith('/')) {
                  e.preventDefault();
                  router.push(href);
                }
              }}
              className={
                isProduct
                  ? 'text-blue-600 hover:text-blue-800 font-bold underline inline-block'
                  : 'text-blue-600 hover:text-blue-800 underline font-medium'
              }
              target={isInternal ? '_self' : '_blank'}
              rel={isInternal ? undefined : 'noopener noreferrer'}
            >
              {children}
            </a>
          );
        },
        p: ({ node, ...props }) => <p {...props} className="mb-2 last:mb-0 leading-relaxed" />,
        ul: ({ node, ...props }) => <ul {...props} className="list-disc pl-4 mb-2 space-y-1" />,
        ol: ({ node, ...props }) => <ol {...props} className="list-decimal pl-4 mb-2 space-y-1" />,
        li: ({ node, ...props }) => <li {...props} className="mb-1" />,
        strong: ({ node, ...props }) => <strong {...props} className="font-semibold text-gray-900" />,
        img: ({ node, src, alt }) => {
          if (!src) return null;

          const handleImageClick = async (e) => {
            const parentLink = e.currentTarget.closest('a');
            if (parentLink && parentLink.getAttribute('href')) {
              const href = parentLink.getAttribute('href');
              if (href.startsWith('/')) {
                e.preventDefault();
                router.push(href);
                return;
              }
            }

            e.preventDefault();
            e.stopPropagation();

            const productLinks = content?.match(/\/product\/[a-zA-Z0-9_-]+/g);
            if (productLinks && productLinks.length > 0) {
              router.push(productLinks[0]);
              return;
            }

            if (alt && alt.trim() && alt.toLowerCase() !== 'product') {
              try {
                const cleanName = alt.replace(/[#*_-]/g, '').trim();
                const res = await fetch(`/api/products?search=${encodeURIComponent(cleanName)}&limit=1`);
                if (res.ok) {
                  const data = await res.json();
                  const found = data?.products?.[0];
                  if (found?.slug) {
                    router.push(`/product/${found.slug}`);
                    return;
                  }
                }
              } catch (err) {
                console.error('Error finding product for image click:', err);
              }
              router.push(`/search?q=${encodeURIComponent(alt.trim())}`);
              return;
            }

            router.push('/shop');
          };

          return (
            <span
              onClick={handleImageClick}
              role="button"
              tabIndex={0}
              title="Click to view product details"
              className="block mt-2 mb-2 relative group cursor-pointer inline-block overflow-hidden rounded-xl border border-gray-200 shadow-sm hover:shadow-md hover:border-blue-500 transition-all duration-200"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt={alt || 'Product'}
                className="w-24 h-24 sm:w-28 sm:h-28 object-cover rounded-xl transition-transform duration-200 group-hover:scale-105"
                crossOrigin="anonymous"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
              <span className="absolute inset-0 bg-blue-950/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none rounded-xl">
                <span className="bg-white/95 text-blue-700 text-[11px] font-bold px-2 py-0.5 rounded-full shadow-sm">
                  View ↗
                </span>
              </span>
            </span>
          );
        },
      }}
    >
      {content}
    </ReactMarkdown>
  );
}
