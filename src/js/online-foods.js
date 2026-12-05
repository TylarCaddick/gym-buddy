// Turns Open Food Facts products (fetched by main.js) into foods the app can log.
// Open Food Facts is a free, crowd-sourced database of packaged foods: great for
// brand-name items and barcodes, but entries vary in quality, so we skip ones
// with missing or impossible numbers.

const titleCase = (s) => s.replace(/(^|[\s-])([a-z])/g, (m) => m.toUpperCase());

function brandOf(p) {
  const raw = Array.isArray(p.brands) ? p.brands[0] : String(p.brands || '').split(',')[0];
  const b = String(raw || '').replace(/^[a-z]{2}:/, '').trim();
  return b === b.toLowerCase() ? titleCase(b) : b; // keep brands that are already capitalized as-is
}

function toFood(p) {
  const n = p.nutriments || {};
  let name = String(p.product_name || '').replace(/\s+/g, ' ').trim();
  // "clif bar" and "CLIF BAR" -> "Clif Bar" (also lets duplicates merge below)
  if (name === name.toLowerCase() || name === name.toUpperCase()) name = titleCase(name.toLowerCase());
  const per100 = n['energy-kcal_100g'];
  if (!name || per100 == null || per100 < 0 || per100 > 950) return null;

  // Use the package's serving size when it has one, otherwise 100 g.
  const grams = Number(p.serving_quantity);
  const hasServing = grams >= 5 && grams <= 1500;
  const factor = hasServing ? grams / 100 : 1;
  const v = (key) => {
    const x = n[`${key}_100g`];
    return x == null || x < 0 ? null : Math.round(x * factor * 10) / 10;
  };
  const kcal = n['energy-kcal_serving'] != null && hasServing ? n['energy-kcal_serving'] : per100 * factor;

  const brand = brandOf(p);
  const fullName = brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${name} (${brand})` : name;
  const servingText = hasServing ? String(p.serving_size || `${grams} g`).replace(/\s+/g, ' ').trim() : '100 g';
  return {
    name: fullName.length > 80 ? fullName.slice(0, 77) + '…' : fullName,
    serving: servingText,
    kcal: Math.round(kcal),
    protein: v('proteins') ?? 0,
    carbs: v('carbohydrates'),
    fat: v('fat'),
    online: true,
    code: p.code,
  };
}

// Convert and de-duplicate (many products are entered more than once).
export function toFoods(products, limit = 10) {
  const seen = new Set();
  const out = [];
  for (const p of products || []) {
    const f = toFood(p);
    if (!f) continue;
    const key = `${f.name.toLowerCase()}|${f.kcal}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(f);
    if (out.length >= limit) break;
  }
  return out;
}

export const isBarcode = (q) => /^\d{8,14}$/.test(String(q).trim());
