export type CabinetPresetId =
  | 'base_kitchen'
  | 'drawer_chest'
  | 'sink_base'
  | 'corner_base'
  | 'wall_kitchen'
  | 'wall_flip_up'
  | 'appliance_tower'
  | 'pantry_tall'
  | 'wardrobe'
  | 'closet_3bay'
  | 'shoe_cabinet'
  | 'tv_console';

export type ModuleLibraryCategory = 'kitchen' | 'closet' | 'living';

export type DoorOverlayType = 'full_overlay' | 'half_overlay' | 'inset';

export type DoorSwingType =
  | 'left'
  | 'right'
  | 'double'
  | 'flip_up'
  | 'sliding_2'
  | 'sliding_3'
  | 'none';

export type DoorFaceStyle =
  | 'flat'
  | 'shaker'
  | 'glass_alu'
  | 'fluted'
  | 'louver'
  | 'bevel_45';

export type Bevel45EdgeMode =
  | 'auto'
  | 'top'
  | 'bottom'
  | 'vertical_open'
  | 'both_horizontal';

export interface PanelBevel45Info {
  edge: 'top' | 'bottom' | 'left' | 'right' | 'top_bottom';
  gapMm: number;
  angleDeg: number;
}

export type DrawerFrontMountStyle =
  | 'overlay'
  | 'half_overlay'
  | 'inset'
  | 'inner_hidden';

export type DrawerSplitMode = 'separate_boxes' | 'split_front_only';

export type HandleStyle = 'bar' | 'gola' | 'j_pull' | 'push_open';

export type HandlePosition =
  | 'auto'
  | 'top_edge'
  | 'middle'
  | 'bottom_edge'
  | 'top_center'
  | 'bottom_center'
  | 'center';

export type HandleOrientation = 'auto' | 'vertical' | 'horizontal';

export type DrawerBoxKind = 'standard' | 'internal_hinge_spacer';

export type DrawerSpacerSides = 'both' | 'left' | 'right';

export type DrawerBottomMountPreset =
  | 'groove'
  | 'rabbet'
  | 'overlay'
  | 'inset'
  | 'custom';

export interface DrawerBottomEdgeConfig {
  left: BackEdgeMode;
  right: BackEdgeMode;
  front: BackEdgeMode;
  back: BackEdgeMode;
}

export interface DrawerBoxConfig {
  boxKind: DrawerBoxKind;
  // Kích thước thành ngăn kéo & ray trượt
  sideHeightMode: 'auto' | 'fixed';
  sideHeightMm: number;
  wallThicknessMm: number; // 0 = theo dày ván thùng (T)
  boxDepthMm: number; // 0 = tự động theo sâu thùng
  sideClearanceMm: number; // 0 = tự động theo loại ray (13mm ray bi / 5mm ray âm)
  // Liên kết đáy ngăn kéo (giống hậu tủ)
  bottomMountPreset: DrawerBottomMountPreset;
  bottomEdges?: DrawerBottomEdgeConfig;
  bottomThicknessMm: number; // 0 = theo dày hậu (Tb)
  bottomInsetMm: number; // Khoảng lùi đáy từ mép dưới thành (mm)
  bottomGrooveDepthMm: number; // Sâu rãnh âm vào thành (mm)
  bottomRabbetDepthMm: number; // Sâu hèm vào thành (mm)
  // Bạ gia giảm chống vướng bản lề khi lắp ngăn kéo âm bên trong cánh mở
  spacerEnabled: boolean;
  spacerSides: DrawerSpacerSides;
  spacerThicknessMm: number; // Tổng độ dày bạ mỗi bên (mm, VD 36mm = 2 lớp 18mm)
  spacerSplitLayers: boolean; // Tách thành nhiều tấm dày = T để cắt CNC trên khổ ván chuẩn
  spacerFrontSetbackMm: number; // Lùi mặt ngăn kéo âm vào sau cánh ngoài (mm)
  spacerDepthMode?: 'box' | 'carcass'; // Chiều sâu thanh bạ: bằng chiều sâu hộp/ray hoặc suốt thùng
}

export interface DrawerBottomWallMeta {
  edgeMode: BackEdgeMode;
  bottomThicknessMm: number;
  bottomInsetMm: number;
  grooveDepthMm: number;
  rabbetDepthMm: number;
}

export type BaseSupportStyle = 'plinth' | 'legs' | 'none';

export type DrawerSlideType = 'side_mount' | 'undermount';

export type BoardMaterialId = string; // References ProjectMaterial.id

export type FrontFinishId = string; // 'same' or ProjectMaterial.id

export type SnapAdjacentMode = 'none' | 'left' | 'right' | 'both';

export type ActiveTab = 'modeling' | 'joinery' | 'nesting';

export interface CabinetColumnConfig {
  id: string;
  label: string;
  widthRatio: number; // Tỷ lệ chia khoang tương đối (VD: 1, 1.5, 2)
  topLoftHeight: number; // Tầng trên / Maletero (mm, 0 = không có)
  shelfCount: number; // Số đợt trong khoang
  slantedShelves: boolean; // Đợt nghiêng đựng giày 18° (Zapatera)
  hasHangingRod: boolean; // Thanh treo đồ inox 3D
  drawerCount: number; // Số ngăn kéo riêng của khoang (chia dọc / số hàng)
  drawerCols?: number; // Số cột chia ngang mặt thoại (1..4, mặc định 1)
  drawerSplitMode?: DrawerSplitMode; // Kết cấu chia ngang: hộc độc lập có vách / chia mặt trên 1 hộc
  drawersPosition: 'bottom' | 'top'; // Vị trí cụm ngăn kéo
  doorMode: DoorSwingType; // Kiểu cánh riêng của khoang
  doorStyle?: DoorFaceStyle; // Kiểu mặt cánh riêng của khoang (nếu khác tủ)
  doorOverlay?: DoorOverlayType; // Kiểu phủ cánh riêng của khoang
  applianceNicheHeight: number; // Khoang hở lắp lò nướng / vi sóng (mm)
  blindFillerWidth?: number; // Tấm che góc mù tủ góc chữ L (mm)
}

/**
 * Gắn Cánh tủ & Thoại (Ngăn kéo / Hộc kéo) trực tiếp vào từng ô không gian chia
 * (phát sinh từ vách đứng / đợt ngang / khoang chia bên trong thùng tủ).
 */
export interface CompartmentSpaceAttachment {
  id: string;
  spaceKey: string;
  label: string;
  /** true khi là vùng gộp nhiều ô chia để lắp chung bộ cánh */
  isMergedGroup?: boolean;
  /** Danh sách spaceKey của các ô chia đã được gộp thành vùng cánh này */
  mergedSpaceKeys?: string[];
  xMinMm: number; // Mép lọt lòng trái tính từ mép trái tủ (mm)
  xMaxMm: number; // Mép lọt lòng phải tính từ mép trái tủ (mm)
  yMinMm: number; // Mép lọt lòng dưới tính từ sàn tủ (mm)
  yMaxMm: number; // Mép lọt lòng trên tính từ sàn tủ (mm)
  // Gắn thoại (ngăn kéo / hộc kéo) theo ô chia — hỗ trợ chia 2 phương (hàng dọc × cột ngang)
  drawerCount: number; // 0 = không gắn thoại (số hàng theo phương dọc)
  drawerCols?: number; // Số cột chia theo phương ngang (1..4, mặc định 1)
  drawerSplitMode?: DrawerSplitMode; // Hộc độc lập có vách giữa | Chia mặt thoại trên 1 hộc lớn
  drawerFrontStyle?: DrawerFrontMountStyle; // Phủ ngoài / Nửa cạnh / Lọt lòng / Thoại âm trong cánh
  drawerSlideType?: DrawerSlideType;
  drawerDepthMm?: number; // 0 = tự động theo chiều sâu thùng
  drawerHandleStyle?: HandleStyle;
  drawerHandlePosition?: HandlePosition;
  drawerStyle?: DoorFaceStyle; // Kiểu mặt thoại (đồng bộ với doorStyle nếu không chọn riêng)
  drawerBoxConfig?: Partial<DrawerBoxConfig>; // Tùy chỉnh riêng hộp ngăn kéo / bạ gia giảm cho ô này
  // Gắn cánh tủ theo ô chia hoặc vùng gộp
  doorMode: DoorSwingType;
  doorStyle?: DoorFaceStyle;
  doorOverlay?: DoorOverlayType;
  doorHandleStyle?: HandleStyle;
  doorHandlePosition?: HandlePosition;
  bevel45GapMm?: number; // Khe hở móc tay riêng cho cánh vát 45° vùng này (mm)
  bevel45Edge?: Bevel45EdgeMode; // Vị trí cạnh vát 45° riêng cho vùng này
  frontMaterialId?: string; // Vật liệu riêng cho cánh / mặt thoại ô này
}

// -----------------------------------------------------------------------------
// Project Material & Hardware Catalog Declaration
// -----------------------------------------------------------------------------
export type BoardCoreType = 'MDF Lõi xanh' | 'MFC' | 'Plywood' | 'Nhựa WPB' | 'Acrylic' | 'Laminate';

export interface ProjectMaterial {
  id: string;
  code: string; // e.g. 'MS 388 EV'
  name: string;
  shortLabel: string;
  coreType: BoardCoreType;
  thickness: number; // mm (17, 18, 9, 6...)
  sheetLength: number; // mm (2440)
  sheetWidth: number; // mm (1220)
  colorHex: string;
  grainHex: string;
  roughness: number;
  hasGrain: boolean;
  unitPriceVnd: number; // VNĐ / tấm
}

export type HardwareCategory =
  | 'connector' // Liên kết (Cam, Rafix, Cabineo, Confirmat, Chốt)
  | 'hinge' // Bản lề (Blum CLIP top BLUMOTION 110° / 155°...)
  | 'lift' // Tay nâng tủ treo (Blum AVENTOS HF/HK/HS/HL top, HK-XS)
  | 'box_system' // Ray hộp ngăn kéo kim loại (Blum LEGRABOX, MERIVOBOX, TANDEMBOX)
  | 'slide' // Ray trượt ngăn kéo gỗ (Blum MOVENTO, TANDEM, ray bi)
  | 'edge_band' // Chỉ dán cạnh
  | 'accessory'; // TIP-ON, SERVO-DRIVE, AMBIA-LINE, tay nắm, chân tăng chỉnh

export type HardwareStandardSource = 'blum_vn' | 'custom';

export interface ProjectHardwareItem {
  id: string;
  code: string;
  category: HardwareCategory;
  name: string;
  brand: string;
  spec: string;
  unit: string;
  diameterMm?: number;
  depthMm?: number;
  unitPriceVnd: number;
  enabled: boolean;
  // Blum Vietnam reference standard & customizable technical engineering parameters
  sourceStandard?: HardwareStandardSource;
  series?: string; // e.g. 'CLIP top BLUMOTION', 'AVENTOS HF top', 'LEGRABOX', 'MOVENTO'
  finish?: string; // e.g. 'Niken', 'Onyx Black', 'Trắng Silk', 'Xám Orion'
  loadCapacityKg?: number;
  openingAngleDeg?: number;
  nominalLengthsMm?: number[]; // e.g. [300, 350, 400, 450, 500, 550]
  drillCupDiaMm?: number; // VD: 35mm cho chén bản lề Blum
  drillCupDepthMm?: number; // VD: 13mm cho CLIP top BLUMOTION
  edgeOffsetMm?: number; // Khoảng lùi TB / mép cánh (VD: 4.5mm hoặc 22mm tâm chén)
  screwSpacingMm?: number; // Bước vít bắt chén / đế (VD: 45mm / 32mm)
  sideClearancePerSideMm?: number; // Khe hở ray trượt mỗi bên (mm)
  widthDeductionMm?: number; // Trừ bề rộng đáy/lọt lòng ngăn kéo LW - X (mm)
  lengthDeductionMm?: number; // Trừ chiều dài hộp ngăn kéo SKL = NL - X (mm)
  maxSideThicknessMm?: number; // Độ dày thành gỗ tối đa (VD: 16mm cho MOVENTO/TANDEM)
  minCabinetHeightMm?: number; // KH min (mm) cho tay nâng AVENTOS
  maxCabinetHeightMm?: number; // KH max (mm) cho tay nâng AVENTOS
  maxCabinetWidthMm?: number; // KB max (mm) cho tay nâng AVENTOS
  zeroProtrusion?: boolean; // Bản lề mở rộng 155° không vướng ngăn kéo âm
  referenceUrl?: string; // Link tài liệu tiêu chuẩn (https://www.blum.com/vn/vi/...)
  isBaseReference?: boolean; // Mẫu gốc tiêu chuẩn Blum để nhân bản & tùy chỉnh
  derivedFromCode?: string; // Mã gốc Blum nếu đây là bản tùy chỉnh xưởng
}

export interface ProjectDeclaration {
  projectName: string;
  customerName: string;
  orderCode: string;
  customerPhone?: string;
  siteAddress?: string;
  deliveryDate?: string;
  designerName?: string;
  notes?: string;
  materials: ProjectMaterial[];
  hardware: ProjectHardwareItem[];
}

export interface SavedOrderRecord {
  id: string;
  updatedAt: string;
  project: ProjectDeclaration;
  room: RoomConfig;
  modules: CabinetModule[];
  joineryRules: JoineryRules;
}

// -----------------------------------------------------------------------------
// 3D Part Visibility, Camera Views, Section Cut & Group Interaction
// -----------------------------------------------------------------------------
export interface PartVisibility {
  doors: boolean; // Cánh tủ & mặt ngăn kéo
  carcass: boolean; // Hồi, nóc, đáy, giằng, chân len
  internals: boolean; // Đợt ngang & thùng ngăn kéo
  back: boolean; // Hậu tủ
  walls: boolean; // Tường bao & sàn phòng
}

export type CameraViewId = 'iso' | 'front' | 'back' | 'left' | 'right' | 'top';

export interface SectionCutState {
  enabled: boolean;
  axis: 'x' | 'y' | 'z';
  positionMm: number; // Cut plane offset in mm
  inverted: boolean;
}

export type SelectionMode = 'group' | 'panel';

export type ViewportNavTool = 'select' | 'orbit' | 'pan';

export type ShortcutActionId =
  | 'selectTool'
  | 'orbitTool'
  | 'panTool'
  | 'moveModule'
  | 'hideSelected'
  | 'unhideAll'
  | 'alignPanel'
  | 'pointSnap'
  | 'toggleDoors'
  | 'toggleXray'
  | 'zoomFit';

export type ShortcutMap = Record<ShortcutActionId, string>;

// -----------------------------------------------------------------------------
// 3D Object Snapping (OSNAP / Truy bắt điểm) & Quick Align Commands
// -----------------------------------------------------------------------------
export type SnapPointKind = 'corner' | 'midpoint' | 'center' | 'wall';

export type SnapAxisLock = 'xyz' | 'xz' | 'x' | 'y' | 'z';

export interface SnapPoint3D {
  id: string;
  kind: SnapPointKind;
  label: string;
  sourceId: string; // moduleId or '__room__'
  sourceCode: string; // e.g. 'M1' or 'Phòng'
  worldMm: {x: number; y: number; z: number};
}

export interface SnapConfig {
  enabled: boolean; // Magnetic OSNAP active during drag
  corners: boolean; // Bắt điểm góc (Endpoint)
  midpoints: boolean; // Bắt trung điểm cạnh (Midpoint)
  centers: boolean; // Bắt tâm mặt / tâm khối (Center)
  walls: boolean; // Bắt tường bao & mặt sàn
  gridStepMm: number; // Lưới bắt điểm (mm, e.g. 10)
  toleranceMm: number; // Bán kính hút từ tính (mm, e.g. 35)
  axisLock: SnapAxisLock; // Khóa trục khi bắt điểm 2-chạm
}

export interface SnapGuide3D {
  id: string;
  axis: 'x' | 'y' | 'z';
  fromMm: {x: number; y: number; z: number};
  toMm: {x: number; y: number; z: number};
  colorHex: string;
  label: string;
}

export type AlignActionId =
  | 'butt_left' // Đặt sát cạnh trái khối chuẩn
  | 'butt_right' // Đặt sát cạnh phải khối chuẩn
  | 'align_left' // Thẳng mép trái (X min)
  | 'align_center_x' // Đồng tâm ngang (X mid)
  | 'align_right' // Thẳng mép phải (X max)
  | 'stack_top' // Chồng khít lên đỉnh khối chuẩn
  | 'align_top' // Thẳng đỉnh / nóc (Y max)
  | 'align_center_y' // Đồng tâm chiều cao (Y mid)
  | 'align_bottom' // Thẳng đáy (Y min)
  | 'drop_floor' // Hạ sát mặt sàn (Y = 0)
  | 'align_front' // Thẳng mặt trước (Z max)
  | 'align_back' // Thẳng mặt sau (Z min)
  | 'flush_rear_wall' // Áp sát tường sau (Z = 0)
  | 'flush_left_wall' // Áp sát tường trái (X = 0)
  | 'flush_right_wall'; // Áp sát tường phải (X max)

// -----------------------------------------------------------------------------
// ABF / OneClick & User-Defined Custom Joinery System Options
// -----------------------------------------------------------------------------
export type BuiltinJoineryConnectorType =
  | 'cam_dowel'
  | 'rafix'
  | 'cabineo'
  | 'confirmat'
  | 'double_dowel';

export type JoineryConnectorType = BuiltinJoineryConnectorType | string;

export interface CustomConnectorDef {
  id: string; // e.g. 'custom_minifix_2dowel'
  code: string; // e.g. 'LK-01'
  label: string;
  description: string;
  colorHex: string;
  /** Bore on the horizontal / abutting panel face (e.g. Cam Ø15, Rafix Ø20, Cabineo 3xØ15) */
  faceBoreEnabled: boolean;
  faceBoreDia: number; // mm
  faceBoreDepth: number; // mm
  faceBoreSetback: number; // distance from panel edge (mm)
  faceBoreCount: number; // 1, 2, or 3 inline bores along the panel axis
  faceBorePitch: number; // spacing between inline bores (mm)
  /** Matching bore on the vertical / receiving side panel (e.g. Cam bolt Ø8 / Ø5 / Confirmat Ø7) */
  sideBoreEnabled: boolean;
  sideBoreDia: number; // mm
  sideBoreDepth: number; // mm
  /** Optional companion wooden locating dowel(s) offset from the main connector */
  dowelEnabled: boolean;
  dowelDia: number; // mm
  dowelDepth: number; // mm
  dowelOffset: number; // distance from main connector (mm, typically 32)
  dowelSymmetric: boolean; // true = 2 dowels (+offset & -offset), false = 1 dowel
  unitPriceVnd: number;
}

export interface ManualJoineryOp {
  id: string;
  moduleId: string;
  panelLocalId: string;
  label: string;
  x: number; // mm along panel length (U)
  y: number; // mm along panel width (V)
  diameter: number; // mm
  depth: number; // mm
  colorHex?: string;
}

export interface TargetedPanelJoint {
  id: string;
  moduleId: string;
  panelALocalId: string;
  panelBLocalId: string;
  connector: JoineryConnectorType;
  edgeSetback?: number;
  maxSpacing?: number;
  flipCamFace?: boolean;
}

export type HingeAvoidDirection = 'auto' | 'up' | 'down';

export interface JoineryRules {
  carcassConnector: JoineryConnectorType;
  shelfConnector: JoineryConnectorType | 'shelf_pin';
  drawerConnector: JoineryConnectorType;
  edgeSetback: number;
  maxSpacing: number;
  shelfPinLevels: number;
  flipCamFace: boolean;
  /** Tự động dịch bản lề cửa né các đợt ngang nằm trong khoang (mặc định true) */
  hingeAutoAvoidShelves?: boolean;
  /** Khoảng hở an toàn từ bề mặt đợt ngang tới tâm bản lề (mm, mặc định 38) */
  hingeShelfClearanceMm?: number;
  /** Khoảng cách tâm bản lề đầu/cuối từ mép cánh (mm, mặc định 100) */
  hingeEndOffsetMm?: number;
  /** Hướng ưu tiên dịch chuyển khi bản lề trùng đợt ngang */
  hingeAvoidDirection?: HingeAvoidDirection;
  customConnectors?: CustomConnectorDef[];
  manualOps?: ManualJoineryOp[];
  targetedJoints?: TargetedPanelJoint[];
}

// -----------------------------------------------------------------------------
// Auto & Manual Edge Banding
// -----------------------------------------------------------------------------
export type AutoEdgeRuleId =
  | 'exposed_only'
  | 'all_four_edges'
  | 'thick_front_2mm';

export interface EdgeBanding {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

// -----------------------------------------------------------------------------
// Room Floorplan, Walls & Multi-Module Assembly
// -----------------------------------------------------------------------------
export type RoomLayoutType = 'i_wall' | 'l_wall' | 'u_wall' | 'open';
export type WallDisplayMode = 'full' | 'low' | 'hidden';

export interface RoomConfig {
  layout: RoomLayoutType;
  width: number;
  depth: number;
  ceilingHeight: number;
  wallThickness: number;
  wallDisplay: WallDisplayMode;
  wallColor?: string;
  floorColor?: string;
}

export interface CustomShellOptions {
  left: boolean; // Hồi trái
  right: boolean; // Hồi phải
  top: boolean; // Nóc tủ / giằng nóc
  bottom: boolean; // Đáy tủ
  back: boolean; // Hậu tủ
  plinth: boolean; // Len chân đế
}

export type HorizontalJointType =
  | 'inset' // Lọt giữa 2 hồi
  | 'overlay' // Phủ trùm cả 2 hồi
  | 'overlay_left' // Phủ hồi trái, lọt hồi phải
  | 'overlay_right'; // Lọt hồi trái, phủ hồi phải

export type BackEdgeMode =
  | 'groove' // Lùa rãnh CNC
  | 'rabbet' // Chành hèm (phay hèm bậc sát mặt sau)
  | 'overlay' // Phủ mép (ốp phủ ra ngoài hồi/nóc/đáy)
  | 'inset'; // Lọt lòng (nằm hẳn bên trong thùng)

export type BackMountPreset =
  | 'groove' // Hậu lùa rãnh 4 cạnh
  | 'rabbet' // Hậu chành hèm 4 cạnh
  | 'overlay_full' // Hậu phủ toàn phần 4 cạnh
  | 'overlay_left' // Hậu phủ trái (trái phủ, phải hèm/rãnh)
  | 'overlay_right' // Hậu phủ phải (phải phủ, trái hèm/rãnh)
  | 'inset' // Hậu lọt lòng 4 cạnh
  | 'custom'; // Tùy chỉnh riêng 4 cạnh hậu

export interface BackEdgeConfig {
  left: BackEdgeMode;
  right: BackEdgeMode;
  top: BackEdgeMode;
  bottom: BackEdgeMode;
}

export type CustomPanelKind =
  | 'horizontal_shelf' // Đợt ngang tùy vị trí Y & khoảng rộng
  | 'vertical_divider' // Vách đứng tùy vị trí X & chiều cao
  | 'stretcher_rail' // Thanh giằng ngang (trước/sau/tùy cao độ)
  | 'front_filler' // Đố mặt / tấm chắn đứng mặt trước
  | 'side_cladding'; // Tấm ốp hồi ngoài (trái/phải)

export interface CustomFunctionalPanel {
  id: string;
  name: string;
  kind: CustomPanelKind;
  xStartMm: number; // Tọa độ X tính từ mép trái tủ (mm)
  spanWidthMm: number; // Chiều rộng tấm (0 = tự động lọt khoang)
  yStartMm: number; // Tọa độ Y tính từ sàn tủ (mm)
  spanHeightMm: number; // Chiều cao tấm (0 = tự động cao lọt thùng)
  depthMm: number; // Chiều sâu tấm (0 = tự động sâu lọt thùng)
  frontSetbackMm: number; // Lùi vào so với mặt trước tủ (mm)
  anchor?: 'front' | 'back' | 'left' | 'right' | 'center';
  thicknessOverride?: number;
  materialId?: string;
}

export type SideToFloorMode = 'none' | 'both' | 'left' | 'right';

export type ScribeEdgeCoverMode = 'full_overlay' | 'half_overlay' | 'none';

export interface ScribeFillersConfig {
  leftEnabled: boolean; // Nẹp gia giảm tường trái (tích hợp trong W)
  leftWidth: number; // Rộng phần nẹp gia giảm trái (mm, mặc định 50)
  rightEnabled: boolean; // Nẹp gia giảm tường phải (tích hợp trong W)
  rightWidth: number; // Rộng phần nẹp gia giảm phải (mm, mặc định 50)
  topEnabled: boolean; // Len nóc / Nẹp gia giảm trần (tích hợp trong H)
  topHeight: number; // Cao phần len nóc trần (mm, mặc định 80)
  edgeCoverMode?: ScribeEdgeCoverMode; // Phủ cạnh / Nửa cạnh / Không phủ cạnh
  frontSetback: number; // Lùi vào so với mép trước thùng (mm; 0 = bằng thùng)
  matchFrontMaterial: boolean; // true = dùng vật liệu cánh, false = dùng vật liệu thùng
}

export interface BaseFrameConfig {
  woodFrameMode: 'integrated' | 'detachable_box'; // Khung liên kết trực tiếp / Hộp khung chân rời gắn vào đáy
  woodSideRails: boolean; // Đóng 2 thanh hông khung chân gỗ trái/phải khép kín hộp
  plasticFrontKickplate: boolean; // Tấm len che mặt trước kẹp chân tăng nhựa
  plasticLegCols: number; // Số cột chân nhựa theo chiều rộng (2=4 chân, 3=6 chân, 4=8 chân)
  plasticLegFrontSetback: number; // Thụt lùi chân nhựa từ mép trước (mm, mặc định 65)
  plasticLegBackSetback: number; // Thụt lùi chân nhựa từ mép sau (mm, mặc định 60)
  plasticLegDiameter: number; // Đường kính thân chân nhựa (mm, mặc định 38)
  attachToCarcass: boolean; // Tự động tạo lỗ liên kết khung chân / đế chân nhựa vào đáy tủ
}

export type DoorStopperPlacement =
  | 'top'
  | 'bottom'
  | 'top_bottom'
  | 'center_vertical'
  | 'sides'
  | 'perimeter_4'
  | 'custom';

export type DoorStopperOrientation = 'flat' | 'edge';
export type DoorStopperScope =
  | 'all_bays'
  | 'doors_only'
  | 'inset_only'
  | 'selected_bays';
export type DoorStopperMaterialMode = 'carcass' | 'front' | 'custom';
export type DoorStopperJoineryMode = 'screw' | 'dowel' | 'cam' | 'glue_only';

export interface DoorStopperSidesMask {
  top: boolean;
  bottom: boolean;
  left: boolean;
  right: boolean;
  centerVertical: boolean;
}

export interface DoorStopperConfig {
  enabled: boolean;
  placement: DoorStopperPlacement; // Preset vị trí thanh chặn cánh
  customSides?: DoorStopperSidesMask; // Tùy chọn bật/tắt từng thanh chặn độc lập
  orientation?: DoorStopperOrientation; // 'flat' (bản đứng song song cánh) | 'edge' (thanh gờ áp sát hồi/nóc)
  widthMm: number; // Bản rộng thanh chặn cánh (15..120mm, mặc định 40)
  thicknessMm?: number; // Độ dày ván thanh chặn (0 = theo ván thùng T)
  autoSetbackByDoor?: boolean; // Tự động lùi bằng dày cánh + đệm giảm chấn
  setbackMm: number; // Lùi thủ công từ mặt trước thùng tủ (mm, mặc định 19mm)
  bumperThicknessMm?: number; // Độ dày nút đệm giảm chấn silicon (0..5mm, mặc định 2mm)
  hingeClearanceMm?: number; // Khoảng hở thụt đầu tránh cấn chén bản lề 35mm (0..120mm)
  scope?: DoorStopperScope; // Phạm vi áp dụng theo khoang
  targetBayIndices?: number[]; // Danh sách chỉ số khoang khi scope === 'selected_bays'
  applyToMergedZones?: boolean; // Tự động thêm thanh chặn cho vùng cánh gộp / ô chia có cánh
  materialMode?: DoorStopperMaterialMode; // Vật liệu: theo thùng / theo cánh / mã ván riêng
  materialId?: string; // Mã vật liệu riêng khi materialMode === 'custom'
  edgeBandingFront?: boolean; // Dán chỉ mặt cạnh nhìn thấy của thanh chặn
  joineryMode?: DoorStopperJoineryMode; // Quy cách liên kết thanh chặn vào thùng
}

export type NotchCornerRelief = 'dogbone' | 'tbone' | 'none';

export interface PanelNotchConfig {
  enabled: boolean; // Tự động khấu ván giao nhau (half-lap)
  clearanceMm: number; // Khe hở lắp ráp khe khấu (mm, mặc định 0.4)
  toolDiameterMm: number; // Đường kính dao CNC để khử góc (mm, mặc định 6)
  cornerRelief: NotchCornerRelief; // Khử góc dao: Tai chó (Dogbone) / Chữ T (T-Bone) / Không
}

export interface PanelNotchSpec {
  id: string;
  withPanelLocalId: string;
  withPanelCode: string;
  edge: 'u_min' | 'u_max' | 'v_min' | 'v_max';
  startAlongEdge: number; // mm along edge
  endAlongEdge: number; // mm along edge
  depth: number; // mm into panel
  cornerRelief: NotchCornerRelief;
  toolDiameterMm: number;
  reliefCentersUV: ContourPoint2D[]; // Exact CNC relief drill centers in panel UV mm
}

export interface CabinetConfig {
  preset: CabinetPresetId;
  name: string;
  width: number;
  height: number;
  depth: number;
  plinthHeight: number;
  boardThickness: number;
  backThickness: number;
  edgeBandingThickness: number;
  autoEdgeRule: AutoEdgeRuleId;
  // Deep engineering parameters (PolyBoard / Bazis / ABF style)
  topStyle: 'full' | 'stretchers';
  topJoint?: HorizontalJointType; // Nóc lọt / Nóc phủ / Phủ trái / Phủ phải
  bottomJoint?: HorizontalJointType; // Đáy lọt / Đáy phủ / Phủ trái / Phủ phải
  sideToFloor?: SideToFloorMode; // Hông phủ xuống len chân (không / 2 hồi / trái / phải)
  plinthBarCount?: number; // Số lượng thanh len chân gỗ ngang (1..4, mặc định 2)
  plinthCrossBraces?: number; // Số thanh đố chống sâu giữa các thanh len chân (0..4)
  plinthRecess?: number; // Khoảng thụt lùi mặt trước len chân (mm, mặc định 40)
  baseFrame?: BaseFrameConfig; // Cấu trúc khung chân gỗ & chân tăng nhựa gắn vào tủ
  scribeFillers?: ScribeFillersConfig; // Nẹp gia giảm 3 bên & len nóc trần tích hợp trong W×H
  doorStopper?: DoorStopperConfig; // Chi tiết thanh chặn cánh
  panelNotchConfig?: PanelNotchConfig; // Khấu ván giao nhau có khử góc dao
  doorGap: number; // Khe hở cánh (mm, mặc định 3)
  backInset: number; // Khoảng lùi rãnh hậu từ mép sau (mm, mặc định 16)
  grooveDepth: number; // Chiều sâu rãnh hậu (mm, mặc định 8)
  rabbetDepth?: number; // Chiều sâu chành hèm hậu (mm, mặc định 10)
  backMountPreset?: BackMountPreset; // Kiểu lắp hậu (lùa rãnh, chành hèm, phủ trái/phải...)
  backEdges?: BackEdgeConfig; // Tùy biến độc lập 4 cạnh hậu (trái, phải, trên, dưới)
  shelfSetback: number; // Khoảng lùi đợt từ mép trước (mm, mặc định 24)
  shelfCount: number;
  drawerCount: number;
  drawerCols?: number; // Số cột chia ngang mặt thoại mặc định (1..4)
  drawerSplitMode?: DrawerSplitMode;
  doorOverlay: DoorOverlayType;
  doorSwing: DoorSwingType;
  slideType: DrawerSlideType;
  material: BoardMaterialId;
  frontFinish: FrontFinishId;
  backMaterial: BoardMaterialId;
  hasGrain: boolean;
  showCenterline: boolean;
  snapAdjacent: SnapAdjacentMode;
  // MelaminaPRO Dynamic Component Architecture
  doorStyle?: DoorFaceStyle;
  bevel45GapMm?: number; // Khe hở móc tay cánh vát 45° (mm, mặc định 22)
  bevel45Edge?: Bevel45EdgeMode; // Vị trí cạnh vát 45° (auto / trên / dưới / cạnh mở đứng / trên & dưới)
  bevel45AngleDeg?: number; // Góc vát cạnh (mặc định 45°)
  bevel45ShadowBacking?: boolean; // Thanh lót nền khe vát chống lọt sáng phía sau khe móc tay
  handleStyle?: HandleStyle;
  handlePosition?: HandlePosition;
  handleOrientation?: HandleOrientation;
  handleEdgeOffsetMm?: number; // Khoảng lùi tâm tay nắm tính từ mép cánh/thoại (mm, mặc định 32)
  drawerBoxConfig?: DrawerBoxConfig; // Cấu hình hộp ngăn kéo, đáy ngăn kéo & bạ gia giảm chống vướng bản lề
  baseStyle?: BaseSupportStyle;
  hasCountertop?: boolean;
  countertopThickness?: number;
  hasBacksplash?: boolean;
  columns?: CabinetColumnConfig[];
  // Custom Block Builder: selective structural shell panels & functional panels
  customShell?: CustomShellOptions;
  customPanels?: CustomFunctionalPanel[];
  // Mounted doors & drawers ("thoại") attached to specific subdivided interior spaces
  spaceAttachments?: CompartmentSpaceAttachment[];
}

export interface ContourPoint2D {
  x: number; // mm along panel U axis (0..cutLength)
  y: number; // mm along panel V axis (0..cutWidth)
}

export interface PanelContourOverride {
  points: ContourPoint2D[];
  presetLabel?: string;
}

export type PanelResizeAnchor = 'start' | 'center' | 'end';

export interface PanelSizeOverride {
  lengthMm?: number; // Chiều dài thành phẩm mới (trục U)
  widthMm?: number; // Chiều rộng thành phẩm mới (trục V)
  thicknessMm?: number; // Chiều dày ván mới (trục N)
  anchorU?: PanelResizeAnchor; // Điểm neo theo chiều dài khi đổi kích thước
  anchorV?: PanelResizeAnchor; // Điểm neo theo chiều rộng khi đổi kích thước
}

export type ManualNotchMode = 'auto' | 'half_lap' | 'mortise_tenon';

export interface ManualNotchPair {
  id: string;
  panelALocalId: string;
  panelBLocalId: string;
  mode?: ManualNotchMode; // 'auto' = giao chéo thì khấu 50/50, tiếp xúc T thì khấu âm dương mộng/hèm
  clearanceMm: number;
  toolDiameterMm: number;
  cornerRelief: NotchCornerRelief;
  tenonDepthMm?: number; // Chiều sâu mộng âm dương cho khớp chữ T (mặc định = nửa chiều dày tấm nhận)
}

export type LedGrooveAxis = 'along_u' | 'along_v';
export type LedGrooveOffsetAnchor = 'start' | 'end' | 'center';
export type LedGrooveWireEnd = 'start' | 'end' | 'both';

export interface PanelLedGroove {
  id: string;
  label: string;
  face: 'front' | 'back'; // 'front' = mặt +N (trên/trong/trước), 'back' = mặt -N (dưới/ngoài/sau)
  axis: LedGrooveAxis; // 'along_u' = chạy dọc chiều dài L, 'along_v' = chạy ngang chiều rộng W
  offsetFrom: LedGrooveOffsetAnchor; // 'start' | 'end' | 'center'
  offsetMm: number; // Khoảng lùi từ mép chọn đến tâm rãnh LED (mm)
  widthMm: number; // Bề rộng rãnh nhôm LED (mm, vd: 10, 12, 17, 20)
  depthMm: number; // Chiều sâu phay rãnh LED (mm, vd: 7, 8, 10)
  startMarginMm: number; // Khoảng chừa đầu 1 (0 = thông suốt ra mép)
  endMarginMm: number; // Khoảng chừa đầu 2 (0 = thông suốt ra mép)
  wireHoleEnabled?: boolean; // Khoan lỗ xuyên luồn dây nguồn LED ở đầu rãnh
  wireHoleDiaMm?: number; // Đường kính lỗ luồn dây (mm, mặc định 8)
  wireHoleEnd?: LedGrooveWireEnd; // Vị trí lỗ luồn dây ('start' | 'end' | 'both')
}

export interface ClonedPanelSpec {
  id: string;
  localId: string;
  sourceLocalId: string;
  codeSuffix: string;
  name: string;
  role: PanelRole;
  materialId: string;
  thickness: number;
  isFront: boolean;
  size3D: Vec3;
  localPosition: Vec3;
  edgeBanding: EdgeBanding;
  axisMap: Panel['axisMap'];
  defaultContour?: ContourPoint2D[];
  defaultContourLabel?: string;
}

export interface CabinetModule {
  id: string;
  code: string;
  label: string;
  offsetX: number;
  elevationY: number;
  offsetZ: number;
  rotationY: 0 | 90 | -90 | 180;
  config: CabinetConfig;
  manualEdgeOverrides: Record<string, EdgeBanding>;
  panelMaterialOverrides: Record<string, string>; // localId -> ProjectMaterial.id
  panelSizeOverrides?: Record<string, PanelSizeOverride>; // localId -> custom L×W×T dimensions
  panelContourOverrides?: Record<string, PanelContourOverride>; // localId -> custom 2D polygon
  panelPositionOverrides?: Record<string, Vec3>; // localId -> {x: dx, y: dy, z: dz} clamped inside cabinet W×H×D
  deletedPanelLocalIds?: string[]; // localIds deleted by user (via Delete key or button)
  manualNotchPairs?: ManualNotchPair[]; // Explicit 2+ panel interlocking notch pairs (khấu âm dương)
  panelLedGrooves?: Record<string, PanelLedGroove[]>; // localId -> danh sách rãnh phay LED âm trên tấm
  clonedPanels?: ClonedPanelSpec[]; // Danh sách tấm được sao chép độc lập từ các tấm trong khối
}

export type PanelRole =
  | 'side_left'
  | 'side_right'
  | 'divider'
  | 'bottom'
  | 'top'
  | 'stretcher'
  | 'back'
  | 'plinth'
  | 'shelf'
  | 'slanted_shelf'
  | 'corner_filler'
  | 'scribe_filler'
  | 'door_stopper'
  | 'door_left'
  | 'door_right'
  | 'door_flip_up'
  | 'door_sliding'
  | 'drawer_front'
  | 'drawer_side'
  | 'drawer_back'
  | 'drawer_inner_front'
  | 'drawer_bottom'
  | 'drawer_spacer';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Panel {
  id: string;
  localId: string;
  moduleId: string;
  moduleCode: string;
  moduleLabel: string;
  code: string;
  name: string;
  role: PanelRole;
  materialId: string;
  materialKey: string;
  materialLabel: string;
  colorHex: string;
  grainHex: string;
  roughness: number;
  isFront: boolean;
  hasGrain: boolean;
  hasManualEdge: boolean;
  hasCustomMaterial: boolean;
  hasManualSize?: boolean;
  homeSize3D?: Vec3;
  hasManualPosition?: boolean;
  homeLocalPosition?: Vec3;
  isCloned?: boolean;
  thickness: number;
  finishedLength: number;
  finishedWidth: number;
  cutLength: number;
  cutWidth: number;
  edgeBanding: EdgeBanding;
  localPosition: Vec3;
  position: Vec3;
  moduleRotationYRad: number;
  moduleOriginWorld: Vec3;
  size3D: Vec3;
  tiltAngleRad?: number;
  bayIndex?: number;
  leftBoundaryLocalId?: string;
  rightBoundaryLocalId?: string;
  doorStyle?: DoorFaceStyle;
  bevel45Info?: PanelBevel45Info;
  handleStyle?: HandleStyle;
  handlePosition?: HandlePosition;
  handleOrientation?: HandleOrientation;
  handleEdgeOffsetMm?: number;
  drawerBottomMeta?: DrawerBottomWallMeta;
  customContour?: ContourPoint2D[]; // Custom 2D geometric contour in panel UV mm coordinates
  customContourLabel?: string;
  autoNotches?: PanelNotchSpec[]; // Auto-detected orthogonal intersection notches with dogbone/T-bone relief
  animation?: {
    kind: 'door_left' | 'door_right' | 'door_flip_up' | 'door_sliding' | 'drawer';
    pivot?: Vec3;
    pullDistance?: number;
    slideDistanceX?: number;
    drawerIndex?: number;
  };
  axisMap: {
    origin: Vec3;
    uAxis: Vec3;
    vAxis: Vec3;
    nAxis: Vec3;
  };
}

export interface ModuleAccessory3D {
  id: string;
  moduleId: string;
  kind:
    | 'hanging_rod'
    | 'gola_rail'
    | 'adjustable_leg'
    | 'countertop'
    | 'backsplash'
    | 'oven_frame';
  localPosition: Vec3;
  size3D: Vec3;
  moduleOriginWorld: Vec3;
  moduleRotationYRad: number;
  colorHex?: string;
}

export type MachiningOpKind =
  | 'cam_housing'
  | 'cam_bolt'
  | 'rafix_housing'
  | 'cabineo_slot'
  | 'confirmat_hole'
  | 'dowel'
  | 'shelf_pin'
  | 'hinge_cup'
  | 'hinge_plate'
  | 'slide_hole'
  | 'back_groove'
  | 'led_groove'
  | 'custom_connector'
  | 'custom_hole';

export interface MachiningOp {
  id: string;
  panelId: string;
  moduleId: string;
  panelCode: string;
  kind: MachiningOpKind;
  label: string;
  face: 'front' | 'back' | 'edge';
  x: number;
  y: number;
  diameter: number;
  depth: number;
  x2?: number;
  y2?: number;
  localPos: Vec3;
  localNormal: Vec3;
  worldPos: Vec3;
  worldNormal: Vec3;
  grooveSize3D?: Vec3;
  animationRef?: Panel['animation'];
  customConnectorId?: string;
  customColorHex?: string;
}

export interface JoineryVisibility {
  cam: boolean;
  dowel: boolean;
  hinge: boolean;
  groove: boolean;
  slide: boolean;
  other: boolean;
}

export type AuditSeverity = 'error' | 'warning' | 'info';

export interface AuditIssue {
  id: string;
  severity: AuditSeverity;
  code: string;
  title: string;
  detail: string;
  panelId?: string;
  panelCode?: string;
  moduleId?: string;
}

// -----------------------------------------------------------------------------
// KSU Advanced Nesting & CNC Configuration
// -----------------------------------------------------------------------------
export type NestingAlgorithmId =
  | 'auto_best'
  | 'maxrects_bssf'
  | 'maxrects_baf'
  | 'maxrects_bl'
  | 'guillotine';

export interface StockOffcut {
  id: string;
  label: string;
  materialKey: string;
  thickness: number;
  length: number;
  width: number;
  quantity: number;
}

export interface NestingConfig {
  algorithm: NestingAlgorithmId;
  sheetLength: number;
  sheetWidth: number;
  trimMargin: number;
  kerf: number;
  lockGrain: boolean;
  enableCommonLine: boolean;
  enableOnionSkin: boolean;
  onionSkinThresholdM2: number;
  onionSkinThickness: number;
  minOffcutLength: number;
  minOffcutWidth: number;
  showToolpathOrder: boolean;
  stockOffcuts: StockOffcut[];
  toolDiameter: number;
  spindleRpm: number;
  cutFeedRate: number;
  plungeFeedRate: number;
  safeZ: number;
  zPasses: number;
  spoilboardOvercut: number;
  enableTabs: boolean;
  tabsPerPart: number;
  tabLength: number;
  tabHeight: number;
}

export interface HoldingTab2D {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  edge: 'bottom' | 'right' | 'top' | 'left';
}

export interface NestedOp2D {
  id: string;
  kind: MachiningOpKind;
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  diameter: number;
  depth: number;
}

export interface PlacedPanel {
  panelId: string;
  moduleCode: string;
  code: string;
  name: string;
  role: PanelRole;
  x: number;
  y: number;
  width: number;
  height: number;
  cutLength: number;
  cutWidth: number;
  finishedLength: number;
  finishedWidth: number;
  thickness: number;
  rotated: boolean;
  hasGrain: boolean;
  edgeBanding: EdgeBanding;
  colorHex: string;
  cutOrder: number;
  usesOnionSkin: boolean;
  customContour?: ContourPoint2D[]; // Sheet-space polygon vertices in mm (if panel has custom shape)
  ops: NestedOp2D[];
  tabs: HoldingTab2D[];
}

export interface UsableOffcut2D {
  x: number;
  y: number;
  width: number;
  height: number;
  areaM2: number;
}

export interface NestedSheet {
  sheetIndex: number;
  isStockOffcut: boolean;
  stockLabel?: string;
  materialKey: string;
  materialLabel: string;
  thickness: number;
  sheetLength: number;
  sheetWidth: number;
  trimMargin: number;
  algorithmUsed: Exclude<NestingAlgorithmId, 'auto_best'>;
  placements: PlacedPanel[];
  usableOffcuts: UsableOffcut2D[];
  usedAreaMm2: number;
  totalUsableAreaMm2: number;
  utilizationPct: number;
  estimatedCutLengthM: number;
  estimatedCncMinutes: number;
}

export interface StrategyBenchmark {
  algorithm: Exclude<NestingAlgorithmId, 'auto_best'>;
  label: string;
  sheetCount: number;
  averageUtilizationPct: number;
  usableOffcutAreaM2: number;
  selected: boolean;
}

export interface NestingResult {
  sheets: NestedSheet[];
  unplacedPanels: {panelId: string; code: string; name: string; reason: string}[];
  totalPanelsPlaced: number;
  averageUtilizationPct: number;
  totalOffcutAreaM2: number;
  totalCutLengthM: number;
  totalEstimatedMinutes: number;
  winningAlgorithm: Exclude<NestingAlgorithmId, 'auto_best'>;
  benchmarks: StrategyBenchmark[];
  computeTimeMs: number;
}

export interface CamWorkerRequest {
  requestId: number;
  room: RoomConfig;
  modules: CabinetModule[];
  panels: Panel[];
  ops: MachiningOp[];
  nestingConfig: NestingConfig;
}

export interface CamWorkerResponse {
  requestId: number;
  auditIssues: AuditIssue[];
  nestingResult: NestingResult;
}

// -----------------------------------------------------------------------------
// CNC Post-Processor (Header/Footer), Tool Library (Tool Notes) & Cut Layers
// -----------------------------------------------------------------------------
export type PostPresetId = 'syntec_atc' | 'ncstudio' | 'mach3_dsp' | 'custom';

export interface PostProcessorConfig {
  presetId: PostPresetId;
  machineName: string;
  fileExtension: '.nc' | '.tap' | '.gcode' | '.iso';
  includeLineNumbers: boolean;
  includeToolNotesHeader: boolean;
  headerTemplate: string;
  toolChangeTemplate: string;
  footerTemplate: string;
}

export type CncToolType =
  | 'drill'
  | 'compression'
  | 'endmill'
  | 'groove'
  | 'vbit';

export interface CncTool {
  id: string;
  toolNumber: number; // T1, T2, T3...
  name: string;
  type: CncToolType;
  diameter: number; // mm
  spindleRpm: number;
  feedRate: number; // mm/min
  plungeRate: number; // mm/min
  maxStepdown: number; // mm per Z pass
  toolNotes: string; // Ghi chú dao cắt xuất vào G-code
}

export type CncLayerKind =
  | 'drill_small' // Khoan Ø5-Ø7 (Đế bản lề, ray, đỡ đợt, confirmat)
  | 'drill_dowel' // Khoan Ø8 (Chốt gỗ, ty cam)
  | 'drill_cam' // Khoan Ø15 (Ốc cam, Cabineo)
  | 'drill_rafix' // Khoan Ø20 (Cam Rafix)
  | 'drill_hinge' // Khoan Ø35 (Chén bản lề)
  | 'groove_back' // Phay rãnh hậu
  | 'cut_onion_skin' // Cắt phá chừa màng Onion Skin cho tấm nhỏ
  | 'cut_profile'; // Cắt đứt chu vi thành phẩm

export type CncLayerStrategy =
  | 'drill'
  | 'peck_drill'
  | 'on_line'
  | 'outside'
  | 'inside';

export interface CncLayerConfig {
  id: CncLayerKind;
  layerCode: string; // Tên layer CNC / DXF cụ thể (VD: KHOAN_D5, CAT_CHU_VI)
  label: string;
  description: string;
  enabled: boolean;
  order: number; // Thứ tự chạy layer (1, 2, 3...)
  toolId: string; // Liên kết tới CncTool.id
  strategy: CncLayerStrategy;
  zPasses: number; // Số lượt xuống Z (dùng cho phay/cắt)
  peckDepthMm?: number; // Bước khoan nhấp phá phoi nếu dùng peck_drill
  overcutMm?: number; // Cắt lẹm tấm lót thêm cho layer cắt đứt
  colorHex: string;
}

export interface CamMachineSetup {
  post: PostProcessorConfig;
  tools: CncTool[];
  layers: CncLayerConfig[];
}

