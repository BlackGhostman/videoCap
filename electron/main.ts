import {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  protocol,
  screen,
  session,
  shell,
  Tray,
} from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { convertWebmToMp4, CropRegion, trimVideo } from './ffmpeg';

const isDev = process.env.VIDEOCAP_DEV === '1';
const DEV_SERVER_URL = 'http://localhost:5173';

interface RecordingRecord {
  id: string;
  title: string;
  filePath: string;
  createdAt: string;
  durationSec: number;
  sizeBytes: number;
  resolution: string;
}

interface AppSettings {
  outputDir: string;
  quality: '720p30' | '1080p30' | '1080p60';
  countdownSeconds: number;
  showWebcam: boolean;
  captureSystemAudio: boolean;
  captureMic: boolean;
  selectedMicId: string;
  selectedCameraId: string;
}

let launcherWin: BrowserWindow | null = null;
let hudWin: BrowserWindow | null = null;
let countdownWin: BrowserWindow | null = null;
let regionWins: BrowserWindow[] = [];
let webcamWin: BrowserWindow | null = null;
let annotationWin: BrowserWindow | null = null;
let tray: Tray | null = null;

let regionResolver: ((region: CropRegion | null) => void) | null = null;
let launcherWasVisibleBeforeRegion = false;
let pendingCaptureTarget: {
  sourceId: string;
  sourceName?: string;
  displayId?: string;
  captureSystemAudio: boolean;
} | null = null;
const activeWriteStreams = new Map<string, { tempPath: string; stream: fs.WriteStream }>();

function getOrderedDisplays() {
  const primary = screen.getPrimaryDisplay();
  return [...screen.getAllDisplays()].sort((a, b) => {
    if (a.id === primary.id) return -1;
    if (b.id === primary.id) return 1;
    if (a.bounds.x !== b.bounds.x) return a.bounds.x - b.bounds.x;
    return a.bounds.y - b.bounds.y;
  });
}

function getDataPaths() {
  const userData = app.getPath('userData');
  const defaultVideosDir = path.join(app.getPath('videos'), 'VideoCap');
  if (!fs.existsSync(defaultVideosDir)) {
    fs.mkdirSync(defaultVideosDir, { recursive: true });
  }
  return {
    settingsFile: path.join(userData, 'settings.json'),
    recordingsFile: path.join(userData, 'recordings.json'),
    defaultVideosDir,
  };
}

function loadSettings(): AppSettings {
  const { settingsFile, defaultVideosDir } = getDataPaths();
  const defaults: AppSettings = {
    outputDir: defaultVideosDir,
    quality: '1080p30',
    countdownSeconds: 3,
    showWebcam: false,
    captureSystemAudio: true,
    captureMic: true,
    selectedMicId: 'default',
    selectedCameraId: '',
  };
  try {
    if (fs.existsSync(settingsFile)) {
      const parsed = JSON.parse(fs.readFileSync(settingsFile, 'utf-8'));
      return { ...defaults, ...parsed };
    }
  } catch {
    // ignore corrupt settings
  }
  return defaults;
}

function saveSettings(partial: Partial<AppSettings>): AppSettings {
  const { settingsFile } = getDataPaths();
  const merged = { ...loadSettings(), ...partial };
  if (!fs.existsSync(merged.outputDir)) {
    fs.mkdirSync(merged.outputDir, { recursive: true });
  }
  fs.writeFileSync(settingsFile, JSON.stringify(merged, null, 2), 'utf-8');
  return merged;
}

function loadRecordings(): RecordingRecord[] {
  const { recordingsFile } = getDataPaths();
  try {
    if (fs.existsSync(recordingsFile)) {
      const list: RecordingRecord[] = JSON.parse(fs.readFileSync(recordingsFile, 'utf-8'));
      // Filter out deleted files
      return list.filter((r) => fs.existsSync(r.filePath));
    }
  } catch {
    // ignore
  }
  return [];
}

function saveRecordings(list: RecordingRecord[]): void {
  const { recordingsFile } = getDataPaths();
  fs.writeFileSync(recordingsFile, JSON.stringify(list, null, 2), 'utf-8');
}

function loadWindowRoute(win: BrowserWindow, hashRoute: string) {
  if (isDev) {
    win.loadURL(`${DEV_SERVER_URL}/#/${hashRoute}`);
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'), { hash: `/${hashRoute}` });
  }
}

function getPreloadPath(): string {
  return path.join(__dirname, 'preload.js');
}

function createLauncherWindow() {
  launcherWin = new BrowserWindow({
    width: 920,
    height: 660,
    minWidth: 820,
    minHeight: 580,
    frame: false,
    transparent: false,
    backgroundColor: '#0B0E14',
    resizable: true,
    show: false,
    title: 'VideoCap',
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  loadWindowRoute(launcherWin, 'launcher');

  launcherWin.once('ready-to-show', () => {
    launcherWin?.show();
  });

  launcherWin.on('closed', () => {
    launcherWin = null;
    closeOverlayWindows(true);
    app.quit();
  });
}

function createHudWindow() {
  if (hudWin && !hudWin.isDestroyed()) {
    hudWin.show();
    return;
  }
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.workAreaSize;
  const hudWidth = 460;
  const hudHeight = 68;

  hudWin = new BrowserWindow({
    width: hudWidth,
    height: hudHeight,
    x: Math.round((width - hudWidth) / 2),
    y: height - hudHeight - 24,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Hide HUD from screen capture on Windows!
  hudWin.setContentProtection(true);
  hudWin.setAlwaysOnTop(true, 'screen-saver');
  loadWindowRoute(hudWin, 'hud');

  hudWin.on('closed', () => {
    hudWin = null;
  });
}

function createCountdownWindow(seconds: number) {
  if (countdownWin && !countdownWin.isDestroyed()) {
    countdownWin.close();
  }
  const primaryDisplay = screen.getPrimaryDisplay();
  const { x, y, width, height } = primaryDisplay.bounds;

  countdownWin = new BrowserWindow({
    x,
    y,
    width,
    height,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    focusable: false,
    hasShadow: false,
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  countdownWin.setIgnoreMouseEvents(true);
  countdownWin.setContentProtection(true);
  countdownWin.setAlwaysOnTop(true, 'screen-saver');
  loadWindowRoute(countdownWin, `countdown?seconds=${seconds}`);

  countdownWin.on('closed', () => {
    countdownWin = null;
  });
}

function createWebcamWindow(cameraId?: string) {
  if (webcamWin && !webcamWin.isDestroyed()) {
    webcamWin.show();
    return;
  }
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.workAreaSize;
  const size = 210;

  webcamWin = new BrowserWindow({
    width: size,
    height: size,
    x: width - size - 32,
    y: height - size - 96,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: true,
    hasShadow: false,
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Webcam SHOULD appear in the recorded tutorial
  webcamWin.setContentProtection(false);
  webcamWin.setAlwaysOnTop(true, 'floating');
  const query = cameraId ? `?cameraId=${encodeURIComponent(cameraId)}` : '';
  loadWindowRoute(webcamWin, `webcam${query}`);

  webcamWin.on('closed', () => {
    webcamWin = null;
  });
}

function createAnnotationWindow() {
  if (annotationWin && !annotationWin.isDestroyed()) {
    return;
  }
  const primaryDisplay = screen.getPrimaryDisplay();
  const { x, y, width, height } = primaryDisplay.bounds;

  annotationWin = new BrowserWindow({
    x,
    y,
    width,
    height,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Annotations SHOULD appear in the recorded tutorial
  annotationWin.setContentProtection(false);
  annotationWin.setAlwaysOnTop(true, 'floating');
  annotationWin.setIgnoreMouseEvents(true, { forward: true });
  loadWindowRoute(annotationWin, 'annotations');

  annotationWin.on('closed', () => {
    annotationWin = null;
  });
}

function closeRegionWindows(restoreLauncher = true) {
  try {
    globalShortcut.unregister('Escape');
  } catch {
    // ignore
  }
  const wins = [...regionWins];
  regionWins = [];
  for (const w of wins) {
    if (!w.isDestroyed()) w.destroy();
  }
  if (restoreLauncher && launcherWasVisibleBeforeRegion && launcherWin && !launcherWin.isDestroyed()) {
    launcherWasVisibleBeforeRegion = false;
    launcherWin.show();
    launcherWin.focus();
  }
}

function closeOverlayWindows(includeWebcam = false) {
  if (hudWin && !hudWin.isDestroyed()) hudWin.destroy();
  if (countdownWin && !countdownWin.isDestroyed()) countdownWin.destroy();
  if (annotationWin && !annotationWin.isDestroyed()) annotationWin.destroy();
  closeRegionWindows();
  if (includeWebcam && webcamWin && !webcamWin.isDestroyed()) webcamWin.destroy();
}

function setupTray() {
  // Create a crisp 16x16 red-dot icon programmatically so no external asset is required
  const svgIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
    <rect width="32" height="32" rx="8" fill="#181B24"/>
    <circle cx="16" cy="16" r="8" fill="#FF4D4F"/>
  </svg>`;
  const icon = nativeImage.createFromDataURL(
    `data:image/svg+xml;base64,${Buffer.from(svgIcon).toString('base64')}`
  );
  tray = new Tray(icon.resize({ width: 16, height: 16 }));
  tray.setToolTip('VideoCap — Grabador de Pantalla');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Abrir VideoCap',
      click: () => {
        if (launcherWin && !launcherWin.isDestroyed()) {
          launcherWin.show();
          launcherWin.focus();
        } else {
          createLauncherWindow();
        }
      },
    },
    {
      label: 'Iniciar / Detener grabación (Ctrl+Shift+R)',
      click: () => launcherWin?.webContents.send('shortcut:trigger', 'toggle-record'),
    },
    { type: 'separator' },
    { label: 'Salir', click: () => app.quit() },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('double-click', () => {
    launcherWin?.show();
    launcherWin?.focus();
  });
}

function registerGlobalShortcuts() {
  globalShortcut.register('CommandOrControl+Shift+R', () => {
    launcherWin?.webContents.send('shortcut:trigger', 'toggle-record');
  });
  globalShortcut.register('CommandOrControl+Shift+P', () => {
    launcherWin?.webContents.send('shortcut:trigger', 'toggle-pause');
  });
  globalShortcut.register('CommandOrControl+Shift+D', () => {
    launcherWin?.webContents.send('shortcut:trigger', 'toggle-draw');
  });
}

function setupIpcHandlers() {
  ipcMain.handle('window:minimize', () => {
    launcherWin?.minimize();
  });

  ipcMain.handle('window:close', () => {
    closeOverlayWindows(true);
    if (launcherWin && !launcherWin.isDestroyed()) {
      launcherWin.destroy();
    }
    if (tray && !tray.isDestroyed()) {
      tray.destroy();
    }
    app.quit();
  });

  ipcMain.handle('sources:list', async () => {
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 420, height: 240 },
      fetchWindowIcons: false,
    });

    const orderedDisplays = getOrderedDisplays();
    const primaryId = String(screen.getPrimaryDisplay().id);

    const screenItems = sources
      .filter((s) => s.id.startsWith('screen:'))
      .map((s) => {
        const displayIdx = orderedDisplays.findIndex((d) => String(d.id) === String(s.display_id));
        const display = displayIdx >= 0 ? orderedDisplays[displayIdx] : undefined;
        const isPrimary = display ? String(display.id) === primaryId : false;
        const label = display
          ? `Pantalla ${displayIdx + 1}${isPrimary ? ' (Principal)' : ''} · ${display.bounds.width}×${display.bounds.height}`
          : s.name;
        return {
          id: s.id,
          name: label,
          thumbnail: s.thumbnail.toDataURL(),
          displayId: s.display_id || (display ? String(display.id) : ''),
          type: 'screen' as const,
          _order: displayIdx >= 0 ? displayIdx : 999,
        };
      })
      .sort((a, b) => a._order - b._order)
      .map(({ _order, ...rest }) => rest);

    const windowItems = sources
      .filter((s) => {
        if (!s.id.startsWith('window:')) return false;
        if (!s.name || s.name === 'VideoCap') return false;
        if (s.thumbnail.isEmpty()) return false;
        return true;
      })
      .map((s) => ({
        id: s.id,
        name: s.name,
        thumbnail: s.thumbnail.toDataURL(),
        displayId: s.display_id,
        type: 'window' as const,
      }));

    return [...screenItems, ...windowItems];
  });

  ipcMain.handle(
    'recording:prepare-capture',
    (
      _e,
      payload: {
        sourceId: string;
        sourceName?: string;
        displayId?: string;
        captureSystemAudio: boolean;
      }
    ) => {
      pendingCaptureTarget = payload;
    }
  );

  ipcMain.handle('settings:get', () => loadSettings());
  ipcMain.handle('settings:save', (_e, partial: Partial<AppSettings>) => saveSettings(partial));

  ipcMain.handle('settings:choose-dir', async () => {
    if (!launcherWin) return null;
    const result = await dialog.showOpenDialog(launcherWin, {
      properties: ['openDirectory', 'createDirectory'],
      title: 'Seleccionar carpeta para guardar grabaciones',
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const dir = result.filePaths[0];
    saveSettings({ outputDir: dir });
    return dir;
  });

  // Recordings library
  ipcMain.handle('recordings:list', () => loadRecordings());

  ipcMain.handle('recordings:rename', (_e, id: string, newTitle: string) => {
    const list = loadRecordings();
    const item = list.find((r) => r.id === id);
    if (!item) return null;
    item.title = newTitle.trim() || item.title;
    saveRecordings(list);
    return item;
  });

  ipcMain.handle('recordings:delete', (_e, id: string) => {
    const list = loadRecordings();
    const item = list.find((r) => r.id === id);
    if (item && fs.existsSync(item.filePath)) {
      try {
        fs.unlinkSync(item.filePath);
      } catch {
        // ignore file lock
      }
    }
    const updated = list.filter((r) => r.id !== id);
    saveRecordings(updated);
    return true;
  });

  ipcMain.handle('recordings:open-folder', (_e, filePath: string) => {
    if (fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
    }
  });

  ipcMain.handle('recordings:open-file', (_e, filePath: string) => {
    if (fs.existsSync(filePath)) {
      shell.openPath(filePath);
    }
  });

  ipcMain.handle('recordings:video-url', (_e, filePath: string) => {
    return `videocap-media://local/${encodeURIComponent(filePath)}`;
  });

  ipcMain.handle(
    'recordings:trim',
    async (_e, id: string, startSeconds: number, endSeconds: number) => {
      const list = loadRecordings();
      const item = list.find((r) => r.id === id);
      if (!item || !fs.existsSync(item.filePath)) {
        throw new Error('Grabación no encontrada');
      }

      const dir = path.dirname(item.filePath);
      const base = path.basename(item.filePath, path.extname(item.filePath));
      const trimmedPath = path.join(dir, `${base}_recortado_${Date.now()}.mp4`);

      await trimVideo({
        inputPath: item.filePath,
        outputPath: trimmedPath,
        startSeconds,
        endSeconds,
      });

      const stats = fs.statSync(trimmedPath);
      const newRecord: RecordingRecord = {
        id: `rec_${Date.now()}`,
        title: `${item.title} (Recortado)`,
        filePath: trimmedPath,
        createdAt: new Date().toISOString(),
        durationSec: Math.max(1, Math.round(endSeconds - startSeconds)),
        sizeBytes: stats.size,
        resolution: item.resolution,
      };

      list.unshift(newRecord);
      saveRecordings(list);
      return newRecord;
    }
  );

  // Recording session windows
  ipcMain.handle(
    'recording:start-session',
    (_e, payload: { countdownSeconds: number; showWebcam: boolean; cameraId: string }) => {
      launcherWin?.minimize();
      createAnnotationWindow();
      if (payload.showWebcam) {
        createWebcamWindow(payload.cameraId);
      }
      if (payload.countdownSeconds > 0) {
        createCountdownWindow(payload.countdownSeconds);
      } else {
        createHudWindow();
        launcherWin?.webContents.send('countdown:done');
      }
    }
  );

  ipcMain.on('countdown:done', () => {
    if (countdownWin && !countdownWin.isDestroyed()) {
      countdownWin.close();
    }
    createHudWindow();
    launcherWin?.webContents.send('countdown:done');
  });

  ipcMain.handle('recording:finish-session', () => {
    closeOverlayWindows();
    if (webcamWin && !webcamWin.isDestroyed()) {
      webcamWin.close();
    }
    if (launcherWin && !launcherWin.isDestroyed()) {
      launcherWin.restore();
      launcherWin.focus();
    }
  });

  // Streaming chunks to temp file & converting to MP4
  ipcMain.handle('recording:begin-file', () => {
    const sessionId = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const tempPath = path.join(os.tmpdir(), `videocap_${sessionId}.webm`);
    const stream = fs.createWriteStream(tempPath);
    activeWriteStreams.set(sessionId, { tempPath, stream });
    return sessionId;
  });

  ipcMain.handle('recording:append-chunk', async (_e, sessionId: string, chunk: Uint8Array) => {
    const entry = activeWriteStreams.get(sessionId);
    if (!entry) return;
    await new Promise<void>((resolve, reject) => {
      entry.stream.write(Buffer.from(chunk), (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  });

  ipcMain.handle(
    'recording:finalize-file',
    async (
      _e,
      payload: {
        sessionId: string;
        durationSec: number;
        resolution: string;
        fps: number;
        crop?: CropRegion | null;
      }
    ) => {
      const entry = activeWriteStreams.get(payload.sessionId);
      if (!entry) {
        throw new Error('Sesión de grabación inválida');
      }
      activeWriteStreams.delete(payload.sessionId);

      await new Promise<void>((resolve) => entry.stream.end(() => resolve()));

      const settings = loadSettings();
      if (!fs.existsSync(settings.outputDir)) {
        fs.mkdirSync(settings.outputDir, { recursive: true });
      }

      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(
        now.getHours()
      )}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
      const outputPath = path.join(settings.outputDir, `Tutorial_${stamp}.mp4`);

      // Resolve target display logical dimensions for resolution-independent FFmpeg cropping
      let normalizedCrop: CropRegion | null = null;
      if (payload.crop) {
        const matchedDisplay = payload.crop.displayId
          ? screen.getAllDisplays().find((d) => String(d.id) === String(payload.crop?.displayId))
          : screen.getPrimaryDisplay();
        normalizedCrop = {
          ...payload.crop,
          displayWidth: payload.crop.displayWidth || matchedDisplay?.bounds.width,
          displayHeight: payload.crop.displayHeight || matchedDisplay?.bounds.height,
        };
      }

      try {
        await convertWebmToMp4({
          inputPath: entry.tempPath,
          outputPath,
          crop: normalizedCrop,
          fps: payload.fps,
        });
      } finally {
        if (fs.existsSync(entry.tempPath)) {
          fs.unlinkSync(entry.tempPath);
        }
      }

      const stats = fs.statSync(outputPath);
      const record: RecordingRecord = {
        id: `rec_${Date.now()}`,
        title: `Tutorial ${pad(now.getDate())}/${pad(now.getMonth() + 1)} ${pad(
          now.getHours()
        )}:${pad(now.getMinutes())}`,
        filePath: outputPath,
        createdAt: now.toISOString(),
        durationSec: Math.max(1, Math.round(payload.durationSec)),
        sizeBytes: stats.size,
        resolution: payload.resolution,
      };

      const list = loadRecordings();
      list.unshift(record);
      saveRecordings(list);
      return record;
    }
  );

  // Region selector across ALL connected displays
  ipcMain.handle('region:open', () => {
    return new Promise<CropRegion | null>((resolve) => {
      closeRegionWindows(false);
      regionResolver = resolve;

      if (launcherWin && !launcherWin.isDestroyed() && launcherWin.isVisible()) {
        launcherWasVisibleBeforeRegion = true;
        launcherWin.hide();
      } else {
        launcherWasVisibleBeforeRegion = false;
      }

      try {
        globalShortcut.register('Escape', () => {
          if (regionResolver) {
            const done = regionResolver;
            regionResolver = null;
            done(null);
          }
          setImmediate(() => closeRegionWindows(true));
        });
      } catch {
        // ignore if Escape shortcut cannot be registered
      }

      const displays = getOrderedDisplays();

      displays.forEach((display, idx) => {
        const { x, y, width, height } = display.bounds;
        const win = new BrowserWindow({
          x,
          y,
          width,
          height,
          show: false,
          frame: false,
          transparent: true,
          alwaysOnTop: true,
          skipTaskbar: true,
          resizable: false,
          movable: false,
          hasShadow: false,
          enableLargerThanScreen: true,
          webPreferences: {
            preload: getPreloadPath(),
            contextIsolation: true,
            nodeIntegration: false,
          },
        });

        win.setAlwaysOnTop(true, 'screen-saver');
        win.once('ready-to-show', () => {
          if (!win.isDestroyed()) {
            win.setBounds({ x, y, width, height });
            win.show();
          }
        });
        loadWindowRoute(
          win,
          `region?displayId=${encodeURIComponent(String(display.id))}&scaleFactor=${display.scaleFactor}&index=${idx + 1}`
        );

        win.on('closed', () => {
          regionWins = regionWins.filter((w) => w !== win);
          if (regionWins.length === 0 && regionResolver) {
            const done = regionResolver;
            regionResolver = null;
            done(null);
            closeRegionWindows(true);
          }
        });

        regionWins.push(win);
      });
    });
  });

  ipcMain.on('region:submit', (_e, region: CropRegion | null) => {
    if (regionResolver) {
      const done = regionResolver;
      regionResolver = null;
      done(region);
    }
    setImmediate(() => closeRegionWindows(true));
  });

  // Webcam toggle
  ipcMain.handle('webcam:toggle', (_e, show: boolean, cameraId?: string) => {
    if (show) {
      createWebcamWindow(cameraId);
    } else if (webcamWin && !webcamWin.isDestroyed()) {
      webcamWin.close();
    }
  });

  // Annotations toggle
  ipcMain.handle('annotations:toggle', (_e, active: boolean) => {
    if (!annotationWin || annotationWin.isDestroyed()) {
      createAnnotationWindow();
    }
    if (annotationWin) {
      if (active) {
        annotationWin.setIgnoreMouseEvents(false);
        annotationWin.focus();
      } else {
        annotationWin.setIgnoreMouseEvents(true, { forward: true });
      }
      annotationWin.webContents.send('annotations:active', active);
    }
  });

  ipcMain.on('annotations:clear', () => {
    annotationWin?.webContents.send('annotations:clear');
  });

  ipcMain.on('annotations:tool', (_e, tool) => {
    annotationWin?.webContents.send('annotations:tool', tool);
  });

  // HUD <-> Launcher sync
  ipcMain.on('hud:action', (_e, action: string) => {
    launcherWin?.webContents.send('hud:action', action);
  });

  ipcMain.on('hud:state', (_e, state: any) => {
    hudWin?.webContents.send('hud:state', state);
  });
}

app.whenReady().then(() => {
  // Custom protocol to stream local MP4 videos cleanly in the Library player
  protocol.handle('videocap-media', (request) => {
    const rawPath = decodeURIComponent(request.url.replace('videocap-media://local/', ''));
    const stat = fs.statSync(rawPath);
    const fileSize = stat.size;
    const range = request.headers.get('range');

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      const chunkSize = end - start + 1;
      const stream = fs.createReadStream(rawPath, { start, end });
      return new Response(stream as any, {
        status: 206,
        headers: {
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(chunkSize),
          'Content-Type': 'video/mp4',
        },
      });
    }

    const stream = fs.createReadStream(rawPath);
    return new Response(stream as any, {
      status: 200,
      headers: {
        'Content-Length': String(fileSize),
        'Content-Type': 'video/mp4',
      },
    });
  });

  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    try {
      const target = pendingCaptureTarget;
      const sources = await desktopCapturer.getSources({
        types: ['screen', 'window'],
        thumbnailSize: { width: 1, height: 1 },
        fetchWindowIcons: false,
      });

      let matched = target ? sources.find((s) => s.id === target.sourceId) : undefined;

      if (!matched && target?.displayId) {
        matched = sources.find(
          (s) => s.id.startsWith('screen:') && String(s.display_id) === String(target.displayId)
        );
      }

      if (!matched && target?.sourceName && target.sourceId.startsWith('window:')) {
        matched = sources.find((s) => s.id.startsWith('window:') && s.name === target.sourceName);
      }

      if (!matched) {
        callback({});
        return;
      }

      if (target?.captureSystemAudio) {
        callback({ video: matched, audio: 'loopback' });
      } else {
        callback({ video: matched });
      }
    } catch (err) {
      console.error('setDisplayMediaRequestHandler error:', err);
      callback({});
    }
  });

  setupIpcHandlers();
  createLauncherWindow();
  setupTray();
  registerGlobalShortcuts();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
