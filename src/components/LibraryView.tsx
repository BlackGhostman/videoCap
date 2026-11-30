import React, { useEffect, useRef, useState } from 'react';
import {
  FolderOpen,
  Trash2,
  Scissors,
  Play,
  Pencil,
  Check,
  Film,
  ExternalLink,
  Loader2,
} from 'lucide-react';
import { formatBytes, formatDuration, RecordingRecord } from '../types';

interface LibraryViewProps {
  recordings: RecordingRecord[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onRefresh: () => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  recordings,
  selectedId,
  onSelect,
  onRefresh,
}) => {
  const active = recordings.find((r) => r.id === selectedId) || recordings[0] || null;
  const [videoUrl, setVideoUrl] = useState<string>('');
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');

  // Trim state
  const [trimMode, setTrimMode] = useState(false);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isTrimming, setIsTrimming] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    setTrimMode(false);
    setEditingTitle(false);
    if (!active) {
      setVideoUrl('');
      return;
    }
    setTitleDraft(active.title);
    window.videoCap.getVideoUrl(active.filePath).then(setVideoUrl);
  }, [active?.id, active?.filePath]);

  const handleLoadedMetadata = () => {
    const dur = videoRef.current?.duration || active?.durationSec || 0;
    setDuration(dur);
    setTrimStart(0);
    setTrimEnd(dur);
  };

  const handleSaveTitle = async () => {
    if (!active) return;
    await window.videoCap.renameRecording(active.id, titleDraft);
    setEditingTitle(false);
    onRefresh();
  };

  const handleDelete = async (id: string) => {
    await window.videoCap.deleteRecording(id);
    onRefresh();
  };

  const handleApplyTrim = async () => {
    if (!active || trimEnd <= trimStart + 0.5) return;
    setIsTrimming(true);
    try {
      const created = await window.videoCap.trimRecording(active.id, trimStart, trimEnd);
      setTrimMode(false);
      onRefresh();
      onSelect(created.id);
    } catch (err) {
      console.error(err);
    } finally {
      setIsTrimming(false);
    }
  };

  if (recordings.length === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center py-16 px-6">
        <div className="w-14 h-14 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center mb-4">
          <Film className="w-7 h-7 text-slate-500" />
        </div>
        <h3 className="text-base font-semibold text-slate-200">Aún no tienes grabaciones</h3>
        <p className="text-xs text-slate-400 mt-1.5 max-w-xs">
          Graba tu primer tutorial desde la pestaña <strong>Grabar</strong>. Tus videos MP4 aparecerán
          aquí listos para reproducir y recortar.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-12 gap-4 h-[480px]">
      {/* Left: List of recordings */}
      <div className="col-span-4 space-y-2 overflow-y-auto pr-1">
        {recordings.map((rec) => {
          const isSelected = active?.id === rec.id;
          return (
            <button
              key={rec.id}
              onClick={() => onSelect(rec.id)}
              className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer ${
                isSelected
                  ? 'bg-slate-800/90 border-rose-500/60 shadow-sm'
                  : 'bg-slate-900/60 border-slate-800/80 hover:border-slate-700'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-semibold text-slate-100 truncate">{rec.title}</span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-950 text-slate-300 shrink-0">
                  {formatDuration(rec.durationSec)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-400 mt-1.5">
                <span>{new Date(rec.createdAt).toLocaleDateString()}</span>
                <span>{formatBytes(rec.sizeBytes)}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Right: Video Player & Quick Trim Editor */}
      {active && (
        <div className="col-span-8 flex flex-col bg-slate-900/70 border border-slate-800/80 rounded-2xl p-4">
          {/* Header with Rename & Actions */}
          <div className="flex items-center justify-between gap-2 mb-3">
            {editingTitle ? (
              <div className="flex items-center gap-2 flex-1">
                <input
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSaveTitle()}
                  className="flex-1 bg-slate-950 border border-rose-500/60 rounded-lg px-2.5 py-1 text-xs text-white focus:outline-none"
                  autoFocus
                />
                <button
                  onClick={handleSaveTitle}
                  className="p-1.5 rounded-lg bg-rose-500 text-white hover:bg-rose-600 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 min-w-0">
                <h3 className="text-sm font-semibold text-white truncate">{active.title}</h3>
                <button
                  onClick={() => setEditingTitle(true)}
                  className="p-1 text-slate-400 hover:text-white transition cursor-pointer"
                  title="Renombrar"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => setTrimMode(!trimMode)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                  trimMode
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'bg-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                <Scissors className="w-3.5 h-3.5" />
                Recortar
              </button>
              <button
                onClick={() => window.videoCap.openRecordingFolder(active.filePath)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white transition cursor-pointer"
                title="Mostrar en carpeta"
              >
                <FolderOpen className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => window.videoCap.openRecordingFile(active.filePath)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white transition cursor-pointer"
                title="Abrir en reproductor externo"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => handleDelete(active.id)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-rose-400 transition cursor-pointer"
                title="Eliminar grabación"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Video Preview */}
          <div className="flex-1 bg-black rounded-xl overflow-hidden flex items-center justify-center relative">
            {videoUrl ? (
              <video
                ref={videoRef}
                src={videoUrl}
                controls
                onLoadedMetadata={handleLoadedMetadata}
                className="w-full h-full object-contain"
              />
            ) : (
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Play className="w-4 h-4" /> Cargando video...
              </div>
            )}
          </div>

          {/* Trim Controls */}
          {trimMode && duration > 0 && (
            <div className="mt-3 p-3 rounded-xl bg-slate-950/90 border border-amber-500/30 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-amber-300 font-medium">
                  Recorte rápido (Trim): {formatDuration(trimStart)} — {formatDuration(trimEnd)}
                </span>
                <span className="text-slate-400">
                  Duración final: {formatDuration(Math.max(0, trimEnd - trimStart))}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">Inicio ({trimStart.toFixed(1)}s)</span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, trimEnd - 0.5)}
                    step={0.1}
                    value={trimStart}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setTrimStart(val);
                      if (videoRef.current) videoRef.current.currentTime = val;
                    }}
                    className="w-full accent-amber-400"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">Fin ({trimEnd.toFixed(1)}s)</span>
                  <input
                    type="range"
                    min={Math.min(duration, trimStart + 0.5)}
                    max={duration}
                    step={0.1}
                    value={trimEnd}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setTrimEnd(val);
                      if (videoRef.current) videoRef.current.currentTime = val;
                    }}
                    className="w-full accent-amber-400"
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setTrimMode(false)}
                  className="px-3 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleApplyTrim}
                  disabled={isTrimming}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs transition cursor-pointer disabled:opacity-50"
                >
                  {isTrimming ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Exportando recorte...
                    </>
                  ) : (
                    <>
                      <Scissors className="w-3.5 h-3.5" /> Guardar video recortado
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Metadata Footer */}
          <div className="flex items-center justify-between text-[11px] text-slate-400 mt-2.5 pt-2 border-t border-slate-800/80">
            <span>Resolución: {active.resolution}</span>
            <span>Tamaño: {formatBytes(active.sizeBytes)}</span>
            <span className="truncate max-w-[260px]" title={active.filePath}>
              {active.filePath}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
