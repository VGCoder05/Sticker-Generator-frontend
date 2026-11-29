const PAPER_SIZES = { A4: [210, 297], A5: [148, 210], Letter: [215.9, 279.4], Legal: [215.9, 355.6] };
const MM_PER_INCH = 25.4;
const DIMENSION_FIELDS = ['paperWidth', 'paperHeight', 'margin', 'gapX', 'gapY', 'offsetX', 'offsetY'];
const toNumber = (value, label, fallback) => {
  if (value === undefined || value === null || value === '') {
    if (fallback !== undefined) return fallback;
    throw new Error(`${label} is required. Enter a number.`);
  }
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error(`${label} must be a valid number.`);
  return number;
};
export function normalizePdfSettings(raw = {}) {
  const paper = raw.paper || 'A4';
  const unit = raw.unit === 'in' ? 'in' : 'mm';
  const factor = unit === 'in' ? MM_PER_INCH : 1;
  const [defaultWidth, defaultHeight] = PAPER_SIZES[paper] || PAPER_SIZES.A4;
  const readDimension = (key, label, fallback) => toNumber(raw[key], label, fallback) * factor;
  const settings = {
    paper,
    width: paper === 'Custom' ? readDimension('paperWidth', 'Custom width') : defaultWidth,
    height: paper === 'Custom' ? readDimension('paperHeight', 'Custom height') : defaultHeight,
    margin: readDimension('margin', 'Page margin', 8),
    gapX: readDimension('gapX', 'Horizontal gap', 2),
    gapY: readDimension('gapY', 'Vertical gap', 2),
    columns: toNumber(raw.columns, 'Sticker columns', 2),
    rows: toNumber(raw.rows, 'Sticker rows', 5),
    orientation: raw.orientation || 'portrait',
    scalePercent: toNumber(raw.scalePercent, 'Print scale', 100),
    offsetX: readDimension('offsetX', 'Calibration X', 0),
    offsetY: readDimension('offsetY', 'Calibration Y', 0),
    cutLines: Boolean(raw.cutLines), alignmentGuides: Boolean(raw.alignmentGuides)
  };
  if (settings.orientation === 'landscape' && paper !== 'Custom') [settings.width, settings.height] = [settings.height, settings.width];
  if (settings.width < 1 || settings.width > 1000 || settings.height < 1 || settings.height > 1000) throw new Error('Paper dimensions must be between 1 and 1,000 mm.');
  if (settings.margin < 0 || settings.gapX < 0 || settings.gapY < 0 || settings.columns < 1 || settings.rows < 1 || settings.columns > 20 || settings.rows > 50 || !Number.isInteger(settings.columns) || !Number.isInteger(settings.rows)) throw new Error('Margins and gaps cannot be negative. Sticker columns must be 1–20 and rows 1–50 whole numbers.');
  if (settings.scalePercent < 50 || settings.scalePercent > 150) throw new Error('Print scaling must be between 50% and 150%.');
  if (Math.abs(settings.offsetX) > 20 || Math.abs(settings.offsetY) > 20) throw new Error('Calibration offsets must be between -20 and 20 mm.');
  return settings;
}
export function calculateSheetLayout(stickerWidth, stickerHeight, settings) {
  const scale = settings.scalePercent / 100, width = stickerWidth * scale, height = stickerHeight * scale;
  const usableWidth = settings.width - settings.margin * 2, usableHeight = settings.height - settings.margin * 2;
  const requiredWidth = settings.columns * width + (settings.columns - 1) * settings.gapX, requiredHeight = settings.rows * height + (settings.rows - 1) * settings.gapY;
  return { fits: requiredWidth <= usableWidth + 0.001 && requiredHeight <= usableHeight + 0.001, usableWidth, usableHeight, requiredWidth, requiredHeight, stickerWidth: width, stickerHeight: height, capacity: settings.columns * settings.rows };
}
export const paperSizes = PAPER_SIZES;
