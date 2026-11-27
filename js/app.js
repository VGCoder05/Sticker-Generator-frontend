import '../css/style.css';
import { apiRequest } from './api.js';
import { suggestMappings, validateMappings } from './features/column-mapping/mapping.logic.js';
import { renderMappingView, updateMappingSamples, renderMappingValidation } from './features/column-mapping/mapping.view.js';
import { createDefaultConfig, refreshConsolidationSummary, validateConsolidatedRows } from './features/consolidation/consolidation.logic.js';
import { renderConsolidationSetup, renderConsolidationResult, updateConsolidationEditStatus } from './features/consolidation/consolidation.view.js';
import { productPayloadFromForm } from './features/products/products.logic.js';
import { renderProductList, renderProductImportReview } from './features/products/products.view.js';
import { buildStockAllocations, validateAllocationInputs } from './features/stock-reconciliation/stock-reconciliation.logic.js';
import { renderStockReconciliation } from './features/stock-reconciliation/stock-reconciliation.view.js';
import Moveable from 'moveable';
import JsBarcode from 'jsbarcode';
import { makeGenerationId } from './features/sticker-generation/generation.logic.js';
import { renderGenerationSetup, renderStickerPreview } from './features/sticker-generation/generation.view.js';
import { renderHistoryList, renderHistoryDetails } from './features/generation-history/history.view.js';
import {
  exportStickerPdf,
  normalizePdfSettings,
  calculateSheetLayout,
  readPrintPresets,
  savePrintPreset,
  deletePrintPreset
} from './features/pdf-export/pdf-export.logic.js';
import { createElement, validateTemplate } from './features/templates/templates.logic.js';
import { renderTemplateLibrary, renderTemplateEditor } from './features/templates/templates.view.js';
import { renderSettings } from './features/settings/settings.view.js';
import { validateSettings } from './features/settings/settings.logic.js';

const toast = document.querySelector('#toast');
const fileInput = document.querySelector('#excelFile');
const importModal = document.querySelector('#importModal');
const mappingModal = document.querySelector('#mappingModal');
const consolidationModal = document.querySelector('#consolidationModal');
const consolidationContent = document.querySelector('#consolidationContent');
const productsModal = document.querySelector('#productsModal');
const productsContent = document.querySelector('#productsContent');
const templatesModal = document.querySelector('#templatesModal');
const templatesContent = document.querySelector('#templatesContent');
const generationModal = document.querySelector('#generationModal');
const generationContent = document.querySelector('#generationContent');
const historyModal = document.querySelector('#historyModal');
const historyContent = document.querySelector('#historyContent');

let historyPage = 1;
let historySearch = '';
let historySearchTimer = null;
let templateDraft = null;
let templateMoveable = null;
const mappingContent = document.querySelector('#mappingContent');
let toastTimer;
let selectedFile = null;
let importResult = null;
let mappingConfigs = [];
let currentMappings = {};
let confirmedMapping = null;
let consolidationConfigs = [];
let consolidationConfig = null;
let consolidationResult = null;
let confirmedImportData = null;
let stockReconciliationReview = null;
let stockReconciliationActions = {};

function notify(message) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
}

const settingsModal = document.querySelector('#settingsModal');
const settingsContent = document.querySelector('#settingsContent');

async function openSettings() {
  settingsModal.classList.add('open');
  settingsModal.setAttribute('aria-hidden', 'false');
  settingsContent.innerHTML = '<div class="loading-state">Loading workspace settings…</div>';

  try {
    const { data } = await apiRequest('/settings');
    settingsContent.innerHTML = renderSettings(data);
    bindSettingsEvents();
  } catch (error) {
    settingsContent.innerHTML = `<div class="loading-state error-state">${escapeHtml(error.message)}</div>`;
  }
}

function readSettingsForm() {
  return {
    businessName: settingsContent.querySelector('#settingBusinessName').value.trim(),
    codePrefix: settingsContent.querySelector('#settingCodePrefix').value.trim().toUpperCase(),
    codeDateFormat: settingsContent.querySelector('#settingCodeDateFormat').value,
    codeRandomLength: Number(settingsContent.querySelector('#settingCodeRandomLength').value),
    defaultBarcodeFormat: settingsContent.querySelector('#settingBarcodeFormat').value,
    defaultPaper: settingsContent.querySelector('#settingPaper').value,
    defaultOrientation: settingsContent.querySelector('#settingOrientation').value,
    defaultMargin: Number(settingsContent.querySelector('#settingMargin').value)
  };
}

function bindSettingsEvents() {
  settingsContent.querySelector('#saveSettings').addEventListener('click', async () => {
    const payload = readSettingsForm();
    const errors = validateSettings(payload);
    if (errors.length) return notify(errors.join(' '));

    try {
      await apiRequest('/settings', {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      notify('Workspace settings saved.');
    } catch (error) {
      notify(error.message);
    }
  });

  settingsContent.querySelector('#downloadBackup').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    button.textContent = 'Preparing backup…';

    try {
      const response = await fetch('/api/backup/export');

      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.message || 'Backup export failed.');
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');

      anchor.href = url;
      anchor.download = `sticker-studio-backup-${new Date().toISOString().slice(0, 10)}.json`;
      anchor.click();
      URL.revokeObjectURL(url);

      notify('Backup downloaded. Store a copy somewhere safe.');
    } catch (error) {
      notify(error.message);
    } finally {
      button.disabled = false;
      button.textContent = '↓ Download full backup';
    }
  });

  settingsContent.querySelector('#restoreBackupFile').addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size > 45 * 1024 * 1024) {
      notify('Backup file is too large. Maximum size is 45 MB.');
      event.target.value = '';
      return;
    }

    if (!window.confirm('Restore this backup by merging records? Existing records will not be overwritten. Continue?')) {
      event.target.value = '';
      return;
    }

    const result = settingsContent.querySelector('#backupResult');
    result.textContent = 'Validating and restoring backup…';

    try {
      const backup = JSON.parse(await file.text());
      const response = await apiRequest('/backup/restore', {
        method: 'POST',
        body: JSON.stringify(backup)
      });

      const lines = Object.entries(response.summary)
        .map(([name, counts]) => `${name}: ${counts.inserted} added, ${counts.skipped} skipped`);

      result.innerHTML = `
        <div class="backup-result">
          <strong>Restore completed</strong>
          <p>${escapeHtml(response.message)}</p>
          <ul>${lines.map(line => `<li>${escapeHtml(line)}</li>`).join('')}</ul>
        </div>
      `;

      notify('Backup restore completed. Review the import summary.');
      loadDashboard();
    } catch (error) {
      result.textContent = `Restore failed: ${error.message}`;
      notify(error.message);
    } finally {
      event.target.value = '';
    }
  });
}

async function loadDashboard() {
  const activity = document.querySelector('#dashboardActivity');

  try {
    const { data } = await apiRequest('/dashboard/summary');

    document.querySelector('#productCount').textContent = data.counts.products.toLocaleString();
    document.querySelector('#templateCount').textContent = data.counts.templates.toLocaleString();
    document.querySelector('#stickerCount').textContent = data.counts.stickers.toLocaleString();
    document.querySelector('#importCount').textContent = data.counts.imports.toLocaleString();

    if (!data.activities.length) {
      activity.innerHTML = `
        <div class="empty-state">
          <div class="empty-illustration">◷</div>
          <strong>No activity yet</strong>
          <p>Import an Excel file to begin your first sticker workflow.</p>
          <button class="btn btn-secondary" id="emptyImport">Import your first file</button>
        </div>
      `;
      activity.querySelector('#emptyImport').addEventListener('click', openExcelPicker);
      return;
    }

    activity.innerHTML = `
      <div class="activity-list">
        ${data.activities.map(item => `
          <article class="activity-item">
            <span class="activity-badge ${item.type}">${item.type === 'generation' ? '▣' : '⇧'}</span>
            <div class="activity-copy">
              <strong>${escapeHtml(item.title)}</strong>
              <span>${escapeHtml(item.detail)}</span>
            </div>
            <time>${new Date(item.date).toLocaleString()}</time>
          </article>
        `).join('')}
      </div>
    `;
  } catch (error) {
    document.querySelector('#productCount').textContent = '—';
    document.querySelector('#templateCount').textContent = '—';
    document.querySelector('#stickerCount').textContent = '—';
    document.querySelector('#importCount').textContent = '—';

    activity.innerHTML = `
      <div class="loading-state error-state">
        ${escapeHtml(error.message)}
        <button class="btn btn-secondary" id="retryDashboard">Retry</button>
      </div>
    `;

    activity.querySelector('#retryDashboard').addEventListener('click', loadDashboard);
  }
}

function openExcelPicker() {
  fileInput.click();
}

function closeImportModal() {
  importModal.classList.remove('open');
  importModal.setAttribute('aria-hidden', 'true');
  selectedFile = null;
  importResult = null;
  confirmedMapping = null;
  fileInput.value = '';
  document.querySelector('#continueMapping').disabled = true;
}

function closeMappingModal() {
  mappingModal.classList.remove('open');
  mappingModal.setAttribute('aria-hidden', 'true');
}

function formatSize(bytes) {
  return bytes < 1024 * 1024
    ? `${(bytes / 1024).toFixed(1)} KB`
    : `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function renderPreview(result) {
  const sheet = result.selectedSheet;

  document.querySelector('#importFileName').textContent = `${result.file.name} · ${formatSize(result.file.size)}`;
  document.querySelector('#importSummary').innerHTML = `
    <div><strong>${result.sheetCount}</strong><span>Worksheet${result.sheetCount === 1 ? '' : 's'}</span></div>
    <div><strong>${sheet.rowCount.toLocaleString()}</strong><span>Data rows</span></div>
    <div><strong>${sheet.columnCount}</strong><span>Columns detected</span></div>
  `;

  const select = document.querySelector('#sheetSelect');

  if (select.options.length !== result.sheets.length) {
    select.innerHTML = result.sheets
      .map(item => `<option value="${escapeHtml(item.name)}">${escapeHtml(item.name)}</option>`)
      .join('');
  }

  select.value = sheet.name;
  document.querySelector('#previewStatus').textContent = sheet.truncated
    ? `Showing first ${sheet.previewLimit} rows`
    : `${sheet.rowCount} rows found`;

  const table = document.querySelector('#previewTable');

  if (!sheet.headers.length) {
    table.innerHTML = `<div class="loading-state">${escapeHtml(sheet.warning || 'No data found in this worksheet.')}</div>`;
    document.querySelector('#continueMapping').disabled = true;
    return;
  }

  const head = sheet.headers.map(header => `<th>${escapeHtml(header)}</th>`).join('');
  const body = sheet.rows.map(row => `
    <tr>
      <td class="row-number">${row._rowNumber}</td>
      ${sheet.headers.map(header => `<td>${escapeHtml(displayValue(row[header]))}</td>`).join('')}
    </tr>
  `).join('');

  table.innerHTML = `
    <table class="data-preview">
      <thead><tr><th class="row-number">Row</th>${head}</tr></thead>
      <tbody>
        ${body || `<tr><td colspan="${sheet.headers.length + 1}" class="no-rows">No data rows found below the header.</td></tr>`}
      </tbody>
    </table>
  `;

  document.querySelector('#continueMapping').disabled = sheet.rowCount === 0;
}

function displayValue(value) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

async function uploadAndPreview(sheetName = '') {
  if (!selectedFile) return;

  const table = document.querySelector('#previewTable');
  table.innerHTML = '<div class="loading-state">Reading spreadsheet…</div>';
  document.querySelector('#sheetSelect').disabled = true;
  document.querySelector('#continueMapping').disabled = true;

  try {
    const formData = new FormData();
    formData.append('file', selectedFile);

    const query = sheetName ? `?sheetName=${encodeURIComponent(sheetName)}` : '';
    const response = await apiRequest(`/imports/preview${query}`, {
      method: 'POST',
      body: formData
    });

    importResult = response.data;
    renderPreview(importResult);
  } catch (error) {
    table.innerHTML = `<div class="loading-state error-state">${escapeHtml(error.message)}</div>`;
    notify(error.message);
  } finally {
    document.querySelector('#sheetSelect').disabled = false;
  }
}

async function openMappingStep() {
  if (!importResult?.selectedSheet?.headers?.length) return;

  importModal.classList.remove('open');
  importModal.setAttribute('aria-hidden', 'true');

  mappingModal.classList.add('open');
  mappingModal.setAttribute('aria-hidden', 'false');

  document.querySelector('#mappingFileName').textContent =
    `${importResult.file.name} · ${importResult.selectedSheet.name}`;
  mappingContent.innerHTML = '<div class="loading-state">Loading saved mapping configurations…</div>';

  try {
    const response = await apiRequest('/mappings');
    mappingConfigs = response.data;
  } catch {
    mappingConfigs = [];
  }

  currentMappings = suggestMappings(importResult.selectedSheet.headers);

  mappingContent.innerHTML = renderMappingView({
    headers: importResult.selectedSheet.headers,
    sheet: importResult.selectedSheet,
    mappings: currentMappings,
    savedConfigs: mappingConfigs
  });

  bindMappingEvents();
}

function bindMappingEvents() {
  mappingContent.querySelectorAll('.mapping-select').forEach(select => {
    select.addEventListener('change', () => {
      currentMappings[select.dataset.key] = select.value;
      updateMappingSamples(mappingContent, importResult.selectedSheet, select.dataset.key, select.value);
      renderMappingValidation(mappingContent, currentMappings);
    });
  });

  mappingContent.querySelector('#autoMapBtn').addEventListener('click', () => {
    currentMappings = suggestMappings(importResult.selectedSheet.headers);

    mappingContent.querySelectorAll('.mapping-select').forEach(select => {
      select.value = currentMappings[select.dataset.key] || '';
      updateMappingSamples(mappingContent, importResult.selectedSheet, select.dataset.key, select.value);
    });

    renderMappingValidation(mappingContent, currentMappings);
    notify('Suggested mappings applied. Review them before confirming.');
  });

  mappingContent.querySelector('#applySavedMapping').addEventListener('click', () => {
    const id = mappingContent.querySelector('#savedMappingSelect').value;
    const config = mappingConfigs.find(item => item._id === id);

    if (!config) return notify('Choose a saved mapping first.');

    currentMappings = Object.fromEntries(
      Object.keys(currentMappings).map(key => [
        key,
        config.mappings?.[key] && importResult.selectedSheet.headers.includes(config.mappings[key])
          ? config.mappings[key]
          : ''
      ])
    );

    mappingContent.querySelectorAll('.mapping-select').forEach(select => {
      select.value = currentMappings[select.dataset.key] || '';
      updateMappingSamples(mappingContent, importResult.selectedSheet, select.dataset.key, select.value);
    });

    renderMappingValidation(mappingContent, currentMappings);
    notify('Saved mapping applied. Check the matches for this spreadsheet.');
  });

  mappingContent.querySelector('#saveMappingBtn').addEventListener('click', saveCurrentMapping);

  mappingContent.querySelector('#confirmMappingBtn').addEventListener('click', () => {
    const validation = validateMappings(currentMappings);

    if (!validation.valid) {
      return notify('Fix the required or duplicate mappings before continuing.');
    }

    confirmedMapping = {
      headers: importResult.selectedSheet.headers,
      sheetName: importResult.selectedSheet.name,
      mappings: { ...currentMappings }
    };

    closeMappingModal();
    openConsolidationStep();
  });
}

async function openConsolidationStep() {
  consolidationModal.classList.add('open');
  consolidationModal.setAttribute('aria-hidden', 'false');
  document.querySelector('#consolidationFileName').textContent =
    `${importResult.file.name} · ${confirmedMapping.sheetName}`;
  consolidationContent.innerHTML = '<div class="loading-state">Loading saved consolidation presets…</div>';

  try {
    const response = await apiRequest('/consolidation/configs');
    consolidationConfigs = response.data;
  } catch {
    consolidationConfigs = [];
  }

  consolidationConfig = createDefaultConfig(confirmedMapping.mappings);
  renderConsolidationSetupView();
}

function renderConsolidationSetupView() {
  consolidationContent.innerHTML = renderConsolidationSetup({
    headers: confirmedMapping.headers,
    mappings: confirmedMapping.mappings,
    config: consolidationConfig,
    savedConfigs: consolidationConfigs
  });

  consolidationContent.querySelectorAll('input[name="consolidationMode"]').forEach(radio => {
    radio.addEventListener('change', () => {
      consolidationConfig.enabled = radio.value === 'yes';
      const rules = consolidationContent.querySelector('#consolidationRules');
      rules.classList.toggle('is-disabled', !consolidationConfig.enabled);
    });
  });

  consolidationContent.querySelector('#applyConsolidationPreset').addEventListener('click', () => {
    const preset = consolidationConfigs.find(
      item => item._id === consolidationContent.querySelector('#savedConsolidationSelect').value
    );

    if (!preset) return notify('Choose a saved preset first.');

    consolidationConfig.groupBy = (preset.groupBy || []).filter(
      key => confirmedMapping.mappings[key]
    );
    consolidationConfig.aggregations = { ...preset.aggregations };

    renderConsolidationSetupView();
    notify('Preset applied. Review the grouping fields and operations.');
  });

  consolidationContent.querySelector('#previewConsolidation').addEventListener('click', runConsolidationPreview);
}

function readConsolidationConfig() {
  consolidationConfig.enabled =
    consolidationContent.querySelector('input[name="consolidationMode"]:checked')?.value === 'yes';
  consolidationConfig.groupBy = [
    ...consolidationContent.querySelectorAll('.group-by-check:checked')
  ].map(input => input.value);
  consolidationConfig.aggregations = Object.fromEntries(
    [...consolidationContent.querySelectorAll('.aggregation-select')]
      .map(select => [select.dataset.field, select.value])
  );

  if (
    confirmedMapping.mappings.quantity &&
    !consolidationConfig.groupBy.includes('quantity')
  ) {
    consolidationConfig.aggregations.quantity = 'SUM';
  }

  return consolidationConfig;
}

async function runConsolidationPreview() {
  const config = readConsolidationConfig();

  if (config.enabled && !config.groupBy.length) {
    return notify('Select at least one grouping field, or choose to keep original records.');
  }

  const button = consolidationContent.querySelector('#previewConsolidation');
  button.disabled = true;
  button.textContent = 'Processing full spreadsheet…';

  const formData = new FormData();
  formData.append('file', selectedFile);
  formData.append('sheetName', confirmedMapping.sheetName);
  formData.append('mappings', JSON.stringify(confirmedMapping.mappings));
  formData.append('config', JSON.stringify(config));

  try {
    const response = await apiRequest('/consolidation/preview', {
      method: 'POST',
      body: formData
    });

    consolidationResult = response.data;
    renderConsolidationResult(
      consolidationContent.querySelector('#consolidationResult'),
      consolidationResult
    );

    const resultPanel = consolidationContent.querySelector('#consolidationResult');

    resultPanel.addEventListener('change', event => {
      if (event.target.matches('#acknowledgeUnknownRows')) {
        consolidationResult.unknownRowsAcknowledged = event.target.checked;
      }
    });

    resultPanel.addEventListener('input', event => {
      if (!event.target.matches('.consolidated-cell')) return;

      const row = consolidationResult.rows[Number(event.target.dataset.row)];
      if (!row) return;

      const field = event.target.dataset.field;
      const raw = event.target.value;
      row[field] = raw === '' ? '' : (event.target.type === 'number' ? Number(raw) : raw);

      refreshConsolidationSummary(consolidationResult);
      updateConsolidationEditStatus(resultPanel, consolidationResult);
    });

    resultPanel.addEventListener('click', event => {
      if (event.target.closest('#confirmConsolidation')) {
        confirmConsolidation();
        return;
      }

      if (event.target.closest('#saveConsolidationPreset')) {
        saveConsolidationPreset();
        return;
      }

      const pageButton = event.target.closest('.consolidated-page');

      if (pageButton) {
        consolidationResult.editPage = Number(pageButton.dataset.page);
        renderConsolidationResult(resultPanel, consolidationResult);
        return;
      }

      if (event.target.closest('#addConsolidatedRow')) {
        const keys = Object.keys(consolidationResult.rows[0] || {})
          .filter(key => key !== '_sourceRows');

        if (!keys.length) keys.push(...Object.keys(confirmedMapping.mappings));

        const row = Object.fromEntries(keys.map(key => [key, '']));
        row.quantity = '';
        row._sourceRows = [];
        consolidationResult.rows.push(row);

        refreshConsolidationSummary(consolidationResult);
        consolidationResult.editPage = Math.floor((consolidationResult.rows.length - 1) / 50);
        renderConsolidationResult(resultPanel, consolidationResult);

        const firstInput = resultPanel.querySelector(
          `.consolidated-cell[data-row="${consolidationResult.rows.length - 1}"][data-field="productName"]`
        );
        firstInput?.focus();
        return;
      }

      const button = event.target.closest('.remove-consolidated-row');
      if (!button) return;

      const index = Number(button.dataset.row);

      if (!window.confirm('Remove this record from the current import?')) return;

      consolidationResult.rows.splice(index, 1);
      refreshConsolidationSummary(consolidationResult);
      consolidationResult.editPage = Math.min(
        consolidationResult.editPage || 0,
        Math.max(0, Math.ceil(consolidationResult.rows.length / 50) - 1)
      );
      renderConsolidationResult(resultPanel, consolidationResult);
    });
  } catch (error) {
    notify(error.message);
  } finally {
    button.disabled = false;
    button.textContent = 'Preview consolidation →';
  }
}

async function saveConsolidationPreset() {
  const name = consolidationContent.querySelector('#newConsolidationPresetName').value.trim();

  if (!name) return notify('Enter a name for this consolidation preset.');

  const config = readConsolidationConfig();

  try {
    const { data } = await apiRequest('/consolidation/configs', {
      method: 'POST',
      body: JSON.stringify({
        name,
        groupBy: config.groupBy,
        aggregations: config.aggregations
      })
    });

    consolidationConfigs.unshift(data);
    renderConsolidationSetupView();
    notify('Consolidation preset saved.');
  } catch (error) {
    notify(error.message);
  }
}

async function confirmConsolidation() {
  if (!consolidationResult) return notify('Preview the data before confirming.');

  if (
    consolidationResult.classification?.requiresUnknownAcknowledgement &&
    !consolidationResult.unknownRowsAcknowledged &&
    !consolidationContent.querySelector('#acknowledgeUnknownRows')?.checked
  ) {
    return notify('Review and acknowledge the unrecognized rows before continuing.');
  }

  const validation = validateConsolidatedRows(consolidationResult.rows);

  if (!validation.valid) {
    consolidationResult.editPage = Math.floor(validation.errors[0].index / 50);
    renderConsolidationResult(
      consolidationContent.querySelector('#consolidationResult'),
      consolidationResult
    );
    return notify(
      `Resolve ${validation.invalidCount} invalid record(s). Product Name is required and Quantity must be a positive whole number.`
    );
  }

  if (consolidationResult.summary.conflictCount) {
    const proceed = window.confirm(
      `${consolidationResult.summary.conflictCount} field conflict(s) were detected. FIRST/LAST will use the selected operation. Continue anyway?`
    );
    if (!proceed) return;
  }

  const button = consolidationContent.querySelector('#confirmConsolidation');

  if (button) {
    button.disabled = true;
    button.textContent = 'Checking existing products…';
  }

  try {
    const response = await apiRequest('/products/import-preview', {
      method: 'POST',
      body: JSON.stringify({ records: consolidationResult.rows })
    });

    confirmedImportData = {
      rows: response.data.rows,
      sourceFile: importResult.file.name
    };

    consolidationModal.classList.remove('open');
    consolidationModal.setAttribute('aria-hidden', 'true');
    openProductImportReview(response.data);
  } catch (error) {
    notify(error.message);

    if (button) {
      button.disabled = false;
      button.textContent = 'Confirm consolidated data';
    }
  }
}

async function openProductImportReview(review) {
  productsModal.classList.add('open');
  productsModal.setAttribute('aria-hidden', 'false');
  productsContent.innerHTML = renderProductImportReview(review);

  productsContent.querySelector('#cancelProductImport').addEventListener('click', () => {
    productsModal.classList.remove('open');
    productsModal.setAttribute('aria-hidden', 'true');
  });

  productsContent.querySelectorAll('.import-action').forEach(select => {
    select.addEventListener('change', () => {
      const row = confirmedImportData.rows.find(
        item => item.index === Number(select.dataset.index)
      );
      if (row) row.action = select.value;
    });
  });

  productsContent.querySelector('#commitProductImport').addEventListener('click', commitProductImport);
}

async function commitProductImport() {
  const button = productsContent.querySelector('#commitProductImport');
  button.disabled = true;
  button.textContent = 'Saving products…';

  try {
    // Defaults apply to every row, including records beyond the visible review table.
    const rows = confirmedImportData.rows.map(row => ({
      ...row,
      action: row.action || row.suggestedAction
    }));

    const response = await apiRequest('/products/import', {
      method: 'POST',
      body: JSON.stringify({
        sourceFile: confirmedImportData.sourceFile,
        rows
      })
    });

    notify(
      `Products saved: ${response.data.created} created, ${response.data.updated} updated, ${response.data.kept} kept, ${response.data.skipped} skipped.`
    );

    try {
      const stockPreview = await apiRequest('/imports/stock-preview', {
        method: 'POST',
        body: JSON.stringify({
          sourceFile: confirmedImportData.sourceFile,
          records: confirmedImportData.rows
        })
      });

      stockReconciliationReview = stockPreview.data;
      stockReconciliationActions = {};
      openStockReconciliation(stockReconciliationReview);
    } catch (stockError) {
      confirmedImportData = null;
      notify(`Products were saved, but stock reconciliation could not start: ${stockError.message}`);
      await openProductsManager();
    }

    loadDashboard();
  } catch (error) {
    notify(error.message);
    button.disabled = false;
    button.textContent = 'Try saving again';
  }
}

function openStockReconciliation(review) {
  productsModal.classList.add('open');
  productsModal.setAttribute('aria-hidden', 'false');
  productsContent.innerHTML = renderStockReconciliation(review);

  const refreshAllocationTotals = () => {
    review.rows.forEach(row => {
      const container = productsContent.querySelector(
        `[data-allocation-container="${row.sourceIndex}"]`
      );
      if (!container) return;

      const total = [...container.querySelectorAll('.allocation-quantity')]
        .reduce((sum, input) => sum + Number(input.value || 0), 0);

      const output = productsContent.querySelector(`[data-total-for="${row.sourceIndex}"]`);
      output.textContent =
        `Allocated ${total} / ${row.quantity} units ${
          total === row.quantity ? '✓' : '— remaining ' + Math.max(0, row.quantity - total)
        }`;
      output.classList.toggle('is-valid', total === row.quantity);
    });
  };

  productsContent.onchange = event => {
    if (event.target.matches('.allocation-destination')) {
      const allocation = event.target.closest('.stock-allocation');
      allocation.querySelector('.allocation-new-fields').hidden =
        event.target.value !== 'new';
    }

    if (event.target.matches('.allocation-quantity')) refreshAllocationTotals();
  };

  productsContent.oninput = event => {
    if (event.target.matches('.allocation-quantity')) refreshAllocationTotals();
  };

  productsContent.querySelectorAll('.add-stock-split').forEach(button => {
    button.addEventListener('click', () => {
      const row = review.rows.find(item => item.sourceIndex === Number(button.dataset.index));
      const container = productsContent.querySelector(
        `[data-allocation-container="${row.sourceIndex}"]`
      );

      container.insertAdjacentHTML('beforeend', `
        <div class="stock-allocation">
          <div class="allocation-controls">
            <select class="allocation-destination">
              <option value="">Choose stock destination…</option>
              ${row.availableVariants.map(variant => `
                <option value="${variant._id}">
                  Existing · MRP ${variant.mrp ?? '—'} · Batch ${escapeHtml(variant.batchCode || '—')} · Stock ${variant.stockOnHand}
                </option>
              `).join('')}
              <option value="new" selected>＋ Create separate new variant</option>
            </select>
            <input class="allocation-quantity" type="number" min="1" step="1" value="1">
            <button type="button" class="btn-quiet danger remove-stock-allocation">×</button>
          </div>
          <div class="allocation-new-fields">
            <label>MRP (optional)
              <input class="allocation-mrp" type="number" min="0" step="0.01" value="${row.mrp ?? ''}">
            </label>
            <label>Batch (optional)
              <input class="allocation-batch" value="${escapeHtml(row.batchCode || '')}">
            </label>
          </div>
        </div>
      `);

      refreshAllocationTotals();
    });
  });

  productsContent.onclick = event => {
    if (event.target.closest('.remove-stock-allocation')) {
      event.target.closest('.stock-allocation').remove();
      refreshAllocationTotals();
    }
  };

  refreshAllocationTotals();

  productsContent.querySelector('#cancelStockReconciliation').addEventListener('click', async () => {
    confirmedImportData = null;
    stockReconciliationReview = null;
    await openProductsManager();
  });

  productsContent.querySelector('#confirmStockReconciliation').addEventListener(
    'click',
    commitStockReconciliation
  );
}

async function commitStockReconciliation() {
  const button = productsContent.querySelector('#confirmStockReconciliation');
  const errors = validateAllocationInputs(stockReconciliationReview.rows, productsContent);

  if (errors.length) return notify(errors.slice(0, 3).join(' '));

  button.disabled = true;
  button.textContent = 'Updating stock…';

  try {
    const allocations = buildStockAllocations(
      stockReconciliationReview.rows,
      productsContent
    );

    const response = await apiRequest('/imports/stock-commit', {
      method: 'POST',
      body: JSON.stringify({
        batchId: stockReconciliationReview.batchId,
        allocations
      })
    });

    notify(
      `Stock import complete: ${response.data.received} units added to existing variants, ${response.data.variantsCreated} new variants created.`
    );

    confirmedImportData = null;
    stockReconciliationReview = null;
    await openProductsManager();
    loadDashboard();
  } catch (error) {
    notify(error.message);
    button.disabled = false;
    button.textContent = 'Try confirming again';
  }
}

async function openProductsManager(search = '') {
  productsModal.classList.add('open');
  productsModal.setAttribute('aria-hidden', 'false');
  productsContent.innerHTML = '<div class="loading-state">Loading products…</div>';

  try {
    const response = await apiRequest(
      `/products${search ? `?search=${encodeURIComponent(search)}` : ''}`
    );

    productsContent.innerHTML = `
      <div class="products-toolbar">
        <input id="productSearch" type="search" placeholder="Search product name or code…" value="${escapeHtml(search)}">
        <div class="products-toolbar-actions">
          <span>${response.data.length} product(s)</span>
          <button class="btn btn-primary" type="button" id="newProductBtn">＋ New product</button>
        </div>
      </div>
      <div id="productList">${renderProductList(response.data)}</div>
    `;

    productsContent.querySelector('#productSearch').addEventListener('input', event => {
      clearTimeout(productsContent._searchTimer);
      productsContent._searchTimer = setTimeout(
        () => openProductsManager(event.target.value),
        300
      );
    });

    const productFormFields = (product = null) => {
      const value = key => escapeHtml(
        key === 'name'
          ? product?.name
          : key === 'productCode'
            ? product?.productCode
            : product?.fields?.[key] ?? ''
      );

      const customKeys = [
        'brand', 'category', 'mrp', 'batchCode', 'purchasePrice', 'sellingPrice',
        'expiryDate', 'manufacturingDate', 'supplierCode', 'serialNumber', 'color', 'size'
      ];

      const customFields = Object.fromEntries(
        Object.entries(product?.fields || {})
          .filter(([key]) => !customKeys.includes(key))
      );

      return `
        <div class="product-form-grid">
          <label>Product name *
            <input name="name" required value="${value('name')}" placeholder="e.g. Ceiling Fan">
          </label>
          <label>Product code / SKU
            <input name="productCode" value="${value('productCode')}" placeholder="SKU / code">
          </label>
          ${[
            ['brand', 'Brand'],
            ['category', 'Category'],
            ['mrp', 'Default MRP'],
            ['batchCode', 'Default batch'],
            ['purchasePrice', 'Purchase price'],
            ['sellingPrice', 'Selling price'],
            ['expiryDate', 'Expiry date'],
            ['manufacturingDate', 'Manufacturing date'],
            ['supplierCode', 'Supplier code'],
            ['serialNumber', 'Serial number'],
            ['color', 'Color'],
            ['size', 'Size']
          ].map(([key, label]) => `
            <label>${label}
              <input
                name="${key}"
                ${['mrp', 'purchasePrice', 'sellingPrice'].includes(key)
                  ? 'type="number" min="0" step="0.01"'
                  : ''}
                value="${value(key)}"
                placeholder="${label}"
              >
            </label>
          `).join('')}
          <label class="full-width">Other custom fields (JSON)
            <textarea name="customFields" rows="3">${escapeHtml(JSON.stringify(customFields, null, 2))}</textarea>
          </label>
        </div>
      `;
    };

    const showProductFormModal = (mode, product = null) => {
      productsContent.querySelector('#productFormModal')?.remove();

      const isEdit = mode === 'edit';
      const overlay = document.createElement('section');
      overlay.id = 'productFormModal';
      overlay.className = 'product-form-backdrop';
      overlay.setAttribute('aria-hidden', 'false');

      overlay.innerHTML = `
        <div class="product-form-dialog" role="dialog" aria-modal="true" aria-labelledby="productFormTitle">
          <div class="product-form-header">
            <div>
              <p class="eyebrow">PRODUCT MANAGEMENT</p>
              <h3 id="productFormTitle">${isEdit ? 'Edit product' : 'Create new product'}</h3>
              <p>${isEdit
                ? 'Update product details and default sticker values.'
                : 'Add a product to your catalogue.'}</p>
            </div>
            <button type="button" class="icon-close" data-close-product-form aria-label="Close">×</button>
          </div>
          <form id="productFormModalForm" class="product-form-modal-form">
            ${productFormFields(product)}
            <div class="review-actions">
              <button type="button" class="btn btn-secondary" data-close-product-form>Cancel</button>
              <button class="btn btn-primary" type="submit">${isEdit ? 'Save changes' : 'Create product'}</button>
            </div>
          </form>
        </div>
      `;

      productsContent.append(overlay);

      overlay.addEventListener('click', event => {
        if (event.target === overlay || event.target.closest('[data-close-product-form]')) {
          overlay.remove();
        }
      });

      overlay.querySelector('#productFormModalForm').addEventListener('submit', async event => {
        event.preventDefault();

        const form = event.currentTarget;
        let payload;

        try {
          payload = productPayloadFromForm(form);
        } catch (error) {
          return notify(error.message);
        }

        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        submit.textContent = isEdit ? 'Saving…' : 'Creating…';

        try {
          await apiRequest(isEdit ? `/products/${product._id}` : '/products', {
            method: isEdit ? 'PATCH' : 'POST',
            body: JSON.stringify(payload)
          });

          overlay.remove();
          notify(isEdit ? 'Product details updated.' : 'Product added.');
          openProductsManager(search);
          loadDashboard();
        } catch (error) {
          notify(error.message);
          submit.disabled = false;
          submit.textContent = isEdit ? 'Save changes' : 'Create product';
        }
      });

      overlay.querySelector('input[name="name"]')?.focus();
    };

    productsContent.querySelector('#newProductBtn').addEventListener(
      'click',
      () => showProductFormModal('create')
    );

    productsContent.querySelectorAll('.product-variants').forEach(button => {
      button.addEventListener('click', () => openProductVariants(button.dataset.id, search));
    });

    productsContent.querySelectorAll('.product-edit').forEach(button => {
      button.addEventListener('click', () => {
        const product = response.data.find(item => item._id === button.dataset.id);
        if (!product) return;
        showProductFormModal('edit', product);
      });
    });

    productsContent.querySelectorAll('.product-delete').forEach(button => {
      button.addEventListener('click', async () => {
        if (!window.confirm('Delete this product? Existing generated stickers will not be deleted.')) {
          return;
        }

        try {
          await apiRequest(`/products/${button.dataset.id}`, { method: 'DELETE' });
          notify('Product deleted.');
          openProductsManager(search);
          loadDashboard();
        } catch (error) {
          notify(error.message);
        }
      });
    });
  } catch (error) {
    productsContent.innerHTML = `<div class="loading-state error-state">${escapeHtml(error.message)}</div>`;
  }
}

async function openProductVariants(productId, search = '') {
  productsContent.innerHTML = '<div class="loading-state">Loading product variants…</div>';

  try {
    const response = await apiRequest(`/products/${productId}/variants`);
    const { product, variants } = response.data;

    productsContent.innerHTML = `
      <div class="variants-heading">
        <button class="btn btn-secondary" id="backToProducts">← Products</button>
        <div>
          <h3>${escapeHtml(product.name)}</h3>
          <p>Different MRP / batch combinations are stored as separate variants.</p>
        </div>
      </div>
      <form id="createVariantForm" class="variant-create-form">
        <input name="mrp" type="number" min="0" step="0.01" placeholder="MRP (optional)">
        <input name="batchCode" placeholder="Batch code (optional)">
        <input name="openingStock" type="number" min="1" step="1" value="1" required placeholder="Opening stock *">
        <button class="btn btn-primary" type="submit">＋ Add variant</button>
      </form>
      <div class="variant-list">
        ${variants.length
          ? variants.map(v => `
            <article class="variant-card">
              <div>
                <strong>${v.mrp === null || v.mrp === undefined
                  ? 'MRP not set'
                  : `MRP ₹${Number(v.mrp).toFixed(2)}`}</strong>
                <small>Batch: ${escapeHtml(v.batchCode || 'Not specified')}</small>
              </div>
              <div>
                <strong>${v.stockOnHand}</strong>
                <small>Units in stock</small>
              </div>
              <div class="variant-actions">
                <button class="btn-quiet variant-receive" data-id="${v._id}">Receive</button>
                <button class="btn-quiet variant-sell" data-id="${v._id}">Record sale</button>
                <button class="btn-quiet variant-edit" data-id="${v._id}">Edit</button>
                <button class="btn-quiet danger variant-delete" data-id="${v._id}">Delete</button>
              </div>
            </article>
          `).join('')
          : '<div class="products-empty">No variants yet. Add the first MRP / batch combination above.</div>'}
      </div>
      <p class="review-help">
        Stock changes are recorded in each variant's movement history. Stock cannot go below zero.
        A product can have multiple variants.
      </p>
    `;

    productsContent.querySelector('#backToProducts').addEventListener(
      'click',
      () => openProductsManager(search)
    );

    productsContent.querySelector('#createVariantForm').addEventListener('submit', async event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);

      try {
        await apiRequest(`/products/${productId}/variants`, {
          method: 'POST',
          body: JSON.stringify({
            mrp: data.get('mrp'),
            batchCode: data.get('batchCode'),
            openingStock: data.get('openingStock')
          })
        });

        notify('Variant created.');
        openProductVariants(productId, search);
      } catch (error) {
        notify(error.message);
      }
    });

    productsContent.querySelectorAll('.variant-receive').forEach(button => {
      button.addEventListener('click', () => {
        const card = button.closest('.variant-card');
        card.querySelector('.variant-stock-form')?.remove();

        const form = document.createElement('form');
        form.className = 'variant-stock-form';
        form.innerHTML = `
          <label>Quantity received
            <input name="quantity" type="number" min="1" step="1" value="1" required>
          </label>
          <label>Note (optional)
            <input name="note" placeholder="Purchase / opening stock">
          </label>
          <button class="btn btn-primary">Add stock</button>
          <button type="button" class="btn btn-secondary cancel-stock">Cancel</button>
        `;

        card.append(form);
        form.querySelector('input').focus();
        form.querySelector('.cancel-stock').addEventListener('click', () => form.remove());

        form.addEventListener('submit', async event => {
          event.preventDefault();
          const data = new FormData(form);
          const quantity = Number(data.get('quantity'));

          if (!Number.isInteger(quantity) || quantity <= 0) {
            return notify('Enter a positive whole-number quantity.');
          }

          try {
            await apiRequest(`/products/${productId}/variants/${button.dataset.id}/stock`, {
              method: 'POST',
              body: JSON.stringify({
                type: 'received',
                quantityChange: quantity,
                note: data.get('note')
              })
            });

            notify(`${quantity} units added to stock.`);
            openProductVariants(productId, search);
          } catch (error) {
            notify(error.message);
          }
        });
      });
    });

    productsContent.querySelectorAll('.variant-sell').forEach(button => {
      button.addEventListener('click', async () => {
        const quantity = Number(window.prompt('Quantity sold', '1'));
        if (!Number.isInteger(quantity) || quantity <= 0) return;

        const note = window.prompt('Note (optional)', '') ?? '';

        try {
          await apiRequest(`/products/${productId}/variants/${button.dataset.id}/stock`, {
            method: 'POST',
            body: JSON.stringify({
              type: 'sold',
              quantityChange: -quantity,
              note
            })
          });

          notify('Sale recorded.');
          openProductVariants(productId, search);
        } catch (error) {
          notify(error.message);
        }
      });
    });

    productsContent.querySelectorAll('.variant-edit').forEach(button => {
      button.addEventListener('click', () => {
        const variant = variants.find(item => item._id === button.dataset.id);
        if (!variant) return;

        const card = button.closest('.variant-card');

        card.innerHTML = `
          <form class="variant-edit-form">
            <label>MRP (optional)
              <input name="mrp" type="number" min="0" step="0.01" value="${variant.mrp ?? ''}">
            </label>
            <label>Batch (optional)
              <input name="batchCode" value="${escapeHtml(variant.batchCode || '')}">
            </label>
            <label>Additional attributes (JSON)
              <textarea name="attributes" rows="2">${escapeHtml(JSON.stringify(variant.attributes || {}, null, 2))}</textarea>
            </label>
            <div class="variant-actions">
              <button class="btn btn-primary">Save changes</button>
              <button type="button" class="btn btn-secondary cancel-variant-edit">Cancel</button>
            </div>
          </form>
        `;

        card.querySelector('.cancel-variant-edit').addEventListener(
          'click',
          () => openProductVariants(productId, search)
        );

        card.querySelector('form').addEventListener('submit', async event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          let attributes;

          try {
            attributes = JSON.parse(data.get('attributes') || '{}');
          } catch {
            return notify('Additional attributes must be valid JSON.');
          }

          try {
            await apiRequest(`/products/${productId}/variants/${variant._id}`, {
              method: 'PATCH',
              body: JSON.stringify({
                mrp: data.get('mrp'),
                batchCode: data.get('batchCode'),
                attributes
              })
            });

            notify('Variant updated.');
            openProductVariants(productId, search);
          } catch (error) {
            notify(error.message);
          }
        });
      });
    });

    productsContent.querySelectorAll('.variant-delete').forEach(button => {
      button.addEventListener('click', async () => {
        if (!window.confirm('Delete this variant and its stock movement history?')) return;

        try {
          await apiRequest(`/products/${productId}/variants/${button.dataset.id}`, {
            method: 'DELETE'
          });

          notify('Variant deleted.');
          openProductVariants(productId, search);
        } catch (error) {
          notify(error.message);
        }
      });
    });
  } catch (error) {
    productsContent.innerHTML = `
      <div class="loading-state error-state">${escapeHtml(error.message)}</div>
      <button class="btn btn-secondary" id="backToProducts">← Products</button>
    `;

    productsContent.querySelector('#backToProducts')?.addEventListener(
      'click',
      () => openProductsManager(search)
    );
  }
}

async function openTemplates() {
  templatesModal.classList.add('open');
  templatesModal.setAttribute('aria-hidden', 'false');
  templatesContent.innerHTML = '<div class="loading-state">Loading templates…</div>';

  try {
    const response = await apiRequest('/templates');
    templatesContent.innerHTML = renderTemplateLibrary(response.data);

    templatesContent.querySelector('#newTemplate').addEventListener('click', () => {
      editTemplate({
        name: '',
        description: '',
        width: 50,
        height: 30,
        unit: 'mm',
        elements: [],
        selectedId: null
      });
    });

    templatesContent.querySelectorAll('.edit-template').forEach(button => {
      button.addEventListener('click', async () => {
        try {
          const result = await apiRequest(`/templates/${button.dataset.id}`);
          editTemplate({
            ...result.data,
            selectedId: result.data.elements[0]?.id || null
          });
        } catch (error) {
          notify(error.message);
        }
      });
    });
  } catch (error) {
    templatesContent.innerHTML = `<div class="loading-state error-state">${escapeHtml(error.message)}</div>`;
  }
}

function editTemplate(template) {
  templateDraft = JSON.parse(JSON.stringify(template));
  renderTemplateEditorState();
}

function renderTemplateEditorState() {
  if (!templateDraft) return;

  if (templateMoveable) {
    templateMoveable.destroy();
    templateMoveable = null;
  }

  templatesContent.innerHTML = renderTemplateEditor(templateDraft);
  const canvas = templatesContent.querySelector('#stickerCanvas');

  templatesContent.querySelector('#backToTemplates').addEventListener('click', openTemplates);

  templatesContent.querySelectorAll('[data-add]').forEach(button => {
    button.addEventListener('click', () => {
      const element = createElement(button.dataset.add, templateDraft.elements.length);
      templateDraft.elements.push(element);
      templateDraft.selectedId = element.id;
      renderTemplateEditorState();
    });
  });

  templatesContent.querySelectorAll('[data-select-element]').forEach(button => {
    button.addEventListener('click', () => {
      templateDraft.selectedId = button.dataset.selectElement;
      renderTemplateEditorState();
    });
  });

  templatesContent.querySelector('#templateName').addEventListener('input', event => {
    templateDraft.name = event.target.value;
  });

  templatesContent.querySelector('#templateDescription').addEventListener('input', event => {
    templateDraft.description = event.target.value;
  });

  ['templateWidth', 'templateHeight'].forEach(id => {
    templatesContent.querySelector(`#${id}`).addEventListener('change', event => {
      templateDraft[id === 'templateWidth' ? 'width' : 'height'] = Number(event.target.value);
      renderTemplateEditorState();
    });
  });

  templatesContent.querySelectorAll('[data-prop]').forEach(input => {
    input.addEventListener('change', () => {
      const el = templateDraft.elements.find(item => item.id === templateDraft.selectedId);
      if (!el) return;

      const key = input.dataset.prop;
      el[key] = input.type === 'checkbox'
        ? input.checked
        : (['x', 'y', 'width', 'height'].includes(key) ? Number(input.value) : input.value);

      renderTemplateEditorState();
    });
  });

  templatesContent.querySelectorAll('[data-style]').forEach(input => {
    input.addEventListener('change', () => {
      const el = templateDraft.elements.find(item => item.id === templateDraft.selectedId);
      if (!el) return;

      el.style[input.dataset.style] = input.dataset.style === 'fontSize'
        ? Number(input.value)
        : input.value;

      renderTemplateEditorState();
    });
  });

  templatesContent.querySelector('#deleteElement')?.addEventListener('click', () => {
    templateDraft.elements = templateDraft.elements.filter(
      item => item.id !== templateDraft.selectedId
    );
    templateDraft.selectedId = templateDraft.elements[0]?.id || null;
    renderTemplateEditorState();
  });

  templatesContent.querySelector('#saveTemplate').addEventListener('click', saveTemplateDraft);

  const target = canvas?.querySelector(
    `[data-element-id="${CSS.escape(templateDraft.selectedId || '')}"]`
  );

  if (target) {
    templateMoveable = new Moveable(canvas, {
      target,
      draggable: true,
      resizable: true,
      origin: false,
      keepRatio: false,
      throttleDrag: 0,
      throttleResize: 0
    });

    templateMoveable.on('drag', ({ target: node, left, top }) => {
      node.style.left = `${left}px`;
      node.style.top = `${top}px`;
    });

    templateMoveable.on('dragEnd', ({ target: node }) => {
      const el = templateDraft.elements.find(item => item.id === templateDraft.selectedId);
      if (!el) return;

      el.x = Math.max(0, Number.parseFloat(node.style.left) / 3);
      el.y = Math.max(0, Number.parseFloat(node.style.top) / 3);
      renderTemplateEditorState();
    });

    templateMoveable.on('resize', ({ target: node, width, height, drag }) => {
      node.style.width = `${width}px`;
      node.style.height = `${height}px`;
      node.style.left = `${drag.left}px`;
      node.style.top = `${drag.top}px`;
    });

    templateMoveable.on('resizeEnd', ({ target: node }) => {
      const el = templateDraft.elements.find(item => item.id === templateDraft.selectedId);
      if (!el) return;

      el.x = Math.max(0, Number.parseFloat(node.style.left) / 3);
      el.y = Math.max(0, Number.parseFloat(node.style.top) / 3);
      el.width = Number.parseFloat(node.style.width) / 3;
      el.height = Number.parseFloat(node.style.height) / 3;
      renderTemplateEditorState();
    });
  }
}

async function saveTemplateDraft() {
  templateDraft.name = templatesContent.querySelector('#templateName').value;
  templateDraft.description = templatesContent.querySelector('#templateDescription').value;
  templateDraft.width = Number(templatesContent.querySelector('#templateWidth').value);
  templateDraft.height = Number(templatesContent.querySelector('#templateHeight').value);

  const { valid, errors } = validateTemplate(templateDraft);
  if (!valid) return notify(errors[0]);

  const payload = {
    name: templateDraft.name,
    description: templateDraft.description,
    width: templateDraft.width,
    height: templateDraft.height,
    unit: 'mm',
    elements: templateDraft.elements
  };

  try {
    if (templateDraft._id) {
      await apiRequest(`/templates/${templateDraft._id}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    } else {
      const result = await apiRequest('/templates', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      templateDraft._id = result.data._id;
    }

    notify('Template saved.');
    templateDraft = null;

    if (templateMoveable) {
      templateMoveable.destroy();
      templateMoveable = null;
    }

    await openTemplates();
    loadDashboard();
  } catch (error) {
    notify(error.message);
  }
}

async function openStickerGeneration() {
  generationModal.classList.add('open');
  generationModal.setAttribute('aria-hidden', 'false');
  generationContent.innerHTML = '<div class="loading-state">Loading templates, products and variants…</div>';

  try {
    const [templateResponse, productResponse] = await Promise.all([
      apiRequest('/templates'),
      apiRequest('/products')
    ]);

    const templates = templateResponse.data;
    const products = productResponse.data;

    const variantEntries = await Promise.all(products.map(async product => {
      try {
        const response = await apiRequest(`/products/${product._id}/variants`);
        return [product._id, response.data.variants.filter(v => v.isActive)];
      } catch {
        return [product._id, []];
      }
    }));

    const variantsByProduct = Object.fromEntries(variantEntries);
    generationContent.innerHTML = renderGenerationSetup(templates, products, variantsByProduct);

    generationContent.querySelectorAll('.generation-variant-check').forEach(check => {
      check.addEventListener('change', () => {
        const quantity = generationContent.querySelector(
          `[data-quantity-for="${check.dataset.variantId}"]`
        );
        quantity.disabled = !check.checked;
        updateGenerationCount();
      });
    });

    generationContent.querySelectorAll('.generation-quantity').forEach(input => {
      input.addEventListener('input', updateGenerationCount);
    });

    generationContent.querySelector('#previewStickerGeneration')
      .addEventListener('click', createStickerGeneration);
  } catch (error) {
    generationContent.innerHTML = `<div class="loading-state error-state">${escapeHtml(error.message)}</div>`;
  }
}

function getGenerationItems() {
  return [...generationContent.querySelectorAll('.generation-variant-check:checked')].map(check => {
    const variantId = check.dataset.variantId;
    const values = Object.fromEntries(
      [...generationContent.querySelectorAll(`[data-sticker-value-for="${variantId}"]`)]
        .map(input => [input.dataset.valueKey, input.value])
    );

    return {
      variantId,
      quantity: Number(
        generationContent.querySelector(`[data-quantity-for="${variantId}"]`).value
      ),
      values
    };
  });
}

function updateGenerationCount() {
  const total = getGenerationItems().reduce(
    (sum, item) => sum + (Number.isInteger(item.quantity) && item.quantity > 0 ? item.quantity : 0),
    0
  );

  const count = generationContent.querySelector('#generationSelectedCount');
  if (count) count.textContent = `${total.toLocaleString()} stickers selected`;
}

async function createStickerGeneration() {
  const templateId = generationContent.querySelector('#generationTemplate').value;
  const items = getGenerationItems();

  if (!templateId) return notify('Choose a sticker template first.');
  if (!items.length) return notify('Select at least one product variant.');

  if (items.some(item => !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 500)) {
    return notify('Each quantity must be a whole number from 1 to 500.');
  }

  for (const item of items) {
    const input = generationContent.querySelector(
      `[data-quantity-for="${item.variantId}"]`
    );

    if (item.quantity > Number(input.max)) {
      return notify(`Sticker quantity cannot exceed available stock (${input.max}).`);
    }
  }

  const total = items.reduce((sum, item) => sum + item.quantity, 0);
  if (total > 5000) return notify('A generation can contain up to 5,000 stickers.');

  if (!window.confirm(
    `Generate ${total} individual stickers? This will permanently save ${total} unique codes.`
  )) {
    return;
  }

  const button = generationContent.querySelector('#previewStickerGeneration');
  button.disabled = true;
  button.textContent = 'Generating unique codes…';

  try {
    const response = await apiRequest('/stickers', {
      method: 'POST',
      body: JSON.stringify({
        templateId,
        items,
        generationId: makeGenerationId()
      })
    });

    const stickers = response.data.stickers;
    generationContent.innerHTML = renderStickerPreview(stickers);

    generationContent.querySelectorAll('.sticker-barcode').forEach(svg => {
      try {
        JsBarcode(svg, svg.dataset.barcode, {
          format: svg.dataset.format || 'CODE128',
          displayValue: svg.dataset.displayValue === 'true',
          margin: 0,
          width: 1.4,
          height: 28,
          fontSize: 9,
          textMargin: 2
        });
      } catch {
        svg.replaceWith(document.createTextNode(svg.dataset.barcode));
      }
    });

    generationContent.querySelector('#printGeneratedStickers')
      .addEventListener('click', () => window.print());

    mountPdfExport(generationContent, '.generated-sticker-grid .generated-sticker');
    notify(`${stickers.length} stickers generated and saved.`);
    loadDashboard();
  } catch (error) {
    notify(error.message);
    button.disabled = false;
    button.textContent = 'Preview stickers →';
  }
}

async function openGenerationHistory(page = 1, search = historySearch) {
  historyPage = page;
  historySearch = search;
  historyModal.classList.add('open');
  historyModal.setAttribute('aria-hidden', 'false');
  historyContent.innerHTML = '<div class="loading-state">Loading generation history…</div>';

  try {
    const query = new URLSearchParams({
      page: String(page),
      limit: '20',
      search
    });

    const response = await apiRequest(`/generation-history?${query}`);
    historyContent.innerHTML = renderHistoryList(response.data, search);

    historyContent.querySelector('#historySearch').addEventListener('input', event => {
      clearTimeout(historySearchTimer);
      historySearchTimer = setTimeout(
        () => openGenerationHistory(1, event.target.value),
        300
      );
    });

    historyContent.querySelector('#refreshHistory').addEventListener(
      'click',
      () => openGenerationHistory(historyPage, historySearch)
    );

    historyContent.querySelector('#historyPrev').addEventListener(
      'click',
      () => openGenerationHistory(historyPage - 1)
    );

    historyContent.querySelector('#historyNext').addEventListener(
      'click',
      () => openGenerationHistory(historyPage + 1)
    );

    historyContent.querySelectorAll('.history-open').forEach(button => {
      button.addEventListener(
        'click',
        () => openGenerationDetails(button.dataset.generationId)
      );
    });
  } catch (error) {
    historyContent.innerHTML = `<div class="loading-state error-state">${escapeHtml(error.message)}</div>`;
  }
}

async function openGenerationDetails(generationId) {
  historyContent.innerHTML = '<div class="loading-state">Loading saved stickers…</div>';

  try {
    const response = await apiRequest(
      `/generation-history/${encodeURIComponent(generationId)}`
    );
    const stickers = response.data;

    historyContent.innerHTML = renderHistoryDetails(stickers);

    const checks = [...historyContent.querySelectorAll('.history-sticker-check')];
    const updateCount = () => {
      historyContent.querySelector('#historySelectedCount').textContent =
        `${checks.filter(check => check.checked).length} selected`;
    };

    checks.forEach(check => check.addEventListener('change', updateCount));

    historyContent.querySelector('#selectAllHistory').addEventListener('change', event => {
      checks.forEach(check => {
        check.checked = event.target.checked;
      });
      updateCount();
    });

    historyContent.querySelector('#backToHistory').addEventListener(
      'click',
      () => openGenerationHistory(historyPage, historySearch)
    );

    historyContent.querySelector('#reprintAll').addEventListener(
      'click',
      () => reprintSavedStickers(generationId, null)
    );

    historyContent.querySelector('#reprintSelected').addEventListener('click', () => {
      const ids = checks.filter(check => check.checked).map(check => check.value);
      if (!ids.length) return notify('Select at least one sticker to reprint.');
      reprintSavedStickers(generationId, ids);
    });

    historyContent.querySelectorAll('.sticker-barcode').forEach(svg => {
      try {
        JsBarcode(svg, svg.dataset.barcode, {
          format: svg.dataset.format || 'CODE128',
          displayValue: svg.dataset.displayValue === 'true',
          margin: 0,
          width: 1.4,
          height: 28,
          fontSize: 9,
          textMargin: 2
        });
      } catch {
        svg.replaceWith(document.createTextNode(svg.dataset.barcode));
      }
    });

    mountPdfExport(historyContent, '.history-sticker-item .generated-sticker', true);
  } catch (error) {
    historyContent.innerHTML = `<div class="loading-state error-state">${escapeHtml(error.message)}</div>`;
  }
}

async function reprintSavedStickers(generationId, stickerIds) {
  const count = stickerIds?.length || 'all';

  if (!window.confirm(
    `Reprint ${count} saved sticker(s)? Their existing unique codes will be reused.`
  )) {
    return;
  }

  try {
    const response = await apiRequest(
      `/generation-history/${encodeURIComponent(generationId)}/reprint`,
      {
        method: 'POST',
        body: JSON.stringify(stickerIds ? { stickerIds } : {})
      }
    );

    const stickers = response.data.stickers;

    historyContent.innerHTML = renderStickerPreview(stickers)
      .replace('Sticker preview', 'Reprint preview')
      .replace(
        'individual stickers generated and saved.',
        'existing stickers · original codes preserved.'
      );

    historyContent.querySelectorAll('.sticker-barcode').forEach(svg => {
      try {
        JsBarcode(svg, svg.dataset.barcode, {
          format: svg.dataset.format || 'CODE128',
          displayValue: svg.dataset.displayValue === 'true',
          margin: 0,
          width: 1.4,
          height: 28,
          fontSize: 9,
          textMargin: 2
        });
      } catch {
        svg.replaceWith(document.createTextNode(svg.dataset.barcode));
      }
    });

    historyContent.querySelector('#printGeneratedStickers')
      .addEventListener('click', () => window.print());

    mountPdfExport(historyContent, '.generated-sticker-grid .generated-sticker');
    notify(`${stickers.length} existing stickers ready to reprint. No new codes created.`);
  } catch (error) {
    notify(error.message);
  }
}

function mountPdfExport(container, stickerSelector, selectable = false) {
  const panel = container.querySelector('[data-pdf-export-panel]');
  if (!panel) return;

  const presets = readPrintPresets();

  panel.addEventListener('click', event => event.stopPropagation());
  panel.addEventListener('pointerdown', event => event.stopPropagation());
  panel.addEventListener('input', event => event.stopPropagation());
  panel.addEventListener('change', event => event.stopPropagation());

  panel.innerHTML = `
    <div class="pdf-export-heading">
      <div>
        <strong>PDF sheet layout</strong>
        <small>Configure sheet layout, repeat quantities and printer calibration.</small>
      </div>
      <label class="pdf-individual-toggle">
        <input type="checkbox" id="pdfIndividualPages"> One sticker per page
      </label>
    </div>

    <div class="pdf-settings-grid">
      <label>Saved print preset
        <select id="pdfPreset">
          <option value="">Choose preset…</option>
          ${presets.map(preset => `
            <option value="${escapeHtml(preset.id)}">${escapeHtml(preset.name)}</option>
          `).join('')}
        </select>
      </label>

      <label>Measurement unit
        <select id="pdfUnit">
          <option value="mm">Millimetres (mm)</option>
          <option value="in">Inches (in)</option>
        </select>
      </label>

      <label>Paper size
        <select id="pdfPaper">
          <option value="A4">A4 (210 × 297 mm)</option>
          <option value="A5">A5 (148 × 210 mm)</option>
          <option value="Letter">Letter (215.9 × 279.4 mm)</option>
          <option value="Legal">Legal (215.9 × 355.6 mm)</option>
          <option value="Custom">Custom</option>
        </select>
      </label>

      <label>Orientation
        <select id="pdfOrientation">
          <option value="portrait">Portrait</option>
          <option value="landscape">Landscape</option>
        </select>
      </label>

      <label>Custom width (<span data-unit-label>mm</span>)
        <input id="pdfPaperWidth" type="number" min="0.1" max="1000" step="any" value="210">
      </label>

      <label>Custom height (<span data-unit-label>mm</span>)
        <input id="pdfPaperHeight" type="number" min="0.1" max="1000" step="any" value="297">
      </label>

      <label>Sticker columns
        <input id="pdfColumns" type="number" min="1" max="20" value="2">
      </label>

      <label>Sticker rows
        <input id="pdfRows" type="number" min="1" max="50" value="5">
      </label>

      <label>Page margin (<span data-unit-label>mm</span>)
        <input id="pdfMargin" type="number" min="0" step="0.5" value="8">
      </label>

      <label>Horizontal gap (<span data-unit-label>mm</span>)
        <input id="pdfGapX" type="number" min="0" step="0.5" value="2">
      </label>

      <label>Vertical gap (<span data-unit-label>mm</span>)
        <input id="pdfGapY" type="number" min="0" step="0.5" value="2">
      </label>

      <label>Print scale (%)
        <input id="pdfScale" type="number" min="50" max="150" step="0.5" value="100">
      </label>

      <label>Calibration X (<span data-unit-label>mm</span>)
        <input id="pdfOffsetX" type="number" min="-20" max="20" step="0.1" value="0">
      </label>

      <label>Calibration Y (<span data-unit-label>mm</span>)
        <input id="pdfOffsetY" type="number" min="-20" max="20" step="0.1" value="0">
      </label>

      <label>Sticker range · from
        <input id="pdfRangeStart" type="number" min="1" value="1">
      </label>

      <label>Sticker range · to
        <input id="pdfRangeEnd" type="number" min="1" value="">
      </label>

      <label>Copies per selected sticker
        <input id="pdfCopies" type="number" min="1" max="100" value="1">
      </label>

      <label class="pdf-check-setting">
        <input type="checkbox" id="pdfCutLines"> Add cut marks
      </label>

      <label class="pdf-check-setting">
        <input type="checkbox" id="pdfAlignmentGuides"> Add alignment guides
      </label>
    </div>

    <div class="pdf-export-actions">
      <button class="btn btn-secondary" id="savePdfPreset">Save current preset</button>
      <button class="btn btn-secondary" id="deletePdfPreset">Delete preset</button>
      <button class="btn btn-secondary" id="previewPdfLayout">Preview sheet layout</button>
      <button class="btn btn-primary" id="exportStickerPdf">Export PDF</button>
      <span id="pdfExportStatus"></span>
    </div>

    <div id="pdfSheetPreview" class="pdf-sheet-preview" aria-live="polite"></div>
  `;

  const getBaseElements = () => {
    let elements = [...container.querySelectorAll(stickerSelector)];

    if (selectable) {
      const selected = new Set(
        [...container.querySelectorAll('.history-sticker-check:checked')]
          .map(checkbox => checkbox.value)
      );

      elements = elements.filter(element => selected.has(element.dataset.stickerId));
    }

    const start = Math.max(
      1,
      Number(panel.querySelector('#pdfRangeStart').value || 1)
    );
    const end = Number(
      panel.querySelector('#pdfRangeEnd').value || elements.length
    );

    if (!Number.isInteger(start) || !Number.isInteger(end) || start > end || start > elements.length) {
      throw new Error(`Enter a valid sticker range from 1 to ${elements.length}.`);
    }

    return elements.slice(start - 1, Math.min(end, elements.length));
  };

  // Return raw form values here. Do not normalize until buildOutput().
  // This lets exportStickerPdf() receive the original paperWidth/paperHeight
  // fields instead of normalized width/height fields.
  const getSettings = elements => {
    const raw = {
      paper: panel.querySelector('#pdfPaper').value,
      unit: panel.querySelector('#pdfUnit').value,
      orientation: panel.querySelector('#pdfOrientation').value,
      paperWidth: panel.querySelector('#pdfPaperWidth').value,
      paperHeight: panel.querySelector('#pdfPaperHeight').value,
      columns: panel.querySelector('#pdfColumns').value,
      rows: panel.querySelector('#pdfRows').value,
      margin: panel.querySelector('#pdfMargin').value,
      gapX: panel.querySelector('#pdfGapX').value,
      gapY: panel.querySelector('#pdfGapY').value,
      scalePercent: panel.querySelector('#pdfScale').value,
      offsetX: panel.querySelector('#pdfOffsetX').value,
      offsetY: panel.querySelector('#pdfOffsetY').value,
      cutLines: panel.querySelector('#pdfCutLines').checked,
      alignmentGuides: panel.querySelector('#pdfAlignmentGuides').checked
    };

    if (panel.querySelector('#pdfIndividualPages').checked) {
      const width = Number.parseFloat(elements[0]?.style.width);
      const height = Number.parseFloat(elements[0]?.style.height);
      const margin = Number(raw.margin);
      const displayFactor = raw.unit === 'in' ? 1 / 25.4 : 1;

      raw.paper = 'Custom';
      raw.paperWidth = (width + margin * 2) * displayFactor;
      raw.paperHeight = (height + margin * 2) * displayFactor;
      raw.columns = 1;
      raw.rows = 1;
    }

    return raw;
  };

  const buildOutput = () => {
    const base = getBaseElements();

    if (!base.length) {
      throw new Error(selectable ? 'Select stickers above first.' : 'No stickers are available.');
    }

    const copies = Number(panel.querySelector('#pdfCopies').value);

    if (!Number.isInteger(copies) || copies < 1 || copies > 100) {
      throw new Error('Copies must be a whole number from 1 to 100.');
    }

    if (base.length * copies > 10000) {
      throw new Error('PDF export is limited to 10,000 sticker placements at a time.');
    }

    const elements = Array.from({ length: copies }, () => base).flat();
    const rawSettings = getSettings(base);
    const settings = normalizePdfSettings(rawSettings);

    return {
      base,
      elements,
      rawSettings,
      settings
    };
  };

  const preview = () => {
    const result = buildOutput();
    const { elements, settings } = result;

    const stickerWidth = Number.parseFloat(elements[0].style.width);
    const stickerHeight = Number.parseFloat(elements[0].style.height);
    const layout = calculateSheetLayout(stickerWidth, stickerHeight, settings);

    if (!layout.fits) {
      throw new Error(
        `Layout does not fit. Needs ${layout.requiredWidth.toFixed(1)} × ${layout.requiredHeight.toFixed(1)} mm; ` +
        `available ${layout.usableWidth.toFixed(1)} × ${layout.usableHeight.toFixed(1)} mm.`
      );
    }

    const page = document.createElement('div');
    page.className = 'pdf-preview-page';
    page.style.aspectRatio = `${settings.width}/${settings.height}`;
    page.style.padding =
      `${settings.margin / settings.height * 100}% ${settings.margin / settings.width * 100}%`;
    page.style.gridTemplateColumns = `repeat(${settings.columns}, minmax(0, 1fr))`;
    page.style.gridTemplateRows = `repeat(${settings.rows}, minmax(0, 1fr))`;
    page.style.columnGap = `${settings.gapX / settings.width * 100}%`;
    page.style.rowGap = `${settings.gapY / settings.height * 100}%`;

    elements.slice(0, layout.capacity).forEach(element => {
      const clone = element.cloneNode(true);
      clone.style.width = '100%';
      clone.style.height = '100%';
      clone.style.minHeight = '0';
      clone.style.boxShadow = 'none';
      clone.style.transform = `scale(${settings.scalePercent / 100})`;

      if (settings.cutLines) clone.style.outline = '1px dashed #999';

      page.append(clone);
    });

    if (settings.alignmentGuides) {
      page.classList.add('pdf-preview-guides');
    }

    const pages = Math.ceil(elements.length / layout.capacity);
    const displayedSize = panel.querySelector('#pdfUnit').value === 'in'
      ? `${(settings.width / 25.4).toFixed(3)} × ${(settings.height / 25.4).toFixed(3)} in`
      : `${settings.width} × ${settings.height} mm`;

    panel.querySelector('#pdfSheetPreview').innerHTML = `
      <div class="pdf-preview-caption">
        First page preview · ${layout.capacity} stickers per page · ${pages} page(s) ·
        ${elements.length} placements · ${displayedSize}
      </div>
    `;

    panel.querySelector('#pdfSheetPreview').append(page);

    return {
      ...result,
      pages
    };
  };

  const readFormSettings = () => ({
    paper: panel.querySelector('#pdfPaper').value,
    unit: panel.querySelector('#pdfUnit').value,
    orientation: panel.querySelector('#pdfOrientation').value,
    paperWidth: panel.querySelector('#pdfPaperWidth').value,
    paperHeight: panel.querySelector('#pdfPaperHeight').value,
    columns: panel.querySelector('#pdfColumns').value,
    rows: panel.querySelector('#pdfRows').value,
    margin: panel.querySelector('#pdfMargin').value,
    gapX: panel.querySelector('#pdfGapX').value,
    gapY: panel.querySelector('#pdfGapY').value,
    scalePercent: panel.querySelector('#pdfScale').value,
    offsetX: panel.querySelector('#pdfOffsetX').value,
    offsetY: panel.querySelector('#pdfOffsetY').value,
    cutLines: panel.querySelector('#pdfCutLines').checked,
    alignmentGuides: panel.querySelector('#pdfAlignmentGuides').checked
  });

  const applySettings = raw => {
    const unit = raw.unit || 'mm';

    panel.querySelector('#pdfUnit').value = unit;
    panel.dataset.dimensionUnit = unit;
    refreshUnitLabels();

    Object.entries({
      paper: 'pdfPaper',
      orientation: 'pdfOrientation',
      paperWidth: 'pdfPaperWidth',
      paperHeight: 'pdfPaperHeight',
      columns: 'pdfColumns',
      rows: 'pdfRows',
      margin: 'pdfMargin',
      gapX: 'pdfGapX',
      gapY: 'pdfGapY',
      scalePercent: 'pdfScale',
      offsetX: 'pdfOffsetX',
      offsetY: 'pdfOffsetY',
      cutLines: 'pdfCutLines',
      alignmentGuides: 'pdfAlignmentGuides'
    }).forEach(([key, id]) => {
      const element = panel.querySelector(`#${id}`);

      if (raw[key] !== undefined) {
        if (element.type === 'checkbox') {
          element.checked = Boolean(raw[key]);
        } else {
          element.value = raw[key];
        }
      }
    });

    panel.querySelector('#pdfPaper').dispatchEvent(new Event('change'));
  };

  const refreshUnitLabels = () => {
    const unit = panel.querySelector('#pdfUnit').value;

    panel.querySelectorAll('[data-unit-label]').forEach(label => {
      label.textContent = unit;
    });
  };

  panel.querySelector('#pdfUnit').addEventListener('change', () => {
    const previous = panel.dataset.dimensionUnit || 'mm';
    const next = panel.querySelector('#pdfUnit').value;

    if (previous !== next) {
      const ratio = next === 'in' ? 1 / 25.4 : 25.4;

      [
        '#pdfPaperWidth',
        '#pdfPaperHeight',
        '#pdfMargin',
        '#pdfGapX',
        '#pdfGapY',
        '#pdfOffsetX',
        '#pdfOffsetY'
      ].forEach(selector => {
        const input = panel.querySelector(selector);
        const value = Number(input.value);

        if (Number.isFinite(value)) {
          input.value = String(Number((value * ratio).toFixed(4)));
        }
      });

      panel.dataset.dimensionUnit = next;
    }

    refreshUnitLabels();
  });

  panel.dataset.dimensionUnit = 'mm';

  panel.querySelector('#pdfPaper').addEventListener('change', event => {
    const custom = event.target.value === 'Custom';
    panel.querySelector('#pdfPaperWidth').disabled = !custom;
    panel.querySelector('#pdfPaperHeight').disabled = !custom;
  });

  panel.querySelector('#pdfIndividualPages').addEventListener('change', event => {
    const disabled = event.target.checked;

    [
      '#pdfPaper',
      '#pdfOrientation',
      '#pdfPaperWidth',
      '#pdfPaperHeight',
      '#pdfColumns',
      '#pdfRows'
    ].forEach(selector => {
      panel.querySelector(selector).disabled = disabled;
    });
  });

  panel.querySelector('#pdfPreset').addEventListener('change', event => {
    const preset = readPrintPresets().find(item => item.id === event.target.value);
    if (preset) applySettings(preset.settings);
  });

  panel.querySelector('#savePdfPreset').addEventListener('click', () => {
    const name = window.prompt('Name this reusable print layout:');
    if (name === null) return;

    try {
      savePrintPreset(name, readFormSettings());
      notify('Print preset saved on this browser.');
    } catch (error) {
      notify(error.message);
    }
  });

  panel.querySelector('#deletePdfPreset').addEventListener('click', () => {
    const id = panel.querySelector('#pdfPreset').value;

    if (!id) return notify('Choose a saved preset first.');
    if (!window.confirm('Delete this print preset?')) return;

    deletePrintPreset(id);
    panel.querySelector(`#pdfPreset option[value="${CSS.escape(id)}"]`)?.remove();
    panel.querySelector('#pdfPreset').value = '';
    notify('Print preset deleted.');
  });

  panel.querySelector('#previewPdfLayout').addEventListener('click', () => {
    try {
      const result = preview();
      panel.querySelector('#pdfExportStatus').textContent =
        `${result.elements.length} placements · ${result.pages} page(s)`;
    } catch (error) {
      panel.querySelector('#pdfExportStatus').textContent = error.message;
    }
  });

  panel.querySelector('#exportStickerPdf').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    panel.querySelector('#pdfExportStatus').textContent = 'Preparing high-resolution PDF…';

    try {
      const result = preview();

      // Pass raw form settings. exportStickerPdf normalizes them itself.
      // Passing result.settings here would normalize an already-normalized object
      // and lose paperWidth/paperHeight for Custom paper sizes.
      const exported = await exportStickerPdf(result.elements, result.rawSettings);

      panel.querySelector('#pdfExportStatus').textContent =
        `Exported ${exported.count} placements across ${exported.pages} page(s).`;
      notify('PDF exported successfully. Existing sticker codes are unchanged.');
    } catch (error) {
      panel.querySelector('#pdfExportStatus').textContent = error.message;
      notify(error.message);
    } finally {
      button.disabled = false;
    }
  });

  panel.querySelector('#pdfPaper').dispatchEvent(new Event('change'));

  apiRequest('/settings')
    .then(({ data }) => {
      panel.querySelector('#pdfUnit').value = 'mm';
      panel.dataset.dimensionUnit = 'mm';
      refreshUnitLabels();
      panel.querySelector('#pdfPaper').value = data.defaultPaper || 'A4';
      panel.querySelector('#pdfOrientation').value =
        (data.defaultOrientation || 'Portrait').toLowerCase();
      panel.querySelector('#pdfMargin').value = data.defaultMargin ?? 5;
      panel.querySelector('#pdfPaper').dispatchEvent(new Event('change'));
    })
    .catch(() => {});
}

async function saveCurrentMapping() {
  const name = mappingContent.querySelector('#mappingConfigName').value.trim();
  const validation = validateMappings(currentMappings);

  if (!name) return notify('Enter a name for this mapping configuration.');
  if (!validation.valid) return notify('Complete the required mappings before saving.');

  try {
    const { data } = await apiRequest('/mappings', {
      method: 'POST',
      body: JSON.stringify({
        name,
        headers: importResult.selectedSheet.headers,
        mappings: currentMappings,
        sourceSheetName: importResult.selectedSheet.name
      })
    });

    mappingConfigs.unshift(data);
    notify('Mapping configuration saved.');
  } catch (error) {
    notify(error.message);
  }
}

fileInput.addEventListener('change', async event => {
  const file = event.target.files?.[0];
  if (!file) return;

  selectedFile = file;

  if (file.size > 15 * 1024 * 1024) {
    notify('File is too large. Maximum allowed size is 15 MB.');
    fileInput.value = '';
    selectedFile = null;
    return;
  }

  importModal.classList.add('open');
  importModal.setAttribute('aria-hidden', 'false');
  document.querySelector('#importFileName').textContent = file.name;
  document.querySelector('#previewTable').innerHTML =
    '<div class="loading-state">Reading spreadsheet…</div>';
  document.querySelector('#sheetSelect').innerHTML = '';

  await uploadAndPreview();
});

document.querySelector('#sheetSelect').addEventListener('change', event => {
  uploadAndPreview(event.target.value);
});

document.querySelector('#closeImport').addEventListener('click', closeImportModal);
document.querySelector('#continueMapping').addEventListener('click', openMappingStep);
document.querySelector('#closeMapping').addEventListener('click', closeMappingModal);

document.querySelector('#closeConsolidation').addEventListener('click', () => {
  consolidationModal.classList.remove('open');
  consolidationModal.setAttribute('aria-hidden', 'true');
});

consolidationModal.addEventListener('click', event => {
  if (event.target === consolidationModal) {
    consolidationModal.classList.remove('open');
    consolidationModal.setAttribute('aria-hidden', 'true');
  }
});

importModal.addEventListener('click', event => {
  if (event.target === importModal) closeImportModal();
});

mappingModal.addEventListener('click', event => {
  if (event.target === mappingModal) closeMappingModal();
});

document.querySelectorAll('#importBtn, #actionImport, #emptyImport').forEach(button => {
  button.addEventListener('click', openExcelPicker);
});

document.querySelector('#actionTemplate').addEventListener('click', openTemplates);
document.querySelector('#actionGenerate').addEventListener('click', openStickerGeneration);

document.querySelector('#closeGeneration').addEventListener('click', () => {
  generationModal.classList.remove('open');
  generationModal.setAttribute('aria-hidden', 'true');
});

document.querySelector('#closeHistory').addEventListener('click', () => {
  historyModal.classList.remove('open');
  historyModal.setAttribute('aria-hidden', 'true');
});

document.querySelector('#closeSettings').addEventListener('click', () => {
  settingsModal.classList.remove('open');
  settingsModal.setAttribute('aria-hidden', 'true');
});

settingsModal.addEventListener('click', event => {
  if (event.target === settingsModal) {
    settingsModal.classList.remove('open');
    settingsModal.setAttribute('aria-hidden', 'true');
  }
});

historyModal.addEventListener('click', event => {
  if (event.target === historyModal) {
    historyModal.classList.remove('open');
    historyModal.setAttribute('aria-hidden', 'true');
  }
});

generationModal.addEventListener('click', event => {
  if (event.target === generationModal) {
    generationModal.classList.remove('open');
    generationModal.setAttribute('aria-hidden', 'true');
  }
});

document.querySelector('#actionProducts').addEventListener(
  'click',
  () => openProductsManager()
);

document.querySelector('#closeTemplates').addEventListener('click', () => {
  templatesModal.classList.remove('open');
  templatesModal.setAttribute('aria-hidden', 'true');

  if (templateMoveable) {
    templateMoveable.destroy();
    templateMoveable = null;
  }
});

templatesModal.addEventListener('click', event => {
  if (event.target === templatesModal) {
    templatesModal.classList.remove('open');
    templatesModal.setAttribute('aria-hidden', 'true');

    if (templateMoveable) {
      templateMoveable.destroy();
      templateMoveable = null;
    }
  }
});

document.querySelector('#closeProducts').addEventListener('click', () => {
  productsModal.classList.remove('open');
  productsModal.setAttribute('aria-hidden', 'true');
});

productsModal.addEventListener('click', event => {
  if (event.target === productsModal) {
    productsModal.classList.remove('open');
    productsModal.setAttribute('aria-hidden', 'true');
  }
});

document.querySelectorAll('.nav-item').forEach(link => {
  link.addEventListener('click', event => {
    event.preventDefault();

    document.querySelectorAll('.nav-item').forEach(item => {
      item.classList.remove('active');
    });

    link.classList.add('active');

    const label = link.textContent.replace(/^[^A-Za-z]+/, '').trim();

    if (label === 'Excel imports') openExcelPicker();
    else if (label === 'Products') openProductsManager();
    else if (label === 'Templates') openTemplates();
    else if (label === 'Generate stickers') openStickerGeneration();
    else if (label === 'Generation history') openGenerationHistory();
    else if (label === 'Settings & backup') openSettings();
    else if (label !== 'Dashboard') {
      notify(`${label} module is coming in a later milestone.`);
    }
  });
});

loadDashboard();