import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/secureJwt';
import connectMongo from '@/lib/mongodb';
import { Page } from '@/lib/models';
import { serializePage, slugifyPage, PAGE_EDITABLE_FIELDS } from '@/lib/pageSerializer';
import { autoPurgeAffected } from '@/lib/cacheManager';

export const dynamic = 'force-dynamic';

// Standard Starter Page Templates for Bangladeshi E-Commerce
const DEFAULT_TEMPLATES = [
  {
    title_en: 'Frequently Asked Questions (FAQ)',
    title_bn: 'সাধারণ জিজ্ঞাসাসমূহ (FAQ)',
    slug: 'faq',
    meta_title: 'Frequently Asked Questions | StellarMartBD',
    meta_description: 'Find answers to common questions about orders, shipping, payment methods, delivery across Bangladesh, and returns at StellarMartBD.',
    is_active: true,
    content_en: `<h2>1. How do I place an order?</h2>
<p>Browse our catalog, select your desired items, choose quantity or variations, and click <strong>Add to Cart</strong>. Proceed to checkout, enter your shipping address, and select your payment method (bKash, Nagad, Card, or Cash on Delivery).</p>

<h2>2. How long does delivery take?</h2>
<p>We deliver nationwide across all 64 districts of Bangladesh:</p>
<ul>
  <li><strong>Inside Dhaka Metro:</strong> 24 to 48 hours</li>
  <li><strong>Sub-Dhaka & Major Divisions:</strong> 2 to 3 business days</li>
  <li><strong>Rest of Bangladesh:</strong> 3 to 5 business days</li>
</ul>

<h2>3. What payment methods are accepted?</h2>
<p>We accept Cash on Delivery (COD), bKash, Nagad, Rocket, Upay, Visa, MasterCard, and direct Internet Banking.</p>

<h2>4. How can I track my shipment?</h2>
<p>Once dispatched, you will receive an SMS and email notification containing your courier tracking number. You can also view real-time tracking in your <strong>Orders</strong> dashboard.</p>

<h2>5. What if I receive a defective or wrong product?</h2>
<p>Notify our customer support within 24 hours of delivery. We will arrange a free pickup and replacement or instant refund according to our Return Policy.</p>`
  },
  {
    title_en: 'Shipping & Delivery Policy',
    title_bn: 'শিপিং ও ডেলিভারি নীতিমালা',
    slug: 'shipping-policy',
    meta_title: 'Shipping & Delivery Information | StellarMartBD',
    meta_description: 'Fast, secure doorstep delivery across all 64 districts of Bangladesh. Learn about delivery fees, timeframes, and tracking.',
    is_active: true,
    content_en: `<h2>Nationwide Delivery Network</h2>
<p>StellarMartBD partners with Bangladesh's premier logistics providers (Steadfast, Pathao, RedX, eCourier, and SA Paribahan) to ensure guaranteed doorstep delivery to every upazila.</p>

<h2>Shipping Rates</h2>
<ul>
  <li><strong>Inside Dhaka City:</strong> ৳60 (Free on orders above ৳1,500)</li>
  <li><strong>Dhaka Suburbs (Gazipur, Savar, Narayanganj):</strong> ৳100</li>
  <li><strong>Outside Dhaka (All 64 Districts):</strong> ৳120</li>
</ul>

<h2>Delivery Timeframes</h2>
<p>Orders confirmed before 2:00 PM are handed over to couriers the same day. Average transit time is 1-2 days for Dhaka and 2-4 days for district headquarters.</p>

<h2>Inspection upon Delivery</h2>
<p>Customers are strictly advised to inspect the outer parcel seal in front of the delivery rider before accepting. In case of tamper or visible transit damage, please refuse acceptance and call our helpline immediately.</p>`
  },
  {
    title_en: 'Return & Refund Policy',
    title_bn: 'রিটার্ন ও রিফান্ড নীতিমালা',
    slug: 'return-refund-policy',
    meta_title: 'Return & Refund Policy | 7-Day Easy Returns StellarMartBD',
    meta_description: 'Easy 7-day return policy for eligible products. Learn how to initiate a return, conditions, and refund processing times.',
    is_active: true,
    content_en: `<h2>7-Day Easy Return Window</h2>
<p>If you are not 100% satisfied with your purchase, you may initiate a return within <strong>7 days</strong> of delivery.</p>

<h2>Eligibility Conditions</h2>
<ul>
  <li>Product must remain unused, unworn, and unwashed.</li>
  <li>Original tags, warranty cards, manuals, and manufacturer packaging must be intact.</li>
  <li>Serial numbers or IMEI codes must match invoice records.</li>
  <li>Items marked as <em>Final Clearance</em> or hygiene-sensitive items are non-returnable unless defective on arrival.</li>
</ul>

<h2>Refund Processing Time</h2>
<p>Once returned items pass quality inspection at our fulfillment hub:</p>
<ul>
  <li><strong>bKash / Nagad:</strong> 24 to 48 business hours</li>
  <li><strong>Debit / Credit Card:</strong> 5 to 7 business days (subject to issuing bank)</li>
  <li><strong>Store Credit / Wallet:</strong> Instant</li>
</ul>`
  },
  {
    title_en: 'Warranty & Support Policy',
    title_bn: 'ওয়ারেন্টি ও সহায়তা নীতিমালা',
    slug: 'warranty-policy',
    meta_title: 'Warranty & Official Support Guide | StellarMartBD',
    meta_description: 'Learn about official brand warranty, StellarMartBD replacement guarantee, and authorized service centers.',
    is_active: true,
    content_en: `<h2>Warranty Coverage</h2>
<p>All electronic appliances, smartphones, computers, and branded accessories sold on StellarMartBD come with either an <strong>Official Brand Warranty</strong> or a <strong>StellarMartBD Replacement Warranty</strong> as specified on the product page.</p>

<h2>How to Claim Warranty</h2>
<ol>
  <li>Keep your order invoice and warranty registration slip handy.</li>
  <li>Visit any authorized brand service center listed on your warranty document.</li>
  <li>Alternatively, contact StellarMartBD Support at support@stellarmartbd.com, and we will facilitate manufacturer service on your behalf.</li>
</ol>

<h2>What is Not Covered?</h2>
<p>Physical damage, water spillage, electrical surge damage, unauthorized third-party repairs, or software tampering voids warranty claims.</p>`
  }
];

export async function GET(request) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json(
        { error: 'Not authenticated' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit')) || 200, 1), 500);
    const offset = Math.max(parseInt(searchParams.get('offset')) || 0, 0);
    const search = (searchParams.get('search') || '').trim();
    const status = searchParams.get('status');

    await connectMongo();

    const filter = {};
    if (search) {
      const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ title_en: rx }, { slug: rx }, { meta_title: rx }];
    }
    if (status === 'published') {
      filter.is_active = true;
    } else if (status === 'draft') {
      filter.is_active = false;
    }

    const [docs, total] = await Promise.all([
      Page.find(filter).sort({ createdAt: -1 }).skip(offset).limit(limit).lean(),
      Page.countDocuments(filter),
    ]);

    return NextResponse.json({
      pages: docs.map(serializePage),
      total,
    });
  } catch (error) {
    console.error('Pages error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch pages' },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json(
        { error: 'Not authenticated' },
        { status: 401 }
      );
    }

    const body = await request.json();

    // Special Action: Seed standard e-commerce templates
    if (body.action === 'seed_defaults') {
      await connectMongo();

      const inserted = [];
      for (const tpl of DEFAULT_TEMPLATES) {
        const existing = await Page.findOne({ slug: tpl.slug }).lean();
        if (existing) continue;

        const created = await Page.create(tpl);
        inserted.push(serializePage(created));
      }

      return NextResponse.json({
        success: true,
        message: `Successfully seeded ${inserted.length} default store policy pages!`,
        seeded: inserted
      });
    }

    // Normal Page creation
    if (!body.title_en || !body.title_en.trim()) {
      return NextResponse.json({ error: 'Page title is required' }, { status: 400 });
    }

    const slug = slugifyPage(body.slug || body.title_en);

    await connectMongo();

    const existingSlug = await Page.findOne({ slug }).lean();
    if (existingSlug) {
      return NextResponse.json({ error: `The URL slug "${slug}" is already used by another page.` }, { status: 400 });
    }

    const created = await Page.create({
      title_en: body.title_en.trim(),
      title_bn: body.title_bn?.trim() || '',
      slug,
      content_en: body.content_en || '',
      content_bn: body.content_bn || '',
      meta_title: body.meta_title?.trim() || body.title_en.trim(),
      meta_description: body.meta_description?.trim() || '',
      is_active: body.is_active !== undefined ? Boolean(body.is_active) : true,
    });

    await autoPurgeAffected({
      entityType: 'page',
      pageSlug: created.slug,
      reason: 'page_create',
      request,
    }).catch(() => {});

    return NextResponse.json({ success: true, data: serializePage(created) });
  } catch (error) {
    console.error('Page creation error:', error);
    return NextResponse.json(
      { error: 'Failed to create page' },
      { status: 500 }
    );
  }
}

export async function PATCH(request) {
  try {
    if (!(await verifyAdminToken(request))) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const body = await request.json();
    if (!body.id) {
      return NextResponse.json({ error: 'Page ID is required' }, { status: 400 });
    }

    const patch = {};
    for (const field of PAGE_EDITABLE_FIELDS) {
      if (body[field] !== undefined) patch[field] = body[field];
    }
    if (typeof patch.slug === 'string') patch.slug = slugifyPage(patch.slug);
    if (!Object.keys(patch).length) {
      return NextResponse.json({ error: 'Nothing to update' }, { status: 400 });
    }

    await connectMongo();

    const updated = await Page.findByIdAndUpdate(
      body.id,
      { $set: patch },
      { new: true, runValidators: true }
    ).lean();

    if (!updated) {
      return NextResponse.json({ error: 'Page not found' }, { status: 404 });
    }

    await autoPurgeAffected({
      entityType: 'page',
      pageSlug: updated.slug || '',
      reason: 'page_update',
      request,
    }).catch(() => {});

    return NextResponse.json({ success: true, page: serializePage(updated) });
  } catch (error) {
    console.error('Page update error:', error);
    return NextResponse.json({ error: error.message || 'Failed to update page' }, { status: 500 });
  }
}