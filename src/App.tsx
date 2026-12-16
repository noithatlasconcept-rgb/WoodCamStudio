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
  Redo2,
  Sparkles,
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
} from './config/presets';
import {runManufacturingAudit} from './engine/audit';
import {
  generateCutListCSV,
  generateSheetDXF,
  generateSheetGCode,
} from './engine/gcode';
import {generateSystemJoineryOps} from './engine/joinery';
import {runKsuNesting} from './engine/nesting';
import {
  computeSystemAccessories,
  generateSystemPanels,
} from './engine/parametric';
import {AlignDockedPanel} from './components/AlignDockedPanel';
import {CamConfigModal, CamConfigTabId} from './components/CamConfigModal';
import {CustomBlockModal} from './components/CustomBlockModal';
import {
  DeepModuleModal,
  DeepTabId,
  StudioViewMode,
} from './components/DeepModuleModal';
import {JoineryTab} from './components/JoineryTab';
import {ModelingTab} from './components/ModelingTab';
import {ModuleLibraryModal} from './components/ModuleLibraryModal';
import {
  downloadTextFile,
  NestingSidebar,
  NestingViewport,
} from './components/NestingTab';
import {OrderStartScreen} from './components/OrderStartScreen';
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
  CabinetConfig,
  CabinetModule,
  CabinetPresetId,
  CameraViewId,
  CamMachineSetup,
  CamWorkerRequest,
  CamWorkerResponse,
  JoineryRules,
  JoineryVisibility,
  NestedSheet,
  NestingConfig,
  NestingResult,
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
  ViewportNavTool,
} from './types/cabinet';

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

  // Application Screen: Starts at Order Declaration screen before entering empty 3D design workspace
  const [appScreen, setAppScreen] = useState<'order_start' | 'workspace'>('order_start');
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
  const [selectedPanelId, setSelectedPanelId] = useState<string | null>(null);
  const [hiddenPanelIds, setHiddenPanelIds] = useState<string[]>([]);
  const [navTool, setNavTool] = useState<ViewportNavTool>('select');
  const [shortcuts, setShortcuts] = useState<ShortcutMap>(() =>
    loadSavedShortcuts(),
  );
  const [isShortcutsModalOpen, setIsShortcutsModalOpen] = useState(false);
  const [showCutListDrawer, setShowCutListDrawer] = useState(false);

  // Modals
  const [isLibraryModalOpen, setIsLibraryModalOpen] = useState(false);
  const [isCustomBlockOpen, setIsCustomBlockOpen] = useState(false);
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

  const anyOverlayOpen =
    isDeepEditorOpen ||
    isLibraryModalOpen ||
    isCustomBlockOpen ||
    isProjectModalOpen ||
    isCamModalOpen ||
    isShortcutsModalOpen;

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

  // Reopen a saved order from localStorage
  const handleLoadSavedOrder = useCallback(
    (record: SavedOrderRecord) => {
      const clonedProject = structuredClone(record.project);
      const clonedRoom = structuredClone(record.room);
      const clonedModules = structuredClone(record.modules);
      const clonedJoinery = structuredClone(record.joineryRules);
      const firstId = clonedModules[0]?.id ?? '';

      resetHistoryBaseline(clonedRoom, clonedModules, firstId, clonedJoinery);
      setCurrentOrderId(record.id);
      setProject(clonedProject);
      setRoom(clonedRoom);
      setModules(clonedModules);
      setActiveModuleId(firstId);
      setJoineryRules(clonedJoinery);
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

  // Pure parametric geometry, 3D accessories & ABF/OneClick machining across ALL assembled modules
  const panels = useMemo(
    () => generateSystemPanels(modules, room, project.materials),
    [modules, room, project.materials],
  );
  const accessories = useMemo(
    () => computeSystemAccessories(modules, room),
    [modules, room],
  );
  const machiningOps = useMemo(
    () => generateSystemJoineryOps(modules, panels, joineryRules),
    [modules, panels, joineryRules],
  );

  const activeModulePanels = useMemo(
    () => (activeModule ? panels.filter((p) => p.moduleId === activeModule.id) : []),
    [panels, activeModule],
  );

  const selectedPanel = useMemo(
    () => panels.find((p) => p.id === selectedPanelId) ?? null,
    [panels, selectedPanelId],
  );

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
    setSelectedPanelId((cur) => (cur === panelId ? null : cur));
  }, []);

  const handleUnhidePanel = useCallback((panelId: string) => {
    setHiddenPanelIds((prev) => prev.filter((id) => id !== panelId));
  }, []);

  const handleUnhideAllPanels = useCallback(() => {
    setHiddenPanelIds([]);
  }, []);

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
        }
        return;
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

  const triggerCamCompute = useCallback(() => {
    const reqId = ++requestSeqRef.current;
    setIsComputing(true);
    setManualSheets(null);

    if (workerRef.current) {
      const payload: CamWorkerRequest = {
        requestId: reqId,
        room,
        modules,
        panels,
        ops: machiningOps,
        nestingConfig,
      };
      workerRef.current.postMessage(payload);
    } else {
      const issues = runManufacturingAudit(
        room,
        modules,
        panels,
        machiningOps,
        nestingConfig,
      );
      const nest = runKsuNesting(panels, machiningOps, nestingConfig);
      setAuditIssues(issues);
      setNestingResult(nest);
      setIsComputing(false);
    }
  }, [room, modules, panels, machiningOps, nestingConfig]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      triggerCamCompute();
    }, 65);
    return () => window.clearTimeout(timer);
  }, [triggerCamCompute]);

  // Module management actions
  const handleUpdateActiveModule = (updated: CabinetModule) => {
    setModules((prev) =>
      prev.map((m) => (m.id === updated.id ? updated : m)),
    );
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
    };
    setModules((prev) => [...prev, newMod]);
    setActiveModuleId(newMod.id);
    setSelectedPanelId(null);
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
    };
    setModules((prev) => [...prev, newMod]);
    setActiveModuleId(newMod.id);
    setSelectedPanelId(null);
    setActiveTab('modeling');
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
    };
    setModules((prev) => [...prev, clone]);
    setActiveModuleId(clone.id);
  };

  const handleDeleteModule = (id: string) => {
    const remaining = modules.filter((m) => m.id !== id);
    setModules(remaining);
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
    setRoom(tpl.room);
    setModules(tpl.modules);
    setActiveModuleId(tpl.modules[0].id);
    moduleCounterRef.current = tpl.modules.length + 1;
    setSelectedPanelId(null);
    setOpenDoors(false);
    setExplodeAmount(0);
    setMoveMode(false);
    setCameraView('iso');
    setPresetTick((t) => t + 1);
  };

  const handleTabChange = (tab: ActiveTab) => {
    setActiveTab(tab);
    if (tab === 'joinery') {
      setShowJoinery3D(true);
    }
  };

  // Group vs Panel click handling in 3D Viewport
  const handleClick3DPanel = (panelId: string, moduleId: string) => {
    setActiveModuleId(moduleId);
    if (selectionMode === 'panel') {
      setSelectedPanelId(panelId);
    } else {
      setSelectedPanelId(null);
    }
  };

  const handleDoubleClick3DPanel = (panelId: string, moduleId: string) => {
    setActiveModuleId(moduleId);
    const clicked = panels.find((p) => p.id === panelId);
    if (selectionMode === 'group') {
      setSelectionMode('panel');
      setSelectedPanelId(panelId);
      setMoveMode(false);
    } else {
      openDeepEditor('contour', 'split', clicked?.localId ?? null);
    }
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

  // Render Order Declaration Start Screen before entering the Design Workspace
  if (appScreen === 'order_start') {
    return (
      <>
        <OrderStartScreen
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
    );
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#F6F7F9] text-slate-900">
      {/* Top Bar — Clean, Minimal 3-Zone Header */}
      <header className="flex h-13 shrink-0 items-center justify-between gap-6 border-b border-slate-200 bg-white px-4">
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          <button
            type="button"
            onClick={handleReturnToStartScreen}
            title="Về lại màn hình khai báo đơn hàng"
            className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0 transition-colors"
          >
            <Home className="h-3.5 w-3.5 text-slate-600" />
            <span>Về màn hình</span>
          </button>
          <span className="h-4 w-px bg-slate-200" />
          <span className="text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap">
            WoodCAM Studio
          </span>
          <span className="hidden h-4 w-px bg-slate-200 lg:block" />
          <span
            title={`${project.orderCode} · ${project.projectName}`}
            className="hidden truncate text-xs text-slate-500 lg:inline max-w-[210px]"
          >
            <span className="font-mono font-semibold text-slate-700">
              {project.orderCode}
            </span>
            {project.projectName ? ` · ${project.projectName}` : ''}
          </span>
        </div>

        <nav
          aria-label="Quy trình thiết kế và sản xuất"
          className="flex h-full items-center gap-6"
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
                className={`relative flex h-full items-center text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'text-blue-700'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
                {active && (
                  <span className="absolute right-0 bottom-0 left-0 h-0.5 bg-blue-600" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          {/* Undo / Redo History Controls */}
          <div className="flex items-center rounded-md border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              disabled={!canUndo}
              onClick={handleUndo}
              title={
                canUndo
                  ? `Hoàn tác (Ctrl+Z · ${undoPast.length + (hasPendingHistory ? 1 : 0)} bước)`
                  : 'Chưa có thao tác để hoàn tác (Ctrl+Z)'
              }
              className="flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Undo</span>
            </button>
            <span className="h-4 w-px bg-slate-200" />
            <button
              type="button"
              disabled={!canRedo}
              onClick={handleRedo}
              title={
                canRedo
                  ? `Làm lại (Ctrl+Y · ${undoFuture.length} bước)`
                  : 'Chưa có thao tác để làm lại (Ctrl+Y)'
              }
              className="flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent"
            >
              <Redo2 className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Redo</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsProjectModalOpen(true)}
            className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 hover:bg-slate-50"
          >
            <Briefcase className="h-3.5 w-3.5 text-blue-600" />
            <span>Khai báo vật tư</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (activeSheet) handleDownloadCurrentNC();
              else setActiveTab('nesting');
            }}
            className="flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0 hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Xuất G-code</span>
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left Inspector */}
        <aside className="w-[340px] xl:w-[372px] shrink-0 overflow-y-auto overflow-x-hidden border-r border-slate-200 bg-white">
          {activeTab === 'modeling' && (
            <ModelingTab
              room={room}
              onChangeRoom={setRoom}
              modules={modules}
              activeModule={activeModule}
              onSelectModule={(id) => {
                setActiveModuleId(id);
                setSelectedPanelId(null);
              }}
              onOpenModuleLibrary={() => setIsLibraryModalOpen(true)}
              onOpenCustomBlockBuilder={() => setIsCustomBlockOpen(true)}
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
              onSelectPanel={(pid) => handleSelectPanelFromTable(pid)}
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
              onOpenDeepEditor={() => openDeepEditor('structure', '3d', null)}
              onOpenPanelContourEditor={(panelLocalId) =>
                openDeepEditor('contour', 'split', panelLocalId)
              }
              onOpenProjectCatalog={() => setIsProjectModalOpen(true)}
              showEdgeBanding3D={showEdgeBanding3D}
              onToggleEdgeBanding3D={setShowEdgeBanding3D}
            />
          )}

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
              onSelectPanel={handleSelectPanelFromTable}
            />
          )}

          {activeTab === 'nesting' && (
            <NestingSidebar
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

        {/* Right Primary Canvas */}
        <main className="flex flex-1 min-w-0 flex-col overflow-hidden">
          {activeTab === 'nesting' ? (
            <NestingViewport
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
              {/* 3D Viewport + Non-Occluding Docked Align Panel (Flex Row) */}
              <div className="flex flex-1 min-h-[300px] overflow-hidden">
                <div className="relative flex-1 min-w-0 overflow-hidden">
                  <CabinetScene3D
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
                    hiddenPanelIds={hiddenPanelIdSet}
                    navTool={navTool}
                    errorPanelIds={errorPanelIds}
                    cameraView={cameraView}
                    presetTick={presetTick}
                    onClickPanel={handleClick3DPanel}
                    onDoubleClickPanel={handleDoubleClick3DPanel}
                    onClearSelection={() => setSelectedPanelId(null)}
                    onMoveModule={handleMoveModule3D}
                  />

                  {/* Empty Environment Quick-Start Strip when order begins with 0 modules */}
                  {modules.length === 0 && activeTab === 'modeling' && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-18 z-10 flex justify-center px-4">
                      <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 shadow-sm">
                        <span className="text-xs font-medium text-slate-700">
                          Môi trường trống · Thêm tủ đầu tiên cho đơn{' '}
                          <span className="font-mono font-semibold text-slate-900">
                            {project.orderCode}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsLibraryModalOpen(true)}
                          className="flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
                        >
                          <LayoutGrid className="h-3.5 w-3.5" />
                          <span>Thư viện module</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsCustomBlockOpen(true)}
                          className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-blue-600" />
                          <span>Dựng khối / Khung trống</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Clean Floating Icon Toolbars (Visibility, Hide/Unhide, SketchUp Nav, Camera, Section Cut, OSNAP, Deep Edit) */}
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

                {/* Docked Non-Occluding Align Panel (Right Rail beside 3D Viewport) */}
                {alignPanelOpen && activeTab === 'modeling' && activeModule && (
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
                )}
              </div>

              {/* Bottom Collapsible Cut List (All Modules) */}
              <div className="shrink-0 border-t border-slate-200 bg-white">
                <div className="flex items-center justify-between px-4 py-2">
                  <button
                    type="button"
                    onClick={() => setShowCutListDrawer((v) => !v)}
                    className="flex items-center gap-2 text-xs font-semibold text-slate-900 hover:text-blue-700"
                  >
                    <Table2 className="h-3.5 w-3.5 text-slate-500" />
                    <span>
                      Bảng thống kê tấm cắt ({panels.length} chi tiết ·{' '}
                      {machiningOps.length} điểm CNC)
                    </span>
                    {showCutListDrawer ? (
                      <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                    ) : (
                      <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadCutListCSV}
                    className="flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3 w-3" />
                    <span>Xuất Cut List CSV</span>
                  </button>
                </div>

                {showCutListDrawer && (
                  <div className="max-h-[210px] overflow-y-auto border-t border-slate-100">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] text-slate-600">
                        <tr className="border-b border-slate-200">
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
                          <th className="px-3 py-2 text-right font-semibold text-blue-800">
                            Phôi cắt
                          </th>
                          <th className="px-3 py-2 text-right font-medium">
                            Dày
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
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
                                  ? 'bg-slate-50/70 text-slate-400 opacity-65'
                                  : isSelected
                                    ? 'bg-blue-50/90'
                                    : hasErr
                                      ? 'bg-red-50/40 hover:bg-red-50/70'
                                      : 'hover:bg-slate-50'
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
                                  title={isHidden ? 'Hiện lại tấm này' : 'Ẩn tấm này trên 3D'}
                                  className={`rounded p-1 transition-colors ${
                                    isHidden
                                      ? 'text-amber-600 hover:bg-amber-50'
                                      : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                                  }`}
                                >
                                  {isHidden ? (
                                    <EyeOff className="h-3.5 w-3.5" />
                                  ) : (
                                    <Eye className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </td>
                              <td className="px-3 py-1.5 font-mono font-semibold text-slate-900">
                                {p.code}
                              </td>
                              <td className="px-3 py-1.5 font-medium text-slate-800">
                                {p.name}
                              </td>
                              <td className="px-3 py-1.5 text-slate-600">
                                <span className="inline-flex items-center gap-1.5">
                                  <span
                                    className="h-2.5 w-2.5 shrink-0 rounded-xs border border-slate-300"
                                    style={{backgroundColor: p.colorHex}}
                                  />
                                  <span>{p.materialLabel}</span>
                                </span>
                              </td>
                              <td className="px-3 py-1.5 text-right font-mono text-slate-600 tabular-nums">
                                {p.finishedLength}×{p.finishedWidth}
                              </td>
                              <td className="px-3 py-1.5 font-mono text-[11px] text-slate-600">
                                {formatBanding(p.edgeBanding)}
                                {p.hasManualEdge ? ' *' : ''}
                              </td>
                              <td className="px-3 py-1.5 text-right font-mono font-semibold text-blue-700 tabular-nums">
                                {p.cutLength}×{p.cutWidth}
                              </td>
                              <td className="px-3 py-1.5 text-right font-mono text-slate-700 tabular-nums">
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
      />

      {/* Custom Parametric Block Builder Modal */}
      <CustomBlockModal
        isOpen={isCustomBlockOpen}
        onClose={() => setIsCustomBlockOpen(false)}
        room={room}
        projectMaterials={project.materials}
        joineryRules={joineryRules}
        activeModuleCode={activeModule?.code ?? null}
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
          onUpdateModule={handleUpdateActiveModule}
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
    </div>
  );
}
