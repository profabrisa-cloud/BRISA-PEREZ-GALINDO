import React, { useEffect, useState } from 'react';
import {
  AppWindow,
  Camera,
  Check,
  Crop,
  Download,
  ExternalLink,
  FlipHorizontal2,
  Loader2,
  Mic,
  Monitor,
  RefreshCw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AudioConfig,
  CameraAspect,
  CameraConfig,
  CanvasAspect,
  CanvasSettings,
  CaptureMode,
  ExportFormat,
  ExportQuality,
  ExportResolution,
  InspectorTab,
  OutputQualityPreset,
  RecordingItem,
} from '../types/studio';
import {
  BACKGROUND_SWATCHES,
  BORDER_COLOR_SWATCHES,
  EXPORT_FORMATS,
} from '../types/studio';
import { buildSvgMaskPreviewPath, MASK_SHAPE_LABELS } from '../utils/maskPaths';
import {
  convertAndDownloadRecording,
  formatBytes,
  formatDuration,
  triggerBlobDownload,
  sanitizeFilename,
} from '../utils/storage';
import { CustomPolygonEditor } from './CustomPolygonEditor';

interface InspectorPanelProps {
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  captureMode: CaptureMode;
  onCaptureModeChange: (mode: CaptureMode) => void;
  hasScreenStream: boolean;
  hasScreenAudio: boolean;
  screenSourceLabel: string;
  displayCaptureBlocked: boolean;
  displayCaptureMessage: string;
  onStartScreenShare: (modeOverride?: CaptureMode) => void;
  onStopScreenShare: () => void;
  isEditingRegion: boolean;
  onToggleEditRegion: () => void;
  canvasSettings: CanvasSettings;
  onCanvasSettingsChange: (patch: Partial<CanvasSettings>) => void;
  cameraConfig: CameraConfig;
  onCameraChange: (patch: Partial<CameraConfig>) => void;
  hasCameraStream: boolean;
  videoDevices: MediaDeviceInfo[];
  audioDevices: MediaDeviceInfo[];
  onRefreshDevices: () => void;
  onToggleCamera: (enabled: boolean) => void;
  audioConfig: AudioConfig;
  onAudioChange: (patch: Partial<AudioConfig>) => void;
  micLevel: number; // 0..1
  systemLevel: number; // 0..1
  hasMicStream: boolean;
  recordings: RecordingItem[];
  ffmpegAvailable: boolean;
  onOpenPreviewModal: (item: RecordingItem) => void;
  onToast: (message: string, tone?: 'info' | 'error' | 'success') => void;
}

const TABS: { id: InspectorTab; label: string }[] = [
  { id: 'sources', label: 'Fuentes' },
  { id: 'camera', label: 'Cámara' },
  { id: 'audio', label: 'Audio' },
  { id: 'export', label: 'Exportar' },
];

const QUICK_POSITIONS = [
  { label: 'SI', title: 'Superior izquierda', x: 0.14, y: 0.2 },
  { label: 'SD', title: 'Superior derecha', x: 0.86, y: 0.2 },
  { label: 'C', title: 'Centro', x: 0.5, y: 0.5 },
  { label: 'II', title: 'Inferior izquierda', x: 0.14, y: 0.8 },
  { label: 'ID', title: 'Inferior derecha', x: 0.86, y: 0.8 },
];

function LevelMeter({ level, active }: { level: number; active: boolean }) {
  const pct = active ? Math.min(100, Math.round(level * 100)) : 0;
  return (
    <div className="h-2 w-full rounded-full bg-white/[0.08] overflow-hidden">
      <div
        className="h-full rounded-full transition-[width,background-color] duration-75"
        style={{
          width: `${pct}%`,
          backgroundColor:
            pct > 85 ? '#e5484d' : pct > 62 ? '#f59e0b' : '#22c55e',
        }}
      />
    </div>
  );
}

function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4c8df6] ${
        checked ? 'bg-[#4c8df6]' : 'bg-white/15'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  );
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  activeTab,
  onTabChange,
  captureMode,
  onCaptureModeChange,
  hasScreenStream,
  hasScreenAudio,
  screenSourceLabel,
  displayCaptureBlocked,
  displayCaptureMessage,
  onStartScreenShare,
  onStopScreenShare,
  isEditingRegion,
  onToggleEditRegion,
  canvasSettings,
  onCanvasSettingsChange,
  cameraConfig,
  onCameraChange,
  hasCameraStream,
  videoDevices,
  audioDevices,
  onRefreshDevices,
  onToggleCamera,
  audioConfig,
  onAudioChange,
  micLevel,
  systemLevel,
  hasMicStream,
  recordings,
  ffmpegAvailable,
  onOpenPreviewModal,
  onToast,
}) => {
  const [selectedRecId, setSelectedRecId] = useState<string>('');
  const [exportFormat, setExportFormat] = useState<ExportFormat>('mp4');
  const [exportQuality, setExportQuality] = useState<ExportQuality>('standard');
  const [exportResolution, setExportResolution] = useState<ExportResolution>('source');
  const [isExporting, setIsExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState('');

  useEffect(() => {
    if (recordings.length > 0 && !recordings.some((r) => r.id === selectedRecId)) {
      setSelectedRecId(recordings[0].id);
    }
  }, [recordings, selectedRecId]);

  const activeRecording =
    recordings.find((r) => r.id === selectedRecId) || recordings[0] || null;

  const handleExport = async () => {
    if (!activeRecording) return;
    setIsExporting(true);
    setExportStatus('Preparando archivo...');
    try {
      const result = await convertAndDownloadRecording(
        activeRecording,
        exportFormat,
        exportQuality,
        exportResolution,
        setExportStatus
      );
      onToast(
        `Exportado: ${result.filename} (${formatBytes(result.sizeBytes)})`,
        'success'
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo exportar el video.';
      onToast(msg, 'error');
    } finally {
      setIsExporting(false);
      setExportStatus('');
    }
  };

  const showPolygonControls =
    cameraConfig.maskShape === 'polygon' ||
    cameraConfig.maskShape === 'hexagon' ||
    cameraConfig.maskShape === 'octagon' ||
    cameraConfig.maskShape === 'diamond' ||
    cameraConfig.maskShape === 'star';

  return (
    <aside className="w-full lg:w-[332px] xl:w-[348px] shrink-0 bg-[#15181d] border-t lg:border-t-0 lg:border-l border-white/[0.08] flex flex-col min-h-0">
      {/* Segmented Inspector Tabs */}
      <div className="px-3 pt-3 pb-2.5 border-b border-white/[0.08]">
        <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#0e1013]">
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#222730] text-white shadow-sm'
                    : 'text-[#98a1ae] hover:text-[#f1f3f6]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Inspector Body */}
      <div className="flex-1 overflow-y-auto studio-scroll">
        {/* ======================== FUENTES ======================== */}
        {activeTab === 'sources' && (
          <div className="divide-y divide-white/[0.07]">
            <section className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-medium text-[#d1d5db]">
                  Modo de captura
                </h3>
                {hasScreenStream && (
                  <button
                    type="button"
                    onClick={onStopScreenShare}
                    className="text-xs text-[#e5484d] hover:text-[#f2555a] cursor-pointer"
                  >
                    Detener fuente
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'screen' as CaptureMode, label: 'Pantalla', icon: Monitor },
                  { id: 'window' as CaptureMode, label: 'Ventana', icon: AppWindow },
                  { id: 'region' as CaptureMode, label: 'Área libre', icon: Crop },
                  { id: 'camera-only' as CaptureMode, label: 'Solo cámara', icon: Camera },
                ].map(({ id, label, icon: Icon }) => {
                  const active = captureMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onCaptureModeChange(id)}
                      className={`flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#4c8df6]/18 text-white ring-1 ring-[#4c8df6]/60'
                          : 'bg-[#1c2026] text-[#98a1ae] hover:text-white hover:bg-[#242932]'
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#4c8df6]' : ''}`} />
                      {label}
                    </button>
                  );
                })}
              </div>

              {captureMode !== 'camera-only' && (
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onStartScreenShare(captureMode)}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-[#f1f3f6] text-[#0e1013] text-xs font-semibold hover:bg-white transition-colors cursor-pointer"
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    {hasScreenStream
                      ? 'Cambiar pantalla o ventana'
                      : captureMode === 'window'
                      ? 'Elegir ventana'
                      : captureMode === 'region'
                      ? 'Elegir pantalla y recortar área'
                      : 'Elegir pantalla'}
                  </button>

                  {captureMode === 'region' && (
                    <button
                      type="button"
                      disabled={!hasScreenStream}
                      onClick={onToggleEditRegion}
                      className={`w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        isEditingRegion
                          ? 'bg-[#4c8df6] text-white'
                          : 'bg-[#1c2026] text-[#d1d5db] hover:bg-[#242932] ring-1 ring-white/10'
                      }`}
                    >
                      <Crop className="w-3.5 h-3.5" />
                      {isEditingRegion ? 'Finalizar ajuste de área' : 'Ajustar área de recorte'}
                    </button>
                  )}

                  {hasScreenStream && screenSourceLabel && (
                    <p className="text-[11px] text-[#98a1ae] truncate">
                      Activa: <span className="text-[#f1f3f6]">{screenSourceLabel}</span>
                    </p>
                  )}

                  {displayCaptureBlocked && (
                    <div className="rounded-lg bg-[#f59e0b]/10 ring-1 ring-[#f59e0b]/35 p-3 space-y-2">
                      <p className="text-[11px] leading-relaxed text-[#f6d089]">
                        {displayCaptureMessage}
                      </p>
                      <a
                        href={typeof window !== 'undefined' ? window.location.href : '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-white hover:text-[#93c0ff] underline underline-offset-4"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Abrir en pestaña independiente
                      </a>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Video Output Settings */}
            <section className="p-4 space-y-4">
              <h3 className="text-xs font-medium text-[#d1d5db]">Salida de video</h3>

              <div className="space-y-1.5">
                <label className="text-[11px] text-[#98a1ae]">Relación de aspecto</label>
                <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#0e1013]">
                  {(['16:9', '4:3', '1:1', '9:16'] as CanvasAspect[]).map((aspect) => (
                    <button
                      key={aspect}
                      type="button"
                      onClick={() => onCanvasSettingsChange({ aspect })}
                      className={`py-1.5 rounded-md text-xs font-mono tabular-nums transition-colors cursor-pointer ${
                        canvasSettings.aspect === aspect
                          ? 'bg-[#222730] text-white'
                          : 'text-[#98a1ae] hover:text-white'
                      }`}
                    >
                      {aspect}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-[11px] text-[#98a1ae]">Resolución</label>
                  <select
                    value={canvasSettings.resolution}
                    onChange={(e) =>
                      onCanvasSettingsChange({
                        resolution: e.target.value as OutputQualityPreset,
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-[#0e1013] ring-1 ring-white/10 text-xs text-white focus:outline-none focus:ring-[#4c8df6]"
                  >
                    <option value="720p">720p HD</option>
                    <option value="1080p">1080p Full HD</option>
                    <option value="2160p">1440p QHD</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] text-[#98a1ae]">Fotogramas</label>
                  <select
                    value={canvasSettings.fps}
                    onChange={(e) =>
                      onCanvasSettingsChange({
                        fps: Number(e.target.value) as 30 | 60,
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-[#0e1013] ring-1 ring-white/10 text-xs text-white font-mono focus:outline-none focus:ring-[#4c8df6]"
                  >
                    <option value={30}>30 FPS</option>
                    <option value={60}>60 FPS</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-[#d1d5db]">Guías de ajuste al mover cámara</span>
                <ToggleSwitch
                  checked={canvasSettings.snapToGuides}
                  onChange={(snapToGuides) => onCanvasSettingsChange({ snapToGuides })}
                  label="Activar guías de alineación"
                />
              </div>
            </section>

            {/* Stage background fill */}
            <section className="p-4 space-y-3">
              <h3 className="text-xs font-medium text-[#d1d5db]">Fondo del lienzo</h3>
              <div className="flex items-center gap-2">
                {BACKGROUND_SWATCHES.map((swatch) => {
                  const selected = canvasSettings.backgroundColor === swatch.value;
                  return (
                    <button
                      key={swatch.value}
                      type="button"
                      title={swatch.label}
                      onClick={() =>
                        onCanvasSettingsChange({ backgroundColor: swatch.value })
                      }
                      className={`w-7 h-7 rounded-md cursor-pointer transition-transform hover:scale-105 ${
                        selected
                          ? 'ring-2 ring-[#4c8df6] ring-offset-2 ring-offset-[#15181d]'
                          : 'ring-1 ring-white/15'
                      }`}
                      style={{ backgroundColor: swatch.value }}
                    />
                  );
                })}
                <label
                  title="Color personalizado"
                  className="ml-auto w-7 h-7 rounded-md ring-1 ring-white/20 overflow-hidden cursor-pointer flex items-center justify-center bg-[#0e1013]"
                >
                  <input
                    type="color"
                    value={canvasSettings.backgroundColor}
                    onChange={(e) =>
                      onCanvasSettingsChange({ backgroundColor: e.target.value })
                    }
                    className="w-10 h-10 -m-2 cursor-pointer border-0 bg-transparent"
                  />
                </label>
              </div>
            </section>
          </div>
        )}

        {/* ======================== CÁMARA ======================== */}
        {activeTab === 'camera' && (
          <div className="divide-y divide-white/[0.07]">
            {/* Camera Activation & Device Selection */}
            <section className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <h3 className="text-xs font-medium text-[#d1d5db]">Mostrar cámara</h3>
                  <p className="text-[11px] text-[#697280]">
                    {hasCameraStream ? 'Señal de video activa' : 'Vista previa de máscara'}
                  </p>
                </div>
                <ToggleSwitch
                  checked={cameraConfig.enabled}
                  onChange={onToggleCamera}
                  label="Mostrar u ocultar cámara"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <select
                  value={cameraConfig.deviceId}
                  onChange={(e) => {
                    onCameraChange({ deviceId: e.target.value });
                    if (cameraConfig.enabled) {
                      onToggleCamera(true);
                    }
                  }}
                  aria-label="Seleccionar cámara"
                  className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-[#0e1013] ring-1 ring-white/10 text-xs text-white focus:outline-none focus:ring-[#4c8df6]"
                >
                  {videoDevices.length === 0 ? (
                    <option value="">Cámara predeterminada</option>
                  ) : (
                    videoDevices.map((d, i) => (
                      <option key={d.deviceId || i} value={d.deviceId}>
                        {d.label || `Cámara ${i + 1}`}
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  onClick={onRefreshDevices}
                  title="Actualizar dispositivos"
                  aria-label="Actualizar dispositivos de cámara"
                  className="p-2 rounded-lg bg-[#0e1013] ring-1 ring-white/10 text-[#98a1ae] hover:text-white transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </section>

            {/* Mask Shape Selector */}
            <section className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-medium text-[#d1d5db]">Máscara de cámara</h3>
                <span className="text-[11px] text-[#697280]">
                  {MASK_SHAPE_LABELS.find((m) => m.id === cameraConfig.maskShape)?.label}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {MASK_SHAPE_LABELS.map((shape) => {
                  const active = cameraConfig.maskShape === shape.id;
                  const pathD = buildSvgMaskPreviewPath(
                    shape.id,
                    shape.id === 'rounded' ? cameraConfig.cornerRadius : 18
                  );
                  return (
                    <button
                      key={shape.id}
                      type="button"
                      onClick={() => onCameraChange({ maskShape: shape.id })}
                      className={`flex flex-col items-center gap-1.5 py-2.5 px-1 rounded-lg transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#4c8df6]/18 text-white ring-1 ring-[#4c8df6]/65'
                          : 'bg-[#1c2026] text-[#98a1ae] hover:text-white hover:bg-[#242932]'
                      }`}
                    >
                      <svg viewBox="0 0 100 100" className="w-6 h-6">
                        <path
                          d={pathD}
                          fill={active ? '#4c8df6' : 'currentColor'}
                          fillOpacity={active ? 0.35 : 0.25}
                          stroke={active ? '#6fa6ff' : 'currentColor'}
                          strokeWidth="6"
                        />
                      </svg>
                      <span className="text-[10px] leading-none whitespace-nowrap">
                        {shape.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Contextual shape parameters */}
              {cameraConfig.maskShape === 'rounded' && (
                <div className="space-y-1.5 pt-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#98a1ae]">Redondez de esquinas</span>
                    <span className="font-mono tabular-nums text-[#f1f3f6]">
                      {cameraConfig.cornerRadius}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={50}
                    step={1}
                    value={cameraConfig.cornerRadius}
                    onChange={(e) =>
                      onCameraChange({ cornerRadius: Number(e.target.value) })
                    }
                    className="studio-slider"
                  />
                </div>
              )}

              {showPolygonControls && (
                <div className="space-y-3 pt-2">
                  {cameraConfig.maskShape === 'polygon' && (
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-[#98a1ae]">Número de lados</span>
                        <span className="font-mono tabular-nums text-[#f1f3f6]">
                          {cameraConfig.polygonSides}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={3}
                        max={12}
                        step={1}
                        value={cameraConfig.polygonSides}
                        onChange={(e) =>
                          onCameraChange({ polygonSides: Number(e.target.value) })
                        }
                        className="studio-slider"
                      />
                    </div>
                  )}

                  {cameraConfig.maskShape === 'star' && (
                    <>
                      <div className="space-y-1.5">
                        <div className="flex justify-between text-xs">
                          <span className="text-[#98a1ae]">Puntas</span>
                          <span className="font-mono tabular-nums text-[#f1f3f6]">
                            {cameraConfig.starPoints}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={4}
                          max={10}
                          step={1}
                          value={cameraConfig.starPoints}
                          onChange={(e) =>
                            onCameraChange({ starPoints: Number(e.target.value) })
                          }
                          className="studio-slider"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <div className="flex justify-between text-xs">
                          <span className="text-[#98a1ae]">Profundidad interior</span>
                          <span className="font-mono tabular-nums text-[#f1f3f6]">
                            {Math.round(cameraConfig.starInnerRatio * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.25}
                          max={0.8}
                          step={0.01}
                          value={cameraConfig.starInnerRatio}
                          onChange={(e) =>
                            onCameraChange({ starInnerRatio: Number(e.target.value) })
                          }
                          className="studio-slider"
                        />
                      </div>
                    </>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#98a1ae]">Rotación</span>
                      <span className="font-mono tabular-nums text-[#f1f3f6]">
                        {cameraConfig.polygonRotation}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={1}
                      value={cameraConfig.polygonRotation}
                      onChange={(e) =>
                        onCameraChange({ polygonRotation: Number(e.target.value) })
                      }
                      className="studio-slider"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#98a1ae]">Suavizado de vértices</span>
                      <span className="font-mono tabular-nums text-[#f1f3f6]">
                        {cameraConfig.cornerRadius}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={45}
                      step={1}
                      value={cameraConfig.cornerRadius}
                      onChange={(e) =>
                        onCameraChange({ cornerRadius: Number(e.target.value) })
                      }
                      className="studio-slider"
                    />
                  </div>
                </div>
              )}

              {cameraConfig.maskShape === 'custom' && (
                <div className="space-y-3 pt-2">
                  <CustomPolygonEditor
                    points={cameraConfig.customPoints}
                    cornerRadius={cameraConfig.cornerRadius}
                    onChange={(customPoints) => onCameraChange({ customPoints })}
                  />
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#98a1ae]">Suavizado de esquinas</span>
                      <span className="font-mono tabular-nums text-[#f1f3f6]">
                        {cameraConfig.cornerRadius}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={45}
                      step={1}
                      value={cameraConfig.cornerRadius}
                      onChange={(e) =>
                        onCameraChange({ cornerRadius: Number(e.target.value) })
                      }
                      className="studio-slider"
                    />
                  </div>
                </div>
              )}
            </section>

            {/* Size, Opacity, Aspect & Quick Position */}
            <section className="p-4 space-y-4">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[#98a1ae]">Opacidad</span>
                  <span className="font-mono tabular-nums text-[#f1f3f6]">
                    {Math.round(cameraConfig.opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.01}
                  value={cameraConfig.opacity}
                  onChange={(e) =>
                    onCameraChange({ opacity: Number(e.target.value) })
                  }
                  className="studio-slider"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[#98a1ae]">Tamaño</span>
                  <span className="font-mono tabular-nums text-[#f1f3f6]">
                    {Math.round(cameraConfig.scale * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={0.65}
                  step={0.01}
                  value={cameraConfig.scale}
                  onChange={(e) =>
                    onCameraChange({ scale: Number(e.target.value) })
                  }
                  className="studio-slider"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] text-[#98a1ae]">Proporción del marco</label>
                <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#0e1013]">
                  {(['1:1', '4:3', '16:9', '9:16'] as CameraAspect[]).map((asp) => (
                    <button
                      key={asp}
                      type="button"
                      onClick={() => onCameraChange({ aspect: asp })}
                      className={`py-1 rounded-md text-xs font-mono tabular-nums transition-colors cursor-pointer ${
                        cameraConfig.aspect === asp
                          ? 'bg-[#222730] text-white'
                          : 'text-[#98a1ae] hover:text-white'
                      }`}
                    >
                      {asp}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-[#98a1ae]">
                  <span>Posición rápida</span>
                  <span className="font-mono tabular-nums">
                    X {Math.round(cameraConfig.x * 100)}% · Y {Math.round(cameraConfig.y * 100)}%
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {QUICK_POSITIONS.map((pos) => (
                    <button
                      key={pos.label}
                      type="button"
                      title={pos.title}
                      onClick={() => onCameraChange({ x: pos.x, y: pos.y })}
                      className="py-1.5 rounded-md bg-[#1c2026] hover:bg-[#242932] text-[11px] font-medium text-[#d1d5db] transition-colors cursor-pointer"
                    >
                      {pos.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* Border, Shadow & Mirror */}
            <section className="p-4 space-y-3.5">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[#98a1ae]">Grosor del borde</span>
                  <span className="font-mono tabular-nums text-[#f1f3f6]">
                    {cameraConfig.borderWidth} px
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={12}
                  step={1}
                  value={cameraConfig.borderWidth}
                  onChange={(e) =>
                    onCameraChange({ borderWidth: Number(e.target.value) })
                  }
                  className="studio-slider"
                />
              </div>

              <div className="flex items-center gap-2">
                {BORDER_COLOR_SWATCHES.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => onCameraChange({ borderColor: color })}
                    aria-label={`Color de borde ${color}`}
                    className={`w-6 h-6 rounded-full cursor-pointer transition-transform hover:scale-110 ${
                      cameraConfig.borderColor === color
                        ? 'ring-2 ring-[#4c8df6] ring-offset-2 ring-offset-[#15181d]'
                        : 'ring-1 ring-white/20'
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
                <label
                  title="Color personalizado"
                  className="ml-auto w-6 h-6 rounded-full ring-1 ring-white/25 overflow-hidden cursor-pointer"
                >
                  <input
                    type="color"
                    value={cameraConfig.borderColor}
                    onChange={(e) => onCameraChange({ borderColor: e.target.value })}
                    className="w-10 h-10 -m-2 cursor-pointer border-0"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-[#d1d5db]">Sombra suave</span>
                <ToggleSwitch
                  checked={cameraConfig.shadow}
                  onChange={(shadow) => onCameraChange({ shadow })}
                  label="Sombra de cámara"
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs text-[#d1d5db]">
                  <FlipHorizontal2 className="w-3.5 h-3.5 text-[#98a1ae]" />
                  Efecto espejo
                </span>
                <ToggleSwitch
                  checked={cameraConfig.mirror}
                  onChange={(mirror) => onCameraChange({ mirror })}
                  label="Invertir cámara horizontalmente"
                />
              </div>
            </section>
          </div>
        )}

        {/* ======================== AUDIO ======================== */}
        {activeTab === 'audio' && (
          <div className="divide-y divide-white/[0.07]">
            {/* Microphone Controls */}
            <section className="p-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Mic
                    className={`w-4 h-4 ${
                      audioConfig.micEnabled ? 'text-[#22c55e]' : 'text-[#697280]'
                    }`}
                  />
                  <div>
                    <h3 className="text-xs font-medium text-[#d1d5db]">Micrófono</h3>
                    <p className="text-[11px] text-[#697280]">
                      {audioConfig.micEnabled
                        ? hasMicStream
                          ? 'Capturando audio'
                          : 'Se activará al grabar'
                        : 'Silenciado'}
                    </p>
                  </div>
                </div>
                <ToggleSwitch
                  checked={audioConfig.micEnabled}
                  onChange={(micEnabled) => onAudioChange({ micEnabled })}
                  label="Activar micrófono"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <select
                  value={audioConfig.micDeviceId}
                  onChange={(e) => onAudioChange({ micDeviceId: e.target.value })}
                  aria-label="Seleccionar micrófono"
                  className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-[#0e1013] ring-1 ring-white/10 text-xs text-white focus:outline-none focus:ring-[#4c8df6]"
                >
                  {audioDevices.length === 0 ? (
                    <option value="">Micrófono predeterminado</option>
                  ) : (
                    audioDevices.map((d, i) => (
                      <option key={d.deviceId || i} value={d.deviceId}>
                        {d.label || `Micrófono ${i + 1}`}
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  onClick={onRefreshDevices}
                  title="Actualizar micrófonos"
                  aria-label="Actualizar micrófonos"
                  className="p-2 rounded-lg bg-[#0e1013] ring-1 ring-white/10 text-[#98a1ae] hover:text-white transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-[#98a1ae]">Nivel de entrada</span>
                  <span className="font-mono tabular-nums text-[#f1f3f6]">
                    {Math.round(audioConfig.micGain * 100)}%
                  </span>
                </div>
                <LevelMeter level={micLevel} active={audioConfig.micEnabled && hasMicStream} />
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={audioConfig.micGain}
                  onChange={(e) => onAudioChange({ micGain: Number(e.target.value) })}
                  className="studio-slider"
                />
              </div>

              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#d1d5db]">Cancelación de eco</span>
                  <ToggleSwitch
                    checked={audioConfig.echoCancellation}
                    onChange={(echoCancellation) => onAudioChange({ echoCancellation })}
                    label="Cancelación de eco"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#d1d5db]">Supresión de ruido</span>
                  <ToggleSwitch
                    checked={audioConfig.noiseSuppression}
                    onChange={(noiseSuppression) => onAudioChange({ noiseSuppression })}
                    label="Supresión de ruido"
                  />
                </div>
              </div>
            </section>

            {/* System Audio Controls */}
            <section className="p-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {audioConfig.systemEnabled ? (
                    <Volume2 className="w-4 h-4 text-[#4c8df6]" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-[#697280]" />
                  )}
                  <div>
                    <h3 className="text-xs font-medium text-[#d1d5db]">Audio del equipo</h3>
                    <p className="text-[11px] text-[#697280]">
                      {hasScreenAudio
                        ? 'Pista de sistema conectada'
                        : 'Activa "Compartir audio" al elegir fuente'}
                    </p>
                  </div>
                </div>
                <ToggleSwitch
                  checked={audioConfig.systemEnabled}
                  onChange={(systemEnabled) => onAudioChange({ systemEnabled })}
                  label="Activar audio del sistema"
                />
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-[#98a1ae]">Ganancia del sistema</span>
                  <span className="font-mono tabular-nums text-[#f1f3f6]">
                    {Math.round(audioConfig.systemGain * 100)}%
                  </span>
                </div>
                <LevelMeter
                  level={systemLevel}
                  active={audioConfig.systemEnabled && hasScreenAudio}
                />
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={audioConfig.systemGain}
                  onChange={(e) => onAudioChange({ systemGain: Number(e.target.value) })}
                  className="studio-slider"
                />
              </div>

              {!hasScreenAudio && hasScreenStream && (
                <p className="text-[11px] leading-relaxed text-[#d9a441] bg-[#d9a441]/10 rounded-lg px-3 py-2">
                  La fuente actual se compartió sin audio. Vuelve a compartir marcando la casilla de audio del sistema o pestaña.
                </p>
              )}
            </section>
          </div>
        )}

        {/* ======================== EXPORTAR ======================== */}
        {activeTab === 'export' && (
          <div className="divide-y divide-white/[0.07]">
            {!activeRecording ? (
              <div className="p-6 text-center space-y-2">
                <SlidersHorizontal className="w-5 h-5 text-[#697280] mx-auto" />
                <p className="text-sm font-medium text-[#d1d5db]">Sin grabaciones todavía</p>
                <p className="text-xs text-[#697280] leading-relaxed">
                  Al detener una grabación aparecerá aquí lista para exportar a MP4, WebM, MOV, MKV, AVI, GIF o MP3.
                </p>
              </div>
            ) : (
              <>
                <section className="p-4 space-y-3">
                  <label className="text-xs font-medium text-[#d1d5db]">
                    Grabación seleccionada
                  </label>
                  <select
                    value={activeRecording.id}
                    onChange={(e) => setSelectedRecId(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg bg-[#0e1013] ring-1 ring-white/10 text-xs text-white focus:outline-none focus:ring-[#4c8df6]"
                  >
                    {recordings.map((rec) => (
                      <option key={rec.id} value={rec.id}>
                        {rec.title} ({formatDuration(rec.durationSec)})
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenPreviewModal(activeRecording)}
                      className="w-24 aspect-video rounded-md overflow-hidden bg-[#0e1013] ring-1 ring-white/10 shrink-0 cursor-pointer hover:ring-[#4c8df6]"
                    >
                      {activeRecording.thumbnailDataUrl && (
                        <img
                          src={activeRecording.thumbnailDataUrl}
                          alt={activeRecording.title}
                          className="w-full h-full object-cover"
                        />
                      )}
                    </button>
                    <div className="min-w-0 text-[11px] text-[#98a1ae] space-y-1">
                      <p className="text-xs font-medium text-[#f1f3f6] truncate">
                        {activeRecording.title}
                      </p>
                      <p className="font-mono tabular-nums">
                        {formatDuration(activeRecording.durationSec)} ·{' '}
                        {activeRecording.width}×{activeRecording.height}
                      </p>
                      <p className="font-mono tabular-nums">
                        {formatBytes(activeRecording.sizeBytes)} ·{' '}
                        {activeRecording.nativeExt.toUpperCase()}
                      </p>
                    </div>
                  </div>
                </section>

                <section className="p-4 space-y-2.5">
                  <h3 className="text-xs font-medium text-[#d1d5db]">Formato de exportación</h3>
                  <div className="space-y-1">
                    {EXPORT_FORMATS.map((fmt) => {
                      const available =
                        ffmpegAvailable || fmt.id === activeRecording.nativeExt;
                      const active = exportFormat === fmt.id;
                      return (
                        <button
                          key={fmt.id}
                          type="button"
                          disabled={!available}
                          onClick={() => setExportFormat(fmt.id)}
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
                          {active && <Check className="w-4 h-4 text-[#4c8df6] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="p-4 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-[11px] text-[#98a1ae]">Calidad</label>
                      <select
                        value={exportQuality}
                        onChange={(e) =>
                          setExportQuality(e.target.value as ExportQuality)
                        }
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
                        value={exportResolution}
                        onChange={(e) =>
                          setExportResolution(e.target.value as ExportResolution)
                        }
                        disabled={exportFormat === 'mp3'}
                        className="w-full px-2.5 py-2 rounded-lg bg-[#0e1013] ring-1 ring-white/10 text-xs text-white focus:outline-none focus:ring-[#4c8df6] disabled:opacity-40"
                      >
                        <option value="source">Original</option>
                        <option value="1080">1080p</option>
                        <option value="720">720p</option>
                        <option value="480">480p</option>
                      </select>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={handleExport}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#f1f3f6] text-[#0e1013] text-xs font-semibold hover:bg-white transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {isExporting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        {exportStatus || 'Convirtiendo…'}
                      </>
                    ) : (
                      <>
                        <Download className="w-4 h-4" />
                        Exportar como {exportFormat.toUpperCase()}
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const name = `${sanitizeFilename(activeRecording.title)}.${activeRecording.nativeExt}`;
                      triggerBlobDownload(activeRecording.blob, name);
                      onToast(`Descargado original: ${name}`, 'success');
                    }}
                    className="w-full py-2 text-xs text-[#98a1ae] hover:text-white transition-colors cursor-pointer"
                  >
                    Descargar captura original ({activeRecording.nativeExt.toUpperCase()})
                  </button>
                </section>
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
