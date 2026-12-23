import {
  createDefaultColumn,
  DEFAULT_PROJECT_MATERIALS,
  mergeDrawerBoxConfig,
} from '../config/presets';
import {
  AutoEdgeRuleId,
  BackEdgeConfig,
  BackMountPreset,
  BaseFrameConfig,
  Bevel45EdgeMode,
  CabinetColumnConfig,
  CabinetConfig,
  CabinetModule,
  ClonedPanelSpec,
  CompartmentSpaceAttachment,
  ContourPoint2D,
  DoorFaceStyle,
  DoorOverlayType,
  DoorStopperConfig,
  DoorStopperSidesMask,
  DoorSwingType,
  DrawerBottomWallMeta,
  DrawerBoxConfig,
  DrawerFrontMountStyle,
  DrawerSlideType,
  DrawerSplitMode,
  EdgeBanding,
  HandleOrientation,
  HandlePosition,
  HandleStyle,
  ModuleAccessory3D,
  Panel,
  PanelBevel45Info,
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

export function resolveDoorStopperSides(
  ds: DoorStopperConfig,
): DoorStopperSidesMask {
  if (ds.placement === 'custom' && ds.customSides) {
    return {
      top: Boolean(ds.customSides.top),
      bottom: Boolean(ds.customSides.bottom),
      left: Boolean(ds.customSides.left),
      right: Boolean(ds.customSides.right),
      centerVertical: Boolean(ds.customSides.centerVertical),
    };
  }
  switch (ds.placement) {
    case 'top':
      return {top: true, bottom: false, left: false, right: false, centerVertical: false};
    case 'bottom':
      return {top: false, bottom: true, left: false, right: false, centerVertical: false};
    case 'top_bottom':
      return {top: true, bottom: true, left: false, right: false, centerVertical: false};
    case 'center_vertical':
      return {top: false, bottom: false, left: false, right: false, centerVertical: true};
    case 'sides':
      return {top: false, bottom: false, left: true, right: true, centerVertical: false};
    case 'perimeter_4':
      return {top: true, bottom: true, left: true, right: true, centerVertical: false};
    default:
      return {top: true, bottom: true, left: false, right: false, centerVertical: false};
  }
}

export function resolveDoorStopperEffectiveSetback(
  ds: DoorStopperConfig,
  boardT: number,
): number {
  const bumper = Math.max(0, Math.min(5, ds.bumperThicknessMm ?? 2));
  if (ds.autoSetbackByDoor) {
    return round1(boardT + bumper);
  }
  const base = Math.max(0, ds.setbackMm ?? boardT + 2);
  return round1(base + (ds.bumperThicknessMm !== undefined ? bumper : 0));
}

interface ResolvedBevel45Spec {
  active: boolean;
  gapMm: number;
  extraGap: number;
  angleDeg: number;
  mode: 'top' | 'bottom' | 'vertical_open' | 'both_horizontal';
}

function resolveBevel45Spec(
  config: CabinetConfig,
  style: DoorFaceStyle,
  kind: 'drawer' | DoorSwingType,
  overrideGapMm?: number,
  overrideEdge?: Bevel45EdgeMode,
): ResolvedBevel45Spec {
  if (style !== 'bevel_45') {
    return {active: false, gapMm: 0, extraGap: 0, angleDeg: 45, mode: 'top'};
  }
  const rawGap = overrideGapMm ?? config.bevel45GapMm ?? 22;
  const gapMm = Math.max(0, Math.min(45, round1(rawGap)));
  const extraGap = Math.max(0, round1(gapMm - config.doorGap));
  const angleDeg = Math.max(30, Math.min(60, config.bevel45AngleDeg ?? 45));
  const requested: Bevel45EdgeMode = overrideEdge ?? config.bevel45Edge ?? 'auto';

  let mode: ResolvedBevel45Spec['mode'];
  if (requested === 'auto') {
    if (kind === 'drawer') {
      mode = 'top';
    } else if (
      kind === 'flip_up' ||
      config.preset === 'wall_kitchen' ||
      config.preset === 'wall_flip_up'
    ) {
      mode = 'bottom';
    } else if (
      config.height >= 1500 ||
      config.preset === 'wardrobe' ||
      config.preset === 'closet_3bay' ||
      config.preset === 'pantry_tall'
    ) {
      mode = 'vertical_open';
    } else {
      mode = 'top';
    }
  } else {
    mode = requested;
  }

  return {active: true, gapMm, extraGap, angleDeg, mode};
}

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

export function mapDoorOverlayToDrawerMount(
  overlay: DoorOverlayType,
): DrawerFrontMountStyle {
  if (overlay === 'half_overlay') return 'half_overlay';
  if (overlay === 'inset') return 'inset';
  return 'overlay';
}

export function mapDrawerMountToDoorOverlay(
  mount: DrawerFrontMountStyle,
): DoorOverlayType | 'inner_hidden' {
  if (mount === 'inner_hidden') return 'inner_hidden';
  if (mount === 'half_overlay') return 'half_overlay';
  if (mount === 'inset') return 'inset';
  return 'full_overlay';
}

function resolveFrontPlaneZ(
  overlay: DoorOverlayType | 'inner_hidden',
  D: number,
  T: number,
): number {
  if (overlay === 'inner_hidden') return round1(D / 2 - T - 22 - T / 2);
  if (overlay === 'inset') return round1(D / 2 - T / 2 - 1);
  return round1(D / 2 + 2 + T / 2);
}

function computeColumnSpanX(
  bayIdx: number,
  bayCount: number,
  leftWallX: number,
  rightWallX: number,
  carcassXMin: number,
  carcassXMax: number,
  leftWallT: number,
  rightWallT: number,
  T: number,
  overlay: DoorOverlayType | 'inner_hidden',
  doorGap: number,
  doorLeftCover: number,
  doorRightCover: number,
): {leftX: number; rightX: number; width: number; centerX: number} {
  let leftX: number;
  let rightX: number;
  if (overlay === 'inset' || overlay === 'inner_hidden') {
    leftX = leftWallX + doorGap;
    rightX = rightWallX - doorGap;
  } else {
    const isHalf = overlay === 'half_overlay';
    const baseLeftX =
      bayIdx === 0
        ? isHalf
          ? carcassXMin + leftWallT / 2 + doorGap / 2
          : carcassXMin + doorGap / 2
        : leftWallX - T / 2 + doorGap / 2;
    const baseRightX =
      bayIdx === bayCount - 1
        ? isHalf
          ? carcassXMax - rightWallT / 2 - doorGap / 2
          : carcassXMax - doorGap / 2
        : rightWallX + T / 2 - doorGap / 2;

    leftX =
      bayIdx === 0 && doorLeftCover > 0
        ? Math.max(baseLeftX, carcassXMin + doorLeftCover + doorGap)
        : baseLeftX;
    rightX =
      bayIdx === bayCount - 1 && doorRightCover > 0
        ? Math.min(baseRightX, carcassXMax - doorRightCover - doorGap)
        : baseRightX;
  }
  const width = Math.max(60, round1(rightX - leftX));
  return {
    leftX: round1(leftX),
    rightX: round1(leftX + width),
    width,
    centerX: round1(leftX + width / 2),
  };
}

function computeColumnSpanY(
  zoneBotY: number,
  zoneTopY: number,
  touchesCarcassBottom: boolean,
  touchesCarcassTop: boolean,
  bottomWallT: number,
  topWallT: number,
  T: number,
  overlay: DoorOverlayType | 'inner_hidden',
  doorGap: number,
  doorTopCover: number,
): {botY: number; topY: number; height: number; centerY: number} {
  let botY: number;
  let topY: number;
  if (overlay === 'inset' || overlay === 'inner_hidden') {
    botY = touchesCarcassBottom
      ? zoneBotY + bottomWallT + doorGap
      : zoneBotY + T / 2 + doorGap;
    topY = touchesCarcassTop
      ? zoneTopY - topWallT - doorGap
      : zoneTopY - T / 2 - doorGap;
  } else {
    const isHalf = overlay === 'half_overlay';
    botY = touchesCarcassBottom
      ? isHalf
        ? zoneBotY + bottomWallT / 2 + doorGap / 2
        : zoneBotY + doorGap / 2
      : zoneBotY + doorGap / 2;
    const baseTopY = touchesCarcassTop
      ? isHalf
        ? zoneTopY - topWallT / 2 - doorGap / 2
        : zoneTopY - doorGap / 2
      : zoneTopY - doorGap / 2;
    topY =
      touchesCarcassTop && doorTopCover > 0
        ? Math.min(baseTopY, zoneTopY - doorTopCover - doorGap)
        : baseTopY;
  }
  const height = Math.max(60, round1(topY - botY));
  return {
    botY: round1(botY),
    topY: round1(botY + height),
    height,
    centerY: round1(botY + height / 2),
  };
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
      drawerCols: config.drawerCols ?? 1,
      drawerSplitMode: config.drawerSplitMode ?? 'separate_boxes',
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
    case 'drawer_spacer':
      return makeEdgeBanding(0, 0, 0, bodyEb);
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
  bevel45Info?: PanelBevel45Info;
  handleStyleOverride?: HandleStyle;
  handlePositionOverride?: HandlePosition;
  handleOrientationOverride?: HandleOrientation;
  handleEdgeOffsetOverride?: number;
  drawerBottomMeta?: DrawerBottomWallMeta;
  edgeBandingOverride?: EdgeBanding;
  defaultContour?: ContourPoint2D[];
  defaultContourLabel?: string;
  isCloned?: boolean;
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
    const baseThickness =
      args.thicknessOverride ?? (customMatId ? resolvedMat.thickness : T);

    const sizeOverride = mod.panelSizeOverrides?.[args.localId];
    const baseSize3D: Vec3 = {...args.size3D};
    const axisKeyOf = (v: Vec3): 'x' | 'y' | 'z' => {
      if (Math.abs(v.x) >= Math.abs(v.y) && Math.abs(v.x) >= Math.abs(v.z)) {
        return 'x';
      }
      if (Math.abs(v.y) >= Math.abs(v.z)) return 'y';
      return 'z';
    };

    const lenAxisKey: 'x' | 'y' | 'z' =
      args.role === 'back'
        ? baseSize3D.y > baseSize3D.x
          ? 'y'
          : 'x'
        : args.role === 'drawer_bottom'
          ? baseSize3D.z > baseSize3D.x
            ? 'z'
            : 'x'
          : axisKeyOf(args.axisMap.uAxis);
    const widAxisKey: 'x' | 'y' | 'z' =
      args.role === 'back'
        ? lenAxisKey === 'y'
          ? 'x'
          : 'y'
        : args.role === 'drawer_bottom'
          ? lenAxisKey === 'z'
            ? 'x'
            : 'z'
          : axisKeyOf(args.axisMap.vAxis);
    const thickAxisKey = axisKeyOf(args.axisMap.nAxis);

    const effSize3D: Vec3 = {...baseSize3D};
    const anchorShift: Vec3 = {x: 0, y: 0, z: 0};
    let thickness = baseThickness;
    let hasManualSize = false;

    if (sizeOverride) {
      if (
        typeof sizeOverride.lengthMm === 'number' &&
        Number.isFinite(sizeOverride.lengthMm) &&
        sizeOverride.lengthMm > 0
      ) {
        const nextL = round1(Math.max(20, Math.min(2440, sizeOverride.lengthMm)));
        const deltaL = nextL - effSize3D[lenAxisKey];
        if (Math.abs(deltaL) > 0.05) {
          effSize3D[lenAxisKey] = nextL;
          hasManualSize = true;
          if (sizeOverride.anchorU === 'start') {
            anchorShift[lenAxisKey] += deltaL / 2;
          } else if (sizeOverride.anchorU === 'end') {
            anchorShift[lenAxisKey] -= deltaL / 2;
          }
        }
      }
      if (
        typeof sizeOverride.widthMm === 'number' &&
        Number.isFinite(sizeOverride.widthMm) &&
        sizeOverride.widthMm > 0
      ) {
        const nextW = round1(Math.max(20, Math.min(2440, sizeOverride.widthMm)));
        const deltaW = nextW - effSize3D[widAxisKey];
        if (Math.abs(deltaW) > 0.05) {
          effSize3D[widAxisKey] = nextW;
          hasManualSize = true;
          if (sizeOverride.anchorV === 'start') {
            anchorShift[widAxisKey] += deltaW / 2;
          } else if (sizeOverride.anchorV === 'end') {
            anchorShift[widAxisKey] -= deltaW / 2;
          }
        }
      }
      if (
        typeof sizeOverride.thicknessMm === 'number' &&
        Number.isFinite(sizeOverride.thicknessMm) &&
        sizeOverride.thicknessMm > 0
      ) {
        const nextT = round1(Math.max(3, Math.min(50, sizeOverride.thicknessMm)));
        if (Math.abs(nextT - thickness) > 0.05) {
          thickness = nextT;
          effSize3D[thickAxisKey] = nextT;
          hasManualSize = true;
        }
      }
    }

    const manualOverride = mod.manualEdgeOverrides?.[args.localId];
    const edgeBanding =
      manualOverride ??
      args.edgeBandingOverride ??
      resolveAutoEdgeBanding(
        args.role,
        config.edgeBandingThickness,
        config.autoEdgeRule,
        isWallCab,
      );

    const finishedLength = round1(
      hasManualSize
        ? effSize3D[lenAxisKey]
        : args.role === 'back'
          ? Math.max(effSize3D.x, effSize3D.y)
          : args.role === 'drawer_bottom'
            ? Math.max(effSize3D.x, effSize3D.z)
            : args.axisMap.uAxis.y !== 0
              ? effSize3D.y
              : args.axisMap.uAxis.x !== 0
                ? effSize3D.x
                : effSize3D.z,
    );
    const finishedWidth = round1(
      hasManualSize
        ? effSize3D[widAxisKey]
        : args.role === 'back'
          ? Math.min(effSize3D.x, effSize3D.y)
          : args.role === 'drawer_bottom'
            ? Math.min(effSize3D.x, effSize3D.z)
            : args.axisMap.vAxis.z !== 0
              ? effSize3D.z
              : args.axisMap.vAxis.x !== 0
                ? effSize3D.x
                : effSize3D.y,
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
    const fallbackContour =
      !contourOverride && args.defaultContour && args.defaultContour.length >= 3
        ? args.defaultContour
        : undefined;
    const rawContourPts = contourOverride?.points ?? fallbackContour;
    const customContour =
      rawContourPts && rawContourPts.length >= 3
        ? rawContourPts.map((pt) => ({
            x: round1(Math.max(0, Math.min(cutLength, pt.x))),
            y: round1(Math.max(0, Math.min(cutWidth, pt.y))),
          }))
        : undefined;

    // Clamped panel movement inside cabinet space W × H × D (never escapes cabinet envelope)
    const homePos: Vec3 = {
      x: round1(args.localPosition.x + anchorShift.x),
      y: round1(args.localPosition.y + anchorShift.y),
      z: round1(args.localPosition.z + anchorShift.z),
    };
    const posOffset = mod.panelPositionOverrides?.[args.localId];
    const hasManualPosition = Boolean(
      posOffset &&
        (Math.abs(posOffset.x) > 0.05 ||
          Math.abs(posOffset.y) > 0.05 ||
          Math.abs(posOffset.z) > 0.05),
    );

    const envMinX = Math.min(-W / 2 + effSize3D.x / 2, homePos.x);
    const envMaxX = Math.max(W / 2 - effSize3D.x / 2, homePos.x);
    const envMinY = Math.min(effSize3D.y / 2, homePos.y);
    const envMaxY = Math.max(H - effSize3D.y / 2, homePos.y);
    const envMinZ = Math.min(-D / 2 + effSize3D.z / 2, homePos.z);
    const envFrontLimitZ =
      args.isFront || args.role === 'scribe_filler'
        ? Math.max(D / 2, homePos.z + effSize3D.z / 2)
        : D / 2;
    const envMaxZ = Math.max(envFrontLimitZ - effSize3D.z / 2, homePos.z);

    const finalLocalPos: Vec3 = hasManualPosition
      ? {
          x: round1(clampVal(homePos.x + (posOffset?.x ?? 0), envMinX, envMaxX)),
          y: round1(clampVal(homePos.y + (posOffset?.y ?? 0), envMinY, envMaxY)),
          z: round1(clampVal(homePos.z + (posOffset?.z ?? 0), envMinZ, envMaxZ)),
        }
      : homePos;

    const appliedDx = finalLocalPos.x - args.localPosition.x;
    const appliedDy = finalLocalPos.y - args.localPosition.y;
    const appliedDz = finalLocalPos.z - args.localPosition.z;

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
      hasManualSize,
      homeSize3D: baseSize3D,
      hasManualPosition,
      homeLocalPosition: homePos,
      isCloned: args.isCloned,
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
      size3D: effSize3D,
      tiltAngleRad: args.tiltAngleRad,
      bayIndex: args.bayIndex,
      leftBoundaryLocalId: args.leftBoundaryLocalId,
      rightBoundaryLocalId: args.rightBoundaryLocalId,
      doorStyle: args.isFront ? (args.doorStyleOverride ?? doorStyle) : undefined,
      bevel45Info: args.isFront ? args.bevel45Info : undefined,
      handleStyle: args.isFront
        ? (args.handleStyleOverride ?? handleStyle)
        : undefined,
      handlePosition: args.isFront
        ? (args.handlePositionOverride ?? config.handlePosition ?? 'auto')
        : undefined,
      handleOrientation: args.isFront
        ? (args.handleOrientationOverride ?? config.handleOrientation ?? 'auto')
        : undefined,
      handleEdgeOffsetMm: args.isFront
        ? (args.handleEdgeOffsetOverride ?? config.handleEdgeOffsetMm ?? 32)
        : undefined,
      drawerBottomMeta: args.drawerBottomMeta,
      customContour,
      customContourLabel: contourOverride?.presetLabel ?? args.defaultContourLabel,
      axisMap: finalAxisMap,
      animation: finalAnimation,
    });
  };

  // Shared helper: emit drawer box (4 walls + configurable bottom mount like cabinet back)
  // and optional hinge-clearance side spacer strips (bạ gia giảm 2 bên chống vướng bản lề)
  const resolveEffectiveSpacerDims = (
    drwCfg: DrawerBoxConfig,
    availBayW: number,
  ) => {
    const active =
      drwCfg.spacerEnabled || drwCfg.boxKind === 'internal_hinge_spacer';
    if (!active) {
      return {
        active: false,
        leftW: 0,
        rightW: 0,
        leftLayers: 0,
        rightLayers: 0,
        layerT: T,
      };
    }
    const rawSide = Math.max(
      12,
      Math.min(80, Math.round(drwCfg.spacerThicknessMm || 36)),
    );
    const layerCountPerSide =
      drwCfg.spacerSplitLayers && rawSide > T
        ? Math.max(1, Math.round(rawSide / T))
        : 1;
    const layerT =
      drwCfg.spacerSplitLayers && rawSide > T ? T : rawSide;
    const nominalSideW = round1(layerCountPerSide * layerT);
    const wantLeft = drwCfg.spacerSides !== 'right';
    const wantRight = drwCfg.spacerSides !== 'left';
    const maxAllowedTotal = Math.max(0, availBayW - 110);
    const rawTotal = (wantLeft ? nominalSideW : 0) + (wantRight ? nominalSideW : 0);
    if (rawTotal <= 0 || maxAllowedTotal < 12) {
      return {
        active: false,
        leftW: 0,
        rightW: 0,
        leftLayers: 0,
        rightLayers: 0,
        layerT: T,
      };
    }
    const scale = rawTotal > maxAllowedTotal ? maxAllowedTotal / rawTotal : 1;
    const effLayerT = scale < 1 ? Math.max(10, round1(layerT * scale)) : layerT;
    const effSideW = round1(layerCountPerSide * effLayerT);
    return {
      active: true,
      leftW: wantLeft ? effSideW : 0,
      rightW: wantRight ? effSideW : 0,
      leftLayers: wantLeft ? layerCountPerSide : 0,
      rightLayers: wantRight ? layerCountPerSide : 0,
      layerT: effLayerT,
    };
  };

  const emitHingeClearanceSpacers = (opts: {
    idPrefix: string;
    codePrefix: string;
    labelPrefix: string;
    bayIdx?: number;
    bayLeftX: number;
    bayRightX: number;
    botY: number;
    topY: number;
    backZ: number;
    frontZ: number;
    spacer: ReturnType<typeof resolveEffectiveSpacerDims>;
    fallbackLeftBoundaryId?: string;
    fallbackRightBoundaryId?: string;
  }) => {
    let innerLeftBoundaryId = opts.fallbackLeftBoundaryId;
    let innerRightBoundaryId = opts.fallbackRightBoundaryId;
    if (!opts.spacer.active) {
      return {innerLeftBoundaryId, innerRightBoundaryId};
    }
    const spH = Math.max(60, round1(opts.topY - opts.botY));
    const spCenterY = round1(opts.botY + spH / 2);
    const spD = Math.max(120, round1(opts.frontZ - opts.backZ));
    const spCenterZ = round1(opts.backZ + spD / 2);

    for (let li = 0; li < opts.spacer.leftLayers; li++) {
      const layerId = `${opts.idPrefix}_spacer_l_${li + 1}`;
      const cx = round1(opts.bayLeftX + li * opts.spacer.layerT + opts.spacer.layerT / 2);
      pushPanel({
        localId: layerId,
        codeSuffix: `${opts.codePrefix}BGT${li + 1}`,
        name: `${opts.labelPrefix}Bạ gia giảm kéo (Trái${opts.spacer.leftLayers > 1 ? ` #${li + 1}` : ''})`,
        role: 'drawer_spacer',
        defaultMat: carcassMat,
        thicknessOverride: opts.spacer.layerT,
        isFront: false,
        bayIndex: opts.bayIdx,
        localPosition: {x: cx, y: spCenterY, z: spCenterZ},
        size3D: {x: opts.spacer.layerT, y: spH, z: spD},
        axisMap: {
          origin: {x: cx, y: spCenterY, z: spCenterZ},
          uAxis: {x: 0, y: 1, z: 0},
          vAxis: {x: 0, y: 0, z: 1},
          nAxis: {x: 1, y: 0, z: 0},
        },
      });
      innerLeftBoundaryId = layerId;
    }

    for (let ri = 0; ri < opts.spacer.rightLayers; ri++) {
      const layerId = `${opts.idPrefix}_spacer_r_${ri + 1}`;
      const cx = round1(opts.bayRightX - ri * opts.spacer.layerT - opts.spacer.layerT / 2);
      pushPanel({
        localId: layerId,
        codeSuffix: `${opts.codePrefix}BGP${ri + 1}`,
        name: `${opts.labelPrefix}Bạ gia giảm kéo (Phải${opts.spacer.rightLayers > 1 ? ` #${ri + 1}` : ''})`,
        role: 'drawer_spacer',
        defaultMat: carcassMat,
        thicknessOverride: opts.spacer.layerT,
        isFront: false,
        bayIndex: opts.bayIdx,
        localPosition: {x: cx, y: spCenterY, z: spCenterZ},
        size3D: {x: opts.spacer.layerT, y: spH, z: spD},
        axisMap: {
          origin: {x: cx, y: spCenterY, z: spCenterZ},
          uAxis: {x: 0, y: 1, z: 0},
          vAxis: {x: 0, y: 0, z: 1},
          nAxis: {x: -1, y: 0, z: 0},
        },
      });
      innerRightBoundaryId = layerId;
    }

    return {innerLeftBoundaryId, innerRightBoundaryId};
  };

  const emitConfiguredDrawerBox = (opts: {
    boxIdPrefix: string;
    codePrefix: string;
    namePrefix: string;
    dNum: number;
    subLabel: string;
    bayIdx?: number;
    leftBoundaryLocalId?: string;
    rightBoundaryLocalId?: string;
    subLeftX: number;
    subRightX: number;
    boxCenterY: number;
    boxCenterZ: number;
    boxH: number;
    boxDepth: number;
    slideType: DrawerSlideType;
    drwCfg: DrawerBoxConfig;
    anim: Panel['animation'];
  }) => {
    const {drwCfg, boxH, boxDepth, boxCenterY, boxCenterZ, slideType, anim} = opts;
    const wallT =
      drwCfg.wallThicknessMm > 0
        ? Math.max(9, Math.min(25, drwCfg.wallThicknessMm))
        : T;
    const bottomT =
      drwCfg.bottomThicknessMm > 0
        ? Math.max(3, Math.min(25, drwCfg.bottomThicknessMm))
        : Tb;
    const sideClear =
      drwCfg.sideClearanceMm > 0
        ? Math.max(2, Math.min(30, drwCfg.sideClearanceMm))
        : slideType === 'side_mount'
          ? 13
          : 5;

    const subW = Math.max(70, opts.subRightX - opts.subLeftX);
    const subCenterX = (opts.subLeftX + opts.subRightX) / 2;
    const boxOuterW = Math.max(60, subW - 2 * sideClear);
    const boxInnerW = Math.max(32, boxOuterW - 2 * wallT);

    const edges = drwCfg.bottomEdges ?? {
      left: 'groove',
      right: 'groove',
      front: 'groove',
      back: 'groove',
    };
    const grooveD = Math.max(
      2,
      Math.min(Math.max(2, wallT - 3), drwCfg.bottomGrooveDepthMm ?? 6),
    );
    const rabbetD = Math.max(
      2,
      Math.min(Math.max(2, wallT - 2), drwCfg.bottomRabbetDepthMm ?? 8),
    );
    const hasAnyOverlay =
      edges.left === 'overlay' ||
      edges.right === 'overlay' ||
      edges.front === 'overlay' ||
      edges.back === 'overlay';
    const hasAnyRabbet =
      edges.left === 'rabbet' ||
      edges.right === 'rabbet' ||
      edges.front === 'rabbet' ||
      edges.back === 'rabbet';

    const effInsetMm =
      hasAnyOverlay || hasAnyRabbet
        ? 0
        : Math.max(
            0,
            Math.min(
              Math.max(0, boxH - bottomT - 12),
              drwCfg.bottomInsetMm ?? (slideType === 'undermount' ? 12 : 6),
            ),
          );

    const boxBotY = boxCenterY - boxH / 2;
    const bottomCenterY = round1(boxBotY + effInsetMm + bottomT / 2);

    const wallGeom = (edgeMode: BackEdgeConfig['left']) => {
      const trimBot = edgeMode === 'overlay' ? bottomT : 0;
      const h = Math.max(35, round1(boxH - trimBot));
      const cy = round1(boxBotY + trimBot + h / 2);
      const meta: DrawerBottomWallMeta = {
        edgeMode,
        bottomThicknessMm: bottomT,
        bottomInsetMm: effInsetMm,
        grooveDepthMm: grooveD,
        rabbetDepthMm: rabbetD,
      };
      return {h, cy, meta};
    };

    const leftWG = wallGeom(edges.left);
    const rightWG = wallGeom(edges.right);
    const frontWG = wallGeom(edges.front);
    const backWG = wallGeom(edges.back);

    pushPanel({
      localId: `${opts.boxIdPrefix}_side_l`,
      codeSuffix: `${opts.codePrefix}HK${opts.dNum}L`,
      name: `${opts.namePrefix}Hồi kéo ${opts.subLabel} (Trái)`,
      role: 'drawer_side',
      defaultMat: carcassMat,
      thicknessOverride: wallT,
      isFront: false,
      bayIndex: opts.bayIdx,
      leftBoundaryLocalId: opts.leftBoundaryLocalId,
      rightBoundaryLocalId: opts.rightBoundaryLocalId,
      drawerBottomMeta: leftWG.meta,
      localPosition: {
        x: subCenterX - boxOuterW / 2 + wallT / 2,
        y: leftWG.cy,
        z: boxCenterZ,
      },
      size3D: {x: wallT, y: leftWG.h, z: boxDepth},
      animation: anim,
      axisMap: {
        origin: {
          x: subCenterX - boxOuterW / 2 + wallT / 2,
          y: leftWG.cy,
          z: boxCenterZ,
        },
        uAxis: {x: 0, y: 0, z: 1},
        vAxis: {x: 0, y: 1, z: 0},
        nAxis: {x: 1, y: 0, z: 0},
      },
    });

    pushPanel({
      localId: `${opts.boxIdPrefix}_side_r`,
      codeSuffix: `${opts.codePrefix}HK${opts.dNum}R`,
      name: `${opts.namePrefix}Hồi kéo ${opts.subLabel} (Phải)`,
      role: 'drawer_side',
      defaultMat: carcassMat,
      thicknessOverride: wallT,
      isFront: false,
      bayIndex: opts.bayIdx,
      leftBoundaryLocalId: opts.leftBoundaryLocalId,
      rightBoundaryLocalId: opts.rightBoundaryLocalId,
      drawerBottomMeta: rightWG.meta,
      localPosition: {
        x: subCenterX + boxOuterW / 2 - wallT / 2,
        y: rightWG.cy,
        z: boxCenterZ,
      },
      size3D: {x: wallT, y: rightWG.h, z: boxDepth},
      animation: anim,
      axisMap: {
        origin: {
          x: subCenterX + boxOuterW / 2 - wallT / 2,
          y: rightWG.cy,
          z: boxCenterZ,
        },
        uAxis: {x: 0, y: 0, z: 1},
        vAxis: {x: 0, y: 1, z: 0},
        nAxis: {x: -1, y: 0, z: 0},
      },
    });

    pushPanel({
      localId: `${opts.boxIdPrefix}_inner_front`,
      codeSuffix: `${opts.codePrefix}TK${opts.dNum}T`,
      name: `${opts.namePrefix}Thành trước hộp kéo ${opts.subLabel}`,
      role: 'drawer_inner_front',
      defaultMat: carcassMat,
      thicknessOverride: wallT,
      isFront: false,
      bayIndex: opts.bayIdx,
      drawerBottomMeta: frontWG.meta,
      localPosition: {
        x: subCenterX,
        y: frontWG.cy,
        z: boxCenterZ + boxDepth / 2 - wallT / 2,
      },
      size3D: {x: boxInnerW, y: frontWG.h, z: wallT},
      animation: anim,
      axisMap: {
        origin: {
          x: subCenterX,
          y: frontWG.cy,
          z: boxCenterZ + boxDepth / 2 - wallT / 2,
        },
        uAxis: {x: 1, y: 0, z: 0},
        vAxis: {x: 0, y: 1, z: 0},
        nAxis: {x: 0, y: 0, z: -1},
      },
    });

    pushPanel({
      localId: `${opts.boxIdPrefix}_back`,
      codeSuffix: `${opts.codePrefix}TK${opts.dNum}S`,
      name: `${opts.namePrefix}Hậu hộp kéo ${opts.subLabel}`,
      role: 'drawer_back',
      defaultMat: carcassMat,
      thicknessOverride: wallT,
      isFront: false,
      bayIndex: opts.bayIdx,
      drawerBottomMeta: backWG.meta,
      localPosition: {
        x: subCenterX,
        y: backWG.cy,
        z: boxCenterZ - boxDepth / 2 + wallT / 2,
      },
      size3D: {x: boxInnerW, y: backWG.h, z: wallT},
      animation: anim,
      axisMap: {
        origin: {
          x: subCenterX,
          y: backWG.cy,
          z: boxCenterZ - boxDepth / 2 + wallT / 2,
        },
        uAxis: {x: 1, y: 0, z: 0},
        vAxis: {x: 0, y: 1, z: 0},
        nAxis: {x: 0, y: 0, z: 1},
      },
    });

    // Exact 4-edge drawer bottom dimensions matching cabinet back logic
    const outerLeftX = subCenterX - boxOuterW / 2;
    const outerRightX = subCenterX + boxOuterW / 2;
    const innerLeftX = outerLeftX + wallT;
    const innerRightX = outerRightX - wallT;
    const outerBackZ = boxCenterZ - boxDepth / 2;
    const outerFrontZ = boxCenterZ + boxDepth / 2;
    const innerBackZ = outerBackZ + wallT;
    const innerFrontZ = outerFrontZ - wallT;

    const edgeExtend = (mode: BackEdgeConfig['left']) =>
      mode === 'groove'
        ? grooveD
        : mode === 'rabbet'
          ? rabbetD
          : mode === 'overlay'
            ? wallT
            : 0;

    const botMinX = innerLeftX - edgeExtend(edges.left);
    const botMaxX = innerRightX + edgeExtend(edges.right);
    const botMinZ = innerBackZ - edgeExtend(edges.back);
    const botMaxZ = innerFrontZ + edgeExtend(edges.front);

    const drwBottomW = Math.max(30, round1(botMaxX - botMinX));
    const drwBottomD = Math.max(40, round1(botMaxZ - botMinZ));
    const drwBottomCX = round1((botMinX + botMaxX) / 2);
    const drwBottomCZ = round1((botMinZ + botMaxZ) / 2);
    const bottomDefaultMat =
      bottomT >= T - 1 ? carcassMat : backMat;

    pushPanel({
      localId: `${opts.boxIdPrefix}_bottom`,
      codeSuffix: `${opts.codePrefix}DK${opts.dNum}`,
      name: `${opts.namePrefix}Đáy ngăn kéo ${opts.subLabel}`,
      role: 'drawer_bottom',
      defaultMat: bottomDefaultMat,
      thicknessOverride: bottomT,
      isFront: false,
      bayIndex: opts.bayIdx,
      localPosition: {
        x: drwBottomCX,
        y: bottomCenterY,
        z: drwBottomCZ,
      },
      size3D: {x: drwBottomW, y: bottomT, z: drwBottomD},
      animation: anim,
      axisMap: {
        origin: {
          x: drwBottomCX,
          y: bottomCenterY,
          z: drwBottomCZ,
        },
        uAxis: {x: 1, y: 0, z: 0},
        vAxis: {x: 0, y: 0, z: 1},
        nAxis: {x: 0, y: 1, z: 0},
      },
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

    // 7d. Drawers inside this column (supports 2-axis vertical rows × horizontal columns, configurable box/bottom & hinge-clearance side spacers)
    if (drawerCount > 0 && drawerZoneH >= 100) {
      const colDrwBoxCfg = mergeDrawerBoxConfig(config.drawerBoxConfig);
      const colDrwOverlay: DoorOverlayType =
        col.doorOverlay ?? config.doorOverlay;
      const isSpacerInternalKind =
        colDrwBoxCfg.boxKind === 'internal_hinge_spacer';
      const isInternalWardrobeDrawer =
        isSpacerInternalKind ||
        (col.doorMode !== 'none' &&
          (config.preset === 'wardrobe' || config.preset === 'closet_3bay') &&
          !drawersAtTop &&
          nicheH === 0);
      const effDrwOverlay: DoorOverlayType | 'inner_hidden' =
        isInternalWardrobeDrawer ? 'inner_hidden' : colDrwOverlay;

      const drwCols = Math.max(
        1,
        Math.min(4, Math.round(col.drawerCols ?? config.drawerCols ?? 1)),
      );
      const drwSplitMode: DrawerSplitMode =
        col.drawerSplitMode ?? config.drawerSplitMode ?? 'separate_boxes';

      const internalSetback = isSpacerInternalKind
        ? Math.max(0, Math.min(80, colDrwBoxCfg.spacerFrontSetbackMm ?? 26))
        : 26;

      const maxBoxDepth = Math.max(
        150,
        D / 2 -
          backFrontFaceZ -
          (isInternalWardrobeDrawer ? internalSetback + T + 12 : 35),
      );
      const boxDepth =
        colDrwBoxCfg.boxDepthMm > 0
          ? Math.max(150, Math.min(maxBoxDepth, colDrwBoxCfg.boxDepthMm))
          : Math.max(180, Math.min(500, Math.floor(maxBoxDepth / 50) * 50));

      const drwZoneBotY = drawersAtTop
        ? carcassTopY - drawerZoneH
        : plinthH;
      const drwZoneTopY = drawersAtTop
        ? carcassTopY
        : isDrawerOnly
          ? loftH > 0
            ? bayUsableTopY + T / 2
            : carcassTopY
          : plinthH + drawerZoneH;
      const drwTouchesBot = !drawersAtTop;
      const drwTouchesTop =
        drawersAtTop || (isDrawerOnly && loftH === 0);

      // Hinge-clearance side spacer strips (bạ gia giảm 2 bên chống vướng bản lề)
      const colSpacer = resolveEffectiveSpacerDims(colDrwBoxCfg, bay.bayW);
      const spBotY = drwTouchesBot
        ? plinthH + bottomWallT
        : drwZoneBotY + T / 2;
      const spTopY = drwTouchesTop
        ? carcassTopY - topWallT
        : drwZoneTopY - T / 2;
      const boxFrontPlaneZ = isInternalWardrobeDrawer
        ? D / 2 - T - internalSetback
        : colDrwOverlay === 'inset'
          ? D / 2 - T - 6
          : D / 2 - 6;
      const boxCenterZ = boxFrontPlaneZ - boxDepth / 2;
      const spBackZ =
        colDrwBoxCfg.spacerDepthMode === 'box'
          ? Math.max(backFrontFaceZ + 2, boxCenterZ - boxDepth / 2)
          : backFrontFaceZ + 2;
      const spFrontZ = isInternalWardrobeDrawer
        ? Math.min(D / 2 - 4, D / 2 - internalSetback + 4)
        : D / 2 - 4;

      const {
        innerLeftBoundaryId: effDrwLeftBoundId,
        innerRightBoundaryId: effDrwRightBoundId,
      } = emitHingeClearanceSpacers({
        idPrefix: `${idPrefix}drw`,
        codePrefix: colPrefix,
        labelPrefix: bays.length > 1 ? `K${bayIdx + 1} · ` : '',
        bayIdx,
        bayLeftX: bay.leftWallX,
        bayRightX: bay.rightWallX,
        botY: spBotY,
        topY: spTopY,
        backZ: spBackZ,
        frontZ: spFrontZ,
        spacer: colSpacer,
        fallbackLeftBoundaryId: leftBoundaryLocalId,
        fallbackRightBoundaryId: rightBoundaryLocalId,
      });

      const effBayLeftX = bay.leftWallX + colSpacer.leftW;
      const effBayRightX = bay.rightWallX - colSpacer.rightW;

      // Compute exact front X & Y bounds
      const rawDrwSpanX = computeColumnSpanX(
        bayIdx,
        bays.length,
        bay.leftWallX,
        bay.rightWallX,
        carcassXMin,
        carcassXMax,
        leftWallT,
        rightWallT,
        T,
        effDrwOverlay,
        doorGap,
        doorLeftCover,
        doorRightCover,
      );
      const drwSpanX = colSpacer.active
        ? {
            leftX: round1(effBayLeftX + doorGap),
            rightX: round1(effBayRightX - doorGap),
            width: Math.max(
              60,
              round1(effBayRightX - effBayLeftX - 2 * doorGap),
            ),
          }
        : rawDrwSpanX;

      const drwSpanY = computeColumnSpanY(
        drwZoneBotY,
        drwZoneTopY,
        drwTouchesBot,
        drwTouchesTop,
        bottomWallT,
        topWallT,
        T,
        effDrwOverlay,
        doorGap,
        doorTopCover,
      );

      // If handleStyle === 'gola', leave top Gola recess on base drawer stacks
      const hasTopGolaTrim =
        handleStyle === 'gola' &&
        (drawersAtTop || isDrawerOnly) &&
        !isWallCab &&
        loftH === 0 &&
        !isInternalWardrobeDrawer;
      const topGolaTrim = hasTopGolaTrim ? GOLA_GAP_MM : 0;
      const effSpanBotY = drwSpanY.botY;
      const effSpanH = Math.max(70, round1(drwSpanY.height - topGolaTrim));

      const golaBetweenGap =
        handleStyle === 'gola' && !isInternalWardrobeDrawer ? 16 : 0;
      const rowBetweenGap = doorGap + golaBetweenGap * 0.5;
      const rowBaseH = Math.max(
        60,
        round1((effSpanH - (drawerCount - 1) * rowBetweenGap) / drawerCount),
      );

      const colFrontW = Math.max(
        70,
        round1((drwSpanX.width - (drwCols - 1) * doorGap) / drwCols),
      );
      const drwFrontZ = isSpacerInternalKind
        ? D / 2 - internalSetback - T / 2
        : resolveFrontPlaneZ(effDrwOverlay, D, T);

      const boxH =
        colDrwBoxCfg.sideHeightMode === 'fixed'
          ? Math.max(
              50,
              Math.min(
                Math.max(55, round1(rowBaseH - 16)),
                Math.round(colDrwBoxCfg.sideHeightMm || 140),
              ),
            )
          : Math.max(
              60,
              Math.min(
                220,
                round1(
                  rowBaseH - (config.slideType === 'undermount' ? 42 : 34),
                ),
              ),
            );
      const pullDistance = Math.round(boxDepth * 0.72);

      const drwStyle: DoorFaceStyle = col.doorStyle ?? doorStyle;
      const drwBevel = resolveBevel45Spec(config, drwStyle, 'drawer');
      const drwBevelTopCut =
        drwBevel.active && !isInternalWardrobeDrawer
          ? drwBevel.extraGap
          : 0;
      const drwBevelInfo: PanelBevel45Info | undefined = drwBevel.active
        ? {
            edge:
              drwBevel.mode === 'bottom'
                ? 'bottom'
                : drwBevel.mode === 'both_horizontal'
                  ? 'top_bottom'
                  : 'top',
            gapMm: drwBevel.gapMm,
            angleDeg: drwBevel.angleDeg,
          }
        : undefined;

      // Internal vertical dividers when 2-axis horizontal split uses separate drawer boxes
      const subBayBounds: {leftX: number; rightX: number}[] = [];
      if (drwCols > 1 && drwSplitMode === 'separate_boxes') {
        const divH = Math.max(80, round1(spTopY - spBotY));
        const divDepth = Math.max(
          120,
          D / 2 - backFrontFaceZ - (isInternalWardrobeDrawer ? internalSetback + T : 12),
        );
        const divZ = backFrontFaceZ + 2 + divDepth / 2;
        const divCenters: number[] = [];

        for (let ci = 0; ci < drwCols - 1; ci++) {
          const splitX = round1(
            drwSpanX.leftX + (ci + 1) * colFrontW + (ci + 0.5) * doorGap,
          );
          const minAllowed = effBayLeftX + 75 * (ci + 1) + ci * T;
          const maxAllowed =
            effBayRightX - 75 * (drwCols - 1 - ci) - (drwCols - 2 - ci) * T;
          const divX = round1(
            Math.max(minAllowed, Math.min(maxAllowed, splitX)),
          );
          divCenters.push(divX);
          pushPanel({
            localId: `${idPrefix}drw_col_div_${ci + 1}`,
            codeSuffix: `${colPrefix}VT${ci + 1}`,
            name: `${bays.length > 1 ? `K${bayIdx + 1} · ` : ''}Vách chia cột thoại #${ci + 1}`,
            role: 'divider',
            defaultMat: carcassMat,
            thicknessOverride: T,
            isFront: false,
            bayIndex: bayIdx,
            localPosition: {x: divX, y: spBotY + divH / 2, z: divZ},
            size3D: {x: T, y: divH, z: divDepth},
            axisMap: {
              origin: {x: divX, y: spBotY + divH / 2, z: divZ},
              uAxis: {x: 0, y: 1, z: 0},
              vAxis: {x: 0, y: 0, z: 1},
              nAxis: {x: 1, y: 0, z: 0},
            },
          });
        }

        for (let ci = 0; ci < drwCols; ci++) {
          const sLeft = ci === 0 ? effBayLeftX : divCenters[ci - 1] + T / 2;
          const sRight =
            ci === drwCols - 1 ? effBayRightX : divCenters[ci] - T / 2;
          subBayBounds.push({leftX: sLeft, rightX: sRight});
        }
      } else {
        subBayBounds.push({leftX: effBayLeftX, rightX: effBayRightX});
      }

      const emitDrawerBox = (
        boxIdPrefix: string,
        dNum: number,
        subLeftX: number,
        subRightX: number,
        boxCenterY: number,
        anim: Panel['animation'],
      ) => {
        emitConfiguredDrawerBox({
          boxIdPrefix,
          codePrefix: '',
          namePrefix: '',
          dNum,
          subLabel: `#${dNum}`,
          bayIdx,
          leftBoundaryLocalId: effDrwLeftBoundId,
          rightBoundaryLocalId: effDrwRightBoundId,
          subLeftX,
          subRightX,
          boxCenterY,
          boxCenterZ,
          boxH,
          boxDepth,
          slideType: config.slideType,
          drwCfg: colDrwBoxCfg,
          anim,
        });
      };

      for (let i = 0; i < drawerCount; i++) {
        const rawSlotBot = effSpanBotY + i * (rowBaseH + rowBetweenGap);
        const rawSlotCenterY = rawSlotBot + rowBaseH / 2;
        const bevelTrimH =
          drwBevel.mode === 'both_horizontal'
            ? drwBevelTopCut * 1.5
            : drwBevelTopCut;
        const frontH = Math.max(55, round1(rowBaseH - bevelTrimH));
        const slotCenterY = round1(
          drwBevel.mode === 'bottom'
            ? rawSlotCenterY + drwBevelTopCut / 2
            : drwBevel.mode === 'both_horizontal'
              ? rawSlotCenterY
              : rawSlotCenterY - drwBevelTopCut / 2,
        );
        const boxCenterY =
          slotCenterY - (config.slideType === 'undermount' ? 4 : 6);

        if (drwCols > 1 && drwSplitMode === 'separate_boxes') {
          for (let ci = 0; ci < drwCols; ci++) {
            const dNum = drawerSeq++;
            const fCenterX = round1(
              drwSpanX.leftX + ci * (colFrontW + doorGap) + colFrontW / 2,
            );
            const anim: Panel['animation'] = {
              kind: 'drawer',
              pullDistance,
              drawerIndex: i * drwCols + ci,
            };
            const cellId = `${idPrefix}drawer_${i + 1}_c${ci + 1}`;
            pushPanel({
              localId: `${cellId}_front`,
              codeSuffix: `MK${dNum}`,
              name: `${bays.length > 1 ? `K${bayIdx + 1} · ` : ''}Mặt thoại H${i + 1}-C${ci + 1}`,
              role: 'drawer_front',
              defaultMat: frontMat,
              thicknessOverride: T,
              isFront: true,
              bayIndex: bayIdx,
              leftBoundaryLocalId: effDrwLeftBoundId,
              rightBoundaryLocalId: effDrwRightBoundId,
              doorStyleOverride: drwStyle,
              bevel45Info: drwBevelInfo,
              localPosition: {x: fCenterX, y: slotCenterY, z: drwFrontZ},
              size3D: {x: colFrontW, y: frontH, z: T},
              animation: anim,
              axisMap: {
                origin: {x: fCenterX, y: slotCenterY, z: drwFrontZ},
                uAxis: {x: 1, y: 0, z: 0},
                vAxis: {x: 0, y: 1, z: 0},
                nAxis: {x: 0, y: 0, z: -1},
              },
            });

            const sb = subBayBounds[ci];
            emitDrawerBox(cellId, dNum, sb.leftX, sb.rightX, boxCenterY, anim);
          }
        } else {
          const dNum = drawerSeq++;
          const anim: Panel['animation'] = {
            kind: 'drawer',
            pullDistance,
            drawerIndex: i,
          };
          for (let ci = 0; ci < drwCols; ci++) {
            const fCenterX = round1(
              drwSpanX.leftX + ci * (colFrontW + doorGap) + colFrontW / 2,
            );
            const frontLocalId =
              drwCols === 1
                ? `${idPrefix}drawer_${i + 1}_front`
                : `${idPrefix}drawer_${i + 1}_c${ci + 1}_front`;
            pushPanel({
              localId: frontLocalId,
              codeSuffix: drwCols === 1 ? `MK${dNum}` : `MK${dNum}-${ci + 1}`,
              name:
                drwCols === 1
                  ? `${bays.length > 1 ? `K${bayIdx + 1} · ` : ''}Mặt ngăn kéo #${i + 1}`
                  : `${bays.length > 1 ? `K${bayIdx + 1} · ` : ''}Mặt thoại H${i + 1}-C${ci + 1}`,
              role: 'drawer_front',
              defaultMat: frontMat,
              thicknessOverride: T,
              isFront: true,
              bayIndex: bayIdx,
              leftBoundaryLocalId: effDrwLeftBoundId,
              rightBoundaryLocalId: effDrwRightBoundId,
              doorStyleOverride: drwStyle,
              bevel45Info: drwBevelInfo,
              localPosition: {x: fCenterX, y: slotCenterY, z: drwFrontZ},
              size3D: {x: colFrontW, y: frontH, z: T},
              animation: anim,
              axisMap: {
                origin: {x: fCenterX, y: slotCenterY, z: drwFrontZ},
                uAxis: {x: 1, y: 0, z: 0},
                vAxis: {x: 0, y: 1, z: 0},
                nAxis: {x: 0, y: 0, z: -1},
              },
            });
          }
          emitDrawerBox(
            `${idPrefix}drawer_${i + 1}`,
            dNum,
            effBayLeftX,
            effBayRightX,
            boxCenterY,
            anim,
          );
        }
      }
    }

    // 7e. Doors for this column (unified overlay geometry matching drawers 1-to-1)
    const isWardrobeFullDoor =
      col.doorMode !== 'none' &&
      (config.preset === 'wardrobe' || config.preset === 'closet_3bay') &&
      nicheH === 0;

    const effDoorBottomY = isWardrobeFullDoor ? plinthH : doorZoneBottomY;
    const rawEffDoorTopY = isWardrobeFullDoor ? carcassTopY : doorZoneTopY;
    const doorTouchesBottom = effDoorBottomY <= plinthH + 1;
    const doorTouchesTop = rawEffDoorTopY >= carcassTopY - 1;
    const rawDoorSpanH = Math.max(0, rawEffDoorTopY - effDoorBottomY);

    if (col.doorMode !== 'none' && rawDoorSpanH >= 150) {
      const colDoorOverlay: DoorOverlayType =
        col.doorOverlay ?? config.doorOverlay;
      const colDoorStyle: DoorFaceStyle = col.doorStyle ?? doorStyle;
      const isInset = colDoorOverlay === 'inset';
      const doorZ = resolveFrontPlaneZ(colDoorOverlay, D, T);

      const hasTopGolaCut =
        handleStyle === 'gola' &&
        !isWallCab &&
        !drawersAtTop &&
        doorTouchesTop &&
        col.doorMode !== 'flip_up' &&
        col.doorMode !== 'sliding_2' &&
        col.doorMode !== 'sliding_3' &&
        nicheH === 0 &&
        carcassTopY <= 1200;

      const golaTrim = hasTopGolaCut ? GOLA_GAP_MM : 0;

      const colBevel = resolveBevel45Spec(config, colDoorStyle, col.doorMode);
      const bevelExtraTop =
        colBevel.active &&
        (colBevel.mode === 'top' || colBevel.mode === 'both_horizontal')
          ? colBevel.extraGap
          : 0;
      const bevelExtraBottom =
        colBevel.active &&
        (colBevel.mode === 'bottom' || colBevel.mode === 'both_horizontal')
          ? colBevel.extraGap
          : 0;
      const bevelExtraVert =
        colBevel.active && colBevel.mode === 'vertical_open'
          ? colBevel.extraGap
          : 0;

      const colDoorSpanY = computeColumnSpanY(
        effDoorBottomY,
        rawEffDoorTopY,
        doorTouchesBottom,
        doorTouchesTop,
        bottomWallT,
        topWallT,
        T,
        colDoorOverlay,
        doorGap,
        doorTopCover,
      );

      const doorHeight = Math.max(
        100,
        round1(colDoorSpanY.height - golaTrim - bevelExtraTop - bevelExtraBottom),
      );
      const doorCenterY = round1(
        colDoorSpanY.centerY -
          golaTrim / 2 -
          bevelExtraTop / 2 +
          bevelExtraBottom / 2,
      );

      const makeColBevelInfo = (
        role: 'door_left' | 'door_right' | 'door_flip_up' | 'door_sliding',
      ): PanelBevel45Info | undefined => {
        if (!colBevel.active) return undefined;
        let edge: PanelBevel45Info['edge'];
        if (colBevel.mode === 'top') edge = 'top';
        else if (colBevel.mode === 'bottom') edge = 'bottom';
        else if (colBevel.mode === 'both_horizontal') edge = 'top_bottom';
        else {
          // vertical_open: bevel on opening meeting stile
          if (role === 'door_left') edge = 'right';
          else if (role === 'door_right') edge = 'left';
          else if (role === 'door_sliding') edge = 'left';
          else edge = 'bottom';
        }
        return {edge, gapMm: colBevel.gapMm, angleDeg: colBevel.angleDeg};
      };

      const colDoorSpanX = computeColumnSpanX(
        bayIdx,
        bays.length,
        bay.leftWallX,
        bay.rightWallX,
        carcassXMin,
        carcassXMax,
        leftWallT,
        rightWallT,
        T,
        colDoorOverlay,
        doorGap,
        doorLeftCover,
        doorRightCover,
      );

      let activeDoorLeftX = colDoorSpanX.leftX;
      let activeDoorW = colDoorSpanX.width;

      // Blind corner filler panel (Tủ góc chữ L)
      const blindW =
        col.blindFillerWidth && col.blindFillerWidth > 120
          ? Math.min(activeDoorW - 260, col.blindFillerWidth)
          : 0;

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
            bevel45Info: makeColBevelInfo('door_sliding'),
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
          bevel45Info: makeColBevelInfo('door_flip_up'),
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
        const centerGap =
          bevelExtraVert > 0
            ? Math.max(doorGap, colBevel.gapMm)
            : doorGap;
        const singleW = Math.max(80, round1((activeDoorW - centerGap) / 2));
        const leftCenterX = activeDoorLeftX + singleW / 2;
        const rightCenterX = activeDoorLeftX + singleW + centerGap + singleW / 2;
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
          bevel45Info: makeColBevelInfo('door_left'),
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
          bevel45Info: makeColBevelInfo('door_right'),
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
        const effSingleW = Math.max(80, round1(activeDoorW - bevelExtraVert));
        const effSingleCX = isLeftHinged
          ? activeDoorCenterX - bevelExtraVert / 2
          : activeDoorCenterX + bevelExtraVert / 2;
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
          bevel45Info: makeColBevelInfo(isLeftHinged ? 'door_left' : 'door_right'),
          localPosition: {x: effSingleCX, y: doorCenterY, z: doorZ},
          size3D: {x: effSingleW, y: doorHeight, z: T},
          animation: {
            kind: isLeftHinged ? 'door_left' : 'door_right',
            pivot: {
              x: isLeftHinged
                ? effSingleCX - effSingleW / 2 + 6
                : effSingleCX + effSingleW / 2 - 6,
              y: doorCenterY,
              z: doorZ - T / 2,
            },
          },
          axisMap: {
            origin: {x: effSingleCX, y: doorCenterY, z: doorZ},
            uAxis: {x: 0, y: 1, z: 0},
            vAxis: {x: 1, y: 0, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });
      }

      // Optional recessed shadow backing strip behind 45° bevel finger-pull gap
      if (colBevel.active && config.bevel45ShadowBacking && colBevel.gapMm >= 8) {
        const shadowStripZ = D / 2 - T / 2 - 20;
        if (bevelExtraTop > 0) {
          const stripH = Math.max(30, colBevel.gapMm + 24);
          pushPanel({
            localId: `${idPrefix}bevel_shadow_top`,
            codeSuffix: `K${bayIdx + 1}-V45T`,
            name: `${bays.length > 1 ? `K${bayIdx + 1} · ` : ''}Thanh lót khe vát 45° trên`,
            role: 'door_stopper',
            defaultMat: frontMat,
            thicknessOverride: T,
            isFront: false,
            bayIndex: bayIdx,
            localPosition: {
              x: bay.bayCenterX,
              y: doorCenterY + doorHeight / 2 + colBevel.gapMm / 2,
              z: shadowStripZ,
            },
            size3D: {x: bay.bayW, y: stripH, z: T},
            axisMap: {
              origin: {
                x: bay.bayCenterX,
                y: doorCenterY + doorHeight / 2 + colBevel.gapMm / 2,
                z: shadowStripZ,
              },
              uAxis: {x: 1, y: 0, z: 0},
              vAxis: {x: 0, y: 1, z: 0},
              nAxis: {x: 0, y: 0, z: -1},
            },
          });
        }
        if (bevelExtraBottom > 0) {
          const stripH = Math.max(30, colBevel.gapMm + 24);
          pushPanel({
            localId: `${idPrefix}bevel_shadow_bot`,
            codeSuffix: `K${bayIdx + 1}-V45D`,
            name: `${bays.length > 1 ? `K${bayIdx + 1} · ` : ''}Thanh lót khe vát 45° dưới`,
            role: 'door_stopper',
            defaultMat: frontMat,
            thicknessOverride: T,
            isFront: false,
            bayIndex: bayIdx,
            localPosition: {
              x: bay.bayCenterX,
              y: doorCenterY - doorHeight / 2 - colBevel.gapMm / 2,
              z: shadowStripZ,
            },
            size3D: {x: bay.bayW, y: stripH, z: T},
            axisMap: {
              origin: {
                x: bay.bayCenterX,
                y: doorCenterY - doorHeight / 2 - colBevel.gapMm / 2,
                z: shadowStripZ,
              },
              uAxis: {x: 1, y: 0, z: 0},
              vAxis: {x: 0, y: 1, z: 0},
              nAxis: {x: 0, y: 0, z: -1},
            },
          });
        }
        if (bevelExtraVert > 0 && col.doorMode === 'double') {
          const stripW = Math.max(36, colBevel.gapMm + 28);
          pushPanel({
            localId: `${idPrefix}bevel_shadow_mid`,
            codeSuffix: `K${bayIdx + 1}-V45G`,
            name: `${bays.length > 1 ? `K${bayIdx + 1} · ` : ''}Thanh lót khe vát 45° giữa`,
            role: 'door_stopper',
            defaultMat: frontMat,
            thicknessOverride: T,
            isFront: false,
            bayIndex: bayIdx,
            localPosition: {
              x: activeDoorCenterX,
              y: doorCenterY,
              z: shadowStripZ,
            },
            size3D: {x: stripW, y: Math.max(80, doorHeight - 10), z: T},
            axisMap: {
              origin: {
                x: activeDoorCenterX,
                y: doorCenterY,
                z: shadowStripZ,
              },
              uAxis: {x: 0, y: 1, z: 0},
              vAxis: {x: 1, y: 0, z: 0},
              nAxis: {x: 0, y: 0, z: -1},
            },
          });
        }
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

  // 8b. Space Attachments: Gắn Thoại (Ngăn kéo) & Gắn Cánh tủ trực tiếp theo từng ô chia hoặc vùng gộp
  const spaceAttachments = config.spaceAttachments ?? [];
  const cavLeftOuterX = round1(carcassXMin + W / 2 + leftWallT);
  const cavRightOuterX = round1(carcassXMax + W / 2 - rightWallT);
  const cavBotOuterY = round1(plinthH + bottomWallT);
  const cavTopOuterY = round1(carcassTopY - topWallT);

  // Collect all individual cell keys currently covered by an active merged door group
  const mergedDoorCoveredKeys = new Set<string>();
  spaceAttachments.forEach((att) => {
    if (
      (att.isMergedGroup || (att.mergedSpaceKeys?.length ?? 0) > 1) &&
      att.doorMode &&
      att.doorMode !== 'none'
    ) {
      (att.mergedSpaceKeys ?? []).forEach((k) => mergedDoorCoveredKeys.add(k));
    }
  });

  // Shared zone front-overlay calculator so Space-Attachment Doors and Drawers align to 0.0mm in X, Y & Z
  const computeZoneFrontRect = (
    xMin: number,
    xMax: number,
    yMin: number,
    yMax: number,
    overlay: DoorOverlayType | 'inner_hidden',
  ) => {
    const cW = xMax - xMin;
    const cH = yMax - yMin;
    const isInsetLike = overlay === 'inset' || overlay === 'inner_hidden';

    const edgeCover = (
      touchesOuter: boolean,
      wallT: number,
      scribeCover = 0,
    ): number => {
      if (isInsetLike) return -doorGap;
      if (!touchesOuter) {
        return Math.max(0, T / 2 - doorGap / 2);
      }
      const rawCov =
        overlay === 'full_overlay'
          ? Math.max(0, wallT - doorGap / 2)
          : Math.max(0, wallT / 2 - doorGap / 2);
      if (scribeCover > 0) {
        return Math.max(0, Math.min(rawCov, wallT - scribeCover - doorGap));
      }
      return rawCov;
    };

    const covL = edgeCover(
      xMin <= cavLeftOuterX + 2.5,
      leftWallT,
      doorLeftCover,
    );
    const covR = edgeCover(
      xMax >= cavRightOuterX - 2.5,
      rightWallT,
      doorRightCover,
    );
    const covB = edgeCover(yMin <= cavBotOuterY + 2.5, bottomWallT, 0);
    const covT = edgeCover(yMax >= cavTopOuterY - 2.5, topWallT, doorTopCover);

    const width = Math.max(60, round1(cW + covL + covR));
    const height = Math.max(60, round1(cH + covB + covT));
    const leftX = round1(-W / 2 + xMin - covL);
    const botY = round1(yMin - covB);
    return {
      leftX,
      rightX: round1(leftX + width),
      width,
      centerX: round1(leftX + width / 2),
      botY,
      topY: round1(botY + height),
      height,
      centerY: round1(botY + height / 2),
      z: resolveFrontPlaneZ(overlay, D, T),
    };
  };

  spaceAttachments.forEach((att, attIdx) => {
    const isMerged = Boolean(
      att.isMergedGroup || (att.mergedSpaceKeys?.length ?? 0) > 1,
    );
    const xMin = Math.max(0, Math.min(W - 60, att.xMinMm));
    const xMax = Math.max(xMin + 60, Math.min(W, att.xMaxMm));
    const yMin = Math.max(0, Math.min(H - 60, att.yMinMm));
    const yMax = Math.max(yMin + 60, Math.min(H, att.yMaxMm));
    const cellW = xMax - xMin;
    const cellH = yMax - yMin;
    const cellLeftWorldX = -W / 2 + xMin;
    const cellRightWorldX = -W / 2 + xMax;
    const cellCenterX = (cellLeftWorldX + cellRightWorldX) / 2;
    const zoneTag = isMerged ? `G${attIdx + 1}` : `O${attIdx + 1}`;
    const zoneFrontMat = att.frontMaterialId
      ? findMaterial(projectMaterials, att.frontMaterialId, 0)
      : frontMat;

    // 8b-1. Gắn Thoại (Ngăn kéo / Hộc kéo) vào ô không gian chia — hỗ trợ chia 2 phương (Hàng dọc × Cột ngang), đáy tùy chỉnh & bạ gia giảm chống vướng bản lề
    const zDrawers = Math.max(0, Math.min(8, Math.round(att.drawerCount || 0)));
    if (zDrawers > 0 && cellW >= 120 && cellH >= 90) {
      const zDrwBoxCfg = mergeDrawerBoxConfig(
        config.drawerBoxConfig,
        att.drawerBoxConfig,
      );
      const zSlideType = att.drawerSlideType ?? config.slideType;
      const zFrontStyle: DrawerFrontMountStyle =
        att.drawerFrontStyle ?? mapDoorOverlayToDrawerMount(config.doorOverlay);
      const isSpacerInternal =
        zDrwBoxCfg.boxKind === 'internal_hinge_spacer';
      const isInner = zFrontStyle === 'inner_hidden' || isSpacerInternal;
      const zDrwOverlay = isInner
        ? 'inner_hidden'
        : mapDrawerMountToDoorOverlay(zFrontStyle);
      const zHandle = att.drawerHandleStyle ?? handleStyle;
      const zHandlePos = att.drawerHandlePosition ?? config.handlePosition ?? 'auto';
      const zDrwStyle: DoorFaceStyle =
        att.drawerStyle ?? att.doorStyle ?? doorStyle;
      const zDrwCols = Math.max(1, Math.min(4, Math.round(att.drawerCols ?? 1)));
      const zSplitMode: DrawerSplitMode =
        att.drawerSplitMode ?? 'separate_boxes';

      const isInsetFace = zFrontStyle === 'inset' || isInner;
      const zInternalSetback = isSpacerInternal
        ? Math.max(0, Math.min(80, zDrwBoxCfg.spacerFrontSetbackMm ?? 26))
        : 26;
      const maxBoxD = Math.max(
        150,
        D / 2 - backFrontFaceZ - (isInner ? zInternalSetback + T + 12 : 32),
      );
      const reqBoxD =
        att.drawerDepthMm && att.drawerDepthMm > 0
          ? att.drawerDepthMm
          : zDrwBoxCfg.boxDepthMm;
      const boxD =
        reqBoxD > 0
          ? Math.max(150, Math.min(maxBoxD, reqBoxD))
          : Math.max(180, Math.min(500, Math.floor(maxBoxD / 50) * 50));

      const boxFrontPlaneZ = isInner
        ? D / 2 - T - zInternalSetback
        : isInsetFace
          ? D / 2 - T - 6
          : D / 2 - 6;
      const boxCenterZ = boxFrontPlaneZ - boxD / 2;

      // Hinge-clearance side spacers for zone drawers
      const zSpacer = resolveEffectiveSpacerDims(zDrwBoxCfg, cellW);
      const zSpBackZ =
        zDrwBoxCfg.spacerDepthMode === 'box'
          ? Math.max(backFrontFaceZ + 2, boxCenterZ - boxD / 2)
          : backFrontFaceZ + 2;
      const zSpFrontZ = isInner
        ? Math.min(D / 2 - 4, D / 2 - zInternalSetback + 4)
        : D / 2 - 4;
      const {
        innerLeftBoundaryId: zLeftBoundId,
        innerRightBoundaryId: zRightBoundId,
      } = emitHingeClearanceSpacers({
        idPrefix: `zatt_${att.id}_drw`,
        codePrefix: `${zoneTag}-`,
        labelPrefix: `${att.label} · `,
        bayLeftX: cellLeftWorldX,
        bayRightX: cellRightWorldX,
        botY: yMin,
        topY: yMax,
        backZ: zSpBackZ,
        frontZ: zSpFrontZ,
        spacer: zSpacer,
      });

      const effCellLeftX = cellLeftWorldX + zSpacer.leftW;
      const effCellRightX = cellRightWorldX - zSpacer.rightW;

      // Identical overlay rect math as Space-Attachment Doors (narrowed cleanly when spacers are active!)
      const rawDrwRect = computeZoneFrontRect(xMin, xMax, yMin, yMax, zDrwOverlay);
      const drwRect = zSpacer.active
        ? {
            ...rawDrwRect,
            leftX: round1(effCellLeftX + doorGap),
            rightX: round1(effCellRightX - doorGap),
            width: Math.max(
              60,
              round1(effCellRightX - effCellLeftX - 2 * doorGap),
            ),
            centerX: round1((effCellLeftX + effCellRightX) / 2),
          }
        : rawDrwRect;
      const drwFrontZ = isSpacerInternal
        ? D / 2 - zInternalSetback - T / 2
        : drwRect.z;

      const rowBaseH = Math.max(
        55,
        round1((drwRect.height - (zDrawers - 1) * doorGap) / zDrawers),
      );
      const colFrontW = Math.max(
        65,
        round1((drwRect.width - (zDrwCols - 1) * doorGap) / zDrwCols),
      );
      const boxH =
        zDrwBoxCfg.sideHeightMode === 'fixed'
          ? Math.max(
              50,
              Math.min(
                Math.max(55, round1(rowBaseH - 16)),
                Math.round(zDrwBoxCfg.sideHeightMm || 140),
              ),
            )
          : Math.max(
              55,
              Math.min(
                220,
                round1(rowBaseH - (zSlideType === 'undermount' ? 42 : 34)),
              ),
            );
      const pullDist = Math.round(boxD * 0.72);

      const zDrwBevel = resolveBevel45Spec(
        config,
        zDrwStyle,
        'drawer',
        att.bevel45GapMm,
        att.bevel45Edge,
      );
      const zDrwBevelCut = zDrwBevel.active && !isInner ? zDrwBevel.extraGap : 0;
      const zDrwBevelInfo: PanelBevel45Info | undefined =
        zDrwBevel.active && !isInner
          ? {
              edge:
                zDrwBevel.mode === 'bottom'
                  ? 'bottom'
                  : zDrwBevel.mode === 'both_horizontal'
                    ? 'top_bottom'
                    : 'top',
              gapMm: zDrwBevel.gapMm,
              angleDeg: zDrwBevel.angleDeg,
            }
          : undefined;

      // Internal vertical dividers between horizontal drawer columns when separate_boxes
      const zSubBounds: {leftX: number; rightX: number}[] = [];
      if (zDrwCols > 1 && zSplitMode === 'separate_boxes') {
        const divDepth = Math.max(
          110,
          D / 2 - backFrontFaceZ - (isInner ? zInternalSetback + T : 12),
        );
        const divZ = backFrontFaceZ + 2 + divDepth / 2;
        const divCenters: number[] = [];

        for (let ci = 0; ci < zDrwCols - 1; ci++) {
          const splitX = round1(
            drwRect.leftX + (ci + 1) * colFrontW + (ci + 0.5) * doorGap,
          );
          const minAllowed = effCellLeftX + 70 * (ci + 1) + ci * T;
          const maxAllowed =
            effCellRightX - 70 * (zDrwCols - 1 - ci) - (zDrwCols - 2 - ci) * T;
          const divX = round1(
            Math.max(minAllowed, Math.min(maxAllowed, splitX)),
          );
          divCenters.push(divX);
          pushPanel({
            localId: `zatt_${att.id}_drw_div_${ci + 1}`,
            codeSuffix: `${zoneTag}-VT${ci + 1}`,
            name: `${att.label} · Vách chia cột thoại #${ci + 1}`,
            role: 'divider',
            defaultMat: carcassMat,
            thicknessOverride: T,
            isFront: false,
            localPosition: {x: divX, y: (yMin + yMax) / 2, z: divZ},
            size3D: {x: T, y: cellH, z: divDepth},
            axisMap: {
              origin: {x: divX, y: (yMin + yMax) / 2, z: divZ},
              uAxis: {x: 0, y: 1, z: 0},
              vAxis: {x: 0, y: 0, z: 1},
              nAxis: {x: 1, y: 0, z: 0},
            },
          });
        }

        for (let ci = 0; ci < zDrwCols; ci++) {
          const sLeft = ci === 0 ? effCellLeftX : divCenters[ci - 1] + T / 2;
          const sRight =
            ci === zDrwCols - 1 ? effCellRightX : divCenters[ci] - T / 2;
          zSubBounds.push({leftX: sLeft, rightX: sRight});
        }
      } else {
        zSubBounds.push({leftX: effCellLeftX, rightX: effCellRightX});
      }

      const emitZoneDrawerBox = (
        boxPrefix: string,
        dNum: number,
        subLabel: string,
        subLeftX: number,
        subRightX: number,
        boxCenterY: number,
        anim: Panel['animation'],
      ) => {
        emitConfiguredDrawerBox({
          boxIdPrefix: boxPrefix,
          codePrefix: `${zoneTag}-`,
          namePrefix: `${att.label} · `,
          dNum,
          subLabel,
          leftBoundaryLocalId: zLeftBoundId,
          rightBoundaryLocalId: zRightBoundId,
          subLeftX,
          subRightX,
          boxCenterY,
          boxCenterZ,
          boxH,
          boxDepth: boxD,
          slideType: zSlideType,
          drwCfg: zDrwBoxCfg,
          anim,
        });
      };

      for (let di = 0; di < zDrawers; di++) {
        const rawBot = drwRect.botY + di * (rowBaseH + doorGap);
        const rawCy = rawBot + rowBaseH / 2;
        const trimH =
          zDrwBevel.mode === 'both_horizontal'
            ? zDrwBevelCut * 1.5
            : zDrwBevelCut;
        const fH = Math.max(55, round1(rowBaseH - trimH));
        const cy = round1(
          zDrwBevel.mode === 'bottom'
            ? rawCy + zDrwBevelCut / 2
            : zDrwBevel.mode === 'both_horizontal'
              ? rawCy
              : rawCy - zDrwBevelCut / 2,
        );
        const boxCenterY = cy - (zSlideType === 'undermount' ? 4 : 6);

        if (zDrwCols > 1 && zSplitMode === 'separate_boxes') {
          for (let ci = 0; ci < zDrwCols; ci++) {
            const dNum = drawerSeq++;
            const fCenterX = round1(
              drwRect.leftX + ci * (colFrontW + doorGap) + colFrontW / 2,
            );
            const anim: Panel['animation'] = {
              kind: 'drawer',
              pullDistance: pullDist,
              drawerIndex: di * zDrwCols + ci,
            };
            const prefix = `zatt_${att.id}_drw_${di + 1}_c${ci + 1}`;
            const subTag = `H${di + 1}-C${ci + 1}`;

            pushPanel({
              localId: `${prefix}_front`,
              codeSuffix: `${zoneTag}-MK${dNum}`,
              name: `${att.label} · Mặt thoại ${subTag}`,
              role: 'drawer_front',
              defaultMat: zoneFrontMat,
              thicknessOverride: T,
              isFront: true,
              handleStyleOverride: zHandle,
              handlePositionOverride: zHandlePos,
              doorStyleOverride: zDrwStyle,
              bevel45Info: zDrwBevelInfo,
              localPosition: {x: fCenterX, y: cy, z: drwFrontZ},
              size3D: {x: colFrontW, y: fH, z: T},
              animation: anim,
              axisMap: {
                origin: {x: fCenterX, y: cy, z: drwFrontZ},
                uAxis: {x: 1, y: 0, z: 0},
                vAxis: {x: 0, y: 1, z: 0},
                nAxis: {x: 0, y: 0, z: -1},
              },
            });

            const sb = zSubBounds[ci];
            emitZoneDrawerBox(
              prefix,
              dNum,
              subTag,
              sb.leftX,
              sb.rightX,
              boxCenterY,
              anim,
            );
          }
        } else {
          const dNum = drawerSeq++;
          const anim: Panel['animation'] = {
            kind: 'drawer',
            pullDistance: pullDist,
            drawerIndex: di,
          };
          const prefix = `zatt_${att.id}_drw_${di + 1}`;

          for (let ci = 0; ci < zDrwCols; ci++) {
            const fCenterX = round1(
              drwRect.leftX + ci * (colFrontW + doorGap) + colFrontW / 2,
            );
            const frontId =
              zDrwCols === 1
                ? `${prefix}_front`
                : `${prefix}_c${ci + 1}_front`;
            pushPanel({
              localId: frontId,
              codeSuffix:
                zDrwCols === 1
                  ? `${zoneTag}-MK${dNum}`
                  : `${zoneTag}-MK${dNum}-${ci + 1}`,
              name:
                zDrwCols === 1
                  ? `${att.label} · Mặt thoại #${di + 1}`
                  : `${att.label} · Mặt thoại H${di + 1}-C${ci + 1}`,
              role: 'drawer_front',
              defaultMat: zoneFrontMat,
              thicknessOverride: T,
              isFront: true,
              handleStyleOverride: zHandle,
              handlePositionOverride: zHandlePos,
              doorStyleOverride: zDrwStyle,
              bevel45Info: zDrwBevelInfo,
              localPosition: {x: fCenterX, y: cy, z: drwFrontZ},
              size3D: {x: colFrontW, y: fH, z: T},
              animation: anim,
              axisMap: {
                origin: {x: fCenterX, y: cy, z: drwFrontZ},
                uAxis: {x: 1, y: 0, z: 0},
                vAxis: {x: 0, y: 1, z: 0},
                nAxis: {x: 0, y: 0, z: -1},
              },
            });
          }

          emitZoneDrawerBox(
            prefix,
            dNum,
            `#${di + 1}`,
            effCellLeftX,
            effCellRightX,
            boxCenterY,
            anim,
          );
        }
      }
    }

    // 8b-2. Gắn Cánh tủ vào ô không gian chia (hoặc vùng gộp nhiều ô) — dùng chung computeZoneFrontRect với mặt thoại
    const isSubsumedByMergedDoor =
      !isMerged && mergedDoorCoveredKeys.has(att.spaceKey);
    if (
      !isSubsumedByMergedDoor &&
      att.doorMode &&
      att.doorMode !== 'none' &&
      cellW >= 100 &&
      cellH >= 100
    ) {
      const zOverlay: DoorOverlayType = att.doorOverlay ?? config.doorOverlay;
      const zStyle: DoorFaceStyle = att.doorStyle ?? doorStyle;
      const zHandle: HandleStyle = att.doorHandleStyle ?? handleStyle;
      const zDoorHandlePos: HandlePosition =
        att.doorHandlePosition ?? config.handlePosition ?? 'auto';
      const isInset = zOverlay === 'inset';

      const doorRect = computeZoneFrontRect(xMin, xMax, yMin, yMax, zOverlay);
      const rawDW = doorRect.width;
      const rawDH = doorRect.height;
      const rawDLeftX = doorRect.leftX;
      const rawDCenterY = doorRect.centerY;

      const zBevel = resolveBevel45Spec(
        config,
        zStyle,
        att.doorMode,
        att.bevel45GapMm,
        att.bevel45Edge,
      );
      const zExtraTop =
        zBevel.active &&
        (zBevel.mode === 'top' || zBevel.mode === 'both_horizontal')
          ? zBevel.extraGap
          : 0;
      const zExtraBot =
        zBevel.active &&
        (zBevel.mode === 'bottom' || zBevel.mode === 'both_horizontal')
          ? zBevel.extraGap
          : 0;
      const zExtraVert =
        zBevel.active && zBevel.mode === 'vertical_open' ? zBevel.extraGap : 0;

      const dW = rawDW;
      const dH = Math.max(70, round1(rawDH - zExtraTop - zExtraBot));
      const dLeftX = rawDLeftX;
      const dCenterX = round1(dLeftX + dW / 2);
      const dCenterY = round1(rawDCenterY - zExtraTop / 2 + zExtraBot / 2);
      const dZ = doorRect.z;
      const prefix = `zatt_${att.id}`;

      const makeZBevelInfo = (
        role: 'door_left' | 'door_right' | 'door_flip_up' | 'door_sliding',
      ): PanelBevel45Info | undefined => {
        if (!zBevel.active) return undefined;
        let edge: PanelBevel45Info['edge'];
        if (zBevel.mode === 'top') edge = 'top';
        else if (zBevel.mode === 'bottom') edge = 'bottom';
        else if (zBevel.mode === 'both_horizontal') edge = 'top_bottom';
        else {
          if (role === 'door_left') edge = 'right';
          else if (role === 'door_right') edge = 'left';
          else if (role === 'door_sliding') edge = 'left';
          else edge = 'bottom';
        }
        return {edge, gapMm: zBevel.gapMm, angleDeg: zBevel.angleDeg};
      };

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
            bevel45Info: makeZBevelInfo('door_sliding'),
            handleStyleOverride: zHandle,
            handlePositionOverride: zDoorHandlePos,
            localPosition: {x: leafCenterX, y: dCenterY, z: leafZ},
            size3D: {x: leafW, y: dH, z: T},
            animation: {
              kind: 'door_sliding',
              slideDistanceX: round1(slideDir * maxSlide),
            },
            axisMap: {
              origin: {x: leafCenterX, y: dCenterY, z: leafZ},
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
          bevel45Info: makeZBevelInfo('door_flip_up'),
          handleStyleOverride: zHandle,
          handlePositionOverride: zDoorHandlePos,
          localPosition: {x: dCenterX, y: dCenterY, z: dZ},
          size3D: {x: dW, y: dH, z: T},
          animation: {
            kind: 'door_flip_up',
            pivot: {
              x: dCenterX,
              y: dCenterY + dH / 2 - 8,
              z: dZ - T / 2,
            },
          },
          axisMap: {
            origin: {x: dCenterX, y: dCenterY, z: dZ},
            uAxis: {x: 0, y: 1, z: 0},
            vAxis: {x: 1, y: 0, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });
      } else if (att.doorMode === 'double') {
        const centerGap =
          zExtraVert > 0 ? Math.max(doorGap, zBevel.gapMm) : doorGap;
        const singleW = Math.max(70, round1((dW - centerGap) / 2));
        const leftCX = dLeftX + singleW / 2;
        const rightCX = dLeftX + singleW + centerGap + singleW / 2;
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
          bevel45Info: makeZBevelInfo('door_left'),
          handleStyleOverride: zHandle,
          handlePositionOverride: zDoorHandlePos,
          localPosition: {x: leftCX, y: dCenterY, z: dZ},
          size3D: {x: singleW, y: dH, z: T},
          animation: {
            kind: 'door_left',
            pivot: {x: leftCX - singleW / 2 + 6, y: dCenterY, z: dZ - T / 2},
          },
          axisMap: {
            origin: {x: leftCX, y: dCenterY, z: dZ},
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
          bevel45Info: makeZBevelInfo('door_right'),
          handleStyleOverride: zHandle,
          handlePositionOverride: zDoorHandlePos,
          localPosition: {x: rightCX, y: dCenterY, z: dZ},
          size3D: {x: singleW, y: dH, z: T},
          animation: {
            kind: 'door_right',
            pivot: {
              x: rightCX + singleW / 2 - 6,
              y: dCenterY,
              z: dZ - T / 2,
            },
          },
          axisMap: {
            origin: {x: rightCX, y: dCenterY, z: dZ},
            uAxis: {x: 0, y: 1, z: 0},
            vAxis: {x: 1, y: 0, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });
      } else {
        const isLeft = att.doorMode === 'left';
        const cNum = doorSeq++;
        const effW = Math.max(70, round1(dW - zExtraVert));
        const effCX = isLeft
          ? dCenterX - zExtraVert / 2
          : dCenterX + zExtraVert / 2;
        pushPanel({
          localId: `${prefix}_${isLeft ? 'door_left' : 'door_right'}`,
          codeSuffix: `${zoneTag}-C${cNum}`,
          name: `${att.label} · ${isLeft ? 'Cánh mở trái' : 'Cánh mở phải'}`,
          role: isLeft ? 'door_left' : 'door_right',
          defaultMat: zoneFrontMat,
          thicknessOverride: T,
          isFront: true,
          doorStyleOverride: zStyle,
          bevel45Info: makeZBevelInfo(isLeft ? 'door_left' : 'door_right'),
          handleStyleOverride: zHandle,
          handlePositionOverride: zDoorHandlePos,
          localPosition: {x: effCX, y: dCenterY, z: dZ},
          size3D: {x: effW, y: dH, z: T},
          animation: {
            kind: isLeft ? 'door_left' : 'door_right',
            pivot: {
              x: isLeft ? effCX - effW / 2 + 6 : effCX + effW / 2 - 6,
              y: dCenterY,
              z: dZ - T / 2,
            },
          },
          axisMap: {
            origin: {x: effCX, y: dCenterY, z: dZ},
            uAxis: {x: 0, y: 1, z: 0},
            vAxis: {x: 1, y: 0, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });
      }

      // Optional recessed shadow backing strip for 45° bevel zone doors
      if (zBevel.active && config.bevel45ShadowBacking && zBevel.gapMm >= 8) {
        const shadowStripZ = D / 2 - T / 2 - 20;
        if (zExtraTop > 0) {
          pushPanel({
            localId: `${prefix}_bevel_shadow_top`,
            codeSuffix: `${zoneTag}-V45T`,
            name: `${att.label} · Thanh lót khe vát 45° trên`,
            role: 'door_stopper',
            defaultMat: zoneFrontMat,
            thicknessOverride: T,
            isFront: false,
            localPosition: {
              x: cellCenterX,
              y: dCenterY + dH / 2 + zBevel.gapMm / 2,
              z: shadowStripZ,
            },
            size3D: {x: cellW, y: Math.max(28, zBevel.gapMm + 22), z: T},
            axisMap: {
              origin: {
                x: cellCenterX,
                y: dCenterY + dH / 2 + zBevel.gapMm / 2,
                z: shadowStripZ,
              },
              uAxis: {x: 1, y: 0, z: 0},
              vAxis: {x: 0, y: 1, z: 0},
              nAxis: {x: 0, y: 0, z: -1},
            },
          });
        }
        if (zExtraBot > 0) {
          pushPanel({
            localId: `${prefix}_bevel_shadow_bot`,
            codeSuffix: `${zoneTag}-V45D`,
            name: `${att.label} · Thanh lót khe vát 45° dưới`,
            role: 'door_stopper',
            defaultMat: zoneFrontMat,
            thicknessOverride: T,
            isFront: false,
            localPosition: {
              x: cellCenterX,
              y: dCenterY - dH / 2 - zBevel.gapMm / 2,
              z: shadowStripZ,
            },
            size3D: {x: cellW, y: Math.max(28, zBevel.gapMm + 22), z: T},
            axisMap: {
              origin: {
                x: cellCenterX,
                y: dCenterY - dH / 2 - zBevel.gapMm / 2,
                z: shadowStripZ,
              },
              uAxis: {x: 1, y: 0, z: 0},
              vAxis: {x: 0, y: 1, z: 0},
              nAxis: {x: 0, y: 0, z: -1},
            },
          });
        }
        if (zExtraVert > 0 && att.doorMode === 'double') {
          pushPanel({
            localId: `${prefix}_bevel_shadow_mid`,
            codeSuffix: `${zoneTag}-V45G`,
            name: `${att.label} · Thanh lót khe vát 45° giữa`,
            role: 'door_stopper',
            defaultMat: zoneFrontMat,
            thicknessOverride: T,
            isFront: false,
            localPosition: {x: dCenterX, y: dCenterY, z: shadowStripZ},
            size3D: {x: Math.max(36, zBevel.gapMm + 26), y: Math.max(60, cellH), z: T},
            axisMap: {
              origin: {x: dCenterX, y: dCenterY, z: shadowStripZ},
              uAxis: {x: 0, y: 1, z: 0},
              vAxis: {x: 1, y: 0, z: 0},
              nAxis: {x: 0, y: 0, z: -1},
            },
          });
        }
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

  // 10. Chi tiết chặn cánh chuyên sâu (Deep Door Stopper Strips inside cabinet front)
  const ds = config.doorStopper;
  if (ds?.enabled) {
    const sides = resolveDoorStopperSides(ds);
    const stopW = Math.max(15, Math.min(120, ds.widthMm || 40));
    const stopT =
      ds.thicknessMm && ds.thicknessMm > 0
        ? Math.max(6, Math.min(36, ds.thicknessMm))
        : T;
    const isEdgeOrientation = ds.orientation === 'edge';
    const effSetback = Math.max(
      0,
      Math.min(D - stopT - 15, resolveDoorStopperEffectiveSetback(ds, T)),
    );
    const hingeClear = Math.max(0, Math.min(140, ds.hingeClearanceMm ?? 0));
    const stopMat =
      ds.materialMode === 'front'
        ? frontMat
        : ds.materialMode === 'custom' && ds.materialId
          ? findMaterial(projectMaterials, ds.materialId, 0)
          : carcassMat;
    const ebVal = ds.edgeBandingFront === false ? 0 : config.edgeBandingThickness;
    const stopperEdgeBand: EdgeBanding = {
      top: ebVal,
      bottom: ebVal,
      left: 0,
      right: 0,
    };
    const scope = ds.scope ?? 'all_bays';
    const targetBays = new Set(ds.targetBayIndices ?? []);

    // Z position & cross-section depend on flat (parallel to door) vs edge (cleat lying flat on wall/top/bottom)
    const stopDepthZ = isEdgeOrientation ? stopW : stopT;
    const stopFaceW = isEdgeOrientation ? stopT : stopW;
    const stopZ = D / 2 - effSetback - stopDepthZ / 2;

    const emitStopperSet = (
      zonePrefix: string,
      zoneTag: string,
      zoneLabelPrefix: string,
      xLeft: number,
      xRight: number,
      yMin: number,
      yMax: number,
      bayIndex?: number,
    ) => {
      const spanW = Math.max(40, round1(xRight - xLeft));
      const spanH = Math.max(40, round1(yMax - yMin));
      const cx = (xLeft + xRight) / 2;
      const cy = (yMin + yMax) / 2;

      // Trim vertical side stoppers so they sit cleanly between top/bottom stoppers AND respect hinge clearance
      const vertTopTrim = (sides.top ? stopFaceW : 0) + hingeClear;
      const vertBotTrim = (sides.bottom ? stopFaceW : 0) + hingeClear;
      const sideH = Math.max(40, round1(spanH - vertTopTrim - vertBotTrim));
      const sideCY = round1((yMin + vertBotTrim + (yMax - vertTopTrim)) / 2);

      // Center vertical mullion stopper sits cleanly between top & bottom stoppers
      const midTopTrim = sides.top ? stopFaceW : 0;
      const midBotTrim = sides.bottom ? stopFaceW : 0;
      const midH = Math.max(40, round1(spanH - midTopTrim - midBotTrim));
      const midCY = round1((yMin + midBotTrim + (yMax - midTopTrim)) / 2);

      if (sides.top) {
        const ty = yMax - stopFaceW / 2;
        pushPanel({
          localId: `${zonePrefix}door_stopper_top`,
          codeSuffix: `${zoneTag}CC-T`,
          name: `${zoneLabelPrefix}Thanh chặn cánh trên`,
          role: 'door_stopper',
          defaultMat: stopMat,
          thicknessOverride: stopT,
          isFront: false,
          bayIndex,
          edgeBandingOverride: stopperEdgeBand,
          localPosition: {x: cx, y: ty, z: stopZ},
          size3D: {x: spanW, y: stopFaceW, z: stopDepthZ},
          axisMap: isEdgeOrientation
            ? {
                origin: {x: cx, y: ty, z: stopZ},
                uAxis: {x: 1, y: 0, z: 0},
                vAxis: {x: 0, y: 0, z: 1},
                nAxis: {x: 0, y: -1, z: 0},
              }
            : {
                origin: {x: cx, y: ty, z: stopZ},
                uAxis: {x: 1, y: 0, z: 0},
                vAxis: {x: 0, y: 1, z: 0},
                nAxis: {x: 0, y: 0, z: -1},
              },
        });
      }

      if (sides.bottom) {
        const by = yMin + stopFaceW / 2;
        pushPanel({
          localId: `${zonePrefix}door_stopper_bottom`,
          codeSuffix: `${zoneTag}CC-D`,
          name: `${zoneLabelPrefix}Thanh chặn cánh dưới`,
          role: 'door_stopper',
          defaultMat: stopMat,
          thicknessOverride: stopT,
          isFront: false,
          bayIndex,
          edgeBandingOverride: stopperEdgeBand,
          localPosition: {x: cx, y: by, z: stopZ},
          size3D: {x: spanW, y: stopFaceW, z: stopDepthZ},
          axisMap: isEdgeOrientation
            ? {
                origin: {x: cx, y: by, z: stopZ},
                uAxis: {x: 1, y: 0, z: 0},
                vAxis: {x: 0, y: 0, z: 1},
                nAxis: {x: 0, y: 1, z: 0},
              }
            : {
                origin: {x: cx, y: by, z: stopZ},
                uAxis: {x: 1, y: 0, z: 0},
                vAxis: {x: 0, y: 1, z: 0},
                nAxis: {x: 0, y: 0, z: -1},
              },
        });
      }

      if (sides.centerVertical && spanW >= 120) {
        pushPanel({
          localId: `${zonePrefix}door_stopper_center`,
          codeSuffix: `${zoneTag}CC-G`,
          name: `${zoneLabelPrefix}Đố chặn cánh giữa`,
          role: 'door_stopper',
          defaultMat: stopMat,
          thicknessOverride: stopT,
          isFront: false,
          bayIndex,
          edgeBandingOverride: stopperEdgeBand,
          localPosition: {x: cx, y: midCY, z: stopZ},
          size3D: {x: stopW, y: midH, z: stopT},
          axisMap: {
            origin: {x: cx, y: midCY, z: stopZ},
            uAxis: {x: 0, y: 1, z: 0},
            vAxis: {x: 1, y: 0, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });
      }

      if (sides.left) {
        const lx = xLeft + stopFaceW / 2;
        pushPanel({
          localId: `${zonePrefix}door_stopper_left`,
          codeSuffix: `${zoneTag}CC-L`,
          name: `${zoneLabelPrefix}Nẹp chặn cánh trái`,
          role: 'door_stopper',
          defaultMat: stopMat,
          thicknessOverride: stopT,
          isFront: false,
          bayIndex,
          edgeBandingOverride: stopperEdgeBand,
          localPosition: {x: lx, y: sideCY, z: stopZ},
          size3D: {x: stopFaceW, y: sideH, z: stopDepthZ},
          axisMap: isEdgeOrientation
            ? {
                origin: {x: lx, y: sideCY, z: stopZ},
                uAxis: {x: 0, y: 1, z: 0},
                vAxis: {x: 0, y: 0, z: 1},
                nAxis: {x: 1, y: 0, z: 0},
              }
            : {
                origin: {x: lx, y: sideCY, z: stopZ},
                uAxis: {x: 0, y: 1, z: 0},
                vAxis: {x: 1, y: 0, z: 0},
                nAxis: {x: 0, y: 0, z: -1},
              },
        });
      }

      if (sides.right) {
        const rx = xRight - stopFaceW / 2;
        pushPanel({
          localId: `${zonePrefix}door_stopper_right`,
          codeSuffix: `${zoneTag}CC-R`,
          name: `${zoneLabelPrefix}Nẹp chặn cánh phải`,
          role: 'door_stopper',
          defaultMat: stopMat,
          thicknessOverride: stopT,
          isFront: false,
          bayIndex,
          edgeBandingOverride: stopperEdgeBand,
          localPosition: {x: rx, y: sideCY, z: stopZ},
          size3D: {x: stopFaceW, y: sideH, z: stopDepthZ},
          axisMap: isEdgeOrientation
            ? {
                origin: {x: rx, y: sideCY, z: stopZ},
                uAxis: {x: 0, y: 1, z: 0},
                vAxis: {x: 0, y: 0, z: 1},
                nAxis: {x: -1, y: 0, z: 0},
              }
            : {
                origin: {x: rx, y: sideCY, z: stopZ},
                uAxis: {x: 0, y: 1, z: 0},
                vAxis: {x: 1, y: 0, z: 0},
                nAxis: {x: 0, y: 0, z: -1},
              },
        });
      }
    };

    const cavMinY = plinthH + bottomWallT;
    const cavMaxY = carcassTopY - topWallT;

    bays.forEach((bay, bIdx) => {
      const col = bay.col;
      const colOverlay = col.doorOverlay ?? config.doorOverlay;
      if (scope === 'doors_only' && col.doorMode === 'none') return;
      if (scope === 'inset_only' && (col.doorMode === 'none' || colOverlay !== 'inset')) {
        return;
      }
      if (scope === 'selected_bays' && !targetBays.has(bIdx)) return;

      const bayTag = bays.length > 1 ? `K${bIdx + 1}-` : '';
      const bayPrefix = bays.length > 1 ? `c${bIdx + 1}_` : '';
      const bayLabel = bays.length > 1 ? `K${bIdx + 1} · ` : '';
      emitStopperSet(
        bayPrefix,
        bayTag,
        bayLabel,
        bay.leftWallX,
        bay.rightWallX,
        cavMinY,
        cavMaxY,
        bIdx,
      );
    });

    // Optional: also emit precision door stoppers for compartment / merged door zones
    if (ds.applyToMergedZones && spaceAttachments.length > 0) {
      spaceAttachments.forEach((att, idx) => {
        if (!att.doorMode || att.doorMode === 'none') return;
        const isMerged = Boolean(
          att.isMergedGroup || (att.mergedSpaceKeys?.length ?? 0) > 1,
        );
        if (!isMerged && mergedDoorCoveredKeys.has(att.spaceKey)) return;
        const zOverlay = att.doorOverlay ?? config.doorOverlay;
        if (scope === 'inset_only' && zOverlay !== 'inset') return;

        emitStopperSet(
          `zstop_${att.id}_`,
          `O${idx + 1}-`,
          `${att.label} · `,
          -W / 2 + att.xMinMm,
          -W / 2 + att.xMaxMm,
          att.yMinMm,
          att.yMaxMm,
        );
      });
    }
  }

  // 10.4. Các tấm được sao chép độc lập từ tấm trong khối (clonedPanels)
  if (mod.clonedPanels && mod.clonedPanels.length > 0) {
    for (const cp of mod.clonedPanels) {
      const mat = findMaterial(projectMaterials, cp.materialId, 0);
      pushPanel({
        localId: cp.localId,
        codeSuffix: cp.codeSuffix,
        name: cp.name,
        role: cp.role,
        defaultMat: mat,
        thicknessOverride: cp.thickness,
        isFront: cp.isFront,
        localPosition: {...cp.localPosition},
        size3D: {...cp.size3D},
        axisMap: {
          origin: {...cp.localPosition},
          uAxis: {...cp.axisMap.uAxis},
          vAxis: {...cp.axisMap.vAxis},
          nAxis: {...cp.axisMap.nAxis},
        },
        edgeBandingOverride: {...cp.edgeBanding},
        defaultContour: cp.defaultContour
          ? cp.defaultContour.map((pt) => ({...pt}))
          : undefined,
        defaultContourLabel: cp.defaultContourLabel,
        isCloned: true,
      });
    }
  }

  // 10.5. Loại bỏ các chi tiết đã bị người dùng xóa (Delete)
  const deletedSet =
    mod.deletedPanelLocalIds && mod.deletedPanelLocalIds.length > 0
      ? new Set(mod.deletedPanelLocalIds)
      : null;
  const activePanels = deletedSet
    ? panels.filter((p) => !deletedSet.has(p.localId))
    : panels;

  // 11. Tự động phát hiện & tạo khấu ván giao nhau / khấu âm dương theo cặp chọn có khử góc dao
  applyIntersectionNotches(
    activePanels,
    config.panelNotchConfig,
    mod.manualNotchPairs,
  );

  return activePanels;
}

export interface DuplicatePanelOptions {
  axis: 'x' | 'y' | 'z';
  stepMm: number;
  count: number;
  copyContour?: boolean;
}

/**
 * Creates 1..N independent ClonedPanelSpec entries shifted along X/Y/Z from a source panel.
 */
export function createClonedPanelSpecs(
  sourcePanel: Panel,
  existingClones: ClonedPanelSpec[] = [],
  options: DuplicatePanelOptions,
): ClonedPanelSpec[] {
  const count = Math.max(1, Math.min(8, Math.round(options.count || 1)));
  const stepMm = Number.isFinite(options.stepMm) ? options.stepMm : 0;
  const prefix = `${sourcePanel.moduleCode}-`;
  const rawSuffix = sourcePanel.code.startsWith(prefix)
    ? sourcePanel.code.slice(prefix.length)
    : sourcePanel.code;
  const baseSuffix = rawSuffix.replace(/-C\d+$/, '');
  const baseName = sourcePanel.name.replace(/\s*\(Bản sao\s*\d*\)$/i, '');

  const usedSuffixes = new Set(existingClones.map((c) => c.codeSuffix));
  const specs: ClonedPanelSpec[] = [];
  let seq = 1;
  const stamp = Date.now().toString(36);

  for (let i = 1; i <= count; i++) {
    while (usedSuffixes.has(`${baseSuffix}-C${seq}`)) {
      seq++;
    }
    const codeSuffix = `${baseSuffix}-C${seq}`;
    usedSuffixes.add(codeSuffix);

    const delta = round1(stepMm * i);
    const localPosition: Vec3 = {
      x: round1(sourcePanel.localPosition.x + (options.axis === 'x' ? delta : 0)),
      y: round1(sourcePanel.localPosition.y + (options.axis === 'y' ? delta : 0)),
      z: round1(sourcePanel.localPosition.z + (options.axis === 'z' ? delta : 0)),
    };
    const id = `cp_${stamp}_${seq}_${i}`;
    specs.push({
      id,
      localId: `clone_${id}`,
      sourceLocalId: sourcePanel.localId,
      codeSuffix,
      name: `${baseName} (Bản sao ${seq})`,
      role: sourcePanel.role,
      materialId: sourcePanel.materialId,
      thickness: sourcePanel.thickness,
      isFront: sourcePanel.isFront,
      size3D: {...sourcePanel.size3D},
      localPosition,
      edgeBanding: {...sourcePanel.edgeBanding},
      axisMap: {
        origin: {...localPosition},
        uAxis: {...sourcePanel.axisMap.uAxis},
        vAxis: {...sourcePanel.axisMap.vAxis},
        nAxis: {...sourcePanel.axisMap.nAxis},
      },
      defaultContour:
        options.copyContour !== false && sourcePanel.customContour
          ? sourcePanel.customContour.map((pt) => ({...pt}))
          : undefined,
      defaultContourLabel:
        options.copyContour !== false ? sourcePanel.customContourLabel : undefined,
    });
    seq++;
  }

  return specs;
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

