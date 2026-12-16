import {
  AlignActionId,
  CabinetModule,
  RoomConfig,
  SnapAxisLock,
  SnapConfig,
  SnapGuide3D,
  SnapPoint3D,
} from '../types/cabinet';
import {computeModuleWorldOrigin} from './parametric';

export interface WorldBoxMm {
  minX: number;
  maxX: number;
  midX: number;
  minY: number;
  maxY: number;
  midY: number;
  minZ: number;
  maxZ: number;
  midZ: number;
  spanX: number;
  spanY: number;
  spanZ: number;
}

export const DEFAULT_SNAP_CONFIG: SnapConfig = {
  enabled: true,
  corners: true,
  midpoints: true,
  centers: true,
  walls: true,
  gridStepMm: 10,
  toleranceMm: 38,
  axisLock: 'xyz',
};

export function getModuleSpans(mod: CabinetModule): {
  spanX: number;
  spanY: number;
  spanZ: number;
} {
  const rotated90 = mod.rotationY === 90 || mod.rotationY === -90;
  return {
    spanX: rotated90 ? mod.config.depth : mod.config.width,
    spanY: mod.config.height,
    spanZ: rotated90 ? mod.config.width : mod.config.depth,
  };
}

export function getModuleWorldBounds(
  mod: CabinetModule,
  room: RoomConfig,
): WorldBoxMm {
  const origin = computeModuleWorldOrigin(mod, room);
  const {spanX, spanY, spanZ} = getModuleSpans(mod);
  const minX = origin.x - spanX / 2;
  const maxX = origin.x + spanX / 2;
  const minY = origin.y;
  const maxY = origin.y + spanY;
  const minZ = origin.z - spanZ / 2;
  const maxZ = origin.z + spanZ / 2;

  return {
    minX,
    maxX,
    midX: origin.x,
    minY,
    maxY,
    midY: origin.y + spanY / 2,
    minZ,
    maxZ,
    midZ: origin.z,
    spanX,
    spanY,
    spanZ,
  };
}

/**
 * Extracts CAD OSNAP points (8 corners, 12 edge midpoints, 6 face centers) for a cabinet module.
 */
export function extractModuleSnapPoints(
  mod: CabinetModule,
  room: RoomConfig,
  config: SnapConfig,
): SnapPoint3D[] {
  const b = getModuleWorldBounds(mod, room);
  const pts: SnapPoint3D[] = [];

  if (config.corners) {
    const corners: {x: number; y: number; z: number; tag: string; label: string}[] = [
      {x: b.minX, y: b.minY, z: b.maxZ, tag: 'c_blf', label: 'Góc dưới-trái-trước'},
      {x: b.maxX, y: b.minY, z: b.maxZ, tag: 'c_brf', label: 'Góc dưới-phải-trước'},
      {x: b.minX, y: b.maxY, z: b.maxZ, tag: 'c_tlf', label: 'Góc trên-trái-trước'},
      {x: b.maxX, y: b.maxY, z: b.maxZ, tag: 'c_trf', label: 'Góc trên-phải-trước'},
      {x: b.minX, y: b.minY, z: b.minZ, tag: 'c_blb', label: 'Góc dưới-trái-sau'},
      {x: b.maxX, y: b.minY, z: b.minZ, tag: 'c_brb', label: 'Góc dưới-phải-sau'},
      {x: b.minX, y: b.maxY, z: b.minZ, tag: 'c_tlb', label: 'Góc trên-trái-sau'},
      {x: b.maxX, y: b.maxY, z: b.minZ, tag: 'c_trb', label: 'Góc trên-phải-sau'},
    ];
    for (const c of corners) {
      pts.push({
        id: `${mod.id}_${c.tag}`,
        kind: 'corner',
        label: `${mod.code} · ${c.label}`,
        sourceId: mod.id,
        sourceCode: mod.code,
        worldMm: {x: c.x, y: c.y, z: c.z},
      });
    }
  }

  if (config.midpoints) {
    const mids: {x: number; y: number; z: number; tag: string; label: string}[] = [
      // Front face edge midpoints
      {x: b.midX, y: b.minY, z: b.maxZ, tag: 'm_bf', label: 'Trung điểm đáy trước'},
      {x: b.midX, y: b.maxY, z: b.maxZ, tag: 'm_tf', label: 'Trung điểm đỉnh trước'},
      {x: b.minX, y: b.midY, z: b.maxZ, tag: 'm_lf', label: 'Trung điểm cạnh trái trước'},
      {x: b.maxX, y: b.midY, z: b.maxZ, tag: 'm_rf', label: 'Trung điểm cạnh phải trước'},
      // Back face edge midpoints
      {x: b.midX, y: b.minY, z: b.minZ, tag: 'm_bb', label: 'Trung điểm đáy sau'},
      {x: b.midX, y: b.maxY, z: b.minZ, tag: 'm_tb', label: 'Trung điểm đỉnh sau'},
      // Top & bottom side edge midpoints
      {x: b.minX, y: b.maxY, z: b.midZ, tag: 'm_tl', label: 'Trung điểm đỉnh trái'},
      {x: b.maxX, y: b.maxY, z: b.midZ, tag: 'm_tr', label: 'Trung điểm đỉnh phải'},
      {x: b.minX, y: b.minY, z: b.midZ, tag: 'm_bl', label: 'Trung điểm đáy trái'},
      {x: b.maxX, y: b.minY, z: b.midZ, tag: 'm_br', label: 'Trung điểm đáy phải'},
    ];
    for (const m of mids) {
      pts.push({
        id: `${mod.id}_${m.tag}`,
        kind: 'midpoint',
        label: `${mod.code} · ${m.label}`,
        sourceId: mod.id,
        sourceCode: mod.code,
        worldMm: {x: m.x, y: m.y, z: m.z},
      });
    }
  }

  if (config.centers) {
    const centers: {x: number; y: number; z: number; tag: string; label: string}[] = [
      {x: b.midX, y: b.midY, z: b.maxZ, tag: 'f_front', label: 'Tâm mặt trước'},
      {x: b.midX, y: b.maxY, z: b.midZ, tag: 'f_top', label: 'Tâm mặt nóc'},
      {x: b.midX, y: b.minY, z: b.midZ, tag: 'f_bot', label: 'Tâm mặt đáy'},
      {x: b.minX, y: b.midY, z: b.midZ, tag: 'f_left', label: 'Tâm hồi trái'},
      {x: b.maxX, y: b.midY, z: b.midZ, tag: 'f_right', label: 'Tâm hồi phải'},
    ];
    for (const f of centers) {
      pts.push({
        id: `${mod.id}_${f.tag}`,
        kind: 'center',
        label: `${mod.code} · ${f.label}`,
        sourceId: mod.id,
        sourceCode: mod.code,
        worldMm: {x: f.x, y: f.y, z: f.z},
      });
    }
  }

  return pts;
}

/**
 * Extracts architectural Room anchor OSNAP points (wall corners, wall centers, ceiling corners).
 */
export function extractRoomSnapPoints(
  room: RoomConfig,
  config: SnapConfig,
): SnapPoint3D[] {
  if (!config.walls) return [];
  const halfW = room.width / 2;
  const halfD = room.depth / 2;
  const h = room.ceilingHeight;

  const raw: {x: number; y: number; z: number; tag: string; label: string}[] = [
    {x: -halfW, y: 0, z: -halfD, tag: 'w_bl', label: 'Góc tường sau-trái (sàn)'},
    {x: 0, y: 0, z: -halfD, tag: 'w_bm', label: 'Tim tường sau (sàn)'},
    {x: halfW, y: 0, z: -halfD, tag: 'w_br', label: 'Góc tường sau-phải (sàn)'},
    {x: -halfW, y: h, z: -halfD, tag: 'w_tl', label: 'Góc tường sau-trái (trần)'},
    {x: halfW, y: h, z: -halfD, tag: 'w_tr', label: 'Góc tường sau-phải (trần)'},
    {x: -halfW, y: 0, z: 0, tag: 'w_lm', label: 'Mép tường trái (sàn)'},
    {x: halfW, y: 0, z: 0, tag: 'w_rm', label: 'Mép tường phải (sàn)'},
  ];

  return raw.map((p) => ({
    id: `room_${p.tag}`,
    kind: 'wall',
    label: `Phòng · ${p.label}`,
    sourceId: '__room__',
    sourceCode: 'Phòng',
    worldMm: {x: p.x, y: p.y, z: p.z},
  }));
}

export interface MagneticSnapResult {
  offsetX: number;
  elevationY: number;
  offsetZ: number;
  worldXMm: number;
  worldYMm: number;
  worldZMm: number;
  guides: SnapGuide3D[];
}

/**
 * Real-time 3D Magnetic OSNAP solver called continuously while dragging a module with TransformControls.
 * Snaps edge-to-edge (butt joints), flush faces, centerlines, stacking tops/bottoms, and room walls.
 */
export function solveMagneticSnap(
  activeMod: CabinetModule,
  rawWorldMm: {x: number; y: number; z: number},
  otherModules: CabinetModule[],
  room: RoomConfig,
  snapConfig: SnapConfig,
): MagneticSnapResult {
  const {spanX, spanY, spanZ} = getModuleSpans(activeMod);
  const tol = Math.max(8, snapConfig.toleranceMm);
  const grid = Math.max(1, snapConfig.gridStepMm);

  const rawMinX = rawWorldMm.x - spanX / 2;
  const rawMaxX = rawWorldMm.x + spanX / 2;
  const rawMidX = rawWorldMm.x;

  const rawMinY = rawWorldMm.y;
  const rawMaxY = rawWorldMm.y + spanY;
  const rawMidY = rawWorldMm.y + spanY / 2;

  const rawMinZ = rawWorldMm.z - spanZ / 2;
  const rawMaxZ = rawWorldMm.z + spanZ / 2;
  const rawMidZ = rawWorldMm.z;

  const guides: SnapGuide3D[] = [];

  if (!snapConfig.enabled) {
    const snappedX = Math.round((rawMinX + room.width / 2) / grid) * grid;
    const snappedY = Math.max(0, Math.round(rawMinY / grid) * grid);
    const snappedZ = Math.round((rawMinZ + room.depth / 2) / grid) * grid;
    return {
      offsetX: snappedX,
      elevationY: snappedY,
      offsetZ: snappedZ,
      worldXMm: -room.width / 2 + snappedX + spanX / 2,
      worldYMm: snappedY,
      worldZMm: -room.depth / 2 + snappedZ + spanZ / 2,
      guides,
    };
  }

  let bestXDelta = Number.POSITIVE_INFINITY;
  let bestXGuide: SnapGuide3D | null = null;

  let bestYDelta = Number.POSITIVE_INFINITY;
  let bestYGuide: SnapGuide3D | null = null;

  let bestZDelta = Number.POSITIVE_INFINITY;
  let bestZGuide: SnapGuide3D | null = null;

  const tryX = (
    targetVal: number,
    currentVal: number,
    label: string,
    refY: number,
    refZ1: number,
    refZ2: number,
  ) => {
    const delta = targetVal - currentVal;
    if (Math.abs(delta) <= tol && Math.abs(delta) < Math.abs(bestXDelta)) {
      bestXDelta = delta;
      bestXGuide = {
        id: `gx_${label}`,
        axis: 'x',
        fromMm: {x: targetVal, y: refY, z: Math.min(refZ1, refZ2) - 80},
        toMm: {x: targetVal, y: refY, z: Math.max(refZ1, refZ2) + 80},
        colorHex: '#EF4444',
        label,
      };
    }
  };

  const tryY = (
    targetVal: number,
    currentVal: number,
    label: string,
    refX1: number,
    refX2: number,
    refZ: number,
  ) => {
    const delta = targetVal - currentVal;
    if (Math.abs(delta) <= tol && Math.abs(delta) < Math.abs(bestYDelta)) {
      bestYDelta = delta;
      bestYGuide = {
        id: `gy_${label}`,
        axis: 'y',
        fromMm: {x: Math.min(refX1, refX2) - 60, y: targetVal, z: refZ},
        toMm: {x: Math.max(refX1, refX2) + 60, y: targetVal, z: refZ},
        colorHex: '#10B981',
        label,
      };
    }
  };

  const tryZ = (
    targetVal: number,
    currentVal: number,
    label: string,
    refX1: number,
    refX2: number,
    refY: number,
  ) => {
    const delta = targetVal - currentVal;
    if (Math.abs(delta) <= tol && Math.abs(delta) < Math.abs(bestZDelta)) {
      bestZDelta = delta;
      bestZGuide = {
        id: `gz_${label}`,
        axis: 'z',
        fromMm: {x: Math.min(refX1, refX2) - 80, y: refY, z: targetVal},
        toMm: {x: Math.max(refX1, refX2) + 80, y: refY, z: targetVal},
        colorHex: '#2563EB',
        label,
      };
    }
  };

  // 1. Room walls & floor anchors
  if (snapConfig.walls) {
    const halfW = room.width / 2;
    const halfD = room.depth / 2;
    tryX(-halfW, rawMinX, 'Sát tường trái', rawMidY, rawMinZ, rawMaxZ);
    tryX(halfW, rawMaxX, 'Sát tường phải', rawMidY, rawMinZ, rawMaxZ);
    tryY(0, rawMinY, 'Sát mặt sàn', rawMinX, rawMaxX, rawMaxZ);
    tryY(room.ceilingHeight, rawMaxY, 'Sát trần', rawMinX, rawMaxX, rawMaxZ);
    tryZ(-halfD, rawMinZ, 'Sát tường sau', rawMinX, rawMaxX, rawMidY);
  }

  // 2. Other modules (corners, edges, midpoints, centers)
  for (const other of otherModules) {
    if (other.id === activeMod.id) continue;
    const ob = getModuleWorldBounds(other, room);

    if (snapConfig.corners) {
      // X butt-joints & flush left/right
      tryX(ob.maxX, rawMinX, `Khít cạnh phải ${other.code}`, ob.midY, rawMinZ, ob.maxZ);
      tryX(ob.minX, rawMaxX, `Khít cạnh trái ${other.code}`, ob.midY, rawMinZ, ob.maxZ);
      tryX(ob.minX, rawMinX, `Thẳng mép trái ${other.code}`, ob.midY, rawMinZ, ob.maxZ);
      tryX(ob.maxX, rawMaxX, `Thẳng mép phải ${other.code}`, ob.midY, rawMinZ, ob.maxZ);

      // Y stacking & top/bottom alignment
      tryY(ob.maxY, rawMinY, `Chồng lên đỉnh ${other.code}`, rawMidX, ob.midX, Math.max(rawMaxZ, ob.maxZ));
      tryY(ob.minY, rawMaxY, `Áp dưới đáy ${other.code}`, rawMidX, ob.midX, Math.max(rawMaxZ, ob.maxZ));
      tryY(ob.maxY, rawMaxY, `Bằng đỉnh ${other.code}`, rawMidX, ob.midX, Math.max(rawMaxZ, ob.maxZ));
      tryY(ob.minY, rawMinY, `Bằng đáy ${other.code}`, rawMidX, ob.midX, Math.max(rawMaxZ, ob.maxZ));

      // Z front/back flush & butt
      tryZ(ob.maxZ, rawMaxZ, `Thẳng mặt trước ${other.code}`, rawMidX, ob.midX, ob.midY);
      tryZ(ob.minZ, rawMinZ, `Thẳng mặt sau ${other.code}`, rawMidX, ob.midX, ob.midY);
      tryZ(ob.maxZ, rawMinZ, `Áp trước mặt ${other.code}`, rawMidX, ob.midX, ob.midY);
    }

    if (snapConfig.centers || snapConfig.midpoints) {
      tryX(ob.midX, rawMidX, `Đồng tâm X với ${other.code}`, ob.midY, rawMinZ, ob.maxZ);
      tryY(ob.midY, rawMidY, `Đồng tâm Y với ${other.code}`, rawMidX, ob.midX, Math.max(rawMaxZ, ob.maxZ));
      tryZ(ob.midZ, rawMidZ, `Đồng tâm Z với ${other.code}`, rawMidX, ob.midX, ob.midY);
    }
  }

  let finalWorldX = rawWorldMm.x;
  let finalWorldY = rawWorldMm.y;
  let finalWorldZ = rawWorldMm.z;

  if (Number.isFinite(bestXDelta) && bestXGuide) {
    finalWorldX = rawWorldMm.x + bestXDelta;
    guides.push(bestXGuide);
  } else {
    const offX = Math.round((rawMinX + room.width / 2) / grid) * grid;
    finalWorldX = -room.width / 2 + offX + spanX / 2;
  }

  if (Number.isFinite(bestYDelta) && bestYGuide) {
    finalWorldY = Math.max(0, rawWorldMm.y + bestYDelta);
    guides.push(bestYGuide);
  } else {
    finalWorldY = Math.max(0, Math.round(rawMinY / grid) * grid);
  }

  if (Number.isFinite(bestZDelta) && bestZGuide) {
    finalWorldZ = rawWorldMm.z + bestZDelta;
    guides.push(bestZGuide);
  } else {
    const offZ = Math.round((rawMinZ + room.depth / 2) / grid) * grid;
    finalWorldZ = -room.depth / 2 + offZ + spanZ / 2;
  }

  const clampX = (v: number) => Math.max(-300, Math.min(room.width + 300, Math.round(v)));
  const clampY = (v: number) =>
    Math.max(0, Math.min(room.ceilingHeight - 100, Math.round(v)));
  const clampZ = (v: number) => Math.max(-200, Math.min(room.depth + 300, Math.round(v)));

  const offsetX = clampX(finalWorldX + room.width / 2 - spanX / 2);
  const elevationY = clampY(finalWorldY);
  const offsetZ = clampZ(finalWorldZ + room.depth / 2 - spanZ / 2);

  return {
    offsetX,
    elevationY,
    offsetZ,
    worldXMm: -room.width / 2 + offsetX + spanX / 2,
    worldYMm: elevationY,
    worldZMm: -room.depth / 2 + offsetZ + spanZ / 2,
    guides,
  };
}

/**
 * Computes the destination coordinates when snapping Source Point -> Target Point (2-click P2P Snap).
 */
export function computePointToPointMove(
  activeMod: CabinetModule,
  sourcePt: SnapPoint3D,
  targetPt: SnapPoint3D,
  axisLock: SnapAxisLock,
  room: RoomConfig,
): {
  offsetX: number;
  elevationY: number;
  offsetZ: number;
  delta: {x: number; y: number; z: number};
} {
  const dx =
    axisLock === 'xyz' || axisLock === 'xz' || axisLock === 'x'
      ? targetPt.worldMm.x - sourcePt.worldMm.x
      : 0;
  const dy =
    axisLock === 'xyz' || axisLock === 'y'
      ? targetPt.worldMm.y - sourcePt.worldMm.y
      : 0;
  const dz =
    axisLock === 'xyz' || axisLock === 'xz' || axisLock === 'z'
      ? targetPt.worldMm.z - sourcePt.worldMm.z
      : 0;

  const nextOffsetX = Math.max(
    -300,
    Math.min(room.width + 300, Math.round(activeMod.offsetX + dx)),
  );
  const nextElevationY = Math.max(
    0,
    Math.min(room.ceilingHeight - 100, Math.round(activeMod.elevationY + dy)),
  );
  const nextOffsetZ = Math.max(
    -200,
    Math.min(room.depth + 300, Math.round(activeMod.offsetZ + dz)),
  );

  return {
    offsetX: nextOffsetX,
    elevationY: nextElevationY,
    offsetZ: nextOffsetZ,
    delta: {
      x: Math.round(dx),
      y: Math.round(dy),
      z: Math.round(dz),
    },
  };
}

/**
 * Executes a 1-click CAD Align command on activeMod relative to a reference module (or room walls).
 */
export function computeAlignAction(
  activeMod: CabinetModule,
  referenceMod: CabinetModule | null,
  action: AlignActionId,
  gapMm: number,
  room: RoomConfig,
): {offsetX: number; elevationY: number; offsetZ: number} {
  const a = getModuleWorldBounds(activeMod, room);
  const halfW = room.width / 2;
  const halfD = room.depth / 2;

  let nextOffsetX = activeMod.offsetX;
  let nextElevationY = activeMod.elevationY;
  let nextOffsetZ = activeMod.offsetZ;

  // Room-only actions (always available even with 1 module)
  if (action === 'drop_floor') {
    nextElevationY = Math.max(0, Math.round(gapMm));
    return {offsetX: nextOffsetX, elevationY: nextElevationY, offsetZ: nextOffsetZ};
  }
  if (action === 'flush_rear_wall') {
    nextOffsetZ = Math.round(gapMm);
    return {offsetX: nextOffsetX, elevationY: nextElevationY, offsetZ: nextOffsetZ};
  }
  if (action === 'flush_left_wall') {
    nextOffsetX = Math.round(gapMm);
    return {offsetX: nextOffsetX, elevationY: nextElevationY, offsetZ: nextOffsetZ};
  }
  if (action === 'flush_right_wall') {
    nextOffsetX = Math.round(room.width - a.spanX - gapMm);
    return {offsetX: nextOffsetX, elevationY: nextElevationY, offsetZ: nextOffsetZ};
  }

  // Reference-module actions
  if (!referenceMod || referenceMod.id === activeMod.id) {
    return {offsetX: nextOffsetX, elevationY: nextElevationY, offsetZ: nextOffsetZ};
  }

  const r = getModuleWorldBounds(referenceMod, room);

  switch (action) {
    case 'butt_left':
      // Place active module immediately to the LEFT of reference module
      nextOffsetX = Math.round(r.minX - a.spanX - gapMm + halfW);
      break;
    case 'butt_right':
      // Place active module immediately to the RIGHT of reference module
      nextOffsetX = Math.round(r.maxX + gapMm + halfW);
      break;
    case 'align_left':
      nextOffsetX = Math.round(r.minX + gapMm + halfW);
      break;
    case 'align_center_x':
      nextOffsetX = Math.round(r.midX - a.spanX / 2 + gapMm + halfW);
      break;
    case 'align_right':
      nextOffsetX = Math.round(r.maxX - a.spanX - gapMm + halfW);
      break;
    case 'stack_top':
      nextElevationY = Math.max(0, Math.round(r.maxY + gapMm));
      break;
    case 'align_top':
      nextElevationY = Math.max(0, Math.round(r.maxY - a.spanY + gapMm));
      break;
    case 'align_center_y':
      nextElevationY = Math.max(0, Math.round(r.midY - a.spanY / 2 + gapMm));
      break;
    case 'align_bottom':
      nextElevationY = Math.max(0, Math.round(r.minY + gapMm));
      break;
    case 'align_front':
      nextOffsetZ = Math.round(r.maxZ - a.spanZ + gapMm + halfD);
      break;
    case 'align_back':
      nextOffsetZ = Math.round(r.minZ + gapMm + halfD);
      break;
  }

  return {
    offsetX: Math.max(-300, Math.min(room.width + 300, nextOffsetX)),
    elevationY: Math.max(0, Math.min(room.ceilingHeight - 100, nextElevationY)),
    offsetZ: Math.max(-200, Math.min(room.depth + 300, nextOffsetZ)),
  };
}

/**
 * Distributes modules on the same elevation band evenly across the room width (keeping left/right edge margins).
 */
export function distributeModulesHorizontally(
  modules: CabinetModule[],
  activeModule: CabinetModule,
  room: RoomConfig,
): CabinetModule[] {
  const isWall = activeModule.elevationY >= 800;
  const band = modules
    .filter((m) => (isWall ? m.elevationY >= 800 : m.elevationY < 800))
    .sort((a, b) => a.offsetX - b.offsetX);

  if (band.length < 3) return modules;

  const first = band[0];
  const last = band[band.length - 1];
  const firstSpan = getModuleSpans(first).spanX;
  const lastSpan = getModuleSpans(last).spanX;
  const innerSpanTotal = band
    .slice(1, -1)
    .reduce((sum, m) => sum + getModuleSpans(m).spanX, 0);

  const availableSpace = last.offsetX - (first.offsetX + firstSpan) - innerSpanTotal;
  const gap = availableSpace / (band.length - 1);

  const nextOffsets = new Map<string, number>();
  let cursor = first.offsetX + firstSpan + gap;
  for (let i = 1; i < band.length - 1; i++) {
    const m = band[i];
    nextOffsets.set(m.id, Math.max(0, Math.min(room.width - lastSpan, Math.round(cursor))));
    cursor += getModuleSpans(m).spanX + gap;
  }

  return modules.map((m) =>
    nextOffsets.has(m.id) ? {...m, offsetX: nextOffsets.get(m.id)!} : m,
  );
}
