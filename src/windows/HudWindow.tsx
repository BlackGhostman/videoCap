import React, { useEffect, useState } from 'react';
import {
  Pause,
  Play,
  Square,
  RotateCcw,
  Mic,
  MicOff,
  PenTool,
  Trash2,
  GripVertical,
  Loader2,
} from 'lucide-react';
import { formatDuration, HudState } from '../types';

export const HudWindow: React.FC = () => {
  const [state, setState] = useState<HudState>({
    isRecording: true,
    isPaused: false,
    elapsedSec: 0,
    micMuted: false,
    drawingActive: false,
    isProcessing: false,
  });

  useEffect(() => {
    return window.videoCap.onHudState((next) => setState(next));
  }, []);

  return (
    <div className="h-screen w-screen flex items-center justify-center p-1 bg-transparent">
      <div className="flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-[#11151F]/95 border border-slate-700/80 shadow-2xl backdrop-blur-md">
        {/* Drag Handle */}
        <div className="app-drag text-slate-500 hover:text-slate-300 cursor-grab pr-1">
          <GripVertical className="w-4 h-4" />
        </div>

        {/* Recording Indicator & Timer */}
        <div className="flex items-center gap-2 pr-2 border-r border-slate-700/80">
          {state.isProcessing ? (
            <Loader2 className="w-3.5 h-3.5 text-amber-400 animate-spin" />
          ) : (
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                state.isPaused ? 'bg-amber-400' : 'bg-rose-500 animate-pulse'
              }`}
            />
          )}
          <span className="font-mono text-sm font-semibold text-white min-w-[50px]">
            {state.isProcessing ? 'MP4...' : formatDuration(state.elapsedSec)}
          </span>
        </div>

        {/* Controls */}
        <div className="flex items-center gap-1.5 app-no-drag">
          {/* Pause / Resume */}
          <button
            onClick={() => window.videoCap.sendHudAction(state.isPaused ? 'resume' : 'pause')}
            disabled={state.isProcessing}
            title={state.isPaused ? 'Reanudar (Ctrl+Shift+P)' : 'Pausar (Ctrl+Shift+P)'}
            className="p-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-100 transition cursor-pointer disabled:opacity-40"
          >
            {state.isPaused ? <Play className="w-4 h-4 fill-white" /> : <Pause className="w-4 h-4" />}
          </button>

          {/* Stop */}
          <button
            onClick={() => window.videoCap.sendHudAction('stop')}
            disabled={state.isProcessing}
            title="Detener y guardar MP4 (Ctrl+Shift+R)"
            className="p-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white shadow-md shadow-rose-500/30 transition cursor-pointer disabled:opacity-40"
          >
            <Square className="w-4 h-4 fill-white" />
          </button>

          {/* Restart */}
          <button
            onClick={() => window.videoCap.sendHudAction('restart')}
            disabled={state.isProcessing}
            title="Reiniciar grabación"
            className="p-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer disabled:opacity-40"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <div className="w-px h-5 bg-slate-700/80 mx-0.5" />

          {/* Mic Mute */}
          <button
            onClick={() => window.videoCap.sendHudAction('toggle-mic')}
            disabled={state.isProcessing}
            title={state.micMuted ? 'Activar micrófono' : 'Silenciar micrófono'}
            className={`p-2 rounded-xl transition cursor-pointer disabled:opacity-40 ${
              state.micMuted
                ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200'
            }`}
          >
            {state.micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          {/* Drawing Annotations Toggle */}
          <button
            onClick={() => window.videoCap.sendHudAction('toggle-draw')}
            disabled={state.isProcessing}
            title="Anotaciones en pantalla (Ctrl+Shift+D)"
            className={`p-2 rounded-xl transition cursor-pointer disabled:opacity-40 ${
              state.drawingActive
                ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/30'
                : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200'
            }`}
          >
            <PenTool className="w-4 h-4" />
          </button>

          {/* Clear Drawings */}
          {state.drawingActive && (
            <button
              onClick={() => window.videoCap.clearAnnotations()}
              title="Limpiar dibujos"
              className="p-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-300 hover:text-rose-400 transition cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
