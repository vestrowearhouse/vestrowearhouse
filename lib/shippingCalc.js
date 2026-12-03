/**
 * Shared shipping calculation helper used by both Checkout UI and /api/orders.
 * Ensures zone matching, delivery options (Standard, Express, Store Pickup),
 * free shipping threshold, and checkout policies stay 100% in sync.
 */

export const FALLBACK_SHIPPING_ZONES = [
  {
    id: 'fallback-inside-dhaka',
    name: 'Inside Dhaka City',
    areas: ['dhaka', 'mirpur', 'gulshan', 'banani', 'dhanmondi', 'uttara', 'mohammadpur', 'motijheel', 'bashundhara', 'mohakhali', 'badda', 'tejgaon'],
    cost: 60,
    estimatedDeliveryDays: '1-2',
    isActive: true,
    isDefault: false,
  },
  {
    id: 'fallback-dhaka-suburb',
    name: 'Dhaka Suburb',
    areas: ['savar', 'keraniganj', 'gazipur', 'narayanganj', 'manikganj', 'manikgonj', 'tongi', 'narsingdi', 'munshiganj'],
    cost: 80,
    estimatedDeliveryDays: '1-3',
    isActive: true,
    isDefault: false,
  },
  {
    id: 'fallback-outside-dhaka',
    name: 'Outside Dhaka',
    areas: [],
    cost: 120,
    estimatedDeliveryDays: '3-5',
    isActive: true,
    isDefault: true,
  },
];

export const FALLBACK_SHIPPING_METHODS = [
  {
    id: 'fallback-standard',
    name: 'Standard Delivery',
    description: 'Regular courier delivery to your address.',
    type: 'flat_rate',
    extraCharge: 0,
    minimumOrderAmount: 0,
    estimatedDeliveryDays: '2-5',
    isActive: true,
    isDefault: true,
  },
];

export const DEFAULT_SHIPPING_SETTINGS = {
  freeShippingThreshold: 0,
  codEnabled: true,
  pickupEnabled: true,
  returnWindowDays: 7,
};

/**
 * Matches the best active ShippingZone for a district & division.
 */
export function matchShippingZone(zonesInput, { district = '', division = '' } = {}) {
  const activeZones = (Array.isArray(zonesInput) && zonesInput.length ? zonesInput : FALLBACK_SHIPPING_ZONES)
    .filter((z) => z && z.isActive !== false);

  if (!activeZones.length) {
    return { name: 'Outside Dhaka', cost: 120, estimatedDeliveryDays: '3-5', isDefault: true, areas: [] };
  }

  const dist = String(district || '').toLowerCase().trim();
  const div = String(division || '').toLowerCase().trim();

  const matches = activeZones
    .filter((zone) =>
      (zone.areas || []).some((area) => {
        const key = String(area || '').toLowerCase().trim();
        if (!key) return false;
        return dist === key || div === key || (dist.length > 0 && dist.includes(key));
      })
    )
    .sort((a, b) => (b.areas?.length || 0) - (a.areas?.length || 0));

  return matches[0] || activeZones.find((z) => z.isDefault) || activeZones[activeZones.length - 1];
}

/**
 * Filters delivery methods visible/eligible for a given subtotal & policy.
 */
export function getEligibleShippingMethods(methodsInput, settingsInput = {}, subtotal = 0) {
  const settings = { ...DEFAULT_SHIPPING_SETTINGS, ...(settingsInput || {}) };
  const rawMethods = Array.isArray(methodsInput) && methodsInput.length
    ? methodsInput
    : FALLBACK_SHIPPING_METHODS;

  const cleanSubtotal = Math.max(0, Number(subtotal) || 0);

  return rawMethods.filter((m) => {
    if (!m || m.isActive === false) return false;
    if (m.type === 'local_pickup' && settings.pickupEnabled === false) return false;
    const minOrder = Math.max(0, Number(m.minimumOrderAmount || 0));
    if (minOrder > 0 && cleanSubtotal < minOrder) return false;
    return true;
  });
}

/**
 * Picks the active selected method (requested ID, or default, or first eligible).
 */
export function resolveSelectedMethod(eligibleMethods, requestedMethodId) {
  if (!Array.isArray(eligibleMethods) || eligibleMethods.length === 0) {
    return FALLBACK_SHIPPING_METHODS[0];
  }
  const reqId = requestedMethodId ? String(requestedMethodId).trim() : '';
  if (reqId) {
    const found = eligibleMethods.find(
      (m) => String(m.id || m._id || '') === reqId || String(m.name || '').toLowerCase() === reqId.toLowerCase()
    );
    if (found) return found;
  }
  return eligibleMethods.find((m) => m.isDefault) || eligibleMethods[0];
}

/**
 * Computes final shipping charge, matched zone, selected method, and ETA.
 */
export function calculateShippingBreakdown({
  zones,
  methods,
  settings,
  district = '',
  division = '',
  subtotal = 0,
  selectedMethodId = '',
}) {
  const safeSettings = { ...DEFAULT_SHIPPING_SETTINGS, ...(settings || {}) };
  const cleanSubtotal = Math.max(0, Number(subtotal) || 0);
  const zone = matchShippingZone(zones, { district, division });
  const eligibleMethods = getEligibleShippingMethods(methods, safeSettings, cleanSubtotal);
  const method = resolveSelectedMethod(eligibleMethods, selectedMethodId);

  const threshold = Math.max(0, Number(safeSettings.freeShippingThreshold || 0));
  const freeThresholdApplied = threshold > 0 && cleanSubtotal > 0 && cleanSubtotal >= threshold;
  const extraCharge = Math.max(0, Math.round(Number(method?.extraCharge ?? method?.cost ?? 0)));

  let cost = 0;
  let freeApplied = false;

  if (method?.type === 'free_shipping') {
    cost = 0;
    freeApplied = true;
  } else if (method?.type === 'local_pickup') {
    // Store pickup skips courier zone charges; only extraCharge (usually 0) applies.
    cost = extraCharge;
    freeApplied = cost === 0;
  } else {
    const zoneCost = freeThresholdApplied ? 0 : Math.max(0, Math.round(Number(zone?.cost ?? 120)));
    cost = zoneCost + extraCharge;
    freeApplied = freeThresholdApplied && extraCharge === 0;
  }

  return {
    cost,
    zoneName: method?.type === 'local_pickup' ? method.name : (zone?.name || 'Delivery'),
    days: method?.type === 'local_pickup'
      ? (method?.estimatedDeliveryDays || 'Same day')
      : (method?.estimatedDeliveryDays || zone?.estimatedDeliveryDays || ''),
    freeApplied,
    freeThresholdApplied,
    threshold,
    extraCharge,
    zone,
    method,
    eligibleMethods,
    settings: safeSettings,
  };
}
