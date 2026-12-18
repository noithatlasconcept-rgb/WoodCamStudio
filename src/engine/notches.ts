import {
  ContourPoint2D,
  NotchCornerRelief,
  Panel,
  PanelNotchConfig,
  PanelNotchSpec,
  PanelRole,
  Vec3,
} from '../types/cabinet';

const NOTCHABLE_ROLES = new Set<PanelRole>([
  'side_left',
  'side_right',
  'divider',
  'bottom',
  'top',
  'stretcher',
  'plinth',
  'shelf',
  'door_stopper',
]);

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function absCross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: Math.abs(a.y * b.z - a.z * b.y),
    y: Math.abs(a.z * b.x - a.x * b.z),
    z: Math.abs(a.x * b.y - a.y * b.x),
  };
}

function getAxisCoord(v: Vec3, axis: Vec3): number {
  if (Math.abs(axis.x) > 0.5) return v.x;
  if (Math.abs(axis.y) > 0.5) return v.y;
  return v.z;
}

function getPanelBounds(p: Panel) {
  return {
    minX: p.localPosition.x - p.size3D.x / 2,
    maxX: p.localPosition.x + p.size3D.x / 2,
    minY: p.localPosition.y - p.size3D.y / 2,
    maxY: p.localPosition.y + p.size3D.y / 2,
    minZ: p.localPosition.z - p.size3D.z / 2,
    maxZ: p.localPosition.z + p.size3D.z / 2,
  };
}

function projectToPanelUV(panel: Panel, worldLocalPos: Vec3): ContourPoint2D {
  const rel: Vec3 = {
    x: worldLocalPos.x - panel.axisMap.origin.x,
    y: worldLocalPos.y - panel.axisMap.origin.y,
    z: worldLocalPos.z - panel.axisMap.origin.z,
  };
  return {
    x: dot(rel, panel.axisMap.uAxis) + panel.cutLength / 2,
    y: dot(rel, panel.axisMap.vAxis) + panel.cutWidth / 2,
  };
}

interface RawEdgeNotch {
  id: string;
  withPanelLocalId: string;
  withPanelCode: string;
  edge: 'u_min' | 'u_max' | 'v_min' | 'v_max';
  startAlongEdge: number; // Always in natural axis coordinate (0..cutLength for v_min/v_max, 0..cutWidth for u_min/u_max)
  endAlongEdge: number;
  depth: number;
  cornerRelief: NotchCornerRelief;
  toolDiameterMm: number;
  reliefCentersUV: ContourPoint2D[];
}

function createNotchSpecForPanel(
  panel: Panel,
  other: Panel,
  lineAxis: Vec3,
  otherNormalAxis: Vec3,
  slotCenterOnOtherN: number,
  slotWidth: number,
  cutStartL: number,
  cutEndL: number,
  notchId: string,
  cornerRelief: NotchCornerRelief,
  toolDiameterMm: number,
): RawEdgeNotch | null {
  // Determine which panel axis (U or V) aligns with lineAxis (notch depth direction)
  const uDotL = dot(panel.axisMap.uAxis, lineAxis);
  const vDotL = dot(panel.axisMap.vAxis, lineAxis);
  const depthAlongU = Math.abs(uDotL) > Math.abs(vDotL);

  const pOriginL = getAxisCoord(panel.axisMap.origin, lineAxis);
  const pOriginW = getAxisCoord(panel.axisMap.origin, otherNormalAxis);
  const pHalfDepthSpan = depthAlongU ? panel.cutLength / 2 : panel.cutWidth / 2;
  const pHalfWidthSpan = depthAlongU ? panel.cutWidth / 2 : panel.cutLength / 2;

  const depthAxisSign = depthAlongU
    ? uDotL >= 0
      ? 1
      : -1
    : vDotL >= 0
      ? 1
      : -1;
  const widthAxisSign = depthAlongU
    ? dot(panel.axisMap.vAxis, otherNormalAxis) >= 0
      ? 1
      : -1
    : dot(panel.axisMap.uAxis, otherNormalAxis) >= 0
      ? 1
      : -1;

  // Map cutStartL..cutEndL into panel's depth coordinate (0..depthSpan)
  const depthSpan = depthAlongU ? panel.cutLength : panel.cutWidth;
  const widthSpan = depthAlongU ? panel.cutWidth : panel.cutLength;

  const dA = (cutStartL - pOriginL) * depthAxisSign + pHalfDepthSpan;
  const dB = (cutEndL - pOriginL) * depthAxisSign + pHalfDepthSpan;
  const dMin = Math.max(0, Math.min(depthSpan, Math.min(dA, dB)));
  const dMax = Math.max(0, Math.min(depthSpan, Math.max(dA, dB)));

  // Determine whether notch opens at min edge (0) or max edge (depthSpan)
  const distToMin = dMin;
  const distToMax = depthSpan - dMax;
  const opensAtMin = distToMin <= distToMax;
  const notchDepth = round1(opensAtMin ? dMax : depthSpan - dMin);

  // Guard: must be a meaningful notch and never cut completely through the panel
  if (notchDepth < 4 || notchDepth > depthSpan - 8) return null;

  // Map slot width along the perpendicular edge coordinate (0..widthSpan)
  const wCenter = (slotCenterOnOtherN - pOriginW) * widthAxisSign + pHalfWidthSpan;
  const wStart = round1(Math.max(2, wCenter - slotWidth / 2));
  const wEnd = round1(Math.min(widthSpan - 2, wCenter + slotWidth / 2));
  if (wEnd - wStart < 4) return null;

  const edge: RawEdgeNotch['edge'] = depthAlongU
    ? opensAtMin
      ? 'u_min'
      : 'u_max'
    : opensAtMin
      ? 'v_min'
      : 'v_max';

  // Compute exact relief drill centers in panel UV coordinates for CNC joinery markers
  const R = Math.min(
    toolDiameterMm / 2,
    (wEnd - wStart) / 3.2,
    notchDepth / 2.6,
  );
  const k = R / Math.SQRT2;
  const reliefCentersUV: ContourPoint2D[] = [];

  if (cornerRelief !== 'none' && R >= 0.5) {
    const toUV = (edgeCoord: number, inward: number): ContourPoint2D => {
      if (edge === 'v_min') return {x: round1(edgeCoord), y: round1(inward)};
      if (edge === 'v_max')
        return {x: round1(edgeCoord), y: round1(panel.cutWidth - inward)};
      if (edge === 'u_min') return {x: round1(inward), y: round1(edgeCoord)};
      return {x: round1(panel.cutLength - inward), y: round1(edgeCoord)};
    };

    if (cornerRelief === 'dogbone') {
      reliefCentersUV.push(toUV(wStart + k, notchDepth - k));
      reliefCentersUV.push(toUV(wEnd - k, notchDepth - k));
    } else {
      reliefCentersUV.push(toUV(wStart, notchDepth - R));
      reliefCentersUV.push(toUV(wEnd, notchDepth - R));
    }
  }

  return {
    id: notchId,
    withPanelLocalId: other.localId,
    withPanelCode: other.code,
    edge,
    startAlongEdge: wStart,
    endAlongEdge: wEnd,
    depth: notchDepth,
    cornerRelief,
    toolDiameterMm,
    reliefCentersUV,
  };
}

function appendNotchPointsAlongWalk(
  out: ContourPoint2D[],
  e0: ContourPoint2D,
  tangent: ContourPoint2D,
  inward: ContourPoint2D,
  s0: number,
  s1: number,
  depth: number,
  relief: NotchCornerRelief,
  toolDia: number,
) {
  const pt = (s: number, n: number): ContourPoint2D => ({
    x: round1(e0.x + tangent.x * s + inward.x * n),
    y: round1(e0.y + tangent.y * s + inward.y * n),
  });

  const pushUnique = (p: ContourPoint2D) => {
    const prev = out[out.length - 1];
    if (prev && Math.abs(prev.x - p.x) < 0.05 && Math.abs(prev.y - p.y) < 0.05) {
      return;
    }
    out.push(p);
  };

  const slotW = s1 - s0;
  const R = Math.min(toolDia / 2, slotW / 3.2, depth / 2.6);

  pushUnique(pt(s0, 0));

  if (relief === 'none' || R < 0.5) {
    pushUnique(pt(s0, depth));
    pushUnique(pt(s1, depth));
    pushUnique(pt(s1, 0));
    return;
  }

  if (relief === 'dogbone') {
    const k = R / Math.SQRT2;
    // Corner 1: center at (s0 + k, depth - k), arc from 225° -> 45° (CW through 180°, 135°, 90°)
    const c1s = s0 + k;
    const c1n = depth - k;
    const angles1 = [
      (5 * Math.PI) / 4,
      Math.PI,
      (3 * Math.PI) / 4,
      Math.PI / 2,
      Math.PI / 4,
    ];
    for (const a of angles1) {
      pushUnique(pt(c1s + R * Math.cos(a), c1n + R * Math.sin(a)));
    }

    // Corner 2: center at (s1 - k, depth - k), arc from 135° -> -45° (CW through 90°, 45°, 0°)
    const c2s = s1 - k;
    const c2n = depth - k;
    const angles2 = [
      (3 * Math.PI) / 4,
      Math.PI / 2,
      Math.PI / 4,
      0,
      -Math.PI / 4,
    ];
    for (const a of angles2) {
      pushUnique(pt(c2s + R * Math.cos(a), c2n + R * Math.sin(a)));
    }
  } else {
    // T-Bone corner relief along the two slot side walls
    // Corner 1: center at (s0, depth - R), semicircle into s < s0 from 270° -> 90° (CW: 270, 225, 180, 135, 90)
    const c1s = s0;
    const c1n = depth - R;
    const angles1 = [
      (3 * Math.PI) / 2,
      (5 * Math.PI) / 4,
      Math.PI,
      (3 * Math.PI) / 4,
      Math.PI / 2,
    ];
    for (const a of angles1) {
      pushUnique(pt(c1s + R * Math.cos(a), c1n + R * Math.sin(a)));
    }

    // Corner 2: center at (s1, depth - R), semicircle into s > s1 from 90° -> -90° (CW: 90, 45, 0, -45, -90)
    const c2s = s1;
    const c2n = depth - R;
    const angles2 = [
      Math.PI / 2,
      Math.PI / 4,
      0,
      -Math.PI / 4,
      -Math.PI / 2,
    ];
    for (const a of angles2) {
      pushUnique(pt(c2s + R * Math.cos(a), c2n + R * Math.sin(a)));
    }
  }

  pushUnique(pt(s1, 0));
}

function buildNotchedPolygon(
  L: number,
  W: number,
  notches: RawEdgeNotch[],
): ContourPoint2D[] {
  const pts: ContourPoint2D[] = [];
  const pushPt = (x: number, y: number) => {
    const rx = round1(x);
    const ry = round1(y);
    const prev = pts[pts.length - 1];
    if (prev && Math.abs(prev.x - rx) < 0.05 && Math.abs(prev.y - ry) < 0.05) {
      return;
    }
    pts.push({x: rx, y: ry});
  };

  // Edge 1: v_min (0,0) -> (L,0), tangent (+1, 0), inward (0, +1)
  pushPt(0, 0);
  const vMinNotches = notches
    .filter((n) => n.edge === 'v_min')
    .sort((a, b) => a.startAlongEdge - b.startAlongEdge);
  for (const n of vMinNotches) {
    appendNotchPointsAlongWalk(
      pts,
      {x: 0, y: 0},
      {x: 1, y: 0},
      {x: 0, y: 1},
      n.startAlongEdge,
      n.endAlongEdge,
      n.depth,
      n.cornerRelief,
      n.toolDiameterMm,
    );
  }
  pushPt(L, 0);

  // Edge 2: u_max (L,0) -> (L,W), tangent (0, +1), inward (-1, 0)
  const uMaxNotches = notches
    .filter((n) => n.edge === 'u_max')
    .sort((a, b) => a.startAlongEdge - b.startAlongEdge);
  for (const n of uMaxNotches) {
    appendNotchPointsAlongWalk(
      pts,
      {x: L, y: 0},
      {x: 0, y: 1},
      {x: -1, y: 0},
      n.startAlongEdge,
      n.endAlongEdge,
      n.depth,
      n.cornerRelief,
      n.toolDiameterMm,
    );
  }
  pushPt(L, W);

  // Edge 3: v_max (L,W) -> (0,W), tangent (-1, 0), inward (0, -1)
  // Note: along reversed tangent, s = L - x, so sort descending in x (ascending in L - x)
  const vMaxNotches = notches
    .filter((n) => n.edge === 'v_max')
    .sort((a, b) => b.endAlongEdge - a.endAlongEdge);
  for (const n of vMaxNotches) {
    appendNotchPointsAlongWalk(
      pts,
      {x: L, y: W},
      {x: -1, y: 0},
      {x: 0, y: -1},
      L - n.endAlongEdge,
      L - n.startAlongEdge,
      n.depth,
      n.cornerRelief,
      n.toolDiameterMm,
    );
  }
  pushPt(0, W);

  // Edge 4: u_min (0,W) -> (0,0), tangent (0, -1), inward (+1, 0)
  // Along reversed tangent, s = W - y
  const uMinNotches = notches
    .filter((n) => n.edge === 'u_min')
    .sort((a, b) => b.endAlongEdge - a.endAlongEdge);
  for (const n of uMinNotches) {
    appendNotchPointsAlongWalk(
      pts,
      {x: 0, y: W},
      {x: 0, y: -1},
      {x: 1, y: 0},
      W - n.endAlongEdge,
      W - n.startAlongEdge,
      n.depth,
      n.cornerRelief,
      n.toolDiameterMm,
    );
  }

  return pts;
}

/**
 * Detects orthogonal panel-to-panel physical intersections inside a cabinet module
 * and automatically generates interlocking half-lap notches with CNC Dogbone/T-Bone
 * tool-radius corner relief directly on each panel's contour & CNC metadata.
 */
export function applyIntersectionNotches(
  panels: Panel[],
  notchConfig?: PanelNotchConfig,
): void {
  const cfg: PanelNotchConfig = {
    enabled: notchConfig?.enabled ?? true,
    clearanceMm: Math.max(0, Math.min(2, notchConfig?.clearanceMm ?? 0.4)),
    toolDiameterMm: Math.max(
      2,
      Math.min(12, notchConfig?.toolDiameterMm ?? 6),
    ),
    cornerRelief: notchConfig?.cornerRelief ?? 'dogbone',
  };

  if (!cfg.enabled) return;

  const eligible = panels.filter((p) => NOTCHABLE_ROLES.has(p.role));
  const collected = new Map<string, RawEdgeNotch[]>();
  let seq = 1;

  for (let i = 0; i < eligible.length; i++) {
    const pA = eligible[i];
    const bA = getPanelBounds(pA);

    for (let j = i + 1; j < eligible.length; j++) {
      const pB = eligible[j];
      const bB = getPanelBounds(pB);

      // Must have real 3D physical overlap (> 2mm on all 3 axes)
      const ox = Math.min(bA.maxX, bB.maxX) - Math.max(bA.minX, bB.minX);
      const oy = Math.min(bA.maxY, bB.maxY) - Math.max(bA.minY, bB.minY);
      const oz = Math.min(bA.maxZ, bB.maxZ) - Math.max(bA.minZ, bB.minZ);
      if (ox <= 2 || oy <= 2 || oz <= 2) continue;

      // Must be orthogonal (perpendicular planes)
      const nDot = Math.abs(dot(pA.axisMap.nAxis, pB.axisMap.nAxis));
      if (nDot > 0.1) continue;

      const lineAxis = absCross(pA.axisMap.nAxis, pB.axisMap.nAxis);
      const lineAxisLen = Math.hypot(lineAxis.x, lineAxis.y, lineAxis.z);
      if (lineAxisLen < 0.5) continue;

      // Overlap interval along the shared intersection line L
      const aMinL =
        getAxisCoord(pA.localPosition, lineAxis) -
        getAxisCoord(pA.size3D, lineAxis) / 2;
      const aMaxL =
        getAxisCoord(pA.localPosition, lineAxis) +
        getAxisCoord(pA.size3D, lineAxis) / 2;
      const bMinL =
        getAxisCoord(pB.localPosition, lineAxis) -
        getAxisCoord(pB.size3D, lineAxis) / 2;
      const bMaxL =
        getAxisCoord(pB.localPosition, lineAxis) +
        getAxisCoord(pB.size3D, lineAxis) / 2;

      const ovMinL = Math.max(aMinL, bMinL);
      const ovMaxL = Math.min(aMaxL, bMaxL);
      const ovLen = ovMaxL - ovMinL;
      if (ovLen < 16) continue;

      const midL = (ovMinL + ovMaxL) / 2;
      const halfClr = cfg.clearanceMm / 2;

      // Panel A notched from aMinL -> midL + halfClr; Panel B notched from midL - halfClr -> bMaxL
      const nA = createNotchSpecForPanel(
        pA,
        pB,
        lineAxis,
        pB.axisMap.nAxis,
        getAxisCoord(pB.localPosition, pB.axisMap.nAxis),
        pB.thickness + cfg.clearanceMm,
        aMinL,
        midL + halfClr,
        `notch_${seq++}`,
        cfg.cornerRelief,
        cfg.toolDiameterMm,
      );

      const nB = createNotchSpecForPanel(
        pB,
        pA,
        lineAxis,
        pA.axisMap.nAxis,
        getAxisCoord(pA.localPosition, pA.axisMap.nAxis),
        pA.thickness + cfg.clearanceMm,
        midL - halfClr,
        bMaxL,
        `notch_${seq++}`,
        cfg.cornerRelief,
        cfg.toolDiameterMm,
      );

      if (nA && nB) {
        if (!collected.has(pA.id)) collected.set(pA.id, []);
        if (!collected.has(pB.id)) collected.set(pB.id, []);
        collected.get(pA.id)!.push(nA);
        collected.get(pB.id)!.push(nB);
      }
    }
  }

  for (const panel of eligible) {
    const notches = collected.get(panel.id);
    if (!notches || notches.length === 0) continue;

    panel.autoNotches = notches;

    // Only synthesize customContour if the user hasn't manually drawn a custom polygon override
    if (!panel.customContour || panel.customContour.length < 3) {
      const reliefTag =
        cfg.cornerRelief === 'dogbone'
          ? `Dogbone Ø${cfg.toolDiameterMm}`
          : cfg.cornerRelief === 'tbone'
            ? `T-Bone Ø${cfg.toolDiameterMm}`
            : 'Vuông';
      panel.customContour = buildNotchedPolygon(
        panel.cutLength,
        panel.cutWidth,
        notches,
      );
      panel.customContourLabel = `Khấu giao (${notches.length}) · ${reliefTag}`;
    }
  }
}

export {projectToPanelUV};
