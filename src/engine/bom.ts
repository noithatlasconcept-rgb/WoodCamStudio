import {DEFAULT_PROJECT_DECLARATION} from '../config/presets';
import {
  CabinetModule,
  CustomConnectorDef,
  MachiningOp,
  NestingResult,
  Panel,
  ProjectDeclaration,
} from '../types/cabinet';

export interface BoardMaterialSummary {
  materialId: string;
  materialKey: string;
  materialLabel: string;
  thickness: number;
  panelCount: number;
  netAreaM2: number;
  sheetCount: number;
  wastePct: number;
  unitPriceVnd: number;
  subtotalVnd: number;
}

export interface EdgeBandSummary {
  thickness: number;
  netMeters: number;
  orderMeters: number;
  unitPriceVnd: number;
  subtotalVnd: number;
}

export interface HardwareItemSummary {
  code: string;
  name: string;
  brand: string;
  spec: string;
  unit: string;
  quantity: number;
  unitPriceVnd: number;
  subtotalVnd: number;
}

export interface SystemBOM {
  boards: BoardMaterialSummary[];
  edgeBands: EdgeBandSummary[];
  hardware: HardwareItemSummary[];
  totalPanels: number;
  totalNetAreaM2: number;
  totalEdgeMeters: number;
  totalSheets: number;
  totalCostVnd: number;
}

export function formatVnd(amount: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(amount)) + ' đ';
}

export function computeSystemBOM(
  modules: CabinetModule[],
  panels: Panel[],
  ops: MachiningOp[],
  nestingResult: NestingResult | null,
  project: ProjectDeclaration = DEFAULT_PROJECT_DECLARATION,
  customConnectors: CustomConnectorDef[] = [],
): SystemBOM {
  const matPriceById = new Map(project.materials.map((m) => [m.id, m.unitPriceVnd]));
  const hwByCode = new Map(project.hardware.map((h) => [h.code, h]));

  const lookupHw = (code: string, fallbackName: string, fallbackBrand: string, fallbackPrice: number) => {
    const item = hwByCode.get(code);
    return {
      name: item?.name ?? fallbackName,
      brand: item?.brand ?? fallbackBrand,
      price: item?.unitPriceVnd ?? fallbackPrice,
    };
  };

  // 1. Board materials grouped by materialKey
  const boardMap = new Map<
    string,
    {
      materialId: string;
      materialKey: string;
      materialLabel: string;
      thickness: number;
      panelCount: number;
      netAreaMm2: number;
    }
  >();

  for (const p of panels) {
    const area = p.cutLength * p.cutWidth;
    const existing = boardMap.get(p.materialKey);
    if (existing) {
      existing.panelCount++;
      existing.netAreaMm2 += area;
    } else {
      boardMap.set(p.materialKey, {
        materialId: p.materialId,
        materialKey: p.materialKey,
        materialLabel: p.materialLabel,
        thickness: p.thickness,
        panelCount: 1,
        netAreaMm2: area,
      });
    }
  }

  const sheetsByMat = new Map<string, {count: number; totalUsableMm2: number}>();
  if (nestingResult) {
    for (const s of nestingResult.sheets) {
      if (s.isStockOffcut) continue;
      const cur = sheetsByMat.get(s.materialKey);
      if (cur) {
        cur.count++;
        cur.totalUsableMm2 += s.totalUsableAreaMm2;
      } else {
        sheetsByMat.set(s.materialKey, {
          count: 1,
          totalUsableMm2: s.totalUsableAreaMm2,
        });
      }
    }
  }

  const boards: BoardMaterialSummary[] = [...boardMap.values()].map((b) => {
    const sheetStat = sheetsByMat.get(b.materialKey);
    const sheetCount =
      sheetStat?.count ??
      Math.max(1, Math.ceil(b.netAreaMm2 / (2420 * 1200 * 0.72)));
    const totalSheetArea =
      sheetStat?.totalUsableMm2 ?? sheetCount * 2420 * 1200;
    const wastePct = Math.max(
      0,
      Math.round((1 - b.netAreaMm2 / Math.max(1, totalSheetArea)) * 1000) / 10,
    );
    const unitPriceVnd = matPriceById.get(b.materialId) ?? 550000;
    return {
      materialId: b.materialId,
      materialKey: b.materialKey,
      materialLabel: b.materialLabel,
      thickness: b.thickness,
      panelCount: b.panelCount,
      netAreaM2: Math.round((b.netAreaMm2 / 1_000_000) * 100) / 100,
      sheetCount,
      wastePct,
      unitPriceVnd,
      subtotalVnd: sheetCount * unitPriceVnd,
    };
  });

  // 2. Edge banding
  const edgeMap = new Map<number, number>();
  for (const p of panels) {
    const eb = p.edgeBanding;
    if (eb.top > 0) edgeMap.set(eb.top, (edgeMap.get(eb.top) ?? 0) + p.finishedWidth);
    if (eb.bottom > 0) edgeMap.set(eb.bottom, (edgeMap.get(eb.bottom) ?? 0) + p.finishedWidth);
    if (eb.left > 0) edgeMap.set(eb.left, (edgeMap.get(eb.left) ?? 0) + p.finishedLength);
    if (eb.right > 0) edgeMap.set(eb.right, (edgeMap.get(eb.right) ?? 0) + p.finishedLength);
  }

  const edge1Price = hwByCode.get('CHI-1.0')?.unitPriceVnd ?? 4500;
  const edge2Price = hwByCode.get('CHI-2.0')?.unitPriceVnd ?? 7500;

  const edgeBands: EdgeBandSummary[] = [...edgeMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([thickness, mm]) => {
      const netMeters = Math.round((mm / 1000) * 10) / 10;
      const orderMeters = Math.ceil(netMeters * 1.1);
      const unitPriceVnd = thickness >= 1.8 ? edge2Price : edge1Price;
      return {
        thickness,
        netMeters,
        orderMeters,
        unitPriceVnd,
        subtotalVnd: orderMeters * unitPriceVnd,
      };
    });

  // 3. Hardware
  const hardware: HardwareItemSummary[] = [];
  const pushHw = (
    code: string,
    fallbackName: string,
    fallbackBrand: string,
    spec: string,
    unit: string,
    quantity: number,
    fallbackPrice: number,
  ) => {
    if (quantity <= 0) return;
    const resolved = lookupHw(code, fallbackName, fallbackBrand, fallbackPrice);
    hardware.push({
      code,
      name: resolved.name,
      brand: resolved.brand,
      spec,
      unit,
      quantity,
      unitPriceVnd: resolved.price,
      subtotalVnd: quantity * resolved.price,
    });
  };

  let camCount = 0;
  let rafixCount = 0;
  let cabineoHoles = 0;
  let confirmatCount = 0;
  let dowelCount = 0;
  let shelfPinShelves = 0;

  for (const op of ops) {
    if (op.kind === 'cam_housing') camCount++;
    else if (op.kind === 'rafix_housing') rafixCount++;
    else if (op.kind === 'cabineo_slot') cabineoHoles++;
    else if (op.kind === 'confirmat_hole') confirmatCount++;
    else if (op.kind === 'dowel') dowelCount++;
  }

  const panelsWithPins = new Set(
    ops.filter((o) => o.kind === 'shelf_pin').map((o) => o.moduleId),
  );
  if (panelsWithPins.size > 0) {
    shelfPinShelves = panels.filter(
      (p) =>
        p.role === 'shelf' &&
        p.localId !== 'divider_drawer_zone' &&
        panelsWithPins.has(p.moduleId),
    ).length;
  }

  pushHw('LK-CAM15', 'Bộ Cam Minifix Ø15 + Ty', 'Häfele', 'Ốc cam Ø15×13.5 + Ty 34', 'bộ', camCount, 2200);
  pushHw('LK-RAFIX20', 'Bộ Cam Rafix Ø20', 'Häfele', 'Chén Ø20×14.2', 'bộ', rafixCount, 4500);
  pushHw('LK-CAB15', 'Khớp Cabineo 3 lỗ', 'Lamello', '3 lỗ Ø15 mặt phẳng', 'cái', Math.round(cabineoHoles / 3), 9500);
  pushHw('LK-CONF7', 'Vít Confirmat Ø7×50', 'Ivan', 'Khoan xuyên Ø7 + bịt đầu', 'con', confirmatCount, 1200);
  pushHw('LK-CHOT8', 'Chốt gỗ định vị Ø8×35', 'Xưởng gỗ', 'Gỗ sồi Ø8mm', 'cái', dowelCount, 500);
  pushHw('LK-PIN5', 'Chốt đỡ đợt di động Ø5', 'Häfele', '4 chốt/đợt · hệ 32mm', 'cái', shelfPinShelves * 4, 1500);

  // User-defined custom joinery connectors
  if (customConnectors.length > 0) {
    const customCounts = new Map<string, number>();
    for (const op of ops) {
      if (op.kind === 'custom_connector' && op.customConnectorId) {
        customCounts.set(
          op.customConnectorId,
          (customCounts.get(op.customConnectorId) ?? 0) + 1,
        );
      }
    }
    for (const def of customConnectors) {
      const rawHoles = customCounts.get(def.id) ?? 0;
      if (rawHoles <= 0) continue;
      const holesPerSet =
        (def.faceBoreEnabled ? Math.max(1, def.faceBoreCount) : 0) +
        (def.sideBoreEnabled ? 1 : 0);
      const qty = Math.max(1, Math.round(rawHoles / Math.max(1, holesPerSet)));
      hardware.push({
        code: def.code || 'LK-TC',
        name: def.label,
        brand: 'Liên kết tùy chọn',
        spec: `${def.faceBoreEnabled ? `Mặt Ø${def.faceBoreDia}×${def.faceBoreDepth}` : ''}${def.faceBoreEnabled && def.sideBoreEnabled ? ' + ' : ''}${def.sideBoreEnabled ? `Hồi Ø${def.sideBoreDia}` : ''}`,
        unit: 'bộ',
        quantity: qty,
        unitPriceVnd: def.unitPriceVnd || 3500,
        subtotalVnd: qty * (def.unitPriceVnd || 3500),
      });
    }
  }

  const findEnabledHw = (preferredCodes: string[]) => {
    for (const c of preferredCodes) {
      const exact = hwByCode.get(c);
      if (exact && exact.enabled) return exact;
    }
    for (const c of preferredCodes) {
      const derived = project.hardware.find(
        (h) => h.enabled && h.derivedFromCode === c,
      );
      if (derived) return derived;
    }
    for (const c of preferredCodes) {
      const anyMatch = hwByCode.get(c);
      if (anyMatch) return anyMatch;
    }
    return undefined;
  };

  const hingeByType: Record<string, number> = {
    full_overlay: 0,
    half_overlay: 0,
    inset: 0,
  };
  const modById = new Map(modules.map((m) => [m.id, m]));
  for (const op of ops) {
    if (op.kind === 'hinge_cup') {
      const m = modById.get(op.moduleId);
      const ov = m?.config.doorOverlay ?? 'full_overlay';
      hingeByType[ov] = (hingeByType[ov] ?? 0) + 1;
    }
  }

  const pushResolvedHw = (
    preferredCodes: string[],
    fallbackCode: string,
    fallbackName: string,
    fallbackBrand: string,
    fallbackSpec: string,
    unit: string,
    quantity: number,
    fallbackPrice: number,
  ) => {
    if (quantity <= 0) return;
    const matched = findEnabledHw(preferredCodes);
    const code = matched?.code ?? fallbackCode;
    const name = matched?.name ?? fallbackName;
    const brand = matched?.brand ?? fallbackBrand;
    const spec = matched?.spec ?? fallbackSpec;
    const price = matched?.unitPriceVnd ?? fallbackPrice;
    hardware.push({
      code,
      name,
      brand,
      spec,
      unit: matched?.unit ?? unit,
      quantity,
      unitPriceVnd: price,
      subtotalVnd: quantity * price,
    });
  };

  pushResolvedHw(
    ['71B3550', 'BL-THANG'],
    '71B3550',
    'CLIP top BLUMOTION 110° Thẳng (Phủ ngoài)',
    'Blum',
    'Phủ ngoài · Chén Ø35×13mm',
    'cái',
    hingeByType.full_overlay,
    95000,
  );
  pushResolvedHw(
    ['71B3650', 'BL-CONGVUA'],
    '71B3650',
    'CLIP top BLUMOTION 110° Cong vừa (Nửa phủ)',
    'Blum',
    'Nửa phủ · Chén Ø35×13mm',
    'cái',
    hingeByType.half_overlay,
    102000,
  );
  pushResolvedHw(
    ['71B3750', 'BL-CONGNHIEU'],
    '71B3750',
    'CLIP top BLUMOTION 110° Cong nhiều (Lọt lòng)',
    'Blum',
    'Lọt lòng · Chén Ø35×13mm',
    'cái',
    hingeByType.inset,
    108000,
  );

  // Đế bản lề chữ thập Blum 173L6100 đi kèm tổng số bản lề
  const totalHinges =
    hingeByType.full_overlay + hingeByType.half_overlay + hingeByType.inset;
  const blumPlate = findEnabledHw(['173L6100']);
  if (totalHinges > 0 && blumPlate) {
    hardware.push({
      code: blumPlate.code,
      name: blumPlate.name,
      brand: blumPlate.brand,
      spec: blumPlate.spec,
      unit: blumPlate.unit,
      quantity: totalHinges,
      unitPriceVnd: blumPlate.unitPriceVnd,
      subtotalVnd: totalHinges * blumPlate.unitPriceVnd,
    });
  }

  const activeBoxSystem = project.hardware.find(
    (h) => h.enabled && h.category === 'box_system',
  );
  const activeUndermountSlide = findEnabledHw([
    '760H-MOVENTO',
    '560H-TANDEM',
    'RAY-AM',
  ]);
  const activeSideSlide = findEnabledHw(['RAY-BI']);

  const slideMap = new Map<
    string,
    {code: string; name: string; brand: string; spec: string; qty: number; price: number}
  >();
  const drawerSideLefts = panels.filter(
    (p) => p.role === 'drawer_side' && p.localId.endsWith('_side_l'),
  );
  for (const ds of drawerSideLefts) {
    const m = modById.get(ds.moduleId);
    const type = m?.config.slideType ?? 'side_mount';
    const len = Math.round(ds.finishedLength);
    const key = `${type}_${len}`;
    const existing = slideMap.get(key);
    if (existing) {
      existing.qty++;
    } else if (type === 'undermount') {
      const ref = activeBoxSystem ?? activeUndermountSlide;
      const baseCode = ref?.code ?? '560H-TANDEM';
      const baseName = ref?.name ?? 'TANDEM 560H — Ray âm toàn phần giảm chấn';
      const baseBrand = ref?.brand ?? 'Blum';
      const baseSpec = ref?.spec ?? 'SKW = LW−42mm · SKL = NL−10mm';
      const basePrice = ref?.unitPriceVnd ?? 540000;
      slideMap.set(key, {
        code: `${baseCode}-${len}`,
        name: `${baseName} (NL ${len}mm)`,
        brand: baseBrand,
        spec: baseSpec,
        qty: 1,
        price: basePrice,
      });
    } else {
      const ref = activeSideSlide;
      const baseCode = ref?.code ?? 'RAY-BI';
      const baseName = ref?.name ?? 'Ray bi 3 tầng giảm chấn';
      const baseBrand = ref?.brand ?? 'Ivan / Garis';
      const baseSpec = ref?.spec ?? 'Bắt hông · Bản 45mm · Trừ 26mm';
      const basePrice = ref?.unitPriceVnd ?? 135000;
      slideMap.set(key, {
        code: `${baseCode}-${len}`,
        name: `${baseName} ${len}mm`,
        brand: baseBrand,
        spec: baseSpec,
        qty: 1,
        price: basePrice,
      });
    }
  }
  for (const [, val] of slideMap.entries()) {
    hardware.push({
      code: val.code,
      name: val.name,
      brand: val.brand,
      spec: val.spec,
      unit: 'bộ',
      quantity: val.qty,
      unitPriceVnd: val.price,
      subtotalVnd: val.qty * val.price,
    });
  }

  const operableFronts = panels.filter(
    (p) =>
      p.role === 'door_left' ||
      p.role === 'door_right' ||
      p.role === 'door_flip_up' ||
      p.role === 'drawer_front',
  );
  const handleCount = operableFronts.filter(
    (p) => (p.handleStyle ?? 'bar') === 'bar',
  ).length;
  pushHw('PK-TAYNAM', 'Tay nắm hợp kim nhôm', 'Garis', 'Tâm vít 128mm', 'cái', handleCount, 45000);

  // Blum TIP-ON 956.1004 for push_open fronts
  const pushOpenCount = operableFronts.filter(
    (p) => p.handleStyle === 'push_open',
  ).length;
  if (pushOpenCount > 0) {
    pushResolvedHw(
      ['956.1004'],
      '956.1004',
      'TIP-ON Blum — Bộ nhấn mở không tay nắm',
      'Blum',
      'Hành trình 17mm · Khoan Ø10×50mm',
      'bộ',
      pushOpenCount,
      115000,
    );
  }

  // Gola aluminum rails (meters)
  let golaMm = 0;
  let rodMm = 0;
  for (const m of modules) {
    const isWall =
      m.config.preset === 'wall_kitchen' || m.config.preset === 'wall_flip_up';
    if (m.config.handleStyle === 'gola' && !isWall && m.config.height <= 1200) {
      golaMm += m.config.width;
    }
    const cols = m.config.columns ?? [];
    const totalRatio = cols.reduce((s, c) => s + Math.max(0.25, c.widthRatio || 1), 0) || 1;
    const innerW = Math.max(100, m.config.width - 2 * m.config.boardThickness);
    for (const c of cols) {
      if (c.hasHangingRod) {
        rodMm += (innerW * Math.max(0.25, c.widthRatio || 1)) / totalRatio;
      }
    }
  }
  if (golaMm > 0) {
    const golaM = Math.round((golaMm / 1000) * 10) / 10;
    pushHw('PK-GOLA', 'Thanh nhôm khe Gola chữ L/C', 'Häfele / An Cường', 'Nhôm Anode mờ', 'm', golaM, 115000);
  }
  if (rodMm > 0) {
    const rodM = Math.round((rodMm / 1000) * 10) / 10;
    pushHw('PK-THANHTREO', 'Thanh treo quần áo Oval Inox 304', 'Garis', 'Kèm bát đỡ 2 đầu', 'm', rodM, 95000);
  }

  // Tay nâng tủ treo AVENTOS top (Blum) cho cánh lật mở lên
  const flipUpPanels = panels.filter((p) => p.role === 'door_flip_up');
  if (flipUpPanels.length > 0) {
    const tallFlipCount = flipUpPanels.filter((p) => p.finishedWidth >= 560).length;
    const compactFlipCount = flipUpPanels.length - tallFlipCount;
    if (tallFlipCount > 0) {
      pushResolvedHw(
        ['22K2500', '22K2700', 'PK-PISTON'],
        '22K2500',
        'AVENTOS HF top — Tay nâng 2 cánh gập đôi',
        'Blum',
        'KH 480–1200mm · Tích hợp BLUMOTION',
        'bộ',
        tallFlipCount,
        2850000,
      );
    }
    if (compactFlipCount > 0) {
      pushResolvedHw(
        ['22K2700', '20K1101', 'PK-PISTON'],
        '22K2700',
        'AVENTOS HK top — Tay nâng 1 cánh lật vuông góc',
        'Blum',
        'KH 205–600mm · Tích hợp BLUMOTION',
        'bộ',
        compactFlipCount,
        1950000,
      );
    }
  }

  const floorPlinthModules = modules.filter(
    (m) =>
      m.elevationY === 0 &&
      m.config.plinthHeight > 0 &&
      (m.config.baseStyle ?? 'plinth') !== 'none',
  );
  if (floorPlinthModules.length > 0) {
    const legCount = floorPlinthModules.reduce(
      (sum, m) => sum + (m.config.width > 950 ? 6 : 4),
      0,
    );
    pushHw(
      'PK-CHAN',
      'Chân tăng chỉnh nhựa ABS',
      'Ivan',
      `Cao ${floorPlinthModules[0].config.plinthHeight}mm + ngàm len`,
      'cái',
      legCount,
      8000,
    );
  }

  const totalNetAreaM2 =
    Math.round(boards.reduce((s, b) => s + b.netAreaM2, 0) * 100) / 100;
  const totalEdgeMeters =
    Math.round(edgeBands.reduce((s, e) => s + e.orderMeters, 0) * 10) / 10;
  const totalSheets = boards.reduce((s, b) => s + b.sheetCount, 0);
  const totalCostVnd =
    boards.reduce((s, b) => s + b.subtotalVnd, 0) +
    edgeBands.reduce((s, e) => s + e.subtotalVnd, 0) +
    hardware.reduce((s, h) => s + h.subtotalVnd, 0);

  return {
    boards,
    edgeBands,
    hardware,
    totalPanels: panels.length,
    totalNetAreaM2,
    totalEdgeMeters,
    totalSheets,
    totalCostVnd,
  };
}

export function generateBOMCSV(
  bom: SystemBOM,
  project: ProjectDeclaration = DEFAULT_PROJECT_DECLARATION,
): string {
  const lines: string[] = [
    `DU AN,"${project.projectName}",KHACH HANG,"${project.customerName}",MA DON,${project.orderCode}`,
    'NHOM,MA VAT TU,TEN VAT TU / QUY CACH,DON VI,SO LUONG,DON GIA (VND),THANH TIEN (VND),GHI CHU',
  ];

  for (const b of bom.boards) {
    lines.push(
      `VAN CONG NGHIEP,${b.materialKey},"${b.materialLabel}",Tam 1220x2440,${b.sheetCount},${b.unitPriceVnd},${b.subtotalVnd},"DT rong ${b.netAreaM2} m2 - Hao hut ${b.wastePct}%"`,
    );
  }
  for (const e of bom.edgeBands) {
    lines.push(
      `CHI DAN CANH,CHI-${e.thickness}MM,"Chi PVC/Acrylic day ${e.thickness}mm",Met dai,${e.orderMeters},${e.unitPriceVnd},${e.subtotalVnd},"Thuc te ${e.netMeters}m (+10% hao hut)"`,
    );
  }
  for (const h of bom.hardware) {
    lines.push(
      `PHU KIEN,${h.code},"${h.name} (${h.brand})",${h.unit},${h.quantity},${h.unitPriceVnd},${h.subtotalVnd},"${h.spec}"`,
    );
  }
  lines.push(`TONG CONG,,,,,,${bom.totalCostVnd},`);

  return '\uFEFF' + lines.join('\n');
}

export function generateLabelsCSV(
  panels: Panel[],
  prefix: string,
  sheetIndexByPanelId: Map<string, number>,
): string {
  const header = [
    'Ma Tem',
    'Module',
    'Ten Chi Tiet',
    'Vat Lieu',
    'Day',
    'Thanh Pham (mm)',
    'Phoi Cat (mm)',
    'Dan Canh (T/D/Tr/Ph)',
    'Van Go',
    'So Tam Van',
  ].join(',');

  const rows = panels.map((p) => {
    const eb = p.edgeBanding;
    const ebStr = `T:${eb.top} D:${eb.bottom} Tr:${eb.left} Ph:${eb.right}`;
    const sheetNo = sheetIndexByPanelId.get(p.id) ?? 1;
    return [
      `${prefix}${p.code}`,
      `"${p.moduleCode} - ${p.moduleLabel}"`,
      `"${p.name}"`,
      `"${p.materialLabel}"`,
      p.thickness,
      `${p.finishedLength}x${p.finishedWidth}`,
      `${p.cutLength}x${p.cutWidth}`,
      `"${ebStr}"`,
      p.hasGrain ? 'Doc' : 'Tu do',
      `Sheet #${sheetNo}`,
    ].join(',');
  });

  return '\uFEFF' + [header, ...rows].join('\n');
}
