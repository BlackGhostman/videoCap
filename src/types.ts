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

export interface HudState {
  isRecording: boolean;
  isPaused: boolean;
  elapsedSec: number;
  micMuted: boolean;
  drawingActive: boolean;
  isProcessing: boolean;
}

export interface AnnotationTool {
  mode: 'pen' | 'arrow' | 'rect' | 'highlighter';
  color: string;
  size: number;
}

export interface VideoCapApi {
  minimizeLauncher: () => Promise<void>;
  closeLauncher: () => Promise<void>;
  getSources: () => Promise<DesktopSourceItem[]>;
  getSettings: () => Promise<AppSettings>;
  saveSettings: (partial: Partial<AppSettings>) => Promise<AppSettings>;
  chooseOutputDir: () => Promise<string | null>;
  listRecordings: () => Promise<RecordingRecord[]>;
  renameRecording: (id: string, title: string) => Promise<RecordingRecord | null>;
  deleteRecording: (id: string) => Promise<boolean>;
  openRecordingFolder: (filePath: string) => Promise<void>;
  openRecordingFile: (filePath: string) => Promise<void>;
  trimRecording: (id: string, startSeconds: number, endSeconds: number) => Promise<RecordingRecord>;
  getVideoUrl: (filePath: string) => Promise<string>;
  prepareCapture: (payload: {
    sourceId: string;
    sourceName?: string;
    displayId?: string;
    captureSystemAudio: boolean;
  }) => Promise<void>;
  startRecordingSession: (payload: {
    countdownSeconds: number;
    showWebcam: boolean;
    cameraId: string;
  }) => Promise<void>;
  finishRecordingSession: () => Promise<void>;
  beginFileWrite: () => Promise<string>;
  appendFileChunk: (sessionId: string, chunk: Uint8Array) => Promise<void>;
  finalizeRecordingFile: (payload: {
    sessionId: string;
    durationSec: number;
    resolution: string;
    fps: number;
    crop?: CropRegion | null;
  }) => Promise<RecordingRecord>;
  openRegionSelector: () => Promise<CropRegion | null>;
  submitRegionSelection: (region: CropRegion | null) => void;
  toggleWebcamWindow: (show: boolean, cameraId?: string) => Promise<void>;
  toggleAnnotations: (active: boolean) => Promise<void>;
  clearAnnotations: () => void;
  setAnnotationTool: (tool: AnnotationTool) => void;
  sendHudAction: (
    action: 'pause' | 'resume' | 'stop' | 'restart' | 'toggle-mic' | 'toggle-draw'
  ) => void;
  updateHudState: (state: HudState) => void;
  notifyCountdownDone: () => void;
  onHudAction: (cb: (action: string) => void) => () => void;
  onHudState: (cb: (state: HudState) => void) => () => void;
  onCountdownDone: (cb: () => void) => () => void;
  onAnnotationTool: (cb: (tool: AnnotationTool) => void) => () => void;
  onAnnotationClear: (cb: () => void) => () => void;
  onAnnotationActive: (cb: (active: boolean) => void) => () => void;
  onGlobalShortcut: (
    cb: (shortcut: 'toggle-record' | 'toggle-pause' | 'toggle-draw') => void
  ) => () => void;
}

declare global {
  interface Window {
    videoCap: VideoCapApi;
  }
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
