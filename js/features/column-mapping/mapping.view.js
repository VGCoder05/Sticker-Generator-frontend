import { SYSTEM_FIELDS, getSampleValues, validateMappings } from './mapping.logic.js';

const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

export function renderMappingView({ headers, sheet, mappings, savedConfigs = [] }) {
  const validation = validateMappings(mappings);
  const rows = SYSTEM_FIELDS.map((field) => {
    const options = [`<option value="">— Not mapped —</option>`, ...headers.map((header) => `<option value="${escape(header)}" ${mappings[field.key] === header ? 'selected' : ''}>${escape(header)}</option>`)].join('');
    const samples = getSampleValues(sheet, mappings[field.key]);
    return `<div class="mapping-row" data-field="${field.key}">
      <div class="mapping-field"><strong>${field.label}</strong>${field.required ? '<span class="required-tag">Required</span>' : '<span class="optional-tag">Optional</span>'}</div>
      <div class="mapping-select-wrap"><select class="mapping-select" data-key="${field.key}">${options}</select></div>
      <div class="mapping-samples">${samples.length ? samples.map((value) => `<span title="${escape(value)}">${escape(value)}</span>`).join('') : '<span class="sample-empty">Select a column to preview values</span>'}</div>
    </div>`;
  }).join('');
  const configOptions = savedConfigs.map((config) => `<option value="${config._id}">${escape(config.name)}</option>`).join('');
  return `<div class="mapping-panel">
    <div class="mapping-intro"><div><p class="eyebrow">MILESTONE 3 · COLUMN MAPPING</p><h3>Match spreadsheet columns</h3><p>Tell Sticker Studio which spreadsheet column contains each product detail. Suggestions are automatic, but you stay in control.</p></div><div class="mapping-source"><span>WORKSHEET</span><strong>${escape(sheet.name)}</strong><small>${headers.length} columns detected</small></div></div>
    <div class="mapping-toolbar"><label for="savedMappingSelect">Reuse saved mapping</label><select id="savedMappingSelect"><option value="">Choose a saved configuration…</option>${configOptions}</select><button class="btn btn-secondary btn-small" id="applySavedMapping" ${savedConfigs.length ? '' : 'disabled'}>Apply</button><button class="btn btn-quiet btn-small" id="autoMapBtn">Auto-map fields</button></div>
    <div class="mapping-table"><div class="mapping-table-head"><span>APPLICATION FIELD</span><span>SPREADSHEET COLUMN</span><span>SAMPLE VALUES</span></div>${rows}</div>
    <div class="mapping-validation ${validation.valid ? 'is-valid' : 'is-invalid'}" id="mappingValidation">${validation.valid ? '✓ Required fields are mapped and no source column is used twice.' : `! ${validation.missing.length ? `Required fields missing: ${validation.missing.join(', ')}.` : ''} ${validation.duplicates.length ? 'A spreadsheet column is mapped to more than one field.' : ''}`}</div>
    <div class="mapping-save-row"><div><label for="mappingConfigName">Save this mapping for reuse</label><input id="mappingConfigName" type="text" maxlength="80" placeholder="e.g. BUSY Sales Export" /></div><button class="btn btn-secondary" id="saveMappingBtn">Save mapping</button></div>
    <div class="mapping-footer"><p>Nothing is saved as a product yet. Mapping only defines how the imported columns should be interpreted.</p><button class="btn btn-primary" id="confirmMappingBtn" ${validation.valid ? '' : 'disabled'}>Confirm mapping <span>→</span></button></div>
  </div>`;
}

export function updateMappingSamples(container, sheet, key, header) {
  const row = container.querySelector(`[data-field="${key}"] .mapping-samples`);
  const samples = getSampleValues(sheet, header);
  row.innerHTML = samples.length ? samples.map((value) => `<span title="${escape(value)}">${escape(value)}</span>`).join('') : '<span class="sample-empty">Select a column to preview values</span>';
}

export function renderMappingValidation(container, mappings) {
  const validation = validateMappings(mappings);
  const element = container.querySelector('#mappingValidation');
  element.className = `mapping-validation ${validation.valid ? 'is-valid' : 'is-invalid'}`;
  element.textContent = validation.valid ? '✓ Required fields are mapped and no source column is used twice.' : `! ${validation.missing.length ? `Required fields missing: ${validation.missing.join(', ')}.` : ''} ${validation.duplicates.length ? 'A spreadsheet column is mapped to more than one field.' : ''}`;
  container.querySelector('#confirmMappingBtn').disabled = !validation.valid;
  return validation;
}
