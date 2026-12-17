import { contextBridge, ipcRenderer } from 'electron';

export interface DesktopSourceItem {
  id: string;
  name: string;
  thumbnail: string;
  displayId: string;
  type: 'screen' | 'window';
}

export interface RecordingRecord {
  id: string;
  title: string;
  filePath: string;
  createdAt: string;
  durationSec: number;
  sizeBytes: number;
  resolution: string;
}

export interface AppSettings {
  outputDir: string;
  quality: '720p30' | '1080p30' | '1080p60';
  countdownSeconds: number;
  showWebcam: boolean;
  captureSystemAudio: boolean;
  captureMic: boolean;
  selectedMicId: string;
  selectedCameraId: string;
}

export interface CropRegion {
  x: number;
  y: number;
  width: number;
  height: number;
  displayId?: string;
  scaleFactor?: number;
  displayWidth?: number;
  displayHeight?: number;
}

const api = {
  // Window controls
  minimizeLauncher: () => ipcRenderer.invoke('window:minimize'),
  closeLauncher: () => ipcRenderer.invoke('window:close'),

  // Sources
  getSources: (): Promise<DesktopSourceItem[]> => ipcRenderer.invoke('sources:list'),

  // Settings & storage
  getSettings: (): Promise<AppSettings> => ipcRenderer.invoke('settings:get'),
  saveSettings: (partial: Partial<AppSettings>): Promise<AppSettings> =>
    ipcRenderer.invoke('settings:save', partial),
  chooseOutputDir: (): Promise<string | null> => ipcRenderer.invoke('settings:choose-dir'),

  // Recordings library
  listRecordings: (): Promise<RecordingRecord[]> => ipcRenderer.invoke('recordings:list'),
  renameRecording: (id: string, title: string): Promise<RecordingRecord | null> =>
    ipcRenderer.invoke('recordings:rename', id, title),
  deleteRecording: (id: string): Promise<boolean> => ipcRenderer.invoke('recordings:delete', id),
  openRecordingFolder: (filePath: string): Promise<void> =>
    ipcRenderer.invoke('recordings:open-folder', filePath),
  openRecordingFile: (filePath: string): Promise<void> =>
    ipcRenderer.invoke('recordings:open-file', filePath),
  trimRecording: (
    id: string,
    startSeconds: number,
    endSeconds: number
  ): Promise<RecordingRecord> => ipcRenderer.invoke('recordings:trim', id, startSeconds, endSeconds),
  getVideoUrl: (filePath: string): Promise<string> =>
    ipcRenderer.invoke('recordings:video-url', filePath),

  // Recording flow & streaming chunks
  prepareCapture: (payload: {
    sourceId: string;
    sourceName?: string;
    displayId?: string;
    captureSystemAudio: boolean;
  }): Promise<void> => ipcRenderer.invoke('recording:prepare-capture', payload),
  startRecordingSession: (payload: {
    countdownSeconds: number;
    showWebcam: boolean;
    cameraId: string;
  }): Promise<void> => ipcRenderer.invoke('recording:start-session', payload),
  finishRecordingSession: (): Promise<void> => ipcRenderer.invoke('recording:finish-session'),

  beginFileWrite: (): Promise<string> => ipcRenderer.invoke('recording:begin-file'),
  appendFileChunk: (sessionId: string, chunk: Uint8Array): Promise<void> =>
    ipcRenderer.invoke('recording:append-chunk', sessionId, chunk),
  finalizeRecordingFile: (payload: {
    sessionId: string;
    durationSec: number;
    resolution: string;
    fps: number;
    crop?: CropRegion | null;
  }): Promise<RecordingRecord> => ipcRenderer.invoke('recording:finalize-file', payload),

  // Region selector
  openRegionSelector: (): Promise<CropRegion | null> => ipcRenderer.invoke('region:open'),
  submitRegionSelection: (region: CropRegion | null): void =>
    ipcRenderer.send('region:submit', region),

  // Webcam PiP
  toggleWebcamWindow: (show: boolean, cameraId?: string): Promise<void> =>
    ipcRenderer.invoke('webcam:toggle', show, cameraId),

  // Annotations overlay
  toggleAnnotations: (active: boolean): Promise<void> =>
    ipcRenderer.invoke('annotations:toggle', active),
  clearAnnotations: (): void => ipcRenderer.send('annotations:clear'),
  setAnnotationTool: (tool: { mode: string; color: string; size: number }): void =>
    ipcRenderer.send('annotations:tool', tool),

  // HUD <-> Launcher sync
  sendHudAction: (action: 'pause' | 'resume' | 'stop' | 'restart' | 'toggle-mic' | 'toggle-draw'): void =>
    ipcRenderer.send('hud:action', action),
  updateHudState: (state: {
    isRecording: boolean;
    isPaused: boolean;
    elapsedSec: number;
    micMuted: boolean;
    drawingActive: boolean;
    isProcessing: boolean;
  }): void => ipcRenderer.send('hud:state', state),

  // Countdown completion
  notifyCountdownDone: (): void => ipcRenderer.send('countdown:done'),

  // Event listeners
  onHudAction: (cb: (action: string) => void) => {
    const listener = (_: Electron.IpcRendererEvent, action: string) => cb(action);
    ipcRenderer.on('hud:action', listener);
    return () => ipcRenderer.removeListener('hud:action', listener);
  },
  onHudState: (cb: (state: any) => void) => {
    const listener = (_: Electron.IpcRendererEvent, state: any) => cb(state);
    ipcRenderer.on('hud:state', listener);
    return () => ipcRenderer.removeListener('hud:state', listener);
  },
  onCountdownDone: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on('countdown:done', listener);
    return () => ipcRenderer.removeListener('countdown:done', listener);
  },
  onAnnotationTool: (cb: (tool: { mode: string; color: string; size: number }) => void) => {
    const listener = (_: Electron.IpcRendererEvent, tool: any) => cb(tool);
    ipcRenderer.on('annotations:tool', listener);
    return () => ipcRenderer.removeListener('annotations:tool', listener);
  },
  onAnnotationClear: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on('annotations:clear', listener);
    return () => ipcRenderer.removeListener('annotations:clear', listener);
  },
  onAnnotationActive: (cb: (active: boolean) => void) => {
    const listener = (_: Electron.IpcRendererEvent, active: boolean) => cb(active);
    ipcRenderer.on('annotations:active', listener);
    return () => ipcRenderer.removeListener('annotations:active', listener);
  },
  onGlobalShortcut: (cb: (shortcut: 'toggle-record' | 'toggle-pause' | 'toggle-draw') => void) => {
    const listener = (_: Electron.IpcRendererEvent, shortcut: any) => cb(shortcut);
    ipcRenderer.on('shortcut:trigger', listener);
    return () => ipcRenderer.removeListener('shortcut:trigger', listener);
  },
};

contextBridge.exposeInMainWorld('videoCap', api);
