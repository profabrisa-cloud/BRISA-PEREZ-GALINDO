import React, { useEffect, useRef, useState } from 'react';
import {
  AppWindow,
  Camera,
  Check,
  Crop,
  ExternalLink,
  Maximize2,
  Monitor,
  Move,
  RotateCcw,
} from 'lucide-react';
import type {
  CameraConfig,
  CanvasSettings,
  CaptureMode,
  NormalizedRect,
  RecordingState,
} from '../types/studio';
import { CAMERA_ASPECT_RATIOS, CANVAS_DIMENSIONS } from '../types/studio';
import { traceCameraMaskPath } from '../utils/maskPaths';

interface StudioStageProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  screenVideoRef: React.RefObject<HTMLVideoElement | null>;
  cameraVideoRef: React.RefObject<HTMLVideoElement | null>;
  captureMode: CaptureMode;
  hasScreenStream: boolean;
  hasCameraStream: boolean;
  screenVideoSize: { width: number; height: number };
  cameraConfig: CameraConfig;
  canvasSettings: CanvasSettings;
  cropRect: NormalizedRect;
  isEditingRegion: boolean;
  recordingState: RecordingState;
  countdownValue: number | null;
  onCameraChange: (patch: Partial<CameraConfig>) => void;
  onCropRectChange: (rect: NormalizedRect) => void;
  onFinishRegionEdit: () => void;
  onStartScreenShare: (modeOverride?: CaptureMode) => void;
  onEnableCamera: () => void;
  displayCaptureBlocked: boolean;
  displayCaptureMessage: string;
}

type DragMode =
  | { type: 'cam-move'; startX: number; startY: number; origX: number; origY: number }
  | {
      type: 'cam-resize';
      corner: 'nw' | 'ne' | 'sw' | 'se';
      startX: number;
      startY: number;
      origScale: number;
      origCenterX: number;
      origCenterY: number;
    }
  | {
      type: 'crop-move';
      startX: number;
      startY: number;
      orig: NormalizedRect;
    }
  | {
      type: 'crop-resize';
      corner: 'nw' | 'ne' | 'sw' | 'se';
      startX: number;
      startY: number;
      orig: NormalizedRect;
    };

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  mirror = false
): void {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return;

  const videoRatio = vw / vh;
  const boxRatio = dw / dh;

  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;

  if (videoRatio > boxRatio) {
    sw = vh * boxRatio;
    sx = (vw - sw) / 2;
  } else {
    sh = vw / boxRatio;
    sy = (vh - sh) / 2;
  }

  ctx.save();
  if (mirror) {
    ctx.translate(dx + dw / 2, dy + dh / 2);
    ctx.scale(-1, 1);
    ctx.drawImage(video, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
  } else {
    ctx.drawImage(video, sx, sy, sw, sh, dx, dy, dw, dh);
  }
  ctx.restore();
}

export const StudioStage: React.FC<StudioStageProps> = ({
  canvasRef,
  screenVideoRef,
  cameraVideoRef,
  captureMode,
  hasScreenStream,
  hasCameraStream,
  screenVideoSize,
  cameraConfig,
  canvasSettings,
  cropRect,
  isEditingRegion,
  recordingState,
  countdownValue,
  onCameraChange,
  onCropRectChange,
  onFinishRegionEdit,
  onStartScreenShare,
  onEnableCamera,
  displayCaptureBlocked,
  displayCaptureMessage,
}) => {
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [snapGuides, setSnapGuides] = useState<{ x: number | null; y: number | null }>({
    x: null,
    y: null,
  });
  const [isHoveringCam, setIsHoveringCam] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [cropAspectLock, setCropAspectLock] = useState<number | null>(null);

  const dims = CANVAS_DIMENSIONS[canvasSettings.resolution][canvasSettings.aspect];

  // Store latest props in refs so the rAF loop stays silky smooth at 60fps without restarting
  const latestRef = useRef({
    captureMode,
    hasScreenStream,
    hasCameraStream,
    cameraConfig,
    canvasSettings,
    cropRect,
    isEditingRegion,
    dims,
  });

  latestRef.current = {
    captureMode,
    hasScreenStream,
    hasCameraStream,
    cameraConfig,
    canvasSettings,
    cropRect,
    isEditingRegion,
    dims,
  };

  // Keep canvas intrinsic resolution synced
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (canvas.width !== dims.w || canvas.height !== dims.h) {
      canvas.width = dims.w;
      canvas.height = dims.h;
    }
  }, [canvasRef, dims.w, dims.h]);

  // Continuous real-time Canvas 2D compositor loop
  useEffect(() => {
    let rafId = 0;

    const renderFrame = () => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d', { alpha: false });
      if (canvas && ctx) {
        const {
          captureMode: mode,
          hasScreenStream: hasScreen,
          hasCameraStream: hasCam,
          cameraConfig: cam,
          canvasSettings: settings,
          cropRect: crop,
          isEditingRegion: editingCrop,
          dims: outDims,
        } = latestRef.current;

        const cw = outDims.w;
        const ch = outDims.h;

        // 1. Background studio fill
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.fillStyle = settings.backgroundColor;
        ctx.fillRect(0, 0, cw, ch);
        ctx.restore();

        // 2. Screen / window / cropped region video
        const screenVid = screenVideoRef.current;
        if (
          hasScreen &&
          mode !== 'camera-only' &&
          screenVid &&
          screenVid.readyState >= 2 &&
          screenVid.videoWidth > 0
        ) {
          const vw = screenVid.videoWidth;
          const vh = screenVid.videoHeight;

          const useCrop = mode === 'region' && !editingCrop;
          const sx = useCrop ? crop.x * vw : 0;
          const sy = useCrop ? crop.y * vh : 0;
          const sw = useCrop ? Math.max(16, crop.width * vw) : vw;
          const sh = useCrop ? Math.max(16, crop.height * vh) : vh;

          const srcRatio = sw / sh;
          const dstRatio = cw / ch;
          let dw = cw;
          let dh = ch;
          let dx = 0;
          let dy = 0;

          if (srcRatio > dstRatio) {
            dw = cw;
            dh = cw / srcRatio;
            dy = (ch - dh) / 2;
          } else {
            dh = ch;
            dw = ch * srcRatio;
            dx = (cw - dw) / 2;
          }

          ctx.drawImage(screenVid, sx, sy, sw, sh, dx, dy, dw, dh);
        }

        // 3. Camera layer with custom mask, opacity, mirror, border & shadow
        const camVid = cameraVideoRef.current;
        const showCam = cam.enabled && !editingCrop;
        if (showCam) {
          const camW = cw * cam.scale;
          const camRatio = CAMERA_ASPECT_RATIOS[cam.aspect];
          const camH = camW / camRatio;
          const camX = cam.x * cw - camW / 2;
          const camY = cam.y * ch - camH / 2;
          const borderPx = (cam.borderWidth / 1080) * Math.min(cw, ch);

          // Drop shadow pass (outside mask clip)
          if (cam.shadow) {
            ctx.save();
            ctx.globalAlpha = cam.opacity * 0.55;
            ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
            ctx.shadowBlur = Math.max(18, Math.min(cw, ch) * 0.032);
            ctx.shadowOffsetX = 0;
            ctx.shadowOffsetY = Math.max(6, Math.min(cw, ch) * 0.012);
            traceCameraMaskPath(ctx, cam, camX, camY, camW, camH);
            ctx.fillStyle = '#000000';
            ctx.fill();
            ctx.restore();
          }

          // Masked video fill pass
          ctx.save();
          ctx.globalAlpha = cam.opacity;
          traceCameraMaskPath(ctx, cam, camX, camY, camW, camH);
          ctx.clip();

          if (hasCam && camVid && camVid.readyState >= 2 && camVid.videoWidth > 0) {
            drawCoverImage(ctx, camVid, camX, camY, camW, camH, cam.mirror);
          } else {
            // Subtle preview silhouette when camera mask is previewed before camera permission is granted
            const grad = ctx.createLinearGradient(camX, camY, camX + camW, camY + camH);
            grad.addColorStop(0, '#262d38');
            grad.addColorStop(1, '#181c23');
            ctx.fillStyle = grad;
            ctx.fillRect(camX, camY, camW, camH);
          }
          ctx.restore();

          // Optional crisp border along the exact mask geometry
          if (borderPx > 0.2) {
            ctx.save();
            ctx.globalAlpha = cam.opacity;
            traceCameraMaskPath(ctx, cam, camX, camY, camW, camH);
            ctx.lineWidth = borderPx * 2;
            ctx.lineJoin = 'round';
            ctx.strokeStyle = cam.borderColor;
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [canvasRef, screenVideoRef, cameraVideoRef]);

  // Camera overlay box metrics in percentage of canvas frame for interactive DOM handles
  const camWidthPct = cameraConfig.scale * 100;
  const canvasRatio = dims.w / dims.h;
  const camRatio = CAMERA_ASPECT_RATIOS[cameraConfig.aspect];
  const camHeightPct = (camWidthPct * canvasRatio) / camRatio;
  const camLeftPct = cameraConfig.x * 100 - camWidthPct / 2;
  const camTopPct = cameraConfig.y * 100 - camHeightPct / 2;

  const dragStateRef = useRef<DragMode | null>(null);

  const handleCameraPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isEditingRegion) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      type: 'cam-move',
      startX: e.clientX,
      startY: e.clientY,
      origX: cameraConfig.x,
      origY: cameraConfig.y,
    };
    setIsDragging(true);
  };

  const handleCameraResizeDown = (
    corner: 'nw' | 'ne' | 'sw' | 'se',
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      type: 'cam-resize',
      corner,
      startX: e.clientX,
      startY: e.clientY,
      origScale: cameraConfig.scale,
      origCenterX: cameraConfig.x,
      origCenterY: cameraConfig.y,
    };
    setIsDragging(true);
  };

  const handleCropPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      type: 'crop-move',
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...cropRect },
    };
    setIsDragging(true);
  };

  const handleCropResizeDown = (
    corner: 'nw' | 'ne' | 'sw' | 'se',
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      type: 'crop-resize',
      corner,
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...cropRect },
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragStateRef.current;
    const frame = frameRef.current;
    if (!drag || !frame) return;

    const rect = frame.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dx = (e.clientX - drag.startX) / rect.width;
    const dy = (e.clientY - drag.startY) / rect.height;

    if (drag.type === 'cam-move') {
      let nx = drag.origX + dx;
      let ny = drag.origY + dy;

      const halfW = cameraConfig.scale / 2;
      const halfH = (cameraConfig.scale * canvasRatio) / camRatio / 2;

      // Allow camera to move freely across the entire screen while keeping at least part inside
      nx = clamp(nx, 0.04, 0.96);
      ny = clamp(ny, 0.04, 0.96);

      let guideX: number | null = null;
      let guideY: number | null = null;

      if (canvasSettings.snapToGuides) {
        const snapThreshold = 0.018;
        const xTargets = [
          { val: 0.5, guide: 50 },
          { val: halfW + 0.03, guide: (halfW + 0.03) * 100 },
          { val: 1 - halfW - 0.03, guide: (1 - halfW - 0.03) * 100 },
        ];
        const yTargets = [
          { val: 0.5, guide: 50 },
          { val: halfH + 0.04, guide: (halfH + 0.04) * 100 },
          { val: 1 - halfH - 0.04, guide: (1 - halfH - 0.04) * 100 },
        ];

        for (const t of xTargets) {
          if (Math.abs(nx - t.val) < snapThreshold) {
            nx = t.val;
            guideX = t.guide;
            break;
          }
        }
        for (const t of yTargets) {
          if (Math.abs(ny - t.val) < snapThreshold) {
            ny = t.val;
            guideY = t.guide;
            break;
          }
        }
      }

      setSnapGuides({ x: guideX, y: guideY });
      onCameraChange({ x: Number(nx.toFixed(4)), y: Number(ny.toFixed(4)) });
      return;
    }

    if (drag.type === 'cam-resize') {
      const signX = drag.corner === 'ne' || drag.corner === 'se' ? 1 : -1;
      const signY = drag.corner === 'sw' || drag.corner === 'se' ? 1 : -1;
      const delta = (dx * signX + dy * signY) * 0.9;
      const nextScale = clamp(drag.origScale + delta, 0.1, 0.65);
      onCameraChange({ scale: Number(nextScale.toFixed(4)) });
      return;
    }

    if (drag.type === 'crop-move') {
      const nx = clamp(drag.orig.x + dx, 0, 1 - drag.orig.width);
      const ny = clamp(drag.orig.y + dy, 0, 1 - drag.orig.height);
      onCropRectChange({
        ...drag.orig,
        x: Number(nx.toFixed(4)),
        y: Number(ny.toFixed(4)),
      });
      return;
    }

    if (drag.type === 'crop-resize') {
      let { x, y, width, height } = drag.orig;
      const right = x + width;
      const bottom = y + height;

      if (drag.corner === 'nw' || drag.corner === 'sw') {
        x = clamp(drag.orig.x + dx, 0, right - 0.12);
        width = right - x;
      } else {
        width = clamp(drag.orig.width + dx, 0.12, 1 - x);
      }

      if (drag.corner === 'nw' || drag.corner === 'ne') {
        y = clamp(drag.orig.y + dy, 0, bottom - 0.12);
        height = bottom - y;
      } else {
        height = clamp(drag.orig.height + dy, 0.12, 1 - y);
      }

      if (cropAspectLock && screenVideoSize.width > 0 && screenVideoSize.height > 0) {
        const srcRatio = screenVideoSize.width / screenVideoSize.height;
        const desiredH = (width * srcRatio) / cropAspectLock;
        if (y + desiredH <= 1 && desiredH >= 0.12) {
          height = desiredH;
        } else {
          height = clamp(height, 0.12, 1 - y);
          width = clamp((height * cropAspectLock) / srcRatio, 0.12, 1 - x);
        }
      }

      onCropRectChange({
        x: Number(x.toFixed(4)),
        y: Number(y.toFixed(4)),
        width: Number(width.toFixed(4)),
        height: Number(height.toFixed(4)),
      });
    }
  };

  const handlePointerUp = () => {
    dragStateRef.current = null;
    setIsDragging(false);
    setSnapGuides({ x: null, y: null });
  };

  const applyCropPreset = (ratio: number | null) => {
    setCropAspectLock(ratio);
    if (!ratio) return;
    const srcRatio =
      screenVideoSize.width > 0 && screenVideoSize.height > 0
        ? screenVideoSize.width / screenVideoSize.height
        : 16 / 9;

    let width = 0.72;
    let height = (width * srcRatio) / ratio;
    if (height > 0.8) {
      height = 0.8;
      width = (height * ratio) / srcRatio;
    }
    if (width > 0.9) {
      width = 0.9;
      height = (width * srcRatio) / ratio;
    }
    onCropRectChange({
      x: Number(((1 - width) / 2).toFixed(4)),
      y: Number(((1 - height) / 2).toFixed(4)),
      width: Number(width.toFixed(4)),
      height: Number(height.toFixed(4)),
    });
  };

  const handleToggleFullscreen = () => {
    const el = stageContainerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const showEmptyPrompt =
    !hasScreenStream &&
    captureMode !== 'camera-only' &&
    recordingState === 'idle' &&
    !isEditingRegion;

  const cropPixelW = Math.round(cropRect.width * (screenVideoSize.width || dims.w));
  const cropPixelH = Math.round(cropRect.height * (screenVideoSize.height || dims.h));

  return (
    <div
      ref={stageContainerRef}
      className="relative flex-1 min-h-0 flex items-center justify-center p-4 lg:p-7 studio-stage-grid overflow-hidden select-none"
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      {/* Fullscreen stage utility button */}
      <button
        type="button"
        onClick={handleToggleFullscreen}
        title="Ver lienzo en pantalla completa"
        aria-label="Pantalla completa del lienzo"
        className="absolute top-3.5 right-4 z-20 p-2 rounded-lg text-[#98a1ae] hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4c8df6]"
      >
        <Maximize2 className="w-4 h-4" />
      </button>

      {/* Canvas wrapper maintaining exact output aspect ratio */}
      <div
        ref={frameRef}
        className="relative w-full max-w-full max-h-full shadow-[0_24px_80px_rgba(0,0,0,0.65)] ring-1 ring-white/10 rounded-lg overflow-hidden bg-[#111419]"
        style={{
          aspectRatio: `${dims.w} / ${dims.h}`,
          maxWidth: `min(100%, calc((100vh - 180px) * ${dims.w / dims.h}))`,
        }}
      >
        <canvas
          ref={canvasRef}
          className="block w-full h-full object-contain"
        />

        {/* Quiet framing guide & quick start actions when idle without screen source */}
        {showEmptyPrompt && (
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-6 text-center">
            <div className="pointer-events-auto max-w-lg flex flex-col items-center gap-4">
              <div className="space-y-1.5">
                <h2 className="font-display text-xl lg:text-2xl font-semibold tracking-tight text-white">
                  Prepara tu encuadre
                </h2>
                <p className="text-sm text-[#98a1ae] leading-relaxed">
                  Elige si deseas capturar tu pantalla completa, una ventana o un área personalizada. También puedes activar la cámara con su máscara.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onStartScreenShare('screen')}
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-[#f1f3f6] text-[#0e1013] text-xs font-semibold hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Monitor className="w-4 h-4" />
                  Pantalla
                </button>
                <button
                  type="button"
                  onClick={() => onStartScreenShare('window')}
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-[#1c2026] text-[#f1f3f6] ring-1 ring-white/15 text-xs font-medium hover:bg-[#242932] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <AppWindow className="w-4 h-4" />
                  Ventana
                </button>
                <button
                  type="button"
                  onClick={() => onStartScreenShare('region')}
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-[#1c2026] text-[#f1f3f6] ring-1 ring-white/15 text-xs font-medium hover:bg-[#242932] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Crop className="w-4 h-4" />
                  Área personalizada
                </button>
                {!hasCameraStream && (
                  <button
                    type="button"
                    onClick={onEnableCamera}
                    className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-[#1c2026] text-[#d1d5db] ring-1 ring-white/10 text-xs font-medium hover:bg-[#242932] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    Cámara
                  </button>
                )}
              </div>

              {displayCaptureBlocked && (
                <div className="mt-1 max-w-md rounded-lg bg-[#1c2026]/95 ring-1 ring-[#f59e0b]/40 px-4 py-3 text-left space-y-2">
                  <p className="text-xs text-[#f6d089] leading-relaxed">
                    {displayCaptureMessage}
                  </p>
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-white hover:text-[#93c0ff] underline underline-offset-4"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Abrir en pestaña independiente
                  </a>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Empty camera-only prompt if user chose Solo cámara without granting camera */}
        {captureMode === 'camera-only' && !hasCameraStream && recordingState === 'idle' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-6 text-center">
            <div className="pointer-events-auto max-w-sm flex flex-col items-center gap-3.5">
              <p className="text-sm text-[#98a1ae]">
                Activa tu cámara para previsualizar el encuadre con la máscara seleccionada.
              </p>
              <button
                type="button"
                onClick={onEnableCamera}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#f1f3f6] text-[#0e1013] text-sm font-medium hover:bg-white transition-colors whitespace-nowrap cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                Activar cámara
              </button>
            </div>
          </div>
        )}

        {/* Snap alignment guides while dragging camera */}
        {snapGuides.x !== null && (
          <div
            className="pointer-events-none absolute top-0 bottom-0 w-px bg-[#4c8df6]/85 z-20"
            style={{ left: `${snapGuides.x}%` }}
          />
        )}
        {snapGuides.y !== null && (
          <div
            className="pointer-events-none absolute left-0 right-0 h-px bg-[#4c8df6]/85 z-20"
            style={{ top: `${snapGuides.y}%` }}
          />
        )}

        {/* Interactive Camera Drag & Resize Overlay */}
        {cameraConfig.enabled && !isEditingRegion && (
          <div
            onPointerDown={handleCameraPointerDown}
            onPointerEnter={() => setIsHoveringCam(true)}
            onPointerLeave={() => setIsHoveringCam(false)}
            className={`absolute z-10 cursor-move group transition-shadow ${
              isHoveringCam || isDragging
                ? 'ring-1 ring-[#4c8df6] shadow-[0_0_0_1px_rgba(76,141,246,0.3)]'
                : 'ring-1 ring-transparent'
            }`}
            style={{
              left: `${camLeftPct}%`,
              top: `${camTopPct}%`,
              width: `${camWidthPct}%`,
              height: `${camHeightPct}%`,
            }}
            aria-label="Arrastrar cámara"
          >
            {/* Subtle indicator label when hovering/dragging camera */}
            {(isHoveringCam || isDragging) && (
              <div className="pointer-events-none absolute -top-7 left-0 inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#0e1013]/90 ring-1 ring-white/15 text-[11px] font-mono tabular-nums text-[#f1f3f6] whitespace-nowrap">
                <Move className="w-3 h-3 text-[#4c8df6]" />
                {Math.round(cameraConfig.scale * 100)}% · {Math.round(cameraConfig.opacity * 100)}%
              </div>
            )}

            {/* Label if camera stream is not connected yet */}
            {!hasCameraStream && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <span className="text-[11px] font-medium text-[#d1d5db] bg-black/55 px-2 py-1 rounded">
                  Vista previa de máscara
                </span>
              </div>
            )}

            {/* Four interactive corner resize handles */}
            {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => {
              const pos =
                corner === 'nw'
                  ? '-top-1.5 -left-1.5 cursor-nwse-resize'
                  : corner === 'ne'
                  ? '-top-1.5 -right-1.5 cursor-nesw-resize'
                  : corner === 'sw'
                  ? '-bottom-1.5 -left-1.5 cursor-nesw-resize'
                  : '-bottom-1.5 -right-1.5 cursor-nwse-resize';

              return (
                <button
                  key={corner}
                  type="button"
                  onPointerDown={(e) => handleCameraResizeDown(corner, e)}
                  aria-label="Redimensionar cámara"
                  className={`absolute ${pos} w-3.5 h-3.5 rounded-full bg-white border-2 border-[#4c8df6] shadow-md transition-opacity ${
                    isHoveringCam || isDragging ? 'opacity-100' : 'opacity-0 focus-visible:opacity-100'
                  }`}
                />
              );
            })}
          </div>
        )}

        {/* Interactive Custom Region Crop Editor */}
        {isEditingRegion && hasScreenStream && (
          <div className="absolute inset-0 z-30">
            {/* Darkened frame mask using massive box-shadow on the crop cutout */}
            <div
              onPointerDown={handleCropPointerDown}
              className="absolute cursor-move ring-2 ring-[#4c8df6] shadow-[0_0_0_9999px_rgba(9,11,14,0.68)]"
              style={{
                left: `${cropRect.x * 100}%`,
                top: `${cropRect.y * 100}%`,
                width: `${cropRect.width * 100}%`,
                height: `${cropRect.height * 100}%`,
              }}
            >
              {/* Rule-of-thirds composition guides */}
              <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                <div className="border-r border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-b border-white/25" />
                <div className="border-r border-white/25" />
                <div className="border-r border-white/25" />
                <div />
              </div>

              {/* Dimensions readout */}
              <div className="pointer-events-none absolute top-2 left-2 inline-flex items-center gap-1.5 px-2 py-1 rounded bg-[#0e1013]/90 text-[11px] font-mono tabular-nums text-white whitespace-nowrap">
                <Crop className="w-3 h-3 text-[#4c8df6]" />
                {cropPixelW} × {cropPixelH} px
              </div>

              {/* Corner handles */}
              {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => {
                const pos =
                  corner === 'nw'
                    ? '-top-2 -left-2 cursor-nwse-resize'
                    : corner === 'ne'
                    ? '-top-2 -right-2 cursor-nesw-resize'
                    : corner === 'sw'
                    ? '-bottom-2 -left-2 cursor-nesw-resize'
                    : '-bottom-2 -right-2 cursor-nwse-resize';
                return (
                  <button
                    key={corner}
                    type="button"
                    onPointerDown={(e) => handleCropResizeDown(corner, e)}
                    aria-label="Redimensionar área de grabación"
                    className={`absolute ${pos} w-4 h-4 rounded-sm bg-white border-2 border-[#4c8df6] shadow-md`}
                  />
                );
              })}
            </div>

            {/* Crop action bar */}
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 p-1.5 rounded-lg bg-[#15181d]/95 ring-1 ring-white/15 shadow-xl whitespace-nowrap">
              {[
                { label: 'Libre', val: null },
                { label: '16:9', val: 16 / 9 },
                { label: '4:3', val: 4 / 3 },
                { label: '1:1', val: 1 },
                { label: '9:16', val: 9 / 16 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyCropPreset(preset.val)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    cropAspectLock === preset.val
                      ? 'bg-white/15 text-white'
                      : 'text-[#98a1ae] hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
              <div className="w-px h-4 bg-white/15 mx-0.5" />
              <button
                type="button"
                onClick={() => {
                  setCropAspectLock(null);
                  onCropRectChange({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
                }}
                title="Restablecer recorte"
                className="p-1.5 rounded-md text-[#98a1ae] hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onFinishRegionEdit}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#4c8df6] text-white text-xs font-medium hover:bg-[#3b7de6] transition-colors cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Aplicar área
              </button>
            </div>
          </div>
        )}

        {/* Live countdown overlay */}
        {countdownValue !== null && countdownValue > 0 && (
          <div className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-black/55 backdrop-blur-[2px]">
            <span className="font-display text-7xl lg:text-8xl font-bold text-white tabular-nums tracking-tight drop-shadow-lg">
              {countdownValue}
            </span>
            <span className="mt-2 text-sm text-[#d1d5db]">Iniciando grabación…</span>
          </div>
        )}
      </div>

      {/* Hidden source video elements decoded continuously by the browser */}
      <video ref={screenVideoRef} muted playsInline autoPlay className="hidden" />
      <video ref={cameraVideoRef} muted playsInline autoPlay className="hidden" />
    </div>
  );
};
