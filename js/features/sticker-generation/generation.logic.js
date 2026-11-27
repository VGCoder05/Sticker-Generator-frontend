export function makeGenerationId() {
  return globalThis.crypto?.randomUUID?.() || `gen-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
export function resolveField(values, key) { return values?.[key] ?? ''; }
export function buildStickerText(element, values) {
  if (element.type === 'dynamicText') return String(resolveField(values, element.fieldKey));
  if (element.type === 'text') return String(element.content || '');
  return '';
}
