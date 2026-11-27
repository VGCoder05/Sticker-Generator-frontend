export function validateSettings(form) {
  const errors = [];
  if (!/^[A-Z0-9_-]{1,10}$/i.test(form.codePrefix || '')) errors.push('Code prefix must be 1–10 letters, numbers, hyphens or underscores.');
  const length = Number(form.codeRandomLength);
  if (!Number.isInteger(length) || length < 4 || length > 20) errors.push('Random code length must be between 4 and 20.');
  const margin = Number(form.defaultMargin);
  if (!Number.isFinite(margin) || margin < 0 || margin > 50) errors.push('Default page margin must be between 0 and 50 mm.');
  return errors;
}
