import { spawn } from 'child_process';
import ffmpegStatic from 'ffmpeg-static';

function getFfmpegPath(): string {
  if (!ffmpegStatic) {
    throw new Error('FFmpeg binary not found in ffmpeg-static');
  }
  return ffmpegStatic.replace('app.asar', 'app.asar.unpacked');
}

export interface CropRegion {
  x: number;
  y: number;
  width: number;
  height: number;
  displayId?: string;
  scaleFactor?: number;
  displayWidth?: number;
  displayHeight?: number;
}

export interface ConvertOptions {
  inputPath: string;
  outputPath: string;
  crop?: CropRegion | null;
  fps?: number;
  onProgress?: (seconds: number) => void;
}

export function convertWebmToMp4(options: ConvertOptions): Promise<string> {
  return new Promise((resolve, reject) => {
    const ffmpegPath = getFfmpegPath();
    const args: string[] = ['-y', '-i', options.inputPath];

    const filters: string[] = [];
    if (options.crop && options.crop.width > 10 && options.crop.height > 10) {
      if (options.crop.displayWidth && options.crop.displayHeight) {
        // Use normalized fractions so crop is always valid regardless of recording resolution or DPI scaling
        const rx = Math.min(0.98, Math.max(0, options.crop.x / options.crop.displayWidth));
        const ry = Math.min(0.98, Math.max(0, options.crop.y / options.crop.displayHeight));
        const rw = Math.min(1 - rx, Math.max(0.02, options.crop.width / options.crop.displayWidth));
        const rh = Math.min(1 - ry, Math.max(0.02, options.crop.height / options.crop.displayHeight));
        filters.push(
          `crop=trunc(iw*${rw.toFixed(6)}/2)*2:trunc(ih*${rh.toFixed(6)}/2)*2:trunc(iw*${rx.toFixed(6)}):trunc(ih*${ry.toFixed(6)})`
        );
      } else {
        const w = Math.floor(options.crop.width / 2) * 2;
        const h = Math.floor(options.crop.height / 2) * 2;
        const x = Math.max(0, Math.round(options.crop.x));
        const y = Math.max(0, Math.round(options.crop.y));
        filters.push(`crop=${w}:${h}:${x}:${y}`);
      }
    }
    // Always ensure output dimensions are even
    filters.push('scale=trunc(iw/2)*2:trunc(ih/2)*2');

    args.push('-vf', filters.join(','));

    if (options.fps) {
      args.push('-r', String(options.fps));
    }

    args.push(
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '22',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', '192k',
      '-movflags', '+faststart',
      options.outputPath
    );

    const proc = spawn(ffmpegPath, args, { windowsHide: true });
    let stderr = '';

    proc.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString();
      stderr += text;
      if (options.onProgress) {
        const match = text.match(/time=(\d+):(\d+):(\d+\.\d+)/);
        if (match) {
          const secs = parseInt(match[1], 10) * 3600 + parseInt(match[2], 10) * 60 + parseFloat(match[3]);
          options.onProgress(secs);
        }
      }
    });

    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      if (code === 0) {
        resolve(options.outputPath);
      } else {
        reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-600)}`));
      }
    });
  });
}

export interface TrimOptions {
  inputPath: string;
  outputPath: string;
  startSeconds: number;
  endSeconds: number;
}

export function trimVideo(options: TrimOptions): Promise<string> {
  return new Promise((resolve, reject) => {
    const ffmpegPath = getFfmpegPath();
    const duration = Math.max(0.5, options.endSeconds - options.startSeconds);

    const args: string[] = [
      '-y',
      '-ss', options.startSeconds.toFixed(2),
      '-i', options.inputPath,
      '-t', duration.toFixed(2),
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '21',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', '192k',
      '-movflags', '+faststart',
      options.outputPath,
    ];

    const proc = spawn(ffmpegPath, args, { windowsHide: true });
    let stderr = '';

    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      if (code === 0) {
        resolve(options.outputPath);
      } else {
        reject(new Error(`FFmpeg trim failed (code ${code}): ${stderr.slice(-600)}`));
      }
    });
  });
}
