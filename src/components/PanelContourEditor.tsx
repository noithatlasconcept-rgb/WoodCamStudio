import React, {useMemo, useRef, useState} from 'react';
import {
  Check,
  MousePointer2,
  PenTool,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  ContourPoint2D,
  MachiningOp,
  Panel,
  PanelContourOverride,
} from '../types/cabinet';
import {NumericInput} from './NumericInput';

interface PanelContourEditorProps {
  panel: Panel;
  panelOps: MachiningOp[];
  contourOverride?: PanelContourOverride;
  onChangeContour: (override: PanelContourOverride | null) => void;
}

type CornerId = 'tl' | 'tr' | 'bl' | 'br';
type ToolMode = 'edit' | 'draw';

function defaultRect(L: number, W: number): ContourPoint2D[] {
  return [
    {x: 0, y: 0},
    {x: L, y: 0},
    {x: L, y: W},
    {x: 0, y: W},
  ];
}

function polygonAreaMm2(pts: ContourPoint2D[]): number {
  if (pts.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

function polygonPerimeterMm(pts: ContourPoint2D[]): number {
  if (pts.length < 2) return 0;
  let p = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    p += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return p;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export const PanelContourEditor: React.FC<PanelContourEditorProps> = ({
  panel,
  panelOps,
  contourOverride,
  onChangeContour,
}) => {
  const L = panel.cutLength;
  const W = panel.cutWidth;

  const activePoints: ContourPoint2D[] = useMemo(() => {
    if (contourOverride && contourOverride.points.length >= 3) {
      return contourOverride.points;
    }
    return defaultRect(L, W);
  }, [contourOverride, L, W]);

  const [mode, setMode] = useState<ToolMode>('edit');
  const [snapMm, setSnapMm] = useState<number>(10);
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [drawDraft, setDrawDraft] = useState<ContourPoint2D[]>([]);
  const [hoverPt, setHoverPt] = useState<ContourPoint2D | null>(null);

  // Preset parameters
  const [presetCorner, setPresetCorner] = useState<CornerId>('tr');
  const [cutSizeA, setCutSizeA] = useState<number>(Math.min(120, Math.round(L * 0.25)));
  const [cutSizeB, setCutSizeB] = useState<number>(Math.min(120, Math.round(W * 0.25)));

  const svgRef = useRef<SVGSVGElement | null>(null);

  const safeSelIdx = Math.min(selectedIdx, Math.max(0, activePoints.length - 1));
  const selectedVertex = activePoints[safeSelIdx] ?? {x: 0, y: 0};

  // SVG viewport math (Y flipped so Y=0 is bottom, Y=W is top — standard CAD Cartesian)
  const pad = Math.max(48, Math.max(L, W) * 0.11);
  const vbX = -pad;
  const vbY = -pad;
  const vbW = L + pad * 2;
  const vbH = W + pad * 2;
  const toSvgY = (y: number) => W - y;
  const fromSvgY = (sy: number) => W - sy;

  const snapVal = (v: number, maxVal: number) => {
    const snapped = snapMm > 1 ? Math.round(v / snapMm) * snapMm : round1(v);
    return Math.max(0, Math.min(maxVal, snapped));
  };

  const clientToPanelPt = (
    clientX: number,
    clientY: number,
  ): ContourPoint2D | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const loc = pt.matrixTransform(ctm.inverse());
    return {
      x: snapVal(loc.x, L),
      y: snapVal(fromSvgY(loc.y), W),
    };
  };

  const commitPoints = (pts: ContourPoint2D[], presetLabel?: string) => {
    onChangeContour({
      points: pts.map((p) => ({
        x: round1(Math.max(0, Math.min(L, p.x))),
        y: round1(Math.max(0, Math.min(W, p.y))),
      })),
      presetLabel: presetLabel ?? 'Biên dạng tùy chỉnh',
    });
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = clientToPanelPt(e.clientX, e.clientY);
    if (!pt) return;
    setHoverPt(pt);

    if (mode === 'edit' && draggingIdx !== null) {
      const next = activePoints.map((v, i) => (i === draggingIdx ? pt : v));
      commitPoints(next, 'Chỉnh đỉnh thủ công');
    }
  };

  const handlePointerUp = () => {
    if (draggingIdx !== null) {
      setDraggingIdx(null);
    }
  };

  const handleCanvasClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (mode !== 'draw') return;
    const pt = clientToPanelPt(e.clientX, e.clientY);
    if (!pt) return;

    // Close polygon if clicking close to first vertex
    if (drawDraft.length >= 3) {
      const first = drawDraft[0];
      const dist = Math.hypot(pt.x - first.x, pt.y - first.y);
      if (dist <= Math.max(18, Math.max(L, W) * 0.035)) {
        commitPoints(drawDraft, 'Vẽ tự do 2D');
        setDrawDraft([]);
        setMode('edit');
        setSelectedIdx(0);
        return;
      }
    }
    setDrawDraft((prev) => [...prev, pt]);
  };

  const handleFinishDraw = () => {
    if (drawDraft.length < 3) return;
    commitPoints(drawDraft, 'Vẽ tự do 2D');
    setDrawDraft([]);
    setMode('edit');
    setSelectedIdx(0);
  };

  const handleInsertVertex = (afterIndex: number) => {
    const a = activePoints[afterIndex];
    const b = activePoints[(afterIndex + 1) % activePoints.length];
    const mid = {
      x: round1((a.x + b.x) / 2),
      y: round1((a.y + b.y) / 2),
    };
    const next = [...activePoints];
    next.splice(afterIndex + 1, 0, mid);
    commitPoints(next, 'Chỉnh biên dạng 2D');
    setSelectedIdx(afterIndex + 1);
  };

  const handleDeleteVertex = (idx: number) => {
    if (activePoints.length <= 3) return;
    const next = activePoints.filter((_, i) => i !== idx);
    commitPoints(next, 'Chỉnh biên dạng 2D');
    setSelectedIdx(Math.max(0, idx - 1));
  };

  // --- Parametric Woodworking Contour Presets ---
  const applyChamferPreset = () => {
    const a = Math.max(20, Math.min(L - 20, cutSizeA));
    const b = Math.max(20, Math.min(W - 20, cutSizeB));
    let pts: ContourPoint2D[];
    if (presetCorner === 'tr') {
      pts = [
        {x: 0, y: 0},
        {x: L, y: 0},
        {x: L, y: W - b},
        {x: L - a, y: W},
        {x: 0, y: W},
      ];
    } else if (presetCorner === 'tl') {
      pts = [
        {x: 0, y: 0},
        {x: L, y: 0},
        {x: L, y: W},
        {x: a, y: W},
        {x: 0, y: W - b},
      ];
    } else if (presetCorner === 'br') {
      pts = [
        {x: 0, y: 0},
        {x: L - a, y: 0},
        {x: L, y: b},
        {x: L, y: W},
        {x: 0, y: W},
      ];
    } else {
      pts = [
        {x: a, y: 0},
        {x: L, y: 0},
        {x: L, y: W},
        {x: 0, y: W},
        {x: 0, y: b},
      ];
    }
    commitPoints(pts, `Vát góc ${a}×${b}mm`);
    setMode('edit');
  };

  const applyLNotchPreset = () => {
    const a = Math.max(20, Math.min(L - 30, cutSizeA));
    const b = Math.max(20, Math.min(W - 30, cutSizeB));
    let pts: ContourPoint2D[];
    if (presetCorner === 'tr') {
      pts = [
        {x: 0, y: 0},
        {x: L, y: 0},
        {x: L, y: W - b},
        {x: L - a, y: W - b},
        {x: L - a, y: W},
        {x: 0, y: W},
      ];
    } else if (presetCorner === 'tl') {
      pts = [
        {x: 0, y: 0},
        {x: L, y: 0},
        {x: L, y: W},
        {x: a, y: W},
        {x: a, y: W - b},
        {x: 0, y: W - b},
      ];
    } else if (presetCorner === 'br') {
      pts = [
        {x: 0, y: 0},
        {x: L - a, y: 0},
        {x: L - a, y: b},
        {x: L, y: b},
        {x: L, y: W},
        {x: 0, y: W},
      ];
    } else {
      pts = [
        {x: a, y: 0},
        {x: L, y: 0},
        {x: L, y: W},
        {x: 0, y: W},
        {x: 0, y: b},
        {x: a, y: b},
      ];
    }
    commitPoints(pts, `Khoét góc L ${a}×${b}mm`);
    setMode('edit');
  };

  const applyUNotchPreset = () => {
    const notchW = Math.max(30, Math.min(L * 0.65, cutSizeA));
    const notchD = Math.max(20, Math.min(W * 0.55, cutSizeB));
    const x1 = round1((L - notchW) / 2);
    const x2 = round1((L + notchW) / 2);
    const pts: ContourPoint2D[] = [
      {x: 0, y: 0},
      {x: L, y: 0},
      {x: L, y: W},
      {x: x2, y: W},
      {x: x2, y: W - notchD},
      {x: x1, y: W - notchD},
      {x: x1, y: W},
      {x: 0, y: W},
    ];
    commitPoints(pts, `Khoét rãnh U ${notchW}×${notchD}mm`);
    setMode('edit');
  };

  const applyArchPreset = () => {
    const archH = Math.min(W * 0.45, Math.max(40, cutSizeB));
    const pts: ContourPoint2D[] = [{x: 0, y: 0}, {x: L, y: 0}];
    const steps = 14;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const angle = t * Math.PI; // 0 (right) -> PI (left)
      const x = round1(L / 2 + (L / 2) * Math.cos(angle));
      const y = round1(W - archH + archH * Math.sin(angle));
      pts.push({x, y});
    }
    commitPoints(pts, 'Vòm cung tròn');
    setMode('edit');
  };

  const applySlopedPreset = () => {
    const drop = Math.max(30, Math.min(W * 0.7, cutSizeB));
    const pts: ContourPoint2D[] = [
      {x: 0, y: 0},
      {x: L, y: 0},
      {x: L, y: W - drop},
      {x: 0, y: W},
    ];
    commitPoints(pts, `Vát chéo gầm cầu thang (-${drop}mm)`);
    setMode('edit');
  };

  const areaM2 = useMemo(
    () => Math.round((polygonAreaMm2(activePoints) / 1_000_000) * 1000) / 1000,
    [activePoints],
  );
  const perimMm = useMemo(
    () => Math.round(polygonPerimeterMm(activePoints)),
    [activePoints],
  );

  // Grid ticks
  const gridStep = Math.max(L, W) > 1200 ? 100 : 50;
  const xTicks: number[] = [];
  for (let x = 0; x <= L; x += gridStep) xTicks.push(x);
  const yTicks: number[] = [];
  for (let y = 0; y <= W; y += gridStep) yTicks.push(y);

  const handleR = Math.max(5.5, Math.max(L, W) * 0.014);
  const strokeW = Math.max(1.5, Math.max(L, W) * 0.003);
  const fontSize = Math.max(11, Math.max(L, W) * 0.022);

  const polyPointsStr = activePoints
    .map((p) => `${p.x},${toSvgY(p.y)}`)
    .join(' ');

  return (
    <div className="flex h-full flex-col bg-[#F8FAFC]">
      {/* Top 2D CAD Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3.5 py-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setMode('edit');
              setDrawDraft([]);
            }}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
              mode === 'edit'
                ? 'bg-blue-600 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <MousePointer2 className="h-3.5 w-3.5" />
            <span>Kéo đỉnh & thêm điểm</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode('draw');
              setDrawDraft([]);
            }}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
              mode === 'draw'
                ? 'bg-emerald-600 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <PenTool className="h-3.5 w-3.5" />
            <span>Vẽ lại biên dạng mới</span>
          </button>

          {mode === 'draw' && drawDraft.length >= 3 && (
            <button
              type="button"
              onClick={handleFinishDraw}
              className="flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Đóng kín hình ({drawDraft.length} đỉnh)</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 text-[11px] text-slate-600">
            <span>Bắt lưới:</span>
            {[1, 5, 10, 20].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSnapMm(s)}
                className={`rounded px-1.5 py-0.5 font-mono text-[11px] ${
                  snapMm === s
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {s}mm
              </button>
            ))}
          </div>

          {contourOverride && (
            <button
              type="button"
              onClick={() => {
                onChangeContour(null);
                setSelectedIdx(0);
              }}
              className="flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Về chữ nhật chuẩn</span>
            </button>
          )}
        </div>
      </div>

      {/* Quick Parametric Shape Strip */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50/90 px-3.5 py-2 text-xs">
        <span className="text-[11px] font-semibold text-slate-600">
          Mẫu biên dạng nhanh:
        </span>
        <select
          value={presetCorner}
          onChange={(e) => setPresetCorner(e.target.value as CornerId)}
          className="h-7 rounded border border-slate-200 bg-white px-2 text-[11px] text-slate-800"
          title="Chọn góc áp dụng"
        >
          <option value="tr">Góc Trên-Phải</option>
          <option value="tl">Góc Trên-Trái</option>
          <option value="br">Góc Dưới-Phải</option>
          <option value="bl">Góc Dưới-Trái</option>
        </select>
        <div className="flex items-center gap-1">
          <span className="text-[11px] text-slate-500">A:</span>
          <NumericInput
            value={cutSizeA}
            min={20}
            max={Math.max(40, L - 20)}
            step={10}
            onChange={setCutSizeA}
            className="h-7 w-16 rounded border border-slate-200 bg-white px-1.5 font-mono text-[11px] text-slate-900 tabular-nums"
          />
        </div>
        <div className="flex items-center gap-1">
          <span className="text-[11px] text-slate-500">B:</span>
          <NumericInput
            value={cutSizeB}
            min={20}
            max={Math.max(40, W - 20)}
            step={10}
            onChange={setCutSizeB}
            className="h-7 w-16 rounded border border-slate-200 bg-white px-1.5 font-mono text-[11px] text-slate-900 tabular-nums"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={applyChamferPreset}
            className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
          >
            Vát góc 45°
          </button>
          <button
            type="button"
            onClick={applyLNotchPreset}
            className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
          >
            Khoét góc L
          </button>
          <button
            type="button"
            onClick={applyUNotchPreset}
            className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
          >
            Khoét rãnh U
          </button>
          <button
            type="button"
            onClick={applyArchPreset}
            className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
          >
            Vòm cung
          </button>
          <button
            type="button"
            onClick={applySlopedPreset}
            className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
          >
            Vát chéo mái
          </button>
        </div>
      </div>

      {/* Main 2D Interactive SVG Canvas */}
      <div className="relative flex-1 min-h-[260px] overflow-hidden p-3">
        <svg
          ref={svgRef}
          viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
          preserveAspectRatio="xMidYMid meet"
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          onClick={handleCanvasClick}
          className={`h-full w-full select-none rounded-lg border border-slate-200 bg-white ${
            mode === 'draw' ? 'cursor-crosshair' : 'cursor-default'
          }`}
        >
          {/* Background CAD Grid */}
          {xTicks.map((x) => (
            <g key={`gx_${x}`}>
              <line
                x1={x}
                y1={0}
                x2={x}
                y2={W}
                stroke="#E2E8F0"
                strokeWidth={strokeW * 0.5}
              />
              <text
                x={x}
                y={W + fontSize * 1.35}
                textAnchor="middle"
                fontSize={fontSize * 0.85}
                fill="#64748B"
                fontFamily="monospace"
              >
                {x}
              </text>
            </g>
          ))}
          {yTicks.map((y) => (
            <g key={`gy_${y}`}>
              <line
                x1={0}
                y1={toSvgY(y)}
                x2={L}
                y2={toSvgY(y)}
                stroke="#E2E8F0"
                strokeWidth={strokeW * 0.5}
              />
              <text
                x={-fontSize * 0.6}
                y={toSvgY(y) + fontSize * 0.3}
                textAnchor="end"
                fontSize={fontSize * 0.85}
                fill="#64748B"
                fontFamily="monospace"
              >
                {y}
              </text>
            </g>
          ))}

          {/* Original Bounding Box Envelope (Dashed Reference) */}
          <rect
            x={0}
            y={0}
            width={L}
            height={W}
            fill="none"
            stroke="#94A3B8"
            strokeWidth={strokeW * 0.7}
            strokeDasharray={`${strokeW * 4} ${strokeW * 3}`}
          />

          {/* Active Panel Contour Fill & Outline */}
          <polygon
            points={polyPointsStr}
            fill={panel.colorHex}
            fillOpacity={0.34}
            stroke="#1D4ED8"
            strokeWidth={strokeW * 1.35}
            strokeLinejoin="round"
          />

          {/* Existing CNC Machining Holes on this Panel (read-only safety reference) */}
          {panelOps.map((op) => {
            if (
              op.kind === 'back_groove' &&
              op.x2 !== undefined &&
              op.y2 !== undefined
            ) {
              return (
                <line
                  key={op.id}
                  x1={op.x}
                  y1={toSvgY(op.y)}
                  x2={op.x2}
                  y2={toSvgY(op.y2)}
                  stroke="#7C3AED"
                  strokeWidth={Math.max(strokeW * 2, op.diameter * 0.5)}
                  strokeOpacity={0.55}
                />
              );
            }
            return (
              <circle
                key={op.id}
                cx={op.x}
                cy={toSvgY(op.y)}
                r={Math.max(strokeW * 1.6, op.diameter / 2)}
                fill={op.customColorHex ?? '#EA580C'}
                fillOpacity={0.65}
                stroke="#FFFFFF"
                strokeWidth={strokeW * 0.5}
              />
            );
          })}

          {/* Edit Mode: Edge Lengths, Midpoint Insert Handles (+) & Draggable Vertices */}
          {mode === 'edit' &&
            activePoints.map((pt, idx) => {
              const next = activePoints[(idx + 1) % activePoints.length];
              const mx = (pt.x + next.x) / 2;
              const my = (pt.y + next.y) / 2;
              const segLen = Math.round(Math.hypot(next.x - pt.x, next.y - pt.y));
              return (
                <g key={`edge_${idx}`}>
                  {/* Segment length label */}
                  {segLen >= 25 && (
                    <text
                      x={mx}
                      y={toSvgY(my) - handleR * 1.25}
                      textAnchor="middle"
                      fontSize={fontSize * 0.78}
                      fill="#1E40AF"
                      fontFamily="monospace"
                      fontWeight="600"
                    >
                      {segLen}
                    </text>
                  )}
                  {/* Midpoint (+) insert vertex handle */}
                  <g
                    className="cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleInsertVertex(idx);
                    }}
                  >
                    <circle
                      cx={mx}
                      cy={toSvgY(my)}
                      r={handleR * 0.72}
                      fill="#FFFFFF"
                      stroke="#0EA5E9"
                      strokeWidth={strokeW * 0.9}
                    />
                    <line
                      x1={mx - handleR * 0.35}
                      y1={toSvgY(my)}
                      x2={mx + handleR * 0.35}
                      y2={toSvgY(my)}
                      stroke="#0EA5E9"
                      strokeWidth={strokeW * 0.8}
                    />
                    <line
                      x1={mx}
                      y1={toSvgY(my) - handleR * 0.35}
                      x2={mx}
                      y2={toSvgY(my) + handleR * 0.35}
                      stroke="#0EA5E9"
                      strokeWidth={strokeW * 0.8}
                    />
                  </g>
                </g>
              );
            })}

          {mode === 'edit' &&
            activePoints.map((pt, idx) => {
              const isSel = idx === safeSelIdx;
              return (
                <g
                  key={`v_${idx}`}
                  className="cursor-grab active:cursor-grabbing"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setSelectedIdx(idx);
                    setDraggingIdx(idx);
                  }}
                >
                  <circle
                    cx={pt.x}
                    cy={toSvgY(pt.y)}
                    r={isSel ? handleR * 1.28 : handleR}
                    fill={isSel ? '#2563EB' : '#FFFFFF'}
                    stroke={isSel ? '#1E3A8A' : '#2563EB'}
                    strokeWidth={strokeW * 1.2}
                  />
                  <text
                    x={pt.x}
                    y={toSvgY(pt.y) - handleR * 1.6}
                    textAnchor="middle"
                    fontSize={fontSize * 0.82}
                    fill={isSel ? '#1D4ED8' : '#334155'}
                    fontFamily="monospace"
                    fontWeight="700"
                  >
                    P{idx + 1}
                  </text>
                </g>
              );
            })}

          {/* Draw New Polygon Mode Overlay */}
          {mode === 'draw' && drawDraft.length > 0 && (
            <g>
              <polyline
                points={drawDraft.map((p) => `${p.x},${toSvgY(p.y)}`).join(' ')}
                fill="none"
                stroke="#059669"
                strokeWidth={strokeW * 1.6}
              />
              {hoverPt && (
                <line
                  x1={drawDraft[drawDraft.length - 1].x}
                  y1={toSvgY(drawDraft[drawDraft.length - 1].y)}
                  x2={hoverPt.x}
                  y2={toSvgY(hoverPt.y)}
                  stroke="#059669"
                  strokeWidth={strokeW}
                  strokeDasharray={`${strokeW * 3} ${strokeW * 2}`}
                />
              )}
              {drawDraft.map((p, i) => (
                <circle
                  key={`d_${i}`}
                  cx={p.x}
                  cy={toSvgY(p.y)}
                  r={i === 0 ? handleR * 1.25 : handleR * 0.9}
                  fill={i === 0 ? '#059669' : '#FFFFFF'}
                  stroke="#059669"
                  strokeWidth={strokeW * 1.1}
                />
              ))}
            </g>
          )}
        </svg>

        {/* Bottom-left Live Cursor & Mode Guide */}
        <div className="pointer-events-none absolute bottom-5 left-5 rounded border border-slate-200 bg-white/95 px-2.5 py-1 font-mono text-[11px] text-slate-700 shadow-xs tabular-nums">
          {mode === 'draw'
            ? `Nhấp để đặt đỉnh (${drawDraft.length} điểm) · Nhấp lại điểm đầu để đóng kín`
            : `Tấm ${panel.code}: ${L} × ${W} mm · Kéo P1..P${activePoints.length} hoặc bấm (+) thêm đỉnh`}
          {hoverPt && (
            <span className="ml-2 font-semibold text-blue-700">
              X={hoverPt.x} · Y={hoverPt.y}
            </span>
          )}
        </div>
      </div>

      {/* Bottom Exact Selected Vertex Coordinate Bar & Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-mono text-xs font-bold text-blue-700">
            Đỉnh P{safeSelIdx + 1}
          </span>
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] text-slate-500">X (mm)</label>
            <NumericInput
              value={selectedVertex.x}
              min={0}
              max={L}
              step={snapMm}
              onChange={(nx) => {
                const next = activePoints.map((v, i) =>
                  i === safeSelIdx ? {...v, x: nx} : v,
                );
                commitPoints(next, 'Chỉnh tọa độ đỉnh');
              }}
              className="h-7 w-20 rounded border border-slate-200 bg-white px-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] text-slate-500">Y (mm)</label>
            <NumericInput
              value={selectedVertex.y}
              min={0}
              max={W}
              step={snapMm}
              onChange={(ny) => {
                const next = activePoints.map((v, i) =>
                  i === safeSelIdx ? {...v, y: ny} : v,
                );
                commitPoints(next, 'Chỉnh tọa độ đỉnh');
              }}
              className="h-7 w-20 rounded border border-slate-200 bg-white px-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => handleInsertVertex(safeSelIdx)}
            className="flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3 w-3" />
            <span>Chèn đỉnh sau P{safeSelIdx + 1}</span>
          </button>

          <button
            type="button"
            disabled={activePoints.length <= 3}
            onClick={() => handleDeleteVertex(safeSelIdx)}
            className="flex items-center gap-1 rounded border border-red-200 bg-white px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 disabled:opacity-40"
          >
            <Trash2 className="h-3 w-3" />
            <span>Xóa đỉnh</span>
          </button>
        </div>

        <div className="flex items-center gap-3 font-mono text-[11px] text-slate-600 tabular-nums">
          <span>{activePoints.length} đỉnh</span>
          <span aria-hidden="true">·</span>
          <span>DT: {areaM2} m²</span>
          <span aria-hidden="true">·</span>
          <span>Chu vi: {perimMm} mm</span>
        </div>
      </div>
    </div>
  );
};
