const field = (label, id, value, type = 'text', extra = '') => `<label>${label}<input id="${id}" type="${type}" value="${String(value ?? '').replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;')}" ${extra}></label>`;
const select = (label, id, value, options) => `<label>${label}<select id="${id}">${options.map(([v,t]) => `<option value="${v}" ${value===v?'selected':''}>${t}</option>`).join('')}</select></label>`;
export function renderSettings(settings, patterns = []) {
  return `<div class="settings-content">
    <section class="settings-section"><h3>Workspace</h3><p>Basic identity used in the application and exported backups.</p><div class="settings-grid">${field('Business / workspace name','settingBusinessName',settings.businessName)}</div></section>
    <section class="settings-section"><h3>Sticker code defaults</h3><p>These settings apply to newly generated stickers. Existing sticker codes never change.</p><div class="settings-grid">${field('Code prefix','settingCodePrefix',settings.codePrefix)}${select('Date segment','settingCodeDateFormat',settings.codeDateFormat,[['YYMMDD','YYMMDD'],['YYYYMMDD','YYYYMMDD'],['NONE','No date']])}${field('Random characters (4–20)','settingCodeRandomLength',settings.codeRandomLength,'number','min="4" max="20"')}${select('Default barcode format','settingBarcodeFormat',settings.defaultBarcodeFormat,[['CODE128','CODE 128'],['EAN13','EAN-13']])}</div><div class="settings-example" id="codeExample">Example: ${settings.codePrefix}-261127-AB12CD34. EAN-13 uses a standards-compliant 13-digit numeric code and does not use the prefix/date/random-length pattern.</div></section>
    <section class="settings-section"><h3>Custom barcode patterns</h3><p>Create reusable patterns. Use tokens: {YY}, {YYYY}, {MM}, {DD}, {COUNT}, {RANDOM}, {PREFIX}, {SUFFIX}, {PRODUCT}. Example: {PREFIX}-{YY}{MM}{DD}-{COUNT}.</p>
      <div class="settings-grid">
        ${field('Pattern name','barcodePatternName','Food Packaging')}
        ${field('Pattern format','barcodePatternFormat','{YY}{MM}{DD}{COUNT}')}
        ${field('Prefix','barcodePatternPrefix','GE')}
        ${field('Suffix','barcodePatternSuffix','')}
        ${field('Counter length','barcodeCounterLength',5,'number','min="1" max="20"')}
        ${field('Starting counter','barcodeStartingCounter',1,'number','min="0"')}
        ${select('Barcode type','barcodePatternType','CODE128',[['CODE128','CODE 128'],['EAN13','EAN-13']])}
        ${field('Date / reset timezone','barcodePatternTimezone','Asia/Kolkata')}
        ${select('Counter scope','barcodeCounterScope','independent',[['independent','Independent per product'],['shared','Shared among selected products'],['global','Global across application'],['custom','Custom sequence groups']])}
        <label>Shared product IDs (comma-separated)<input id="barcodeSharedProductIds" placeholder="MongoDB product IDs"></label>
        <label>Custom groups (JSON)<textarea id="barcodeCustomGroups" rows="3" placeholder='[{"name":"Food Products","productIds":["..."]}]'></textarea></label>
        ${select('Reset policy','barcodeResetPolicy','daily',[['never','Never'],['daily','Daily'],['monthly','Monthly'],['yearly','Yearly'],['interval','Custom interval'],['manual','Manual reset'],['newBatch','New batch']])}
        ${field('Custom interval (days)','barcodeResetInterval',1,'number','min="1"')}
        ${select('Overflow behaviour','barcodeOverflow','stop',[['stop','Stop'],['expand','Expand'],['reset','Reset'],['custom','Custom policy'],['noLimit','No Limit']])}
        ${select('Custom overflow policy','barcodeOverflowPolicy','stop',[['stop','Stop'],['expand','Expand'],['reset','Reset']])}
      </div><div class="settings-actions"><button class="btn btn-primary" id="saveBarcodePattern">Save barcode pattern</button></div>
      <div class="saved-pattern-list">${patterns.length ? patterns.map(p=>`<div class="saved-pattern-row"><div><strong>${p.name}</strong><small><code>${p.pattern}</code> · ${p.counterScope} · ${p.resetPolicy} · ${p.overflow}</small></div><button class="btn btn-secondary reset-barcode-pattern" data-id="${p._id}">Manual reset</button><button class="btn btn-danger-soft delete-barcode-pattern" data-id="${p._id}">Delete</button></div>`).join('') : '<p>No custom patterns saved yet.</p>'}</div>
      <div class="settings-example" id="barcodePatternLivePreview">Live preview: GE-261128-00001 · MOM</div><small>Preview uses the current date and sample counter 1. Actual codes use saved sequence counters.</small>
    </section>
    <section class="settings-section"><h3>Print defaults</h3><p>Starting values for future print workflows.</p><div class="settings-grid">${select('Paper size','settingPaper',settings.defaultPaper,[['A4','A4'],['A5','A5'],['Letter','Letter'],['Legal','Legal'],['Custom','Custom']])}${select('Orientation','settingOrientation',settings.defaultOrientation,[['Portrait','Portrait'],['Landscape','Landscape']])}${field('Default page margin (mm)','settingMargin',settings.defaultMargin,'number','min="0" max="50" step="0.5"')}</div></section>
    <div class="settings-actions"><button class="btn btn-primary" id="saveSettings">Save settings</button></div>
    <section class="settings-section backup-section"><h3>Backup & restore</h3><p>Export a JSON backup of products, variants, templates, sticker records, stock import history, mapping presets, consolidation presets and settings.</p><div class="backup-actions"><button class="btn btn-secondary" id="downloadBackup">↓ Download full backup</button><label class="btn btn-secondary" for="restoreBackupFile">↑ Choose backup to restore</label><input id="restoreBackupFile" type="file" accept=".json,application/json" hidden></div><div class="backup-warning"><strong>Safe restore mode:</strong> restore merges records by their original IDs. Existing records are not overwritten. Conflicting unique values are skipped and reported. This is not a destructive database replacement.</div><div id="backupResult" aria-live="polite"></div></section>
  </div>`;
}
