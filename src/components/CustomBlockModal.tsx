import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  Box,
  Check,
  Columns3,
  DoorOpen,
  Eye,
  Layers,
  Plus,
  Ruler,
  SlidersHorizontal,
  Sparkles,
  SplitSquareHorizontal,
  Wrench,
  X,
} from 'lucide-react';
import {
  CarcassJointControls,
  CustomPanelsEditor,
} from './CabinetJointControls';
import {CompartmentAttachmentsEditor} from './CompartmentAttachmentsEditor';
import {NumericInput} from './NumericInput';
import {
  createDefaultColumn,
  DOOR_STYLE_META,
  DOOR_SWING_META,
  HANDLE_STYLE_META,
} from '../config/presets';
import {generateSystemJoineryOps} from '../engine/joinery';
import {
  BACK_PRESET_EDGES,
  computeSystemAccessories,
  DEFAULT_BASE_FRAME,
  generateSystemPanels,
  mapDoorOverlayToDrawerMount,
} from '../engine/parametric';
import {
  analyzeModuleOversize,
  STANDARD_SHEET_LENGTH_MM,
  STANDARD_SHEET_WIDTH_MM,
} from '../engine/sheetSplit';
import {CabinetScene3D} from '../three/CabinetScene3D';
import {
  BackEdgeConfig,
  BackMountPreset,
  BaseFrameConfig,
  BaseSupportStyle,
  Bevel45EdgeMode,
  CabinetColumnConfig,
  CabinetConfig,
  CabinetModule,
  CameraViewId,
  CompartmentSpaceAttachment,
  CustomFunctionalPanel,
  CustomShellOptions,
  DoorFaceStyle,
  DoorOverlayType,
  DoorStopperConfig,
  DoorSwingType,
  HandleStyle,
  HorizontalJointType,
  JoineryRules,
  PanelNotchConfig,
  PartVisibility,
  ProjectMaterial,
  RoomConfig,
  ScribeFillersConfig,
  SideToFloorMode,
} from '../types/cabinet';

interface CustomBlockModalProps {
  isOpen: boolean;
  onClose: () => void;
  room: RoomConfig;
  projectMaterials: ProjectMaterial[];
  joineryRules: JoineryRules;
  activeModuleCode: string | null;
  theme?: 'dark' | 'light';
  onInsertCustomModule: (payload: {
    label: string;
    elevationY: number;
    config: CabinetConfig;
    placement: 'next_to_active' | 'room_center';
  }) => void;
}

type BuilderTabId = 'shell' | 'panels' | 'compartments';

interface CustomTemplate {
  id: string;
  name: string;
  desc: string;
  label: string;
  elevationY: number;
  width: number;
  height: number;
  depth: number;
  plinthHeight: number;
  baseStyle: BaseSupportStyle;
  topStyle: 'full' | 'stretchers';
  topJoint: HorizontalJointType;
  bottomJoint: HorizontalJointType;
  backMountPreset: BackMountPreset;
  shell: CustomShellOptions;
  bayCount: number;
  shelfCount: number;
  drawerCount: number;
  doorMode: DoorSwingType;
  doorStyle: DoorFaceStyle;
  handleStyle: HandleStyle;
  hasCountertop: boolean;
  hasHangingRod: boolean;
  defaultTab?: BuilderTabId;
}

const CUSTOM_BLOCK_TEMPLATES: CustomTemplate[] = [
  {
    id: 'empty_frame',
    name: 'Khung trống (Tự lắp từng tấm)',
    desc: 'Khung 0 tấm — bật vỏ & chèn từng tấm chức năng',
    label: 'Khối dựng từ khung trống',
    elevationY: 0,
    width: 900,
    height: 1600,
    depth: 450,
    plinthHeight: 0,
    baseStyle: 'none',
    topStyle: 'full',
    topJoint: 'overlay',
    bottomJoint: 'inset',
    backMountPreset: 'rabbet',
    shell: {
      left: false,
      right: false,
      top: false,
      bottom: false,
      back: false,
      plinth: false,
    },
    bayCount: 1,
    shelfCount: 0,
    drawerCount: 0,
    doorMode: 'none',
    doorStyle: 'flat',
    handleStyle: 'push_open',
    hasCountertop: false,
    hasHangingRod: false,
    defaultTab: 'panels',
  },
  {
    id: 'rabbet_overlay_box',
    name: 'Tủ nóc phủ · Hậu chành hèm',
    desc: 'Nóc trùm 2 hồi, hậu chành hèm CNC sát mặt sau',
    label: 'Tủ nóc phủ chành hèm',
    elevationY: 0,
    width: 800,
    height: 900,
    depth: 500,
    plinthHeight: 80,
    baseStyle: 'plinth',
    topStyle: 'full',
    topJoint: 'overlay',
    bottomJoint: 'inset',
    backMountPreset: 'rabbet',
    shell: {
      left: true,
      right: true,
      top: true,
      bottom: true,
      back: true,
      plinth: true,
    },
    bayCount: 1,
    shelfCount: 1,
    drawerCount: 0,
    doorMode: 'double',
    doorStyle: 'flat',
    handleStyle: 'bar',
    hasCountertop: false,
    hasHangingRod: false,
  },
  {
    id: 'open_shelf',
    name: 'Kệ sách / Kệ trang trí mở',
    desc: '2 khoang, không cánh, không hậu',
    label: 'Kệ trang trí mở',
    elevationY: 0,
    width: 1000,
    height: 1800,
    depth: 350,
    plinthHeight: 80,
    baseStyle: 'plinth',
    topStyle: 'full',
    topJoint: 'overlay',
    bottomJoint: 'overlay',
    backMountPreset: 'groove',
    shell: {
      left: true,
      right: true,
      top: true,
      bottom: true,
      back: false,
      plinth: true,
    },
    bayCount: 2,
    shelfCount: 4,
    drawerCount: 0,
    doorMode: 'none',
    doorStyle: 'flat',
    handleStyle: 'push_open',
    hasCountertop: false,
    hasHangingRod: false,
  },
  {
    id: 'wall_niche',
    name: 'Hộc treo tường hậu phủ trái',
    desc: 'Treo 1400mm, hậu phủ trái & chành hèm phải',
    label: 'Hộc treo tường',
    elevationY: 1400,
    width: 900,
    height: 450,
    depth: 320,
    plinthHeight: 0,
    baseStyle: 'none',
    topStyle: 'full',
    topJoint: 'inset',
    bottomJoint: 'inset',
    backMountPreset: 'overlay_left',
    shell: {
      left: true,
      right: true,
      top: true,
      bottom: true,
      back: true,
      plinth: false,
    },
    bayCount: 2,
    shelfCount: 0,
    drawerCount: 0,
    doorMode: 'none',
    doorStyle: 'flat',
    handleStyle: 'push_open',
    hasCountertop: false,
    hasHangingRod: false,
  },
  {
    id: 'island_u_frame',
    name: 'Khung chữ U / Bàn đảo',
    desc: '2 hồi + nóc phủ + mặt đá, trống đáy',
    label: 'Khung bàn đảo chữ U',
    elevationY: 0,
    width: 1400,
    height: 820,
    depth: 650,
    plinthHeight: 0,
    baseStyle: 'none',
    topStyle: 'full',
    topJoint: 'overlay',
    bottomJoint: 'inset',
    backMountPreset: 'groove',
    shell: {
      left: true,
      right: true,
      top: true,
      bottom: false,
      back: false,
      plinth: false,
    },
    bayCount: 1,
    shelfCount: 0,
    drawerCount: 0,
    doorMode: 'none',
    doorStyle: 'flat',
    handleStyle: 'push_open',
    hasCountertop: true,
    hasHangingRod: false,
  },
  {
    id: 'multi_cabinet',
    name: 'Hệ tủ đa năng 3 khoang',
    desc: 'Kết hợp đợt, ngăn kéo & cánh kính',
    label: 'Tủ đa năng 3 khoang',
    elevationY: 0,
    width: 1600,
    height: 2000,
    depth: 500,
    plinthHeight: 100,
    baseStyle: 'plinth',
    topStyle: 'full',
    topJoint: 'inset',
    bottomJoint: 'inset',
    backMountPreset: 'groove',
    shell: {
      left: true,
      right: true,
      top: true,
      bottom: true,
      back: true,
      plinth: true,
    },
    bayCount: 3,
    shelfCount: 3,
    drawerCount: 2,
    doorMode: 'left',
    doorStyle: 'glass_alu',
    handleStyle: 'bar',
    hasCountertop: false,
    hasHangingRod: false,
  },
];

const SHELL_ITEMS: {
  key: keyof CustomShellOptions;
  label: string;
  hint: string;
}[] = [
  {key: 'left', label: 'Hồi trái', hint: 'Vách đứng trái'},
  {key: 'right', label: 'Hồi phải', hint: 'Vách đứng phải'},
  {key: 'top', label: 'Nóc tủ', hint: 'Nóc lọt / phủ'},
  {key: 'bottom', label: 'Đáy tủ', hint: 'Đáy lọt / phủ'},
  {key: 'back', label: 'Hậu tủ', hint: 'Rãnh / hèm / phủ'},
  {key: 'plinth', label: 'Len chân', hint: 'Chân đế nâng sàn'},
];

const PREVIEW_ROOM: RoomConfig = {
  layout: 'open',
  width: 3000,
  depth: 2200,
  ceilingHeight: 2800,
  wallThickness: 120,
  wallDisplay: 'hidden',
};

const PREVIEW_PART_VIS: PartVisibility = {
  doors: true,
  carcass: true,
  internals: true,
  back: true,
  walls: false,
};

const PREVIEW_SECTION_CUT = {
  enabled: false,
  axis: 'x' as const,
  positionMm: 0,
  inverted: false,
};

const PREVIEW_JOINERY_VIS = {
  cam: true,
  dowel: true,
  hinge: true,
  groove: true,
  slide: true,
  other: true,
};

export const CustomBlockModal: React.FC<CustomBlockModalProps> = ({
  isOpen,
  onClose,
  projectMaterials,
  joineryRules,
  activeModuleCode,
  theme = 'dark',
  onInsertCustomModule,
}) => {
  const defaultMatId = projectMaterials[0]?.id ?? 'mdf_oak_17';
  const defaultFrontId = projectMaterials[1]?.id ?? 'same';
  const defaultBackId =
    projectMaterials.find((m) => m.thickness <= 12)?.id ?? 'back_mdf_9';

  const [builderTab, setBuilderTab] = useState<BuilderTabId>('shell');
  const [selectedTemplateId, setSelectedTemplateId] =
    useState<string>('empty_frame');
  const [label, setLabel] = useState('Khối dựng từ khung trống');
  const [width, setWidth] = useState(900);
  const [height, setHeight] = useState(1600);
  const [depth, setDepth] = useState(450);
  const [elevationY, setElevationY] = useState(0);
  const [plinthHeight, setPlinthHeight] = useState(0);
  const [baseStyle, setBaseStyle] = useState<BaseSupportStyle>('none');
  const [topStyle, setTopStyle] = useState<'full' | 'stretchers'>('full');
  const [topJoint, setTopJoint] = useState<HorizontalJointType>('overlay');
  const [bottomJoint, setBottomJoint] = useState<HorizontalJointType>('inset');
  const [sideToFloor, setSideToFloor] = useState<SideToFloorMode>('none');
  const [plinthBarCount, setPlinthBarCount] = useState(2);
  const [plinthCrossBraces, setPlinthCrossBraces] = useState(0);
  const [plinthRecess, setPlinthRecess] = useState(40);
  const [scribeFillers, setScribeFillers] = useState<ScribeFillersConfig>({
    leftEnabled: false,
    leftWidth: 50,
    rightEnabled: false,
    rightWidth: 50,
    topEnabled: false,
    topHeight: 80,
    frontSetback: 0,
    matchFrontMaterial: true,
    edgeCoverMode: 'full_overlay',
  });
  const [baseFrame, setBaseFrame] = useState<BaseFrameConfig>({
    ...DEFAULT_BASE_FRAME,
  });
  const [doorStopper, setDoorStopper] = useState<DoorStopperConfig>({
    enabled: false,
    placement: 'top_bottom',
    widthMm: 40,
    setbackMm: 19,
  });
  const [panelNotchConfig, setPanelNotchConfig] = useState<PanelNotchConfig>({
    enabled: true,
    cornerRelief: 'dogbone',
    toolDiameterMm: 6,
    clearanceMm: 0.4,
  });
  const [backMountPreset, setBackMountPreset] =
    useState<BackMountPreset>('rabbet');
  const [backEdges, setBackEdges] = useState<BackEdgeConfig>({
    ...BACK_PRESET_EDGES.rabbet,
  });
  const [backInset, setBackInset] = useState(16);
  const [grooveDepth, setGrooveDepth] = useState(8);
  const [rabbetDepth, setRabbetDepth] = useState(10);
  const [boardThickness, setBoardThickness] = useState(17);
  const [backThickness, setBackThickness] = useState(9);
  const [shell, setShell] = useState<CustomShellOptions>({
    left: false,
    right: false,
    top: false,
    bottom: false,
    back: false,
    plinth: false,
  });
  const [customPanels, setCustomPanels] = useState<CustomFunctionalPanel[]>([]);
  const [spaceAttachments, setSpaceAttachments] = useState<
    CompartmentSpaceAttachment[]
  >([]);
  const [bayCount, setBayCount] = useState(1);
  const [shelfCount, setShelfCount] = useState(0);
  const [drawerCount, setDrawerCount] = useState(0);
  const [doorMode, setDoorMode] = useState<DoorSwingType>('none');
  const [doorOverlay, setDoorOverlay] =
    useState<DoorOverlayType>('full_overlay');
  const [doorStyle, setDoorStyle] = useState<DoorFaceStyle>('flat');
  const [bevel45GapMm, setBevel45GapMm] = useState<number>(22);
  const [bevel45Edge, setBevel45Edge] = useState<Bevel45EdgeMode>('auto');
  const [bevel45ShadowBacking, setBevel45ShadowBacking] = useState<boolean>(false);
  const [handleStyle, setHandleStyle] = useState<HandleStyle>('bar');
  const [hasCountertop, setHasCountertop] = useState(false);
  const [hasHangingRod, setHasHangingRod] = useState(false);
  const [material, setMaterial] = useState(defaultMatId);
  const [frontFinish, setFrontFinish] = useState<string>(defaultFrontId);
  const [placement, setPlacement] = useState<'next_to_active' | 'room_center'>(
    'next_to_active',
  );

  // Live 3D preview controls
  const [cameraView, setCameraView] = useState<CameraViewId>('iso');
  const [presetTick, setPresetTick] = useState(0);
  const [openDoors, setOpenDoors] = useState(false);
  const [explodeAmount, setExplodeAmount] = useState(0);
  const [xrayMode, setXrayMode] = useState(false);
  const [showDimensions, setShowDimensions] = useState(true);
  const [showJoinery, setShowJoinery] = useState(false);
  const [selectedPreviewLocalId, setSelectedPreviewLocalId] = useState<
    string | null
  >(null);

  const applyTemplate = (tpl: CustomTemplate) => {
    setSelectedTemplateId(tpl.id);
    setLabel(tpl.label);
    setWidth(tpl.width);
    setHeight(tpl.height);
    setDepth(tpl.depth);
    setElevationY(tpl.elevationY);
    setPlinthHeight(tpl.plinthHeight);
    setBaseStyle(tpl.baseStyle);
    setTopStyle(tpl.topStyle);
    setTopJoint(tpl.topJoint);
    setBottomJoint(tpl.bottomJoint);
    setSideToFloor('none');
    setPlinthBarCount(2);
    setPlinthCrossBraces(0);
    setPlinthRecess(40);
    setScribeFillers({
      leftEnabled: false,
      leftWidth: 50,
      rightEnabled: false,
      rightWidth: 50,
      topEnabled: false,
      topHeight: 80,
      frontSetback: 0,
      matchFrontMaterial: true,
      edgeCoverMode: 'full_overlay',
    });
    setBaseFrame({...DEFAULT_BASE_FRAME});
    setDoorStopper({
      enabled: false,
      placement: 'top_bottom',
      widthMm: 40,
      setbackMm: 19,
    });
    setPanelNotchConfig({
      enabled: true,
      cornerRelief: 'dogbone',
      toolDiameterMm: 6,
      clearanceMm: 0.4,
    });
    setBackMountPreset(tpl.backMountPreset);
    if (tpl.backMountPreset !== 'custom') {
      setBackEdges({...BACK_PRESET_EDGES[tpl.backMountPreset]});
    }
    setShell({...tpl.shell});
    setCustomPanels([]);
    setSpaceAttachments([]);
    setBayCount(tpl.bayCount);
    setShelfCount(tpl.shelfCount);
    setDrawerCount(tpl.drawerCount);
    setDoorMode(tpl.doorMode);
    setDoorOverlay('full_overlay');
    setDoorStyle(tpl.doorStyle);
    setHandleStyle(tpl.handleStyle);
    setHasCountertop(tpl.hasCountertop);
    setHasHangingRod(tpl.hasHangingRod);
    if (tpl.defaultTab) setBuilderTab(tpl.defaultTab);
    setPresetTick((t) => t + 1);
  };

  const toggleShellPanel = (key: keyof CustomShellOptions) => {
    setShell((prev) => {
      const next = {...prev, [key]: !prev[key]};
      if (key === 'plinth') {
        if (!next.plinth) {
          setPlinthHeight(0);
          setBaseStyle('none');
        } else {
          setPlinthHeight((h) => (h <= 0 ? 100 : h));
          setBaseStyle('plinth');
        }
      }
      return next;
    });
  };

  const handleSetEmptyFrame = () => {
    setShell({
      left: false,
      right: false,
      top: false,
      bottom: false,
      back: false,
      plinth: false,
    });
    setPlinthHeight(0);
    setBaseStyle('none');
    setBayCount(1);
    setShelfCount(0);
    setDrawerCount(0);
    setDoorMode('none');
    setSpaceAttachments([]);
    setHasCountertop(false);
    setHasHangingRod(false);
  };

  const handleEnableFullShell = () => {
    setShell({
      left: true,
      right: true,
      top: true,
      bottom: true,
      back: true,
      plinth: plinthHeight > 0,
    });
  };

  const builtConfig = useMemo<CabinetConfig>(() => {
    const safeBayCount = Math.max(1, Math.min(4, bayCount));
    const cols: CabinetColumnConfig[] = Array.from(
      {length: safeBayCount},
      (_, idx) =>
        createDefaultColumn(idx, {
          label: `Khoang ${idx + 1}`,
          shelfCount,
          drawerCount: idx === 0 || safeBayCount === 1 ? drawerCount : 0,
          doorMode,
          hasHangingRod: hasHangingRod && idx === 0,
        }),
    );

    const effectiveBaseStyle: BaseSupportStyle = !shell.plinth
      ? 'none'
      : baseStyle === 'none'
        ? 'plinth'
        : baseStyle;

    return {
      preset: 'base_kitchen',
      name: label.trim() || 'Khối tùy chỉnh',
      width: Math.max(250, width),
      height: Math.max(250, height),
      depth: Math.max(220, depth),
      plinthHeight: shell.plinth ? Math.max(0, plinthHeight) : 0,
      boardThickness,
      backThickness,
      edgeBandingThickness: 1.0,
      autoEdgeRule: 'exposed_only',
      topStyle,
      topJoint,
      bottomJoint,
      sideToFloor,
      plinthBarCount,
      plinthCrossBraces,
      plinthRecess,
      baseFrame,
      scribeFillers,
      doorStopper,
      panelNotchConfig,
      doorGap: 3,
      backInset,
      grooveDepth,
      rabbetDepth,
      backMountPreset,
      backEdges,
      shelfSetback: 20,
      shelfCount,
      drawerCount,
      doorOverlay,
      doorSwing: doorMode,
      slideType: 'undermount',
      material,
      frontFinish,
      backMaterial: defaultBackId,
      hasGrain: true,
      showCenterline: false,
      snapAdjacent: 'none',
      doorStyle,
      bevel45GapMm,
      bevel45Edge,
      bevel45AngleDeg: 45,
      bevel45ShadowBacking,
      handleStyle,
      baseStyle: effectiveBaseStyle,
      hasCountertop,
      countertopThickness: 20,
      hasBacksplash: false,
      columns: cols,
      customShell: {...shell},
      customPanels,
      spaceAttachments,
    };
  }, [
    bayCount,
    shelfCount,
    drawerCount,
    doorMode,
    doorOverlay,
    hasHangingRod,
    shell,
    baseStyle,
    label,
    width,
    height,
    depth,
    plinthHeight,
    boardThickness,
    backThickness,
    topStyle,
    topJoint,
    bottomJoint,
    sideToFloor,
    plinthBarCount,
    plinthCrossBraces,
    plinthRecess,
    baseFrame,
    scribeFillers,
    doorStopper,
    panelNotchConfig,
    backInset,
    grooveDepth,
    rabbetDepth,
    backMountPreset,
    backEdges,
    material,
    frontFinish,
    defaultBackId,
    doorStyle,
    bevel45GapMm,
    bevel45Edge,
    bevel45ShadowBacking,
    handleStyle,
    hasCountertop,
    customPanels,
    spaceAttachments,
  ]);

  const handlePatchJointConfig = (patch: Partial<CabinetConfig>) => {
    if (patch.topJoint !== undefined) setTopJoint(patch.topJoint);
    if (patch.bottomJoint !== undefined) setBottomJoint(patch.bottomJoint);
    if (patch.sideToFloor !== undefined) setSideToFloor(patch.sideToFloor);
    if (patch.plinthHeight !== undefined) setPlinthHeight(patch.plinthHeight);
    if (patch.baseStyle !== undefined) setBaseStyle(patch.baseStyle);
    if (patch.plinthBarCount !== undefined)
      setPlinthBarCount(patch.plinthBarCount);
    if (patch.plinthCrossBraces !== undefined)
      setPlinthCrossBraces(patch.plinthCrossBraces);
    if (patch.plinthRecess !== undefined) setPlinthRecess(patch.plinthRecess);
    if (patch.baseFrame !== undefined) setBaseFrame(patch.baseFrame);
    if (patch.scribeFillers !== undefined)
      setScribeFillers(patch.scribeFillers);
    if (patch.doorStopper !== undefined) setDoorStopper(patch.doorStopper);
    if (patch.panelNotchConfig !== undefined)
      setPanelNotchConfig(patch.panelNotchConfig);
    if (patch.backMountPreset !== undefined)
      setBackMountPreset(patch.backMountPreset);
    if (patch.backEdges !== undefined) setBackEdges(patch.backEdges);
    if (patch.backInset !== undefined) setBackInset(patch.backInset);
    if (patch.grooveDepth !== undefined) setGrooveDepth(patch.grooveDepth);
    if (patch.rabbetDepth !== undefined) setRabbetDepth(patch.rabbetDepth);
    if (patch.customShell !== undefined) {
      setShell((prev) => ({...prev, ...patch.customShell}));
    }
  };

  const previewModule = useMemo<CabinetModule>(
    () => ({
      id: '__custom_preview__',
      code: 'NEW',
      label: builtConfig.name,
      offsetX: Math.max(0, (PREVIEW_ROOM.width - builtConfig.width) / 2),
      elevationY: 0,
      offsetZ: 0,
      rotationY: 0,
      config: builtConfig,
      manualEdgeOverrides: {},
      panelMaterialOverrides: {},
      panelContourOverrides: {},
      panelPositionOverrides: {},
    }),
    [builtConfig],
  );

  const previewPanels = useMemo(
    () =>
      isOpen
        ? generateSystemPanels([previewModule], PREVIEW_ROOM, projectMaterials)
        : [],
    [isOpen, previewModule, projectMaterials],
  );

  const customOversizeAnalysis = useMemo(
    () =>
      isOpen
        ? analyzeModuleOversize(
            builtConfig,
            PREVIEW_ROOM,
            projectMaterials,
            STANDARD_SHEET_LENGTH_MM,
            STANDARD_SHEET_WIDTH_MM,
          )
        : null,
    [isOpen, builtConfig, projectMaterials],
  );

  const previewAccessories = useMemo(
    () => (isOpen ? computeSystemAccessories([previewModule], PREVIEW_ROOM) : []),
    [isOpen, previewModule],
  );

  const previewOps = useMemo(
    () =>
      isOpen && showJoinery
        ? generateSystemJoineryOps([previewModule], previewPanels, joineryRules)
        : [],
    [isOpen, showJoinery, previewModule, previewPanels, joineryRules],
  );

  const selectedPreviewPanelId = useMemo(() => {
    if (!selectedPreviewLocalId) return null;
    return (
      previewPanels.find((p) => p.localId === selectedPreviewLocalId)?.id ?? null
    );
  }, [previewPanels, selectedPreviewLocalId]);

  if (!isOpen) return null;

  const handleInsert = () => {
    onInsertCustomModule({
      label: builtConfig.name,
      elevationY,
      config: structuredClone(builtConfig),
      placement,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0B0D11]">
      {/* Header */}
      <header className="flex h-13 shrink-0 items-center justify-between gap-4 border-b border-white/[0.09] bg-[#151924] px-5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-blue-600 text-white">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-slate-100">
              Dựng khối tùy chỉnh tham số 3D (Khung trống → Lắp từng tấm)
            </h2>
            <p className="truncate text-[11px] text-slate-400">
              Hỗ trợ khung trống, nóc/đáy lọt-phủ, hậu chành hèm/phủ trái-phải và chèn từng tấm chức năng chính xác mm
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-white/[0.09] bg-[#151924] px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/[0.06]"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleInsert}
            className="flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>
              {previewPanels.length === 0
                ? 'Chèn khung trống vào 3D'
                : `Thêm khối (${previewPanels.length} tấm) vào 3D`}
            </span>
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Đóng"
            className="rounded-md p-1.5 text-slate-400 hover:bg-white/[0.08] hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Split Workspace: Left Live 3D Preview | Right Parameter Builder */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* LEFT: LIVE 3D PREVIEW */}
        <div className="relative flex-1 min-w-0 bg-[#0E1117]">
          <CabinetScene3D
            room={PREVIEW_ROOM}
            modules={[previewModule]}
            panels={previewPanels}
            accessories={previewAccessories}
            ops={previewOps}
            activeModuleId={previewModule.id}
            selectedPanelId={selectedPreviewPanelId}
            errorPanelIds={new Set()}
            partVisibility={PREVIEW_PART_VIS}
            sectionCut={PREVIEW_SECTION_CUT}
            selectionMode="panel"
            moveMode={false}
            openDoors={openDoors}
            explodeAmount={explodeAmount}
            xrayMode={xrayMode}
            showJoinery={showJoinery}
            showEdgeBanding3D={false}
            showDimensions3D={showDimensions}
            joineryVisibility={PREVIEW_JOINERY_VIS}
            cameraView={cameraView}
            presetTick={presetTick}
            isolatedStudio
            theme={theme}
            onClickPanel={(pid) => {
              const found = previewPanels.find((p) => p.id === pid);
              if (found) setSelectedPreviewLocalId(found.localId);
            }}
            onDoubleClickPanel={() => {}}
            onClearSelection={() => setSelectedPreviewLocalId(null)}
            onMoveModule={() => {}}
          />

          {/* Top-left live spec strip */}
          <div className="pointer-events-none absolute top-3 left-3 z-10 flex flex-wrap items-center gap-1.5">
            <div className="pointer-events-auto flex items-center gap-2 rounded-md border border-white/[0.09] bg-[#151924] px-2.5 py-1.5 shadow-sm">
              <Box className="h-3.5 w-3.5 text-blue-400" />
              <span className="text-xs font-semibold text-slate-100">
                {builtConfig.name}
              </span>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {builtConfig.width} × {builtConfig.height} × {builtConfig.depth} mm
              </span>
              <span className="h-3.5 w-px bg-white/[0.1]" />
              <span className="font-mono text-[11px] font-semibold text-blue-400 tabular-nums">
                {previewPanels.length} tấm · {previewOps.length} CNC
              </span>
            </div>
          </div>

          {/* Top-right camera views (including Sau để soi hậu chành hèm / phủ trái-phải) */}
          <div className="absolute top-3 right-3 z-10 flex items-center gap-0.5 rounded-md border border-white/[0.09] bg-[#151924] p-1 shadow-sm">
            {(
              [
                {id: 'iso', label: '3D'},
                {id: 'front', label: 'Trước'},
                {id: 'back', label: 'Sau'},
                {id: 'left', label: 'Trái'},
                {id: 'right', label: 'Phải'},
                {id: 'top', label: 'Bằng'},
              ] as {id: CameraViewId; label: string}[]
            ).map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => {
                  setCameraView(v.id);
                  setPresetTick((t) => t + 1);
                }}
                className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                  cameraView === v.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:bg-white/[0.08]'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>

          {/* Empty Frame Helper Banner (non-blocking at bottom-left) */}
          {previewPanels.length === 0 && (
            <div className="pointer-events-none absolute top-14 left-3 z-10 max-w-xs rounded-md border border-blue-500/35 bg-[#151924] px-3 py-2 shadow-sm">
              <div className="text-[11px] font-semibold text-blue-300">
                Khung trống {width} × {height} × {depth} mm đã sẵn sàng
              </div>
              <div className="mt-0.5 text-[10px] text-slate-400">
                Bật các mặt vỏ (Hồi, Nóc, Đáy, Hậu) hoặc chuyển sang tab{' '}
                <strong>Tấm chức năng</strong> để thêm từng đợt, vách đứng, thanh giằng.
              </div>
            </div>
          )}

          {/* Bottom inspection controls */}
          <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-lg border border-white/[0.09] bg-[#151924] px-3 py-1.5 shadow-sm">
            <button
              type="button"
              onClick={() => setShowJoinery((v) => !v)}
              className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
                showJoinery
                  ? 'bg-amber-600 text-white'
                  : 'text-slate-300 hover:bg-white/[0.08]'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Soi rãnh / CNC</span>
            </button>
            <button
              type="button"
              onClick={() => setOpenDoors((v) => !v)}
              className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
                openDoors
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:bg-white/[0.08]'
              }`}
            >
              <DoorOpen className="h-3.5 w-3.5" />
              <span>{openDoors ? 'Đóng cánh' : 'Mở cánh'}</span>
            </button>
            <button
              type="button"
              onClick={() => setXrayMode((v) => !v)}
              title="Chế độ X-Ray xuyên thấu kiểm tra kết cấu bên trong"
              className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
                xrayMode
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-300 hover:bg-white/[0.08]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>X-Ray</span>
            </button>
            <button
              type="button"
              onClick={() => setShowDimensions((v) => !v)}
              className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
                showDimensions
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:bg-white/[0.08]'
              }`}
            >
              <Ruler className="h-3.5 w-3.5" />
              <span>KT</span>
            </button>
            <span className="h-4 w-px bg-white/[0.1]" />
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-slate-400">Tách khối</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={explodeAmount}
                onChange={(e) => setExplodeAmount(Number(e.target.value))}
                className="h-1.5 w-20 accent-blue-600"
              />
            </div>
          </div>
        </div>

        {/* RIGHT: CUSTOM BLOCK BUILDER PANEL (3 TABS) */}
        <aside className="flex w-[460px] xl:w-[520px] shrink-0 flex-col border-l border-white/[0.09] bg-[#151924]">
          {/* Top Template Selector Strip */}
          <div className="border-b border-white/[0.09] bg-[#121620] px-4 py-2.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-200">
                Mẫu khởi tạo nhanh
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleSetEmptyFrame}
                  className="rounded border border-white/[0.09] bg-[#151924] px-2 py-0.5 text-[10px] font-medium text-slate-300 hover:bg-white/[0.08]"
                >
                  Xóa trắng vỏ (Khung trống)
                </button>
                <button
                  type="button"
                  onClick={handleEnableFullShell}
                  className="rounded border border-blue-500/35 bg-blue-500/15 px-2 py-0.5 text-[10px] font-semibold text-blue-400 hover:bg-blue-500/25"
                >
                  Bật đủ vỏ
                </button>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {CUSTOM_BLOCK_TEMPLATES.map((tpl) => {
                const active = selectedTemplateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyTemplate(tpl)}
                    title={tpl.desc}
                    className={`rounded border px-2 py-1 text-left transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="truncate text-[10px] font-semibold">
                      {tpl.name}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3-Tab Builder Switcher */}
          <div className="grid grid-cols-3 gap-1 border-b border-white/[0.09] bg-[#121620] p-1.5">
            {(
              [
                {
                  id: 'shell',
                  label: '1. Khung, Nóc & Hậu',
                  icon: <Wrench className="h-3.5 w-3.5" />,
                },
                {
                  id: 'panels',
                  label: `2. Tấm chức năng (${customPanels.length})`,
                  icon: <Layers className="h-3.5 w-3.5" />,
                },
                {
                  id: 'compartments',
                  label: `3. Cánh & Thoại${spaceAttachments.length > 0 ? ` (${spaceAttachments.length})` : ''}`,
                  icon: <Columns3 className="h-3.5 w-3.5" />,
                },
              ] as {id: BuilderTabId; label: string; icon: React.ReactNode}[]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setBuilderTab(t.id)}
                className={`flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                  builderTab === t.id
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-400 hover:bg-[#151924]/[0.08] hover:text-white'
                }`}
              >
                {t.icon}
                <span className="truncate">{t.label}</span>
              </button>
            ))}
          </div>

          {/* Tab Body */}
          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            {/* TAB 1: DIMENSIONS, SHELL FACES & DEEP JOINTS */}
            {builderTab === 'shell' && (
              <>
                <section className="space-y-2.5">
                  <h3 className="text-xs font-semibold text-slate-100">
                    Tên khối & Kích thước khung bao (mm)
                  </h3>
                  <input
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="VD: Khối tủ rượu tùy chỉnh"
                    className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-2.5 text-xs font-medium text-slate-100 focus:border-blue-600 focus:outline-none"
                  />

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">
                        Rộng (W)
                      </label>
                      <NumericInput
                        value={width}
                        min={250}
                        max={12000}
                        step={10}
                        onChange={setWidth}
                        className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-2 font-mono text-xs text-slate-100 tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">
                        Cao (H)
                      </label>
                      <NumericInput
                        value={height}
                        min={250}
                        max={6000}
                        step={10}
                        onChange={setHeight}
                        className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-2 font-mono text-xs text-slate-100 tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">
                        Sâu (D)
                      </label>
                      <NumericInput
                        value={depth}
                        min={220}
                        max={2440}
                        step={10}
                        onChange={setDepth}
                        className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-2 font-mono text-xs text-slate-100 tabular-nums"
                      />
                    </div>
                  </div>
                  {customOversizeAnalysis?.isOversize && (
                    <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                      <div className="flex items-start gap-1.5">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                        <div>
                          <div className="font-semibold text-amber-100">
                            Vượt khổ ván chuẩn {STANDARD_SHEET_WIDTH_MM}×
                            {STANDARD_SHEET_LENGTH_MM}mm
                          </div>
                          <div className="mt-0.5 text-[10px] text-amber-200/90">
                            {customOversizeAnalysis.summaryReason} · Gợi ý tách{' '}
                            <strong className="font-mono font-semibold text-amber-950 dark:text-white">
                              {customOversizeAnalysis.recommendedSplitCols} cột ×{' '}
                              {customOversizeAnalysis.recommendedSplitRows} tầng
                            </strong>
                            .
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleInsert}
                        className="flex w-full items-center justify-center gap-1.5 rounded-md bg-amber-500/25 px-2.5 py-1.5 text-[11px] font-semibold text-amber-100 ring-1 ring-amber-400/50 transition-colors hover:bg-amber-500/35"
                      >
                        <SplitSquareHorizontal className="h-3.5 w-3.5" />
                        <span>Thêm vào 3D & mở bảng tách không gian ngay</span>
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-4 gap-2">
                    <div>
                      <label className="mb-1 block text-[10px] font-medium text-slate-400">
                        Cao độ Y
                      </label>
                      <NumericInput
                        value={elevationY}
                        min={0}
                        max={2200}
                        step={50}
                        onChange={setElevationY}
                        className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-2 font-mono text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-medium text-slate-400">
                        Chân đế
                      </label>
                      <NumericInput
                        value={shell.plinth ? plinthHeight : 0}
                        min={0}
                        max={200}
                        step={10}
                        onChange={(v) => {
                          setPlinthHeight(v);
                          setShell((prev) => ({...prev, plinth: v > 0}));
                          setBaseStyle(v > 0 ? 'plinth' : 'none');
                        }}
                        className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-2 font-mono text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-medium text-slate-400">
                        Ván thùng
                      </label>
                      <select
                        value={boardThickness}
                        onChange={(e) =>
                          setBoardThickness(Number(e.target.value))
                        }
                        className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-1.5 font-mono text-xs"
                      >
                        <option value={15}>15mm</option>
                        <option value={17}>17mm</option>
                        <option value={18}>18mm</option>
                        <option value={25}>25mm</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-medium text-slate-400">
                        Ván hậu
                      </label>
                      <select
                        value={backThickness}
                        onChange={(e) =>
                          setBackThickness(Number(e.target.value))
                        }
                        className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-1.5 font-mono text-xs"
                      >
                        <option value={6}>6mm</option>
                        <option value={9}>9mm</option>
                        <option value={12}>12mm</option>
                        <option value={17}>17mm</option>
                      </select>
                    </div>
                  </div>
                </section>

                {/* 6 Shell Faces Toggle */}
                <section className="space-y-2 border-t border-white/[0.09] pt-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-100">
                      Bật / Tắt từng mặt vỏ kết cấu
                    </h3>
                    <span className="font-mono text-[10px] text-slate-400">
                      {Object.values(shell).filter(Boolean).length}/6 mặt
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {SHELL_ITEMS.map((item) => {
                      const enabled = shell[item.key];
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => toggleShellPanel(item.key)}
                          className={`flex items-start justify-between gap-1 rounded-md border px-2 py-1.5 text-left transition-colors ${
                            enabled
                              ? 'border-blue-600 bg-blue-500/15 text-blue-200'
                              : 'border-white/[0.09] bg-[#121620] text-slate-400 hover:bg-[#151924]/[0.08] hover:text-slate-100'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold truncate">
                              {item.label}
                            </div>
                            <div className="text-[9px] opacity-75 truncate">
                              {item.hint}
                            </div>
                          </div>
                          <span
                            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              enabled
                                ? 'border-blue-600 bg-blue-600 text-white'
                                : 'border-white/[0.14] bg-[#151924]'
                            }`}
                          >
                            {enabled && <Check className="h-2.5 w-2.5" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {shell.top && (
                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setTopStyle('full')}
                        className={`rounded border px-2 py-1 text-[11px] font-medium ${
                          topStyle === 'full'
                            ? 'border-blue-600 bg-blue-500/15 text-blue-300'
                            : 'border-white/[0.09] bg-[#151924] text-slate-400 hover:bg-white/[0.06]'
                        }`}
                      >
                        Nóc kín toàn phần
                      </button>
                      <button
                        type="button"
                        onClick={() => setTopStyle('stretchers')}
                        className={`rounded border px-2 py-1 text-[11px] font-medium ${
                          topStyle === 'stretchers'
                            ? 'border-blue-600 bg-blue-500/15 text-blue-300'
                            : 'border-white/[0.09] bg-[#151924] text-slate-400 hover:bg-white/[0.06]'
                        }`}
                      >
                        2 thanh giằng nóc
                      </button>
                    </div>
                  )}
                </section>

                {/* Deep Carcass Joints: Nóc lọt/phủ, Đáy lọt/phủ, Hậu chành hèm/phủ trái-phải */}
                <section className="border-t border-white/[0.09] pt-4">
                  <CarcassJointControls
                    config={builtConfig}
                    onPatchConfig={handlePatchJointConfig}
                    projectMaterials={projectMaterials}
                  />
                </section>
              </>
            )}

            {/* TAB 2: ADD INDIVIDUAL FUNCTIONAL PANELS */}
            {builderTab === 'panels' && (
              <CustomPanelsEditor
                config={builtConfig}
                projectMaterials={projectMaterials}
                onChangeCustomPanels={setCustomPanels}
                onSelectLocalPanel={setSelectedPreviewLocalId}
              />
            )}

            {/* TAB 3: COMPARTMENTS, DOORS, MATERIALS & PLACEMENT */}
            {builderTab === 'compartments' && (
              <>
                <section className="space-y-3">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                    <Columns3 className="h-3.5 w-3.5 text-blue-400" />
                    <span>Chia khoang tự động, đợt, ngăn kéo & cánh</span>
                  </h3>

                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-400">
                      Số khoang đứng chia đều
                    </label>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[1, 2, 3, 4].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setBayCount(n)}
                          className={`h-8 rounded-md border font-mono text-xs font-semibold transition-colors ${
                            bayCount === n
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.06]'
                          }`}
                        >
                          {n} khoang
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">
                        Đợt / khoang
                      </label>
                      <NumericInput
                        value={shelfCount}
                        min={0}
                        max={8}
                        step={1}
                        onChange={setShelfCount}
                        className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-2 font-mono text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">
                        Ngăn kéo
                      </label>
                      <NumericInput
                        value={drawerCount}
                        min={0}
                        max={6}
                        step={1}
                        onChange={setDrawerCount}
                        className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-2 font-mono text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">
                        Kiểu cánh
                      </label>
                      <select
                        value={doorMode}
                        onChange={(e) =>
                          setDoorMode(e.target.value as DoorSwingType)
                        }
                        className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-1.5 text-xs"
                      >
                        {(Object.keys(DOOR_SWING_META) as DoorSwingType[]).map(
                          (dm) => (
                            <option key={dm} value={dm}>
                              {DOOR_SWING_META[dm].shortLabel}
                            </option>
                          ),
                        )}
                      </select>
                    </div>
                  </div>

                  {doorMode !== 'none' && (
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-400">
                          Loại mặt cánh
                        </label>
                        <select
                          value={doorStyle}
                          onChange={(e) =>
                            setDoorStyle(e.target.value as DoorFaceStyle)
                          }
                          className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-1.5 text-xs"
                        >
                          {(Object.keys(DOOR_STYLE_META) as DoorFaceStyle[]).map(
                            (st) => (
                              <option key={st} value={st}>
                                {DOOR_STYLE_META[st].label}
                              </option>
                            ),
                          )}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-400">
                          Kiểu trùm cánh & thoại
                        </label>
                        <select
                          value={doorOverlay}
                          onChange={(e) => {
                            const nextOv = e.target.value as DoorOverlayType;
                            const mapped = mapDoorOverlayToDrawerMount(nextOv);
                            setDoorOverlay(nextOv);
                            setSpaceAttachments((prev) =>
                              prev.map((a) => ({
                                ...a,
                                doorOverlay: nextOv,
                                drawerFrontStyle:
                                  a.drawerFrontStyle === 'inner_hidden'
                                    ? 'inner_hidden'
                                    : mapped,
                              })),
                            );
                          }}
                          className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-1.5 text-xs"
                        >
                          <option value="full_overlay">Phủ ngoài</option>
                          <option value="half_overlay">Nửa cạnh</option>
                          <option value="inset">Lọt lòng</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-400">
                          Tay nắm
                        </label>
                        <select
                          value={handleStyle}
                          onChange={(e) =>
                            setHandleStyle(e.target.value as HandleStyle)
                          }
                          className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-1.5 text-xs"
                        >
                          {(Object.keys(HANDLE_STYLE_META) as HandleStyle[]).map(
                            (hs) => (
                              <option key={hs} value={hs}>
                                {HANDLE_STYLE_META[hs].label}
                              </option>
                            ),
                          )}
                        </select>
                      </div>
                    </div>
                  )}

                  {doorMode !== 'none' && doorStyle === 'bevel_45' && (
                    <div className="space-y-2 rounded-md border border-cyan-500/35 bg-cyan-500/[0.07] p-2.5">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="font-semibold text-cyan-300">
                          Khe hở cánh vát 45° (móc tay)
                        </span>
                        <span className="font-mono font-bold text-cyan-200">
                          {bevel45GapMm} mm
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-0.5 block text-[10px] text-slate-400">
                            Độ rộng khe vát (mm)
                          </label>
                          <div className="flex items-center gap-1">
                            <NumericInput
                              value={bevel45GapMm}
                              min={0}
                              max={45}
                              step={1}
                              onChange={setBevel45GapMm}
                              className="h-7 w-14 rounded border border-white/[0.1] bg-[#10141E] px-1.5 font-mono text-[11px] tabular-nums text-slate-100"
                            />
                            {[18, 22, 25].map((gp) => (
                              <button
                                key={gp}
                                type="button"
                                onClick={() => setBevel45GapMm(gp)}
                                className={`h-7 flex-1 rounded border font-mono text-[10px] font-semibold ${
                                  bevel45GapMm === gp
                                    ? 'border-cyan-400 bg-cyan-500/25 text-cyan-200'
                                    : 'border-white/[0.09] bg-[#10141E] text-slate-400 hover:bg-white/[0.08]'
                                }`}
                              >
                                {gp}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[10px] text-slate-400">
                            Vị trí cạnh vát 45°
                          </label>
                          <select
                            value={bevel45Edge}
                            onChange={(e) =>
                              setBevel45Edge(e.target.value as Bevel45EdgeMode)
                            }
                            className="h-7 w-full rounded border border-white/[0.1] bg-[#10141E] px-1.5 text-[10px] text-slate-100"
                          >
                            <option value="auto">Tự động theo loại tủ</option>
                            <option value="top">Cạnh trên</option>
                            <option value="bottom">Cạnh dưới</option>
                            <option value="vertical_open">Cạnh đứng mở cánh</option>
                            <option value="both_horizontal">Trên & Dưới</option>
                          </select>
                        </div>
                      </div>
                      <label className="flex cursor-pointer items-center justify-between text-[10px] text-slate-300">
                        <span>Thanh lót nền khe vát chống lọt sáng</span>
                        <input
                          type="checkbox"
                          checked={bevel45ShadowBacking}
                          onChange={(e) =>
                            setBevel45ShadowBacking(e.target.checked)
                          }
                          className="h-3.5 w-3.5 rounded border-white/[0.15] text-cyan-500"
                        />
                      </label>
                    </div>
                  )}

                  {/* Per-Subdivided-Space Doors & Drawers ("Thoại") Mount Section */}
                  <div className="border-t border-white/[0.09] pt-4">
                    <CompartmentAttachmentsEditor
                      config={builtConfig}
                      projectMaterials={projectMaterials}
                      onChangeAttachments={setSpaceAttachments}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex cursor-pointer items-center justify-between rounded-md border border-white/[0.09] bg-[#10141E] px-2.5 py-2">
                      <span className="text-[11px] font-medium text-slate-200">
                        Mặt đá hoàn thiện
                      </span>
                      <input
                        type="checkbox"
                        checked={hasCountertop}
                        onChange={(e) => setHasCountertop(e.target.checked)}
                        className="h-4 w-4 rounded text-blue-400"
                      />
                    </label>
                    <label className="flex cursor-pointer items-center justify-between rounded-md border border-white/[0.09] bg-[#10141E] px-2.5 py-2">
                      <span className="text-[11px] font-medium text-slate-200">
                        Thanh treo Inox
                      </span>
                      <input
                        type="checkbox"
                        checked={hasHangingRod}
                        onChange={(e) => setHasHangingRod(e.target.checked)}
                        className="h-4 w-4 rounded text-blue-400"
                      />
                    </label>
                  </div>
                </section>

                <section className="space-y-2.5 border-t border-white/[0.09] pt-4">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-blue-400" />
                    <span>Vật liệu & Vị trí đặt trong phòng</span>
                  </h3>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">
                        Vật liệu thùng
                      </label>
                      <select
                        value={material}
                        onChange={(e) => setMaterial(e.target.value)}
                        className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-2 text-xs"
                      >
                        {projectMaterials.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.shortLabel} ({m.thickness}mm)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">
                        Mặt cánh / Ngăn kéo
                      </label>
                      <select
                        value={frontFinish}
                        onChange={(e) => setFrontFinish(e.target.value)}
                        className="h-8 w-full rounded-md border border-white/[0.09] bg-[#151924] px-2 text-xs"
                      >
                        <option value="same">Đồng bộ thùng</option>
                        {projectMaterials.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.shortLabel}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div
                    className={`grid gap-1.5 pt-1 ${
                      activeModuleCode ? 'grid-cols-2' : 'grid-cols-1'
                    }`}
                  >
                    {activeModuleCode && (
                      <button
                        type="button"
                        onClick={() => setPlacement('next_to_active')}
                        className={`rounded-md border px-2.5 py-2 text-[11px] font-medium ${
                          placement === 'next_to_active'
                            ? 'border-blue-600 bg-blue-500/15 text-blue-300'
                            : 'border-white/[0.09] bg-[#151924] text-slate-400 hover:bg-white/[0.06]'
                        }`}
                      >
                        Đặt sát cạnh khối {activeModuleCode}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPlacement('room_center')}
                      className={`rounded-md border px-2.5 py-2 text-[11px] font-medium ${
                        !activeModuleCode || placement === 'room_center'
                          ? 'border-blue-600 bg-blue-500/15 text-blue-300'
                          : 'border-white/[0.09] bg-[#151924] text-slate-400 hover:bg-white/[0.06]'
                      }`}
                    >
                      Đặt vào giữa phòng
                    </button>
                  </div>
                </section>
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
