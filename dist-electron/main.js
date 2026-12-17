"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const os = __importStar(require("os"));
const ffmpeg_1 = require("./ffmpeg");
const isDev = process.env.VIDEOCAP_DEV === '1';
const DEV_SERVER_URL = 'http://localhost:5173';
let launcherWin = null;
let hudWin = null;
let countdownWin = null;
let regionWins = [];
let webcamWin = null;
let annotationWin = null;
let tray = null;
let regionResolver = null;
let launcherWasVisibleBeforeRegion = false;
let pendingCaptureTarget = null;
const activeWriteStreams = new Map();
function getOrderedDisplays() {
    const primary = electron_1.screen.getPrimaryDisplay();
    return [...electron_1.screen.getAllDisplays()].sort((a, b) => {
        if (a.id === primary.id)
            return -1;
        if (b.id === primary.id)
            return 1;
        if (a.bounds.x !== b.bounds.x)
            return a.bounds.x - b.bounds.x;
        return a.bounds.y - b.bounds.y;
    });
}
function getDataPaths() {
    const userData = electron_1.app.getPath('userData');
    const defaultVideosDir = path.join(electron_1.app.getPath('videos'), 'VideoCap');
    if (!fs.existsSync(defaultVideosDir)) {
        fs.mkdirSync(defaultVideosDir, { recursive: true });
    }
    return {
        settingsFile: path.join(userData, 'settings.json'),
        recordingsFile: path.join(userData, 'recordings.json'),
        defaultVideosDir,
    };
}
function loadSettings() {
    const { settingsFile, defaultVideosDir } = getDataPaths();
    const defaults = {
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
    }
    catch {
        // ignore corrupt settings
    }
    return defaults;
}
function saveSettings(partial) {
    const { settingsFile } = getDataPaths();
    const merged = { ...loadSettings(), ...partial };
    if (!fs.existsSync(merged.outputDir)) {
        fs.mkdirSync(merged.outputDir, { recursive: true });
    }
    fs.writeFileSync(settingsFile, JSON.stringify(merged, null, 2), 'utf-8');
    return merged;
}
function loadRecordings() {
    const { recordingsFile } = getDataPaths();
    try {
        if (fs.existsSync(recordingsFile)) {
            const list = JSON.parse(fs.readFileSync(recordingsFile, 'utf-8'));
            // Filter out deleted files
            return list.filter((r) => fs.existsSync(r.filePath));
        }
    }
    catch {
        // ignore
    }
    return [];
}
function saveRecordings(list) {
    const { recordingsFile } = getDataPaths();
    fs.writeFileSync(recordingsFile, JSON.stringify(list, null, 2), 'utf-8');
}
function loadWindowRoute(win, hashRoute) {
    if (isDev) {
        win.loadURL(`${DEV_SERVER_URL}/#/${hashRoute}`);
    }
    else {
        win.loadFile(path.join(__dirname, '../dist/index.html'), { hash: `/${hashRoute}` });
    }
}
function getPreloadPath() {
    return path.join(__dirname, 'preload.js');
}
function createLauncherWindow() {
    launcherWin = new electron_1.BrowserWindow({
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
        electron_1.app.quit();
    });
}
function createHudWindow() {
    if (hudWin && !hudWin.isDestroyed()) {
        hudWin.show();
        return;
    }
    const primaryDisplay = electron_1.screen.getPrimaryDisplay();
    const { width, height } = primaryDisplay.workAreaSize;
    const hudWidth = 460;
    const hudHeight = 68;
    hudWin = new electron_1.BrowserWindow({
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
function createCountdownWindow(seconds) {
    if (countdownWin && !countdownWin.isDestroyed()) {
        countdownWin.close();
    }
    const primaryDisplay = electron_1.screen.getPrimaryDisplay();
    const { x, y, width, height } = primaryDisplay.bounds;
    countdownWin = new electron_1.BrowserWindow({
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
function createWebcamWindow(cameraId) {
    if (webcamWin && !webcamWin.isDestroyed()) {
        webcamWin.show();
        return;
    }
    const primaryDisplay = electron_1.screen.getPrimaryDisplay();
    const { width, height } = primaryDisplay.workAreaSize;
    const size = 210;
    webcamWin = new electron_1.BrowserWindow({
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
    const primaryDisplay = electron_1.screen.getPrimaryDisplay();
    const { x, y, width, height } = primaryDisplay.bounds;
    annotationWin = new electron_1.BrowserWindow({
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
        electron_1.globalShortcut.unregister('Escape');
    }
    catch {
        // ignore
    }
    const wins = [...regionWins];
    regionWins = [];
    for (const w of wins) {
        if (!w.isDestroyed())
            w.destroy();
    }
    if (restoreLauncher && launcherWasVisibleBeforeRegion && launcherWin && !launcherWin.isDestroyed()) {
        launcherWasVisibleBeforeRegion = false;
        launcherWin.show();
        launcherWin.focus();
    }
}
function closeOverlayWindows(includeWebcam = false) {
    if (hudWin && !hudWin.isDestroyed())
        hudWin.destroy();
    if (countdownWin && !countdownWin.isDestroyed())
        countdownWin.destroy();
    if (annotationWin && !annotationWin.isDestroyed())
        annotationWin.destroy();
    closeRegionWindows();
    if (includeWebcam && webcamWin && !webcamWin.isDestroyed())
        webcamWin.destroy();
}
function setupTray() {
    // Create a crisp 16x16 red-dot icon programmatically so no external asset is required
    const svgIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
    <rect width="32" height="32" rx="8" fill="#181B24"/>
    <circle cx="16" cy="16" r="8" fill="#FF4D4F"/>
  </svg>`;
    const icon = electron_1.nativeImage.createFromDataURL(`data:image/svg+xml;base64,${Buffer.from(svgIcon).toString('base64')}`);
    tray = new electron_1.Tray(icon.resize({ width: 16, height: 16 }));
    tray.setToolTip('VideoCap — Grabador de Pantalla');
    const contextMenu = electron_1.Menu.buildFromTemplate([
        {
            label: 'Abrir VideoCap',
            click: () => {
                if (launcherWin && !launcherWin.isDestroyed()) {
                    launcherWin.show();
                    launcherWin.focus();
                }
                else {
                    createLauncherWindow();
                }
            },
        },
        {
            label: 'Iniciar / Detener grabación (Ctrl+Shift+R)',
            click: () => launcherWin?.webContents.send('shortcut:trigger', 'toggle-record'),
        },
        { type: 'separator' },
        { label: 'Salir', click: () => electron_1.app.quit() },
    ]);
    tray.setContextMenu(contextMenu);
    tray.on('double-click', () => {
        launcherWin?.show();
        launcherWin?.focus();
    });
}
function registerGlobalShortcuts() {
    electron_1.globalShortcut.register('CommandOrControl+Shift+R', () => {
        launcherWin?.webContents.send('shortcut:trigger', 'toggle-record');
    });
    electron_1.globalShortcut.register('CommandOrControl+Shift+P', () => {
        launcherWin?.webContents.send('shortcut:trigger', 'toggle-pause');
    });
    electron_1.globalShortcut.register('CommandOrControl+Shift+D', () => {
        launcherWin?.webContents.send('shortcut:trigger', 'toggle-draw');
    });
}
function setupIpcHandlers() {
    electron_1.ipcMain.handle('window:minimize', () => {
        launcherWin?.minimize();
    });
    electron_1.ipcMain.handle('window:close', () => {
        closeOverlayWindows(true);
        if (launcherWin && !launcherWin.isDestroyed()) {
            launcherWin.destroy();
        }
        if (tray && !tray.isDestroyed()) {
            tray.destroy();
        }
        electron_1.app.quit();
    });
    electron_1.ipcMain.handle('sources:list', async () => {
        const sources = await electron_1.desktopCapturer.getSources({
            types: ['screen', 'window'],
            thumbnailSize: { width: 420, height: 240 },
            fetchWindowIcons: false,
        });
        const orderedDisplays = getOrderedDisplays();
        const primaryId = String(electron_1.screen.getPrimaryDisplay().id);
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
                type: 'screen',
                _order: displayIdx >= 0 ? displayIdx : 999,
            };
        })
            .sort((a, b) => a._order - b._order)
            .map(({ _order, ...rest }) => rest);
        const windowItems = sources
            .filter((s) => {
            if (!s.id.startsWith('window:'))
                return false;
            if (!s.name || s.name === 'VideoCap')
                return false;
            if (s.thumbnail.isEmpty())
                return false;
            return true;
        })
            .map((s) => ({
            id: s.id,
            name: s.name,
            thumbnail: s.thumbnail.toDataURL(),
            displayId: s.display_id,
            type: 'window',
        }));
        return [...screenItems, ...windowItems];
    });
    electron_1.ipcMain.handle('recording:prepare-capture', (_e, payload) => {
        pendingCaptureTarget = payload;
    });
    electron_1.ipcMain.handle('settings:get', () => loadSettings());
    electron_1.ipcMain.handle('settings:save', (_e, partial) => saveSettings(partial));
    electron_1.ipcMain.handle('settings:choose-dir', async () => {
        if (!launcherWin)
            return null;
        const result = await electron_1.dialog.showOpenDialog(launcherWin, {
            properties: ['openDirectory', 'createDirectory'],
            title: 'Seleccionar carpeta para guardar grabaciones',
        });
        if (result.canceled || result.filePaths.length === 0)
            return null;
        const dir = result.filePaths[0];
        saveSettings({ outputDir: dir });
        return dir;
    });
    // Recordings library
    electron_1.ipcMain.handle('recordings:list', () => loadRecordings());
    electron_1.ipcMain.handle('recordings:rename', (_e, id, newTitle) => {
        const list = loadRecordings();
        const item = list.find((r) => r.id === id);
        if (!item)
            return null;
        item.title = newTitle.trim() || item.title;
        saveRecordings(list);
        return item;
    });
    electron_1.ipcMain.handle('recordings:delete', (_e, id) => {
        const list = loadRecordings();
        const item = list.find((r) => r.id === id);
        if (item && fs.existsSync(item.filePath)) {
            try {
                fs.unlinkSync(item.filePath);
            }
            catch {
                // ignore file lock
            }
        }
        const updated = list.filter((r) => r.id !== id);
        saveRecordings(updated);
        return true;
    });
    electron_1.ipcMain.handle('recordings:open-folder', (_e, filePath) => {
        if (fs.existsSync(filePath)) {
            electron_1.shell.showItemInFolder(filePath);
        }
    });
    electron_1.ipcMain.handle('recordings:open-file', (_e, filePath) => {
        if (fs.existsSync(filePath)) {
            electron_1.shell.openPath(filePath);
        }
    });
    electron_1.ipcMain.handle('recordings:video-url', (_e, filePath) => {
        return `videocap-media://local/${encodeURIComponent(filePath)}`;
    });
    electron_1.ipcMain.handle('recordings:trim', async (_e, id, startSeconds, endSeconds) => {
        const list = loadRecordings();
        const item = list.find((r) => r.id === id);
        if (!item || !fs.existsSync(item.filePath)) {
            throw new Error('Grabación no encontrada');
        }
        const dir = path.dirname(item.filePath);
        const base = path.basename(item.filePath, path.extname(item.filePath));
        const trimmedPath = path.join(dir, `${base}_recortado_${Date.now()}.mp4`);
        await (0, ffmpeg_1.trimVideo)({
            inputPath: item.filePath,
            outputPath: trimmedPath,
            startSeconds,
            endSeconds,
        });
        const stats = fs.statSync(trimmedPath);
        const newRecord = {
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
    });
    // Recording session windows
    electron_1.ipcMain.handle('recording:start-session', (_e, payload) => {
        launcherWin?.minimize();
        createAnnotationWindow();
        if (payload.showWebcam) {
            createWebcamWindow(payload.cameraId);
        }
        if (payload.countdownSeconds > 0) {
            createCountdownWindow(payload.countdownSeconds);
        }
        else {
            createHudWindow();
            launcherWin?.webContents.send('countdown:done');
        }
    });
    electron_1.ipcMain.on('countdown:done', () => {
        if (countdownWin && !countdownWin.isDestroyed()) {
            countdownWin.close();
        }
        createHudWindow();
        launcherWin?.webContents.send('countdown:done');
    });
    electron_1.ipcMain.handle('recording:finish-session', () => {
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
    electron_1.ipcMain.handle('recording:begin-file', () => {
        const sessionId = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const tempPath = path.join(os.tmpdir(), `videocap_${sessionId}.webm`);
        const stream = fs.createWriteStream(tempPath);
        activeWriteStreams.set(sessionId, { tempPath, stream });
        return sessionId;
    });
    electron_1.ipcMain.handle('recording:append-chunk', async (_e, sessionId, chunk) => {
        const entry = activeWriteStreams.get(sessionId);
        if (!entry)
            return;
        await new Promise((resolve, reject) => {
            entry.stream.write(Buffer.from(chunk), (err) => {
                if (err)
                    reject(err);
                else
                    resolve();
            });
        });
    });
    electron_1.ipcMain.handle('recording:finalize-file', async (_e, payload) => {
        const entry = activeWriteStreams.get(payload.sessionId);
        if (!entry) {
            throw new Error('Sesión de grabación inválida');
        }
        activeWriteStreams.delete(payload.sessionId);
        await new Promise((resolve) => entry.stream.end(() => resolve()));
        const settings = loadSettings();
        if (!fs.existsSync(settings.outputDir)) {
            fs.mkdirSync(settings.outputDir, { recursive: true });
        }
        const now = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
        const outputPath = path.join(settings.outputDir, `Tutorial_${stamp}.mp4`);
        // Resolve target display logical dimensions for resolution-independent FFmpeg cropping
        let normalizedCrop = null;
        if (payload.crop) {
            const matchedDisplay = payload.crop.displayId
                ? electron_1.screen.getAllDisplays().find((d) => String(d.id) === String(payload.crop?.displayId))
                : electron_1.screen.getPrimaryDisplay();
            normalizedCrop = {
                ...payload.crop,
                displayWidth: payload.crop.displayWidth || matchedDisplay?.bounds.width,
                displayHeight: payload.crop.displayHeight || matchedDisplay?.bounds.height,
            };
        }
        try {
            await (0, ffmpeg_1.convertWebmToMp4)({
                inputPath: entry.tempPath,
                outputPath,
                crop: normalizedCrop,
                fps: payload.fps,
            });
        }
        finally {
            if (fs.existsSync(entry.tempPath)) {
                fs.unlinkSync(entry.tempPath);
            }
        }
        const stats = fs.statSync(outputPath);
        const record = {
            id: `rec_${Date.now()}`,
            title: `Tutorial ${pad(now.getDate())}/${pad(now.getMonth() + 1)} ${pad(now.getHours())}:${pad(now.getMinutes())}`,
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
    });
    // Region selector across ALL connected displays
    electron_1.ipcMain.handle('region:open', () => {
        return new Promise((resolve) => {
            closeRegionWindows(false);
            regionResolver = resolve;
            if (launcherWin && !launcherWin.isDestroyed() && launcherWin.isVisible()) {
                launcherWasVisibleBeforeRegion = true;
                launcherWin.hide();
            }
            else {
                launcherWasVisibleBeforeRegion = false;
            }
            try {
                electron_1.globalShortcut.register('Escape', () => {
                    if (regionResolver) {
                        const done = regionResolver;
                        regionResolver = null;
                        done(null);
                    }
                    setImmediate(() => closeRegionWindows(true));
                });
            }
            catch {
                // ignore if Escape shortcut cannot be registered
            }
            const displays = getOrderedDisplays();
            displays.forEach((display, idx) => {
                const { x, y, width, height } = display.bounds;
                const win = new electron_1.BrowserWindow({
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
                loadWindowRoute(win, `region?displayId=${encodeURIComponent(String(display.id))}&scaleFactor=${display.scaleFactor}&index=${idx + 1}`);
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
    electron_1.ipcMain.on('region:submit', (_e, region) => {
        if (regionResolver) {
            const done = regionResolver;
            regionResolver = null;
            done(region);
        }
        setImmediate(() => closeRegionWindows(true));
    });
    // Webcam toggle
    electron_1.ipcMain.handle('webcam:toggle', (_e, show, cameraId) => {
        if (show) {
            createWebcamWindow(cameraId);
        }
        else if (webcamWin && !webcamWin.isDestroyed()) {
            webcamWin.close();
        }
    });
    // Annotations toggle
    electron_1.ipcMain.handle('annotations:toggle', (_e, active) => {
        if (!annotationWin || annotationWin.isDestroyed()) {
            createAnnotationWindow();
        }
        if (annotationWin) {
            if (active) {
                annotationWin.setIgnoreMouseEvents(false);
                annotationWin.focus();
            }
            else {
                annotationWin.setIgnoreMouseEvents(true, { forward: true });
            }
            annotationWin.webContents.send('annotations:active', active);
        }
    });
    electron_1.ipcMain.on('annotations:clear', () => {
        annotationWin?.webContents.send('annotations:clear');
    });
    electron_1.ipcMain.on('annotations:tool', (_e, tool) => {
        annotationWin?.webContents.send('annotations:tool', tool);
    });
    // HUD <-> Launcher sync
    electron_1.ipcMain.on('hud:action', (_e, action) => {
        launcherWin?.webContents.send('hud:action', action);
    });
    electron_1.ipcMain.on('hud:state', (_e, state) => {
        hudWin?.webContents.send('hud:state', state);
    });
}
electron_1.app.whenReady().then(() => {
    // Custom protocol to stream local MP4 videos cleanly in the Library player
    electron_1.protocol.handle('videocap-media', (request) => {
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
            return new Response(stream, {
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
        return new Response(stream, {
            status: 200,
            headers: {
                'Content-Length': String(fileSize),
                'Content-Type': 'video/mp4',
            },
        });
    });
    electron_1.session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
        try {
            const target = pendingCaptureTarget;
            const sources = await electron_1.desktopCapturer.getSources({
                types: ['screen', 'window'],
                thumbnailSize: { width: 1, height: 1 },
                fetchWindowIcons: false,
            });
            let matched = target ? sources.find((s) => s.id === target.sourceId) : undefined;
            if (!matched && target?.displayId) {
                matched = sources.find((s) => s.id.startsWith('screen:') && String(s.display_id) === String(target.displayId));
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
            }
            else {
                callback({ video: matched });
            }
        }
        catch (err) {
            console.error('setDisplayMediaRequestHandler error:', err);
            callback({});
        }
    });
    setupIpcHandlers();
    createLauncherWindow();
    setupTray();
    registerGlobalShortcuts();
});
electron_1.app.on('will-quit', () => {
    electron_1.globalShortcut.unregisterAll();
});
electron_1.app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        electron_1.app.quit();
    }
});
