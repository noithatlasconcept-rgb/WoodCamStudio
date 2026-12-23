import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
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
  DOOR_SWING_META,
  DRAWER_BOTTOM_PRESET_META,
  HANDLE_STYLE_META,
  mergeDrawerBoxConfig,
} from '../config/presets';
import {
  analyzeDoorHingeShelfAvoidance,
  buildLedGrooveOps,
  generateSystemJoineryOps,
} from '../engine/joinery';
import {
  computeSystemAccessories,
  createClonedPanelSpecs,
  generateSystemPanels,
  resolveModuleColumns,
} from '../engine/parametric';
import {
  analyzeModuleOversize,
  STANDARD_SHEET_LENGTH_MM,
  STANDARD_SHEET_WIDTH_MM,
} from '../engine/sheetSplit';
import {CabinetScene3D} from '../three/CabinetScene3D';
import {
  AutoEdgeRuleId,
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
  DrawerSplitMode,
  EdgeBanding,
  JoineryRules,
  Panel,
  PanelContourOverride,
  PanelResizeAnchor,
  PanelSizeOverride,
  ProjectMaterial,
  RoomConfig,
  Vec3,
} from '../types/cabinet';
import {
  CarcassJointControls,
  CustomPanelsEditor,
  DEFAULT_DOOR_STOPPER,
} from './CabinetJointControls';
import {CompartmentAttachmentsEditor} from './CompartmentAttachmentsEditor';
import {
  DoorHardwareConfigModal,
  DoorHardwareTab,
} from './DoorHardwareConfigModal';
import {DrawerConfigModal} from './DrawerConfigModal';
import {NumericInput} from './NumericInput';
import {PanelContourEditor} from './PanelContourEditor';
import {PanelLedAndCopyPanel} from './PanelLedAndCopyPanel';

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
  onChangeJoineryRules?: (next: JoineryRules) => void;
  onUpdateModule: (updated: CabinetModule) => void;
  onCommitModuleDimensions?: (updated: CabinetModule) => void;
  onRequestOversizeSplit?: (moduleId: string) => void;
  onResetSinglePanel?: (localId: string) => void;
  onResetModuleOverrides?: () => void;
  onOpenProjectCatalog: () => void;
  theme?: 'dark' | 'light';
  hasAttachedJoinery?: boolean;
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
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  hint?: string;
  onChange: (val: number) => void;
  onCommit?: (val: number) => void;
}) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-1.5">
        <label className="text-[11px] font-medium text-slate-300 truncate">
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
          onCommit={onCommit}
          className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] pr-9 pl-2.5 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-600 focus:outline-none"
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
  onChangeJoineryRules,
  onUpdateModule,
  onCommitModuleDimensions,
  onRequestOversizeSplit,
  onResetSinglePanel,
  onResetModuleOverrides,
  onOpenProjectCatalog,
  theme = 'dark',
  hasAttachedJoinery = false,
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
  const [drawerModalOpen, setDrawerModalOpen] = useState(false);
  const [doorModalOpen, setDoorModalOpen] = useState(false);
  const [doorModalTab, setDoorModalTab] = useState<DoorHardwareTab>('door');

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
  const isolatedOps = useMemo(() => {
    const base =
      hasAttachedJoinery || studioShowJoinery
        ? generateSystemJoineryOps(isolatedModules, isolatedPanels, joineryRules)
        : [];
    const ledOps = buildLedGrooveOps(isolatedModules, isolatedPanels);
    return ledOps.length > 0 ? [...base, ...ledOps] : base;
  }, [hasAttachedJoinery, studioShowJoinery, isolatedModules, isolatedPanels, joineryRules]);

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
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedPanel
      ) {
        e.preventDefault();
        const isCloned = (module.clonedPanels ?? []).some(
          (c) => c.localId === selectedPanel.localId,
        );
        if (isCloned) {
          const remainingClones = (module.clonedPanels ?? []).filter(
            (c) => c.localId !== selectedPanel.localId,
          );
          const nextLed = {...(module.panelLedGrooves ?? {})};
          delete nextLed[selectedPanel.localId];
          onUpdateModule({
            ...module,
            clonedPanels:
              remainingClones.length > 0 ? remainingClones : undefined,
            panelLedGrooves:
              Object.keys(nextLed).length > 0 ? nextLed : undefined,
          });
        } else {
          const nextDeleted = Array.from(
            new Set([
              ...(module.deletedPanelLocalIds ?? []),
              selectedPanel.localId,
            ]),
          );
          onUpdateModule({
            ...module,
            deletedPanelLocalIds: nextDeleted,
          });
        }
        setSelectedLocalId('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isOpen,
    selectedPanel,
    handleToggleHideLocalPanel,
    handleUnhideAllStudio,
    module,
    onUpdateModule,
  ]);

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

  const handleSetPanelPosition = (localId: string, offset: Vec3 | null) => {
    const next = {...(module.panelPositionOverrides ?? {})};
    if (!offset || (offset.x === 0 && offset.y === 0 && offset.z === 0)) {
      delete next[localId];
    } else {
      next[localId] = {
        x: Math.round(offset.x * 10) / 10,
        y: Math.round(offset.y * 10) / 10,
        z: Math.round(offset.z * 10) / 10,
      };
    }
    onUpdateModule({
      ...module,
      panelPositionOverrides: next,
    });
  };

  const handleSetPanelSize = (
    localId: string,
    override: PanelSizeOverride | null,
  ) => {
    const next = {...(module.panelSizeOverrides ?? {})};
    if (
      !override ||
      (override.lengthMm == null &&
        override.widthMm == null &&
        override.thicknessMm == null)
    ) {
      delete next[localId];
    } else {
      next[localId] = override;
    }
    onUpdateModule({
      ...module,
      panelSizeOverrides: Object.keys(next).length > 0 ? next : undefined,
    });
  };

  const customContourCount = Object.keys(
    module.panelContourOverrides ?? {},
  ).length;
  const customSizeCount = Object.keys(module.panelSizeOverrides ?? {}).length;
  const movedPanelCount = Object.keys(
    module.panelPositionOverrides ?? {},
  ).length;
  const customMaterialCount = Object.keys(
    module.panelMaterialOverrides ?? {},
  ).length;
  const manualEdgeCount = Object.keys(module.manualEdgeOverrides ?? {}).length;
  const moduleManualOpsCount = (joineryRules.manualOps ?? []).filter(
    (op) => op.moduleId === module.id,
  ).length;
  const totalModuleOverrideCount =
    customContourCount +
    customSizeCount +
    movedPanelCount +
    customMaterialCount +
    manualEdgeCount +
    moduleManualOpsCount;

  const hasSinglePanelOverride = (localId: string) =>
    Boolean(
      module.panelPositionOverrides?.[localId] ||
        module.panelContourOverrides?.[localId] ||
        module.panelSizeOverrides?.[localId] ||
        module.panelMaterialOverrides?.[localId] ||
        module.manualEdgeOverrides?.[localId] ||
        (joineryRules.manualOps ?? []).some(
          (op) => op.moduleId === module.id && op.panelLocalId === localId,
        ),
    );

  const triggerResetSinglePanel = (localId: string) => {
    if (onResetSinglePanel) {
      onResetSinglePanel(localId);
      return;
    }
    const nextPos = {...(module.panelPositionOverrides ?? {})};
    delete nextPos[localId];
    const nextContour = {...(module.panelContourOverrides ?? {})};
    delete nextContour[localId];
    const nextSize = {...(module.panelSizeOverrides ?? {})};
    delete nextSize[localId];
    const nextMat = {...(module.panelMaterialOverrides ?? {})};
    delete nextMat[localId];
    const nextEdge = {...(module.manualEdgeOverrides ?? {})};
    delete nextEdge[localId];
    onUpdateModule({
      ...module,
      panelPositionOverrides: nextPos,
      panelContourOverrides: nextContour,
      panelSizeOverrides:
        Object.keys(nextSize).length > 0 ? nextSize : undefined,
      panelMaterialOverrides: nextMat,
      manualEdgeOverrides: nextEdge,
    });
  };

  const triggerResetAllModuleOverrides = () => {
    if (onResetModuleOverrides) {
      onResetModuleOverrides();
      return;
    }
    onUpdateModule({
      ...module,
      panelPositionOverrides: {},
      panelContourOverrides: {},
      panelSizeOverrides: undefined,
      panelMaterialOverrides: {},
      manualEdgeOverrides: {},
    });
  };

  const tabs: {id: DeepTabId; label: string; icon: React.ReactNode}[] = [
    {id: 'structure', label: 'Kết cấu', icon: <Box className="h-3.5 w-3.5" />},
    {id: 'front', label: 'Khoang & Cánh', icon: <DoorOpen className="h-3.5 w-3.5" />},
    {
      id: 'contour',
      label:
        customContourCount + customSizeCount + movedPanelCount > 0
          ? `Tấm (${customContourCount + customSizeCount + movedPanelCount})`
          : 'Tấm & 2D',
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
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0B0D11] text-slate-100">
      {/* ===================================================================== */}
      {/* TOP DEDICATED STUDIO HEADER BAR                                       */}
      {/* ===================================================================== */}
      <header className="flex h-13 shrink-0 items-center justify-between gap-4 border-b border-white/[0.09] bg-[#151924] px-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-7 px-2 shrink-0 items-center justify-center rounded bg-blue-600 font-mono text-xs font-bold text-white">
            {module.code}
          </span>
          <input
            type="text"
            value={module.label}
            onChange={(e) => onUpdateModule({...module, label: e.target.value})}
            className="w-48 sm:w-56 rounded border border-transparent bg-transparent px-1.5 py-0.5 text-sm font-semibold text-slate-100 hover:border-white/[0.14] focus:border-blue-600 focus:bg-[#1B1F2B] focus:outline-none"
          />
          <span className="hidden md:inline font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
            {config.width} × {config.height} × {config.depth} mm ·{' '}
            {isolatedPanels.length} tấm
          </span>
        </div>

        {/* Isolated Studio View Switcher: 3D | Split 3D+2D | Full 2D Contour */}
        <div className="flex items-center gap-1 rounded-lg bg-[#1B1F2B] p-1">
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
                  ? 'bg-[#151924] text-blue-400 shadow-xs'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {vm.icon}
              <span>{vm.label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {totalModuleOverrideCount > 0 && (
            <button
              type="button"
              onClick={triggerResetAllModuleOverrides}
              title="Đặt lại toàn bộ tùy chỉnh vị trí, 2D, vật liệu & dán cạnh của tất cả tấm trong khối"
              className="flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset cả khối ({totalModuleOverrideCount})</span>
            </button>
          )}
          {onUndo && onRedo && (
            <div className="flex items-center rounded-md border border-white/[0.09] bg-[#151924] p-0.5">
              <button
                type="button"
                disabled={!canUndo}
                onClick={onUndo}
                title="Hoàn tác (Ctrl+Z)"
                className="flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-300 hover:bg-white/[0.08] disabled:opacity-35 disabled:hover:bg-transparent"
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Undo</span>
              </button>
              <span className="h-4 w-px bg-white/[0.1]" />
              <button
                type="button"
                disabled={!canRedo}
                onClick={onRedo}
                title="Làm lại (Ctrl+Y)"
                className="flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-300 hover:bg-white/[0.08] disabled:opacity-35 disabled:hover:bg-transparent"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 whitespace-nowrap"
          >
            Hoàn tất & Về mặt bằng
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-white/[0.08] hover:text-white"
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
        <div className="flex flex-1 min-w-0 flex-col overflow-hidden bg-[#0B0D11]">
          {/* Isolated 3D Canvas (Visible in '3d' and 'split' modes) */}
          {viewMode !== '2d' && (
            <div
              className={`relative min-h-0 overflow-hidden ${
                viewMode === 'split'
                  ? 'h-[48%] border-b border-white/[0.14]'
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
                theme={theme}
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
                <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-lg border border-white/[0.09] bg-[#151924] px-2.5 py-1.5 text-[11px] shadow-xs">
                  <span className="font-semibold text-slate-200">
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
                            : 'border border-white/[0.09] bg-[#121620] text-slate-300 hover:bg-white/[0.08]'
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
                        className="flex items-center gap-1 rounded bg-blue-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-blue-500"
                      >
                        <PenTool className="h-3 w-3" />
                        <span>Vẽ biên dạng</span>
                      </button>
                      {hasSinglePanelOverride(selectedPanel.localId) && (
                        <button
                          type="button"
                          onClick={() =>
                            triggerResetSinglePanel(selectedPanel.localId)
                          }
                          title="Đặt lại toàn bộ chỉnh sửa của tấm đang chọn (vị trí, 2D, ván, nẹp, khoan thủ công)"
                          className="flex items-center gap-1 rounded border border-amber-400/40 bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/30"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Reset tấm</span>
                        </button>
                      )}
                    </>
                  )}
                </div>

                {/* Hidden Panels Restore Dropdown */}
                {studioHiddenPanels.length > 0 && (
                  <div className="pointer-events-auto relative">
                    <button
                      type="button"
                      onClick={() => setStudioHiddenMenuOpen((v) => !v)}
                      className="flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 shadow-xs hover:bg-amber-500/25"
                    >
                      <EyeOff className="h-3.5 w-3.5" />
                      <span>Đã ẩn ({studioHiddenPanels.length})</span>
                    </button>
                    {studioHiddenMenuOpen && (
                      <div className="absolute top-full left-0 z-30 mt-1.5 w-64 rounded-lg border border-white/[0.09] bg-[#151924] p-2 shadow-lg">
                        <div className="mb-1.5 flex items-center justify-between border-b border-white/[0.06] pb-1.5">
                          <span className="text-[11px] font-semibold text-slate-200">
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
                        <div className="max-h-48 divide-y divide-white/[0.06] overflow-y-auto">
                          {studioHiddenPanels.map((hp) => (
                            <div
                              key={hp.localId}
                              className="flex items-center justify-between gap-2 py-1 text-[11px]"
                            >
                              <span className="truncate text-slate-300">
                                <span className="mr-1 font-mono font-semibold text-slate-100">
                                  {hp.code}
                                </span>
                                {hp.name}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleToggleHideLocalPanel(hp.localId)
                                }
                                className="flex shrink-0 items-center gap-1 rounded border border-white/[0.09] px-1.5 py-0.5 text-[10px] font-medium text-blue-400 hover:bg-blue-500/15"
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
              <div className="absolute top-3 right-3 z-20 flex items-center gap-0.5 rounded-lg border border-white/[0.09] bg-[#151924] p-1 shadow-xs">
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
                        : 'text-slate-400 hover:bg-white/[0.08]'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              {/* Bottom Isolated Studio Visual & Hide/Show Bar */}
              <div className="absolute bottom-3 left-1/2 z-20 flex max-w-[96%] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-lg border border-white/[0.09] bg-[#151924] px-2.5 py-1.5 shadow-sm">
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
                        ? 'bg-blue-600 text-white'
                        : 'bg-[#1B1F2B] text-slate-400 line-through hover:text-slate-100'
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

                <div className="mx-0.5 h-4 w-px bg-white/[0.1]" />

                <button
                  type="button"
                  onClick={() => setStudioOpenDoors((v) => !v)}
                  className={`rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap ${
                    studioOpenDoors
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:bg-white/[0.08]'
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
                      : 'text-slate-400 hover:bg-white/[0.08]'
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
                      : 'text-slate-400 hover:bg-white/[0.08]'
                  }`}
                >
                  Nẹp
                </button>
                <button
                  type="button"
                  onClick={() => setStudioXray((v) => !v)}
                  className={`rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap ${
                    studioXray
                      ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                      : 'text-slate-400 hover:bg-white/[0.08]'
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
                      : 'text-slate-400 hover:bg-white/[0.08]'
                  }`}
                >
                  <Ruler className="h-3 w-3" />
                  <span>KT</span>
                </button>
                <div className="mx-0.5 h-4 w-px bg-white/[0.1]" />
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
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
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.09] bg-[#1B1F2B] px-3.5 py-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[11px] font-semibold text-slate-300 whitespace-nowrap">
                    Tấm đang sửa biên dạng:
                  </span>
                  <select
                    value={selectedPanel.localId}
                    onChange={(e) => setSelectedLocalId(e.target.value)}
                    className="h-7 rounded border border-white/[0.14] bg-[#151924] px-2 text-xs font-medium text-slate-100"
                  >
                    {isolatedPanels.map((p) => (
                      <option key={p.localId} value={p.localId}>
                        {p.code} · {p.name} ({p.finishedLength}×{p.finishedWidth}×{p.thickness}mm)
                        {module.panelSizeOverrides?.[p.localId]
                          ? ' · Sửa KT'
                          : ''}
                        {module.panelContourOverrides?.[p.localId]
                          ? ' ★ Đã vẽ lại'
                          : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap">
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
                  sizeOverride={
                    module.panelSizeOverrides?.[selectedPanel.localId]
                  }
                  onChangeSize={(ov) =>
                    handleSetPanelSize(selectedPanel.localId, ov)
                  }
                  theme={theme}
                />
              </div>
            </div>
          )}
        </div>

        {/* =================================================================== */}
        {/* RIGHT DOCKED PARAMETER PANEL (LIVE VIEW NEVER BLOCKED)              */}
        {/* =================================================================== */}
        <aside className="flex w-[440px] xl:w-[500px] shrink-0 flex-col border-l border-white/[0.09] bg-[#151924]">
          {/* Docked Tab Strip */}
          <div className="grid grid-cols-5 border-b border-white/[0.09] bg-[#121620] p-1.5 gap-1">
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
                      : 'text-slate-400 hover:bg-[#151924]/[0.08] hover:text-white'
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
                  <h3 className="text-xs font-semibold text-slate-100">
                    Kích thước phủ bì & Chân đế
                  </h3>
                  <div className="mt-2.5 grid grid-cols-2 gap-3">
                    <NumberField
                      label="Rộng phủ bì (W)"
                      value={config.width}
                      min={250}
                      max={12000}
                      step={10}
                      onChange={(v) => patchConfig({width: v})}
                      onCommit={(v) =>
                        onCommitModuleDimensions?.({
                          ...module,
                          config: {...config, width: v},
                        })
                      }
                    />
                    <NumberField
                      label="Cao tổng (H)"
                      value={config.height}
                      min={300}
                      max={6000}
                      step={10}
                      onChange={(v) => patchConfig({height: v})}
                      onCommit={(v) =>
                        onCommitModuleDimensions?.({
                          ...module,
                          config: {...config, height: v},
                        })
                      }
                    />
                    <NumberField
                      label="Sâu thùng (D)"
                      value={config.depth}
                      min={200}
                      max={2440}
                      step={10}
                      onChange={(v) => patchConfig({depth: v})}
                      onCommit={(v) =>
                        onCommitModuleDimensions?.({
                          ...module,
                          config: {...config, depth: v},
                        })
                      }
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
                  {(() => {
                    const ovAnalysis = analyzeModuleOversize(
                      config,
                      room,
                      projectMaterials,
                      STANDARD_SHEET_LENGTH_MM,
                      STANDARD_SHEET_WIDTH_MM,
                    );
                    return (
                      <div className="mt-3 space-y-2">
                        {ovAnalysis.isOversize && (
                          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                            <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                              <span>
                                Vượt khổ ván chuẩn {STANDARD_SHEET_WIDTH_MM}×
                                {STANDARD_SHEET_LENGTH_MM}mm
                              </span>
                            </div>
                            <div className="mt-0.5 text-[10px] text-amber-200/90">
                              {ovAnalysis.summaryReason}
                            </div>
                          </div>
                        )}
                        {onRequestOversizeSplit && (
                          <button
                            type="button"
                            onClick={() => onRequestOversizeSplit(module.id)}
                            className={`flex w-full items-center justify-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                              ovAnalysis.isOversize
                                ? 'border-amber-400/50 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30'
                                : 'border-blue-500/35 bg-blue-500/10 text-blue-300 hover:bg-blue-500/20'
                            }`}
                          >
                            <SplitSquareHorizontal className="h-3.5 w-3.5" />
                            <span>
                              {ovAnalysis.isOversize
                                ? `Tách không gian ngay (Gợi ý ${ovAnalysis.recommendedSplitCols}×${ovAnalysis.recommendedSplitRows} khối)`
                                : 'Tách khối & quy định kích thước từng module'}
                            </span>
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Structural Shell Toggles (Custom Block & Empty Frame Editing) */}
                <div className="border-t border-white/[0.09] pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-slate-100">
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
                        className="rounded border border-white/[0.09] bg-[#121620] px-2 py-0.5 text-[10px] font-medium text-slate-400 hover:bg-white/[0.08] hover:text-white"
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
                        className="rounded border border-blue-500/35 bg-blue-500/15 px-2 py-0.5 text-[10px] font-medium text-blue-400 hover:bg-blue-500/25"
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
                              ? 'border-blue-600 bg-blue-500/15 text-blue-200'
                              : 'border-white/[0.09] bg-[#121620] text-slate-400 hover:bg-[#151924]/[0.08] hover:text-slate-100'
                          }`}
                        >
                          <span>{sItem.label}</span>
                          <span
                            className={`flex h-3.5 w-3.5 items-center justify-center rounded border ${
                              on
                                ? 'border-blue-600 bg-blue-600 text-white'
                                : 'border-white/[0.14] bg-[#151924]'
                            }`}
                          >
                            {on && <Check className="h-2.5 w-2.5" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-white/[0.09] pt-4 space-y-3.5">
                  <h3 className="text-xs font-semibold text-slate-100">
                    Kết cấu thùng, Độ dày & Đợt chuẩn
                  </h3>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="col-span-2">
                      <label className="mb-1 block text-[11px] font-medium text-slate-300">
                        Kiểu nóc thùng tủ
                      </label>
                      <select
                        value={config.topStyle}
                        onChange={(e) =>
                          patchConfig({
                            topStyle: e.target.value as 'full' | 'stretchers',
                          })
                        }
                        className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-2 text-xs text-slate-100"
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
                      <label className="mb-1 block text-[11px] font-medium text-slate-300">
                        Độ dày ván thùng
                      </label>
                      <select
                        value={config.boardThickness}
                        onChange={(e) =>
                          patchConfig({boardThickness: Number(e.target.value)})
                        }
                        className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-2 font-mono text-xs text-slate-100"
                      >
                        <option value={15}>15 mm</option>
                        <option value={17}>17 mm (MDF VN)</option>
                        <option value={18}>18 mm (MFC/Plywood)</option>
                        <option value={25}>25 mm (Hệ dày)</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-300">
                        Độ dày ván hậu
                      </label>
                      <select
                        value={config.backThickness}
                        onChange={(e) =>
                          patchConfig({backThickness: Number(e.target.value)})
                        }
                        className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-2 font-mono text-xs text-slate-100"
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
                <div className="border-t border-white/[0.09] pt-4">
                  <CarcassJointControls
                    config={config}
                    onPatchConfig={patchConfig}
                    projectMaterials={projectMaterials}
                  />
                </div>

                {/* Add/Edit Individual Functional Panels (Empty-frame & Deep Customization) */}
                <div className="border-t border-white/[0.09] pt-4">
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

                <div className="border-t border-white/[0.09] pt-4 space-y-3">
                  <h3 className="text-xs font-semibold text-slate-100">
                    Mặt đá hoàn thiện & Trục đồng tim
                  </h3>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex cursor-pointer items-center justify-between rounded-md border border-white/[0.09] bg-[#10141E] px-2.5 py-2">
                      <div>
                        <div className="text-xs font-medium text-slate-100">
                          Mặt đá bếp
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Dày {config.countertopThickness ?? 20}mm
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={Boolean(config.hasCountertop)}
                        onChange={(e) =>
                          patchConfig({hasCountertop: e.target.checked})
                        }
                        className="h-4 w-4 rounded border-white/[0.14] text-blue-400"
                      />
                    </label>

                    <label className="flex cursor-pointer items-center justify-between rounded-md border border-white/[0.09] bg-[#10141E] px-2.5 py-2">
                      <div>
                        <div className="text-xs font-medium text-slate-100">
                          Len đá tường
                        </div>
                        <div className="text-[10px] text-slate-400">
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
                        className="h-4 w-4 rounded border-white/[0.14] text-blue-400 disabled:opacity-40"
                      />
                    </label>
                  </div>

                  <label className="flex cursor-pointer items-center justify-between rounded-md border border-white/[0.09] bg-[#10141E] px-3 py-2">
                    <span className="text-xs font-medium text-slate-200">
                      Hiển thị đường trục đồng tim (Bếp – Hút mùi)
                    </span>
                    <input
                      type="checkbox"
                      checked={config.showCenterline}
                      onChange={(e) =>
                        patchConfig({showCenterline: e.target.checked})
                      }
                      className="h-4 w-4 rounded border-white/[0.14] text-blue-400"
                    />
                  </label>
                </div>

                {/* Quick Switch Module Template */}
                <div className="border-t border-white/[0.09] pt-4">
                  <label className="mb-1.5 block text-xs font-semibold text-slate-100">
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
                        panelSizeOverrides: undefined,
                        panelPositionOverrides: {},
                      });
                      setActiveBayIdx(0);
                    }}
                    className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-2 text-xs text-slate-100"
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
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                      <Columns3 className="h-3.5 w-3.5 text-blue-400" />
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
                  <div className="flex gap-1.5 rounded-lg border border-white/[0.09] bg-[#1B1F2B] p-1.5">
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
                              ? 'border-blue-600 bg-[#151924] ring-2 ring-blue-500/30'
                              : 'border-white/[0.09] bg-[#121620] hover:bg-[#151924]/[0.08]'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between font-mono text-[10px]">
                            <span className="font-bold text-blue-400">K{idx + 1}</span>
                            <span className="text-slate-400">~{estW}</span>
                          </div>
                          <div className="my-1 text-[11px] font-semibold text-slate-100 truncate max-w-full">
                            {col.label}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {col.shelfCount} đợt ·{' '}
                            {(col.drawerCols ?? 1) > 1 && col.drawerCount > 0
                              ? `${col.drawerCount}×${col.drawerCols} kéo`
                              : `${col.drawerCount} kéo`}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {activeCol && (
                    <div className="rounded-lg border border-blue-500/35 bg-blue-500/10 p-3 space-y-3">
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
                            className="h-7 w-36 rounded border border-white/[0.09] bg-[#151924] px-2 text-xs font-semibold text-slate-100"
                          />
                        </div>
                        {columns.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveColumn(safeBayIdx)}
                            className="flex items-center gap-1 rounded border border-red-400/35 bg-[#151924] px-2 py-1 text-[10px] font-medium text-red-400 hover:bg-red-500/20"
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
                          <label className="mb-1 block text-[11px] font-medium text-slate-300">
                            Cánh của khoang
                          </label>
                          <select
                            value={activeCol.doorMode}
                            onChange={(e) =>
                              patchActiveColumn({
                                doorMode: e.target.value as DoorSwingType,
                              })
                            }
                            className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-2 text-xs text-slate-100"
                          >
                            {(Object.keys(DOOR_SWING_META) as DoorSwingType[]).map(
                              (dm) => (
                                <option key={dm} value={dm}>
                                  {DOOR_SWING_META[dm].label}
                                </option>
                              ),
                            )}
                          </select>
                        </div>
                        {(activeCol.doorMode !== 'none' ||
                          activeCol.drawerCount > 0) && (
                          <>
                            <div>
                              <label className="mb-1 block text-[11px] font-medium text-slate-300">
                                Loại mặt cánh / thoại
                              </label>
                              <select
                                value={activeCol.doorStyle ?? ''}
                                onChange={(e) =>
                                  patchActiveColumn({
                                    doorStyle:
                                      (e.target.value as DoorFaceStyle) ||
                                      undefined,
                                  })
                                }
                                className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-2 text-xs text-slate-100"
                              >
                                <option value="">Theo mặc định tủ</option>
                                {(
                                  Object.keys(DOOR_STYLE_META) as DoorFaceStyle[]
                                ).map((st) => (
                                  <option key={st} value={st}>
                                    {DOOR_STYLE_META[st].label}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="mb-1 block text-[11px] font-medium text-slate-300">
                                Kiểu trùm cánh / thoại
                              </label>
                              <select
                                value={activeCol.doorOverlay ?? ''}
                                onChange={(e) =>
                                  patchActiveColumn({
                                    doorOverlay:
                                      (e.target.value as DoorOverlayType) ||
                                      undefined,
                                  })
                                }
                                className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-2 text-xs text-slate-100"
                              >
                                <option value="">Theo mặc định tủ</option>
                                <option value="full_overlay">Phủ ngoài</option>
                                <option value="half_overlay">Nửa cạnh</option>
                                <option value="inset">Lọt lòng</option>
                              </select>
                            </div>
                          </>
                        )}
                        <NumberField
                          label="Đợt ngang"
                          value={activeCol.shelfCount}
                          min={0}
                          max={8}
                          unit="đợt"
                          onChange={(v) => patchActiveColumn({shelfCount: v})}
                        />
                        <NumberField
                          label="Ngăn kéo (hàng dọc)"
                          value={activeCol.drawerCount}
                          min={0}
                          max={6}
                          unit="hàng"
                          onChange={(v) => patchActiveColumn({drawerCount: v})}
                        />
                        {activeCol.drawerCount > 0 && (
                          <>
                            <NumberField
                              label="Chia ngang thoại"
                              value={activeCol.drawerCols ?? 1}
                              min={1}
                              max={4}
                              unit="cột"
                              onChange={(v) =>
                                patchActiveColumn({
                                  drawerCols: Math.max(1, Math.min(4, Math.round(v))),
                                })
                              }
                            />
                            {(activeCol.drawerCols ?? 1) > 1 && (
                              <div>
                                <label className="mb-1 block text-[11px] font-medium text-slate-300">
                                  Kết cấu chia ngang
                                </label>
                                <select
                                  value={
                                    activeCol.drawerSplitMode ??
                                    'separate_boxes'
                                  }
                                  onChange={(e) =>
                                    patchActiveColumn({
                                      drawerSplitMode: e.target
                                        .value as DrawerSplitMode,
                                    })
                                  }
                                  className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-2 text-xs text-slate-100"
                                >
                                  <option value="separate_boxes">
                                    Hộc độc lập (có vách giữa)
                                  </option>
                                  <option value="split_front_only">
                                    Chia mặt trên 1 hộc lớn
                                  </option>
                                </select>
                              </div>
                            )}
                          </>
                        )}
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
                          <label className="mb-1 block text-[11px] font-medium text-slate-300">
                            Vị trí ngăn kéo
                          </label>
                          <select
                            value={activeCol.drawersPosition}
                            onChange={(e) =>
                              patchActiveColumn({
                                drawersPosition: e.target.value as 'bottom' | 'top',
                              })
                            }
                            className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-2 text-xs text-slate-100"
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
                        <label className="flex cursor-pointer items-center justify-between rounded border border-white/[0.09] bg-[#151924] px-2.5 py-1.5">
                          <span className="text-[11px] font-medium text-slate-200">
                            Thanh treo Inox
                          </span>
                          <input
                            type="checkbox"
                            checked={activeCol.hasHangingRod}
                            onChange={(e) =>
                              patchActiveColumn({hasHangingRod: e.target.checked})
                            }
                            className="h-3.5 w-3.5 rounded text-blue-400"
                          />
                        </label>
                        <label className="flex cursor-pointer items-center justify-between rounded border border-white/[0.09] bg-[#151924] px-2.5 py-1.5">
                          <span className="text-[11px] font-medium text-slate-200">
                            Đợt giày 18°
                          </span>
                          <input
                            type="checkbox"
                            checked={activeCol.slantedShelves}
                            onChange={(e) =>
                              patchActiveColumn({slantedShelves: e.target.checked})
                            }
                            className="h-3.5 w-3.5 rounded text-blue-400"
                          />
                        </label>
                      </div>
                    </div>
                  )}
                </div>

                {/* Per-Subdivided-Space Doors & Drawers ("Thoại") Attachment Studio */}
                <div className="border-t border-white/[0.09] pt-4">
                  <CompartmentAttachmentsEditor
                    config={config}
                    projectMaterials={projectMaterials}
                    onChangeAttachments={(spaceAttachments) =>
                      patchConfig({spaceAttachments})
                    }
                  />
                </div>

                {/* Grouped Multi-Option Hardware & Front Cards (Zero Scroll Clutter) */}
                <div className="border-t border-white/[0.09] pt-4 space-y-3">
                  <div className="flex items-baseline justify-between">
                    <h3 className="text-xs font-semibold text-slate-100">
                      Cánh, Tay nắm, Bản lề, Thanh chặn &amp; Ngăn kéo
                    </h3>
                    <span className="text-[10px] text-slate-400">
                      Mở hộp thoại nhiều tùy chọn
                    </span>
                  </div>

                  {/* Card 1: Doors, Bevel 45°, Handles, Shelf-Avoiding Hinges & Stopper */}
                  {(() => {
                    const ds = {
                      ...DEFAULT_DOOR_STOPPER,
                      ...(config.doorStopper ?? {}),
                    };
                    const styleLabel =
                      DOOR_STYLE_META[config.doorStyle ?? 'flat'].label;
                    const overlayLabel =
                      config.doorOverlay === 'inset'
                        ? 'Lọt lòng'
                        : config.doorOverlay === 'half_overlay'
                          ? 'Nửa cạnh'
                          : 'Phủ ngoài';
                    const handleLabel =
                      HANDLE_STYLE_META[config.handleStyle ?? 'bar'].label;
                    const hingeReports = analyzeDoorHingeShelfAvoidance(
                      isolatedPanels,
                      joineryRules,
                    );
                    const shiftedHinges = hingeReports.reduce(
                      (s, r) => s + r.shiftedCount,
                      0,
                    );
                    const autoAvoid =
                      joineryRules.hingeAutoAvoidShelves !== false;
                    const openDoorTab = (tab: DoorHardwareTab) => {
                      setDoorModalTab(tab);
                      setDoorModalOpen(true);
                    };

                    return (
                      <div className="space-y-2.5 rounded-lg border border-white/[0.09] bg-[#141925] p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-100">
                              Mặt cánh, Tay nắm, Bản lề &amp; Thanh chặn
                            </div>
                            <div className="mt-1 text-[11px] leading-relaxed text-slate-400">
                              {styleLabel}
                              {(config.doorStyle ?? 'flat') === 'bevel_45'
                                ? ` (${config.bevel45GapMm ?? 22}mm · ${config.bevel45AngleDeg ?? 45}°)`
                                : ''}{' '}
                              · {overlayLabel} · {handleLabel} ·{' '}
                              {autoAvoid ? (
                                <span className="text-emerald-400">
                                  Bản lề tự né đợt
                                  {shiftedHinges > 0
                                    ? ` (${shiftedHinges} vị trí)`
                                    : ''}
                                </span>
                              ) : (
                                <span className="text-amber-300">
                                  Tắt né đợt
                                </span>
                              )}
                              {ds.enabled ? ' · Chặn cánh: Đang bật' : ''}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => openDoorTab('door')}
                            className="flex shrink-0 items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-500 whitespace-nowrap"
                          >
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                            <span>Tùy chỉnh</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-3 gap-1.5 border-t border-white/[0.06] pt-2">
                          <button
                            type="button"
                            onClick={() => openDoorTab('door')}
                            className="rounded-md border border-white/[0.08] bg-[#10141E] px-2 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-white/[0.06] hover:text-white whitespace-nowrap"
                          >
                            Mặt cánh / 45°
                          </button>
                          <button
                            type="button"
                            onClick={() => openDoorTab('hardware')}
                            className="rounded-md border border-white/[0.08] bg-[#10141E] px-2 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-white/[0.06] hover:text-white whitespace-nowrap"
                          >
                            Tay nắm &amp; Bản lề
                          </button>
                          <button
                            type="button"
                            onClick={() => openDoorTab('stopper')}
                            className={`rounded-md border px-2 py-1.5 text-[11px] font-medium whitespace-nowrap ${
                              ds.enabled
                                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                                : 'border-white/[0.08] bg-[#10141E] text-slate-300 hover:bg-white/[0.06] hover:text-white'
                            }`}
                          >
                            Thanh chặn cánh
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Card 2: Drawer Box, Slide, Bottom Joinery & Hinge Spacer */}
                  {(() => {
                    const drwCfg = mergeDrawerBoxConfig(config.drawerBoxConfig);
                    const hasSpacer =
                      drwCfg.spacerEnabled ||
                      drwCfg.boxKind === 'internal_hinge_spacer';
                    const bottomPresetLabel =
                      DRAWER_BOTTOM_PRESET_META[drwCfg.bottomMountPreset].label;
                    return (
                      <div className="space-y-2 rounded-lg border border-white/[0.09] bg-[#141925] p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-100">
                              Hộp ngăn kéo, Đáy kéo &amp; Bạ gia giảm
                            </div>
                            <div className="mt-1 text-[11px] leading-relaxed text-slate-400">
                              {config.slideType === 'undermount'
                                ? 'Ray âm giảm chấn'
                                : 'Ray bi 3 tầng'}{' '}
                              · Đáy {bottomPresetLabel} (
                              {drwCfg.bottomThicknessMm > 0
                                ? drwCfg.bottomThicknessMm
                                : config.backThickness}
                              mm) · Thành{' '}
                              {drwCfg.sideHeightMode === 'fixed'
                                ? `H${drwCfg.sideHeightMm}`
                                : 'Auto'}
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
                            onClick={() => setDrawerModalOpen(true)}
                            className="flex shrink-0 items-center gap-1 rounded-md border border-amber-500/45 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25 whitespace-nowrap"
                          >
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                            <span>Tùy chỉnh</span>
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2 border-t border-white/[0.06] pt-2">
                          <label className="block">
                            <span className="mb-1 block text-[10px] text-slate-400">
                              Ray trượt ngăn kéo
                            </span>
                            <select
                              value={config.slideType}
                              onChange={(e) =>
                                patchConfig({
                                  slideType: e.target.value as DrawerSlideType,
                                })
                              }
                              className="h-7 w-full rounded-md border border-white/[0.09] bg-[#10141E] px-2 text-xs text-slate-100"
                            >
                              <option value="undermount">
                                Ray âm giảm chấn
                              </option>
                              <option value="side_mount">Ray bi 3 tầng</option>
                            </select>
                          </label>
                          <div className="flex items-end">
                            <span className="text-[10px] leading-snug text-slate-500">
                              Bạ gia giảm giúp ngăn kéo âm trong cánh không bị cấn bản lề.
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}

            {/* ============================================================ */}
            {/* TAB 3: DI CHUYỂN TẤM TRONG KHUNG & BIÊN DẠNG HÌNH HỌC 2D     */}
            {/* ============================================================ */}
            {activeTab === 'contour' && (
              <div className="space-y-4">
                {/* Per-panel Direct Dimension Editor (L × W × T + Anchor) */}
                {selectedPanel &&
                  (() => {
                    const sizeOv =
                      module.panelSizeOverrides?.[selectedPanel.localId];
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
                    const anchorU: PanelResizeAnchor =
                      sizeOv?.anchorU ?? 'center';
                    const anchorV: PanelResizeAnchor =
                      sizeOv?.anchorV ?? 'center';

                    const patchSize = (partial: Partial<PanelSizeOverride>) => {
                      const nextOv: PanelSizeOverride = {
                        lengthMm: sizeOv?.lengthMm ?? selectedPanel.finishedLength,
                        widthMm: sizeOv?.widthMm ?? selectedPanel.finishedWidth,
                        thicknessMm: sizeOv?.thicknessMm ?? selectedPanel.thickness,
                        anchorU,
                        anchorV,
                        ...partial,
                      };
                      handleSetPanelSize(selectedPanel.localId, nextOv);
                    };

                    return (
                      <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <Ruler className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                              <span className="truncate text-xs font-semibold text-slate-100">
                                Kích thước tấm: {selectedPanel.code} · {selectedPanel.name}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[10px] text-slate-400">
                              Nhập trực tiếp Dài × Rộng × Dày và chọn neo giữ mép. Đồng bộ 3D, Nesting &amp; BOM.
                            </p>
                          </div>
                          {selectedPanel.hasManualSize && (
                            <button
                              type="button"
                              onClick={() =>
                                handleSetPanelSize(selectedPanel.localId, null)
                              }
                              className="flex shrink-0 items-center gap-1 rounded border border-emerald-400/40 bg-[#151924] px-2 py-1 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/20"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>KT gốc</span>
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <NumberField
                            label="Dài (L)"
                            value={curL}
                            min={30}
                            max={3600}
                            step={1}
                            onChange={(v) => patchSize({lengthMm: v})}
                          />
                          <NumberField
                            label="Rộng (W)"
                            value={curW}
                            min={30}
                            max={2440}
                            step={1}
                            onChange={(v) => patchSize({widthMm: v})}
                          />
                          <NumberField
                            label="Dày (T)"
                            value={curT}
                            min={3}
                            max={60}
                            step={0.5}
                            onChange={(v) => patchSize({thicknessMm: v})}
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-0.5">
                          <div className="flex items-center justify-between gap-1 rounded border border-white/[0.08] bg-[#151924] px-2 py-1">
                            <span className="text-[10px] font-medium text-slate-400">
                              Neo L
                            </span>
                            <div className="flex items-center gap-0.5">
                              {(
                                [
                                  {id: 'start', label: 'Đầu'},
                                  {id: 'center', label: 'Giữa'},
                                  {id: 'end', label: 'Cuối'},
                                ] as const
                              ).map((a) => (
                                <button
                                  key={a.id}
                                  type="button"
                                  onClick={() => patchSize({anchorU: a.id})}
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                    anchorU === a.id
                                      ? 'bg-emerald-600 text-white'
                                      : 'text-slate-400 hover:bg-white/[0.08]'
                                  }`}
                                >
                                  {a.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-1 rounded border border-white/[0.08] bg-[#151924] px-2 py-1">
                            <span className="text-[10px] font-medium text-slate-400">
                              Neo W
                            </span>
                            <div className="flex items-center gap-0.5">
                              {(
                                [
                                  {id: 'start', label: 'Đầu'},
                                  {id: 'center', label: 'Giữa'},
                                  {id: 'end', label: 'Cuối'},
                                ] as const
                              ).map((a) => (
                                <button
                                  key={a.id}
                                  type="button"
                                  onClick={() => patchSize({anchorV: a.id})}
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                    anchorV === a.id
                                      ? 'bg-emerald-600 text-white'
                                      : 'text-slate-400 hover:bg-white/[0.08]'
                                  }`}
                                >
                                  {a.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        {customSizeCount > 0 && (
                          <div className="flex items-center justify-between pt-0.5 text-[10px] text-slate-400">
                            <span>Đã chỉnh kích thước {customSizeCount} tấm</span>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateModule({
                                  ...module,
                                  panelSizeOverrides: undefined,
                                })
                              }
                              className="font-medium text-red-400 hover:underline"
                            >
                              Reset KT tất cả
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                {/* LED Grooves & Panel Duplication directly inside Studio */}
                {selectedPanel && (
                  <PanelLedAndCopyPanel
                    panel={selectedPanel}
                    module={module}
                    onUpdateGrooves={(nextGrooves) => {
                      const nextMap = {...(module.panelLedGrooves ?? {})};
                      if (nextGrooves.length > 0) {
                        nextMap[selectedPanel.localId] = nextGrooves;
                      } else {
                        delete nextMap[selectedPanel.localId];
                      }
                      onUpdateModule({
                        ...module,
                        panelLedGrooves:
                          Object.keys(nextMap).length > 0 ? nextMap : undefined,
                      });
                    }}
                    onDuplicatePanel={(req) => {
                      const existing = module.clonedPanels ?? [];
                      const newSpecs = createClonedPanelSpecs(
                        selectedPanel,
                        existing,
                        {
                          axis: req.axis,
                          stepMm: req.stepMm,
                          count: req.count,
                          copyContour: req.copyContour,
                        },
                      );
                      if (newSpecs.length === 0) return;
                      let nextLed = module.panelLedGrooves;
                      const srcGrooves =
                        module.panelLedGrooves?.[selectedPanel.localId];
                      if (
                        req.copyLedGrooves &&
                        srcGrooves &&
                        srcGrooves.length > 0
                      ) {
                        const copyMap = {...(module.panelLedGrooves ?? {})};
                        for (const spec of newSpecs) {
                          copyMap[spec.localId] = srcGrooves.map((g, idx) => ({
                            ...g,
                            id: `led_${Date.now().toString(36)}_${spec.codeSuffix}_${idx}`,
                          }));
                        }
                        nextLed = copyMap;
                      }
                      onUpdateModule({
                        ...module,
                        clonedPanels: [...existing, ...newSpecs],
                        panelLedGrooves: nextLed,
                      });
                      setSelectedLocalId(newSpecs[0].localId);
                    }}
                  />
                )}

                {/* Clamped 3-Axis Panel Mover inside Cabinet Space W×H×D */}
                {selectedPanel &&
                  (() => {
                    const W = config.width;
                    const H = config.height;
                    const D = config.depth;
                    const home =
                      selectedPanel.homeLocalPosition ??
                      selectedPanel.localPosition;
                    const cur = selectedPanel.localPosition;
                    const sx = selectedPanel.size3D.x;
                    const sy = selectedPanel.size3D.y;
                    const sz = selectedPanel.size3D.z;

                    const isFront =
                      selectedPanel.role === 'door_left' ||
                      selectedPanel.role === 'door_right' ||
                      selectedPanel.role === 'door_flip_up' ||
                      selectedPanel.role === 'drawer_front' ||
                      selectedPanel.role === 'corner_filler';

                    const xMin = -W / 2 + sx / 2;
                    const xMax = Math.max(xMin, W / 2 - sx / 2);
                    const yMin = sy / 2;
                    const yMax = Math.max(yMin, H - sy / 2);
                    const zMin = -D / 2 + sz / 2;
                    const zMax = Math.max(
                      zMin,
                      isFront
                        ? D / 2 + config.boardThickness + 4 - sz / 2
                        : D / 2 - sz / 2,
                    );

                    // User-friendly coordinates measured from cabinet outer edges (0..W, 0..H, 0..D)
                    const edgeX = Math.round((cur.x - sx / 2 + W / 2) * 10) / 10;
                    const edgeY = Math.round((cur.y - sy / 2) * 10) / 10;
                    const edgeZ = Math.round((cur.z - sz / 2 + D / 2) * 10) / 10;

                    const edgeXMax = Math.max(
                      0,
                      Math.round((xMax - sx / 2 + W / 2) * 10) / 10,
                    );
                    const edgeYMax = Math.max(
                      0,
                      Math.round((yMax - sy / 2) * 10) / 10,
                    );
                    const edgeZMax = Math.max(
                      0,
                      Math.round((zMax - sz / 2 + D / 2) * 10) / 10,
                    );

                    const applyEdgePos = (
                      axis: 'x' | 'y' | 'z',
                      nextEdgeVal: number,
                    ) => {
                      const nextLocal: Vec3 = {x: cur.x, y: cur.y, z: cur.z};
                      if (axis === 'x') {
                        const clamped = Math.max(0, Math.min(edgeXMax, nextEdgeVal));
                        nextLocal.x = clamped - W / 2 + sx / 2;
                      } else if (axis === 'y') {
                        const clamped = Math.max(0, Math.min(edgeYMax, nextEdgeVal));
                        nextLocal.y = clamped + sy / 2;
                      } else {
                        const clamped = Math.max(0, Math.min(edgeZMax, nextEdgeVal));
                        nextLocal.z = clamped - D / 2 + sz / 2;
                      }
                      const nextDelta: Vec3 = {
                        x: nextLocal.x - home.x,
                        y: nextLocal.y - home.y,
                        z: nextLocal.z - home.z,
                      };
                      handleSetPanelPosition(selectedPanel.localId, nextDelta);
                    };

                    const axes: {
                      axis: 'x' | 'y' | 'z';
                      label: string;
                      val: number;
                      max: number;
                      hint: string;
                    }[] = [
                      {
                        axis: 'x',
                        label: 'X · Cách mép trái',
                        val: edgeX,
                        max: edgeXMax,
                        hint: `0 – ${Math.round(edgeXMax)}mm`,
                      },
                      {
                        axis: 'y',
                        label: 'Y · Cao độ từ sàn',
                        val: edgeY,
                        max: edgeYMax,
                        hint: `0 – ${Math.round(edgeYMax)}mm`,
                      },
                      {
                        axis: 'z',
                        label: 'Z · Cách mép sau',
                        val: edgeZ,
                        max: edgeZMax,
                        hint: `0 – ${Math.round(edgeZMax)}mm`,
                      },
                    ];

                    return (
                      <div className="rounded-lg border border-blue-500/35 bg-blue-500/10 p-3 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <Move3d className="h-3.5 w-3.5 text-blue-400 shrink-0" />
                              <span className="truncate text-xs font-semibold text-slate-100">
                                Di chuyển tấm: {selectedPanel.code} · {selectedPanel.name}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[10px] text-slate-400">
                              Khóa an toàn trong không gian tủ ({W}×{H}×{D} mm). Đưa 2 tấm giao nhau để tự khấu ngàm CNC.
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {selectedPanel.hasManualPosition && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleSetPanelPosition(
                                    selectedPanel.localId,
                                    null,
                                  )
                                }
                                className="flex shrink-0 items-center gap-1 rounded border border-blue-500/35 bg-[#151924] px-2 py-1 text-[10px] font-semibold text-blue-400 hover:bg-blue-500/15"
                              >
                                <RotateCcw className="h-3 w-3" />
                                <span>Về gốc</span>
                              </button>
                            )}
                            {hasSinglePanelOverride(selectedPanel.localId) && (
                              <button
                                type="button"
                                onClick={() =>
                                  triggerResetSinglePanel(selectedPanel.localId)
                                }
                                title="Reset toàn bộ 1 tấm (vị trí, biên dạng 2D, ván, dán cạnh)"
                                className="flex shrink-0 items-center gap-1 rounded border border-amber-400/40 bg-amber-500/15 px-2 py-1 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/25"
                              >
                                <RotateCcw className="h-3 w-3" />
                                <span>Reset tấm</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {selectedPanel.autoNotches &&
                          selectedPanel.autoNotches.length > 0 && (
                            <div className="rounded border border-red-400/35 bg-red-500/15 px-2.5 py-1.5 text-[10px] font-medium text-red-200">
                              Đang tự động khấu giao nhau:{' '}
                              <span className="font-mono font-bold">
                                {selectedPanel.autoNotches.length} ngàm
                              </span>{' '}
                              · Khử góc dao{' '}
                              <span className="font-semibold">
                                {selectedPanel.autoNotches[0].cornerRelief === 'dogbone'
                                  ? 'Tai chó (Dogbone)'
                                  : selectedPanel.autoNotches[0].cornerRelief === 'tbone'
                                    ? 'Chữ T (T-Bone)'
                                    : 'Góc vuông'}
                              </span>{' '}
                              (Ø{selectedPanel.autoNotches[0].toolDiameterMm}mm)
                            </div>
                          )}

                        <div className="space-y-2">
                          {axes.map((ax) => (
                            <div
                              key={ax.axis}
                              className="rounded-md border border-white/[0.08] bg-[#151924] px-2.5 py-1.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-medium text-slate-300">
                                  {ax.label}
                                </span>
                                <span className="font-mono text-[10px] text-slate-400">
                                  {ax.hint}
                                </span>
                              </div>
                              <div className="mt-1 flex items-center gap-1.5">
                                <input
                                  type="range"
                                  min={0}
                                  max={Math.max(1, ax.max)}
                                  step={1}
                                  disabled={ax.max <= 0.5}
                                  value={Math.min(ax.max, Math.max(0, ax.val))}
                                  onChange={(e) =>
                                    applyEdgePos(ax.axis, Number(e.target.value))
                                  }
                                  className="h-1.5 flex-1 accent-blue-600 disabled:opacity-40"
                                />
                                <NumericInput
                                  value={ax.val}
                                  min={0}
                                  max={ax.max}
                                  step={1}
                                  onChange={(v) => applyEdgePos(ax.axis, v)}
                                  className="h-6 w-16 rounded border border-white/[0.09] bg-[#151924] px-1.5 font-mono text-[11px] tabular-nums text-slate-100"
                                />
                                <div className="flex items-center gap-0.5">
                                  {[-10, -1, 1, 10].map((d) => (
                                    <button
                                      key={d}
                                      type="button"
                                      disabled={ax.max <= 0.5}
                                      onClick={() =>
                                        applyEdgePos(ax.axis, ax.val + d)
                                      }
                                      className="h-6 rounded border border-white/[0.09] bg-[#121620] px-1 font-mono text-[9px] font-semibold text-slate-400 hover:bg-white/[0.08] disabled:opacity-40"
                                    >
                                      {d > 0 ? `+${d}` : d}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>

                        {movedPanelCount > 0 && (
                          <div className="flex items-center justify-between pt-0.5 text-[10px] text-slate-400">
                            <span>Đã dịch chuyển {movedPanelCount} tấm trong khung</span>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateModule({
                                  ...module,
                                  panelPositionOverrides: {},
                                })
                              }
                              className="font-medium text-red-400 hover:underline"
                            >
                              Reset vị trí tất cả
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                <div className="flex items-start justify-between gap-2 border-t border-white/[0.09] pt-3">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-100">
                      Vẽ lại biên dạng hình học trực tiếp từng tấm
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Chọn tấm bên dưới (hoặc nhấp trực tiếp trên 3D) để di chuyển, vát góc, khoét chữ L hoặc tự vẽ đa giác 2D.
                    </p>
                  </div>
                  {customContourCount > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateModule({...module, panelContourOverrides: {}})
                      }
                      className="flex shrink-0 items-center gap-1 rounded border border-white/[0.09] px-2 py-1 text-[11px] text-slate-400 hover:bg-white/[0.06]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Reset 2D</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setViewMode('split')}
                    className={`rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                      viewMode === 'split'
                        ? 'border-blue-600 bg-blue-500/15 text-blue-300'
                        : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.06]'
                    }`}
                  >
                    Xem song song 3D + 2D
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('2d')}
                    className={`rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                      viewMode === '2d'
                        ? 'border-blue-600 bg-blue-500/15 text-blue-300'
                        : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.06]'
                    }`}
                  >
                    Phóng to bản vẽ 2D
                  </button>
                </div>

                <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.09]">
                  {isolatedPanels.map((p) => {
                    const isSel = selectedPanel?.localId === p.localId;
                    const isHidden = studioHiddenLocalSet.has(p.localId);
                    const ov = module.panelContourOverrides?.[p.localId];
                    const notchCount = p.autoNotches?.length ?? 0;
                    return (
                      <div
                        key={p.localId}
                        onClick={() => {
                          setSelectedLocalId(p.localId);
                          if (viewMode === '3d') setViewMode('split');
                        }}
                        className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-2 transition-colors ${
                          isHidden
                            ? 'bg-amber-500/10 opacity-65'
                            : isSel
                              ? 'bg-blue-500/15'
                              : 'hover:bg-white/[0.06]'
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
                                ? 'text-amber-400 hover:bg-amber-500/25'
                                : 'text-slate-400 hover:bg-white/[0.12] hover:text-slate-100'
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
                              <span className="font-mono text-[11px] font-bold text-slate-100">
                                {p.code}
                              </span>
                              <span className="truncate text-xs font-medium text-slate-200">
                                {p.name}
                              </span>
                            </div>
                            <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                              {p.finishedLength} × {p.finishedWidth} × {p.thickness} mm
                              {p.hasManualSize && (
                                <span className="ml-1.5 font-sans font-semibold text-amber-400">
                                  · Sửa KT
                                </span>
                              )}
                              {p.hasManualPosition && (
                                <span className="ml-1.5 font-sans font-semibold text-emerald-400">
                                  · Đã dịch
                                </span>
                              )}
                              {notchCount > 0 && (
                                <span className="ml-1.5 font-sans font-semibold text-red-400">
                                  · Khấu ×{notchCount}
                                </span>
                              )}
                              {ov && (
                                <span className="ml-1.5 font-sans font-semibold text-blue-400">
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
                          {hasSinglePanelOverride(p.localId) && (
                            <button
                              type="button"
                              title="Reset toàn bộ chỉnh sửa của tấm này"
                              onClick={() => triggerResetSinglePanel(p.localId)}
                              className="rounded border border-amber-400/35 bg-amber-500/15 p-1 text-amber-300 hover:bg-amber-500/25"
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
                                : 'border border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.06]'
                            }`}
                          >
                            Sửa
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
                  <h3 className="text-xs font-semibold text-slate-100">
                    Vật liệu mặc định & Quy tắc dán cạnh
                  </h3>
                  <button
                    type="button"
                    onClick={onOpenProjectCatalog}
                    className="flex items-center gap-1 rounded border border-white/[0.09] px-2 py-1 text-[11px] font-medium text-blue-400 hover:bg-blue-500/15"
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    <span>Ván dự án</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-400">
                      Vật liệu thùng tủ
                    </label>
                    <select
                      value={config.material}
                      onChange={(e) => patchConfig({material: e.target.value})}
                      className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-2 text-xs text-slate-100"
                    >
                      {projectMaterials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.shortLabel} ({m.code} · {m.thickness}mm)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-400">
                      Vật liệu mặt cánh & ngăn kéo
                    </label>
                    <select
                      value={config.frontFinish}
                      onChange={(e) =>
                        patchConfig({frontFinish: e.target.value})
                      }
                      className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-2 text-xs text-slate-100"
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
                    <label className="mb-1 block text-[11px] font-medium text-slate-400">
                      Quy tắc dán cạnh tự động
                    </label>
                    <select
                      value={config.autoEdgeRule}
                      onChange={(e) =>
                        patchConfig({
                          autoEdgeRule: e.target.value as AutoEdgeRuleId,
                        })
                      }
                      className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-2 text-xs text-slate-100"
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
                  <div className="rounded-lg border border-blue-500/35 bg-blue-500/10 p-3 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-100">
                        {selectedPanel.code} · {selectedPanel.name}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {selectedPanel.cutLength}×{selectedPanel.cutWidth}
                      </span>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-300">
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
                        className="h-8 w-full rounded border border-white/[0.09] bg-[#151924] px-2 text-xs text-slate-100"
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
                        <span className="text-[11px] font-medium text-slate-300">
                          Dán cạnh 4 mép (mm)
                        </span>
                        {selectedPanel.hasManualEdge && (
                          <button
                            type="button"
                            onClick={() =>
                              handleResetPanelEdge(selectedPanel.localId)
                            }
                            className="text-[10px] font-medium text-blue-400 hover:underline"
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
                            <span className="w-8 text-[11px] text-slate-400">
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
                              className="h-7 flex-1 rounded border border-white/[0.09] bg-[#151924] px-1.5 font-mono text-[11px]"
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
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>
                      Chọn tấm ({customMaterialCount} đổi ván · {manualEdgeCount} dán tay)
                    </span>
                    <button
                      type="button"
                      onClick={() => setStudioShowEdge((v) => !v)}
                      className="flex items-center gap-1 text-emerald-400 hover:underline"
                    >
                      <Paintbrush className="h-3 w-3" />
                      <span>{studioShowEdge ? 'Ẩn màu nẹp' : 'Hiện màu nẹp'}</span>
                    </button>
                  </div>
                  <div className="max-h-56 divide-y divide-white/[0.06] overflow-y-auto rounded border border-white/[0.09]">
                    {isolatedPanels.map((p) => {
                      const isSel = selectedPanel?.localId === p.localId;
                      const isHidden = studioHiddenLocalSet.has(p.localId);
                      return (
                        <div
                          key={p.localId}
                          onClick={() => setSelectedLocalId(p.localId)}
                          className={`flex w-full cursor-pointer items-center justify-between gap-1.5 px-2 py-1.5 text-left text-xs ${
                            isHidden
                              ? 'bg-amber-500/10 opacity-65'
                              : isSel
                                ? 'bg-blue-500/15 font-semibold text-blue-200'
                                : 'hover:bg-white/[0.06]'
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
                                  ? 'text-amber-400 hover:bg-amber-500/25'
                                  : 'text-slate-400 hover:bg-white/[0.12] hover:text-slate-100'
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
                              className="h-2.5 w-2.5 rounded-xs border border-white/[0.14]"
                              style={{backgroundColor: p.colorHex}}
                            />
                            <span className="font-mono text-[10px] text-slate-400">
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
                  <h3 className="text-xs font-semibold text-slate-100">
                    Tọa độ lắp đặt khối {module.code} trong phòng
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-400">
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

                <div className="border-t border-white/[0.09] pt-4">
                  <label className="mb-2 block text-xs font-semibold text-slate-100">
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
                            : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.06]'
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

      <DrawerConfigModal
        isOpen={drawerModalOpen}
        title={`Tùy chỉnh hộp ngăn kéo · ${module.code}`}
        boardThickness={config.boardThickness}
        backThickness={config.backThickness}
        slideType={config.slideType}
        value={config.drawerBoxConfig}
        onChangeSlideType={(nextSlide) => patchConfig({slideType: nextSlide})}
        onApply={(nextDrawerBoxConfig) =>
          patchConfig({drawerBoxConfig: nextDrawerBoxConfig})
        }
        onClose={() => setDrawerModalOpen(false)}
      />

      <DoorHardwareConfigModal
        isOpen={doorModalOpen}
        initialTab={doorModalTab}
        moduleCode={module.code}
        moduleLabel={module.label}
        config={config}
        modulePanels={isolatedPanels}
        projectMaterials={projectMaterials}
        joineryRules={joineryRules}
        onPatchConfig={patchConfig}
        onChangeJoineryRules={(nextRules) => onChangeJoineryRules?.(nextRules)}
        onClose={() => setDoorModalOpen(false)}
      />
    </div>
  );
};
