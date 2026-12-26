import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Info, AlertCircle, Download } from 'lucide-react';
import type {
  AudioConfig,
  CameraConfig,
  CanvasSettings,
  CaptureMode,
  InspectorTab,
  NormalizedRect,
  RecordingItem,
  RecordingState,
  StudioView,
} from './types/studio';
import {
  CANVAS_DIMENSIONS,
  DEFAULT_AUDIO_CONFIG,
  DEFAULT_CAMERA_CONFIG,
  DEFAULT_CANVAS_SETTINGS,
} from './types/studio';
import {
  deleteRecordingFromDb,
  fetchExportCapabilities,
  loadRecordingsFromDb,
  pickSupportedRecorderMime,
  saveRecordingToDb,
} from './utils/storage';
import { StudioStage } from './components/StudioStage';
import { TransportBar } from './components/TransportBar';
import { InspectorPanel } from './components/InspectorPanel';
import { ExportPreviewModal } from './components/ExportPreviewModal';
import { LibraryView } from './components/LibraryView';
import { ShortcutsView } from './components/ShortcutsView';

interface ToastState {
  id: number;
  message: string;
  tone: 'info' | 'error' | 'success';
}

const PREFS_KEY = 'encuadre-studio-prefs-v1';

function loadSavedPrefs(): {
  camera?: Partial<CameraConfig>;
  canvas?: Partial<CanvasSettings>;
} {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as {
      camera?: Partial<CameraConfig>;
      canvas?: Partial<CanvasSettings>;
    };
  } catch {
    return {};
  }
}

function computeRmsLevel(analyser: AnalyserNode, buffer: Uint8Array<ArrayBuffer>): number {
  analyser.getByteTimeDomainData(buffer);
  let sum = 0;
  for (let i = 0; i < buffer.length; i++) {
    const v = (buffer[i] - 128) / 128;
    sum += v * v;
  }
  const rms = Math.sqrt(sum / buffer.length);
  return Math.min(1, rms * 3.2);
}

export default function App() {
  const savedPrefs = useRef(loadSavedPrefs()).current;

  const [view, setView] = useState<StudioView>('studio');
  const [activeTab, setActiveTab] = useState<InspectorTab>('sources');
  const [captureMode, setCaptureMode] = useState<CaptureMode>('screen');
  const [canvasSettings, setCanvasSettings] = useState<CanvasSettings>({
    ...DEFAULT_CANVAS_SETTINGS,
    ...(savedPrefs.canvas || {}),
  });
  const [cameraConfig, setCameraConfig] = useState<CameraConfig>({
    ...DEFAULT_CAMERA_CONFIG,
    enabled: false,
    ...(savedPrefs.camera ? { ...savedPrefs.camera, enabled: false } : {}),
  });
  const [audioConfig, setAudioConfig] = useState<AudioConfig>(DEFAULT_AUDIO_CONFIG);
  const [cropRect, setCropRect] = useState<NormalizedRect>({
    x: 0.1,
    y: 0.1,
    width: 0.8,
    height: 0.8,
  });
  const [isEditingRegion, setIsEditingRegion] = useState(false);

  // Media stream state
  const [hasScreenStream, setHasScreenStream] = useState(false);
  const [hasScreenAudio, setHasScreenAudio] = useState(false);
  const [screenSourceLabel, setScreenSourceLabel] = useState('');
  const [screenVideoSize, setScreenVideoSize] = useState({ width: 1920, height: 1080 });
  const [displayCaptureBlocked, setDisplayCaptureBlocked] = useState(false);
  const [displayCaptureMessage, setDisplayCaptureMessage] = useState('');
  const [hasCameraStream, setHasCameraStream] = useState(false);
  const [hasMicStream, setHasMicStream] = useState(false);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [micLevel, setMicLevel] = useState(0);
  const [systemLevel, setSystemLevel] = useState(0);

  // Recording state
  const [recordingState, setRecordingState] = useState<RecordingState>('idle');
  const [countdownValue, setCountdownValue] = useState<number | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [recordings, setRecordings] = useState<RecordingItem[]>([]);
  const [previewRecording, setPreviewRecording] = useState<RecordingItem | null>(null);
  const [ffmpegAvailable, setFfmpegAvailable] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Persistent DOM/Media refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);

  // Web Audio API mixer refs
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mixDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const micGainRef = useRef<GainNode | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const sysSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const sysGainRef = useRef<GainNode | null>(null);
  const sysAnalyserRef = useRef<AnalyserNode | null>(null);

  // MediaRecorder refs
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordStartTimeRef = useRef<number>(0);
  const accumulatedMsRef = useRef<number>(0);
  const toastTimerRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (message: string, tone: 'info' | 'error' | 'success' = 'info') => {
      const id = Date.now();
      setToast({ id, message, tone });
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => {
        setToast((prev) => (prev?.id === id ? null : prev));
      }, 3800);
    },
    []
  );

  // Save camera mask & canvas preferences locally
  useEffect(() => {
    try {
      const payload = {
        camera: {
          maskShape: cameraConfig.maskShape,
          cornerRadius: cameraConfig.cornerRadius,
          polygonSides: cameraConfig.polygonSides,
          polygonRotation: cameraConfig.polygonRotation,
          starPoints: cameraConfig.starPoints,
          starInnerRatio: cameraConfig.starInnerRatio,
          customPoints: cameraConfig.customPoints,
          x: cameraConfig.x,
          y: cameraConfig.y,
          scale: cameraConfig.scale,
          aspect: cameraConfig.aspect,
          opacity: cameraConfig.opacity,
          borderWidth: cameraConfig.borderWidth,
          borderColor: cameraConfig.borderColor,
          shadow: cameraConfig.shadow,
          mirror: cameraConfig.mirror,
        },
        canvas: canvasSettings,
      };
      localStorage.setItem(PREFS_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [cameraConfig, canvasSettings]);

  // Enumerate hardware devices
  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const vids = all.filter((d) => d.kind === 'videoinput');
      const auds = all.filter((d) => d.kind === 'audioinput');
      setVideoDevices(vids);
      setAudioDevices(auds);
    } catch {
      // Ignore enumeration errors before permissions
    }
  }, []);

  // Load saved recordings, export capabilities, and device list on boot
  useEffect(() => {
    loadRecordingsFromDb().then((items) => setRecordings(items));
    fetchExportCapabilities().then((caps) => setFfmpegAvailable(caps.ffmpegAvailable));
    refreshDevices();

    const handleDeviceChange = () => refreshDevices();
    navigator.mediaDevices?.addEventListener?.('devicechange', handleDeviceChange);
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', handleDeviceChange);
    };
  }, [refreshDevices]);

  // Ensure Web Audio mixer context exists
  const ensureAudioMixer = useCallback(() => {
    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      const dest = ctx.createMediaStreamDestination();
      audioCtxRef.current = ctx;
      mixDestRef.current = dest;
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
    return {
      ctx: audioCtxRef.current,
      dest: mixDestRef.current!,
    };
  }, []);

  // Connect or disconnect system audio node
  const syncSystemAudioNode = useCallback(
    (stream: MediaStream | null) => {
      try {
        sysSourceRef.current?.disconnect();
        sysGainRef.current?.disconnect();
        sysAnalyserRef.current?.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      sysSourceRef.current = null;
      sysGainRef.current = null;
      sysAnalyserRef.current = null;

      if (!stream || stream.getAudioTracks().length === 0) {
        setHasScreenAudio(false);
        return;
      }

      const { ctx, dest } = ensureAudioMixer();
      const audioOnlyStream = new MediaStream(stream.getAudioTracks());
      const source = ctx.createMediaStreamSource(audioOnlyStream);
      const gain = ctx.createGain();
      gain.gain.value = audioConfig.systemEnabled ? audioConfig.systemGain : 0;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;

      source.connect(gain);
      gain.connect(analyser);
      gain.connect(dest);

      sysSourceRef.current = source;
      sysGainRef.current = gain;
      sysAnalyserRef.current = analyser;
      setHasScreenAudio(true);
    },
    [audioConfig.systemEnabled, audioConfig.systemGain, ensureAudioMixer]
  );

  // Live gain updates without tearing down audio graph
  useEffect(() => {
    if (micGainRef.current) {
      micGainRef.current.gain.value = audioConfig.micEnabled ? audioConfig.micGain : 0;
    }
  }, [audioConfig.micEnabled, audioConfig.micGain]);

  useEffect(() => {
    if (sysGainRef.current) {
      sysGainRef.current.gain.value = audioConfig.systemEnabled
        ? audioConfig.systemGain
        : 0;
    }
  }, [audioConfig.systemEnabled, audioConfig.systemGain]);

  // Live VU meter polling loop
  useEffect(() => {
    const micBuf = new Uint8Array(new ArrayBuffer(128));
    const sysBuf = new Uint8Array(new ArrayBuffer(128));
    let rafId = 0;
    let lastTick = 0;

    const tick = (now: number) => {
      if (now - lastTick > 65) {
        lastTick = now;
        if (micAnalyserRef.current && audioConfig.micEnabled) {
          setMicLevel(computeRmsLevel(micAnalyserRef.current, micBuf));
        } else {
          setMicLevel(0);
        }
        if (sysAnalyserRef.current && audioConfig.systemEnabled) {
          setSystemLevel(computeRmsLevel(sysAnalyserRef.current, sysBuf));
        } else {
          setSystemLevel(0);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [audioConfig.micEnabled, audioConfig.systemEnabled]);

  // Stop screen capture cleanly
  const stopScreenShare = useCallback(() => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = null;
    }
    syncSystemAudioNode(null);
    setHasScreenStream(false);
    setScreenSourceLabel('');
    setIsEditingRegion(false);
  }, [syncSystemAudioNode]);

  // Start screen/window/region capture with universal constraint fallbacks and clear error diagnostics
  const startScreenShare = useCallback(
    async (modeOverride?: CaptureMode) => {
      const targetMode = modeOverride || captureMode;
      setDisplayCaptureBlocked(false);
      setDisplayCaptureMessage('');

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
        const msg =
          'Este entorno o navegador no expone la captura de pantalla. Ábrelo en una pestaña normal de Chrome, Edge o Firefox.';
        setDisplayCaptureBlocked(true);
        setDisplayCaptureMessage(msg);
        showToast(msg, 'error');
        return false;
      }

      const displaySurface =
        targetMode === 'window'
          ? 'window'
          : targetMode === 'screen'
          ? 'monitor'
          : undefined;

      const attempts: DisplayMediaStreamOptions[] = [
        {
          video: displaySurface
            ? ({ displaySurface } as MediaTrackConstraints)
            : true,
          audio: true,
        },
        { video: true, audio: true },
        { video: true, audio: false },
      ];

      let stream: MediaStream | null = null;
      let lastError: unknown = null;

      for (const constraints of attempts) {
        try {
          stream = await navigator.mediaDevices.getDisplayMedia(constraints);
          break;
        } catch (err) {
          lastError = err;
          if (err instanceof DOMException) {
            if (err.name === 'NotAllowedError' || err.name === 'AbortError') {
              break;
            }
          }
        }
      }

      if (!stream) {
        const errName = lastError instanceof DOMException ? lastError.name : '';
        const errMsg =
          lastError instanceof Error ? lastError.message.toLowerCase() : '';

        const isPolicyBlocked =
          errMsg.includes('permissions policy') ||
          errMsg.includes('disallowed by') ||
          errMsg.includes('feature is disabled') ||
          errMsg.includes('iframe') ||
          errMsg.includes('not allowed in this document');

        if (isPolicyBlocked) {
          const msg =
            'El panel integrado bloquea la captura de pantalla por política del navegador. Abre la aplicación en una pestaña independiente para elegir pantalla, ventana o área personalizada.';
          setDisplayCaptureBlocked(true);
          setDisplayCaptureMessage(msg);
          showToast(msg, 'error');
        } else if (errName === 'NotAllowedError' || errName === 'AbortError') {
          showToast('Selección de pantalla cancelada por el usuario.', 'info');
        } else if (errName === 'NotFoundError') {
          showToast('No se encontró ninguna pantalla o ventana disponible.', 'error');
        } else if (errName === 'NotReadableError') {
          showToast(
            'El sistema operativo impidió leer la pantalla. Revisa los permisos de grabación de pantalla.',
            'error'
          );
        } else {
          const msg =
            'No se pudo abrir el selector de pantalla en este navegador. Prueba abriendo la app en una pestaña independiente.';
          setDisplayCaptureBlocked(true);
          setDisplayCaptureMessage(msg);
          showToast(msg, 'error');
        }
        return false;
      }

      try {
        // Clean up previous stream before attaching the new one
        if (screenStreamRef.current) {
          screenStreamRef.current.getTracks().forEach((t) => t.stop());
        }

        screenStreamRef.current = stream;
        const videoEl = screenVideoRef.current;
        if (videoEl) {
          videoEl.srcObject = stream;
          await videoEl.play().catch(() => {});
        }

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          const settings = videoTrack.getSettings();
          setScreenVideoSize({
            width: settings.width || 1920,
            height: settings.height || 1080,
          });
          setScreenSourceLabel(videoTrack.label || 'Fuente de pantalla');
          videoTrack.onended = () => {
            stopScreenShare();
          };
        }

        setCaptureMode(targetMode === 'camera-only' ? 'screen' : targetMode);
        setHasScreenStream(true);
        setDisplayCaptureBlocked(false);
        setDisplayCaptureMessage('');
        syncSystemAudioNode(stream);

        if (targetMode === 'region') {
          setIsEditingRegion(true);
        } else {
          setIsEditingRegion(false);
        }

        if (stream.getAudioTracks().length === 0) {
          showToast(
            'Pantalla conectada sin audio del sistema. Marca "Compartir audio" si deseas grabarlo.',
            'info'
          );
        } else {
          showToast('Fuente de pantalla conectada.', 'success');
        }
        return true;
      } catch {
        showToast('No se pudo inicializar el video de la pantalla seleccionada.', 'error');
        return false;
      }
    },
    [captureMode, showToast, stopScreenShare, syncSystemAudioNode]
  );

  // Stop camera stream
  const stopCameraStream = useCallback(() => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
    }
    if (cameraVideoRef.current) {
      cameraVideoRef.current.srcObject = null;
    }
    setHasCameraStream(false);
  }, []);

  // Start camera stream
  const startCameraStream = useCallback(
    async (deviceIdOverride?: string) => {
      if (!navigator.mediaDevices?.getUserMedia) {
        showToast('Tu navegador no admite acceso a la cámara.', 'error');
        return false;
      }

      const targetDevice =
        deviceIdOverride !== undefined ? deviceIdOverride : cameraConfig.deviceId;

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: targetDevice
            ? { deviceId: { exact: targetDevice }, width: { ideal: 1280 }, height: { ideal: 720 } }
            : { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
          audio: false,
        });

        if (cameraStreamRef.current) {
          cameraStreamRef.current.getTracks().forEach((t) => t.stop());
        }

        cameraStreamRef.current = stream;
        if (cameraVideoRef.current) {
          cameraVideoRef.current.srcObject = stream;
          await cameraVideoRef.current.play().catch(() => {});
        }
        setHasCameraStream(true);
        setCameraConfig((prev) => ({
          ...prev,
          enabled: true,
          deviceId: stream.getVideoTracks()[0]?.getSettings().deviceId || prev.deviceId,
        }));
        await refreshDevices();
        return true;
      } catch {
        showToast(
          'No se pudo acceder a la cámara. Verifica los permisos del navegador.',
          'error'
        );
        return false;
      }
    },
    [cameraConfig.deviceId, refreshDevices, showToast]
  );

  const handleToggleCamera = useCallback(
    async (nextEnabled: boolean) => {
      if (nextEnabled) {
        setCameraConfig((prev) => ({ ...prev, enabled: true }));
        await startCameraStream();
      } else {
        setCameraConfig((prev) => ({ ...prev, enabled: false }));
        stopCameraStream();
      }
    },
    [startCameraStream, stopCameraStream]
  );

  // Start microphone stream & connect into AudioContext mixer
  const startMicStream = useCallback(
    async (cfg?: AudioConfig) => {
      const target = cfg || audioConfig;
      if (!target.micEnabled) return false;
      if (!navigator.mediaDevices?.getUserMedia) return false;

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            ...(target.micDeviceId ? { deviceId: { exact: target.micDeviceId } } : {}),
            echoCancellation: target.echoCancellation,
            noiseSuppression: target.noiseSuppression,
            autoGainControl: true,
          },
          video: false,
        });

        if (micStreamRef.current) {
          micStreamRef.current.getTracks().forEach((t) => t.stop());
        }
        try {
          micSourceRef.current?.disconnect();
          micGainRef.current?.disconnect();
          micAnalyserRef.current?.disconnect();
        } catch {
          // Ignore disconnect errors
        }

        micStreamRef.current = stream;
        const { ctx, dest } = ensureAudioMixer();
        const source = ctx.createMediaStreamSource(stream);
        const gain = ctx.createGain();
        gain.gain.value = target.micEnabled ? target.micGain : 0;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;

        source.connect(gain);
        gain.connect(analyser);
        gain.connect(dest);

        micSourceRef.current = source;
        micGainRef.current = gain;
        micAnalyserRef.current = analyser;
        setHasMicStream(true);
        await refreshDevices();
        return true;
      } catch {
        setHasMicStream(false);
        showToast(
          'No se pudo activar el micrófono. Se grabará sin entrada de voz.',
          'info'
        );
        return false;
      }
    },
    [audioConfig, ensureAudioMixer, refreshDevices, showToast]
  );

  // Restart mic stream automatically when switching microphone device or DSP toggles while active
  const handleAudioChange = useCallback(
    (patch: Partial<AudioConfig>) => {
      setAudioConfig((prev) => {
        const next = { ...prev, ...patch };
        if (
          patch.micEnabled === true &&
          !micStreamRef.current
        ) {
          startMicStream(next);
        } else if (
          hasMicStream &&
          (patch.micDeviceId !== undefined ||
            patch.echoCancellation !== undefined ||
            patch.noiseSuppression !== undefined)
        ) {
          startMicStream(next);
        }
        return next;
      });
    },
    [hasMicStream, startMicStream]
  );

  // Connect microphone automatically when user opens Audio tab so live VU meter responds immediately
  useEffect(() => {
    if (activeTab === 'audio' && audioConfig.micEnabled && !hasMicStream) {
      startMicStream();
    }
  }, [activeTab, audioConfig.micEnabled, hasMicStream, startMicStream]);

  // Keep elapsed recording timer updated cleanly (pausing accurately when paused)
  useEffect(() => {
    if (recordingState !== 'recording') return;
    const interval = window.setInterval(() => {
      const elapsedMs = accumulatedMsRef.current + (performance.now() - recordStartTimeRef.current);
      setElapsedSeconds(elapsedMs / 1000);
    }, 200);
    return () => window.clearInterval(interval);
  }, [recordingState]);

  // Begin actual MediaRecorder capture
  const beginMediaRecording = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Make sure microphone is connected if enabled
    if (audioConfig.micEnabled && !micStreamRef.current) {
      await startMicStream();
    }

    const canvasStream = canvas.captureStream(canvasSettings.fps);
    const mixedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    // Attach mixed audio track if either mic or system audio is active
    const shouldIncludeAudio =
      (audioConfig.micEnabled && micStreamRef.current) ||
      (audioConfig.systemEnabled && hasScreenAudio);

    if (shouldIncludeAudio && mixDestRef.current) {
      const audioTracks = mixDestRef.current.stream.getAudioTracks();
      if (audioTracks.length > 0) {
        mixedTracks.push(audioTracks[0]);
      }
    }

    const compositeStream = new MediaStream(mixedTracks);
    const { mimeType, ext } = pickSupportedRecorderMime();

    const bitrate =
      canvasSettings.resolution === '2160p'
        ? 9_000_000
        : canvasSettings.resolution === '1080p'
        ? 5_500_000
        : 3_200_000;

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(compositeStream, {
        mimeType,
        videoBitsPerSecond: bitrate,
        audioBitsPerSecond: 128_000,
      });
    } catch {
      recorder = new MediaRecorder(compositeStream);
    }

    recordedChunksRef.current = [];
    accumulatedMsRef.current = 0;
    recordStartTimeRef.current = performance.now();
    setElapsedSeconds(0);

    // Capture a clean thumbnail right at the start of the session
    let thumbUrl = '';
    try {
      const thumbCanvas = document.createElement('canvas');
      thumbCanvas.width = 480;
      thumbCanvas.height = Math.round((480 * canvas.height) / canvas.width);
      const tCtx = thumbCanvas.getContext('2d');
      if (tCtx) {
        tCtx.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
        thumbUrl = thumbCanvas.toDataURL('image/jpeg', 0.78);
      }
    } catch {
      thumbUrl = '';
    }

    const outDims = CANVAS_DIMENSIONS[canvasSettings.resolution][canvasSettings.aspect];

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        recordedChunksRef.current.push(ev.data);
      }
    };

    recorder.onstop = async () => {
      const totalMs =
        accumulatedMsRef.current +
        (recorder.state !== 'inactive' ? 0 : 0);
      const finalDurationSec = Math.max(0.5, totalMs / 1000);
      const blobType = recorder.mimeType || mimeType || 'video/webm';
      const blob = new Blob(recordedChunksRef.current, { type: blobType });
      recordedChunksRef.current = [];

      const count = new Intl.DateTimeFormat('es-ES', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date());

      const item: RecordingItem = {
        id: `rec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: `Grabación ${count}`,
        createdAt: Date.now(),
        durationSec: finalDurationSec,
        width: outDims.w,
        height: outDims.h,
        fps: canvasSettings.fps,
        sizeBytes: blob.size,
        mimeType: blobType,
        nativeExt: blobType.includes('mp4') ? 'mp4' : ext,
        thumbnailDataUrl: thumbUrl,
        hasAudio: Boolean(shouldIncludeAudio),
        blob,
      };

      setRecordings((prev) => [item, ...prev]);
      await saveRecordingToDb(item);
      setPreviewRecording(item);
      setRecordingState('idle');
      setElapsedSeconds(0);
      showToast('Grabación finalizada y lista para exportar.', 'success');
    };

    recorderRef.current = recorder;
    recorder.start(500);
    setRecordingState('recording');
    setIsEditingRegion(false);
  }, [audioConfig.micEnabled, audioConfig.systemEnabled, canvasSettings, hasScreenAudio, showToast, startMicStream]);

  // Orchestrate source check + countdown + start recording
  const handleStartRecording = useCallback(async () => {
    if (recordingState !== 'idle') return;

    if (captureMode === 'camera-only') {
      if (!hasCameraStream) {
        const ok = await startCameraStream();
        if (!ok) return;
      }
    } else if (!hasScreenStream) {
      const ok = await startScreenShare(captureMode);
      if (!ok) return;
    }

    if (isEditingRegion) {
      setIsEditingRegion(false);
    }

    const delay = canvasSettings.countdownSeconds;
    if (delay <= 0) {
      await beginMediaRecording();
      return;
    }

    setRecordingState('countdown');
    setCountdownValue(delay);
    let remaining = delay;
    countdownTimerRef.current = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        if (countdownTimerRef.current) window.clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
        setCountdownValue(null);
        beginMediaRecording();
      } else {
        setCountdownValue(remaining);
      }
    }, 1000);
  }, [
    beginMediaRecording,
    canvasSettings.countdownSeconds,
    captureMode,
    hasCameraStream,
    hasScreenStream,
    isEditingRegion,
    recordingState,
    startCameraStream,
    startScreenShare,
  ]);

  const handlePauseResume = useCallback(() => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      accumulatedMsRef.current += performance.now() - recordStartTimeRef.current;
      rec.pause();
      setRecordingState('paused');
    } else if (rec.state === 'paused') {
      recordStartTimeRef.current = performance.now();
      rec.resume();
      setRecordingState('recording');
    }
  }, []);

  const handleStopRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      accumulatedMsRef.current += performance.now() - recordStartTimeRef.current;
    }
    if (rec.state !== 'inactive') {
      rec.stop();
    }
    recorderRef.current = null;
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'r') {
        e.preventDefault();
        if (recordingState === 'idle') handleStartRecording();
        else if (recordingState === 'recording' || recordingState === 'paused') {
          handleStopRecording();
        }
      } else if (key === 'p') {
        if (recordingState === 'recording' || recordingState === 'paused') {
          e.preventDefault();
          handlePauseResume();
        }
      } else if (key === 'm') {
        e.preventDefault();
        handleAudioChange({ micEnabled: !audioConfig.micEnabled });
      } else if (key === 'c') {
        e.preventDefault();
        handleToggleCamera(!cameraConfig.enabled);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    audioConfig.micEnabled,
    cameraConfig.enabled,
    handleAudioChange,
    handlePauseResume,
    handleStartRecording,
    handleStopRecording,
    handleToggleCamera,
    recordingState,
  ]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (countdownTimerRef.current) window.clearInterval(countdownTimerRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      audioCtxRef.current?.close().catch(() => {});
    };
  }, []);

  const handleRenameRecording = useCallback(async (id: string, nextTitle: string) => {
    setRecordings((prev) =>
      prev.map((r) => (r.id === id ? { ...r, title: nextTitle } : r))
    );
    setPreviewRecording((prev) =>
      prev?.id === id ? { ...prev, title: nextTitle } : prev
    );
    const all = await loadRecordingsFromDb();
    const target = all.find((r) => r.id === id);
    if (target) {
      await saveRecordingToDb({ ...target, title: nextTitle });
    }
  }, []);

  const handleDeleteRecording = useCallback(
    async (id: string) => {
      setRecordings((prev) => prev.filter((r) => r.id !== id));
      await deleteRecordingFromDb(id);
      showToast('Grabación eliminada.', 'info');
    },
    [showToast]
  );

  const handleCaptureModeChange = useCallback(
    (mode: CaptureMode) => {
      setCaptureMode(mode);
      if (mode === 'camera-only') {
        setIsEditingRegion(false);
        if (!cameraConfig.enabled) {
          handleToggleCamera(true);
        }
        return;
      }
      if (mode === 'region') {
        if (hasScreenStream) {
          setIsEditingRegion(true);
        } else {
          startScreenShare('region');
        }
        return;
      }
      // For 'screen' or 'window': immediately open the native source picker
      setIsEditingRegion(false);
      startScreenShare(mode);
    },
    [cameraConfig.enabled, handleToggleCamera, hasScreenStream, startScreenShare]
  );

  const handleCycleCountdown = useCallback(() => {
    const order: Array<0 | 3 | 5> = [0, 3, 5];
    const next = order[(order.indexOf(canvasSettings.countdownSeconds) + 1) % order.length];
    setCanvasSettings((prev) => ({ ...prev, countdownSeconds: next }));
  }, [canvasSettings.countdownSeconds]);

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#0e1013] text-[#f1f3f6]">
      {/* Top Bar Contract: strictly 3 zones separated by gap-8 */}
      <header className="shrink-0 h-14 px-5 lg:px-6 flex items-center justify-between gap-8 bg-[#12151a] border-b border-white/[0.08]">
        {/* Zone 1: Single-element brand wordmark */}
        <button
          type="button"
          onClick={() => setView('studio')}
          className="font-display text-lg font-semibold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          Encuadre
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav className="flex items-center gap-6 text-sm font-medium">
          {[
            { id: 'studio' as StudioView, label: 'Estudio' },
            {
              id: 'library' as StudioView,
              label: recordings.length > 0 ? `Biblioteca (${recordings.length})` : 'Biblioteca',
            },
            { id: 'shortcuts' as StudioView, label: 'Atajos' },
          ].map((navItem) => {
            const active = view === navItem.id;
            return (
              <button
                key={navItem.id}
                type="button"
                onClick={() => setView(navItem.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                  active
                    ? 'text-white border-[#4c8df6]'
                    : 'text-[#98a1ae] border-transparent hover:text-white'
                }`}
              >
                {navItem.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action button */}
        <div className="flex items-center shrink-0">
          {recordings.length > 0 ? (
            <button
              type="button"
              onClick={() => setPreviewRecording(recordings[0])}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#f1f3f6] text-[#0e1013] text-xs font-semibold hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Exportar
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setView('studio');
                startScreenShare(captureMode);
              }}
              className="px-4 py-2 rounded-lg bg-[#f1f3f6] text-[#0e1013] text-xs font-semibold hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Compartir pantalla
            </button>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      {view === 'studio' && (
        <main className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Dominant Studio Stage + Docked Transport Bar */}
          <div className="flex-1 min-w-0 min-h-0 flex flex-col">
            <StudioStage
              canvasRef={canvasRef}
              screenVideoRef={screenVideoRef}
              cameraVideoRef={cameraVideoRef}
              captureMode={captureMode}
              hasScreenStream={hasScreenStream}
              hasCameraStream={hasCameraStream}
              screenVideoSize={screenVideoSize}
              cameraConfig={cameraConfig}
              canvasSettings={canvasSettings}
              cropRect={cropRect}
              isEditingRegion={isEditingRegion}
              recordingState={recordingState}
              countdownValue={countdownValue}
              onCameraChange={(patch) =>
                setCameraConfig((prev) => ({ ...prev, ...patch }))
              }
              onCropRectChange={setCropRect}
              onFinishRegionEdit={() => setIsEditingRegion(false)}
              onStartScreenShare={(mode) => startScreenShare(mode || captureMode)}
              onEnableCamera={() => {
                handleToggleCamera(true);
                setActiveTab('camera');
              }}
              displayCaptureBlocked={displayCaptureBlocked}
              displayCaptureMessage={displayCaptureMessage}
            />

            <TransportBar
              recordingState={recordingState}
              elapsedSeconds={elapsedSeconds}
              hasScreenStream={hasScreenStream}
              captureMode={captureMode}
              cameraEnabled={cameraConfig.enabled}
              micEnabled={audioConfig.micEnabled}
              systemEnabled={audioConfig.systemEnabled}
              canvasSettings={canvasSettings}
              onStartRecording={handleStartRecording}
              onPauseResume={handlePauseResume}
              onStopRecording={handleStopRecording}
              onSelectScreenMode={(mode) => {
                setCaptureMode(mode);
                if (mode === 'region' && hasScreenStream) {
                  setIsEditingRegion(true);
                } else {
                  startScreenShare(mode);
                }
              }}
              onStopScreen={stopScreenShare}
              onToggleCamera={() => handleToggleCamera(!cameraConfig.enabled)}
              onToggleMic={() => handleAudioChange({ micEnabled: !audioConfig.micEnabled })}
              onToggleSystemAudio={() =>
                handleAudioChange({ systemEnabled: !audioConfig.systemEnabled })
              }
              onCycleCountdown={handleCycleCountdown}
            />
          </div>

          {/* Right Studio Inspector */}
          <InspectorPanel
            activeTab={activeTab}
            onTabChange={setActiveTab}
            captureMode={captureMode}
            onCaptureModeChange={handleCaptureModeChange}
            hasScreenStream={hasScreenStream}
            hasScreenAudio={hasScreenAudio}
            screenSourceLabel={screenSourceLabel}
            displayCaptureBlocked={displayCaptureBlocked}
            displayCaptureMessage={displayCaptureMessage}
            onStartScreenShare={startScreenShare}
            onStopScreenShare={stopScreenShare}
            isEditingRegion={isEditingRegion}
            onToggleEditRegion={() => setIsEditingRegion((v) => !v)}
            canvasSettings={canvasSettings}
            onCanvasSettingsChange={(patch) =>
              setCanvasSettings((prev) => ({ ...prev, ...patch }))
            }
            cameraConfig={cameraConfig}
            onCameraChange={(patch) =>
              setCameraConfig((prev) => ({ ...prev, ...patch }))
            }
            hasCameraStream={hasCameraStream}
            videoDevices={videoDevices}
            audioDevices={audioDevices}
            onRefreshDevices={refreshDevices}
            onToggleCamera={handleToggleCamera}
            audioConfig={audioConfig}
            onAudioChange={handleAudioChange}
            micLevel={micLevel}
            systemLevel={systemLevel}
            hasMicStream={hasMicStream}
            recordings={recordings}
            ffmpegAvailable={ffmpegAvailable}
            onOpenPreviewModal={(item) => setPreviewRecording(item)}
            onToast={showToast}
          />
        </main>
      )}

      {view === 'library' && (
        <LibraryView
          recordings={recordings}
          onOpenRecording={(item) => setPreviewRecording(item)}
          onDeleteRecording={handleDeleteRecording}
          onBackToStudio={() => setView('studio')}
          onToast={showToast}
        />
      )}

      {view === 'shortcuts' && (
        <ShortcutsView onBackToStudio={() => setView('studio')} />
      )}

      {/* Post-recording Preview & Multi-Format Export Modal */}
      {previewRecording && (
        <ExportPreviewModal
          recording={previewRecording}
          ffmpegAvailable={ffmpegAvailable}
          onClose={() => setPreviewRecording(null)}
          onRename={handleRenameRecording}
          onDelete={handleDeleteRecording}
          onToast={showToast}
        />
      )}

      {/* Transient non-blocking toast notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[60] inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1c2026] ring-1 ring-white/15 shadow-2xl text-xs font-medium text-white max-w-[90vw]"
        >
          {toast.tone === 'success' && (
            <CheckCircle2 className="w-4 h-4 text-[#22c55e] shrink-0" />
          )}
          {toast.tone === 'error' && (
            <AlertCircle className="w-4 h-4 text-[#e5484d] shrink-0" />
          )}
          {toast.tone === 'info' && (
            <Info className="w-4 h-4 text-[#4c8df6] shrink-0" />
          )}
          <span className="truncate">{toast.message}</span>
        </div>
      )}
    </div>
  );
}
