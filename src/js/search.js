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
 *   online             -> optional { label(query), run(query) -> Promise<{ items, error, empty }> }
 *                         adds a "search online" row; its results appear in the same list
 */
export function searchBox(input, { search, render, onPick, custom, onCustom, online }) {
  const wrap = input.parentElement;
  wrap.classList.add('search-wrap');
  const list = document.createElement('div');
  list.className = 'search-results';
  list.hidden = true;
  wrap.appendChild(list);

  let entries = []; // what's shown: { type: 'item' | 'online' | 'custom' | 'info', item?, html? }
  let active = 0;
  let remote = null; // { q, status: 'loading' | 'done', items, error, empty }

  const selectable = () => entries.filter((e) => e.type !== 'info');

  function update() {
    const q = input.value.trim();
    entries = [];
    if (q) {
      for (const item of search(q)) entries.push({ type: 'item', item });
      if (online) {
        const r = remote && remote.q === q ? remote : null;
        if (!r) entries.push({ type: 'online', html: online.label(esc(q)) });
        else if (r.status === 'loading') entries.push({ type: 'info', html: '<span class="spinner"></span> Searching Open Food Facts…' });
        else {
          entries.push({ type: 'info', html: `<span class="search-section">Online results · Open Food Facts</span>` });
          for (const item of r.items) entries.push({ type: 'item', item });
          if (r.error) entries.push({ type: 'info', html: `<span class="bad">${esc(r.error)}</span>` });
          else if (!r.items.length) entries.push({ type: 'info', html: esc(r.empty || 'No online results. Try fewer words, or a brand name.') });
        }
      }
      if (custom) entries.push({ type: 'custom', html: custom(esc(q)) });
    }
    const n = selectable().length;
    if (active >= n) active = Math.max(0, n - 1);
    let i = 0;
    list.innerHTML = entries.map((e) => {
      if (e.type === 'info') return `<div class="search-info">${e.html}</div>`;
      const idx = i++;
      const cls = `search-item${e.type !== 'item' ? ' ' + e.type : ''}${idx === active ? ' active' : ''}`;
      return `<div class="${cls}" data-i="${idx}">${e.type === 'item' ? render(e.item) : e.html}</div>`;
    }).join('');
    list.hidden = !q;
    list.querySelector('.search-item.active')?.scrollIntoView({ block: 'nearest' });
  }

  async function runOnline(q) {
    remote = { q, status: 'loading', items: [] };
    update();
    let res;
    try { res = await online.run(q); } catch { res = { items: [], error: 'Online search failed. Try again.' }; }
    if (!remote || remote.q !== q) return; // you typed something else meanwhile
    remote = { q, status: 'done', items: res.items || [], error: res.error, empty: res.empty };
    // highlight the first online result (they come right after the built-in matches)
    active = remote.items.length ? search(q).length : 0;
    if (document.activeElement === input) update();
  }

  function choose(i) {
    const q = input.value.trim();
    const e = selectable()[i];
    if (!e) return;
    if (e.type === 'online') { runOnline(q); return; }
    if (e.type === 'item') onPick(e.item);
    else if (e.type === 'custom') onCustom(q);
    input.value = '';
    remote = null;
    list.hidden = true;
  }

  input.setAttribute('autocomplete', 'off');
  input.addEventListener('input', () => { active = 0; update(); });
  input.addEventListener('focus', update);
  input.addEventListener('keydown', (e) => {
    const n = selectable().length;
    if (e.key === 'ArrowDown') { e.preventDefault(); active = (active + 1) % Math.max(1, n); update(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = (active - 1 + n) % Math.max(1, n); update(); }
    else if (e.key === 'Enter') { if (!list.hidden && n) { e.preventDefault(); choose(active); } }
    else if (e.key === 'Escape') { list.hidden = true; }
  });
  // mousedown (not click) so it fires before the input loses focus
  list.addEventListener('mousedown', (e) => {
    e.preventDefault();
    const row = e.target.closest('[data-i]');
    if (row) choose(+row.dataset.i);
  });
  input.addEventListener('blur', () => setTimeout(() => (list.hidden = true), 100));
}
