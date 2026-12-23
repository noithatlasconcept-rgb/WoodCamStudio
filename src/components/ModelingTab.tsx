import {useMemo, useState} from 'react';
import {
  AlertTriangle,
  AlignHorizontalJustifyStart,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Crosshair,
  EyeOff,
  Grid2x2,
  Home,
  Layers,
  LayoutGrid,
  Link2,
  Magnet,
  Palette,
  PenTool,
  RotateCcw,
  Scissors,
  Sliders,
  Sparkles,
  SplitSquareHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  createDefaultColumn,
  DEFAULT_JOINERY_RULES,
  DOOR_STYLE_META,
  DOOR_SWING_META,
  DRAWER_BOTTOM_PRESET_META,
  HANDLE_STYLE_META,
  JOINERY_CONNECTORS,
  mergeDrawerBoxConfig,
} from '../config/presets';
import {analyzeDoorHingeShelfAvoidance} from '../engine/joinery';
import {detectJoinablePairs} from '../engine/notches';
import {
  mapDoorOverlayToDrawerMount,
  resolveModuleColumns,
} from '../engine/parametric';
import {
  analyzeModuleOversize,
  STANDARD_SHEET_LENGTH_MM,
  STANDARD_SHEET_WIDTH_MM,
} from '../engine/sheetSplit';
import {
  BuiltinJoineryConnectorType,
  CabinetConfig,
  CabinetModule,
  CustomConnectorDef,
  DoorOverlayType,
  DoorStopperConfig,
  DoorSwingType,
  DrawerSplitMode,
  EdgeBanding,
  JoineryConnectorType,
  JoineryRules,
  NotchCornerRelief,
  Panel,
  PanelSizeOverride,
  ProjectMaterial,
  RoomConfig,
  SelectionMode,
} from '../types/cabinet';
import {
  CarcassJointControls,
  DEFAULT_DOOR_STOPPER,
} from './CabinetJointControls';
import {
  DoorHardwareConfigModal,
  DoorHardwareTab,
} from './DoorHardwareConfigModal';
import {DrawerConfigModal} from './DrawerConfigModal';
import {NumericInput} from './NumericInput';
import {
  DuplicatePanelRequest,
  PanelLedAndCopyPanel,
} from './PanelLedAndCopyPanel';

interface ModelingTabProps {
  pane: 'left' | 'right';
  room: RoomConfig;
  onChangeRoom: (next: RoomConfig) => void;
  modules: CabinetModule[];
  activeModule: CabinetModule | null;
  onSelectModule: (id: string) => void;
  onOpenModuleLibrary: () => void;
  onOpenCustomBlockBuilder: () => void;
  onOpenKitchenBuilder?: () => void;
  onDuplicateModule: (id: string) => void;
  onDeleteModule: (id: string) => void;
  onUpdateActiveModule: (next: CabinetModule) => void;
  onApplyRearWallGapAll: (gapMm: number) => void;
  onHidePanel: (panelId: string) => void;
  hideShortcutLabel: string;
  onAutoPackLine: () => void;
  onOpenAlignPanel: () => void;
  onTogglePointSnapMode: () => void;
  pointSnapMode: boolean;
  projectMaterials: ProjectMaterial[];
  selectedPanel: Panel | null;
  selectedPanels?: Panel[];
  multiSelectMode?: boolean;
  onToggleMultiSelectMode?: () => void;
  onToggleSelectPanelId?: (panelId: string) => void;
  onDeletePanels?: (panelIds: string[]) => void;
  onDuplicatePanel?: (sourcePanel: Panel, req: DuplicatePanelRequest) => void;
  onRestoreDeletedPanels?: (moduleId: string) => void;
  onApplyManualNotchToSelected?: (
    panelIds: string[],
    cornerRelief: NotchCornerRelief,
    toolDiameterMm: number,
    clearanceMm: number,
  ) => {created: number; totalPairs: number};
  onApplyTargetedJoineryToSelected?: (
    panelIds: string[],
    connector: JoineryConnectorType,
  ) => {created: number; totalPairs: number};
  customConnectors?: CustomConnectorDef[];
  onSelectPanel: (panelId: string | null) => void;
  selectionMode: SelectionMode;
  onChangeSelectionMode: (mode: SelectionMode) => void;
  moveMode: boolean;
  onToggleMoveMode: () => void;
  onOpenDeepEditor: () => void;
  onOpenCompartmentEditor?: () => void;
  onRequestOversizeSplit?: (moduleId: string) => void;
  onCommitModuleDimensions?: (mod: CabinetModule) => void;
  onOpenPanelContourEditor: (panelLocalId: string) => void;
  onOpenProjectCatalog: () => void;
  showEdgeBanding3D: boolean;
  onToggleEdgeBanding3D: (val: boolean) => void;
  onResetSinglePanel: (moduleId: string, localId: string) => void;
  onResetModuleOverrides: (moduleId: string) => void;
  selectedPanelManualOpsCount: number;
  activeModuleManualOpsCount: number;
  activeModulePanels?: Panel[];
  joineryRules?: JoineryRules;
  onChangeJoineryRules?: (next: JoineryRules) => void;
}

const WALL_COLOR_SWATCHES = [
  {label: 'Studio Tối', hex: '#272E3D'},
  {label: 'Than Chì', hex: '#1E2430'},
  {label: 'Xám Xi Măng', hex: '#CBD5E1'},
  {label: 'Kem Ấm', hex: '#EDE7DB'},
  {label: 'Xanh Khói', hex: '#B8C9D9'},
  {label: 'Xanh Sage', hex: '#C2D1C4'},
];

const FLOOR_COLOR_SWATCHES = [
  {label: 'Sàn Tối Studio', hex: '#1A1F2B'},
  {label: 'Bê Tông Tối', hex: '#2B3240'},
  {label: 'Gỗ Sồi Nhạt', hex: '#D8C3A5'},
  {label: 'Gỗ Óc Chó', hex: '#8A674D'},
];

function countModuleOverrides(mod: CabinetModule, manualOpsCount: number): number {
  const posCount = Object.keys(mod.panelPositionOverrides ?? {}).length;
  const contourCount = Object.keys(mod.panelContourOverrides ?? {}).length;
  const sizeCount = Object.keys(mod.panelSizeOverrides ?? {}).length;
  const matCount = Object.keys(mod.panelMaterialOverrides ?? {}).length;
  const edgeCount = Object.keys(mod.manualEdgeOverrides ?? {}).length;
  const deletedCount = mod.deletedPanelLocalIds?.length ?? 0;
  const notchCount = mod.manualNotchPairs?.length ?? 0;
  const ledCount = Object.values(mod.panelLedGrooves ?? {}).reduce(
    (sum, list) => sum + list.length,
    0,
  );
  const clonedCount = mod.clonedPanels?.length ?? 0;
  return (
    posCount +
    contourCount +
    sizeCount +
    matCount +
    edgeCount +
    deletedCount +
    notchCount +
    ledCount +
    clonedCount +
    manualOpsCount
  );
}

function hasPanelOverrides(
  mod: CabinetModule,
  localId: string,
  panelManualOpsCount: number,
): boolean {
  return Boolean(
    mod.panelPositionOverrides?.[localId] ||
      mod.panelContourOverrides?.[localId] ||
      mod.panelSizeOverrides?.[localId] ||
      mod.panelMaterialOverrides?.[localId] ||
      mod.manualEdgeOverrides?.[localId] ||
      (mod.panelLedGrooves?.[localId]?.length ?? 0) > 0 ||
      panelManualOpsCount > 0,
  );
}

export function ModelingTab({
  pane,
  room,
  onChangeRoom,
  modules,
  activeModule,
  onSelectModule,
  onOpenModuleLibrary,
  onOpenCustomBlockBuilder,
  onOpenKitchenBuilder,
  onDuplicateModule,
  onDeleteModule,
  onUpdateActiveModule,
  onApplyRearWallGapAll,
  onHidePanel,
  hideShortcutLabel,
  onAutoPackLine,
  onOpenAlignPanel,
  onTogglePointSnapMode,
  pointSnapMode,
  projectMaterials,
  selectedPanel,
  selectedPanels = [],
  multiSelectMode = false,
  onToggleMultiSelectMode,
  onToggleSelectPanelId,
  onDeletePanels,
  onDuplicatePanel,
  onRestoreDeletedPanels,
  onApplyManualNotchToSelected,
  onApplyTargetedJoineryToSelected,
  customConnectors = [],
  onSelectPanel,
  onOpenDeepEditor,
  onOpenCompartmentEditor,
  onRequestOversizeSplit,
  onCommitModuleDimensions,
  onOpenPanelContourEditor,
  onOpenProjectCatalog,
  showEdgeBanding3D,
  onToggleEdgeBanding3D,
  onResetSinglePanel,
  onResetModuleOverrides,
  selectedPanelManualOpsCount,
  activeModuleManualOpsCount,
  activeModulePanels = [],
  joineryRules = DEFAULT_JOINERY_RULES,
  onChangeJoineryRules,
}: ModelingTabProps) {
  const [roomOpen, setRoomOpen] = useState(false);
  const [positionOpen, setPositionOpen] = useState(false);
  const [structureOpen, setStructureOpen] = useState(false);
  const [rearGapBatch, setRearGapBatch] = useState(0);
  const [quickConnector, setQuickConnector] =
    useState<JoineryConnectorType>('cam_dowel');
  const [quickNotchRelief, setQuickNotchRelief] =
    useState<NotchCornerRelief>('dogbone');
  const [quickActionToast, setQuickActionToast] = useState<string | null>(null);
  const [drawerConfigOpen, setDrawerConfigOpen] = useState(false);
  const [doorModalOpen, setDoorModalOpen] = useState(false);
  const [doorModalTab, setDoorModalTab] = useState<DoorHardwareTab>('door');

  const hingeAvoidanceSummary = useMemo(() => {
    const reports = analyzeDoorHingeShelfAvoidance(
      activeModulePanels,
      joineryRules,
    );
    const shifted = reports.reduce((s, r) => s + r.shiftedCount, 0);
    const colliding = reports.reduce((s, r) => s + r.collisionCount, 0);
    const total = reports.reduce((s, r) => s + r.hinges.length, 0);
    return {doors: reports.length, shifted, colliding, total};
  }, [activeModulePanels, joineryRules]);

  const detectedMultiPairs = useMemo(
    () => (selectedPanels.length >= 2 ? detectJoinablePairs(selectedPanels) : []),
    [selectedPanels],
  );

  const activeOversizeAnalysis = useMemo(() => {
    if (!activeModule) return null;
    return analyzeModuleOversize(
      activeModule.config,
      room,
      projectMaterials,
      STANDARD_SHEET_LENGTH_MM,
      STANDARD_SHEET_WIDTH_MM,
    );
  }, [activeModule, room, projectMaterials]);

  const inputCls =
    'w-full rounded-md border border-white/[0.1] bg-[#1B1F2B] px-2 py-1.5 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none';
  const selectCls =
    'w-full rounded-md border border-white/[0.1] bg-[#1B1F2B] px-2 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none';

  // ==================== LEFT FLOATING PANEL: OUTLINER + ROOM ====================
  if (pane === 'left') {
    return (
      <div className="divide-y divide-white/[0.08] text-slate-200">
        {/* Scene Outliner */}
        <section className="p-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Danh sách khối ({modules.length})
            </h2>
          </div>

          <div className="mb-1.5 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onOpenModuleLibrary}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-500"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Thư viện</span>
            </button>
            <button
              type="button"
              onClick={onOpenCustomBlockBuilder}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#1B1F2B] px-2.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-blue-400/50 hover:bg-blue-500/15 hover:text-blue-200"
            >
              <Sparkles className="h-3.5 w-3.5 text-blue-400" />
              <span>Khối tự do</span>
            </button>
          </div>
          {onOpenKitchenBuilder && (
            <button
              type="button"
              onClick={onOpenKitchenBuilder}
              className="mb-3 flex w-full items-center justify-between gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-2 text-left transition-colors hover:border-emerald-400/60 hover:bg-emerald-500/15"
            >
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-emerald-200">
                  Dựng Hệ Tủ Bếp Tự Động
                </div>
                <div className="truncate text-[10px] text-slate-400">
                  Chữ I · Chữ L · Chữ U · Kịch trần 2 tầng
                </div>
              </div>
              <Layers className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            </button>
          )}

          {modules.length === 0 ? (
            <div className="rounded-lg border border-dashed border-white/[0.12] bg-[#0F131C] p-4 text-center">
              <div className="text-xs font-medium text-slate-300">
                Chưa có khối tủ nào
              </div>
              <div className="mt-1 text-[11px] leading-relaxed text-slate-500">
                Mở Thư viện để thả nhanh module hoặc tạo Khối tự do / Khung trống.
              </div>
            </div>
          ) : (
            <div className="max-h-[340px] space-y-1.5 overflow-y-auto pr-0.5">
              {modules.map((m) => {
                const isActive = activeModule?.id === m.id;
                const ovCount = countModuleOverrides(m, 0);
                return (
                  <div
                    key={m.id}
                    onClick={() => onSelectModule(m.id)}
                    className={`group flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition-colors ${
                      isActive
                        ? 'border-blue-500/60 bg-blue-500/15'
                        : 'border-white/[0.06] bg-[#181C27]/70 hover:border-white/[0.14] hover:bg-[#1E2332]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`font-mono text-[11px] font-bold ${
                            isActive ? 'text-blue-300' : 'text-slate-300'
                          }`}
                        >
                          {m.code}
                        </span>
                        <span className="truncate text-xs font-medium text-slate-100">
                          {m.label}
                        </span>
                        {ovCount > 0 && (
                          <span
                            title={`Có ${ovCount} tùy chỉnh riêng trên các tấm`}
                            className="shrink-0 font-mono text-[10px] text-amber-400"
                          >
                            *{ovCount}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
                        {m.config.width}×{m.config.height}×{m.config.depth} · X:
                        {m.offsetX} Y:{m.elevationY}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-0.5 opacity-80 group-hover:opacity-100">
                      <button
                        type="button"
                        title="Nhân bản khối"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDuplicateModule(m.id);
                        }}
                        className="rounded p-1 text-slate-400 hover:bg-white/[0.1] hover:text-slate-100"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        title="Xóa khối"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteModule(m.id);
                        }}
                        className="rounded p-1 text-slate-400 hover:bg-red-500/20 hover:text-red-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Quick Spatial Actions */}
          {modules.length > 0 && (
            <div className="mt-2.5 grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={onAutoPackLine}
                disabled={modules.length < 2}
                title="Ghép khít toàn bộ dãy tủ liên tiếp"
                className="flex items-center justify-center gap-1 rounded-md border border-white/[0.08] bg-[#1B1F2B] px-2 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-white/[0.1] disabled:opacity-35"
              >
                <Magnet className="h-3 w-3 text-emerald-400" />
                <span>Ghép dãy</span>
              </button>
              <button
                type="button"
                onClick={onOpenAlignPanel}
                title="Mở bảng căn chỉnh Align"
                className="flex items-center justify-center gap-1 rounded-md border border-white/[0.08] bg-[#1B1F2B] px-2 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-white/[0.1]"
              >
                <AlignHorizontalJustifyStart className="h-3 w-3 text-blue-400" />
                <span>Align</span>
              </button>
              <button
                type="button"
                onClick={onTogglePointSnapMode}
                title="Bắt điểm 2 chạm"
                className={`flex items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-[11px] font-medium ${
                  pointSnapMode
                    ? 'border-blue-500 bg-blue-600 text-white'
                    : 'border-white/[0.08] bg-[#1B1F2B] text-slate-300 hover:bg-white/[0.1]'
                }`}
              >
                <Crosshair className="h-3 w-3" />
                <span>Điểm</span>
              </button>
            </div>
          )}
        </section>

        {/* Collapsible Room & Walls Section */}
        <section className="p-3.5">
          <button
            type="button"
            onClick={() => setRoomOpen((v) => !v)}
            className="flex w-full items-center justify-between text-left"
          >
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Home className="h-3.5 w-3.5 text-slate-400" />
              <span>Phòng & Màu tường</span>
            </span>
            <span className="flex items-center gap-1 font-mono text-[10px] text-slate-500 tabular-nums">
              {room.width}×{room.ceilingHeight}
              {roomOpen ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </span>
          </button>

          {roomOpen && (
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-3 gap-1.5">
                <label className="block">
                  <span className="mb-1 block text-[10px] text-slate-400">
                    Rộng (mm)
                  </span>
                  <NumericInput
                    value={room.width}
                    min={1000}
                    max={15000}
                    step={100}
                    onChange={(width) => onChangeRoom({...room, width})}
                    className={inputCls}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] text-slate-400">
                    Trần (mm)
                  </span>
                  <NumericInput
                    value={room.ceilingHeight}
                    min={1800}
                    max={5000}
                    step={100}
                    onChange={(ceilingHeight) =>
                      onChangeRoom({...room, ceilingHeight})
                    }
                    className={inputCls}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] text-slate-400">
                    Sâu (mm)
                  </span>
                  <NumericInput
                    value={room.depth}
                    min={1000}
                    max={10000}
                    step={100}
                    onChange={(depth) => onChangeRoom({...room, depth})}
                    className={inputCls}
                  />
                </label>
              </div>

              {/* Rear wall clearance batch */}
              <div className="rounded-lg border border-white/[0.07] bg-[#0F131C] p-2">
                <div className="mb-1.5 text-[10px] font-medium text-slate-400">
                  Khoảng hở tường sau (Tất cả tủ)
                </div>
                <div className="flex items-center gap-1.5">
                  <NumericInput
                    value={rearGapBatch}
                    min={0}
                    max={600}
                    step={5}
                    onChange={setRearGapBatch}
                    className={inputCls}
                  />
                  <button
                    type="button"
                    disabled={modules.length === 0}
                    onClick={() => onApplyRearWallGapAll(rearGapBatch)}
                    className="shrink-0 rounded-md bg-white/[0.1] px-2.5 py-1.5 text-[11px] font-medium text-slate-100 hover:bg-white/[0.18] disabled:opacity-35"
                  >
                    Áp dụng
                  </button>
                </div>
              </div>

              {/* Wall Color Swatches */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[10px] text-slate-400">
                  <span>Màu tường</span>
                  <input
                    type="color"
                    value={room.wallColor ?? '#272E3D'}
                    onChange={(e) =>
                      onChangeRoom({...room, wallColor: e.target.value})
                    }
                    className="h-4 w-6 cursor-pointer rounded border border-white/20 bg-transparent"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {WALL_COLOR_SWATCHES.map((sw) => {
                    const active =
                      (room.wallColor ?? '#272E3D').toLowerCase() ===
                      sw.hex.toLowerCase();
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.label}
                        onClick={() =>
                          onChangeRoom({...room, wallColor: sw.hex})
                        }
                        className={`h-5 w-5 rounded-md border transition-transform ${
                          active
                            ? 'scale-110 border-blue-400 ring-2 ring-blue-500/40'
                            : 'border-white/20 hover:scale-105'
                        }`}
                        style={{backgroundColor: sw.hex}}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Floor Color Swatches */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[10px] text-slate-400">
                  <span>Màu sàn</span>
                  <input
                    type="color"
                    value={room.floorColor ?? '#1A1F2B'}
                    onChange={(e) =>
                      onChangeRoom({...room, floorColor: e.target.value})
                    }
                    className="h-4 w-6 cursor-pointer rounded border border-white/20 bg-transparent"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {FLOOR_COLOR_SWATCHES.map((sw) => {
                    const active =
                      (room.floorColor ?? '#1A1F2B').toLowerCase() ===
                      sw.hex.toLowerCase();
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.label}
                        onClick={() =>
                          onChangeRoom({...room, floorColor: sw.hex})
                        }
                        className={`h-5 w-5 rounded-md border transition-transform ${
                          active
                            ? 'scale-110 border-blue-400 ring-2 ring-blue-500/40'
                            : 'border-white/20 hover:scale-105'
                        }`}
                        style={{backgroundColor: sw.hex}}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    );
  }

  // ==================== RIGHT FLOATING PANEL: INSPECTOR + RESET CONTROLS ====================
  if (!activeModule) {
    return (
      <div className="p-5 text-center text-slate-400">
        <Sliders className="mx-auto mb-2 h-6 w-6 text-slate-600" />
        <div className="text-xs font-semibold text-slate-300">
          Chưa chọn khối tủ
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
          Thêm một khối từ thư viện hoặc chọn trực tiếp trên 3D để hiệu chỉnh thông số.
        </p>
      </div>
    );
  }

  const cfg = activeModule.config;
  const columns = resolveModuleColumns(cfg);

  const updateCfg = (patch: Partial<CabinetConfig>) => {
    onUpdateActiveModule({
      ...activeModule,
      config: {...cfg, ...patch},
    });
  };

  const commitCfgDim = (patch: Partial<CabinetConfig>) => {
    onCommitModuleDimensions?.({
      ...activeModule,
      config: {...cfg, ...patch},
    });
  };

  const handleChangeBayCount = (nextCount: number) => {
    const safe = Math.max(1, Math.min(4, Math.round(nextCount)));
    const nextCols = Array.from({length: safe}, (_, idx) => {
      const existing = columns[idx];
      if (existing) return existing;
      return createDefaultColumn(idx, {
        label: `Khoang ${idx + 1}`,
        shelfCount: cfg.shelfCount,
        drawerCount: 0,
        doorMode: cfg.doorSwing,
      });
    });
    updateCfg({columns: nextCols});
  };

  const handleChangeAllShelves = (shelfCount: number) => {
    const nextCols = columns.map((c) => ({...c, shelfCount}));
    updateCfg({shelfCount, columns: nextCols});
  };

  const handleChangeAllDrawers = (drawerCount: number) => {
    const nextCols = columns.map((c, idx) =>
      idx === 0 ? {...c, drawerCount} : c,
    );
    updateCfg({drawerCount, columns: nextCols});
  };

  const handleChangeAllDrawerCols = (drawerCols: number) => {
    const safeCols = Math.max(1, Math.min(4, Math.round(drawerCols)));
    const nextCols = columns.map((c, idx) =>
      idx === 0 || c.drawerCount > 0 ? {...c, drawerCols: safeCols} : c,
    );
    updateCfg({drawerCols: safeCols, columns: nextCols});
  };

  const handleChangeDrawerSplitMode = (drawerSplitMode: DrawerSplitMode) => {
    const nextCols = columns.map((c, idx) =>
      idx === 0 || c.drawerCount > 0 ? {...c, drawerSplitMode} : c,
    );
    updateCfg({drawerSplitMode, columns: nextCols});
  };

  const handleChangeAllDoors = (doorSwing: DoorSwingType) => {
    const nextCols = columns.map((c) => ({...c, doorMode: doorSwing}));
    updateCfg({doorSwing, columns: nextCols});
  };

  const handleChangeDoorOverlay = (doorOverlay: DoorOverlayType) => {
    const nextCols = columns.map((c) => ({...c, doorOverlay: undefined}));
    const mappedDrawerMount = mapDoorOverlayToDrawerMount(doorOverlay);
    const nextAttachments = cfg.spaceAttachments?.map((a) => ({
      ...a,
      doorOverlay,
      drawerFrontStyle:
        a.drawerFrontStyle === 'inner_hidden'
          ? 'inner_hidden'
          : mappedDrawerMount,
    }));
    updateCfg({
      doorOverlay,
      columns: nextCols,
      ...(nextAttachments ? {spaceAttachments: nextAttachments} : {}),
    });
  };

  const moduleOverrideCount = countModuleOverrides(
    activeModule,
    activeModuleManualOpsCount,
  );

  const selectedLocalId = selectedPanel?.localId ?? null;
  const selectedIsInActive =
    selectedPanel && selectedPanel.moduleId === activeModule.id;
  const selectedHasOverride =
    selectedIsInActive && selectedLocalId
      ? hasPanelOverrides(
          activeModule,
          selectedLocalId,
          selectedPanelManualOpsCount,
        )
      : false;

  const updateSelectedPanelEdge = (
    side: keyof EdgeBanding,
    val: number,
  ) => {
    if (!selectedPanel || !selectedIsInActive) return;
    const prev = activeModule.manualEdgeOverrides?.[selectedPanel.localId] ?? {
      ...selectedPanel.edgeBanding,
    };
    onUpdateActiveModule({
      ...activeModule,
      manualEdgeOverrides: {
        ...(activeModule.manualEdgeOverrides ?? {}),
        [selectedPanel.localId]: {...prev, [side]: val},
      },
    });
  };

  const updateSelectedPanelMaterial = (matId: string) => {
    if (!selectedPanel || !selectedIsInActive) return;
    const nextMap = {...(activeModule.panelMaterialOverrides ?? {})};
    if (!matId) {
      delete nextMap[selectedPanel.localId];
    } else {
      nextMap[selectedPanel.localId] = matId;
    }
    onUpdateActiveModule({
      ...activeModule,
      panelMaterialOverrides: nextMap,
    });
  };

  const thickMaterials = projectMaterials.filter((m) => m.thickness >= 15);
  const swatchMaterials =
    thickMaterials.length > 0 ? thickMaterials : projectMaterials;

  return (
    <div className="divide-y divide-white/[0.08] text-slate-200">
      {/* MULTI-PANEL SELECTION ACTION CARD (2+ PANELS OR MULTI-SELECT MODE) */}
      {(selectedPanels.length >= 2 || multiSelectMode) && (
        <section className="space-y-2.5 bg-cyan-500/[0.08] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
              <Layers className="h-3.5 w-3.5" />
              <span>Chọn nhiều chi tiết ({selectedPanels.length})</span>
            </span>
            <div className="flex items-center gap-1">
              {onToggleMultiSelectMode && (
                <button
                  type="button"
                  onClick={onToggleMultiSelectMode}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                    multiSelectMode
                      ? 'bg-cyan-500 text-slate-950'
                      : 'bg-white/[0.08] text-slate-300 hover:bg-white/[0.15]'
                  }`}
                >
                  {multiSelectMode ? 'Đang bật chọn nhiều' : 'Chọn nhiều'}
                </button>
              )}
              {selectedPanels.length > 0 && (
                <button
                  type="button"
                  onClick={() => onSelectPanel(null)}
                  className="rounded px-1.5 py-0.5 text-[10px] text-slate-400 hover:bg-white/[0.08] hover:text-slate-100"
                >
                  Xóa chọn
                </button>
              )}
            </div>
          </div>

          {selectedPanels.length < 2 ? (
            <p className="text-[10px] text-slate-300">
              Click chọn thêm chi tiết thứ 2 trên mô hình 3D (hoặc giữ{' '}
              <kbd className="rounded bg-white/[0.1] px-1 font-mono text-[9px]">
                Ctrl/Shift
              </kbd>{' '}
              + Click) để khấu âm dương hoặc gắn liên kết CNC trực tiếp.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-1">
                {selectedPanels.map((sp) => (
                  <span
                    key={sp.id}
                    className="inline-flex items-center gap-1 rounded border border-cyan-400/35 bg-[#121620] px-1.5 py-0.5 text-[10px] text-cyan-200"
                  >
                    <span className="font-mono font-bold">{sp.code}</span>
                    <span className="max-w-[90px] truncate text-slate-300">
                      {sp.name}
                    </span>
                    {onToggleSelectPanelId && (
                      <button
                        type="button"
                        onClick={() => onToggleSelectPanelId(sp.id)}
                        className="text-slate-400 hover:text-white"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    )}
                  </span>
                ))}
              </div>

              <div className="rounded bg-[#10141E] px-2 py-1 text-[10px] text-slate-300">
                {detectedMultiPairs.length > 0 ? (
                  <span className="text-emerald-300">
                    ✓ Phát hiện <strong>{detectedMultiPairs.length}</strong> cặp
                    giao / tiếp xúc vuông góc hợp lệ
                  </span>
                ) : (
                  <span className="text-amber-300">
                    Chưa thấy cặp tấm vuông góc nào tiếp xúc hoặc giao nhau
                  </span>
                )}
              </div>

              {/* 1-click Khấu âm dương for 2+ selected panels */}
              {onApplyManualNotchToSelected && (
                <div className="space-y-1.5 rounded-md border border-white/[0.08] bg-[#10141E] p-2">
                  <div className="flex items-center justify-between text-[10px] font-semibold text-slate-200">
                    <span className="flex items-center gap-1">
                      <Scissors className="h-3 w-3 text-amber-400" />
                      <span>Khấu âm dương (Mộng / Giao chéo)</span>
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <select
                      value={quickNotchRelief}
                      onChange={(e) =>
                        setQuickNotchRelief(e.target.value as NotchCornerRelief)
                      }
                      className="h-7 flex-1 rounded border border-white/[0.1] bg-[#151924] px-1.5 text-[10px] text-slate-100"
                    >
                      <option value="dogbone">Khử góc Dogbone Ø6</option>
                      <option value="tbone">Khử góc T-Bone Ø6</option>
                      <option value="none">Góc vuông (không khử)</option>
                    </select>
                    <button
                      type="button"
                      disabled={detectedMultiPairs.length === 0}
                      onClick={() => {
                        const res = onApplyManualNotchToSelected(
                          selectedPanels.map((p) => p.id),
                          quickNotchRelief,
                          6,
                          0.4,
                        );
                        setQuickActionToast(
                          res.created > 0
                            ? `Đã tạo khấu âm dương cho ${res.created} cặp tấm`
                            : 'Không có cặp tấm vuông góc hợp lệ',
                        );
                      }}
                      className="h-7 shrink-0 rounded bg-amber-500/25 px-2.5 text-[10px] font-semibold text-amber-200 ring-1 ring-amber-400/40 hover:bg-amber-500/35 disabled:opacity-40"
                    >
                      Khấu ngay
                    </button>
                  </div>
                </div>
              )}

              {/* 1-click Targeted Joinery for 2+ selected panels */}
              {onApplyTargetedJoineryToSelected && (
                <div className="space-y-1.5 rounded-md border border-white/[0.08] bg-[#10141E] p-2">
                  <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-200">
                    <Link2 className="h-3 w-3 text-blue-400" />
                    <span>Gắn liên kết CNC giữa các tấm chọn</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <select
                      value={quickConnector}
                      onChange={(e) =>
                        setQuickConnector(e.target.value as JoineryConnectorType)
                      }
                      className="h-7 flex-1 rounded border border-white/[0.1] bg-[#151924] px-1.5 text-[10px] text-slate-100"
                    >
                      {(
                        Object.keys(
                          JOINERY_CONNECTORS,
                        ) as BuiltinJoineryConnectorType[]
                      ).map((k) => (
                        <option key={k} value={k}>
                          {JOINERY_CONNECTORS[k].label}
                        </option>
                      ))}
                      {customConnectors.map((cc) => (
                        <option key={cc.id} value={cc.id}>
                          ★ {cc.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={detectedMultiPairs.length === 0}
                      onClick={() => {
                        const res = onApplyTargetedJoineryToSelected(
                          selectedPanels.map((p) => p.id),
                          quickConnector,
                        );
                        setQuickActionToast(
                          res.created > 0
                            ? `Đã gắn liên kết CNC cho ${res.created} cặp tấm`
                            : 'Không có cặp tấm tiếp xúc hợp lệ',
                        );
                      }}
                      className="h-7 shrink-0 rounded bg-blue-600 px-2.5 text-[10px] font-semibold text-white hover:bg-blue-500 disabled:opacity-40"
                    >
                      Gắn ngay
                    </button>
                  </div>
                </div>
              )}

              {quickActionToast && (
                <div className="flex items-center justify-between rounded bg-emerald-500/15 px-2 py-1 text-[10px] text-emerald-300">
                  <span>{quickActionToast}</span>
                  <button
                    type="button"
                    onClick={() => setQuickActionToast(null)}
                    className="text-emerald-200 hover:text-white"
                  >
                    ×
                  </button>
                </div>
              )}

              {onDeletePanels && (
                <button
                  type="button"
                  onClick={() => onDeletePanels(selectedPanels.map((p) => p.id))}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md border border-red-500/35 bg-red-500/12 px-2.5 py-1.5 text-[11px] font-semibold text-red-300 hover:bg-red-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Xóa {selectedPanels.length} chi tiết đang chọn (Del)</span>
                </button>
              )}
            </>
          )}
        </section>
      )}

      {/* SELECTED PANEL INSPECTOR */}
      {selectedPanel && selectedIsInActive && selectedPanels.length <= 1 && (
        <section className="bg-blue-500/[0.07] p-3.5">
          <div className="mb-2 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-xs font-bold text-blue-400">
                  {selectedPanel.code}
                </span>
                <span className="truncate text-xs font-semibold text-slate-100">
                  {selectedPanel.name}
                </span>
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
                Thành phẩm {selectedPanel.finishedLength}×
                {selectedPanel.finishedWidth} · Dày {selectedPanel.thickness}mm
              </div>
            </div>
            <div className="flex items-center gap-1">
              {onToggleMultiSelectMode && (
                <button
                  type="button"
                  onClick={onToggleMultiSelectMode}
                  title="Bật chọn thêm tấm khác để khấu âm dương hoặc gắn liên kết"
                  className="rounded border border-cyan-400/35 bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-300 hover:bg-cyan-500/25"
                >
                  + Chọn thêm
                </button>
              )}
              <button
                type="button"
                onClick={() => onSelectPanel(null)}
                className="rounded px-1.5 py-0.5 text-[10px] text-slate-400 hover:bg-white/[0.08] hover:text-slate-100"
              >
                Bỏ chọn
              </button>
            </div>
          </div>

          {/* Quick Actions Row: 2D Contour + Hide + Delete + Reset Single Panel */}
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onOpenPanelContourEditor(selectedPanel.localId)}
              className="flex flex-1 items-center justify-center gap-1 rounded-md bg-blue-600 px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-500"
            >
              <PenTool className="h-3 w-3" />
              <span>Sửa 2D</span>
            </button>
            <button
              type="button"
              onClick={() => onHidePanel(selectedPanel.id)}
              title={`Ẩn tấm này (${hideShortcutLabel})`}
              className="flex items-center gap-1 rounded-md border border-white/[0.1] bg-[#1B1F2B] px-2 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-white/[0.1]"
            >
              <EyeOff className="h-3 w-3" />
              <span>Ẩn</span>
            </button>
            {onDeletePanels && (
              <button
                type="button"
                onClick={() => onDeletePanels([selectedPanel.id])}
                title="Xóa chi tiết này (Phím Delete — hoàn tác bằng Ctrl+Z)"
                className="flex items-center gap-1 rounded-md border border-red-500/35 bg-red-500/12 px-2 py-1.5 text-[11px] font-semibold text-red-300 hover:bg-red-500/25"
              >
                <Trash2 className="h-3 w-3" />
                <span>Xóa (Del)</span>
              </button>
            )}
            <button
              type="button"
              disabled={!selectedHasOverride}
              onClick={() =>
                onResetSinglePanel(activeModule.id, selectedPanel.localId)
              }
              title={
                selectedHasOverride
                  ? 'Đặt lại toàn bộ chỉnh sửa của tấm này (vị trí, biên dạng 2D, vật liệu, dán cạnh, khoan thủ công)'
                  : 'Tấm đang ở trạng thái mặc định'
              }
              className={`flex items-center gap-1 rounded-md border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                selectedHasOverride
                  ? 'border-amber-400/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                  : 'cursor-not-allowed border-white/[0.06] bg-white/[0.03] text-slate-600'
              }`}
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          </div>

          {/* Quick Per-Panel Size Editing (L × W × T) */}
          {(() => {
            const sizeOv =
              activeModule.panelSizeOverrides?.[selectedPanel.localId];
            const curL = Math.round(
              sizeOv?.lengthMm ?? selectedPanel.finishedLength,
            );
            const curW = Math.round(
              sizeOv?.widthMm ?? selectedPanel.finishedWidth,
            );
            const curT =
              Math.round(
                (sizeOv?.thicknessMm ?? selectedPanel.thickness) * 10,
              ) / 10;

            const patchPanelSize = (partial: Partial<PanelSizeOverride>) => {
              const nextOv: PanelSizeOverride = {
                lengthMm: sizeOv?.lengthMm ?? selectedPanel.finishedLength,
                widthMm: sizeOv?.widthMm ?? selectedPanel.finishedWidth,
                thicknessMm: sizeOv?.thicknessMm ?? selectedPanel.thickness,
                anchorU: sizeOv?.anchorU ?? 'center',
                anchorV: sizeOv?.anchorV ?? 'center',
                ...partial,
              };
              onUpdateActiveModule({
                ...activeModule,
                panelSizeOverrides: {
                  ...(activeModule.panelSizeOverrides ?? {}),
                  [selectedPanel.localId]: nextOv,
                },
              });
            };

            const resetPanelSize = () => {
              const next = {...(activeModule.panelSizeOverrides ?? {})};
              delete next[selectedPanel.localId];
              onUpdateActiveModule({
                ...activeModule,
                panelSizeOverrides:
                  Object.keys(next).length > 0 ? next : undefined,
              });
            };

            return (
              <div className="mb-2.5 rounded-md border border-emerald-500/25 bg-emerald-500/[0.06] p-2">
                <div className="mb-1.5 flex items-center justify-between text-[10px]">
                  <span className="font-semibold text-emerald-300">
                    Kích thước tấm (mm)
                  </span>
                  {selectedPanel.hasManualSize && (
                    <button
                      type="button"
                      onClick={resetPanelSize}
                      className="text-amber-300 hover:underline"
                    >
                      KT gốc
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <div>
                    <span className="mb-0.5 block text-[9px] text-slate-400">
                      Dài (L)
                    </span>
                    <NumericInput
                      value={curL}
                      min={30}
                      max={3600}
                      step={1}
                      onChange={(v) => patchPanelSize({lengthMm: v})}
                      className="h-7 w-full rounded border border-white/[0.1] bg-[#121620] px-1.5 font-mono text-[11px] tabular-nums text-slate-100 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <span className="mb-0.5 block text-[9px] text-slate-400">
                      Rộng (W)
                    </span>
                    <NumericInput
                      value={curW}
                      min={30}
                      max={2440}
                      step={1}
                      onChange={(v) => patchPanelSize({widthMm: v})}
                      className="h-7 w-full rounded border border-white/[0.1] bg-[#121620] px-1.5 font-mono text-[11px] tabular-nums text-slate-100 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <span className="mb-0.5 block text-[9px] text-slate-400">
                      Dày (T)
                    </span>
                    <NumericInput
                      value={curT}
                      min={3}
                      max={60}
                      step={0.5}
                      onChange={(v) => patchPanelSize({thicknessMm: v})}
                      className="h-7 w-full rounded border border-white/[0.1] bg-[#121620] px-1.5 font-mono text-[11px] tabular-nums text-slate-100 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Panel Material Override */}
          <div className="mb-2.5">
            <div className="mb-1 flex items-center justify-between text-[10px] text-slate-400">
              <span>Vật liệu riêng cho tấm</span>
              <button
                type="button"
                onClick={onOpenProjectCatalog}
                className="text-blue-400 hover:text-blue-300"
              >
                + Kho ván
              </button>
            </div>
            <select
              value={
                activeModule.panelMaterialOverrides?.[selectedPanel.localId] ??
                ''
              }
              onChange={(e) => updateSelectedPanelMaterial(e.target.value)}
              className={selectCls}
            >
              <option value="">
                Mặc định theo tủ ({selectedPanel.materialLabel})
              </option>
              {projectMaterials.map((mat) => (
                <option key={mat.id} value={mat.id}>
                  {mat.code} · {mat.shortLabel} ({mat.thickness}mm)
                </option>
              ))}
            </select>
          </div>

          {/* 4-Edge Banding Controls */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-[10px] text-slate-400">
              <span>Chỉ dán cạnh (mm)</span>
              <label className="flex cursor-pointer items-center gap-1 text-slate-300">
                <input
                  type="checkbox"
                  checked={showEdgeBanding3D}
                  onChange={(e) => onToggleEdgeBanding3D(e.target.checked)}
                  className="accent-blue-500"
                />
                <span>Hiện 3D</span>
              </label>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  {side: 'top', label: 'Trên'},
                  {side: 'bottom', label: 'Dưới'},
                  {side: 'left', label: 'Trái'},
                  {side: 'right', label: 'Phải'},
                ] as const
              ).map(({side, label}) => (
                <div key={side}>
                  <div className="mb-0.5 text-center text-[10px] text-slate-500">
                    {label}
                  </div>
                  <select
                    value={selectedPanel.edgeBanding[side]}
                    onChange={(e) =>
                      updateSelectedPanelEdge(side, Number(e.target.value))
                    }
                    className="w-full rounded border border-white/[0.1] bg-[#1B1F2B] px-1 py-1 text-center font-mono text-[11px] text-slate-100"
                  >
                    <option value={0}>0</option>
                    <option value={0.4}>0.4</option>
                    <option value={1}>1.0</option>
                    <option value={2}>2.0</option>
                  </select>
                </div>
              ))}
            </div>
          </div>

          {/* Tạo rãnh LED âm tấm & Sao chép tấm */}
          <PanelLedAndCopyPanel
            panel={selectedPanel}
            module={activeModule}
            onUpdateGrooves={(nextGrooves) => {
              const nextMap = {...(activeModule.panelLedGrooves ?? {})};
              if (nextGrooves.length > 0) {
                nextMap[selectedPanel.localId] = nextGrooves;
              } else {
                delete nextMap[selectedPanel.localId];
              }
              onUpdateActiveModule({
                ...activeModule,
                panelLedGrooves:
                  Object.keys(nextMap).length > 0 ? nextMap : undefined,
              });
            }}
            onDuplicatePanel={(req) => {
              onDuplicatePanel?.(selectedPanel, req);
            }}
          />
        </section>
      )}

      {/* ACTIVE MODULE HEADER + RESET ALL MODULE OVERRIDES */}
      <section className="p-3.5">
        <div className="mb-2.5 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-xs font-bold text-blue-400">
                {activeModule.code}
              </span>
              <h3 className="truncate text-xs font-semibold text-slate-100">
                {activeModule.label}
              </h3>
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
              {cfg.width}×{cfg.height}×{cfg.depth} mm · Y:{activeModule.elevationY}
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenDeepEditor}
            className="flex shrink-0 items-center gap-1 rounded-md bg-blue-600/20 px-2 py-1 text-[11px] font-semibold text-blue-300 ring-1 ring-blue-400/35 hover:bg-blue-600/30"
          >
            <Sparkles className="h-3 w-3" />
            <span>Studio</span>
          </button>
        </div>

        {/* Restore Deleted Panels Bar */}
        {(activeModule.deletedPanelLocalIds?.length ?? 0) > 0 &&
          onRestoreDeletedPanels && (
            <div className="mb-2.5 flex items-center justify-between gap-2 rounded-lg border border-red-400/30 bg-red-500/10 px-2.5 py-2">
              <span className="text-[11px] text-red-200">
                Đã xóa{' '}
                <strong className="font-mono">
                  {activeModule.deletedPanelLocalIds!.length}
                </strong>{' '}
                chi tiết
              </span>
              <button
                type="button"
                onClick={() => onRestoreDeletedPanels(activeModule.id)}
                className="flex shrink-0 items-center gap-1 rounded-md bg-red-500/20 px-2 py-1 text-[11px] font-semibold text-red-100 ring-1 ring-red-400/40 hover:bg-red-500/30"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Khôi phục</span>
              </button>
            </div>
          )}

        {/* Reset Entire Module Overrides Action */}
        {moduleOverrideCount > 0 && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-amber-400/25 bg-amber-500/10 px-2.5 py-2">
            <span className="text-[11px] text-amber-200">
              Khối có <strong className="font-mono">{moduleOverrideCount}</strong>{' '}
              chỉnh sửa tấm
            </span>
            <button
              type="button"
              onClick={() => onResetModuleOverrides(activeModule.id)}
              className="flex shrink-0 items-center gap-1 rounded-md bg-amber-500/20 px-2 py-1 text-[11px] font-semibold text-amber-200 ring-1 ring-amber-400/40 hover:bg-amber-500/30"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset cả khối</span>
            </button>
          </div>
        )}

        {/* Oversize 1220x2440 Standard Sheet Banner (includes wide+tall back panel detection) */}
        {activeOversizeAnalysis?.isOversize && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-200">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span className="truncate">
                  Vượt khổ ván chuẩn {STANDARD_SHEET_WIDTH_MM}×
                  {STANDARD_SHEET_LENGTH_MM}
                </span>
              </div>
              {activeOversizeAnalysis.summaryReason && (
                <div className="mt-0.5 truncate text-[10px] text-amber-300/85">
                  {activeOversizeAnalysis.summaryReason}
                </div>
              )}
            </div>
            {onRequestOversizeSplit && (
              <button
                type="button"
                onClick={() => onRequestOversizeSplit(activeModule.id)}
                className="shrink-0 rounded-md bg-amber-500/25 px-2 py-1 text-[11px] font-semibold text-amber-100 ring-1 ring-amber-400/45 hover:bg-amber-500/35"
              >
                Tách khối
              </button>
            )}
          </div>
        )}

        {/* Primary Dimensions W x H x D */}
        <div className="grid grid-cols-3 gap-1.5">
          <label className="block">
            <span className="mb-1 block text-[10px] text-slate-400">
              Rộng (W)
            </span>
            <NumericInput
              value={cfg.width}
              min={150}
              max={12000}
              step={10}
              onChange={(width) => updateCfg({width})}
              onCommit={(width) => commitCfgDim({width})}
              className={inputCls}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[10px] text-slate-400">
              Cao (H)
            </span>
            <NumericInput
              value={cfg.height}
              min={200}
              max={6000}
              step={10}
              onChange={(height) => updateCfg({height})}
              onCommit={(height) => commitCfgDim({height})}
              className={inputCls}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[10px] text-slate-400">
              Sâu (D)
            </span>
            <NumericInput
              value={cfg.depth}
              min={150}
              max={2440}
              step={10}
              onChange={(depth) => updateCfg({depth})}
              onCommit={(depth) => commitCfgDim({depth})}
              className={inputCls}
            />
          </label>
        </div>

        {/* Manual Split Space & Per-Module Dimensioning Action */}
        {onRequestOversizeSplit && (
          <button
            type="button"
            onClick={() => onRequestOversizeSplit(activeModule.id)}
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md border border-blue-500/30 bg-blue-500/10 px-2.5 py-1.5 text-[11px] font-medium text-blue-300 transition-colors hover:bg-blue-500/20"
          >
            <SplitSquareHorizontal className="h-3.5 w-3.5" />
            <span>Tách khối & quy định kích thước từng module</span>
          </button>
        )}

        {/* Collapsible Position, Rotation & Plinth Group */}
        <div className="mt-2.5 border-t border-white/[0.07] pt-2.5">
          <button
            type="button"
            onClick={() => setPositionOpen((v) => !v)}
            className="flex w-full items-center justify-between text-left"
          >
            <span className="text-[11px] font-medium text-slate-300">
              Vị trí, Góc xoay &amp; Chân đế
            </span>
            <span className="flex items-center gap-1 font-mono text-[10px] text-slate-400 tabular-nums">
              X:{activeModule.offsetX} · Y:{activeModule.elevationY} · {activeModule.rotationY}°
              {positionOpen ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </span>
          </button>

          {positionOpen && (
            <div className="mt-2.5 space-y-2">
              <div className="grid grid-cols-3 gap-1.5">
                <label className="block">
                  <span className="mb-1 block text-[10px] text-slate-400">
                    Tọa độ X
                  </span>
                  <NumericInput
                    value={activeModule.offsetX}
                    min={0}
                    max={Math.max(0, room.width - 100)}
                    step={10}
                    onChange={(offsetX) =>
                      onUpdateActiveModule({...activeModule, offsetX})
                    }
                    className={inputCls}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] text-slate-400">
                    Cách sàn Y
                  </span>
                  <NumericInput
                    value={activeModule.elevationY}
                    min={0}
                    max={Math.max(0, room.ceilingHeight - 200)}
                    step={10}
                    onChange={(elevationY) =>
                      onUpdateActiveModule({...activeModule, elevationY})
                    }
                    className={inputCls}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] text-slate-400">
                    Cách tường Z
                  </span>
                  <NumericInput
                    value={activeModule.offsetZ}
                    min={0}
                    max={Math.max(0, room.depth - 150)}
                    step={5}
                    onChange={(offsetZ) =>
                      onUpdateActiveModule({...activeModule, offsetZ})
                    }
                    className={inputCls}
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <label className="block">
                  <span className="mb-1 block text-[10px] text-slate-400">
                    Góc xoay
                  </span>
                  <select
                    value={activeModule.rotationY}
                    onChange={(e) =>
                      onUpdateActiveModule({
                        ...activeModule,
                        rotationY: Number(e.target.value) as 0 | 90 | -90 | 180,
                      })
                    }
                    className={selectCls}
                  >
                    <option value={0}>0° (Nhìn trước)</option>
                    <option value={90}>90° (Xoay trái)</option>
                    <option value={-90}>-90° (Xoay phải)</option>
                    <option value={180}>180° (Quay sau)</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] text-slate-400">
                    Cao chân đế (mm)
                  </span>
                  <NumericInput
                    value={cfg.plinthHeight}
                    min={0}
                    max={250}
                    step={10}
                    onChange={(plinthHeight) =>
                      updateCfg({
                        plinthHeight,
                        baseStyle:
                          plinthHeight <= 0
                            ? 'none'
                            : cfg.baseStyle === 'legs'
                              ? 'legs'
                              : 'plinth',
                        ...(cfg.customShell
                          ? {
                              customShell: {
                                ...cfg.customShell,
                                plinth: plinthHeight > 0,
                              },
                            }
                          : {}),
                      })
                    }
                    className={inputCls}
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* COMPARTMENTS, DOORS & GROUPED MULTI-OPTION DIALOGS */}
      <section className="space-y-3 p-3.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-200">
            Khoang, Cánh &amp; Ngăn kéo
          </span>
          <span className="font-mono text-[10px] text-slate-400 tabular-nums">
            {columns.length} khoang · {cfg.shelfCount} đợt
          </span>
        </div>

        {/* Primary Quick Structure Counts */}
        <div className="grid grid-cols-3 gap-1.5">
          <label className="block">
            <span className="mb-1 block text-[10px] text-slate-400">
              Khoang dọc
            </span>
            <NumericInput
              value={columns.length}
              min={1}
              max={4}
              step={1}
              onChange={handleChangeBayCount}
              className={inputCls}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[10px] text-slate-400">
              Số đợt
            </span>
            <NumericInput
              value={cfg.shelfCount}
              min={0}
              max={10}
              step={1}
              onChange={handleChangeAllShelves}
              className={inputCls}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[10px] text-slate-400">
              Ngăn kéo
            </span>
            <NumericInput
              value={cfg.drawerCount}
              min={0}
              max={6}
              step={1}
              onChange={handleChangeAllDrawers}
              className={inputCls}
            />
          </label>
        </div>

        {/* Primary Quick Door Swing + Overlay */}
        <div className="grid grid-cols-2 gap-1.5">
          <label className="block">
            <span className="mb-1 block text-[10px] text-slate-400">
              Gắn cánh tủ
            </span>
            <select
              value={cfg.doorSwing}
              onChange={(e) =>
                handleChangeAllDoors(e.target.value as DoorSwingType)
              }
              className={selectCls}
            >
              {(Object.keys(DOOR_SWING_META) as DoorSwingType[]).map((dm) => (
                <option key={dm} value={dm}>
                  {DOOR_SWING_META[dm].label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[10px] text-slate-400">
              Kiểu trùm cánh
            </span>
            <select
              value={cfg.doorOverlay}
              onChange={(e) =>
                handleChangeDoorOverlay(e.target.value as DoorOverlayType)
              }
              className={selectCls}
            >
              <option value="full_overlay">Phủ ngoài</option>
              <option value="half_overlay">Nửa cạnh</option>
              <option value="inset">Lọt lòng</option>
            </select>
          </label>
        </div>

        {/* Grouped Multi-Option Card 1: Door Style, Handles, Shelf-Avoiding Hinges & Door Stopper */}
        {(() => {
          const ds: DoorStopperConfig = {
            ...DEFAULT_DOOR_STOPPER,
            ...(cfg.doorStopper ?? {}),
          };
          const styleLabel = DOOR_STYLE_META[cfg.doorStyle ?? 'flat'].label;
          const handleLabel = HANDLE_STYLE_META[cfg.handleStyle ?? 'bar'].label;
          const hingeAutoAvoid = joineryRules.hingeAutoAvoidShelves !== false;
          const openTab = (tab: DoorHardwareTab) => {
            setDoorModalTab(tab);
            setDoorModalOpen(true);
          };
          return (
            <div className="space-y-2 rounded-lg border border-white/[0.09] bg-[#10141E] p-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-slate-100">
                    Cánh, Tay nắm, Bản lề &amp; Chặn cánh
                  </div>
                  <div className="mt-0.5 text-[10px] leading-relaxed text-slate-400">
                    {styleLabel}
                    {(cfg.doorStyle ?? 'flat') === 'bevel_45'
                      ? ` (${cfg.bevel45GapMm ?? 22}mm)`
                      : ''}{' '}
                    · {handleLabel} ·{' '}
                    {hingeAutoAvoid ? (
                      <span className="text-emerald-400">
                        Bản lề né đợt
                        {hingeAvoidanceSummary.shifted > 0
                          ? ` (${hingeAvoidanceSummary.shifted})`
                          : ''}
                      </span>
                    ) : (
                      <span className="text-amber-300">Tắt né đợt</span>
                    )}
                    {ds.enabled ? ' · Chặn cánh: Bật' : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openTab('door')}
                  className="shrink-0 rounded-md bg-blue-600/20 px-2 py-1 text-[10px] font-semibold text-blue-300 ring-1 ring-blue-500/35 hover:bg-blue-600/30 whitespace-nowrap"
                >
                  Tùy chỉnh
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1 border-t border-white/[0.06] pt-2">
                <button
                  type="button"
                  onClick={() => openTab('door')}
                  className="rounded border border-white/[0.08] bg-[#151924] px-1.5 py-1 text-[10px] font-medium text-slate-300 hover:bg-white/[0.08] hover:text-white whitespace-nowrap"
                >
                  Mặt cánh / 45°
                </button>
                <button
                  type="button"
                  onClick={() => openTab('hardware')}
                  className="rounded border border-white/[0.08] bg-[#151924] px-1.5 py-1 text-[10px] font-medium text-slate-300 hover:bg-white/[0.08] hover:text-white whitespace-nowrap"
                >
                  Tay nắm / Bản lề
                </button>
                <button
                  type="button"
                  onClick={() => openTab('stopper')}
                  className={`rounded border px-1.5 py-1 text-[10px] font-medium whitespace-nowrap ${
                    ds.enabled
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                      : 'border-white/[0.08] bg-[#151924] text-slate-300 hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  Chặn cánh
                </button>
              </div>
            </div>
          );
        })()}

        {/* Grouped Multi-Option Card 2: Drawer Box, 2-Way Split & Hinge Spacer */}
        {(() => {
          const drwCfg = mergeDrawerBoxConfig(cfg.drawerBoxConfig);
          const hasSpacer =
            drwCfg.spacerEnabled || drwCfg.boxKind === 'internal_hinge_spacer';
          const drwCols = columns[0]?.drawerCols ?? cfg.drawerCols ?? 1;
          const drwRows = columns[0]?.drawerCount ?? cfg.drawerCount;
          const bottomLabel =
            DRAWER_BOTTOM_PRESET_META[drwCfg.bottomMountPreset].label;
          return (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.09] bg-[#10141E] p-2.5">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-slate-100">
                  Ngăn kéo, Chia thoại 2P &amp; Bạ gia giảm
                </div>
                <div className="mt-0.5 text-[10px] leading-relaxed text-slate-400">
                  {drwRows > 0 ? `${drwRows}×${drwCols} ô · ` : ''}
                  {bottomLabel}
                  {hasSpacer ? (
                    <span className="text-amber-300">
                      {' '}
                      · Bạ {drwCfg.spacerThicknessMm}mm
                    </span>
                  ) : (
                    ''
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerConfigOpen(true)}
                className="shrink-0 rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/25 whitespace-nowrap"
              >
                Tùy chỉnh
              </button>
            </div>
          );
        })()}

        {onOpenCompartmentEditor && (
          <button
            type="button"
            onClick={onOpenCompartmentEditor}
            className="flex w-full items-center justify-center gap-1.5 rounded-md border border-blue-500/35 bg-blue-500/12 px-2.5 py-1.5 text-[11px] font-semibold text-blue-300 transition-colors hover:bg-blue-500/20"
          >
            <Grid2x2 className="h-3.5 w-3.5" />
            <span>
              Gắn Thoại &amp; Cánh theo ô chia
              {(cfg.spaceAttachments?.length ?? 0) > 0
                ? ` (${cfg.spaceAttachments!.length} ô)`
                : ''}
            </span>
          </button>
        )}
      </section>

      {/* 1-CLICK MATERIAL SWATCHES FROM PROJECT CATALOG */}
      <section className="space-y-2.5 p-3.5">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <Palette className="h-3.5 w-3.5" />
            <span>Màu ván nhanh</span>
          </span>
          <button
            type="button"
            onClick={onOpenProjectCatalog}
            className="text-[11px] font-medium text-blue-400 hover:text-blue-300"
          >
            Kho ván
          </button>
        </div>

        <div>
          <div className="mb-1 text-[10px] text-slate-400">Thùng tủ</div>
          <div className="flex flex-wrap gap-1.5">
            {swatchMaterials.slice(0, 8).map((mat) => {
              const active = cfg.material === mat.id;
              return (
                <button
                  key={`c_${mat.id}`}
                  type="button"
                  title={`${mat.code} · ${mat.shortLabel} (${mat.thickness}mm)`}
                  onClick={() => updateCfg({material: mat.id})}
                  className={`relative flex h-6 w-6 items-center justify-center rounded-md border transition-transform ${
                    active
                      ? 'scale-110 border-blue-400 ring-2 ring-blue-500/40'
                      : 'border-white/20 hover:scale-105'
                  }`}
                  style={{backgroundColor: mat.colorHex}}
                >
                  {active && (
                    <Check className="h-3 w-3 text-slate-900 drop-shadow" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-[10px] text-slate-400">
            <span>Mặt cánh</span>
            {cfg.frontFinish !== 'same' && (
              <button
                type="button"
                onClick={() => updateCfg({frontFinish: 'same'})}
                className="text-[10px] text-blue-400 hover:text-blue-300"
              >
                Đồng bộ thùng
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {swatchMaterials.slice(0, 8).map((mat) => {
              const active =
                cfg.frontFinish === mat.id ||
                (cfg.frontFinish === 'same' && cfg.material === mat.id);
              return (
                <button
                  key={`f_${mat.id}`}
                  type="button"
                  title={`${mat.code} · ${mat.shortLabel}`}
                  onClick={() => updateCfg({frontFinish: mat.id})}
                  className={`relative flex h-6 w-6 items-center justify-center rounded-md border transition-transform ${
                    active
                      ? 'scale-110 border-blue-400 ring-2 ring-blue-500/40'
                      : 'border-white/20 hover:scale-105'
                  }`}
                  style={{backgroundColor: mat.colorHex}}
                >
                  {active && (
                    <Check className="h-3 w-3 text-slate-900 drop-shadow" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* COLLAPSIBLE CARCASS JOINTS, BASE FRAME & SCRIBE FILLERS */}
      <section className="p-3.5">
        <button
          type="button"
          onClick={() => setStructureOpen((v) => !v)}
          className="flex w-full items-center justify-between text-left"
        >
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Kết cấu, Chân khung & Nẹp tường
          </span>
          {structureOpen ? (
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
          )}
        </button>

        {structureOpen && (
          <div className="mt-3">
            <CarcassJointControls
              config={cfg}
              onPatchConfig={updateCfg}
              projectMaterials={projectMaterials}
            />
          </div>
        )}
      </section>

      <DrawerConfigModal
        isOpen={drawerConfigOpen}
        title={`Tùy chỉnh hộp ngăn kéo · ${activeModule.code}`}
        boardThickness={cfg.boardThickness}
        backThickness={cfg.backThickness}
        slideType={cfg.slideType}
        value={cfg.drawerBoxConfig}
        drawerRows={columns[0]?.drawerCount ?? cfg.drawerCount}
        drawerCols={columns[0]?.drawerCols ?? cfg.drawerCols ?? 1}
        drawerSplitMode={
          columns[0]?.drawerSplitMode ?? cfg.drawerSplitMode ?? 'separate_boxes'
        }
        onChangeSlideType={(nextSlide) => updateCfg({slideType: nextSlide})}
        onChangeDrawerCols={handleChangeAllDrawerCols}
        onChangeDrawerSplitMode={handleChangeDrawerSplitMode}
        onApply={(nextDrawerBoxConfig) =>
          updateCfg({drawerBoxConfig: nextDrawerBoxConfig})
        }
        onClose={() => setDrawerConfigOpen(false)}
      />

      <DoorHardwareConfigModal
        isOpen={doorModalOpen}
        initialTab={doorModalTab}
        moduleCode={activeModule.code}
        moduleLabel={activeModule.label}
        config={cfg}
        modulePanels={activeModulePanels}
        projectMaterials={projectMaterials}
        joineryRules={joineryRules}
        onPatchConfig={updateCfg}
        onChangeJoineryRules={(nextRules) => onChangeJoineryRules?.(nextRules)}
        onClose={() => setDoorModalOpen(false)}
      />
    </div>
  );
}
