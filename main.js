// Main process: creates the window and handles reading/writing your data file.
const { app, BrowserWindow, ipcMain, dialog, screen, Notification, net, powerMonitor, shell } = require('electron');
const path = require('path');
const fs = require('fs');

// For testing: GYM_BUDDY_DATA_DIR=/some/folder keeps all data in that folder instead.
if (process.env.GYM_BUDDY_DATA_DIR) app.setPath('userData', process.env.GYM_BUDDY_DATA_DIR);

// Your data lives in one JSON file in the OS's app-data folder
// (on macOS: ~/Library/Application Support/Gym Buddy/gym-data.json).
const dataFile = () => path.join(app.getPath('userData'), 'gym-data.json');

function readJSON(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

// Write to a temp file first, then rename, so a crash can't leave a half-written file.
function writeJSON(file, data) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

ipcMain.handle('data:load', () => readJSON(dataFile()));

ipcMain.handle('data:save', (_event, data) => {
  writeJSON(dataFile(), data);
  return true;
});

ipcMain.handle('data:export', async (event, data) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Export your Gym Buddy data',
    defaultPath: `gym-buddy-backup-${new Date().toISOString().slice(0, 10)}.json`,
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (canceled || !filePath) return false;
  writeJSON(filePath, data);
  return true;
});

ipcMain.handle('data:import', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Import Gym Buddy data',
    properties: ['openFile'],
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (canceled || !filePaths.length) return null;
  return readJSON(filePaths[0]);
});

/* ---------- Online food lookup (Open Food Facts) ---------- */
// Done here rather than in the page so the page's security policy can stay closed to the internet.
// Only the text you search for (or the barcode) is sent. Nothing else about you leaves the computer.
const OFF_HEADERS = { 'User-Agent': `GymBuddy/${app.getVersion()} (open-source desktop app)` };
const OFF_FIELDS = 'code,product_name,brands,serving_size,serving_quantity,nutriments';

ipcMain.handle('food:online', async (_event, query) => {
  const q = String(query || '').trim().slice(0, 100);
  if (!q) return { ok: true, products: [] };
  const barcode = /^\d{8,14}$/.test(q);
  const url = barcode
    ? `https://world.openfoodfacts.org/api/v2/product/${q}.json?fields=${OFF_FIELDS}`
    : `https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&page_size=24&langs=en&fields=${OFF_FIELDS}`;
  try {
    const res = await net.fetch(url, { headers: OFF_HEADERS, signal: AbortSignal.timeout(10000) });
    if (barcode && res.status === 404) return { ok: true, products: [], barcode };
    if (!res.ok) return { ok: false, error: `Open Food Facts returned an error (${res.status}). Try again in a minute.` };
    const data = await res.json();
    const products = barcode ? (data.product ? [data.product] : []) : data.hits || [];
    return { ok: true, products, barcode };
  } catch {
    return { ok: false, error: 'Couldn’t reach Open Food Facts. Check your internet connection.' };
  }
});

/* ---------- Daily reminders ---------- */
// Checked every minute while the app is running, even with the window closed
// (on macOS, closing the window keeps the app running in the Dock).
// A reminder is sent once a day, at or after its time, and only if you haven't
// already done that thing today. If your computer was asleep at that time, it
// arrives as soon as the app is awake again.
const reminderStateFile = () => path.join(app.getPath('userData'), 'reminder-state.json');
const localISO = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const REMINDERS = {
  weighIn: {
    done: (data, today) => (data.weights || []).some((w) => w.date === today),
    title: 'Time to weigh in',
    body: () => 'Step on the scale and log it in Gym Buddy. Same time each day gives the most accurate trend.',
    view: 'weight',
  },
  food: {
    done: (data, today) => (data.meals || []).some((m) => m.date === today),
    title: 'Log today’s food',
    body: (data) => {
      const t = data.profile?.calorieTarget;
      return `You haven’t logged anything today.${t ? ` Your target is ${t.toLocaleString()} kcal.` : ''} It only takes a minute.`;
    },
    view: 'nutrition',
  },
  // Only when a check-in is due AND there's enough data for one (same rules as src/js/checkin.js).
  checkIn: {
    done: (data, today) => !checkInReady(data, today),
    title: 'Your weekly check-in is ready',
    body: () => 'See how your week went and get an updated calorie target. It takes 30 seconds.',
    view: 'plan',
  },
};

function checkInReady(data, today) {
  const addDays = (iso, n) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return localISO(d); };
  const weights = [...(data.weights || [])].sort((a, b) => a.date.localeCompare(b.date));
  const checkins = data.checkins || [];
  const anchor = checkins.length ? checkins[checkins.length - 1].date : weights[0]?.date;
  if (!anchor || addDays(anchor, 7) > today) return false; // not due yet
  const from = addDays(today, -21);
  const recent = weights.filter((w) => w.date >= from && w.date <= today);
  if (recent.length < 3) return false;
  const span = (new Date(recent[recent.length - 1].date) - new Date(recent[0].date)) / 86400000;
  if (span < 6) return false;
  const perDay = {};
  for (const m of data.meals || []) if (m.date >= from && m.date < today) perDay[m.date] = (perDay[m.date] || 0) + (m.calories || 0);
  return Object.values(perDay).filter((kcal) => kcal >= 900).length >= 5;
}

function notify(title, body, view) {
  if (!Notification.isSupported()) return false;
  console.log(`[reminder] ${title}`);
  const n = new Notification({ title, body });
  n.on('click', () => showWindow(view));
  n.show();
  return true;
}

// Same defaults as the page uses (src/js/store.js), for data saved before reminders existed.
const DEFAULT_REMINDERS = { weighIn: { on: true, time: '08:00' }, food: { on: true, time: '20:00' }, checkIn: { on: true, time: '10:00' } };

function checkReminders() {
  const data = readJSON(dataFile());
  if (!data) return; // nothing set up yet
  const saved = data.profile?.reminders || {};
  const settings = Object.fromEntries(Object.entries(DEFAULT_REMINDERS).map(([k, v]) => [k, { ...v, ...saved[k] }]));
  const now = new Date();
  const today = localISO(now);
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const sent = readJSON(reminderStateFile()) || {};
  let changed = false;
  for (const [key, r] of Object.entries(REMINDERS)) {
    const s = settings[key];
    if (!s?.on || !s.time || hhmm < s.time || sent[key] === today) continue;
    if (!r.done(data, today)) notify(r.title, r.body(data), r.view);
    sent[key] = today; // done for today either way
    changed = true;
  }
  if (changed) { try { writeJSON(reminderStateFile(), sent); } catch { /* not critical */ } }
}

// Runs every minute: reminders, plus the daily backup (made once per day).
function tick() {
  checkReminders();
  dailyBackup();
}

function startReminders() {
  setTimeout(tick, 5000);
  setInterval(tick, 60 * 1000);
  powerMonitor.on('resume', () => setTimeout(tick, 5000));
  powerMonitor.on('unlock-screen', () => setTimeout(tick, 5000));
}

/* ---------- Automatic daily backups ---------- */
// Once a day, a copy of your data file is saved to a backup folder: iCloud Drive
// (so it survives losing this Mac) if you use it, otherwise Documents. The last
// KEEP_BACKUPS days are kept. Settings live outside your data file, so restoring
// a backup never changes where backups go.
const KEEP_BACKUPS = 30;
const BACKUP_NAME = /^gym-buddy-(\d{4}-\d{2}-\d{2})\.json$/;
const backupSettingsFile = () => path.join(app.getPath('userData'), 'backup-settings.json');
const iCloudDir = () => path.join(app.getPath('home'), 'Library', 'Mobile Documents', 'com~apple~CloudDocs');
const hasICloud = () => process.platform === 'darwin' && fs.existsSync(iCloudDir());

function defaultBackupDir() {
  // Test runs (GYM_BUDDY_DATA_DIR) keep their backups next to their data, never in your real folders.
  if (process.env.GYM_BUDDY_DATA_DIR) return path.join(app.getPath('userData'), 'Backups');
  return path.join(hasICloud() ? iCloudDir() : app.getPath('documents'), 'Gym Buddy Backups');
}

const backupSettings = () => ({ on: true, folder: null, ...readJSON(backupSettingsFile()) });
const backupDir = () => backupSettings().folder || defaultBackupDir();
let lastBackupError = null;

function listBackups() {
  try {
    return fs.readdirSync(backupDir())
      .filter((f) => BACKUP_NAME.test(f))
      .map((file) => ({ file, date: file.match(BACKUP_NAME)[1], size: fs.statSync(path.join(backupDir(), file)).size }))
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch {
    return [];
  }
}

// `force` overwrites today's backup ("Back up now"); otherwise only one is made per day.
function backUp({ force = false } = {}) {
  if (!fs.existsSync(dataFile())) return false; // nothing to back up yet
  const dir = backupDir();
  const target = path.join(dir, `gym-buddy-${localISO()}.json`);
  if (!force && fs.existsSync(target)) return false;
  try {
    const data = readJSON(dataFile());
    if (!data) throw new Error('Your data file couldn’t be read, so it wasn’t backed up.');
    fs.mkdirSync(dir, { recursive: true });
    writeJSON(target, data);
    for (const old of listBackups().slice(KEEP_BACKUPS)) fs.unlinkSync(path.join(dir, old.file));
    lastBackupError = null;
    console.log(`[backup] ${target}`);
    return true;
  } catch (err) {
    lastBackupError = err.code === 'EACCES' || err.code === 'EPERM'
      ? 'Gym Buddy isn’t allowed to write to the backup folder. Choose another folder.'
      : err.message || 'Backup failed.';
    console.log(`[backup] failed: ${lastBackupError}`);
    return false;
  }
}

function dailyBackup() {
  if (backupSettings().on) backUp();
}

function backupStatus() {
  const s = backupSettings();
  const dir = backupDir();
  const home = app.getPath('home');
  const label = dir === path.join(iCloudDir(), 'Gym Buddy Backups') ? 'iCloud Drive › Gym Buddy Backups'
    : dir.startsWith(home + path.sep) ? '~' + dir.slice(home.length) : dir;
  return { on: s.on, folder: dir, label, custom: !!s.folder, iCloud: dir.startsWith(iCloudDir()), backups: listBackups(), error: lastBackupError, keep: KEEP_BACKUPS };
}

ipcMain.handle('backup:status', () => backupStatus());
ipcMain.handle('backup:set', (_event, on) => {
  writeJSON(backupSettingsFile(), { ...backupSettings(), on: !!on });
  if (on) backUp();
  return backupStatus();
});
ipcMain.handle('backup:now', () => {
  const ok = backUp({ force: true });
  return { ok, ...backupStatus() };
});
ipcMain.handle('backup:choose', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Choose where to keep Gym Buddy backups',
    defaultPath: backupDir(),
    properties: ['openDirectory', 'createDirectory'],
  });
  if (canceled || !filePaths.length) return null;
  writeJSON(backupSettingsFile(), { ...backupSettings(), folder: filePaths[0] });
  backUp();
  return backupStatus();
});
ipcMain.handle('backup:reset-folder', () => {
  writeJSON(backupSettingsFile(), { ...backupSettings(), folder: null });
  backUp();
  return backupStatus();
});
ipcMain.handle('backup:read', (_event, file) => {
  if (!BACKUP_NAME.test(String(file))) return null; // only our own backup files
  return readJSON(path.join(backupDir(), file));
});
// Before restoring, keep a copy of what's there now (not counted in the 30, never deleted).
ipcMain.handle('backup:before-restore', () => {
  const data = readJSON(dataFile());
  if (!data) return true;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  try {
    fs.mkdirSync(backupDir(), { recursive: true });
    writeJSON(path.join(backupDir(), `before-restore-${stamp}.json`), data);
    return true;
  } catch {
    return false;
  }
});
ipcMain.handle('backup:show', () => {
  fs.mkdirSync(backupDir(), { recursive: true });
  shell.openPath(backupDir());
});

ipcMain.handle('reminder:test', () => notify('Gym Buddy reminders are on', 'This is what your daily reminders will look like.', null));

// Start at login, so reminders keep coming without opening the app yourself.
// Only works for the installed app (not when running from source with npm start).
ipcMain.handle('login:get', () => ({ supported: app.isPackaged, on: app.isPackaged && app.getLoginItemSettings().openAtLogin }));
ipcMain.handle('login:set', (_event, on) => {
  if (!app.isPackaged) return { supported: false, on: false };
  app.setLoginItemSettings({ openAtLogin: !!on });
  return { supported: true, on: app.getLoginItemSettings().openAtLogin };
});

// Remember the window's size and position between launches.
const windowStateFile = () => path.join(app.getPath('userData'), 'window-state.json');

function loadWindowState() {
  const s = readJSON(windowStateFile());
  if (!s || !s.width || !s.height) return { width: 1150, height: 780 };
  // Only reuse the position if it's still on a connected screen.
  const visible = s.x != null && screen.getAllDisplays().some(({ workArea: a }) =>
    s.x < a.x + a.width - 100 && s.x + s.width > a.x + 100 && s.y >= a.y - 10 && s.y < a.y + a.height - 100);
  return visible ? s : { width: s.width, height: s.height };
}

function trackWindowState(win) {
  let timer;
  const store = () => {
    if (win.isDestroyed() || win.isMinimized()) return;
    const state = { ...win.getNormalBounds(), maximized: win.isMaximized() };
    try { writeJSON(windowStateFile(), state); } catch { /* not critical */ }
  };
  const later = () => { clearTimeout(timer); timer = setTimeout(store, 400); };
  win.on('resize', later);
  win.on('move', later);
  win.on('close', store);
}

function createWindow() {
  const saved = loadWindowState();
  const win = new BrowserWindow({
    x: saved.x,
    y: saved.y,
    width: saved.width,
    height: saved.height,
    minWidth: 860,
    minHeight: 600,
    title: 'Gym Buddy',
    backgroundColor: '#0f1115',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (saved.maximized) win.maximize();
  trackWindowState(win);
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  return win;
}

// Bring the window back (opening one if it was closed), optionally on a given page.
function showWindow(view) {
  let [win] = BrowserWindow.getAllWindows();
  if (!win) {
    win = createWindow();
    if (view) win.webContents.once('did-finish-load', () => win.webContents.send('goto', view));
  } else {
    if (win.isMinimized()) win.restore();
    win.show();
    if (view) win.webContents.send('goto', view);
  }
  win.focus();
  if (process.platform === 'darwin') app.focus({ steal: true });
}

// Only allow one copy of the app, so two windows can't overwrite each other's data.
const isFirstInstance = app.requestSingleInstanceLock();
if (!isFirstInstance) app.quit();
app.on('second-instance', () => showWindow());

app.whenReady().then(() => {
  if (!isFirstInstance) return;
  if (process.platform === 'darwin') app.setAboutPanelOptions({ applicationName: 'Gym Buddy', applicationVersion: app.getVersion() });
  createWindow();
  startReminders();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
