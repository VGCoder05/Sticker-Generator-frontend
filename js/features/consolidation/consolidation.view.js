import { AGGREGATIONS, FIELD_LABELS } from './consolidation.logic.js';
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[c]);
export function renderConsolidationSetup({ headers, mappings, config, savedConfigs }) {
  const fields = Object.keys(mappings).filter((key) => mappings[key]);
  return `<div class="consolidation-panel">
    <div class="consolidation-choice"><label class="choice-card"><input type="radio" name="consolidationMode" value="yes" ${config.enabled ? 'checked' : ''}><span><strong>Yes, consolidate records</strong><small>Merge rows when every selected grouping field matches.</small></span></label><label class="choice-card"><input type="radio" name="consolidationMode" value="no" ${!config.enabled ? 'checked' : ''}><span><strong>No, keep original records</strong><small>Keep each spreadsheet row as a separate record.</small></span></label></div>
    <div id="consolidationRules" class="${config.enabled ? '' : 'is-disabled'}">
      <div class="rule-heading"><div><h3>1. Choose grouping fields</h3><p>Multiple fields can be selected. A row joins a group only when ALL selected values match.</p></div></div>
      <div class="group-field-grid">${fields.map((key) => `<label class="group-field"><input type="checkbox" class="group-by-check" value="${key}" ${config.groupBy.includes(key) ? 'checked' : ''}><span>${esc(FIELD_LABELS[key] || key)}</span><small>${esc(mappings[key])}</small></label>`).join('')}</div>
      <div class="rule-heading aggregation-heading"><div><h3>2. Choose how other fields are handled</h3><p>Quantity defaults to SUM. Conflicting FIRST/LAST values are flagged for review.</p></div></div>
      <div class="aggregation-grid">${fields.filter((key) => !config.groupBy.includes(key)).map((key) => `<label class="aggregation-row"><span>${esc(FIELD_LABELS[key] || key)}${key === 'quantity' ? ' <b class="required-tag">DEFAULT SUM</b>' : ''}</span><select class="aggregation-select" data-field="${key}">${AGGREGATIONS.map((op) => `<option value="${op}" ${(config.aggregations[key] || (key === 'quantity' ? 'SUM' : 'FIRST')) === op ? 'selected' : ''}>${op}</option>`).join('')}</select></label>`).join('')}</div>
    </div>
    <div class="preset-row"><label>Saved consolidation preset<select id="savedConsolidationSelect"><option value="">Choose a saved preset…</option>${savedConfigs.map((item) => `<option value="${item._id}">${esc(item.name)}</option>`).join('')}</select></label><button class="btn btn-secondary btn-small" id="applyConsolidationPreset">Apply preset</button></div>
    <div class="consolidation-actions"><p>Nothing is merged until you preview and explicitly confirm the result.</p><button class="btn btn-primary" id="previewConsolidation">Preview consolidation →</button></div>
    <div id="consolidationResult"></div>
  </div>`;
}
export function renderConsolidationResult(target, result) {
  const s = result.summary;
  const metrics = [['Original rows',s.originalCount],['Result records',s.resultCount],['Rows merged',s.mergedRows],['Conflicts',s.conflictCount],['Invalid rows',s.invalidRows]];
  const headers = Object.keys(result.rows[0] || {}).filter((key) => key !== '_sourceRows');
  const pageSize = 50;
  const pageCount = Math.max(1, Math.ceil(result.rows.length / pageSize));
  const page = Math.max(0, Math.min(Number(result.editPage || 0), pageCount - 1));
  result.editPage = page;
  const pageStart = page * pageSize;
  const tableRows = result.rows.slice(pageStart, pageStart + pageSize);
  const table = tableRows.length ? `<div class="consolidation-table-wrap"><table class="data-preview editable-import-table"><thead><tr><th>Source rows</th>${headers.map((h) => `<th>${esc(FIELD_LABELS[h] || h)}</th>`).join('')}<th>Action</th></tr></thead><tbody>${tableRows.map((row, index) => {
    const absoluteIndex = pageStart + index;
    const invalid = !String(row.productName ?? '').trim() || !Number.isInteger(Number(row.quantity)) || Number(row.quantity) <= 0;
    return `<tr data-edit-row="${absoluteIndex}" class="${invalid ? 'is-invalid-row' : ''}"><td class="source-row-cell">${esc((row._sourceRows || []).join(', ') || 'Manual')}</td>${headers.map((h) => {
      const numeric = ['quantity','mrp','purchasePrice','sellingPrice'].includes(h);
      const step = h === 'quantity' ? '1' : 'any';
      return `<td><input class="consolidated-cell" data-row="${absoluteIndex}" data-field="${esc(h)}" type="${numeric ? 'number' : 'text'}" ${numeric ? `step="${step}"` : ''} value="${esc(row[h] ?? '')}" aria-label="${esc(FIELD_LABELS[h] || h)} · row ${absoluteIndex + 1}"></td>`;
    }).join('')}<td><button type="button" class="btn-quiet danger remove-consolidated-row" data-row="${absoluteIndex}">Remove</button></td></tr>`;
  }).join('')}</tbody></table></div>` : '<p class="empty-result">No records found. Use “Add product row” to enter a record manually.</p>';
  const conflictList = result.conflicts.slice(0, 20).map((c) => `<li><strong>${esc(FIELD_LABELS[c.field] || c.field)}</strong>: ${c.values.map(esc).join(' / ')} <small>(source rows ${c.sourceRows.join(', ')})</small></li>`).join('');
  const classification = result.classification;
  const classificationPanel = classification ? `<div class="row-classification"><div class="classification-heading"><strong>${classification.format === 'voucher' ? 'Voucher-style format detected' : 'Simple product format detected'}</strong><span>${esc(classification.explanation)}</span></div><div class="classification-counts"><span><b>${classification.counts.product}</b> product rows kept</span><span><b>${classification.counts.voucherHeader}</b> voucher headers used</span><span><b>${classification.counts.serial}</b> serial rows ignored</span><span><b>${classification.counts.summary || 0}</b> total/summary rows ignored</span><span><b>${classification.counts.unknown}</b> unknown rows</span></div>${classification.unknownRows.length ? `<div class="warning-box">${classification.unknownRows.length} unrecognized row(s) were excluded from product processing. Review the examples and acknowledge before continuing: ${classification.unknownRows.slice(0,8).map((row) => `row ${row.rowNumber}: ${row.values.join(' | ')}`).map(esc).join('; ')}${classification.unknownRows.length > 8 ? '; …' : ''}</div><label class="unknown-acknowledgement"><input type="checkbox" id="acknowledgeUnknownRows" ${result.unknownRowsAcknowledged ? 'checked' : ''}> I reviewed the unrecognized rows and agree to continue without importing them.</label>` : ''}</div>` : '';
  target.innerHTML = `<section class="result-panel"><div class="result-title"><div><h3>Review and edit consolidated data</h3><p>${result.consolidated ? 'Grouped records are shown below.' : 'Original records are kept without merging.'}${result.truncated ? ' The full spreadsheet is processed; records are shown in pages.' : ''}</p></div><span class="review-badge">Review required</span></div>${classificationPanel}<div class="result-metrics">${metrics.map(([label,value]) => `<div><strong data-metric="${label}">${Number(value).toLocaleString()}</strong><span>${label}</span></div>`).join('')}</div>${s.invalidRows ? `<div class="warning-box" data-edit-validation>${s.invalidRows} record(s) need correction: Product Name is required and Quantity must be a positive whole number.</div>` : '<div class="success-box" data-edit-validation>All product names and quantities are valid.</div>'}${result.conflicts.length ? `<div class="conflict-box"><strong>Original consolidation conflicts</strong><small>These were detected before manual editing.</small><ul>${conflictList}</ul>${result.conflicts.length > 20 ? `<small>And ${result.conflicts.length - 20} more conflicts.</small>` : ''}</div>` : '<div class="success-box">No conflicting FIRST/LAST values detected.</div>'}<div class="result-table-toolbar"><div><div class="result-table-title">Editable records · ${result.rows.length} total</div><p class="review-help">Click any cell to edit it. You can correct values, add missing products or remove incorrect rows. Changes stay in this import session.</p></div><button type="button" class="btn btn-secondary btn-small" id="addConsolidatedRow">＋ Add product row</button></div>${table}<div class="consolidation-pagination"><button type="button" class="btn btn-secondary consolidated-page" data-page="${Math.max(0,page-1)}" ${page===0?'disabled':''}>← Previous</button><span>Page ${page+1} of ${pageCount}</span><button type="button" class="btn btn-secondary consolidated-page" data-page="${Math.min(pageCount-1,page+1)}" ${page >= pageCount-1?'disabled':''}>Next →</button></div><div class="result-confirm"><label>Preset name <input id="newConsolidationPresetName" placeholder="e.g. BUSY item-wise grouping"></label><button class="btn btn-secondary" id="saveConsolidationPreset">Save rules as preset</button><button class="btn btn-primary" id="confirmConsolidation">Confirm edited records →</button></div></section>`;
}

export function updateConsolidationEditStatus(target, result) {
  const validation = validateConsolidatedRows(result.rows);
  const metric = target.querySelector('[data-metric="Result records"]');
  const merged = target.querySelector('[data-metric="Rows merged"]');
  const invalid = target.querySelector('[data-metric="Invalid rows"]');
  if (metric) metric.textContent = result.rows.length.toLocaleString();
  if (merged) merged.textContent = result.summary.mergedRows.toLocaleString();
  if (invalid) invalid.textContent = validation.invalidCount.toLocaleString();
  const status = target.querySelector('[data-edit-validation]');
  if (status) {
    status.className = validation.invalidCount ? 'warning-box' : 'success-box';
    status.textContent = validation.invalidCount
      ? `${validation.invalidCount} record(s) need correction: Product Name is required and Quantity must be a positive whole number.`
      : 'All product names and quantities are valid.';
  }
  target.querySelectorAll('tr[data-edit-row]').forEach((tr) => {
    const index = Number(tr.dataset.editRow);
    const row = result.rows[index];
    const bad = row && (!String(row.productName ?? '').trim() || !Number.isInteger(Number(row.quantity)) || Number(row.quantity) <= 0);
    tr.classList.toggle('is-invalid-row', Boolean(bad));
  });
  return validation;
}
