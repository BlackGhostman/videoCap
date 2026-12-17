"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const api = {
    // Window controls
    minimizeLauncher: () => electron_1.ipcRenderer.invoke('window:minimize'),
    closeLauncher: () => electron_1.ipcRenderer.invoke('window:close'),
    // Sources
    getSources: () => electron_1.ipcRenderer.invoke('sources:list'),
    // Settings & storage
    getSettings: () => electron_1.ipcRenderer.invoke('settings:get'),
    saveSettings: (partial) => electron_1.ipcRenderer.invoke('settings:save', partial),
    chooseOutputDir: () => electron_1.ipcRenderer.invoke('settings:choose-dir'),
    // Recordings library
    listRecordings: () => electron_1.ipcRenderer.invoke('recordings:list'),
    renameRecording: (id, title) => electron_1.ipcRenderer.invoke('recordings:rename', id, title),
    deleteRecording: (id) => electron_1.ipcRenderer.invoke('recordings:delete', id),
    openRecordingFolder: (filePath) => electron_1.ipcRenderer.invoke('recordings:open-folder', filePath),
    openRecordingFile: (filePath) => electron_1.ipcRenderer.invoke('recordings:open-file', filePath),
    trimRecording: (id, startSeconds, endSeconds) => electron_1.ipcRenderer.invoke('recordings:trim', id, startSeconds, endSeconds),
    getVideoUrl: (filePath) => electron_1.ipcRenderer.invoke('recordings:video-url', filePath),
    // Recording flow & streaming chunks
    prepareCapture: (payload) => electron_1.ipcRenderer.invoke('recording:prepare-capture', payload),
    startRecordingSession: (payload) => electron_1.ipcRenderer.invoke('recording:start-session', payload),
    finishRecordingSession: () => electron_1.ipcRenderer.invoke('recording:finish-session'),
    beginFileWrite: () => electron_1.ipcRenderer.invoke('recording:begin-file'),
    appendFileChunk: (sessionId, chunk) => electron_1.ipcRenderer.invoke('recording:append-chunk', sessionId, chunk),
    finalizeRecordingFile: (payload) => electron_1.ipcRenderer.invoke('recording:finalize-file', payload),
    // Region selector
    openRegionSelector: () => electron_1.ipcRenderer.invoke('region:open'),
    submitRegionSelection: (region) => electron_1.ipcRenderer.send('region:submit', region),
    // Webcam PiP
    toggleWebcamWindow: (show, cameraId) => electron_1.ipcRenderer.invoke('webcam:toggle', show, cameraId),
    // Annotations overlay
    toggleAnnotations: (active) => electron_1.ipcRenderer.invoke('annotations:toggle', active),
    clearAnnotations: () => electron_1.ipcRenderer.send('annotations:clear'),
    setAnnotationTool: (tool) => electron_1.ipcRenderer.send('annotations:tool', tool),
    // HUD <-> Launcher sync
    sendHudAction: (action) => electron_1.ipcRenderer.send('hud:action', action),
    updateHudState: (state) => electron_1.ipcRenderer.send('hud:state', state),
    // Countdown completion
    notifyCountdownDone: () => electron_1.ipcRenderer.send('countdown:done'),
    // Event listeners
    onHudAction: (cb) => {
        const listener = (_, action) => cb(action);
        electron_1.ipcRenderer.on('hud:action', listener);
        return () => electron_1.ipcRenderer.removeListener('hud:action', listener);
    },
    onHudState: (cb) => {
        const listener = (_, state) => cb(state);
        electron_1.ipcRenderer.on('hud:state', listener);
        return () => electron_1.ipcRenderer.removeListener('hud:state', listener);
    },
    onCountdownDone: (cb) => {
        const listener = () => cb();
        electron_1.ipcRenderer.on('countdown:done', listener);
        return () => electron_1.ipcRenderer.removeListener('countdown:done', listener);
    },
    onAnnotationTool: (cb) => {
        const listener = (_, tool) => cb(tool);
        electron_1.ipcRenderer.on('annotations:tool', listener);
        return () => electron_1.ipcRenderer.removeListener('annotations:tool', listener);
    },
    onAnnotationClear: (cb) => {
        const listener = () => cb();
        electron_1.ipcRenderer.on('annotations:clear', listener);
        return () => electron_1.ipcRenderer.removeListener('annotations:clear', listener);
    },
    onAnnotationActive: (cb) => {
        const listener = (_, active) => cb(active);
        electron_1.ipcRenderer.on('annotations:active', listener);
        return () => electron_1.ipcRenderer.removeListener('annotations:active', listener);
    },
    onGlobalShortcut: (cb) => {
        const listener = (_, shortcut) => cb(shortcut);
        electron_1.ipcRenderer.on('shortcut:trigger', listener);
        return () => electron_1.ipcRenderer.removeListener('shortcut:trigger', listener);
    },
};
electron_1.contextBridge.exposeInMainWorld('videoCap', api);
