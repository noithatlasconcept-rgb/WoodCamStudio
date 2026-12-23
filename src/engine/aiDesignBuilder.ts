import {
  BLUM_VN_STANDARD_HARDWARE,
  BlumHardwarePreset,
} from '../config/blumCatalog';
import {
  CABINET_PRESETS,
  createDefaultColumn,
  DEFAULT_ROOM_CONFIG,
} from '../config/presets';
import {
  DEFAULT_KITCHEN_BUILDER_PARAMS,
  generateKitchenSystem,
  KitchenBuilderParams,
  KitchenLayoutType,
  KitchenStylePreset,
  KitchenTowerSide,
} from './kitchenBuilder';
import {generateSystemPanels} from './parametric';
import {
  BaseSupportStyle,
  CabinetColumnConfig,
  CabinetConfig,
  CabinetModule,
  CabinetPresetId,
  DoorFaceStyle,
  DoorOverlayType,
  DoorSwingType,
  DrawerSlideType,
  HandleStyle,
  ProjectHardwareItem,
  ProjectMaterial,
  RoomConfig,
  RoomLayoutType,
} from '../types/cabinet';

export interface AiDesignColumnPlan {
  label?: string;
  widthRatio?: number;
  topLoftHeight?: number;
  shelfCount?: number;
  slantedShelves?: boolean;
  hasHangingRod?: boolean;
  drawerCount?: number;
  drawersPosition?: 'bottom' | 'top';
  doorMode?: DoorSwingType;
  doorStyle?: DoorFaceStyle;
  applianceNicheHeight?: number;
}

export interface AiDesignModulePlan {
  preset?: CabinetPresetId;
  label?: string;
  width?: number;
  height?: number;
  depth?: number;
  elevationY?: number;
  offsetX?: number;
  offsetZ?: number;
  rotationY?: 0 | 90 | -90 | 180;
  boardThickness?: number;
  plinthHeight?: number;
  baseStyle?: BaseSupportStyle;
  carcassMaterialId?: string;
  frontMaterialId?: string;
  doorSwing?: DoorSwingType;
  doorStyle?: DoorFaceStyle;
  doorOverlay?: DoorOverlayType;
  handleStyle?: HandleStyle;
  slideType?: DrawerSlideType;
  hasCountertop?: boolean;
  columns?: AiDesignColumnPlan[];
}

export interface AiDesignPlan {
  designType: 'kitchen_system' | 'custom_modules';
  titleVi: string;
  summaryVi: string;
  recommendedBlumCodes: string[];
  blumRationaleVi: string;
  kitchenParams?: Partial<KitchenBuilderParams>;
  room?: {
    layout?: RoomLayoutType;
    width?: number;
    depth?: number;
    ceilingHeight?: number;
  };
  modules?: AiDesignModulePlan[];
}

export interface ResolvedAiDesignResult {
  plan: AiDesignPlan;
  model: string;
  room: RoomConfig;
  modules: CabinetModule[];
  panelCount: number;
  totalAreaM2: number;
  estSheets: number;
  recommendedBlumItems: ProjectHardwareItem[];
}

const VALID_PRESETS = new Set<CabinetPresetId>(
  Object.keys(CABINET_PRESETS) as CabinetPresetId[],
);
const VALID_DOOR_SWINGS = new Set<DoorSwingType>([
  'left',
  'right',
  'double',
  'flip_up',
  'sliding_2',
  'sliding_3',
  'none',
]);
const VALID_DOOR_STYLES = new Set<DoorFaceStyle>([
  'flat',
  'shaker',
  'glass_alu',
  'fluted',
  'louver',
  'bevel_45',
]);
const VALID_DOOR_OVERLAYS = new Set<DoorOverlayType>([
  'full_overlay',
  'half_overlay',
  'inset',
]);
const VALID_HANDLE_STYLES = new Set<HandleStyle>([
  'bar',
  'gola',
  'j_pull',
  'push_open',
]);
const VALID_BASE_STYLES = new Set<BaseSupportStyle>(['plinth', 'legs', 'none']);
const VALID_ROOM_LAYOUTS = new Set<RoomLayoutType>([
  'i_wall',
  'l_wall',
  'u_wall',
  'open',
]);

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, Math.round(v)));
}

function resolveMaterialId(
  requested: string | undefined,
  materials: ProjectMaterial[],
  fallbackId: string,
): string {
  if (requested && materials.some((m) => m.id === requested)) {
    return requested;
  }
  if (materials.some((m) => m.id === fallbackId)) {
    return fallbackId;
  }
  return materials[0]?.id ?? fallbackId;
}

function resolveBackMaterialId(materials: ProjectMaterial[]): string {
  const thin = materials.find((m) => m.thickness <= 10);
  if (thin) return thin.id;
  return materials.find((m) => m.id === 'back_mdf_9')?.id ?? materials[0]?.id ?? 'back_mdf_9';
}

function sanitizeRotation(rot: unknown): 0 | 90 | -90 | 180 {
  if (rot === 90 || rot === -90 || rot === 180) return rot;
  return 0;
}

function sanitizeKitchenParams(
  raw: Partial<KitchenBuilderParams> | undefined,
  materials: ProjectMaterial[],
): KitchenBuilderParams {
  const d = DEFAULT_KITCHEN_BUILDER_PARAMS;
  const layout: KitchenLayoutType =
    raw?.layout === 'i' ||
    raw?.layout === 'l_right' ||
    raw?.layout === 'l_left' ||
    raw?.layout === 'u'
      ? raw.layout
      : d.layout;
  const stylePreset: KitchenStylePreset =
    raw?.stylePreset === 'bevel_45' ||
    raw?.stylePreset === 'gola' ||
    raw?.stylePreset === 'shaker' ||
    raw?.stylePreset === 'push_open'
      ? raw.stylePreset
      : d.stylePreset;
  const towerSide: KitchenTowerSide =
    raw?.towerSide === 'right' ? 'right' : 'left';

  return {
    layout,
    mainLength: clamp(raw?.mainLength ?? d.mainLength, 1600, 7200),
    rightWingLength: clamp(raw?.rightWingLength ?? d.rightWingLength, 1200, 4800),
    leftWingLength: clamp(raw?.leftWingLength ?? d.leftWingLength, 1200, 4800),
    totalHeight: clamp(raw?.totalHeight ?? d.totalHeight, 2150, 3200),
    baseHeight: clamp(raw?.baseHeight ?? d.baseHeight, 720, 920),
    baseDepth: clamp(raw?.baseDepth ?? d.baseDepth, 500, 680),
    countertopThickness: clamp(raw?.countertopThickness ?? d.countertopThickness, 15, 40),
    backsplashHeight: clamp(raw?.backsplashHeight ?? d.backsplashHeight, 480, 800),
    upperTier1Height: clamp(raw?.upperTier1Height ?? d.upperTier1Height, 500, 950),
    upperDepth: clamp(raw?.upperDepth ?? d.upperDepth, 280, 420),
    upperTier2Enabled:
      typeof raw?.upperTier2Enabled === 'boolean'
        ? raw.upperTier2Enabled
        : d.upperTier2Enabled,
    upperTier2Depth: clamp(raw?.upperTier2Depth ?? d.upperTier2Depth, 320, 620),
    towerSide,
    endShelfEnabled:
      typeof raw?.endShelfEnabled === 'boolean'
        ? raw.endShelfEnabled
        : d.endShelfEnabled,
    endShelfWidth: clamp(raw?.endShelfWidth ?? d.endShelfWidth, 220, 450),
    fridgeEnabled:
      typeof raw?.fridgeEnabled === 'boolean'
        ? raw.fridgeEnabled
        : d.fridgeEnabled,
    fridgeWidth: clamp(raw?.fridgeWidth ?? d.fridgeWidth, 650, 1100),
    fridgeHeight: clamp(raw?.fridgeHeight ?? d.fridgeHeight, 1650, 2100),
    ovenTowerEnabled:
      typeof raw?.ovenTowerEnabled === 'boolean'
        ? raw.ovenTowerEnabled
        : d.ovenTowerEnabled,
    ovenTowerWidth: clamp(raw?.ovenTowerWidth ?? d.ovenTowerWidth, 550, 750),
    includeUpperOnWings:
      typeof raw?.includeUpperOnWings === 'boolean'
        ? raw.includeUpperOnWings
        : d.includeUpperOnWings,
    useFlipUpDishRack:
      typeof raw?.useFlipUpDishRack === 'boolean'
        ? raw.useFlipUpDishRack
        : d.useFlipUpDishRack,
    hasCountertop:
      typeof raw?.hasCountertop === 'boolean'
        ? raw.hasCountertop
        : d.hasCountertop,
    stylePreset,
    carcassMaterialId: resolveMaterialId(
      raw?.carcassMaterialId,
      materials,
      d.carcassMaterialId,
    ),
    frontMaterialId: resolveMaterialId(
      raw?.frontMaterialId,
      materials,
      d.frontMaterialId,
    ),
    sinkMaterialId: resolveMaterialId(
      raw?.sinkMaterialId,
      materials,
      d.sinkMaterialId,
    ),
    backMaterialId: resolveBackMaterialId(materials),
    boardThickness: clamp(raw?.boardThickness ?? d.boardThickness, 15, 25),
    plinthHeight: clamp(raw?.plinthHeight ?? d.plinthHeight, 60, 150),
  };
}

function sanitizeCustomModules(
  plan: AiDesignPlan,
  currentRoom: RoomConfig,
  materials: ProjectMaterial[],
): {room: RoomConfig; modules: CabinetModule[]} {
  const rawList = Array.isArray(plan.modules) ? plan.modules.slice(0, 12) : [];
  const backMatId = resolveBackMaterialId(materials);
  const ts = Date.now();

  let cursorFloorX = 160;
  const built: CabinetModule[] = [];

  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    const presetId: CabinetPresetId =
      item.preset && VALID_PRESETS.has(item.preset) ? item.preset : 'wardrobe';
    const basePreset = CABINET_PRESETS[presetId];
    const baseCfg: CabinetConfig = structuredClone(basePreset.config);

    const width = clamp(item.width ?? baseCfg.width, 300, 3200);
    const height = clamp(item.height ?? baseCfg.height, 260, 3000);
    const depth = clamp(item.depth ?? baseCfg.depth, 220, 800);
    const elevationY = clamp(
      item.elevationY ?? basePreset.defaultElevationY,
      0,
      2400,
    );
    const boardThickness = clamp(
      item.boardThickness ?? baseCfg.boardThickness,
      15,
      25,
    );
    const baseStyle: BaseSupportStyle =
      item.baseStyle && VALID_BASE_STYLES.has(item.baseStyle)
        ? item.baseStyle
        : elevationY > 0
          ? 'none'
          : (baseCfg.baseStyle ?? 'plinth');
    const plinthHeight =
      elevationY > 0 || baseStyle === 'none'
        ? 0
        : clamp(item.plinthHeight ?? baseCfg.plinthHeight, 40, 200);

    const doorSwing: DoorSwingType =
      item.doorSwing && VALID_DOOR_SWINGS.has(item.doorSwing)
        ? item.doorSwing
        : baseCfg.doorSwing;
    const doorStyle: DoorFaceStyle =
      item.doorStyle && VALID_DOOR_STYLES.has(item.doorStyle)
        ? item.doorStyle
        : (baseCfg.doorStyle ?? 'flat');
    const doorOverlay: DoorOverlayType =
      item.doorOverlay && VALID_DOOR_OVERLAYS.has(item.doorOverlay)
        ? item.doorOverlay
        : baseCfg.doorOverlay;
    const handleStyle: HandleStyle =
      item.handleStyle && VALID_HANDLE_STYLES.has(item.handleStyle)
        ? item.handleStyle
        : (baseCfg.handleStyle ?? 'bar');
    const slideType: DrawerSlideType =
      item.slideType === 'side_mount' || item.slideType === 'undermount'
        ? item.slideType
        : 'undermount';

    const carcassMatId = resolveMaterialId(
      item.carcassMaterialId,
      materials,
      baseCfg.material,
    );
    const frontMatId =
      item.frontMaterialId === 'same'
        ? 'same'
        : resolveMaterialId(
            item.frontMaterialId,
            materials,
            baseCfg.frontFinish === 'same' ? carcassMatId : baseCfg.frontFinish,
          );

    const columns: CabinetColumnConfig[] =
      Array.isArray(item.columns) && item.columns.length > 0
        ? item.columns.slice(0, 6).map((c, colIdx) =>
            createDefaultColumn(colIdx, {
              label: c.label?.trim() || `Khoang ${colIdx + 1}`,
              widthRatio: Math.max(0.4, Math.min(3, Number(c.widthRatio) || 1)),
              topLoftHeight: clamp(c.topLoftHeight ?? 0, 0, Math.max(0, height - 900)),
              shelfCount: clamp(c.shelfCount ?? 1, 0, 10),
              slantedShelves: Boolean(c.slantedShelves),
              hasHangingRod: Boolean(c.hasHangingRod),
              drawerCount: clamp(c.drawerCount ?? 0, 0, 8),
              drawersPosition: c.drawersPosition === 'top' ? 'top' : 'bottom',
              doorMode:
                c.doorMode && VALID_DOOR_SWINGS.has(c.doorMode)
                  ? c.doorMode
                  : doorSwing,
              doorStyle:
                c.doorStyle && VALID_DOOR_STYLES.has(c.doorStyle)
                  ? c.doorStyle
                  : undefined,
              applianceNicheHeight: clamp(c.applianceNicheHeight ?? 0, 0, 900),
            }),
          )
        : (baseCfg.columns ?? [createDefaultColumn(0, {doorMode: doorSwing})]).map(
            (c) => ({...c}),
          );

    const totalShelves = columns.reduce((s, c) => s + c.shelfCount, 0);
    const totalDrawers = columns.reduce((s, c) => s + c.drawerCount, 0);

    const rotationY = sanitizeRotation(item.rotationY);
    let offsetX =
      typeof item.offsetX === 'number' && Number.isFinite(item.offsetX)
        ? Math.max(0, Math.round(item.offsetX))
        : cursorFloorX;
    const offsetZ =
      typeof item.offsetZ === 'number' && Number.isFinite(item.offsetZ)
        ? Math.max(0, Math.round(item.offsetZ))
        : 0;

    // Prevent accidental X overlap among floor-level rear-wall modules
    if (elevationY === 0 && offsetZ === 0 && rotationY === 0) {
      if (offsetX < cursorFloorX) {
        offsetX = cursorFloorX;
      }
      cursorFloorX = offsetX + width;
    }

    const label = item.label?.trim() || basePreset.label;
    const config: CabinetConfig = {
      ...baseCfg,
      preset: presetId,
      name: label,
      width,
      height,
      depth,
      plinthHeight,
      boardThickness,
      material: carcassMatId,
      frontFinish: frontMatId,
      backMaterial: backMatId,
      doorSwing,
      doorStyle,
      doorOverlay,
      handleStyle,
      slideType,
      baseStyle,
      hasCountertop:
        typeof item.hasCountertop === 'boolean'
          ? item.hasCountertop
          : baseCfg.hasCountertop,
      shelfCount: totalShelves,
      drawerCount: totalDrawers,
      columns,
    };

    built.push({
      id: `ai_mod_${ts}_${i + 1}`,
      code: `M${i + 1}`,
      label,
      offsetX,
      elevationY,
      offsetZ,
      rotationY,
      config,
      manualEdgeOverrides: {},
      panelMaterialOverrides: {},
    });
  }

  // Fallback if AI returned empty modules array
  if (built.length === 0) {
    built.push({
      id: `ai_mod_${ts}_1`,
      code: 'M1',
      label: CABINET_PRESETS.wardrobe.label,
      offsetX: 200,
      elevationY: 0,
      offsetZ: 0,
      rotationY: 0,
      config: structuredClone(CABINET_PRESETS.wardrobe.config),
      manualEdgeOverrides: {},
      panelMaterialOverrides: {},
    });
  }

  // Compute bounding enclosure for room
  const maxX = Math.max(
    ...built.map(
      (m) =>
        m.offsetX + (Math.abs(m.rotationY) === 90 ? m.config.depth : m.config.width),
    ),
    2400,
  );
  const maxZ = Math.max(
    ...built.map(
      (m) =>
        m.offsetZ + (Math.abs(m.rotationY) === 90 ? m.config.width : m.config.depth),
    ),
    1200,
  );
  const maxY = Math.max(...built.map((m) => m.elevationY + m.config.height), 2400);

  const roomLayout: RoomLayoutType =
    plan.room?.layout && VALID_ROOM_LAYOUTS.has(plan.room.layout)
      ? plan.room.layout
      : 'i_wall';

  const room: RoomConfig = {
    ...DEFAULT_ROOM_CONFIG,
    wallColor: currentRoom.wallColor ?? DEFAULT_ROOM_CONFIG.wallColor,
    floorColor: currentRoom.floorColor ?? DEFAULT_ROOM_CONFIG.floorColor,
    layout: roomLayout,
    width: Math.max(clamp(plan.room?.width ?? maxX + 400, 2400, 8000), maxX + 260),
    depth: Math.max(clamp(plan.room?.depth ?? maxZ + 1400, 1800, 6000), maxZ + 1100),
    ceilingHeight: Math.max(
      clamp(plan.room?.ceilingHeight ?? maxY + 120, 2400, 3600),
      maxY + 40,
    ),
  };

  return {room, modules: built};
}

export function hydrateAiDesignPlan(
  plan: AiDesignPlan,
  model: string,
  currentRoom: RoomConfig,
  projectMaterials: ProjectMaterial[],
  projectHardware: ProjectHardwareItem[],
): ResolvedAiDesignResult {
  let room: RoomConfig;
  let modules: CabinetModule[];

  if (plan.designType === 'kitchen_system' && plan.kitchenParams) {
    const cleanParams = sanitizeKitchenParams(plan.kitchenParams, projectMaterials);
    const kitchen = generateKitchenSystem(
      cleanParams,
      currentRoom,
      projectMaterials,
    );
    room = {
      ...kitchen.room,
      wallColor: currentRoom.wallColor ?? kitchen.room.wallColor,
      floorColor: currentRoom.floorColor ?? kitchen.room.floorColor,
    };
    modules = kitchen.modules;
  } else {
    const custom = sanitizeCustomModules(plan, currentRoom, projectMaterials);
    room = custom.room;
    modules = custom.modules;
  }

  const panels = generateSystemPanels(modules, room, projectMaterials);
  const totalAreaMm2 = panels.reduce((s, p) => s + p.cutLength * p.cutWidth, 0);
  const totalAreaM2 = Math.round((totalAreaMm2 / 1_000_000) * 100) / 100;
  const estSheets = Math.max(1, Math.ceil(totalAreaM2 / (2.42 * 1.2 * 0.75)));

  // Match recommended Blum hardware codes against current project + canonical Blum catalog
  const allHwByCode = new Map<string, ProjectHardwareItem>();
  for (const h of BLUM_VN_STANDARD_HARDWARE) {
    allHwByCode.set(h.code.toUpperCase(), h);
  }
  for (const h of projectHardware) {
    allHwByCode.set(h.code.toUpperCase(), h);
  }

  const seenCodes = new Set<string>();
  const recommendedBlumItems: ProjectHardwareItem[] = [];
  for (const rawCode of plan.recommendedBlumCodes ?? []) {
    const key = String(rawCode).trim().toUpperCase();
    if (!key || seenCodes.has(key)) continue;
    const match = allHwByCode.get(key);
    if (match) {
      seenCodes.add(key);
      recommendedBlumItems.push(match);
    }
  }

  return {
    plan,
    model,
    room,
    modules,
    panelCount: panels.length,
    totalAreaM2,
    estSheets,
    recommendedBlumItems,
  };
}

export async function requestAiCabinetDesign(params: {
  prompt: string;
  hardwareTier: BlumHardwarePreset['id'];
  currentRoom: RoomConfig;
  projectMaterials: ProjectMaterial[];
  projectHardware: ProjectHardwareItem[];
  signal?: AbortSignal;
}): Promise<ResolvedAiDesignResult> {
  const response = await fetch('/api/ai-design', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    signal: params.signal,
    body: JSON.stringify({
      prompt: params.prompt,
      hardwareTier: params.hardwareTier,
      currentRoom: {
        layout: params.currentRoom.layout,
        width: params.currentRoom.width,
        depth: params.currentRoom.depth,
        ceilingHeight: params.currentRoom.ceilingHeight,
      },
      availableMaterials: params.projectMaterials.map((m) => ({
        id: m.id,
        code: m.code,
        name: m.name,
        thickness: m.thickness,
        coreType: m.coreType,
      })),
      availableBlumHardware: BLUM_VN_STANDARD_HARDWARE.map((h) => ({
        code: h.code,
        category: h.category,
        name: h.name,
        spec: h.spec,
      })),
    }),
  });

  let payload: {ok?: boolean; model?: string; plan?: AiDesignPlan; error?: string} | null =
    null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok || !payload?.ok || !payload.plan) {
    throw new Error(
      payload?.error ||
        `Máy chủ AI trả về lỗi (${response.status}). Vui lòng thử lại.`,
    );
  }

  return hydrateAiDesignPlan(
    payload.plan,
    payload.model ?? 'gemini-helium',
    params.currentRoom,
    params.projectMaterials,
    params.projectHardware,
  );
}
