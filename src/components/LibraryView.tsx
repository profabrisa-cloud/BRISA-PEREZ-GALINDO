import React from 'react';
import { Download, Film, Play, Trash2 } from 'lucide-react';
import type { RecordingItem } from '../types/studio';
import {
  formatBytes,
  formatDuration,
  formatRelativeDate,
  sanitizeFilename,
  triggerBlobDownload,
} from '../utils/storage';

interface LibraryViewProps {
  recordings: RecordingItem[];
  onOpenRecording: (item: RecordingItem) => void;
  onDeleteRecording: (id: string) => void;
  onBackToStudio: () => void;
  onToast: (message: string, tone?: 'info' | 'error' | 'success') => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  recordings,
  onOpenRecording,
  onDeleteRecording,
  onBackToStudio,
  onToast,
}) => {
  if (recordings.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
        <Film className="w-8 h-8 text-[#697280] mb-3" />
        <h2 className="font-display text-xl font-semibold text-white">
          Tu biblioteca está vacía
        </h2>
        <p className="mt-1.5 text-sm text-[#98a1ae] max-w-sm">
          Las grabaciones que realices se guardan localmente en este navegador para reproducirlas o exportarlas cuando quieras.
        </p>
        <button
          type="button"
          onClick={onBackToStudio}
          className="mt-5 px-4 py-2.5 rounded-lg bg-[#f1f3f6] text-[#0e1013] text-sm font-medium hover:bg-white transition-colors cursor-pointer"
        >
          Ir al estudio
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto studio-scroll px-6 lg:px-10 py-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex items-end justify-between gap-4 border-b border-white/[0.08] pb-4">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-white">
              Biblioteca local
            </h1>
            <p className="text-sm text-[#98a1ae] mt-1">
              {recordings.length}{' '}
              {recordings.length === 1 ? 'grabación guardada' : 'grabaciones guardadas'} en este dispositivo
            </p>
          </div>
          <button
            type="button"
            onClick={onBackToStudio}
            className="px-3.5 py-2 rounded-lg bg-[#1c2026] hover:bg-[#242932] text-xs font-medium text-[#f1f3f6] ring-1 ring-white/10 transition-colors cursor-pointer whitespace-nowrap"
          >
            Nueva grabación
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {recordings.map((rec) => (
            <article key={rec.id} className="group flex flex-col gap-3">
              <button
                type="button"
                onClick={() => onOpenRecording(rec)}
                className="relative w-full aspect-video rounded-lg overflow-hidden bg-[#15181d] ring-1 ring-white/10 group-hover:ring-[#4c8df6]/70 transition-all cursor-pointer text-left"
              >
                {rec.thumbnailDataUrl ? (
                  <img
                    src={rec.thumbnailDataUrl}
                    alt={rec.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[#697280]">
                    <Film className="w-7 h-7" />
                  </div>
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent opacity-80 group-hover:opacity-100 transition-opacity" />

                <span className="absolute inset-0 flex items-center justify-center">
                  <span className="w-11 h-11 rounded-full bg-black/65 ring-1 ring-white/25 flex items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity">
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </span>
                </span>

                <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/75 font-mono text-[11px] tabular-nums text-white">
                  {formatDuration(rec.durationSec)}
                </span>
              </button>

              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onOpenRecording(rec)}
                    className="text-sm font-medium text-[#f1f3f6] hover:text-white truncate block max-w-full cursor-pointer text-left"
                  >
                    {rec.title}
                  </button>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#98a1ae] mt-0.5">
                    <span className="font-mono tabular-nums">
                      {rec.width}×{rec.height}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatBytes(rec.sizeBytes)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatRelativeDate(rec.createdAt)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const filename = `${sanitizeFilename(rec.title)}.${rec.nativeExt}`;
                      triggerBlobDownload(rec.blob, filename);
                      onToast(`Descargado: ${filename}`, 'success');
                    }}
                    title="Descargar archivo original"
                    aria-label="Descargar archivo original"
                    className="p-1.5 rounded-md text-[#98a1ae] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteRecording(rec.id)}
                    title="Eliminar grabación"
                    aria-label="Eliminar grabación"
                    className="p-1.5 rounded-md text-[#98a1ae] hover:text-[#e5484d] hover:bg-[#e5484d]/10 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
};
