import {createDefaultColumn, DEFAULT_PROJECT_MATERIALS} from '../config/presets';
import {
  AutoEdgeRuleId,
  BackEdgeConfig,
  BackMountPreset,
  BaseFrameConfig,
  CabinetColumnConfig,
  CabinetConfig,
  CabinetModule,
  CompartmentSpaceAttachment,
  DoorFaceStyle,
  DoorOverlayType,
  EdgeBanding,
  HandleStyle,
  ModuleAccessory3D,
  Panel,
  PanelRole,
  ProjectMaterial,
  RoomConfig,
  ScribeEdgeCoverMode,
  Vec3,
} from '../types/cabinet';
import {applyIntersectionNotches} from './notches';

const STRETCHER_DEPTH = 100;
const GOLA_GAP_MM = 28;
const SLANTED_SHELF_RAD = (18 * Math.PI) / 180;

export const DEFAULT_BASE_FRAME: BaseFrameConfig = {
  woodFrameMode: 'integrated',
  woodSideRails: false,
  plasticFrontKickplate: false,
  plasticLegCols: 2,
  plasticLegFrontSetback: 65,
  plasticLegBackSetback: 60,
  plasticLegDiameter: 38,
  attachToCarcass: true,
};

export interface CarcassEnvelope {
  W: number;
  H: number;
  D: number;
  T: number;
  plinthH: number;
  leftFillerGap: number;
  rightFillerGap: number;
  topFillerGap: number;
  edgeCoverMode: ScribeEdgeCoverMode;
  coverAmount: number;
  carcassXMin: number;
  carcassXMax: number;
  carcassW: number;
  carcassCenterX: number;
  carcassTopY: number;
  carcassH: number;
}

/**
 * Computes the inner carcass envelope INSIDE the cabinet's outer W × H × D bounds
 * so integrated scribe fillers (left/right) and top ceiling fascia never protrude outside.
 */
export function resolveCarcassEnvelope(config: CabinetConfig): CarcassEnvelope {
  const W = Math.max(250, config.width);
  const H = Math.max(250, config.height);
  const D = Math.max(220, config.depth);
  const T = config.boardThickness;
  const baseStyle =
    config.baseStyle ?? (config.plinthHeight > 0 ? 'plinth' : 'none');
  const plinthH =
    baseStyle === 'none'
      ? 0
      : Math.max(0, Math.min(config.plinthHeight, H - 180));

  const sf = config.scribeFillers;
  const leftFillerGap =
    sf?.leftEnabled && sf.leftWidth > 0
      ? Math.max(15, Math.min(Math.max(15, W - 260), sf.leftWidth))
      : 0;
  const rightFillerGap =
    sf?.rightEnabled && sf.rightWidth > 0
      ? Math.max(
          15,
          Math.min(Math.max(15, W - leftFillerGap - 220), sf.rightWidth),
        )
      : 0;
  const topFillerGap =
    sf?.topEnabled && sf.topHeight > 0
      ? Math.max(20, Math.min(Math.max(20, H - plinthH - 200), sf.topHeight))
      : 0;

  const edgeCoverMode: ScribeEdgeCoverMode = sf?.edgeCoverMode ?? 'full_overlay';
  const coverAmount =
    edgeCoverMode === 'full_overlay'
      ? T
      : edgeCoverMode === 'half_overlay'
        ? round1(T / 2)
        : 0;

  const carcassXMin = -W / 2 + leftFillerGap;
  const carcassXMax = W / 2 - rightFillerGap;
  const carcassW = Math.max(180, carcassXMax - carcassXMin);
  const carcassCenterX = (carcassXMin + carcassXMax) / 2;
  const carcassTopY = Math.max(plinthH + 140, H - topFillerGap);
  const carcassH = Math.max(120, carcassTopY - plinthH);

  return {
    W,
    H,
    D,
    T,
    plinthH,
    leftFillerGap,
    rightFillerGap,
    topFillerGap,
    edgeCoverMode,
    coverAmount,
    carcassXMin,
    carcassXMax,
    carcassW,
    carcassCenterX,
    carcassTopY,
    carcassH,
  };
}

export const BACK_PRESET_EDGES: Record<
  Exclude<BackMountPreset, 'custom'>,
  BackEdgeConfig
> = {
  groove: {left: 'groove', right: 'groove', top: 'groove', bottom: 'groove'},
  rabbet: {left: 'rabbet', right: 'rabbet', top: 'rabbet', bottom: 'rabbet'},
  overlay_full: {
    left: 'overlay',
    right: 'overlay',
    top: 'overlay',
    bottom: 'overlay',
  },
  overlay_left: {
    left: 'overlay',
    right: 'rabbet',
    top: 'rabbet',
    bottom: 'rabbet',
  },
  overlay_right: {
    left: 'rabbet',
    right: 'overlay',
    top: 'rabbet',
    bottom: 'rabbet',
  },
  inset: {left: 'inset', right: 'inset', top: 'inset', bottom: 'inset'},
};

export function detectBackMountPreset(edges: BackEdgeConfig): BackMountPreset {
  const keys = Object.keys(BACK_PRESET_EDGES) as Exclude<
    BackMountPreset,
    'custom'
  >[];
  for (const k of keys) {
    const p = BACK_PRESET_EDGES[k];
    if (
      p.left === edges.left &&
      p.right === edges.right &&
      p.top === edges.top &&
      p.bottom === edges.bottom
    ) {
      return k;
    }
  }
  return 'custom';
}

export function resolveBackEdges(config: CabinetConfig): BackEdgeConfig {
  const preset = config.backMountPreset ?? 'groove';
  if (preset === 'custom' && config.backEdges) {
    return {
      left: config.backEdges.left ?? 'groove',
      right: config.backEdges.right ?? 'groove',
      top: config.backEdges.top ?? 'groove',
      bottom: config.backEdges.bottom ?? 'groove',
    };
  }
  if (preset !== 'custom' && BACK_PRESET_EDGES[preset]) {
    return {...BACK_PRESET_EDGES[preset]};
  }
  return {...BACK_PRESET_EDGES.groove};
}

export interface ResolvedBackPlane {
  edges: BackEdgeConfig;
  usesGroove: boolean;
  usesRabbet: boolean;
  usesOverlay: boolean;
  /** Distance from rear face (-D/2) to the back face of the back panel (mm) */
  backRearOffset: number;
  /** Local Z of the back panel center */
  backZ: number;
  /** Local Z of the interior-facing front surface of the back panel */
  backFrontFaceZ: number;
  /** Rear trim amount applied to carcass panels whose back edge is 'overlay' */
  overlayTrimBack: number;
}

export function resolveBackPlane(
  config: CabinetConfig,
  hasBack: boolean,
): ResolvedBackPlane {
  const D = Math.max(220, config.depth);
  const Tb = config.backThickness;
  const backInset = Math.max(0, Math.min(40, config.backInset ?? 16));
  const edges = resolveBackEdges(config);

  const usesGroove =
    edges.left === 'groove' ||
    edges.right === 'groove' ||
    edges.top === 'groove' ||
    edges.bottom === 'groove';
  const usesRabbet =
    edges.left === 'rabbet' ||
    edges.right === 'rabbet' ||
    edges.top === 'rabbet' ||
    edges.bottom === 'rabbet';
  const usesOverlay =
    edges.left === 'overlay' ||
    edges.right === 'overlay' ||
    edges.top === 'overlay' ||
    edges.bottom === 'overlay';
  const allInset =
    edges.left === 'inset' &&
    edges.right === 'inset' &&
    edges.top === 'inset' &&
    edges.bottom === 'inset';

  if (!hasBack) {
    return {
      edges,
      usesGroove,
      usesRabbet,
      usesOverlay,
      backRearOffset: 0,
      backZ: -D / 2,
      backFrontFaceZ: -D / 2,
      overlayTrimBack: 0,
    };
  }

  // If ANY edge uses a groove, or ALL 4 edges are inset, honor backInset from the rear face.
  // Otherwise (rabbet / overlay / rabbet+overlay / overlay+inset), seat flush at the rear face (0mm).
  const backRearOffset = usesGroove || allInset ? backInset : 0;
  const backRearZ = -D / 2 + backRearOffset;
  const backZ = backRearZ + Tb / 2;
  const backFrontFaceZ = backRearZ + Tb;
  const overlayTrimBack = backRearOffset + Tb;

  return {
    edges,
    usesGroove,
    usesRabbet,
    usesOverlay,
    backRearOffset,
    backZ,
    backFrontFaceZ,
    overlayTrimBack,
  };
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function makeEdgeBanding(
  top: number,
  bottom: number,
  left: number,
  right: number,
): EdgeBanding {
  return {top, bottom, left, right};
}

export function resolveModuleColumns(
  config: CabinetConfig,
): CabinetColumnConfig[] {
  if (config.columns && config.columns.length > 0) {
    return config.columns;
  }
  return [
    createDefaultColumn(0, {
      label: 'Khoang chính',
      shelfCount: config.shelfCount,
      drawerCount: config.drawerCount,
      drawersPosition: config.preset === 'base_kitchen' ? 'top' : 'bottom',
      doorMode: config.doorSwing,
    }),
  ];
}

export function resolveAutoEdgeBanding(
  role: PanelRole,
  baseThickness: number,
  rule: AutoEdgeRuleId,
  isWallCabinet: boolean,
): EdgeBanding {
  if (role === 'back' || role === 'drawer_bottom') {
    return makeEdgeBanding(0, 0, 0, 0);
  }

  const isFront =
    role === 'door_left' ||
    role === 'door_right' ||
    role === 'door_flip_up' ||
    role === 'door_sliding' ||
    role === 'drawer_front' ||
    role === 'corner_filler' ||
    role === 'scribe_filler';

  if (rule === 'all_four_edges') {
    const t = baseThickness;
    return makeEdgeBanding(t, t, t, t);
  }

  const frontEb = rule === 'thick_front_2mm' ? 2.0 : baseThickness;
  const bodyEb = rule === 'thick_front_2mm' ? 1.0 : baseThickness;

  if (isFront) {
    return makeEdgeBanding(frontEb, frontEb, frontEb, frontEb);
  }

  switch (role) {
    case 'side_left':
    case 'side_right':
      return makeEdgeBanding(
        isWallCabinet ? bodyEb : 0,
        isWallCabinet ? bodyEb : 0,
        0,
        bodyEb,
      );
    case 'divider':
      return makeEdgeBanding(0, 0, 0, bodyEb);
    case 'bottom':
    case 'top':
    case 'shelf':
    case 'slanted_shelf':
      return makeEdgeBanding(0, 0, 0, bodyEb);
    case 'stretcher':
      return makeEdgeBanding(0, 0, bodyEb, bodyEb);
    case 'plinth':
      return makeEdgeBanding(bodyEb, bodyEb, bodyEb, bodyEb);
    case 'door_stopper':
      return makeEdgeBanding(bodyEb, bodyEb, 0, 0);
    case 'drawer_side':
    case 'drawer_inner_front':
    case 'drawer_back':
      return makeEdgeBanding(0, 0, bodyEb, 0);
    default:
      return makeEdgeBanding(0, 0, 0, bodyEb);
  }
}

export function transformLocalToRoomWorld(
  localPos: Vec3,
  moduleOriginWorld: Vec3,
  rotRad: number,
): Vec3 {
  const cos = Math.cos(rotRad);
  const sin = Math.sin(rotRad);
  return {
    x: moduleOriginWorld.x + localPos.x * cos + localPos.z * sin,
    y: moduleOriginWorld.y + localPos.y,
    z: moduleOriginWorld.z - localPos.x * sin + localPos.z * cos,
  };
}

export function rotateVectorY(v: Vec3, rotRad: number): Vec3 {
  const cos = Math.cos(rotRad);
  const sin = Math.sin(rotRad);
  return {
    x: v.x * cos + v.z * sin,
    y: v.y,
    z: -v.x * sin + v.z * cos,
  };
}

export function computeModuleWorldOrigin(
  mod: CabinetModule,
  room: RoomConfig,
): Vec3 {
  const W = mod.config.width;
  const D = mod.config.depth;
  const rot = mod.rotationY;

  const spanX = rot === 90 || rot === -90 ? D : W;
  const spanZ = rot === 90 || rot === -90 ? W : D;

  const x = -room.width / 2 + mod.offsetX + spanX / 2;
  const y = mod.elevationY;
  const z = -room.depth / 2 + mod.offsetZ + spanZ / 2;

  return {x, y, z};
}

function findMaterial(
  materials: ProjectMaterial[],
  id: string,
  fallbackIndex = 0,
): ProjectMaterial {
  return (
    materials.find((m) => m.id === id) ??
    materials[fallbackIndex] ??
    DEFAULT_PROJECT_MATERIALS[0]
  );
}

interface BuildPanelArgs {
  localId: string;
  codeSuffix: string;
  name: string;
  role: PanelRole;
  defaultMat: ProjectMaterial;
  thicknessOverride?: number;
  isFront: boolean;
  localPosition: Vec3;
  size3D: Vec3;
  axisMap: Panel['axisMap'];
  animation?: Panel['animation'];
  tiltAngleRad?: number;
  bayIndex?: number;
  leftBoundaryLocalId?: string;
  rightBoundaryLocalId?: string;
  doorStyleOverride?: DoorFaceStyle;
  handleStyleOverride?: HandleStyle;
}

interface ComputedBayLayout {
  index: number;
  col: CabinetColumnConfig;
  bayW: number;
  leftWallX: number;
  rightWallX: number;
  bayCenterX: number;
  leftBoundaryLocalId: string;
  rightBoundaryLocalId: string;
  doorSpanLeftX: number;
  doorSpanRightX: number;
  doorSpanW: number;
  doorSpanCenterX: number;
}

function computeBayLayouts(
  carcassXMin: number,
  carcassXMax: number,
  T: number,
  columns: CabinetColumnConfig[],
  doorOverlay: CabinetConfig['doorOverlay'],
  doorGap: number,
  leftWallT: number = T,
  rightWallT: number = T,
  doorLeftCover: number = 0,
  doorRightCover: number = 0,
): ComputedBayLayout[] {
  const carcassW = Math.max(80, carcassXMax - carcassXMin);
  const innerW = Math.max(80, carcassW - leftWallT - rightWallT);
  const count = columns.length;
  const availW = Math.max(60, innerW - Math.max(0, count - 1) * T);
  const totalRatio = columns.reduce(
    (s, c) => s + Math.max(0.25, c.widthRatio || 1),
    0,
  );

  const bays: ComputedBayLayout[] = [];
  let cursorX = carcassXMin + leftWallT;

  for (let i = 0; i < count; i++) {
    const col = columns[i];
    const ratio = Math.max(0.25, col.widthRatio || 1);
    const bayW =
      i === count - 1
        ? carcassXMax - rightWallT - cursorX
        : round1((availW * ratio) / totalRatio);

    const leftWallX = cursorX;
    const rightWallX = cursorX + bayW;
    const bayCenterX = (leftWallX + rightWallX) / 2;

    const isInset = doorOverlay === 'inset';
    const isHalf = doorOverlay === 'half_overlay';

    // Outer left/right edge of door span for this column
    let doorSpanLeftX: number;
    let doorSpanRightX: number;

    if (isInset) {
      doorSpanLeftX = leftWallX + doorGap;
      doorSpanRightX = rightWallX - doorGap;
    } else {
      const baseLeftX =
        i === 0
          ? isHalf
            ? carcassXMin + leftWallT / 2 + doorGap / 2
            : carcassXMin + doorGap / 2
          : leftWallX - T / 2 + doorGap / 2;
      const baseRightX =
        i === count - 1
          ? isHalf
            ? carcassXMax - rightWallT / 2 - doorGap / 2
            : carcassXMax - doorGap / 2
          : rightWallX + T / 2 - doorGap / 2;

      // Respect integrated scribe filler coverage on outer left/right carcass edges
      doorSpanLeftX =
        i === 0 && doorLeftCover > 0
          ? Math.max(baseLeftX, carcassXMin + doorLeftCover + doorGap)
          : baseLeftX;
      doorSpanRightX =
        i === count - 1 && doorRightCover > 0
          ? Math.min(baseRightX, carcassXMax - doorRightCover - doorGap)
          : baseRightX;
    }

    bays.push({
      index: i,
      col,
      bayW,
      leftWallX,
      rightWallX,
      bayCenterX,
      leftBoundaryLocalId: i === 0 ? 'side_left' : `divider_${i}`,
      rightBoundaryLocalId: i === count - 1 ? 'side_right' : `divider_${i + 1}`,
      doorSpanLeftX,
      doorSpanRightX,
      doorSpanW: Math.max(80, doorSpanRightX - doorSpanLeftX),
      doorSpanCenterX: (doorSpanLeftX + doorSpanRightX) / 2,
    });

    cursorX = rightWallX + T;
  }

  return bays;
}

export function generateModulePanels(
  mod: CabinetModule,
  room: RoomConfig,
  projectMaterials: ProjectMaterial[] = DEFAULT_PROJECT_MATERIALS,
): Panel[] {
  const panels: Panel[] = [];
  const config = mod.config;

  const env = resolveCarcassEnvelope(config);
  const {
    W,
    H,
    D,
    T,
    plinthH,
    leftFillerGap,
    rightFillerGap,
    topFillerGap,
    edgeCoverMode,
    coverAmount,
    carcassXMin,
    carcassXMax,
    carcassW,
    carcassCenterX,
    carcassTopY,
    carcassH,
  } = env;
  const baseStyle =
    config.baseStyle ?? (config.plinthHeight > 0 ? 'plinth' : 'none');
  const baseFrame: BaseFrameConfig = {
    ...DEFAULT_BASE_FRAME,
    ...(config.baseFrame ?? {}),
  };
  const Tb = config.backThickness;
  const doorGap = Math.max(1.5, Math.min(6, config.doorGap ?? 3));
  const grooveDepth = Math.max(4, Math.min(12, config.grooveDepth ?? 8));
  const shelfSetback = Math.max(5, Math.min(80, config.shelfSetback ?? 24));
  const doorStyle = config.doorStyle ?? 'flat';
  const handleStyle = config.handleStyle ?? 'bar';

  const rotRad = (mod.rotationY * Math.PI) / 180;
  const moduleOriginWorld = computeModuleWorldOrigin(mod, room);

  const carcassMat = findMaterial(projectMaterials, config.material, 0);
  const frontMat =
    config.frontFinish === 'same'
      ? carcassMat
      : findMaterial(projectMaterials, config.frontFinish, 2);
  const backMat = findMaterial(
    projectMaterials,
    config.backMaterial || 'back_mdf_9',
    projectMaterials.length - 1,
  );

  const shell = {
    left: config.customShell?.left ?? true,
    right: config.customShell?.right ?? true,
    top: config.customShell?.top ?? true,
    bottom: config.customShell?.bottom ?? true,
    back: config.customShell?.back ?? true,
    plinth: config.customShell?.plinth ?? true,
  };

  const topJoint = config.topJoint ?? 'inset';
  const bottomJoint = config.bottomJoint ?? 'inset';
  const sideToFloor = config.sideToFloor ?? 'none';
  const backPlane = resolveBackPlane(config, shell.back);
  const backEdges = backPlane.edges;
  const backFrontFaceZ = backPlane.backFrontFaceZ;
  const overlayTrimBack = backPlane.overlayTrimBack;
  const rabbetDepth = Math.max(
    4,
    Math.min(Math.max(4, T - 3), config.rabbetDepth ?? 10),
  );

  // Side panels extending down to the floor (Y = 0) covering the plinth
  const leftToFloor =
    shell.left &&
    plinthH > 0 &&
    (sideToFloor === 'both' || sideToFloor === 'left');
  const rightToFloor =
    shell.right &&
    plinthH > 0 &&
    (sideToFloor === 'both' || sideToFloor === 'right');

  const topOverLeft =
    shell.top && (topJoint === 'overlay' || topJoint === 'overlay_left');
  const topOverRight =
    shell.top && (topJoint === 'overlay' || topJoint === 'overlay_right');
  // If a side extends down to the floor over the plinth, the bottom panel sits inset against it
  const botOverLeft =
    !leftToFloor &&
    shell.bottom &&
    (bottomJoint === 'overlay' || bottomJoint === 'overlay_left');
  const botOverRight =
    !rightToFloor &&
    shell.bottom &&
    (bottomJoint === 'overlay' || bottomJoint === 'overlay_right');

  const leftWallT = shell.left ? T : 0;
  const rightWallT = shell.right ? T : 0;
  const topWallT = shell.top ? T : 0;
  const bottomWallT = shell.bottom ? T : 0;
  const innerW = Math.max(80, carcassW - leftWallT - rightWallT);
  const innerH = Math.max(80, carcassH - topWallT - bottomWallT);
  const isWallCab =
    config.preset === 'wall_kitchen' || config.preset === 'wall_flip_up';

  const clampVal = (v: number, lo: number, hi: number) =>
    Math.max(Math.min(lo, hi), Math.min(Math.max(lo, hi), v));

  const pushPanel = (args: BuildPanelArgs) => {
    const customMatId = mod.panelMaterialOverrides?.[args.localId];
    const resolvedMat = customMatId
      ? findMaterial(projectMaterials, customMatId, 0)
      : args.defaultMat;
    const thickness =
      args.thicknessOverride ?? (customMatId ? resolvedMat.thickness : T);

    const manualOverride = mod.manualEdgeOverrides?.[args.localId];
    const edgeBanding =
      manualOverride ??
      resolveAutoEdgeBanding(
        args.role,
        config.edgeBandingThickness,
        config.autoEdgeRule,
        isWallCab,
      );

    const finishedLength = round1(
      args.role === 'back'
        ? Math.max(args.size3D.x, args.size3D.y)
        : args.role === 'drawer_bottom'
          ? Math.max(args.size3D.x, args.size3D.z)
          : args.axisMap.uAxis.y !== 0
            ? args.size3D.y
            : args.axisMap.uAxis.x !== 0
              ? args.size3D.x
              : args.size3D.z,
    );
    const finishedWidth = round1(
      args.role === 'back'
        ? Math.min(args.size3D.x, args.size3D.y)
        : args.role === 'drawer_bottom'
          ? Math.min(args.size3D.x, args.size3D.z)
          : args.axisMap.vAxis.z !== 0
            ? args.size3D.z
            : args.axisMap.vAxis.x !== 0
              ? args.size3D.x
              : args.size3D.y,
    );

    const cutLength = Math.max(
      20,
      round1(finishedLength - edgeBanding.top - edgeBanding.bottom),
    );
    const cutWidth = Math.max(
      20,
      round1(finishedWidth - edgeBanding.left - edgeBanding.right),
    );

    const hasGrain =
      args.role === 'back' || args.role === 'drawer_bottom'
        ? false
        : resolvedMat.hasGrain && config.hasGrain;

    const contourOverride = mod.panelContourOverrides?.[args.localId];
    const customContour =
      contourOverride && contourOverride.points.length >= 3
        ? contourOverride.points.map((pt) => ({
            x: round1(Math.max(0, Math.min(cutLength, pt.x))),
            y: round1(Math.max(0, Math.min(cutWidth, pt.y))),
          }))
        : undefined;

    // Clamped panel movement inside cabinet space W × H × D (never escapes cabinet envelope)
    const homePos: Vec3 = {...args.localPosition};
    const posOffset = mod.panelPositionOverrides?.[args.localId];
    const hasManualPosition = Boolean(
      posOffset &&
        (Math.abs(posOffset.x) > 0.05 ||
          Math.abs(posOffset.y) > 0.05 ||
          Math.abs(posOffset.z) > 0.05),
    );

    const envMinX = -W / 2 + args.size3D.x / 2;
    const envMaxX = W / 2 - args.size3D.x / 2;
    const envMinY = args.size3D.y / 2;
    const envMaxY = H - args.size3D.y / 2;
    const envMinZ = -D / 2 + args.size3D.z / 2;
    const envFrontLimitZ =
      args.isFront || args.role === 'scribe_filler'
        ? Math.max(D / 2, homePos.z + args.size3D.z / 2)
        : D / 2;
    const envMaxZ = envFrontLimitZ - args.size3D.z / 2;

    const finalLocalPos: Vec3 = hasManualPosition
      ? {
          x: round1(clampVal(homePos.x + (posOffset?.x ?? 0), envMinX, envMaxX)),
          y: round1(clampVal(homePos.y + (posOffset?.y ?? 0), envMinY, envMaxY)),
          z: round1(clampVal(homePos.z + (posOffset?.z ?? 0), envMinZ, envMaxZ)),
        }
      : homePos;

    const appliedDx = finalLocalPos.x - homePos.x;
    const appliedDy = finalLocalPos.y - homePos.y;
    const appliedDz = finalLocalPos.z - homePos.z;

    const finalAxisMap: Panel['axisMap'] = {
      ...args.axisMap,
      origin: {...finalLocalPos},
    };

    const finalAnimation = args.animation
      ? {
          ...args.animation,
          pivot: args.animation.pivot
            ? {
                x: args.animation.pivot.x + appliedDx,
                y: args.animation.pivot.y + appliedDy,
                z: args.animation.pivot.z + appliedDz,
              }
            : undefined,
        }
      : undefined;

    panels.push({
      id: `${mod.id}__${args.localId}`,
      localId: args.localId,
      moduleId: mod.id,
      moduleCode: mod.code,
      moduleLabel: mod.label,
      code: `${mod.code}-${args.codeSuffix}`,
      name: args.name,
      role: args.role,
      materialId: resolvedMat.id,
      materialKey: `${resolvedMat.id}_${thickness}`,
      materialLabel: `${resolvedMat.shortLabel} ${thickness}mm`,
      colorHex: resolvedMat.colorHex,
      grainHex: resolvedMat.grainHex,
      roughness: resolvedMat.roughness,
      isFront: args.isFront,
      hasGrain,
      hasManualEdge: Boolean(manualOverride),
      hasCustomMaterial: Boolean(customMatId),
      hasManualPosition,
      homeLocalPosition: homePos,
      thickness,
      finishedLength,
      finishedWidth,
      cutLength,
      cutWidth,
      edgeBanding,
      localPosition: finalLocalPos,
      position: transformLocalToRoomWorld(
        finalLocalPos,
        moduleOriginWorld,
        rotRad,
      ),
      moduleRotationYRad: rotRad,
      moduleOriginWorld,
      size3D: args.size3D,
      tiltAngleRad: args.tiltAngleRad,
      bayIndex: args.bayIndex,
      leftBoundaryLocalId: args.leftBoundaryLocalId,
      rightBoundaryLocalId: args.rightBoundaryLocalId,
      doorStyle: args.isFront ? (args.doorStyleOverride ?? doorStyle) : undefined,
      handleStyle: args.isFront
        ? (args.handleStyleOverride ?? handleStyle)
        : undefined,
      customContour,
      customContourLabel: contourOverride?.presetLabel,
      axisMap: finalAxisMap,
      animation: finalAnimation,
    });
  };

  // 1. Hồi trái & Hồi phải (nằm trong khung carcassXMin..carcassXMax, plinthH..carcassTopY)
  if (shell.left) {
    const leftYMin = leftToFloor ? 0 : plinthH + (botOverLeft ? T : 0);
    const leftYMax = carcassTopY - (topOverLeft ? T : 0);
    const leftH = Math.max(40, leftYMax - leftYMin);
    const leftCenterY = (leftYMin + leftYMax) / 2;
    const leftTrimBack =
      shell.back && backEdges.left === 'overlay' ? overlayTrimBack : 0;
    const leftDepth = Math.max(80, D - leftTrimBack);
    const leftZ = leftTrimBack / 2;
    const leftX = carcassXMin + T / 2;
    pushPanel({
      localId: 'side_left',
      codeSuffix: 'H01',
      name: leftToFloor ? 'Hồi trái (phủ xuống sàn)' : 'Hồi trái',
      role: 'side_left',
      defaultMat: carcassMat,
      thicknessOverride: T,
      isFront: false,
      localPosition: {x: leftX, y: leftCenterY, z: leftZ},
      size3D: {x: T, y: leftH, z: leftDepth},
      axisMap: {
        origin: {x: leftX, y: leftCenterY, z: leftZ},
        uAxis: {x: 0, y: 1, z: 0},
        vAxis: {x: 0, y: 0, z: 1},
        nAxis: {x: 1, y: 0, z: 0},
      },
    });
  }

  if (shell.right) {
    const rightYMin = rightToFloor ? 0 : plinthH + (botOverRight ? T : 0);
    const rightYMax = carcassTopY - (topOverRight ? T : 0);
    const rightH = Math.max(40, rightYMax - rightYMin);
    const rightCenterY = (rightYMin + rightYMax) / 2;
    const rightTrimBack =
      shell.back && backEdges.right === 'overlay' ? overlayTrimBack : 0;
    const rightDepth = Math.max(80, D - rightTrimBack);
    const rightZ = rightTrimBack / 2;
    const rightX = carcassXMax - T / 2;
    pushPanel({
      localId: 'side_right',
      codeSuffix: 'H02',
      name: rightToFloor ? 'Hồi phải (phủ xuống sàn)' : 'Hồi phải',
      role: 'side_right',
      defaultMat: carcassMat,
      thicknessOverride: T,
      isFront: false,
      localPosition: {x: rightX, y: rightCenterY, z: rightZ},
      size3D: {x: T, y: rightH, z: rightDepth},
      axisMap: {
        origin: {x: rightX, y: rightCenterY, z: rightZ},
        uAxis: {x: 0, y: 1, z: 0},
        vAxis: {x: 0, y: 0, z: 1},
        nAxis: {x: -1, y: 0, z: 0},
      },
    });
  }

  // 2. Đáy tủ (hỗ trợ Đáy lọt / Đáy phủ / Phủ trái / Phủ phải)
  const bottomY = plinthH + T / 2;
  if (shell.bottom) {
    const botXMin = carcassXMin + (shell.left && !botOverLeft ? T : 0);
    const botXMax = carcassXMax - (shell.right && !botOverRight ? T : 0);
    const botW = Math.max(40, botXMax - botXMin);
    const botCenterX = (botXMin + botXMax) / 2;
    const botTrimBack =
      shell.back && backEdges.bottom === 'overlay' ? overlayTrimBack : 0;
    const botDepth = Math.max(80, D - botTrimBack);
    const botZ = botTrimBack / 2;
    pushPanel({
      localId: 'bottom',
      codeSuffix: 'D01',
      name:
        botOverLeft && botOverRight
          ? 'Đáy tủ (phủ 2 hồi)'
          : botOverLeft
            ? 'Đáy tủ (phủ trái)'
            : botOverRight
              ? 'Đáy tủ (phủ phải)'
              : 'Đáy tủ',
      role: 'bottom',
      defaultMat: carcassMat,
      thicknessOverride: T,
      isFront: false,
      localPosition: {x: botCenterX, y: bottomY, z: botZ},
      size3D: {x: botW, y: T, z: botDepth},
      axisMap: {
        origin: {x: botCenterX, y: bottomY, z: botZ},
        uAxis: {x: 1, y: 0, z: 0},
        vAxis: {x: 0, y: 0, z: 1},
        nAxis: {x: 0, y: -1, z: 0},
      },
    });
  }

  // 3. Nóc tủ / Thanh giằng nóc (nằm tại carcassTopY - T/2)
  const topY = carcassTopY - T / 2;
  if (shell.top) {
    const topXMin = carcassXMin + (shell.left && !topOverLeft ? T : 0);
    const topXMax = carcassXMax - (shell.right && !topOverRight ? T : 0);
    const topW = Math.max(40, topXMax - topXMin);
    const topCenterX = (topXMin + topXMax) / 2;
    const topTrimBack =
      shell.back && backEdges.top === 'overlay' ? overlayTrimBack : 0;

    if (config.topStyle === 'stretchers') {
      const stretcherDepth = Math.min(STRETCHER_DEPTH, Math.max(70, D / 4));
      const frontStretcherZ =
        handleStyle === 'gola'
          ? D / 2 - 24 - stretcherDepth / 2
          : D / 2 - stretcherDepth / 2;
      const backStretcherZ = -D / 2 + topTrimBack + stretcherDepth / 2;
      pushPanel({
        localId: 'stretcher_front',
        codeSuffix: 'N01',
        name: 'Thanh giằng nóc trước',
        role: 'stretcher',
        defaultMat: carcassMat,
        thicknessOverride: T,
        isFront: false,
        localPosition: {x: topCenterX, y: topY, z: frontStretcherZ},
        size3D: {x: topW, y: T, z: stretcherDepth},
        axisMap: {
          origin: {x: topCenterX, y: topY, z: frontStretcherZ},
          uAxis: {x: 1, y: 0, z: 0},
          vAxis: {x: 0, y: 0, z: 1},
          nAxis: {x: 0, y: -1, z: 0},
        },
      });
      pushPanel({
        localId: 'stretcher_back',
        codeSuffix: 'N02',
        name: 'Thanh giằng nóc sau',
        role: 'stretcher',
        defaultMat: carcassMat,
        thicknessOverride: T,
        isFront: false,
        localPosition: {x: topCenterX, y: topY, z: backStretcherZ},
        size3D: {x: topW, y: T, z: stretcherDepth},
        axisMap: {
          origin: {x: topCenterX, y: topY, z: backStretcherZ},
          uAxis: {x: 1, y: 0, z: 0},
          vAxis: {x: 0, y: 0, z: 1},
          nAxis: {x: 0, y: -1, z: 0},
        },
      });
    } else {
      const topDepth = Math.max(80, D - topTrimBack);
      const topZ = topTrimBack / 2;
      pushPanel({
        localId: 'top',
        codeSuffix: 'N01',
        name:
          topJoint === 'overlay'
            ? 'Nóc tủ (phủ 2 hồi)'
            : topJoint === 'overlay_left'
              ? 'Nóc tủ (phủ trái)'
              : topJoint === 'overlay_right'
                ? 'Nóc tủ (phủ phải)'
                : 'Nóc tủ (lọt hồi)',
        role: 'top',
        defaultMat: carcassMat,
        thicknessOverride: T,
        isFront: false,
        localPosition: {x: topCenterX, y: topY, z: topZ},
        size3D: {x: topW, y: T, z: topDepth},
        axisMap: {
          origin: {x: topCenterX, y: topY, z: topZ},
          uAxis: {x: 1, y: 0, z: 0},
          vAxis: {x: 0, y: 0, z: 1},
          nAxis: {x: 0, y: -1, z: 0},
        },
      });
    }
  }

  // 4. Khung chân tủ: Khung chân gỗ có kết cấu HOẶC Len kẹp chân tăng nhựa
  const plinthRecess = Math.max(
    0,
    Math.min(Math.max(0, D - 100), config.plinthRecess ?? 40),
  );
  if (plinthH > 0 && baseStyle === 'plinth' && shell.plinth) {
    const isDetachableBox = baseFrame.woodFrameMode === 'detachable_box';
    const hasSideRails = isDetachableBox || baseFrame.woodSideRails;
    const plinthXMin = carcassXMin + (leftToFloor ? T : 0);
    const plinthXMax = carcassXMax - (rightToFloor ? T : 0);
    const plinthSpanW = Math.max(40, plinthXMax - plinthXMin);
    const plinthCenterX = (plinthXMin + plinthXMax) / 2;

    const plinthZFront = D / 2 - plinthRecess - T / 2;
    const plinthZBack = -D / 2 + 20 + T / 2;
    const barCount = Math.max(
      isDetachableBox ? 2 : 1,
      Math.min(4, Math.round(config.plinthBarCount ?? 2)),
    );

    const railZs: number[] = [];
    if (barCount === 1) {
      railZs.push(plinthZFront);
    } else {
      for (let i = 0; i < barCount; i++) {
        const ratio = i / (barCount - 1);
        railZs.push(plinthZFront - ratio * (plinthZFront - plinthZBack));
      }
    }

    railZs.forEach((rz, idx) => {
      const isFrontRail = idx === 0;
      const isBackRail = idx === railZs.length - 1 && railZs.length > 1;
      const railName = isFrontRail
        ? isDetachableBox
          ? 'Thanh trước khung chân gỗ'
          : 'Len chân gỗ trước'
        : isBackRail
          ? 'Thanh sau khung chân gỗ'
          : `Thanh đỡ chân gỗ giữa #${idx}`;
      const localId = isFrontRail
        ? 'plinth_front'
        : isBackRail
          ? 'plinth_back'
          : `plinth_mid_${idx}`;
      pushPanel({
        localId,
        codeSuffix: `L0${idx + 1}`,
        name: railName,
        role: 'plinth',
        defaultMat: carcassMat,
        thicknessOverride: T,
        isFront: false,
        localPosition: {x: plinthCenterX, y: plinthH / 2, z: rz},
        size3D: {x: plinthSpanW, y: plinthH, z: T},
        axisMap: {
          origin: {x: plinthCenterX, y: plinthH / 2, z: rz},
          uAxis: {x: 1, y: 0, z: 0},
          vAxis: {x: 0, y: 1, z: 0},
          nAxis: {x: 0, y: 0, z: isBackRail ? 1 : -1},
        },
      });
    });

    const braceClearDepth = plinthZFront - T / 2 - (plinthZBack + T / 2);
    const braceCenterZ = (plinthZFront + plinthZBack) / 2;

    // Outer left/right closed box side rails for structural wooden plinth frame
    if (hasSideRails && braceClearDepth >= 40) {
      if (!leftToFloor) {
        const sideRailX = plinthXMin + T / 2;
        pushPanel({
          localId: 'plinth_side_left',
          codeSuffix: 'L-T',
          name: 'Hông khung chân gỗ trái',
          role: 'plinth',
          defaultMat: carcassMat,
          thicknessOverride: T,
          isFront: false,
          localPosition: {x: sideRailX, y: plinthH / 2, z: braceCenterZ},
          size3D: {x: T, y: plinthH, z: braceClearDepth},
          axisMap: {
            origin: {x: sideRailX, y: plinthH / 2, z: braceCenterZ},
            uAxis: {x: 0, y: 0, z: 1},
            vAxis: {x: 0, y: 1, z: 0},
            nAxis: {x: 1, y: 0, z: 0},
          },
        });
      }
      if (!rightToFloor) {
        const sideRailX = plinthXMax - T / 2;
        pushPanel({
          localId: 'plinth_side_right',
          codeSuffix: 'L-P',
          name: 'Hông khung chân gỗ phải',
          role: 'plinth',
          defaultMat: carcassMat,
          thicknessOverride: T,
          isFront: false,
          localPosition: {x: sideRailX, y: plinthH / 2, z: braceCenterZ},
          size3D: {x: T, y: plinthH, z: braceClearDepth},
          axisMap: {
            origin: {x: sideRailX, y: plinthH / 2, z: braceCenterZ},
            uAxis: {x: 0, y: 0, z: 1},
            vAxis: {x: 0, y: 1, z: 0},
            nAxis: {x: -1, y: 0, z: 0},
          },
        });
      }
    }

    // Internal perpendicular wooden plinth cross-braces (automatically notched at mid-rails!)
    const crossCount = Math.max(
      0,
      Math.min(4, Math.round(config.plinthCrossBraces ?? 0)),
    );
    if (crossCount > 0 && braceClearDepth >= 40) {
      const innerStart =
        plinthXMin + (hasSideRails && !leftToFloor ? T : 0) + T / 2;
      const innerEnd =
        plinthXMax - (hasSideRails && !rightToFloor ? T : 0) - T / 2;
      const braceXs: number[] = [];
      if (hasSideRails) {
        // Distribute strictly inside the outer box side rails
        for (let i = 0; i < crossCount; i++) {
          const ratio = (i + 1) / (crossCount + 1);
          braceXs.push(innerStart + ratio * Math.max(0, innerEnd - innerStart));
        }
      } else if (crossCount === 1) {
        braceXs.push(plinthCenterX);
      } else {
        for (let i = 0; i < crossCount; i++) {
          const ratio = i / (crossCount - 1);
          braceXs.push(innerStart + ratio * Math.max(0, innerEnd - innerStart));
        }
      }

      braceXs.forEach((bx, idx) => {
        pushPanel({
          localId: `plinth_brace_${idx + 1}`,
          codeSuffix: `LX${idx + 1}`,
          name: `Thanh chống sâu khung chân #${idx + 1}`,
          role: 'plinth',
          defaultMat: carcassMat,
          thicknessOverride: T,
          isFront: false,
          localPosition: {x: bx, y: plinthH / 2, z: braceCenterZ},
          size3D: {x: T, y: plinthH, z: braceClearDepth},
          axisMap: {
            origin: {x: bx, y: plinthH / 2, z: braceCenterZ},
            uAxis: {x: 0, y: 0, z: 1},
            vAxis: {x: 0, y: 1, z: 0},
            nAxis: {x: 1, y: 0, z: 0},
          },
        });
      });
    }
  } else if (
    plinthH > 0 &&
    baseStyle === 'legs' &&
    baseFrame.plasticFrontKickplate
  ) {
    // Removable clip-on front kickplate for ABS plastic adjustable legs
    const kickXMin = carcassXMin + (leftToFloor ? T : 0);
    const kickXMax = carcassXMax - (rightToFloor ? T : 0);
    const kickW = Math.max(40, kickXMax - kickXMin);
    const kickCenterX = (kickXMin + kickXMax) / 2;
    const kickZ = D / 2 - plinthRecess - T / 2;
    pushPanel({
      localId: 'plinth_front_clip',
      codeSuffix: 'LP1',
      name: 'Len che mặt trước (kẹp chân tăng nhựa)',
      role: 'plinth',
      defaultMat: frontMat,
      thicknessOverride: T,
      isFront: false,
      localPosition: {x: kickCenterX, y: plinthH / 2, z: kickZ},
      size3D: {x: kickW, y: plinthH, z: T},
      axisMap: {
        origin: {x: kickCenterX, y: plinthH / 2, z: kickZ},
        uAxis: {x: 1, y: 0, z: 0},
        vAxis: {x: 0, y: 1, z: 0},
        nAxis: {x: 0, y: 0, z: -1},
      },
    });
  }

  // 5. Hậu tủ (nằm trong carcassXMin..carcassXMax, plinthH..carcassTopY)
  if (shell.back) {
    const edgeSpan = (mode: BackEdgeConfig['left'], hasWall: boolean) => {
      if (!hasWall) return 0; // extends to outer face when carcass wall absent
      if (mode === 'overlay') return 0; // extends all the way to outer face
      if (mode === 'rabbet') return Math.max(0, T - Math.max(1, rabbetDepth - 1));
      if (mode === 'groove') return Math.max(0, T - Math.max(1, grooveDepth - 1));
      return T + 0.5; // inset inside clear cavity (0.5mm assembly clearance per side)
    };

    const backXMin = carcassXMin + edgeSpan(backEdges.left, shell.left);
    const backXMax = carcassXMax - edgeSpan(backEdges.right, shell.right);
    const backYMin = plinthH + edgeSpan(backEdges.bottom, shell.bottom);
    const backYMax = carcassTopY - edgeSpan(backEdges.top, shell.top);

    const backW = Math.max(40, round1(backXMax - backXMin));
    const backH = Math.max(40, round1(backYMax - backYMin));
    const backCenterX = (backXMin + backXMax) / 2;
    const backCenterY = (backYMin + backYMax) / 2;
    const backZ = backPlane.backZ;

    const resolvedPreset = detectBackMountPreset(backEdges);
    const backLabel =
      resolvedPreset === 'rabbet'
        ? 'Hậu tủ chành hèm'
        : resolvedPreset === 'overlay_full'
          ? 'Hậu tủ phủ toàn phần'
          : resolvedPreset === 'overlay_left'
            ? 'Hậu tủ phủ trái'
            : resolvedPreset === 'overlay_right'
              ? 'Hậu tủ phủ phải'
              : resolvedPreset === 'inset'
                ? 'Hậu tủ lọt lòng'
                : resolvedPreset === 'custom'
                  ? 'Hậu tủ tùy biến 4 cạnh'
                  : 'Hậu tủ lùa rãnh';

    pushPanel({
      localId: 'back',
      codeSuffix: 'HAU',
      name: backLabel,
      role: 'back',
      defaultMat: backMat,
      thicknessOverride: Tb,
      isFront: false,
      localPosition: {x: backCenterX, y: backCenterY, z: backZ},
      size3D: {x: backW, y: backH, z: Tb},
      axisMap: {
        origin: {x: backCenterX, y: backCenterY, z: backZ},
        uAxis: backH >= backW ? {x: 0, y: 1, z: 0} : {x: 1, y: 0, z: 0},
        vAxis: backH >= backW ? {x: 1, y: 0, z: 0} : {x: 0, y: 1, z: 0},
        nAxis: {x: 0, y: 0, z: 1},
      },
    });
  }

  // 6. Multi-Column Vertical Dividers (MelaminaPRO Bay Builder)
  const columns = resolveModuleColumns(config);
  const doorLeftCover = leftFillerGap > 0 ? coverAmount : 0;
  const doorRightCover = rightFillerGap > 0 ? coverAmount : 0;
  const doorTopCover = topFillerGap > 0 ? coverAmount : 0;
  const bays = computeBayLayouts(
    carcassXMin,
    carcassXMax,
    T,
    columns,
    config.doorOverlay,
    doorGap,
    leftWallT,
    rightWallT,
    doorLeftCover,
    doorRightCover,
  );
  const dividerDepth = shell.back
    ? Math.max(80, D / 2 - backFrontFaceZ - 2)
    : D;
  const dividerZ = shell.back ? backFrontFaceZ + 2 + dividerDepth / 2 : 0;

  for (let i = 0; i < bays.length - 1; i++) {
    const divX = bays[i].rightWallX + T / 2;
    const divY = plinthH + bottomWallT + innerH / 2;
    pushPanel({
      localId: `divider_${i + 1}`,
      codeSuffix: `V0${i + 1}`,
      name: `Vách ngăn đứng #${i + 1}`,
      role: 'divider',
      defaultMat: carcassMat,
      thicknessOverride: T,
      isFront: false,
      localPosition: {x: divX, y: divY, z: dividerZ},
      size3D: {x: T, y: innerH, z: dividerDepth},
      axisMap: {
        origin: {x: divX, y: divY, z: dividerZ},
        uAxis: {x: 0, y: 1, z: 0},
        vAxis: {x: 0, y: 0, z: 1},
        nAxis: {x: 1, y: 0, z: 0},
      },
    });
  }

  // 7. Build each column independently
  let shelfSeq = 1;
  let drawerSeq = 1;
  let doorSeq = 1;

  for (const bay of bays) {
    const {
      index: bayIdx,
      col,
      bayW,
      bayCenterX,
      leftBoundaryLocalId,
      rightBoundaryLocalId,
      doorSpanLeftX,
      doorSpanRightX,
      doorSpanW,
      doorSpanCenterX,
    } = bay;

    const colPrefix = bays.length > 1 ? `K${bayIdx + 1}-` : '';
    const isSingleBay = bays.length === 1;
    const idPrefix = isSingleBay ? '' : `c${bayIdx + 1}_`;

    const drawerCount = Math.max(0, Math.min(6, Math.floor(col.drawerCount)));
    const shelfCount = Math.max(0, Math.min(8, Math.floor(col.shelfCount)));
    const loftH =
      col.topLoftHeight > 120 && innerH > col.topLoftHeight + 360
        ? col.topLoftHeight
        : 0;
    const nicheH =
      col.applianceNicheHeight > 220 && innerH > col.applianceNicheHeight + 350
        ? col.applianceNicheHeight
        : 0;

    // 7a. Top Loft / Maletero fixed divider shelf
    let bayUsableTopY = carcassTopY - topWallT;
    if (loftH > 0) {
      const loftY = carcassTopY - topWallT - loftH - T / 2;
      const loftClearDepth = Math.max(120, D / 2 - backFrontFaceZ - 12);
      const loftZ = backFrontFaceZ + 2 + loftClearDepth / 2;
      const loftDepth = loftClearDepth;
      pushPanel({
        localId: `${idPrefix}loft_shelf`,
        codeSuffix: `${colPrefix}ML${bayIdx + 1}`,
        name: `${bays.length > 1 ? `K${bayIdx + 1} · ` : ''}Đợt tầng trên (Maletero)`,
        role: 'shelf',
        defaultMat: carcassMat,
        thicknessOverride: T,
        isFront: false,
        bayIndex: bayIdx,
        leftBoundaryLocalId,
        rightBoundaryLocalId,
        localPosition: {x: bayCenterX, y: loftY, z: loftZ},
        size3D: {x: bayW, y: T, z: loftDepth},
        axisMap: {
          origin: {x: bayCenterX, y: loftY, z: loftZ},
          uAxis: {x: 1, y: 0, z: 0},
          vAxis: {x: 0, y: 0, z: 1},
          nAxis: {x: 0, y: -1, z: 0},
        },
      });
      bayUsableTopY = loftY - T / 2;
    }

    // 7b. Partition vertical zones inside this column
    const isDrawerOnly =
      drawerCount > 0 &&
      col.doorMode === 'none' &&
      shelfCount === 0 &&
      nicheH === 0 &&
      !col.hasHangingRod;

    const drawersAtTop =
      col.drawersPosition === 'top' && !isDrawerOnly && nicheH === 0;

    let drawerZoneH = 0;
    if (drawerCount > 0) {
      if (isDrawerOnly) {
        drawerZoneH = loftH > 0 ? bayUsableTopY - plinthH : carcassH;
      } else if (nicheH > 0) {
        drawerZoneH = Math.min(carcassH * 0.36, drawerCount * 290);
      } else if (config.preset === 'base_kitchen' || config.preset === 'shoe_cabinet') {
        drawerZoneH = Math.min(carcassH * 0.45, drawerCount * 175);
      } else {
        drawerZoneH = Math.min((bayUsableTopY - plinthH) * 0.48, drawerCount * 195);
      }
    }

    // Appliance niche bounds (for oven/microwave tower)
    let nicheBottomY = 0;
    let nicheTopY = 0;
    if (nicheH > 0) {
      nicheBottomY = plinthH + Math.max(T, drawerZoneH);
      nicheTopY = Math.min(bayUsableTopY - 220, nicheBottomY + nicheH);

      const sepDepth = Math.max(120, D / 2 - backFrontFaceZ - 8);
      const sepZ = backFrontFaceZ + 2 + sepDepth / 2;

      // Support shelf under oven
      if (drawerCount > 0) {
        pushPanel({
          localId: `${idPrefix}niche_bottom`,
          codeSuffix: `${colPrefix}LN1`,
          name: 'Đợt đỡ thiết bị (Lò nướng)',
          role: 'shelf',
          defaultMat: carcassMat,
          thicknessOverride: T,
          isFront: false,
          bayIndex: bayIdx,
          leftBoundaryLocalId,
          rightBoundaryLocalId,
          localPosition: {x: bayCenterX, y: nicheBottomY, z: sepZ},
          size3D: {x: bayW, y: T, z: sepDepth},
          axisMap: {
            origin: {x: bayCenterX, y: nicheBottomY, z: sepZ},
            uAxis: {x: 1, y: 0, z: 0},
            vAxis: {x: 0, y: 0, z: 1},
            nAxis: {x: 0, y: -1, z: 0},
          },
        });
      }

      // Top shelf above oven
      pushPanel({
        localId: `${idPrefix}niche_top`,
        codeSuffix: `${colPrefix}LN2`,
        name: 'Đợt trần hộc thiết bị',
        role: 'shelf',
        defaultMat: carcassMat,
        thicknessOverride: T,
        isFront: false,
        bayIndex: bayIdx,
        leftBoundaryLocalId,
        rightBoundaryLocalId,
        localPosition: {x: bayCenterX, y: nicheTopY, z: sepZ},
        size3D: {x: bayW, y: T, z: sepDepth},
        axisMap: {
          origin: {x: bayCenterX, y: nicheTopY, z: sepZ},
          uAxis: {x: 1, y: 0, z: 0},
          vAxis: {x: 0, y: 0, z: 1},
          nAxis: {x: 0, y: -1, z: 0},
        },
      });
    }

    // Door & Shelf zones
    const doorZoneBottomY =
      nicheH > 0
        ? nicheTopY
        : drawerCount > 0 && !drawersAtTop && !isDrawerOnly
          ? plinthH + drawerZoneH
          : plinthH;

    const doorZoneTopY =
      drawerCount > 0 && drawersAtTop && !isDrawerOnly
        ? carcassTopY - drawerZoneH
        : carcassTopY;

    const doorZoneH = Math.max(0, doorZoneTopY - doorZoneBottomY);

    // Horizontal divider between drawer zone & main zone (when no niche)
    if (drawerCount > 0 && !isDrawerOnly && nicheH === 0 && doorZoneH > 120) {
      const sepY = drawersAtTop ? doorZoneTopY : doorZoneBottomY;
      const sepDepth = Math.max(120, D / 2 - backFrontFaceZ - 22);
      const sepZ = backFrontFaceZ + 2 + sepDepth / 2;
      pushPanel({
        localId: `${idPrefix}divider_drawer_zone`,
        codeSuffix: `${colPrefix}NG0`,
        name: `${bays.length > 1 ? `K${bayIdx + 1} · ` : ''}Đợt ngăn khoang kéo`,
        role: 'shelf',
        defaultMat: carcassMat,
        thicknessOverride: T,
        isFront: false,
        bayIndex: bayIdx,
        leftBoundaryLocalId,
        rightBoundaryLocalId,
        localPosition: {x: bayCenterX, y: sepY, z: sepZ},
        size3D: {x: bayW, y: T, z: sepDepth},
        axisMap: {
          origin: {x: bayCenterX, y: sepY, z: sepZ},
          uAxis: {x: 1, y: 0, z: 0},
          vAxis: {x: 0, y: 0, z: 1},
          nAxis: {x: 0, y: -1, z: 0},
        },
      });
    }

    // 7c. Shelves (standard or slanted 18° Zapatera shoe shelves)
    const shelfUsableBottom =
      nicheH > 0
        ? nicheTopY + T / 2
        : drawerCount > 0 && !drawersAtTop && !isDrawerOnly
          ? doorZoneBottomY + T / 2
          : plinthH + T;

    const shelfUsableTop =
      drawerCount > 0 && drawersAtTop && !isDrawerOnly
        ? doorZoneTopY - T / 2
        : bayUsableTopY;

    const shelfSpanH = shelfUsableTop - shelfUsableBottom;

    if (shelfCount > 0 && shelfSpanH > 120) {
      const shelfDepth = Math.max(
        110,
        D / 2 - backFrontFaceZ - (col.slantedShelves ? 28 : shelfSetback),
      );
      const shelfZ = backFrontFaceZ + 4 + shelfDepth / 2;
      const step = shelfSpanH / (shelfCount + 1);

      for (let i = 0; i < shelfCount; i++) {
        const sy = shelfUsableBottom + step * (i + 1);
        const sNum = shelfSeq++;
        pushPanel({
          localId: `${idPrefix}shelf_${i + 1}`,
          codeSuffix: `${colPrefix}DT${sNum}`,
          name: col.slantedShelves
            ? `${bays.length > 1 ? `K${bayIdx + 1} · ` : ''}Đợt giày nghiêng #${i + 1}`
            : `${bays.length > 1 ? `K${bayIdx + 1} · ` : ''}Đợt tủ #${i + 1}`,
          role: col.slantedShelves ? 'slanted_shelf' : 'shelf',
          defaultMat: carcassMat,
          thicknessOverride: T,
          isFront: false,
          bayIndex: bayIdx,
          leftBoundaryLocalId,
          rightBoundaryLocalId,
          tiltAngleRad: col.slantedShelves ? SLANTED_SHELF_RAD : undefined,
          localPosition: {x: bayCenterX, y: sy, z: shelfZ},
          size3D: {x: bayW, y: T, z: shelfDepth},
          axisMap: {
            origin: {x: bayCenterX, y: sy, z: shelfZ},
            uAxis: {x: 1, y: 0, z: 0},
            vAxis: {x: 0, y: 0, z: 1},
            nAxis: {x: 0, y: -1, z: 0},
          },
        });
      }
    }

    // 7d. Drawers inside this column
    if (drawerCount > 0 && drawerZoneH >= 100) {
      const sideClearance = config.slideType === 'side_mount' ? 13 : 5;
      const boxOuterW = Math.max(100, bayW - 2 * sideClearance);
      const boxInnerW = Math.max(60, boxOuterW - 2 * T);
      const maxBoxDepth = D / 2 - backFrontFaceZ - 35;
      const boxDepth = Math.max(
        200,
        Math.min(500, Math.floor(maxBoxDepth / 50) * 50),
      );

      // If handleStyle === 'gola', leave top Gola recess on base drawer stacks
      const hasTopGolaTrim =
        handleStyle === 'gola' &&
        (drawersAtTop || isDrawerOnly) &&
        !isWallCab &&
        loftH === 0;
      const effectiveDrawerZoneH = hasTopGolaTrim
        ? Math.max(90, drawerZoneH - GOLA_GAP_MM)
        : drawerZoneH;

      const slotH = effectiveDrawerZoneH / drawerCount;
      const boxH = Math.max(
        65,
        Math.min(
          200,
          round1(slotH - (config.slideType === 'undermount' ? 48 : 38)),
        ),
      );
      const pullDistance = Math.round(boxDepth * 0.72);

      // For internal drawers behind a door (like wardrobe), make fronts inset inside bay
      const isInternalWardrobeDrawer =
        col.doorMode !== 'none' &&
        (config.preset === 'wardrobe' || config.preset === 'closet_3bay') &&
        !drawersAtTop &&
        nicheH === 0;

      const drwFrontW = isInternalWardrobeDrawer
        ? bayW - 2 * doorGap
        : doorSpanW;

      const drwFrontZ =
        config.doorOverlay === 'inset' || isInternalWardrobeDrawer
          ? D / 2 - T / 2 - 2
          : D / 2 + 2 + T / 2;

      const drawerBaseStart = drawersAtTop
        ? carcassTopY - drawerZoneH
        : plinthH;

      const golaBetweenGap =
        handleStyle === 'gola' && !isInternalWardrobeDrawer ? 16 : 0;

      for (let i = 0; i < drawerCount; i++) {
        const dNum = drawerSeq++;
        const slotCenterY = drawerBaseStart + slotH * (i + 0.5);
        const frontH = Math.max(
          75,
          slotH - doorGap - (i < drawerCount - 1 ? golaBetweenGap * 0.5 : 0),
        );
        const boxCenterY =
          slotCenterY - (config.slideType === 'undermount' ? 4 : 6);
        const boxCenterZ =
          (config.doorOverlay === 'inset' || isInternalWardrobeDrawer
            ? D / 2 - T - 6
            : D / 2 - 6) -
          boxDepth / 2;

        const anim: Panel['animation'] = {
          kind: 'drawer',
          pullDistance,
          drawerIndex: i,
        };

        const drwCenterX = isInternalWardrobeDrawer
          ? bayCenterX
          : doorSpanCenterX;

        pushPanel({
          localId: `${idPrefix}drawer_${i + 1}_front`,
          codeSuffix: `MK${dNum}`,
          name: `${bays.length > 1 ? `K${bayIdx + 1} · ` : ''}Mặt ngăn kéo #${i + 1}`,
          role: 'drawer_front',
          defaultMat: frontMat,
          thicknessOverride: T,
          isFront: true,
          bayIndex: bayIdx,
          leftBoundaryLocalId,
          rightBoundaryLocalId,
          localPosition: {x: drwCenterX, y: slotCenterY, z: drwFrontZ},
          size3D: {x: drwFrontW, y: frontH, z: T},
          animation: anim,
          axisMap: {
            origin: {x: drwCenterX, y: slotCenterY, z: drwFrontZ},
            uAxis: {x: 1, y: 0, z: 0},
            vAxis: {x: 0, y: 1, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });

        pushPanel({
          localId: `${idPrefix}drawer_${i + 1}_side_l`,
          codeSuffix: `HK${dNum}L`,
          name: `Hồi kéo #${dNum} (Trái)`,
          role: 'drawer_side',
          defaultMat: carcassMat,
          thicknessOverride: T,
          isFront: false,
          bayIndex: bayIdx,
          leftBoundaryLocalId,
          rightBoundaryLocalId,
          localPosition: {
            x: bayCenterX - boxOuterW / 2 + T / 2,
            y: boxCenterY,
            z: boxCenterZ,
          },
          size3D: {x: T, y: boxH, z: boxDepth},
          animation: anim,
          axisMap: {
            origin: {
              x: bayCenterX - boxOuterW / 2 + T / 2,
              y: boxCenterY,
              z: boxCenterZ,
            },
            uAxis: {x: 0, y: 0, z: 1},
            vAxis: {x: 0, y: 1, z: 0},
            nAxis: {x: 1, y: 0, z: 0},
          },
        });

        pushPanel({
          localId: `${idPrefix}drawer_${i + 1}_side_r`,
          codeSuffix: `HK${dNum}R`,
          name: `Hồi kéo #${dNum} (Phải)`,
          role: 'drawer_side',
          defaultMat: carcassMat,
          thicknessOverride: T,
          isFront: false,
          bayIndex: bayIdx,
          leftBoundaryLocalId,
          rightBoundaryLocalId,
          localPosition: {
            x: bayCenterX + boxOuterW / 2 - T / 2,
            y: boxCenterY,
            z: boxCenterZ,
          },
          size3D: {x: T, y: boxH, z: boxDepth},
          animation: anim,
          axisMap: {
            origin: {
              x: bayCenterX + boxOuterW / 2 - T / 2,
              y: boxCenterY,
              z: boxCenterZ,
            },
            uAxis: {x: 0, y: 0, z: 1},
            vAxis: {x: 0, y: 1, z: 0},
            nAxis: {x: -1, y: 0, z: 0},
          },
        });

        pushPanel({
          localId: `${idPrefix}drawer_${i + 1}_inner_front`,
          codeSuffix: `TK${dNum}T`,
          name: `Thành trước hộp kéo #${dNum}`,
          role: 'drawer_inner_front',
          defaultMat: carcassMat,
          thicknessOverride: T,
          isFront: false,
          bayIndex: bayIdx,
          localPosition: {
            x: bayCenterX,
            y: boxCenterY,
            z: boxCenterZ + boxDepth / 2 - T / 2,
          },
          size3D: {x: boxInnerW, y: boxH, z: T},
          animation: anim,
          axisMap: {
            origin: {
              x: bayCenterX,
              y: boxCenterY,
              z: boxCenterZ + boxDepth / 2 - T / 2,
            },
            uAxis: {x: 1, y: 0, z: 0},
            vAxis: {x: 0, y: 1, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });

        pushPanel({
          localId: `${idPrefix}drawer_${i + 1}_back`,
          codeSuffix: `TK${dNum}S`,
          name: `Hậu hộp kéo #${dNum}`,
          role: 'drawer_back',
          defaultMat: carcassMat,
          thicknessOverride: T,
          isFront: false,
          bayIndex: bayIdx,
          localPosition: {
            x: bayCenterX,
            y: boxCenterY,
            z: boxCenterZ - boxDepth / 2 + T / 2,
          },
          size3D: {x: boxInnerW, y: boxH, z: T},
          animation: anim,
          axisMap: {
            origin: {
              x: bayCenterX,
              y: boxCenterY,
              z: boxCenterZ - boxDepth / 2 + T / 2,
            },
            uAxis: {x: 1, y: 0, z: 0},
            vAxis: {x: 0, y: 1, z: 0},
            nAxis: {x: 0, y: 0, z: 1},
          },
        });

        const bottomRecess = config.slideType === 'undermount' ? 12 : 6;
        const drwBottomW = boxInnerW + 12;
        const drwBottomD = boxDepth - 2 * T + 12;
        pushPanel({
          localId: `${idPrefix}drawer_${i + 1}_bottom`,
          codeSuffix: `DK${dNum}`,
          name: `Đáy ngăn kéo #${dNum}`,
          role: 'drawer_bottom',
          defaultMat: backMat,
          thicknessOverride: Tb,
          isFront: false,
          bayIndex: bayIdx,
          localPosition: {
            x: bayCenterX,
            y: boxCenterY - boxH / 2 + bottomRecess + Tb / 2,
            z: boxCenterZ,
          },
          size3D: {x: drwBottomW, y: Tb, z: drwBottomD},
          animation: anim,
          axisMap: {
            origin: {
              x: bayCenterX,
              y: boxCenterY - boxH / 2 + bottomRecess + Tb / 2,
              z: boxCenterZ,
            },
            uAxis: {x: 1, y: 0, z: 0},
            vAxis: {x: 0, y: 0, z: 1},
            nAxis: {x: 0, y: 1, z: 0},
          },
        });
      }
    }

    // 7e. Doors for this column (including Blind Corner Filler, Flip-Up, Left, Right, Double)
    const isWardrobeFullDoor =
      col.doorMode !== 'none' &&
      (config.preset === 'wardrobe' || config.preset === 'closet_3bay') &&
      nicheH === 0;

    const effDoorBottomY = isWardrobeFullDoor ? plinthH : doorZoneBottomY;
    const rawEffDoorTopY = isWardrobeFullDoor ? carcassTopY : doorZoneTopY;
    const effDoorTopY =
      config.doorOverlay !== 'inset' &&
      doorTopCover > 0 &&
      rawEffDoorTopY >= carcassTopY - 2
        ? rawEffDoorTopY - doorTopCover - doorGap / 2
        : rawEffDoorTopY;
    const effDoorZoneH = Math.max(0, effDoorTopY - effDoorBottomY);

    if (col.doorMode !== 'none' && effDoorZoneH >= 150) {
      const colDoorOverlay: DoorOverlayType =
        col.doorOverlay ?? config.doorOverlay;
      const colDoorStyle: DoorFaceStyle = col.doorStyle ?? doorStyle;
      const isInset = colDoorOverlay === 'inset';
      const doorZ = isInset ? D / 2 - T / 2 - 1 : D / 2 + 2 + T / 2;

      const hasTopGolaCut =
        handleStyle === 'gola' &&
        !isWallCab &&
        !drawersAtTop &&
        rawEffDoorTopY >= carcassTopY - 2 &&
        col.doorMode !== 'flip_up' &&
        col.doorMode !== 'sliding_2' &&
        col.doorMode !== 'sliding_3' &&
        nicheH === 0 &&
        carcassTopY <= 1200;

      const golaTrim = hasTopGolaCut ? GOLA_GAP_MM : 0;

      const rawDoorH = isInset
        ? effDoorZoneH - (drawerCount > 0 && !isWardrobeFullDoor ? T : 2 * T) - 2 * doorGap
        : effDoorZoneH - doorGap;
      const doorHeight = Math.max(120, rawDoorH - golaTrim);

      const rawDoorCenterY = isInset
        ? (effDoorBottomY +
            (drawerCount > 0 && !drawersAtTop && !isWardrobeFullDoor ? T / 2 : T) +
            effDoorTopY -
            (drawerCount > 0 && drawersAtTop && !isWardrobeFullDoor ? T / 2 : T)) /
          2
        : (effDoorBottomY + effDoorTopY) / 2;
      const doorCenterY = rawDoorCenterY - golaTrim / 2;

      // Blind corner filler panel (Tủ góc chữ L)
      const blindW =
        col.blindFillerWidth && col.blindFillerWidth > 120
          ? Math.min(doorSpanW - 260, col.blindFillerWidth)
          : 0;

      // Recalculate X span if column overrides doorOverlay vs cabinet default
      let activeDoorLeftX = doorSpanLeftX;
      let activeDoorW = doorSpanW;
      if (col.doorOverlay && col.doorOverlay !== config.doorOverlay) {
        if (colDoorOverlay === 'inset') {
          activeDoorLeftX = bay.leftWallX + doorGap;
          activeDoorW = Math.max(80, bay.rightWallX - doorGap - activeDoorLeftX);
        } else if (colDoorOverlay === 'half_overlay') {
          activeDoorLeftX = bay.leftWallX - T / 2 + doorGap / 2;
          activeDoorW = Math.max(
            80,
            bay.rightWallX + T / 2 - doorGap / 2 - activeDoorLeftX,
          );
        } else {
          const lBase =
            bayIdx === 0
              ? carcassXMin + doorGap / 2
              : bay.leftWallX - T / 2 + doorGap / 2;
          const rBase =
            bayIdx === bays.length - 1
              ? carcassXMax - doorGap / 2
              : bay.rightWallX + T / 2 - doorGap / 2;
          activeDoorLeftX = lBase;
          activeDoorW = Math.max(80, rBase - lBase);
        }
      }

      if (blindW > 0) {
        const fillerCenterX = activeDoorLeftX + blindW / 2;
        pushPanel({
          localId: `${idPrefix}corner_filler`,
          codeSuffix: `GC${bayIdx + 1}`,
          name: 'Tấm che góc mù chữ L',
          role: 'corner_filler',
          defaultMat: frontMat,
          thicknessOverride: T,
          isFront: true,
          bayIndex: bayIdx,
          doorStyleOverride: colDoorStyle,
          localPosition: {x: fillerCenterX, y: doorCenterY, z: doorZ},
          size3D: {x: blindW - doorGap, y: doorHeight, z: T},
          axisMap: {
            origin: {x: fillerCenterX, y: doorCenterY, z: doorZ},
            uAxis: {x: 0, y: 1, z: 0},
            vAxis: {x: 1, y: 0, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });
        const spanRight = activeDoorLeftX + activeDoorW;
        activeDoorLeftX = activeDoorLeftX + blindW + doorGap;
        activeDoorW = Math.max(180, spanRight - activeDoorLeftX);
      }

      const activeDoorCenterX = activeDoorLeftX + activeDoorW / 2;

      if (col.doorMode === 'sliding_2' || col.doorMode === 'sliding_3') {
        const leafCount = col.doorMode === 'sliding_3' ? 3 : 2;
        const overlapMm = 24;
        const leafW = Math.max(
          140,
          round1((activeDoorW + overlapMm * (leafCount - 1)) / leafCount),
        );
        const trackStepZ = T + 6;
        const baseTrackZ = isInset ? D / 2 - T - 8 : D / 2 + 2 + T / 2;
        const maxSlide = Math.max(80, round1(leafW * 0.72));

        for (let li = 0; li < leafCount; li++) {
          const cNum = doorSeq++;
          const trackIdx = li % 2; // 0 = rear track, 1 = front track
          const leafLeft =
            activeDoorLeftX + li * (leafW - overlapMm);
          const leafCenterX = leafLeft + leafW / 2;
          const leafZ = baseTrackZ + trackIdx * trackStepZ;
          const slideDir =
            li === 0 ? 1 : li === leafCount - 1 ? -1 : 0.45;
          pushPanel({
            localId: `${idPrefix}door_slide_${li + 1}`,
            codeSuffix: `CT${cNum}`,
            name: `${bays.length > 1 ? `K${bayIdx + 1} · ` : ''}Cánh lùa trượt #${li + 1}`,
            role: 'door_sliding',
            defaultMat: frontMat,
            thicknessOverride: T,
            isFront: true,
            bayIndex: bayIdx,
            leftBoundaryLocalId,
            rightBoundaryLocalId,
            doorStyleOverride: colDoorStyle,
            localPosition: {x: leafCenterX, y: doorCenterY, z: leafZ},
            size3D: {x: leafW, y: doorHeight, z: T},
            animation: {
              kind: 'door_sliding',
              slideDistanceX: round1(slideDir * maxSlide),
            },
            axisMap: {
              origin: {x: leafCenterX, y: doorCenterY, z: leafZ},
              uAxis: {x: 0, y: 1, z: 0},
              vAxis: {x: 1, y: 0, z: 0},
              nAxis: {x: 0, y: 0, z: -1},
            },
          });
        }
      } else if (col.doorMode === 'flip_up') {
        const cNum = doorSeq++;
        pushPanel({
          localId: `${idPrefix}door_flip`,
          codeSuffix: `CL${cNum}`,
          name: `${bays.length > 1 ? `K${bayIdx + 1} · ` : ''}Cánh lật Piston mở lên`,
          role: 'door_flip_up',
          defaultMat: frontMat,
          thicknessOverride: T,
          isFront: true,
          bayIndex: bayIdx,
          leftBoundaryLocalId,
          rightBoundaryLocalId,
          doorStyleOverride: colDoorStyle,
          localPosition: {x: activeDoorCenterX, y: doorCenterY, z: doorZ},
          size3D: {x: activeDoorW, y: doorHeight, z: T},
          animation: {
            kind: 'door_flip_up',
            pivot: {
              x: activeDoorCenterX,
              y: doorCenterY + doorHeight / 2 - 8,
              z: doorZ - T / 2,
            },
          },
          axisMap: {
            origin: {x: activeDoorCenterX, y: doorCenterY, z: doorZ},
            uAxis: {x: 0, y: 1, z: 0},
            vAxis: {x: 1, y: 0, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });
      } else if (col.doorMode === 'double') {
        const singleW = (activeDoorW - doorGap) / 2;
        const leftCenterX = activeDoorLeftX + singleW / 2;
        const rightCenterX = activeDoorLeftX + singleW + doorGap + singleW / 2;
        const cNumL = doorSeq++;
        const cNumR = doorSeq++;

        pushPanel({
          localId: `${idPrefix}door_left`,
          codeSuffix: `C0${cNumL}`,
          name: `${bays.length > 1 ? `K${bayIdx + 1} · ` : ''}Cánh tủ trái`,
          role: 'door_left',
          defaultMat: frontMat,
          thicknessOverride: T,
          isFront: true,
          bayIndex: bayIdx,
          leftBoundaryLocalId,
          rightBoundaryLocalId,
          doorStyleOverride: colDoorStyle,
          localPosition: {x: leftCenterX, y: doorCenterY, z: doorZ},
          size3D: {x: singleW, y: doorHeight, z: T},
          animation: {
            kind: 'door_left',
            pivot: {
              x: leftCenterX - singleW / 2 + 6,
              y: doorCenterY,
              z: doorZ - T / 2,
            },
          },
          axisMap: {
            origin: {x: leftCenterX, y: doorCenterY, z: doorZ},
            uAxis: {x: 0, y: 1, z: 0},
            vAxis: {x: 1, y: 0, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });

        pushPanel({
          localId: `${idPrefix}door_right`,
          codeSuffix: `C0${cNumR}`,
          name: `${bays.length > 1 ? `K${bayIdx + 1} · ` : ''}Cánh tủ phải`,
          role: 'door_right',
          defaultMat: frontMat,
          thicknessOverride: T,
          isFront: true,
          bayIndex: bayIdx,
          leftBoundaryLocalId,
          rightBoundaryLocalId,
          doorStyleOverride: colDoorStyle,
          localPosition: {x: rightCenterX, y: doorCenterY, z: doorZ},
          size3D: {x: singleW, y: doorHeight, z: T},
          animation: {
            kind: 'door_right',
            pivot: {
              x: rightCenterX + singleW / 2 - 6,
              y: doorCenterY,
              z: doorZ - T / 2,
            },
          },
          axisMap: {
            origin: {x: rightCenterX, y: doorCenterY, z: doorZ},
            uAxis: {x: 0, y: 1, z: 0},
            vAxis: {x: 1, y: 0, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });
      } else {
        const isLeftHinged = col.doorMode === 'left';
        const cNum = doorSeq++;
        pushPanel({
          localId: `${idPrefix}${isLeftHinged ? 'door_left' : 'door_right'}`,
          codeSuffix: `C0${cNum}`,
          name: `${bays.length > 1 ? `K${bayIdx + 1} · ` : ''}${isLeftHinged ? 'Cánh đơn mở trái' : 'Cánh đơn mở phải'}`,
          role: isLeftHinged ? 'door_left' : 'door_right',
          defaultMat: frontMat,
          thicknessOverride: T,
          isFront: true,
          bayIndex: bayIdx,
          leftBoundaryLocalId,
          rightBoundaryLocalId,
          doorStyleOverride: colDoorStyle,
          localPosition: {x: activeDoorCenterX, y: doorCenterY, z: doorZ},
          size3D: {x: activeDoorW, y: doorHeight, z: T},
          animation: {
            kind: isLeftHinged ? 'door_left' : 'door_right',
            pivot: {
              x: isLeftHinged
                ? activeDoorCenterX - activeDoorW / 2 + 6
                : activeDoorCenterX + activeDoorW / 2 - 6,
              y: doorCenterY,
              z: doorZ - T / 2,
            },
          },
          axisMap: {
            origin: {x: activeDoorCenterX, y: doorCenterY, z: doorZ},
            uAxis: {x: 0, y: 1, z: 0},
            vAxis: {x: 1, y: 0, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });
      }
    }
  }

  // 8. Custom Functional Panels (User-added individual shelves, dividers, stretchers, fillers & claddings)
  const customPanels = config.customPanels ?? [];
  const interiorAvailDepth = shell.back
    ? Math.max(60, D / 2 - backFrontFaceZ - 2)
    : D;

  customPanels.forEach((cp, idx) => {
    const pT =
      cp.thicknessOverride && cp.thicknessOverride > 0
        ? cp.thicknessOverride
        : T;
    const pMat = cp.materialId
      ? findMaterial(projectMaterials, cp.materialId, 0)
      : carcassMat;
    const localId = `custom_panel_${cp.id}`;

    if (cp.kind === 'horizontal_shelf') {
      const autoW = cp.spanWidthMm <= 0;
      const xStart = autoW ? leftWallT : Math.max(0, Math.min(W - 40, cp.xStartMm));
      const spanW = autoW
        ? innerW
        : Math.max(40, Math.min(W - xStart, cp.spanWidthMm));
      const cx = -W / 2 + xStart + spanW / 2;
      const cy = Math.max(
        plinthH + pT / 2,
        Math.min(H - pT / 2, cp.yStartMm + pT / 2),
      );
      const setback = Math.max(0, Math.min(D - 60, cp.frontSetbackMm || 0));
      const pDepth =
        cp.depthMm > 0
          ? Math.max(40, Math.min(D, cp.depthMm))
          : Math.max(60, interiorAvailDepth - setback);
      const cz = D / 2 - setback - pDepth / 2;
      const touchesLeft = shell.left && xStart <= leftWallT + 2;
      const touchesRight = shell.right && xStart + spanW >= W - rightWallT - 2;

      pushPanel({
        localId,
        codeSuffix: `CT${idx + 1}`,
        name: cp.name || `Đợt tùy chỉnh #${idx + 1}`,
        role: 'shelf',
        defaultMat: pMat,
        thicknessOverride: pT,
        isFront: false,
        leftBoundaryLocalId: touchesLeft ? 'side_left' : undefined,
        rightBoundaryLocalId: touchesRight ? 'side_right' : undefined,
        localPosition: {x: cx, y: cy, z: cz},
        size3D: {x: spanW, y: pT, z: pDepth},
        axisMap: {
          origin: {x: cx, y: cy, z: cz},
          uAxis: {x: 1, y: 0, z: 0},
          vAxis: {x: 0, y: 0, z: 1},
          nAxis: {x: 0, y: -1, z: 0},
        },
      });
    } else if (cp.kind === 'vertical_divider') {
      const cx =
        -W / 2 + Math.max(pT / 2, Math.min(W - pT / 2, cp.xStartMm + pT / 2));
      const autoH = cp.spanHeightMm <= 0;
      const yMin = autoH
        ? plinthH + bottomWallT
        : Math.max(0, Math.min(H - 40, cp.yStartMm));
      const spanH = autoH
        ? innerH
        : Math.max(40, Math.min(H - yMin, cp.spanHeightMm));
      const cy = yMin + spanH / 2;
      const setback = Math.max(0, Math.min(D - 60, cp.frontSetbackMm || 0));
      const pDepth =
        cp.depthMm > 0
          ? Math.max(40, Math.min(D, cp.depthMm))
          : Math.max(60, interiorAvailDepth - setback);
      const cz = D / 2 - setback - pDepth / 2;

      pushPanel({
        localId,
        codeSuffix: `CV${idx + 1}`,
        name: cp.name || `Vách đứng tùy chỉnh #${idx + 1}`,
        role: 'divider',
        defaultMat: pMat,
        thicknessOverride: pT,
        isFront: false,
        localPosition: {x: cx, y: cy, z: cz},
        size3D: {x: pT, y: spanH, z: pDepth},
        axisMap: {
          origin: {x: cx, y: cy, z: cz},
          uAxis: {x: 0, y: 1, z: 0},
          vAxis: {x: 0, y: 0, z: 1},
          nAxis: {x: 1, y: 0, z: 0},
        },
      });
    } else if (cp.kind === 'stretcher_rail') {
      const autoW = cp.spanWidthMm <= 0;
      const xStart = autoW ? leftWallT : Math.max(0, Math.min(W - 40, cp.xStartMm));
      const spanW = autoW
        ? innerW
        : Math.max(40, Math.min(W - xStart, cp.spanWidthMm));
      const cx = -W / 2 + xStart + spanW / 2;
      const railH = cp.spanHeightMm > 0 ? Math.max(40, cp.spanHeightMm) : 90;
      const cy = Math.max(
        railH / 2,
        Math.min(H - railH / 2, cp.yStartMm + railH / 2),
      );
      const setback = Math.max(0, Math.min(D - pT, cp.frontSetbackMm || 0));
      const cz =
        cp.anchor === 'back'
          ? backFrontFaceZ + pT / 2 + 2
          : cp.anchor === 'center'
            ? 0
            : D / 2 - setback - pT / 2;

      pushPanel({
        localId,
        codeSuffix: `CG${idx + 1}`,
        name: cp.name || `Thanh giằng tùy chỉnh #${idx + 1}`,
        role: 'stretcher',
        defaultMat: pMat,
        thicknessOverride: pT,
        isFront: false,
        leftBoundaryLocalId: shell.left && xStart <= leftWallT + 2 ? 'side_left' : undefined,
        rightBoundaryLocalId:
          shell.right && xStart + spanW >= W - rightWallT - 2
            ? 'side_right'
            : undefined,
        localPosition: {x: cx, y: cy, z: cz},
        size3D: {x: spanW, y: railH, z: pT},
        axisMap: {
          origin: {x: cx, y: cy, z: cz},
          uAxis: {x: 1, y: 0, z: 0},
          vAxis: {x: 0, y: 1, z: 0},
          nAxis: {x: 0, y: 0, z: -1},
        },
      });
    } else if (cp.kind === 'front_filler') {
      const spanW = cp.spanWidthMm > 0 ? Math.max(30, cp.spanWidthMm) : 80;
      const xStart = Math.max(0, Math.min(W - spanW, cp.xStartMm));
      const cx = -W / 2 + xStart + spanW / 2;
      const yMin = Math.max(0, Math.min(H - 40, cp.yStartMm));
      const spanH =
        cp.spanHeightMm > 0
          ? Math.max(40, Math.min(H - yMin, cp.spanHeightMm))
          : Math.max(60, H - yMin);
      const cy = yMin + spanH / 2;
      const setback = Math.max(0, Math.min(D - pT, cp.frontSetbackMm || 0));
      const cz = D / 2 - setback - pT / 2;

      pushPanel({
        localId,
        codeSuffix: `CD${idx + 1}`,
        name: cp.name || `Đố mặt / Che khe #${idx + 1}`,
        role: 'corner_filler',
        defaultMat: pMat,
        thicknessOverride: pT,
        isFront: true,
        localPosition: {x: cx, y: cy, z: cz},
        size3D: {x: spanW, y: spanH, z: pT},
        axisMap: {
          origin: {x: cx, y: cy, z: cz},
          uAxis: {x: 0, y: 1, z: 0},
          vAxis: {x: 1, y: 0, z: 0},
          nAxis: {x: 0, y: 0, z: -1},
        },
      });
    } else if (cp.kind === 'side_cladding') {
      const isRight = cp.anchor === 'right';
      const cx = isRight ? W / 2 + pT / 2 : -W / 2 - pT / 2;
      const yMin = Math.max(0, Math.min(H - 60, cp.yStartMm));
      const spanH =
        cp.spanHeightMm > 0
          ? Math.max(60, Math.min(H + 100, cp.spanHeightMm))
          : H;
      const cy = yMin + spanH / 2;
      const pDepth = cp.depthMm > 0 ? cp.depthMm : D + 18;
      const cz = (pDepth - D) / 2;

      pushPanel({
        localId,
        codeSuffix: `CO${idx + 1}`,
        name: cp.name || (isRight ? 'Tấm ốp hồi phải' : 'Tấm ốp hồi trái'),
        role: isRight ? 'side_right' : 'side_left',
        defaultMat: pMat,
        thicknessOverride: pT,
        isFront: true,
        localPosition: {x: cx, y: cy, z: cz},
        size3D: {x: pT, y: spanH, z: pDepth},
        axisMap: {
          origin: {x: cx, y: cy, z: cz},
          uAxis: {x: 0, y: 1, z: 0},
          vAxis: {x: 0, y: 0, z: 1},
          nAxis: {x: isRight ? -1 : 1, y: 0, z: 0},
        },
      });
    }
  });

  // 8b. Space Attachments: Gắn Thoại (Ngăn kéo) & Gắn Cánh tủ trực tiếp theo từng ô không gian chia
  const spaceAttachments = config.spaceAttachments ?? [];
  spaceAttachments.forEach((att, attIdx) => {
    const xMin = Math.max(0, Math.min(W - 60, att.xMinMm));
    const xMax = Math.max(xMin + 60, Math.min(W, att.xMaxMm));
    const yMin = Math.max(0, Math.min(H - 60, att.yMinMm));
    const yMax = Math.max(yMin + 60, Math.min(H, att.yMaxMm));
    const cellW = xMax - xMin;
    const cellH = yMax - yMin;
    const cellCenterX = -W / 2 + (xMin + xMax) / 2;
    const cellCenterY = (yMin + yMax) / 2;
    const zoneTag = `O${attIdx + 1}`;
    const zoneFrontMat = att.frontMaterialId
      ? findMaterial(projectMaterials, att.frontMaterialId, 0)
      : frontMat;

    // 8b-1. Gắn Thoại (Ngăn kéo / Hộc kéo) vào ô không gian chia
    const zDrawers = Math.max(0, Math.min(8, Math.round(att.drawerCount || 0)));
    if (zDrawers > 0 && cellW >= 120 && cellH >= 90) {
      const zSlideType = att.drawerSlideType ?? config.slideType;
      const zFrontStyle = att.drawerFrontStyle ?? 'overlay';
      const zHandle = att.drawerHandleStyle ?? handleStyle;
      const sideClear = zSlideType === 'side_mount' ? 13 : 5;
      const boxOuterW = Math.max(90, cellW - 2 * sideClear);
      const boxInnerW = Math.max(50, boxOuterW - 2 * T);
      const maxBoxD = Math.max(150, D / 2 - backFrontFaceZ - (zFrontStyle === 'inner_hidden' ? 55 : 32));
      const boxD =
        att.drawerDepthMm && att.drawerDepthMm > 0
          ? Math.max(150, Math.min(maxBoxD, att.drawerDepthMm))
          : Math.max(180, Math.min(500, Math.floor(maxBoxD / 50) * 50));

      const isInner = zFrontStyle === 'inner_hidden';
      const isInsetFace = zFrontStyle === 'inset' || isInner;
      const drwFrontW = isInsetFace
        ? Math.max(90, cellW - 2 * doorGap)
        : Math.max(100, cellW + T - doorGap);
      const drwFrontZ = isInner
        ? D / 2 - T - 22 - T / 2
        : isInsetFace
          ? D / 2 - T / 2 - 2
          : D / 2 + 2 + T / 2;

      const totalFrontSpanH = isInsetFace
        ? Math.max(80, cellH - 2 * doorGap)
        : Math.max(90, cellH + T - doorGap);
      const slotH = totalFrontSpanH / zDrawers;
      const startY = cellCenterY - totalFrontSpanH / 2;
      const boxH = Math.max(
        60,
        Math.min(200, round1(slotH - (zSlideType === 'undermount' ? 42 : 34))),
      );
      const pullDist = Math.round(boxD * 0.72);
      const boxCenterZ =
        (isInner ? D / 2 - T - 26 : isInsetFace ? D / 2 - T - 6 : D / 2 - 6) -
        boxD / 2;

      for (let di = 0; di < zDrawers; di++) {
        const dNum = drawerSeq++;
        const cy = startY + slotH * (di + 0.5);
        const fH = Math.max(65, slotH - doorGap);
        const boxCenterY = cy - (zSlideType === 'undermount' ? 4 : 6);
        const anim: Panel['animation'] = {
          kind: 'drawer',
          pullDistance: pullDist,
          drawerIndex: di,
        };
        const prefix = `zatt_${att.id}_drw_${di + 1}`;

        pushPanel({
          localId: `${prefix}_front`,
          codeSuffix: `${zoneTag}-MK${dNum}`,
          name: `${att.label} · Mặt thoại #${di + 1}`,
          role: 'drawer_front',
          defaultMat: zoneFrontMat,
          thicknessOverride: T,
          isFront: true,
          handleStyleOverride: zHandle,
          doorStyleOverride: att.doorStyle ?? doorStyle,
          localPosition: {x: cellCenterX, y: cy, z: drwFrontZ},
          size3D: {x: drwFrontW, y: fH, z: T},
          animation: anim,
          axisMap: {
            origin: {x: cellCenterX, y: cy, z: drwFrontZ},
            uAxis: {x: 1, y: 0, z: 0},
            vAxis: {x: 0, y: 1, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });

        pushPanel({
          localId: `${prefix}_side_l`,
          codeSuffix: `${zoneTag}-HK${dNum}L`,
          name: `${att.label} · Hồi thoại #${di + 1} (Trái)`,
          role: 'drawer_side',
          defaultMat: carcassMat,
          thicknessOverride: T,
          isFront: false,
          localPosition: {
            x: cellCenterX - boxOuterW / 2 + T / 2,
            y: boxCenterY,
            z: boxCenterZ,
          },
          size3D: {x: T, y: boxH, z: boxD},
          animation: anim,
          axisMap: {
            origin: {
              x: cellCenterX - boxOuterW / 2 + T / 2,
              y: boxCenterY,
              z: boxCenterZ,
            },
            uAxis: {x: 0, y: 0, z: 1},
            vAxis: {x: 0, y: 1, z: 0},
            nAxis: {x: 1, y: 0, z: 0},
          },
        });

        pushPanel({
          localId: `${prefix}_side_r`,
          codeSuffix: `${zoneTag}-HK${dNum}R`,
          name: `${att.label} · Hồi thoại #${di + 1} (Phải)`,
          role: 'drawer_side',
          defaultMat: carcassMat,
          thicknessOverride: T,
          isFront: false,
          localPosition: {
            x: cellCenterX + boxOuterW / 2 - T / 2,
            y: boxCenterY,
            z: boxCenterZ,
          },
          size3D: {x: T, y: boxH, z: boxD},
          animation: anim,
          axisMap: {
            origin: {
              x: cellCenterX + boxOuterW / 2 - T / 2,
              y: boxCenterY,
              z: boxCenterZ,
            },
            uAxis: {x: 0, y: 0, z: 1},
            vAxis: {x: 0, y: 1, z: 0},
            nAxis: {x: -1, y: 0, z: 0},
          },
        });

        pushPanel({
          localId: `${prefix}_inner_front`,
          codeSuffix: `${zoneTag}-TK${dNum}T`,
          name: `${att.label} · Thành trước thoại #${di + 1}`,
          role: 'drawer_inner_front',
          defaultMat: carcassMat,
          thicknessOverride: T,
          isFront: false,
          localPosition: {
            x: cellCenterX,
            y: boxCenterY,
            z: boxCenterZ + boxD / 2 - T / 2,
          },
          size3D: {x: boxInnerW, y: boxH, z: T},
          animation: anim,
          axisMap: {
            origin: {
              x: cellCenterX,
              y: boxCenterY,
              z: boxCenterZ + boxD / 2 - T / 2,
            },
            uAxis: {x: 1, y: 0, z: 0},
            vAxis: {x: 0, y: 1, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });

        pushPanel({
          localId: `${prefix}_back`,
          codeSuffix: `${zoneTag}-TK${dNum}S`,
          name: `${att.label} · Hậu thoại #${di + 1}`,
          role: 'drawer_back',
          defaultMat: carcassMat,
          thicknessOverride: T,
          isFront: false,
          localPosition: {
            x: cellCenterX,
            y: boxCenterY,
            z: boxCenterZ - boxD / 2 + T / 2,
          },
          size3D: {x: boxInnerW, y: boxH, z: T},
          animation: anim,
          axisMap: {
            origin: {
              x: cellCenterX,
              y: boxCenterY,
              z: boxCenterZ - boxD / 2 + T / 2,
            },
            uAxis: {x: 1, y: 0, z: 0},
            vAxis: {x: 0, y: 1, z: 0},
            nAxis: {x: 0, y: 0, z: 1},
          },
        });

        const bottomRecess = zSlideType === 'undermount' ? 12 : 6;
        const drwBottomW = boxInnerW + 12;
        const drwBottomD = boxD - 2 * T + 12;
        pushPanel({
          localId: `${prefix}_bottom`,
          codeSuffix: `${zoneTag}-DK${dNum}`,
          name: `${att.label} · Đáy thoại #${di + 1}`,
          role: 'drawer_bottom',
          defaultMat: backMat,
          thicknessOverride: Tb,
          isFront: false,
          localPosition: {
            x: cellCenterX,
            y: boxCenterY - boxH / 2 + bottomRecess + Tb / 2,
            z: boxCenterZ,
          },
          size3D: {x: drwBottomW, y: Tb, z: drwBottomD},
          animation: anim,
          axisMap: {
            origin: {
              x: cellCenterX,
              y: boxCenterY - boxH / 2 + bottomRecess + Tb / 2,
              z: boxCenterZ,
            },
            uAxis: {x: 1, y: 0, z: 0},
            vAxis: {x: 0, y: 0, z: 1},
            nAxis: {x: 0, y: 1, z: 0},
          },
        });
      }
    }

    // 8b-2. Gắn Cánh tủ vào ô không gian chia
    if (att.doorMode && att.doorMode !== 'none' && cellW >= 100 && cellH >= 100) {
      const zOverlay: DoorOverlayType = att.doorOverlay ?? config.doorOverlay;
      const zStyle: DoorFaceStyle = att.doorStyle ?? doorStyle;
      const zHandle: HandleStyle = att.doorHandleStyle ?? handleStyle;
      const isInset = zOverlay === 'inset';
      const cover =
        zOverlay === 'full_overlay'
          ? Math.max(0, T - doorGap / 2)
          : zOverlay === 'half_overlay'
            ? Math.max(0, T / 2 - doorGap / 2)
            : -doorGap;

      const dW = Math.max(80, round1(cellW + 2 * cover));
      const dH = Math.max(80, round1(cellH + 2 * cover));
      const dLeftX = cellCenterX - dW / 2;
      const dZ = isInset ? D / 2 - T / 2 - 1 : D / 2 + 2 + T / 2;
      const prefix = `zatt_${att.id}`;

      if (att.doorMode === 'sliding_2' || att.doorMode === 'sliding_3') {
        const leafCount = att.doorMode === 'sliding_3' ? 3 : 2;
        const overlapMm = 24;
        const leafW = Math.max(
          120,
          round1((dW + overlapMm * (leafCount - 1)) / leafCount),
        );
        const trackStepZ = T + 6;
        const baseTrackZ = isInset ? D / 2 - T - 8 : D / 2 + 2 + T / 2;
        const maxSlide = Math.max(70, round1(leafW * 0.72));

        for (let li = 0; li < leafCount; li++) {
          const cNum = doorSeq++;
          const trackIdx = li % 2;
          const leafCenterX = dLeftX + li * (leafW - overlapMm) + leafW / 2;
          const leafZ = baseTrackZ + trackIdx * trackStepZ;
          const slideDir = li === 0 ? 1 : li === leafCount - 1 ? -1 : 0.45;
          pushPanel({
            localId: `${prefix}_door_slide_${li + 1}`,
            codeSuffix: `${zoneTag}-CT${cNum}`,
            name: `${att.label} · Cánh lùa #${li + 1}`,
            role: 'door_sliding',
            defaultMat: zoneFrontMat,
            thicknessOverride: T,
            isFront: true,
            doorStyleOverride: zStyle,
            handleStyleOverride: zHandle,
            localPosition: {x: leafCenterX, y: cellCenterY, z: leafZ},
            size3D: {x: leafW, y: dH, z: T},
            animation: {
              kind: 'door_sliding',
              slideDistanceX: round1(slideDir * maxSlide),
            },
            axisMap: {
              origin: {x: leafCenterX, y: cellCenterY, z: leafZ},
              uAxis: {x: 0, y: 1, z: 0},
              vAxis: {x: 1, y: 0, z: 0},
              nAxis: {x: 0, y: 0, z: -1},
            },
          });
        }
      } else if (att.doorMode === 'flip_up') {
        const cNum = doorSeq++;
        pushPanel({
          localId: `${prefix}_door_flip`,
          codeSuffix: `${zoneTag}-CL${cNum}`,
          name: `${att.label} · Cánh lật lên`,
          role: 'door_flip_up',
          defaultMat: zoneFrontMat,
          thicknessOverride: T,
          isFront: true,
          doorStyleOverride: zStyle,
          handleStyleOverride: zHandle,
          localPosition: {x: cellCenterX, y: cellCenterY, z: dZ},
          size3D: {x: dW, y: dH, z: T},
          animation: {
            kind: 'door_flip_up',
            pivot: {
              x: cellCenterX,
              y: cellCenterY + dH / 2 - 8,
              z: dZ - T / 2,
            },
          },
          axisMap: {
            origin: {x: cellCenterX, y: cellCenterY, z: dZ},
            uAxis: {x: 0, y: 1, z: 0},
            vAxis: {x: 1, y: 0, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });
      } else if (att.doorMode === 'double') {
        const singleW = Math.max(70, (dW - doorGap) / 2);
        const leftCX = dLeftX + singleW / 2;
        const rightCX = dLeftX + singleW + doorGap + singleW / 2;
        const cNumL = doorSeq++;
        const cNumR = doorSeq++;
        pushPanel({
          localId: `${prefix}_door_left`,
          codeSuffix: `${zoneTag}-C${cNumL}`,
          name: `${att.label} · Cánh trái`,
          role: 'door_left',
          defaultMat: zoneFrontMat,
          thicknessOverride: T,
          isFront: true,
          doorStyleOverride: zStyle,
          handleStyleOverride: zHandle,
          localPosition: {x: leftCX, y: cellCenterY, z: dZ},
          size3D: {x: singleW, y: dH, z: T},
          animation: {
            kind: 'door_left',
            pivot: {x: leftCX - singleW / 2 + 6, y: cellCenterY, z: dZ - T / 2},
          },
          axisMap: {
            origin: {x: leftCX, y: cellCenterY, z: dZ},
            uAxis: {x: 0, y: 1, z: 0},
            vAxis: {x: 1, y: 0, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });
        pushPanel({
          localId: `${prefix}_door_right`,
          codeSuffix: `${zoneTag}-C${cNumR}`,
          name: `${att.label} · Cánh phải`,
          role: 'door_right',
          defaultMat: zoneFrontMat,
          thicknessOverride: T,
          isFront: true,
          doorStyleOverride: zStyle,
          handleStyleOverride: zHandle,
          localPosition: {x: rightCX, y: cellCenterY, z: dZ},
          size3D: {x: singleW, y: dH, z: T},
          animation: {
            kind: 'door_right',
            pivot: {
              x: rightCX + singleW / 2 - 6,
              y: cellCenterY,
              z: dZ - T / 2,
            },
          },
          axisMap: {
            origin: {x: rightCX, y: cellCenterY, z: dZ},
            uAxis: {x: 0, y: 1, z: 0},
            vAxis: {x: 1, y: 0, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });
      } else {
        const isLeft = att.doorMode === 'left';
        const cNum = doorSeq++;
        pushPanel({
          localId: `${prefix}_${isLeft ? 'door_left' : 'door_right'}`,
          codeSuffix: `${zoneTag}-C${cNum}`,
          name: `${att.label} · ${isLeft ? 'Cánh mở trái' : 'Cánh mở phải'}`,
          role: isLeft ? 'door_left' : 'door_right',
          defaultMat: zoneFrontMat,
          thicknessOverride: T,
          isFront: true,
          doorStyleOverride: zStyle,
          handleStyleOverride: zHandle,
          localPosition: {x: cellCenterX, y: cellCenterY, z: dZ},
          size3D: {x: dW, y: dH, z: T},
          animation: {
            kind: isLeft ? 'door_left' : 'door_right',
            pivot: {
              x: isLeft
                ? cellCenterX - dW / 2 + 6
                : cellCenterX + dW / 2 - 6,
              y: cellCenterY,
              z: dZ - T / 2,
            },
          },
          axisMap: {
            origin: {x: cellCenterX, y: cellCenterY, z: dZ},
            uAxis: {x: 0, y: 1, z: 0},
            vAxis: {x: 1, y: 0, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });
      }
    }
  });

  // 9. Nẹp gia giảm 3 bên & Len nóc trần TÍCH HỢP TRONG KHÔNG GIAN TỦ (W × H × D)
  // Hỗ trợ 3 chế độ cạnh: Phủ cạnh (full_overlay), Nửa cạnh (half_overlay), Không phủ cạnh (none)
  const sf = config.scribeFillers;
  if (sf && (leftFillerGap > 0 || rightFillerGap > 0 || topFillerGap > 0)) {
    const fillerMat = sf.matchFrontMaterial ? frontMat : carcassMat;
    const rawSetback = Math.max(-T - 6, Math.min(D - T, sf.frontSetback ?? 0));
    // When covering carcass side/top edge (full or half overlay), place filler on front face plane
    // so it overlaps the side/top edge cleanly without intersecting the carcass panel in Z.
    const fillerZ =
      coverAmount > 0
        ? Math.max(D / 2 + T / 2, D / 2 + 2 + T / 2 - Math.max(0, rawSetback))
        : D / 2 - rawSetback - T / 2;

    const coverLabel =
      edgeCoverMode === 'full_overlay'
        ? 'phủ cạnh'
        : edgeCoverMode === 'half_overlay'
          ? 'nửa cạnh'
          : 'không phủ cạnh';

    const sideFillerTopY =
      topFillerGap > 0 ? carcassTopY - coverAmount : carcassTopY;

    if (leftFillerGap > 0) {
      const yMinL = leftToFloor || plinthH === 0 ? 0 : plinthH;
      const hL = Math.max(40, sideFillerTopY - yMinL);
      const totalLeftW = round1(leftFillerGap + coverAmount);
      const cxL = -W / 2 + totalLeftW / 2;
      const cyL = yMinL + hL / 2;
      pushPanel({
        localId: 'scribe_left',
        codeSuffix: 'GG-T',
        name: `Nẹp gia giảm trái (${coverLabel})`,
        role: 'scribe_filler',
        defaultMat: fillerMat,
        thicknessOverride: T,
        isFront: coverAmount > 0 || sf.matchFrontMaterial,
        localPosition: {x: cxL, y: cyL, z: fillerZ},
        size3D: {x: totalLeftW, y: hL, z: T},
        axisMap: {
          origin: {x: cxL, y: cyL, z: fillerZ},
          uAxis: {x: 0, y: 1, z: 0},
          vAxis: {x: 1, y: 0, z: 0},
          nAxis: {x: 0, y: 0, z: -1},
        },
      });
    }

    if (rightFillerGap > 0) {
      const yMinR = rightToFloor || plinthH === 0 ? 0 : plinthH;
      const hR = Math.max(40, sideFillerTopY - yMinR);
      const totalRightW = round1(rightFillerGap + coverAmount);
      const cxR = W / 2 - totalRightW / 2;
      const cyR = yMinR + hR / 2;
      pushPanel({
        localId: 'scribe_right',
        codeSuffix: 'GG-P',
        name: `Nẹp gia giảm phải (${coverLabel})`,
        role: 'scribe_filler',
        defaultMat: fillerMat,
        thicknessOverride: T,
        isFront: coverAmount > 0 || sf.matchFrontMaterial,
        localPosition: {x: cxR, y: cyR, z: fillerZ},
        size3D: {x: totalRightW, y: hR, z: T},
        axisMap: {
          origin: {x: cxR, y: cyR, z: fillerZ},
          uAxis: {x: 0, y: 1, z: 0},
          vAxis: {x: 1, y: 0, z: 0},
          nAxis: {x: 0, y: 0, z: -1},
        },
      });
    }

    if (topFillerGap > 0) {
      const totalTopH = round1(topFillerGap + coverAmount);
      const cyT = H - totalTopH / 2;
      pushPanel({
        localId: 'scribe_top',
        codeSuffix: 'GG-N',
        name: `Len nóc trần (${coverLabel})`,
        role: 'scribe_filler',
        defaultMat: fillerMat,
        thicknessOverride: T,
        isFront: coverAmount > 0 || sf.matchFrontMaterial,
        localPosition: {x: 0, y: cyT, z: fillerZ},
        size3D: {x: W, y: totalTopH, z: T},
        axisMap: {
          origin: {x: 0, y: cyT, z: fillerZ},
          uAxis: {x: 1, y: 0, z: 0},
          vAxis: {x: 0, y: 1, z: 0},
          nAxis: {x: 0, y: 0, z: -1},
        },
      });
    }
  }

  // 10. Chi tiết chặn cánh (Door Stopper Strips inside cabinet front)
  const ds = config.doorStopper;
  if (ds?.enabled) {
    const stopW = Math.max(20, Math.min(100, ds.widthMm || 40));
    const stopSetback = Math.max(0, Math.min(D - T - 20, ds.setbackMm ?? T + 2));
    const stopZ = D / 2 - stopSetback - T / 2;
    const cavMinY = plinthH + bottomWallT;
    const cavMaxY = carcassTopY - topWallT;
    const cavH = Math.max(40, cavMaxY - cavMinY);

    bays.forEach((bay, bIdx) => {
      const bayTag = bays.length > 1 ? `K${bIdx + 1}-` : '';
      const bayPrefix = bays.length > 1 ? `c${bIdx + 1}_` : '';

      if (ds.placement === 'top' || ds.placement === 'top_bottom') {
        const cy = cavMaxY - stopW / 2;
        pushPanel({
          localId: `${bayPrefix}door_stopper_top`,
          codeSuffix: `${bayTag}CC-T`,
          name: `${bays.length > 1 ? `K${bIdx + 1} · ` : ''}Thanh chặn cánh trên`,
          role: 'door_stopper',
          defaultMat: carcassMat,
          thicknessOverride: T,
          isFront: false,
          bayIndex: bIdx,
          localPosition: {x: bay.bayCenterX, y: cy, z: stopZ},
          size3D: {x: bay.bayW, y: stopW, z: T},
          axisMap: {
            origin: {x: bay.bayCenterX, y: cy, z: stopZ},
            uAxis: {x: 1, y: 0, z: 0},
            vAxis: {x: 0, y: 1, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });
      }

      if (ds.placement === 'bottom' || ds.placement === 'top_bottom') {
        const cy = cavMinY + stopW / 2;
        pushPanel({
          localId: `${bayPrefix}door_stopper_bottom`,
          codeSuffix: `${bayTag}CC-D`,
          name: `${bays.length > 1 ? `K${bIdx + 1} · ` : ''}Thanh chặn cánh dưới`,
          role: 'door_stopper',
          defaultMat: carcassMat,
          thicknessOverride: T,
          isFront: false,
          bayIndex: bIdx,
          localPosition: {x: bay.bayCenterX, y: cy, z: stopZ},
          size3D: {x: bay.bayW, y: stopW, z: T},
          axisMap: {
            origin: {x: bay.bayCenterX, y: cy, z: stopZ},
            uAxis: {x: 1, y: 0, z: 0},
            vAxis: {x: 0, y: 1, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });
      }

      if (ds.placement === 'center_vertical') {
        const cy = cavMinY + cavH / 2;
        pushPanel({
          localId: `${bayPrefix}door_stopper_center`,
          codeSuffix: `${bayTag}CC-G`,
          name: `${bays.length > 1 ? `K${bIdx + 1} · ` : ''}Đố chặn cánh giữa`,
          role: 'door_stopper',
          defaultMat: carcassMat,
          thicknessOverride: T,
          isFront: false,
          bayIndex: bIdx,
          localPosition: {x: bay.bayCenterX, y: cy, z: stopZ},
          size3D: {x: stopW, y: cavH, z: T},
          axisMap: {
            origin: {x: bay.bayCenterX, y: cy, z: stopZ},
            uAxis: {x: 0, y: 1, z: 0},
            vAxis: {x: 1, y: 0, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });
      }

      if (ds.placement === 'sides') {
        const cy = cavMinY + cavH / 2;
        pushPanel({
          localId: `${bayPrefix}door_stopper_left`,
          codeSuffix: `${bayTag}CC-L`,
          name: `${bays.length > 1 ? `K${bIdx + 1} · ` : ''}Nẹp chặn cánh trái`,
          role: 'door_stopper',
          defaultMat: carcassMat,
          thicknessOverride: T,
          isFront: false,
          bayIndex: bIdx,
          localPosition: {x: bay.leftWallX + stopW / 2, y: cy, z: stopZ},
          size3D: {x: stopW, y: cavH, z: T},
          axisMap: {
            origin: {x: bay.leftWallX + stopW / 2, y: cy, z: stopZ},
            uAxis: {x: 0, y: 1, z: 0},
            vAxis: {x: 1, y: 0, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });
        pushPanel({
          localId: `${bayPrefix}door_stopper_right`,
          codeSuffix: `${bayTag}CC-R`,
          name: `${bays.length > 1 ? `K${bIdx + 1} · ` : ''}Nẹp chặn cánh phải`,
          role: 'door_stopper',
          defaultMat: carcassMat,
          thicknessOverride: T,
          isFront: false,
          bayIndex: bIdx,
          localPosition: {x: bay.rightWallX - stopW / 2, y: cy, z: stopZ},
          size3D: {x: stopW, y: cavH, z: T},
          axisMap: {
            origin: {x: bay.rightWallX - stopW / 2, y: cy, z: stopZ},
            uAxis: {x: 0, y: 1, z: 0},
            vAxis: {x: 1, y: 0, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });
      }
    });
  }

  // 11. Tự động phát hiện & tạo khấu ván giao nhau có khử góc dao (Dogbone / T-Bone)
  applyIntersectionNotches(panels, config.panelNotchConfig);

  return panels;
}

export function generateSystemPanels(
  modules: CabinetModule[],
  room: RoomConfig,
  projectMaterials: ProjectMaterial[] = DEFAULT_PROJECT_MATERIALS,
): Panel[] {
  const all: Panel[] = [];
  for (const mod of modules) {
    all.push(...generateModulePanels(mod, room, projectMaterials));
  }
  return all;
}

/**
 * Generates 3D architectural accessories (Hanging Rods, Gola Aluminum Rails,
 * Adjustable ABS Legs, Stone Countertop & Backsplash, Built-in Oven Niche Frame).
 * These render in 3D and count in BOM hardware without entering wood sheet nesting.
 */
export function computeSystemAccessories(
  modules: CabinetModule[],
  room: RoomConfig,
): ModuleAccessory3D[] {
  const accs: ModuleAccessory3D[] = [];

  for (const mod of modules) {
    const config = mod.config;
    const env = resolveCarcassEnvelope(config);
    const {
      W,
      H,
      D,
      T,
      plinthH,
      carcassXMin,
      carcassXMax,
      carcassW,
      carcassCenterX,
      carcassTopY,
      carcassH,
    } = env;
    const baseStyle =
      config.baseStyle ?? (config.plinthHeight > 0 ? 'plinth' : 'none');
    const baseFrame: BaseFrameConfig = {
      ...DEFAULT_BASE_FRAME,
      ...(config.baseFrame ?? {}),
    };
    const innerH = Math.max(80, carcassH - 2 * T);
    const rotRad = (mod.rotationY * Math.PI) / 180;
    const origin = computeModuleWorldOrigin(mod, room);

    const columns = resolveModuleColumns(config);
    const bays = computeBayLayouts(
      carcassXMin,
      carcassXMax,
      T,
      columns,
      config.doorOverlay,
      config.doorGap ?? 3,
    );

    // 1. Adjustable ABS Plastic Legs (baseStyle === 'legs') — customizable columns, setbacks & diameter
    if (baseStyle === 'legs' && plinthH > 0) {
      const legDia = Math.max(24, Math.min(60, baseFrame.plasticLegDiameter || 38));
      const legCols = Math.max(
        2,
        Math.min(4, Math.round(baseFrame.plasticLegCols || (carcassW > 950 ? 3 : 2))),
      );
      const edgeInsetX = Math.min(carcassW / 3, Math.max(45, legDia / 2 + 28));
      const xStart = carcassXMin + edgeInsetX;
      const xEnd = carcassXMax - edgeInsetX;
      const legPositionsX: number[] = [];
      for (let i = 0; i < legCols; i++) {
        const ratio = legCols === 1 ? 0.5 : i / (legCols - 1);
        legPositionsX.push(round1(xStart + ratio * (xEnd - xStart)));
      }

      const frontSetback = Math.max(
        30,
        Math.min(D / 2 - 20, baseFrame.plasticLegFrontSetback || 65),
      );
      const backSetback = Math.max(
        30,
        Math.min(D / 2 - 20, baseFrame.plasticLegBackSetback || 60),
      );
      const legPositionsZ = [-D / 2 + backSetback, D / 2 - frontSetback];
      let legIdx = 1;
      for (const lx of legPositionsX) {
        for (const lz of legPositionsZ) {
          accs.push({
            id: `${mod.id}_leg_${legIdx++}`,
            moduleId: mod.id,
            kind: 'adjustable_leg',
            localPosition: {x: lx, y: plinthH / 2, z: lz},
            size3D: {x: legDia, y: plinthH, z: legDia},
            moduleOriginWorld: origin,
            moduleRotationYRad: rotRad,
            colorHex: '#1E293B',
          });
        }
      }
    }

    // 2. Gola Aluminum Profile Rail (handleStyle === 'gola')
    const isWallCab =
      config.preset === 'wall_kitchen' || config.preset === 'wall_flip_up';
    if (config.handleStyle === 'gola' && !isWallCab && carcassTopY <= 1200) {
      accs.push({
        id: `${mod.id}_gola_top`,
        moduleId: mod.id,
        kind: 'gola_rail',
        localPosition: {
          x: carcassCenterX,
          y: carcassTopY - GOLA_GAP_MM / 2,
          z: D / 2 - 8,
        },
        size3D: {x: carcassW - 2, y: GOLA_GAP_MM - 2, z: 22},
        moduleOriginWorld: origin,
        moduleRotationYRad: rotRad,
        colorHex: '#94A3B8',
      });
    }

    // 3. Stone Countertop & Backsplash (on floor kitchen cabinets)
    if (config.hasCountertop && mod.elevationY === 0 && H <= 1050) {
      const ctThick = config.countertopThickness ?? 20;
      const overhang = 22;
      accs.push({
        id: `${mod.id}_countertop`,
        moduleId: mod.id,
        kind: 'countertop',
        localPosition: {
          x: 0,
          y: H + ctThick / 2,
          z: overhang / 2,
        },
        size3D: {x: W + 2, y: ctThick, z: D + overhang},
        moduleOriginWorld: origin,
        moduleRotationYRad: rotRad,
        colorHex: '#F1F5F9',
      });

      if (config.hasBacksplash) {
        accs.push({
          id: `${mod.id}_backsplash`,
          moduleId: mod.id,
          kind: 'backsplash',
          localPosition: {
            x: 0,
            y: H + ctThick + 55,
            z: -D / 2 + 10,
          },
          size3D: {x: W + 2, y: 110, z: 20},
          moduleOriginWorld: origin,
          moduleRotationYRad: rotRad,
          colorHex: '#E2E8F0',
        });
      }
    }

    // 4. Per-column Hanging Rods & Appliance Oven Frame
    for (const bay of bays) {
      const col = bay.col;
      const loftH =
        col.topLoftHeight > 120 && innerH > col.topLoftHeight + 360
          ? col.topLoftHeight
          : 0;
      const bayUsableTopY =
        loftH > 0 ? carcassTopY - T - loftH - T : carcassTopY - T;

      if (col.hasHangingRod) {
        accs.push({
          id: `${mod.id}_rod_${bay.index}`,
          moduleId: mod.id,
          kind: 'hanging_rod',
          localPosition: {
            x: bay.bayCenterX,
            y: bayUsableTopY - 75,
            z: 20,
          },
          size3D: {x: bay.bayW - 8, y: 26, z: 16},
          moduleOriginWorld: origin,
          moduleRotationYRad: rotRad,
          colorHex: '#CBD5E1',
        });
      }

      if (
        col.applianceNicheHeight > 220 &&
        innerH > col.applianceNicheHeight + 350
      ) {
        const drawerZoneH =
          col.drawerCount > 0
            ? Math.min((H - plinthH) * 0.36, col.drawerCount * 290)
            : 0;
        const nicheBottomY = plinthH + Math.max(T, drawerZoneH);
        const nicheTopY = Math.min(
          bayUsableTopY - 220,
          nicheBottomY + col.applianceNicheHeight,
        );
        const nicheMidY = (nicheBottomY + nicheTopY) / 2;
        const actualNicheH = nicheTopY - nicheBottomY - T;
        if (actualNicheH > 180) {
          accs.push({
            id: `${mod.id}_oven_${bay.index}`,
            moduleId: mod.id,
            kind: 'oven_frame',
            localPosition: {
              x: bay.bayCenterX,
              y: nicheMidY,
              z: D / 2 - 14,
            },
            size3D: {
              x: bay.bayW + 20,
              y: actualNicheH - 8,
              z: 26,
            },
            moduleOriginWorld: origin,
            moduleRotationYRad: rotRad,
            colorHex: '#1E293B',
          });
        }
      }
    }
  }

  return accs;
}

export interface SubdividedSpaceCell {
  spaceKey: string;
  label: string;
  colIdx: number;
  rowIdx: number;
  xMinMm: number; // Inner left X from cabinet left edge (0..W)
  xMaxMm: number; // Inner right X from cabinet left edge (0..W)
  yMinMm: number; // Inner bottom Y from cabinet floor (0..H)
  yMaxMm: number; // Inner top Y from cabinet floor (0..H)
  widthMm: number;
  heightMm: number;
}

/**
 * Computes all rectangular subdivided interior spaces ("không gian tủ chia")
 * formed by the cabinet shell, column dividers, column shelves/lofts, and
 * user-added custom vertical dividers & horizontal shelves.
 */
export function computeSubdividedSpaces(
  config: CabinetConfig,
): SubdividedSpaceCell[] {
  const env = resolveCarcassEnvelope(config);
  const {W, T, plinthH, carcassXMin, carcassXMax, carcassTopY} = env;
  const shell = {
    left: config.customShell?.left ?? true,
    right: config.customShell?.right ?? true,
    top: config.customShell?.top ?? true,
    bottom: config.customShell?.bottom ?? true,
  };

  // Convert carcass local X (-W/2..W/2) into 0..W coordinates from left edge
  const cavLeftX = round1(carcassXMin + W / 2 + (shell.left ? T : 0));
  const cavRightX = round1(carcassXMax + W / 2 - (shell.right ? T : 0));
  const cavBotY = round1(plinthH + (shell.bottom ? T : 0));
  const cavTopY = round1(carcassTopY - (shell.top ? T : 0));

  if (cavRightX - cavLeftX < 60 || cavTopY - cavBotY < 60) return [];

  // Collect vertical partition bands [leftX, rightX] (thickness intervals)
  type Band = {a: number; b: number};
  const vDividers: Band[] = [];

  const columns = resolveModuleColumns(config);
  const bays = computeBayLayouts(
    carcassXMin,
    carcassXMax,
    T,
    columns,
    config.doorOverlay,
    config.doorGap,
    shell.left ? T : 0,
    shell.right ? T : 0,
    0,
    0,
  );

  // Add column dividers
  for (let i = 0; i < bays.length - 1; i++) {
    const divLeft = round1(bays[i].rightWallX + W / 2);
    vDividers.push({a: divLeft, b: round1(divLeft + T)});
  }

  // Add custom vertical dividers
  const customPanels = config.customPanels ?? [];
  for (const cp of customPanels) {
    if (cp.kind !== 'vertical_divider') continue;
    const pT = cp.thicknessOverride && cp.thicknessOverride > 0 ? cp.thicknessOverride : T;
    const xA = round1(Math.max(cavLeftX, Math.min(cavRightX - pT, cp.xStartMm)));
    vDividers.push({a: xA, b: round1(xA + pT)});
  }

  vDividers.sort((u, v) => u.a - v.a);

  // Build X spans (columns) strictly between vertical dividers
  const xSpans: {xMin: number; xMax: number; bayIdx: number}[] = [];
  let curX = cavLeftX;
  for (const d of vDividers) {
    if (d.a - curX >= 60) {
      xSpans.push({xMin: curX, xMax: d.a, bayIdx: xSpans.length});
    }
    curX = Math.max(curX, d.b);
  }
  if (cavRightX - curX >= 60) {
    xSpans.push({xMin: curX, xMax: cavRightX, bayIdx: xSpans.length});
  }

  // Collect all horizontal shelf intervals [yMin, yMax] with their active X span
  type HBar = {x1: number; x2: number; y1: number; y2: number};
  const hBars: HBar[] = [];

  // Column shelves & top loft separator
  for (const bay of bays) {
    const col = bay.col;
    const bx1 = round1(bay.leftWallX + W / 2);
    const bx2 = round1(bay.rightWallX + W / 2);
    const innerH = cavTopY - cavBotY;
    const loftH =
      col.topLoftHeight > 120 && innerH > col.topLoftHeight + 360
        ? col.topLoftHeight
        : 0;
    const bayUsableTopY = loftH > 0 ? cavTopY - loftH - T : cavTopY;
    if (loftH > 0) {
      hBars.push({
        x1: bx1,
        x2: bx2,
        y1: round1(bayUsableTopY),
        y2: round1(bayUsableTopY + T),
      });
    }
    if (col.shelfCount > 0 && bayUsableTopY - cavBotY > 120) {
      const step = (bayUsableTopY - cavBotY) / (col.shelfCount + 1);
      for (let s = 0; s < col.shelfCount; s++) {
        const sy = cavBotY + step * (s + 1);
        hBars.push({
          x1: bx1,
          x2: bx2,
          y1: round1(sy - T / 2),
          y2: round1(sy + T / 2),
        });
      }
    }
  }

  // Custom horizontal shelves
  for (const cp of customPanels) {
    if (cp.kind !== 'horizontal_shelf') continue;
    const pT = cp.thicknessOverride && cp.thicknessOverride > 0 ? cp.thicknessOverride : T;
    const x1 =
      cp.spanWidthMm <= 0
        ? cavLeftX
        : round1(Math.max(cavLeftX, cp.xStartMm));
    const x2 =
      cp.spanWidthMm <= 0
        ? cavRightX
        : round1(Math.min(cavRightX, cp.xStartMm + cp.spanWidthMm));
    const y1 = round1(Math.max(cavBotY, Math.min(cavTopY - pT, cp.yStartMm)));
    hBars.push({x1, x2, y1, y2: round1(y1 + pT)});
  }

  // Partition each X span vertically using intersecting horizontal bars
  const cells: SubdividedSpaceCell[] = [];
  xSpans.forEach((xs, colIdx) => {
    const midX = (xs.xMin + xs.xMax) / 2;
    const localBars = hBars
      .filter((b) => b.x1 <= midX + 5 && b.x2 >= midX - 5)
      .sort((u, v) => u.y1 - v.y1);

    const ySpans: {yMin: number; yMax: number}[] = [];
    let curY = cavBotY;
    for (const bar of localBars) {
      if (bar.y1 - curY >= 60) {
        ySpans.push({yMin: curY, yMax: bar.y1});
      }
      curY = Math.max(curY, bar.y2);
    }
    if (cavTopY - curY >= 60) {
      ySpans.push({yMin: curY, yMax: cavTopY});
    }

    ySpans.forEach((ys, rowIdx) => {
      const widthMm = round1(xs.xMax - xs.xMin);
      const heightMm = round1(ys.yMax - ys.yMin);
      const colLabel = xSpans.length > 1 ? `K${colIdx + 1}` : 'K1';
      const rowLabel =
        ySpans.length > 1 ? `Ô${rowIdx + 1}` : 'Toàn khoang';
      cells.push({
        spaceKey: `c${colIdx}_r${rowIdx}`,
        label: `${colLabel} · ${rowLabel}`,
        colIdx,
        rowIdx,
        xMinMm: round1(xs.xMin),
        xMaxMm: round1(xs.xMax),
        yMinMm: round1(ys.yMin),
        yMaxMm: round1(ys.yMax),
        widthMm,
        heightMm,
      });
    });
  });

  return cells;
}

