import React, {useState} from 'react';
import {
  AlignStartVertical,
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
  Columns3,
  Copy,
  Crosshair,
  EyeOff,
  LayoutGrid,
  Layers,
  MousePointerClick,
  Move,
  Paintbrush,
  PenTool,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {NumericInput} from './NumericInput';
import {
  AUTO_EDGE_RULES,
  createDefaultColumn,
  DOOR_STYLE_META,
  HANDLE_STYLE_META,
  WALL_COLOR_PRESETS,
} from '../config/presets';
import {resolveModuleColumns} from '../engine/parametric';
import {getModuleSpans} from '../engine/snapping';
import {
  AutoEdgeRuleId,
  CabinetConfig,
  CabinetModule,
  DoorFaceStyle,
  DoorSwingType,
  EdgeBanding,
  HandleStyle,
  Panel,
  ProjectMaterial,
  RoomConfig,
  RoomLayoutType,
  SelectionMode,
} from '../types/cabinet';

interface ModelingTabProps {
  room: RoomConfig;
  onChangeRoom: (next: RoomConfig) => void;
  modules: CabinetModule[];
  activeModule: CabinetModule | null;
  onSelectModule: (id: string) => void;
  onOpenModuleLibrary: () => void;
  onOpenCustomBlockBuilder: () => void;
  onDuplicateModule: (id: string) => void;
  onDeleteModule: (id: string) => void;
  onUpdateActiveModule: (updated: CabinetModule) => void;
  onApplyRearWallGapAll: (gapMm: number) => void;
  onHidePanel: (panelId: string) => void;
  hideShortcutLabel: string;
  onAutoPackLine: () => void;
  onOpenAlignPanel: () => void;
  onTogglePointSnapMode: () => void;
  pointSnapMode: boolean;
  projectMaterials: ProjectMaterial[];
  selectedPanel: Panel | null;
  onSelectPanel: (panelId: string | null) => void;
  selectionMode: SelectionMode;
  onChangeSelectionMode: (mode: SelectionMode) => void;
  moveMode: boolean;
  onToggleMoveMode: () => void;
  onOpenDeepEditor: () => void;
  onOpenPanelContourEditor: (panelLocalId: string) => void;
  onOpenProjectCatalog: () => void;
  showEdgeBanding3D: boolean;
  onToggleEdgeBanding3D: (v: boolean) => void;
}

const EDGE_CHOICES = [0, 0.4, 1.0, 2.0];

function QuickNum({
  label,
  value,
  min,
  max,
  step = 10,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <label className="mb-1 block text-[11px] font-medium text-slate-500">
        {label}
      </label>
      <NumericInput
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={onChange}
        className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
      />
    </div>
  );
}

export const ModelingTab: React.FC<ModelingTabProps> = ({
  room,
  onChangeRoom,
  modules,
  activeModule,
  onSelectModule,
  onOpenModuleLibrary,
  onOpenCustomBlockBuilder,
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
  onSelectPanel,
  selectionMode,
  onChangeSelectionMode,
  moveMode,
  onToggleMoveMode,
  onOpenDeepEditor,
  onOpenPanelContourEditor,
  onOpenProjectCatalog,
  showEdgeBanding3D,
  onToggleEdgeBanding3D,
}) => {
  const [roomExpanded, setRoomExpanded] = useState(true);
  const [swatchTarget, setSwatchTarget] = useState<'front' | 'carcass'>('front');

  const config = activeModule?.config ?? null;
  const activeSpanX = activeModule ? getModuleSpans(activeModule).spanX : 0;
  const distRightWall = activeModule
    ? Math.round(room.width - activeModule.offsetX - activeSpanX)
    : 0;
  const columns = config ? resolveModuleColumns(config) : [];
  const firstCol = columns[0];

  const patchConfig = (patch: Partial<CabinetConfig>) => {
    if (!activeModule || !config) return;
    onUpdateActiveModule({
      ...activeModule,
      config: {...config, ...patch},
    });
  };

  const patchFirstColumn = (patch: Partial<NonNullable<typeof firstCol>>) => {
    if (!firstCol) return;
    const nextCols = columns.map((c, idx) =>
      idx === 0 ? {...c, ...patch} : c,
    );
    patchConfig({
      columns: nextCols,
      shelfCount: nextCols[0].shelfCount,
      drawerCount: nextCols[0].drawerCount,
      doorSwing: nextCols[0].doorMode,
    });
  };

  const handleQuickAddBay = () => {
    if (!firstCol || columns.length >= 4) return;
    const nextCols = [
      ...columns,
      createDefaultColumn(columns.length, {
        label: `Khoang ${columns.length + 1}`,
        shelfCount: 2,
        drawerCount: 0,
        doorMode: firstCol.doorMode === 'none' ? 'none' : 'right',
      }),
    ];
    patchConfig({columns: nextCols});
  };

  const handleSetSelectedPanelMaterial = (materialId: string) => {
    if (!activeModule || !selectedPanel || selectedPanel.moduleId !== activeModule.id) return;
    const nextOverrides = {...(activeModule.panelMaterialOverrides ?? {})};
    if (materialId === '__default__') {
      delete nextOverrides[selectedPanel.localId];
    } else {
      nextOverrides[selectedPanel.localId] = materialId;
    }
    onUpdateActiveModule({
      ...activeModule,
      panelMaterialOverrides: nextOverrides,
    });
  };

  const handleSetSelectedPanelEdge = (
    side: keyof EdgeBanding,
    value: number,
  ) => {
    if (!activeModule || !selectedPanel || selectedPanel.moduleId !== activeModule.id) return;
    const nextEdge: EdgeBanding = {
      ...selectedPanel.edgeBanding,
      [side]: value,
    };
    onUpdateActiveModule({
      ...activeModule,
      manualEdgeOverrides: {
        ...activeModule.manualEdgeOverrides,
        [selectedPanel.localId]: nextEdge,
      },
    });
  };

  const handleResetSelectedPanelEdge = () => {
    if (!activeModule || !selectedPanel || selectedPanel.moduleId !== activeModule.id) return;
    const next = {...activeModule.manualEdgeOverrides};
    delete next[selectedPanel.localId];
    onUpdateActiveModule({
      ...activeModule,
      manualEdgeOverrides: next,
    });
  };

  const currentPanelMatOverride =
    activeModule && selectedPanel && selectedPanel.moduleId === activeModule.id
      ? activeModule.panelMaterialOverrides?.[selectedPanel.localId]
      : undefined;

  return (
    <div className="divide-y divide-slate-200">
      {/* ================================================================= */}
      {/* 1. HỆ KHỐI MODULE TRONG DỰ ÁN (GROUP LIST)                        */}
      {/* ================================================================= */}
      <section className="space-y-3 p-4">
        <div className="space-y-2">
          <div>
            <h2 className="text-xs font-semibold text-slate-900">
              Hệ khối Module ({modules.length})
            </h2>
            <p className="text-[11px] text-slate-500">
              Chọn khối để di chuyển hoặc mở hộp thoại chỉnh sâu
            </p>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onOpenModuleLibrary}
              className="flex items-center justify-center gap-1.5 rounded-md bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Thư viện (12)</span>
            </button>
            <button
              type="button"
              onClick={onOpenCustomBlockBuilder}
              className="flex items-center justify-center gap-1.5 rounded-md border border-blue-200 bg-blue-50/70 px-2.5 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100/80 whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-blue-600" />
              <span>Khối tùy chỉnh</span>
            </button>
          </div>
        </div>

        {modules.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-4 text-center space-y-2">
            <p className="text-xs font-semibold text-slate-800">
              Môi trường trống · Chưa có module tủ
            </p>
            <p className="text-[11px] text-slate-500">
              Thêm module chuẩn từ Thư viện hoặc tự dựng Khối tùy chỉnh / Khung trống để bắt đầu thiết kế đơn hàng.
            </p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {modules.map((m) => {
              const isActive = m.id === activeModule?.id;
              const customCount = Object.keys(
                m.panelMaterialOverrides ?? {},
              ).length;
              return (
                <div
                  key={m.id}
                  onClick={() => onSelectModule(m.id)}
                  className={`group flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition-colors ${
                    isActive
                      ? 'border-blue-600 bg-blue-50/70'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`flex h-6 w-7 shrink-0 items-center justify-center rounded font-mono text-[11px] font-bold ${
                        isActive
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {m.code}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-900">
                        {m.label}
                      </div>
                      <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                        {m.config.width}×{m.config.height}×{m.config.depth} · X=
                        {m.offsetX}
                        {customCount > 0 ? ` · ${customCount} tấm đổi ván` : ''}
                      </div>
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-0.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      title="Chỉnh sửa chuyên sâu khối này"
                      onClick={() => {
                        onSelectModule(m.id);
                        onOpenDeepEditor();
                      }}
                      className="rounded p-1.5 text-slate-500 hover:bg-white hover:text-blue-700"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Nhân bản khối"
                      onClick={() => onDuplicateModule(m.id)}
                      className="rounded p-1.5 text-slate-500 hover:bg-white hover:text-slate-900"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Xóa khối"
                      onClick={() => onDeleteModule(m.id)}
                      className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Fast Assembly Alignment & OSNAP Row */}
        {modules.length > 0 && (
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={onAutoPackLine}
              title="Ghép khít toàn bộ dãy tủ liên hoàn"
              className="flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeftRight className="h-3.5 w-3.5 text-slate-500" />
              <span>Ghép khít</span>
            </button>
            <button
              type="button"
              onClick={onOpenAlignPanel}
              title="Mở lệnh Align canh chỉnh theo khối chuẩn hoặc tường (Phím A)"
              className="flex items-center justify-center gap-1 rounded-md border border-indigo-200 bg-indigo-50/60 px-2 py-1.5 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100/70"
            >
              <AlignStartVertical className="h-3.5 w-3.5 text-indigo-600" />
              <span>Align</span>
            </button>
            <button
              type="button"
              onClick={onTogglePointSnapMode}
              title="Truy bắt điểm 2-chạm trên 3D (Phím S)"
              className={`flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                pointSnapMode
                  ? 'bg-emerald-600 text-white'
                  : 'border border-emerald-200 bg-emerald-50/60 text-emerald-800 hover:bg-emerald-100/70'
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" />
              <span>Bắt điểm</span>
            </button>
          </div>
        )}
      </section>

      {/* ================================================================= */}
      {/* 2. THAO TÁC NHANH KHỐI ĐANG CHỌN (QUICK INSPECTOR)                */}
      {/* ================================================================= */}
      {activeModule && config && firstCol && (
      <section className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-900">
            Khối {activeModule.code}: {activeModule.label}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onToggleMoveMode}
              className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
                moveMode
                  ? 'bg-orange-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Move className="h-3 w-3" />
              <span>Di chuyển</span>
            </button>
            <button
              type="button"
              onClick={onOpenDeepEditor}
              className="flex items-center gap-1 rounded bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800"
            >
              <SlidersHorizontal className="h-3 w-3" />
              <span>Chỉnh sâu</span>
            </button>
          </div>
        </div>

        {/* Essential W / H / D */}
        <div className="grid grid-cols-3 gap-2">
          <QuickNum
            label="Rộng W (mm)"
            value={config.width}
            min={250}
            max={2400}
            onChange={(v) => patchConfig({width: v})}
          />
          <QuickNum
            label="Cao H (mm)"
            value={config.height}
            min={300}
            max={2600}
            onChange={(v) => patchConfig({height: v})}
          />
          <QuickNum
            label="Sâu D (mm)"
            value={config.depth}
            min={200}
            max={800}
            onChange={(v) => patchConfig({depth: v})}
          />
        </div>

        {/* Cabinet Distance from Walls (Thùng tủ cách tường — nhập số tùy ý) */}
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-800">
              Vị trí & Khoảng cách cách tường (mm)
            </span>
            <button
              type="button"
              onClick={() => onApplyRearWallGapAll(activeModule.offsetZ)}
              title="Áp dụng khoảng cách cách tường sau hiện tại cho tất cả các khối trong dự án"
              className="text-[10px] font-semibold text-blue-700 hover:underline whitespace-nowrap"
            >
              Áp dụng cả dãy
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <QuickNum
              label="Cách tường sau (Z)"
              value={activeModule.offsetZ}
              min={-200}
              max={room.depth}
              step={5}
              onChange={(v) =>
                onUpdateActiveModule({...activeModule, offsetZ: v})
              }
            />
            <QuickNum
              label="Cao độ sàn (Y)"
              value={activeModule.elevationY}
              min={0}
              max={room.ceilingHeight}
              step={10}
              onChange={(v) =>
                onUpdateActiveModule({...activeModule, elevationY: v})
              }
            />
            <QuickNum
              label="Cách tường trái (X)"
              value={activeModule.offsetX}
              min={-300}
              max={room.width}
              step={10}
              onChange={(v) =>
                onUpdateActiveModule({...activeModule, offsetX: v})
              }
            />
            <QuickNum
              label="Cách tường phải"
              value={distRightWall}
              min={-300}
              max={room.width}
              step={10}
              onChange={(v) =>
                onUpdateActiveModule({
                  ...activeModule,
                  offsetX: Math.round(room.width - activeSpanX - v),
                })
              }
            />
          </div>
        </div>

        {/* Compartments & Door Swing (Synced with MelaminaPRO Column 1 or Multi-Bay bar) */}
        {columns.length === 1 ? (
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-2">
              <QuickNum
                label="Đợt ngang"
                value={firstCol.shelfCount}
                min={0}
                max={8}
                step={1}
                onChange={(v) => patchFirstColumn({shelfCount: v})}
              />
              <QuickNum
                label="Ngăn kéo"
                value={firstCol.drawerCount}
                min={0}
                max={6}
                step={1}
                onChange={(v) => patchFirstColumn({drawerCount: v})}
              />
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">
                  Cánh tủ
                </label>
                <select
                  value={firstCol.doorMode}
                  onChange={(e) =>
                    patchFirstColumn({doorMode: e.target.value as DoorSwingType})
                  }
                  className="h-8 w-full rounded-md border border-slate-200 bg-white px-1.5 text-xs text-slate-900"
                >
                  <option value="double">2 cánh</option>
                  <option value="left">1 trái</option>
                  <option value="right">1 phải</option>
                  <option value="flip_up">Cánh lật</option>
                  <option value="none">Không cánh</option>
                </select>
              </div>
            </div>
            <button
              type="button"
              onClick={handleQuickAddBay}
              className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 py-1.5 text-[11px] font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-700"
            >
              <Columns3 className="h-3.5 w-3.5" />
              <span>+ Chia thêm vách ngăn dọc (Tạo tủ nhiều khoang)</span>
            </button>
          </div>
        ) : (
          <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1 text-[11px] font-semibold text-blue-900">
                <Columns3 className="h-3.5 w-3.5 text-blue-600" />
                <span>
                  Tủ {columns.length} khoang dọc ({columns.length - 1} vách ngăn)
                </span>
              </span>
              <div className="flex items-center gap-1">
                {columns.length < 4 && (
                  <button
                    type="button"
                    onClick={handleQuickAddBay}
                    className="rounded border border-blue-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-blue-700 hover:bg-blue-50"
                  >
                    <Plus className="inline h-2.5 w-2.5" /> Khoang
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenDeepEditor}
                  className="rounded bg-blue-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-blue-700"
                >
                  Sửa khoang
                </button>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {columns.map((c, i) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={onOpenDeepEditor}
                  className="rounded border border-blue-100 bg-white px-1.5 py-1 text-left hover:border-blue-400"
                >
                  <div className="truncate text-[10px] font-semibold text-slate-800">
                    K{i + 1}: {c.label}
                  </div>
                  <div className="text-[9px] text-slate-500">
                    {c.hasHangingRod ? 'Treo · ' : ''}
                    {c.shelfCount} đợt · {c.drawerCount} kéo
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* MelaminaPRO Quick Style: Door Face & Opening System (Gola / Shaker / Glass) */}
        <div className="grid grid-cols-2 gap-2 pt-0.5">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-500">
              Kiểu cánh (MelaminaPRO)
            </label>
            <select
              value={config.doorStyle ?? 'flat'}
              onChange={(e) =>
                patchConfig({doorStyle: e.target.value as DoorFaceStyle})
              }
              className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900"
            >
              {(Object.keys(DOOR_STYLE_META) as DoorFaceStyle[]).map((st) => (
                <option key={st} value={st}>
                  {DOOR_STYLE_META[st].label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-500">
              Hệ mở / Tay nắm
            </label>
            <select
              value={config.handleStyle ?? 'bar'}
              onChange={(e) =>
                patchConfig({handleStyle: e.target.value as HandleStyle})
              }
              className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900"
            >
              {(Object.keys(HANDLE_STYLE_META) as HandleStyle[]).map((hs) => (
                <option key={hs} value={hs}>
                  {HANDLE_STYLE_META[hs].label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 1-Click Live Melamine Color Swatch Switcher */}
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-500">
              Đổi nhanh màu ván 1-chạm
            </span>
            <div className="flex rounded bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setSwatchTarget('front')}
                className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                  swatchTarget === 'front'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Mặt cánh
              </button>
              <button
                type="button"
                onClick={() => setSwatchTarget('carcass')}
                className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                  swatchTarget === 'carcass'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Thùng tủ
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {projectMaterials
              .filter((m) => m.thickness >= 15)
              .map((m) => {
                const isSelected =
                  swatchTarget === 'carcass'
                    ? config.material === m.id
                    : config.frontFinish === m.id ||
                      (config.frontFinish === 'same' && config.material === m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    title={`${m.shortLabel} (${m.code})`}
                    onClick={() =>
                      swatchTarget === 'carcass'
                        ? patchConfig({material: m.id})
                        : patchConfig({frontFinish: m.id})
                    }
                    className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-[10px] font-medium transition-colors ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50 text-blue-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-xs border border-slate-300"
                      style={{backgroundColor: m.colorHex}}
                    />
                    <span className="max-w-[78px] truncate">{m.shortLabel}</span>
                  </button>
                );
              })}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenProjectCatalog}
          className="flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-slate-300 bg-slate-50/70 py-1.5 text-[11px] font-medium text-slate-700 hover:border-blue-400 hover:bg-blue-50/40 hover:text-blue-700"
        >
          <Layers className="h-3.5 w-3.5" />
          <span>
            Khai báo vật tư & phụ kiện dự án ({projectMaterials.length} loại ván)
          </span>
        </button>
      </section>
      )}

      {/* ================================================================= */}
      {/* 3. CHỌN CHI TIẾT TẤM — ĐỔI VẬT LIỆU RIÊNG & DÁN CẠNH THỦ CÔNG     */}
      {/* ================================================================= */}
      {activeModule && config && (
      <section className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold text-slate-900">
            Vật liệu riêng & Dán cạnh chi tiết
          </h2>
          <button
            type="button"
            onClick={() => onToggleEdgeBanding3D(!showEdgeBanding3D)}
            className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
              showEdgeBanding3D
                ? 'bg-emerald-600 text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Paintbrush className="h-3 w-3" />
            <span>{showEdgeBanding3D ? 'Đang hiện nẹp' : 'Hiện nẹp 3D'}</span>
          </button>
        </div>

        {/* Auto edge banding rule */}
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-500">
            Quy tắc dán cạnh tự động cho khối {activeModule.code}
          </label>
          <select
            value={config.autoEdgeRule}
            onChange={(e) =>
              patchConfig({autoEdgeRule: e.target.value as AutoEdgeRuleId})
            }
            className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900"
          >
            {Object.values(AUTO_EDGE_RULES).map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </div>

        {/* Selected Panel Inspector */}
        {selectedPanel && selectedPanel.moduleId === activeModule.id ? (
          <div className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/40 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-slate-900">
                  {selectedPanel.code} · {selectedPanel.name}
                </div>
                <div className="font-mono text-[11px] text-slate-600 tabular-nums">
                  Cắt: {selectedPanel.cutLength}×{selectedPanel.cutWidth}×
                  {selectedPanel.thickness} mm
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onHidePanel(selectedPanel.id)}
                  title={`Ẩn chi tiết này trên 3D (Phím ${hideShortcutLabel})`}
                  className="flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800"
                >
                  <EyeOff className="h-3 w-3" />
                  <span>Ẩn ({hideShortcutLabel})</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectPanel(null)}
                  className="text-[11px] font-medium text-blue-700 hover:underline"
                >
                  Bỏ chọn
                </button>
              </div>
            </div>

            {/* Direct 2D Panel Contour CAD Editor Button */}
            <button
              type="button"
              onClick={() => onOpenPanelContourEditor(selectedPanel.localId)}
              className="flex w-full items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
            >
              <PenTool className="h-3.5 w-3.5" />
              <span>
                {selectedPanel.customContour
                  ? `Sửa biên dạng 2D (${selectedPanel.customContourLabel ?? 'Tùy chỉnh'})`
                  : 'Vẽ lại biên dạng hình học tấm (2D CAD)'}
              </span>
            </button>

            {/* Per-panel custom material picker */}
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-700">
                Vật liệu riêng cho tấm này
              </label>
              <div className="flex items-center gap-2">
                <span
                  className="h-7 w-7 shrink-0 rounded border border-slate-300"
                  style={{backgroundColor: selectedPanel.colorHex}}
                />
                <select
                  value={currentPanelMatOverride ?? '__default__'}
                  onChange={(e) =>
                    handleSetSelectedPanelMaterial(e.target.value)
                  }
                  className="h-8 flex-1 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900"
                >
                  <option value="__default__">
                    Theo mặc định khối ({selectedPanel.materialLabel})
                  </option>
                  {projectMaterials.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.shortLabel} ({m.code} · {m.thickness}mm)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Manual 4-Edge Banding */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-700">
                  Dán cạnh thủ công 4 mép (mm)
                </span>
                {selectedPanel.hasManualEdge && (
                  <button
                    type="button"
                    onClick={handleResetSelectedPanelEdge}
                    className="flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Về tự động</span>
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    {key: 'top', label: 'Trên'},
                    {key: 'bottom', label: 'Dưới'},
                    {key: 'left', label: 'Trái'},
                    {key: 'right', label: 'Phải'},
                  ] as {key: keyof EdgeBanding; label: string}[]
                ).map((e) => (
                  <div key={e.key} className="flex items-center gap-1.5">
                    <span className="w-8 text-[11px] text-slate-600">
                      {e.label}
                    </span>
                    <select
                      value={selectedPanel.edgeBanding[e.key]}
                      onChange={(ev) =>
                        handleSetSelectedPanelEdge(
                          e.key,
                          Number(ev.target.value),
                        )
                      }
                      className="h-7 flex-1 rounded border border-slate-200 bg-white px-1.5 font-mono text-[11px] text-slate-900"
                    >
                      {EDGE_CHOICES.map((v) => (
                        <option key={v} value={v}>
                          {v === 0 ? '0' : `${v.toFixed(1)}mm`}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-center space-y-2">
            <p className="text-[11px] text-slate-600">
              {selectionMode === 'group'
                ? 'Đang ở chế độ Chọn khối. Nhấp đúp vào tủ trên 3D hoặc bật chế độ Sửa tấm để chọn từng chi tiết.'
                : 'Nhấp trực tiếp vào bất kỳ tấm ván nào trên mô hình 3D để đổi vật liệu riêng và chỉnh dán cạnh 4 mép.'}
            </p>
            {selectionMode === 'group' && (
              <button
                type="button"
                onClick={() => onChangeSelectionMode('panel')}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50"
              >
                <MousePointerClick className="h-3.5 w-3.5" />
                <span>Chuyển sang chế độ Sửa tấm</span>
              </button>
            )}
          </div>
        )}
      </section>
      )}

      {/* ================================================================= */}
      {/* 4. MẶT BẰNG & TƯỜNG BAO (COLLAPSIBLE TO KEEP UI SIMPLE)           */}
      {/* ================================================================= */}
      <section className="p-4">
        <button
          type="button"
          onClick={() => setRoomExpanded((v) => !v)}
          className="flex w-full items-center justify-between text-left"
        >
          <div className="flex items-center gap-2">
            <span
              className="h-4 w-4 shrink-0 rounded border border-slate-300"
              style={{backgroundColor: room.wallColor || '#B8C7D6'}}
              title="Màu sơn tường hiện tại"
            />
            <div>
              <div className="text-xs font-semibold text-slate-900">
                Mặt bằng & Màu tường bao phòng
              </div>
              <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                {room.width}×{room.depth}×{room.ceilingHeight} mm
              </div>
            </div>
          </div>
          {roomExpanded ? (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {roomExpanded && (
          <div className="mt-3 space-y-3">
            <div className="grid grid-cols-4 gap-1 rounded-md bg-slate-100 p-1">
              {(
                [
                  {id: 'i_wall', label: 'Chữ I'},
                  {id: 'l_wall', label: 'Chữ L'},
                  {id: 'u_wall', label: 'Chữ U'},
                  {id: 'open', label: 'Mở'},
                ] as {id: RoomLayoutType; label: string}[]
              ).map((ly) => (
                <button
                  key={ly.id}
                  type="button"
                  onClick={() => onChangeRoom({...room, layout: ly.id})}
                  className={`rounded py-1 text-[11px] font-medium ${
                    room.layout === ly.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {ly.label}
                </button>
              ))}
            </div>

            {/* Wall Color Painting Swatches + Custom Color Picker */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-600">
                  Đổ màu tường nhận dạng
                </span>
                <label className="flex cursor-pointer items-center gap-1.5 text-[10px] font-medium text-blue-700 hover:underline">
                  <span>Màu tùy chọn</span>
                  <input
                    type="color"
                    value={room.wallColor || '#B8C7D6'}
                    onChange={(e) =>
                      onChangeRoom({...room, wallColor: e.target.value})
                    }
                    className="h-5 w-6 cursor-pointer rounded border border-slate-300 bg-white p-0"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {WALL_COLOR_PRESETS.map((preset) => {
                  const active =
                    (room.wallColor || '#B8C7D6').toLowerCase() ===
                    preset.hex.toLowerCase();
                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      title={preset.label}
                      onClick={() =>
                        onChangeRoom({...room, wallColor: preset.hex})
                      }
                      className={`flex items-center gap-1 rounded border px-1.5 py-1 text-[10px] font-medium transition-colors ${
                        active
                          ? 'border-blue-600 bg-blue-50 text-blue-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                      }`}
                    >
                      <span
                        className="h-3 w-3 rounded-xs border border-slate-400/60"
                        style={{backgroundColor: preset.hex}}
                      />
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <QuickNum
                label="Rộng phòng"
                value={room.width}
                min={1200}
                max={8000}
                step={100}
                onChange={(v) => onChangeRoom({...room, width: v})}
              />
              <QuickNum
                label="Sâu phòng"
                value={room.depth}
                min={1000}
                max={6000}
                step={100}
                onChange={(v) => onChangeRoom({...room, depth: v})}
              />
              <QuickNum
                label="Cao trần"
                value={room.ceilingHeight}
                min={2000}
                max={3600}
                step={50}
                onChange={(v) => onChangeRoom({...room, ceilingHeight: v})}
              />
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
