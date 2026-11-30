"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.convertWebmToMp4 = convertWebmToMp4;
exports.trimVideo = trimVideo;
const child_process_1 = require("child_process");
const ffmpeg_static_1 = __importDefault(require("ffmpeg-static"));
function getFfmpegPath() {
    if (!ffmpeg_static_1.default) {
        throw new Error('FFmpeg binary not found in ffmpeg-static');
    }
    return ffmpeg_static_1.default.replace('app.asar', 'app.asar.unpacked');
}
function convertWebmToMp4(options) {
    return new Promise((resolve, reject) => {
        const ffmpegPath = getFfmpegPath();
        const args = ['-y', '-i', options.inputPath];
        const filters = [];
        if (options.crop && options.crop.width > 10 && options.crop.height > 10) {
            if (options.crop.displayWidth && options.crop.displayHeight) {
                // Use normalized fractions so crop is always valid regardless of recording resolution or DPI scaling
                const rx = Math.min(0.98, Math.max(0, options.crop.x / options.crop.displayWidth));
                const ry = Math.min(0.98, Math.max(0, options.crop.y / options.crop.displayHeight));
                const rw = Math.min(1 - rx, Math.max(0.02, options.crop.width / options.crop.displayWidth));
                const rh = Math.min(1 - ry, Math.max(0.02, options.crop.height / options.crop.displayHeight));
                filters.push(`crop=trunc(iw*${rw.toFixed(6)}/2)*2:trunc(ih*${rh.toFixed(6)}/2)*2:trunc(iw*${rx.toFixed(6)}):trunc(ih*${ry.toFixed(6)})`);
            }
            else {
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
        args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', options.outputPath);
        const proc = (0, child_process_1.spawn)(ffmpegPath, args, { windowsHide: true });
        let stderr = '';
        proc.stderr.on('data', (chunk) => {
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
            }
            else {
                reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-600)}`));
            }
        });
    });
}
function trimVideo(options) {
    return new Promise((resolve, reject) => {
        const ffmpegPath = getFfmpegPath();
        const duration = Math.max(0.5, options.endSeconds - options.startSeconds);
        const args = [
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
        const proc = (0, child_process_1.spawn)(ffmpegPath, args, { windowsHide: true });
        let stderr = '';
        proc.stderr.on('data', (chunk) => {
            stderr += chunk.toString();
        });
        proc.on('error', (err) => reject(err));
        proc.on('close', (code) => {
            if (code === 0) {
                resolve(options.outputPath);
            }
            else {
                reject(new Error(`FFmpeg trim failed (code ${code}): ${stderr.slice(-600)}`));
            }
        });
    });
}
