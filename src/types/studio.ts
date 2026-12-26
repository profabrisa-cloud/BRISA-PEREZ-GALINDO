export type CaptureMode = 'screen' | 'window' | 'region' | 'camera-only';

export type RecordingState = 'idle' | 'countdown' | 'recording' | 'paused';

export type CanvasAspect = '16:9' | '4:3' | '1:1' | '9:16';

export type OutputQualityPreset = '1080p' | '720p' | '2160p';

export type CameraMaskShape =
  | 'circle'
  | 'rounded'
  | 'hexagon'
  | 'octagon'
  | 'diamond'
  | 'star'
  | 'polygon'
  | 'custom';

export type CameraAspect = '1:1' | '4:3' | '16:9' | '9:16';

export type ExportFormat = 'mp4' | 'webm' | 'mov' | 'mkv' | 'avi' | 'gif' | 'mp3';

export type ExportQuality = 'high' | 'standard' | 'compact';

export type ExportResolution = 'source' | '1080' | '720' | '480';

export type StudioView = 'studio' | 'library' | 'shortcuts';

export type InspectorTab = 'sources' | 'camera' | 'audio' | 'export';

export interface NormalizedPoint {
  x: number; // 0..1
  y: number; // 0..1
}

export interface NormalizedRect {
  x: number; // 0..1
  y: number; // 0..1
  width: number; // 0..1
  height: number; // 0..1
}

export interface CameraConfig {
  enabled: boolean;
  deviceId: string;
  maskShape: CameraMaskShape;
  cornerRadius: number; // 0..50 (% for rounded, or corner smoothness for polygons)
  polygonSides: number; // 3..12
  polygonRotation: number; // 0..360 deg
  starPoints: number; // 4..10
  starInnerRatio: number; // 0.25..0.8
  customPoints: NormalizedPoint[];
  x: number; // normalized center X on canvas (0..1)
  y: number; // normalized center Y on canvas (0..1)
  scale: number; // width fraction of canvas width (0.1..0.65)
  aspect: CameraAspect;
  opacity: number; // 0.1..1.0
  borderWidth: number; // 0..12 px (at 1080p baseline)
  borderColor: string;
  shadow: boolean;
  mirror: boolean;
}

export interface AudioConfig {
  micEnabled: boolean;
  micDeviceId: string;
  micGain: number; // 0..1.5
  echoCancellation: boolean;
  noiseSuppression: boolean;
  systemEnabled: boolean;
  systemGain: number; // 0..1.5
}

export interface CanvasSettings {
  aspect: CanvasAspect;
  resolution: OutputQualityPreset;
  fps: 30 | 60;
  backgroundColor: string;
  countdownSeconds: 0 | 3 | 5;
  snapToGuides: boolean;
}

export interface RecordingItem {
  id: string;
  title: string;
  createdAt: number;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  sizeBytes: number;
  mimeType: string;
  nativeExt: 'webm' | 'mp4';
  thumbnailDataUrl: string;
  hasAudio: boolean;
  blob: Blob;
}

export interface ExportFormatInfo {
  id: ExportFormat;
  label: string;
  subtitle: string;
  ext: string;
  category: 'video' | 'image' | 'audio';
}

export const EXPORT_FORMATS: ExportFormatInfo[] = [
  {
    id: 'mp4',
    label: 'MP4 (H.264)',
    subtitle: 'Máxima compatibilidad web, móvil y redes',
    ext: '.mp4',
    category: 'video',
  },
  {
    id: 'webm',
    label: 'WebM (VP9)',
    subtitle: 'Nativo instantáneo, alta eficiencia',
    ext: '.webm',
    category: 'video',
  },
  {
    id: 'mov',
    label: 'MOV (QuickTime)',
    subtitle: 'Ideal para Final Cut, Premiere y macOS',
    ext: '.mov',
    category: 'video',
  },
  {
    id: 'mkv',
    label: 'MKV (Matroska)',
    subtitle: 'Contenedor flexible de alta calidad',
    ext: '.mkv',
    category: 'video',
  },
  {
    id: 'avi',
    label: 'AVI (MPEG-4)',
    subtitle: 'Compatibilidad con reproductores clásicos',
    ext: '.avi',
    category: 'video',
  },
  {
    id: 'gif',
    label: 'GIF animado',
    subtitle: 'Clip en bucle ligero para documentación',
    ext: '.gif',
    category: 'image',
  },
  {
    id: 'mp3',
    label: 'MP3 (Audio)',
    subtitle: 'Extrae únicamente la pista de audio',
    ext: '.mp3',
    category: 'audio',
  },
];

export const DEFAULT_CUSTOM_POINTS: NormalizedPoint[] = [
  { x: 0.5, y: 0.04 },
  { x: 0.92, y: 0.24 },
  { x: 0.86, y: 0.78 },
  { x: 0.5, y: 0.96 },
  { x: 0.14, y: 0.78 },
  { x: 0.08, y: 0.24 },
];

export const DEFAULT_CAMERA_CONFIG: CameraConfig = {
  enabled: false,
  deviceId: '',
  maskShape: 'circle',
  cornerRadius: 20,
  polygonSides: 6,
  polygonRotation: 0,
  starPoints: 5,
  starInnerRatio: 0.52,
  customPoints: DEFAULT_CUSTOM_POINTS,
  x: 0.84,
  y: 0.76,
  scale: 0.22,
  aspect: '1:1',
  opacity: 1,
  borderWidth: 3,
  borderColor: '#f1f3f6',
  shadow: true,
  mirror: true,
};

export const DEFAULT_AUDIO_CONFIG: AudioConfig = {
  micEnabled: true,
  micDeviceId: '',
  micGain: 1,
  echoCancellation: true,
  noiseSuppression: true,
  systemEnabled: true,
  systemGain: 1,
};

export const DEFAULT_CANVAS_SETTINGS: CanvasSettings = {
  aspect: '16:9',
  resolution: '1080p',
  fps: 30,
  backgroundColor: '#111419',
  countdownSeconds: 3,
  snapToGuides: true,
};

export const CAMERA_ASPECT_RATIOS: Record<CameraAspect, number> = {
  '1:1': 1,
  '4:3': 4 / 3,
  '16:9': 16 / 9,
  '9:16': 9 / 16,
};

export const CANVAS_DIMENSIONS: Record<OutputQualityPreset, Record<CanvasAspect, { w: number; h: number }>> = {
  '720p': {
    '16:9': { w: 1280, h: 720 },
    '4:3': { w: 960, h: 720 },
    '1:1': { w: 720, h: 720 },
    '9:16': { w: 720, h: 1280 },
  },
  '1080p': {
    '16:9': { w: 1920, h: 1080 },
    '4:3': { w: 1440, h: 1080 },
    '1:1': { w: 1080, h: 1080 },
    '9:16': { w: 1080, h: 1920 },
  },
  '2160p': {
    '16:9': { w: 2560, h: 1440 },
    '4:3': { w: 1920, h: 1440 },
    '1:1': { w: 1440, h: 1440 },
    '9:16': { w: 1440, h: 2560 },
  },
};

export const BORDER_COLOR_SWATCHES = [
  '#f1f3f6',
  '#4c8df6',
  '#e5484d',
  '#22c55e',
  '#f59e0b',
  '#111419',
];

export const BACKGROUND_SWATCHES = [
  { label: 'Obsidiana', value: '#111419' },
  { label: 'Grafito', value: '#1b1f26' },
  { label: 'Pizarra', value: '#27303f' },
  { label: 'Marino', value: '#10203a' },
  { label: 'Carbón', value: '#1c1917' },
  { label: 'Negro puro', value: '#050607' },
];
