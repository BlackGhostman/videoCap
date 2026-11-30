import React, { useEffect, useRef, useState } from 'react';
import { Pencil, MoveUpRight, Square, Highlighter, Trash2, X } from 'lucide-react';
import { AnnotationTool } from '../types';

interface Shape {
  mode: AnnotationTool['mode'];
  color: string;
  size: number;
  points: { x: number; y: number }[];
}

const COLORS = ['#FF4D4F', '#FACC15', '#34D399', '#38BDF8', '#FFFFFF'];

export const AnnotationWindow: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [active, setActive] = useState(false);
  const [tool, setTool] = useState<AnnotationTool>({
    mode: 'pen',
    color: '#FF4D4F',
    size: 4,
  });

  const shapesRef = useRef<Shape[]>([]);
  const drawingRef = useRef(false);
  const currentShapeRef = useRef<Shape | null>(null);

  const redraw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const drawShape = (s: Shape) => {
      if (s.points.length < 2) return;
      ctx.save();
      ctx.strokeStyle = s.color;
      ctx.fillStyle = s.color;
      ctx.lineWidth = s.mode === 'highlighter' ? s.size * 4 : s.size;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (s.mode === 'highlighter') ctx.globalAlpha = 0.35;

      if (s.mode === 'pen' || s.mode === 'highlighter') {
        ctx.beginPath();
        ctx.moveTo(s.points[0].x, s.points[0].y);
        for (let i = 1; i < s.points.length; i++) {
          ctx.lineTo(s.points[i].x, s.points[i].y);
        }
        ctx.stroke();
      } else if (s.mode === 'rect') {
        const start = s.points[0];
        const end = s.points[s.points.length - 1];
        ctx.strokeRect(start.x, start.y, end.x - start.x, end.y - start.y);
      } else if (s.mode === 'arrow') {
        const start = s.points[0];
        const end = s.points[s.points.length - 1];
        const headLen = 16;
        const angle = Math.atan2(end.y - start.y, end.x - start.x);
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(end.x, end.y);
        ctx.lineTo(
          end.x - headLen * Math.cos(angle - Math.PI / 6),
          end.y - headLen * Math.sin(angle - Math.PI / 6)
        );
        ctx.lineTo(
          end.x - headLen * Math.cos(angle + Math.PI / 6),
          end.y - headLen * Math.sin(angle + Math.PI / 6)
        );
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    };

    shapesRef.current.forEach(drawShape);
    if (currentShapeRef.current) drawShape(currentShapeRef.current);
  };

  useEffect(() => {
    const resize = () => {
      if (!canvasRef.current) return;
      canvasRef.current.width = window.innerWidth;
      canvasRef.current.height = window.innerHeight;
      redraw();
    };
    resize();
    window.addEventListener('resize', resize);

    const unsubActive = window.videoCap.onAnnotationActive((a) => setActive(a));
    const unsubTool = window.videoCap.onAnnotationTool((t) => setTool(t));
    const unsubClear = window.videoCap.onAnnotationClear(() => {
      shapesRef.current = [];
      currentShapeRef.current = null;
      redraw();
    });

    return () => {
      window.removeEventListener('resize', resize);
      unsubActive();
      unsubTool();
      unsubClear();
    };
  }, []);

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!active) return;
    drawingRef.current = true;
    currentShapeRef.current = {
      mode: tool.mode,
      color: tool.color,
      size: tool.size,
      points: [{ x: e.clientX, y: e.clientY }],
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !currentShapeRef.current) return;
    const pt = { x: e.clientX, y: e.clientY };
    if (tool.mode === 'pen' || tool.mode === 'highlighter') {
      currentShapeRef.current.points.push(pt);
    } else {
      currentShapeRef.current.points = [currentShapeRef.current.points[0], pt];
    }
    redraw();
  };

  const handleMouseUp = () => {
    if (!drawingRef.current || !currentShapeRef.current) return;
    drawingRef.current = false;
    shapesRef.current.push(currentShapeRef.current);
    currentShapeRef.current = null;
    redraw();
  };

  return (
    <div className="h-screen w-screen relative bg-transparent overflow-hidden">
      <canvas
        ref={canvasRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        className={`w-full h-full block ${active ? 'cursor-crosshair' : 'pointer-events-none'}`}
      />

      {/* Floating Annotation Toolbar (visible only when drawing mode is active) */}
      {active && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3 py-2 rounded-2xl bg-[#11151F]/95 border border-slate-700/80 shadow-2xl">
          {[
            { mode: 'pen', icon: Pencil, title: 'Lápiz' },
            { mode: 'arrow', icon: MoveUpRight, title: 'Flecha' },
            { mode: 'rect', icon: Square, title: 'Rectángulo' },
            { mode: 'highlighter', icon: Highlighter, title: 'Resaltador' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.mode}
                onClick={() => setTool((t) => ({ ...t, mode: item.mode as AnnotationTool['mode'] }))}
                title={item.title}
                className={`p-2 rounded-xl transition cursor-pointer ${
                  tool.mode === item.mode
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}

          <div className="w-px h-5 bg-slate-700 mx-1" />

          {/* Color swatches */}
          <div className="flex items-center gap-1.5">
            {COLORS.map((c) => (
              <button
                key={c}
                onClick={() => setTool((t) => ({ ...t, color: c }))}
                style={{ backgroundColor: c }}
                className={`w-5 h-5 rounded-full transition cursor-pointer ${
                  tool.color === c ? 'ring-2 ring-white scale-110' : 'opacity-80 hover:opacity-100'
                }`}
              />
            ))}
          </div>

          <div className="w-px h-5 bg-slate-700 mx-1" />

          <button
            onClick={() => {
              shapesRef.current = [];
              currentShapeRef.current = null;
              redraw();
            }}
            title="Limpiar pizarra"
            className="p-2 rounded-xl text-slate-300 hover:text-rose-400 hover:bg-slate-800 transition cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>

          <button
            onClick={() => window.videoCap.sendHudAction('toggle-draw')}
            title="Salir del modo dibujo (Ctrl+Shift+D)"
            className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
