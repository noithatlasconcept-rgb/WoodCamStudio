import {
  DrawerBoxConfig,
  DrawerSlideType,
  JoineryRules,
  ProjectHardwareItem,
} from '../types/cabinet';

/**
 * Danh mục hệ phụ kiện tiêu chuẩn tham chiếu từ Blum Việt Nam (https://www.blum.com/vn/vi/)
 * Bao gồm đầy đủ 5 nhóm cốt lõi:
 *  1. Hệ thống bản lề: CLIP top BLUMOTION (110° thẳng/cong vừa/cong nhiều, 155° mở rộng Zero-Protrusion) + đế 173L6100
 *  2. Hệ thống tay nâng: AVENTOS HF top, HK top, HK-XS, HS top, HL top
 *  3. Hệ thống ray hộp kim loại: LEGRABOX, MERIVOBOX, TANDEMBOX antaro
 *  4. Hệ thống ray trượt âm cho ngăn kéo gỗ: MOVENTO 760H, TANDEM 560H
 *  5. Công nghệ chuyển động & phụ kiện chia ngăn: TIP-ON, TIP-ON BLUMOTION, SERVO-DRIVE, AMBIA-LINE
 */
export const BLUM_VN_REFERENCE_URL = 'https://www.blum.com/vn/vi/';

export const BLUM_VN_STANDARD_HARDWARE: ProjectHardwareItem[] = [
  // ---------------------------------------------------------------------------
  // 1. HỆ THỐNG BẢN LỀ — CLIP top BLUMOTION
  // ---------------------------------------------------------------------------
  {
    id: 'blum_71b3550',
    code: '71B3550',
    category: 'hinge',
    name: 'CLIP top BLUMOTION 110° Thẳng (Phủ ngoài)',
    brand: 'Blum',
    series: 'CLIP top BLUMOTION',
    finish: 'Niken / Onyx Black',
    spec: 'Chén Ø35×13mm · TB 3–7mm · Tâm vít 45mm · Tích hợp giảm chấn',
    unit: 'cái',
    diameterMm: 35,
    depthMm: 13,
    drillCupDiaMm: 35,
    drillCupDepthMm: 13,
    edgeOffsetMm: 4.5,
    screwSpacingMm: 45,
    openingAngleDeg: 110,
    unitPriceVnd: 95000,
    enabled: true,
    sourceStandard: 'blum_vn',
    isBaseReference: true,
    referenceUrl: 'https://www.blum.com/vn/vi/products/hingesystems/clip-top-blumotion/overview/',
  },
  {
    id: 'blum_71b3650',
    code: '71B3650',
    category: 'hinge',
    name: 'CLIP top BLUMOTION 110° Cong vừa (Nửa phủ)',
    brand: 'Blum',
    series: 'CLIP top BLUMOTION',
    finish: 'Niken / Onyx Black',
    spec: 'Chén Ø35×13mm · Crank 9.5mm · TB 3–7mm · Tích hợp giảm chấn',
    unit: 'cái',
    diameterMm: 35,
    depthMm: 13,
    drillCupDiaMm: 35,
    drillCupDepthMm: 13,
    edgeOffsetMm: 4.5,
    screwSpacingMm: 45,
    openingAngleDeg: 110,
    unitPriceVnd: 102000,
    enabled: true,
    sourceStandard: 'blum_vn',
    isBaseReference: true,
    referenceUrl: 'https://www.blum.com/vn/vi/products/hingesystems/clip-top-blumotion/overview/',
  },
  {
    id: 'blum_71b3750',
    code: '71B3750',
    category: 'hinge',
    name: 'CLIP top BLUMOTION 110° Cong nhiều (Lọt lòng)',
    brand: 'Blum',
    series: 'CLIP top BLUMOTION',
    finish: 'Niken / Onyx Black',
    spec: 'Chén Ø35×13mm · Crank 18mm · TB 3–7mm · Tích hợp giảm chấn',
    unit: 'cái',
    diameterMm: 35,
    depthMm: 13,
    drillCupDiaMm: 35,
    drillCupDepthMm: 13,
    edgeOffsetMm: 4.5,
    screwSpacingMm: 45,
    openingAngleDeg: 110,
    unitPriceVnd: 108000,
    enabled: true,
    sourceStandard: 'blum_vn',
    isBaseReference: true,
    referenceUrl: 'https://www.blum.com/vn/vi/products/hingesystems/clip-top-blumotion/overview/',
  },
  {
    id: 'blum_71b7550',
    code: '71B7550',
    category: 'hinge',
    name: 'CLIP top BLUMOTION 155° Mở rộng (Zero-Protrusion)',
    brand: 'Blum',
    series: 'CLIP top BLUMOTION 155°',
    finish: 'Niken / Onyx Black',
    spec: 'Góc mở 155° · Chén Ø35×13mm · Không vướng ngăn kéo âm bên trong cánh',
    unit: 'cái',
    diameterMm: 35,
    depthMm: 13,
    drillCupDiaMm: 35,
    drillCupDepthMm: 13,
    edgeOffsetMm: 4.5,
    screwSpacingMm: 45,
    openingAngleDeg: 155,
    zeroProtrusion: true,
    unitPriceVnd: 245000,
    enabled: true,
    sourceStandard: 'blum_vn',
    isBaseReference: true,
    referenceUrl: 'https://www.blum.com/vn/vi/products/hingesystems/clip-top-blumotion/overview/',
  },
  {
    id: 'blum_173l6100',
    code: '173L6100',
    category: 'hinge',
    name: 'Đế bản lề chữ thập CLIP 0mm (bắt vít Euro)',
    brand: 'Blum',
    series: 'CLIP Mounting Plate',
    finish: 'Niken',
    spec: 'Khoảng lùi mép 37mm · Bước lỗ hệ 32mm · Khoan Ø5×11.5mm',
    unit: 'cái',
    diameterMm: 5,
    depthMm: 11.5,
    edgeOffsetMm: 37,
    screwSpacingMm: 32,
    unitPriceVnd: 22000,
    enabled: true,
    sourceStandard: 'blum_vn',
    isBaseReference: true,
    referenceUrl: 'https://www.blum.com/vn/vi/products/hingesystems/clip-top-blumotion/overview/',
  },

  // ---------------------------------------------------------------------------
  // 2. HỆ THỐNG TAY NÂNG TỦ TREO — AVENTOS top
  // ---------------------------------------------------------------------------
  {
    id: 'blum_aventos_hf_top',
    code: '22K2500',
    category: 'lift',
    name: 'AVENTOS HF top — Tay nâng 2 cánh gập đôi',
    brand: 'Blum',
    series: 'AVENTOS HF top',
    finish: 'Xám Silk / Đen Nhật thực',
    spec: 'KH 480–1200mm · KB ≤ 1800mm · Tích hợp BLUMOTION & giới hạn góc mở',
    unit: 'bộ',
    minCabinetHeightMm: 480,
    maxCabinetHeightMm: 1200,
    maxCabinetWidthMm: 1800,
    unitPriceVnd: 2850000,
    enabled: true,
    sourceStandard: 'blum_vn',
    isBaseReference: true,
    referenceUrl: 'https://www.blum.com/vn/vi/products/liftsystems/aventos-hf-top/overview/',
  },
  {
    id: 'blum_aventos_hk_top',
    code: '22K2700',
    category: 'lift',
    name: 'AVENTOS HK top — Tay nâng 1 cánh lật vuông góc',
    brand: 'Blum',
    series: 'AVENTOS HK top',
    finish: 'Xám Silk / Đen Nhật thực',
    spec: 'KH 205–600mm · KB ≤ 1800mm · Gọn nhẹ, chỉnh lực phía trước',
    unit: 'bộ',
    minCabinetHeightMm: 205,
    maxCabinetHeightMm: 600,
    maxCabinetWidthMm: 1800,
    unitPriceVnd: 1950000,
    enabled: true,
    sourceStandard: 'blum_vn',
    isBaseReference: true,
    referenceUrl: 'https://www.blum.com/vn/vi/products/liftsystems/aventos-hk-top/overview/',
  },
  {
    id: 'blum_aventos_hk_xs',
    code: '20K1101',
    category: 'lift',
    name: 'AVENTOS HK-XS — Tay nâng nhỏ gọn (tủ trên tủ lạnh / tầng 2)',
    brand: 'Blum',
    series: 'AVENTOS HK-XS',
    finish: 'Niken',
    spec: 'KH 240–600mm · Sâu lọt lòng ≥ 125mm · Dùng kèm CLIP top BLUMOTION',
    unit: 'bộ',
    minCabinetHeightMm: 240,
    maxCabinetHeightMm: 600,
    maxCabinetWidthMm: 1200,
    unitPriceVnd: 680000,
    enabled: true,
    sourceStandard: 'blum_vn',
    isBaseReference: true,
    referenceUrl: 'https://www.blum.com/vn/vi/products/liftsystems/aventos-hk-xs/overview/',
  },
  {
    id: 'blum_aventos_hs_top',
    code: '22S2500',
    category: 'lift',
    name: 'AVENTOS HS top — Tay nâng 1 cánh lớn đẩy vượt nóc',
    brand: 'Blum',
    series: 'AVENTOS HS top',
    finish: 'Xám Silk / Đen Nhật thực',
    spec: 'KH 350–800mm · KB ≤ 1800mm · Phù hợp phào chỉ trang trí nóc',
    unit: 'bộ',
    minCabinetHeightMm: 350,
    maxCabinetHeightMm: 800,
    maxCabinetWidthMm: 1800,
    unitPriceVnd: 2650000,
    enabled: false,
    sourceStandard: 'blum_vn',
    isBaseReference: true,
    referenceUrl: 'https://www.blum.com/vn/vi/products/liftsystems/aventos-hs-top/overview/',
  },
  {
    id: 'blum_aventos_hl_top',
    code: '22L2500',
    category: 'lift',
    name: 'AVENTOS HL top — Tay nâng đẩy thẳng đứng song song',
    brand: 'Blum',
    series: 'AVENTOS HL top',
    finish: 'Xám Silk / Đen Nhật thực',
    spec: 'KH 300–580mm · KB ≤ 1800mm · Lý tưởng che hộc thiết bị / tủ trung',
    unit: 'bộ',
    minCabinetHeightMm: 300,
    maxCabinetHeightMm: 580,
    maxCabinetWidthMm: 1800,
    unitPriceVnd: 2790000,
    enabled: false,
    sourceStandard: 'blum_vn',
    isBaseReference: true,
    referenceUrl: 'https://www.blum.com/vn/vi/products/liftsystems/aventos-hl-top/overview/',
  },

  // ---------------------------------------------------------------------------
  // 3. HỆ THỐNG RAY HỘP KIM LOẠI — LEGRABOX / MERIVOBOX / TANDEMBOX antaro
  // ---------------------------------------------------------------------------
  {
    id: 'blum_legrabox_m',
    code: 'LEGRABOX-M',
    category: 'box_system',
    name: 'LEGRABOX M (Cao 90.5mm) — Ray hộp thành thép siêu mỏng 12.8mm',
    brand: 'Blum',
    series: 'LEGRABOX',
    finish: 'Xám Orion / Đen Carbon / Trắng Silk',
    spec: 'Thành 12.8mm · Tải 40/70kg · Đáy LW−38mm · Dài NL−10mm · BLUMOTION S',
    unit: 'bộ',
    loadCapacityKg: 40,
    nominalLengthsMm: [270, 300, 350, 400, 450, 500, 550, 600, 650],
    sideClearancePerSideMm: 6.2,
    widthDeductionMm: 38,
    lengthDeductionMm: 10,
    maxSideThicknessMm: 12.8,
    unitPriceVnd: 1850000,
    enabled: false,
    sourceStandard: 'blum_vn',
    isBaseReference: true,
    referenceUrl: 'https://www.blum.com/vn/vi/products/boxsystems/legrabox/overview/',
  },
  {
    id: 'blum_merivobox_m',
    code: 'MERIVOBOX-M',
    category: 'box_system',
    name: 'MERIVOBOX M/E — Ray hộp đa nền tảng chỉnh 3 chiều',
    brand: 'Blum',
    series: 'MERIVOBOX',
    finish: 'Xám Indium / Trắng Silk / Xám Orion',
    spec: 'Cao M 91mm / E 192mm · Tải 40/70kg · Đáy LW−75mm · Hệ lỗ 32mm',
    unit: 'bộ',
    loadCapacityKg: 40,
    nominalLengthsMm: [270, 300, 350, 400, 450, 500, 550, 600],
    sideClearancePerSideMm: 12.5,
    widthDeductionMm: 75,
    lengthDeductionMm: 24,
    maxSideThicknessMm: 16,
    unitPriceVnd: 1450000,
    enabled: false,
    sourceStandard: 'blum_vn',
    isBaseReference: true,
    referenceUrl: 'https://www.blum.com/vn/vi/products/boxsystems/merivobox/overview/',
  },
  {
    id: 'blum_tandembox_antaro',
    code: '378M-ANTARO',
    category: 'box_system',
    name: 'TANDEMBOX antaro — Ray hộp thanh nâng vuông tối giản',
    brand: 'Blum',
    series: 'TANDEMBOX antaro',
    finish: 'Trắng Silk / Xám Terra',
    spec: 'Cao M 83.6mm / D 224mm · Tải 30/65kg · Đáy LW−75mm · Dài NL−24mm',
    unit: 'bộ',
    loadCapacityKg: 30,
    nominalLengthsMm: [270, 300, 350, 400, 450, 500, 550, 600, 650],
    sideClearancePerSideMm: 12.5,
    widthDeductionMm: 75,
    lengthDeductionMm: 24,
    maxSideThicknessMm: 16,
    unitPriceVnd: 1180000,
    enabled: false,
    sourceStandard: 'blum_vn',
    isBaseReference: true,
    referenceUrl: 'https://www.blum.com/vn/vi/products/boxsystems/tandembox/overview/',
  },

  // ---------------------------------------------------------------------------
  // 4. HỆ THỐNG RAY TRƯỢT ÂM NGĂN KÉO GỖ — MOVENTO & TANDEM
  // ---------------------------------------------------------------------------
  {
    id: 'blum_movento_760h',
    code: '760H-MOVENTO',
    category: 'slide',
    name: 'MOVENTO 760H — Ray âm toàn phần giảm chấn BLUMOTION S (40kg)',
    brand: 'Blum',
    series: 'MOVENTO',
    finish: 'Thép mạ kẽm',
    spec: 'Thành gỗ ≤16mm · SKW = LW−42mm · SKL = NL−10mm · Chỉnh 4 chiều · Khóa T51.7601',
    unit: 'bộ',
    loadCapacityKg: 40,
    nominalLengthsMm: [250, 300, 350, 400, 450, 500, 550, 600],
    sideClearancePerSideMm: 5,
    widthDeductionMm: 42,
    lengthDeductionMm: 10,
    maxSideThicknessMm: 16,
    unitPriceVnd: 790000,
    enabled: true,
    sourceStandard: 'blum_vn',
    isBaseReference: true,
    referenceUrl: 'https://www.blum.com/vn/vi/products/runnersystems/movento/overview/',
  },
  {
    id: 'blum_tandem_560h',
    code: '560H-TANDEM',
    category: 'slide',
    name: 'TANDEM 560H — Ray âm toàn phần giảm chấn BLUMOTION (30kg)',
    brand: 'Blum',
    series: 'TANDEM',
    finish: 'Thép mạ kẽm',
    spec: 'Thành gỗ 11–16mm · SKW = LW−42mm · SKL = NL−10mm · Lỗ móc sau Ø6×10mm',
    unit: 'bộ',
    loadCapacityKg: 30,
    nominalLengthsMm: [250, 300, 350, 400, 450, 500, 550],
    sideClearancePerSideMm: 5,
    widthDeductionMm: 42,
    lengthDeductionMm: 10,
    maxSideThicknessMm: 16,
    unitPriceVnd: 540000,
    enabled: true,
    sourceStandard: 'blum_vn',
    isBaseReference: true,
    referenceUrl: 'https://www.blum.com/vn/vi/products/runnersystems/tandem/overview/',
  },

  // ---------------------------------------------------------------------------
  // 5. CÔNG NGHỆ CHUYỂN ĐỘNG & CHIA NGĂN — TIP-ON / SERVO-DRIVE / AMBIA-LINE
  // ---------------------------------------------------------------------------
  {
    id: 'blum_tipon_door',
    code: '956.1004',
    category: 'accessory',
    name: 'TIP-ON Blum — Bộ nhấn mở cửa không tay nắm (Hành trình 17mm)',
    brand: 'Blum',
    series: 'TIP-ON',
    finish: 'Xám bạch kim / Đen Carbon',
    spec: 'Khoan Ø10×50mm (hoặc đế bắt vít) · Dùng cho cánh mở không tay nắm',
    unit: 'bộ',
    diameterMm: 10,
    depthMm: 50,
    unitPriceVnd: 115000,
    enabled: true,
    sourceStandard: 'blum_vn',
    isBaseReference: true,
    referenceUrl: 'https://www.blum.com/vn/vi/products/motion-technologies/tip-on/overview/',
  },
  {
    id: 'blum_tipon_blumotion',
    code: 'T60L7540',
    category: 'accessory',
    name: 'TIP-ON BLUMOTION — Nhấn mở + Giảm chấn cho ray LEGRABOX / MOVENTO',
    brand: 'Blum',
    series: 'TIP-ON BLUMOTION',
    finish: 'Xám Orion',
    spec: 'Cơ khí 100% · Khe mặt tối thiểu 2.5mm · Tải 0–70kg tùy cấp lò xo',
    unit: 'bộ',
    unitPriceVnd: 460000,
    enabled: false,
    sourceStandard: 'blum_vn',
    isBaseReference: true,
    referenceUrl: 'https://www.blum.com/vn/vi/products/motion-technologies/tip-on-blumotion/overview/',
  },
  {
    id: 'blum_servo_drive',
    code: 'Z10NA30',
    category: 'accessory',
    name: 'SERVO-DRIVE — Bộ trợ lực điện nhấn mở (Tủ kéo / AVENTOS)',
    brand: 'Blum',
    series: 'SERVO-DRIVE',
    finish: 'Xám R7037',
    spec: 'Nguồn 24V DC · Chạm nhẹ tự mở, đóng êm BLUMOTION · Kèm công tắc',
    unit: 'bộ',
    unitPriceVnd: 5400000,
    enabled: false,
    sourceStandard: 'blum_vn',
    isBaseReference: true,
    referenceUrl: 'https://www.blum.com/vn/vi/products/motion-technologies/servo-drive/overview/',
  },
  {
    id: 'blum_ambia_line',
    code: 'ZC7S-AMBIA',
    category: 'accessory',
    name: 'AMBIA-LINE — Bộ khung khay chia ngăn kéo dao thìa / đồ dùng',
    brand: 'Blum',
    series: 'AMBIA-LINE',
    finish: 'Xám Orion / Gỗ Sồi Nebraska',
    spec: 'Tối ưu cho LEGRABOX · Khung nam châm cố định linh hoạt',
    unit: 'bộ',
    unitPriceVnd: 1350000,
    enabled: false,
    sourceStandard: 'blum_vn',
    isBaseReference: true,
    referenceUrl: 'https://www.blum.com/vn/vi/products/innerdividingsystems/ambia-line/overview/',
  },
];

export interface BlumHardwarePreset {
  id: 'blum_flagship' | 'blum_balanced' | 'blum_handleless';
  label: string;
  shortDesc: string;
  enabledCodes: string[];
  disabledCodes: string[];
  recommendedSlideType: DrawerSlideType;
}

export const BLUM_HARDWARE_PRESETS: BlumHardwarePreset[] = [
  {
    id: 'blum_flagship',
    label: 'Blum Cao cấp (LEGRABOX + AVENTOS top)',
    shortDesc: 'CLIP top BLUMOTION 110°/155°, AVENTOS HF/HK top, ray hộp LEGRABOX & ray âm MOVENTO 760H',
    enabledCodes: [
      '71B3550',
      '71B3650',
      '71B3750',
      '71B7550',
      '173L6100',
      '22K2500',
      '22K2700',
      'LEGRABOX-M',
      '760H-MOVENTO',
      '956.1004',
      'ZC7S-AMBIA',
    ],
    disabledCodes: ['560H-TANDEM', 'MERIVOBOX-M', '378M-ANTARO', 'Z10NA30'],
    recommendedSlideType: 'undermount',
  },
  {
    id: 'blum_balanced',
    label: 'Blum Tiêu chuẩn xưởng (TANDEM 560H + HK-XS)',
    shortDesc: 'CLIP top BLUMOTION 110°, tay nâng AVENTOS HK top / HK-XS và ray âm gỗ TANDEM 560H',
    enabledCodes: [
      '71B3550',
      '71B3650',
      '71B3750',
      '173L6100',
      '22K2700',
      '20K1101',
      '560H-TANDEM',
      '956.1004',
    ],
    disabledCodes: [
      '760H-MOVENTO',
      'LEGRABOX-M',
      'MERIVOBOX-M',
      '378M-ANTARO',
      'T60L7540',
      'Z10NA30',
      'ZC7S-AMBIA',
    ],
    recommendedSlideType: 'undermount',
  },
  {
    id: 'blum_handleless',
    label: 'Blum Không tay nắm (TIP-ON BLUMOTION)',
    shortDesc: 'Đồng bộ nhấn mở TIP-ON 956.1004 + TIP-ON BLUMOTION + MOVENTO 760H + Bản lề 155°',
    enabledCodes: [
      '71B3550',
      '71B3650',
      '71B3750',
      '71B7550',
      '173L6100',
      '22K2500',
      '22K2700',
      '760H-MOVENTO',
      '956.1004',
      'T60L7540',
    ],
    disabledCodes: ['560H-TANDEM', '378M-ANTARO'],
    recommendedSlideType: 'undermount',
  },
];

/**
 * Nhân bản một mã phụ kiện tiêu chuẩn Blum thành mẫu tùy chỉnh xưởng (có thể chỉnh mã, tên, quy cách, giá).
 */
export function cloneHardwareFromBlum(
  source: ProjectHardwareItem,
  existingCount: number,
): ProjectHardwareItem {
  return {
    ...source,
    id: `hw_custom_blum_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    code: `${source.code}-TC${existingCount + 1}`,
    name: `${source.name} (Tùy chỉnh)`,
    sourceStandard: 'custom',
    isBaseReference: false,
    derivedFromCode: source.code,
    enabled: true,
  };
}

/**
 * Gộp bộ tiêu chuẩn Blum Việt Nam vào danh sách phụ kiện dự án hiện tại mà không làm mất
 * các phụ kiện liên kết CNC / chỉ dán cạnh / phụ kiện tùy chỉnh của xưởng.
 */
export function mergeBlumCatalogIntoHardware(
  current: ProjectHardwareItem[],
): ProjectHardwareItem[] {
  const byCode = new Map(current.map((h) => [h.code, h]));
  const result = [...current];
  for (const blumItem of BLUM_VN_STANDARD_HARDWARE) {
    if (!byCode.has(blumItem.code)) {
      result.push(structuredClone(blumItem));
    }
  }
  return result;
}

/**
 * Áp dụng preset cấu hình Blum (Cao cấp / Tiêu chuẩn / Không tay nắm) lên danh mục phụ kiện dự án.
 */
export function applyBlumPresetToHardware(
  current: ProjectHardwareItem[],
  presetId: BlumHardwarePreset['id'],
): ProjectHardwareItem[] {
  const preset = BLUM_HARDWARE_PRESETS.find((p) => p.id === presetId);
  if (!preset) return current;
  const merged = mergeBlumCatalogIntoHardware(current);
  const enableSet = new Set(preset.enabledCodes);
  const disableSet = new Set(preset.disabledCodes);
  return merged.map((h) => {
    if (enableSet.has(h.code)) return {...h, enabled: true};
    if (disableSet.has(h.code)) return {...h, enabled: false};
    return h;
  });
}

/**
 * Áp dụng thông số kỹ thuật chuẩn từ ray trượt / ray hộp Blum lên cấu hình hộp ngăn kéo.
 */
export function buildDrawerBoxPatchFromBlum(
  item: ProjectHardwareItem,
  currentConfig: DrawerBoxConfig,
): {patch: Partial<DrawerBoxConfig>; slideType: DrawerSlideType} {
  const isBoxSystem = item.category === 'box_system';
  const sideClear = item.sideClearancePerSideMm ?? 5;
  const wallThickness =
    item.maxSideThicknessMm && item.maxSideThicknessMm <= 16
      ? Math.round(item.maxSideThicknessMm)
      : currentConfig.wallThicknessMm;

  return {
    slideType: 'undermount',
    patch: {
      sideClearanceMm: sideClear,
      wallThicknessMm: isBoxSystem ? 12 : Math.min(16, wallThickness || 15),
      bottomInsetMm: isBoxSystem ? 0 : 12,
      bottomMountPreset: isBoxSystem ? 'inset' : 'groove',
    },
  };
}

/**
 * Áp dụng thông số khoan chuẩn từ bản lề Blum CLIP top BLUMOTION lên JoineryRules.
 */
export function applyBlumHingeSpecToJoinery(
  item: ProjectHardwareItem,
  rules: JoineryRules,
): JoineryRules {
  return {
    ...rules,
    hingeAutoAvoidShelves: true,
    hingeEndOffsetMm: item.zeroProtrusion ? 110 : 100,
    hingeShelfClearanceMm: item.zeroProtrusion ? 42 : 38,
  };
}
