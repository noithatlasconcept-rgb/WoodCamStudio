import {
  CABINET_PRESETS,
  createDefaultColumn,
  DEFAULT_ROOM_CONFIG,
} from '../config/presets';
import {
  Bevel45EdgeMode,
  CabinetConfig,
  CabinetModule,
  DoorFaceStyle,
  DoorSwingType,
  HandleStyle,
  ProjectMaterial,
  RoomConfig,
} from '../types/cabinet';

export type KitchenLayoutType = 'i' | 'l_right' | 'l_left' | 'u';
export type KitchenTowerSide = 'left' | 'right';
export type KitchenStylePreset = 'bevel_45' | 'gola' | 'shaker' | 'push_open';

export interface KitchenBuilderParams {
  layout: KitchenLayoutType;
  mainLength: number; // Main rear run total width (mm)
  rightWingLength: number; // Right return wing total depth from rear wall (mm)
  leftWingLength: number; // Left return wing total depth from rear wall (mm)
  totalHeight: number; // Overall height to ceiling / soffit top (mm)
  baseHeight: number; // Lower cabinet height excl. countertop (mm)
  baseDepth: number; // Lower cabinet depth (mm)
  countertopThickness: number; // Stone countertop thickness (mm)
  backsplashHeight: number; // Gap between countertop and upper cabinet (mm)
  upperTier1Height: number; // Primary upper cabinet height (mm)
  upperDepth: number; // Primary upper cabinet depth (mm)
  upperTier2Enabled: boolean; // Ceiling-flush upper soffit tier (tủ kịch trần tầng 2)
  upperTier2Depth: number; // Depth of upper tier 2 (350mm flush or 560mm deep overhang)
  towerSide: KitchenTowerSide;
  endShelfEnabled: boolean; // Open display end shelf unit (kệ hở trang trí đầu hồi)
  endShelfWidth: number;
  fridgeEnabled: boolean; // Fridge bay + over-fridge cabinet + side casing
  fridgeWidth: number;
  fridgeHeight: number;
  ovenTowerEnabled: boolean; // Tall oven/microwave appliance tower
  ovenTowerWidth: number;
  includeUpperOnWings: boolean; // Extend upper wall cabinets onto L / U return wings
  useFlipUpDishRack: boolean; // Piston flip-up door for upper dish rack bay
  hasCountertop: boolean;
  stylePreset: KitchenStylePreset;
  carcassMaterialId: string;
  frontMaterialId: string;
  sinkMaterialId: string;
  backMaterialId: string;
  boardThickness: number;
  plinthHeight: number;
}

export const DEFAULT_KITCHEN_BUILDER_PARAMS: KitchenBuilderParams = {
  layout: 'l_right',
  mainLength: 3800,
  rightWingLength: 2100,
  leftWingLength: 2000,
  totalHeight: 2600,
  baseHeight: 810,
  baseDepth: 580,
  countertopThickness: 20,
  backsplashHeight: 620,
  upperTier1Height: 720,
  upperDepth: 350,
  upperTier2Enabled: true,
  upperTier2Depth: 560,
  towerSide: 'left',
  endShelfEnabled: true,
  endShelfWidth: 320,
  fridgeEnabled: true,
  fridgeWidth: 880,
  fridgeHeight: 1850,
  ovenTowerEnabled: true,
  ovenTowerWidth: 600,
  includeUpperOnWings: true,
  useFlipUpDishRack: true,
  hasCountertop: true,
  stylePreset: 'bevel_45',
  carcassMaterialId: 'mdf_oak',
  frontMaterialId: 'acrylic_white',
  sinkMaterialId: 'wpb_white',
  backMaterialId: 'back_mdf_9',
  boardThickness: 17,
  plinthHeight: 100,
};

export interface GeneratedKitchenSystem {
  room: RoomConfig;
  modules: CabinetModule[];
  summary: {
    moduleCount: number;
    baseCount: number;
    upperCount: number;
    towerCount: number;
    mainLengthMm: number;
    rightWingMm: number;
    leftWingMm: number;
    totalHeightMm: number;
    tier2HeightMm: number;
  };
}

/**
 * Evenly splits a horizontal span (mm) into balanced cabinet module widths
 * targeting `targetW` while respecting `[minW, maxW]`.
 */
function splitSpanEvenly(
  span: number,
  minW = 350,
  maxW = 900,
  targetW = 750,
): number[] {
  const clean = Math.round(span);
  if (clean <= 0) return [];
  if (clean <= maxW) return [clean];

  const minCount = Math.max(1, Math.ceil(clean / maxW));
  const maxCount = Math.max(minCount, Math.floor(clean / minW));
  const idealCount = Math.max(
    minCount,
    Math.min(maxCount, Math.round(clean / targetW)),
  );

  const baseW = Math.floor(clean / idealCount / 5) * 5;
  const widths = Array.from({length: idealCount}, () => baseW);
  let remainder = clean - baseW * idealCount;
  let i = 0;
  while (remainder > 0) {
    const add = Math.min(5, remainder);
    widths[i % idealCount] += add;
    remainder -= add;
    i++;
  }
  return widths;
}

function getStyleFlags(
  preset: KitchenStylePreset,
  zone: 'base' | 'upper' | 'tower',
): {
  doorStyle: DoorFaceStyle;
  handleStyle: HandleStyle;
  bevel45Edge: Bevel45EdgeMode;
} {
  switch (preset) {
    case 'bevel_45':
      return {
        doorStyle: 'bevel_45',
        handleStyle: 'push_open',
        bevel45Edge: zone === 'upper' ? 'bottom' : 'top',
      };
    case 'shaker':
      return {
        doorStyle: 'shaker',
        handleStyle: 'bar',
        bevel45Edge: 'auto',
      };
    case 'push_open':
      return {
        doorStyle: 'flat',
        handleStyle: 'push_open',
        bevel45Edge: 'auto',
      };
    case 'gola':
    default:
      return {
        doorStyle: 'flat',
        handleStyle: zone === 'upper' ? 'push_open' : 'gola',
        bevel45Edge: 'auto',
      };
  }
}

export function generateKitchenSystem(
  params: KitchenBuilderParams,
  existingRoom?: RoomConfig,
  projectMaterials?: ProjectMaterial[],
): GeneratedKitchenSystem {
  const matIds = new Set((projectMaterials ?? []).map((m) => m.id));
  const pickMat = (preferred: string, fallback: string) =>
    matIds.size === 0 || matIds.has(preferred)
      ? preferred
      : (projectMaterials?.[0]?.id ?? fallback);

  const carcassMat = pickMat(params.carcassMaterialId, 'mdf_oak');
  const frontMat = pickMat(params.frontMaterialId, 'acrylic_white');
  const sinkMat = pickMat(params.sinkMaterialId, carcassMat);
  const backMat = pickMat(params.backMaterialId, 'back_mdf_9');

  const baseH = Math.max(680, Math.min(960, Math.round(params.baseHeight)));
  const baseD = Math.max(520, Math.min(700, Math.round(params.baseDepth)));
  const counterT = params.hasCountertop
    ? Math.max(15, Math.min(40, Math.round(params.countertopThickness)))
    : 0;
  const backsplashH = Math.max(
    480,
    Math.min(850, Math.round(params.backsplashHeight)),
  );
  const upper1H = Math.max(
    550,
    Math.min(1000, Math.round(params.upperTier1Height)),
  );
  const upperD = Math.max(280, Math.min(450, Math.round(params.upperDepth)));
  const upper1ElevY = baseH + counterT + backsplashH;
  const tier1TopY = upper1ElevY + upper1H;
  const totalH = Math.max(
    tier1TopY + (params.upperTier2Enabled ? 280 : 0),
    Math.round(params.totalHeight),
  );
  const tier2H = params.upperTier2Enabled ? Math.max(280, totalH - tier1TopY) : 0;
  const tier2D = Math.max(
    upperD,
    Math.min(baseD, Math.round(params.upperTier2Depth)),
  );

  const hasRightWing = params.layout === 'l_right' || params.layout === 'u';
  const hasLeftWing = params.layout === 'l_left' || params.layout === 'u';

  const mainLen = Math.max(2200, Math.min(7200, Math.round(params.mainLength)));
  const rightWingLen = hasRightWing
    ? Math.max(baseD + 500, Math.min(4500, Math.round(params.rightWingLength)))
    : 0;
  const leftWingLen = hasLeftWing
    ? Math.max(baseD + 500, Math.min(4500, Math.round(params.leftWingLength)))
    : 0;

  // Towers sit on the open end if L-shaped, or user-chosen side if I-shaped / U-shaped
  const effectiveTowerSide: KitchenTowerSide =
    params.layout === 'l_right'
      ? 'left'
      : params.layout === 'l_left'
        ? 'right'
        : params.towerSide;

  // Compute planned tower widths (keep at least 1500mm for main kitchen work run)
  const minWorkRun = (hasRightWing ? baseD + 350 : 0) + (hasLeftWing ? baseD + 350 : 0) + 1100;
  let endShelfW = params.endShelfEnabled
    ? Math.max(240, Math.min(450, Math.round(params.endShelfWidth)))
    : 0;
  let fridgeW = params.fridgeEnabled
    ? Math.max(700, Math.min(1150, Math.round(params.fridgeWidth)))
    : 0;
  let ovenW = params.ovenTowerEnabled
    ? Math.max(550, Math.min(700, Math.round(params.ovenTowerWidth)))
    : 0;

  // Disable towers gracefully if main wall is too short
  if (endShelfW + fridgeW + ovenW > mainLen - minWorkRun) {
    if (endShelfW > 0 && fridgeW + ovenW <= mainLen - minWorkRun) {
      endShelfW = 0;
    } else if (ovenW > 0 && fridgeW <= mainLen - minWorkRun) {
      endShelfW = 0;
      ovenW = 0;
    } else {
      endShelfW = 0;
      ovenW = 0;
      fridgeW = Math.max(0, Math.min(fridgeW, mainLen - minWorkRun));
      if (fridgeW < 700) fridgeW = 0;
    }
  }
  const totalTowerW = endShelfW + fridgeW + ovenW;

  // Room sizing with clean framing margins
  const marginX = 200;
  const roomW = Math.max(
    3600,
    Math.ceil((mainLen + marginX * 2) / 100) * 100,
  );
  const maxWingDepth = Math.max(baseD, rightWingLen, leftWingLen);
  const roomD = Math.max(
    2200,
    Math.ceil((maxWingDepth + 900) / 100) * 100,
  );
  const roomCeiling = Math.max(
    totalH + 100,
    Math.ceil((totalH + 150) / 50) * 50,
  );

  const roomLayout: RoomConfig['layout'] =
    params.layout === 'u'
      ? 'u_wall'
      : params.layout === 'l_left'
        ? 'l_wall'
        : 'i_wall';

  const room: RoomConfig = {
    ...(existingRoom ?? DEFAULT_ROOM_CONFIG),
    layout: roomLayout,
    width: roomW,
    depth: roomD,
    ceilingHeight: roomCeiling,
  };

  const startX = hasLeftWing ? 0 : marginX;
  const modules: CabinetModule[] = [];
  let seq = 1;
  let baseCount = 0;
  let upperCount = 0;
  let towerCount = 0;

  const pushMod = (
    label: string,
    zone: 'base' | 'upper' | 'tower',
    offsetX: number,
    elevationY: number,
    offsetZ: number,
    rotationY: 0 | 90 | -90 | 180,
    config: CabinetConfig,
  ) => {
    const code = `M${seq}`;
    const id = `mod_kb_${Date.now()}_${seq}`;
    seq++;
    if (zone === 'base') baseCount++;
    else if (zone === 'upper') upperCount++;
    else towerCount++;

    modules.push({
      id,
      code,
      label,
      offsetX: Math.round(offsetX),
      elevationY: Math.round(elevationY),
      offsetZ: Math.round(offsetZ),
      rotationY,
      config,
      manualEdgeOverrides: {},
      panelMaterialOverrides: {},
    });
  };

  const baseStyle = getStyleFlags(params.stylePreset, 'base');
  const upperStyle = getStyleFlags(params.stylePreset, 'upper');
  const towerStyle = getStyleFlags(params.stylePreset, 'tower');

  const makeBaseConfig = (
    presetKey: 'base_kitchen' | 'drawer_chest' | 'sink_base' | 'corner_base',
    name: string,
    width: number,
    overrides: Partial<CabinetConfig> = {},
  ): CabinetConfig => {
    const src = structuredClone(CABINET_PRESETS[presetKey].config);
    const swing: DoorSwingType =
      overrides.doorSwing ??
      (presetKey === 'drawer_chest'
        ? 'none'
        : presetKey === 'corner_base'
          ? 'left'
          : width >= 540
            ? 'double'
            : 'left');

    const cfg: CabinetConfig = {
      ...src,
      name,
      width,
      height: baseH,
      depth: baseD,
      boardThickness: params.boardThickness,
      plinthHeight: params.plinthHeight,
      material: presetKey === 'sink_base' ? sinkMat : carcassMat,
      frontFinish: frontMat,
      backMaterial: backMat,
      hasCountertop: params.hasCountertop,
      countertopThickness: counterT,
      doorStyle: baseStyle.doorStyle,
      handleStyle: baseStyle.handleStyle,
      bevel45Edge: baseStyle.bevel45Edge,
      bevel45GapMm: 20,
      bevel45AngleDeg: 45,
      doorSwing: swing,
      ...overrides,
    };

    const col = createDefaultColumn(0, {
      label: name,
      shelfCount: cfg.shelfCount,
      drawerCount: cfg.drawerCount,
      drawersPosition: presetKey === 'base_kitchen' && cfg.drawerCount === 1 ? 'top' : 'bottom',
      doorMode: cfg.doorSwing,
      blindFillerWidth:
        presetKey === 'corner_base' ? Math.max(380, Math.min(width - 320, baseD)) : 0,
    });
    cfg.columns = [col];
    return cfg;
  };

  const makeUpperConfig = (
    name: string,
    width: number,
    height: number,
    depth: number,
    opts: {
      flipUp?: boolean;
      shelfCount?: number;
      doorSwing?: DoorSwingType;
      isTier2?: boolean;
    } = {},
  ): CabinetConfig => {
    const isFlip = Boolean(opts.flipUp);
    const src = structuredClone(
      CABINET_PRESETS[isFlip ? 'wall_flip_up' : 'wall_kitchen'].config,
    );
    const swing: DoorSwingType =
      opts.doorSwing ?? (isFlip ? 'flip_up' : width >= 540 ? 'double' : 'left');
    const shelves = opts.shelfCount ?? (opts.isTier2 ? 0 : height >= 680 ? 2 : 1);

    const cfg: CabinetConfig = {
      ...src,
      name,
      width,
      height,
      depth,
      plinthHeight: 0,
      boardThickness: params.boardThickness,
      material: carcassMat,
      frontFinish: frontMat,
      backMaterial: backMat,
      hasCountertop: false,
      baseStyle: 'none',
      topStyle: 'full',
      shelfCount: shelves,
      drawerCount: 0,
      doorStyle: isFlip && !opts.isTier2 ? 'glass_alu' : upperStyle.doorStyle,
      handleStyle: isFlip ? 'push_open' : upperStyle.handleStyle,
      bevel45Edge: 'bottom',
      bevel45GapMm: 18,
      bevel45AngleDeg: 45,
      doorSwing: swing,
    };

    cfg.columns = [
      createDefaultColumn(0, {
        label: name,
        shelfCount: shelves,
        drawerCount: 0,
        doorMode: swing,
      }),
    ];
    return cfg;
  };

  // =========================================================================
  // 1. TALL TOWERS (End Open Display Shelf + Fridge Bay + Oven/Microwave Tower)
  // =========================================================================
  const workStartX =
    effectiveTowerSide === 'left' ? startX + totalTowerW : startX;
  const workEndX =
    effectiveTowerSide === 'right'
      ? startX + mainLen - totalTowerW
      : startX + mainLen;

  if (totalTowerW > 0) {
    let tx = effectiveTowerSide === 'left' ? startX : workEndX;
    // Order from outer edge inward: End Shelf -> Fridge -> Oven Tower (when on left)
    // or Oven Tower -> Fridge -> End Shelf (when on right)
    const towerSequence: ('shelf' | 'fridge' | 'oven')[] =
      effectiveTowerSide === 'left'
        ? ['shelf', 'fridge', 'oven']
        : ['oven', 'fridge', 'shelf'];

    for (const kind of towerSequence) {
      if (kind === 'shelf' && endShelfW > 0) {
        const src = structuredClone(CABINET_PRESETS.pantry_tall.config);
        const cfg: CabinetConfig = {
          ...src,
          name: 'Kệ hở trang trí đầu hồi',
          width: endShelfW,
          height: totalH,
          depth: baseD,
          boardThickness: params.boardThickness,
          plinthHeight: params.plinthHeight,
          material: carcassMat,
          frontFinish: carcassMat,
          backMaterial: backMat,
          shelfCount: 5,
          drawerCount: 0,
          doorSwing: 'none',
          doorStyle: 'flat',
          handleStyle: 'push_open',
          baseStyle: 'plinth',
          hasCountertop: false,
          columns: [
            createDefaultColumn(0, {
              label: 'Kệ trưng bày hở',
              shelfCount: 5,
              drawerCount: 0,
              doorMode: 'none',
            }),
          ],
        };
        pushMod('Kệ hở đầu hồi', 'tower', tx, 0, 0, 0, cfg);
        tx += endShelfW;
      } else if (kind === 'fridge' && fridgeW > 0) {
        const fridgeH = Math.max(
          1650,
          Math.min(totalH - 280, Math.round(params.fridgeHeight)),
        );
        const overFridgeH = Math.max(280, totalH - fridgeH);

        // Over-fridge top cabinet (flush with ceiling & baseDepth)
        const overCfg = makeUpperConfig(
          'Tủ trên tủ lạnh',
          fridgeW,
          overFridgeH,
          baseD,
          {
            shelfCount: overFridgeH >= 520 ? 1 : 0,
            doorSwing: fridgeW >= 540 ? 'double' : 'left',
            isTier2: true,
          },
        );
        pushMod('Tủ trên tủ lạnh', 'tower', tx, fridgeH, 0, 0, overCfg);
        tx += fridgeW;
      } else if (kind === 'oven' && ovenW > 0) {
        const src = structuredClone(CABINET_PRESETS.appliance_tower.config);
        const cfg: CabinetConfig = {
          ...src,
          name: 'Tủ cột Lò nướng / Vi sóng',
          width: ovenW,
          height: totalH,
          depth: baseD,
          boardThickness: params.boardThickness,
          plinthHeight: params.plinthHeight,
          material: carcassMat,
          frontFinish: frontMat,
          backMaterial: backMat,
          shelfCount: 1,
          drawerCount: 2,
          doorSwing: ovenW >= 620 ? 'double' : 'left',
          doorStyle: towerStyle.doorStyle,
          handleStyle: towerStyle.handleStyle,
          bevel45Edge: towerStyle.bevel45Edge,
          bevel45GapMm: 20,
          bevel45AngleDeg: 45,
          baseStyle: 'plinth',
          hasCountertop: false,
          columns: [
            createDefaultColumn(0, {
              label: 'Cột lò nướng âm',
              topLoftHeight: tier2H,
              shelfCount: 1,
              drawerCount: 2,
              drawersPosition: 'bottom',
              doorMode: ovenW >= 620 ? 'double' : 'left',
              applianceNicheHeight: 620,
            }),
          ],
        };
        pushMod('Tủ cột lò nướng', 'tower', tx, 0, 0, 0, cfg);
        tx += ovenW;
      }
    }
  }

  // =========================================================================
  // 2. MAIN REAR RUN — BASE CABINETS (rotationY: 0, offsetZ: 0)
  // =========================================================================
  const mainWorkSpan = Math.max(0, workEndX - workStartX);
  let mainBaseLeft = workStartX;
  let mainBaseRight = workEndX;

  interface BaseSlotSpec {
    label: string;
    x: number;
    width: number;
    role: 'sink' | 'cooktop' | 'spice' | 'corner_left' | 'corner_right' | 'general';
  }
  const mainBaseSlots: BaseSlotSpec[] = [];

  // Reserve blind corner(s) on main run so wings butt cleanly without door collisions
  if (hasLeftWing && mainWorkSpan >= baseD + 800 && workStartX === startX) {
    const cornerW = Math.min(1050, baseD + 420);
    mainBaseSlots.push({
      label: 'Tủ góc chữ L trái',
      x: mainBaseLeft,
      width: cornerW,
      role: 'corner_left',
    });
    mainBaseLeft += cornerW;
  }

  let rightCornerSlot: BaseSlotSpec | null = null;
  if (
    hasRightWing &&
    mainBaseRight - mainBaseLeft >= baseD + 800 &&
    workEndX === startX + mainLen
  ) {
    const cornerW = Math.min(1050, baseD + 420);
    rightCornerSlot = {
      label: 'Tủ góc chữ L phải',
      x: mainBaseRight - cornerW,
      width: cornerW,
      role: 'corner_right',
    };
    mainBaseRight -= cornerW;
  }

  const middleSpan = Math.max(0, mainBaseRight - mainBaseLeft);
  if (middleSpan > 0) {
    // Intelligent ergonomic kitchen allocation:
    // Spice drawer (350-400) + Sink WPB (800-900) + Cooktop 3-Drawer (800-900) + General bays
    const planned: {label: string; width: number; role: BaseSlotSpec['role']}[] =
      [];
    if (middleSpan >= 2000) {
      const spiceW = 400;
      const sinkW = middleSpan >= 2600 ? 900 : 800;
      const cooktopW = middleSpan >= 2600 ? 900 : 800;
      const rem = middleSpan - spiceW - sinkW - cooktopW;
      planned.push({label: 'Khoang chậu rửa WPB', width: sinkW, role: 'sink'});
      if (rem >= 360) {
        for (const w of splitSpanEvenly(rem, 360, 850, 600)) {
          planned.push({label: 'Bếp dưới ngăn kéo', width: w, role: 'general'});
        }
      } else if (rem > 0) {
        planned[0].width += rem;
      }
      planned.push({label: 'Khoang gia vị · dao thớt', width: spiceW, role: 'spice'});
      planned.push({label: 'Bếp từ · 3 ngăn kéo', width: cooktopW, role: 'cooktop'});
    } else if (middleSpan >= 1400) {
      const sinkW = Math.round((middleSpan * 0.5) / 10) * 10;
      const cooktopW = middleSpan - sinkW;
      planned.push({label: 'Khoang chậu rửa WPB', width: sinkW, role: 'sink'});
      planned.push({label: 'Bếp từ · 3 ngăn kéo', width: cooktopW, role: 'cooktop'});
    } else {
      const chunks = splitSpanEvenly(middleSpan, 400, 900, 750);
      chunks.forEach((w, idx) => {
        planned.push({
          label: idx === 0 ? 'Khoang chậu rửa WPB' : 'Bếp dưới chính',
          width: w,
          role: idx === 0 ? 'sink' : 'cooktop',
        });
      });
    }

    let cursor = mainBaseLeft;
    for (const item of planned) {
      mainBaseSlots.push({
        label: item.label,
        x: cursor,
        width: item.width,
        role: item.role,
      });
      cursor += item.width;
    }
  }

  if (rightCornerSlot) {
    mainBaseSlots.push(rightCornerSlot);
  }

  for (const slot of mainBaseSlots) {
    let cfg: CabinetConfig;
    if (slot.role === 'sink') {
      cfg = makeBaseConfig('sink_base', slot.label, slot.width, {
        shelfCount: 0,
        drawerCount: 0,
        doorSwing: slot.width >= 540 ? 'double' : 'left',
      });
    } else if (slot.role === 'cooktop') {
      cfg = makeBaseConfig('drawer_chest', slot.label, slot.width, {
        shelfCount: 0,
        drawerCount: 3,
        doorSwing: 'none',
      });
    } else if (slot.role === 'spice') {
      cfg = makeBaseConfig('drawer_chest', slot.label, slot.width, {
        shelfCount: 0,
        drawerCount: 2,
        doorSwing: 'none',
      });
    } else if (slot.role === 'corner_right' || slot.role === 'corner_left') {
      cfg = makeBaseConfig('corner_base', slot.label, slot.width, {
        shelfCount: 1,
        drawerCount: 0,
        doorSwing: slot.role === 'corner_right' ? 'left' : 'right',
      });
    } else {
      cfg = makeBaseConfig('base_kitchen', slot.label, slot.width, {
        shelfCount: 1,
        drawerCount: 1,
        doorSwing: slot.width >= 540 ? 'double' : 'left',
      });
    }
    pushMod(slot.label, 'base', slot.x, 0, 0, 0, cfg);
  }

  // =========================================================================
  // 3. WING BASE RUNS (L-Right / L-Left / U) — 100% Flush Corner Contact
  // =========================================================================
  if (hasRightWing) {
    const wingSpanZ = rightWingLen - baseD;
    const widths = splitSpanEvenly(wingSpanZ, 400, 900, 750);
    let cz = baseD;
    widths.forEach((w, idx) => {
      const isDrawer = idx === 0 && widths.length >= 2;
      const label = isDrawer
        ? 'Cánh phải · 3 ngăn kéo'
        : `Bếp dưới cánh phải ${idx + 1}`;
      const cfg = isDrawer
        ? makeBaseConfig('drawer_chest', label, w, {
            drawerCount: 3,
            shelfCount: 0,
            doorSwing: 'none',
          })
        : makeBaseConfig('base_kitchen', label, w, {
            shelfCount: 1,
            drawerCount: 1,
            doorSwing: w >= 540 ? 'double' : 'left',
          });
      // rotationY: -90 => local +Z faces -X (inward), back flush at startX + mainLen
      pushMod(
        label,
        'base',
        startX + mainLen - baseD,
        0,
        cz,
        -90,
        cfg,
      );
      cz += w;
    });
  }

  if (hasLeftWing) {
    const wingSpanZ = leftWingLen - baseD;
    const widths = splitSpanEvenly(wingSpanZ, 400, 900, 750);
    let cz = baseD;
    widths.forEach((w, idx) => {
      const isDrawer = idx === 0 && widths.length >= 2;
      const label = isDrawer
        ? 'Cánh trái · 3 ngăn kéo'
        : `Bếp dưới cánh trái ${idx + 1}`;
      const cfg = isDrawer
        ? makeBaseConfig('drawer_chest', label, w, {
            drawerCount: 3,
            shelfCount: 0,
            doorSwing: 'none',
          })
        : makeBaseConfig('base_kitchen', label, w, {
            shelfCount: 1,
            drawerCount: 1,
            doorSwing: w >= 540 ? 'double' : 'right',
          });
      // rotationY: 90 => local +Z faces +X (inward), back flush at startX
      pushMod(label, 'base', startX, 0, cz, 90, cfg);
      cz += w;
    });
  }

  // =========================================================================
  // 4. UPPER WALL CABINETS — TIER 1 (Main Run + Optional L/U Wings)
  // =========================================================================
  const sinkSlot = mainBaseSlots.find((s) => s.role === 'sink');
  const cooktopSlot = mainBaseSlots.find((s) => s.role === 'cooktop');

  // Build aligned main upper run spanning [workStartX, workEndX]
  if (mainWorkSpan > 0) {
    // Follow base slot widths so vertical door lines align cleanly (architectural rhythm!)
    for (const slot of mainBaseSlots) {
      const isDishRack = slot === sinkSlot;
      const isHood = slot === cooktopSlot;
      const label = isDishRack
        ? 'Tủ trên giá bát'
        : isHood
          ? 'Tủ trên hút mùi'
          : slot.role === 'corner_right' || slot.role === 'corner_left'
            ? 'Tủ trên góc L'
            : 'Tủ bếp trên';

      const subWidths =
        slot.width > 960 ? splitSpanEvenly(slot.width, 400, 800, 550) : [slot.width];
      let ux = slot.x;
      subWidths.forEach((w, idx) => {
        const useFlip = isDishRack && params.useFlipUpDishRack && idx === 0;
        const cfg = makeUpperConfig(
          subWidths.length > 1 ? `${label} ${idx + 1}` : label,
          w,
          upper1H,
          upperD,
          {
            flipUp: useFlip,
            shelfCount: isHood ? 1 : 2,
          },
        );
        pushMod(
          subWidths.length > 1 ? `${label} ${idx + 1}` : label,
          'upper',
          ux,
          upper1ElevY,
          0,
          0,
          cfg,
        );
        ux += w;
      });
    }
  }

  if (params.includeUpperOnWings && hasRightWing) {
    const wingUpperSpanZ = rightWingLen - upperD;
    const widths = splitSpanEvenly(wingUpperSpanZ, 400, 900, 750);
    let cz = upperD;
    widths.forEach((w, idx) => {
      const label = `Tủ trên cánh phải ${idx + 1}`;
      const cfg = makeUpperConfig(label, w, upper1H, upperD, {shelfCount: 2});
      pushMod(
        label,
        'upper',
        startX + mainLen - upperD,
        upper1ElevY,
        cz,
        -90,
        cfg,
      );
      cz += w;
    });
  }

  if (params.includeUpperOnWings && hasLeftWing) {
    const wingUpperSpanZ = leftWingLen - upperD;
    const widths = splitSpanEvenly(wingUpperSpanZ, 400, 900, 750);
    let cz = upperD;
    widths.forEach((w, idx) => {
      const label = `Tủ trên cánh trái ${idx + 1}`;
      const cfg = makeUpperConfig(label, w, upper1H, upperD, {shelfCount: 2});
      pushMod(label, 'upper', startX, upper1ElevY, cz, 90, cfg);
      cz += w;
    });
  }

  // =========================================================================
  // 5. UPPER TIER 2 — CEILING-FLUSH SOFFIT CABINETS (Tủ kịch trần tầng 2)
  // =========================================================================
  if (params.upperTier2Enabled && tier2H >= 240) {
    if (mainWorkSpan > 0) {
      const t2Widths = splitSpanEvenly(mainWorkSpan, 450, 950, 800);
      let ux = workStartX;
      t2Widths.forEach((w, idx) => {
        const label = `Tủ kịch trần ${idx + 1}`;
        const cfg = makeUpperConfig(label, w, tier2H, tier2D, {
          shelfCount: 0,
          isTier2: true,
        });
        pushMod(label, 'upper', ux, tier1TopY, 0, 0, cfg);
        ux += w;
      });
    }

    if (params.includeUpperOnWings && hasRightWing) {
      const wingT2SpanZ = rightWingLen - tier2D;
      if (wingT2SpanZ >= 350) {
        const widths = splitSpanEvenly(wingT2SpanZ, 450, 950, 780);
        let cz = tier2D;
        widths.forEach((w, idx) => {
          const label = `Kịch trần cánh phải ${idx + 1}`;
          const cfg = makeUpperConfig(label, w, tier2H, tier2D, {
            shelfCount: 0,
            isTier2: true,
          });
          pushMod(
            label,
            'upper',
            startX + mainLen - tier2D,
            tier1TopY,
            cz,
            -90,
            cfg,
          );
          cz += w;
        });
      }
    }

    if (params.includeUpperOnWings && hasLeftWing) {
      const wingT2SpanZ = leftWingLen - tier2D;
      if (wingT2SpanZ >= 350) {
        const widths = splitSpanEvenly(wingT2SpanZ, 450, 950, 780);
        let cz = tier2D;
        widths.forEach((w, idx) => {
          const label = `Kịch trần cánh trái ${idx + 1}`;
          const cfg = makeUpperConfig(label, w, tier2H, tier2D, {
            shelfCount: 0,
            isTier2: true,
          });
          pushMod(label, 'upper', startX, tier1TopY, cz, 90, cfg);
          cz += w;
        });
      }
    }
  }

  return {
    room,
    modules,
    summary: {
      moduleCount: modules.length,
      baseCount,
      upperCount,
      towerCount,
      mainLengthMm: mainLen,
      rightWingMm: rightWingLen,
      leftWingMm: leftWingLen,
      totalHeightMm: totalH,
      tier2HeightMm: tier2H,
    },
  };
}
