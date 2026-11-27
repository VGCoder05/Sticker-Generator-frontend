import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { normalizePdfSettings, calculateSheetLayout } from './pdf-layout.logic.js';

export { normalizePdfSettings, calculateSheetLayout } from './pdf-layout.logic.js';

export const PRINT_PRESETS_KEY = 'sticker-studio-print-presets-v1';
const MAX_PRESET_NAME_LENGTH = 60;
const MAX_PRESETS = 30;

export function readPrintPresets() {
  try {
    const parsed = JSON.parse(localStorage.getItem(PRINT_PRESETS_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter(p => p && typeof p.name === 'string') : [];
  } catch {
    return [];
  }
}

export function savePrintPreset(name, settings) {
  const cleanName = String(name || '').trim();
  if (!cleanName) throw new Error('Enter a name for this print preset.');
  if (cleanName.length > MAX_PRESET_NAME_LENGTH) {
    throw new Error(`Preset name must be ${MAX_PRESET_NAME_LENGTH} characters or fewer.`);
  }
  // Validate before persisting so a broken preset can never be saved/loaded later.
  normalizePdfSettings(settings);

  const presets = readPrintPresets().filter(p => p.name.toLowerCase() !== cleanName.toLowerCase());
  presets.unshift({ id: `preset-${Date.now()}`, name: cleanName, settings: { ...settings } });
  localStorage.setItem(PRINT_PRESETS_KEY, JSON.stringify(presets.slice(0, MAX_PRESETS)));
  return presets;
}

export function deletePrintPreset(id) {
  const presets = readPrintPresets().filter(p => p.id !== id);
  localStorage.setItem(PRINT_PRESETS_KEY, JSON.stringify(presets));
  return presets;
}

export async function exportStickerPdf(stickerElements, rawSettings, filename = 'sticker-sheet.pdf') {
  if (!Array.isArray(stickerElements) || stickerElements.length === 0) {
    throw new Error('There are no stickers selected for PDF export.');
  }

  const settings = normalizePdfSettings(rawSettings);
  const first = stickerElements[0];
  const originalWidth = Number.parseFloat(first.style.width);
  const originalHeight = Number.parseFloat(first.style.height);
  if (!Number.isFinite(originalWidth) || originalWidth <= 0 || !Number.isFinite(originalHeight) || originalHeight <= 0) {
    throw new Error('Sticker dimensions could not be read from the saved template.');
  }

  // Layout math only ever uses the FIRST sticker's size for every slot on the sheet.
  // Guard against silently stretching/squashing stickers that don't match that size.
  const SIZE_TOLERANCE = 0.01;
  stickerElements.forEach((element, i) => {
    const w = Number.parseFloat(element.style.width);
    const h = Number.parseFloat(element.style.height);
    if (Math.abs(w - originalWidth) > SIZE_TOLERANCE || Math.abs(h - originalHeight) > SIZE_TOLERANCE) {
      throw new Error(`Sticker at position ${i + 1} has a different size than the rest of the sheet.`);
    }
  });

  const layout = calculateSheetLayout(originalWidth, originalHeight, settings);
  if (!layout.fits) {
    throw new Error(
      `This layout does not fit. Required ${layout.requiredWidth.toFixed(1)} × ${layout.requiredHeight.toFixed(1)} mm; ` +
      `available ${layout.usableWidth.toFixed(1)} × ${layout.usableHeight.toFixed(1)} mm. Reduce rows/columns, sticker size, spacing, margins or calibration offsets.`
    );
  }

  const orientation = settings.width > settings.height ? 'landscape' : 'portrait';
  const doc = new jsPDF({ orientation, unit: 'mm', format: [settings.width, settings.height], compress: true });

  const rasterized = [];
  for (const [i, element] of stickerElements.entries()) {
    try {
      const canvas = await html2canvas(element, { backgroundColor: '#ffffff', scale: 3, logging: false, useCORS: true });
      rasterized.push(canvas.toDataURL('image/png'));
    } catch (error) {
      throw new Error(`Failed to render sticker ${i + 1} to an image: ${error.message}`);
    }
  }

  const totalPages = Math.ceil(rasterized.length / layout.capacity);
  for (let index = 0; index < rasterized.length; index += 1) {
    if (index > 0 && index % layout.capacity === 0) doc.addPage([settings.width, settings.height], orientation);
    const position = index % layout.capacity;
    const column = position % settings.columns;
    const row = Math.floor(position / settings.columns);
    const x = settings.margin + column * (layout.stickerWidth + settings.gapX) + settings.offsetX;
    const y = settings.margin + row * (layout.stickerHeight + settings.gapY) + settings.offsetY;
    doc.addImage(rasterized[index], 'PNG', x, y, layout.stickerWidth, layout.stickerHeight, undefined, 'FAST');
    if (settings.cutLines) {
      doc.setDrawColor(145);
      doc.setLineWidth(0.12);
      doc.line(x - 1.2, y, x - 0.2, y);
      doc.line(x, y - 1.2, x, y - 0.2);
      doc.line(x + layout.stickerWidth + 0.2, y, x + layout.stickerWidth + 1.2, y);
      doc.line(x, y + layout.stickerHeight + 0.2, x, y + layout.stickerHeight + 1.2);
    }
  }

  if (settings.alignmentGuides) {
    doc.setDrawColor(90);
    doc.setLineWidth(0.15);
    const cx = settings.width / 2;
    const cy = settings.height / 2;
    doc.line(cx - 3, 3, cx + 3, 3);
    doc.line(cx, 0.5, cx, 5.5);
    doc.line(cx - 3, settings.height - 3, cx + 3, settings.height - 3);
    doc.line(cx, settings.height - 5.5, cx, settings.height - 0.5);
    doc.line(3, cy, 8, cy);
    doc.line(settings.width - 8, cy, settings.width - 3, cy);
  }

  doc.save(filename);
  return { count: stickerElements.length, pages: totalPages, settings };
}