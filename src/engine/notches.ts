import {
  ContourPoint2D,
  ManualNotchPair,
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

/**
 * Returns the canonical positive unit axis (+X, +Y, or +Z) aligned with `axis`.
 * Essential whenever projecting world coordinates obtained via `getAxisCoord`
 * against panel local axes so negative panel normals (e.g. side_right {-1,0,0},
 * shelf/bottom/top {0,-1,0}) never mirror or flip notch positions.
 */
function canonAxis(axis: Vec3): Vec3 {
  if (
    Math.abs(axis.x) >= Math.abs(axis.y) &&
    Math.abs(axis.x) >= Math.abs(axis.z)
  ) {
    return {x: 1, y: 0, z: 0};
  }
  if (Math.abs(axis.y) >= Math.abs(axis.z)) {
    return {x: 0, y: 1, z: 0};
  }
  return {x: 0, y: 0, z: 1};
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

/**
 * Computes exact CNC Dogbone / T-Bone relief drill centers in panel (U, V) mm space
 * matching `appendNotchPointsAlongWalk` identically for every edge orientation.
 */
function computeReliefCentersUV(
  panel: Panel,
  edge: RawEdgeNotch['edge'],
  s0: number,
  s1: number,
  depth: number,
  cornerRelief: NotchCornerRelief,
  toolDiameterMm: number,
): ContourPoint2D[] {
  const R = Math.min(toolDiameterMm / 2, (s1 - s0) / 3.2, depth / 2.6);
  if (cornerRelief === 'none' || R < 0.5) return [];

  const k = R / Math.SQRT2;
  const toUV = (edgeCoord: number, inward: number): ContourPoint2D => {
    if (edge === 'v_min') return {x: round1(edgeCoord), y: round1(inward)};
    if (edge === 'v_max') {
      return {x: round1(edgeCoord), y: round1(panel.cutWidth - inward)};
    }
    if (edge === 'u_min') return {x: round1(inward), y: round1(edgeCoord)};
    return {x: round1(panel.cutLength - inward), y: round1(edgeCoord)};
  };

  if (cornerRelief === 'dogbone') {
    return [toUV(s0 + k, depth - k), toUV(s1 - k, depth - k)];
  }
  return [toUV(s0, depth - R), toUV(s1, depth - R)];
}

function createNotchSpecForPanel(
  panel: Panel,
  other: Panel,
  rawLineAxis: Vec3,
  rawOtherNormalAxis: Vec3,
  slotCenterOnOtherN: number,
  slotWidth: number,
  cutStartL: number,
  cutEndL: number,
  notchId: string,
  cornerRelief: NotchCornerRelief,
  toolDiameterMm: number,
  preferredWorldOpenSide?: 'min' | 'max',
): RawEdgeNotch | null {
  // Always canonicalize to positive (+X/+Y/+Z) basis before comparing with getAxisCoord values
  const lineAxis = canonAxis(rawLineAxis);
  const otherNormalAxis = canonAxis(rawOtherNormalAxis);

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
  let opensAtMin: boolean;
  if (preferredWorldOpenSide === 'min') {
    opensAtMin = depthAxisSign > 0;
  } else if (preferredWorldOpenSide === 'max') {
    opensAtMin = depthAxisSign < 0;
  } else {
    const distToMin = dMin;
    const distToMax = depthSpan - dMax;
    opensAtMin = distToMin <= distToMax;
  }
  const notchDepth = round1(opensAtMin ? dMax : depthSpan - dMin);

  // Guard: must be a meaningful notch and never cut completely through the panel
  if (notchDepth < 4 || notchDepth > depthSpan - 8) return null;

  // Map slot width along the perpendicular edge coordinate (0..widthSpan)
  const wCenter =
    (slotCenterOnOtherN - pOriginW) * widthAxisSign + pHalfWidthSpan;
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

  const reliefCentersUV = computeReliefCentersUV(
    panel,
    edge,
    wStart,
    wEnd,
    notchDepth,
    cornerRelief,
    toolDiameterMm,
  );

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

export type DetectedPairKind = 'cross_lap' | 't_abutment';

export interface DetectedPanelPair {
  panelA: Panel;
  panelB: Panel;
  kind: DetectedPairKind;
  /** For t_abutment: the panel whose edge meets the other panel's face */
  abuttingPanel: Panel;
  receivingPanel: Panel;
  /** Shared intersection / contact line axis (unit axis vector) */
  lineAxis: Vec3;
  /** Contact overlap interval along lineAxis (mm in module local space) */
  ovMinL: number;
  ovMaxL: number;
  ovLen: number;
  /** Distance between abutting edge and receiving face (mm, 0 = flush touching) */
  gapMm: number;
}

/**
 * Analyzes a list of panels (typically 2+ user-selected panels) and detects all
 * orthogonal pairs that either physically cross (cross_lap) or abut face-to-edge (t_abutment).
 */
export function detectJoinablePairs(panels: Panel[]): DetectedPanelPair[] {
  const result: DetectedPanelPair[] = [];

  for (let i = 0; i < panels.length; i++) {
    const pA = panels[i];
    const bA = getPanelBounds(pA);

    for (let j = i + 1; j < panels.length; j++) {
      const pB = panels[j];
      if (pA.moduleId !== pB.moduleId) continue;

      // Must be orthogonal (perpendicular planes)
      const nDot = Math.abs(dot(pA.axisMap.nAxis, pB.axisMap.nAxis));
      if (nDot > 0.12) continue;

      const lineAxis = absCross(pA.axisMap.nAxis, pB.axisMap.nAxis);
      if (Math.hypot(lineAxis.x, lineAxis.y, lineAxis.z) < 0.5) continue;

      const bB = getPanelBounds(pB);

      // Overlap along shared line axis L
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

      // Check 3D physical cross-intersection first (> 2mm on all 3 axes)
      const ox = Math.min(bA.maxX, bB.maxX) - Math.max(bA.minX, bB.minX);
      const oy = Math.min(bA.maxY, bB.maxY) - Math.max(bA.minY, bB.minY);
      const oz = Math.min(bA.maxZ, bB.maxZ) - Math.max(bA.minZ, bB.minZ);
      if (ox > 2 && oy > 2 && oz > 2) {
        result.push({
          panelA: pA,
          panelB: pB,
          kind: 'cross_lap',
          abuttingPanel: pA,
          receivingPanel: pB,
          lineAxis,
          ovMinL,
          ovMaxL,
          ovLen,
          gapMm: 0,
        });
        continue;
      }

      // Check orthogonal T-abutment or L-corner abutment (tolerance up to 22mm)
      const checkAbut = (
        abut: Panel,
        recv: Panel,
      ): {valid: boolean; gapMm: number; insideScore: number} => {
        const recvN = recv.axisMap.nAxis;
        const abutN = abut.axisMap.nAxis;

        // Along recv's normal axis: abut's end edge must be near recv's face
        const recvFaceMin =
          getAxisCoord(recv.localPosition, recvN) -
          getAxisCoord(recv.size3D, recvN) / 2;
        const recvFaceMax =
          getAxisCoord(recv.localPosition, recvN) +
          getAxisCoord(recv.size3D, recvN) / 2;
        const abutMin =
          getAxisCoord(abut.localPosition, recvN) -
          getAxisCoord(abut.size3D, recvN) / 2;
        const abutMax =
          getAxisCoord(abut.localPosition, recvN) +
          getAxisCoord(abut.size3D, recvN) / 2;

        // Gap between abut and recv along recv's thickness axis
        const gapToMax = Math.abs(abutMin - recvFaceMax);
        const gapToMin = Math.abs(abutMax - recvFaceMin);
        const minGap = Math.min(gapToMax, gapToMin);
        if (minGap > 22) return {valid: false, gapMm: minGap, insideScore: -1};

        // Along abut's normal axis: abut's centerline must lie inside (or on edge of) recv's span
        const abutCenterOnAbutN = getAxisCoord(abut.localPosition, abutN);
        const recvSpanMin =
          getAxisCoord(recv.localPosition, abutN) -
          getAxisCoord(recv.size3D, abutN) / 2;
        const recvSpanMax =
          getAxisCoord(recv.localPosition, abutN) +
          getAxisCoord(recv.size3D, abutN) / 2;

        if (
          abutCenterOnAbutN < recvSpanMin - 12 ||
          abutCenterOnAbutN > recvSpanMax + 12
        ) {
          return {valid: false, gapMm: minGap, insideScore: -1};
        }

        const marginInside = Math.min(
          abutCenterOnAbutN - recvSpanMin,
          recvSpanMax - abutCenterOnAbutN,
        );
        return {valid: true, gapMm: round1(minGap), insideScore: marginInside};
      };

      const aIntoB = checkAbut(pA, pB);
      const bIntoA = checkAbut(pB, pA);

      if (aIntoB.valid || bIntoA.valid) {
        // Pick the orientation whose abutting centerline sits deeper inside the receiver's face
        const pickAIntoB =
          aIntoB.valid &&
          (!bIntoA.valid ||
            aIntoB.insideScore >= bIntoA.insideScore - 0.5 ||
            aIntoB.gapMm < bIntoA.gapMm);
        const abuttingPanel = pickAIntoB ? pA : pB;
        const receivingPanel = pickAIntoB ? pB : pA;
        const gapMm = pickAIntoB ? aIntoB.gapMm : bIntoA.gapMm;

        result.push({
          panelA: pA,
          panelB: pB,
          kind: 't_abutment',
          abuttingPanel,
          receivingPanel,
          lineAxis,
          ovMinL,
          ovMaxL,
          ovLen,
          gapMm,
        });
      }
    }
  }

  return result;
}

/**
 * Creates a T-joint mortise/tenon finger-notch specification on the abutting edge
 * of `abut` (two symmetrical shoulder notches leaving a protruding center tenon,
 * or 2 tenons on wide panels) with CNC Dogbone/T-Bone corner relief.
 */
function createAbutmentTenonNotches(
  abut: Panel,
  recv: Panel,
  rawLineAxis: Vec3,
  ovMinL: number,
  ovMaxL: number,
  tenonDepthMm: number,
  clearanceMm: number,
  cornerRelief: NotchCornerRelief,
  toolDiameterMm: number,
  nextId: () => string,
): {notches: RawEdgeNotch[]; tenonWidthMm: number} {
  // Always canonicalize axes so negative panel normals never flip the notch to the opposite end
  const recvN = canonAxis(recv.axisMap.nAxis);
  const lineAxis = canonAxis(rawLineAxis);

  // Determine which axis of `abut` (U or V) aligns with recvN (notch depth direction)
  const uDotN = dot(abut.axisMap.uAxis, recvN);
  const vDotN = dot(abut.axisMap.vAxis, recvN);
  const depthAlongU = Math.abs(uDotN) > Math.abs(vDotN);

  const depthSpan = depthAlongU ? abut.cutLength : abut.cutWidth;
  const edgeSpan = depthAlongU ? abut.cutWidth : abut.cutLength;
  const depthSign = depthAlongU ? (uDotN >= 0 ? 1 : -1) : vDotN >= 0 ? 1 : -1;
  const edgeSign = depthAlongU
    ? dot(abut.axisMap.vAxis, lineAxis) >= 0
      ? 1
      : -1
    : dot(abut.axisMap.uAxis, lineAxis) >= 0
      ? 1
      : -1;

  const abutPosN = getAxisCoord(abut.localPosition, recvN);
  const recvPosN = getAxisCoord(recv.localPosition, recvN);
  const dirTowardRecv = recvPosN >= abutPosN ? 1 : -1;
  const opensAtMax = dirTowardRecv * depthSign > 0;
  const edge: RawEdgeNotch['edge'] = depthAlongU
    ? opensAtMax
      ? 'u_max'
      : 'u_min'
    : opensAtMax
      ? 'v_max'
      : 'v_min';

  const depth = round1(
    Math.max(
      5,
      Math.min(depthSpan * 0.25, Math.min(tenonDepthMm, recv.thickness * 0.8)),
    ),
  );

  // Map ovMinL..ovMaxL into edge coordinates (0..edgeSpan)
  const abutOriginL = getAxisCoord(abut.axisMap.origin, lineAxis);
  const eA = (ovMinL - abutOriginL) * edgeSign + edgeSpan / 2;
  const eB = (ovMaxL - abutOriginL) * edgeSign + edgeSpan / 2;
  const eMin = Math.max(2, Math.min(edgeSpan - 2, Math.min(eA, eB)));
  const eMax = Math.max(2, Math.min(edgeSpan - 2, Math.max(eA, eB)));
  const span = eMax - eMin;
  if (span < 36) return {notches: [], tenonWidthMm: 0};

  // Cut 2 symmetrical shoulder pockets along the abutting edge, leaving a strong center tenon (~44% width)
  const shoulderW = round1(Math.max(12, span * 0.27) + clearanceMm * 0.5);
  const s1End = round1(Math.min(eMax - 12, eMin + shoulderW));
  const s2Start = round1(Math.max(eMin + 12, eMax - shoulderW));
  const tenonWidthMm = Math.max(12, round1(s2Start - s1End));

  const segments: [number, number][] = [
    [round1(Math.max(2, eMin + 2)), s1End],
    [s2Start, round1(Math.min(edgeSpan - 2, eMax - 2))],
  ];

  const notches: RawEdgeNotch[] = [];

  for (const [s0, s1] of segments) {
    if (s1 - s0 < Math.max(8, toolDiameterMm + 1)) continue;
    const reliefCentersUV = computeReliefCentersUV(
      abut,
      edge,
      s0,
      s1,
      depth,
      cornerRelief,
      toolDiameterMm,
    );

    notches.push({
      id: nextId(),
      withPanelLocalId: recv.localId,
      withPanelCode: recv.code,
      edge,
      startAlongEdge: s0,
      endAlongEdge: s1,
      depth,
      cornerRelief,
      toolDiameterMm,
      reliefCentersUV,
    });
  }

  return {notches, tenonWidthMm};
}

/**
 * Detects orthogonal panel-to-panel physical intersections inside a cabinet module
 * and automatically generates interlocking half-lap notches with CNC Dogbone/T-Bone
 * tool-radius corner relief directly on each panel's contour & CNC metadata.
 * Also applies explicit user-selected `manualNotchPairs` (supporting both cross-lap
 * and T-abutment mortise-and-tenon interlocks).
 */
export function applyIntersectionNotches(
  panels: Panel[],
  notchConfig?: PanelNotchConfig,
  manualNotchPairs?: ManualNotchPair[],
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

  const hasManualPairs = Boolean(
    manualNotchPairs && manualNotchPairs.length > 0,
  );
  if (!cfg.enabled && !hasManualPairs) return;

  const collected = new Map<string, RawEdgeNotch[]>();
  const processedPairs = new Set<string>();
  let seq = 1;
  const nextId = () => `notch_${seq++}`;

  const pairKey = (idA: string, idB: string) =>
    idA < idB ? `${idA}::${idB}` : `${idB}::${idA}`;

  const pushNotch = (panelId: string, notch: RawEdgeNotch) => {
    const existing = collected.get(panelId) ?? [];
    // Prevent overlapping duplicate notches on the exact same edge segment
    const overlaps = existing.some(
      (ex) =>
        ex.edge === notch.edge &&
        Math.min(ex.endAlongEdge, notch.endAlongEdge) -
          Math.max(ex.startAlongEdge, notch.startAlongEdge) >
          2,
    );
    if (overlaps) return;
    existing.push(notch);
    collected.set(panelId, existing);
  };

  const applyCrossLapPair = (
    pA: Panel,
    pB: Panel,
    rawLineAxis: Vec3,
    ovMinL: number,
    ovMaxL: number,
    clearanceMm: number,
    cornerRelief: NotchCornerRelief,
    toolDiameterMm: number,
  ): boolean => {
    const lineAxis = canonAxis(rawLineAxis);
    const aSpanL = Math.max(1, getAxisCoord(pA.size3D, lineAxis));
    const bSpanL = Math.max(1, getAxisCoord(pB.size3D, lineAxis));
    const aMinL = getAxisCoord(pA.localPosition, lineAxis) - aSpanL / 2;
    const aMaxL = getAxisCoord(pA.localPosition, lineAxis) + aSpanL / 2;
    const bMinL = getAxisCoord(pB.localPosition, lineAxis) - bSpanL / 2;
    const bMaxL = getAxisCoord(pB.localPosition, lineAxis) + bSpanL / 2;
    const midL = (ovMinL + ovMaxL) / 2;
    const halfClr = clearanceMm / 2;

    // Evaluate both opposite-side interlocking pairings and pick the shallower, balanced one
    const opt1DepthA = midL + halfClr - aMinL;
    const opt1DepthB = bMaxL - (midL - halfClr);
    const opt2DepthA = aMaxL - (midL - halfClr);
    const opt2DepthB = midL + halfClr - bMinL;

    const opt1Score = Math.max(opt1DepthA / aSpanL, opt1DepthB / bSpanL);
    const opt2Score = Math.max(opt2DepthA / aSpanL, opt2DepthB / bSpanL);

    const tryOrdering = (aOpensMin: boolean): [RawEdgeNotch | null, RawEdgeNotch | null] => {
      const nA = createNotchSpecForPanel(
        pA,
        pB,
        lineAxis,
        pB.axisMap.nAxis,
        getAxisCoord(pB.localPosition, pB.axisMap.nAxis),
        pB.thickness + clearanceMm,
        aOpensMin ? aMinL : midL - halfClr,
        aOpensMin ? midL + halfClr : aMaxL,
        nextId(),
        cornerRelief,
        toolDiameterMm,
        aOpensMin ? 'min' : 'max',
      );
      const nB = createNotchSpecForPanel(
        pB,
        pA,
        lineAxis,
        pA.axisMap.nAxis,
        getAxisCoord(pA.localPosition, pA.axisMap.nAxis),
        pA.thickness + clearanceMm,
        aOpensMin ? midL - halfClr : bMinL,
        aOpensMin ? bMaxL : midL + halfClr,
        nextId(),
        cornerRelief,
        toolDiameterMm,
        aOpensMin ? 'max' : 'min',
      );
      return [nA, nB];
    };

    const preferOpt1 = opt1Score <= opt2Score;
    let [nA, nB] = tryOrdering(preferOpt1);
    if (!nA || !nB) {
      [nA, nB] = tryOrdering(!preferOpt1);
    }

    if (nA && nB) {
      pushNotch(pA.id, nA);
      pushNotch(pB.id, nB);
      return true;
    }
    return false;
  };

  // 1. Explicit user-selected multi-panel pairs (khấu âm dương cho 2+ chi tiết chọn)
  if (hasManualPairs && manualNotchPairs) {
    const byLocalId = new Map(panels.map((p) => [p.localId, p]));
    for (const mp of manualNotchPairs) {
      const pA = byLocalId.get(mp.panelALocalId);
      const pB = byLocalId.get(mp.panelBLocalId);
      if (!pA || !pB || pA.id === pB.id) continue;

      const key = pairKey(pA.localId, pB.localId);
      if (processedPairs.has(key)) continue;

      const detected = detectJoinablePairs([pA, pB])[0];
      if (!detected) continue;

      const clr = Math.max(0, Math.min(2, mp.clearanceMm ?? cfg.clearanceMm));
      const dia = Math.max(
        2,
        Math.min(12, mp.toolDiameterMm ?? cfg.toolDiameterMm),
      );
      const relief = mp.cornerRelief ?? cfg.cornerRelief;

      if (detected.kind === 'cross_lap') {
        if (
          applyCrossLapPair(
            detected.panelA,
            detected.panelB,
            detected.lineAxis,
            detected.ovMinL,
            detected.ovMaxL,
            clr,
            relief,
            dia,
          )
        ) {
          processedPairs.add(key);
        }
      } else {
        // T-abutment / L-corner mortise-and-tenon interlock ("Khấu âm dương")
        const tenonDepth =
          mp.tenonDepthMm && mp.tenonDepthMm > 4
            ? mp.tenonDepthMm
            : round1(Math.max(8, detected.receivingPanel.thickness * 0.6));
        const {notches: tenonNotches, tenonWidthMm} = createAbutmentTenonNotches(
          detected.abuttingPanel,
          detected.receivingPanel,
          detected.lineAxis,
          detected.ovMinL,
          detected.ovMaxL,
          tenonDepth,
          clr,
          relief,
          dia,
          nextId,
        );
        for (const tn of tenonNotches) {
          pushNotch(detected.abuttingPanel.id, tn);
        }

        // Also cut complementary edge-mortise notch on receiving panel if it meets near its edge (L-corner)
        // or add matching CNC mortise relief markers on receiving panel face!
        const recv = detected.receivingPanel;
        const abut = detected.abuttingPanel;
        const abutCanonN = canonAxis(abut.axisMap.nAxis);
        const lineCanon = canonAxis(detected.lineAxis);
        const abutCenterOnAbutN = getAxisCoord(abut.localPosition, abutCanonN);
        const recvMinOnAbutN =
          getAxisCoord(recv.localPosition, abutCanonN) -
          getAxisCoord(recv.size3D, abutCanonN) / 2;
        const recvMaxOnAbutN =
          getAxisCoord(recv.localPosition, abutCanonN) +
          getAxisCoord(recv.size3D, abutCanonN) / 2;
        const distToMinEdge = Math.abs(abutCenterOnAbutN - recvMinOnAbutN);
        const distToMaxEdge = Math.abs(recvMaxOnAbutN - abutCenterOnAbutN);
        const distToRecvEdge = Math.min(distToMinEdge, distToMaxEdge);

        const midL = (detected.ovMinL + detected.ovMaxL) / 2;
        const mortiseW =
          tenonWidthMm > 8
            ? round1(tenonWidthMm + clr)
            : round1(Math.max(24, detected.ovLen * 0.46) + clr);

        if (distToRecvEdge <= abut.thickness + 10) {
          // L-corner: cut matching center finger pocket on the exact meeting edge of the receiving panel
          const opensAtMinWorld = distToMinEdge <= distToMaxEdge;
          const recvNotch = createNotchSpecForPanel(
            recv,
            abut,
            abutCanonN,
            lineCanon,
            midL,
            mortiseW,
            opensAtMinWorld
              ? recvMinOnAbutN
              : abutCenterOnAbutN - abut.thickness / 2,
            opensAtMinWorld
              ? abutCenterOnAbutN + abut.thickness / 2
              : recvMaxOnAbutN,
            nextId(),
            relief,
            dia,
            opensAtMinWorld ? 'min' : 'max',
          );
          if (recvNotch) {
            pushNotch(recv.id, recvNotch);
          }
        } else {
          // Interior T-joint: attach mortise slot CNC relief centers onto receiving panel for CNC milling
          const tenonHalfW = mortiseW / 2;
          const buildPointOnRecv = (posL: number): Vec3 => ({
            x:
              Math.abs(lineCanon.x) > 0.5
                ? posL
                : Math.abs(abutCanonN.x) > 0.5
                  ? abutCenterOnAbutN
                  : recv.localPosition.x,
            y:
              Math.abs(lineCanon.y) > 0.5
                ? posL
                : Math.abs(abutCanonN.y) > 0.5
                  ? abutCenterOnAbutN
                  : recv.localPosition.y,
            z:
              Math.abs(lineCanon.z) > 0.5
                ? posL
                : Math.abs(abutCanonN.z) > 0.5
                  ? abutCenterOnAbutN
                  : recv.localPosition.z,
          });
          const uv1 = projectToPanelUV(recv, buildPointOnRecv(midL - tenonHalfW));
          const uv2 = projectToPanelUV(recv, buildPointOnRecv(midL + tenonHalfW));
          const mortiseCenters: ContourPoint2D[] = [
            {x: round1(uv1.x), y: round1(uv1.y)},
            {x: round1(uv2.x), y: round1(uv2.y)},
          ];
          const existingMortises = recv.autoNotches ?? [];
          recv.autoNotches = [
            ...existingMortises,
            {
              id: nextId(),
              withPanelLocalId: abut.localId,
              withPanelCode: abut.code,
              edge: 'u_min',
              startAlongEdge: 0,
              endAlongEdge: 0,
              depth: round1(Math.min(tenonDepth, recv.thickness * 0.65)),
              cornerRelief: relief === 'none' ? 'dogbone' : relief,
              toolDiameterMm: dia,
              reliefCentersUV: mortiseCenters,
            },
          ];
        }

        processedPairs.add(key);
      }
    }
  }

  // 2. Automatic global intersection notches (when panelNotchConfig.enabled === true)
  if (cfg.enabled) {
    const eligible = panels.filter((p) => NOTCHABLE_ROLES.has(p.role));
    for (let i = 0; i < eligible.length; i++) {
      const pA = eligible[i];
      const bA = getPanelBounds(pA);

      for (let j = i + 1; j < eligible.length; j++) {
        const pB = eligible[j];
        const key = pairKey(pA.localId, pB.localId);
        if (processedPairs.has(key)) continue;

        const bB = getPanelBounds(pB);
        const ox = Math.min(bA.maxX, bB.maxX) - Math.max(bA.minX, bB.minX);
        const oy = Math.min(bA.maxY, bB.maxY) - Math.max(bA.minY, bB.minY);
        const oz = Math.min(bA.maxZ, bB.maxZ) - Math.max(bA.minZ, bB.minZ);
        if (ox <= 2 || oy <= 2 || oz <= 2) continue;

        const nDot = Math.abs(dot(pA.axisMap.nAxis, pB.axisMap.nAxis));
        if (nDot > 0.1) continue;

        const lineAxis = absCross(pA.axisMap.nAxis, pB.axisMap.nAxis);
        if (Math.hypot(lineAxis.x, lineAxis.y, lineAxis.z) < 0.5) continue;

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
        if (ovMaxL - ovMinL < 16) continue;

        applyCrossLapPair(
          pA,
          pB,
          lineAxis,
          ovMinL,
          ovMaxL,
          cfg.clearanceMm,
          cfg.cornerRelief,
          cfg.toolDiameterMm,
        );
      }
    }
  }

  for (const panel of panels) {
    const notches = collected.get(panel.id);
    if (!notches || notches.length === 0) continue;

    panel.autoNotches = [...(panel.autoNotches ?? []), ...notches];

    // Only synthesize customContour if the user hasn't manually drawn a custom polygon override
    if (!panel.customContour || panel.customContour.length < 3) {
      const primaryRelief = notches[0].cornerRelief;
      const primaryDia = notches[0].toolDiameterMm;
      const reliefTag =
        primaryRelief === 'dogbone'
          ? `Dogbone Ø${primaryDia}`
          : primaryRelief === 'tbone'
            ? `T-Bone Ø${primaryDia}`
            : 'Vuông';
      panel.customContour = buildNotchedPolygon(
        panel.cutLength,
        panel.cutWidth,
        notches,
      );
      panel.customContourLabel = `Khấu âm dương (${notches.length}) · ${reliefTag}`;
    }
  }
}

export {projectToPanelUV};
