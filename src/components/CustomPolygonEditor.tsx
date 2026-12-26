import React, { useRef, useState } from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { NormalizedPoint } from '../types/studio';
import { DEFAULT_CUSTOM_POINTS } from '../types/studio';
import { buildRoundedPolygonSvgPath } from '../utils/maskPaths';

interface CustomPolygonEditorProps {
  points: NormalizedPoint[];
  cornerRadius: number;
  onChange: (points: NormalizedPoint[]) => void;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export const CustomPolygonEditor: React.FC<CustomPolygonEditorProps> = ({
  points,
  cornerRadius,
  onChange,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const svgPoints = points.map((p) => ({ x: p.x * 100, y: p.y * 100 }));
  const roundness = Math.max(0, Math.min(50, cornerRadius)) / 114;
  const pathD = buildRoundedPolygonSvgPath(svgPoints, roundness);

  const getNormalizedCoords = (e: React.PointerEvent): NormalizedPoint | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: Number(clamp((e.clientX - rect.left) / rect.width, 0.03, 0.97).toFixed(3)),
      y: Number(clamp((e.clientY - rect.top) / rect.height, 0.03, 0.97).toFixed(3)),
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingIndex === null) return;
    const pt = getNormalizedCoords(e);
    if (!pt) return;
    const next = points.map((p, idx) => (idx === draggingIndex ? pt : p));
    onChange(next);
  };

  const handlePointerUp = () => {
    setDraggingIndex(null);
  };

  const handleAddVertex = () => {
    if (points.length >= 12) return;
    const idx = selectedIndex !== null ? selectedIndex : 0;
    const a = points[idx];
    const b = points[(idx + 1) % points.length];
    const mid: NormalizedPoint = {
      x: Number(clamp((a.x + b.x) / 2, 0.05, 0.95).toFixed(3)),
      y: Number(clamp((a.y + b.y) / 2, 0.05, 0.95).toFixed(3)),
    };
    const next = [...points.slice(0, idx + 1), mid, ...points.slice(idx + 1)];
    onChange(next);
    setSelectedIndex(idx + 1);
  };

  const handleRemoveVertex = () => {
    if (points.length <= 3) return;
    const targetIdx = selectedIndex !== null ? selectedIndex : points.length - 1;
    const next = points.filter((_, i) => i !== targetIdx);
    onChange(next);
    setSelectedIndex(Math.min(targetIdx, next.length - 1));
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-xs text-[#98a1ae]">
        <span>Arrastra los vértices ({points.length})</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleAddVertex}
            disabled={points.length >= 12}
            title="Añadir vértice"
            className="p-1 rounded text-[#d1d5db] hover:bg-white/10 disabled:opacity-35 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRemoveVertex}
            disabled={points.length <= 3}
            title="Eliminar vértice seleccionado"
            className="p-1 rounded text-[#d1d5db] hover:bg-white/10 disabled:opacity-35 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              onChange(DEFAULT_CUSTOM_POINTS);
              setSelectedIndex(null);
            }}
            title="Restablecer forma"
            className="p-1 rounded text-[#d1d5db] hover:bg-white/10 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="relative w-full aspect-square max-w-[196px] mx-auto rounded-lg bg-[#0e1013] ring-1 ring-white/10 checker-bg overflow-hidden">
        <svg
          ref={svgRef}
          viewBox="0 0 100 100"
          className="w-full h-full touch-none"
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
        >
          {/* Reference crosshair */}
          <line x1="50" y1="0" x2="50" y2="100" stroke="rgba(255,255,255,0.08)" strokeDasharray="2 3" />
          <line x1="0" y1="50" x2="100" y2="50" stroke="rgba(255,255,255,0.08)" strokeDasharray="2 3" />

          {/* Filled preview mask */}
          <path
            d={pathD}
            fill="rgba(76, 141, 246, 0.25)"
            stroke="#4c8df6"
            strokeWidth="1.4"
          />

          {/* Draggable vertex handles */}
          {svgPoints.map((pt, idx) => (
            <circle
              key={idx}
              cx={pt.x}
              cy={pt.y}
              r={selectedIndex === idx || draggingIndex === idx ? 4.4 : 3.6}
              fill={selectedIndex === idx ? '#4c8df6' : '#f1f3f6'}
              stroke="#0e1013"
              strokeWidth="1.4"
              className="cursor-grab active:cursor-grabbing"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                setSelectedIndex(idx);
                setDraggingIndex(idx);
              }}
            />
          ))}
        </svg>
      </div>

      {/* Quick preset templates for custom polygon */}
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() =>
            onChange([
              { x: 0.5, y: 0.04 },
              { x: 0.94, y: 0.34 },
              { x: 0.84, y: 0.94 },
              { x: 0.16, y: 0.94 },
              { x: 0.06, y: 0.34 },
            ])
          }
          className="px-2 py-1 rounded text-[11px] text-[#98a1ae] hover:text-white bg-white/[0.04] hover:bg-white/[0.09] transition-colors cursor-pointer"
        >
          Escudo
        </button>
        <button
          type="button"
          onClick={() =>
            onChange([
              { x: 0.2, y: 0.06 },
              { x: 0.8, y: 0.06 },
              { x: 0.96, y: 0.92 },
              { x: 0.04, y: 0.92 },
            ])
          }
          className="px-2 py-1 rounded text-[11px] text-[#98a1ae] hover:text-white bg-white/[0.04] hover:bg-white/[0.09] transition-colors cursor-pointer"
        >
          Trapecio
        </button>
        <button
          type="button"
          onClick={() =>
            onChange([
              { x: 0.06, y: 0.12 },
              { x: 0.86, y: 0.04 },
              { x: 0.94, y: 0.84 },
              { x: 0.14, y: 0.96 },
            ])
          }
          className="px-2 py-1 rounded text-[11px] text-[#98a1ae] hover:text-white bg-white/[0.04] hover:bg-white/[0.09] transition-colors cursor-pointer"
        >
          Sesgado
        </button>
      </div>
    </div>
  );
};
