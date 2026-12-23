import {
  CabinetModule,
  CustomConnectorDef,
  JoineryConnectorType,
  JoineryRules,
  MachiningOp,
  ManualJoineryOp,
  Panel,
  TargetedPanelJoint,
  Vec3,
} from '../types/cabinet';
import {detectJoinablePairs, projectToPanelUV} from './notches';
import {
  DEFAULT_BASE_FRAME,
  resolveBackPlane,
  resolveCarcassEnvelope,
  rotateVectorY,
  transformLocalToRoomWorld,
} from './parametric';

const CAM_HOUSING_DIA = 15;
const CAM_HOUSING_DEPTH = 13.5;
const CAM_SETBACK = 34;
const RAFIX_DIA = 20;
const RAFIX_DEPTH = 14.2;
const RAFIX_SETBACK = 9.5;
const CABINEO_DIA = 15;
const CABINEO_DEPTH = 12.2;
const CONFIRMAT_DIA = 7;
const DOWEL_DIA = 8;
const DOWEL_DEPTH = 12;
const SYSTEM_32_OFFSET = 32;
const HINGE_CUP_DIA = 35;
const HINGE_CUP_DEPTH = 12.5;
const HINGE_CUP_EDGE_DIST = 22.5;
const HINGE_END_OFFSET = 100;
const GROOVE_DEPTH = 8;

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function localPanelToModulePos(
  panel: Panel,
  localU: number,
  localV: number,
  faceOffset: number,
  customNormal?: Vec3,
): Vec3 {
  const {origin, uAxis, vAxis, nAxis} = panel.axisMap;
  const n = customNormal ?? nAxis;
  const du = localU - panel.cutLength / 2;
  const dv = localV - panel.cutWidth / 2;
  return {
    x: origin.x + uAxis.x * du + vAxis.x * dv + n.x * faceOffset,
    y: origin.y + uAxis.y * du + vAxis.y * dv + n.y * faceOffset,
    z: origin.z + uAxis.z * du + vAxis.z * dv + n.z * faceOffset,
  };
}

function getHingePositions(
  doorSpan: number,
  preferredEndOffset = HINGE_END_OFFSET,
): number[] {
  const safePref = Math.max(55, Math.min(220, preferredEndOffset));
  const endOffset = Math.min(safePref, Math.max(55, doorSpan * 0.18));
  if (doorSpan <= 950) return [endOffset, doorSpan - endOffset];
  if (doorSpan <= 1550) return [endOffset, doorSpan / 2, doorSpan - endOffset];
  if (doorSpan <= 2050) {
    const span = doorSpan - 2 * endOffset;
    return [
      endOffset,
      endOffset + span / 3,
      endOffset + (2 * span) / 3,
      doorSpan - endOffset,
    ];
  }
  const span = doorSpan - 2 * endOffset;
  return [
    endOffset,
    endOffset + span / 4,
    endOffset + span / 2,
    endOffset + (3 * span) / 4,
    doorSpan - endOffset,
  ];
}

export interface ResolvedHingePoint {
  u: number;
  nominalU: number;
  shifted: boolean;
  shiftDeltaMm: number;
  avoidedShelfCode?: string;
  avoidedShelfName?: string;
  collidingUnresolved?: boolean;
}

export interface DoorHingeAvoidanceReport {
  doorPanelId: string;
  doorCode: string;
  doorName: string;
  hinges: ResolvedHingePoint[];
  shiftedCount: number;
  collisionCount: number;
}

interface HorizontalObstacleInterval {
  loU: number;
  hiU: number;
  shelfCode: string;
  shelfName: string;
}

/**
 * Finds all horizontal panels (shelves, loft shelves, horizontal dividers/stretchers)
 * that lie inside the door's bay and within the front hinge-arm depth zone.
 */
function findDoorShelfObstacleIntervals(
  door: Panel,
  targetSide: Panel | undefined,
  modPanels: Panel[],
  clearanceMm: number,
): HorizontalObstacleInterval[] {
  const doorMinX = door.localPosition.x - door.size3D.x / 2;
  const doorMaxX = door.localPosition.x + door.size3D.x / 2;
  const doorBottomY = door.localPosition.y - door.cutLength / 2;
  const doorTopY = door.localPosition.y + door.cutLength / 2;
  const doorBackZ = door.localPosition.z - door.size3D.z / 2;

  const isLeft = door.role === 'door_left';
  const hingeWallX = targetSide
    ? targetSide.localPosition.x
    : isLeft
      ? doorMinX
      : doorMaxX;
  const hingeWallHalfT = targetSide ? targetSide.size3D.x / 2 : 9;

  // Hinge arm projects ~75-95mm inward from front face of carcass and ~65mm from hinge side wall
  const frontZoneMinZ = doorBackZ - 115;

  const raw: HorizontalObstacleInterval[] = [];

  for (const p of modPanels) {
    if (p.id === door.id) continue;
    // Skip doors, drawer fronts, vertical walls, back panels, plinths
    if (
      p.role === 'door_left' ||
      p.role === 'door_right' ||
      p.role === 'door_flip_up' ||
      p.role === 'drawer_front' ||
      p.role === 'drawer_side' ||
      p.role === 'drawer_back' ||
      p.role === 'side_left' ||
      p.role === 'side_right' ||
      p.role === 'divider' ||
      p.role === 'back' ||
      p.role === 'plinth' ||
      p.role === 'corner_filler' ||
      p.role === 'door_stopper'
    ) {
      continue;
    }

    const isHorizontalPanel =
      (p.size3D.y <= p.thickness + 4 &&
        p.size3D.x > p.size3D.y &&
        p.size3D.z > p.size3D.y) ||
      p.role === 'shelf' ||
      p.role === 'slanted_shelf' ||
      p.role === 'stretcher' ||
      p.role === 'drawer_bottom' ||
      p.role === 'top' ||
      p.role === 'bottom';
    if (!isHorizontalPanel) continue;

    // Ignore outer carcass top & bottom that sit at the extreme outer ends of the door
    // (only panels genuinely INSIDE the door's vertical span can collide with hinges)
    const obsMinY = p.localPosition.y - p.size3D.y / 2;
    const obsMaxY = p.localPosition.y + p.size3D.y / 2;
    if (obsMaxY <= doorBottomY + 28 || obsMinY >= doorTopY - 28) {
      continue;
    }

    // Must reach into front hinge zone along Z
    const obsMaxZ = p.localPosition.z + p.size3D.z / 2;
    if (obsMaxZ < frontZoneMinZ) continue;

    // Must overlap the door's horizontal bay AND lie near the hinge side wall
    const obsMinX = p.localPosition.x - p.size3D.x / 2;
    const obsMaxX = p.localPosition.x + p.size3D.x / 2;
    const overlapX = Math.min(doorMaxX, obsMaxX) - Math.max(doorMinX, obsMinX);
    if (overlapX < 25) continue;

    // Check distance from obstacle X-span to hinge wall inner face
    const distToHingeWall = isLeft
      ? obsMinX - (hingeWallX + hingeWallHalfT)
      : hingeWallX - hingeWallHalfT - obsMaxX;
    // If shelf starts > 90mm away from the hinge wall, hinge arm won't hit it
    if (distToHingeWall > 90) continue;

    const loU = Math.max(0, obsMinY - clearanceMm - doorBottomY);
    const hiU = Math.min(door.cutLength, obsMaxY + clearanceMm - doorBottomY);
    if (hiU > loU) {
      raw.push({
        loU,
        hiU,
        shelfCode: p.code,
        shelfName: p.name,
      });
    }
  }

  if (raw.length <= 1) return raw;

  // Sort & merge overlapping intervals so shifting never lands inside a neighbor shelf
  raw.sort((a, b) => a.loU - b.loU);
  const merged: HorizontalObstacleInterval[] = [raw[0]];
  for (let i = 1; i < raw.length; i++) {
    const cur = raw[i];
    const last = merged[merged.length - 1];
    if (cur.loU <= last.hiU + 1) {
      last.hiU = Math.max(last.hiU, cur.hiU);
      if (!last.shelfCode.includes(cur.shelfCode)) {
        last.shelfCode = `${last.shelfCode}/${cur.shelfCode}`;
      }
    } else {
      merged.push({...cur});
    }
  }
  return merged;
}

/**
 * Resolves door hinge positions along door height U so hinges automatically
 * dodge horizontal shelves/dividers while preserving edge & inter-hinge margins.
 */
function resolveShelfAvoidingHingePositions(
  door: Panel,
  targetSide: Panel | undefined,
  modPanels: Panel[],
  rules: JoineryRules,
): ResolvedHingePoint[] {
  const autoAvoid = rules.hingeAutoAvoidShelves !== false;
  const clearance = Math.max(20, Math.min(80, rules.hingeShelfClearanceMm ?? 38));
  const endOffset = Math.max(55, Math.min(220, rules.hingeEndOffsetMm ?? HINGE_END_OFFSET));
  const preferDir = rules.hingeAvoidDirection ?? 'auto';

  const nominalUs = getHingePositions(door.cutLength, endOffset);
  const obstacles = findDoorShelfObstacleIntervals(
    door,
    targetSide,
    modPanels,
    clearance,
  );

  if (obstacles.length === 0) {
    return nominalUs.map((u) => ({
      u: round1(u),
      nominalU: round1(u),
      shifted: false,
      shiftDeltaMm: 0,
    }));
  }

  const findBlocking = (u: number): HorizontalObstacleInterval | undefined =>
    obstacles.find((iv) => u > iv.loU + 0.5 && u < iv.hiU - 0.5);

  if (!autoAvoid) {
    return nominalUs.map((u) => {
      const hit = findBlocking(u);
      return {
        u: round1(u),
        nominalU: round1(u),
        shifted: false,
        shiftDeltaMm: 0,
        avoidedShelfCode: hit?.shelfCode,
        avoidedShelfName: hit?.shelfName,
        collidingUnresolved: Boolean(hit),
      };
    });
  }

  const minEdgeU = Math.min(52, Math.max(40, door.cutLength * 0.1));
  const maxEdgeU = door.cutLength - minEdgeU;
  const minHingeSpacing = 82;
  const doorMid = door.cutLength / 2;

  const placed: ResolvedHingePoint[] = [];

  for (let i = 0; i < nominalUs.length; i++) {
    const u0 = nominalUs[i];
    const hit = findBlocking(u0);

    // Lower bound respects previous placed hinge; upper bound leaves room for remaining hinges
    const prevU = i > 0 ? placed[i - 1].u + minHingeSpacing : minEdgeU;
    const remCount = nominalUs.length - 1 - i;
    const hardMin = Math.max(minEdgeU, prevU);
    const hardMax = Math.max(hardMin, maxEdgeU - remCount * minHingeSpacing);

    if (!hit) {
      const clamped = Math.max(hardMin, Math.min(hardMax, u0));
      const shifted = Math.abs(clamped - u0) > 0.8;
      placed.push({
        u: round1(clamped),
        nominalU: round1(u0),
        shifted,
        shiftDeltaMm: round1(clamped - u0),
      });
      continue;
    }

    // Candidate below the obstacle interval (walk down if another interval touches)
    let candDown: number | null = hit.loU - 1;
    while (candDown !== null) {
      if (candDown < hardMin) {
        candDown = null;
        break;
      }
      const blk = findBlocking(candDown);
      if (!blk) break;
      candDown = blk.loU - 1;
    }

    // Candidate above the obstacle interval (walk up if another interval touches)
    let candUp: number | null = hit.hiU + 1;
    while (candUp !== null) {
      if (candUp > hardMax) {
        candUp = null;
        break;
      }
      const blk = findBlocking(candUp);
      if (!blk) break;
      candUp = blk.hiU + 1;
    }

    let chosen: number | null = null;
    if (candDown !== null && candUp !== null) {
      if (preferDir === 'up') {
        chosen = candUp;
      } else if (preferDir === 'down') {
        chosen = candDown;
      } else {
        const distDown = Math.abs(u0 - candDown);
        const distUp = Math.abs(candUp - u0);
        if (Math.abs(distDown - distUp) <= 4) {
          // Tie-breaker: prefer moving toward door center rather than extreme outer edge
          chosen =
            Math.abs(candUp - doorMid) <= Math.abs(candDown - doorMid)
              ? candUp
              : candDown;
        } else {
          chosen = distDown < distUp ? candDown : candUp;
        }
      }
    } else if (candUp !== null) {
      chosen = candUp;
    } else if (candDown !== null) {
      chosen = candDown;
    }

    if (chosen !== null) {
      placed.push({
        u: round1(chosen),
        nominalU: round1(u0),
        shifted: Math.abs(chosen - u0) > 0.8,
        shiftDeltaMm: round1(chosen - u0),
        avoidedShelfCode: hit.shelfCode,
        avoidedShelfName: hit.shelfName,
      });
    } else {
      // Fallback: no room to shift without violating door bounds
      const clamped = Math.max(hardMin, Math.min(hardMax, u0));
      placed.push({
        u: round1(clamped),
        nominalU: round1(u0),
        shifted: false,
        shiftDeltaMm: 0,
        avoidedShelfCode: hit.shelfCode,
        avoidedShelfName: hit.shelfName,
        collidingUnresolved: true,
      });
    }
  }

  return placed;
}

/**
 * Inspects all hinged doors in a set of panels and summarizes how many hinges
 * automatically shifted to avoid horizontal shelves (or collide if disabled).
 */
export function analyzeDoorHingeShelfAvoidance(
  panels: Panel[],
  rules: JoineryRules,
): DoorHingeAvoidanceReport[] {
  const byModule = new Map<string, Panel[]>();
  for (const p of panels) {
    const arr = byModule.get(p.moduleId);
    if (arr) arr.push(p);
    else byModule.set(p.moduleId, [p]);
  }

  const reports: DoorHingeAvoidanceReport[] = [];
  for (const modPanels of byModule.values()) {
    const byLocal = new Map(modPanels.map((p) => [p.localId, p]));
    const doors = modPanels.filter(
      (p) => p.role === 'door_left' || p.role === 'door_right',
    );
    for (const door of doors) {
      const isLeft = door.role === 'door_left';
      const targetSideId = isLeft
        ? door.leftBoundaryLocalId ?? 'side_left'
        : door.rightBoundaryLocalId ?? 'side_right';
      const targetSide = byLocal.get(targetSideId);
      const hinges = resolveShelfAvoidingHingePositions(
        door,
        targetSide,
        modPanels,
        rules,
      );
      reports.push({
        doorPanelId: door.id,
        doorCode: door.code,
        doorName: door.name,
        hinges,
        shiftedCount: hinges.filter((h) => h.shifted).length,
        collisionCount: hinges.filter((h) => h.collidingUnresolved).length,
      });
    }
  }
  return reports;
}

function computeConnectorPositions(
  depthSpan: number,
  edgeSetback: number,
  maxSpacing: number,
): number[] {
  if (depthSpan < 110) return [depthSpan / 2];
  const backOffset = Math.min(Math.max(edgeSetback, 32), depthSpan * 0.25);
  const frontOffset = Math.min(Math.max(edgeSetback, 32), depthSpan * 0.25);
  const innerSpan = depthSpan - backOffset - frontOffset;
  if (innerSpan <= 40) return [depthSpan / 2];

  const segments = Math.max(1, Math.ceil(innerSpan / Math.max(120, maxSpacing)));
  const positions: number[] = [];
  for (let i = 0; i <= segments; i++) {
    positions.push(round1(backOffset + (innerSpan / segments) * i));
  }
  return positions;
}

/**
 * Generates all CNC machining operations across all modules in the system
 * following ABF / OneClick configurable joinery rules — fully supporting
 * multi-column MelaminaPRO vertical dividers, slanted shelves, and flip-up doors.
 */
export function generateSystemJoineryOps(
  modules: CabinetModule[],
  panels: Panel[],
  rules: JoineryRules,
): MachiningOp[] {
  const ops: MachiningOp[] = [];
  let seq = 1;
  const customConnectorMap = new Map<string, CustomConnectorDef>(
    (rules.customConnectors ?? []).map((c) => [c.id, c]),
  );

  for (const mod of modules) {
    const config = mod.config;
    const modPanels = panels.filter((p) => p.moduleId === mod.id);
    if (modPanels.length === 0) continue;

    const panelByLocalId = new Map(modPanels.map((p) => [p.localId, p]));
    const sideLeft = panelByLocalId.get('side_left');
    const sideRight = panelByLocalId.get('side_right');
    const bottomPanel = panelByLocalId.get('bottom');
    const topPanel = panelByLocalId.get('top');
    const T = config.boardThickness;
    const grooveDepth = config.grooveDepth ?? GROOVE_DEPTH;
    const grooveWidth = config.backThickness + 0.5;

    const pushOp = (
      panel: Panel,
      opData: Omit<
        MachiningOp,
        | 'id'
        | 'panelId'
        | 'moduleId'
        | 'panelCode'
        | 'localPos'
        | 'localNormal'
        | 'worldPos'
        | 'worldNormal'
      >,
      localPos: Vec3,
      localNormal: Vec3,
    ) => {
      const worldPos = transformLocalToRoomWorld(
        localPos,
        panel.moduleOriginWorld,
        panel.moduleRotationYRad,
      );
      const worldNormal = rotateVectorY(localNormal, panel.moduleRotationYRad);
      ops.push({
        ...opData,
        id: `op_${seq++}`,
        panelId: panel.id,
        moduleId: mod.id,
        panelCode: panel.code,
        localPos,
        localNormal,
        worldPos,
        worldNormal,
      });
    };

    // Helper: orient normal of a vertical wall panel (side_left, side_right, or divider) toward a target X
    const wallNormalToward = (wall: Panel, targetX: number): Vec3 => {
      const dir = targetX >= wall.localPosition.x ? 1 : -1;
      return {x: dir, y: 0, z: 0};
    };

    // -------------------------------------------------------------------------
    // 1. Horizontal Carcass & Column Shelf Connectors
    // -------------------------------------------------------------------------
    const horizontalPanels = modPanels.filter(
      (p) =>
        p.role === 'bottom' ||
        p.role === 'top' ||
        p.role === 'stretcher' ||
        p.role === 'shelf' ||
        p.role === 'slanted_shelf',
    );

    for (const hp of horizontalPanels) {
      const leftWall =
        (hp.leftBoundaryLocalId
          ? panelByLocalId.get(hp.leftBoundaryLocalId)
          : sideLeft) ?? sideLeft;
      const rightWall =
        (hp.rightBoundaryLocalId
          ? panelByLocalId.get(hp.rightBoundaryLocalId)
          : sideRight) ?? sideRight;

      const isStructuralShelf =
        hp.localId.includes('divider_drawer_zone') ||
        hp.localId.includes('loft_shelf') ||
        hp.localId.includes('niche_');

      const isAdjustableShelf =
        (hp.role === 'shelf' || hp.role === 'slanted_shelf') &&
        !isStructuralShelf &&
        rules.shelfConnector === 'shelf_pin';

      const connector: JoineryConnectorType | 'shelf_pin' =
        (hp.role === 'shelf' || hp.role === 'slanted_shelf') && !isStructuralShelf
          ? rules.shelfConnector
          : rules.carcassConnector;

      const vPositions = computeConnectorPositions(
        hp.cutWidth,
        rules.edgeSetback,
        rules.maxSpacing,
      );

      if (isAdjustableShelf) {
        const pinVs =
          vPositions.length >= 2
            ? [vPositions[0], vPositions[vPositions.length - 1]]
            : vPositions;
        const halfLevels = Math.floor(rules.shelfPinLevels / 2);

        for (const sidePanel of [leftWall, rightWall]) {
          if (!sidePanel) continue;
          const nVec = wallNormalToward(sidePanel, hp.localPosition.x);
          const baseSideU =
            hp.localPosition.y -
            T / 2 -
            (sidePanel.localPosition.y - sidePanel.cutLength / 2);

          for (const vPos of pinVs) {
            const modZ = hp.localPosition.z + (vPos - hp.cutWidth / 2);
            const sideV =
              modZ - (sidePanel.localPosition.z - sidePanel.cutWidth / 2);

            for (let lvl = -halfLevels; lvl <= halfLevels; lvl++) {
              const sideU = round1(baseSideU + lvl * SYSTEM_32_OFFSET);
              if (
                sideU >= 16 &&
                sideU <= sidePanel.cutLength - 16 &&
                sideV >= 16 &&
                sideV <= sidePanel.cutWidth - 16
              ) {
                const lPos = localPanelToModulePos(
                  sidePanel,
                  sideU,
                  sideV,
                  T / 2 + 0.3,
                  nVec,
                );
                pushOp(
                  sidePanel,
                  {
                    kind: 'shelf_pin',
                    label: 'Chốt đỡ đợt Ø5',
                    face: 'front',
                    x: sideU,
                    y: round1(sideV),
                    diameter: 5,
                    depth: 9,
                  },
                  lPos,
                  nVec,
                );
              }
            }
          }
        }
        continue;
      }

      const faceSign = rules.flipCamFace ? -1 : 1;
      const hpNormal: Vec3 = {
        x: hp.axisMap.nAxis.x * faceSign,
        y: hp.axisMap.nAxis.y * faceSign,
        z: hp.axisMap.nAxis.z * faceSign,
      };

      const ends = [
        {isLeft: true, sidePanel: leftWall},
        {isLeft: false, sidePanel: rightWall},
      ];

      for (const {isLeft, sidePanel} of ends) {
        if (!sidePanel) continue;
        const nVec = wallNormalToward(sidePanel, hp.localPosition.x);

        for (const vPos of vPositions) {
          const dowelDir = vPos < hp.cutWidth / 2 ? 1 : -1;

          const sideLocalU = sidePanel
            ? hp.localPosition.y -
              (sidePanel.localPosition.y - sidePanel.cutLength / 2)
            : 0;
          const modZ = hp.localPosition.z + (vPos - hp.cutWidth / 2);
          const sideLocalV = sidePanel
            ? modZ - (sidePanel.localPosition.z - sidePanel.cutWidth / 2)
            : 0;
          const sideValid =
            sidePanel !== undefined &&
            sideLocalU >= 6 &&
            sideLocalU <= sidePanel.cutLength - 6 &&
            sideLocalV >= 6 &&
            sideLocalV <= sidePanel.cutWidth - 6;

          if (connector === 'cam_dowel') {
            const uCam = isLeft ? CAM_SETBACK : hp.cutLength - CAM_SETBACK;
            pushOp(
              hp,
              {
                kind: 'cam_housing',
                label: 'Lỗ cam Ø15',
                face: 'front',
                x: round1(uCam),
                y: round1(vPos),
                diameter: CAM_HOUSING_DIA,
                depth: CAM_HOUSING_DEPTH,
              },
              localPanelToModulePos(hp, uCam, vPos, T / 2 + 0.3, hpNormal),
              hpNormal,
            );

            if (sideValid && sidePanel) {
              pushOp(
                sidePanel,
                {
                  kind: 'cam_bolt',
                  label: 'Lỗ ty cam Ø8',
                  face: 'front',
                  x: round1(sideLocalU),
                  y: round1(sideLocalV),
                  diameter: DOWEL_DIA,
                  depth: DOWEL_DEPTH,
                },
                localPanelToModulePos(
                  sidePanel,
                  sideLocalU,
                  sideLocalV,
                  T / 2 + 0.3,
                  nVec,
                ),
                nVec,
              );

              const sideDowelV = sideLocalV + dowelDir * SYSTEM_32_OFFSET;
              if (
                hp.cutWidth >= 90 &&
                sideDowelV >= 14 &&
                sideDowelV <= sidePanel.cutWidth - 14
              ) {
                pushOp(
                  sidePanel,
                  {
                    kind: 'dowel',
                    label: 'Chốt gỗ Ø8',
                    face: 'front',
                    x: round1(sideLocalU),
                    y: round1(sideDowelV),
                    diameter: DOWEL_DIA,
                    depth: DOWEL_DEPTH,
                  },
                  localPanelToModulePos(
                    sidePanel,
                    sideLocalU,
                    sideDowelV,
                    T / 2 + 0.3,
                    nVec,
                  ),
                  nVec,
                );
              }
            }
          } else if (connector === 'rafix') {
            const uRafix = isLeft ? RAFIX_SETBACK : hp.cutLength - RAFIX_SETBACK;
            pushOp(
              hp,
              {
                kind: 'rafix_housing',
                label: 'Cam Rafix Ø20',
                face: 'front',
                x: round1(uRafix),
                y: round1(vPos),
                diameter: RAFIX_DIA,
                depth: RAFIX_DEPTH,
              },
              localPanelToModulePos(hp, uRafix, vPos, T / 2 + 0.3, hpNormal),
              hpNormal,
            );

            if (sideValid && sidePanel) {
              pushOp(
                sidePanel,
                {
                  kind: 'cam_bolt',
                  label: 'Ty Rafix Ø5',
                  face: 'front',
                  x: round1(sideLocalU),
                  y: round1(sideLocalV),
                  diameter: 5,
                  depth: 11,
                },
                localPanelToModulePos(
                  sidePanel,
                  sideLocalU,
                  sideLocalV,
                  T / 2 + 0.3,
                  nVec,
                ),
                nVec,
              );
            }
          } else if (connector === 'cabineo') {
            for (const offset of [11.5, 21.5, 31.5]) {
              const uCab = isLeft ? offset : hp.cutLength - offset;
              pushOp(
                hp,
                {
                  kind: 'cabineo_slot',
                  label: 'Khớp Cabineo Ø15',
                  face: 'front',
                  x: round1(uCab),
                  y: round1(vPos),
                  diameter: CABINEO_DIA,
                  depth: CABINEO_DEPTH,
                },
                localPanelToModulePos(hp, uCab, vPos, T / 2 + 0.3, hpNormal),
                hpNormal,
              );
            }
            if (sideValid && sidePanel) {
              pushOp(
                sidePanel,
                {
                  kind: 'cam_bolt',
                  label: 'Lỗ vít Cabineo Ø5',
                  face: 'front',
                  x: round1(sideLocalU),
                  y: round1(sideLocalV),
                  diameter: 5,
                  depth: 11,
                },
                localPanelToModulePos(
                  sidePanel,
                  sideLocalU,
                  sideLocalV,
                  T / 2 + 0.3,
                  nVec,
                ),
                nVec,
              );
            }
          } else if (connector === 'confirmat') {
            if (sideValid && sidePanel) {
              pushOp(
                sidePanel,
                {
                  kind: 'confirmat_hole',
                  label: 'Vít Confirmat Ø7',
                  face: 'front',
                  x: round1(sideLocalU),
                  y: round1(sideLocalV),
                  diameter: CONFIRMAT_DIA,
                  depth: T - 1.5,
                },
                localPanelToModulePos(
                  sidePanel,
                  sideLocalU,
                  sideLocalV,
                  T / 2 + 0.3,
                  nVec,
                ),
                nVec,
              );

              const sideDowelV = sideLocalV + dowelDir * SYSTEM_32_OFFSET;
              if (
                hp.cutWidth >= 90 &&
                sideDowelV >= 14 &&
                sideDowelV <= sidePanel.cutWidth - 14
              ) {
                pushOp(
                  sidePanel,
                  {
                    kind: 'dowel',
                    label: 'Chốt định vị Ø8',
                    face: 'front',
                    x: round1(sideLocalU),
                    y: round1(sideDowelV),
                    diameter: DOWEL_DIA,
                    depth: DOWEL_DEPTH,
                  },
                  localPanelToModulePos(
                    sidePanel,
                    sideLocalU,
                    sideDowelV,
                    T / 2 + 0.3,
                    nVec,
                  ),
                  nVec,
                );
              }
            }
          } else if (connector === 'double_dowel') {
            if (sideValid && sidePanel) {
              for (const dOff of [0, dowelDir * SYSTEM_32_OFFSET]) {
                const dv = sideLocalV + dOff;
                if (dv >= 14 && dv <= sidePanel.cutWidth - 14) {
                  pushOp(
                    sidePanel,
                    {
                      kind: 'dowel',
                      label: 'Chốt gỗ đôi Ø8',
                      face: 'front',
                      x: round1(sideLocalU),
                      y: round1(dv),
                      diameter: DOWEL_DIA,
                      depth: DOWEL_DEPTH,
                    },
                    localPanelToModulePos(
                      sidePanel,
                      sideLocalU,
                      dv,
                      T / 2 + 0.3,
                      nVec,
                    ),
                    nVec,
                  );
                }
              }
            }
          } else {
            const customDef = customConnectorMap.get(connector);
            if (customDef) {
              if (customDef.faceBoreEnabled) {
                const count = Math.max(1, Math.min(3, Math.round(customDef.faceBoreCount)));
                for (let b = 0; b < count; b++) {
                  const dist = customDef.faceBoreSetback + b * customDef.faceBorePitch;
                  const uHole = isLeft ? dist : hp.cutLength - dist;
                  if (uHole >= 5 && uHole <= hp.cutLength - 5) {
                    pushOp(
                      hp,
                      {
                        kind: 'custom_connector',
                        label: `${customDef.code}: ${customDef.label} Ø${customDef.faceBoreDia}`,
                        face: 'front',
                        x: round1(uHole),
                        y: round1(vPos),
                        diameter: customDef.faceBoreDia,
                        depth: Math.min(T - 1, customDef.faceBoreDepth),
                        customConnectorId: customDef.id,
                        customColorHex: customDef.colorHex,
                      },
                      localPanelToModulePos(hp, uHole, vPos, T / 2 + 0.3, hpNormal),
                      hpNormal,
                    );
                  }
                }
              }

              if (customDef.sideBoreEnabled && sideValid && sidePanel) {
                pushOp(
                  sidePanel,
                  {
                    kind: 'custom_connector',
                    label: `${customDef.code} (Hồi) Ø${customDef.sideBoreDia}`,
                    face: 'front',
                    x: round1(sideLocalU),
                    y: round1(sideLocalV),
                    diameter: customDef.sideBoreDia,
                    depth: Math.min(T - 1, customDef.sideBoreDepth),
                    customConnectorId: customDef.id,
                    customColorHex: customDef.colorHex,
                  },
                  localPanelToModulePos(
                    sidePanel,
                    sideLocalU,
                    sideLocalV,
                    T / 2 + 0.3,
                    nVec,
                  ),
                  nVec,
                );
              }

              if (customDef.dowelEnabled && sideValid && sidePanel) {
                const offsets = customDef.dowelSymmetric
                  ? [-customDef.dowelOffset, customDef.dowelOffset]
                  : [dowelDir * customDef.dowelOffset];
                for (const dOff of offsets) {
                  const sideDowelV = sideLocalV + dOff;
                  if (
                    hp.cutWidth >= 80 &&
                    sideDowelV >= 12 &&
                    sideDowelV <= sidePanel.cutWidth - 12
                  ) {
                    pushOp(
                      sidePanel,
                      {
                        kind: 'dowel',
                        label: `Chốt ${customDef.code} Ø${customDef.dowelDia}`,
                        face: 'front',
                        x: round1(sideLocalU),
                        y: round1(sideDowelV),
                        diameter: customDef.dowelDia,
                        depth: Math.min(T - 1, customDef.dowelDepth),
                        customColorHex: customDef.colorHex,
                      },
                      localPanelToModulePos(
                        sidePanel,
                        sideLocalU,
                        sideDowelV,
                        T / 2 + 0.3,
                        nVec,
                      ),
                      nVec,
                    );
                  }
                }
              }
            }
          }
        }
      }
    }

    // -------------------------------------------------------------------------
    // 1b. Vertical Divider Top & Bottom Connectors
    // -------------------------------------------------------------------------
    const dividers = modPanels.filter((p) => p.role === 'divider');
    for (const div of dividers) {
      const vPositions = computeConnectorPositions(
        div.cutWidth,
        rules.edgeSetback,
        rules.maxSpacing,
      );
      const targets = [
        {isBottom: true, target: bottomPanel},
        {isBottom: false, target: topPanel},
      ];

      for (const {isBottom, target} of targets) {
        if (!target) continue;
        for (const vPos of vPositions) {
          const customDivDef = customConnectorMap.get(rules.carcassConnector);
          if (customDivDef) {
            if (customDivDef.faceBoreEnabled) {
              const uHole = isBottom
                ? customDivDef.faceBoreSetback
                : div.cutLength - customDivDef.faceBoreSetback;
              pushOp(
                div,
                {
                  kind: 'custom_connector',
                  label: `${customDivDef.code} vách Ø${customDivDef.faceBoreDia}`,
                  face: 'front',
                  x: round1(uHole),
                  y: round1(vPos),
                  diameter: customDivDef.faceBoreDia,
                  depth: Math.min(T - 1, customDivDef.faceBoreDepth),
                  customConnectorId: customDivDef.id,
                  customColorHex: customDivDef.colorHex,
                },
                localPanelToModulePos(div, uHole, vPos, T / 2 + 0.3),
                {...div.axisMap.nAxis},
              );
            }
          } else if (rules.carcassConnector === 'cam_dowel') {
            const uCam = isBottom ? CAM_SETBACK : div.cutLength - CAM_SETBACK;
            pushOp(
              div,
              {
                kind: 'cam_housing',
                label: 'Lỗ cam vách Ø15',
                face: 'front',
                x: round1(uCam),
                y: round1(vPos),
                diameter: CAM_HOUSING_DIA,
                depth: CAM_HOUSING_DEPTH,
              },
              localPanelToModulePos(div, uCam, vPos, T / 2 + 0.3),
              {...div.axisMap.nAxis},
            );
          }

          if (target) {
            const targetU =
              div.localPosition.x -
              (target.localPosition.x - target.cutLength / 2);
            const modZ = div.localPosition.z + (vPos - div.cutWidth / 2);
            const targetV =
              modZ - (target.localPosition.z - target.cutWidth / 2);
            if (
              targetU >= 10 &&
              targetU <= target.cutLength - 10 &&
              targetV >= 10 &&
              targetV <= target.cutWidth - 10
            ) {
              const targetNormal: Vec3 = isBottom
                ? {x: 0, y: 1, z: 0}
                : {x: 0, y: -1, z: 0};
              pushOp(
                target,
                {
                  kind: customDivDef
                    ? 'custom_connector'
                    : rules.carcassConnector === 'confirmat'
                      ? 'confirmat_hole'
                      : 'cam_bolt',
                  label: customDivDef
                    ? `${customDivDef.code} vách đứng`
                    : 'Liên kết vách đứng',
                  face: 'front',
                  x: round1(targetU),
                  y: round1(targetV),
                  diameter: customDivDef
                    ? customDivDef.sideBoreDia
                    : rules.carcassConnector === 'confirmat'
                      ? CONFIRMAT_DIA
                      : DOWEL_DIA,
                  depth: customDivDef
                    ? Math.min(T - 1, customDivDef.sideBoreDepth)
                    : DOWEL_DEPTH,
                  customConnectorId: customDivDef?.id,
                  customColorHex: customDivDef?.colorHex,
                },
                localPanelToModulePos(
                  target,
                  targetU,
                  targetV,
                  T / 2 + 0.3,
                  targetNormal,
                ),
                targetNormal,
              );
            }
          }
        }
      }
    }

    // -------------------------------------------------------------------------
    // 2. Rãnh hậu & Chành hèm hậu (Back Panel Grooves & Rabbets per edge)
    // -------------------------------------------------------------------------
    const backPanel = panelByLocalId.get('back');
    const backPlane = resolveBackPlane(config, Boolean(backPanel));
    const backEdges = backPlane.edges;
    const rabbetDepth = Math.max(
      4,
      Math.min(Math.max(4, T - 3), config.rabbetDepth ?? 10),
    );
    const groovePanels = backPanel
      ? modPanels.filter(
          (p) =>
            p.localId === 'side_left' ||
            p.localId === 'side_right' ||
            p.localId === 'bottom' ||
            p.localId === 'top' ||
            p.localId === 'stretcher_back',
        )
      : [];

    if (backPanel) {
      const backXMin = backPanel.localPosition.x - backPanel.size3D.x / 2;
      const backXMax = backPanel.localPosition.x + backPanel.size3D.x / 2;
      const backYMin = backPanel.localPosition.y - backPanel.size3D.y / 2;
      const backYMax = backPanel.localPosition.y + backPanel.size3D.y / 2;
      const backFrontZ = backPanel.localPosition.z + backPanel.size3D.z / 2;

      for (const gp of groovePanels) {
        const edgeMode =
          gp.localId === 'side_left'
            ? backEdges.left
            : gp.localId === 'side_right'
              ? backEdges.right
              : gp.localId === 'bottom'
                ? backEdges.bottom
                : backEdges.top;

        // Overlay or Inset back edges require NO groove or rabbet milling on this panel
        if (edgeMode === 'overlay' || edgeMode === 'inset') continue;

        const isRabbet = edgeMode === 'rabbet';
        const cutDepth = isRabbet ? rabbetDepth : grooveDepth;
        const isSide = gp.role === 'side_left' || gp.role === 'side_right';

        // Project exact back panel span onto this panel's U axis (automatically handles top/bottom overlay & side-to-floor)
        const gpMinU = isSide
          ? gp.localPosition.y - gp.cutLength / 2
          : gp.localPosition.x - gp.cutLength / 2;
        const rawStartU = (isSide ? backYMin : backXMin) - gpMinU;
        const rawEndU = (isSide ? backYMax : backXMax) - gpMinU;
        const startU = Math.max(0, Math.min(gp.cutLength, rawStartU));
        const endU = Math.max(0, Math.min(gp.cutLength, rawEndU));
        if (endU - startU < 10) continue;

        // Align V coordinate directly to the back panel's Z position on gp
        const gpBackZ = gp.localPosition.z - gp.cutWidth / 2;
        const cutWidthV = isRabbet
          ? Math.max(grooveWidth, round1(backFrontZ + 0.5 - gpBackZ))
          : grooveWidth;
        const vGroove = isRabbet
          ? cutWidthV / 2
          : round1(backPanel.localPosition.z - gpBackZ);

        if (vGroove < 0 || vGroove > gp.cutWidth) continue;

        const grooveNormal: Vec3 =
          gp.localId === 'bottom' ? {x: 0, y: 1, z: 0} : {...gp.axisMap.nAxis};

        const midU = (startU + endU) / 2;
        const grooveLen = Math.max(10, endU - startU);
        const {origin, uAxis, vAxis} = gp.axisMap;
        const du = midU - gp.cutLength / 2;
        const dv = vGroove - gp.cutWidth / 2;
        const faceOffset = T / 2 - cutDepth / 2 + 0.4;

        const localPos: Vec3 = {
          x:
            origin.x +
            uAxis.x * du +
            vAxis.x * dv +
            grooveNormal.x * faceOffset,
          y:
            origin.y +
            uAxis.y * du +
            vAxis.y * dv +
            grooveNormal.y * faceOffset,
          z:
            origin.z +
            uAxis.z * du +
            vAxis.z * dv +
            grooveNormal.z * faceOffset,
        };

        const grooveSize3D: Vec3 = isSide
          ? {x: cutDepth, y: grooveLen, z: cutWidthV}
          : {x: grooveLen, y: cutDepth, z: cutWidthV};

        pushOp(
          gp,
          {
            kind: 'back_groove',
            label: isRabbet
              ? `Chành hèm hậu ${round1(cutWidthV)}×${cutDepth}mm`
              : `Rãnh hậu ${round1(cutWidthV)}×${cutDepth}mm`,
            face: 'front',
            x: round1(startU),
            y: round1(vGroove),
            x2: round1(endU),
            y2: round1(vGroove),
            diameter: round1(cutWidthV),
            depth: cutDepth,
            grooveSize3D,
          },
          localPos,
          grooveNormal,
        );
      }
    }

    // -------------------------------------------------------------------------
    // 3. Chén bản lề Ø35 & Đế bản lề Ø5 (Hinged & Flip-up Doors)
    // -------------------------------------------------------------------------
    const doorPanels = modPanels.filter(
      (p) =>
        p.role === 'door_left' ||
        p.role === 'door_right' ||
        p.role === 'door_flip_up',
    );

    for (const door of doorPanels) {
      if (door.role === 'door_flip_up') {
        // Flip-up door: hinge cups along TOP edge
        const hingeVs = getHingePositions(
          door.cutWidth,
          rules.hingeEndOffsetMm ?? HINGE_END_OFFSET,
        );
        const uCup = door.cutLength - HINGE_CUP_EDGE_DIST;
        for (const vHinge of hingeVs) {
          const lPos = localPanelToModulePos(door, uCup, vHinge, T / 2 + 0.4);
          pushOp(
            door,
            {
              kind: 'hinge_cup',
              label: 'Chén bản lề cánh lật Ø35',
              face: 'front',
              x: round1(uCup),
              y: round1(vHinge),
              diameter: HINGE_CUP_DIA,
              depth: HINGE_CUP_DEPTH,
              animationRef: door.animation,
            },
            lPos,
            {...door.axisMap.nAxis},
          );
        }
        continue;
      }

      const isLeft = door.role === 'door_left';
      const vCup = isLeft
        ? HINGE_CUP_EDGE_DIST
        : door.cutWidth - HINGE_CUP_EDGE_DIST;
      const targetSideId = isLeft
        ? door.leftBoundaryLocalId ?? 'side_left'
        : door.rightBoundaryLocalId ?? 'side_right';
      const targetSide = panelByLocalId.get(targetSideId);
      const resolvedHinges = resolveShelfAvoidingHingePositions(
        door,
        targetSide,
        modPanels,
        rules,
      );

      for (const hPt of resolvedHinges) {
        const uHinge = hPt.u;
        const shiftNote = hPt.shifted
          ? ` (né đợt ${hPt.shiftDeltaMm > 0 ? '+' : ''}${hPt.shiftDeltaMm}mm)`
          : '';
        const lPos = localPanelToModulePos(door, uHinge, vCup, T / 2 + 0.4);
        pushOp(
          door,
          {
            kind: 'hinge_cup',
            label: `Chén bản lề Ø35${shiftNote}`,
            face: 'front',
            x: round1(uHinge),
            y: round1(vCup),
            diameter: HINGE_CUP_DIA,
            depth: HINGE_CUP_DEPTH,
            animationRef: door.animation,
          },
          lPos,
          {...door.axisMap.nAxis},
        );

        if (targetSide) {
          const nVec = wallNormalToward(targetSide, door.localPosition.x);
          const hingeModY = door.localPosition.y + (uHinge - door.cutLength / 2);
          const sideU =
            hingeModY - (targetSide.localPosition.y - targetSide.cutLength / 2);
          const plateSetback = config.doorOverlay === 'inset' ? 37 + T + 2 : 37;
          const sideV = targetSide.cutWidth - plateSetback;

          for (const offset of [-16, 16]) {
            const uScrew = sideU + offset;
            if (
              uScrew >= 14 &&
              uScrew <= targetSide.cutLength - 14 &&
              sideV >= 14
            ) {
              pushOp(
                targetSide,
                {
                  kind: 'hinge_plate',
                  label: `Lỗ đế bản lề Ø5${shiftNote}`,
                  face: 'front',
                  x: round1(uScrew),
                  y: round1(sideV),
                  diameter: 5,
                  depth: 10,
                },
                localPanelToModulePos(
                  targetSide,
                  uScrew,
                  sideV,
                  T / 2 + 0.3,
                  nVec,
                ),
                nVec,
              );
            }
          }
        }
      }
    }

    // -------------------------------------------------------------------------
    // 4. Lỗ vít ray ngăn kéo Ø5 (Column-aware)
    // -------------------------------------------------------------------------
    const drawerSidesL = modPanels.filter(
      (p) => p.role === 'drawer_side' && p.localId.endsWith('_side_l'),
    );
    for (const ds of drawerSidesL) {
      const leftWall =
        (ds.leftBoundaryLocalId
          ? panelByLocalId.get(ds.leftBoundaryLocalId)
          : sideLeft) ?? sideLeft;
      const rightWall =
        (ds.rightBoundaryLocalId
          ? panelByLocalId.get(ds.rightBoundaryLocalId)
          : sideRight) ?? sideRight;

      const railY =
        config.slideType === 'undermount'
          ? ds.localPosition.y - ds.size3D.y / 2 + 12
          : ds.localPosition.y;
      const frontHoleSetback = config.doorOverlay === 'inset' ? 37 + T : 37;
      const rearHoleSetback = Math.min(
        config.depth - 55,
        frontHoleSetback + (ds.cutLength >= 350 ? 224 : 128),
      );

      for (const sidePanel of [leftWall, rightWall]) {
        if (!sidePanel) continue;
        const nVec = wallNormalToward(sidePanel, ds.localPosition.x);
        const sideU =
          railY - (sidePanel.localPosition.y - sidePanel.cutLength / 2);
        for (const setback of [frontHoleSetback, rearHoleSetback]) {
          const sideV = sidePanel.cutWidth - setback;
          if (
            sideU >= 14 &&
            sideU <= sidePanel.cutLength - 14 &&
            sideV >= 20 &&
            sideV <= sidePanel.cutWidth - 14
          ) {
            pushOp(
              sidePanel,
              {
                kind: 'slide_hole',
                label:
                  config.slideType === 'undermount'
                    ? 'Lỗ ray âm Ø5'
                    : 'Lỗ ray bi Ø5',
                face: 'front',
                x: round1(sideU),
                y: round1(sideV),
                diameter: 5,
                depth: Math.min(10, Math.max(6, sidePanel.thickness - 4)),
              },
              localPanelToModulePos(
                sidePanel,
                sideU,
                sideV,
                sidePanel.thickness / 2 + 0.3,
                nVec,
              ),
              nVec,
            );
          }
        }
      }
    }

    // -------------------------------------------------------------------------
    // 4b. Rãnh / Chành hèm đáy ngăn kéo (giống quy cách hậu tủ)
    // -------------------------------------------------------------------------
    for (const dp of modPanels) {
      const dm = dp.drawerBottomMeta;
      if (!dm) continue;
      if (dm.edgeMode !== 'groove' && dm.edgeMode !== 'rabbet') continue;
      const isRabbet = dm.edgeMode === 'rabbet';
      const cutWidthV = round1(dm.bottomThicknessMm + 0.5);
      const cutDepth = round1(
        Math.min(
          Math.max(2, dp.thickness - 2),
          isRabbet ? dm.rabbetDepthMm : dm.grooveDepthMm,
        ),
      );
      const vGroove = isRabbet
        ? round1(cutWidthV / 2)
        : round1(dm.bottomInsetMm + dm.bottomThicknessMm / 2);
      if (vGroove < 0 || vGroove > dp.cutWidth) continue;

      const startU = 0;
      const endU = dp.cutLength;
      const midU = dp.cutLength / 2;
      const grooveLen = Math.max(10, endU - startU);
      const {origin, uAxis, vAxis, nAxis} = dp.axisMap;
      const du = midU - dp.cutLength / 2;
      const dv = vGroove - dp.cutWidth / 2;
      const faceOffset = dp.thickness / 2 - cutDepth / 2 + 0.35;

      const localPos: Vec3 = {
        x: origin.x + uAxis.x * du + vAxis.x * dv + nAxis.x * faceOffset,
        y: origin.y + uAxis.y * du + vAxis.y * dv + nAxis.y * faceOffset,
        z: origin.z + uAxis.z * du + vAxis.z * dv + nAxis.z * faceOffset,
      };
      const grooveSize3D: Vec3 =
        dp.role === 'drawer_side'
          ? {x: cutDepth, y: cutWidthV, z: grooveLen}
          : {x: grooveLen, y: cutWidthV, z: cutDepth};

      pushOp(
        dp,
        {
          kind: 'back_groove',
          label: isRabbet
            ? `Chành hèm đáy kéo ${cutWidthV}×${cutDepth}mm`
            : `Rãnh đáy kéo ${cutWidthV}×${cutDepth}mm`,
          face: 'front',
          x: round1(startU),
          y: round1(vGroove),
          x2: round1(endU),
          y2: round1(vGroove),
          diameter: cutWidthV,
          depth: cutDepth,
          grooveSize3D,
        },
        localPos,
        {...nAxis},
      );
    }
    // -------------------------------------------------------------------------
    // 5. Lỗ khoan & Liên kết thủ công tùy chọn trên từng tấm (Manual Ops)
    // -------------------------------------------------------------------------
    const manualOpsForMod = (rules.manualOps ?? []).filter(
      (mo) => mo.moduleId === mod.id,
    );
    for (const mo of manualOpsForMod) {
      const targetPanel = panelByLocalId.get(mo.panelLocalId);
      if (!targetPanel) continue;
      const ux = round1(
        Math.max(4, Math.min(targetPanel.cutLength - 4, mo.x)),
      );
      const vy = round1(
        Math.max(4, Math.min(targetPanel.cutWidth - 4, mo.y)),
      );
      const lPos = localPanelToModulePos(
        targetPanel,
        ux,
        vy,
        targetPanel.thickness / 2 + 0.35,
      );
      pushOp(
        targetPanel,
        {
          kind: 'custom_hole',
          label: mo.label || `Lỗ tùy chọn Ø${mo.diameter}`,
          face: 'front',
          x: ux,
          y: vy,
          diameter: mo.diameter,
          depth: Math.min(targetPanel.thickness + 1, mo.depth),
          customColorHex: mo.colorHex ?? '#0284C7',
        },
        lPos,
        {...targetPanel.axisMap.nAxis},
      );
    }

    // -------------------------------------------------------------------------
    // 6. Liên kết khung chân tủ (khung chân gỗ & đế chân tăng nhựa) vào đáy tủ
    // -------------------------------------------------------------------------
    const baseFrame = {
      ...DEFAULT_BASE_FRAME,
      ...(config.baseFrame ?? {}),
    };
    const baseStyle =
      config.baseStyle ?? (config.plinthHeight > 0 ? 'plinth' : 'none');

    if (bottomPanel && baseFrame.attachToCarcass && config.plinthHeight > 0) {
      const bottomUnderNormal: Vec3 = {x: 0, y: -1, z: 0};
      const botMinX = bottomPanel.localPosition.x - bottomPanel.cutLength / 2;
      const botMinZ = bottomPanel.localPosition.z - bottomPanel.cutWidth / 2;

      if (baseStyle === 'legs') {
        // Drill Ø5 mounting holes for each ABS plastic leg plate on underside of bottom panel
        const env = resolveCarcassEnvelope(config);
        const legDia = Math.max(24, Math.min(60, baseFrame.plasticLegDiameter || 38));
        const legCols = Math.max(
          2,
          Math.min(4, Math.round(baseFrame.plasticLegCols || (env.carcassW > 950 ? 3 : 2))),
        );
        const edgeInsetX = Math.min(env.carcassW / 3, Math.max(45, legDia / 2 + 28));
        const xStart = env.carcassXMin + edgeInsetX;
        const xEnd = env.carcassXMax - edgeInsetX;
        const frontSetback = Math.max(
          30,
          Math.min(env.D / 2 - 20, baseFrame.plasticLegFrontSetback || 65),
        );
        const backSetback = Math.max(
          30,
          Math.min(env.D / 2 - 20, baseFrame.plasticLegBackSetback || 60),
        );
        const legZs = [-env.D / 2 + backSetback, env.D / 2 - frontSetback];

        for (let ci = 0; ci < legCols; ci++) {
          const ratio = legCols === 1 ? 0.5 : ci / (legCols - 1);
          const lx = xStart + ratio * (xEnd - xStart);
          for (const lz of legZs) {
            const u = round1(lx - botMinX);
            const v = round1(lz - botMinZ);
            if (
              u >= 18 &&
              u <= bottomPanel.cutLength - 18 &&
              v >= 18 &&
              v <= bottomPanel.cutWidth - 18
            ) {
              pushOp(
                bottomPanel,
                {
                  kind: 'custom_hole',
                  label: `Đế chân tăng nhựa Ø${legDia}`,
                  face: 'front',
                  x: u,
                  y: v,
                  diameter: 5,
                  depth: 10,
                  customColorHex: '#334155',
                },
                localPanelToModulePos(
                  bottomPanel,
                  u,
                  v,
                  T / 2 + 0.35,
                  bottomUnderNormal,
                ),
                bottomUnderNormal,
              );
            }
          }
        }
      } else if (baseStyle === 'plinth') {
        // Drill cam/dowel mounting holes on underside of bottom panel along every wooden plinth rail
        const plinthRails = modPanels.filter(
          (p) =>
            p.role === 'plinth' &&
            (p.localId === 'plinth_front' ||
              p.localId === 'plinth_back' ||
              p.localId.startsWith('plinth_mid_')),
        );
        for (const rail of plinthRails) {
          const v = round1(rail.localPosition.z - botMinZ);
          if (v < 12 || v > bottomPanel.cutWidth - 12) continue;
          const railLeft = rail.localPosition.x - rail.size3D.x / 2;
          const railRight = rail.localPosition.x + rail.size3D.x / 2;
          const mountXs =
            rail.size3D.x > 650
              ? [railLeft + 60, (railLeft + railRight) / 2, railRight - 60]
              : [railLeft + 55, railRight - 55];
          for (const mx of mountXs) {
            const u = round1(mx - botMinX);
            if (u >= 14 && u <= bottomPanel.cutLength - 14) {
              pushOp(
                bottomPanel,
                {
                  kind: 'dowel',
                  label: 'Liên kết khung chân gỗ Ø8',
                  face: 'front',
                  x: u,
                  y: v,
                  diameter: DOWEL_DIA,
                  depth: 11,
                },
                localPanelToModulePos(
                  bottomPanel,
                  u,
                  v,
                  T / 2 + 0.35,
                  bottomUnderNormal,
                ),
                bottomUnderNormal,
              );
            }
          }
        }
      }
    }

    // -------------------------------------------------------------------------
    // 7. Khấu ván giao nhau có khử góc dao (Dogbone / T-Bone Relief CNC Ops)
    // -------------------------------------------------------------------------
    for (const p of modPanels) {
      if (!p.autoNotches || p.autoNotches.length === 0) continue;
      for (const notch of p.autoNotches) {
        if (notch.cornerRelief === 'none') continue;
        for (const pt of notch.reliefCentersUV) {
          const u = round1(Math.max(2, Math.min(p.cutLength - 2, pt.x)));
          const v = round1(Math.max(2, Math.min(p.cutWidth - 2, pt.y)));
          const lPos = localPanelToModulePos(p, u, v, p.thickness / 2 + 0.35);
          pushOp(
            p,
            {
              kind: 'custom_hole',
              label:
                notch.cornerRelief === 'dogbone'
                  ? `Khử góc dao Dogbone Ø${notch.toolDiameterMm} (giao ${notch.withPanelCode})`
                  : `Khử góc dao T-Bone Ø${notch.toolDiameterMm} (giao ${notch.withPanelCode})`,
              face: 'front',
              x: u,
              y: v,
              diameter: notch.toolDiameterMm,
              depth: p.thickness,
              customColorHex: '#DC2626',
            },
            lPos,
            {...p.axisMap.nAxis},
          );
        }
      }
    }
  }

  return ops;
}

/**
 * Converts user-placed manual drill holes into full 3D/2D MachiningOps
 * without requiring system joinery to be attached to the module first.
 */
export function buildManualJoineryOps(
  panels: Panel[],
  manualOps: ManualJoineryOp[],
): MachiningOp[] {
  if (!manualOps || manualOps.length === 0) return [];
  const panelsByKey = new Map<string, Panel>();
  for (const p of panels) {
    panelsByKey.set(`${p.moduleId}::${p.localId}`, p);
  }
  const result: MachiningOp[] = [];
  for (const mo of manualOps) {
    const targetPanel = panelsByKey.get(`${mo.moduleId}::${mo.panelLocalId}`);
    if (!targetPanel) continue;
    const ux = round1(Math.max(4, Math.min(targetPanel.cutLength - 4, mo.x)));
    const vy = round1(Math.max(4, Math.min(targetPanel.cutWidth - 4, mo.y)));
    const localPos = localPanelToModulePos(
      targetPanel,
      ux,
      vy,
      targetPanel.thickness / 2 + 0.35,
    );
    const localNormal = {...targetPanel.axisMap.nAxis};
    const worldPos = transformLocalToRoomWorld(
      localPos,
      targetPanel.moduleOriginWorld,
      targetPanel.moduleRotationYRad,
    );
    const worldNormal = rotateVectorY(
      localNormal,
      targetPanel.moduleRotationYRad,
    );
    result.push({
      id: `manual_${mo.id}`,
      panelId: targetPanel.id,
      moduleId: targetPanel.moduleId,
      panelCode: targetPanel.code,
      kind: 'custom_hole',
      label: mo.label || `Lỗ tùy chọn Ø${mo.diameter}`,
      face: 'front',
      x: ux,
      y: vy,
      diameter: mo.diameter,
      depth: Math.min(targetPanel.thickness + 1, mo.depth),
      localPos,
      localNormal,
      worldPos,
      worldNormal,
      customColorHex: mo.colorHex ?? '#0284C7',
    });
  }
  return result;
}

function getVecAxisVal(v: Vec3, axis: Vec3): number {
  if (Math.abs(axis.x) > 0.5) return v.x;
  if (Math.abs(axis.y) > 0.5) return v.y;
  return v.z;
}

function setVecAxisVal(base: Vec3, axis: Vec3, val: number): Vec3 {
  if (Math.abs(axis.x) > 0.5) return {x: val, y: base.y, z: base.z};
  if (Math.abs(axis.y) > 0.5) return {x: base.x, y: val, z: base.z};
  return {x: base.x, y: base.y, z: val};
}

/**
 * Generates exact opposing CNC joinery operations between explicit user-selected
 * pairs of panels (2+ panels selected via 3D Ctrl/Shift-click or Joinery panel picker).
 * Works independently of whether full-cabinet auto-joinery has been run.
 */
export function buildTargetedPanelJoineryOps(
  panels: Panel[],
  targetedJoints: TargetedPanelJoint[],
  rules: JoineryRules,
): MachiningOp[] {
  if (!targetedJoints || targetedJoints.length === 0) return [];

  const panelsByKey = new Map<string, Panel>();
  for (const p of panels) {
    panelsByKey.set(`${p.moduleId}::${p.localId}`, p);
  }
  const customConnectorMap = new Map<string, CustomConnectorDef>(
    (rules.customConnectors ?? []).map((c) => [c.id, c]),
  );

  const ops: MachiningOp[] = [];
  let seq = 1;

  const pushTargetedOp = (
    panel: Panel,
    jointId: string,
    opData: Omit<
      MachiningOp,
      | 'id'
      | 'panelId'
      | 'moduleId'
      | 'panelCode'
      | 'localPos'
      | 'localNormal'
      | 'worldPos'
      | 'worldNormal'
    >,
    localPos: Vec3,
    localNormal: Vec3,
  ) => {
    const worldPos = transformLocalToRoomWorld(
      localPos,
      panel.moduleOriginWorld,
      panel.moduleRotationYRad,
    );
    const worldNormal = rotateVectorY(localNormal, panel.moduleRotationYRad);
    ops.push({
      ...opData,
      id: `tj_${jointId}_${seq++}`,
      panelId: panel.id,
      moduleId: panel.moduleId,
      panelCode: panel.code,
      localPos,
      localNormal,
      worldPos,
      worldNormal,
    });
  };

  for (const tj of targetedJoints) {
    const pA = panelsByKey.get(`${tj.moduleId}::${tj.panelALocalId}`);
    const pB = panelsByKey.get(`${tj.moduleId}::${tj.panelBLocalId}`);
    if (!pA || !pB || pA.id === pB.id) continue;

    const detected = detectJoinablePairs([pA, pB])[0];
    if (!detected) continue;

    const abut = detected.abuttingPanel;
    const recv = detected.receivingPanel;
    const lineAxis = detected.lineAxis;
    const recvN = recv.axisMap.nAxis;
    const abutN = abut.axisMap.nAxis;

    const edgeSetback = tj.edgeSetback ?? rules.edgeSetback;
    const maxSpacing = tj.maxSpacing ?? rules.maxSpacing;
    const positions = computeConnectorPositions(
      detected.ovLen,
      edgeSetback,
      maxSpacing,
    );

    const abutPosOnRecvN = getVecAxisVal(abut.localPosition, recvN);
    const recvPosOnRecvN = getVecAxisVal(recv.localPosition, recvN);
    const dirToAbut = abutPosOnRecvN >= recvPosOnRecvN ? 1 : -1;

    // Contact plane coordinate on recv's face facing abut
    const recvFaceCoord = recvPosOnRecvN + dirToAbut * (recv.thickness / 2);
    const abutCenterOnAbutN = getVecAxisVal(abut.localPosition, abutN);

    const recvCanonN: Vec3 = {
      x: Math.abs(recvN.x) > 0.5 ? 1 : 0,
      y: Math.abs(recvN.y) > 0.5 ? 1 : 0,
      z: Math.abs(recvN.z) > 0.5 ? 1 : 0,
    };
    const recvNormal: Vec3 = {
      x: recvCanonN.x * dirToAbut,
      y: recvCanonN.y * dirToAbut,
      z: recvCanonN.z * dirToAbut,
    };
    const flipSign = (tj.flipCamFace ?? rules.flipCamFace) ? -1 : 1;
    const abutNormal: Vec3 = {
      x: abutN.x * flipSign,
      y: abutN.y * flipSign,
      z: abutN.z * flipSign,
    };

    const connector = tj.connector;
    const customDef = customConnectorMap.get(connector);
    const abutT = abut.thickness;
    const recvT = recv.thickness;

    const emitOnRecv = (
      posL: number,
      kind: MachiningOp['kind'],
      label: string,
      diameter: number,
      depth: number,
      customConnectorId?: string,
      customColorHex?: string,
    ) => {
      let pt = {...recv.localPosition};
      pt = setVecAxisVal(pt, lineAxis, posL);
      pt = setVecAxisVal(pt, abutN, abutCenterOnAbutN);
      const uv = projectToPanelUV(recv, pt);
      if (
        uv.x < 5 ||
        uv.x > recv.cutLength - 5 ||
        uv.y < 5 ||
        uv.y > recv.cutWidth - 5
      ) {
        return;
      }
      const lPos = localPanelToModulePos(
        recv,
        round1(uv.x),
        round1(uv.y),
        recvT / 2 + 0.35,
        recvNormal,
      );
      pushTargetedOp(
        recv,
        tj.id,
        {
          kind,
          label,
          face: 'front',
          x: round1(uv.x),
          y: round1(uv.y),
          diameter,
          depth: Math.min(recvT - 1, depth),
          customConnectorId,
          customColorHex,
        },
        lPos,
        recvNormal,
      );
    };

    const emitOnAbut = (
      posL: number,
      setbackFromContact: number,
      kind: MachiningOp['kind'],
      label: string,
      diameter: number,
      depth: number,
      customConnectorId?: string,
      customColorHex?: string,
    ) => {
      // Shift inward from contact face into `abut` along `dirToAbut * recvN`
      let pt = {...abut.localPosition};
      pt = setVecAxisVal(pt, lineAxis, posL);
      pt = setVecAxisVal(
        pt,
        recvN,
        recvFaceCoord + dirToAbut * setbackFromContact,
      );
      const uv = projectToPanelUV(abut, pt);
      if (
        uv.x < 5 ||
        uv.x > abut.cutLength - 5 ||
        uv.y < 5 ||
        uv.y > abut.cutWidth - 5
      ) {
        return;
      }
      const lPos = localPanelToModulePos(
        abut,
        round1(uv.x),
        round1(uv.y),
        abutT / 2 + 0.35,
        abutNormal,
      );
      pushTargetedOp(
        abut,
        tj.id,
        {
          kind,
          label,
          face: 'front',
          x: round1(uv.x),
          y: round1(uv.y),
          diameter,
          depth: Math.min(abutT - 1, depth),
          customConnectorId,
          customColorHex,
        },
        lPos,
        abutNormal,
      );
    };

    const midL = (detected.ovMinL + detected.ovMaxL) / 2;

    for (const distL of positions) {
      const posL = detected.ovMinL + distL;
      const dowelDir = posL < midL ? 1 : -1;

      if (connector === 'cam_dowel') {
        emitOnAbut(
          posL,
          CAM_SETBACK,
          'cam_housing',
          `Lỗ cam Ø15 (${recv.code})`,
          CAM_HOUSING_DIA,
          CAM_HOUSING_DEPTH,
        );
        emitOnRecv(
          posL,
          'cam_bolt',
          `Lỗ ty cam Ø8 (${abut.code})`,
          DOWEL_DIA,
          DOWEL_DEPTH,
        );
        if (detected.ovLen >= 90) {
          emitOnRecv(
            posL + dowelDir * SYSTEM_32_OFFSET,
            'dowel',
            `Chốt gỗ Ø8 (${abut.code})`,
            DOWEL_DIA,
            DOWEL_DEPTH,
          );
        }
      } else if (connector === 'rafix') {
        emitOnAbut(
          posL,
          RAFIX_SETBACK,
          'rafix_housing',
          `Cam Rafix Ø20 (${recv.code})`,
          RAFIX_DIA,
          RAFIX_DEPTH,
        );
        emitOnRecv(
          posL,
          'cam_bolt',
          `Ty Rafix Ø5 (${abut.code})`,
          5,
          11,
        );
      } else if (connector === 'cabineo') {
        for (const off of [11.5, 21.5, 31.5]) {
          emitOnAbut(
            posL,
            off,
            'cabineo_slot',
            `Khớp Cabineo Ø15 (${recv.code})`,
            CABINEO_DIA,
            CABINEO_DEPTH,
          );
        }
        emitOnRecv(
          posL,
          'cam_bolt',
          `Lỗ vít Cabineo Ø5 (${abut.code})`,
          5,
          11,
        );
      } else if (connector === 'confirmat') {
        emitOnRecv(
          posL,
          'confirmat_hole',
          `Vít Confirmat Ø7 (${abut.code})`,
          CONFIRMAT_DIA,
          recvT - 1.5,
        );
        if (detected.ovLen >= 90) {
          emitOnRecv(
            posL + dowelDir * SYSTEM_32_OFFSET,
            'dowel',
            `Chốt định vị Ø8 (${abut.code})`,
            DOWEL_DIA,
            DOWEL_DEPTH,
          );
        }
      } else if (connector === 'double_dowel') {
        emitOnRecv(
          posL,
          'dowel',
          `Chốt gỗ đôi Ø8 (${abut.code})`,
          DOWEL_DIA,
          DOWEL_DEPTH,
        );
        if (detected.ovLen >= 80) {
          emitOnRecv(
            posL + dowelDir * SYSTEM_32_OFFSET,
            'dowel',
            `Chốt gỗ đôi Ø8 (${abut.code})`,
            DOWEL_DIA,
            DOWEL_DEPTH,
          );
        }
      } else if (customDef) {
        if (customDef.faceBoreEnabled) {
          const count = Math.max(1, Math.min(4, customDef.faceBoreCount));
          for (let bi = 0; bi < count; bi++) {
            emitOnAbut(
              posL,
              customDef.faceBoreSetback + bi * customDef.faceBorePitch,
              'custom_connector',
              `${customDef.label} Ø${customDef.faceBoreDia}`,
              customDef.faceBoreDia,
              customDef.faceBoreDepth,
              customDef.id,
              customDef.colorHex,
            );
          }
        }
        if (customDef.sideBoreEnabled) {
          emitOnRecv(
            posL,
            'custom_connector',
            `${customDef.label} Ø${customDef.sideBoreDia}`,
            customDef.sideBoreDia,
            customDef.sideBoreDepth,
            customDef.id,
            customDef.colorHex,
          );
        }
        if (customDef.dowelEnabled && detected.ovLen >= 80) {
          const dirs = customDef.dowelSymmetric ? [-1, 1] : [dowelDir];
          for (const d of dirs) {
            emitOnRecv(
              posL + d * customDef.dowelOffset,
              'dowel',
              `Chốt ${customDef.label} Ø${customDef.dowelDia}`,
              customDef.dowelDia,
              customDef.dowelDepth,
            );
          }
        }
      }
    }
  }

  return ops;
}

/**
 * Generates live CNC Dogbone / T-Bone relief hole ops for panels that have
 * `autoNotches` (including manual 2+ panel Khấu âm dương), skipping modules
 * that already have attached system joinery ops (which include them).
 */
export function buildNotchReliefOps(
  panels: Panel[],
  attachedModuleIds: Set<string>,
): MachiningOp[] {
  const ops: MachiningOp[] = [];
  let seq = 1;
  for (const p of panels) {
    if (attachedModuleIds.has(p.moduleId)) continue;
    if (!p.autoNotches || p.autoNotches.length === 0) continue;
    for (const notch of p.autoNotches) {
      if (notch.cornerRelief === 'none') continue;
      for (const pt of notch.reliefCentersUV) {
        const u = round1(Math.max(2, Math.min(p.cutLength - 2, pt.x)));
        const v = round1(Math.max(2, Math.min(p.cutWidth - 2, pt.y)));
        const localPos = localPanelToModulePos(p, u, v, p.thickness / 2 + 0.35);
        const localNormal = {...p.axisMap.nAxis};
        const worldPos = transformLocalToRoomWorld(
          localPos,
          p.moduleOriginWorld,
          p.moduleRotationYRad,
        );
        const worldNormal = rotateVectorY(localNormal, p.moduleRotationYRad);
        ops.push({
          id: `nrel_${seq++}`,
          panelId: p.id,
          moduleId: p.moduleId,
          panelCode: p.code,
          kind: 'custom_hole',
          label:
            notch.cornerRelief === 'dogbone'
              ? `Khử góc dao Dogbone Ø${notch.toolDiameterMm} (${notch.withPanelCode})`
              : `Khử góc dao T-Bone Ø${notch.toolDiameterMm} (${notch.withPanelCode})`,
          face: 'front',
          x: u,
          y: v,
          diameter: notch.toolDiameterMm,
          depth: p.thickness,
          localPos,
          localNormal,
          worldPos,
          worldNormal,
          customColorHex: '#DC2626',
        });
      }
    }
  }
  return ops;
}

/**
 * Generates live CNC LED aluminum-profile groove MachiningOps (and optional
 * through-hole wire routing drills) for all panels that have `panelLedGrooves`.
 * Always active regardless of whether full-cabinet auto-joinery has been run.
 */
export function buildLedGrooveOps(
  modules: CabinetModule[],
  panels: Panel[],
): MachiningOp[] {
  const ops: MachiningOp[] = [];
  if (!modules || modules.length === 0 || !panels || panels.length === 0) {
    return ops;
  }

  const panelsByModLocal = new Map<string, Panel>();
  for (const p of panels) {
    panelsByModLocal.set(`${p.moduleId}::${p.localId}`, p);
  }

  for (const mod of modules) {
    const map = mod.panelLedGrooves;
    if (!map) continue;
    for (const [localId, grooveList] of Object.entries(map)) {
      if (!grooveList || grooveList.length === 0) continue;
      const panel = panelsByModLocal.get(`${mod.id}::${localId}`);
      if (!panel) continue;

      const L = panel.cutLength;
      const W = panel.cutWidth;
      const T = panel.thickness;
      const {uAxis, vAxis, nAxis} = panel.axisMap;

      for (const g of grooveList) {
        const width = round1(Math.max(4, Math.min(40, g.widthMm || 17)));
        const maxDepth = Math.max(2, round1(T - 2));
        const depth = round1(Math.max(2, Math.min(maxDepth, g.depthMm || 8)));
        const faceSign = g.face === 'back' ? -1 : 1;
        const localNormal: Vec3 = {
          x: nAxis.x * faceSign,
          y: nAxis.y * faceSign,
          z: nAxis.z * faceSign,
        };
        const worldNormal = rotateVectorY(localNormal, panel.moduleRotationYRad);

        let u1 = 0;
        let v1 = 0;
        let u2 = 0;
        let v2 = 0;
        let lenU = 0;
        let lenV = 0;

        if (g.axis === 'along_u') {
          const sMargin = Math.max(0, Math.min(L - 12, g.startMarginMm || 0));
          const eMargin = Math.max(0, Math.min(L - sMargin - 12, g.endMarginMm || 0));
          u1 = round1(sMargin);
          u2 = round1(Math.max(u1 + 10, L - eMargin));

          const rawV =
            g.offsetFrom === 'start'
              ? g.offsetMm
              : g.offsetFrom === 'end'
                ? W - g.offsetMm
                : W / 2 + (g.offsetMm || 0);
          const minV = Math.min(W / 2, width / 2 + 1);
          const maxV = Math.max(W / 2, W - width / 2 - 1);
          const vCenter = round1(Math.max(minV, Math.min(maxV, rawV)));
          v1 = vCenter;
          v2 = vCenter;
          lenU = round1(u2 - u1);
          lenV = width;
        } else {
          const sMargin = Math.max(0, Math.min(W - 12, g.startMarginMm || 0));
          const eMargin = Math.max(0, Math.min(W - sMargin - 12, g.endMarginMm || 0));
          v1 = round1(sMargin);
          v2 = round1(Math.max(v1 + 10, W - eMargin));

          const rawU =
            g.offsetFrom === 'start'
              ? g.offsetMm
              : g.offsetFrom === 'end'
                ? L - g.offsetMm
                : L / 2 + (g.offsetMm || 0);
          const minU = Math.min(L / 2, width / 2 + 1);
          const maxU = Math.max(L / 2, L - width / 2 - 1);
          const uCenter = round1(Math.max(minU, Math.min(maxU, rawU)));
          u1 = uCenter;
          u2 = uCenter;
          lenU = width;
          lenV = round1(v2 - v1);
        }

        const midU = (u1 + u2) / 2;
        const midV = (v1 + v2) / 2;
        // Protrude slightly (+0.4mm) past panel face so LED channel renders cleanly without z-fighting
        const grooveThickness3D = round1(depth + 0.6);
        const faceOffset = T / 2 - depth / 2 + 0.35;
        const localPos = localPanelToModulePos(
          panel,
          midU,
          midV,
          faceOffset,
          localNormal,
        );
        const worldPos = transformLocalToRoomWorld(
          localPos,
          panel.moduleOriginWorld,
          panel.moduleRotationYRad,
        );
        const grooveSize3D: Vec3 = {
          x: round1(
            Math.abs(uAxis.x) * lenU +
              Math.abs(vAxis.x) * lenV +
              Math.abs(nAxis.x) * grooveThickness3D,
          ),
          y: round1(
            Math.abs(uAxis.y) * lenU +
              Math.abs(vAxis.y) * lenV +
              Math.abs(nAxis.y) * grooveThickness3D,
          ),
          z: round1(
            Math.abs(uAxis.z) * lenU +
              Math.abs(vAxis.z) * lenV +
              Math.abs(nAxis.z) * grooveThickness3D,
          ),
        };

        const faceTag = g.face === 'back' ? 'Mặt sau/dưới' : 'Mặt trước/trên';
        ops.push({
          id: `ledg_${mod.id}_${localId}_${g.id}`,
          panelId: panel.id,
          moduleId: mod.id,
          panelCode: panel.code,
          kind: 'led_groove',
          label: `${g.label || 'Rãnh LED'} ${width}×${depth}mm (${faceTag})`,
          face: g.face,
          x: u1,
          y: v1,
          x2: u2,
          y2: v2,
          diameter: width,
          depth,
          localPos,
          localNormal,
          worldPos,
          worldNormal,
          grooveSize3D,
          animationRef: panel.animation,
          customColorHex: '#F59E0B',
        });

        // Optional wire-routing through-hole(s) inside the groove end(s)
        if (g.wireHoleEnabled) {
          const holeDia = round1(Math.max(4, Math.min(20, g.wireHoleDiaMm ?? 8)));
          const wireEnd = g.wireHoleEnd ?? 'end';
          const grooveLen = Math.hypot(u2 - u1, v2 - v1);
          const inset = Math.min(grooveLen / 3, holeDia / 2 + 6);
          const dirU = grooveLen > 0.1 ? (u2 - u1) / grooveLen : 1;
          const dirV = grooveLen > 0.1 ? (v2 - v1) / grooveLen : 0;

          const holePoints: Array<{tag: string; hu: number; hv: number}> = [];
          if (wireEnd === 'start' || wireEnd === 'both') {
            holePoints.push({
              tag: 'start',
              hu: round1(Math.max(holeDia / 2 + 2, Math.min(L - holeDia / 2 - 2, u1 + dirU * inset))),
              hv: round1(Math.max(holeDia / 2 + 2, Math.min(W - holeDia / 2 - 2, v1 + dirV * inset))),
            });
          }
          if (wireEnd === 'end' || wireEnd === 'both') {
            holePoints.push({
              tag: 'end',
              hu: round1(Math.max(holeDia / 2 + 2, Math.min(L - holeDia / 2 - 2, u2 - dirU * inset))),
              hv: round1(Math.max(holeDia / 2 + 2, Math.min(W - holeDia / 2 - 2, v2 - dirV * inset))),
            });
          }

          for (const hp of holePoints) {
            const hLocalPos = localPanelToModulePos(
              panel,
              hp.hu,
              hp.hv,
              T / 2 + 0.35,
              localNormal,
            );
            const hWorldPos = transformLocalToRoomWorld(
              hLocalPos,
              panel.moduleOriginWorld,
              panel.moduleRotationYRad,
            );
            ops.push({
              id: `ledw_${mod.id}_${localId}_${g.id}_${hp.tag}`,
              panelId: panel.id,
              moduleId: mod.id,
              panelCode: panel.code,
              kind: 'custom_hole',
              label: `Lỗ dây LED Ø${holeDia}mm (${g.label || 'LED'})`,
              face: g.face,
              x: hp.hu,
              y: hp.hv,
              diameter: holeDia,
              depth: T,
              localPos: hLocalPos,
              localNormal,
              worldPos: hWorldPos,
              worldNormal,
              animationRef: panel.animation,
              customColorHex: '#F59E0B',
            });
          }
        }
      }
    }
  }

  return ops;
}


