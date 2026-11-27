const PAPER_SIZES = { A4: [210, 297], A5: [148, 210], Letter: [215.9, 279.4], Legal: [215.9, 355.6] };
const MM_PER_INCH = 25.4;
const VALID_UNITS = ['mm', 'in'];
const VALID_ORIENTATIONS = ['portrait', 'landscape'];
// Maps a raw input field to the key it lands on in the normalized settings object.
const DIMENSION_FIELDS = {
  paperWidth: 'width',
  paperHeight: 'height',
  margin: 'margin',
  gapX: 'gapX',
  gapY: 'gapY',
  offsetX: 'offsetX',
  offsetY: 'offsetY',
};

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
  const paper = raw.paper === undefined || raw.paper === null || raw.paper === '' ? 'A4' : raw.paper;
  if (paper !== 'Custom' && !Object.prototype.hasOwnProperty.call(PAPER_SIZES, paper)) {
    throw new Error(`Unknown paper size "${paper}". Choose one of ${Object.keys(PAPER_SIZES).join(', ')} or Custom.`);
  }

  const unit = raw.unit === undefined || raw.unit === null || raw.unit === '' ? 'mm' : raw.unit;
  if (!VALID_UNITS.includes(unit)) throw new Error('Unit must be either "mm" or "in".');
  const factor = unit === 'in' ? MM_PER_INCH : 1;

  const orientation = raw.orientation === undefined || raw.orientation === null || raw.orientation === '' ? 'portrait' : raw.orientation;
  if (!VALID_ORIENTATIONS.includes(orientation)) throw new Error('Orientation must be either "portrait" or "landscape".');

  const [defaultWidth, defaultHeight] = PAPER_SIZES[paper] || PAPER_SIZES.A4;

  // IMPORTANT: only values the user actually typed get converted by the unit factor.
  // Fallback defaults are already expressed in millimetres and must NOT be re-scaled,
  // otherwise leaving a field blank while unit=in would blow up the default (e.g. 8mm -> 203.2mm).
  const readDimension = (key, label, fallback) => {
    const value = raw[key];
    if (value === undefined || value === null || value === '') {
      if (fallback !== undefined) return fallback;
      throw new Error(`${label} is required. Enter a number.`);
    }
    const number = Number(value);
    if (!Number.isFinite(number)) throw new Error(`${label} must be a valid number.`);
    return number * factor;
  };

  const settings = {
    paper,
    unit,
    width: paper === 'Custom' ? readDimension('paperWidth', 'Custom width') : defaultWidth,
    height: paper === 'Custom' ? readDimension('paperHeight', 'Custom height') : defaultHeight,
    margin: readDimension('margin', 'Page margin', 8),
    gapX: readDimension('gapX', 'Horizontal gap', 2),
    gapY: readDimension('gapY', 'Vertical gap', 2),
    columns: toNumber(raw.columns, 'Sticker columns', 2),
    rows: toNumber(raw.rows, 'Sticker rows', 5),
    orientation,
    scalePercent: toNumber(raw.scalePercent, 'Print scale', 100),
    offsetX: readDimension('offsetX', 'Calibration X', 0),
    offsetY: readDimension('offsetY', 'Calibration Y', 0),
    cutLines: Boolean(raw.cutLines),
    alignmentGuides: Boolean(raw.alignmentGuides),
  };

  if (settings.orientation === 'landscape' && paper !== 'Custom') {
    [settings.width, settings.height] = [settings.height, settings.width];
  }

  // Defensive net: every dimension-ish setting must have resolved to a finite number.
  for (const [field, settingKey] of Object.entries(DIMENSION_FIELDS)) {
    if (!Number.isFinite(settings[settingKey])) {
      throw new Error(`${field} did not resolve to a valid number.`);
    }
  }

  if (settings.width < 1 || settings.width > 1000 || settings.height < 1 || settings.height > 1000) {
    throw new Error('Paper dimensions must be between 1 and 1,000 mm.');
  }
  if (
    settings.margin < 0 ||
    settings.gapX < 0 ||
    settings.gapY < 0 ||
    settings.columns < 1 ||
    settings.rows < 1 ||
    settings.columns > 20 ||
    settings.rows > 50 ||
    !Number.isInteger(settings.columns) ||
    !Number.isInteger(settings.rows)
  ) {
    throw new Error('Margins and gaps cannot be negative. Sticker columns must be 1–20 and rows 1–50 whole numbers.');
  }
  if (settings.margin * 2 >= Math.min(settings.width, settings.height)) {
    throw new Error('Page margin is too large for the selected paper size.');
  }
  if (settings.scalePercent < 50 || settings.scalePercent > 150) {
    throw new Error('Print scaling must be between 50% and 150%.');
  }
  if (Math.abs(settings.offsetX) > 20 || Math.abs(settings.offsetY) > 20) {
    throw new Error('Calibration offsets must be between -20 and 20 mm.');
  }
  if (settings.margin + settings.offsetX < 0 || settings.margin + settings.offsetY < 0) {
    throw new Error('Calibration offsets cannot push content past the page edge (exceeds the margin).');
  }

  return settings;
}

export function calculateSheetLayout(stickerWidth, stickerHeight, settings) {
  if (!Number.isFinite(stickerWidth) || stickerWidth <= 0 || !Number.isFinite(stickerHeight) || stickerHeight <= 0) {
    throw new Error('Sticker width and height must be positive numbers.');
  }

  const scale = settings.scalePercent / 100;
  const width = stickerWidth * scale;
  const height = stickerHeight * scale;
  const usableWidth = settings.width - settings.margin * 2;
  const usableHeight = settings.height - settings.margin * 2;
  const requiredWidth = settings.columns * width + (settings.columns - 1) * settings.gapX;
  const requiredHeight = settings.rows * height + (settings.rows - 1) * settings.gapY;

  // Calibration offsets can legally shift the whole grid; make sure that shift doesn't
  // push the grid past the physical page edges (previously unchecked -> silent clipping).
  const startX = settings.margin + settings.offsetX;
  const startY = settings.margin + settings.offsetY;
  const endX = startX + requiredWidth;
  const endY = startY + requiredHeight;

  const fitsSize = requiredWidth <= usableWidth + 0.001 && requiredHeight <= usableHeight + 0.001;
  const fitsOffset = startX >= -0.001 && startY >= -0.001 && endX <= settings.width + 0.001 && endY <= settings.height + 0.001;

  return {
    fits: fitsSize && fitsOffset,
    usableWidth,
    usableHeight,
    requiredWidth,
    requiredHeight,
    stickerWidth: width,
    stickerHeight: height,
    capacity: settings.columns * settings.rows,
  };
}

export const paperSizes = PAPER_SIZES;