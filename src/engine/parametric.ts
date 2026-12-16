import {createDefaultColumn, DEFAULT_PROJECT_MATERIALS} from '../config/presets';
import {
  AutoEdgeRuleId,
  BackEdgeConfig,
  BackMountPreset,
  CabinetColumnConfig,
  CabinetConfig,
  CabinetModule,
  EdgeBanding,
  ModuleAccessory3D,
  Panel,
  PanelRole,
  ProjectMaterial,
  RoomConfig,
  Vec3,
} from '../types/cabinet';

const STRETCHER_DEPTH = 100;
const GOLA_GAP_MM = 28;
const SLANTED_SHELF_RAD = (18 * Math.PI) / 180;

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
  W: number,
  T: number,
  columns: CabinetColumnConfig[],
  doorOverlay: CabinetConfig['doorOverlay'],
  doorGap: number,
  leftWallT: number = T,
  rightWallT: number = T,
): ComputedBayLayout[] {
  const innerW = Math.max(80, W - leftWallT - rightWallT);
  const count = columns.length;
  const availW = Math.max(60, innerW - Math.max(0, count - 1) * T);
  const totalRatio = columns.reduce(
    (s, c) => s + Math.max(0.25, c.widthRatio || 1),
    0,
  );

  const bays: ComputedBayLayout[] = [];
  let cursorX = -W / 2 + leftWallT;

  for (let i = 0; i < count; i++) {
    const col = columns[i];
    const ratio = Math.max(0.25, col.widthRatio || 1);
    const bayW =
      i === count - 1
        ? W / 2 - rightWallT - cursorX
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
      doorSpanLeftX =
        i === 0
          ? isHalf
            ? -W / 2 + leftWallT / 2 + doorGap / 2
            : -W / 2 + doorGap / 2
          : leftWallX - T / 2 + doorGap / 2;
      doorSpanRightX =
        i === count - 1
          ? isHalf
            ? W / 2 - rightWallT / 2 - doorGap / 2
            : W / 2 - doorGap / 2
          : rightWallX + T / 2 - doorGap / 2;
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

  const W = Math.max(250, config.width);
  const H = Math.max(250, config.height);
  const D = Math.max(220, config.depth);
  const baseStyle =
    config.baseStyle ?? (config.plinthHeight > 0 ? 'plinth' : 'none');
  const plinthH =
    baseStyle === 'none'
      ? 0
      : Math.max(0, Math.min(config.plinthHeight, H - 180));
  const T = config.boardThickness;
  const Tb = config.backThickness;
  const doorGap = Math.max(1.5, Math.min(6, config.doorGap ?? 3));
  const backInset = Math.max(8, Math.min(40, config.backInset ?? 16));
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

  const carcassH = H - plinthH;
  const leftWallT = shell.left ? T : 0;
  const rightWallT = shell.right ? T : 0;
  const topWallT = shell.top ? T : 0;
  const bottomWallT = shell.bottom ? T : 0;
  const innerW = Math.max(80, W - leftWallT - rightWallT);
  const innerCenterX = (leftWallT - rightWallT) / 2;
  const innerH = Math.max(80, carcassH - topWallT - bottomWallT);
  const isWallCab =
    config.preset === 'wall_kitchen' || config.preset === 'wall_flip_up';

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
      thickness,
      finishedLength,
      finishedWidth,
      cutLength,
      cutWidth,
      edgeBanding,
      localPosition: args.localPosition,
      position: transformLocalToRoomWorld(
        args.localPosition,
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
      doorStyle: args.isFront ? doorStyle : undefined,
      handleStyle: args.isFront ? handleStyle : undefined,
      customContour,
      customContourLabel: contourOverride?.presetLabel,
      axisMap: args.axisMap,
      animation: args.animation,
    });
  };

  // 1. Hồi trái & Hồi phải (hỗ trợ hông phủ xuống len chân, nóc phủ / đáy phủ, hậu phủ)
  if (shell.left) {
    const leftYMin = leftToFloor ? 0 : plinthH + (botOverLeft ? T : 0);
    const leftYMax = H - (topOverLeft ? T : 0);
    const leftH = Math.max(40, leftYMax - leftYMin);
    const leftCenterY = (leftYMin + leftYMax) / 2;
    const leftTrimBack =
      shell.back && backEdges.left === 'overlay' ? overlayTrimBack : 0;
    const leftDepth = Math.max(80, D - leftTrimBack);
    const leftZ = leftTrimBack / 2;
    pushPanel({
      localId: 'side_left',
      codeSuffix: 'H01',
      name: leftToFloor ? 'Hồi trái (phủ xuống sàn)' : 'Hồi trái',
      role: 'side_left',
      defaultMat: carcassMat,
      thicknessOverride: T,
      isFront: false,
      localPosition: {x: -W / 2 + T / 2, y: leftCenterY, z: leftZ},
      size3D: {x: T, y: leftH, z: leftDepth},
      axisMap: {
        origin: {x: -W / 2 + T / 2, y: leftCenterY, z: leftZ},
        uAxis: {x: 0, y: 1, z: 0},
        vAxis: {x: 0, y: 0, z: 1},
        nAxis: {x: 1, y: 0, z: 0},
      },
    });
  }

  if (shell.right) {
    const rightYMin = rightToFloor ? 0 : plinthH + (botOverRight ? T : 0);
    const rightYMax = H - (topOverRight ? T : 0);
    const rightH = Math.max(40, rightYMax - rightYMin);
    const rightCenterY = (rightYMin + rightYMax) / 2;
    const rightTrimBack =
      shell.back && backEdges.right === 'overlay' ? overlayTrimBack : 0;
    const rightDepth = Math.max(80, D - rightTrimBack);
    const rightZ = rightTrimBack / 2;
    pushPanel({
      localId: 'side_right',
      codeSuffix: 'H02',
      name: rightToFloor ? 'Hồi phải (phủ xuống sàn)' : 'Hồi phải',
      role: 'side_right',
      defaultMat: carcassMat,
      thicknessOverride: T,
      isFront: false,
      localPosition: {x: W / 2 - T / 2, y: rightCenterY, z: rightZ},
      size3D: {x: T, y: rightH, z: rightDepth},
      axisMap: {
        origin: {x: W / 2 - T / 2, y: rightCenterY, z: rightZ},
        uAxis: {x: 0, y: 1, z: 0},
        vAxis: {x: 0, y: 0, z: 1},
        nAxis: {x: -1, y: 0, z: 0},
      },
    });
  }

  // 2. Đáy tủ (hỗ trợ Đáy lọt / Đáy phủ / Phủ trái / Phủ phải)
  const bottomY = plinthH + T / 2;
  if (shell.bottom) {
    const botXMin = -W / 2 + (shell.left && !botOverLeft ? T : 0);
    const botXMax = W / 2 - (shell.right && !botOverRight ? T : 0);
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

  // 3. Nóc tủ / Thanh giằng nóc (hỗ trợ Nóc lọt / Nóc phủ / Phủ trái / Phủ phải)
  const topY = H - T / 2;
  if (shell.top) {
    const topXMin = -W / 2 + (shell.left && !topOverLeft ? T : 0);
    const topXMax = W / 2 - (shell.right && !topOverRight ? T : 0);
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

  // 4. Len chân gỗ (hỗ trợ chọn số lượng thanh ngang 1..4, thanh chống sâu 0..4, và tự co khi hông phủ sàn)
  if (plinthH > 0 && baseStyle === 'plinth' && shell.plinth) {
    const plinthXMin = -W / 2 + (leftToFloor ? T : 0);
    const plinthXMax = W / 2 - (rightToFloor ? T : 0);
    const plinthSpanW = Math.max(40, plinthXMax - plinthXMin);
    const plinthCenterX = (plinthXMin + plinthXMax) / 2;

    const plinthRecess = Math.max(
      0,
      Math.min(Math.max(0, D - 100), config.plinthRecess ?? 40),
    );
    const plinthZFront = D / 2 - plinthRecess - T / 2;
    const plinthZBack = -D / 2 + 20 + T / 2;
    const barCount = Math.max(
      1,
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
        ? 'Len chân gỗ trước'
        : isBackRail
          ? 'Thanh đỡ chân gỗ sau'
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

    // Optional perpendicular wooden plinth cross-braces between front and rear rails
    const crossCount = Math.max(
      0,
      Math.min(4, Math.round(config.plinthCrossBraces ?? 0)),
    );
    const braceClearDepth = plinthZFront - T / 2 - (plinthZBack + T / 2);
    if (crossCount > 0 && braceClearDepth >= 40) {
      const braceCenterZ = (plinthZFront + plinthZBack) / 2;
      const braceXs: number[] = [];
      if (crossCount === 1) {
        braceXs.push(plinthCenterX);
      } else {
        const edgeMargin = T / 2;
        const xStart = plinthXMin + edgeMargin;
        const xEnd = plinthXMax - edgeMargin;
        for (let i = 0; i < crossCount; i++) {
          const ratio = i / (crossCount - 1);
          braceXs.push(xStart + ratio * (xEnd - xStart));
        }
      }

      braceXs.forEach((bx, idx) => {
        pushPanel({
          localId: `plinth_brace_${idx + 1}`,
          codeSuffix: `LX${idx + 1}`,
          name: `Thanh chống sâu chân gỗ #${idx + 1}`,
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
  }

  // 5. Hậu tủ (Hậu lùa rãnh / Chành hèm / Phủ trái / Phủ phải / Phủ toàn phần / Lọt lòng / 4 cạnh độc lập)
  if (shell.back) {
    const edgeSpan = (mode: BackEdgeConfig['left'], hasWall: boolean) => {
      if (!hasWall) return 0; // extends to outer face when carcass wall absent
      if (mode === 'overlay') return 0; // extends all the way to outer face
      if (mode === 'rabbet') return Math.max(0, T - Math.max(1, rabbetDepth - 1));
      if (mode === 'groove') return Math.max(0, T - Math.max(1, grooveDepth - 1));
      return T + 0.5; // inset inside clear cavity (0.5mm assembly clearance per side)
    };

    const backXMin = -W / 2 + edgeSpan(backEdges.left, shell.left);
    const backXMax = W / 2 - edgeSpan(backEdges.right, shell.right);
    const backYMin = plinthH + edgeSpan(backEdges.bottom, shell.bottom);
    const backYMax = H - edgeSpan(backEdges.top, shell.top);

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
  const bays = computeBayLayouts(
    W,
    T,
    columns,
    config.doorOverlay,
    doorGap,
    leftWallT,
    rightWallT,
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
    let bayUsableTopY = H - T;
    if (loftH > 0) {
      const loftY = H - T - loftH - T / 2;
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
        drawerZoneH = Math.min((H - plinthH) * 0.36, drawerCount * 290);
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
        ? H - drawerZoneH
        : H;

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
        ? H - drawerZoneH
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
    const effDoorTopY = isWardrobeFullDoor ? H : doorZoneTopY;
    const effDoorZoneH = Math.max(0, effDoorTopY - effDoorBottomY);

    if (col.doorMode !== 'none' && effDoorZoneH >= 150) {
      const isInset = config.doorOverlay === 'inset';
      const doorZ = isInset ? D / 2 - T / 2 - 1 : D / 2 + 2 + T / 2;

      const hasTopGolaCut =
        handleStyle === 'gola' &&
        !isWallCab &&
        !drawersAtTop &&
        effDoorTopY >= H - 2 &&
        col.doorMode !== 'flip_up' &&
        nicheH === 0 &&
        H <= 1200;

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

      let activeDoorLeftX = doorSpanLeftX;
      let activeDoorW = doorSpanW;

      if (blindW > 0) {
        const fillerCenterX = doorSpanLeftX + blindW / 2;
        pushPanel({
          localId: `${idPrefix}corner_filler`,
          codeSuffix: `GC${bayIdx + 1}`,
          name: 'Tấm che góc mù chữ L',
          role: 'corner_filler',
          defaultMat: frontMat,
          thicknessOverride: T,
          isFront: true,
          bayIndex: bayIdx,
          localPosition: {x: fillerCenterX, y: doorCenterY, z: doorZ},
          size3D: {x: blindW - doorGap, y: doorHeight, z: T},
          axisMap: {
            origin: {x: fillerCenterX, y: doorCenterY, z: doorZ},
            uAxis: {x: 0, y: 1, z: 0},
            vAxis: {x: 1, y: 0, z: 0},
            nAxis: {x: 0, y: 0, z: -1},
          },
        });
        activeDoorLeftX = doorSpanLeftX + blindW + doorGap;
        activeDoorW = Math.max(180, doorSpanRightX - activeDoorLeftX);
      }

      const activeDoorCenterX = activeDoorLeftX + activeDoorW / 2;

      if (col.doorMode === 'flip_up') {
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

  // 9. Nẹp gia giảm 3 bên (Trái / Phải) & Len nóc gia giảm trần
  const sf = config.scribeFillers;
  if (sf) {
    const fillerMat = sf.matchFrontMaterial ? frontMat : carcassMat;
    const setback = Math.max(-T - 6, Math.min(D - T, sf.frontSetback ?? 0));
    const fillerZ = D / 2 - setback - T / 2;

    const leftW =
      sf.leftEnabled && sf.leftWidth > 0
        ? Math.max(15, Math.min(300, sf.leftWidth))
        : 0;
    const rightW =
      sf.rightEnabled && sf.rightWidth > 0
        ? Math.max(15, Math.min(300, sf.rightWidth))
        : 0;
    const topH =
      sf.topEnabled && sf.topHeight > 0
        ? Math.max(20, Math.min(400, sf.topHeight))
        : 0;

    if (leftW > 0) {
      const yMinL = leftToFloor || plinthH === 0 ? 0 : plinthH;
      const hL = Math.max(40, H - yMinL);
      const cxL = -W / 2 - leftW / 2;
      const cyL = yMinL + hL / 2;
      pushPanel({
        localId: 'scribe_left',
        codeSuffix: 'GG-T',
        name: 'Nẹp gia giảm tường trái',
        role: 'scribe_filler',
        defaultMat: fillerMat,
        thicknessOverride: T,
        isFront: sf.matchFrontMaterial,
        localPosition: {x: cxL, y: cyL, z: fillerZ},
        size3D: {x: leftW, y: hL, z: T},
        axisMap: {
          origin: {x: cxL, y: cyL, z: fillerZ},
          uAxis: {x: 0, y: 1, z: 0},
          vAxis: {x: 1, y: 0, z: 0},
          nAxis: {x: 0, y: 0, z: -1},
        },
      });
    }

    if (rightW > 0) {
      const yMinR = rightToFloor || plinthH === 0 ? 0 : plinthH;
      const hR = Math.max(40, H - yMinR);
      const cxR = W / 2 + rightW / 2;
      const cyR = yMinR + hR / 2;
      pushPanel({
        localId: 'scribe_right',
        codeSuffix: 'GG-P',
        name: 'Nẹp gia giảm tường phải',
        role: 'scribe_filler',
        defaultMat: fillerMat,
        thicknessOverride: T,
        isFront: sf.matchFrontMaterial,
        localPosition: {x: cxR, y: cyR, z: fillerZ},
        size3D: {x: rightW, y: hR, z: T},
        axisMap: {
          origin: {x: cxR, y: cyR, z: fillerZ},
          uAxis: {x: 0, y: 1, z: 0},
          vAxis: {x: 1, y: 0, z: 0},
          nAxis: {x: 0, y: 0, z: -1},
        },
      });
    }

    if (topH > 0) {
      const xMinT = -W / 2 - leftW;
      const xMaxT = W / 2 + rightW;
      const wT = Math.max(40, xMaxT - xMinT);
      const cxT = (xMinT + xMaxT) / 2;
      const cyT = H + topH / 2;
      pushPanel({
        localId: 'scribe_top',
        codeSuffix: 'GG-N',
        name: 'Len nóc gia giảm trần',
        role: 'scribe_filler',
        defaultMat: fillerMat,
        thicknessOverride: T,
        isFront: sf.matchFrontMaterial,
        localPosition: {x: cxT, y: cyT, z: fillerZ},
        size3D: {x: wT, y: topH, z: T},
        axisMap: {
          origin: {x: cxT, y: cyT, z: fillerZ},
          uAxis: {x: 1, y: 0, z: 0},
          vAxis: {x: 0, y: 1, z: 0},
          nAxis: {x: 0, y: 0, z: -1},
        },
      });
    }
  }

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
    const innerH = H - plinthH - 2 * T;
    const rotRad = (mod.rotationY * Math.PI) / 180;
    const origin = computeModuleWorldOrigin(mod, room);

    const columns = resolveModuleColumns(config);
    const bays = computeBayLayouts(
      W,
      T,
      columns,
      config.doorOverlay,
      config.doorGap ?? 3,
    );

    // 1. Adjustable ABS Legs (baseStyle === 'legs')
    if (baseStyle === 'legs' && plinthH > 0) {
      const legPositionsX =
        W > 950
          ? [-W / 2 + 55, 0, W / 2 - 55]
          : [-W / 2 + 55, W / 2 - 55];
      const legPositionsZ = [-D / 2 + 60, D / 2 - 65];
      let legIdx = 1;
      for (const lx of legPositionsX) {
        for (const lz of legPositionsZ) {
          accs.push({
            id: `${mod.id}_leg_${legIdx++}`,
            moduleId: mod.id,
            kind: 'adjustable_leg',
            localPosition: {x: lx, y: plinthH / 2, z: lz},
            size3D: {x: 34, y: plinthH, z: 34},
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
    if (config.handleStyle === 'gola' && !isWallCab && H <= 1200) {
      accs.push({
        id: `${mod.id}_gola_top`,
        moduleId: mod.id,
        kind: 'gola_rail',
        localPosition: {x: 0, y: H - GOLA_GAP_MM / 2, z: D / 2 - 8},
        size3D: {x: W - 2, y: GOLA_GAP_MM - 2, z: 22},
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
      const bayUsableTopY = loftH > 0 ? H - T - loftH - T : H - T;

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
