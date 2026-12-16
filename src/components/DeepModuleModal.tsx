import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  Box,
  Check,
  Columns3,
  DoorOpen,
  Eye,
  EyeOff,
  Layers,
  Move3d,
  Paintbrush,
  PenTool,
  Plus,
  Redo2,
  RotateCcw,
  Ruler,
  SlidersHorizontal,
  SplitSquareHorizontal,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  AUTO_EDGE_RULES,
  CABINET_PRESETS,
  createDefaultColumn,
  DEFAULT_PART_VISIBILITY,
  DEFAULT_SECTION_CUT,
  DOOR_STYLE_META,
  HANDLE_STYLE_META,
} from '../config/presets';
import {generateSystemJoineryOps} from '../engine/joinery';
import {
  computeSystemAccessories,
  generateSystemPanels,
  resolveModuleColumns,
} from '../engine/parametric';
import {CabinetScene3D} from '../three/CabinetScene3D';
import {
  AutoEdgeRuleId,
  BaseSupportStyle,
  CabinetColumnConfig,
  CabinetConfig,
  CabinetModule,
  CabinetPresetId,
  CameraViewId,
  CustomShellOptions,
  DoorFaceStyle,
  DoorOverlayType,
  DoorSwingType,
  DrawerSlideType,
  EdgeBanding,
  HandleStyle,
  JoineryRules,
  Panel,
  PanelContourOverride,
  ProjectMaterial,
  RoomConfig,
} from '../types/cabinet';
import {CarcassJointControls, CustomPanelsEditor} from './CabinetJointControls';
import {NumericInput} from './NumericInput';
import {PanelContourEditor} from './PanelContourEditor';

export type DeepTabId = 'structure' | 'front' | 'contour' | 'materials' | 'position';
export type StudioViewMode = '3d' | 'split' | '2d';

interface DeepModuleModalProps {
  isOpen: boolean;
  initialTab?: DeepTabId;
  initialViewMode?: StudioViewMode;
  initialSelectedPanelLocalId?: string | null;
  onClose: () => void;
  module: CabinetModule;
  panels: Panel[];
  room: RoomConfig;
  projectMaterials: ProjectMaterial[];
  joineryRules: JoineryRules;
  onUpdateModule: (updated: CabinetModule) => void;
  onOpenProjectCatalog: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
}

const EDGE_OPTIONS = [0, 0.4, 1.0, 2.0];

function NumberField({
  label,
  value,
  min,
  max,
  step = 1,
  unit = 'mm',
  hint,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  hint?: string;
  onChange: (val: number) => void;
}) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-1.5">
        <label className="text-[11px] font-medium text-slate-700 truncate">
          {label}
        </label>
        {hint && (
          <span className="text-[10px] text-slate-400 shrink-0">{hint}</span>
        )}
      </div>
      <div className="relative flex items-center">
        <NumericInput
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={onChange}
          className="h-8 w-full rounded-md border border-slate-200 bg-white pr-9 pl-2.5 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
        />
        <span className="pointer-events-none absolute right-2 text-[10px] text-slate-400">
          {unit}
        </span>
      </div>
    </div>
  );
}

const STUDIO_ROOM: RoomConfig = {
  layout: 'open',
  width: 3000,
  depth: 2400,
  ceilingHeight: 2800,
  wallThickness: 120,
  wallDisplay: 'hidden',
};

const STUDIO_JOINERY_VIS = {
  cam: true,
  dowel: true,
  hinge: true,
  groove: true,
  slide: true,
  other: true,
};

export const DeepModuleModal: React.FC<DeepModuleModalProps> = ({
  isOpen,
  initialTab = 'structure',
  initialViewMode = '3d',
  initialSelectedPanelLocalId = null,
  onClose,
  module,
  panels,
  room,
  projectMaterials,
  joineryRules,
  onUpdateModule,
  onOpenProjectCatalog,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
}) => {
  const [activeTab, setActiveTab] = useState<DeepTabId>(initialTab);
  const [viewMode, setViewMode] = useState<StudioViewMode>(initialViewMode);
  const [selectedLocalId, setSelectedLocalId] = useState<string | null>(
    initialSelectedPanelLocalId,
  );
  const [activeBayIdx, setActiveBayIdx] = useState(0);

  // Isolated 3D studio viewport controls (including full Hide/Show controls)
  const [studioCam, setStudioCam] = useState<CameraViewId>('iso');
  const [studioCamTick, setStudioCamTick] = useState(0);
  const [studioOpenDoors, setStudioOpenDoors] = useState(false);
  const [studioExplode, setStudioExplode] = useState(0);
  const [studioXray, setStudioXray] = useState(false);
  const [studioShowJoinery, setStudioShowJoinery] = useState(false);
  const [studioShowEdge, setStudioShowEdge] = useState(false);
  const [studioShowDims, setStudioShowDims] = useState(true);
  const [studioShowDoors, setStudioShowDoors] = useState(true);
  const [studioShowCarcass, setStudioShowCarcass] = useState(true);
  const [studioShowInternals, setStudioShowInternals] = useState(true);
  const [studioShowBack, setStudioShowBack] = useState(true);
  const [studioHiddenLocalIds, setStudioHiddenLocalIds] = useState<string[]>([]);
  const [studioHiddenMenuOpen, setStudioHiddenMenuOpen] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setViewMode(initialViewMode);
      if (initialSelectedPanelLocalId) {
        setSelectedLocalId(initialSelectedPanelLocalId);
      }
      setStudioCam('iso');
      setStudioCamTick((t) => t + 1);
      setStudioHiddenMenuOpen(false);
    }
  }, [isOpen, initialTab, initialViewMode, initialSelectedPanelLocalId]);

  useEffect(() => {
    setStudioHiddenLocalIds([]);
    setStudioHiddenMenuOpen(false);
  }, [module.id]);

  // Build an isolated, centered copy of ONLY this module for crystal-clear 3D editing
  const isolatedModule = useMemo<CabinetModule>(() => {
    const w = module.config.width;
    const d = module.config.depth;
    return {
      ...module,
      offsetX: Math.round(STUDIO_ROOM.width / 2 - w / 2),
      elevationY: 0,
      offsetZ: Math.round(STUDIO_ROOM.depth / 2 - d / 2),
      rotationY: 0,
    };
  }, [module]);

  const isolatedModules = useMemo(() => [isolatedModule], [isolatedModule]);

  const isolatedPanels = useMemo(
    () => generateSystemPanels(isolatedModules, STUDIO_ROOM, projectMaterials),
    [isolatedModules, projectMaterials],
  );
  const isolatedAccessories = useMemo(
    () => computeSystemAccessories(isolatedModules, STUDIO_ROOM),
    [isolatedModules],
  );
  const isolatedOps = useMemo(
    () => generateSystemJoineryOps(isolatedModules, isolatedPanels, joineryRules),
    [isolatedModules, isolatedPanels, joineryRules],
  );

  const selectedPanel = useMemo(() => {
    if (selectedLocalId) {
      const found = isolatedPanels.find((p) => p.localId === selectedLocalId);
      if (found) return found;
    }
    return isolatedPanels[0] ?? panels[0] ?? null;
  }, [isolatedPanels, panels, selectedLocalId]);

  const selectedPanelOps = useMemo(() => {
    if (!selectedPanel) return [];
    return isolatedOps.filter((o) => o.panelId === selectedPanel.id);
  }, [isolatedOps, selectedPanel]);

  const studioPartVis = useMemo(
    () => ({
      ...DEFAULT_PART_VISIBILITY,
      doors: studioShowDoors,
      carcass: studioShowCarcass,
      internals: studioShowInternals,
      back: studioShowBack,
      walls: false,
    }),
    [studioShowDoors, studioShowCarcass, studioShowInternals, studioShowBack],
  );

  const studioHiddenLocalSet = useMemo(
    () => new Set(studioHiddenLocalIds),
    [studioHiddenLocalIds],
  );

  const studioHiddenPanelIdSet = useMemo(() => {
    const set = new Set<string>();
    for (const p of isolatedPanels) {
      if (studioHiddenLocalSet.has(p.localId)) {
        set.add(p.id);
      }
    }
    return set;
  }, [isolatedPanels, studioHiddenLocalSet]);

  const studioHiddenPanels = useMemo(
    () => isolatedPanels.filter((p) => studioHiddenLocalSet.has(p.localId)),
    [isolatedPanels, studioHiddenLocalSet],
  );

  const handleToggleHideLocalPanel = useCallback((localId: string) => {
    setStudioHiddenLocalIds((prev) =>
      prev.includes(localId)
        ? prev.filter((id) => id !== localId)
        : [...prev, localId],
    );
  }, []);

  const handleUnhideAllStudio = useCallback(() => {
    setStudioHiddenLocalIds([]);
    setStudioShowDoors(true);
    setStudioShowCarcass(true);
    setStudioShowInternals(true);
    setStudioShowBack(true);
    setStudioHiddenMenuOpen(false);
  }, []);

  // H = hide selected panel, U = show all panels inside Deep Studio
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'h' && selectedPanel) {
        e.preventDefault();
        handleToggleHideLocalPanel(selectedPanel.localId);
      } else if (key === 'u') {
        e.preventDefault();
        handleUnhideAllStudio();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, selectedPanel, handleToggleHideLocalPanel, handleUnhideAllStudio]);

  const emptyErrors = useMemo(() => new Set<string>(), []);

  if (!isOpen) return null;

  const config = module.config;
  const columns = resolveModuleColumns(config);
  const safeBayIdx = Math.min(activeBayIdx, columns.length - 1);
  const activeCol = columns[safeBayIdx];

  const patchConfig = (patch: Partial<CabinetConfig>) => {
    onUpdateModule({
      ...module,
      config: {...config, ...patch},
    });
  };

  const updateColumns = (nextCols: CabinetColumnConfig[]) => {
    const first = nextCols[0];
    patchConfig({
      columns: nextCols,
      shelfCount: first?.shelfCount ?? config.shelfCount,
      drawerCount: first?.drawerCount ?? config.drawerCount,
      doorSwing: first?.doorMode ?? config.doorSwing,
    });
  };

  const patchActiveColumn = (patch: Partial<CabinetColumnConfig>) => {
    const next = columns.map((c, idx) =>
      idx === safeBayIdx ? {...c, ...patch} : c,
    );
    updateColumns(next);
  };

  const handleAddColumn = () => {
    if (columns.length >= 4) return;
    const next = [
      ...columns,
      createDefaultColumn(columns.length, {
        label: `Khoang ${columns.length + 1}`,
        shelfCount: 2,
        drawerCount: 0,
        doorMode: config.doorSwing === 'none' ? 'none' : 'right',
      }),
    ];
    updateColumns(next);
    setActiveBayIdx(next.length - 1);
  };

  const handleRemoveColumn = (idx: number) => {
    if (columns.length <= 1) return;
    const next = columns.filter((_, i) => i !== idx);
    updateColumns(next);
    setActiveBayIdx(Math.max(0, idx - 1));
  };

  const handleSetPanelMaterial = (localId: string, materialId: string) => {
    const nextOverrides = {...(module.panelMaterialOverrides ?? {})};
    if (materialId === '__default__') {
      delete nextOverrides[localId];
    } else {
      nextOverrides[localId] = materialId;
    }
    onUpdateModule({
      ...module,
      panelMaterialOverrides: nextOverrides,
    });
  };

  const handleSetPanelEdge = (
    localId: string,
    currentEdge: EdgeBanding,
    side: keyof EdgeBanding,
    val: number,
  ) => {
    const nextEdge: EdgeBanding = {...currentEdge, [side]: val};
    onUpdateModule({
      ...module,
      manualEdgeOverrides: {
        ...module.manualEdgeOverrides,
        [localId]: nextEdge,
      },
    });
  };

  const handleResetPanelEdge = (localId: string) => {
    const next = {...module.manualEdgeOverrides};
    delete next[localId];
    onUpdateModule({...module, manualEdgeOverrides: next});
  };

  const handleSetPanelContour = (
    localId: string,
    override: PanelContourOverride | null,
  ) => {
    const next = {...(module.panelContourOverrides ?? {})};
    if (!override) {
      delete next[localId];
    } else {
      next[localId] = override;
    }
    onUpdateModule({
      ...module,
      panelContourOverrides: next,
    });
  };

  const customContourCount = Object.keys(
    module.panelContourOverrides ?? {},
  ).length;
  const customMaterialCount = Object.keys(
    module.panelMaterialOverrides ?? {},
  ).length;
  const manualEdgeCount = Object.keys(module.manualEdgeOverrides ?? {}).length;

  const tabs: {id: DeepTabId; label: string; icon: React.ReactNode}[] = [
    {id: 'structure', label: 'Kết cấu', icon: <Box className="h-3.5 w-3.5" />},
    {id: 'front', label: 'Khoang & Cánh', icon: <DoorOpen className="h-3.5 w-3.5" />},
    {
      id: 'contour',
      label: customContourCount > 0 ? `Biên dạng (${customContourCount})` : 'Biên dạng',
      icon: <PenTool className="h-3.5 w-3.5" />,
    },
    {id: 'materials', label: 'Ván & Nẹp', icon: <Layers className="h-3.5 w-3.5" />},
    {id: 'position', label: 'Vị trí', icon: <Move3d className="h-3.5 w-3.5" />},
  ];

  const handleStudioClickPanel = (panelId: string) => {
    const found = isolatedPanels.find((p) => p.id === panelId);
    if (found) {
      setSelectedLocalId(found.localId);
    }
  };

  const handleStudioDoubleClickPanel = (panelId: string) => {
    const found = isolatedPanels.find((p) => p.id === panelId);
    if (found) {
      setSelectedLocalId(found.localId);
      setActiveTab('contour');
      setViewMode('split');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#EEF2F6] text-slate-900">
      {/* ===================================================================== */}
      {/* TOP DEDICATED STUDIO HEADER BAR                                       */}
      {/* ===================================================================== */}
      <header className="flex h-13 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-7 px-2 shrink-0 items-center justify-center rounded bg-blue-600 font-mono text-xs font-bold text-white">
            {module.code}
          </span>
          <input
            type="text"
            value={module.label}
            onChange={(e) => onUpdateModule({...module, label: e.target.value})}
            className="w-48 sm:w-56 rounded border border-transparent bg-transparent px-1.5 py-0.5 text-sm font-semibold text-slate-900 hover:border-slate-300 focus:border-blue-600 focus:bg-white focus:outline-none"
          />
          <span className="hidden md:inline font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
            {config.width} × {config.height} × {config.depth} mm ·{' '}
            {isolatedPanels.length} tấm
          </span>
        </div>

        {/* Isolated Studio View Switcher: 3D | Split 3D+2D | Full 2D Contour */}
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          {(
            [
              {id: '3d', label: '3D Tách khối', icon: <Box className="h-3.5 w-3.5" />},
              {
                id: 'split',
                label: 'Chia đôi 3D + 2D',
                icon: <SplitSquareHorizontal className="h-3.5 w-3.5" />,
              },
              {
                id: '2d',
                label: 'Vẽ biên dạng 2D',
                icon: <PenTool className="h-3.5 w-3.5" />,
              },
            ] as {id: StudioViewMode; label: string; icon: React.ReactNode}[]
          ).map((vm) => (
            <button
              key={vm.id}
              type="button"
              onClick={() => {
                setViewMode(vm.id);
                if (vm.id !== '3d' && !selectedLocalId && isolatedPanels[0]) {
                  setSelectedLocalId(isolatedPanels[0].localId);
                }
              }}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                viewMode === vm.id
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {vm.icon}
              <span>{vm.label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onUndo && onRedo && (
            <div className="flex items-center rounded-md border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                disabled={!canUndo}
                onClick={onUndo}
                title="Hoàn tác (Ctrl+Z)"
                className="flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent"
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Undo</span>
              </button>
              <span className="h-4 w-px bg-slate-200" />
              <button
                type="button"
                disabled={!canRedo}
                onClick={onRedo}
                title="Làm lại (Ctrl+Y)"
                className="flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
          >
            Hoàn tất & Về mặt bằng
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Đóng cửa sổ chỉnh sửa"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* ===================================================================== */}
      {/* MAIN SPLIT STUDIO: LEFT ISOLATED 3D / 2D CANVAS + RIGHT DOCKED PANEL */}
      {/* ===================================================================== */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* LEFT PANE: Dedicated Live Isolated 3D & 2D Panel Contour Studio */}
        <div className="flex flex-1 min-w-0 flex-col overflow-hidden bg-[#EEF2F6]">
          {/* Isolated 3D Canvas (Visible in '3d' and 'split' modes) */}
          {viewMode !== '2d' && (
            <div
              className={`relative min-h-0 overflow-hidden ${
                viewMode === 'split'
                  ? 'h-[48%] border-b border-slate-300'
                  : 'flex-1'
              }`}
            >
              <CabinetScene3D
                room={STUDIO_ROOM}
                modules={isolatedModules}
                activeModuleId={isolatedModule.id}
                panels={isolatedPanels}
                accessories={isolatedAccessories}
                ops={isolatedOps}
                partVisibility={studioPartVis}
                sectionCut={DEFAULT_SECTION_CUT}
                selectionMode="panel"
                moveMode={false}
                openDoors={studioOpenDoors}
                explodeAmount={studioExplode}
                xrayMode={studioXray}
                showJoinery={studioShowJoinery}
                showEdgeBanding3D={studioShowEdge}
                showDimensions3D={studioShowDims}
                isolatedStudio
                joineryVisibility={STUDIO_JOINERY_VIS}
                selectedPanelId={selectedPanel?.id ?? null}
                hiddenPanelIds={studioHiddenPanelIdSet}
                errorPanelIds={emptyErrors}
                cameraView={studioCam}
                presetTick={studioCamTick}
                onClickPanel={handleStudioClickPanel}
                onDoubleClickPanel={handleStudioDoubleClickPanel}
                onClearSelection={() => setSelectedLocalId(null)}
                onMoveModule={() => {}}
              />

              {/* Top-left Isolated Studio Selected Panel & Hide/Show Bar */}
              <div className="pointer-events-none absolute top-3 left-3 z-20 flex flex-wrap items-center gap-2">
                <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] shadow-xs">
                  <span className="font-semibold text-slate-800">
                    {selectedPanel
                      ? `${selectedPanel.code} · ${selectedPanel.name}`
                      : 'Nhấp vào tấm trên 3D để chọn sửa hoặc ẩn/hiện'}
                  </span>
                  {selectedPanel && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          handleToggleHideLocalPanel(selectedPanel.localId)
                        }
                        title="Ẩn/Hiện tấm đang chọn (phím H)"
                        className={`flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                          studioHiddenLocalSet.has(selectedPanel.localId)
                            ? 'bg-amber-600 text-white hover:bg-amber-700'
                            : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {studioHiddenLocalSet.has(selectedPanel.localId) ? (
                          <>
                            <Eye className="h-3 w-3" />
                            <span>Hiện tấm (H)</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="h-3 w-3" />
                            <span>Ẩn tấm (H)</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('contour');
                          setViewMode('split');
                        }}
                        className="flex items-center gap-1 rounded bg-blue-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-blue-700"
                      >
                        <PenTool className="h-3 w-3" />
                        <span>Vẽ biên dạng</span>
                      </button>
                    </>
                  )}
                </div>

                {/* Hidden Panels Restore Dropdown */}
                {studioHiddenPanels.length > 0 && (
                  <div className="pointer-events-auto relative">
                    <button
                      type="button"
                      onClick={() => setStudioHiddenMenuOpen((v) => !v)}
                      className="flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 shadow-xs hover:bg-amber-100"
                    >
                      <EyeOff className="h-3.5 w-3.5" />
                      <span>Đã ẩn ({studioHiddenPanels.length})</span>
                    </button>
                    {studioHiddenMenuOpen && (
                      <div className="absolute top-full left-0 z-30 mt-1.5 w-64 rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
                        <div className="mb-1.5 flex items-center justify-between border-b border-slate-100 pb-1.5">
                          <span className="text-[11px] font-semibold text-slate-800">
                            Chi tiết đang ẩn trong khối
                          </span>
                          <button
                            type="button"
                            onClick={handleUnhideAllStudio}
                            className="rounded bg-blue-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-blue-700"
                          >
                            Hiện tất cả (U)
                          </button>
                        </div>
                        <div className="max-h-48 divide-y divide-slate-100 overflow-y-auto">
                          {studioHiddenPanels.map((hp) => (
                            <div
                              key={hp.localId}
                              className="flex items-center justify-between gap-2 py-1 text-[11px]"
                            >
                              <span className="truncate text-slate-700">
                                <span className="mr-1 font-mono font-semibold text-slate-900">
                                  {hp.code}
                                </span>
                                {hp.name}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleToggleHideLocalPanel(hp.localId)
                                }
                                className="flex shrink-0 items-center gap-1 rounded border border-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 hover:bg-blue-50"
                              >
                                <Eye className="h-3 w-3" />
                                <span>Hiện</span>
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Top-right Compact Camera Angles */}
              <div className="absolute top-3 right-3 z-20 flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-1 shadow-xs">
                {(
                  [
                    {id: 'iso', label: '3D'},
                    {id: 'front', label: 'Trước'},
                    {id: 'back', label: 'Sau'},
                    {id: 'left', label: 'Trái'},
                    {id: 'right', label: 'Phải'},
                    {id: 'top', label: 'Trên'},
                  ] as {id: CameraViewId; label: string}[]
                ).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setStudioCam(c.id);
                      setStudioCamTick((t) => t + 1);
                    }}
                    className={`rounded px-2 py-1 text-[11px] font-medium ${
                      studioCam === c.id
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              {/* Bottom Isolated Studio Visual & Hide/Show Bar */}
              <div className="absolute bottom-3 left-1/2 z-20 flex max-w-[96%] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 shadow-sm">
                {/* Category Hide/Show Toggles */}
                {(
                  [
                    {
                      key: 'doors',
                      label: 'Cánh',
                      active: studioShowDoors,
                      toggle: () => setStudioShowDoors((v) => !v),
                    },
                    {
                      key: 'carcass',
                      label: 'Thùng',
                      active: studioShowCarcass,
                      toggle: () => setStudioShowCarcass((v) => !v),
                    },
                    {
                      key: 'internals',
                      label: 'Đợt/Kéo',
                      active: studioShowInternals,
                      toggle: () => setStudioShowInternals((v) => !v),
                    },
                    {
                      key: 'back',
                      label: 'Hậu',
                      active: studioShowBack,
                      toggle: () => setStudioShowBack((v) => !v),
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={item.toggle}
                    title={item.active ? `Ẩn ${item.label}` : `Hiện ${item.label}`}
                    className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap ${
                      item.active
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-400 line-through hover:text-slate-700'
                    }`}
                  >
                    {item.active ? (
                      <Eye className="h-3 w-3" />
                    ) : (
                      <EyeOff className="h-3 w-3" />
                    )}
                    <span>{item.label}</span>
                  </button>
                ))}

                <div className="mx-0.5 h-4 w-px bg-slate-200" />

                <button
                  type="button"
                  onClick={() => setStudioOpenDoors((v) => !v)}
                  className={`rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap ${
                    studioOpenDoors
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Mở cánh
                </button>
                <button
                  type="button"
                  onClick={() => setStudioShowJoinery((v) => !v)}
                  className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap ${
                    studioShowJoinery
                      ? 'bg-amber-600 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Eye className="h-3 w-3" />
                  <span>Liên kết</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStudioShowEdge((v) => !v)}
                  className={`rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap ${
                    studioShowEdge
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Nẹp
                </button>
                <button
                  type="button"
                  onClick={() => setStudioXray((v) => !v)}
                  className={`rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap ${
                    studioXray
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  X-Ray
                </button>
                <button
                  type="button"
                  onClick={() => setStudioShowDims((v) => !v)}
                  className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap ${
                    studioShowDims
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Ruler className="h-3 w-3" />
                  <span>KT</span>
                </button>
                <div className="mx-0.5 h-4 w-px bg-slate-200" />
                <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
                  <span className="whitespace-nowrap">Tách</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={studioExplode}
                    onChange={(e) => setStudioExplode(Number(e.target.value))}
                    className="h-1.5 w-14 accent-blue-600"
                  />
                </div>
              </div>
            </div>
          )}

          {/* 2D Geometric Panel Contour Editor (Visible in 'split' and '2d' modes) */}
          {viewMode !== '3d' && selectedPanel && (
            <div
              className={`min-h-0 flex flex-col overflow-hidden ${
                viewMode === 'split' ? 'h-[52%]' : 'flex-1'
              }`}
            >
              {/* Quick Panel Switcher Bar for 2D Contour Editor */}
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-100 px-3.5 py-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[11px] font-semibold text-slate-700 whitespace-nowrap">
                    Tấm đang sửa biên dạng:
                  </span>
                  <select
                    value={selectedPanel.localId}
                    onChange={(e) => setSelectedLocalId(e.target.value)}
                    className="h-7 rounded border border-slate-300 bg-white px-2 text-xs font-medium text-slate-900"
                  >
                    {isolatedPanels.map((p) => (
                      <option key={p.localId} value={p.localId}>
                        {p.code} · {p.name} ({p.cutLength}×{p.cutWidth}mm)
                        {module.panelContourOverrides?.[p.localId]
                          ? ' ★ Đã vẽ lại'
                          : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <span className="font-mono text-[11px] text-slate-500 whitespace-nowrap">
                  Đồng bộ 3D + Nesting + G-code
                </span>
              </div>

              <div className="flex-1 min-h-0 overflow-hidden">
                <PanelContourEditor
                  panel={selectedPanel}
                  panelOps={selectedPanelOps}
                  contourOverride={
                    module.panelContourOverrides?.[selectedPanel.localId]
                  }
                  onChangeContour={(ov) =>
                    handleSetPanelContour(selectedPanel.localId, ov)
                  }
                />
              </div>
            </div>
          )}
        </div>

        {/* =================================================================== */}
        {/* RIGHT DOCKED PARAMETER PANEL (LIVE VIEW NEVER BLOCKED)              */}
        {/* =================================================================== */}
        <aside className="flex w-[440px] xl:w-[500px] shrink-0 flex-col border-l border-slate-200 bg-white">
          {/* Docked Tab Strip */}
          <div className="grid grid-cols-5 border-b border-slate-200 bg-slate-50 p-1.5 gap-1">
            {tabs.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(t.id);
                    if (t.id === 'contour' && viewMode === '3d') {
                      setViewMode('split');
                    }
                  }}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-md px-1 py-1.5 text-[11px] font-medium transition-colors ${
                    active
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-white hover:text-slate-900'
                  }`}
                >
                  {t.icon}
                  <span className="truncate max-w-full">{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* Scrollable Docked Tab Body */}
          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            {/* ============================================================ */}
            {/* TAB 1: KÍCH THƯỚC & KẾT CẤU                                  */}
            {/* ============================================================ */}
            {activeTab === 'structure' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900">
                    Kích thước phủ bì & Chân đế
                  </h3>
                  <div className="mt-2.5 grid grid-cols-2 gap-3">
                    <NumberField
                      label="Rộng phủ bì (W)"
                      value={config.width}
                      min={250}
                      max={2400}
                      step={10}
                      onChange={(v) => patchConfig({width: v})}
                    />
                    <NumberField
                      label="Cao tổng (H)"
                      value={config.height}
                      min={300}
                      max={2600}
                      step={10}
                      onChange={(v) => patchConfig({height: v})}
                    />
                    <NumberField
                      label="Sâu thùng (D)"
                      value={config.depth}
                      min={200}
                      max={800}
                      step={10}
                      onChange={(v) => patchConfig({depth: v})}
                    />
                    <NumberField
                      label="Chân đế / Len"
                      value={config.plinthHeight}
                      min={0}
                      max={200}
                      step={10}
                      hint="0 = treo"
                      onChange={(v) => patchConfig({plinthHeight: v})}
                    />
                  </div>
                </div>

                {/* Structural Shell Toggles (Custom Block & Empty Frame Editing) */}
                <div className="border-t border-slate-200 pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-slate-900">
                      Bật / Tắt từng mặt vỏ thùng
                    </h3>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          patchConfig({
                            plinthHeight: 0,
                            baseStyle: 'none',
                            customShell: {
                              left: false,
                              right: false,
                              top: false,
                              bottom: false,
                              back: false,
                              plinth: false,
                            },
                          })
                        }
                        className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      >
                        Khung trống
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          patchConfig({
                            customShell: {
                              left: true,
                              right: true,
                              top: true,
                              bottom: true,
                              back: true,
                              plinth: true,
                            },
                          })
                        }
                        className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700 hover:bg-blue-100"
                      >
                        Đủ vỏ
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-1.5">
                    {(
                      [
                        {key: 'left', label: 'Hồi trái'},
                        {key: 'right', label: 'Hồi phải'},
                        {key: 'top', label: 'Nóc tủ'},
                        {key: 'bottom', label: 'Đáy tủ'},
                        {key: 'back', label: 'Hậu tủ'},
                        {key: 'plinth', label: 'Len chân'},
                      ] as {key: keyof CustomShellOptions; label: string}[]
                    ).map((sItem) => {
                      const currentShell: CustomShellOptions = {
                        left: config.customShell?.left ?? true,
                        right: config.customShell?.right ?? true,
                        top: config.customShell?.top ?? true,
                        bottom: config.customShell?.bottom ?? true,
                        back: config.customShell?.back ?? true,
                        plinth: config.customShell?.plinth ?? true,
                      };
                      const on = currentShell[sItem.key];
                      return (
                        <button
                          key={sItem.key}
                          type="button"
                          onClick={() => {
                            const nextShell: CustomShellOptions = {
                              ...currentShell,
                              [sItem.key]: !on,
                            };
                            patchConfig({customShell: nextShell});
                          }}
                          className={`flex items-center justify-between rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                            on
                              ? 'border-blue-600 bg-blue-50/70 text-blue-900'
                              : 'border-slate-200 bg-slate-50 text-slate-400 hover:bg-white hover:text-slate-700'
                          }`}
                        >
                          <span>{sItem.label}</span>
                          <span
                            className={`flex h-3.5 w-3.5 items-center justify-center rounded border ${
                              on
                                ? 'border-blue-600 bg-blue-600 text-white'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {on && <Check className="h-2.5 w-2.5" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-slate-200 pt-4 space-y-3.5">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Kết cấu thùng, Độ dày & Đợt chuẩn
                  </h3>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="col-span-2">
                      <label className="mb-1 block text-[11px] font-medium text-slate-700">
                        Kiểu nóc thùng tủ
                      </label>
                      <select
                        value={config.topStyle}
                        onChange={(e) =>
                          patchConfig({
                            topStyle: e.target.value as 'full' | 'stretchers',
                          })
                        }
                        className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900"
                      >
                        <option value="stretchers">
                          2 thanh giằng nóc (Tủ bếp dưới)
                        </option>
                        <option value="full">
                          Tấm nóc kín toàn phần (Tủ treo / Tủ áo)
                        </option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-700">
                        Độ dày ván thùng
                      </label>
                      <select
                        value={config.boardThickness}
                        onChange={(e) =>
                          patchConfig({boardThickness: Number(e.target.value)})
                        }
                        className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 font-mono text-xs text-slate-900"
                      >
                        <option value={15}>15 mm</option>
                        <option value={17}>17 mm (MDF VN)</option>
                        <option value={18}>18 mm (MFC/Plywood)</option>
                        <option value={25}>25 mm (Hệ dày)</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-700">
                        Độ dày ván hậu
                      </label>
                      <select
                        value={config.backThickness}
                        onChange={(e) =>
                          patchConfig({backThickness: Number(e.target.value)})
                        }
                        className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 font-mono text-xs text-slate-900"
                      >
                        <option value={6}>6 mm</option>
                        <option value={9}>9 mm (Chuẩn)</option>
                        <option value={12}>12 mm</option>
                        <option value={17}>17 mm (Hậu dày)</option>
                      </select>
                    </div>

                    <div className="col-span-2">
                      <NumberField
                        label="Đợt lùi so với mép trước"
                        value={config.shelfSetback}
                        min={0}
                        max={120}
                        onChange={(v) => patchConfig({shelfSetback: v})}
                      />
                    </div>
                  </div>
                </div>

                {/* Deep Carcass Joint Controls: Nóc/Đáy lọt-phủ & Hậu phủ trái/phủ phải/chành hèm */}
                <div className="border-t border-slate-200 pt-4">
                  <CarcassJointControls
                    config={config}
                    onPatchConfig={patchConfig}
                  />
                </div>

                {/* Add/Edit Individual Functional Panels (Empty-frame & Deep Customization) */}
                <div className="border-t border-slate-200 pt-4">
                  <CustomPanelsEditor
                    config={config}
                    projectMaterials={projectMaterials}
                    onChangeCustomPanels={(next) =>
                      patchConfig({customPanels: next})
                    }
                    onSelectLocalPanel={(localId) =>
                      setSelectedLocalId(localId)
                    }
                  />
                </div>

                <div className="border-t border-slate-200 pt-4 space-y-3">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Chân đế & Mặt đá hoàn thiện (MelaminaPRO)
                  </h3>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-700">
                      Kiểu chân đế thùng tủ
                    </label>
                    <select
                      value={
                        config.baseStyle ??
                        (config.plinthHeight > 0 ? 'plinth' : 'none')
                      }
                      onChange={(e) => {
                        const nextStyle = e.target.value as BaseSupportStyle;
                        patchConfig({
                          baseStyle: nextStyle,
                          plinthHeight:
                            nextStyle === 'none'
                              ? 0
                              : Math.max(80, config.plinthHeight || 100),
                        });
                      }}
                      className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900"
                    >
                      <option value="plinth">Len chân kín (Plinth / Zócalo)</option>
                      <option value="legs">Chân tăng chỉnh 3D (ABS Legs)</option>
                      <option value="none">Không chân (Tủ treo tường)</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-200 bg-slate-50/70 px-2.5 py-2">
                      <div>
                        <div className="text-xs font-medium text-slate-900">
                          Mặt đá bếp
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Dày {config.countertopThickness ?? 20}mm
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={Boolean(config.hasCountertop)}
                        onChange={(e) =>
                          patchConfig({hasCountertop: e.target.checked})
                        }
                        className="h-4 w-4 rounded border-slate-300 text-blue-600"
                      />
                    </label>

                    <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-200 bg-slate-50/70 px-2.5 py-2">
                      <div>
                        <div className="text-xs font-medium text-slate-900">
                          Len đá tường
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Cao 110mm
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        disabled={!config.hasCountertop}
                        checked={Boolean(config.hasCountertop && config.hasBacksplash)}
                        onChange={(e) =>
                          patchConfig({hasBacksplash: e.target.checked})
                        }
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 disabled:opacity-40"
                      />
                    </label>
                  </div>

                  <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-200 bg-slate-50/70 px-3 py-2">
                    <span className="text-xs font-medium text-slate-800">
                      Hiển thị đường trục đồng tim (Bếp – Hút mùi)
                    </span>
                    <input
                      type="checkbox"
                      checked={config.showCenterline}
                      onChange={(e) =>
                        patchConfig({showCenterline: e.target.checked})
                      }
                      className="h-4 w-4 rounded border-slate-300 text-blue-600"
                    />
                  </label>
                </div>

                {/* Quick Switch Module Template */}
                <div className="border-t border-slate-200 pt-4">
                  <label className="mb-1.5 block text-xs font-semibold text-slate-900">
                    Đổi nhanh mẫu tủ MelaminaPRO cho {module.code}
                  </label>
                  <select
                    value={config.preset}
                    onChange={(e) => {
                      const pid = e.target.value as CabinetPresetId;
                      const p = CABINET_PRESETS[pid];
                      onUpdateModule({
                        ...module,
                        label: p.label,
                        elevationY: p.defaultElevationY,
                        config: structuredClone(p.config),
                        manualEdgeOverrides: {},
                        panelMaterialOverrides: {},
                        panelContourOverrides: {},
                      });
                      setActiveBayIdx(0);
                    }}
                    className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900"
                  >
                    {(Object.keys(CABINET_PRESETS) as CabinetPresetId[]).map(
                      (pid) => {
                        const p = CABINET_PRESETS[pid];
                        return (
                          <option key={pid} value={pid}>
                            {p.label} ({p.config.width}×{p.config.height}×{p.config.depth})
                          </option>
                        );
                      },
                    )}
                  </select>
                </div>
              </div>
            )}

            {/* ============================================================ */}
            {/* TAB 2: KHOANG DỌC, CÁNH & NGĂN KÉO                           */}
            {/* ============================================================ */}
            {activeTab === 'front' && (
              <div className="space-y-5">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      <Columns3 className="h-3.5 w-3.5 text-blue-600" />
                      <span>
                        Chia khoang dọc ({columns.length} khoang)
                      </span>
                    </h3>
                    <button
                      type="button"
                      disabled={columns.length >= 4}
                      onClick={handleAddColumn}
                      className="flex items-center gap-1 rounded bg-blue-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Thêm khoang</span>
                    </button>
                  </div>

                  {/* Interactive 2D Bay Schematic */}
                  <div className="flex gap-1.5 rounded-lg border border-slate-200 bg-slate-100 p-1.5">
                    {columns.map((col, idx) => {
                      const isSel = idx === safeBayIdx;
                      const totalR = columns.reduce(
                        (s, c) => s + Math.max(0.25, c.widthRatio || 1),
                        0,
                      );
                      const estW = Math.round(
                        ((config.width - (columns.length + 1) * config.boardThickness) *
                          Math.max(0.25, col.widthRatio || 1)) /
                          totalR,
                      );
                      return (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() => setActiveBayIdx(idx)}
                          style={{flexGrow: Math.max(0.4, col.widthRatio || 1)}}
                          className={`flex flex-col items-center justify-between rounded border p-2 text-center transition-colors ${
                            isSel
                              ? 'border-blue-600 bg-white ring-2 ring-blue-100'
                              : 'border-slate-200 bg-slate-50 hover:bg-white'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between font-mono text-[10px]">
                            <span className="font-bold text-blue-700">K{idx + 1}</span>
                            <span className="text-slate-500">~{estW}</span>
                          </div>
                          <div className="my-1 text-[11px] font-semibold text-slate-900 truncate max-w-full">
                            {col.label}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {col.shelfCount} đợt · {col.drawerCount} kéo
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {activeCol && (
                    <div className="rounded-lg border border-blue-200 bg-blue-50/35 p-3 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-blue-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                            K{safeBayIdx + 1}
                          </span>
                          <input
                            type="text"
                            value={activeCol.label}
                            onChange={(e) =>
                              patchActiveColumn({label: e.target.value})
                            }
                            className="h-7 w-36 rounded border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-900"
                          />
                        </div>
                        {columns.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveColumn(safeBayIdx)}
                            className="flex items-center gap-1 rounded border border-red-200 bg-white px-2 py-1 text-[10px] font-medium text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Xóa khoang</span>
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <NumberField
                          label="Tỷ lệ rộng"
                          value={activeCol.widthRatio}
                          min={0.4}
                          max={3}
                          step={0.1}
                          unit="x"
                          onChange={(v) => patchActiveColumn({widthRatio: v})}
                        />
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-700">
                            Cánh của khoang
                          </label>
                          <select
                            value={activeCol.doorMode}
                            onChange={(e) =>
                              patchActiveColumn({
                                doorMode: e.target.value as DoorSwingType,
                              })
                            }
                            className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900"
                          >
                            <option value="double">2 cánh đối xứng</option>
                            <option value="left">1 cánh trái</option>
                            <option value="right">1 cánh phải</option>
                            <option value="flip_up">Cánh lật Piston</option>
                            <option value="none">Không cánh</option>
                          </select>
                        </div>
                        <NumberField
                          label="Đợt ngang"
                          value={activeCol.shelfCount}
                          min={0}
                          max={8}
                          unit="đợt"
                          onChange={(v) => patchActiveColumn({shelfCount: v})}
                        />
                        <NumberField
                          label="Ngăn kéo"
                          value={activeCol.drawerCount}
                          min={0}
                          max={6}
                          unit="ngăn"
                          onChange={(v) => patchActiveColumn({drawerCount: v})}
                        />
                        <NumberField
                          label="Tầng trên (Loft)"
                          value={activeCol.topLoftHeight}
                          min={0}
                          max={700}
                          step={20}
                          onChange={(v) => patchActiveColumn({topLoftHeight: v})}
                        />
                        <NumberField
                          label="Hộc Lò nướng"
                          value={activeCol.applianceNicheHeight}
                          min={0}
                          max={900}
                          step={20}
                          onChange={(v) =>
                            patchActiveColumn({applianceNicheHeight: v})
                          }
                        />
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-700">
                            Vị trí ngăn kéo
                          </label>
                          <select
                            value={activeCol.drawersPosition}
                            onChange={(e) =>
                              patchActiveColumn({
                                drawersPosition: e.target.value as 'bottom' | 'top',
                              })
                            }
                            className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900"
                          >
                            <option value="bottom">Nằm dưới</option>
                            <option value="top">Nằm trên</option>
                          </select>
                        </div>
                        <NumberField
                          label="Che góc mù chữ L"
                          value={activeCol.blindFillerWidth ?? 0}
                          min={0}
                          max={700}
                          step={10}
                          onChange={(v) =>
                            patchActiveColumn({blindFillerWidth: v})
                          }
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex cursor-pointer items-center justify-between rounded border border-slate-200 bg-white px-2.5 py-1.5">
                          <span className="text-[11px] font-medium text-slate-800">
                            Thanh treo Inox
                          </span>
                          <input
                            type="checkbox"
                            checked={activeCol.hasHangingRod}
                            onChange={(e) =>
                              patchActiveColumn({hasHangingRod: e.target.checked})
                            }
                            className="h-3.5 w-3.5 rounded text-blue-600"
                          />
                        </label>
                        <label className="flex cursor-pointer items-center justify-between rounded border border-slate-200 bg-white px-2.5 py-1.5">
                          <span className="text-[11px] font-medium text-slate-800">
                            Đợt giày 18°
                          </span>
                          <input
                            type="checkbox"
                            checked={activeCol.slantedShelves}
                            onChange={(e) =>
                              patchActiveColumn({slantedShelves: e.target.checked})
                            }
                            className="h-3.5 w-3.5 rounded text-blue-600"
                          />
                        </label>
                      </div>
                    </div>
                  )}
                </div>

                {/* Door Face Style & Handle / Gola */}
                <div className="border-t border-slate-200 pt-4 space-y-3">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Phong cách cánh & Tay nắm
                  </h3>
                  <div className="grid grid-cols-3 gap-2">
                    {(Object.keys(DOOR_STYLE_META) as DoorFaceStyle[]).map((st) => {
                      const meta = DOOR_STYLE_META[st];
                      const active = (config.doorStyle ?? 'flat') === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={() => patchConfig({doorStyle: st})}
                          className={`rounded-md border p-2 text-left transition-colors ${
                            active
                              ? 'border-blue-600 bg-blue-50/70'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="text-[11px] font-semibold text-slate-900">
                            {meta.label}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {(Object.keys(HANDLE_STYLE_META) as HandleStyle[]).map((hs) => {
                      const meta = HANDLE_STYLE_META[hs];
                      const active = (config.handleStyle ?? 'bar') === hs;
                      return (
                        <button
                          key={hs}
                          type="button"
                          onClick={() => patchConfig({handleStyle: hs})}
                          className={`rounded-md border p-2 text-left transition-colors ${
                            active
                              ? 'border-blue-600 bg-blue-50/70'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="text-[11px] font-semibold text-slate-900">
                            {meta.label}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {meta.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-700">
                        Kiểu trùm cánh
                      </label>
                      <select
                        value={config.doorOverlay}
                        onChange={(e) =>
                          patchConfig({
                            doorOverlay: e.target.value as DoorOverlayType,
                          })
                        }
                        className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900"
                      >
                        <option value="full_overlay">Phủ ngoài (Thẳng)</option>
                        <option value="half_overlay">Nửa phủ (Cong vừa)</option>
                        <option value="inset">Lọt lòng (Cong nhiều)</option>
                      </select>
                    </div>
                    <NumberField
                      label="Khe hở cánh"
                      value={config.doorGap}
                      min={1.5}
                      max={6}
                      step={0.5}
                      onChange={(v) => patchConfig({doorGap: v})}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        {id: 'undermount', title: 'Ray âm giảm chấn'},
                        {id: 'side_mount', title: 'Ray bi 3 tầng'},
                      ] as {id: DrawerSlideType; title: string}[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => patchConfig({slideType: opt.id})}
                        className={`rounded-md border px-2.5 py-2 text-left text-xs font-medium ${
                          config.slideType === opt.id
                            ? 'border-blue-600 bg-blue-50/70 text-blue-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {opt.title}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================ */}
            {/* TAB 3: CHỈNH SỬA BIÊN DẠNG HÌNH HỌC TỪNG TẤM (2D CAD -> 3D)  */}
            {/* ============================================================ */}
            {activeTab === 'contour' && (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-900">
                      Vẽ lại biên dạng hình học trực tiếp từng tấm
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Chọn tấm bên dưới (hoặc nhấp trực tiếp trên 3D bên trái) để vát góc, khoét chữ L, vòm cung hoặc tự vẽ đa giác 2D.
                    </p>
                  </div>
                  {customContourCount > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateModule({...module, panelContourOverrides: {}})
                      }
                      className="flex shrink-0 items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Reset tất cả</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setViewMode('split')}
                    className={`rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                      viewMode === 'split'
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Xem song song 3D + 2D
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('2d')}
                    className={`rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                      viewMode === '2d'
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Phóng to bản vẽ 2D
                  </button>
                </div>

                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {isolatedPanels.map((p) => {
                    const isSel = selectedPanel?.localId === p.localId;
                    const isHidden = studioHiddenLocalSet.has(p.localId);
                    const ov = module.panelContourOverrides?.[p.localId];
                    return (
                      <div
                        key={p.localId}
                        onClick={() => {
                          setSelectedLocalId(p.localId);
                          if (viewMode === '3d') setViewMode('split');
                        }}
                        className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-2 transition-colors ${
                          isHidden
                            ? 'bg-amber-50/40 opacity-65'
                            : isSel
                              ? 'bg-blue-50/80'
                              : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            title={isHidden ? 'Hiện lại tấm này' : 'Ẩn tấm này trên 3D'}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleHideLocalPanel(p.localId);
                            }}
                            className={`rounded p-1 transition-colors shrink-0 ${
                              isHidden
                                ? 'text-amber-600 hover:bg-amber-100'
                                : 'text-slate-400 hover:bg-slate-200/70 hover:text-slate-700'
                            }`}
                          >
                            {isHidden ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[11px] font-bold text-slate-900">
                                {p.code}
                              </span>
                              <span className="truncate text-xs font-medium text-slate-800">
                                {p.name}
                              </span>
                            </div>
                            <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                              {p.cutLength} × {p.cutWidth} × {p.thickness} mm
                              {ov && (
                                <span className="ml-1.5 font-sans font-semibold text-blue-700">
                                  · {ov.presetLabel ?? `${ov.points.length} đỉnh`}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {ov && (
                            <button
                              type="button"
                              title="Khôi phục chữ nhật"
                              onClick={() =>
                                handleSetPanelContour(p.localId, null)
                              }
                              className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:text-red-600"
                            >
                              <RotateCcw className="h-3 w-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedLocalId(p.localId);
                              if (viewMode === '3d') setViewMode('split');
                            }}
                            className={`rounded px-2 py-1 text-[11px] font-medium ${
                              isSel
                                ? 'bg-blue-600 text-white'
                                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            Vẽ 2D
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ============================================================ */}
            {/* TAB 4: VẬT LIỆU TỪNG TẤM & DÁN CẠNH 4 MÉP                    */}
            {/* ============================================================ */}
            {activeTab === 'materials' && (
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Vật liệu mặc định & Quy tắc dán cạnh
                  </h3>
                  <button
                    type="button"
                    onClick={onOpenProjectCatalog}
                    className="flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50"
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    <span>Ván dự án</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Vật liệu thùng tủ
                    </label>
                    <select
                      value={config.material}
                      onChange={(e) => patchConfig({material: e.target.value})}
                      className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900"
                    >
                      {projectMaterials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.shortLabel} ({m.code} · {m.thickness}mm)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Vật liệu mặt cánh & ngăn kéo
                    </label>
                    <select
                      value={config.frontFinish}
                      onChange={(e) =>
                        patchConfig({frontFinish: e.target.value})
                      }
                      className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900"
                    >
                      <option value="same">Đồng bộ với thùng tủ</option>
                      {projectMaterials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.shortLabel} ({m.code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Quy tắc dán cạnh tự động
                    </label>
                    <select
                      value={config.autoEdgeRule}
                      onChange={(e) =>
                        patchConfig({
                          autoEdgeRule: e.target.value as AutoEdgeRuleId,
                        })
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
                </div>

                {/* Selected Panel Material & 4-Edge Override */}
                {selectedPanel && (
                  <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-3 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900">
                        {selectedPanel.code} · {selectedPanel.name}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">
                        {selectedPanel.cutLength}×{selectedPanel.cutWidth}
                      </span>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-700">
                        Vật liệu riêng cho tấm này
                      </label>
                      <select
                        value={
                          module.panelMaterialOverrides?.[selectedPanel.localId] ??
                          '__default__'
                        }
                        onChange={(e) =>
                          handleSetPanelMaterial(
                            selectedPanel.localId,
                            e.target.value,
                          )
                        }
                        className="h-8 w-full rounded border border-slate-200 bg-white px-2 text-xs text-slate-900"
                      >
                        <option value="__default__">
                          Mặc định ({selectedPanel.materialLabel})
                        </option>
                        {projectMaterials.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.shortLabel} ({m.code} · {m.thickness}mm)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <span className="text-[11px] font-medium text-slate-700">
                          Dán cạnh 4 mép (mm)
                        </span>
                        {selectedPanel.hasManualEdge && (
                          <button
                            type="button"
                            onClick={() =>
                              handleResetPanelEdge(selectedPanel.localId)
                            }
                            className="text-[10px] font-medium text-blue-700 hover:underline"
                          >
                            Về tự động
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            {k: 'top', l: 'Trên'},
                            {k: 'bottom', l: 'Dưới'},
                            {k: 'left', l: 'Trái'},
                            {k: 'right', l: 'Phải'},
                          ] as {k: keyof EdgeBanding; l: string}[]
                        ).map((side) => (
                          <div key={side.k} className="flex items-center gap-1.5">
                            <span className="w-8 text-[11px] text-slate-600">
                              {side.l}
                            </span>
                            <select
                              value={selectedPanel.edgeBanding[side.k]}
                              onChange={(ev) =>
                                handleSetPanelEdge(
                                  selectedPanel.localId,
                                  selectedPanel.edgeBanding,
                                  side.k,
                                  Number(ev.target.value),
                                )
                              }
                              className="h-7 flex-1 rounded border border-slate-200 bg-white px-1.5 font-mono text-[11px]"
                            >
                              {EDGE_OPTIONS.map((v) => (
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
                )}

                {/* Per-panel quick table */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>
                      Chọn tấm ({customMaterialCount} đổi ván · {manualEdgeCount} dán tay)
                    </span>
                    <button
                      type="button"
                      onClick={() => setStudioShowEdge((v) => !v)}
                      className="flex items-center gap-1 text-emerald-700 hover:underline"
                    >
                      <Paintbrush className="h-3 w-3" />
                      <span>{studioShowEdge ? 'Ẩn màu nẹp' : 'Hiện màu nẹp'}</span>
                    </button>
                  </div>
                  <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded border border-slate-200">
                    {isolatedPanels.map((p) => {
                      const isSel = selectedPanel?.localId === p.localId;
                      const isHidden = studioHiddenLocalSet.has(p.localId);
                      return (
                        <div
                          key={p.localId}
                          onClick={() => setSelectedLocalId(p.localId)}
                          className={`flex w-full cursor-pointer items-center justify-between gap-1.5 px-2 py-1.5 text-left text-xs ${
                            isHidden
                              ? 'bg-amber-50/40 opacity-65'
                              : isSel
                                ? 'bg-blue-50 font-semibold text-blue-900'
                                : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <button
                              type="button"
                              title={isHidden ? 'Hiện lại tấm này' : 'Ẩn tấm này trên 3D'}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleHideLocalPanel(p.localId);
                              }}
                              className={`rounded p-0.5 shrink-0 ${
                                isHidden
                                  ? 'text-amber-600 hover:bg-amber-100'
                                  : 'text-slate-400 hover:bg-slate-200/70 hover:text-slate-700'
                              }`}
                            >
                              {isHidden ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <span className="truncate">
                              <span className="font-mono text-[11px] mr-1.5">
                                {p.code}
                              </span>
                              {p.name}
                            </span>
                          </div>
                          <span className="flex items-center gap-1.5 shrink-0">
                            <span
                              className="h-2.5 w-2.5 rounded-xs border border-slate-300"
                              style={{backgroundColor: p.colorHex}}
                            />
                            <span className="font-mono text-[10px] text-slate-500">
                              {p.cutLength}×{p.cutWidth}
                            </span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================ */}
            {/* TAB 5: VỊ TRÍ & XOAY KHỐI TRONG MẶT BẰNG PHÒNG               */}
            {/* ============================================================ */}
            {activeTab === 'position' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900">
                    Tọa độ lắp đặt khối {module.code} trong phòng
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Phòng hiện tại: {room.width} × {room.depth} × {room.ceilingHeight} mm
                  </p>
                  <div className="mt-3 grid grid-cols-3 gap-2.5">
                    <NumberField
                      label="Cách tường trái (X)"
                      value={module.offsetX}
                      min={-200}
                      max={room.width + 200}
                      step={10}
                      onChange={(v) => onUpdateModule({...module, offsetX: v})}
                    />
                    <NumberField
                      label="Cao độ đáy (Y)"
                      value={module.elevationY}
                      min={0}
                      max={room.ceilingHeight - 200}
                      step={10}
                      onChange={(v) => onUpdateModule({...module, elevationY: v})}
                    />
                    <NumberField
                      label="Cách tường sau (Z)"
                      value={module.offsetZ}
                      min={-100}
                      max={room.depth}
                      step={10}
                      onChange={(v) => onUpdateModule({...module, offsetZ: v})}
                    />
                  </div>
                </div>

                <div className="border-t border-slate-200 pt-4">
                  <label className="mb-2 block text-xs font-semibold text-slate-900">
                    Góc xoay khối trong mặt bằng
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {([0, 90, -90, 180] as const).map((deg) => (
                      <button
                        key={deg}
                        type="button"
                        onClick={() => onUpdateModule({...module, rotationY: deg})}
                        className={`rounded-md border py-2 font-mono text-xs font-semibold ${
                          module.rotationY === deg
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {deg}°
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
