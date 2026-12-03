/**
 * lib/csvHelper.js
 * Robust CSV/TSV/Excel parser, number/image helpers, template generator, and exporter
 * for Vestro Wear House bulk product imports.
 */

const BANGLA_DIGITS = '০১২৩৪৫৬৭৮৯';

export function parseCleanNumber(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : NaN;
  if (val === null || val === undefined) return NaN;
  const normalizedDigits = String(val).replace(/[০-৯]/g, (d) => String(BANGLA_DIGITS.indexOf(d)));
  const cleaned = normalizedDigits
    .replace(/[৳$,\s]/g, '')
    .replace(/\/-/g, '')
    .replace(/\b(?:bdt|tk|taka|rs)\b\.?/gi, '')
    .trim();
  if (!cleaned) return NaN;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : NaN;
}

export function splitImageUrls(raw, featuredFallback = '') {
  const list = [];
  const pushVal = (v) => {
    if (!v) return;
    if (Array.isArray(v)) {
      v.forEach(pushVal);
      return;
    }
    const str = String(v).trim();
    if (!str) return;
    if (str.startsWith('data:image/')) {
      list.push(str);
      return;
    }
    if (str.startsWith('[')) {
      try {
        const parsed = JSON.parse(str);
        if (Array.isArray(parsed)) {
          parsed.forEach(pushVal);
          return;
        }
      } catch {
        // Fall through to delimiter split
      }
    }
    str
      .split(/[,;\n|]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((s) => list.push(s));
  };

  pushVal(featuredFallback);
  pushVal(raw);
  return Array.from(new Set(list));
}

// Parse CSV text respecting quotes, UTF-8 BOM, and optional semicolon delimiter
export function parseCSV(text) {
  if (!text || typeof text !== 'string') return [];

  const cleanText = text.replace(/^\uFEFF/, '');
  const normalized = cleanText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // Detect semicolon delimiter when exported by European/regional Excel (no commas on header line)
  const firstLine = normalized.split('\n')[0] || '';
  const delimiter = !firstLine.includes(',') && (firstLine.match(/;/g) || []).length >= 2 ? ';' : ',';

  const lines = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  let i = 0;

  while (i < normalized.length) {
    const char = normalized[i];
    const nextChar = normalized[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        cell += '"';
        i += 2;
        continue;
      }
      inQuotes = !inQuotes;
      i++;
    } else if (char === delimiter && !inQuotes) {
      row.push(cell.trim());
      cell = '';
      i++;
    } else if (char === '\n' && !inQuotes) {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) {
        lines.push(row);
      }
      row = [];
      cell = '';
      i++;
    } else {
      cell += char;
      i++;
    }
  }

  if (cell !== '' || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c !== '')) {
      lines.push(row);
    }
  }

  if (lines.length < 2) return [];

  const rawHeaders = lines[0].map((h) => h.trim().replace(/^\uFEFF/, '').replace(/^["']|["']$/g, ''));
  const headerMap = rawHeaders.map((h) => normalizeHeader(h));

  const results = [];
  for (let r = 1; r < lines.length; r++) {
    const values = lines[r];
    const obj = {};
    for (let c = 0; c < headerMap.length; c++) {
      const key = headerMap[c];
      if (key) {
        obj[key] = values[c] !== undefined ? values[c] : '';
      }
    }
    results.push(obj);
  }

  return results;
}

// Parse Tab-Separated Values (Copied directly from Excel or Google Sheets)
export function parseTSV(text) {
  if (!text || typeof text !== 'string') return [];
  const cleanText = text.replace(/^\uFEFF/, '');
  const lines = cleanText.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length === 0) return [];

  const rows = lines.map((line) => line.split('\t').map((c) => c.trim()));
  const firstRow = rows[0];

  const hasHeaders = firstRow.some((col) =>
    /^(name|title|product|selling|regular|price|sku|category|stock|brand|description|desc|image|pic|photo)/i.test(
      col.trim()
    )
  );

  if (hasHeaders && rows.length > 1) {
    const headers = firstRow.map((h) => normalizeHeader(h));
    return rows.slice(1).map((row) => {
      const obj = {};
      headers.forEach((header, i) => {
        if (header) obj[header] = row[i] || '';
      });
      return obj;
    });
  }

  // Sequential columns fallback
  const defaultCols = [
    'name',
    'sellingPrice',
    'regularPrice',
    'stockQuantity',
    'category',
    'brand',
    'images',
    'description',
  ];
  return rows.map((row) => {
    const obj = {};
    defaultCols.forEach((col, i) => {
      if (row[i] !== undefined) obj[col] = row[i];
    });
    return obj;
  });
}

// Normalize various column name variations (including unit suffixes like "(BDT)", "(Tk)", etc.)
export function normalizeHeader(h) {
  const clean = String(h)
    .replace(/^\uFEFF/, '')
    .replace(/\((?:bdt|tk|taka|৳|usd|\$|optional|required)\)/gi, '')
    .trim()
    .toLowerCase()
    .replace(/[*()[\]]+/g, '')
    .replace(/[\s_-]+/g, '');

  if (['name', 'productname', 'title', 'itemname', 'nameen', 'englishname', 'product', 'producttitle'].includes(clean)) return 'name';
  if ([
    'sellingprice', 'price', 'saleprice', 'currentprice', 'discountprice', 'offerprice',
    'sellprice', 'selling', 'salepricebdt', 'sellingpricebdt', 'pricebdt', 'discountedprice'
  ].includes(clean)) return 'sellingPrice';
  if ([
    'regularprice', 'oldprice', 'originalprice', 'mrp', 'costprice', 'regular',
    'compareprice', 'compareatprice', 'regularpricebdt', 'mrpbdt', 'pricebefore'
  ].includes(clean)) return 'regularPrice';
  if (['stock', 'stockquantity', 'quantity', 'qty', 'inventory', 'available', 'stockcount'].includes(clean)) return 'stockQuantity';
  if (['subcategory', 'subcategories', 'subcat', 'childcategory'].includes(clean)) return 'subCategory';
  if (['category', 'categoryname', 'cat', 'categoryid', 'parentcategory', 'maincategory', 'maincategories'].includes(clean)) return 'category';
  if (['sku', 'productcode', 'code', 'barcode'].includes(clean)) return 'sku';
  if (['brand', 'brandname', 'manufacturer'].includes(clean)) return 'brand';
  if (['size', 'sizes', 'availablesizes', 'productsize', 'productsizes'].includes(clean)) return 'sizes';
  if (['color', 'colors', 'colour', 'colours', 'availablecolors', 'productcolor', 'productcolors'].includes(clean)) return 'colors';
  if (['featuredimage', 'mainimage', 'thumbnail', 'thumb', 'cover', 'coverimage'].includes(clean)) return 'featuredImage';
  if ([
    'image', 'images', 'imageurl', 'imageurls', 'photos', 'picture', 'pictures', 'photo',
    'pic', 'pics', 'picurl', 'picurls', 'productpic', 'productpics', 'productpicurl', 'productpicurls',
    'productimage', 'productimages', 'productimageurl', 'productimageurls', 'productphoto', 'productphotourl',
    'photourl', 'photourls', 'pictureurl', 'pictureurls', 'img', 'imgurl', 'imgurls'
  ].includes(clean)) return 'images';
  if (['description', 'desc', 'details', 'body', 'productdescription', 'fulldescription', 'productdetails'].includes(clean)) return 'description';
  if (['shortdescription', 'shortdesc', 'summary'].includes(clean)) return 'shortDescription';
  if (['tags', 'keywords', 'labels'].includes(clean)) return 'tags';
  if (['slug', 'urlslug'].includes(clean)) return 'slug';
  if (['isfeatured', 'featured'].includes(clean)) return 'isFeatured';
  if (['isnewarrival', 'newarrival'].includes(clean)) return 'isNewArrival';
  if (['isbestseller', 'bestseller'].includes(clean)) return 'isBestSeller';
  if (['status', 'active', 'isactive'].includes(clean)) return 'status';
  if (['parent', 'parentid', 'parent_id', 'parentcategory'].includes(clean)) return 'parent_id';
  if (['icon', 'emoji'].includes(clean)) return 'icon';
  if (['sortorder', 'sort_order', 'order'].includes(clean)) return 'sort_order';

  return String(h).trim();
}

// Convert array of objects to CSV string
export function exportToCSV(data, filename = 'export.csv') {
  if (!data || data.length === 0) return;

  const headers = Object.keys(data[0]);
  const csvRows = [headers.join(',')];

  for (const row of data) {
    const values = headers.map((header) => {
      let val = row[header];
      if (val === null || val === undefined) val = '';
      if (typeof val === 'object') val = JSON.stringify(val);
      const strVal = String(val).replace(/"/g, '""');
      return `"${strVal}"`;
    });
    csvRows.push(values.join(','));
  }

  const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + encodeURIComponent(csvRows.join('\n'));
  const link = document.createElement('a');
  link.setAttribute('href', csvContent);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

const SAMPLE_PRODUCTS = [
  {
    name: 'Heavyweight Boxy Oversized Tee - Midnight Black',
    sellingPrice: 890,
    regularPrice: 1190,
    images: 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab,https://images.unsplash.com/photo-1583743814966-8936f5b7be1a',
    description: '240 GSM combed cotton oversized drop-shoulder streetwear t-shirt with ribbed crew neck and reinforced seams.',
    category: 'T-Shirts',
    stockQuantity: 45,
    brand: 'Vestro Wear House',
    tags: 'oversized, tee, streetwear, heavyweight',
    isFeatured: 'TRUE',
  },
  {
    name: 'Essential Terry Drop-Shoulder Hoodie - Charcoal',
    sellingPrice: 1650,
    regularPrice: 2100,
    images: 'https://images.unsplash.com/photo-1556821840-3a63f95609a7',
    description: '360 GSM French terry fleece hoodie crafted for everyday comfort with double-lined hood and kangaroo pocket.',
    category: 'Hoodies',
    stockQuantity: 30,
    brand: 'Vestro Wear House',
    tags: 'hoodie, fleece, winter, streetwear',
    isFeatured: 'TRUE',
  },
  {
    name: 'Relaxed Fit Ripstop Utility Cargo Pant',
    sellingPrice: 1490,
    regularPrice: 1890,
    images: 'https://images.unsplash.com/photo-1624378439575-d8705ad7ae80',
    description: 'Durable ripstop cotton-blend utility cargo trousers featuring 6 functional pockets and adjustable ankle cuffs.',
    category: 'Pants',
    stockQuantity: 25,
    brand: 'Vestro Wear House',
    tags: 'cargo, pants, utility, relaxed',
    isFeatured: 'FALSE',
  },
];

// Download Product Sample CSV Template
export function downloadProductSampleCSV() {
  exportToCSV(SAMPLE_PRODUCTS, 'vestro_wear_products_template.csv');
}

// Download Category Sample CSV Template
export function downloadCategorySampleCSV() {
  const sampleData = [
    {
      name: 'T-Shirts',
      slug: 't-shirts',
      parentCategory: '',
      description: 'Heavyweight tees and graphic drop-shoulder silhouettes',
      icon: '👕',
      status: 'active',
      sort_order: 1,
      isFeatured: 'TRUE',
    },
    {
      name: 'Hoodies',
      slug: 'hoodies-sweats',
      parentCategory: '',
      description: 'Fleece hoodies and heavyweight sweatshirts',
      icon: '🧥',
      status: 'active',
      sort_order: 2,
      isFeatured: 'TRUE',
    },
  ];

  exportToCSV(sampleData, 'vestro_wear_categories_template.csv');
}

// Support Excel (.xlsx) download and parsing using dynamically loaded xlsx if present
export async function downloadExcelTemplate(type = 'products') {
  try {
    const XLSX = await import('xlsx');
    const isProduct = type === 'products';
    const filename = isProduct
      ? 'vestro_wear_products_template.xlsx'
      : 'vestro_wear_categories_template.xlsx';

    const data = isProduct
      ? SAMPLE_PRODUCTS
      : [
          {
            name: 'T-Shirts',
            slug: 't-shirts',
            parentCategory: '',
            description: 'Heavyweight tees and graphic drop-shoulder silhouettes',
            icon: '👕',
            status: 'active',
            sort_order: 1,
            isFeatured: 'TRUE',
          },
        ];

    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, isProduct ? 'Products' : 'Categories');
    XLSX.writeFile(workbook, filename);
  } catch (err) {
    console.warn('XLSX export fallback to CSV:', err);
    if (type === 'products') downloadProductSampleCSV();
    else downloadCategorySampleCSV();
  }
}

// Read any uploaded file (CSV, XLSX, XLS, JSON)
export async function parseUploadedFile(file) {
  const fileName = file.name.toLowerCase();

  if (fileName.endsWith('.json')) {
    const text = await file.text();
    const json = JSON.parse(text);
    return Array.isArray(json) ? json : json.products || json.categories || json.items || [];
  }

  if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls')) {
    try {
      const XLSX = await import('xlsx');
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[firstSheetName];
      const rawRows = XLSX.utils.sheet_to_json(worksheet);

      return rawRows.map((row) => {
        const normalized = {};
        Object.keys(row).forEach((key) => {
          normalized[normalizeHeader(key)] = row[key];
        });
        return normalized;
      });
    } catch (xlsxErr) {
      console.error('Failed to parse Excel file with xlsx library:', xlsxErr);
      throw new Error('Could not parse Excel spreadsheet. Please try saving as CSV and uploading.');
    }
  }

  const text = await file.text();
  return parseCSV(text);
}
