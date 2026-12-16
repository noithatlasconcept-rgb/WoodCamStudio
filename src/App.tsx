import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Briefcase,
  ChevronDown,
  ChevronUp,
  Download,
  Table2,
} from 'lucide-react';
import {
  CABINET_PRESETS,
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
import {CamConfigModal, CamConfigTabId} from './components/CamConfigModal';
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
import {ProjectDeclarationModal} from './components/ProjectDeclarationModal';
import {ViewportToolbars} from './components/ViewportToolbars';
import {CabinetScene3D} from './three/CabinetScene3D';
import {
  ActiveTab,
  AuditIssue,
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
  SectionCutState,
  SelectionMode,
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

export default function App() {
  const initialSystem = useMemo(() => createInitialKitchenSystem(), []);

  const [activeTab, setActiveTab] = useState<ActiveTab>('modeling');
  const [project, setProject] = useState<ProjectDeclaration>(
    DEFAULT_PROJECT_DECLARATION,
  );
  const [room, setRoom] = useState<RoomConfig>(initialSystem.room);
  const [modules, setModules] = useState<CabinetModule[]>(initialSystem.modules);
  const [activeModuleId, setActiveModuleId] = useState<string>(
    initialSystem.modules[0].id,
  );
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
  const [showCutListDrawer, setShowCutListDrawer] = useState(false);

  // Modals
  const [isLibraryModalOpen, setIsLibraryModalOpen] = useState(false);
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

  const anyOverlayOpen =
    isDeepEditorOpen ||
    isLibraryModalOpen ||
    isProjectModalOpen ||
    isCamModalOpen;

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
  const moduleCounterRef = useRef(initialSystem.modules.length + 1);

  const activeModule = useMemo(
    () => modules.find((m) => m.id === activeModuleId) ?? modules[0],
    [modules, activeModuleId],
  );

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
    () => panels.filter((p) => p.moduleId === activeModule.id),
    [panels, activeModule.id],
  );

  const selectedPanel = useMemo(
    () => panels.find((p) => p.id === selectedPanelId) ?? null,
    [panels, selectedPanelId],
  );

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

  const handleReplaceActiveModule = (presetId: CabinetPresetId) => {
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
    if (modules.length <= 1) return;
    const remaining = modules.filter((m) => m.id !== id);
    setModules(remaining);
    if (activeModuleId === id) {
      setActiveModuleId(remaining[0].id);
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
          return {...m, offsetX: x, offsetZ: 0};
        }
        const x = floorCursor;
        floorCursor += spanX;
        return {...m, offsetX: x, offsetZ: 0};
      }),
    );
  };

  const handleAlignCenterWithBase = () => {
    const baseRef = modules.find(
      (m) => m.id !== activeModule.id && m.elevationY < 500,
    );
    if (!baseRef) return;
    const baseCenter = baseRef.offsetX + baseRef.config.width / 2;
    const nextX = Math.max(
      0,
      Math.round(baseCenter - activeModule.config.width / 2),
    );
    handleUpdateActiveModule({...activeModule, offsetX: nextX});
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

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#F6F7F9] text-slate-900">
      {/* Top Bar — Clean, Minimal 3-Zone Header */}
      <header className="flex h-13 shrink-0 items-center justify-between gap-6 border-b border-slate-200 bg-white px-5">
        <div className="flex items-center gap-3 min-w-0 shrink-0">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            WoodCAM Studio
          </span>
          <span className="hidden h-4 w-px bg-slate-200 md:block" />
          <span className="hidden truncate text-xs text-slate-500 md:inline max-w-[200px]">
            {project.projectName}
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
              onDuplicateModule={handleDuplicateModule}
              onDeleteModule={handleDeleteModule}
              onUpdateActiveModule={handleUpdateActiveModule}
              onAutoPackLine={handleAutoPackLine}
              onAlignCenterWithBase={handleAlignCenterWithBase}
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
              {/* 3D Viewport */}
              <div className="relative flex-1 min-h-[300px] overflow-hidden">
                <CabinetScene3D
                  room={room}
                  modules={modules}
                  activeModuleId={activeModule.id}
                  panels={panels}
                  accessories={accessories}
                  ops={machiningOps}
                  partVisibility={partVisibility}
                  sectionCut={sectionCut}
                  selectionMode={selectionMode}
                  moveMode={moveMode}
                  openDoors={openDoors}
                  explodeAmount={explodeAmount}
                  xrayMode={xrayMode}
                  showJoinery={showJoinery3D}
                  showEdgeBanding3D={showEdgeBanding3D}
                  showDimensions3D={showDimensions3D}
                  hideHtmlOverlays={anyOverlayOpen}
                  joineryVisibility={joineryVisibility}
                  selectedPanelId={selectedPanelId}
                  errorPanelIds={errorPanelIds}
                  cameraView={cameraView}
                  presetTick={presetTick}
                  onClickPanel={handleClick3DPanel}
                  onDoubleClickPanel={handleDoubleClick3DPanel}
                  onClearSelection={() => setSelectedPanelId(null)}
                  onMoveModule={handleMoveModule3D}
                />

                {/* Clean Floating Icon Toolbars (Visibility, Camera, Section Cut, Group/Move/Deep Edit) */}
                <ViewportToolbars
                  activeModule={activeModule}
                  room={room}
                  partVisibility={partVisibility}
                  onChangePartVisibility={setPartVisibility}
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
                  openDoors={openDoors}
                  onToggleOpenDoors={() => setOpenDoors((v) => !v)}
                  explodeAmount={explodeAmount}
                  onChangeExplodeAmount={setExplodeAmount}
                />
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
                          <th className="px-4 py-2 font-medium">Mã tem</th>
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
                                isSelected
                                  ? 'bg-blue-50/90'
                                  : hasErr
                                    ? 'bg-red-50/40 hover:bg-red-50/70'
                                    : 'hover:bg-slate-50'
                              }`}
                            >
                              <td className="px-4 py-1.5 font-mono font-semibold text-slate-900">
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
        activeModuleCode={activeModule.code}
        onInsertModule={handleAddModule}
        onReplaceActiveModule={handleReplaceActiveModule}
        onLoadSystemTemplate={handleLoadSystemTemplate}
      />

      {/* Dedicated Isolated Split-Screen Module Studio & 2D Panel Contour CAD */}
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
      />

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
    </div>
  );
}
