const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderGenerationSetup(templates, products, variantsByProduct) {
  const templateOptions = templates.map(t => `<option value="${t._id}">${esc(t.name)} · ${t.width} × ${t.height} mm</option>`).join('');
  const fieldKeys = [...new Set(templates.flatMap(t => (t.elements || []).filter(e => e.type === 'dynamicText' && e.fieldKey).map(e => e.fieldKey)))];
  const groups = products.map(p => {
    const variants = variantsByProduct[p._id] || [];
    return `<section class="generation-product"><div><strong>${esc(p.name)}</strong><small>${esc(p.productCode || 'No product code')}</small></div>${variants.length ? variants.map(v => {
      const values = { ...(p.fields || {}), ...(v.attributes || {}), productName:p.name, productCode:p.productCode || '', mrp:v.mrp ?? p.fields?.mrp ?? '', batchCode:v.batchCode || '', brand:p.fields?.brand || '', category:p.fields?.category || '' };
      const noStock = Number(v.stockOnHand || 0) <= 0;
      return `<div class="generation-variant-row ${noStock?'out-of-stock':''}"><label class="generation-variant"><input type="checkbox" class="generation-variant-check" data-variant-id="${v._id}" data-product-id="${p._id}" ${noStock?'disabled':''}><span><b>${v.mrp === null || v.mrp === undefined ? 'MRP not set' : `MRP ₹${Number(v.mrp).toLocaleString('en-IN')}`}</b><small>Batch: ${esc(v.batchCode || '—')} · Available stock: ${v.stockOnHand}</small></span><input class="generation-quantity" type="number" min="1" max="${Math.max(1,Number(v.stockOnHand||0))}" value="1" aria-label="Sticker quantity" data-quantity-for="${v._id}" disabled></label>${noStock?'<small class="stock-warning">Out of stock — receive stock before generating stickers.</small>':fieldKeys.length?`<details class="generation-value-editor"><summary>Map / edit sticker values</summary><div class="generation-value-grid">${fieldKeys.map(key=>`<label>${esc(key)}<input type="text" data-sticker-value-for="${v._id}" data-value-key="${esc(key)}" value="${esc(values[key] ?? '')}" placeholder="Enter ${esc(key)}"></label>`).join('')}</div></details>`:''}</div>`;
    }).join('') : '<small class="generation-no-variants">No variants. Add stock in Product Management first.</small>'}</section>`;
  }).join('');
  return `<div class="generation-setup"><div class="generation-toolbar"><label>Sticker template<select id="generationTemplate"><option value="">Choose a template</option>${templateOptions}</select></label><div class="generation-limit">Up to 5,000 stickers per generation · quantities cannot exceed available stock</div></div><div class="generation-list-head"><div><h3>Select product variants</h3><p>Choose a template, then review or edit each dynamic field before generating.</p></div><span>${products.length} products</span></div><div class="generation-products">${groups || '<div class="products-empty">No products found. Import or create products first.</div>'}</div><div class="generation-footer"><span id="generationSelectedCount">0 stickers selected</span><button class="btn btn-primary" id="previewStickerGeneration">Generate stickers →</button></div><div id="generationPreview"></div></div>`;
}
export function renderStickerPreview(stickers) {
  const first = stickers[0];
  return `<div class="generation-preview-head"><div><h3>Sticker preview</h3><p>${stickers.length.toLocaleString()} individual stickers generated and saved.</p></div><button class="btn btn-secondary" id="printGeneratedStickers">Print stickers</button></div><div class="generated-sticker-grid">${stickers.map(s => renderSticker(s)).join('')}</div><div class="pdf-export-panel" data-pdf-export-panel></div><div class="generation-code-note">Generation reference: <code>${esc(first.generationId)}</code></div>`;
}
export function renderSticker(sticker) {
  const t = sticker.templateSnapshot;
  const els = (t.elements || []).map(el => {
    const common = `left:${el.x / t.width * 100}%;top:${el.y / t.height * 100}%;width:${el.width / t.width * 100}%;height:${el.height / t.height * 100}%;font-size:${Math.max(5, Number(el.style?.fontSize || 10) * 0.75)}px;color:${esc(el.style?.color || '#202334')};text-align:${esc(el.style?.textAlign || 'left')};`;
    if (el.type === 'barcode') { const barcodeKey = el.barcodeFieldKey || 'uniqueCode'; const barcodeValue = sticker.values?.[barcodeKey] ?? sticker.uniqueCode; return `<div class="rendered-element barcode-element" style="${common}"><svg class="sticker-barcode" data-barcode="${esc(barcodeValue)}" data-format="${esc(el.barcodeFormat || sticker.barcodeFormat || 'CODE128')}" data-display-value="${el.showBarcodeValue !== false}"></svg></div>`; }
    if (el.type === 'line') return `<div class="rendered-element" style="${common}background:${esc(el.style?.backgroundColor || '#202334')};"></div>`;
    if (el.type === 'rectangle') return `<div class="rendered-element" style="${common}border:${Number(el.style?.borderWidth || 1)}px solid ${esc(el.style?.borderColor || '#202334')};"></div>`;
    const text = el.type === 'dynamicText' ? (sticker.values?.[el.fieldKey] ?? '') : (el.content || '');
    return `<div class="rendered-element" style="${common}">${esc(text)}</div>`;
  }).join('');
  return `<article class="generated-sticker" style="width:${t.width}mm;height:${t.height}mm;aspect-ratio:${t.width}/${t.height}" data-sticker-id="${sticker._id}" data-sticker-width="${t.width}" data-sticker-height="${t.height}">${els}</article>`;
}
