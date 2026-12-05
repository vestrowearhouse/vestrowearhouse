import Link from 'next/link';
import { ArrowLeft, Truck, Banknote, ShieldCheck, Clock, MapPin, PackageCheck } from 'lucide-react';
import connectMongo from '@/lib/mongodb';
import { ShippingZone, ShippingSetting } from '@/lib/models';
import { FALLBACK_SHIPPING_ZONES } from '@/lib/shippingCalc';
import { getMergedSiteSettings } from '@/lib/siteSettings';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Shipping & Delivery Policy | Vestro Wear House',
  description: 'Vestro Wear House shipping charges, Cash on Delivery (COD) policy, and delivery timeline across Bangladesh.',
};

export default async function DeliveryPolicyPage() {
  let zones = FALLBACK_SHIPPING_ZONES;
  let freeThreshold = 0;
  let codEnabled = true;

  try {
    await connectMongo();
    const [dbZones, dbSettings] = await Promise.all([
      ShippingZone.find({ isActive: { $ne: false } }).sort({ sortOrder: 1, createdAt: 1 }).lean(),
      ShippingSetting.findOne({ key: 'default' }).lean(),
    ]);
    if (Array.isArray(dbZones) && dbZones.length > 0) {
      zones = dbZones;
    }
    if (dbSettings) {
      freeThreshold = Number(dbSettings.freeShippingThreshold || 0);
      codEnabled = dbSettings.codEnabled !== false;
    }
  } catch { }

  const siteSettings = await getMergedSiteSettings();
  const whatsappUrl = `${siteSettings.whatsapp_url}?text=${encodeURIComponent(
    `Hello ${siteSettings.site_name}, I have a delivery query.`
  )}`;

  return (
    <div className="min-h-screen bg-[#f2f2ef] py-10 md:py-16">
      <div className="max-w-4xl mx-auto px-4 sm:px-6">

        {/* Navigation Breadcrumb */}
        <div className="flex items-center gap-2 mb-6 text-xs uppercase tracking-wider text-neutral-400">
          <Link href="/" className="hover:text-black flex items-center gap-1 transition-colors">
            <ArrowLeft className="w-3.5 h-3.5" /> Home
          </Link>
          <span>/</span>
          <span className="text-neutral-900 font-bold">Shipping & Delivery</span>
        </div>

        {/* Header Banner */}
        <div className="bg-black text-white p-8 sm:p-12 mb-10">
          <div className="flex items-center gap-3 mb-3">
            <Truck className="w-5 h-5 text-white" />
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-neutral-300">
              {codEnabled ? 'Nationwide Cash On Delivery' : 'Nationwide Express Delivery'}
            </span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-black uppercase tracking-tight text-white">Shipping & Delivery Policy</h1>
          <p className="mt-3 text-xs sm:text-sm text-neutral-400 max-w-2xl leading-relaxed">
            {siteSettings.site_name} delivers nationwide across all 64 districts in Bangladesh with reliable courier partners and full parcel inspection on delivery.
            {freeThreshold > 0 ? ` Orders over ৳${freeThreshold.toLocaleString()} qualify for free standard delivery.` : ''}
          </p>
        </div>

        {/* Live Zone Charge Cards */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-10">
          {zones.map((zone) => (
            <div key={String(zone._id || zone.id || zone.name)} className="p-6 border border-neutral-200 bg-white shadow-xs flex items-start gap-4">
              <div className="p-3 bg-black text-white shrink-0">
                <MapPin className="w-5 h-5" />
              </div>
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-neutral-500">{zone.name}</span>
                <h3 className="text-2xl font-black text-neutral-900 mt-0.5">৳{Number(zone.cost || 0).toLocaleString()}</h3>
                <p className="text-xs text-neutral-500 mt-1 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-neutral-400" />
                  Delivery: {zone.estimatedDeliveryDays ? `${zone.estimatedDeliveryDays} days` : 'Standard'}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* Detailed Sections */}
        <div className="bg-white border border-neutral-200 shadow-xs p-6 sm:p-10 space-y-8 text-neutral-700 leading-relaxed text-sm">

          <section>
            <h2 className="text-base sm:text-lg font-black uppercase tracking-wider text-neutral-900 mb-3 flex items-center gap-2">
              <Banknote className="w-5 h-5 text-neutral-900" />
              {codEnabled ? 'Cash on Delivery (COD)' : 'Payment on Checkout'}
            </h2>
            <p>
              {codEnabled
                ? 'You can place orders with Cash on Delivery from anywhere in Bangladesh. Pay the rider upon receiving and checking your apparel package at your doorstep.'
                : 'Orders are currently processed via advance mobile payment at checkout for priority dispatch across Bangladesh.'}
            </p>
          </section>

          <section>
            <h2 className="text-base sm:text-lg font-black uppercase tracking-wider text-neutral-900 mb-3 flex items-center gap-2">
              <PackageCheck className="w-5 h-5 text-neutral-900" />
              Doorstep Parcel Checking
            </h2>
            <div className="bg-neutral-50 border border-neutral-200 p-4 space-y-1.5 text-xs text-neutral-800">
              <p className="font-bold uppercase tracking-wider text-neutral-900">Delivery Guidelines:</p>
              <p>1. Check the exterior parcel and size/color of the apparel in the presence of the delivery rider.</p>
              <p>2. If you notice any damage or incorrect size, you can instantly hand it back to the rider or message our helpline.</p>
            </div>
          </section>

          <section>
            <h2 className="text-base sm:text-lg font-black uppercase tracking-wider text-neutral-900 mb-3 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-neutral-900" />
              Trusted Logistics Partners
            </h2>
            <p>
              We partner with Steadfast, Pathao, and RedX for rapid, insured nationwide deliveries. You can also check live status anytime on our{' '}
              <Link href="/track-order" className="font-bold text-black underline">Track Order</Link> page.
            </p>
          </section>

          <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-5 text-xs flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div>
              <p className="font-bold uppercase tracking-wider text-neutral-900">Need Delivery Assistance?</p>
              <p className="text-neutral-500 mt-0.5">Our support team is available everyday from 10:00 AM to 10:00 PM ({siteSettings.phone}).</p>
            </div>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 bg-black hover:bg-neutral-800 text-white font-bold uppercase tracking-wider rounded-lg text-xs transition-colors shrink-0"
            >
              Contact Support →
            </a>
          </div>

        </div>

      </div>
    </div>
  );
}
