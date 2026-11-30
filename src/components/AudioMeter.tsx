import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Volume2, VolumeX } from 'lucide-react';

interface AudioMeterProps {
  captureMic: boolean;
  captureSystemAudio: boolean;
  selectedMicId: string;
  onToggleMic: (v: boolean) => void;
  onToggleSystemAudio: (v: boolean) => void;
  onSelectMic: (id: string) => void;
}

export const AudioMeter: React.FC<AudioMeterProps> = ({
  captureMic,
  captureSystemAudio,
  selectedMicId,
  onToggleMic,
  onToggleSystemAudio,
  onSelectMic,
}) => {
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [level, setLevel] = useState(0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => {
        setMics(devices.filter((d) => d.kind === 'audioinput'));
      })
      .catch(() => {});
  }, []);

  // Real-time VU Meter for the selected microphone
  useEffect(() => {
    if (!captureMic) {
      setLevel(0);
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;

    const startMeter = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio:
            selectedMicId && selectedMicId !== 'default'
              ? { deviceId: { exact: selectedMicId } }
              : true,
          video: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        ctx = new AudioContext();
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);

        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          if (cancelled) return;
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          const avg = sum / data.length;
          setLevel(Math.min(100, Math.round((avg / 90) * 100)));
          rafRef.current = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        setLevel(0);
      }
    };

    startMeter();

    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (stream) stream.getTracks().forEach((t) => t.stop());
      if (ctx) ctx.close().catch(() => {});
    };
  }, [captureMic, selectedMicId]);

  return (
    <div className="grid grid-cols-2 gap-3">
      {/* Microphone Card */}
      <div className="p-3.5 rounded-xl bg-slate-900/75 border border-slate-800/80 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              onClick={() => onToggleMic(!captureMic)}
              className={`p-2 rounded-lg transition cursor-pointer ${
                captureMic
                  ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                  : 'bg-slate-800 text-slate-500 border border-slate-700'
              }`}
            >
              {captureMic ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            </button>
            <div>
              <div className="text-xs font-semibold text-slate-100">Micrófono</div>
              <div className="text-[11px] text-slate-400">
                {captureMic ? 'Activo (narración)' : 'Silenciado'}
              </div>
            </div>
          </div>

          <button
            onClick={() => onToggleMic(!captureMic)}
            className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer ${
              captureMic ? 'bg-rose-500' : 'bg-slate-700'
            }`}
          >
            <div
              className={`w-4 h-4 rounded-full bg-white transition-transform ${
                captureMic ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <select
          value={selectedMicId}
          onChange={(e) => onSelectMic(e.target.value)}
          disabled={!captureMic}
          className="w-full text-xs bg-slate-950/90 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-rose-500 disabled:opacity-40"
        >
          <option value="default">Micrófono predeterminado del sistema</option>
          {mics.map((m) => (
            <option key={m.deviceId} value={m.deviceId}>
              {m.label || `Micrófono ${m.deviceId.slice(0, 6)}`}
            </option>
          ))}
        </select>

        {/* Live VU Meter */}
        <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500 transition-all duration-75"
            style={{ width: `${captureMic ? Math.max(4, level) : 0}%` }}
          />
        </div>
      </div>

      {/* System Audio Card */}
      <div className="p-3.5 rounded-xl bg-slate-900/75 border border-slate-800/80 flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              onClick={() => onToggleSystemAudio(!captureSystemAudio)}
              className={`p-2 rounded-lg transition cursor-pointer ${
                captureSystemAudio
                  ? 'bg-indigo-500/15 text-indigo-400 border border-indigo-500/30'
                  : 'bg-slate-800 text-slate-500 border border-slate-700'
              }`}
            >
              {captureSystemAudio ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
            </button>
            <div>
              <div className="text-xs font-semibold text-slate-100">Audio del sistema</div>
              <div className="text-[11px] text-slate-400">
                {captureSystemAudio ? 'Capturando sonidos de PC' : 'Desactivado'}
              </div>
            </div>
          </div>

          <button
            onClick={() => onToggleSystemAudio(!captureSystemAudio)}
            className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer ${
              captureSystemAudio ? 'bg-indigo-500' : 'bg-slate-700'
            }`}
          >
            <div
              className={`w-4 h-4 rounded-full bg-white transition-transform ${
                captureSystemAudio ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <p className="text-[11px] text-slate-400 leading-relaxed mt-2">
          Graba el sonido de tus aplicaciones, navegador o notificaciones junto a tu voz en el mismo
          MP4.
        </p>
      </div>
    </div>
  );
};
