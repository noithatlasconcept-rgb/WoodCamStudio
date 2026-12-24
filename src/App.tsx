import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Briefcase,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  Home,
  LayoutGrid,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Redo2,
  Sparkles,
  Sun,
  Table2,
  Undo2,
} from 'lucide-react';
import {
  CABINET_PRESETS,
  createDefaultEmptyRoom,
  createInitialKitchenSystem,
  createShakerKitchenSystem,
  createWardrobeSystem,
  DEFAULT_CAM_MACHINE_SETUP,
  DEFAULT_JOINERY_RULES,
  DEFAULT_NESTING_CONFIG,
  DEFAULT_PART_VISIBILITY,
  DEFAULT_PROJECT_DECLARATION,
  DEFAULT_SECTION_CUT,
  JOINERY_CONNECTORS,
} from './config/presets';
import {runManufacturingAudit} from './engine/audit';
import {
  generateCutListCSV,
  generateSheetDXF,
  generateSheetGCode,
} from './engine/gcode';
import {
  buildLedGrooveOps,
  buildManualJoineryOps,
  buildNotchReliefOps,
  buildTargetedPanelJoineryOps,
  generateSystemJoineryOps,
} from './engine/joinery';
import {detectJoinablePairs} from './engine/notches';
import {runKsuNesting} from './engine/nesting';
import {
  computeSystemAccessories,
  createClonedPanelSpecs,
  generateSystemPanels,
} from './engine/parametric';
import {
  analyzeModuleOversize,
  buildSplitModulesFromOversize,
  OversizeAnalysis,
  SplitModuleOptions,
} from './engine/sheetSplit';
import {AlignDockedPanel} from './components/AlignDockedPanel';
import {AiApplyMode, AiDesignModal} from './components/AiDesignModal';
import {
  BottomNavDestination,
  BottomTabBar,
} from './components/BottomTabBar';
import {CamConfigModal, CamConfigTabId} from './components/CamConfigModal';
import {CustomBlockModal} from './components/CustomBlockModal';
import {
  DeepModuleModal,
  DeepTabId,
  StudioViewMode,
} from './components/DeepModuleModal';
import {
  InboxMessage,
  InboxScreen,
  INITIAL_INBOX_MESSAGES,
} from './components/InboxScreen';
import {JoineryTab} from './components/JoineryTab';
import {KitchenBuilderModal} from './components/KitchenBuilderModal';
import {ModelingTab} from './components/ModelingTab';
import {ModuleLibraryModal} from './components/ModuleLibraryModal';
import {mergeBlumCatalogIntoHardware} from './config/blumCatalog';
import {ResolvedAiDesignResult} from './engine/aiDesignBuilder';
import {GeneratedKitchenSystem} from './engine/kitchenBuilder';
import {
  downloadTextFile,
  NestingSidebar,
  NestingViewport,
} from './components/NestingTab';
import {OrderStartScreen} from './components/OrderStartScreen';
import {OversizeSplitModal} from './components/OversizeSplitModal';
import {DuplicatePanelRequest} from './components/PanelLedAndCopyPanel';
import {ProjectDeclarationModal} from './components/ProjectDeclarationModal';
import {
  eventToShortcutString,
  loadSavedShortcuts,
  saveShortcuts,
  ShortcutsModal,
} from './components/ShortcutsModal';
import {ViewportToolbars} from './components/ViewportToolbars';
import {CabinetScene3D} from './three/CabinetScene3D';
import {
  computeAlignAction,
  computePointToPointMove,
  DEFAULT_SNAP_CONFIG,
  distributeModulesHorizontally,
} from './engine/snapping';
import {
  ActiveTab,
  AlignActionId,
  AuditIssue,
  BuiltinJoineryConnectorType,
  CabinetConfig,
  CabinetModule,
  CabinetPresetId,
  CameraViewId,
  CamMachineSetup,
  CamWorkerRequest,
  CamWorkerResponse,
  JoineryConnectorType,
  JoineryRules,
  JoineryVisibility,
  MachiningOp,
  ManualNotchPair,
  NestedSheet,
  NestingConfig,
  NestingResult,
  NotchCornerRelief,
  Panel,
  PartVisibility,
  ProjectDeclaration,
  RoomConfig,
  SavedOrderRecord,
  SectionCutState,
  SelectionMode,
  ShortcutActionId,
  ShortcutMap,
  SnapConfig,
  SnapPoint3D,
  TargetedPanelJoint,
  ViewportNavTool,
} from './types/cabinet';

const THEME_STORAGE_KEY = 'woodcam_ui_theme_v2';

interface AttachedModuleJoinery {
  ops: MachiningOp[];
  connectorLabel: string;
  panelSignature: string;
}

function loadSavedTheme(): 'dark' | 'light' {
  try {
    const val = window.localStorage.getItem(THEME_STORAGE_KEY);
    return val === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function computeModulePanelSignature(modPanels: Panel[]): string {
  return modPanels
    .map(
      (p) =>
        `${p.id}:${p.cutLength}x${p.cutWidth}x${p.thickness}@${p.position.x},${p.position.y},${p.position.z}:${p.customContour?.length ?? 0}`,
    )
    .join('|');
}

function formatBanding(eb: {
  top: number;
  bottom: number;
  left: number;
  right: number;
}): string {
  const parts: string[] = [];
  if (eb.top > 0) parts.push(`T:${eb.top}`);
  if (eb.bottom > 0) parts.push(`D:${eb.bottom}`);
  if (eb.left > 0) parts.push(`Tr:${eb.left}`);
  if (eb.right > 0) parts.push(`Ph:${eb.right}`);
  return parts.length === 0 ? 'Không' : parts.join(' ');
}

interface DesignHistorySnapshot {
  room: RoomConfig;
  modules: CabinetModule[];
  activeModuleId: string;
  joineryRules: JoineryRules;
}

const MAX_UNDO_HISTORY = 50;

function serializeSnapshot(snap: DesignHistorySnapshot): string {
  return JSON.stringify({
    room: snap.room,
    modules: snap.modules,
    joineryRules: snap.joineryRules,
  });
}

const SAVED_ORDERS_KEY = 'woodcam_saved_orders_v1';

function loadSavedOrders(): SavedOrderRecord[] {
  try {
    const raw = window.localStorage.getItem(SAVED_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedOrderRecord[]) : [];
  } catch {
    return [];
  }
}

function persistSavedOrders(orders: SavedOrderRecord[]): void {
  try {
    window.localStorage.setItem(SAVED_ORDERS_KEY, JSON.stringify(orders.slice(0, 20)));
  } catch {
    // Ignore storage quota errors
  }
}

export default function App() {
  const defaultEmptyRoom = useMemo(() => createDefaultEmptyRoom(), []);

  // Theme State (DALI Cool Studio Chalk default, switchable to Obsidian Carbon Dark)
  const [theme, setTheme] = useState<'dark' | 'light'>(() => loadSavedTheme());
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);
  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  // Application Screen: Supports instant switching across Orders, Studio/Nesting Workspace, and Inbox
  const [appScreen, setAppScreen] = useState<'order_start' | 'workspace' | 'inbox'>(() => {
    if (typeof window !== 'undefined') {
      const h = window.location.hash.replace('#', '');
      if (h === 'inbox') return 'inbox';
    }
    return 'order_start';
  });
  const [inboxMessages, setInboxMessages] = useState<InboxMessage[]>(() => {
    if (typeof window === 'undefined') return INITIAL_INBOX_MESSAGES;
    try {
      const raw = window.localStorage.getItem('woodcam_inbox_messages_v1');
      if (!raw) return INITIAL_INBOX_MESSAGES;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) && parsed.length > 0
        ? (parsed as InboxMessage[])
        : INITIAL_INBOX_MESSAGES;
    } catch {
      return INITIAL_INBOX_MESSAGES;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(
        'woodcam_inbox_messages_v1',
        JSON.stringify(inboxMessages),
      );
    } catch {
      // ignore storage errors
    }
  }, [inboxMessages]);
  const [hasActiveSession, setHasActiveSession] = useState(false);
  const [currentOrderId, setCurrentOrderId] = useState<string>('');
  const [savedOrders, setSavedOrders] = useState<SavedOrderRecord[]>(() =>
    loadSavedOrders(),
  );

  // Order Start Screen Draft States
  const [draftProject, setDraftProject] = useState<ProjectDeclaration>(() =>
    structuredClone(DEFAULT_PROJECT_DECLARATION),
  );
  const [draftRoom, setDraftRoom] = useState<RoomConfig>(() =>
    createDefaultEmptyRoom(),
  );

  // Active Design Workspace States (Initialized Empty: 0 cabinet modules)
  const [activeTab, setActiveTab] = useState<ActiveTab>('modeling');
  const [project, setProject] = useState<ProjectDeclaration>(() =>
    structuredClone(DEFAULT_PROJECT_DECLARATION),
  );
  const [room, setRoom] = useState<RoomConfig>(defaultEmptyRoom);
  const [modules, setModules] = useState<CabinetModule[]>([]);
  const [activeModuleId, setActiveModuleId] = useState<string>('');
  const [joineryRules, setJoineryRules] = useState<JoineryRules>(
    DEFAULT_JOINERY_RULES,
  );
  const [nestingConfig, setNestingConfig] = useState<NestingConfig>(
    DEFAULT_NESTING_CONFIG,
  );
  const [camSetup, setCamSetup] = useState<CamMachineSetup>(
    DEFAULT_CAM_MACHINE_SETUP,
  );

  // 3D viewport states: Visibility, Section Cut, Group/Panel Selection, Move Gizmo, Camera
  const [partVisibility, setPartVisibility] = useState<PartVisibility>(
    DEFAULT_PART_VISIBILITY,
  );
  const [sectionCut, setSectionCut] = useState<SectionCutState>(
    DEFAULT_SECTION_CUT,
  );
  const [selectionMode, setSelectionMode] = useState<SelectionMode>('group');
  const [moveMode, setMoveMode] = useState(false);
  const [snapConfig, setSnapConfig] = useState<SnapConfig>(DEFAULT_SNAP_CONFIG);
  const [pointSnapMode, setPointSnapMode] = useState(false);
  const [pointSnapSource, setPointSnapSource] = useState<SnapPoint3D | null>(
    null,
  );
  const [alignPanelOpen, setAlignPanelOpen] = useState(false);
  const [alignReferenceId, setAlignReferenceId] = useState<string | null>(null);
  const [alignGapMm, setAlignGapMm] = useState(0);
  const [openDoors, setOpenDoors] = useState(false);
  const [explodeAmount, setExplodeAmount] = useState(0);
  const [xrayMode, setXrayMode] = useState(false);
  const [showJoinery3D, setShowJoinery3D] = useState(false);
  const [showEdgeBanding3D, setShowEdgeBanding3D] = useState(false);
  const [showDimensions3D, setShowDimensions3D] = useState(true);
  const [joineryVisibility, setJoineryVisibility] = useState<JoineryVisibility>({
    cam: true,
    dowel: true,
    hinge: true,
    groove: true,
    slide: true,
    other: true,
  });
  const [cameraView, setCameraView] = useState<CameraViewId>('iso');
  const [presetTick, setPresetTick] = useState(0);
  const [selectedPanelIds, setSelectedPanelIds] = useState<string[]>([]);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const selectedPanelId =
    selectedPanelIds.length > 0
      ? selectedPanelIds[selectedPanelIds.length - 1]
      : null;
  const setSelectedPanelId = useCallback(
    (
      next:
        | string
        | null
        | ((prev: string | null) => string | null),
    ) => {
      setSelectedPanelIds((prev) => {
        const cur = prev.length > 0 ? prev[prev.length - 1] : null;
        const resolved = typeof next === 'function' ? next(cur) : next;
        return resolved ? [resolved] : [];
      });
    },
    [],
  );
  const [hiddenPanelIds, setHiddenPanelIds] = useState<string[]>([]);
  const [navTool, setNavTool] = useState<ViewportNavTool>('select');
  const [shortcuts, setShortcuts] = useState<ShortcutMap>(() =>
    loadSavedShortcuts(),
  );
  const [isShortcutsModalOpen, setIsShortcutsModalOpen] = useState(false);
  const [showCutListDrawer, setShowCutListDrawer] = useState(false);
  const [leftPanelOpen, setLeftPanelOpen] = useState(true);
  const [rightPanelOpen, setRightPanelOpen] = useState(true);

  // Modals
  const [isLibraryModalOpen, setIsLibraryModalOpen] = useState(false);
  const [isCustomBlockOpen, setIsCustomBlockOpen] = useState(false);
  const [isKitchenBuilderOpen, setIsKitchenBuilderOpen] = useState(false);
  const [isAiDesignOpen, setIsAiDesignOpen] = useState(false);
  const [isDeepEditorOpen, setIsDeepEditorOpen] = useState(false);
  const [deepEditorInitialTab, setDeepEditorInitialTab] =
    useState<DeepTabId>('structure');
  const [deepEditorInitialView, setDeepEditorInitialView] =
    useState<StudioViewMode>('3d');
  const [deepEditorPanelLocalId, setDeepEditorPanelLocalId] = useState<
    string | null
  >(null);
  const [isProjectModalOpen, setIsProjectModalOpen] = useState(false);
  const [isCamModalOpen, setIsCamModalOpen] = useState(false);
  const [camModalTab, setCamModalTab] = useState<CamConfigTabId>('layers');

  // Undo / Redo Design History Stack (Room, Modules, Joinery)
  const [undoPast, setUndoPast] = useState<DesignHistorySnapshot[]>([]);
  const [undoFuture, setUndoFuture] = useState<DesignHistorySnapshot[]>([]);
  const committedSnapshotRef = useRef<DesignHistorySnapshot>({
    room: structuredClone(defaultEmptyRoom),
    modules: [],
    activeModuleId: '',
    joineryRules: structuredClone(DEFAULT_JOINERY_RULES),
  });
  const committedSigRef = useRef<string>(
    serializeSnapshot(committedSnapshotRef.current),
  );
  const isRestoringHistoryRef = useRef(false);
  const historyTimerRef = useRef<number | null>(null);
  const [hasPendingHistory, setHasPendingHistory] = useState(false);

  // 1220 × 2440 mm Standard Sheet Oversize Auto-Split Prompt (always asks before splitting)
  const [oversizePrompt, setOversizePrompt] = useState<{
    moduleId: string;
    analysis: OversizeAnalysis;
  } | null>(null);
  const dismissedOversizeSigRef = useRef<Record<string, string>>({});
  const oversizeTimerRef = useRef<number | null>(null);
  const modulesRef = useRef<CabinetModule[]>(modules);
  modulesRef.current = modules;

  const anyOverlayOpen =
    isDeepEditorOpen ||
    isLibraryModalOpen ||
    isCustomBlockOpen ||
    isKitchenBuilderOpen ||
    isAiDesignOpen ||
    isProjectModalOpen ||
    isCamModalOpen ||
    isShortcutsModalOpen ||
    Boolean(oversizePrompt);

  const openDeepEditor = (
    tab: DeepTabId = 'structure',
    view: StudioViewMode = '3d',
    panelLocalId: string | null = null,
  ) => {
    setDeepEditorInitialTab(tab);
    setDeepEditorInitialView(view);
    setDeepEditorPanelLocalId(panelLocalId);
    setIsDeepEditorOpen(true);
  };

  // Manual Per-Module Joinery & Manual Per-Module Nesting states (NEVER auto-run)
  const [attachedJoineryRaw, setAttachedJoineryRaw] = useState<
    Record<string, AttachedModuleJoinery>
  >({});
  const [joineryTargetModuleIds, setJoineryTargetModuleIds] = useState<string[]>([]);
  const [nestingTargetModuleIds, setNestingTargetModuleIds] = useState<string[]>([]);
  const [lastNestedSig, setLastNestedSig] = useState<string | null>(null);
  const [lastNestedModuleCodes, setLastNestedModuleCodes] = useState<string[]>([]);

  // Worker computed states (Audit + KSU Nesting + Optional Manual Nesting Override)
  const [auditIssues, setAuditIssues] = useState<AuditIssue[]>([]);
  const [nestingResult, setNestingResult] = useState<NestingResult | null>(null);
  const [manualSheets, setManualSheets] = useState<NestedSheet[] | null>(null);
  const [isComputing, setIsComputing] = useState(false);
  const [activeSheetIndex, setActiveSheetIndex] = useState(0);

  const workerRef = useRef<Worker | null>(null);
  const requestSeqRef = useRef(0);
  const moduleCounterRef = useRef(1);

  const activeModule = useMemo<CabinetModule | null>(
    () => modules.find((m) => m.id === activeModuleId) ?? modules[0] ?? null,
    [modules, activeModuleId],
  );

  // Keep Align reference pointing to another valid module whenever active module changes
  useEffect(() => {
    setPointSnapSource(null);
    if (!activeModule) {
      setAlignReferenceId(null);
      setMoveMode(false);
      setPointSnapMode(false);
      setAlignPanelOpen(false);
      return;
    }
    if (alignReferenceId === activeModule.id) {
      const fallback = modules.find((m) => m.id !== activeModule.id)?.id ?? null;
      setAlignReferenceId(fallback);
    }
  }, [activeModule, alignReferenceId, modules]);

  // Auto-save active order into localStorage whenever workspace changes
  useEffect(() => {
    if (!hasActiveSession || !currentOrderId) return;
    const timer = window.setTimeout(() => {
      const updatedRecord: SavedOrderRecord = {
        id: currentOrderId,
        updatedAt: new Date().toISOString(),
        project: structuredClone(project),
        room: structuredClone(room),
        modules: structuredClone(modules),
        joineryRules: structuredClone(joineryRules),
      };
      setSavedOrders((prev) => {
        const next = [
          updatedRecord,
          ...prev.filter((o) => o.id !== currentOrderId),
        ].slice(0, 20);
        persistSavedOrders(next);
        return next;
      });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [hasActiveSession, currentOrderId, project, room, modules, joineryRules]);

  const resetHistoryBaseline = useCallback(
    (
      nextRoom: RoomConfig,
      nextModules: CabinetModule[],
      nextActiveId: string,
      nextJoinery: JoineryRules,
    ) => {
      if (historyTimerRef.current !== null) {
        window.clearTimeout(historyTimerRef.current);
        historyTimerRef.current = null;
      }
      const baseline: DesignHistorySnapshot = {
        room: structuredClone(nextRoom),
        modules: structuredClone(nextModules),
        activeModuleId: nextActiveId,
        joineryRules: structuredClone(nextJoinery),
      };
      isRestoringHistoryRef.current = true;
      committedSnapshotRef.current = baseline;
      committedSigRef.current = serializeSnapshot(baseline);
      setUndoPast([]);
      setUndoFuture([]);
      setHasPendingHistory(false);
    },
    [],
  );

  // Start a brand-new order in an EMPTY 3D environment (0 cabinet modules)
  const handleStartEmptyOrder = useCallback(
    (nextProject: ProjectDeclaration, nextRoom: RoomConfig) => {
      const orderId = `ord_${Date.now()}`;
      const clonedProject = structuredClone(nextProject);
      const clonedRoom = structuredClone(nextRoom);
      const freshJoinery = structuredClone(DEFAULT_JOINERY_RULES);

      resetHistoryBaseline(clonedRoom, [], '', freshJoinery);
      setCurrentOrderId(orderId);
      setProject(clonedProject);
      setRoom(clonedRoom);
      setModules([]);
      setActiveModuleId('');
      setJoineryRules(freshJoinery);
      setAttachedJoineryRaw({});
      setJoineryTargetModuleIds([]);
      setNestingTargetModuleIds([]);
      setNestingResult(null);
      setManualSheets(null);
      setAuditIssues([]);
      setLastNestedSig(null);
      setLastNestedModuleCodes([]);
      moduleCounterRef.current = 1;
      setSelectedPanelId(null);
      setHiddenPanelIds([]);
      setOpenDoors(false);
      setExplodeAmount(0);
      setMoveMode(false);
      setPointSnapMode(false);
      setPointSnapSource(null);
      setAlignPanelOpen(false);
      setSelectionMode('group');
      setActiveTab('modeling');
      setCameraView('iso');
      setPresetTick((t) => t + 1);
      setHasActiveSession(true);
      setAppScreen('workspace');
    },
    [resetHistoryBaseline],
  );

  // Reopen a saved order from localStorage (never auto-runs Joinery or Nesting)
  const handleLoadSavedOrder = useCallback(
    (record: SavedOrderRecord) => {
      const clonedProject = structuredClone(record.project);
      const clonedRoom = structuredClone(record.room);
      const clonedModules = structuredClone(record.modules);
      const clonedJoinery = structuredClone(record.joineryRules);
      const firstId = clonedModules[0]?.id ?? '';
      const allIds = clonedModules.map((m) => m.id);

      resetHistoryBaseline(clonedRoom, clonedModules, firstId, clonedJoinery);
      setCurrentOrderId(record.id);
      setProject(clonedProject);
      setRoom(clonedRoom);
      setModules(clonedModules);
      setActiveModuleId(firstId);
      setJoineryRules(clonedJoinery);
      setAttachedJoineryRaw({});
      setJoineryTargetModuleIds(allIds);
      setNestingTargetModuleIds(allIds);
      setNestingResult(null);
      setManualSheets(null);
      setAuditIssues([]);
      setLastNestedSig(null);
      setLastNestedModuleCodes([]);
      moduleCounterRef.current = clonedModules.length + 1;
      setSelectedPanelId(null);
      setHiddenPanelIds([]);
      setOpenDoors(false);
      setExplodeAmount(0);
      setMoveMode(false);
      setPointSnapMode(false);
      setPointSnapSource(null);
      setAlignPanelOpen(false);
      setActiveTab('modeling');
      setCameraView('iso');
      setPresetTick((t) => t + 1);
      setHasActiveSession(true);
      setAppScreen('workspace');
    },
    [resetHistoryBaseline],
  );

  const handleDeleteSavedOrder = useCallback(
    (id: string) => {
      setSavedOrders((prev) => {
        const next = prev.filter((o) => o.id !== id);
        persistSavedOrders(next);
        return next;
      });
      if (currentOrderId === id) {
        setHasActiveSession(false);
        setCurrentOrderId('');
      }
    },
    [currentOrderId],
  );

  const handleReturnToStartScreen = useCallback(() => {
    setIsDeepEditorOpen(false);
    setIsLibraryModalOpen(false);
    setIsCustomBlockOpen(false);
    setIsProjectModalOpen(false);
    setIsCamModalOpen(false);
    setIsShortcutsModalOpen(false);
    setAppScreen('order_start');
  }, []);

  const handleSelectBottomDestination = useCallback(
    (dest: BottomNavDestination) => {
      setIsDeepEditorOpen(false);
      setIsLibraryModalOpen(false);
      setIsCustomBlockOpen(false);
      setIsProjectModalOpen(false);
      setIsCamModalOpen(false);
      setIsShortcutsModalOpen(false);

      if (dest === 'orders') {
        setAppScreen('order_start');
        return;
      }
      if (dest === 'inbox') {
        setAppScreen('inbox');
        return;
      }
      if (!hasActiveSession) {
        const orderCode =
          draftProject.orderCode.trim() || DEFAULT_PROJECT_DECLARATION.orderCode;
        const projectName =
          draftProject.projectName.trim() || 'Dự án tủ nội thất mới';
        handleStartEmptyOrder(
          {...draftProject, orderCode, projectName},
          draftRoom,
        );
        if (dest === 'nesting') {
          setActiveTab('nesting');
        }
        return;
      }
      setAppScreen('workspace');
      setActiveTab(dest === 'nesting' ? 'nesting' : 'modeling');
    },
    [hasActiveSession, draftProject, draftRoom, handleStartEmptyOrder],
  );

  useEffect(() => {
    const onHashChange = () => {
      const h = window.location.hash.replace('#', '') as BottomNavDestination;
      if (h === 'orders' || h === 'studio' || h === 'nesting' || h === 'inbox') {
        handleSelectBottomDestination(h);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [handleSelectBottomDestination]);

  // Pure parametric geometry & 3D accessories across assembled modules
  const panels = useMemo(
    () => generateSystemPanels(modules, room, project.materials),
    [modules, room, project.materials],
  );
  const accessories = useMemo(
    () => computeSystemAccessories(modules, room),
    [modules, room],
  );

  // Per-module panel signatures (used to detect if an attached module changed without auto-running Joinery)
  const modulePanelSignatures = useMemo(() => {
    const map = new Map<string, string>();
    const grouped = new Map<string, Panel[]>();
    for (const p of panels) {
      const list = grouped.get(p.moduleId);
      if (list) list.push(p);
      else grouped.set(p.moduleId, [p]);
    }
    for (const m of modules) {
      map.set(m.id, computeModulePanelSignature(grouped.get(m.id) ?? []));
    }
    return map;
  }, [modules, panels]);

  // Derived per-module Joinery map (only explicitly attached modules, pruned for deleted modules)
  const attachedJoineryByModule = useMemo(() => {
    const out: Record<
      string,
      {ops: MachiningOp[]; connectorLabel: string; stale: boolean}
    > = {};
    for (const m of modules) {
      const entry = attachedJoineryRaw[m.id];
      if (!entry) continue;
      const curSig = modulePanelSignatures.get(m.id) ?? '';
      out[m.id] = {
        ops: entry.ops,
        connectorLabel: entry.connectorLabel,
        stale: entry.panelSignature !== curSig,
      };
    }
    return out;
  }, [modules, attachedJoineryRaw, modulePanelSignatures]);

  const attachedJoineryModuleIds = useMemo(
    () =>
      new Set(
        Object.entries(attachedJoineryByModule)
          .filter(([, v]) => v.ops.length > 0)
          .map(([k]) => k),
      ),
    [attachedJoineryByModule],
  );

  // Active machining ops = per-module attached joinery + manual holes + targeted multi-panel joints + notch reliefs
  const machiningOps = useMemo<MachiningOp[]>(() => {
    const result: MachiningOp[] = [];
    for (const m of modules) {
      const entry = attachedJoineryByModule[m.id];
      if (entry && entry.ops.length > 0) {
        result.push(...entry.ops);
      }
    }
    const liveManualOps = buildManualJoineryOps(
      panels,
      joineryRules.manualOps ?? [],
    );
    if (liveManualOps.length > 0) {
      result.push(...liveManualOps);
    }
    const liveTargetedOps = buildTargetedPanelJoineryOps(
      panels,
      joineryRules.targetedJoints ?? [],
      joineryRules,
    );
    if (liveTargetedOps.length > 0) {
      result.push(...liveTargetedOps);
    }
    const liveNotchReliefOps = buildNotchReliefOps(
      panels,
      attachedJoineryModuleIds,
    );
    if (liveNotchReliefOps.length > 0) {
      result.push(...liveNotchReliefOps);
    }
    const liveLedGrooveOps = buildLedGrooveOps(modules, panels);
    if (liveLedGrooveOps.length > 0) {
      result.push(...liveLedGrooveOps);
    }
    return result;
  }, [
    modules,
    panels,
    attachedJoineryByModule,
    attachedJoineryModuleIds,
    joineryRules,
  ]);

  // Manual Joinery Runner for selected cabinet modules ONLY
  const handleRunJoineryForModules = useCallback(
    (targetIds: string[]) => {
      const targetSet = new Set(targetIds);
      if (targetSet.size === 0) return;

      const builtinConn =
        JOINERY_CONNECTORS[
          joineryRules.carcassConnector as BuiltinJoineryConnectorType
        ];
      const customConn = (joineryRules.customConnectors ?? []).find(
        (c) => c.id === joineryRules.carcassConnector,
      );
      const connectorLabel =
        builtinConn?.label ?? customConn?.label ?? 'Liên kết tùy chọn';

      // Exclude manualOps here because liveManualOps are merged dynamically without duplication
      const rulesWithoutManual = {...joineryRules, manualOps: []};
      const nextRaw: Record<string, AttachedModuleJoinery> = {
        ...attachedJoineryRaw,
      };
      for (const mod of modules) {
        if (!targetSet.has(mod.id)) continue;
        const modPanels = panels.filter((p) => p.moduleId === mod.id);
        const modOps = generateSystemJoineryOps(
          [mod],
          modPanels,
          rulesWithoutManual,
        );
        nextRaw[mod.id] = {
          ops: modOps,
          connectorLabel,
          panelSignature: computeModulePanelSignature(modPanels),
        };
      }
      setAttachedJoineryRaw(nextRaw);
      setShowJoinery3D(true);

      // Run manufacturing audit on currently attached modules
      const attachedMods = modules.filter((m) => Boolean(nextRaw[m.id]?.ops.length));
      const attachedPanels = panels.filter((p) => Boolean(nextRaw[p.moduleId]?.ops.length));
      const allAttachedOps = attachedMods.flatMap((m) => nextRaw[m.id]?.ops ?? []);
      setAuditIssues(
        runManufacturingAudit(
          room,
          attachedMods,
          attachedPanels,
          allAttachedOps,
          nestingConfig,
        ),
      );
    },
    [attachedJoineryRaw, joineryRules, modules, panels, room, nestingConfig],
  );

  const handleClearJoineryForModules = useCallback(
    (targetIds: string[]) => {
      const targetSet = new Set(targetIds);
      if (targetSet.size === 0) return;
      const nextRaw: Record<string, AttachedModuleJoinery> = {};
      for (const [k, v] of Object.entries(attachedJoineryRaw)) {
        if (!targetSet.has(k)) nextRaw[k] = v;
      }
      setAttachedJoineryRaw(nextRaw);
      const remainingMods = modules.filter((m) => Boolean(nextRaw[m.id]?.ops.length));
      const remainingPanels = panels.filter((p) =>
        Boolean(nextRaw[p.moduleId]?.ops.length),
      );
      const remainingOps = remainingMods.flatMap((m) => nextRaw[m.id]?.ops ?? []);
      setAuditIssues(
        remainingMods.length > 0
          ? runManufacturingAudit(
              room,
              remainingMods,
              remainingPanels,
              remainingOps,
              nestingConfig,
            )
          : [],
      );
    },
    [attachedJoineryRaw, modules, panels, room, nestingConfig],
  );

  const activeModulePanels = useMemo(
    () => (activeModule ? panels.filter((p) => p.moduleId === activeModule.id) : []),
    [panels, activeModule],
  );

  const selectedPanel = useMemo(
    () => panels.find((p) => p.id === selectedPanelId) ?? null,
    [panels, selectedPanelId],
  );

  const selectedPanels = useMemo(() => {
    if (selectedPanelIds.length === 0) return [];
    const byId = new Map(panels.map((p) => [p.id, p]));
    return selectedPanelIds
      .map((id) => byId.get(id))
      .filter((p): p is Panel => Boolean(p));
  }, [panels, selectedPanelIds]);

  const hiddenPanelIdSet = useMemo(
    () => new Set(hiddenPanelIds),
    [hiddenPanelIds],
  );

  const hiddenPanels = useMemo(
    () => panels.filter((p) => hiddenPanelIdSet.has(p.id)),
    [panels, hiddenPanelIdSet],
  );

  const handleChangeShortcuts = useCallback((next: ShortcutMap) => {
    setShortcuts(next);
    saveShortcuts(next);
  }, []);

  const handleHidePanel = useCallback((panelId: string) => {
    setHiddenPanelIds((prev) =>
      prev.includes(panelId) ? prev : [...prev, panelId],
    );
    setSelectedPanelIds((prev) => prev.filter((id) => id !== panelId));
  }, []);

  const handleUnhidePanel = useCallback((panelId: string) => {
    setHiddenPanelIds((prev) => prev.filter((id) => id !== panelId));
  }, []);

  const handleUnhideAllPanels = useCallback(() => {
    setHiddenPanelIds([]);
  }, []);

  // Delete 1 or more selected panels (persisted in module.deletedPanelLocalIds; Undo-able via Ctrl+Z)
  const handleDeletePanels = useCallback(
    (panelIdsToDelete: string[]) => {
      if (panelIdsToDelete.length === 0) return;
      const toDelete = panels.filter((p) => panelIdsToDelete.includes(p.id));
      if (toDelete.length === 0) return;

      const byMod = new Map<string, string[]>();
      for (const p of toDelete) {
        const list = byMod.get(p.moduleId) ?? [];
        if (!list.includes(p.localId)) list.push(p.localId);
        byMod.set(p.moduleId, list);
      }

      setModules((prev) =>
        prev.map((m) => {
          const added = byMod.get(m.id);
          if (!added || added.length === 0) return m;
          const addedSet = new Set(added);
          const clonedIds = new Set((m.clonedPanels ?? []).map((c) => c.localId));
          const remainingClones = (m.clonedPanels ?? []).filter(
            (c) => !addedSet.has(c.localId),
          );
          const nonClonedDeleted = added.filter((lid) => !clonedIds.has(lid));
          const mergedDeleted =
            nonClonedDeleted.length > 0
              ? Array.from(
                  new Set([...(m.deletedPanelLocalIds ?? []), ...nonClonedDeleted]),
                )
              : m.deletedPanelLocalIds;

          // Clean up LED grooves belonging to deleted cloned panels
          let nextLedGrooves = m.panelLedGrooves;
          if (nextLedGrooves) {
            const copy = {...nextLedGrooves};
            let touched = false;
            for (const lid of added) {
              if (clonedIds.has(lid) && copy[lid]) {
                delete copy[lid];
                touched = true;
              }
            }
            if (touched) {
              nextLedGrooves = Object.keys(copy).length > 0 ? copy : undefined;
            }
          }

          return {
            ...m,
            clonedPanels:
              remainingClones.length > 0 ? remainingClones : undefined,
            deletedPanelLocalIds: mergedDeleted,
            panelLedGrooves: nextLedGrooves,
          };
        }),
      );
      const delSet = new Set(panelIdsToDelete);
      setSelectedPanelIds((prev) => prev.filter((id) => !delSet.has(id)));
      setHiddenPanelIds((prev) => prev.filter((id) => !delSet.has(id)));
    },
    [panels],
  );

  // Duplicate 1..N independent copies of a selected panel (supports X/Y/Z step + copying contour & LED grooves)
  const handleDuplicatePanel = useCallback(
    (sourcePanel: Panel, req: DuplicatePanelRequest) => {
      const targetMod = modules.find((m) => m.id === sourcePanel.moduleId);
      if (!targetMod) return;
      const existing = targetMod.clonedPanels ?? [];
      const newSpecs = createClonedPanelSpecs(sourcePanel, existing, {
        axis: req.axis,
        stepMm: req.stepMm,
        count: req.count,
        copyContour: req.copyContour,
      });
      if (newSpecs.length === 0) return;

      const stamp = Date.now().toString(36);
      setModules((prev) =>
        prev.map((m) => {
          if (m.id !== sourcePanel.moduleId) return m;
          let nextLedGrooves = m.panelLedGrooves;
          const srcGrooves = m.panelLedGrooves?.[sourcePanel.localId];
          if (req.copyLedGrooves && srcGrooves && srcGrooves.length > 0) {
            const copyMap = {...(m.panelLedGrooves ?? {})};
            for (const spec of newSpecs) {
              copyMap[spec.localId] = srcGrooves.map((g, idx) => ({
                ...g,
                id: `led_${stamp}_${spec.codeSuffix}_${idx}`,
              }));
            }
            nextLedGrooves = copyMap;
          }

          return {
            ...m,
            clonedPanels: [...(m.clonedPanels ?? []), ...newSpecs],
            panelLedGrooves: nextLedGrooves,
          };
        }),
      );
      setSelectedPanelIds([`${sourcePanel.moduleId}__${newSpecs[0].localId}`]);
    },
    [modules],
  );

  const handleRestoreDeletedPanels = useCallback((moduleId: string) => {
    setModules((prev) =>
      prev.map((m) =>
        m.id === moduleId ? {...m, deletedPanelLocalIds: undefined} : m,
      ),
    );
  }, []);

  // Apply interlocking notches (Khấu âm dương) across all valid orthogonal pairs among 2+ selected panels
  const handleApplyManualNotchToSelected = useCallback(
    (
      panelIds: string[],
      cornerRelief: NotchCornerRelief,
      toolDiameterMm: number,
      clearanceMm: number,
    ): {created: number; totalPairs: number} => {
      const picked = panels.filter((p) => panelIds.includes(p.id));
      if (picked.length < 2) return {created: 0, totalPairs: 0};

      const detected = detectJoinablePairs(picked);
      if (detected.length === 0) return {created: 0, totalPairs: 0};

      const byMod = new Map<string, ManualNotchPair[]>();
      for (const pair of detected) {
        const modId = pair.panelA.moduleId;
        const list = byMod.get(modId) ?? [];
        list.push({
          id: `mn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          panelALocalId: pair.panelA.localId,
          panelBLocalId: pair.panelB.localId,
          mode: pair.kind === 'cross_lap' ? 'half_lap' : 'mortise_tenon',
          clearanceMm,
          toolDiameterMm,
          cornerRelief,
        });
        byMod.set(modId, list);
      }

      const normKey = (a: string, b: string) => (a < b ? `${a}::${b}` : `${b}::${a}`);
      setModules((prev) =>
        prev.map((m) => {
          const incoming = byMod.get(m.id);
          if (!incoming || incoming.length === 0) return m;
          const existing = m.manualNotchPairs ?? [];
          const incomingKeys = new Set(
            incoming.map((x) => normKey(x.panelALocalId, x.panelBLocalId)),
          );
          const kept = existing.filter(
            (ex) => !incomingKeys.has(normKey(ex.panelALocalId, ex.panelBLocalId)),
          );
          return {...m, manualNotchPairs: [...kept, ...incoming]};
        }),
      );

      if (cornerRelief !== 'none') {
        setShowJoinery3D(true);
      }
      return {created: detected.length, totalPairs: detected.length};
    },
    [panels],
  );

  const handleRemoveManualNotchPair = useCallback(
    (moduleId: string, pairId: string) => {
      setModules((prev) =>
        prev.map((m) => {
          if (m.id !== moduleId) return m;
          const next = (m.manualNotchPairs ?? []).filter((p) => p.id !== pairId);
          return {...m, manualNotchPairs: next.length > 0 ? next : undefined};
        }),
      );
    },
    [],
  );

  // Apply CNC joinery connectors across all valid orthogonal pairs among 2+ selected panels
  const handleApplyTargetedJoineryToSelected = useCallback(
    (
      panelIds: string[],
      connector: JoineryConnectorType,
    ): {created: number; totalPairs: number} => {
      const picked = panels.filter((p) => panelIds.includes(p.id));
      if (picked.length < 2) return {created: 0, totalPairs: 0};

      const detected = detectJoinablePairs(picked);
      if (detected.length === 0) return {created: 0, totalPairs: 0};

      const normKey = (mId: string, a: string, b: string) =>
        a < b ? `${mId}::${a}::${b}` : `${mId}::${b}::${a}`;

      const incoming: TargetedPanelJoint[] = detected.map((pair) => ({
        id: `tj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        moduleId: pair.panelA.moduleId,
        panelALocalId: pair.panelA.localId,
        panelBLocalId: pair.panelB.localId,
        connector,
      }));

      const incomingKeys = new Set(
        incoming.map((x) =>
          normKey(x.moduleId, x.panelALocalId, x.panelBLocalId),
        ),
      );

      setJoineryRules((prev) => {
        const existing = prev.targetedJoints ?? [];
        const kept = existing.filter(
          (ex) =>
            !incomingKeys.has(
              normKey(ex.moduleId, ex.panelALocalId, ex.panelBLocalId),
            ),
        );
        return {...prev, targetedJoints: [...kept, ...incoming]};
      });

      setShowJoinery3D(true);
      return {created: detected.length, totalPairs: detected.length};
    },
    [panels],
  );

  const handleRemoveTargetedJoint = useCallback((jointId: string) => {
    setJoineryRules((prev) => ({
      ...prev,
      targetedJoints: (prev.targetedJoints ?? []).filter(
        (j) => j.id !== jointId,
      ),
    }));
  }, []);

  const handleToggleSelectPanelId = useCallback(
    (panelId: string) => {
      const target = panels.find((p) => p.id === panelId);
      if (target) {
        setActiveModuleId(target.moduleId);
        setSelectionMode('panel');
        setMoveMode(false);
      }
      setSelectedPanelIds((prev) =>
        prev.includes(panelId)
          ? prev.filter((id) => id !== panelId)
          : [...prev, panelId],
      );
    },
    [panels],
  );

  // Bug #4 Fix: Auto-clean stale panel & module references when modules/panels change
  useEffect(() => {
    const validPanelIds = new Set(panels.map((p) => p.id));
    setHiddenPanelIds((prev) => {
      const filtered = prev.filter((id) => validPanelIds.has(id));
      return filtered.length === prev.length ? prev : filtered;
    });
    setSelectedPanelIds((prev) => {
      const filtered = prev.filter((id) => validPanelIds.has(id));
      return filtered.length === prev.length ? prev : filtered;
    });
  }, [panels]);

  useEffect(() => {
    const validModuleIds = new Set(modules.map((m) => m.id));
    setPointSnapSource((cur) =>
      cur && cur.sourceId !== '__room__' && !validModuleIds.has(cur.sourceId)
        ? null
        : cur,
    );
  }, [modules]);

  // Reset all overrides on ONE edited panel (position, 2D contour, material, edge banding, manual CNC ops)
  const handleResetSinglePanel = useCallback(
    (moduleId: string, localId: string) => {
      setModules((prev) =>
        prev.map((m) => {
          if (m.id !== moduleId) return m;
          const nextPos = {...(m.panelPositionOverrides ?? {})};
          delete nextPos[localId];
          const nextContour = {...(m.panelContourOverrides ?? {})};
          delete nextContour[localId];
          const nextSize = {...(m.panelSizeOverrides ?? {})};
          delete nextSize[localId];
          const nextMat = {...(m.panelMaterialOverrides ?? {})};
          delete nextMat[localId];
          const nextEdge = {...(m.manualEdgeOverrides ?? {})};
          delete nextEdge[localId];
          const nextLed = {...(m.panelLedGrooves ?? {})};
          delete nextLed[localId];
          return {
            ...m,
            panelPositionOverrides:
              Object.keys(nextPos).length > 0 ? nextPos : undefined,
            panelContourOverrides:
              Object.keys(nextContour).length > 0 ? nextContour : undefined,
            panelSizeOverrides:
              Object.keys(nextSize).length > 0 ? nextSize : undefined,
            panelMaterialOverrides: nextMat,
            manualEdgeOverrides: nextEdge,
            panelLedGrooves:
              Object.keys(nextLed).length > 0 ? nextLed : undefined,
          };
        }),
      );
      setJoineryRules((prev) => {
        const manualOps = prev.manualOps ?? [];
        const filtered = manualOps.filter(
          (op) => !(op.moduleId === moduleId && op.panelLocalId === localId),
        );
        if (filtered.length === manualOps.length) return prev;
        return {...prev, manualOps: filtered};
      });
    },
    [],
  );

  // Reset all panel overrides across an ENTIRE module (Undo-able)
  const handleResetModuleOverrides = useCallback((moduleId: string) => {
    setModules((prev) =>
      prev.map((m) => {
        if (m.id !== moduleId) return m;
        return {
          ...m,
          panelPositionOverrides: undefined,
          panelContourOverrides: undefined,
          panelSizeOverrides: undefined,
          panelMaterialOverrides: {},
          manualEdgeOverrides: {},
          deletedPanelLocalIds: undefined,
          manualNotchPairs: undefined,
          panelLedGrooves: undefined,
          clonedPanels: undefined,
        };
      }),
    );
    setJoineryRules((prev) => {
      const manualOps = prev.manualOps ?? [];
      const filteredManual = manualOps.filter((op) => op.moduleId !== moduleId);
      const targetedJoints = prev.targetedJoints ?? [];
      const filteredTargeted = targetedJoints.filter(
        (tj) => tj.moduleId !== moduleId,
      );
      if (
        filteredManual.length === manualOps.length &&
        filteredTargeted.length === targetedJoints.length
      ) {
        return prev;
      }
      return {
        ...prev,
        manualOps: filteredManual,
        targetedJoints: filteredTargeted,
      };
    });
  }, []);

  const selectedPanelManualOpsCount = useMemo(() => {
    if (!selectedPanel) return 0;
    return (joineryRules.manualOps ?? []).filter(
      (op) =>
        op.moduleId === selectedPanel.moduleId &&
        op.panelLocalId === selectedPanel.localId,
    ).length;
  }, [joineryRules.manualOps, selectedPanel]);

  const activeModuleManualOpsCount = useMemo(() => {
    if (!activeModule) return 0;
    return (joineryRules.manualOps ?? []).filter(
      (op) => op.moduleId === activeModule.id,
    ).length;
  }, [joineryRules.manualOps, activeModule]);

  const handleHideSelected = useCallback(() => {
    if (selectedPanelId) {
      handleHidePanel(selectedPanelId);
      return;
    }
    if (!activeModule) return;
    // In Group mode with no single panel selected, hide all panels of activeModule
    const idsToHide = panels
      .filter((p) => p.moduleId === activeModule.id)
      .map((p) => p.id);
    if (idsToHide.length === 0) return;
    setHiddenPanelIds((prev) => {
      const merged = new Set(prev);
      for (const id of idsToHide) merged.add(id);
      return Array.from(merged);
    });
  }, [selectedPanelId, handleHidePanel, panels, activeModule]);

  // Automatic coalesced snapshot recording for Undo / Redo
  useEffect(() => {
    if (isRestoringHistoryRef.current) {
      isRestoringHistoryRef.current = false;
      setHasPendingHistory(false);
      return;
    }

    const currentSnap: DesignHistorySnapshot = {
      room,
      modules,
      activeModuleId,
      joineryRules,
    };
    const nextSig = serializeSnapshot(currentSnap);
    if (nextSig === committedSigRef.current) {
      setHasPendingHistory(false);
      return;
    }

    setHasPendingHistory(true);
    if (historyTimerRef.current !== null) {
      window.clearTimeout(historyTimerRef.current);
    }

    historyTimerRef.current = window.setTimeout(() => {
      const prevCommitted = committedSnapshotRef.current;
      setUndoPast((past) => [
        ...past.slice(-(MAX_UNDO_HISTORY - 1)),
        prevCommitted,
      ]);
      setUndoFuture([]);
      committedSnapshotRef.current = structuredClone(currentSnap);
      committedSigRef.current = nextSig;
      historyTimerRef.current = null;
      setHasPendingHistory(false);
    }, 260);

    return () => {
      if (historyTimerRef.current !== null) {
        window.clearTimeout(historyTimerRef.current);
        historyTimerRef.current = null;
      }
    };
  }, [room, modules, joineryRules, activeModuleId]);

  const applyRestoredSnapshot = useCallback((snap: DesignHistorySnapshot) => {
    const cloned = structuredClone(snap);
    isRestoringHistoryRef.current = true;
    committedSnapshotRef.current = structuredClone(cloned);
    committedSigRef.current = serializeSnapshot(cloned);
    setHasPendingHistory(false);
    setRoom(cloned.room);
    setModules(cloned.modules);
    setActiveModuleId(
      cloned.modules.some((m) => m.id === cloned.activeModuleId)
        ? cloned.activeModuleId
        : (cloned.modules[0]?.id ?? ''),
    );
    setJoineryRules(cloned.joineryRules);
    setSelectedPanelId(null);
  }, []);

  const canUndo = undoPast.length > 0 || hasPendingHistory;
  const canRedo = undoFuture.length > 0;

  const handleUndo = useCallback(() => {
    const currentSnap: DesignHistorySnapshot = {
      room: structuredClone(room),
      modules: structuredClone(modules),
      activeModuleId,
      joineryRules: structuredClone(joineryRules),
    };
    const currentSig = serializeSnapshot(currentSnap);

    // If user triggers Undo during the debounce window, undo straight back to committedSnapshotRef
    if (historyTimerRef.current !== null || currentSig !== committedSigRef.current) {
      if (historyTimerRef.current !== null) {
        window.clearTimeout(historyTimerRef.current);
        historyTimerRef.current = null;
      }
      const target = committedSnapshotRef.current;
      setUndoFuture((fut) => [currentSnap, ...fut.slice(0, MAX_UNDO_HISTORY - 1)]);
      applyRestoredSnapshot(target);
      return;
    }

    if (undoPast.length === 0) return;
    const prev = undoPast[undoPast.length - 1];
    setUndoPast((past) => past.slice(0, -1));
    setUndoFuture((fut) => [currentSnap, ...fut.slice(0, MAX_UNDO_HISTORY - 1)]);
    applyRestoredSnapshot(prev);
  }, [room, modules, activeModuleId, joineryRules, undoPast, applyRestoredSnapshot]);

  const handleRedo = useCallback(() => {
    if (undoFuture.length === 0) return;
    if (historyTimerRef.current !== null) {
      window.clearTimeout(historyTimerRef.current);
      historyTimerRef.current = null;
    }
    const next = undoFuture[0];
    const currentSnap: DesignHistorySnapshot = {
      room: structuredClone(room),
      modules: structuredClone(modules),
      activeModuleId,
      joineryRules: structuredClone(joineryRules),
    };
    setUndoFuture((fut) => fut.slice(1));
    setUndoPast((past) => [
      ...past.slice(-(MAX_UNDO_HISTORY - 1)),
      currentSnap,
    ]);
    applyRestoredSnapshot(next);
  }, [room, modules, activeModuleId, joineryRules, undoFuture, applyRestoredSnapshot]);

  // Global Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z Undo & Redo keyboard shortcuts
  useEffect(() => {
    const onUndoKeyDown = (e: KeyboardEvent) => {
      if (
        appScreen !== 'workspace' ||
        isShortcutsModalOpen ||
        isCustomBlockOpen ||
        isKitchenBuilderOpen ||
        isAiDesignOpen ||
        isProjectModalOpen ||
        isCamModalOpen
      ) {
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;

      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onUndoKeyDown);
    return () => window.removeEventListener('keydown', onUndoKeyDown);
  }, [
    appScreen,
    isShortcutsModalOpen,
    isCustomBlockOpen,
    isKitchenBuilderOpen,
    isAiDesignOpen,
    isProjectModalOpen,
    isCamModalOpen,
    handleUndo,
    handleRedo,
  ]);

  // Customizable CAD & SketchUp Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (appScreen !== 'workspace' || anyOverlayOpen || activeTab === 'nesting') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'Escape') {
        if (pointSnapMode) {
          setPointSnapMode(false);
          setPointSnapSource(null);
        } else if (alignPanelOpen) {
          setAlignPanelOpen(false);
        } else if (navTool !== 'select') {
          setNavTool('select');
        } else if (moveMode) {
          setMoveMode(false);
        } else if (selectedPanelIds.length > 0) {
          setSelectedPanelIds([]);
        }
        return;
      }

      // Delete / Backspace key: delete selected panel(s), or active module in Group mode
      if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        if (selectedPanelIds.length > 0) {
          e.preventDefault();
          handleDeletePanels(selectedPanelIds);
          return;
        }
        if (selectionMode === 'group' && activeModule) {
          e.preventDefault();
          handleDeleteModule(activeModule.id);
          return;
        }
      }

      const combo = eventToShortcutString(e);
      if (!combo) return;

      const matchedAction = (
        Object.keys(shortcuts) as ShortcutActionId[]
      ).find((k) => shortcuts[k].toLowerCase() === combo.toLowerCase());

      if (!matchedAction) return;
      e.preventDefault();

      switch (matchedAction) {
        case 'hideSelected':
          handleHideSelected();
          break;
        case 'unhideAll':
          handleUnhideAllPanels();
          break;
        case 'selectTool':
          setNavTool('select');
          break;
        case 'orbitTool':
          setNavTool('orbit');
          break;
        case 'panTool':
          setNavTool('pan');
          break;
        case 'moveModule':
          setMoveMode((v) => {
            const next = !v;
            if (next) {
              setSelectionMode('group');
              setSelectedPanelId(null);
              setPointSnapMode(false);
              setPointSnapSource(null);
            }
            return next;
          });
          break;
        case 'alignPanel':
          setAlignPanelOpen((prev) => {
            const next = !prev;
            if (next) {
              setPointSnapMode(false);
              setPointSnapSource(null);
            }
            return next;
          });
          break;
        case 'pointSnap':
          setPointSnapMode((prev) => {
            const next = !prev;
            setPointSnapSource(null);
            if (next) {
              setMoveMode(false);
              setAlignPanelOpen(false);
              setSelectionMode('group');
              setSelectedPanelId(null);
            }
            return next;
          });
          break;
        case 'toggleDoors':
          setPartVisibility((prev) => ({...prev, doors: !prev.doors}));
          break;
        case 'toggleXray':
          setXrayMode((v) => !v);
          break;
        case 'zoomFit':
          setPresetTick((t) => t + 1);
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    appScreen,
    anyOverlayOpen,
    activeTab,
    shortcuts,
    pointSnapMode,
    alignPanelOpen,
    navTool,
    moveMode,
    handleHideSelected,
    handleUnhideAllPanels,
    selectedPanelIds,
    selectionMode,
    activeModule,
    handleDeletePanels,
  ]);

  const errorPanelIds = useMemo(() => {
    const set = new Set<string>();
    for (const issue of auditIssues) {
      if (issue.severity === 'error' && issue.panelId) {
        set.add(issue.panelId);
      }
    }
    return set;
  }, [auditIssues]);

  // Dedicated Web Worker for KSU Multi-Algorithm Nesting + Multi-Module Audit
  useEffect(() => {
    try {
      const worker = new Worker(
        new URL('./workers/camWorker.ts', import.meta.url),
        {type: 'module'},
      );
      worker.onmessage = (event: MessageEvent<CamWorkerResponse>) => {
        const data = event.data;
        if (data.requestId !== requestSeqRef.current) return;
        setAuditIssues(data.auditIssues);
        setNestingResult(data.nestingResult);
        setIsComputing(false);
      };
      worker.onerror = () => {
        workerRef.current = null;
      };
      workerRef.current = worker;
      return () => {
        worker.terminate();
        workerRef.current = null;
      };
    } catch {
      workerRef.current = null;
      return undefined;
    }
  }, []);

  // Valid selected cabinet modules for manual Nesting execution
  const validNestingTargetIds = useMemo(
    () =>
      nestingTargetModuleIds.filter((id) => modules.some((m) => m.id === id)),
    [nestingTargetModuleIds, modules],
  );
  const nestingSelectedPanelCount = useMemo(() => {
    const idSet = new Set(validNestingTargetIds);
    return panels.filter((p) => idSet.has(p.moduleId)).length;
  }, [panels, validNestingTargetIds]);

  const currentNestingInputSig = useMemo(() => {
    const idSet = new Set(validNestingTargetIds);
    const modSig = modules
      .filter((m) => idSet.has(m.id))
      .map((m) => `${m.id}:${modulePanelSignatures.get(m.id) ?? ''}`)
      .join('||');
    const opsCount = machiningOps.filter((o) => idSet.has(o.moduleId)).length;
    return `${modSig}##ops:${opsCount}##cfg:${JSON.stringify(nestingConfig)}`;
  }, [
    validNestingTargetIds,
    modules,
    modulePanelSignatures,
    machiningOps,
    nestingConfig,
  ]);

  const nestingStale = Boolean(
    nestingResult && lastNestedSig !== currentNestingInputSig,
  );

  const handleClearNesting = useCallback(() => {
    setNestingResult(null);
    setManualSheets(null);
    setLastNestedSig(null);
    setLastNestedModuleCodes([]);
    setActiveSheetIndex(0);
  }, []);

  // Manual Nesting Runner — ONLY runs when the user explicitly clicks Run Nesting!
  const triggerCamCompute = useCallback(() => {
    const idSet = new Set(validNestingTargetIds);
    if (idSet.size === 0) {
      handleClearNesting();
      return;
    }
    const targetModules = modules.filter((m) => idSet.has(m.id));
    const targetPanels = panels.filter((p) => idSet.has(p.moduleId));
    const targetOps = machiningOps.filter((o) => idSet.has(o.moduleId));

    const reqId = ++requestSeqRef.current;
    setIsComputing(true);
    setManualSheets(null);
    setActiveSheetIndex(0);
    setLastNestedSig(currentNestingInputSig);
    setLastNestedModuleCodes(targetModules.map((m) => m.code));

    if (workerRef.current) {
      const payload: CamWorkerRequest = {
        requestId: reqId,
        room,
        modules: targetModules,
        panels: targetPanels,
        ops: targetOps,
        nestingConfig,
      };
      workerRef.current.postMessage(payload);
    } else {
      const issues = runManufacturingAudit(
        room,
        targetModules,
        targetPanels,
        targetOps,
        nestingConfig,
      );
      const nest = runKsuNesting(targetPanels, targetOps, nestingConfig);
      setAuditIssues(issues);
      setNestingResult(nest);
      setIsComputing(false);
    }
  }, [
    validNestingTargetIds,
    handleClearNesting,
    modules,
    panels,
    machiningOps,
    currentNestingInputSig,
    room,
    nestingConfig,
  ]);

  const checkAndPromptOversize = useCallback(
    (mod: CabinetModule, force = false) => {
      if (oversizeTimerRef.current !== null) {
        window.clearTimeout(oversizeTimerRef.current);
        oversizeTimerRef.current = null;
      }
      const dimSig = `${mod.config.width}x${mod.config.height}x${mod.config.depth}x${mod.config.customShell?.back !== false ? '1' : '0'}`;
      if (!force && dismissedOversizeSigRef.current[mod.id] === dimSig) {
        return;
      }
      const analysis = analyzeModuleOversize(
        mod.config,
        room,
        project.materials,
        Math.max(600, nestingConfig.sheetLength || 2440),
        Math.max(300, nestingConfig.sheetWidth || 1220),
      );
      if (analysis.isOversize) {
        setOversizePrompt({moduleId: mod.id, analysis});
      }
    },
    [room, project.materials, nestingConfig.sheetLength, nestingConfig.sheetWidth],
  );

  const scheduleOversizePrompt = useCallback(
    (mod: CabinetModule) => {
      if (oversizeTimerRef.current !== null) {
        window.clearTimeout(oversizeTimerRef.current);
      }
      oversizeTimerRef.current = window.setTimeout(() => {
        oversizeTimerRef.current = null;
        const latest =
          modulesRef.current.find((m) => m.id === mod.id) ?? mod;
        checkAndPromptOversize(latest, false);
      }, 450);
    },
    [checkAndPromptOversize],
  );

  const handleCommitModuleDimensions = useCallback(
    (mod: CabinetModule) => {
      checkAndPromptOversize(mod, false);
    },
    [checkAndPromptOversize],
  );

  const handleRequestOversizeSplit = useCallback(
    (moduleId: string) => {
      const target = modulesRef.current.find((m) => m.id === moduleId);
      if (!target) return;
      if (oversizeTimerRef.current !== null) {
        window.clearTimeout(oversizeTimerRef.current);
        oversizeTimerRef.current = null;
      }
      const analysis = analyzeModuleOversize(
        target.config,
        room,
        project.materials,
        Math.max(600, nestingConfig.sheetLength || 2440),
        Math.max(300, nestingConfig.sheetWidth || 1220),
      );
      setOversizePrompt({moduleId: target.id, analysis});
    },
    [room, project.materials, nestingConfig.sheetLength, nestingConfig.sheetWidth],
  );

  const handleConfirmOversizeSplit = useCallback(
    (options: SplitModuleOptions) => {
      if (!oversizePrompt) return;
      const target = modulesRef.current.find(
        (m) => m.id === oversizePrompt.moduleId,
      );
      if (!target) {
        setOversizePrompt(null);
        return;
      }
      const splitMods = buildSplitModulesFromOversize(target, options, () => {
        const num = moduleCounterRef.current++;
        return `M${num}`;
      });
      if (splitMods.length === 0) {
        setOversizePrompt(null);
        return;
      }

      setModules((prev) =>
        prev.flatMap((m) => (m.id === target.id ? splitMods : [m])),
      );
      const extraIds = splitMods.slice(1).map((m) => m.id);
      if (extraIds.length > 0) {
        setJoineryTargetModuleIds((prev) => [...prev, ...extraIds]);
        setNestingTargetModuleIds((prev) => [...prev, ...extraIds]);
      }
      // Clear stale attached joinery on the split module
      setAttachedJoineryRaw((prev) => {
        if (!prev[target.id]) return prev;
        const next = {...prev};
        delete next[target.id];
        return next;
      });
      delete dismissedOversizeSigRef.current[target.id];
      setActiveModuleId(splitMods[0].id);
      setSelectedPanelId(null);
      setOversizePrompt(null);
      // Close isolated editors when split creates multiple modules so user immediately sees all modules in 3D
      if (splitMods.length > 1) {
        setIsDeepEditorOpen(false);
        setIsCustomBlockOpen(false);
      }
    },
    [oversizePrompt],
  );

  const handleKeepOversizeSingle = useCallback(() => {
    if (oversizeTimerRef.current !== null) {
      window.clearTimeout(oversizeTimerRef.current);
      oversizeTimerRef.current = null;
    }
    if (oversizePrompt) {
      const target = modulesRef.current.find(
        (m) => m.id === oversizePrompt.moduleId,
      );
      if (target) {
        dismissedOversizeSigRef.current[target.id] =
          `${target.config.width}x${target.config.height}x${target.config.depth}x${target.config.customShell?.back !== false ? '1' : '0'}`;
      }
    }
    setOversizePrompt(null);
  }, [oversizePrompt]);

  // Module management actions
  const handleUpdateActiveModule = (updated: CabinetModule) => {
    const prevMod = modulesRef.current.find((m) => m.id === updated.id);
    const dimOrBackChanged =
      prevMod &&
      (prevMod.config.width !== updated.config.width ||
        prevMod.config.height !== updated.config.height ||
        prevMod.config.depth !== updated.config.depth ||
        (prevMod.config.customShell?.back !== false) !==
          (updated.config.customShell?.back !== false));

    setModules((prev) =>
      prev.map((m) => (m.id === updated.id ? updated : m)),
    );

    if (dimOrBackChanged) {
      scheduleOversizePrompt(updated);
    }
  };

  const handleMoveModule3D = useCallback(
    (
      moduleId: string,
      nextOffsetX: number,
      nextElevationY: number,
      nextOffsetZ: number,
    ) => {
      setModules((prev) =>
        prev.map((m) =>
          m.id === moduleId
            ? {
                ...m,
                offsetX: nextOffsetX,
                elevationY: nextElevationY,
                offsetZ: nextOffsetZ,
              }
            : m,
        ),
      );
    },
    [],
  );

  const handleAddModule = (presetId: CabinetPresetId) => {
    const preset = CABINET_PRESETS[presetId];
    const num = moduleCounterRef.current++;
    const isWall = presetId === 'wall_kitchen' || presetId === 'wall_flip_up';

    const sameBand = modules.filter((m) =>
      isWall ? m.elevationY >= 800 : m.elevationY < 800,
    );
    const last = sameBand[sameBand.length - 1];
    let nextX = 200;
    if (last) {
      const lastSpanX =
        last.rotationY === 90 || last.rotationY === -90
          ? last.config.depth
          : last.config.width;
      nextX = Math.min(
        Math.max(0, room.width - preset.config.width),
        last.offsetX + lastSpanX,
      );
    }

    const newMod: CabinetModule = {
      id: `mod_${Date.now()}_${num}`,
      code: `M${num}`,
      label: preset.label,
      offsetX: nextX,
      elevationY: preset.defaultElevationY,
      offsetZ: 0,
      rotationY: 0,
      config: structuredClone(preset.config),
      manualEdgeOverrides: {},
      panelMaterialOverrides: {},
      panelContourOverrides: {},
      panelPositionOverrides: {},
    };
    setModules((prev) => [...prev, newMod]);
    setJoineryTargetModuleIds((prev) => [...prev, newMod.id]);
    setNestingTargetModuleIds((prev) => [...prev, newMod.id]);
    setActiveModuleId(newMod.id);
    setSelectedPanelId(null);
    checkAndPromptOversize(newMod, true);
  };

  const handleInsertCustomModule = (payload: {
    label: string;
    elevationY: number;
    config: CabinetConfig;
    placement: 'next_to_active' | 'room_center';
  }) => {
    const num = moduleCounterRef.current++;
    let nextX = Math.max(0, Math.round((room.width - payload.config.width) / 2));
    if (payload.placement === 'next_to_active' && activeModule) {
      const activeSpanX =
        activeModule.rotationY === 90 || activeModule.rotationY === -90
          ? activeModule.config.depth
          : activeModule.config.width;
      nextX = Math.min(
        Math.max(0, room.width - payload.config.width),
        activeModule.offsetX + activeSpanX,
      );
    }

    const newMod: CabinetModule = {
      id: `mod_${Date.now()}_${num}`,
      code: `M${num}`,
      label: payload.label,
      offsetX: nextX,
      elevationY: payload.elevationY,
      offsetZ: 0,
      rotationY: 0,
      config: structuredClone(payload.config),
      manualEdgeOverrides: {},
      panelMaterialOverrides: {},
      panelContourOverrides: {},
      panelPositionOverrides: {},
    };
    setModules((prev) => [...prev, newMod]);
    setJoineryTargetModuleIds((prev) => [...prev, newMod.id]);
    setNestingTargetModuleIds((prev) => [...prev, newMod.id]);
    setActiveModuleId(newMod.id);
    setSelectedPanelId(null);
    setActiveTab('modeling');
    checkAndPromptOversize(newMod, true);
  };

  const handleReplaceActiveModule = (presetId: CabinetPresetId) => {
    if (!activeModule) {
      handleAddModule(presetId);
      return;
    }
    const preset = CABINET_PRESETS[presetId];
    handleUpdateActiveModule({
      ...activeModule,
      label: preset.label,
      elevationY: preset.defaultElevationY,
      config: structuredClone(preset.config),
      manualEdgeOverrides: {},
      panelMaterialOverrides: {},
      panelContourOverrides: {},
      panelPositionOverrides: {},
    });
    setSelectedPanelId(null);
  };

  const handleDuplicateModule = (id: string) => {
    const src = modules.find((m) => m.id === id);
    if (!src) return;
    const num = moduleCounterRef.current++;
    const spanX =
      src.rotationY === 90 || src.rotationY === -90
        ? src.config.depth
        : src.config.width;
    const clone: CabinetModule = {
      ...src,
      id: `mod_${Date.now()}_${num}`,
      code: `M${num}`,
      label: `${src.label} (bản sao)`,
      offsetX: Math.min(
        Math.max(0, room.width - spanX),
        src.offsetX + spanX,
      ),
      config: structuredClone(src.config),
      manualEdgeOverrides: {...src.manualEdgeOverrides},
      panelMaterialOverrides: {...(src.panelMaterialOverrides ?? {})},
      panelContourOverrides: structuredClone(src.panelContourOverrides ?? {}),
      panelSizeOverrides: src.panelSizeOverrides
        ? structuredClone(src.panelSizeOverrides)
        : undefined,
      panelPositionOverrides: structuredClone(src.panelPositionOverrides ?? {}),
      deletedPanelLocalIds: src.deletedPanelLocalIds
        ? [...src.deletedPanelLocalIds]
        : undefined,
      manualNotchPairs: src.manualNotchPairs
        ? structuredClone(src.manualNotchPairs)
        : undefined,
      panelLedGrooves: src.panelLedGrooves
        ? structuredClone(src.panelLedGrooves)
        : undefined,
      clonedPanels: src.clonedPanels
        ? structuredClone(src.clonedPanels)
        : undefined,
    };
    setModules((prev) => [...prev, clone]);
    setJoineryTargetModuleIds((prev) => [...prev, clone.id]);
    setNestingTargetModuleIds((prev) => [...prev, clone.id]);
    setActiveModuleId(clone.id);
  };

  const handleDeleteModule = (id: string) => {
    const remaining = modules.filter((m) => m.id !== id);
    setModules(remaining);
    setJoineryTargetModuleIds((prev) => prev.filter((x) => x !== id));
    setNestingTargetModuleIds((prev) => prev.filter((x) => x !== id));
    setAttachedJoineryRaw((prev) => {
      if (!prev[id]) return prev;
      const next = {...prev};
      delete next[id];
      return next;
    });
    if (activeModuleId === id) {
      setActiveModuleId(remaining[0]?.id ?? '');
    }
    setSelectedPanelId(null);
  };

  const handleAutoPackLine = () => {
    let floorCursor = 200;
    let wallCursor = 200;
    setModules((prev) =>
      prev.map((m) => {
        const spanX =
          m.rotationY === 90 || m.rotationY === -90
            ? m.config.depth
            : m.config.width;
        if (m.elevationY >= 800) {
          const x = wallCursor;
          wallCursor += spanX;
          return {...m, offsetX: x};
        }
        const x = floorCursor;
        floorCursor += spanX;
        return {...m, offsetX: x};
      }),
    );
  };

  const handleApplyRearWallGapAll = (gapMm: number) => {
    setModules((prev) => prev.map((m) => ({...m, offsetZ: gapMm})));
  };

  const handleTogglePointSnapMode = () => {
    setPointSnapMode((prev) => {
      const next = !prev;
      setPointSnapSource(null);
      if (next) {
        setMoveMode(false);
        setAlignPanelOpen(false);
        setSelectionMode('group');
        setSelectedPanelId(null);
      }
      return next;
    });
  };

  const handleSnapToTargetPoint = (targetPt: SnapPoint3D) => {
    if (!pointSnapSource || !activeModule) return;
    const res = computePointToPointMove(
      activeModule,
      pointSnapSource,
      targetPt,
      snapConfig.axisLock,
      room,
    );
    handleMoveModule3D(
      activeModule.id,
      res.offsetX,
      res.elevationY,
      res.offsetZ,
    );
    setPointSnapSource(null);
    setPointSnapMode(false);
  };

  const handleToggleAlignPanel = () => {
    if (!activeModule) return;
    setAlignPanelOpen((prev) => {
      const next = !prev;
      if (next) {
        setPointSnapMode(false);
        setPointSnapSource(null);
        if (!alignReferenceId || alignReferenceId === activeModule.id) {
          const fallback =
            modules.find((m) => m.id !== activeModule.id)?.id ?? null;
          setAlignReferenceId(fallback);
        }
      }
      return next;
    });
  };

  const handleExecuteAlign = (action: AlignActionId) => {
    if (!activeModule) return;
    const refMod =
      modules.find((m) => m.id === alignReferenceId && m.id !== activeModule.id) ??
      null;
    const nextPos = computeAlignAction(
      activeModule,
      refMod,
      action,
      alignGapMm,
      room,
    );
    handleMoveModule3D(
      activeModule.id,
      nextPos.offsetX,
      nextPos.elevationY,
      nextPos.offsetZ,
    );
  };

  const handleDistributeHorizontal = () => {
    if (!activeModule) return;
    setModules((prev) => distributeModulesHorizontally(prev, activeModule, room));
  };

  const handleLoadSystemTemplate = (
    templateId: 'kitchen' | 'shaker' | 'wardrobe',
  ) => {
    const tpl =
      templateId === 'kitchen'
        ? createInitialKitchenSystem()
        : templateId === 'shaker'
          ? createShakerKitchenSystem()
          : createWardrobeSystem();
    const allIds = tpl.modules.map((m) => m.id);
    setRoom(tpl.room);
    setModules(tpl.modules);
    setActiveModuleId(tpl.modules[0].id);
    setAttachedJoineryRaw({});
    setJoineryTargetModuleIds(allIds);
    setNestingTargetModuleIds(allIds);
    setNestingResult(null);
    setManualSheets(null);
    setAuditIssues([]);
    setLastNestedSig(null);
    setLastNestedModuleCodes([]);
    moduleCounterRef.current = tpl.modules.length + 1;
    setSelectedPanelId(null);
    setOpenDoors(false);
    setExplodeAmount(0);
    setMoveMode(false);
    setCameraView('iso');
    setPresetTick((t) => t + 1);

    // Check if any module in the loaded system template exceeds standard 1220x2440 sheet
    for (const m of tpl.modules) {
      const analysis = analyzeModuleOversize(
        m.config,
        tpl.room,
        project.materials,
        Math.max(600, nestingConfig.sheetLength || 2440),
        Math.max(300, nestingConfig.sheetWidth || 1220),
      );
      if (analysis.isOversize) {
        setOversizePrompt({moduleId: m.id, analysis});
        break;
      }
    }
  };

  const handleApplyKitchenSystem = (
    generated: GeneratedKitchenSystem,
    updateRoomEnvelope: boolean,
  ) => {
    const allIds = generated.modules.map((m) => m.id);
    if (updateRoomEnvelope) {
      setRoom(generated.room);
    }
    setModules(generated.modules);
    setActiveModuleId(generated.modules[0]?.id ?? '');
    setAttachedJoineryRaw({});
    setJoineryTargetModuleIds(allIds);
    setNestingTargetModuleIds(allIds);
    setNestingResult(null);
    setManualSheets(null);
    setAuditIssues([]);
    setLastNestedSig(null);
    setLastNestedModuleCodes([]);
    moduleCounterRef.current = generated.modules.length + 1;
    setSelectedPanelId(null);
    setSelectedPanelIds([]);
    setOpenDoors(false);
    setExplodeAmount(0);
    setMoveMode(false);
    setActiveTab('modeling');
    setCameraView('iso');
    setPresetTick((t) => t + 1);
  };

  const handleApplyAiDesign = (
    result: ResolvedAiDesignResult,
    applyMode: AiApplyMode,
    activateBlumHardware: boolean,
  ) => {
    if (activateBlumHardware && result.recommendedBlumItems.length > 0) {
      const recCodes = new Set(
        result.recommendedBlumItems.map((h) => h.code.toUpperCase()),
      );
      setProject((prev) => {
        const mergedHw = mergeBlumCatalogIntoHardware(prev.hardware);
        return {
          ...prev,
          hardware: mergedHw.map((h) =>
            recCodes.has(h.code.toUpperCase()) ? {...h, enabled: true} : h,
          ),
        };
      });
    }

    if (applyMode === 'append' && modules.length > 0) {
      const existingMaxX = modules.reduce((max, m) => {
        const spanX =
          Math.abs(m.rotationY) === 90 ? m.config.depth : m.config.width;
        return Math.max(max, m.offsetX + spanX);
      }, 100);
      const minNewX = Math.min(...result.modules.map((m) => m.offsetX), 0);
      const shiftX = Math.max(0, existingMaxX + 120 - minNewX);

      const appended = result.modules.map((m) => {
        const num = moduleCounterRef.current++;
        return {
          ...m,
          id: `ai_mod_${Date.now()}_${num}`,
          code: `M${num}`,
          offsetX: m.offsetX + shiftX,
        };
      });

      const appendedMaxX = appended.reduce((max, m) => {
        const spanX =
          Math.abs(m.rotationY) === 90 ? m.config.depth : m.config.width;
        return Math.max(max, m.offsetX + spanX);
      }, room.width);
      const appendedMaxY = appended.reduce(
        (max, m) => Math.max(max, m.elevationY + m.config.height),
        room.ceilingHeight,
      );

      setRoom((prev) => ({
        ...prev,
        width: Math.max(prev.width, appendedMaxX + 200),
        ceilingHeight: Math.max(prev.ceilingHeight, appendedMaxY + 40),
      }));
      setModules((prev) => [...prev, ...appended]);
      const appendedIds = appended.map((m) => m.id);
      setJoineryTargetModuleIds((prev) => [...prev, ...appendedIds]);
      setNestingTargetModuleIds((prev) => [...prev, ...appendedIds]);
      setActiveModuleId(appended[0]?.id ?? activeModuleId);
    } else {
      const allIds = result.modules.map((m) => m.id);
      setRoom(result.room);
      setModules(result.modules);
      setActiveModuleId(result.modules[0]?.id ?? '');
      setAttachedJoineryRaw({});
      setJoineryTargetModuleIds(allIds);
      setNestingTargetModuleIds(allIds);
      setNestingResult(null);
      setManualSheets(null);
      setAuditIssues([]);
      setLastNestedSig(null);
      setLastNestedModuleCodes([]);
      moduleCounterRef.current = result.modules.length + 1;
    }

    setSelectedPanelId(null);
    setSelectedPanelIds([]);
    setOpenDoors(false);
    setExplodeAmount(0);
    setMoveMode(false);
    setActiveTab('modeling');
    setCameraView('iso');
    setPresetTick((t) => t + 1);
  };

  const handleTabChange = (tab: ActiveTab) => {
    setActiveTab(tab);
    if (tab === 'joinery') {
      setShowJoinery3D(true);
    }
  };

  // Group vs Panel click handling in 3D Viewport (supports Ctrl/Shift multi-select & Multi-Select toggle)
  const handleClick3DPanel = (
    panelId: string,
    moduleId: string,
    additive = false,
  ) => {
    setActiveModuleId(moduleId);
    const shouldMulti = additive || multiSelectMode;
    if (shouldMulti) {
      setSelectionMode('panel');
      setMoveMode(false);
      setSelectedPanelIds((prev) =>
        prev.includes(panelId)
          ? prev.filter((id) => id !== panelId)
          : [...prev, panelId],
      );
      return;
    }
    if (selectionMode === 'panel' || activeTab === 'joinery') {
      setSelectionMode('panel');
      setSelectedPanelIds([panelId]);
    } else {
      setSelectedPanelIds([]);
    }
  };

  // Double-clicking ANY panel in 3D immediately selects it and opens the Panel Editor
  const handleDoubleClick3DPanel = (panelId: string, moduleId: string) => {
    setActiveModuleId(moduleId);
    setSelectionMode('panel');
    setSelectedPanelId(panelId);
    setMoveMode(false);
    const clicked = panels.find((p) => p.id === panelId);
    openDeepEditor('contour', 'split', clicked?.localId ?? null);
  };

  const handleSelectPanelFromTable = (
    panelId: string | null,
    moduleId?: string,
  ) => {
    setSelectedPanelId(panelId);
    if (panelId) {
      setSelectionMode('panel');
    }
    if (moduleId) {
      setActiveModuleId(moduleId);
    } else if (panelId) {
      const found = panels.find((p) => p.id === panelId);
      if (found) setActiveModuleId(found.moduleId);
    }
  };

  const effectiveNestingResult = useMemo<NestingResult | null>(() => {
    if (!nestingResult) return null;
    if (!manualSheets) return nestingResult;
    const totalUsed = manualSheets.reduce((s, sh) => s + sh.usedAreaMm2, 0);
    const totalAvail = manualSheets.reduce(
      (s, sh) => s + sh.totalUsableAreaMm2,
      0,
    );
    const totalCutLengthM =
      Math.round(
        manualSheets.reduce((s, sh) => s + sh.estimatedCutLengthM, 0) * 10,
      ) / 10;
    const totalEstimatedMinutes =
      Math.round(
        manualSheets.reduce((s, sh) => s + sh.estimatedCncMinutes, 0) * 10,
      ) / 10;
    return {
      ...nestingResult,
      sheets: manualSheets,
      averageUtilizationPct:
        totalAvail > 0 ? Math.round((totalUsed / totalAvail) * 1000) / 10 : 0,
      totalCutLengthM,
      totalEstimatedMinutes,
    };
  }, [nestingResult, manualSheets]);

  const activeSheet = useMemo(() => {
    const sheets = effectiveNestingResult?.sheets ?? [];
    if (sheets.length === 0) return null;
    return sheets[Math.min(activeSheetIndex, sheets.length - 1)] ?? sheets[0];
  }, [effectiveNestingResult, activeSheetIndex]);

  const handleOpenCamModal = (tab: CamConfigTabId) => {
    setCamModalTab(tab);
    setIsCamModalOpen(true);
  };

  const handleDownloadCurrentNC = () => {
    if (!activeSheet) return;
    const nc = generateSheetGCode(activeSheet, nestingConfig, camSetup);
    downloadTextFile(
      `WoodCAM_Sheet${activeSheet.sheetIndex}_${activeSheet.thickness}mm${camSetup.post.fileExtension}`,
      nc,
    );
  };

  const handleDownloadAllNC = () => {
    if (!effectiveNestingResult || effectiveNestingResult.sheets.length === 0)
      return;
    const combined = effectiveNestingResult.sheets
      .map((s) => generateSheetGCode(s, nestingConfig, camSetup))
      .join('\n\n');
    downloadTextFile(
      `WoodCAM_HeTu_${modules.length}Modules_ALL${camSetup.post.fileExtension}`,
      combined,
    );
  };

  const handleDownloadCurrentDXF = () => {
    if (!activeSheet) return;
    const dxf = generateSheetDXF(activeSheet, camSetup);
    downloadTextFile(
      `WoodCAM_Sheet${activeSheet.sheetIndex}_${activeSheet.thickness}mm.dxf`,
      dxf,
    );
  };

  const handleDownloadCutListCSV = () => {
    const csv = generateCutListCSV(panels);
    downloadTextFile(
      `WoodCAM_CutList_${modules.length}Modules.csv`,
      csv,
      'text/csv',
    );
  };

  const errorCount = auditIssues.filter((i) => i.severity === 'error').length;
  const unreadInboxCount =
    inboxMessages.filter((m) => m.unread).length + errorCount;

  const activeBottomDestination: BottomNavDestination =
    appScreen === 'order_start'
      ? 'orders'
      : appScreen === 'inbox'
        ? 'inbox'
        : activeTab === 'nesting'
          ? 'nesting'
          : 'studio';

  // Instant screen switch above one persistently mounted fixed BottomTabBar (no push/slide animation)
  return (
    <>
      {appScreen === 'order_start' ? (
        <>
          <OrderStartScreen
            theme={theme}
            onToggleTheme={handleToggleTheme}
            draftProject={draftProject}
            onChangeDraftProject={setDraftProject}
            draftRoom={draftRoom}
            onChangeDraftRoom={setDraftRoom}
            onOpenMaterialsCatalog={() => setIsProjectModalOpen(true)}
            onStartEmptyOrder={handleStartEmptyOrder}
            hasActiveSession={hasActiveSession}
            activeSessionSummary={
              hasActiveSession
                ? {
                    orderCode: project.orderCode,
                    projectName: project.projectName,
                    moduleCount: modules.length,
                  }
                : null
            }
            onResumeActiveSession={() => setAppScreen('workspace')}
            savedOrders={savedOrders}
            onLoadSavedOrder={handleLoadSavedOrder}
            onDeleteSavedOrder={handleDeleteSavedOrder}
          />

          {/* Allow declaring materials & hardware right from the start screen */}
          <ProjectDeclarationModal
            isOpen={isProjectModalOpen}
            onClose={() => setIsProjectModalOpen(false)}
            project={draftProject}
            onChangeProject={setDraftProject}
          />
        </>
      ) : appScreen === 'inbox' ? (
        <InboxScreen
          theme={theme}
          onToggleTheme={handleToggleTheme}
          messages={inboxMessages}
          onChangeMessages={setInboxMessages}
          auditIssues={auditIssues}
          activeOrderCode={project.orderCode || draftProject.orderCode}
          onNavigateDestination={handleSelectBottomDestination}
        />
      ) : (
        <div className="pb-bottom-tab-bar relative flex h-dvh w-screen flex-col overflow-hidden bg-[var(--bg)] text-[var(--text-primary)]">
          <div className="dali-grain-overlay" aria-hidden="true" />

      {/* Top Studio Bar — DALI Frosted 3-Zone Architectural Header */}
      <header className="dali-header z-30 flex h-14 shrink-0 items-center justify-between gap-5 px-4">
        <div className="flex min-w-0 shrink-0 items-center gap-3">
          <button
            type="button"
            onClick={handleReturnToStartScreen}
            title="Về lại màn hình khai báo đơn hàng"
            className="dali-btn-ghost h-8 px-2.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <Home className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Đơn hàng</span>
          </button>
          <span className="h-4 w-px bg-[var(--border)]" />
          <div className="inline-flex items-center gap-2 whitespace-nowrap">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0 text-[var(--accent)]"
            >
              <rect
                x="3"
                y="3"
                width="18"
                height="18"
                rx="3.5"
                stroke="currentColor"
                strokeWidth="1.9"
              />
              <line x1="12" y1="3" x2="12" y2="21" stroke="currentColor" strokeWidth="1.6" />
              <line x1="12" y1="12" x2="21" y2="12" stroke="currentColor" strokeWidth="1.6" />
            </svg>
            <span className="text-[15px] font-bold tracking-[-0.025em] text-[var(--text-primary)]">
              WoodCAM Studio
            </span>
          </div>
          <span className="hidden h-4 w-px bg-[var(--border)] lg:block" />
          <span
            title={`${project.orderCode} · ${project.projectName}`}
            className="hidden max-w-[210px] truncate text-xs text-[var(--text-secondary)] lg:inline"
          >
            <span className="font-mono font-medium text-[var(--text-primary)] tabular-nums">
              {project.orderCode}
            </span>
            {project.projectName ? ` · ${project.projectName}` : ''}
          </span>
        </div>

        {/* Center Segmented Workflow Navigation (DALI Architectural Segmented Control) */}
        <nav
          aria-label="Quy trình thiết kế và sản xuất"
          className="dali-segmented"
        >
          {(
            [
              {id: 'modeling', label: '1. Dựng hình 3D'},
              {
                id: 'joinery',
                label:
                  errorCount > 0
                    ? `2. Liên kết & Vật tư (${errorCount})`
                    : '2. Liên kết & Vật tư',
              },
              {id: 'nesting', label: '3. Nesting KSU & CNC'},
            ] as {id: ActiveTab; label: string}[]
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabChange(tab.id)}
                className={`dali-seg-btn ${active ? 'is-active' : ''}`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          {/* Undo / Redo History Controls */}
          <div className="flex items-center rounded-[8px] border border-[var(--border)] bg-[var(--surface)] p-0.5">
            <button
              type="button"
              disabled={!canUndo}
              onClick={handleUndo}
              title={
                canUndo
                  ? `Hoàn tác (Ctrl+Z · ${undoPast.length + (hasPendingHistory ? 1 : 0)} bước)`
                  : 'Chưa có thao tác để hoàn tác (Ctrl+Z)'
              }
              className="flex h-7 items-center gap-1 rounded-[6px] px-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] disabled:opacity-30 disabled:hover:bg-transparent"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span className="hidden 2xl:inline">Undo</span>
            </button>
            <span className="h-4 w-px bg-[var(--border)]" />
            <button
              type="button"
              disabled={!canRedo}
              onClick={handleRedo}
              title={
                canRedo
                  ? `Làm lại (Ctrl+Y · ${undoFuture.length} bước)`
                  : 'Chưa có thao tác để làm lại (Ctrl+Y)'
              }
              className="flex h-7 items-center gap-1 rounded-[6px] px-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] disabled:opacity-30 disabled:hover:bg-transparent"
            >
              <Redo2 className="h-3.5 w-3.5" />
              <span className="hidden 2xl:inline">Redo</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleToggleTheme}
            title={
              theme === 'dark'
                ? 'Chuyển sang giao diện Sáng (Studio Chalk)'
                : 'Chuyển sang giao diện Tối (Obsidian Carbon)'
            }
            className="dali-btn-ghost h-8 px-2.5 text-xs"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="h-3.5 w-3.5 text-amber-400" />
                <span className="hidden xl:inline">Sáng</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span className="hidden xl:inline">Tối</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setIsAiDesignOpen(true)}
            title="Thiết kế tủ nội thất tự động bằng AI (Gemini + chuẩn phụ kiện Blum)"
            className="dali-btn-primary h-8 px-3 text-xs whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Thiết kế AI</span>
          </button>

          <button
            type="button"
            onClick={() => setIsProjectModalOpen(true)}
            className="dali-btn-ghost h-8 px-3 text-xs"
          >
            <Briefcase className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span className="hidden md:inline">Vật tư &amp; Blum</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (activeSheet) handleDownloadCurrentNC();
              else setActiveTab('nesting');
            }}
            className="dali-btn-invert h-8 px-3.5 text-xs"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Xuất G-code</span>
          </button>
        </div>
      </header>

      {/* Main Workspace Container */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Docked Architectural Sidebar for Joinery & Nesting tabs only */}
        {activeTab !== 'modeling' && (
          <aside className="w-[340px] xl:w-[372px] shrink-0 overflow-y-auto overflow-x-hidden border-r border-[var(--border)] bg-[var(--surface)]">
            {activeTab === 'joinery' && (
              <JoineryTab
                project={project}
                onOpenProjectCatalog={() => setIsProjectModalOpen(true)}
                modules={modules}
                panels={panels}
                ops={machiningOps}
                joineryRules={joineryRules}
                onChangeJoineryRules={setJoineryRules}
                auditIssues={auditIssues}
                nestingResult={effectiveNestingResult}
                isComputing={isComputing}
                showJoinery3D={showJoinery3D}
                onToggleJoinery3D={setShowJoinery3D}
                xrayMode={xrayMode}
                onToggleXray={setXrayMode}
                visibility={joineryVisibility}
                onChangeVisibility={setJoineryVisibility}
                selectedPanelId={selectedPanelId}
                selectedPanelIds={selectedPanelIds}
                multiSelectMode={multiSelectMode}
                onToggleMultiSelectMode={() => {
                  setMultiSelectMode((v) => {
                    const next = !v;
                    if (next) {
                      setSelectionMode('panel');
                      setMoveMode(false);
                    }
                    return next;
                  });
                }}
                onToggleSelectPanelId={handleToggleSelectPanelId}
                onClearSelectedPanels={() => setSelectedPanelIds([])}
                onApplyManualNotchToSelected={handleApplyManualNotchToSelected}
                onRemoveManualNotchPair={handleRemoveManualNotchPair}
                onApplyTargetedJoineryToSelected={
                  handleApplyTargetedJoineryToSelected
                }
                onRemoveTargetedJoint={handleRemoveTargetedJoint}
                onSelectPanel={handleSelectPanelFromTable}
                attachedJoineryByModule={attachedJoineryByModule}
                joineryTargetModuleIds={joineryTargetModuleIds}
                onChangeJoineryTargetModuleIds={setJoineryTargetModuleIds}
                onRunJoineryForModules={handleRunJoineryForModules}
                onClearJoineryForModules={handleClearJoineryForModules}
              />
            )}

            {activeTab === 'nesting' && (
              <NestingSidebar
                modules={modules}
                panels={panels}
                attachedJoineryModuleIds={attachedJoineryModuleIds}
                nestingTargetModuleIds={nestingTargetModuleIds}
                onChangeNestingTargetModuleIds={setNestingTargetModuleIds}
                nestingStale={nestingStale}
                lastNestedModuleCodes={lastNestedModuleCodes}
                onClearNesting={handleClearNesting}
                nestingConfig={nestingConfig}
                onChangeConfig={setNestingConfig}
                camSetup={camSetup}
                onChangeCamSetup={setCamSetup}
                onOpenCamModal={handleOpenCamModal}
                nestingResult={effectiveNestingResult}
                hasManualEdits={manualSheets !== null}
                onResetManualEdits={() => setManualSheets(null)}
                isComputing={isComputing}
                onRecompute={triggerCamCompute}
                activeSheet={activeSheet}
                onDownloadCurrentNC={handleDownloadCurrentNC}
                onDownloadAllNC={handleDownloadAllNC}
                onDownloadCurrentDXF={handleDownloadCurrentDXF}
              />
            )}
          </aside>
        )}

        {/* Primary Canvas Area */}
        <main className="flex flex-1 min-w-0 flex-col overflow-hidden bg-[var(--bg)]">
          {activeTab === 'nesting' ? (
            <NestingViewport
              theme={theme}
              selectedModuleCount={validNestingTargetIds.length}
              selectedPanelCount={nestingSelectedPanelCount}
              nestingStale={nestingStale}
              lastNestedModuleCodes={lastNestedModuleCodes}
              onRunNesting={triggerCamCompute}
              nestingResult={effectiveNestingResult}
              nestingConfig={nestingConfig}
              camSetup={camSetup}
              onOpenCamModal={handleOpenCamModal}
              activeSheetIndex={activeSheetIndex}
              onSelectSheetIndex={setActiveSheetIndex}
              onUpdateManualSheets={setManualSheets}
              hasManualEdits={manualSheets !== null}
              onResetManualEdits={() => setManualSheets(null)}
              isComputing={isComputing}
            />
          ) : (
            <div className="flex flex-1 min-h-0 flex-col">
              {/* Full-Bleed 3D Studio Viewport with Floating Left & Right Panels + Bottom Dock */}
              <div className="relative flex-1 min-h-[300px] overflow-hidden bg-[var(--bg)]">
                <CabinetScene3D
                  theme={theme}
                  room={room}
                  modules={modules}
                  activeModuleId={activeModule?.id ?? ''}
                  panels={panels}
                  accessories={accessories}
                  ops={machiningOps}
                  partVisibility={partVisibility}
                  sectionCut={sectionCut}
                  selectionMode={selectionMode}
                  moveMode={moveMode}
                  snapConfig={snapConfig}
                  pointSnapMode={pointSnapMode}
                  pointSnapSource={pointSnapSource}
                  onSelectPointSnapSource={setPointSnapSource}
                  onSnapToTargetPoint={handleSnapToTargetPoint}
                  alignReferenceId={alignPanelOpen ? alignReferenceId : null}
                  openDoors={openDoors}
                  explodeAmount={explodeAmount}
                  xrayMode={xrayMode}
                  showJoinery={showJoinery3D}
                  showEdgeBanding3D={showEdgeBanding3D}
                  showDimensions3D={showDimensions3D}
                  hideHtmlOverlays={anyOverlayOpen}
                  joineryVisibility={joineryVisibility}
                  selectedPanelId={selectedPanelId}
                  selectedPanelIds={selectedPanelIds}
                  hiddenPanelIds={hiddenPanelIdSet}
                  navTool={navTool}
                  errorPanelIds={errorPanelIds}
                  cameraView={cameraView}
                  presetTick={presetTick}
                  onClickPanel={handleClick3DPanel}
                  onDoubleClickPanel={handleDoubleClick3DPanel}
                  onClearSelection={() => setSelectedPanelIds([])}
                  onMoveModule={handleMoveModule3D}
                />

                {/* Floating Left Panel (Outliner & Room) in 3D Modeling Tab */}
                {activeTab === 'modeling' &&
                  (leftPanelOpen ? (
                    <aside className="dali-panel absolute top-3 bottom-16 left-3 z-10 flex w-[268px] flex-col overflow-hidden xl:w-[284px]">
                      <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-3.5 py-2.5">
                        <span className="text-[12.5px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                          Outliner & Mặt bằng
                        </span>
                        <button
                          type="button"
                          onClick={() => setLeftPanelOpen(false)}
                          title="Thu gọn bảng trái"
                          className="rounded-[6px] p-1 text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
                        >
                          <PanelLeftClose className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="flex-1 overflow-y-auto overflow-x-hidden">
                        <ModelingTab
                          pane="left"
                          room={room}
                          onChangeRoom={setRoom}
                          modules={modules}
                          activeModule={activeModule}
                          onSelectModule={(id) => {
                            setActiveModuleId(id);
                            setSelectedPanelId(null);
                          }}
                          onOpenModuleLibrary={() => setIsLibraryModalOpen(true)}
                          onOpenCustomBlockBuilder={() =>
                            setIsCustomBlockOpen(true)
                          }
                          onOpenKitchenBuilder={() =>
                            setIsKitchenBuilderOpen(true)
                          }
                          onDuplicateModule={handleDuplicateModule}
                          onDeleteModule={handleDeleteModule}
                          onUpdateActiveModule={handleUpdateActiveModule}
                          onApplyRearWallGapAll={handleApplyRearWallGapAll}
                          onHidePanel={handleHidePanel}
                          hideShortcutLabel={shortcuts.hideSelected}
                          onAutoPackLine={handleAutoPackLine}
                          onOpenAlignPanel={handleToggleAlignPanel}
                          onTogglePointSnapMode={handleTogglePointSnapMode}
                          pointSnapMode={pointSnapMode}
                          projectMaterials={project.materials}
                          selectedPanel={selectedPanel}
                          onSelectPanel={(pid) =>
                            handleSelectPanelFromTable(pid)
                          }
                          selectionMode={selectionMode}
                          onChangeSelectionMode={(mode) => {
                            setSelectionMode(mode);
                            if (mode === 'group') setSelectedPanelId(null);
                            else setMoveMode(false);
                          }}
                          moveMode={moveMode}
                          onToggleMoveMode={() => {
                            setMoveMode((v) => {
                              const next = !v;
                              if (next) {
                                setSelectionMode('group');
                                setSelectedPanelId(null);
                              }
                              return next;
                            });
                          }}
                          onOpenDeepEditor={() =>
                            openDeepEditor('structure', '3d', null)
                          }
                          onOpenPanelContourEditor={(panelLocalId) =>
                            openDeepEditor('contour', 'split', panelLocalId)
                          }
                          onOpenProjectCatalog={() =>
                            setIsProjectModalOpen(true)
                          }
                          showEdgeBanding3D={showEdgeBanding3D}
                          onToggleEdgeBanding3D={setShowEdgeBanding3D}
                          onResetSinglePanel={handleResetSinglePanel}
                          onResetModuleOverrides={handleResetModuleOverrides}
                          selectedPanelManualOpsCount={
                            selectedPanelManualOpsCount
                          }
                          activeModuleManualOpsCount={activeModuleManualOpsCount}
                        />
                      </div>
                    </aside>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setLeftPanelOpen(true)}
                      title="Mở lại Outliner & Mặt bằng"
                      className="dali-dock absolute top-3 left-3 z-20 flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-elevated)]"
                    >
                      <PanelLeftOpen className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>Khối ({modules.length})</span>
                    </button>
                  ))}

                {/* Floating Right Panel (Align Panel OR Active Module + Panel Inspector) */}
                {activeTab === 'modeling' &&
                  (alignPanelOpen && activeModule ? (
                    <aside className="dali-panel absolute top-3 right-3 bottom-16 z-10 flex w-[290px] flex-col overflow-hidden xl:w-[310px]">
                      <AlignDockedPanel
                        activeModule={activeModule}
                        modules={modules}
                        room={room}
                        alignReferenceId={alignReferenceId}
                        onChangeAlignReferenceId={setAlignReferenceId}
                        alignGapMm={alignGapMm}
                        onChangeAlignGapMm={setAlignGapMm}
                        onExecuteAlign={handleExecuteAlign}
                        onMoveActiveModule={(nx, ny, nz) =>
                          handleMoveModule3D(activeModule.id, nx, ny, nz)
                        }
                        onAutoPackLine={handleAutoPackLine}
                        onDistributeHorizontal={handleDistributeHorizontal}
                        snapConfig={snapConfig}
                        onChangeSnapConfig={setSnapConfig}
                        onLaunchPointSnap={() => {
                          setAlignPanelOpen(false);
                          handleTogglePointSnapMode();
                        }}
                        onClose={() => setAlignPanelOpen(false)}
                      />
                    </aside>
                  ) : rightPanelOpen ? (
                    <aside className="dali-panel absolute top-3 right-3 bottom-16 z-10 flex w-[286px] flex-col overflow-hidden xl:w-[306px]">
                      <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-3.5 py-2.5">
                        <span className="text-[12.5px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                          Thuộc tính khối & tấm
                        </span>
                        <button
                          type="button"
                          onClick={() => setRightPanelOpen(false)}
                          title="Thu gọn bảng thuộc tính"
                          className="rounded-[6px] p-1 text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
                        >
                          <PanelRightClose className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="flex-1 overflow-y-auto overflow-x-hidden">
                        <ModelingTab
                          pane="right"
                          room={room}
                          onChangeRoom={setRoom}
                          modules={modules}
                          activeModule={activeModule}
                          onSelectModule={(id) => {
                            setActiveModuleId(id);
                            setSelectedPanelId(null);
                          }}
                          onOpenModuleLibrary={() => setIsLibraryModalOpen(true)}
                          onOpenCustomBlockBuilder={() =>
                            setIsCustomBlockOpen(true)
                          }
                          onDuplicateModule={handleDuplicateModule}
                          onDeleteModule={handleDeleteModule}
                          onUpdateActiveModule={handleUpdateActiveModule}
                          onApplyRearWallGapAll={handleApplyRearWallGapAll}
                          onHidePanel={handleHidePanel}
                          hideShortcutLabel={shortcuts.hideSelected}
                          onAutoPackLine={handleAutoPackLine}
                          onOpenAlignPanel={handleToggleAlignPanel}
                          onTogglePointSnapMode={handleTogglePointSnapMode}
                          pointSnapMode={pointSnapMode}
                          projectMaterials={project.materials}
                          selectedPanel={selectedPanel}
                          selectedPanels={selectedPanels}
                          multiSelectMode={multiSelectMode}
                          onToggleMultiSelectMode={() => {
                            setMultiSelectMode((v) => {
                              const next = !v;
                              if (next) {
                                setSelectionMode('panel');
                                setMoveMode(false);
                              }
                              return next;
                            });
                          }}
                          onToggleSelectPanelId={handleToggleSelectPanelId}
                          onDeletePanels={handleDeletePanels}
                          onDuplicatePanel={handleDuplicatePanel}
                          onRestoreDeletedPanels={handleRestoreDeletedPanels}
                          onApplyManualNotchToSelected={
                            handleApplyManualNotchToSelected
                          }
                          onApplyTargetedJoineryToSelected={
                            handleApplyTargetedJoineryToSelected
                          }
                          customConnectors={joineryRules.customConnectors ?? []}
                          onSelectPanel={(pid) =>
                            handleSelectPanelFromTable(pid)
                          }
                          selectionMode={selectionMode}
                          onChangeSelectionMode={(mode) => {
                            setSelectionMode(mode);
                            if (mode === 'group') {
                              setSelectedPanelIds([]);
                              setMultiSelectMode(false);
                            } else setMoveMode(false);
                          }}
                          moveMode={moveMode}
                          onToggleMoveMode={() => {
                            setMoveMode((v) => {
                              const next = !v;
                              if (next) {
                                setSelectionMode('group');
                                setSelectedPanelIds([]);
                                setMultiSelectMode(false);
                              }
                              return next;
                            });
                          }}
                          onOpenDeepEditor={() =>
                            openDeepEditor('structure', '3d', null)
                          }
                          onOpenCompartmentEditor={() =>
                            openDeepEditor('front', '3d', null)
                          }
                          onRequestOversizeSplit={handleRequestOversizeSplit}
                          onCommitModuleDimensions={handleCommitModuleDimensions}
                          onOpenPanelContourEditor={(panelLocalId) =>
                            openDeepEditor('contour', 'split', panelLocalId)
                          }
                          onOpenProjectCatalog={() =>
                            setIsProjectModalOpen(true)
                          }
                          showEdgeBanding3D={showEdgeBanding3D}
                          onToggleEdgeBanding3D={setShowEdgeBanding3D}
                          onResetSinglePanel={handleResetSinglePanel}
                          onResetModuleOverrides={handleResetModuleOverrides}
                          selectedPanelManualOpsCount={
                            selectedPanelManualOpsCount
                          }
                          activeModuleManualOpsCount={activeModuleManualOpsCount}
                          activeModulePanels={activeModulePanels}
                          joineryRules={joineryRules}
                          onChangeJoineryRules={setJoineryRules}
                        />
                      </div>
                    </aside>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setRightPanelOpen(true)}
                      title="Mở bảng thuộc tính"
                      className="dali-dock absolute top-3 right-3 z-20 flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-elevated)]"
                    >
                      <PanelRightOpen className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>Thuộc tính</span>
                    </button>
                  ))}

                {/* Empty Environment Quick-Start Strip when order begins with 0 modules */}
                {modules.length === 0 && activeTab === 'modeling' && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-20 z-10 flex justify-center px-4">
                    <div className="dali-dock pointer-events-auto flex flex-wrap items-center justify-center gap-2.5 px-4 py-2.5">
                      <span className="text-xs font-medium text-[var(--text-secondary)]">
                        Không gian trống · Đơn{' '}
                        <span className="font-mono font-semibold text-[var(--text-primary)]">
                          {project.orderCode}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsAiDesignOpen(true)}
                        className="dali-btn-primary h-8 px-3 text-xs whitespace-nowrap"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>Thiết kế bằng AI</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsKitchenBuilderOpen(true)}
                        className="dali-btn-invert h-8 px-3 text-xs whitespace-nowrap"
                      >
                        <span>Dựng hệ tủ bếp I/L/U</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsLibraryModalOpen(true)}
                        className="dali-btn-ghost h-8 px-3 text-xs whitespace-nowrap"
                      >
                        <LayoutGrid className="h-3.5 w-3.5" />
                        <span>Thư viện module</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsCustomBlockOpen(true)}
                        className="dali-btn-ghost h-8 px-3 text-xs whitespace-nowrap"
                      >
                        <span>Dựng khối trống</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Floating Studio Top Strip & Bottom Dock */}
                <ViewportToolbars
                  activeModule={activeModule}
                  room={room}
                  partVisibility={partVisibility}
                  onChangePartVisibility={setPartVisibility}
                  hiddenPanels={hiddenPanels}
                  selectedPanel={selectedPanel}
                  onHideSelected={handleHideSelected}
                  onUnhidePanel={handleUnhidePanel}
                  onUnhideAllPanels={handleUnhideAllPanels}
                  shortcuts={shortcuts}
                  onOpenShortcutsModal={() => setIsShortcutsModalOpen(true)}
                  navTool={navTool}
                  onChangeNavTool={setNavTool}
                  showEdgeBanding3D={showEdgeBanding3D}
                  onToggleEdgeBanding3D={() => setShowEdgeBanding3D((v) => !v)}
                  showJoinery3D={showJoinery3D}
                  onToggleJoinery3D={() => setShowJoinery3D((v) => !v)}
                  showDimensions3D={showDimensions3D}
                  onToggleDimensions3D={() => setShowDimensions3D((v) => !v)}
                  xrayMode={xrayMode}
                  onToggleXrayMode={() => setXrayMode((v) => !v)}
                  cameraView={cameraView}
                  onSelectCameraView={(v) => {
                    setCameraView(v);
                    setPresetTick((t) => t + 1);
                  }}
                  onZoomFit={() => setPresetTick((t) => t + 1)}
                  sectionCut={sectionCut}
                  onChangeSectionCut={setSectionCut}
                  selectionMode={selectionMode}
                  onChangeSelectionMode={(mode) => {
                    setSelectionMode(mode);
                    if (mode === 'group') setSelectedPanelId(null);
                    else {
                      setMoveMode(false);
                      setPointSnapMode(false);
                      setPointSnapSource(null);
                    }
                  }}
                  moveMode={moveMode}
                  onToggleMoveMode={() => {
                    setMoveMode((v) => {
                      const next = !v;
                      if (next) {
                        setSelectionMode('group');
                        setSelectedPanelId(null);
                        setPointSnapMode(false);
                        setPointSnapSource(null);
                      }
                      return next;
                    });
                  }}
                  snapConfig={snapConfig}
                  onChangeSnapConfig={setSnapConfig}
                  pointSnapMode={pointSnapMode}
                  pointSnapSource={pointSnapSource}
                  onTogglePointSnapMode={handleTogglePointSnapMode}
                  onResetPointSnapSource={() => setPointSnapSource(null)}
                  alignPanelOpen={alignPanelOpen}
                  onToggleAlignPanel={handleToggleAlignPanel}
                  onOpenDeepEditor={() => openDeepEditor('structure', '3d', null)}
                  openDoors={openDoors}
                  onToggleOpenDoors={() => setOpenDoors((v) => !v)}
                  explodeAmount={explodeAmount}
                  onChangeExplodeAmount={setExplodeAmount}
                />
              </div>

              {/* Bottom Collapsible Cut List Drawer — DALI Architectural Table */}
              <div className="shrink-0 border-t border-[var(--border)] bg-[var(--surface-card)]">
                <div className="flex items-center justify-between px-4 py-2">
                  <button
                    type="button"
                    onClick={() => setShowCutListDrawer((v) => !v)}
                    className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:text-[var(--accent)]"
                  >
                    <Table2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    <span className="tabular-nums">
                      Bảng thống kê tấm cắt ({panels.length} chi tiết ·{' '}
                      {machiningOps.length} điểm CNC)
                    </span>
                    {showCutListDrawer ? (
                      <ChevronDown className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    ) : (
                      <ChevronUp className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadCutListCSV}
                    className="dali-btn-ghost h-7 px-2.5 text-[11.5px]"
                  >
                    <Download className="h-3 w-3" />
                    <span>Xuất Cut List CSV</span>
                  </button>
                </div>

                {showCutListDrawer && (
                  <div className="max-h-[210px] overflow-y-auto border-t border-[var(--border)]">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="sticky top-0 z-10 bg-[var(--surface)] text-[11px] text-[var(--text-secondary)]">
                        <tr className="border-b border-[var(--border)]">
                          <th className="w-9 px-3 py-2 text-center font-medium">
                            Ẩn
                          </th>
                          <th className="px-3 py-2 font-medium">Mã tem</th>
                          <th className="px-3 py-2 font-medium">Tên chi tiết</th>
                          <th className="px-3 py-2 font-medium">Vật liệu</th>
                          <th className="px-3 py-2 text-right font-medium">
                            Thành phẩm
                          </th>
                          <th className="px-3 py-2 font-medium">Dán cạnh</th>
                          <th className="px-3 py-2 text-right font-semibold text-[var(--accent)]">
                            Phôi cắt
                          </th>
                          <th className="px-3 py-2 text-right font-medium">
                            Dày
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {panels.map((p) => {
                          const isSelected = selectedPanelId === p.id;
                          const isHidden = hiddenPanelIdSet.has(p.id);
                          const hasErr = errorPanelIds.has(p.id);
                          return (
                            <tr
                              key={p.id}
                              onClick={() =>
                                handleSelectPanelFromTable(
                                  isSelected ? null : p.id,
                                  p.moduleId,
                                )
                              }
                              className={`cursor-pointer transition-colors ${
                                isHidden
                                  ? 'bg-[var(--surface)]/50 text-[var(--text-muted)] opacity-60'
                                  : isSelected
                                    ? 'bg-[var(--accent-soft)]'
                                    : hasErr
                                      ? 'bg-red-500/12 hover:bg-red-500/20'
                                      : 'hover:bg-[var(--surface)]/70'
                              }`}
                            >
                              <td
                                className="px-3 py-1.5 text-center"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (isHidden) handleUnhidePanel(p.id);
                                  else handleHidePanel(p.id);
                                }}
                              >
                                <button
                                  type="button"
                                  title={
                                    isHidden
                                      ? 'Hiện lại tấm này'
                                      : 'Ẩn tấm này trên 3D'
                                  }
                                  className={`rounded p-1 transition-colors ${
                                    isHidden
                                      ? 'text-amber-600 dark:text-amber-400 hover:bg-amber-500/15'
                                      : 'text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  {isHidden ? (
                                    <EyeOff className="h-3.5 w-3.5" />
                                  ) : (
                                    <Eye className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </td>
                              <td className="px-3 py-1.5 font-mono font-semibold text-[var(--text-primary)]">
                                {p.code}
                              </td>
                              <td className="px-3 py-1.5 font-medium text-[var(--text-primary)]">
                                {p.name}
                              </td>
                              <td className="px-3 py-1.5 text-[var(--text-secondary)]">
                                <span className="inline-flex items-center gap-1.5">
                                  <span
                                    className="h-2.5 w-2.5 shrink-0 rounded-[3px] border border-black/15 dark:border-white/20"
                                    style={{backgroundColor: p.colorHex}}
                                  />
                                  <span>{p.materialLabel}</span>
                                </span>
                              </td>
                              <td className="px-3 py-1.5 text-right font-mono text-[var(--text-secondary)] tabular-nums">
                                {p.finishedLength}×{p.finishedWidth}
                              </td>
                              <td className="px-3 py-1.5 font-mono text-[11px] text-[var(--text-secondary)]">
                                {formatBanding(p.edgeBanding)}
                                {p.hasManualEdge ? ' *' : ''}
                              </td>
                              <td className="px-3 py-1.5 text-right font-mono font-semibold text-[var(--accent)] tabular-nums">
                                {p.cutLength}×{p.cutWidth}
                              </td>
                              <td className="px-3 py-1.5 text-right font-mono text-[var(--text-secondary)] tabular-nums">
                                {p.thickness}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* MelaminaPRO Dynamic Component Library Catalog Modal */}
      <ModuleLibraryModal
        isOpen={isLibraryModalOpen}
        onClose={() => setIsLibraryModalOpen(false)}
        activeModuleCode={activeModule?.code ?? null}
        onInsertModule={handleAddModule}
        onReplaceActiveModule={handleReplaceActiveModule}
        onLoadSystemTemplate={handleLoadSystemTemplate}
        onOpenKitchenBuilder={() => setIsKitchenBuilderOpen(true)}
      />

      {/* Auto Parametric Kitchen System Builder (I / L / U + 2-Tier Ceiling Flush) */}
      <KitchenBuilderModal
        isOpen={isKitchenBuilderOpen}
        onClose={() => setIsKitchenBuilderOpen(false)}
        room={room}
        projectMaterials={project.materials}
        onApplyKitchenSystem={handleApplyKitchenSystem}
      />

      {/* AI Prompt-to-3D Parametric Furniture Designer (Gemini + Blum Vietnam Standard) */}
      <AiDesignModal
        isOpen={isAiDesignOpen}
        onClose={() => setIsAiDesignOpen(false)}
        currentRoom={room}
        existingModuleCount={modules.length}
        projectMaterials={project.materials}
        projectHardware={project.hardware}
        onApplyDesign={handleApplyAiDesign}
      />

      {/* Custom Parametric Block Builder Modal */}
      <CustomBlockModal
        isOpen={isCustomBlockOpen}
        onClose={() => setIsCustomBlockOpen(false)}
        room={room}
        projectMaterials={project.materials}
        joineryRules={joineryRules}
        activeModuleCode={activeModule?.code ?? null}
        theme={theme}
        onInsertCustomModule={handleInsertCustomModule}
      />

      {/* Dedicated Isolated Split-Screen Module Studio & 2D Panel Contour CAD */}
      {activeModule && (
        <DeepModuleModal
          isOpen={isDeepEditorOpen}
          initialTab={deepEditorInitialTab}
          initialViewMode={deepEditorInitialView}
          initialSelectedPanelLocalId={deepEditorPanelLocalId}
          onClose={() => setIsDeepEditorOpen(false)}
          module={activeModule}
          panels={activeModulePanels}
          room={room}
          projectMaterials={project.materials}
          joineryRules={joineryRules}
          onChangeJoineryRules={setJoineryRules}
          theme={theme}
          hasAttachedJoinery={attachedJoineryModuleIds.has(activeModule.id)}
          onUpdateModule={handleUpdateActiveModule}
          onCommitModuleDimensions={handleCommitModuleDimensions}
          onRequestOversizeSplit={handleRequestOversizeSplit}
          onResetSinglePanel={(localId) =>
            handleResetSinglePanel(activeModule.id, localId)
          }
          onResetModuleOverrides={() =>
            handleResetModuleOverrides(activeModule.id)
          }
          onOpenProjectCatalog={() => {
            setIsDeepEditorOpen(false);
            setIsProjectModalOpen(true);
          }}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={handleUndo}
          onRedo={handleRedo}
        />
      )}

      {/* Project Materials & Hardware Declaration Modal */}
      <ProjectDeclarationModal
        isOpen={isProjectModalOpen}
        onClose={() => setIsProjectModalOpen(false)}
        project={project}
        onChangeProject={setProject}
      />

      {/* CNC Post-Processor, Tool Library (Tool Notes) & Layer Order Modal */}
      <CamConfigModal
        isOpen={isCamModalOpen}
        initialTab={camModalTab}
        onClose={() => setIsCamModalOpen(false)}
        camSetup={camSetup}
        onChangeCamSetup={setCamSetup}
      />

      {/* Customizable Keyboard Shortcuts & SketchUp Mouse Reference Modal */}
      <ShortcutsModal
        isOpen={isShortcutsModalOpen}
        onClose={() => setIsShortcutsModalOpen(false)}
        shortcuts={shortcuts}
        onChangeShortcuts={handleChangeShortcuts}
      />

      {/* 1220 × 2440 Standard Sheet Oversize Confirmation Modal (Always asks before splitting) */}
      {(() => {
        const oversizeMod = oversizePrompt
          ? modules.find((m) => m.id === oversizePrompt.moduleId)
          : null;
        return (
          <OversizeSplitModal
            isOpen={Boolean(oversizePrompt && oversizeMod)}
            sourceModule={oversizeMod ?? null}
            room={room}
            projectMaterials={project.materials}
            sheetLength={nestingConfig.sheetLength || 2440}
            sheetWidth={nestingConfig.sheetWidth || 1220}
            analysis={oversizePrompt?.analysis ?? null}
            onConfirmSplit={handleConfirmOversizeSplit}
            onKeepSingle={handleKeepOversizeSingle}
          />
        );
      })()}
        </div>
      )}

      <BottomTabBar
        activeDestination={activeBottomDestination}
        onSelectDestination={handleSelectBottomDestination}
        inboxBadgeCount={unreadInboxCount}
      />
    </>
  );
}
