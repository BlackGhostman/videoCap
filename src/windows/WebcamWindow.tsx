import React, { useEffect, useRef, useState } from 'react';
import { CameraOff } from 'lucide-react';

export const WebcamWindow: React.FC = () => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.split('?')[1] || '');
    const cameraId = params.get('cameraId');
    let stream: MediaStream | null = null;

    navigator.mediaDevices
      .getUserMedia({
        video: cameraId ? { deviceId: { exact: cameraId }, width: 480, height: 480 } : { width: 480, height: 480 },
        audio: false,
      })
      .then((s) => {
        stream = s;
        if (videoRef.current) {
          videoRef.current.srcObject = s;
        }
      })
      .catch(() => setError(true));

    return () => {
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="h-screen w-screen p-2 flex items-center justify-center bg-transparent">
      <div className="w-full h-full rounded-full overflow-hidden border-[3px] border-white/85 shadow-2xl bg-slate-950 relative app-drag">
        {error ? (
          <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 text-xs gap-1">
            <CameraOff className="w-6 h-6" />
            <span>Sin cámara</span>
          </div>
        ) : (
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className="w-full h-full object-cover scale-x-[-1]"
          />
        )}
      </div>
    </div>
  );
};
