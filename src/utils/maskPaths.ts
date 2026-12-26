import type { CameraConfig, CameraMaskShape, NormalizedPoint } from '../types/studio';

interface Point2D {
  x: number;
  y: number;
}

/**
 * Generates normalized vertices (0..1 space) for polygon-based masks.
 */
export function getMaskPolygonPoints(config: CameraConfig): NormalizedPoint[] {
  switch (config.maskShape) {
    case 'hexagon':
      return buildRegularPolygon(6, config.polygonRotation);
    case 'octagon':
      return buildRegularPolygon(8, config.polygonRotation + 22.5);
    case 'diamond':
      return buildRegularPolygon(4, config.polygonRotation);
    case 'star':
      return buildStarPolygon(config.starPoints, config.starInnerRatio, config.polygonRotation);
    case 'polygon':
      return buildRegularPolygon(config.polygonSides, config.polygonRotation);
    case 'custom':
      return config.customPoints.length >= 3 ? config.customPoints : buildRegularPolygon(6, 0);
    default:
      return buildRegularPolygon(4, 45);
  }
}

function buildRegularPolygon(sides: number, rotationDeg: number): NormalizedPoint[] {
  const safeSides = Math.max(3, Math.min(12, Math.round(sides)));
  const pts: NormalizedPoint[] = [];
  const offsetRad = ((rotationDeg - 90) * Math.PI) / 180;
  for (let i = 0; i < safeSides; i++) {
    const angle = offsetRad + (i * 2 * Math.PI) / safeSides;
    pts.push({
      x: 0.5 + 0.48 * Math.cos(angle),
      y: 0.5 + 0.48 * Math.sin(angle),
    });
  }
  return pts;
}

function buildStarPolygon(
  points: number,
  innerRatio: number,
  rotationDeg: number
): NormalizedPoint[] {
  const safePts = Math.max(4, Math.min(10, Math.round(points)));
  const safeInner = Math.max(0.2, Math.min(0.85, innerRatio));
  const pts: NormalizedPoint[] = [];
  const total = safePts * 2;
  const offsetRad = ((rotationDeg - 90) * Math.PI) / 180;
  for (let i = 0; i < total; i++) {
    const r = i % 2 === 0 ? 0.49 : 0.49 * safeInner;
    const angle = offsetRad + (i * Math.PI) / safePts;
    pts.push({
      x: 0.5 + r * Math.cos(angle),
      y: 0.5 + r * Math.sin(angle),
    });
  }
  return pts;
}

/**
 * Traces a rounded polygon path onto a Canvas2D context using quadratic curves.
 */
function traceRoundedPolygonCanvas(
  ctx: CanvasRenderingContext2D,
  points: Point2D[],
  roundnessFactor: number // 0..0.48
): void {
  const n = points.length;
  if (n < 3) return;

  ctx.beginPath();
  if (roundnessFactor <= 0.005) {
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < n; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
    ctx.closePath();
    return;
  }

  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n];
    const curr = points[i];
    const next = points[(i + 1) % n];

    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;

    const len1 = Math.hypot(v1x, v1y) || 1;
    const len2 = Math.hypot(v2x, v2y) || 1;

    const dist = Math.min(len1, len2) * Math.min(0.48, roundnessFactor);
    const p1x = curr.x + (v1x / len1) * dist;
    const p1y = curr.y + (v1y / len1) * dist;
    const p2x = curr.x + (v2x / len2) * dist;
    const p2y = curr.y + (v2y / len2) * dist;

    if (i === 0) {
      ctx.moveTo(p1x, p1y);
    } else {
      ctx.lineTo(p1x, p1y);
    }
    ctx.quadraticCurveTo(curr.x, curr.y, p2x, p2y);
  }
  ctx.closePath();
}

/**
 * Traces the camera mask path onto a Canvas2D context centered inside box (x, y, w, h).
 */
export function traceCameraMaskPath(
  ctx: CanvasRenderingContext2D,
  config: CameraConfig,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const cx = x + w / 2;
  const cy = y + h / 2;

  if (config.maskShape === 'circle') {
    ctx.beginPath();
    ctx.ellipse(cx, cy, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.closePath();
    return;
  }

  if (config.maskShape === 'rounded') {
    const minDim = Math.min(w, h);
    const radius = (Math.max(0, Math.min(50, config.cornerRadius)) / 100) * minDim;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, w, h, radius);
    } else {
      const r = Math.min(radius, w / 2, h / 2);
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }
    return;
  }

  const normalized = getMaskPolygonPoints(config);
  const absPoints: Point2D[] = normalized.map((p) => ({
    x: x + p.x * w,
    y: y + p.y * h,
  }));

  // Map cornerRadius (0..50) smoothly onto polygon rounding (0..0.44)
  const roundness = Math.max(0, Math.min(50, config.cornerRadius)) / 114;
  traceRoundedPolygonCanvas(ctx, absPoints, roundness);
}

/**
 * Generates an SVG path string (0..100 viewBox) for UI mask selector buttons and editors.
 */
export function buildSvgMaskPreviewPath(shape: CameraMaskShape, cornerRadius = 20): string {
  const sampleConfig: CameraConfig = {
    enabled: true,
    deviceId: '',
    maskShape: shape,
    cornerRadius,
    polygonSides: 5,
    polygonRotation: 0,
    starPoints: 5,
    starInnerRatio: 0.48,
    customPoints: [
      { x: 0.5, y: 0.08 },
      { x: 0.9, y: 0.28 },
      { x: 0.8, y: 0.8 },
      { x: 0.5, y: 0.94 },
      { x: 0.2, y: 0.8 },
      { x: 0.1, y: 0.28 },
    ],
    x: 0.5,
    y: 0.5,
    scale: 0.25,
    aspect: '1:1',
    opacity: 1,
    borderWidth: 0,
    borderColor: '#fff',
    shadow: false,
    mirror: false,
  };

  if (shape === 'circle') {
    return 'M50,6 A44,44 0 1,0 50,94 A44,44 0 1,0 50,6 Z';
  }
  if (shape === 'rounded') {
    const r = Math.min(44, (cornerRadius / 50) * 44);
    const s = 10;
    const e = 90;
    return `M${s + r},${s} L${e - r},${s} Q${e},${s} ${e},${s + r} L${e},${e - r} Q${e},${e} ${e - r},${e} L${s + r},${e} Q${s},${e} ${s},${e - r} L${s},${s + r} Q${s},${s} ${s + r},${s} Z`;
  }

  const pts = getMaskPolygonPoints(sampleConfig).map((p) => ({
    x: 4 + p.x * 92,
    y: 4 + p.y * 92,
  }));
  return buildRoundedPolygonSvgPath(pts, shape === 'star' ? 0.04 : 0.12);
}

export function buildRoundedPolygonSvgPath(
  points: Point2D[],
  roundnessFactor: number
): string {
  const n = points.length;
  if (n < 3) return '';
  if (roundnessFactor <= 0.005) {
    return (
      points
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .join(' ') + ' Z'
    );
  }
  const cmds: string[] = [];
  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n];
    const curr = points[i];
    const next = points[(i + 1) % n];
    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len1 = Math.hypot(v1x, v1y) || 1;
    const len2 = Math.hypot(v2x, v2y) || 1;
    const dist = Math.min(len1, len2) * Math.min(0.45, roundnessFactor);
    const p1x = curr.x + (v1x / len1) * dist;
    const p1y = curr.y + (v1y / len1) * dist;
    const p2x = curr.x + (v2x / len2) * dist;
    const p2y = curr.y + (v2y / len2) * dist;
    cmds.push(`${i === 0 ? 'M' : 'L'}${p1x.toFixed(1)},${p1y.toFixed(1)}`);
    cmds.push(`Q${curr.x.toFixed(1)},${curr.y.toFixed(1)} ${p2x.toFixed(1)},${p2y.toFixed(1)}`);
  }
  cmds.push('Z');
  return cmds.join(' ');
}

export const MASK_SHAPE_LABELS: { id: CameraMaskShape; label: string }[] = [
  { id: 'circle', label: 'Circular' },
  { id: 'rounded', label: 'Cuadrada' },
  { id: 'hexagon', label: 'Hexágono' },
  { id: 'octagon', label: 'Octágono' },
  { id: 'diamond', label: 'Diamante' },
  { id: 'star', label: 'Estrella' },
  { id: 'polygon', label: 'Polígono' },
  { id: 'custom', label: 'Libre' },
];
