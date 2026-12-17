import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  const submittedRef = useRef(false);

  const submit = useCallback((value: CropRegion | null) => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    window.videoCap.submitRegionSelection(value);
  }, []);

  const region: CropRegion | null =
    start && current
      ? {
          x: Math.round(Math.min(start.x, current.x)),
          y: Math.round(Math.min(start.y, current.y)),
          width: Math.round(Math.abs(current.x - start.x)),
          height: Math.round(Math.abs(current.y - start.y)),
          displayId,
          scaleFactor,
          displayWidth: window.innerWidth,
          displayHeight: window.innerHeight,
        }
      : null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        submit(null);
      } else if (e.key === 'Enter' && region && region.width > 20 && region.height > 20) {
        submit(region);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [region, submit]);

  // Track mousemove/mouseup on window so releasing outside or at screen edge never leaves dragging stuck
  useEffect(() => {
    if (!dragging) return;

    const clampX = (x: number) => Math.max(0, Math.min(window.innerWidth, x));
    const clampY = (y: number) => Math.max(0, Math.min(window.innerHeight, y));

    const onMove = (e: MouseEvent) => {
      setCurrent({ x: clampX(e.clientX), y: clampY(e.clientY) });
    };
    const onUp = (e: MouseEvent) => {
      setCurrent({ x: clampX(e.clientX), y: clampY(e.clientY) });
      setDragging(false);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('blur', onUp as EventListener);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('blur', onUp as EventListener);
    };
  }, [dragging]);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    setStart({ x: e.clientX, y: e.clientY });
    setCurrent({ x: e.clientX, y: e.clientY });
    setDragging(true);
  };

  const hasValidBox = region !== null && region.width > 4 && region.height > 4;
  const canConfirm = !dragging && region !== null && region.width > 20 && region.height > 20;

  // Smart toolbar placement so Confirm/Cancel buttons are never clipped off-screen
  const toolbarWidth = 240;
  const toolbarHeight = 42;
  let toolbarTop = 0;
  let toolbarLeft = 0;
  if (region) {
    const spaceBelow = window.innerHeight - (region.y + region.height);
    const spaceAbove = region.y;
    if (spaceBelow >= toolbarHeight + 14) {
      toolbarTop = region.y + region.height + 10;
    } else if (spaceAbove >= toolbarHeight + 14) {
      toolbarTop = region.y - toolbarHeight - 10;
    } else {
      toolbarTop = Math.max(12, region.y + region.height - toolbarHeight - 10);
    }
    toolbarLeft = Math.max(
      12,
      Math.min(window.innerWidth - toolbarWidth - 12, region.x + region.width - toolbarWidth)
    );
  }

  const badgeInside = region ? region.y < 34 : false;

  return (
    <div
      onMouseDown={handleMouseDown}
      className="h-screen w-screen cursor-crosshair relative select-none overflow-hidden"
    >
      {/* Lightweight 4-panel dimmed backdrop (avoids massive CSS box-shadow compositor stall on Windows) */}
      {hasValidBox && region ? (
        <>
          <div
            className="fixed left-0 top-0 right-0 bg-black/45 pointer-events-none"
            style={{ height: region.y }}
          />
          <div
            className="fixed left-0 right-0 bottom-0 bg-black/45 pointer-events-none"
            style={{ top: region.y + region.height }}
          />
          <div
            className="fixed left-0 bg-black/45 pointer-events-none"
            style={{ top: region.y, width: region.x, height: region.height }}
          />
          <div
            className="fixed right-0 bg-black/45 pointer-events-none"
            style={{
              top: region.y,
              left: region.x + region.width,
              height: region.height,
            }}
          />
        </>
      ) : (
        <div className="fixed inset-0 bg-black/45 pointer-events-none" />
      )}

      {/* Top Instruction Banner */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="fixed top-5 left-1/2 -translate-x-1/2 px-4 py-2 rounded-2xl bg-[#11151F]/95 border border-slate-700 text-xs text-slate-200 shadow-2xl whitespace-nowrap flex items-center gap-3 z-20"
      >
        <span>
          <span className="text-emerald-400 font-semibold mr-2">Pantalla {displayIndex}</span>
          Arrastra el cursor para seleccionar el área ·{' '}
          <span className="font-mono text-rose-400">ESC</span> cancelar
        </span>
        <button
          onClick={() => submit(null)}
          className="px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[11px] cursor-pointer"
        >
          Cancelar
        </button>
      </div>

      {/* Selected Rectangle */}
      {hasValidBox && region && (
        <div
          style={{
            left: region.x,
            top: region.y,
            width: region.width,
            height: region.height,
          }}
          className="fixed border-2 border-emerald-400 bg-emerald-400/5 pointer-events-none z-10"
        >
          {/* Size Badge */}
          <div
            className={`absolute ${
              badgeInside ? 'top-2 left-2' : '-top-7 left-0'
            } px-2 py-0.5 rounded bg-emerald-500 text-slate-950 font-mono text-[11px] font-bold whitespace-nowrap`}
          >
            {region.width} × {region.height} px
          </div>
        </div>
      )}

      {/* Confirm / Cancel Floating Toolbar (always clamped inside viewport) */}
      {canConfirm && region && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{ top: toolbarTop, left: toolbarLeft }}
          className="fixed flex items-center gap-2 z-30"
        >
          <button
            onClick={() => submit(null)}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900/95 border border-slate-700 text-xs text-slate-200 hover:bg-slate-800 shadow-lg cursor-pointer"
          >
            <X className="w-3.5 h-3.5" /> Cancelar
          </button>
          <button
            onClick={() => submit(region)}
            className="flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs shadow-lg cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" /> Confirmar área
          </button>
        </div>
      )}
    </div>
  );
};
