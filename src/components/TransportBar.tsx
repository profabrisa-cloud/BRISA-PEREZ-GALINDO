import React, { useEffect, useRef, useState } from 'react';
import {
  AppWindow,
  Camera,
  CameraOff,
  ChevronUp,
  Crop,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Pause,
  Play,
  Square,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { CanvasSettings, CaptureMode, RecordingState } from '../types/studio';
import { CANVAS_DIMENSIONS } from '../types/studio';
import { formatDuration } from '../utils/storage';

interface TransportBarProps {
  recordingState: RecordingState;
  elapsedSeconds: number;
  hasScreenStream: boolean;
  captureMode: CaptureMode;
  cameraEnabled: boolean;
  micEnabled: boolean;
  systemEnabled: boolean;
  canvasSettings: CanvasSettings;
  onStartRecording: () => void;
  onPauseResume: () => void;
  onStopRecording: () => void;
  onSelectScreenMode: (mode: CaptureMode) => void;
  onStopScreen: () => void;
  onToggleCamera: () => void;
  onToggleMic: () => void;
  onToggleSystemAudio: () => void;
  onCycleCountdown: () => void;
}

export const TransportBar: React.FC<TransportBarProps> = ({
  recordingState,
  elapsedSeconds,
  hasScreenStream,
  captureMode,
  cameraEnabled,
  micEnabled,
  systemEnabled,
  canvasSettings,
  onStartRecording,
  onPauseResume,
  onStopRecording,
  onSelectScreenMode,
  onStopScreen,
  onToggleCamera,
  onToggleMic,
  onToggleSystemAudio,
  onCycleCountdown,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  const dims = CANVAS_DIMENSIONS[canvasSettings.resolution][canvasSettings.aspect];
  const isActive = recordingState === 'recording' || recordingState === 'paused';

  const modeLabel =
    captureMode === 'window'
      ? 'Ventana'
      : captureMode === 'region'
      ? 'Área libre'
      : captureMode === 'camera-only'
      ? 'Solo cámara'
      : 'Pantalla';

  return (
    <div className="shrink-0 h-16 px-4 lg:px-6 bg-[#15181d] border-t border-white/[0.08] flex items-center justify-between gap-4">
      {/* Left: Quick Source Toggles */}
      <div className="flex items-center gap-1.5">
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            title="Elegir fuente de pantalla, ventana o área"
            aria-label="Elegir fuente de pantalla"
            aria-expanded={menuOpen}
            className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              hasScreenStream
                ? 'bg-[#4c8df6]/18 text-[#93c0ff] ring-1 ring-[#4c8df6]/40'
                : 'bg-[#1c2026] text-[#98a1ae] hover:text-white hover:bg-[#242932]'
            }`}
          >
            {captureMode === 'window' ? (
              <AppWindow className="w-4 h-4 shrink-0" />
            ) : captureMode === 'region' ? (
              <Crop className="w-4 h-4 shrink-0" />
            ) : (
              <Monitor className="w-4 h-4 shrink-0" />
            )}
            <span className="hidden sm:inline">{modeLabel}</span>
            <ChevronUp
              className={`w-3.5 h-3.5 transition-transform ${menuOpen ? 'rotate-180' : ''}`}
            />
          </button>

          {menuOpen && (
            <div className="absolute bottom-11 left-0 z-50 w-56 p-1.5 rounded-xl bg-[#1c2026] ring-1 ring-white/15 shadow-2xl space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onSelectScreenMode('screen');
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[#f1f3f6] hover:bg-white/[0.08] transition-colors cursor-pointer text-left"
              >
                <Monitor className="w-4 h-4 text-[#4c8df6] shrink-0" />
                Pantalla completa
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onSelectScreenMode('window');
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[#f1f3f6] hover:bg-white/[0.08] transition-colors cursor-pointer text-left"
              >
                <AppWindow className="w-4 h-4 text-[#4c8df6] shrink-0" />
                Ventana de aplicación
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onSelectScreenMode('region');
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[#f1f3f6] hover:bg-white/[0.08] transition-colors cursor-pointer text-left"
              >
                <Crop className="w-4 h-4 text-[#4c8df6] shrink-0" />
                Área personalizada
              </button>
              {hasScreenStream && (
                <>
                  <div className="my-1 border-t border-white/[0.08]" />
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onStopScreen();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[#ff8f93] hover:bg-[#e5484d]/12 transition-colors cursor-pointer text-left"
                  >
                    <MonitorOff className="w-4 h-4 shrink-0" />
                    Detener captura de pantalla
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleCamera}
          title={cameraEnabled ? 'Ocultar cámara' : 'Activar cámara'}
          aria-label="Alternar cámara"
          className={`inline-flex items-center justify-center h-9 w-9 rounded-lg transition-colors cursor-pointer ${
            cameraEnabled
              ? 'bg-white/14 text-white ring-1 ring-white/20'
              : 'bg-[#1c2026] text-[#98a1ae] hover:text-white hover:bg-[#242932]'
          }`}
        >
          {cameraEnabled ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={onToggleMic}
          title={micEnabled ? 'Silenciar micrófono (Alt+M)' : 'Activar micrófono (Alt+M)'}
          aria-label="Alternar micrófono"
          className={`inline-flex items-center justify-center h-9 w-9 rounded-lg transition-colors cursor-pointer ${
            micEnabled
              ? 'bg-white/14 text-white ring-1 ring-white/20'
              : 'bg-[#e5484d]/18 text-[#ff8f93] ring-1 ring-[#e5484d]/35'
          }`}
        >
          {micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={onToggleSystemAudio}
          title={systemEnabled ? 'Silenciar audio del equipo' : 'Activar audio del equipo'}
          aria-label="Alternar audio del equipo"
          className={`inline-flex items-center justify-center h-9 w-9 rounded-lg transition-colors cursor-pointer ${
            systemEnabled
              ? 'bg-white/14 text-white ring-1 ring-white/20'
              : 'bg-[#1c2026] text-[#98a1ae] hover:text-white hover:bg-[#242932]'
          }`}
        >
          {systemEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
        </button>
      </div>

      {/* Center: Primary Transport Controls */}
      <div className="flex items-center gap-3">
        {!isActive ? (
          <button
            type="button"
            disabled={recordingState === 'countdown'}
            onClick={onStartRecording}
            className="inline-flex items-center gap-2.5 h-10 px-5 rounded-full bg-[#e5484d] hover:bg-[#f2555a] text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-white" />
            {recordingState === 'countdown' ? 'Preparando…' : 'Grabar'}
          </button>
        ) : (
          <div className="flex items-center gap-2">
            {/* Live recording telemetry readout */}
            <div className="flex items-center gap-2 pr-2">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  recordingState === 'recording'
                    ? 'bg-[#e5484d] animate-pulse'
                    : 'bg-[#f59e0b]'
                }`}
              />
              <span className="font-mono text-sm tabular-nums text-white min-w-[46px]">
                {formatDuration(elapsedSeconds)}
              </span>
              <span className="hidden md:inline text-xs text-[#98a1ae]">
                {recordingState === 'recording' ? 'Grabando' : 'En pausa'}
              </span>
            </div>

            <button
              type="button"
              onClick={onPauseResume}
              title={
                recordingState === 'recording'
                  ? 'Pausar grabación (Alt+P)'
                  : 'Reanudar grabación (Alt+P)'
              }
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#222730] hover:bg-[#2c333f] text-white text-xs font-medium ring-1 ring-white/12 transition-colors cursor-pointer whitespace-nowrap"
            >
              {recordingState === 'recording' ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  Pausar
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Reanudar
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onStopRecording}
              title="Detener y guardar (Alt+R)"
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#e5484d] hover:bg-[#f2555a] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Detener
            </button>
          </div>
        )}
      </div>

      {/* Right: Countdown & Resolution Info */}
      <div className="hidden sm:flex items-center gap-3 text-xs text-[#98a1ae]">
        <button
          type="button"
          onClick={onCycleCountdown}
          disabled={isActive}
          title="Cuenta regresiva antes de grabar"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md hover:bg-white/[0.06] text-[#d1d5db] font-mono tabular-nums transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
        >
          <Timer className="w-3.5 h-3.5 text-[#98a1ae]" />
          {canvasSettings.countdownSeconds === 0
            ? 'Sin espera'
            : `${canvasSettings.countdownSeconds}s`}
        </button>

        <span className="text-white/15">|</span>

        <span className="font-mono tabular-nums whitespace-nowrap">
          {dims.w}×{dims.h} · {canvasSettings.fps} fps
        </span>
      </div>
    </div>
  );
};
