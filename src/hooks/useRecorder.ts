import { useCallback, useEffect, useRef, useState } from 'react';
import { AppSettings, CropRegion, RecordingRecord } from '../types';

export interface StartRecordingParams {
  sourceId: string;
  sourceName?: string;
  displayId?: string;
  settings: AppSettings;
  crop?: CropRegion | null;
}

const QUALITY_MAP = {
  '720p30': { width: 1280, height: 720, fps: 30, bitrate: 3_500_000, label: '1280x720 30fps' },
  '1080p30': { width: 1920, height: 1080, fps: 30, bitrate: 6_000_000, label: '1920x1080 30fps' },
  '1080p60': { width: 1920, height: 1080, fps: 60, bitrate: 9_000_000, label: '1920x1080 60fps' },
};

export function useRecorder(onSaved: (record: RecordingRecord) => void) {
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [micMuted, setMicMuted] = useState(false);
  const [drawingActive, setDrawingActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamsRef = useRef<MediaStream[]>([]);
  const micTrackRef = useRef<MediaStreamTrack | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const timerRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);
  const pendingParamsRef = useRef<StartRecordingParams | null>(null);
  const discardOnStopRef = useRef(false);

  // Sync state to floating HUD whenever anything changes
  useEffect(() => {
    window.videoCap.updateHudState({
      isRecording,
      isPaused,
      elapsedSec,
      micMuted,
      drawingActive,
      isProcessing,
    });
  }, [isRecording, isPaused, elapsedSec, micMuted, drawingActive, isProcessing]);

  const cleanupStreams = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamsRef.current.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    streamsRef.current = [];
    micTrackRef.current = null;
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  const beginActualCapture = useCallback(async () => {
    const params = pendingParamsRef.current;
    if (!params) return;

    const { sourceId, sourceName, displayId, settings, crop } = params;
    const preset = QUALITY_MAP[settings.quality] || QUALITY_MAP['1080p30'];

    try {
      setError(null);
      discardOnStopRef.current = false;

      // 1. Capture desktop video (+ optional system loopback audio on Windows)
      // Uses Electron's setDisplayMediaRequestHandler so the exact screen/window is captured
      await window.videoCap.prepareCapture({
        sourceId,
        sourceName,
        displayId,
        captureSystemAudio: settings.captureSystemAudio,
      });

      const videoConstraints: MediaTrackConstraints = {
        width: { max: preset.width },
        height: { max: preset.height },
        frameRate: { ideal: preset.fps, max: preset.fps },
      };

      let desktopStream: MediaStream;
      try {
        desktopStream = await navigator.mediaDevices.getDisplayMedia({
          video: videoConstraints,
          audio: settings.captureSystemAudio,
        });
      } catch (firstErr) {
        if (settings.captureSystemAudio) {
          // Retry without system audio if loopback audio fails
          await window.videoCap.prepareCapture({
            sourceId,
            sourceName,
            displayId,
            captureSystemAudio: false,
          });
          desktopStream = await navigator.mediaDevices.getDisplayMedia({
            video: videoConstraints,
            audio: false,
          });
        } else {
          throw firstErr;
        }
      }
      streamsRef.current.push(desktopStream);

      const videoTrack = desktopStream.getVideoTracks()[0];
      if (!videoTrack) {
        throw new Error('No se encontró la pantalla o ventana seleccionada. Actualiza la lista e intenta de nuevo.');
      }
      videoTrack.onended = () => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      };

      // 2. Capture microphone if enabled
      let micStream: MediaStream | null = null;
      if (settings.captureMic) {
        try {
          micStream = await navigator.mediaDevices.getUserMedia({
            audio:
              settings.selectedMicId && settings.selectedMicId !== 'default'
                ? {
                    deviceId: { exact: settings.selectedMicId },
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true,
                  }
                : {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true,
                  },
            video: false,
          });
          streamsRef.current.push(micStream);
          micTrackRef.current = micStream.getAudioTracks()[0] || null;
        } catch (micErr) {
          console.warn('No se pudo acceder al micrófono:', micErr);
        }
      }

      // 3. Mix audio tracks with Web Audio API
      const finalTracks: MediaStreamTrack[] = [...desktopStream.getVideoTracks()];
      const desktopAudioTracks = desktopStream.getAudioTracks();
      const micAudioTracks = micStream ? micStream.getAudioTracks() : [];

      if (desktopAudioTracks.length > 0 || micAudioTracks.length > 0) {
        const audioCtx = new AudioContext();
        audioCtxRef.current = audioCtx;
        const dest = audioCtx.createMediaStreamDestination();

        if (desktopAudioTracks.length > 0) {
          const sysSource = audioCtx.createMediaStreamSource(new MediaStream(desktopAudioTracks));
          sysSource.connect(dest);
        }
        if (micAudioTracks.length > 0) {
          const micSource = audioCtx.createMediaStreamSource(new MediaStream(micAudioTracks));
          micSource.connect(dest);
        }

        finalTracks.push(...dest.stream.getAudioTracks());
      }

      const combinedStream = new MediaStream(finalTracks);

      // 4. Open temp file session on main process
      const sessionId = await window.videoCap.beginFileWrite();
      sessionIdRef.current = sessionId;
      writeQueueRef.current = Promise.resolve();

      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : 'video/webm;codecs=vp8,opus';

      const recorder = new MediaRecorder(combinedStream, {
        mimeType,
        videoBitsPerSecond: preset.bitrate,
        audioBitsPerSecond: 192_000,
      });

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0 && sessionIdRef.current) {
          const sid = sessionIdRef.current;
          writeQueueRef.current = writeQueueRef.current.then(async () => {
            const buf = await event.data.arrayBuffer();
            await window.videoCap.appendFileChunk(sid, new Uint8Array(buf));
          });
        }
      };

      recorder.onstop = async () => {
        cleanupStreams();
        const sid = sessionIdRef.current;
        sessionIdRef.current = null;

        if (discardOnStopRef.current || !sid) {
          setIsRecording(false);
          setIsPaused(false);
          setIsProcessing(false);
          setDrawingActive(false);
          return;
        }

        setIsProcessing(true);
        try {
          await writeQueueRef.current;
          const record = await window.videoCap.finalizeRecordingFile({
            sessionId: sid,
            durationSec: elapsedRef.current,
            resolution: crop ? `${crop.width}x${crop.height}` : preset.label,
            fps: preset.fps,
            crop: crop || null,
          });
          await window.videoCap.finishRecordingSession();
          onSaved(record);
        } catch (err: any) {
          setError(err?.message || 'Error al procesar y guardar el video MP4');
          await window.videoCap.finishRecordingSession();
        } finally {
          setIsRecording(false);
          setIsPaused(false);
          setIsProcessing(false);
          setDrawingActive(false);
          setMicMuted(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(1000);

      elapsedRef.current = 0;
      setElapsedSec(0);
      setIsRecording(true);
      setIsPaused(false);
      setMicMuted(false);

      timerRef.current = window.setInterval(() => {
        if (mediaRecorderRef.current?.state === 'recording') {
          elapsedRef.current += 1;
          setElapsedSec(elapsedRef.current);
        }
      }, 1000);
    } catch (err: any) {
      cleanupStreams();
      await window.videoCap.finishRecordingSession();
      setError(err?.message || 'No se pudo iniciar la grabación de pantalla');
      setIsRecording(false);
    }
  }, [cleanupStreams, onSaved]);

  const start = useCallback(async (params: StartRecordingParams) => {
    pendingParamsRef.current = params;
    setError(null);
    await window.videoCap.startRecordingSession({
      countdownSeconds: params.settings.countdownSeconds,
      showWebcam: params.settings.showWebcam,
      cameraId: params.settings.selectedCameraId,
    });
  }, []);

  const stop = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  }, []);

  const pause = useCallback(() => {
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.pause();
      setIsPaused(true);
    }
  }, []);

  const resume = useCallback(() => {
    if (mediaRecorderRef.current?.state === 'paused') {
      mediaRecorderRef.current.resume();
      setIsPaused(false);
    }
  }, []);

  const restart = useCallback(async () => {
    const params = pendingParamsRef.current;
    if (!params) return;
    discardOnStopRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    window.videoCap.clearAnnotations();
    setTimeout(() => {
      start(params);
    }, 350);
  }, [start]);

  const toggleMic = useCallback(() => {
    if (micTrackRef.current) {
      const nextMuted = !micMuted;
      micTrackRef.current.enabled = !nextMuted;
      setMicMuted(nextMuted);
    }
  }, [micMuted]);

  const toggleDraw = useCallback(async () => {
    const next = !drawingActive;
    setDrawingActive(next);
    await window.videoCap.toggleAnnotations(next);
  }, [drawingActive]);

  // Listen to countdown completion from main process
  useEffect(() => {
    const unsubCountdown = window.videoCap.onCountdownDone(() => {
      beginActualCapture();
    });
    return unsubCountdown;
  }, [beginActualCapture]);

  // Listen to HUD actions
  useEffect(() => {
    const unsubHud = window.videoCap.onHudAction((action) => {
      if (action === 'pause') pause();
      else if (action === 'resume') resume();
      else if (action === 'stop') stop();
      else if (action === 'restart') restart();
      else if (action === 'toggle-mic') toggleMic();
      else if (action === 'toggle-draw') toggleDraw();
    });
    return unsubHud;
  }, [pause, resume, stop, restart, toggleMic, toggleDraw]);

  // Listen to Global Shortcuts
  useEffect(() => {
    const unsubShortcut = window.videoCap.onGlobalShortcut((shortcut) => {
      if (shortcut === 'toggle-record') {
        if (isRecording) stop();
      } else if (shortcut === 'toggle-pause') {
        if (isRecording) {
          if (isPaused) resume();
          else pause();
        }
      } else if (shortcut === 'toggle-draw') {
        if (isRecording) toggleDraw();
      }
    });
    return unsubShortcut;
  }, [isRecording, isPaused, stop, pause, resume, toggleDraw]);

  return {
    isRecording,
    isPaused,
    isProcessing,
    elapsedSec,
    micMuted,
    drawingActive,
    error,
    setError,
    start,
    stop,
    pause,
    resume,
    restart,
    toggleMic,
    toggleDraw,
  };
}
