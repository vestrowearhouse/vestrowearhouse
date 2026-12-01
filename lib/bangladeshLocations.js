/**
 * Shared Bangladesh Divisions, 64 Districts, Major Thanas/Upazilas,
 * Clothing Size Options, Checkout Shipping Calculator & Order Item Variant Resolver.
 */

export const BD_DIVISIONS = [
  'Dhaka',
  'Chittagong',
  'Sylhet',
  'Khulna',
  'Rajshahi',
  'Barisal',
  'Rangpur',
  'Mymensingh',
];

export const BD_DISTRICTS_BY_DIVISION = {
  Dhaka: [
    'Dhaka',
    'Gazipur',
    'Narayanganj',
    'Manikganj',
    'Munshiganj',
    'Narsingdi',
    'Tangail',
    'Kishoreganj',
    'Faridpur',
    'Gopalganj',
    'Madaripur',
    'Rajbari',
    'Shariatpur',
  ],
  Chittagong: [
    'Chattogram',
    "Cox's Bazar",
    'Cumilla',
    'Brahmanbaria',
    'Chandpur',
    'Feni',
    'Noakhali',
    'Lakshmipur',
    'Khagrachhari',
    'Rangamati',
    'Bandarban',
  ],
  Sylhet: ['Sylhet', 'Moulvibazar', 'Habiganj', 'Sunamganj'],
  Khulna: [
    'Khulna',
    'Jashore',
    'Satkhira',
    'Bagerhat',
    'Kushtia',
    'Jhenaidah',
    'Chuadanga',
    'Meherpur',
    'Magura',
    'Narail',
  ],
  Rajshahi: [
    'Rajshahi',
    'Bogura',
    'Pabna',
    'Sirajganj',
    'Natore',
    'Naogaon',
    'Chapainawabganj',
    'Joypurhat',
  ],
  Barisal: ['Barishal', 'Patuakhali', 'Bhola', 'Pirojpur', 'Jhalokathi', 'Barguna'],
  Rangpur: [
    'Rangpur',
    'Dinajpur',
    'Gaibandha',
    'Kurigram',
    'Lalmonirhat',
    'Nilphamari',
    'Panchagarh',
    'Thakurgaon',
  ],
  Mymensingh: ['Mymensingh', 'Jamalpur', 'Netrokona', 'Sherpur'],
};

export const BD_THANAS_BY_DISTRICT = {
  Dhaka: [
    'Adabor',
    'Badda',
    'Banani',
    'Bangshal',
    'Bhashantek',
    'Cantonment',
    'Chawkbazar',
    'Dakshinkhan',
    'Darus Salam',
    'Demra',
    'Dhamrai',
    'Dhanmondi',
    'Dohar',
    'Gendaria',
    'Gulshan',
    'Hazaribagh',
    'Jatrabari',
    'Kadamtali',
    'Kafrul',
    'Kalabagan',
    'Kamrangirchar',
    'Keraniganj',
    'Khilgaon',
    'Khilkhet',
    'Kotwali',
    'Lalbagh',
    'Mirpur',
    'Mohammadpur',
    'Motijheel',
    'Mugda',
    'Nawabganj',
    'New Market',
    'Pallabi',
    'Paltan',
    'Ramna',
    'Rampura',
    'Sabujbagh',
    'Savar',
    'Shahbagh',
    'Sher-e-Bangla Nagar',
    'Shyampur',
    'Sutrapur',
    'Tejgaon',
    'Turag',
    'Uttara East',
    'Uttara West',
    'Vatara',
    'Wari',
  ],
  Gazipur: ['Gazipur Sadar', 'Tongi East', 'Tongi West', 'Kaliakair', 'Kaliganj', 'Kapasia', 'Sreepur'],
  Narayanganj: ['Narayanganj Sadar', 'Fatullah', 'Siddhirganj', 'Bandar', 'Araihazar', 'Rupganj', 'Sonargaon'],
  Manikganj: ['Manikganj Sadar', 'Saturia', 'Singair', 'Shivalaya', 'Ghior', 'Daulatpur', 'Harirampur'],
  Munshiganj: ['Munshiganj Sadar', 'Sreenagar', 'Sirajdikhan', 'Louhajang', 'Gazaria', 'Tongibari'],
  Narsingdi: ['Narsingdi Sadar', 'Belabo', 'Monohardi', 'Palash', 'Raipura', 'Shibpur'],
  Tangail: ['Tangail Sadar', 'Mirzapur', 'Kalihati', 'Madhupur', 'Sakhipur', 'Gopalpur', 'Ghatail'],
  Chattogram: [
    'Agrabad / Double Mooring',
    'Akbar Shah',
    'Bakalia',
    'Bandar',
    'Bayazid',
    'Chandgaon',
    'Chawkbazar',
    'EPZ',
    'Halishahar',
    'Hathazari',
    'Khulshi',
    'Kotwali',
    'Pahartali',
    'Panchlaish',
    'Patenga',
    'Patiya',
    'Sitakunda',
  ],
  "Cox's Bazar": ["Cox's Bazar Sadar", 'Chakaria', 'Teknaf', 'Ukhiya', 'Ramu', 'Maheshkhali'],
  Cumilla: ['Cumilla Sadar', 'Cumilla Sadar Dakshin', 'Daudkandi', 'Chauddagram', 'Laksam', 'Debidwar', 'Muradnagar'],
  Sylhet: ['Sylhet Sadar', 'Jalalabad', 'South Surma', 'Shahporan', 'Beanibazar', 'Golapganj', 'Companiganj'],
  Khulna: ['Khulna Sadar', 'Sonadanga', 'Khalishpur', 'Daulatpur', 'Khan Jahan Ali', 'Dumuria', 'Rupsha'],
  Rajshahi: ['Boalia', 'Motihar', 'Rajpara', 'Shah Makhdum', 'Paba', 'Godagari', 'Bagha'],
  Bogura: ['Bogura Sadar', 'Sherpur', 'Shajahanpur', 'Shibganj', 'Gabtali', 'Dhunat'],
  Barishal: ['Barishal Sadar / Kotwali', 'Airport', 'Bandar', 'Kawnia', 'Bakerganj', 'Babuganj'],
  Rangpur: ['Rangpur Sadar', 'Kotwali', 'Badarganj', 'Gangachara', 'Mithapukur', 'Pirganj'],
  Mymensingh: ['Mymensingh Sadar', 'Trishal', 'Bhaluka', 'Muktagacha', 'Gaffargaon', 'Ishwarganj'],
};

export function getDistrictsForDivision(division) {
  return BD_DISTRICTS_BY_DIVISION[division] || [];
}

export function getThanasForDistrict(district) {
  if (!district) return [];
  const exact = BD_THANAS_BY_DISTRICT[district];
  if (exact) return exact;
  return [`${district} Sadar`];
}

export function calculateCheckoutShippingCost(division = '', district = '') {
  const dist = String(district || '').toLowerCase().trim();
  const div = String(division || '').toLowerCase().trim();

  if (!dist) {
    return div === 'dhaka' ? 60 : 120;
  }
  if (
    dist === 'dhaka' ||
    dist.includes('dhaka city') ||
    dist.includes('dhaka north') ||
    dist.includes('dhaka south') ||
    dist.includes('mirpur') ||
    dist.includes('gulshan') ||
    dist.includes('dhanmondi') ||
    dist.includes('uttara') ||
    dist.includes('banani') ||
    dist.includes('mohammadpur')
  ) {
    return 60;
  }
  if (
    dist.includes('dhaka') ||
    dist.includes('manikganj') ||
    dist.includes('manikgonj') ||
    dist.includes('gazipur') ||
    dist.includes('narayanganj')
  ) {
    return 80;
  }
  return 120;
}

export const CLOTHING_SIZE_OPTIONS = {
  topSizes: ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'],
  bottomSizes: ['28', '30', '32', '34', '36', '38', '40'],
  fits: ['Relaxed / Oversized', 'Regular', 'Slim'],
};

export const GENDER_OPTIONS = [
  { value: '', label: 'Prefer not to share (Optional)' },
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'non_binary', label: 'Non-binary' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say' },
];

export const ADDRESS_LABELS = ['Home', 'Office', 'Other'];

/**
 * Resolves Size, Color, and extra attributes consistently from an order item.
 */
export function resolveOrderItemMeta(item = {}) {
  let attrs =
    item.selectedAttributes ||
    item.attributes ||
    item.variantData?.selectedAttributes ||
    item.selected_attributes;

  if (typeof attrs === 'string') {
    try {
      attrs = JSON.parse(attrs);
    } catch (_) {
      attrs = null;
    }
  }

  let size = item.size || '';
  let color = item.color || '';
  const extraAttrs = [];

  if (attrs && typeof attrs === 'object') {
    for (const [k, v] of Object.entries(attrs)) {
      if (!v) continue;
      const lowerK = k.toLowerCase();
      if (!size && lowerK.includes('size')) size = String(v);
      else if (!color && lowerK.includes('color')) color = String(v);
      else extraAttrs.push({ key: k, value: String(v) });
    }
  }

  if ((!size || !color) && typeof item.variantTitle === 'string' && item.variantTitle.trim()) {
    const parts = item.variantTitle.split(/[•,/]/).map((s) => s.trim()).filter(Boolean);
    for (const part of parts) {
      if (part.includes(':')) {
        const [k, ...v] = part.split(':');
        const keyLower = k.trim().toLowerCase();
        const val = v.join(':').trim();
        if (!size && keyLower.includes('size')) size = val;
        else if (!color && keyLower.includes('color')) color = val;
        else extraAttrs.push({ key: k.trim(), value: val });
      } else if (!size) {
        size = part;
      } else if (!color) {
        color = part;
      }
    }
  }

  if ((!size || !color) && typeof item.variantSku === 'string' && item.variantSku.includes('-')) {
    const parts = item.variantSku.split('-');
    if (!size && parts[2]) size = parts[2].toUpperCase();
    if (!color && parts[3]) color = parts[3].charAt(0).toUpperCase() + parts[3].slice(1);
  }

  const image =
    item.image ||
    item.variantImage ||
    item.variantData?.variantImage ||
    item.product?.featuredImage ||
    (Array.isArray(item.product?.images) ? item.product.images[0] : null) ||
    item.product?.image ||
    '/placeholder.png';

  const name = item.name || item.title || item.product?.name || 'Apparel Item';
  const unitPrice = Number(item.price || item.sellingPrice || item.variantPrice || item.product?.sellingPrice || item.product?.price || 0);
  const quantity = Math.max(1, Number(item.quantity || item.qty || 1));

  return {
    name,
    image,
    size: size || null,
    color: color || null,
    extraAttrs,
    unitPrice,
    quantity,
    lineTotal: unitPrice * quantity,
    sku: item.variantSku || item.sku || null,
  };
}

export function formatAddressLine(addr) {
  if (!addr) return '';
  if (typeof addr === 'string') return addr;
  if (typeof addr === 'object') {
    if (addr.full) return addr.full;
    const parts = [addr.street, addr.thana, addr.district || addr.city, addr.division]
      .map((s) => (typeof s === 'string' ? s.trim() : ''))
      .filter(Boolean);
    return parts.join(', ');
  }
  return String(addr);
}
