// Warranty terms on a job sheet, kept separately for the service (labour) and the
// spare parts. Both default to "no warranty, no guarantee"; the technician turns
// warranty on (with an optional period such as "3 months") only when they give one.
// The server stores each as one text: service_warranty / spare_warranty.

export const NO_WARRANTY = 'No warranty, no guarantee';

// { on, period } -> the text that is saved and printed.
export const warrantyText = (on, period) => {
  if (!on) return NO_WARRANTY;
  const p = String(period || '').trim();
  return p ? `Warranty: ${p}` : 'Warranty given';
};

// Saved text -> { on, period }, so the edit steps restore the toggle. Anything
// empty or starting with "No warranty" is off (the default).
export const parseWarranty = text => {
  const t = String(text || '').trim();
  if (!t || /^no\s+warrant/i.test(t)) return { on: false, period: '' };
  if (/^warranty given$/i.test(t)) return { on: true, period: '' };
  return { on: true, period: t.replace(/^warranty\s*:?\s*/i, '') };
};

// What a job record shows for each; a job saved without the field shows the default.
export const jobWarranty = j => {
  const r = j || {};
  return {
    service: String(r.service_warranty || '').trim() || NO_WARRANTY,
    spare: String(r.spare_warranty || '').trim() || NO_WARRANTY,
  };
};
