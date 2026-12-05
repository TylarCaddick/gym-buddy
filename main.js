// Main process: creates the window and handles reading/writing your data file.
const { app, BrowserWindow, ipcMain, dialog, screen } = require('electron');
const path = require('path');
const fs = require('fs');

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
}

// Only allow one copy of the app, so two windows can't overwrite each other's data.
const isFirstInstance = app.requestSingleInstanceLock();
if (!isFirstInstance) app.quit();
app.on('second-instance', () => {
  const [win] = BrowserWindow.getAllWindows();
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});

app.whenReady().then(() => {
  if (!isFirstInstance) return;
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
