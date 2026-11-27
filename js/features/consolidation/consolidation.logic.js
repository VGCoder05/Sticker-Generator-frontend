export const AGGREGATIONS = ['SUM', 'AVERAGE', 'MIN', 'MAX', 'COUNT', 'FIRST', 'LAST', 'IGNORE'];
export const FIELD_LABELS = {
  productName: 'Product Name', productCode: 'Product Code / SKU', quantity: 'Quantity', mrp: 'MRP',
  batchCode: 'Batch Code', brand: 'Brand', category: 'Category', purchasePrice: 'Purchase Price',
  sellingPrice: 'Selling Price', billNumber: 'Bill / Invoice Number', date: 'Date', partyName: 'Party / Customer Name'
};
export function createDefaultConfig(mappings) {
  const mapped = Object.keys(mappings).filter((key) => mappings[key]);
  const preferred = ['productCode', 'productName', 'mrp', 'batchCode'];
  return {
    enabled: true,
    groupBy: preferred.filter((key) => mapped.includes(key)),
    aggregations: Object.fromEntries(mapped.filter((key) => !preferred.includes(key)).map((key) => [key, key === 'quantity' ? 'SUM' : 'FIRST']))
  };
}


/** Validate the editable result set before product matching or stock allocation. */
export function validateConsolidatedRows(rows = []) {
  const errors = [];
  rows.forEach((row, index) => {
    const rowErrors = [];
    if (!String(row.productName ?? '').trim()) rowErrors.push('Product name is required.');
    const quantity = Number(row.quantity);
    if (row.quantity === '' || row.quantity === null || row.quantity === undefined || !Number.isInteger(quantity) || quantity <= 0) {
      rowErrors.push('Quantity must be a positive whole number.');
    }
    if (rowErrors.length) errors.push({ index, errors: rowErrors });
  });
  return { valid: errors.length === 0, errors, invalidCount: errors.length };
}

/** Recalculate counts after user edits, additions, or removals. */
export function refreshConsolidationSummary(result) {
  const rows = Array.isArray(result?.rows) ? result.rows : [];
  const validation = validateConsolidatedRows(rows);
  result.summary = {
    ...result.summary,
    resultCount: rows.length,
    mergedRows: Math.max(0, Number(result.summary?.originalCount || 0) - rows.length),
    invalidRows: validation.invalidCount
  };
  return validation;
}
