import React from 'react';
import { Monitor, AppWindow, Crop, RefreshCw, CheckCircle2 } from 'lucide-react';
import { CropRegion, DesktopSourceItem } from '../types';

interface SourcePickerProps {
  sources: DesktopSourceItem[];
  selectedSourceId: string;
  captureMode: 'screen' | 'window' | 'region';
  customRegion: CropRegion | null;
  loading: boolean;
  onSelectMode: (mode: 'screen' | 'window' | 'region') => void;
  onSelectSource: (id: string) => void;
  onPickRegion: () => void;
  onRefresh: () => void;
}

export const SourcePicker: React.FC<SourcePickerProps> = ({
  sources,
  selectedSourceId,
  captureMode,
  customRegion,
  loading,
  onSelectMode,
  onSelectSource,
  onPickRegion,
  onRefresh,
}) => {
  const filteredSources =
    captureMode === 'window'
      ? sources.filter((s) => s.type === 'window')
      : sources.filter((s) => s.type === 'screen');

  return (
    <div className="space-y-4">
      {/* Capture Mode Segmented Tabs */}
      <div className="flex items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-slate-900/90 p-1 border border-slate-800/80">
          <button
            onClick={() => onSelectMode('screen')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-all cursor-pointer ${
              captureMode === 'screen'
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Monitor className="w-4 h-4 text-rose-400" />
            Pantalla completa
          </button>
          <button
            onClick={() => onSelectMode('window')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-all cursor-pointer ${
              captureMode === 'window'
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <AppWindow className="w-4 h-4 text-indigo-400" />
            Ventana
          </button>
          <button
            onClick={() => {
              onSelectMode('region');
              onPickRegion();
            }}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-all cursor-pointer ${
              captureMode === 'region'
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Crop className="w-4 h-4 text-emerald-400" />
            Área personalizada
          </button>
        </div>

        <button
          onClick={onRefresh}
          disabled={loading}
          title="Actualizar pantallas y ventanas"
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs text-slate-400 hover:text-white bg-slate-900/70 hover:bg-slate-800/80 border border-slate-800/80 transition cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Actualizar
        </button>
      </div>

      {/* Custom Region Info Banner */}
      {captureMode === 'region' && (
        <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
          <div className="text-xs text-emerald-200">
            {customRegion ? (
              <span>
                Área seleccionada: <strong>{customRegion.width} × {customRegion.height} px</strong>{' '}
                (posición X:{customRegion.x}, Y:{customRegion.y})
              </span>
            ) : (
              <span>Selecciona un área rectangular de tu pantalla para grabar.</span>
            )}
          </div>
          <button
            onClick={onPickRegion}
            className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 text-xs font-medium transition cursor-pointer"
          >
            {customRegion ? 'Redefinir área' : 'Seleccionar área'}
          </button>
        </div>
      )}

      {/* Source Thumbnails Grid */}
      <div className="grid grid-cols-3 gap-3 max-h-[235px] overflow-y-auto pr-1">
        {filteredSources.map((src) => {
          const isSelected = src.id === selectedSourceId;
          return (
            <button
              key={src.id}
              onClick={() => onSelectSource(src.id)}
              className={`group relative rounded-xl overflow-hidden border text-left transition-all cursor-pointer ${
                isSelected
                  ? 'border-rose-500 ring-2 ring-rose-500/30 bg-slate-800/80'
                  : 'border-slate-800/90 hover:border-slate-600 bg-slate-900/60'
              }`}
            >
              <div className="aspect-video w-full bg-slate-950 overflow-hidden relative">
                <img
                  src={src.thumbnail}
                  alt={src.name}
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                />
                {isSelected && (
                  <div className="absolute top-2 right-2 bg-rose-500 text-white rounded-full p-0.5 shadow-lg">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  </div>
                )}
              </div>
              <div className="px-2.5 py-2 flex items-center gap-1.5">
                {src.type === 'screen' ? (
                  <Monitor className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                ) : (
                  <AppWindow className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
                <span className="text-xs text-slate-200 truncate font-medium">{src.name}</span>
              </div>
            </button>
          );
        })}

        {filteredSources.length === 0 && !loading && (
          <div className="col-span-3 py-10 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
            No se encontraron fuentes disponibles. Pulsa Actualizar.
          </div>
        )}
      </div>
    </div>
  );
};
