// Search-as-you-type box with a dropdown of results (keyboard + mouse).
import { esc } from './utils.js';

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9%&]+/g, ' ').trim();

/**
 * Rank items against a query. Every word in the query must appear in the
 * item's name or aliases; names that start with the query rank highest.
 */
export function rank(items, query, { limit = 8, extra = () => '' } = {}) {
  const q = norm(query);
  if (!q) return [];
  const words = q.split(' ');
  const scored = [];
  for (const item of items) {
    const name = norm(item.name);
    const hay = `${name} ${norm(item.aliases)} ${norm(extra(item))}`;
    if (!words.every((w) => hay.split(' ').some((t) => t.startsWith(w)) || hay.includes(w))) continue;
    let score = 0;
    if (name === q) score += 100;
    if (name.startsWith(q)) score += 50;
    if (name.split(' ').some((t) => t.startsWith(words[0]))) score += 20;
    words.forEach((w) => { if (name.includes(w)) score += 5; });
    score -= name.length / 50; // prefer shorter, more generic names
    if (item.boost && words.every((w) => name.includes(w))) score += item.boost; // only when the name itself matches
    scored.push([score, item]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map(([, item]) => item);
}

/**
 * Attach a dropdown search to an <input>.
 *   search(query)      -> array of items
 *   render(item)       -> HTML for one result row
 *   onPick(item)       -> called when a result is chosen
 *   custom(query)      -> optional { html } row at the bottom ("add as custom")
 *   onCustom(query)    -> called when the custom row is chosen
 */
export function searchBox(input, { search, render, onPick, custom, onCustom }) {
  const wrap = input.parentElement;
  wrap.classList.add('search-wrap');
  const list = document.createElement('div');
  list.className = 'search-results';
  list.hidden = true;
  wrap.appendChild(list);

  let items = [];
  let active = 0;

  function update() {
    const q = input.value.trim();
    items = q ? search(q) : [];
    const rows = items.map((it, i) => `<div class="search-item${i === active ? ' active' : ''}" data-i="${i}">${render(it)}</div>`);
    if (q && custom) rows.push(`<div class="search-item custom${items.length === active ? ' active' : ''}" data-i="${items.length}">${custom(esc(q))}</div>`);
    list.innerHTML = rows.join('') || '';
    list.hidden = !q;
  }

  function choose(i) {
    const q = input.value.trim();
    if (i < items.length) onPick(items[i]);
    else if (custom && q) onCustom(q);
    else return;
    input.value = '';
    list.hidden = true;
  }

  input.setAttribute('autocomplete', 'off');
  input.addEventListener('input', () => { active = 0; update(); });
  input.addEventListener('focus', update);
  input.addEventListener('keydown', (e) => {
    const n = items.length + (custom && input.value.trim() ? 1 : 0);
    if (e.key === 'ArrowDown') { e.preventDefault(); active = (active + 1) % Math.max(1, n); update(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = (active - 1 + n) % Math.max(1, n); update(); }
    else if (e.key === 'Enter') { if (!list.hidden && n) { e.preventDefault(); choose(active); } }
    else if (e.key === 'Escape') { list.hidden = true; }
  });
  // mousedown (not click) so it fires before the input loses focus
  list.addEventListener('mousedown', (e) => {
    const row = e.target.closest('[data-i]');
    if (!row) return;
    e.preventDefault();
    choose(+row.dataset.i);
  });
  input.addEventListener('blur', () => setTimeout(() => (list.hidden = true), 100));
}
