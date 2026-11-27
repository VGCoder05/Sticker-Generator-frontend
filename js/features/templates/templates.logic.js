export const DYNAMIC_FIELDS = [
  ['productName', 'Product name'], ['productCode', 'Product code'], ['mrp', 'MRP'],
  ['batchCode', 'Batch code'], ['brand', 'Brand'], ['category', 'Category'],
  ['sellingPrice', 'Selling price'], ['purchasePrice', 'Purchase price'], ['expiryDate', 'Expiry date'], ['manufacturingDate', 'Manufacturing date'], ['supplierCode', 'Supplier code'], ['serialNumber', 'Serial number'], ['color', 'Color'], ['size', 'Size'], ['uniqueCode', 'Auto-generated sticker code'], ['barcode', 'Barcode value']
];
export function createElement(type, index) {
  const base = { id: `el-${Date.now()}-${index}`, type, name: type, x: 5, y: 5 + index * 7, width: type === 'barcode' ? 65 : 45, height: type === 'barcode' ? 22 : 8, rotation: 0, content: '', fieldKey: '', style: { fontSize: 10, textAlign: 'left', color: '#202334', borderWidth: 0 } };
  if (type === 'text') return { ...base, name: 'Text', content: 'Your text' };
  if (type === 'dynamicText') return { ...base, name: 'Dynamic field', content: '', fieldKey: 'productName' };
  if (type === 'barcode') return { ...base, name: 'Barcode', content: 'CODE128', barcodeFormat: 'CODE128', barcodeFieldKey: 'uniqueCode', showBarcodeValue: true };
  if (type === 'rectangle') return { ...base, name: 'Rectangle', width: 35, height: 18, style: { ...base.style, borderWidth: 1, borderColor: '#202334' } };
  if (type === 'line') return { ...base, name: 'Line', width: 55, height: 1, style: { ...base.style, backgroundColor: '#202334' } };
  return base;
}
export function validateTemplate(template) {
  const errors = [];
  if (!template.name.trim()) errors.push('Template name is required.');
  if (!(template.width > 0 && template.height > 0 && template.width <= 300 && template.height <= 300)) errors.push('Sticker dimensions must be between 1 and 300 mm.');
  if (!template.elements.length) errors.push('Add at least one element.');
  for (const el of template.elements) {
    if (el.x < 0 || el.y < 0 || el.x + el.width > template.width || el.y + el.height > template.height) errors.push(`${el.name} is outside the sticker boundary.`);
    if (el.type === 'dynamicText' && !el.fieldKey) errors.push('Choose a field for every dynamic text element.');
    if (el.type === 'barcode' && !el.barcodeFieldKey) errors.push('Choose the data value for every barcode element.');
    if (el.type === 'barcode' && !['CODE128','EAN13'].includes(el.barcodeFormat || 'CODE128')) errors.push('Choose a supported barcode format.');
  }
  return { valid: !errors.length, errors };
}
