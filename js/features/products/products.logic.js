export function escapeProductText(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

export function productPayloadFromForm(form) {
  const data = new FormData(form);
  const fields = {}; for (const key of ['brand','category','mrp','batchCode','purchasePrice','sellingPrice','expiryDate','manufacturingDate','supplierCode','serialNumber','color','size']) fields[key] = String(data.get(key) || '').trim(); try { Object.assign(fields, JSON.parse(String(data.get('customFields') || '{}'))); } catch { throw new Error('Custom fields must be valid JSON.'); } return { name: String(data.get('name') || '').trim(), productCode: String(data.get('productCode') || '').trim(), defaultTemplate: String(data.get('defaultTemplate') || '') || null, fields };
}
