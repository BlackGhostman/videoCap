import React from 'react';
import { Folder, Keyboard, Sliders, Timer } from 'lucide-react';
import { AppSettings } from '../types';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdate: (partial: Partial<AppSettings>) => void;
  onChooseDir: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdate,
  onChooseDir,
}) => {
  return (
    <div className="space-y-4 max-h-[480px] overflow-y-auto pr-1">
      {/* Output Directory */}
      <div className="p-4 rounded-2xl bg-slate-900/75 border border-slate-800/80 space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-white">
          <Folder className="w-4 h-4 text-rose-400" />
          Carpeta de guardado (MP4)
        </div>
        <div className="flex items-center gap-2">
          <input
            readOnly
            value={settings.outputDir}
            className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-300"
          />
          <button
            onClick={onChooseDir}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white transition cursor-pointer"
          >
            Cambiar carpeta
          </button>
        </div>
      </div>

      {/* Video Quality & Countdown */}
      <div className="grid grid-cols-2 gap-4">
        <div className="p-4 rounded-2xl bg-slate-900/75 border border-slate-800/80 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Sliders className="w-4 h-4 text-indigo-400" />
            Calidad de video
          </div>
          <div className="space-y-2">
            {[
              { id: '720p30', label: 'Estándar — 720p · 30 FPS (Ligero)' },
              { id: '1080p30', label: 'Alta — 1080p · 30 FPS (Recomendado)' },
              { id: '1080p60', label: 'Fluida — 1080p · 60 FPS (Ultra suave)' },
            ].map((opt) => (
              <button
                key={opt.id}
                onClick={() => onUpdate({ quality: opt.id as AppSettings['quality'] })}
                className={`w-full text-left px-3 py-2 rounded-xl text-xs border transition cursor-pointer ${
                  settings.quality === opt.id
                    ? 'bg-indigo-500/15 border-indigo-500/50 text-white font-medium'
                    : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/75 border border-slate-800/80 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Timer className="w-4 h-4 text-emerald-400" />
            Cuenta regresiva antes de grabar
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[0, 3, 5].map((sec) => (
              <button
                key={sec}
                onClick={() => onUpdate({ countdownSeconds: sec })}
                className={`py-2.5 rounded-xl text-xs border transition cursor-pointer ${
                  settings.countdownSeconds === sec
                    ? 'bg-emerald-500/15 border-emerald-500/50 text-white font-semibold'
                    : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {sec === 0 ? 'Sin espera' : `${sec} seg`}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed pt-1">
            La cuenta regresiva aparece flotando en pantalla y es invisible en el video final.
          </p>
        </div>
      </div>

      {/* Global Shortcuts Reference */}
      <div className="p-4 rounded-2xl bg-slate-900/75 border border-slate-800/80 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-white">
          <Keyboard className="w-4 h-4 text-amber-400" />
          Atajos de teclado globales
        </div>
        <div className="grid grid-cols-3 gap-3">
          {[
            { keys: 'Ctrl + Shift + R', desc: 'Detener grabación' },
            { keys: 'Ctrl + Shift + P', desc: 'Pausar / Reanudar' },
            { keys: 'Ctrl + Shift + D', desc: 'Activar / Desactivar dibujo' },
          ].map((item) => (
            <div
              key={item.keys}
              className="p-3 rounded-xl bg-slate-950/80 border border-slate-800/80 space-y-1"
            >
              <div className="text-xs font-mono font-semibold text-amber-300">{item.keys}</div>
              <div className="text-[11px] text-slate-400">{item.desc}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
