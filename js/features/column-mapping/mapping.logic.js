export const SYSTEM_FIELDS = [
  { key: 'productName', label: 'Product Name', required: true, aliases: ['item', 'item name', 'item details', 'product', 'product name', 'description', 'name'] },
  { key: 'productCode', label: 'Product Code / SKU', required: false, aliases: ['item code', 'product code', 'sku', 'code', 'item id', 'alias'] },
  { key: 'quantity', label: 'Quantity', required: true, aliases: ['qty', 'quantity', 'item count', 'pcs', 'pieces', 'units', 'no'] },
  { key: 'mrp', label: 'MRP', required: false, aliases: ['mrp', 'retail price', 'maximum retail price', 'list price'] },
  { key: 'batchCode', label: 'Batch Code', required: false, aliases: ['batch', 'batch no', 'batch number', 'lot no'] },
  { key: 'brand', label: 'Brand', required: false, aliases: ['brand', 'company', 'manufacturer'] },
  { key: 'category', label: 'Category', required: false, aliases: ['category', 'group', 'item group'] },
  { key: 'purchasePrice', label: 'Purchase Price', required: false, aliases: ['purchase price', 'rate', 'cost price', 'buying price'] },
  { key: 'sellingPrice', label: 'Selling Price', required: false, aliases: ['selling price', 'sale price', 'price', 'prize'] },
  { key: 'partyName', label: 'Party / Customer Name', required: false, aliases: ['particulars', 'party', 'party name', 'customer', 'customer name', 'ledger name'] },
  { key: 'billNumber', label: 'Bill / Invoice Number', required: false, aliases: ['bill no', 'bill number', 'invoice no', 'invoice number', 'voucher no', 'vch no', 'vch/bill no'] },
  { key: 'date', label: 'Date', required: false, aliases: ['date', 'bill date', 'invoice date'] },
  { key: 'expiryDate', label: 'Expiry Date', required: false, aliases: ['expiry', 'expiry date', 'exp date', 'best before'] },
  { key: 'manufacturingDate', label: 'Manufacturing Date', required: false, aliases: ['mfg date', 'manufacturing date', 'manufacture date'] },
  { key: 'supplierCode', label: 'Supplier Code', required: false, aliases: ['supplier code', 'vendor code'] },
  { key: 'serialNumber', label: 'Serial Number', required: false, aliases: ['serial number', 'serial no', 'sr no'] },
  { key: 'color', label: 'Color', required: false, aliases: ['colour', 'color'] },
  { key: 'size', label: 'Size', required: false, aliases: ['size', 'dimension'] }
];

const normalize = (value) => String(value ?? '').trim().toLowerCase().replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ');

export function suggestMappings(headers) {
  const used = new Set();
  return Object.fromEntries(SYSTEM_FIELDS.map((field) => {
    const match = headers.find((header) => !used.has(header) && (normalize(header) === normalize(field.label) || field.aliases.includes(normalize(header))));
    if (match) used.add(match);
    return [field.key, match || ''];
  }));
}

export function validateMappings(mappings) {
  const missing = SYSTEM_FIELDS.filter((field) => field.required && !mappings[field.key]).map((field) => field.label);
  const selected = Object.entries(mappings).filter(([, header]) => header).map(([key, header]) => ({ key, header }));
  const duplicates = selected.filter((item, index) => selected.findIndex((other) => other.header === item.header) !== index);
  return { valid: missing.length === 0 && duplicates.length === 0, missing, duplicates };
}

export function getSampleValues(sheet, header, limit = 3) {
  if (!header) return [];
  return (sheet?.rows || []).map((row) => row[header]).filter((value) => value !== '' && value != null).slice(0, limit).map((value) => String(value));
}
