import React, { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ExportFormat,
  ExportQuality,
  ExportResolution,
  RecordingItem,
} from '../types/studio';
import { EXPORT_FORMATS } from '../types/studio';
import {
  convertAndDownloadRecording,
  formatBytes,
  formatDuration,
  formatRelativeDate,
  sanitizeFilename,
  triggerBlobDownload,
} from '../utils/storage';

interface ExportPreviewModalProps {
  recording: RecordingItem;
  ffmpegAvailable: boolean;
  onClose: () => void;
  onRename: (id: string, nextTitle: string) => void;
  onDelete: (id: string) => void;
  onToast: (message: string, tone?: 'info' | 'error' | 'success') => void;
}

export const ExportPreviewModal: React.FC<ExportPreviewModalProps> = ({
  recording,
  ffmpegAvailable,
  onClose,
  onRename,
  onDelete,
  onToast,
}) => {
  const [videoUrl, setVideoUrl] = useState<string>('');
  const [title, setTitle] = useState(recording.title);
  const [format, setFormat] = useState<ExportFormat>(
    ffmpegAvailable ? 'mp4' : recording.nativeExt
  );
  const [quality, setQuality] = useState<ExportQuality>('standard');
  const [resolution, setResolution] = useState<ExportResolution>('source');
  const [isExporting, setIsExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState('');
  const [exportError, setExportError] = useState('');

  useEffect(() => {
    setTitle(recording.title);
    const url = URL.createObjectURL(recording.blob);
    setVideoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [recording]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isExporting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, isExporting]);

  const handleTitleBlur = () => {
    const trimmed = title.trim();
    if (trimmed && trimmed !== recording.title) {
      onRename(recording.id, trimmed);
    } else {
      setTitle(recording.title);
    }
  };

  const handleExport = async () => {
    setIsExporting(true);
    setExportError('');
    setExportStatus('Preparando video...');
    try {
      const targetItem: RecordingItem = {
        ...recording,
        title: title.trim() || recording.title,
      };
      const result = await convertAndDownloadRecording(
        targetItem,
        format,
        quality,
        resolution,
        setExportStatus
      );
      onToast(
        `Video exportado: ${result.filename} (${formatBytes(result.sizeBytes)})`,
        'success'
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo completar la exportación.';
      setExportError(msg);
      onToast(msg, 'error');
    } finally {
      setIsExporting(false);
      setExportStatus('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 lg:p-8 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Vista previa y exportación de grabación"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col bg-[#15181d] ring-1 ring-white/12 rounded-xl overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-white/[0.08]">
          <div className="flex-1 min-w-0">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={handleTitleBlur}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
              aria-label="Nombre de la grabación"
              className="w-full max-w-md bg-transparent text-base font-display font-semibold text-white focus:outline-none focus:bg-white/[0.05] rounded px-1.5 -mx-1.5 py-0.5"
            />
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#98a1ae] font-mono tabular-nums mt-0.5">
              <span>{formatDuration(recording.durationSec)}</span>
              <span aria-hidden="true">·</span>
              <span>
                {recording.width}×{recording.height}
              </span>
              <span aria-hidden="true">·</span>
              <span>{recording.fps} fps</span>
              <span aria-hidden="true">·</span>
              <span>{formatBytes(recording.sizeBytes)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-sans">{formatRelativeDate(recording.createdAt)}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onDelete(recording.id);
                onClose();
              }}
              title="Eliminar grabación"
              aria-label="Eliminar grabación"
              className="p-2 rounded-lg text-[#98a1ae] hover:text-[#e5484d] hover:bg-[#e5484d]/10 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar ventana"
              className="p-2 rounded-lg text-[#98a1ae] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body split: Video Player + Export Column */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden">
          <div className="lg:col-span-8 bg-[#0b0d10] flex items-center justify-center p-4 lg:p-6 min-h-[260px]">
            {videoUrl && (
              <video
                src={videoUrl}
                controls
                playsInline
                className="max-w-full max-h-[60vh] rounded-lg ring-1 ring-white/10 shadow-xl bg-black"
              />
            )}
          </div>

          <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-white/[0.08] flex flex-col min-h-0 overflow-y-auto studio-scroll">
            <div className="p-5 space-y-5 flex-1">
              <div className="space-y-2">
                <h3 className="text-xs font-medium text-[#d1d5db]">
                  Exportar a formato
                </h3>
                <div className="space-y-1">
                  {EXPORT_FORMATS.map((fmt) => {
                    const available =
                      ffmpegAvailable || fmt.id === recording.nativeExt;
                    const active = format === fmt.id;
                    return (
                      <button
                        key={fmt.id}
                        type="button"
                        disabled={!available}
                        onClick={() => {
                          setFormat(fmt.id);
                          setExportError('');
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                          active
                            ? 'bg-[#4c8df6]/16 ring-1 ring-[#4c8df6]/60 text-white'
                            : 'hover:bg-white/[0.05] text-[#d1d5db]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-medium">{fmt.label}</span>
                            <span className="text-[11px] font-mono text-[#697280]">
                              {fmt.ext}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#98a1ae] truncate">
                            {fmt.subtitle}
                          </p>
                        </div>
                        {active && (
                          <Check className="w-4 h-4 text-[#4c8df6] shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="space-y-1.5">
                  <label className="text-[11px] text-[#98a1ae]">Calidad</label>
                  <select
                    value={quality}
                    onChange={(e) => setQuality(e.target.value as ExportQuality)}
                    className="w-full px-2.5 py-2 rounded-lg bg-[#0e1013] ring-1 ring-white/10 text-xs text-white focus:outline-none focus:ring-[#4c8df6]"
                  >
                    <option value="high">Alta</option>
                    <option value="standard">Estándar</option>
                    <option value="compact">Compacta</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] text-[#98a1ae]">Resolución</label>
                  <select
                    value={resolution}
                    disabled={format === 'mp3'}
                    onChange={(e) =>
                      setResolution(e.target.value as ExportResolution)
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-[#0e1013] ring-1 ring-white/10 text-xs text-white focus:outline-none focus:ring-[#4c8df6] disabled:opacity-40"
                  >
                    <option value="source">Original</option>
                    <option value="1080">1080p</option>
                    <option value="720">720p</option>
                    <option value="480">480p</option>
                  </select>
                </div>
              </div>

              {exportError && (
                <p className="text-xs text-[#ff8f93] bg-[#e5484d]/12 rounded-lg px-3 py-2">
                  {exportError}
                </p>
              )}
            </div>

            <div className="p-5 pt-3 border-t border-white/[0.08] space-y-2">
              <button
                type="button"
                disabled={isExporting}
                onClick={handleExport}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#f1f3f6] text-[#0e1013] text-sm font-semibold hover:bg-white transition-colors cursor-pointer disabled:opacity-60"
              >
                {isExporting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {exportStatus || 'Exportando…'}
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    Exportar y descargar {format.toUpperCase()}
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  const filename = `${sanitizeFilename(title || recording.title)}.${recording.nativeExt}`;
                  triggerBlobDownload(recording.blob, filename);
                  onToast(`Descargado original: ${filename}`, 'success');
                }}
                className="w-full py-2 text-xs text-[#98a1ae] hover:text-white transition-colors cursor-pointer"
              >
                Descargar archivo original ({recording.nativeExt.toUpperCase()})
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
