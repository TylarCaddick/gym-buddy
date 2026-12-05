'use strict';

/* =========================================================
   Gym Buddy – renderer logic
   All data is kept in `state` and saved through window.api
   (see preload.js) to a JSON file on this computer.
   ========================================================= */

const DEFAULT_STATE = {
  version: 1,
  profile: { name: '', units: 'lb', startWeight: null, goalWeight: null, weeklyWorkoutGoal: 3 },
  weights: [],   // { id, date: 'YYYY-MM-DD', value }
  workouts: [],  // { id, date, type, title, duration, distance, exercises: [{name, sets, reps, weight}], notes }
};

let state = structuredClone(DEFAULT_STATE);

/* ---------- Small helpers ---------- */
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const round1 = (n) => Math.round(n * 10) / 10;
const num = (v) => (v === '' || v == null || isNaN(+v) ? null : +v);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const toISO = (d) => {
  const x = new Date(d);
  x.setMinutes(x.getMinutes() - x.getTimezoneOffset());
  return x.toISOString().slice(0, 10);
};
const todayISO = () => toISO(new Date());
const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fmtDate = (s, opts = { month: 'short', day: 'numeric', year: 'numeric' }) =>
  parseISO(s).toLocaleDateString(undefined, opts);
const weekStart = (d) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); // weeks start Monday
  return x;
};

const unit = () => state.profile.units;
const distUnit = () => (unit() === 'kg' ? 'km' : 'mi');

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), 1800);
}

async function save(msg) {
  await window.api.save(state);
  renderAll();
  if (msg) toast(msg);
}

function normalize(data) {
  const d = data && typeof data === 'object' ? data : {};
  return {
    version: 1,
    profile: { ...DEFAULT_STATE.profile, ...(d.profile || {}) },
    weights: Array.isArray(d.weights) ? d.weights : [],
    workouts: Array.isArray(d.workouts) ? d.workouts : [],
  };
}

/* ---------- Derived data ---------- */
const sortedWeights = () => [...state.weights].sort((a, b) => a.date.localeCompare(b.date));
const sortedWorkouts = () => [...state.workouts].sort((a, b) => b.date.localeCompare(a.date));

function currentWeight() {
  const w = sortedWeights();
  return w.length ? w[w.length - 1].value : state.profile.startWeight;
}

function workoutsPerWeek() {
  const counts = {};
  for (const w of state.workouts) {
    const key = toISO(weekStart(parseISO(w.date)));
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

// Consecutive weeks (counting back from this week) where you hit your weekly goal.
// The current week only counts once you've hit it, but doesn't break the streak if not yet.
function weekStreak() {
  const goal = state.profile.weeklyWorkoutGoal || 3;
  const counts = workoutsPerWeek();
  const ws = weekStart(new Date());
  let streak = (counts[toISO(ws)] || 0) >= goal ? 1 : 0;
  ws.setDate(ws.getDate() - 7);
  while ((counts[toISO(ws)] || 0) >= goal) {
    streak++;
    ws.setDate(ws.getDate() - 7);
  }
  return streak;
}

function personalRecords() {
  const prs = {};
  for (const w of state.workouts) {
    for (const ex of w.exercises || []) {
      if (!ex.name || ex.weight == null) continue;
      const key = ex.name.trim().toLowerCase();
      const cur = prs[key];
      if (!cur || ex.weight > cur.weight || (ex.weight === cur.weight && (ex.reps || 0) > (cur.reps || 0))) {
        prs[key] = { name: ex.name.trim(), weight: ex.weight, reps: ex.reps, date: w.date };
      }
    }
  }
  return Object.values(prs).sort((a, b) => a.name.localeCompare(b.name));
}

/* ---------- Navigation ---------- */
function showView(name) {
  $$('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${name}`));
  if (name === 'settings') fillSettingsForm();
  requestAnimationFrame(drawCharts); // canvases need to be visible to size correctly
}

/* ---------- Rendering ---------- */
function renderAll() {
  $$('.unit').forEach((el) => (el.textContent = unit()));
  $$('.dist-unit').forEach((el) => (el.textContent = distUnit()));
  renderDashboard();
  renderWeights();
  renderWorkouts();
  drawCharts();
}

function renderDashboard() {
  const p = state.profile;
  const u = unit();
  const cur = currentWeight();

  $('#greeting').textContent = p.name ? `Hey ${p.name}, keep going!` : 'Dashboard';
  $('#today-label').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  $('#welcome').hidden = p.startWeight != null && p.goalWeight != null;

  const withUnit = (v) => (v == null ? '–' : `${round1(v)} <small>${u}</small>`);
  $('#stat-current').innerHTML = withUnit(cur);

  if (p.startWeight != null && cur != null) {
    const diff = p.startWeight - cur;
    $('#stat-lost-label').textContent = diff >= 0 ? 'Lost so far' : 'Gained so far';
    $('#stat-lost').innerHTML = withUnit(Math.abs(diff));
  } else {
    $('#stat-lost').textContent = '–';
  }

  $('#stat-togo').innerHTML = p.goalWeight != null && cur != null
    ? (Math.abs(cur - p.goalWeight) < 0.05 || ((p.startWeight ?? cur) >= p.goalWeight ? cur <= p.goalWeight : cur >= p.goalWeight)
      ? 'Reached!'
      : withUnit(Math.abs(cur - p.goalWeight)))
    : '–';

  const thisWeek = workoutsPerWeek()[toISO(weekStart(new Date()))] || 0;
  $('#stat-week').innerHTML = `${thisWeek} <small>/ ${p.weeklyWorkoutGoal}</small>`;
  const streak = weekStreak();
  $('#stat-streak').innerHTML = `${streak} <small>${streak === 1 ? 'week' : 'weeks'}</small>`;

  // Progress bar
  let pct = 0;
  let text = 'Set a start and goal weight in Settings';
  if (p.startWeight != null && p.goalWeight != null && cur != null && p.startWeight !== p.goalWeight) {
    pct = Math.max(0, Math.min(1, (p.startWeight - cur) / (p.startWeight - p.goalWeight)));
    text = `${Math.round(pct * 100)}%  ·  ${round1(p.startWeight)} → ${round1(p.goalWeight)} ${u}`;
  }
  $('#progress-bar').style.width = `${pct * 100}%`;
  $('#progress-text').textContent = text;

  // Recent workouts
  const recent = sortedWorkouts().slice(0, 6);
  $('#recent-workouts').innerHTML = recent.length
    ? recent.map((w) => `<li><span>${esc(w.title)}</span><span class="muted">${fmtDate(w.date, { month: 'short', day: 'numeric' })}</span></li>`).join('')
    : '<li class="muted">No workouts yet.</li>';
}

function renderWeights() {
  const list = sortedWeights();
  $('#weight-empty').hidden = list.length > 0;
  const rows = [];
  for (let i = list.length - 1; i >= 0; i--) {
    const w = list[i];
    const prev = list[i - 1];
    let change = '';
    if (prev) {
      const d = round1(w.value - prev.value);
      change = d === 0 ? '<span class="muted">0</span>'
        : `<span class="${d < 0 ? 'down' : 'up'}">${d > 0 ? '+' : ''}${d}</span>`;
    }
    rows.push(`<tr>
      <td>${fmtDate(w.date)}</td>
      <td>${round1(w.value)} ${unit()}</td>
      <td>${change}</td>
      <td><button class="icon-btn" data-del-weight="${esc(w.id)}" title="Delete">✕</button></td>
    </tr>`);
  }
  $('#weight-rows').innerHTML = rows.join('');
}

function describeExercise(ex) {
  const parts = [];
  if (ex.sets && ex.reps) parts.push(`${ex.sets}×${ex.reps}`);
  else if (ex.sets) parts.push(`${ex.sets} sets`);
  else if (ex.reps) parts.push(`${ex.reps} reps`);
  if (ex.weight != null) parts.push(`@ ${round1(ex.weight)} ${unit()}`);
  return `${esc(ex.name)}${parts.length ? ' — ' + parts.join(' ') : ''}`;
}

function renderWorkouts() {
  const list = sortedWorkouts();
  $('#workout-empty').hidden = list.length > 0;
  $('#workout-list').innerHTML = list.map((w) => {
    const meta = [fmtDate(w.date)];
    if (w.duration) meta.push(`${w.duration} min`);
    if (w.distance) meta.push(`${Math.round(w.distance * 100) / 100} ${distUnit()}`);
    const exercises = (w.exercises || []).length
      ? `<ul>${w.exercises.map((ex) => `<li>${describeExercise(ex)}</li>`).join('')}</ul>` : '';
    const notes = w.notes ? `<p class="notes">${esc(w.notes)}</p>` : '';
    return `<div class="workout">
      <div class="workout-top">
        <span class="badge ${esc(w.type)}">${esc(w.type)}</span>
        <span class="workout-title">${esc(w.title)}</span>
        <span class="muted">${meta.join(' · ')}</span>
        <button class="icon-btn" data-del-workout="${esc(w.id)}" title="Delete">✕</button>
      </div>
      ${exercises}${notes}
    </div>`;
  }).join('');

  const prs = personalRecords();
  $('#pr-empty').hidden = prs.length > 0;
  $('#pr-rows').innerHTML = prs.map((pr) => `<tr>
    <td>${esc(pr.name)}</td>
    <td>${round1(pr.weight)} ${unit()}${pr.reps ? ` × ${pr.reps}` : ''}</td>
    <td class="muted">${fmtDate(pr.date, { month: 'short', day: 'numeric' })}</td>
  </tr>`).join('');

  // Autocomplete exercise names you've used before
  const names = [...new Set(state.workouts.flatMap((w) => (w.exercises || []).map((e) => e.name.trim())).filter(Boolean))].sort();
  $('#exercise-names').innerHTML = names.map((n) => `<option value="${esc(n)}"></option>`).join('');
}

/* ---------- Weight chart (drawn by hand on a <canvas>, no libraries) ---------- */
function drawCharts() {
  for (const c of [$('#dash-chart'), $('#weight-chart')]) {
    if (c.offsetParent !== null) drawChart(c);
  }
}

function drawChart(canvas) {
  const css = getComputedStyle(document.documentElement);
  const color = (name) => css.getPropertyValue(name).trim();
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);
  ctx.font = '11px -apple-system, BlinkMacSystemFont, sans-serif';

  const pts = sortedWeights();
  if (pts.length < 2) {
    ctx.fillStyle = color('--muted');
    ctx.textAlign = 'center';
    ctx.fillText('Log at least two weigh-ins to see your trend', w / 2, h / 2);
    return;
  }

  const goal = state.profile.goalWeight;
  const values = pts.map((p) => p.value);
  let min = Math.min(...values, goal ?? Infinity);
  let max = Math.max(...values, goal ?? -Infinity);
  const pad = (max - min) * 0.12 || 1;
  min -= pad;
  max += pad;

  const times = pts.map((p) => parseISO(p.date).getTime());
  const t0 = times[0];
  const t1 = times[times.length - 1] === t0 ? t0 + 1 : times[times.length - 1];

  const L = 46, R = 14, T = 12, B = 26;
  const x = (t) => L + ((t - t0) / (t1 - t0)) * (w - L - R);
  const y = (v) => T + ((max - v) / (max - min)) * (h - T - B);

  // Horizontal grid + labels
  ctx.strokeStyle = color('--border');
  ctx.fillStyle = color('--muted');
  ctx.lineWidth = 1;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= 4; i++) {
    const v = min + ((max - min) * i) / 4;
    const yy = Math.round(y(v)) + 0.5;
    ctx.beginPath(); ctx.moveTo(L, yy); ctx.lineTo(w - R, yy); ctx.stroke();
    ctx.fillText(round1(v), L - 8, yy);
  }

  // Date labels (first, middle, last)
  ctx.textBaseline = 'alphabetic';
  const labelIdx = [...new Set([0, Math.floor((pts.length - 1) / 2), pts.length - 1])];
  labelIdx.forEach((i, n) => {
    ctx.textAlign = n === 0 ? 'left' : n === labelIdx.length - 1 ? 'right' : 'center';
    ctx.fillText(fmtDate(pts[i].date, { month: 'short', day: 'numeric' }), x(times[i]), h - 6);
  });

  // Goal line
  if (goal != null) {
    ctx.strokeStyle = color('--goal');
    ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.moveTo(L, y(goal)); ctx.lineTo(w - R, y(goal)); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = color('--goal');
    ctx.textAlign = 'right';
    ctx.fillText(`Goal ${round1(goal)}`, w - R, y(goal) - 6);
  }

  // Area under the line
  const accent = color('--accent');
  const grad = ctx.createLinearGradient(0, T, 0, h - B);
  grad.addColorStop(0, 'rgba(74, 222, 128, 0.25)');
  grad.addColorStop(1, 'rgba(74, 222, 128, 0)');
  ctx.beginPath();
  ctx.moveTo(x(times[0]), h - B);
  pts.forEach((p, i) => ctx.lineTo(x(times[i]), y(p.value)));
  ctx.lineTo(x(times[times.length - 1]), h - B);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Line + points
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, x(times[i]), y(p.value)));
  ctx.stroke();
  if (pts.length <= 60) {
    ctx.fillStyle = accent;
    pts.forEach((p, i) => { ctx.beginPath(); ctx.arc(x(times[i]), y(p.value), 3, 0, Math.PI * 2); ctx.fill(); });
  }
}

/* ---------- Workout form ---------- */
function addExerciseRow(ex = {}) {
  const row = document.createElement('div');
  row.className = 'exercise-row';
  row.innerHTML = `
    <input type="text" class="ex-name" list="exercise-names" placeholder="e.g. Bench Press" />
    <input type="number" class="ex-sets" min="0" step="1" placeholder="3" />
    <input type="number" class="ex-reps" min="0" step="1" placeholder="10" />
    <input type="number" class="ex-weight" min="0" step="0.5" placeholder="135" />
    <button type="button" class="icon-btn" title="Remove">✕</button>`;
  $('.ex-name', row).value = ex.name || '';
  $('.icon-btn', row).addEventListener('click', () => row.remove());
  $('#exercise-rows').appendChild(row);
}

function updateWorkoutTypeFields() {
  const type = $('#wo-type').value;
  $('#strength-fields').hidden = type !== 'strength';
  $('#cardio-fields').hidden = type !== 'cardio';
}

function resetWorkoutForm() {
  $('#workout-form').reset();
  $('#wo-date').value = todayISO();
  $('#exercise-rows').innerHTML = '';
  addExerciseRow();
  updateWorkoutTypeFields();
}

/* ---------- Settings ---------- */
function fillSettingsForm() {
  const p = state.profile;
  $('#set-name').value = p.name || '';
  $('#set-units').value = p.units;
  $('#set-start').value = p.startWeight == null ? '' : round1(p.startWeight);
  $('#set-goal').value = p.goalWeight == null ? '' : round1(p.goalWeight);
  $('#set-weekly').value = p.weeklyWorkoutGoal ?? 3;
}

// Switching lb <-> kg converts every stored number so nothing is lost.
function convertUnits(to) {
  const from = state.profile.units;
  if (from === to) return;
  const wf = to === 'kg' ? 0.45359237 : 1 / 0.45359237;
  const df = to === 'kg' ? 1.609344 : 1 / 1.609344;
  const cw = (v) => (v == null ? v : Math.round(v * wf * 1000) / 1000); // keep precision; display rounds
  const p = state.profile;
  p.startWeight = cw(p.startWeight);
  p.goalWeight = cw(p.goalWeight);
  state.weights.forEach((w) => (w.value = cw(w.value)));
  state.workouts.forEach((wo) => {
    if (wo.distance != null) wo.distance = Math.round(wo.distance * df * 1000) / 1000;
    (wo.exercises || []).forEach((ex) => (ex.weight = cw(ex.weight)));
  });
  p.units = to;
}

/* ---------- Event wiring ---------- */
function wireEvents() {
  $$('.nav-btn').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));
  $$('[data-goto]').forEach((b) => b.addEventListener('click', () => showView(b.dataset.goto)));
  window.addEventListener('resize', drawCharts);

  // Weight
  $('#weight-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const date = $('#weight-date').value;
    const value = num($('#weight-value').value);
    if (!date || !value) return;
    const existing = state.weights.find((w) => w.date === date);
    if (existing) existing.value = value;
    else state.weights.push({ id: uid(), date, value });
    if (state.profile.startWeight == null) state.profile.startWeight = sortedWeights()[0].value;
    $('#weight-value').value = '';
    await save(existing ? 'Weigh-in updated' : 'Weigh-in logged');
  });

  $('#weight-rows').addEventListener('click', async (e) => {
    const id = e.target.dataset.delWeight;
    if (!id || !confirm('Delete this weigh-in?')) return;
    state.weights = state.weights.filter((w) => w.id !== id);
    await save('Deleted');
  });

  // Workouts
  $('#wo-type').addEventListener('change', updateWorkoutTypeFields);
  $('#add-exercise').addEventListener('click', () => addExerciseRow());

  $('#workout-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const type = $('#wo-type').value;
    const exercises = type !== 'strength' ? [] : $$('.exercise-row').map((r) => ({
      name: $('.ex-name', r).value.trim(),
      sets: num($('.ex-sets', r).value),
      reps: num($('.ex-reps', r).value),
      weight: num($('.ex-weight', r).value),
    })).filter((ex) => ex.name);
    const typeLabel = { strength: 'Strength workout', cardio: 'Cardio', other: 'Workout' }[type];
    state.workouts.push({
      id: uid(),
      date: $('#wo-date').value || todayISO(),
      type,
      title: $('#wo-title').value.trim() || typeLabel,
      duration: num($('#wo-duration').value),
      distance: type === 'cardio' ? num($('#wo-distance').value) : null,
      exercises,
      notes: $('#wo-notes').value.trim(),
    });
    resetWorkoutForm();
    await save('Workout saved');
  });

  $('#workout-list').addEventListener('click', async (e) => {
    const id = e.target.dataset.delWorkout;
    if (!id || !confirm('Delete this workout?')) return;
    state.workouts = state.workouts.filter((w) => w.id !== id);
    await save('Deleted');
  });

  // Settings
  $('#set-units').addEventListener('change', async (e) => {
    convertUnits(e.target.value);
    fillSettingsForm();
    await save(`Switched to ${e.target.value}`);
  });

  $('#settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const p = state.profile;
    p.name = $('#set-name').value.trim();
    p.startWeight = num($('#set-start').value);
    p.goalWeight = num($('#set-goal').value);
    p.weeklyWorkoutGoal = Math.max(1, num($('#set-weekly').value) || 3);
    await save('Settings saved');
  });

  $('#export-btn').addEventListener('click', async () => {
    if (await window.api.exportData(state)) toast('Data exported');
  });

  $('#import-btn').addEventListener('click', async () => {
    const data = await window.api.importData();
    if (!data) return;
    if (!Array.isArray(data.weights) || !Array.isArray(data.workouts)) {
      alert("That file doesn't look like a Gym Buddy backup.");
      return;
    }
    if (!confirm('Replace all current data with this backup?')) return;
    state = normalize(data);
    fillSettingsForm();
    await save('Data imported');
  });
}

/* ---------- Start ---------- */
async function init() {
  state = normalize(await window.api.load());
  $('#weight-date').value = todayISO();
  wireEvents();
  resetWorkoutForm();
  fillSettingsForm();
  renderAll();
}

init();
