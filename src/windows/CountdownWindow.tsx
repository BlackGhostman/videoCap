import React, { useEffect, useState } from 'react';

export const CountdownWindow: React.FC = () => {
  const params = new URLSearchParams(window.location.hash.split('?')[1] || '');
  const initial = Math.max(1, parseInt(params.get('seconds') || '3', 10));
  const [count, setCount] = useState(initial);

  useEffect(() => {
    if (count <= 0) {
      window.videoCap.notifyCountdownDone();
      return;
    }
    const timer = window.setTimeout(() => {
      setCount((c) => c - 1);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [count]);

  if (count <= 0) return null;

  return (
    <div className="h-screen w-screen flex items-center justify-center bg-black/25 backdrop-blur-[2px]">
      <div className="w-40 h-40 rounded-full bg-[#11151F]/90 border-4 border-rose-500 shadow-2xl shadow-rose-500/30 flex flex-col items-center justify-center animate-pulse">
        <span className="text-7xl font-black text-white leading-none">{count}</span>
        <span className="text-[11px] uppercase tracking-widest text-rose-300 mt-1 font-semibold">
          Grabando...
        </span>
      </div>
    </div>
  );
};
