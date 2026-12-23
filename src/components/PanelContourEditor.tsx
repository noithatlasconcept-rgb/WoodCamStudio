import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Check,
  Compass,
  Crosshair,
  Magnet,
  Maximize2,
  MousePointer2,
  PenTool,
  Plus,
  Redo2,
  RotateCcw,
  Ruler,
  Scissors,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  ContourPoint2D,
  MachiningOp,
  Panel,
  PanelContourOverride,
  PanelResizeAnchor,
  PanelSizeOverride,
} from '../types/cabinet';
import {NumericInput} from './NumericInput';

interface PanelContourEditorProps {
  panel: Panel;
  panelOps: MachiningOp[];
  contourOverride?: PanelContourOverride;
  sizeOverride?: PanelSizeOverride;
  onChangeContour: (override: PanelContourOverride | null) => void;
  onChangeSize?: (override: PanelSizeOverride | null) => void;
  theme?: 'dark' | 'light';
}

type CornerId = 'tl' | 'tr' | 'bl' | 'br';
type DatumOriginId = 'bl' | 'tl' | 'br' | 'tr' | 'center';
type ToolMode = 'edit' | 'draw' | 'ref_x' | 'ref_y';
type SubBarTab = 'size' | 'datum_ref' | 'presets';

interface ReferenceLine2D {
  id: string;
  axis: 'x' | 'y'; // 'x' = vertical line at x=posMm, 'y' = horizontal line at y=posMm
  posMm: number;
}

type SnapBadgeKind =
  | 'close_loop'
  | 'intersection'
  | 'corner'
  | 'center'
  | 'vertex'
  | 'midpoint'
  | 'hole'
  | 'guide'
  | 'grid';

interface SnapGuideLine {
  axis: 'x' | 'y';
  posMm: number;
  color: string;
}

interface SnapResult {
  pt: ContourPoint2D;
  kind: SnapBadgeKind;
  label: string;
  guides: SnapGuideLine[];
}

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

const DATUM_LABELS: Record<DatumOriginId, string> = {
  bl: 'Góc Dưới-Trái (0,0)',
  tl: 'Góc Trên-Trái',
  br: 'Góc Dưới-Phải',
  tr: 'Góc Trên-Phải',
  center: 'Tâm tấm (CL)',
};

export const PanelContourEditor: React.FC<PanelContourEditorProps> = ({
  panel,
  panelOps,
  contourOverride,
  sizeOverride,
  onChangeContour,
  onChangeSize,
  theme = 'dark',
}) => {
  const isLight = theme === 'light';
  const gridStroke = isLight ? '#E2E8F0' : '#1E2638';
  const L = panel.cutLength;
  const W = panel.cutWidth;

  const hasAutoContour = Boolean(
    !contourOverride && panel.customContour && panel.customContour.length >= 3,
  );

  const activePoints: ContourPoint2D[] = useMemo(() => {
    if (contourOverride && contourOverride.points.length >= 3) {
      return contourOverride.points;
    }
    if (panel.customContour && panel.customContour.length >= 3) {
      return panel.customContour;
    }
    return defaultRect(L, W);
  }, [contourOverride, panel.customContour, L, W]);

  // Tool & Navigation states
  const [mode, setMode] = useState<ToolMode>('edit');
  const [subTab, setSubTab] = useState<SubBarTab>('size');
  const [snapEnabled, setSnapEnabled] = useState<boolean>(true);
  const [orthoLock, setOrthoLock] = useState<boolean>(false);
  const [snapMm, setSnapMm] = useState<number>(5);
  const [datumOrigin, setDatumOrigin] = useState<DatumOriginId>('bl');
  const [showCenterLines, setShowCenterLines] = useState<boolean>(true);

  // Reference lines (user construction lines)
  const [refLines, setRefLines] = useState<ReferenceLine2D[]>([]);
  const [newRefAxis, setNewRefAxis] = useState<'x' | 'y'>('x');
  const [newRefOffset, setNewRefOffset] = useState<number>(100);
  const [draggingRefId, setDraggingRefId] = useState<string | null>(null);

  // Vertex / Edge / Draw states
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [draggingEdge, setDraggingEdge] = useState<{
    idx: number;
    startClientPt: ContourPoint2D;
    origA: ContourPoint2D;
    origB: ContourPoint2D;
    normal: ContourPoint2D;
  } | null>(null);
  const [editingEdgeIdx, setEditingEdgeIdx] = useState<number | null>(null);
  const [editingEdgeLenVal, setEditingEdgeLenVal] = useState<number>(100);

  const [drawDraft, setDrawDraft] = useState<ContourPoint2D[]>([]);
  const [drawInputX, setDrawInputX] = useState<number>(0);
  const [drawInputY, setDrawInputY] = useState<number>(0);
  const [drawInputRelative, setDrawInputRelative] = useState<boolean>(false);
  const [hoverSnap, setHoverSnap] = useState<SnapResult | null>(null);

  // Zoom & Pan (normalized viewport transform around base viewBox)
  const [zoom, setZoom] = useState<number>(1);
  const [panMm, setPanMm] = useState<ContourPoint2D>({x: 0, y: 0});
  const [panning, setPanning] = useState<{
    startClientX: number;
    startClientY: number;
    startPan: ContourPoint2D;
  } | null>(null);
  const [spacePressed, setSpacePressed] = useState<boolean>(false);

  // Local Undo/Redo stack for 2D contour edits
  const [undoStack, setUndoStack] = useState<(PanelContourOverride | null)[]>(
    [],
  );
  const [redoStack, setRedoStack] = useState<(PanelContourOverride | null)[]>(
    [],
  );
  const dragSnapshotPushedRef = useRef<boolean>(false);

  // Size editor local anchor controls
  const [resizeAnchorU, setResizeAnchorU] = useState<PanelResizeAnchor>(
    sizeOverride?.anchorU ?? 'center',
  );
  const [resizeAnchorV, setResizeAnchorV] = useState<PanelResizeAnchor>(
    sizeOverride?.anchorV ?? 'center',
  );

  // Parametric contour presets
  const [presetCorner, setPresetCorner] = useState<CornerId>('tr');
  const [cutSizeA, setCutSizeA] = useState<number>(
    Math.min(120, Math.max(20, Math.round(L * 0.25))),
  );
  const [cutSizeB, setCutSizeB] = useState<number>(
    Math.min(120, Math.max(20, Math.round(W * 0.25))),
  );

  const svgRef = useRef<SVGSVGElement | null>(null);

  // Reset transient CAD states when switching panel
  useEffect(() => {
    setMode('edit');
    setSelectedIdx(0);
    setDraggingIdx(null);
    setDraggingEdge(null);
    setDraggingRefId(null);
    setEditingEdgeIdx(null);
    setDrawDraft([]);
    setHoverSnap(null);
    setZoom(1);
    setPanMm({x: 0, y: 0});
    setUndoStack([]);
    setRedoStack([]);
    setCutSizeA(Math.min(120, Math.max(20, Math.round(L * 0.25))));
    setCutSizeB(Math.min(120, Math.max(20, Math.round(W * 0.25))));
  }, [panel.id]);

  useEffect(() => {
    setResizeAnchorU(sizeOverride?.anchorU ?? 'center');
    setResizeAnchorV(sizeOverride?.anchorV ?? 'center');
  }, [sizeOverride?.anchorU, sizeOverride?.anchorV, panel.id]);

  // Global pointer-up safeguard
  useEffect(() => {
    if (
      draggingIdx === null &&
      draggingEdge === null &&
      draggingRefId === null &&
      panning === null
    ) {
      return;
    }
    const onWinUp = () => {
      setDraggingIdx(null);
      setDraggingEdge(null);
      setDraggingRefId(null);
      setPanning(null);
      dragSnapshotPushedRef.current = false;
    };
    window.addEventListener('pointerup', onWinUp);
    window.addEventListener('pointercancel', onWinUp);
    return () => {
      window.removeEventListener('pointerup', onWinUp);
      window.removeEventListener('pointercancel', onWinUp);
    };
  }, [draggingIdx, draggingEdge, draggingRefId, panning]);

  // Datum Origin Coordinate Conversion (Canonical panel CNC mm <-> Active Datum mm)
  const datumOriginPt = useMemo<ContourPoint2D>(() => {
    switch (datumOrigin) {
      case 'tl':
        return {x: 0, y: W};
      case 'br':
        return {x: L, y: 0};
      case 'tr':
        return {x: L, y: W};
      case 'center':
        return {x: round1(L / 2), y: round1(W / 2)};
      case 'bl':
      default:
        return {x: 0, y: 0};
    }
  }, [datumOrigin, L, W]);

  const datumSign = useMemo<{sx: 1 | -1; sy: 1 | -1}>(() => {
    switch (datumOrigin) {
      case 'tl':
        return {sx: 1, sy: -1};
      case 'br':
        return {sx: -1, sy: 1};
      case 'tr':
        return {sx: -1, sy: -1};
      case 'center':
      case 'bl':
      default:
        return {sx: 1, sy: 1};
    }
  }, [datumOrigin]);

  const toDatum = useCallback(
    (pt: ContourPoint2D): ContourPoint2D => ({
      x: round1((pt.x - datumOriginPt.x) * datumSign.sx),
      y: round1((pt.y - datumOriginPt.y) * datumSign.sy),
    }),
    [datumOriginPt, datumSign],
  );

  const fromDatum = useCallback(
    (dx: number, dy: number): ContourPoint2D => ({
      x: round1(
        Math.max(0, Math.min(L, datumOriginPt.x + dx * datumSign.sx)),
      ),
      y: round1(
        Math.max(0, Math.min(W, datumOriginPt.y + dy * datumSign.sy)),
      ),
    }),
    [datumOriginPt, datumSign, L, W],
  );

  // SVG viewport & Zoom/Pan math
  const basePad = Math.max(58, Math.max(L, W) * 0.13);
  const baseVbW = L + basePad * 2;
  const baseVbH = W + basePad * 2;
  const vbW = baseVbW / zoom;
  const vbH = baseVbH / zoom;
  const centerBaseX = L / 2;
  const centerBaseY = W / 2;
  const vbX = centerBaseX - vbW / 2 + panMm.x;
  const vbY = centerBaseY - vbH / 2 + panMm.y;

  const toSvgY = useCallback((y: number) => W - y, [W]);
  const fromSvgY = useCallback((sy: number) => W - sy, [W]);

  // Scale-invariant UI metrics in SVG mm units
  const mmPerViewUnit = Math.max(vbW, vbH);
  const handleR = Math.max(3.5, mmPerViewUnit * 0.0115);
  const strokeW = Math.max(0.8, mmPerViewUnit * 0.0024);
  const fontSize = Math.max(8, mmPerViewUnit * 0.0175);

  const safeSelIdx = Math.min(selectedIdx, Math.max(0, activePoints.length - 1));
  const selectedVertex = activePoints[safeSelIdx] ?? {x: 0, y: 0};
  const selectedVertexDatum = toDatum(selectedVertex);

  // Commit contour with Undo stack support
  const pushUndoSnapshot = useCallback(() => {
    setUndoStack((prev) => [
      ...prev.slice(-29),
      contourOverride ? structuredClone(contourOverride) : null,
    ]);
    setRedoStack([]);
  }, [contourOverride]);

  const commitPoints = useCallback(
    (pts: ContourPoint2D[], presetLabel?: string, recordUndo = true) => {
      if (recordUndo) {
        pushUndoSnapshot();
      }
      onChangeContour({
        points: pts.map((p) => ({
          x: round1(Math.max(0, Math.min(L, p.x))),
          y: round1(Math.max(0, Math.min(W, p.y))),
        })),
        presetLabel: presetLabel ?? 'Biên dạng tùy chỉnh',
      });
    },
    [L, W, onChangeContour, pushUndoSnapshot],
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [
      ...r,
      contourOverride ? structuredClone(contourOverride) : null,
    ]);
    setUndoStack((u) => u.slice(0, -1));
    onChangeContour(prev);
  }, [undoStack, contourOverride, onChangeContour]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((u) => [
      ...u,
      contourOverride ? structuredClone(contourOverride) : null,
    ]);
    setRedoStack((r) => r.slice(0, -1));
    onChangeContour(next);
  }, [redoStack, contourOverride, onChangeContour]);

  const handleDeleteVertex = useCallback(
    (idx: number) => {
      if (activePoints.length <= 3) return;
      const next = activePoints.filter((_, i) => i !== idx);
      commitPoints(next, 'Chỉnh biên dạng 2D');
      setSelectedIdx(Math.max(0, idx - 1));
    },
    [activePoints, commitPoints],
  );

  // Keyboard shortcuts (Space to pan, Ctrl+Z/Y undo/redo, Delete vertex, Esc exit draw)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        setSpacePressed(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (e.key === 'Escape') {
        if (mode !== 'edit') {
          setMode('edit');
          setDrawDraft([]);
        }
        setEditingEdgeIdx(null);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (mode === 'draw' && drawDraft.length > 0) {
          e.preventDefault();
          setDrawDraft((d) => d.slice(0, -1));
        } else if (mode === 'edit' && activePoints.length > 3) {
          e.preventDefault();
          handleDeleteVertex(safeSelIdx);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    mode,
    drawDraft.length,
    activePoints.length,
    safeSelIdx,
    handleUndo,
    handleRedo,
    handleDeleteVertex,
  ]);

  // Convert raw pointer client position to un-snapped panel mm coordinates
  const clientToRawPanelPt = useCallback(
    (clientX: number, clientY: number): ContourPoint2D | null => {
      const svg = svgRef.current;
      if (!svg) return null;
      const pt = svg.createSVGPoint();
      pt.x = clientX;
      pt.y = clientY;
      const ctm = svg.getScreenCTM();
      if (!ctm) return null;
      const loc = pt.matrixTransform(ctm.inverse());
      return {
        x: loc.x,
        y: fromSvgY(loc.y),
      };
    },
    [fromSvgY],
  );

  // Dynamic screen-space snap tolerance (14px on screen -> exact mm at current zoom)
  const getSnapRadiusMm = useCallback(() => {
    const svg = svgRef.current;
    if (!svg) return Math.max(8, mmPerViewUnit * 0.025);
    const rect = svg.getBoundingClientRect();
    const pxW = Math.max(200, rect.width);
    return Math.max(3, (vbW / pxW) * 14);
  }, [vbW, mmPerViewUnit]);

  // =========================================================================
  // MULTI-PRIORITY CAD OSNAP ENGINE
  // =========================================================================
  const resolveSnappedPoint = useCallback(
    (
      rawPt: ContourPoint2D,
      opts?: {
        shiftKey?: boolean;
        excludeVertexIdx?: number | null;
        anchorForOrtho?: ContourPoint2D | null;
      },
    ): SnapResult => {
      const clampedRaw: ContourPoint2D = {
        x: Math.max(0, Math.min(L, rawPt.x)),
        y: Math.max(0, Math.min(W, rawPt.y)),
      };

      const useOrtho = Boolean(orthoLock || opts?.shiftKey);
      let working = {...clampedRaw};
      const anchor = opts?.anchorForOrtho ?? null;
      if (useOrtho && anchor) {
        const dx = working.x - anchor.x;
        const dy = working.y - anchor.y;
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        if (absX >= absY) {
          working.y = anchor.y;
        } else {
          working.x = anchor.x;
        }
      }

      const clampOut = (p: ContourPoint2D): ContourPoint2D => ({
        x: round1(Math.max(0, Math.min(L, p.x))),
        y: round1(Math.max(0, Math.min(W, p.y))),
      });

      if (!snapEnabled) {
        return {
          pt: clampOut(working),
          kind: 'grid',
          label: 'Tự do',
          guides: [],
        };
      }

      const tol = getSnapRadiusMm();

      // Priority 1: Close Loop in Draw Mode
      if (mode === 'draw' && drawDraft.length >= 3) {
        const first = drawDraft[0];
        if (Math.hypot(working.x - first.x, working.y - first.y) <= tol * 1.3) {
          return {
            pt: {...first},
            kind: 'close_loop',
            label: 'Đóng kín đa giác',
            guides: [],
          };
        }
      }

      // Collect all structural & user reference X and Y coordinates
      const xRefCoords: {pos: number; isUser: boolean; label: string}[] = [
        {pos: 0, isUser: false, label: 'Mép trái'},
        {pos: L, isUser: false, label: 'Mép phải'},
      ];
      const yRefCoords: {pos: number; isUser: boolean; label: string}[] = [
        {pos: 0, isUser: false, label: 'Mép dưới'},
        {pos: W, isUser: false, label: 'Mép trên'},
      ];
      if (showCenterLines) {
        xRefCoords.push({pos: round1(L / 2), isUser: false, label: 'Tâm X'});
        yRefCoords.push({pos: round1(W / 2), isUser: false, label: 'Tâm Y'});
      }
      refLines.forEach((rl) => {
        if (rl.axis === 'x') {
          xRefCoords.push({pos: rl.posMm, isUser: true, label: `Gióng X`});
        } else {
          yRefCoords.push({pos: rl.posMm, isUser: true, label: `Gióng Y`});
        }
      });

      // Priority 2: Point targets (Corners, Panel Center, Ref Intersections, Existing Vertices, Midpoints, CNC Hole Centers)
      let bestPointCandidate: {
        pt: ContourPoint2D;
        dist: number;
        priority: number;
        kind: SnapBadgeKind;
        label: string;
        guides: SnapGuideLine[];
      } | null = null;

      const considerPoint = (
        pt: ContourPoint2D,
        priority: number,
        kind: SnapBadgeKind,
        label: string,
        guides: SnapGuideLine[] = [],
      ) => {
        const d = Math.hypot(working.x - pt.x, working.y - pt.y);
        if (d > tol) return;
        if (
          !bestPointCandidate ||
          priority < bestPointCandidate.priority ||
          (priority === bestPointCandidate.priority && d < bestPointCandidate.dist)
        ) {
          bestPointCandidate = {
            pt: clampOut(pt),
            dist: d,
            priority,
            kind,
            label,
            guides,
          };
        }
      };

      // 2a. Reference line intersections + panel corners + center
      for (const xr of xRefCoords) {
        for (const yr of yRefCoords) {
          const isCorner =
            (xr.pos === 0 || xr.pos === L) && (yr.pos === 0 || yr.pos === W);
          const isCenter =
            showCenterLines &&
            Math.abs(xr.pos - L / 2) < 0.2 &&
            Math.abs(yr.pos - W / 2) < 0.2;
          const isUserHit = xr.isUser || yr.isUser;
          const guides: SnapGuideLine[] = [];
          if (xr.isUser) guides.push({axis: 'x', posMm: xr.pos, color: '#F59E0B'});
          if (yr.isUser) guides.push({axis: 'y', posMm: yr.pos, color: '#F59E0B'});
          considerPoint(
            {x: xr.pos, y: yr.pos},
            isUserHit ? 1 : isCorner ? 1 : 2,
            isUserHit ? 'intersection' : isCorner ? 'corner' : isCenter ? 'center' : 'intersection',
            isUserHit
              ? 'Giao đường gióng'
              : isCorner
                ? 'Góc tấm'
                : isCenter
                  ? 'Tâm tấm (CL)'
                  : 'Giao đường tâm',
            guides,
          );
        }
      }

      // 2b. Existing polygon vertices & midpoints
      const polySource = mode === 'draw' ? drawDraft : activePoints;
      polySource.forEach((v, idx) => {
        if (opts?.excludeVertexIdx === idx) return;
        considerPoint(v, 2, 'vertex', `Đỉnh P${idx + 1}`);
      });

      if (mode === 'edit' || mode === 'draw') {
        activePoints.forEach((a, idx) => {
          const b = activePoints[(idx + 1) % activePoints.length];
          if (
            opts?.excludeVertexIdx === idx ||
            opts?.excludeVertexIdx === (idx + 1) % activePoints.length
          ) {
            return;
          }
          considerPoint(
            {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2},
            3,
            'midpoint',
            'Trung điểm cạnh',
          );
        });
      }

      // 2c. Existing CNC hole centers
      panelOps.forEach((op) => {
        if (op.kind === 'back_groove' || op.kind === 'led_groove') return;
        considerPoint({x: op.x, y: op.y}, 4, 'hole', `Tâm lỗ Ø${op.diameter}`);
      });

      if (bestPointCandidate) {
        const hit = bestPointCandidate as {
          pt: ContourPoint2D;
          kind: SnapBadgeKind;
          label: string;
          guides: SnapGuideLine[];
        };
        return {
          pt: hit.pt,
          kind: hit.kind,
          label: hit.label,
          guides: hit.guides,
        };
      }

      // Priority 3: Independent X / Y Axis Tracking (Reference lines + Centerlines + Panel edges + Neighboring Vertices)
      const xGuidePool: {pos: number; label: string; color: string}[] =
        xRefCoords.map((xr) => ({
          pos: xr.pos,
          label: xr.label,
          color: xr.isUser ? '#F59E0B' : '#22D3EE',
        }));
      const yGuidePool: {pos: number; label: string; color: string}[] =
        yRefCoords.map((yr) => ({
          pos: yr.pos,
          label: yr.label,
          color: yr.isUser ? '#F59E0B' : '#22D3EE',
        }));

      // Add neighboring / existing vertices for orthogonal alignment tracking
      const alignVerts =
        mode === 'draw'
          ? drawDraft
          : activePoints.filter((_, idx) => idx !== opts?.excludeVertexIdx);
      alignVerts.forEach((v, i) => {
        xGuidePool.push({pos: v.x, label: `Thẳng X (P${i + 1})`, color: '#E879F9'});
        yGuidePool.push({pos: v.y, label: `Thẳng Y (P${i + 1})`, color: '#E879F9'});
      });

      let snappedX = working.x;
      let hitX: {pos: number; label: string; color: string} | null = null;
      let bestDx = tol * 0.85;
      for (const xg of xGuidePool) {
        const d = Math.abs(working.x - xg.pos);
        if (d < bestDx) {
          bestDx = d;
          snappedX = xg.pos;
          hitX = xg;
        }
      }

      let snappedY = working.y;
      let hitY: {pos: number; label: string; color: string} | null = null;
      let bestDy = tol * 0.85;
      for (const yg of yGuidePool) {
        const d = Math.abs(working.y - yg.pos);
        if (d < bestDy) {
          bestDy = d;
          snappedY = yg.pos;
          hitY = yg;
        }
      }

      const guides: SnapGuideLine[] = [];
      if (hitX) guides.push({axis: 'x', posMm: hitX.pos, color: hitX.color});
      if (hitY) guides.push({axis: 'y', posMm: hitY.pos, color: hitY.color});

      // Fallback grid snap for any axis NOT locked to a reference/alignment guide
      const snapToGrid = (v: number) =>
        snapMm >= 1 ? Math.round(v / snapMm) * snapMm : round1(v * 2) / 2;

      if (!hitX) snappedX = snapToGrid(snappedX);
      if (!hitY) snappedY = snapToGrid(snappedY);

      if (hitX && hitY) {
        return {
          pt: clampOut({x: snappedX, y: snappedY}),
          kind: 'intersection',
          label: `${hitX.label} × ${hitY.label}`,
          guides,
        };
      }
      if (hitX || hitY) {
        const activeHit = hitX ?? hitY!;
        return {
          pt: clampOut({x: snappedX, y: snappedY}),
          kind: 'guide',
          label: useOrtho ? `${activeHit.label} · 90°` : activeHit.label,
          guides,
        };
      }

      return {
        pt: clampOut({x: snappedX, y: snappedY}),
        kind: 'grid',
        label: useOrtho ? `Lưới ${snapMm}mm · 90°` : `Lưới ${snapMm}mm`,
        guides:
          useOrtho && anchor
            ? [
                Math.abs(snappedX - anchor.x) < 0.2
                  ? {axis: 'x', posMm: anchor.x, color: '#34D399'}
                  : {axis: 'y', posMm: anchor.y, color: '#34D399'},
              ]
            : [],
      };
    },
    [
      L,
      W,
      orthoLock,
      snapEnabled,
      getSnapRadiusMm,
      mode,
      drawDraft,
      showCenterLines,
      refLines,
      activePoints,
      panelOps,
      snapMm,
    ],
  );

  // =========================================================================
  // REFERENCE LINE HELPERS
  // =========================================================================
  const addRefLineFromDatum = (axis: 'x' | 'y', datumVal: number) => {
    const canon =
      axis === 'x'
        ? round1(Math.max(0, Math.min(L, datumOriginPt.x + datumVal * datumSign.sx)))
        : round1(Math.max(0, Math.min(W, datumOriginPt.y + datumVal * datumSign.sy)));
    setRefLines((prev) => {
      if (prev.some((r) => r.axis === axis && Math.abs(r.posMm - canon) < 0.2)) {
        return prev;
      }
      return [
        ...prev,
        {
          id: `ref_${axis}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          axis,
          posMm: canon,
        },
      ];
    });
  };

  const applyQuickRefPreset = (kind: 'half' | 'thirds' | 'margin50' | 'margin100') => {
    const additions: ReferenceLine2D[] = [];
    const pushIfNew = (axis: 'x' | 'y', posMm: number) => {
      const p = round1(posMm);
      if (p <= 1 || p >= (axis === 'x' ? L - 1 : W - 1)) return;
      additions.push({
        id: `ref_${axis}_${p}_${Math.random().toString(36).slice(2, 5)}`,
        axis,
        posMm: p,
      });
    };
    if (kind === 'half') {
      pushIfNew('x', L / 2);
      pushIfNew('y', W / 2);
    } else if (kind === 'thirds') {
      pushIfNew('x', L / 3);
      pushIfNew('x', (L * 2) / 3);
      pushIfNew('y', W / 3);
      pushIfNew('y', (W * 2) / 3);
    } else if (kind === 'margin50') {
      pushIfNew('x', 50);
      pushIfNew('x', L - 50);
      pushIfNew('y', 50);
      pushIfNew('y', W - 50);
    } else {
      pushIfNew('x', 100);
      pushIfNew('x', L - 100);
      pushIfNew('y', 100);
      pushIfNew('y', W - 100);
    }
    setRefLines((prev) => {
      const merged = [...prev];
      additions.forEach((a) => {
        if (!merged.some((m) => m.axis === a.axis && Math.abs(m.posMm - a.posMm) < 0.5)) {
          merged.push(a);
        }
      });
      return merged;
    });
  };

  // =========================================================================
  // POINTER & WHEEL HANDLERS
  // =========================================================================
  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    const nextZoom = Math.max(0.7, Math.min(8, zoom * factor));
    if (Math.abs(nextZoom - zoom) < 0.001) return;

    // Zoom smoothly toward mouse pointer
    const raw = clientToRawPanelPt(e.clientX, e.clientY);
    if (raw) {
      const svgY = toSvgY(raw.y);
      const ratio = 1 - zoom / nextZoom;
      setPanMm((p) => ({
        x: round1(p.x + (raw.x - (centerBaseX + p.x)) * ratio),
        y: round1(p.y + (svgY - (centerBaseY + p.y)) * ratio),
      }));
    }
    setZoom(nextZoom);
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button === 1 || (e.button === 0 && spacePressed)) {
      e.preventDefault();
      setPanning({
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPan: {...panMm},
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    // Active canvas panning
    if (panning && svgRef.current) {
      const rect = svgRef.current.getBoundingClientRect();
      const dxMm = ((e.clientX - panning.startClientX) / Math.max(1, rect.width)) * vbW;
      const dyMm = ((e.clientY - panning.startClientY) / Math.max(1, rect.height)) * vbH;
      setPanMm({
        x: round1(panning.startPan.x - dxMm),
        y: round1(panning.startPan.y - dyMm),
      });
      return;
    }

    const raw = clientToRawPanelPt(e.clientX, e.clientY);
    if (!raw) return;

    // Dragging a user reference line directly on canvas
    if (draggingRefId) {
      const line = refLines.find((r) => r.id === draggingRefId);
      if (line) {
        const snapRes = resolveSnappedPoint(raw, {shiftKey: e.shiftKey});
        const nextPos = line.axis === 'x' ? snapRes.pt.x : snapRes.pt.y;
        setRefLines((prev) =>
          prev.map((r) => (r.id === draggingRefId ? {...r, posMm: nextPos} : r)),
        );
        setHoverSnap(snapRes);
      }
      return;
    }

    // Dragging a whole polygon edge parallel to itself
    if (mode === 'edit' && draggingEdge) {
      if (!dragSnapshotPushedRef.current) {
        pushUndoSnapshot();
        dragSnapshotPushedRef.current = true;
      }
      const dx = raw.x - draggingEdge.startClientPt.x;
      const dy = raw.y - draggingEdge.startClientPt.y;
      const proj = dx * draggingEdge.normal.x + dy * draggingEdge.normal.y;
      const snappedProj =
        snapEnabled && snapMm >= 1 ? Math.round(proj / snapMm) * snapMm : round1(proj);
      const nextA: ContourPoint2D = {
        x: round1(Math.max(0, Math.min(L, draggingEdge.origA.x + draggingEdge.normal.x * snappedProj))),
        y: round1(Math.max(0, Math.min(W, draggingEdge.origA.y + draggingEdge.normal.y * snappedProj))),
      };
      const nextB: ContourPoint2D = {
        x: round1(Math.max(0, Math.min(L, draggingEdge.origB.x + draggingEdge.normal.x * snappedProj))),
        y: round1(Math.max(0, Math.min(W, draggingEdge.origB.y + draggingEdge.normal.y * snappedProj))),
      };
      const idxA = draggingEdge.idx;
      const idxB = (draggingEdge.idx + 1) % activePoints.length;
      const nextPts = activePoints.map((v, i) =>
        i === idxA ? nextA : i === idxB ? nextB : v,
      );
      commitPoints(nextPts, 'Kéo cạnh song song', false);
      setHoverSnap({
        pt: {x: round1((nextA.x + nextB.x) / 2), y: round1((nextA.y + nextB.y) / 2)},
        kind: 'guide',
        label: `Dịch cạnh ${snappedProj >= 0 ? '+' : ''}${snappedProj}mm`,
        guides: [],
      });
      return;
    }

    // Determine anchor for ortho tracking
    const anchorForOrtho =
      mode === 'draw' && drawDraft.length > 0
        ? drawDraft[drawDraft.length - 1]
        : mode === 'edit' && draggingIdx !== null
          ? activePoints[(draggingIdx - 1 + activePoints.length) % activePoints.length]
          : null;

    const snapRes = resolveSnappedPoint(raw, {
      shiftKey: e.shiftKey,
      excludeVertexIdx: draggingIdx,
      anchorForOrtho,
    });
    setHoverSnap(snapRes);

    // Dragging a vertex
    if (mode === 'edit' && draggingIdx !== null) {
      if (!dragSnapshotPushedRef.current) {
        pushUndoSnapshot();
        dragSnapshotPushedRef.current = true;
      }
      const next = activePoints.map((v, i) => (i === draggingIdx ? snapRes.pt : v));
      commitPoints(next, 'Chỉnh đỉnh thủ công', false);
    }
  };

  const handlePointerUp = () => {
    setDraggingIdx(null);
    setDraggingEdge(null);
    setDraggingRefId(null);
    setPanning(null);
    dragSnapshotPushedRef.current = false;
  };

  const handleCanvasClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (spacePressed || panning) return;
    const raw = clientToRawPanelPt(e.clientX, e.clientY);
    if (!raw) return;

    // Quick drop Reference Line modes
    if (mode === 'ref_x' || mode === 'ref_y') {
      const snapRes = resolveSnappedPoint(raw, {shiftKey: e.shiftKey});
      const axis = mode === 'ref_x' ? 'x' : 'y';
      const posMm = axis === 'x' ? snapRes.pt.x : snapRes.pt.y;
      setRefLines((prev) => {
        if (prev.some((r) => r.axis === axis && Math.abs(r.posMm - posMm) < 0.2)) {
          return prev;
        }
        return [
          ...prev,
          {id: `ref_${axis}_${Date.now()}`, axis, posMm: round1(posMm)},
        ];
      });
      return;
    }

    if (mode !== 'draw') return;

    const anchor =
      drawDraft.length > 0 ? drawDraft[drawDraft.length - 1] : null;
    const snapRes = resolveSnappedPoint(raw, {
      shiftKey: e.shiftKey,
      anchorForOrtho: anchor,
    });

    if (snapRes.kind === 'close_loop' && drawDraft.length >= 3) {
      commitPoints(drawDraft, 'Vẽ tự do 2D');
      setDrawDraft([]);
      setMode('edit');
      setSelectedIdx(0);
      return;
    }

    setDrawDraft((prev) => [...prev, snapRes.pt]);
  };

  const handleAddDrawPointByCoords = () => {
    let nextPt: ContourPoint2D;
    if (drawInputRelative && drawDraft.length > 0) {
      const last = drawDraft[drawDraft.length - 1];
      nextPt = {
        x: round1(Math.max(0, Math.min(L, last.x + drawInputX * datumSign.sx))),
        y: round1(Math.max(0, Math.min(W, last.y + drawInputY * datumSign.sy))),
      };
    } else {
      nextPt = fromDatum(drawInputX, drawInputY);
    }
    setDrawDraft((prev) => [...prev, nextPt]);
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

  const handleApplyExactEdgeLength = (edgeIdx: number, targetLen: number) => {
    const a = activePoints[edgeIdx];
    const bIdx = (edgeIdx + 1) % activePoints.length;
    const b = activePoints[bIdx];
    const curLen = Math.hypot(b.x - a.x, b.y - a.y);
    if (curLen < 0.1 || targetLen < 5) {
      setEditingEdgeIdx(null);
      return;
    }
    const ux = (b.x - a.x) / curLen;
    const uy = (b.y - a.y) / curLen;
    const nextB: ContourPoint2D = {
      x: round1(Math.max(0, Math.min(L, a.x + ux * targetLen))),
      y: round1(Math.max(0, Math.min(W, a.y + uy * targetLen))),
    };
    const next = activePoints.map((v, i) => (i === bIdx ? nextB : v));
    commitPoints(next, `Đặt cạnh ${round1(targetLen)}mm`);
    setEditingEdgeIdx(null);
  };

  // --- Panel Dimension Override Handlers ---
  const patchPanelSize = (patch: Partial<PanelSizeOverride>) => {
    if (!onChangeSize) return;
    const next: PanelSizeOverride = {
      lengthMm: sizeOverride?.lengthMm ?? panel.finishedLength,
      widthMm: sizeOverride?.widthMm ?? panel.finishedWidth,
      thicknessMm: sizeOverride?.thicknessMm ?? panel.thickness,
      anchorU: resizeAnchorU,
      anchorV: resizeAnchorV,
      ...patch,
    };
    onChangeSize(next);
  };

  // --- Parametric Woodworking Contour Presets ---
  const applyChamferPreset = () => {
    const a = Math.max(15, Math.min(L - 15, cutSizeA));
    const b = Math.max(15, Math.min(W - 15, cutSizeB));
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
    const a = Math.max(15, Math.min(L - 25, cutSizeA));
    const b = Math.max(15, Math.min(W - 25, cutSizeB));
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

  const applyFilletPreset = () => {
    const r = Math.max(15, Math.min(Math.min(L, W) * 0.45, cutSizeA));
    const segs = 8;
    const arcPts = (cx: number, cy: number, a0: number, a1: number) => {
      const out: ContourPoint2D[] = [];
      for (let i = 0; i <= segs; i++) {
        const ang = a0 + ((a1 - a0) * i) / segs;
        out.push({
          x: round1(cx + r * Math.cos(ang)),
          y: round1(cy + r * Math.sin(ang)),
        });
      }
      return out;
    };
    let pts: ContourPoint2D[];
    if (presetCorner === 'tr') {
      pts = [
        {x: 0, y: 0},
        {x: L, y: 0},
        ...arcPts(L - r, W - r, 0, Math.PI / 2),
        {x: 0, y: W},
      ];
    } else if (presetCorner === 'tl') {
      pts = [
        {x: 0, y: 0},
        {x: L, y: 0},
        {x: L, y: W},
        ...arcPts(r, W - r, Math.PI / 2, Math.PI),
      ];
    } else if (presetCorner === 'br') {
      pts = [
        {x: 0, y: 0},
        ...arcPts(L - r, r, -Math.PI / 2, 0),
        {x: L, y: W},
        {x: 0, y: W},
      ];
    } else {
      pts = [
        ...arcPts(r, r, Math.PI, (3 * Math.PI) / 2),
        {x: L, y: 0},
        {x: L, y: W},
        {x: 0, y: W},
      ];
    }
    commitPoints(pts, `Bo tròn góc R${r}mm`);
    setMode('edit');
  };

  const applyUNotchPreset = () => {
    const notchW = Math.max(25, Math.min(L * 0.65, cutSizeA));
    const notchD = Math.max(15, Math.min(W * 0.55, cutSizeB));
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
    const archH = Math.min(W * 0.45, Math.max(30, cutSizeB));
    const pts: ContourPoint2D[] = [
      {x: 0, y: 0},
      {x: L, y: 0},
    ];
    const steps = 14;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const angle = t * Math.PI;
      const x = round1(L / 2 + (L / 2) * Math.cos(angle));
      const y = round1(W - archH + archH * Math.sin(angle));
      pts.push({x, y});
    }
    commitPoints(pts, 'Vòm cung tròn');
    setMode('edit');
  };

  const applySlopedPreset = () => {
    const drop = Math.max(25, Math.min(W * 0.7, cutSizeB));
    const pts: ContourPoint2D[] = [
      {x: 0, y: 0},
      {x: L, y: 0},
      {x: L, y: W - drop},
      {x: 0, y: W},
    ];
    commitPoints(pts, `Vát chéo mái (-${drop}mm)`);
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

  // Adaptive CAD grid ticks
  const gridStep =
    vbW > 1400 ? 100 : vbW > 600 ? 50 : vbW > 220 ? 25 : 10;
  const xTicks: number[] = [];
  for (let x = 0; x <= L + 0.01; x += gridStep) xTicks.push(round1(x));
  if (L - (xTicks[xTicks.length - 1] ?? 0) > gridStep * 0.35) xTicks.push(L);
  const yTicks: number[] = [];
  for (let y = 0; y <= W + 0.01; y += gridStep) yTicks.push(round1(y));
  if (W - (yTicks[yTicks.length - 1] ?? 0) > gridStep * 0.35) yTicks.push(W);

  const polyPointsStr = activePoints
    .map((p) => `${p.x},${toSvgY(p.y)}`)
    .join(' ');

  const hoverDatum = hoverSnap ? toDatum(hoverSnap.pt) : null;
  const axisArrowLen = Math.max(24, Math.min(L, W) * 0.16);

  return (
    <div className="flex h-full flex-col bg-[#0B0E15] text-slate-200">
      {/* ================================================================= */}
      {/* ROW 1: PRIMARY CAD TOOLBAR                                        */}
      {/* ================================================================= */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-white/[0.08] bg-[#121620] px-3 py-1.5">
        {/* Left: Core Mode Buttons */}
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setMode('edit');
              setDrawDraft([]);
            }}
            className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors ${
              mode === 'edit'
                ? 'bg-blue-600 text-white'
                : 'border border-white/[0.1] bg-[#1B1F2B] text-slate-300 hover:bg-white/[0.08]'
            }`}
          >
            <MousePointer2 className="h-3.5 w-3.5" />
            <span>Sửa đỉnh/cạnh</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode('draw');
              setDrawDraft([]);
            }}
            className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors ${
              mode === 'draw'
                ? 'bg-emerald-600 text-white'
                : 'border border-white/[0.1] bg-[#1B1F2B] text-slate-300 hover:bg-white/[0.08]'
            }`}
          >
            <PenTool className="h-3.5 w-3.5" />
            <span>Vẽ mới</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode((m) => (m === 'ref_x' ? 'edit' : 'ref_x'));
              setSubTab('datum_ref');
            }}
            title="Nhấp trực tiếp lên bản vẽ để thả đường gióng dọc (X)"
            className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors ${
              mode === 'ref_x'
                ? 'bg-amber-600 text-white'
                : 'border border-white/[0.1] bg-[#1B1F2B] text-amber-200/90 hover:bg-white/[0.08]'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            <span>+Gióng X</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode((m) => (m === 'ref_y' ? 'edit' : 'ref_y'));
              setSubTab('datum_ref');
            }}
            title="Nhấp trực tiếp lên bản vẽ để thả đường gióng ngang (Y)"
            className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors ${
              mode === 'ref_y'
                ? 'bg-amber-600 text-white'
                : 'border border-white/[0.1] bg-[#1B1F2B] text-amber-200/90 hover:bg-white/[0.08]'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            <span>+Gióng Y</span>
          </button>

          {mode === 'draw' && drawDraft.length >= 3 && (
            <button
              type="button"
              onClick={handleFinishDraw}
              className="flex items-center gap-1 rounded bg-emerald-500 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-400"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Đóng kín ({drawDraft.length})</span>
            </button>
          )}
        </div>

        {/* Right: OSNAP, Ortho, Grid Step, Undo/Redo, Zoom */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSnapEnabled((s) => !s)}
            title="Bắt điểm thông minh (Góc, Giao đường gióng, Trung điểm, Tâm lỗ, Thẳng hàng)"
            className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium ${
              snapEnabled
                ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                : 'border-white/[0.1] bg-[#1B1F2B] text-slate-400'
            }`}
          >
            <Magnet className="h-3 w-3" />
            <span>OSNAP</span>
          </button>

          <button
            type="button"
            onClick={() => setOrthoLock((o) => !o)}
            title="Khóa góc vuông 90° (hoặc giữ phím Shift khi kéo/vẽ)"
            className={`rounded border px-2 py-1 font-mono text-[11px] font-medium ${
              orthoLock
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                : 'border-white/[0.1] bg-[#1B1F2B] text-slate-400 hover:text-slate-200'
            }`}
          >
            90°
          </button>

          <select
            value={snapMm}
            onChange={(e) => setSnapMm(Number(e.target.value))}
            title="Bước nhảy lưới phụ"
            className="h-6 rounded border border-white/[0.1] bg-[#1B1F2B] px-1.5 font-mono text-[11px] text-slate-200"
          >
            <option value={0.5}>Lưới 0.5mm</option>
            <option value={1}>Lưới 1mm</option>
            <option value={5}>Lưới 5mm</option>
            <option value={10}>Lưới 10mm</option>
            <option value={20}>Lưới 20mm</option>
          </select>

          <div className="flex items-center gap-0.5 border-l border-white/[0.1] pl-1.5">
            <button
              type="button"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              title="Hoàn tác (Ctrl+Z)"
              className="rounded p-1 text-slate-300 hover:bg-white/[0.08] disabled:opacity-30"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={redoStack.length === 0}
              onClick={handleRedo}
              title="Làm lại (Ctrl+Y)"
              className="rounded p-1 text-slate-300 hover:bg-white/[0.08] disabled:opacity-30"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-0.5 border-l border-white/[0.1] pl-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.7, round1(z / 1.25)))}
              title="Thu nhỏ"
              className="rounded p-1 text-slate-300 hover:bg-white/[0.08]"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPanMm({x: 0, y: 0});
              }}
              title="Vừa khung nhìn"
              className="rounded px-1.5 py-0.5 font-mono text-[10px] text-slate-300 hover:bg-white/[0.08]"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(8, round1(z * 1.25)))}
              title="Phóng to"
              className="rounded p-1 text-slate-300 hover:bg-white/[0.08]"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPanMm({x: 0, y: 0});
              }}
              title="Reset góc nhìn"
              className="rounded p-1 text-slate-300 hover:bg-white/[0.08]"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>

          {contourOverride && (
            <button
              type="button"
              onClick={() => {
                pushUndoSnapshot();
                onChangeContour(null);
                setSelectedIdx(0);
              }}
              className="flex items-center gap-1 rounded border border-amber-400/35 bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset 2D</span>
            </button>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* ROW 2: COMPACT TABBED UTILITY BAR (Kích thước | Gốc & Đường gióng | Mẫu CNC) */}
      {/* ================================================================= */}
      <div className="border-b border-white/[0.08] bg-[#161B27] px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* Sub-tab selector pills */}
          <div className="flex shrink-0 items-center rounded-md border border-white/[0.08] bg-[#0F131D] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setSubTab('size')}
              className={`flex items-center gap-1 rounded px-2 py-0.5 font-medium ${
                subTab === 'size'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Ruler className="h-3 w-3" />
              <span>Kích thước tấm</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('datum_ref')}
              className={`flex items-center gap-1 rounded px-2 py-0.5 font-medium ${
                subTab === 'datum_ref'
                  ? 'bg-amber-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Compass className="h-3 w-3" />
              <span>
                Gốc & Đường gióng
                {refLines.length > 0 ? ` (${refLines.length})` : ''}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('presets')}
              className={`flex items-center gap-1 rounded px-2 py-0.5 font-medium ${
                subTab === 'presets'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Scissors className="h-3 w-3" />
              <span>Mẫu cắt CNC</span>
            </button>
          </div>

          {/* TAB A: NHẬP KÍCH THƯỚC TẤM */}
          {subTab === 'size' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="flex items-center gap-1">
                <span className="text-[11px] text-slate-400">Dài L:</span>
                <NumericInput
                  value={panel.finishedLength}
                  min={20}
                  max={2440}
                  step={1}
                  disabled={!onChangeSize}
                  onChange={(v) => patchPanelSize({lengthMm: v})}
                  className="h-7 w-[72px] rounded border border-white/[0.12] bg-[#10141E] px-1.5 font-mono text-[11px] text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[11px] text-slate-400">Rộng W:</span>
                <NumericInput
                  value={panel.finishedWidth}
                  min={20}
                  max={2440}
                  step={1}
                  disabled={!onChangeSize}
                  onChange={(v) => patchPanelSize({widthMm: v})}
                  className="h-7 w-[72px] rounded border border-white/[0.12] bg-[#10141E] px-1.5 font-mono text-[11px] text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[11px] text-slate-400">Dày T:</span>
                <NumericInput
                  value={panel.thickness}
                  min={3}
                  max={50}
                  step={1}
                  disabled={!onChangeSize}
                  onChange={(v) => patchPanelSize({thicknessMm: v})}
                  className="h-7 w-14 rounded border border-white/[0.12] bg-[#10141E] px-1.5 font-mono text-[11px] text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[10px] text-slate-400">Neo L/W:</span>
                <select
                  value={resizeAnchorU}
                  onChange={(e) => {
                    const a = e.target.value as PanelResizeAnchor;
                    setResizeAnchorU(a);
                    if (sizeOverride) patchPanelSize({anchorU: a});
                  }}
                  title="Điểm neo cố định theo chiều Dài khi thay đổi kích thước"
                  className="h-7 rounded border border-white/[0.1] bg-[#10141E] px-1.5 text-[10px] text-slate-200"
                >
                  <option value="center">L: Giữa</option>
                  <option value="start">L: Mép đầu</option>
                  <option value="end">L: Mép cuối</option>
                </select>
                <select
                  value={resizeAnchorV}
                  onChange={(e) => {
                    const a = e.target.value as PanelResizeAnchor;
                    setResizeAnchorV(a);
                    if (sizeOverride) patchPanelSize({anchorV: a});
                  }}
                  title="Điểm neo cố định theo chiều Rộng khi thay đổi kích thước"
                  className="h-7 rounded border border-white/[0.1] bg-[#10141E] px-1.5 text-[10px] text-slate-200"
                >
                  <option value="center">W: Giữa</option>
                  <option value="start">W: Mép đầu</option>
                  <option value="end">W: Mép cuối</option>
                </select>
              </div>
              <span className="font-mono text-[10px] text-slate-400">
                Cắt CNC: {L}×{W}mm
              </span>
              {panel.hasManualSize && onChangeSize && (
                <button
                  type="button"
                  onClick={() => onChangeSize(null)}
                  className="flex items-center gap-1 rounded border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/25"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Khôi phục KT</span>
                </button>
              )}
            </div>
          )}

          {/* TAB B: GỐC TỌA ĐỘ & ĐƯỜNG THAM CHIẾU */}
          {subTab === 'datum_ref' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="flex items-center gap-1">
                <span className="text-[11px] text-slate-400">Gốc O:</span>
                <select
                  value={datumOrigin}
                  onChange={(e) =>
                    setDatumOrigin(e.target.value as DatumOriginId)
                  }
                  className="h-7 rounded border border-amber-500/40 bg-[#10141E] px-1.5 text-[11px] font-medium text-amber-200"
                >
                  {(Object.keys(DATUM_LABELS) as DatumOriginId[]).map((k) => (
                    <option key={k} value={k}>
                      {DATUM_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex cursor-pointer items-center gap-1 rounded border border-white/[0.08] bg-[#10141E] px-2 py-1 text-[10px] text-cyan-200">
                <input
                  type="checkbox"
                  checked={showCenterLines}
                  onChange={(e) => setShowCenterLines(e.target.checked)}
                  className="h-3 w-3 rounded accent-cyan-500"
                />
                <span>Đường tâm CL</span>
              </label>

              <div className="flex items-center gap-1 border-l border-white/[0.1] pl-2">
                <select
                  value={newRefAxis}
                  onChange={(e) => setNewRefAxis(e.target.value as 'x' | 'y')}
                  className="h-7 rounded border border-white/[0.1] bg-[#10141E] px-1.5 text-[11px] text-slate-100"
                >
                  <option value="x">Gióng dọc (X)</option>
                  <option value="y">Gióng ngang (Y)</option>
                </select>
                <NumericInput
                  value={newRefOffset}
                  min={-2440}
                  max={2440}
                  step={5}
                  onChange={setNewRefOffset}
                  className="h-7 w-16 rounded border border-white/[0.1] bg-[#10141E] px-1.5 font-mono text-[11px] text-slate-100 tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => addRefLineFromDatum(newRefAxis, newRefOffset)}
                  className="flex h-7 items-center gap-0.5 rounded bg-amber-600 px-2 text-[11px] font-semibold text-white hover:bg-amber-500"
                >
                  <Plus className="h-3 w-3" />
                  <span>Thêm</span>
                </button>
              </div>

              <div className="flex items-center gap-1">
                {(
                  [
                    {id: 'half', label: '1/2'},
                    {id: 'thirds', label: '1/3'},
                    {id: 'margin50', label: '±50'},
                    {id: 'margin100', label: '±100'},
                  ] as const
                ).map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => applyQuickRefPreset(q.id)}
                    className="h-7 rounded border border-white/[0.1] bg-[#1E2433] px-1.5 font-mono text-[10px] text-slate-200 hover:border-amber-400/50 hover:text-amber-200"
                  >
                    {q.label}
                  </button>
                ))}
                {refLines.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setRefLines([])}
                    className="h-7 rounded border border-red-400/30 bg-red-500/10 px-1.5 text-[10px] text-red-300 hover:bg-red-500/20"
                  >
                    Xóa gióng
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TAB C: MẪU CẮT BIÊN DẠNG CNC NHANH */}
          {subTab === 'presets' && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <select
                value={presetCorner}
                onChange={(e) => setPresetCorner(e.target.value as CornerId)}
                className="h-7 rounded border border-white/[0.1] bg-[#1E2433] px-2 text-[11px] text-slate-100"
              >
                <option value="tr">Góc Trên-Phải</option>
                <option value="tl">Góc Trên-Trái</option>
                <option value="br">Góc Dưới-Phải</option>
                <option value="bl">Góc Dưới-Trái</option>
              </select>
              <div className="flex items-center gap-1">
                <span className="text-[10px] text-slate-400">A:</span>
                <NumericInput
                  value={cutSizeA}
                  min={15}
                  max={Math.max(40, L - 15)}
                  step={5}
                  onChange={setCutSizeA}
                  className="h-7 w-14 rounded border border-white/[0.1] bg-[#1E2433] px-1.5 font-mono text-[11px] text-slate-100 tabular-nums"
                />
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[10px] text-slate-400">B:</span>
                <NumericInput
                  value={cutSizeB}
                  min={15}
                  max={Math.max(40, W - 15)}
                  step={5}
                  onChange={setCutSizeB}
                  className="h-7 w-14 rounded border border-white/[0.1] bg-[#1E2433] px-1.5 font-mono text-[11px] text-slate-100 tabular-nums"
                />
              </div>
              {(
                [
                  {label: 'Vát 45°', fn: applyChamferPreset},
                  {label: 'Khoét L', fn: applyLNotchPreset},
                  {label: 'Bo tròn R', fn: applyFilletPreset},
                  {label: 'Khoét U', fn: applyUNotchPreset},
                  {label: 'Vòm cung', fn: applyArchPreset},
                  {label: 'Vát mái', fn: applySlopedPreset},
                ] as const
              ).map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  onClick={btn.fn}
                  className="h-7 rounded border border-white/[0.1] bg-[#1E2433] px-2 text-[11px] font-medium text-slate-200 hover:border-blue-400/60 hover:bg-blue-500/15 hover:text-blue-200"
                >
                  {btn.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Reference Line Chips Row (visible when user has added reference lines) */}
        {refLines.length > 0 && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            <span className="text-[10px] text-slate-400">Đường gióng:</span>
            {refLines.map((rl) => {
              const dVal =
                rl.axis === 'x'
                  ? round1((rl.posMm - datumOriginPt.x) * datumSign.sx)
                  : round1((rl.posMm - datumOriginPt.y) * datumSign.sy);
              return (
                <span
                  key={rl.id}
                  className="inline-flex items-center gap-1 rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] text-amber-200"
                >
                  <span>
                    {rl.axis.toUpperCase()}={dVal}mm
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setRefLines((prev) => prev.filter((x) => x.id !== rl.id))
                    }
                    className="text-amber-300/70 hover:text-red-300"
                    title="Xóa đường tham chiếu"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* MAIN 2D INTERACTIVE CAD SVG VIEWPORT                              */}
      {/* ================================================================= */}
      <div className="relative flex-1 min-h-[250px] overflow-hidden p-2.5">
        <svg
          ref={svgRef}
          viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
          preserveAspectRatio="xMidYMid meet"
          onWheel={handleWheel}
          onPointerDown={handleSvgPointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={() => {
            handlePointerUp();
            setHoverSnap(null);
          }}
          onClick={handleCanvasClick}
          className={`h-full w-full select-none rounded-xl border border-white/[0.08] bg-[#0F131D] ${
            spacePressed || panning
              ? 'cursor-grab active:cursor-grabbing'
              : mode === 'draw' || mode === 'ref_x' || mode === 'ref_y'
                ? 'cursor-crosshair'
                : 'cursor-default'
          }`}
        >
          {/* 1. Background CAD Grid & Ruler Numbers relative to Active Datum Origin */}
          {xTicks.map((x) => {
            const labelVal = round1((x - datumOriginPt.x) * datumSign.sx);
            return (
              <g key={`gx_${x}`}>
                <line
                  x1={x}
                  y1={0}
                  x2={x}
                  y2={W}
                  stroke={gridStroke}
                  strokeWidth={strokeW * 0.55}
                />
                <text
                  x={x}
                  y={W + fontSize * 1.35}
                  textAnchor="middle"
                  fontSize={fontSize * 0.8}
                  fill={labelVal === 0 ? '#F87171' : '#64748B'}
                  fontWeight={labelVal === 0 ? '700' : '400'}
                  fontFamily="monospace"
                >
                  {labelVal}
                </text>
              </g>
            );
          })}
          {yTicks.map((y) => {
            const labelVal = round1((y - datumOriginPt.y) * datumSign.sy);
            return (
              <g key={`gy_${y}`}>
                <line
                  x1={0}
                  y1={toSvgY(y)}
                  x2={L}
                  y2={toSvgY(y)}
                  stroke={gridStroke}
                  strokeWidth={strokeW * 0.55}
                />
                <text
                  x={-fontSize * 0.6}
                  y={toSvgY(y) + fontSize * 0.28}
                  textAnchor="end"
                  fontSize={fontSize * 0.8}
                  fill={labelVal === 0 ? '#4ADE80' : '#64748B'}
                  fontWeight={labelVal === 0 ? '700' : '400'}
                  fontFamily="monospace"
                >
                  {labelVal}
                </text>
              </g>
            );
          })}

          {/* 2. Original Panel Envelope (Dashed Bounding Box) */}
          <rect
            x={0}
            y={0}
            width={L}
            height={W}
            fill="none"
            stroke="#475569"
            strokeWidth={strokeW * 0.8}
            strokeDasharray={`${strokeW * 4} ${strokeW * 3}`}
          />

          {/* 3. Automatic Centerlines (CL X = L/2, CL Y = W/2) */}
          {showCenterLines && (
            <g opacity={0.75}>
              <line
                x1={L / 2}
                y1={-basePad * 0.35}
                x2={L / 2}
                y2={W + basePad * 0.35}
                stroke="#06B6D4"
                strokeWidth={strokeW * 0.8}
                strokeDasharray={`${strokeW * 8} ${strokeW * 3} ${strokeW * 2} ${strokeW * 3}`}
              />
              <line
                x1={-basePad * 0.35}
                y1={toSvgY(W / 2)}
                x2={L + basePad * 0.35}
                y2={toSvgY(W / 2)}
                stroke="#06B6D4"
                strokeWidth={strokeW * 0.8}
                strokeDasharray={`${strokeW * 8} ${strokeW * 3} ${strokeW * 2} ${strokeW * 3}`}
              />
              <text
                x={L / 2 + fontSize * 0.35}
                y={-fontSize * 0.4}
                fontSize={fontSize * 0.72}
                fill="#22D3EE"
                fontFamily="monospace"
                fontWeight="700"
              >
                CL
              </text>
              <text
                x={L + fontSize * 0.4}
                y={toSvgY(W / 2) + fontSize * 0.25}
                fontSize={fontSize * 0.72}
                fill="#22D3EE"
                fontFamily="monospace"
                fontWeight="700"
              >
                CL
              </text>
            </g>
          )}

          {/* 4. User Draggable Construction / Reference Lines */}
          {refLines.map((rl) => {
            const isX = rl.axis === 'x';
            const dVal = isX
              ? round1((rl.posMm - datumOriginPt.x) * datumSign.sx)
              : round1((rl.posMm - datumOriginPt.y) * datumSign.sy);
            return (
              <g
                key={rl.id}
                className={isX ? 'cursor-ew-resize' : 'cursor-ns-resize'}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setDraggingRefId(rl.id);
                }}
              >
                {/* Invisible wider hit zone for effortless grabbing */}
                <line
                  x1={isX ? rl.posMm : -basePad * 0.45}
                  y1={isX ? -basePad * 0.45 : toSvgY(rl.posMm)}
                  x2={isX ? rl.posMm : L + basePad * 0.45}
                  y2={isX ? W + basePad * 0.45 : toSvgY(rl.posMm)}
                  stroke="transparent"
                  strokeWidth={handleR * 2.2}
                />
                <line
                  x1={isX ? rl.posMm : -basePad * 0.45}
                  y1={isX ? -basePad * 0.45 : toSvgY(rl.posMm)}
                  x2={isX ? rl.posMm : L + basePad * 0.45}
                  y2={isX ? W + basePad * 0.45 : toSvgY(rl.posMm)}
                  stroke="#F59E0B"
                  strokeWidth={strokeW * 1.15}
                  strokeDasharray={`${strokeW * 5} ${strokeW * 3}`}
                />
                <text
                  x={isX ? rl.posMm : L + fontSize * 0.45}
                  y={isX ? -fontSize * 0.5 : toSvgY(rl.posMm) + fontSize * 0.28}
                  textAnchor={isX ? 'middle' : 'start'}
                  fontSize={fontSize * 0.76}
                  fill="#FBBF24"
                  fontFamily="monospace"
                  fontWeight="700"
                >
                  {isX ? `X=${dVal}` : `Y=${dVal}`}
                </text>
              </g>
            );
          })}

          {/* 5. Active Panel Contour Fill & Blueprint Outline */}
          <polygon
            points={polyPointsStr}
            fill={panel.colorHex}
            fillOpacity={0.32}
            stroke={hasAutoContour ? '#F59E0B' : '#3B82F6'}
            strokeWidth={strokeW * 1.5}
            strokeLinejoin="round"
          />

          {/* 6. Existing CNC Machining Holes & Grooves */}
          {panelOps.map((op) => {
            if (
              op.kind === 'led_groove' &&
              op.x2 !== undefined &&
              op.y2 !== undefined
            ) {
              return (
                <g key={op.id} className="pointer-events-none">
                  <line
                    x1={op.x}
                    y1={toSvgY(op.y)}
                    x2={op.x2}
                    y2={toSvgY(op.y2)}
                    stroke="#F59E0B"
                    strokeWidth={Math.max(strokeW * 2.5, op.diameter)}
                    strokeOpacity={0.35}
                    strokeLinecap="butt"
                  />
                  <line
                    x1={op.x}
                    y1={toSvgY(op.y)}
                    x2={op.x2}
                    y2={toSvgY(op.y2)}
                    stroke="#FDE68A"
                    strokeWidth={Math.max(strokeW * 1.4, op.diameter * 0.32)}
                    strokeOpacity={0.9}
                    strokeDasharray={`${strokeW * 4} ${strokeW * 2}`}
                  />
                </g>
              );
            }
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
                  stroke="#A78BFA"
                  strokeWidth={Math.max(strokeW * 2, op.diameter * 0.5)}
                  strokeOpacity={0.65}
                />
              );
            }
            return (
              <circle
                key={op.id}
                cx={op.x}
                cy={toSvgY(op.y)}
                r={Math.max(strokeW * 1.6, op.diameter / 2)}
                fill={op.customColorHex ?? '#F97316'}
                fillOpacity={0.78}
                stroke="#0F131D"
                strokeWidth={strokeW * 0.5}
              />
            );
          })}

          {/* 7. Active Datum Origin Axes (Red X+, Green Y+, Origin Bullseye O) */}
          <g className="pointer-events-none">
            {/* X+ axis arrow */}
            <line
              x1={datumOriginPt.x}
              y1={toSvgY(datumOriginPt.y)}
              x2={datumOriginPt.x + datumSign.sx * axisArrowLen}
              y2={toSvgY(datumOriginPt.y)}
              stroke="#EF4444"
              strokeWidth={strokeW * 1.6}
            />
            <text
              x={datumOriginPt.x + datumSign.sx * (axisArrowLen + fontSize * 0.65)}
              y={toSvgY(datumOriginPt.y) + fontSize * 0.28}
              textAnchor="middle"
              fontSize={fontSize * 0.85}
              fill="#F87171"
              fontFamily="monospace"
              fontWeight="800"
            >
              X
            </text>
            {/* Y+ axis arrow */}
            <line
              x1={datumOriginPt.x}
              y1={toSvgY(datumOriginPt.y)}
              x2={datumOriginPt.x}
              y2={toSvgY(datumOriginPt.y + datumSign.sy * axisArrowLen)}
              stroke="#22C55E"
              strokeWidth={strokeW * 1.6}
            />
            <text
              x={datumOriginPt.x}
              y={
                toSvgY(datumOriginPt.y + datumSign.sy * (axisArrowLen + fontSize * 0.7)) +
                fontSize * 0.28
              }
              textAnchor="middle"
              fontSize={fontSize * 0.85}
              fill="#4ADE80"
              fontFamily="monospace"
              fontWeight="800"
            >
              Y
            </text>
            {/* Datum Bullseye O(0,0) */}
            <circle
              cx={datumOriginPt.x}
              cy={toSvgY(datumOriginPt.y)}
              r={handleR * 1.05}
              fill="#0F131D"
              stroke="#F59E0B"
              strokeWidth={strokeW * 1.4}
            />
            <circle
              cx={datumOriginPt.x}
              cy={toSvgY(datumOriginPt.y)}
              r={handleR * 0.38}
              fill="#F59E0B"
            />
          </g>

          {/* 8. Edit Mode: Draggable Edges, Clickable Length Labels & Midpoint (+) Handles */}
          {mode === 'edit' &&
            activePoints.map((pt, idx) => {
              const next = activePoints[(idx + 1) % activePoints.length];
              const mx = (pt.x + next.x) / 2;
              const my = (pt.y + next.y) / 2;
              const dx = next.x - pt.x;
              const dy = next.y - pt.y;
              const segLen = round1(Math.hypot(dx, dy));
              const normal =
                segLen > 0.1
                  ? {x: -dy / segLen, y: dx / segLen}
                  : {x: 0, y: 1};

              return (
                <g key={`edge_${idx}`}>
                  {/* Draggable invisible edge stroke for parallel edge sliding */}
                  <line
                    x1={pt.x}
                    y1={toSvgY(pt.y)}
                    x2={next.x}
                    y2={toSvgY(next.y)}
                    stroke="transparent"
                    strokeWidth={handleR * 2.2}
                    className="cursor-move"
                    onPointerDown={(e) => {
                      if (spacePressed) return;
                      e.stopPropagation();
                      const raw = clientToRawPanelPt(e.clientX, e.clientY);
                      if (!raw) return;
                      setDraggingEdge({
                        idx,
                        startClientPt: raw,
                        origA: {...pt},
                        origB: {...next},
                        normal,
                      });
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      handleInsertVertex(idx);
                    }}
                  />

                  {/* Clickable Edge Length Label -> Direct exact length entry */}
                  {segLen >= 18 && (
                    <g
                      className="cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingEdgeIdx(idx);
                        setEditingEdgeLenVal(segLen);
                      }}
                    >
                      <rect
                        x={mx - fontSize * 1.65}
                        y={toSvgY(my) - handleR * 2.45}
                        width={fontSize * 3.3}
                        height={fontSize * 1.2}
                        rx={strokeW * 2}
                        fill="#0F131D"
                        fillOpacity={0.86}
                        stroke="#3B82F6"
                        strokeOpacity={0.45}
                        strokeWidth={strokeW * 0.65}
                      />
                      <text
                        x={mx}
                        y={toSvgY(my) - handleR * 1.5}
                        textAnchor="middle"
                        fontSize={fontSize * 0.78}
                        fill="#93C5FD"
                        fontFamily="monospace"
                        fontWeight="700"
                      >
                        {segLen}
                      </text>
                    </g>
                  )}

                  {/* Midpoint (+) Insert Vertex Handle */}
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
                      r={handleR * 0.7}
                      fill="#151924"
                      stroke="#38BDF8"
                      strokeWidth={strokeW * 0.9}
                    />
                    <line
                      x1={mx - handleR * 0.34}
                      y1={toSvgY(my)}
                      x2={mx + handleR * 0.34}
                      y2={toSvgY(my)}
                      stroke="#38BDF8"
                      strokeWidth={strokeW * 0.85}
                    />
                    <line
                      x1={mx}
                      y1={toSvgY(my) - handleR * 0.34}
                      x2={mx}
                      y2={toSvgY(my) + handleR * 0.34}
                      stroke="#38BDF8"
                      strokeWidth={strokeW * 0.85}
                    />
                  </g>
                </g>
              );
            })}

          {/* 9. Edit Mode: Draggable Vertices */}
          {mode === 'edit' &&
            activePoints.map((pt, idx) => {
              const isSel = idx === safeSelIdx;
              return (
                <g
                  key={`v_${idx}`}
                  className="cursor-grab active:cursor-grabbing"
                  onPointerDown={(e) => {
                    if (spacePressed) return;
                    e.stopPropagation();
                    setSelectedIdx(idx);
                    setDraggingIdx(idx);
                  }}
                >
                  <circle
                    cx={pt.x}
                    cy={toSvgY(pt.y)}
                    r={isSel ? handleR * 1.3 : handleR}
                    fill={isSel ? '#3B82F6' : '#0F131D'}
                    stroke={isSel ? '#EFF6FF' : '#60A5FA'}
                    strokeWidth={strokeW * 1.25}
                  />
                  <text
                    x={pt.x}
                    y={toSvgY(pt.y) - handleR * 1.65}
                    textAnchor="middle"
                    fontSize={fontSize * 0.82}
                    fill={isSel ? '#60A5FA' : '#CBD5E1'}
                    fontFamily="monospace"
                    fontWeight="700"
                  >
                    P{idx + 1}
                  </text>
                </g>
              );
            })}

          {/* 10. Draw Mode Draft Polyline & Live Segment Length/Angle Callout */}
          {mode === 'draw' && drawDraft.length > 0 && (
            <g>
              <polyline
                points={drawDraft.map((p) => `${p.x},${toSvgY(p.y)}`).join(' ')}
                fill="none"
                stroke="#34D399"
                strokeWidth={strokeW * 1.7}
              />
              {hoverSnap && (
                <>
                  <line
                    x1={drawDraft[drawDraft.length - 1].x}
                    y1={toSvgY(drawDraft[drawDraft.length - 1].y)}
                    x2={hoverSnap.pt.x}
                    y2={toSvgY(hoverSnap.pt.y)}
                    stroke="#34D399"
                    strokeWidth={strokeW * 1.2}
                    strokeDasharray={`${strokeW * 3} ${strokeW * 2}`}
                  />
                  {(() => {
                    const last = drawDraft[drawDraft.length - 1];
                    const dLen = round1(
                      Math.hypot(hoverSnap.pt.x - last.x, hoverSnap.pt.y - last.y),
                    );
                    const ang = Math.round(
                      (Math.atan2(hoverSnap.pt.y - last.y, hoverSnap.pt.x - last.x) *
                        180) /
                        Math.PI,
                    );
                    const midX = (last.x + hoverSnap.pt.x) / 2;
                    const midY = (last.y + hoverSnap.pt.y) / 2;
                    return dLen > 1 ? (
                      <text
                        x={midX}
                        y={toSvgY(midY) - handleR * 1.3}
                        textAnchor="middle"
                        fontSize={fontSize * 0.82}
                        fill="#6EE7B7"
                        fontFamily="monospace"
                        fontWeight="700"
                      >
                        {dLen}mm ({ang}°)
                      </text>
                    ) : null;
                  })()}
                </>
              )}
              {drawDraft.map((p, i) => (
                <circle
                  key={`d_${i}`}
                  cx={p.x}
                  cy={toSvgY(p.y)}
                  r={i === 0 ? handleR * 1.3 : handleR * 0.9}
                  fill={i === 0 ? '#10B981' : '#0F131D'}
                  stroke="#34D399"
                  strokeWidth={strokeW * 1.2}
                />
              ))}
            </g>
          )}

          {/* 11. LIVE OSNAP ALIGNMENT TRACKING GUIDES & TARGET RETICLE */}
          {hoverSnap && (
            <g className="pointer-events-none">
              {hoverSnap.guides.map((g, gi) =>
                g.axis === 'x' ? (
                  <line
                    key={`sg_${gi}`}
                    x1={g.posMm}
                    y1={-basePad * 0.45}
                    x2={g.posMm}
                    y2={W + basePad * 0.45}
                    stroke={g.color}
                    strokeWidth={strokeW * 1.15}
                    strokeDasharray={`${strokeW * 4} ${strokeW * 3}`}
                  />
                ) : (
                  <line
                    key={`sg_${gi}`}
                    x1={-basePad * 0.45}
                    y1={toSvgY(g.posMm)}
                    x2={L + basePad * 0.45}
                    y2={toSvgY(g.posMm)}
                    stroke={g.color}
                    strokeWidth={strokeW * 1.15}
                    strokeDasharray={`${strokeW * 4} ${strokeW * 3}`}
                  />
                ),
              )}

              {/* Preview line for +Gióng X / +Gióng Y placement modes */}
              {mode === 'ref_x' && (
                <line
                  x1={hoverSnap.pt.x}
                  y1={-basePad * 0.45}
                  x2={hoverSnap.pt.x}
                  y2={W + basePad * 0.45}
                  stroke="#F59E0B"
                  strokeWidth={strokeW * 1.3}
                  strokeDasharray={`${strokeW * 4} ${strokeW * 2}`}
                />
              )}
              {mode === 'ref_y' && (
                <line
                  x1={-basePad * 0.45}
                  y1={toSvgY(hoverSnap.pt.y)}
                  x2={L + basePad * 0.45}
                  y2={toSvgY(hoverSnap.pt.y)}
                  stroke="#F59E0B"
                  strokeWidth={strokeW * 1.3}
                  strokeDasharray={`${strokeW * 4} ${strokeW * 2}`}
                />
              )}

              {/* CAD OSNAP Shape-Coded Reticle */}
              {hoverSnap.kind !== 'grid' && (
                <g
                  transform={`translate(${hoverSnap.pt.x}, ${toSvgY(hoverSnap.pt.y)})`}
                >
                  {hoverSnap.kind === 'intersection' ||
                  hoverSnap.kind === 'center' ? (
                    <>
                      <line
                        x1={-handleR * 1.2}
                        y1={-handleR * 1.2}
                        x2={handleR * 1.2}
                        y2={handleR * 1.2}
                        stroke="#FBBF24"
                        strokeWidth={strokeW * 1.6}
                      />
                      <line
                        x1={handleR * 1.2}
                        y1={-handleR * 1.2}
                        x2={-handleR * 1.2}
                        y2={handleR * 1.2}
                        stroke="#FBBF24"
                        strokeWidth={strokeW * 1.6}
                      />
                    </>
                  ) : hoverSnap.kind === 'midpoint' ? (
                    <polygon
                      points={`0,${-handleR * 1.35} ${handleR * 1.25},${handleR * 1.05} ${-handleR * 1.25},${handleR * 1.05}`}
                      fill="none"
                      stroke="#34D399"
                      strokeWidth={strokeW * 1.5}
                    />
                  ) : hoverSnap.kind === 'close_loop' ||
                    hoverSnap.kind === 'hole' ? (
                    <circle
                      cx={0}
                      cy={0}
                      r={handleR * 1.4}
                      fill="none"
                      stroke={hoverSnap.kind === 'close_loop' ? '#10B981' : '#FB923C'}
                      strokeWidth={strokeW * 1.6}
                    />
                  ) : (
                    <rect
                      x={-handleR * 1.1}
                      y={-handleR * 1.1}
                      width={handleR * 2.2}
                      height={handleR * 2.2}
                      fill="none"
                      stroke="#22D3EE"
                      strokeWidth={strokeW * 1.5}
                    />
                  )}
                </g>
              )}
            </g>
          )}
        </svg>

        {/* Inline Exact Edge Length Popover */}
        {editingEdgeIdx !== null && (
          <div className="absolute right-5 top-5 z-20 flex items-center gap-1.5 rounded-lg border border-blue-500/45 bg-[#121620]/96 px-3 py-2 text-xs shadow-xl backdrop-blur-xs">
            <span className="font-semibold text-blue-300">
              Cạnh P{editingEdgeIdx + 1}→P
              {((editingEdgeIdx + 1) % activePoints.length) + 1}:
            </span>
            <NumericInput
              value={editingEdgeLenVal}
              min={5}
              max={2440}
              step={1}
              onChange={setEditingEdgeLenVal}
              className="h-7 w-20 rounded border border-white/[0.14] bg-[#1B1F2B] px-2 font-mono text-xs text-slate-100"
            />
            <span className="text-[11px] text-slate-400">mm</span>
            <button
              type="button"
              onClick={() =>
                handleApplyExactEdgeLength(editingEdgeIdx, editingEdgeLenVal)
              }
              className="rounded bg-blue-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-500"
            >
              Đặt
            </button>
            <button
              type="button"
              onClick={() => setEditingEdgeIdx(null)}
              className="rounded p-1 text-slate-400 hover:text-slate-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Bottom-Left Floating OSNAP & Coordinate HUD */}
        <div className="pointer-events-none absolute bottom-4 left-4 flex flex-wrap items-center gap-2 rounded-md border border-white/[0.1] bg-[#121620]/92 px-2.5 py-1 font-mono text-[11px] text-slate-300 shadow-lg backdrop-blur-xs tabular-nums">
          <span>
            {mode === 'draw'
              ? `Vẽ mới (${drawDraft.length} đỉnh)`
              : mode === 'ref_x'
                ? 'Nhấp để đặt đường gióng dọc X'
                : mode === 'ref_y'
                  ? 'Nhấp để đặt đường gióng ngang Y'
                  : 'Kéo đỉnh/cạnh · Nhấp số cạnh để nhập dài · Cuộn để zoom · Giữ Space kéo'}
          </span>
          {hoverDatum && hoverSnap && (
            <>
              <span className="text-slate-500">|</span>
              <span className="font-semibold text-blue-400">
                X={hoverDatum.x} · Y={hoverDatum.y}
              </span>
              <span
                className={`rounded px-1.5 py-0.2 text-[10px] font-semibold ${
                  hoverSnap.kind === 'intersection' ||
                  hoverSnap.kind === 'corner' ||
                  hoverSnap.kind === 'center'
                    ? 'bg-amber-500/20 text-amber-300'
                    : hoverSnap.kind === 'close_loop' ||
                        hoverSnap.kind === 'midpoint'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : hoverSnap.kind === 'guide' || hoverSnap.kind === 'vertex'
                        ? 'bg-cyan-500/20 text-cyan-300'
                        : 'bg-white/[0.06] text-slate-400'
                }`}
              >
                {hoverSnap.label}
              </span>
            </>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* BOTTOM BAR: EXACT VERTEX / DRAW POINT INPUT & GEOMETRY SUMMARY    */}
      {/* ================================================================= */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-[#121620] px-3.5 py-2">
        {mode === 'draw' ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold text-emerald-400">
              Nhập điểm vẽ:
            </span>
            <label className="flex cursor-pointer items-center gap-1 text-[10px] text-slate-300">
              <input
                type="checkbox"
                checked={drawInputRelative}
                onChange={(e) => setDrawInputRelative(e.target.checked)}
                className="h-3 w-3 rounded accent-emerald-500"
              />
              <span>Tương đối (dX, dY)</span>
            </label>
            <div className="flex items-center gap-1">
              <span className="text-[11px] text-red-400">
                {drawInputRelative ? 'dX' : 'X'}
              </span>
              <NumericInput
                value={drawInputX}
                min={-2440}
                max={2440}
                step={snapMm}
                onChange={setDrawInputX}
                className="h-7 w-16 rounded border border-white/[0.1] bg-[#1B1F2B] px-1.5 font-mono text-xs text-slate-100 tabular-nums"
              />
            </div>
            <div className="flex items-center gap-1">
              <span className="text-[11px] text-emerald-400">
                {drawInputRelative ? 'dY' : 'Y'}
              </span>
              <NumericInput
                value={drawInputY}
                min={-2440}
                max={2440}
                step={snapMm}
                onChange={setDrawInputY}
                className="h-7 w-16 rounded border border-white/[0.1] bg-[#1B1F2B] px-1.5 font-mono text-xs text-slate-100 tabular-nums"
              />
            </div>
            <button
              type="button"
              onClick={handleAddDrawPointByCoords}
              className="flex h-7 items-center gap-1 rounded bg-emerald-600 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-500"
            >
              <Plus className="h-3 w-3" />
              <span>Đặt điểm</span>
            </button>
            {drawDraft.length > 0 && (
              <button
                type="button"
                onClick={() => setDrawDraft((d) => d.slice(0, -1))}
                className="h-7 rounded border border-white/[0.1] bg-[#1B1F2B] px-2 text-[11px] text-slate-300 hover:bg-white/[0.08]"
              >
                Lùi 1 điểm
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono text-xs font-bold text-blue-400">
              P{safeSelIdx + 1}
              <span className="ml-1 text-[10px] font-normal text-slate-400">
                (theo {DATUM_LABELS[datumOrigin].split(' ')[1] ?? 'O'})
              </span>
            </span>
            <div className="flex items-center gap-1">
              <label className="text-[11px] font-semibold text-red-400">X</label>
              <NumericInput
                value={selectedVertexDatum.x}
                min={-2440}
                max={2440}
                step={snapMm}
                onChange={(nx) => {
                  const nextCanon = fromDatum(nx, selectedVertexDatum.y);
                  const next = activePoints.map((v, i) =>
                    i === safeSelIdx ? nextCanon : v,
                  );
                  commitPoints(next, 'Chỉnh tọa độ đỉnh');
                }}
                className="h-7 w-[72px] rounded border border-white/[0.1] bg-[#1B1F2B] px-2 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-1">
              <label className="text-[11px] font-semibold text-emerald-400">
                Y
              </label>
              <NumericInput
                value={selectedVertexDatum.y}
                min={-2440}
                max={2440}
                step={snapMm}
                onChange={(ny) => {
                  const nextCanon = fromDatum(selectedVertexDatum.x, ny);
                  const next = activePoints.map((v, i) =>
                    i === safeSelIdx ? nextCanon : v,
                  );
                  commitPoints(next, 'Chỉnh tọa độ đỉnh');
                }}
                className="h-7 w-[72px] rounded border border-white/[0.1] bg-[#1B1F2B] px-2 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => handleInsertVertex(safeSelIdx)}
              className="flex items-center gap-1 rounded border border-white/[0.1] bg-[#1B1F2B] px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/[0.1]"
            >
              <Plus className="h-3 w-3" />
              <span>Chèn đỉnh</span>
            </button>

            <button
              type="button"
              disabled={activePoints.length <= 3}
              onClick={() => handleDeleteVertex(safeSelIdx)}
              className="flex items-center gap-1 rounded border border-red-400/30 bg-red-500/10 px-2 py-1 text-[11px] font-medium text-red-300 hover:bg-red-500/20 disabled:opacity-35"
            >
              <Trash2 className="h-3 w-3" />
              <span>Xóa đỉnh</span>
            </button>
          </div>
        )}

        <div className="flex items-center gap-2.5 font-mono text-[11px] text-slate-400 tabular-nums">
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
