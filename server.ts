import express from 'express';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type ExportFormat = 'mp4' | 'mov' | 'mkv' | 'avi' | 'webm' | 'gif' | 'mp3';
type ExportQuality = 'high' | 'standard' | 'compact';
type ExportResolution = 'source' | '1080' | '720' | '480';

const ALLOWED_FORMATS = new Set<ExportFormat>([
  'mp4',
  'mov',
  'mkv',
  'avi',
  'webm',
  'gif',
  'mp3',
]);
const ALLOWED_QUALITIES = new Set<ExportQuality>(['high', 'standard', 'compact']);
const ALLOWED_RESOLUTIONS = new Set<ExportResolution>(['source', '1080', '720', '480']);
const ALLOWED_INPUT_EXTS = new Set(['webm', 'mp4', 'mkv', 'mov']);

const MIME_BY_FORMAT: Record<ExportFormat, string> = {
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  webm: 'video/webm',
  gif: 'image/gif',
  mp3: 'audio/mpeg',
};

const MAX_UPLOAD_BYTES = 300 * 1024 * 1024; // 300 MB

let ffmpegAvailableCache: boolean | null = null;

function checkFfmpeg(): Promise<boolean> {
  if (ffmpegAvailableCache !== null) {
    return Promise.resolve(ffmpegAvailableCache);
  }
  return new Promise((resolve) => {
    const proc = spawn('ffmpeg', ['-version'], { shell: false, stdio: 'ignore' });
    proc.on('error', () => {
      ffmpegAvailableCache = false;
      resolve(false);
    });
    proc.on('close', (code) => {
      ffmpegAvailableCache = code === 0;
      resolve(ffmpegAvailableCache);
    });
  });
}

function sanitizeBasename(raw: unknown): string {
  const str = typeof raw === 'string' ? raw : 'grabacion';
  const cleaned = str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return cleaned || 'grabacion';
}

function buildScaleFilter(resolution: ExportResolution, isGif: boolean): string {
  const maxWidthByRes: Record<ExportResolution, number | null> = {
    source: null,
    '1080': 1920,
    '720': 1280,
    '480': 854,
  };
  const maxW = maxWidthByRes[resolution];
  if (isGif) {
    const gifMax = maxW ? Math.min(maxW, 960) : 720;
    return `scale='min(${gifMax},iw)':-2:flags=lanczos`;
  }
  if (!maxW) {
    return `scale=trunc(iw/2)*2:trunc(ih/2)*2`;
  }
  return `scale='min(${maxW},iw)':-2,scale=trunc(iw/2)*2:trunc(ih/2)*2`;
}

function buildFfmpegArgs(
  inputPath: string,
  outputPath: string,
  format: ExportFormat,
  quality: ExportQuality,
  resolution: ExportResolution
): string[] {
  const base = ['-y', '-i', inputPath];

  if (format === 'mp3') {
    const bitrate = quality === 'high' ? '256k' : quality === 'standard' ? '160k' : '112k';
    return [...base, '-vn', '-c:a', 'libmp3lame', '-b:a', bitrate, outputPath];
  }

  if (format === 'gif') {
    const fps = quality === 'high' ? '15' : quality === 'standard' ? '12' : '8';
    const scale = buildScaleFilter(resolution, true);
    const vf = `fps=${fps},${scale},split[s0][s1];[s0]palettegen=max_colors=192:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3`;
    return [...base, '-vf', vf, '-loop', '0', outputPath];
  }

  const scale = buildScaleFilter(resolution, false);

  if (format === 'mp4' || format === 'mov') {
    const crf = quality === 'high' ? '19' : quality === 'standard' ? '23' : '28';
    const preset = quality === 'high' ? 'slow' : quality === 'standard' ? 'veryfast' : 'ultrafast';
    const audioBitrate = quality === 'high' ? '192k' : quality === 'standard' ? '128k' : '96k';
    return [
      ...base,
      '-vf',
      scale,
      '-c:v',
      'libx264',
      '-preset',
      preset,
      '-crf',
      crf,
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      audioBitrate,
      '-movflags',
      '+faststart',
      outputPath,
    ];
  }

  if (format === 'mkv') {
    const crf = quality === 'high' ? '18' : quality === 'standard' ? '22' : '27';
    const audioBitrate = quality === 'high' ? '192k' : quality === 'standard' ? '128k' : '96k';
    return [
      ...base,
      '-vf',
      scale,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      crf,
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      audioBitrate,
      outputPath,
    ];
  }

  if (format === 'avi') {
    const qscale = quality === 'high' ? '3' : quality === 'standard' ? '5' : '8';
    const audioBitrate = quality === 'high' ? '192k' : quality === 'standard' ? '128k' : '96k';
    return [
      ...base,
      '-vf',
      scale,
      '-c:v',
      'mpeg4',
      '-q:v',
      qscale,
      '-c:a',
      'libmp3lame',
      '-b:a',
      audioBitrate,
      outputPath,
    ];
  }

  // webm
  const crf = quality === 'high' ? '28' : quality === 'standard' ? '33' : '39';
  const audioBitrate = quality === 'high' ? '160k' : quality === 'standard' ? '128k' : '96k';
  return [
    ...base,
    '-vf',
    scale,
    '-c:v',
    'libvpx-vp9',
    '-b:v',
    '0',
    '-crf',
    crf,
    '-deadline',
    'realtime',
    '-cpu-used',
    '5',
    '-c:a',
    'libopus',
    '-b:a',
    audioBitrate,
    outputPath,
  ];
}

function safeUnlink(filePath: string): void {
  fs.promises.unlink(filePath).catch(() => {
    // Ignore cleanup errors for missing temp files
  });
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT || 3000);

  app.use((_req, res, next) => {
    res.setHeader(
      'Permissions-Policy',
      'camera=(self), microphone=(self), display-capture=(self)'
    );
    next();
  });

  app.get('/api/export/capabilities', async (_req, res) => {
    const available = await checkFfmpeg();
    res.json({
      ffmpegAvailable: available,
      formats: available ? ['mp4', 'webm', 'mov', 'mkv', 'avi', 'gif', 'mp3'] : ['webm'],
    });
  });

  app.post('/api/export', async (req, res) => {
    const ffmpegOk = await checkFfmpeg();
    if (!ffmpegOk) {
      res.status(503).json({
        error: 'El motor de conversión de video no está disponible en el servidor.',
      });
      return;
    }

    const rawFormat = String(req.query.format || 'mp4').toLowerCase() as ExportFormat;
    const rawQuality = String(req.query.quality || 'standard').toLowerCase() as ExportQuality;
    const rawResolution = String(req.query.resolution || 'source').toLowerCase() as ExportResolution;
    const rawInputExt = String(req.query.inputExt || 'webm').toLowerCase();

    if (!ALLOWED_FORMATS.has(rawFormat)) {
      res.status(400).json({ error: 'Formato de exportación no válido.' });
      return;
    }
    if (!ALLOWED_QUALITIES.has(rawQuality)) {
      res.status(400).json({ error: 'Calidad de exportación no válida.' });
      return;
    }
    if (!ALLOWED_RESOLUTIONS.has(rawResolution)) {
      res.status(400).json({ error: 'Resolución de exportación no válida.' });
      return;
    }

    const inputExt = ALLOWED_INPUT_EXTS.has(rawInputExt) ? rawInputExt : 'webm';
    const baseName = sanitizeBasename(req.query.filename);
    const id = crypto.randomUUID();
    const tmpDir = os.tmpdir();
    const inputPath = path.join(tmpDir, `encuadre-in-${id}.${inputExt}`);
    const outputPath = path.join(tmpDir, `encuadre-out-${id}.${rawFormat}`);

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      safeUnlink(inputPath);
      safeUnlink(outputPath);
    };

    try {
      await new Promise<void>((resolve, reject) => {
        const writeStream = fs.createWriteStream(inputPath);
        let totalBytes = 0;
        let failed = false;

        const fail = (err: Error) => {
          if (failed) return;
          failed = true;
          writeStream.destroy();
          reject(err);
        };

        req.on('data', (chunk: Buffer) => {
          totalBytes += chunk.length;
          if (totalBytes > MAX_UPLOAD_BYTES) {
            req.destroy();
            fail(new Error('El archivo excede el límite permitido de 300 MB.'));
          }
        });

        req.on('error', (err) => fail(err));
        writeStream.on('error', (err) => fail(err));
        writeStream.on('finish', () => {
          if (totalBytes === 0) {
            fail(new Error('No se recibieron datos de video.'));
            return;
          }
          resolve();
        });

        req.pipe(writeStream);
      });

      const args = buildFfmpegArgs(inputPath, outputPath, rawFormat, rawQuality, rawResolution);

      await new Promise<void>((resolve, reject) => {
        const ff = spawn('ffmpeg', args, { shell: false });
        let stderr = '';
        ff.stderr.on('data', (chunk: Buffer) => {
          stderr += chunk.toString();
          if (stderr.length > 8000) {
            stderr = stderr.slice(-8000);
          }
        });
        ff.on('error', (err) => reject(err));
        ff.on('close', (code) => {
          if (code === 0) {
            resolve();
          } else {
            // If converting to mp3/video failed because source had no audio track, retry cleanly for mp3 error message
            if (rawFormat === 'mp3' && stderr.includes('does not contain any stream')) {
              reject(new Error('Esta grabación no contiene pista de audio para exportar a MP3.'));
              return;
            }
            reject(new Error(`No se pudo convertir el video (código ${code}).`));
          }
        });
      });

      const stat = await fs.promises.stat(outputPath);
      const downloadName = `${baseName}.${rawFormat}`;

      res.setHeader('Content-Type', MIME_BY_FORMAT[rawFormat]);
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
      res.setHeader('X-Export-Filename', downloadName);
      res.setHeader('X-Export-Size', String(stat.size));

      const readStream = fs.createReadStream(outputPath);
      readStream.on('error', () => {
        cleanup();
        if (!res.headersSent) {
          res.status(500).json({ error: 'Error al leer el archivo exportado.' });
        } else {
          res.end();
        }
      });
      res.on('close', cleanup);
      readStream.on('close', cleanup);
      readStream.pipe(res);
    } catch (err) {
      cleanup();
      const message = err instanceof Error ? err.message : 'Error durante la exportación del video.';
      if (!res.headersSent) {
        const status = message.includes('300 MB') ? 413 : 500;
        res.status(status).json({ error: message });
      }
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Encuadre server running on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Encuadre server:', err);
  process.exit(1);
});
