import type { ExportFormat, ExportQuality, ExportResolution, RecordingItem } from '../types/studio';

const DB_NAME = 'encuadre-studio-db';
const DB_VERSION = 1;
const STORE_NAME = 'recordings';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadRecordingsFromDb(): Promise<RecordingItem[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as RecordingItem[]).sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveRecordingToDb(item: RecordingItem): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Gracefully continue in-memory if storage quota is exceeded
  }
}

export async function deleteRecordingFromDb(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage cleanup errors
  }
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function formatRelativeDate(timestamp: number): string {
  return new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp));
}

export function pickSupportedRecorderMime(): { mimeType: string; ext: 'webm' | 'mp4' } {
  const candidates: Array<{ mimeType: string; ext: 'webm' | 'mp4' }> = [
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];

  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: 'video/webm', ext: 'webm' };
  }
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mimeType)) {
        return c;
      }
    } catch {
      // Skip unsupported mime check
    }
  }
  return { mimeType: 'video/webm', ext: 'webm' };
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function sanitizeFilename(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'encuadre-grabacion'
  );
}

export interface ExportCapabilities {
  ffmpegAvailable: boolean;
  formats: ExportFormat[];
}

export async function fetchExportCapabilities(): Promise<ExportCapabilities> {
  try {
    const res = await fetch('/api/export/capabilities');
    if (!res.ok) throw new Error('Capabilities unavailable');
    return (await res.json()) as ExportCapabilities;
  } catch {
    return { ffmpegAvailable: false, formats: ['webm'] };
  }
}

export async function convertAndDownloadRecording(
  item: RecordingItem,
  format: ExportFormat,
  quality: ExportQuality,
  resolution: ExportResolution,
  onStatus?: (statusText: string) => void
): Promise<{ filename: string; sizeBytes: number; converted: boolean }> {
  const baseName = sanitizeFilename(item.title);

  // Instant zero-latency download if format matches native capture and resolution/quality is original
  if (format === item.nativeExt && resolution === 'source' && quality === 'standard') {
    onStatus?.('Descargando archivo original...');
    const filename = `${baseName}.${item.nativeExt}`;
    triggerBlobDownload(item.blob, filename);
    return { filename, sizeBytes: item.blob.size, converted: false };
  }

  onStatus?.(`Convirtiendo a ${format.toUpperCase()}...`);
  const params = new URLSearchParams({
    format,
    quality,
    resolution,
    inputExt: item.nativeExt,
    filename: baseName,
  });

  const res = await fetch(`/api/export?${params.toString()}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: item.blob,
  });

  if (!res.ok) {
    let message = 'No se pudo exportar en el formato seleccionado.';
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      // Keep default message
    }
    throw new Error(message);
  }

  const outBlob = await res.blob();
  const filename = res.headers.get('X-Export-Filename') || `${baseName}.${format}`;
  triggerBlobDownload(outBlob, filename);
  return { filename, sizeBytes: outBlob.size, converted: true };
}
