import React, { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { CropRegion } from '../types';

export const RegionSelectorWindow: React.FC = () => {
  const params = new URLSearchParams(window.location.hash.split('?')[1] || '');
  const displayId = params.get('displayId') || '';
  const scaleFactor = parseFloat(params.get('scaleFactor') || '1') || 1;
  const displayIndex = params.get('index') || '1';

  const [start, setStart] = useState<{ x: number; y: number } | null>(null);
  const [current, setCurrent] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const region: CropRegion | null =
    start && current
      ? {
          x: Math.min(start.x, current.x),
          y: Math.min(start.y, current.y),
          width: Math.abs(current.x - start.x),
          height: Math.abs(current.y - start.y),
          displayId,
          scaleFactor,
          displayWidth: window.innerWidth,
          displayHeight: window.innerHeight,
        }
      : null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        window.videoCap.submitRegionSelection(null);
      } else if (e.key === 'Enter' && region && region.width > 20 && region.height > 20) {
        window.videoCap.submitRegionSelection(region);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [region]);

  const handleMouseDown = (e: React.MouseEvent) => {
    setStart({ x: e.clientX, y: e.clientY });
    setCurrent({ x: e.clientX, y: e.clientY });
    setDragging(true);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!dragging) return;
    setCurrent({ x: e.clientX, y: e.clientY });
  };

  const handleMouseUp = () => {
    setDragging(false);
  };

  return (
    <div
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      className="h-screen w-screen bg-black/45 cursor-crosshair relative select-none"
    >
      {/* Top Instruction Banner */}
      <div className="fixed top-6 left-1/2 -translate-x-1/2 px-5 py-2.5 rounded-2xl bg-[#11151F]/95 border border-slate-700 text-xs text-slate-200 shadow-2xl pointer-events-none whitespace-nowrap">
        <span className="text-emerald-400 font-semibold mr-2">Pantalla {displayIndex}</span>
        Arrastra el cursor para seleccionar el área a grabar · Pulsa{' '}
        <span className="font-mono text-rose-400">ESC</span> para cancelar
      </div>

      {/* Selected Rectangle */}
      {region && region.width > 4 && region.height > 4 && (
        <div
          style={{
            left: region.x,
            top: region.y,
            width: region.width,
            height: region.height,
          }}
          className="fixed border-2 border-emerald-400 bg-emerald-400/10 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
        >
          {/* Size Badge */}
          <div className="absolute -top-7 left-0 px-2 py-0.5 rounded bg-emerald-500 text-slate-950 font-mono text-[11px] font-bold">
            {region.width} × {region.height} px
          </div>

          {/* Confirm / Cancel Buttons */}
          {!dragging && region.width > 20 && region.height > 20 && (
            <div
              onMouseDown={(e) => e.stopPropagation()}
              className="absolute -bottom-11 right-0 flex items-center gap-2"
            >
              <button
                onClick={() => window.videoCap.submitRegionSelection(null)}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" /> Cancelar
              </button>
              <button
                onClick={() => window.videoCap.submitRegionSelection(region)}
                className="flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs shadow-lg cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" /> Confirmar área
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
