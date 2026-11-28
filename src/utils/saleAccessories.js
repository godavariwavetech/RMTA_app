// Accessories (charger, cable, cover, …) sold alongside a device on the sale
// flow. Each line is { key, name, qty, price } where price is per unit.

export const ACCESSORY_PRESETS = [
  'Charger',
  'Cable',
  'Earphones',
  'Back cover',
  'Tempered glass',
  'Power bank',
];

const toNum = v => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export const accessoryLineTotal = a => Math.max(1, toNum(a.qty)) * toNum(a.price);

// Lines worth keeping: a name and a positive price.
export const cleanAccessories = list =>
  (Array.isArray(list) ? list : [])
    .map(a => ({
      ...a,
      name: String(a.name || '').trim(),
      qty: Math.max(1, Math.floor(toNum(a.qty)) || 1),
    }))
    .filter(a => a.name && toNum(a.price) > 0);

export const accessoriesTotal = list =>
  cleanAccessories(list).reduce((sum, a) => sum + accessoryLineTotal(a), 0);

export const formatRupees = n =>
  `₹${toNum(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

// "Charger x1 ₹500, Cable x2 ₹300" — used in share text and sale notes.
export const accessoriesSummary = list =>
  cleanAccessories(list)
    .map(a => `${a.name} x${a.qty} ${formatRupees(accessoryLineTotal(a))}`)
    .join(', ');
