import React from 'react';
import {
  Copy,
  Layers,
  PanelLeft,
  Plus,
  Rows3,
  SeparatorVertical,
  SquareSplitHorizontal,
  Trash2,
} from 'lucide-react';
import {NumericInput} from './NumericInput';
import {
  BACK_PRESET_EDGES,
  DEFAULT_BASE_FRAME,
  detectBackMountPreset,
  resolveBackPlane,
  resolveCarcassEnvelope,
  resolveDoorStopperEffectiveSetback,
  resolveDoorStopperSides,
} from '../engine/parametric';
import {
  BackEdgeConfig,
  BackEdgeMode,
  BackMountPreset,
  BaseFrameConfig,
  BaseSupportStyle,
  CabinetConfig,
  CustomFunctionalPanel,
  CustomPanelKind,
  DoorStopperConfig,
  DoorStopperJoineryMode,
  DoorStopperMaterialMode,
  DoorStopperOrientation,
  DoorStopperPlacement,
  DoorStopperScope,
  DoorStopperSidesMask,
  HorizontalJointType,
  NotchCornerRelief,
  PanelNotchConfig,
  ProjectMaterial,
  ScribeEdgeCoverMode,
  ScribeFillersConfig,
  SideToFloorMode,
} from '../types/cabinet';

const JOINT_OPTIONS: {value: HorizontalJointType; label: string}[] = [
  {value: 'inset', label: 'Lọt 2 hồi'},
  {value: 'overlay', label: 'Phủ 2 hồi'},
  {value: 'overlay_left', label: 'Phủ trái'},
  {value: 'overlay_right', label: 'Phủ phải'},
];

const SIDE_TO_FLOOR_OPTIONS: {value: SideToFloorMode; label: string}[] = [
  {value: 'none', label: 'Không phủ'},
  {value: 'both', label: 'Phủ 2 hồi'},
  {value: 'left', label: 'Phủ trái'},
  {value: 'right', label: 'Phủ phải'},
];

const BACK_PRESET_OPTIONS: {
  id: Exclude<BackMountPreset, 'custom'>;
  label: string;
  desc: string;
}[] = [
  {id: 'groove', label: 'Lùa rãnh', desc: 'Soi rãnh 4 cạnh'},
  {id: 'rabbet', label: 'Chành hèm', desc: 'Phay hèm bậc sau'},
  {id: 'overlay_left', label: 'Hậu phủ trái', desc: 'Trái phủ, phải hèm'},
  {id: 'overlay_right', label: 'Hậu phủ phải', desc: 'Phải phủ, trái hèm'},
  {id: 'overlay_full', label: 'Phủ toàn phần', desc: 'Ốp kín 4 cạnh sau'},
  {id: 'inset', label: 'Lọt lòng', desc: 'Lọt bên trong thùng'},
];

const BACK_EDGE_MODES: {value: BackEdgeMode; label: string}[] = [
  {value: 'groove', label: 'Lùa rãnh'},
  {value: 'rabbet', label: 'Chành hèm'},
  {value: 'overlay', label: 'Phủ mép'},
  {value: 'inset', label: 'Lọt lòng'},
];

const DEFAULT_SCRIBE_FILLERS: ScribeFillersConfig = {
  leftEnabled: false,
  leftWidth: 50,
  rightEnabled: false,
  rightWidth: 50,
  topEnabled: false,
  topHeight: 80,
  frontSetback: 0,
  matchFrontMaterial: true,
  edgeCoverMode: 'full_overlay',
};

const SCRIBE_COVER_OPTIONS: {
  value: ScribeEdgeCoverMode;
  label: string;
  desc: string;
}[] = [
  {
    value: 'full_overlay',
    label: 'Phủ cạnh',
    desc: 'Trùm kín toàn bộ chiều dày cạnh hồi/nóc',
  },
  {
    value: 'half_overlay',
    label: 'Nửa cạnh',
    desc: 'Phủ 1/2 chiều dày cạnh hồi/nóc',
  },
  {
    value: 'none',
    label: 'Không phủ',
    desc: 'Lắp sát mép ngoài, không che cạnh hồi',
  },
];

const DOOR_STOPPER_PLACEMENTS: {value: DoorStopperPlacement; label: string}[] = [
  {value: 'top', label: 'Nóc trên'},
  {value: 'bottom', label: 'Đáy dưới'},
  {value: 'top_bottom', label: 'Trên & Dưới'},
  {value: 'center_vertical', label: 'Đố giữa'},
  {value: 'sides', label: '2 bên hồi'},
  {value: 'perimeter_4', label: 'Khung 4 cạnh'},
  {value: 'custom', label: 'Tùy chọn thanh'},
];

const DOOR_STOPPER_SIDE_LABELS: {key: keyof DoorStopperSidesMask; label: string}[] = [
  {key: 'top', label: 'Nóc trên'},
  {key: 'bottom', label: 'Đáy dưới'},
  {key: 'left', label: 'Hồi trái'},
  {key: 'right', label: 'Hồi phải'},
  {key: 'centerVertical', label: 'Đố giữa'},
];

export const DEFAULT_DOOR_STOPPER: DoorStopperConfig = {
  enabled: false,
  placement: 'top_bottom',
  orientation: 'flat',
  widthMm: 40,
  thicknessMm: 0,
  autoSetbackByDoor: true,
  setbackMm: 19,
  bumperThicknessMm: 2,
  hingeClearanceMm: 0,
  scope: 'all_bays',
  targetBayIndices: [],
  applyToMergedZones: false,
  materialMode: 'carcass',
  edgeBandingFront: true,
  joineryMode: 'screw',
};

const DEFAULT_NOTCH_CONFIG: PanelNotchConfig = {
  enabled: true,
  cornerRelief: 'dogbone',
  toolDiameterMm: 6,
  clearanceMm: 0.4,
};

interface CarcassJointControlsProps {
  config: CabinetConfig;
  onPatchConfig: (patch: Partial<CabinetConfig>) => void;
  projectMaterials?: ProjectMaterial[];
}

export const CarcassJointControls: React.FC<CarcassJointControlsProps> = ({
  config,
  onPatchConfig,
  projectMaterials = [],
}) => {
  const topJoint: HorizontalJointType = config.topJoint ?? 'inset';
  const bottomJoint: HorizontalJointType = config.bottomJoint ?? 'inset';
  const sideToFloor: SideToFloorMode = config.sideToFloor ?? 'none';

  const currentShell = {
    left: config.customShell?.left ?? true,
    right: config.customShell?.right ?? true,
    top: config.customShell?.top ?? true,
    bottom: config.customShell?.bottom ?? true,
    back: config.customShell?.back ?? true,
    plinth: config.customShell?.plinth ?? true,
  };

  const hasBack = currentShell.back;
  const backPlane = resolveBackPlane(config, hasBack);
  const backEdges = backPlane.edges;
  const activeBackPreset: BackMountPreset = detectBackMountPreset(backEdges);

  const baseStyle: BaseSupportStyle =
    config.baseStyle ?? (config.plinthHeight > 0 ? 'plinth' : 'none');
  const hasWoodenPlinth =
    config.plinthHeight > 0 && baseStyle === 'plinth' && currentShell.plinth;
  const hasPlasticLegs =
    config.plinthHeight > 0 && baseStyle === 'legs' && currentShell.plinth;
  const plinthBarCount = config.plinthBarCount ?? 2;
  const plinthCrossBraces = config.plinthCrossBraces ?? 0;
  const plinthRecess = config.plinthRecess ?? 40;

  const baseFrame: BaseFrameConfig = {
    ...DEFAULT_BASE_FRAME,
    ...(config.baseFrame ?? {}),
  };

  const patchBaseFrame = (partial: Partial<BaseFrameConfig>) => {
    onPatchConfig({
      baseFrame: {
        ...baseFrame,
        ...partial,
      },
    });
  };

  const handleSelectBaseStyle = (style: BaseSupportStyle) => {
    if (style === 'none') {
      onPatchConfig({
        baseStyle: 'none',
        plinthHeight: 0,
        sideToFloor: 'none',
        customShell: {...currentShell, plinth: false},
      });
      return;
    }
    onPatchConfig({
      baseStyle: style,
      plinthHeight: config.plinthHeight > 0 ? config.plinthHeight : 100,
      plinthBarCount: config.plinthBarCount ?? 2,
      baseFrame: {...baseFrame},
      customShell: {...currentShell, plinth: true},
    });
  };

  const scribe: ScribeFillersConfig = {
    ...DEFAULT_SCRIBE_FILLERS,
    ...(config.scribeFillers ?? {}),
    edgeCoverMode: config.scribeFillers?.edgeCoverMode ?? 'full_overlay',
  };
  const anyScribeEnabled =
    scribe.leftEnabled || scribe.rightEnabled || scribe.topEnabled;
  const env = resolveCarcassEnvelope(config);

  const patchScribe = (partial: Partial<ScribeFillersConfig>) => {
    onPatchConfig({
      scribeFillers: {
        ...scribe,
        ...partial,
      },
    });
  };

  const notchCfg: PanelNotchConfig = {
    ...DEFAULT_NOTCH_CONFIG,
    ...(config.panelNotchConfig ?? {}),
  };
  const patchNotchCfg = (partial: Partial<PanelNotchConfig>) => {
    onPatchConfig({
      panelNotchConfig: {
        ...notchCfg,
        ...partial,
      },
    });
  };

  const handleSelectSideToFloor = (mode: SideToFloorMode) => {
    const patch: Partial<CabinetConfig> = {sideToFloor: mode};
    if (mode !== 'none' && (!hasWoodenPlinth || config.plinthHeight <= 0)) {
      patch.plinthHeight = config.plinthHeight > 0 ? config.plinthHeight : 100;
      patch.baseStyle = 'plinth';
      patch.customShell = {...currentShell, plinth: true};
    }
    onPatchConfig(patch);
  };

  const handleSelectBackPreset = (
    preset: Exclude<BackMountPreset, 'custom'>,
  ) => {
    const patch: Partial<CabinetConfig> = {
      backMountPreset: preset,
      backEdges: {...BACK_PRESET_EDGES[preset]},
    };
    if (!hasBack) {
      patch.customShell = {...currentShell, back: true};
    }
    onPatchConfig(patch);
  };

  const handleChangeSingleBackEdge = (
    edge: keyof BackEdgeConfig,
    mode: BackEdgeMode,
  ) => {
    const nextEdges: BackEdgeConfig = {
      ...backEdges,
      [edge]: mode,
    };
    const matchedPreset = detectBackMountPreset(nextEdges);
    const patch: Partial<CabinetConfig> = {
      backMountPreset: matchedPreset,
      backEdges: nextEdges,
    };
    if (!hasBack) {
      patch.customShell = {...currentShell, back: true};
    }
    onPatchConfig(patch);
  };

  const usesGroove = backPlane.usesGroove;
  const usesRabbet = backPlane.usesRabbet;
  const allInset =
    backEdges.left === 'inset' &&
    backEdges.right === 'inset' &&
    backEdges.top === 'inset' &&
    backEdges.bottom === 'inset';
  const usesBackInset = usesGroove || allInset;
  const doorFlushSetback = -(config.boardThickness + 2);

  return (
    <div className="space-y-4">
      {/* 1. Top & Bottom Joint Construction + Hông phủ xuống len chân */}
      <div className="space-y-2.5">
        <h4 className="text-xs font-semibold text-slate-100">
          Liên kết Nóc, Đáy & Hông phủ xuống len chân
        </h4>
        <div className="space-y-2">
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-400">
                Kiểu ghép Nóc tủ
              </span>
              <span className="text-[10px] text-slate-400">
                {topJoint === 'inset'
                  ? 'Nóc lọt giữa 2 hồi'
                  : topJoint === 'overlay'
                    ? 'Nóc trùm kín trên 2 hồi'
                    : topJoint === 'overlay_left'
                      ? 'Phủ hồi trái, lọt hồi phải'
                      : 'Lọt hồi trái, phủ hồi phải'}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {JOINT_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onPatchConfig({topJoint: opt.value})}
                  className={`rounded border px-1.5 py-1.5 text-[11px] font-medium transition-colors ${
                    topJoint === opt.value
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.06]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-400">
                Kiểu ghép Đáy tủ
              </span>
              <span className="text-[10px] text-slate-400">
                {bottomJoint === 'inset'
                  ? 'Đáy lọt giữa 2 hồi'
                  : bottomJoint === 'overlay'
                    ? '2 hồi đứng trên mặt đáy'
                    : bottomJoint === 'overlay_left'
                      ? 'Phủ hồi trái, lọt hồi phải'
                      : 'Lọt hồi trái, phủ hồi phải'}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {JOINT_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onPatchConfig({bottomJoint: opt.value})}
                  className={`rounded border px-1.5 py-1.5 text-[11px] font-medium transition-colors ${
                    bottomJoint === opt.value
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.06]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-400">
                Hông phủ xuống len chân (chạm sàn Y=0)
              </span>
              <span className="text-[10px] text-slate-400">
                {sideToFloor === 'none'
                  ? 'Hồi dừng tại mặt len chân'
                  : sideToFloor === 'both'
                    ? '2 hồi kéo sát sàn, len co lọt trong'
                    : sideToFloor === 'left'
                      ? 'Hồi trái sát sàn, hồi phải dừng trên len'
                      : 'Hồi phải sát sàn, hồi trái dừng trên len'}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {SIDE_TO_FLOOR_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleSelectSideToFloor(opt.value)}
                  className={`rounded border px-1.5 py-1.5 text-[11px] font-medium transition-colors ${
                    sideToFloor === opt.value
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.06]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Khung chân tủ: Khung chân gỗ & Chân tăng nhựa kết cấu gắn thùng */}
      <div className="space-y-2.5 border-t border-white/[0.09] pt-3.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold text-slate-100">
            Khung chân tủ (Chân gỗ / Chân tăng nhựa gắn đáy)
          </h4>
          {config.plinthHeight > 0 && currentShell.plinth && (
            <span className="font-mono text-[10px] text-slate-400">
              Cao {config.plinthHeight}mm
            </span>
          )}
        </div>

        {/* 3-mode selector: Wood Frame / Plastic Legs / None */}
        <div className="grid grid-cols-3 gap-1">
          {(
            [
              {id: 'plinth', label: 'Khung chân gỗ'},
              {id: 'legs', label: 'Chân tăng nhựa'},
              {id: 'none', label: 'Không chân'},
            ] as {id: BaseSupportStyle; label: string}[]
          ).map((opt) => {
            const active =
              opt.id === 'none'
                ? !hasWoodenPlinth && !hasPlasticLegs
                : opt.id === 'plinth'
                  ? hasWoodenPlinth
                  : hasPlasticLegs;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectBaseStyle(opt.id)}
                className={`rounded border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.06]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {hasWoodenPlinth && (
          <div className="rounded-md border border-white/[0.09] bg-[#10141E] p-2.5 space-y-2.5">
            <div>
              <span className="mb-1 block text-[10px] font-medium text-slate-400">
                Kết cấu liên kết khung chân gỗ vào thùng
              </span>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() =>
                    patchBaseFrame({
                      woodFrameMode: 'detachable_box',
                      woodSideRails: true,
                    })
                  }
                  className={`rounded border px-2 py-1 text-[10px] font-medium transition-colors ${
                    baseFrame.woodFrameMode === 'detachable_box'
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.08]'
                  }`}
                >
                  Hộp khung rời gắn đáy
                </button>
                <button
                  type="button"
                  onClick={() =>
                    patchBaseFrame({woodFrameMode: 'integrated'})
                  }
                  className={`rounded border px-2 py-1 text-[10px] font-medium transition-colors ${
                    baseFrame.woodFrameMode !== 'detachable_box'
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.08]'
                  }`}
                >
                  Thanh len ghép trực tiếp
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <span className="mb-1 block text-[10px] font-medium text-slate-400">
                  Số thanh len gỗ ngang
                </span>
                <div className="grid grid-cols-4 gap-1">
                  {[1, 2, 3, 4].map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => onPatchConfig({plinthBarCount: count})}
                      className={`h-7 rounded border font-mono text-[11px] font-semibold transition-colors ${
                        plinthBarCount === count
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.08]'
                      }`}
                    >
                      {count}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="mb-1 block text-[10px] font-medium text-slate-400">
                  Thanh đố chống sâu
                </span>
                <div className="grid grid-cols-4 gap-1">
                  {[0, 2, 3, 4].map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => onPatchConfig({plinthCrossBraces: count})}
                      className={`h-7 rounded border font-mono text-[11px] font-semibold transition-colors ${
                        plinthCrossBraces === count
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.08]'
                      }`}
                    >
                      {count}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[10px] font-medium text-slate-400">
                  Chiều cao khung chân (mm)
                </label>
                <NumericInput
                  value={config.plinthHeight}
                  min={40}
                  max={250}
                  step={10}
                  onChange={(v) => onPatchConfig({plinthHeight: v})}
                  className="h-7 w-full rounded border border-white/[0.09] bg-[#151924] px-2 font-mono text-xs tabular-nums text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-medium text-slate-400">
                  Thụt lùi mặt trước (mm)
                </label>
                <NumericInput
                  value={plinthRecess}
                  min={0}
                  max={150}
                  step={5}
                  onChange={(v) => onPatchConfig({plinthRecess: v})}
                  className="h-7 w-full rounded border border-white/[0.09] bg-[#151924] px-2 font-mono text-xs tabular-nums text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-1.5 pt-0.5">
              <label className="flex cursor-pointer items-center justify-between rounded border border-white/[0.09] bg-[#151924] px-2 py-1.5">
                <span className="text-[11px] text-slate-300">
                  Đóng 2 thanh hông khung chân trái / phải (hộp kín)
                </span>
                <input
                  type="checkbox"
                  checked={
                    baseFrame.woodFrameMode === 'detachable_box' ||
                    baseFrame.woodSideRails
                  }
                  onChange={(e) =>
                    patchBaseFrame({woodSideRails: e.target.checked})
                  }
                  className="h-3.5 w-3.5 rounded border-white/[0.14] text-blue-400"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between rounded border border-white/[0.09] bg-[#151924] px-2 py-1.5">
                <span className="text-[11px] text-slate-300">
                  Tạo lỗ định vị CNC gắn khung chân vào đáy tủ
                </span>
                <input
                  type="checkbox"
                  checked={baseFrame.attachToCarcass}
                  onChange={(e) =>
                    patchBaseFrame({attachToCarcass: e.target.checked})
                  }
                  className="h-3.5 w-3.5 rounded border-white/[0.14] text-blue-400"
                />
              </label>
            </div>
          </div>
        )}

        {hasPlasticLegs && (
          <div className="rounded-md border border-white/[0.09] bg-[#10141E] p-2.5 space-y-2.5">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <span className="mb-1 block text-[10px] font-medium text-slate-400">
                  Số hàng chân theo chiều rộng
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {([2, 3, 4] as const).map((cols) => (
                    <button
                      key={cols}
                      type="button"
                      onClick={() => patchBaseFrame({plasticLegCols: cols})}
                      className={`h-7 rounded border font-mono text-[10px] font-semibold transition-colors ${
                        baseFrame.plasticLegCols === cols
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.08]'
                      }`}
                    >
                      {cols * 2} chân
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-medium text-slate-400">
                  Chiều cao chân tăng (mm)
                </label>
                <NumericInput
                  value={config.plinthHeight}
                  min={60}
                  max={220}
                  step={10}
                  onChange={(v) => onPatchConfig({plinthHeight: v})}
                  className="h-7 w-full rounded border border-white/[0.09] bg-[#151924] px-2 font-mono text-xs tabular-nums text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[10px] font-medium text-slate-400">
                  Thụt trước (mm)
                </label>
                <NumericInput
                  value={baseFrame.plasticLegFrontSetback}
                  min={35}
                  max={160}
                  step={5}
                  onChange={(v) =>
                    patchBaseFrame({plasticLegFrontSetback: v})
                  }
                  className="h-7 w-full rounded border border-white/[0.09] bg-[#151924] px-1.5 font-mono text-xs tabular-nums text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-medium text-slate-400">
                  Thụt sau (mm)
                </label>
                <NumericInput
                  value={baseFrame.plasticLegBackSetback}
                  min={35}
                  max={160}
                  step={5}
                  onChange={(v) => patchBaseFrame({plasticLegBackSetback: v})}
                  className="h-7 w-full rounded border border-white/[0.09] bg-[#151924] px-1.5 font-mono text-xs tabular-nums text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-medium text-slate-400">
                  Ø Trụ chân (mm)
                </label>
                <NumericInput
                  value={baseFrame.plasticLegDiameter}
                  min={28}
                  max={56}
                  step={2}
                  onChange={(v) => patchBaseFrame({plasticLegDiameter: v})}
                  className="h-7 w-full rounded border border-white/[0.09] bg-[#151924] px-1.5 font-mono text-xs tabular-nums text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-1.5 pt-0.5">
              <label className="flex cursor-pointer items-center justify-between rounded border border-white/[0.09] bg-[#151924] px-2 py-1.5">
                <span className="text-[11px] text-slate-300">
                  Kẹp tấm len che mặt trước chân nhựa (ngàm cài)
                </span>
                <input
                  type="checkbox"
                  checked={baseFrame.plasticFrontKickplate}
                  onChange={(e) =>
                    patchBaseFrame({plasticFrontKickplate: e.target.checked})
                  }
                  className="h-3.5 w-3.5 rounded border-white/[0.14] text-blue-400"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between rounded border border-white/[0.09] bg-[#151924] px-2 py-1.5">
                <span className="text-[11px] text-slate-300">
                  Tạo lỗ bắt đế chân nhựa (4 lỗ Ø4 / chân) vào đáy tủ
                </span>
                <input
                  type="checkbox"
                  checked={baseFrame.attachToCarcass}
                  onChange={(e) =>
                    patchBaseFrame({attachToCarcass: e.target.checked})
                  }
                  className="h-3.5 w-3.5 rounded border-white/[0.14] text-blue-400"
                />
              </label>
            </div>
          </div>
        )}
      </div>

      {/* 3. Back Panel Construction (Lùa rãnh / Chành hèm / Phủ trái / Phủ phải / 4 cạnh độc lập) */}
      <div className="space-y-2.5 border-t border-white/[0.09] pt-3.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold text-slate-100">
            Kỹ thuật lắp Hậu (Chành hèm / Phủ trái – phải / Rãnh)
          </h4>
          {!hasBack && (
            <span className="text-[10px] font-medium text-amber-400">
              Đang tắt hậu (chọn kiểu để tự bật)
            </span>
          )}
        </div>

        <div className={`space-y-2.5 ${!hasBack ? 'opacity-70' : ''}`}>
          <div className="grid grid-cols-3 gap-1.5">
            {BACK_PRESET_OPTIONS.map((p) => {
              const active = hasBack && activeBackPreset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectBackPreset(p.id)}
                  className={`rounded-md border px-2 py-1.5 text-left transition-colors ${
                    active
                      ? 'border-blue-600 bg-blue-500/15 text-blue-200'
                      : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="text-[11px] font-semibold truncate">
                    {p.label}
                  </div>
                  <div className="text-[9px] text-slate-400 truncate">
                    {p.desc}
                  </div>
                </button>
              );
            })}
          </div>

          {/* 4-Edge Individual Back Mount Overrides */}
          <div className="rounded-md border border-white/[0.09] bg-[#10141E] p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-200">
                Can thiệp độc lập từng cạnh hậu
              </span>
              {activeBackPreset === 'custom' && hasBack && (
                <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                  Tùy biến 4 cạnh
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  {key: 'left', label: 'Cạnh trái'},
                  {key: 'right', label: 'Cạnh phải'},
                  {key: 'top', label: 'Cạnh trên'},
                  {key: 'bottom', label: 'Cạnh dưới'},
                ] as {key: keyof BackEdgeConfig; label: string}[]
              ).map((edge) => (
                <div key={edge.key} className="flex items-center gap-1.5">
                  <span className="w-16 shrink-0 text-[11px] text-slate-400">
                    {edge.label}
                  </span>
                  <select
                    value={backEdges[edge.key]}
                    onChange={(e) =>
                      handleChangeSingleBackEdge(
                        edge.key,
                        e.target.value as BackEdgeMode,
                      )
                    }
                    className="h-7 flex-1 rounded border border-white/[0.09] bg-[#151924] px-1.5 text-[11px] font-medium text-slate-100"
                  >
                    {BACK_EDGE_MODES.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
            {hasBack && (
              <div className="border-t border-white/[0.08] pt-1.5 text-[10px] text-slate-400">
                Mặt phẳng hậu:{' '}
                <span className="font-mono font-semibold text-slate-200">
                  {backPlane.backRearOffset > 0
                    ? `Lùi ${backPlane.backRearOffset}mm từ mép sau`
                    : 'Sát mép sau thùng (0mm)'}
                </span>
                {backPlane.usesOverlay && (
                  <span>
                    {' '}
                    · Cạnh phủ tự trừ sâu hồi/nóc/đáy{' '}
                    <span className="font-mono font-semibold">
                      {backPlane.overlayTrimBack}mm
                    </span>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Groove & Rabbet Technical Mill Depths */}
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block text-[10px] font-medium text-slate-400">
                Sâu chành hèm (mm)
              </label>
              <NumericInput
                value={config.rabbetDepth ?? 10}
                min={4}
                max={Math.max(5, config.boardThickness - 3)}
                step={1}
                onChange={(v) => onPatchConfig({rabbetDepth: v})}
                className={`h-7 w-full rounded border px-2 font-mono text-xs tabular-nums ${
                  usesRabbet
                    ? 'border-blue-400/60/50 bg-[#151924] text-slate-100'
                    : 'border-white/[0.09] bg-[#121620] text-slate-400'
                }`}
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-medium text-slate-400">
                Lùi rãnh hậu (mm)
              </label>
              <NumericInput
                value={config.backInset}
                min={0}
                max={40}
                step={1}
                onChange={(v) => onPatchConfig({backInset: v})}
                className={`h-7 w-full rounded border px-2 font-mono text-xs tabular-nums ${
                  usesBackInset
                    ? 'border-blue-400/60/50 bg-[#151924] text-slate-100'
                    : 'border-white/[0.09] bg-[#121620] text-slate-400'
                }`}
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-medium text-slate-400">
                Sâu phay rãnh (mm)
              </label>
              <NumericInput
                value={config.grooveDepth}
                min={4}
                max={12}
                step={1}
                onChange={(v) => onPatchConfig({grooveDepth: v})}
                className={`h-7 w-full rounded border px-2 font-mono text-xs tabular-nums ${
                  usesGroove
                    ? 'border-blue-400/60/50 bg-[#151924] text-slate-100'
                    : 'border-white/[0.09] bg-[#121620] text-slate-400'
                }`}
              />
            </div>
          </div>
        </div>
      </div>

      {/* 4. Nẹp gia giảm 3 bên & Len nóc trần tích hợp TRONG không gian tủ */}
      <div className="space-y-2.5 border-t border-white/[0.09] pt-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-semibold text-slate-100">
              Nẹp gia giảm 3 bên & Len nóc (tích hợp trong W×H)
            </h4>
            {anyScribeEnabled && (
              <div className="mt-0.5 font-mono text-[10px] text-blue-400">
                Thùng lọt: {Math.round(env.carcassW)} × {Math.round(env.carcassH)} mm · Nằm gọn trong {config.width} × {config.height} mm
              </div>
            )}
          </div>
          {anyScribeEnabled && (
            <button
              type="button"
              onClick={() =>
                patchScribe({
                  leftEnabled: false,
                  rightEnabled: false,
                  topEnabled: false,
                })
              }
              className="shrink-0 text-[10px] font-medium text-slate-400 hover:text-red-400"
            >
              Tắt tất cả
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {/* Left wall scribe */}
          <div
            className={`rounded-md border p-2 transition-colors ${
              scribe.leftEnabled
                ? 'border-blue-400/60 bg-blue-500/12'
                : 'border-white/[0.09] bg-[#151924]'
            }`}
          >
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={scribe.leftEnabled}
                onChange={(e) => patchScribe({leftEnabled: e.target.checked})}
                className="h-3.5 w-3.5 rounded border-white/[0.14] text-blue-400"
              />
              <span className="text-[11px] font-semibold text-slate-200">
                Nẹp trái
              </span>
            </label>
            <div className="mt-1.5 flex items-center gap-1">
              <NumericInput
                value={scribe.leftWidth}
                min={15}
                max={300}
                step={5}
                onChange={(v) =>
                  patchScribe({leftWidth: v, leftEnabled: true})
                }
                className="h-7 w-full rounded border border-white/[0.09] bg-[#151924] px-1.5 font-mono text-xs tabular-nums text-slate-100"
              />
              <span className="text-[10px] text-slate-400">mm</span>
            </div>
          </div>

          {/* Right wall scribe */}
          <div
            className={`rounded-md border p-2 transition-colors ${
              scribe.rightEnabled
                ? 'border-blue-400/60 bg-blue-500/12'
                : 'border-white/[0.09] bg-[#151924]'
            }`}
          >
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={scribe.rightEnabled}
                onChange={(e) => patchScribe({rightEnabled: e.target.checked})}
                className="h-3.5 w-3.5 rounded border-white/[0.14] text-blue-400"
              />
              <span className="text-[11px] font-semibold text-slate-200">
                Nẹp phải
              </span>
            </label>
            <div className="mt-1.5 flex items-center gap-1">
              <NumericInput
                value={scribe.rightWidth}
                min={15}
                max={300}
                step={5}
                onChange={(v) =>
                  patchScribe({rightWidth: v, rightEnabled: true})
                }
                className="h-7 w-full rounded border border-white/[0.09] bg-[#151924] px-1.5 font-mono text-xs tabular-nums text-slate-100"
              />
              <span className="text-[10px] text-slate-400">mm</span>
            </div>
          </div>

          {/* Top ceiling fascia / Len nóc */}
          <div
            className={`rounded-md border p-2 transition-colors ${
              scribe.topEnabled
                ? 'border-blue-400/60 bg-blue-500/12'
                : 'border-white/[0.09] bg-[#151924]'
            }`}
          >
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={scribe.topEnabled}
                onChange={(e) => patchScribe({topEnabled: e.target.checked})}
                className="h-3.5 w-3.5 rounded border-white/[0.14] text-blue-400"
              />
              <span className="text-[11px] font-semibold text-slate-200">
                Len nóc
              </span>
            </label>
            <div className="mt-1.5 flex items-center gap-1">
              <NumericInput
                value={scribe.topHeight}
                min={20}
                max={400}
                step={10}
                onChange={(v) => patchScribe({topHeight: v, topEnabled: true})}
                className="h-7 w-full rounded border border-white/[0.09] bg-[#151924] px-1.5 font-mono text-xs tabular-nums text-slate-100"
              />
              <span className="text-[10px] text-slate-400">mm</span>
            </div>
          </div>
        </div>

        {anyScribeEnabled && (
          <div className="rounded-md border border-white/[0.09] bg-[#10141E] p-2.5 space-y-2.5">
            {/* Edge Cover Mode: Full Overlay / Half Overlay / None */}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[10px] font-medium text-slate-400">
                  Chế độ phủ cạnh hồi / nóc
                </span>
                <span className="text-[9px] text-slate-400">
                  {
                    SCRIBE_COVER_OPTIONS.find(
                      (o) => o.value === scribe.edgeCoverMode,
                    )?.desc
                  }
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {SCRIBE_COVER_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => patchScribe({edgeCoverMode: opt.value})}
                    className={`h-7 rounded border px-1.5 text-[11px] font-medium transition-colors ${
                      scribe.edgeCoverMode === opt.value
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] font-medium text-slate-400">
                Vị trí mặt trước nẹp & len nóc
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => patchScribe({frontSetback: 0})}
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                    scribe.frontSetback === 0
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.08]'
                  }`}
                >
                  Bằng thùng
                </button>
                <button
                  type="button"
                  onClick={() => patchScribe({frontSetback: doorFlushSetback})}
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                    scribe.frontSetback === doorFlushSetback
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.08]'
                  }`}
                >
                  Bằng cánh
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[10px] font-medium text-slate-400">
                  Lùi mặt trước (mm, âm = nhô ra)
                </label>
                <NumericInput
                  value={scribe.frontSetback}
                  min={-(config.boardThickness + 6)}
                  max={150}
                  step={1}
                  onChange={(v) => patchScribe({frontSetback: v})}
                  className="h-7 w-full rounded border border-white/[0.09] bg-[#151924] px-2 font-mono text-xs tabular-nums text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-medium text-slate-400">
                  Vật liệu nẹp & len nóc
                </label>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => patchScribe({matchFrontMaterial: true})}
                    className={`h-7 rounded border text-[10px] font-medium ${
                      scribe.matchFrontMaterial
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    Màu cánh
                  </button>
                  <button
                    type="button"
                    onClick={() => patchScribe({matchFrontMaterial: false})}
                    className={`h-7 rounded border text-[10px] font-medium ${
                      !scribe.matchFrontMaterial
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    Màu thùng
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 5. Chi tiết chặn cánh chuyên sâu (Deep Door Stopper Strips) */}
      <div className="border-t border-white/[0.09] pt-3.5">
        <DoorStopperControls
          config={config}
          onPatchConfig={onPatchConfig}
          projectMaterials={projectMaterials}
        />
      </div>

      {/* 6. Khấu ván giao nhau & Khử góc dao CNC (Dogbone / T-Bone) */}
      <div className="space-y-2.5 border-t border-white/[0.09] pt-3.5">
        <label className="flex cursor-pointer items-center justify-between">
          <div>
            <h4 className="text-xs font-semibold text-slate-100">
              Khấu ván giao nhau & Khử góc dao CNC
            </h4>
            <p className="text-[10px] text-slate-400">
              Tự phát hiện các tấm giao cắt trực giao, khấu ngàm nửa chiều dày & khử bán kính dao
            </p>
          </div>
          <input
            type="checkbox"
            checked={notchCfg.enabled}
            onChange={(e) => patchNotchCfg({enabled: e.target.checked})}
            className="h-4 w-4 rounded border-white/[0.14] text-blue-400"
          />
        </label>

        {notchCfg.enabled && (
          <div className="rounded-md border border-white/[0.09] bg-[#10141E] p-2.5 space-y-2.5">
            <div>
              <span className="mb-1 block text-[10px] font-medium text-slate-400">
                Kiểu khử góc trong (Corner Relief)
              </span>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    {id: 'dogbone', label: 'Tai chó (Dogbone)'},
                    {id: 'tbone', label: 'Chữ T (T-Bone)'},
                    {id: 'none', label: 'Góc vuông'},
                  ] as {id: NotchCornerRelief; label: string}[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => patchNotchCfg({cornerRelief: opt.id})}
                    className={`rounded border px-1.5 py-1 text-[10px] font-medium transition-colors ${
                      notchCfg.cornerRelief === opt.id
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[10px] font-medium text-slate-400">
                  Đường kính dao phay Ø (mm)
                </label>
                <div className="grid grid-cols-4 gap-1">
                  {[4, 6, 8, 10].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => patchNotchCfg({toolDiameterMm: d})}
                      className={`h-7 rounded border font-mono text-[11px] font-semibold transition-colors ${
                        notchCfg.toolDiameterMm === d
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.08]'
                      }`}
                    >
                      Ø{d}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-medium text-slate-400">
                  Khe hở lắp ghép (mm)
                </label>
                <NumericInput
                  value={notchCfg.clearanceMm}
                  min={0}
                  max={2}
                  step={0.1}
                  onChange={(v) => patchNotchCfg({clearanceMm: v})}
                  className="h-7 w-full rounded border border-white/[0.09] bg-[#151924] px-2 font-mono text-xs tabular-nums text-slate-100"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// =============================================================================
// FUNCTIONAL PANEL BUILDER (Add & Customize Individual Panels Inside Any Frame)
// =============================================================================

interface CustomPanelsEditorProps {
  config: CabinetConfig;
  projectMaterials: ProjectMaterial[];
  onChangeCustomPanels: (next: CustomFunctionalPanel[]) => void;
  onSelectLocalPanel?: (localId: string) => void;
}

const KIND_META: Record<
  CustomPanelKind,
  {label: string; short: string; icon: React.ReactNode}
> = {
  horizontal_shelf: {
    label: 'Đợt ngang',
    short: 'Đợt',
    icon: <Rows3 className="h-3.5 w-3.5" />,
  },
  vertical_divider: {
    label: 'Vách đứng',
    short: 'Vách',
    icon: <SeparatorVertical className="h-3.5 w-3.5" />,
  },
  stretcher_rail: {
    label: 'Thanh giằng',
    short: 'Giằng',
    icon: <SquareSplitHorizontal className="h-3.5 w-3.5" />,
  },
  front_filler: {
    label: 'Đố mặt / Che khe',
    short: 'Đố mặt',
    icon: <Layers className="h-3.5 w-3.5" />,
  },
  side_cladding: {
    label: 'Ốp hồi ngoài',
    short: 'Ốp hồi',
    icon: <PanelLeft className="h-3.5 w-3.5" />,
  },
};

export const CustomPanelsEditor: React.FC<CustomPanelsEditorProps> = ({
  config,
  projectMaterials,
  onChangeCustomPanels,
  onSelectLocalPanel,
}) => {
  const list = config.customPanels ?? [];
  const W = config.width;
  const H = config.height;
  const D = config.depth;
  const plinthH = config.customShell?.plinth === false ? 0 : config.plinthHeight;

  const createPanel = (kind: CustomPanelKind): CustomFunctionalPanel => {
    const id = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const countOfKind = list.filter((p) => p.kind === kind).length + 1;

    if (kind === 'horizontal_shelf') {
      const stepY = Math.round(
        plinthH + ((H - plinthH) * Math.min(0.82, 0.25 + (countOfKind - 1) * 0.22)),
      );
      return {
        id,
        name: `Đợt ngang #${countOfKind}`,
        kind,
        xStartMm: 0,
        spanWidthMm: 0, // auto fit
        yStartMm: Math.min(H - 60, Math.max(plinthH + 60, stepY)),
        spanHeightMm: 0,
        depthMm: 0, // auto fit
        frontSetbackMm: 10,
      };
    }
    if (kind === 'vertical_divider') {
      const posX = Math.round(
        (W * Math.min(0.8, 0.5 / Math.max(1, countOfKind * 0.6))) -
          config.boardThickness / 2,
      );
      return {
        id,
        name: `Vách đứng #${countOfKind}`,
        kind,
        xStartMm: Math.max(60, Math.min(W - 80, posX)),
        spanWidthMm: 0,
        yStartMm: plinthH,
        spanHeightMm: 0, // auto fit interior height
        depthMm: 0, // auto fit interior depth
        frontSetbackMm: 0,
      };
    }
    if (kind === 'stretcher_rail') {
      return {
        id,
        name: `Thanh giằng #${countOfKind}`,
        kind,
        xStartMm: 0,
        spanWidthMm: 0,
        yStartMm: Math.max(plinthH, H - 120),
        spanHeightMm: 90,
        depthMm: 0,
        frontSetbackMm: 0,
        anchor: countOfKind % 2 === 1 ? 'back' : 'front',
      };
    }
    if (kind === 'front_filler') {
      return {
        id,
        name: `Đố mặt #${countOfKind}`,
        kind,
        xStartMm: countOfKind % 2 === 1 ? 0 : Math.max(0, W - 70),
        spanWidthMm: 70,
        yStartMm: plinthH,
        spanHeightMm: Math.max(100, H - plinthH),
        depthMm: 0,
        frontSetbackMm: 0,
      };
    }
    // side_cladding
    const side = countOfKind % 2 === 1 ? 'left' : 'right';
    return {
      id,
      name: side === 'left' ? 'Tấm ốp hồi trái' : 'Tấm ốp hồi phải',
      kind,
      xStartMm: 0,
      spanWidthMm: 0,
      yStartMm: 0,
      spanHeightMm: H,
      depthMm: D + 18,
      frontSetbackMm: 0,
      anchor: side,
    };
  };

  const handleAdd = (kind: CustomPanelKind) => {
    const created = createPanel(kind);
    onChangeCustomPanels([...list, created]);
    onSelectLocalPanel?.(`custom_panel_${created.id}`);
  };

  const handleUpdate = (id: string, patch: Partial<CustomFunctionalPanel>) => {
    onChangeCustomPanels(
      list.map((p) => (p.id === id ? {...p, ...patch} : p)),
    );
  };

  const handleDuplicate = (item: CustomFunctionalPanel) => {
    const id = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const copy: CustomFunctionalPanel = {
      ...item,
      id,
      name: `${item.name} (sao)`,
      yStartMm:
        item.kind === 'horizontal_shelf'
          ? Math.min(H - 60, item.yStartMm + 250)
          : item.yStartMm,
      xStartMm:
        item.kind === 'vertical_divider'
          ? Math.min(W - 80, item.xStartMm + 200)
          : item.xStartMm,
    };
    onChangeCustomPanels([...list, copy]);
  };

  const handleDelete = (id: string) => {
    onChangeCustomPanels(list.filter((p) => p.id !== id));
  };

  return (
    <div className="space-y-3">
      <div>
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold text-slate-100">
            Thêm từng tấm chức năng ({list.length})
          </h4>
          {list.length > 0 && (
            <button
              type="button"
              onClick={() => onChangeCustomPanels([])}
              className="text-[10px] font-medium text-red-400 hover:underline"
            >
              Xóa hết tấm phụ
            </button>
          )}
        </div>
        <p className="mt-0.5 text-[11px] text-slate-400">
          Chèn từng tấm với tọa độ chính xác (mm) vào khung trống hoặc bổ sung vào bất kỳ thùng tủ nào.
        </p>
      </div>

      {/* Quick-add buttons for 5 functional panel types */}
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {(Object.keys(KIND_META) as CustomPanelKind[]).map((kind) => {
          const meta = KIND_META[kind];
          return (
            <button
              key={kind}
              type="button"
              onClick={() => handleAdd(kind)}
              className="flex items-center justify-center gap-1 rounded-md border border-blue-500/35 bg-blue-500/15 px-2 py-1.5 text-[11px] font-semibold text-blue-300 hover:bg-blue-500/25 transition-colors"
            >
              <Plus className="h-3 w-3 shrink-0" />
              <span className="truncate">{meta.label}</span>
            </button>
          );
        })}
      </div>

      {/* Added Functional Panels List */}
      {list.length === 0 ? (
        <div className="rounded-lg border border-dashed border-white/[0.14] bg-[#10141E] px-3 py-4 text-center">
          <div className="text-xs font-medium text-slate-300">
            Chưa có tấm chức năng tùy chỉnh nào
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400">
            Bấm các nút phía trên để chèn đợt ngang, vách đứng, thanh giằng, đố mặt hoặc tấm ốp hồi.
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {list.map((cp) => {
            const meta = KIND_META[cp.kind];
            return (
              <div
                key={cp.id}
                onClick={() => onSelectLocalPanel?.(`custom_panel_${cp.id}`)}
                className="rounded-lg border border-white/[0.09] bg-[#151924] p-2.5 space-y-2 hover:border-blue-400/60/50 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <span className="flex h-6 px-1.5 shrink-0 items-center gap-1 rounded bg-[#1B1F2B] text-[10px] font-semibold text-slate-300">
                      {meta.icon}
                      <span>{meta.short}</span>
                    </span>
                    <input
                      type="text"
                      value={cp.name}
                      onChange={(e) =>
                        handleUpdate(cp.id, {name: e.target.value})
                      }
                      className="h-6 min-w-0 flex-1 rounded border border-transparent px-1.5 text-xs font-semibold text-slate-100 hover:border-white/[0.09] focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      title="Nhân bản tấm này"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDuplicate(cp);
                      }}
                      className="rounded p-1 text-slate-400 hover:bg-white/[0.08] hover:text-slate-100"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Xóa tấm này"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(cp.id);
                      }}
                      className="rounded p-1 text-slate-400 hover:bg-red-500/20 hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Coordinates & Sizes per Panel Kind */}
                <div className="grid grid-cols-3 gap-1.5">
                  {cp.kind === 'horizontal_shelf' && (
                    <>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Cao độ Y (mm)
                        </label>
                        <NumericInput
                          value={cp.yStartMm}
                          min={0}
                          max={H - 20}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {yStartMm: v})}
                          className="h-7 w-full rounded border border-white/[0.09] px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          X bắt đầu (mm)
                        </label>
                        <NumericInput
                          value={cp.xStartMm}
                          min={0}
                          max={W - 40}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {xStartMm: v})}
                          className="h-7 w-full rounded border border-white/[0.09] px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Rộng (0=auto)
                        </label>
                        <NumericInput
                          value={cp.spanWidthMm}
                          min={0}
                          max={W}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {spanWidthMm: v})}
                          className="h-7 w-full rounded border border-white/[0.09] px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Sâu (0=auto)
                        </label>
                        <NumericInput
                          value={cp.depthMm}
                          min={0}
                          max={D}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {depthMm: v})}
                          className="h-7 w-full rounded border border-white/[0.09] px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Lùi mặt trước
                        </label>
                        <NumericInput
                          value={cp.frontSetbackMm}
                          min={0}
                          max={D - 60}
                          step={5}
                          onChange={(v) =>
                            handleUpdate(cp.id, {frontSetbackMm: v})
                          }
                          className="h-7 w-full rounded border border-white/[0.09] px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                    </>
                  )}

                  {cp.kind === 'vertical_divider' && (
                    <>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Vị trí X (mm)
                        </label>
                        <NumericInput
                          value={cp.xStartMm}
                          min={0}
                          max={W - 20}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {xStartMm: v})}
                          className="h-7 w-full rounded border border-white/[0.09] px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Y bắt đầu (mm)
                        </label>
                        <NumericInput
                          value={cp.yStartMm}
                          min={0}
                          max={H - 40}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {yStartMm: v})}
                          className="h-7 w-full rounded border border-white/[0.09] px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Cao (0=auto)
                        </label>
                        <NumericInput
                          value={cp.spanHeightMm}
                          min={0}
                          max={H}
                          step={10}
                          onChange={(v) =>
                            handleUpdate(cp.id, {spanHeightMm: v})
                          }
                          className="h-7 w-full rounded border border-white/[0.09] px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Sâu (0=auto)
                        </label>
                        <NumericInput
                          value={cp.depthMm}
                          min={0}
                          max={D}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {depthMm: v})}
                          className="h-7 w-full rounded border border-white/[0.09] px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Lùi mặt trước
                        </label>
                        <NumericInput
                          value={cp.frontSetbackMm}
                          min={0}
                          max={D - 60}
                          step={5}
                          onChange={(v) =>
                            handleUpdate(cp.id, {frontSetbackMm: v})
                          }
                          className="h-7 w-full rounded border border-white/[0.09] px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                    </>
                  )}

                  {cp.kind === 'stretcher_rail' && (
                    <>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Cao độ Y (mm)
                        </label>
                        <NumericInput
                          value={cp.yStartMm}
                          min={0}
                          max={H - 40}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {yStartMm: v})}
                          className="h-7 w-full rounded border border-white/[0.09] px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Bản cao (mm)
                        </label>
                        <NumericInput
                          value={cp.spanHeightMm || 90}
                          min={40}
                          max={400}
                          step={10}
                          onChange={(v) =>
                            handleUpdate(cp.id, {spanHeightMm: v})
                          }
                          className="h-7 w-full rounded border border-white/[0.09] px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Vị trí Z
                        </label>
                        <select
                          value={cp.anchor ?? 'front'}
                          onChange={(e) =>
                            handleUpdate(cp.id, {
                              anchor: e.target.value as 'front' | 'back' | 'center',
                            })
                          }
                          className="h-7 w-full rounded border border-white/[0.09] bg-[#151924] px-1 text-[11px]"
                        >
                          <option value="front">Mặt trước</option>
                          <option value="back">Sát hậu</option>
                          <option value="center">Giữa thùng</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          X bắt đầu
                        </label>
                        <NumericInput
                          value={cp.xStartMm}
                          min={0}
                          max={W - 40}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {xStartMm: v})}
                          className="h-7 w-full rounded border border-white/[0.09] px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Rộng (0=auto)
                        </label>
                        <NumericInput
                          value={cp.spanWidthMm}
                          min={0}
                          max={W}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {spanWidthMm: v})}
                          className="h-7 w-full rounded border border-white/[0.09] px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                    </>
                  )}

                  {cp.kind === 'front_filler' && (
                    <>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          X bắt đầu
                        </label>
                        <NumericInput
                          value={cp.xStartMm}
                          min={0}
                          max={W - 30}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {xStartMm: v})}
                          className="h-7 w-full rounded border border-white/[0.09] px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Rộng (mm)
                        </label>
                        <NumericInput
                          value={cp.spanWidthMm || 70}
                          min={30}
                          max={W}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {spanWidthMm: v})}
                          className="h-7 w-full rounded border border-white/[0.09] px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Y bắt đầu
                        </label>
                        <NumericInput
                          value={cp.yStartMm}
                          min={0}
                          max={H - 40}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {yStartMm: v})}
                          className="h-7 w-full rounded border border-white/[0.09] px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Cao (0=auto)
                        </label>
                        <NumericInput
                          value={cp.spanHeightMm}
                          min={0}
                          max={H}
                          step={10}
                          onChange={(v) =>
                            handleUpdate(cp.id, {spanHeightMm: v})
                          }
                          className="h-7 w-full rounded border border-white/[0.09] px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Lùi trước
                        </label>
                        <NumericInput
                          value={cp.frontSetbackMm}
                          min={0}
                          max={D - 20}
                          step={5}
                          onChange={(v) =>
                            handleUpdate(cp.id, {frontSetbackMm: v})
                          }
                          className="h-7 w-full rounded border border-white/[0.09] px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                    </>
                  )}

                  {cp.kind === 'side_cladding' && (
                    <>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Bên ốp
                        </label>
                        <select
                          value={cp.anchor === 'right' ? 'right' : 'left'}
                          onChange={(e) =>
                            handleUpdate(cp.id, {
                              anchor: e.target.value as 'left' | 'right',
                            })
                          }
                          className="h-7 w-full rounded border border-white/[0.09] bg-[#151924] px-1 text-[11px]"
                        >
                          <option value="left">Ốp hồi trái</option>
                          <option value="right">Ốp hồi phải</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Cao (0=H)
                        </label>
                        <NumericInput
                          value={cp.spanHeightMm}
                          min={0}
                          max={H + 100}
                          step={10}
                          onChange={(v) =>
                            handleUpdate(cp.id, {spanHeightMm: v})
                          }
                          className="h-7 w-full rounded border border-white/[0.09] px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Sâu (0=D+18)
                        </label>
                        <NumericInput
                          value={cp.depthMm}
                          min={0}
                          max={D + 120}
                          step={5}
                          onChange={(v) => handleUpdate(cp.id, {depthMm: v})}
                          className="h-7 w-full rounded border border-white/[0.09] px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                    </>
                  )}

                  {/* Thickness override (shared) */}
                  <div>
                    <label className="mb-0.5 block text-[10px] text-slate-400">
                      Dày ván (mm)
                    </label>
                    <select
                      value={cp.thicknessOverride ?? 0}
                      onChange={(e) =>
                        handleUpdate(cp.id, {
                          thicknessOverride: Number(e.target.value) || undefined,
                        })
                      }
                      className="h-7 w-full rounded border border-white/[0.09] bg-[#151924] px-1 font-mono text-[11px]"
                    >
                      <option value={0}>Theo tủ ({config.boardThickness})</option>
                      <option value={9}>9 mm</option>
                      <option value={15}>15 mm</option>
                      <option value={17}>17 mm</option>
                      <option value={18}>18 mm</option>
                      <option value={25}>25 mm</option>
                    </select>
                  </div>
                </div>

                {/* Material selector for this panel */}
                <div className="flex items-center gap-2 pt-0.5">
                  <span className="text-[10px] text-slate-400 shrink-0">
                    Vật liệu:
                  </span>
                  <select
                    value={cp.materialId ?? ''}
                    onChange={(e) =>
                      handleUpdate(cp.id, {
                        materialId: e.target.value || undefined,
                      })
                    }
                    className="h-6 flex-1 rounded border border-white/[0.09] bg-[#121620] px-1.5 text-[11px] text-slate-200"
                  >
                    <option value="">Mặc định của thùng tủ</option>
                    {projectMaterials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.shortLabel} ({m.code} · {m.thickness}mm)
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface DoorStopperControlsProps {
  config: CabinetConfig;
  onPatchConfig: (patch: Partial<CabinetConfig>) => void;
  projectMaterials?: ProjectMaterial[];
}

export const DoorStopperControls: React.FC<DoorStopperControlsProps> = ({
  config,
  onPatchConfig,
  projectMaterials = [],
}) => {
  const doorStopper: DoorStopperConfig = {
    ...DEFAULT_DOOR_STOPPER,
    ...(config.doorStopper ?? {}),
  };
  const patchDoorStopper = (partial: Partial<DoorStopperConfig>) => {
    onPatchConfig({
      doorStopper: {
        ...doorStopper,
        ...partial,
      },
    });
  };

  const activeSides = resolveDoorStopperSides(doorStopper);
  const effSetback = resolveDoorStopperEffectiveSetback(
    doorStopper,
    config.boardThickness,
  );
  const colList = config.columns ?? [];
  const activeBayCount = Math.max(1, colList.length);
  const activeScope: DoorStopperScope = doorStopper.scope ?? 'all_bays';
  const selectedBays = doorStopper.targetBayIndices ?? [];

  const handleToggleSide = (sideKey: keyof DoorStopperSidesMask) => {
    const nextSides: DoorStopperSidesMask = {
      ...activeSides,
      [sideKey]: !activeSides[sideKey],
    };
    patchDoorStopper({
      placement: 'custom',
      customSides: nextSides,
    });
  };

  const handleSelectPreset = (p: DoorStopperPlacement) => {
    if (p === 'custom') {
      patchDoorStopper({
        placement: 'custom',
        customSides: {...activeSides},
      });
      return;
    }
    const mask = resolveDoorStopperSides({...doorStopper, placement: p});
    patchDoorStopper({
      placement: p,
      customSides: mask,
    });
  };

  const handleToggleTargetBay = (bayIdx: number) => {
    const next = selectedBays.includes(bayIdx)
      ? selectedBays.filter((i) => i !== bayIdx)
      : [...selectedBays, bayIdx].sort((a, b) => a - b);
    patchDoorStopper({targetBayIndices: next});
  };

  return (
    <div className="space-y-2.5">
      <label className="flex cursor-pointer items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold text-slate-100">
            Thanh chặn cánh chuyên sâu (Chặn cánh lọt / Chống đập)
          </h4>
          <p className="text-[10px] text-slate-400">
            Tùy biến từng thanh, hướng lắp, đệm giảm chấn, tránh bản lề & đồng bộ CNC/Nesting
          </p>
        </div>
        <input
          type="checkbox"
          checked={doorStopper.enabled}
          onChange={(e) => patchDoorStopper({enabled: e.target.checked})}
          className="h-4 w-4 shrink-0 rounded border-white/[0.14] text-blue-400"
        />
      </label>

      {doorStopper.enabled && (
        <div className="space-y-3 rounded-md border border-white/[0.09] bg-[#10141E] p-2.5">
          {/* 1. Preset + Individual 5-bar toggle */}
          <div className="space-y-1.5">
            <span className="block text-[10px] font-semibold text-slate-300">
              1. Kiểu bố trí & Chọn từng thanh chặn
            </span>
            <div className="grid grid-cols-4 gap-1">
              {DOOR_STOPPER_PLACEMENTS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleSelectPreset(opt.value)}
                  className={`rounded border px-1.5 py-1 text-[10px] font-medium transition-colors ${
                    doorStopper.placement === opt.value
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.08]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-5 gap-1 pt-0.5">
              {DOOR_STOPPER_SIDE_LABELS.map((s) => {
                const checked = activeSides[s.key];
                return (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => handleToggleSide(s.key)}
                    className={`rounded border px-1 py-1 text-[9px] font-semibold transition-colors ${
                      checked
                        ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                        : 'border-white/[0.08] bg-[#151924] text-slate-400 hover:bg-white/[0.06]'
                    }`}
                  >
                    {checked ? '✓ ' : ''}
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Orientation & Auto Setback */}
          <div className="space-y-2 border-t border-white/[0.07] pt-2">
            <span className="block text-[10px] font-semibold text-slate-300">
              2. Tiết diện, hướng lắp & độ lùi chặn cánh
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  {
                    value: 'flat',
                    label: 'Bản đứng song song cánh',
                    desc: 'Chặn bề mặt rộng, thẩm mỹ cao',
                  },
                  {
                    value: 'edge',
                    label: 'Thanh gờ áp hồi / nóc',
                    desc: 'Nẹp gờ nằm ngang, bắt vít trực tiếp',
                  },
                ] as {
                  value: DoorStopperOrientation;
                  label: string;
                  desc: string;
                }[]
              ).map((o) => {
                const active = (doorStopper.orientation ?? 'flat') === o.value;
                return (
                  <button
                    key={o.value}
                    type="button"
                    onClick={() => patchDoorStopper({orientation: o.value})}
                    className={`rounded border px-2 py-1.5 text-left transition-colors ${
                      active
                        ? 'border-blue-500 bg-blue-500/15 text-blue-200'
                        : 'border-white/[0.09] bg-[#151924] text-slate-400 hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="text-[10px] font-semibold">{o.label}</div>
                    <div className="text-[9px] opacity-75">{o.desc}</div>
                  </button>
                );
              })}
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded border border-white/[0.08] bg-[#151924] px-2 py-1.5">
              <span className="text-[10px] font-medium text-slate-200">
                Tự động tính độ lùi theo dày cánh ({config.boardThickness}mm) + đệm giảm chấn
              </span>
              <input
                type="checkbox"
                checked={Boolean(doorStopper.autoSetbackByDoor)}
                onChange={(e) =>
                  patchDoorStopper({autoSetbackByDoor: e.target.checked})
                }
                className="h-3.5 w-3.5 rounded border-white/[0.15] text-blue-500"
              />
            </label>

            <div className="grid grid-cols-3 gap-1.5">
              <div>
                <label className="mb-0.5 block text-[9px] text-slate-400">
                  Bản rộng thanh (mm)
                </label>
                <NumericInput
                  value={doorStopper.widthMm}
                  min={15}
                  max={120}
                  step={2}
                  onChange={(v) => patchDoorStopper({widthMm: v})}
                  className="h-7 w-full rounded border border-white/[0.09] bg-[#151924] px-1.5 font-mono text-[11px] tabular-nums text-slate-100"
                />
              </div>
              <div>
                <label className="mb-0.5 block text-[9px] text-slate-400">
                  Dày ván (0=T)
                </label>
                <NumericInput
                  value={doorStopper.thicknessMm ?? 0}
                  min={0}
                  max={36}
                  step={1}
                  onChange={(v) => patchDoorStopper({thicknessMm: v})}
                  className="h-7 w-full rounded border border-white/[0.09] bg-[#151924] px-1.5 font-mono text-[11px] tabular-nums text-slate-100"
                />
              </div>
              <div>
                <label className="mb-0.5 block text-[9px] text-slate-400">
                  Đệm silicon (mm)
                </label>
                <NumericInput
                  value={doorStopper.bumperThicknessMm ?? 2}
                  min={0}
                  max={5}
                  step={0.5}
                  onChange={(v) => patchDoorStopper({bumperThicknessMm: v})}
                  className="h-7 w-full rounded border border-white/[0.09] bg-[#151924] px-1.5 font-mono text-[11px] tabular-nums text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="mb-0.5 block text-[9px] text-slate-400">
                  Lùi thủ công từ mép trước (mm)
                </label>
                <NumericInput
                  value={doorStopper.setbackMm}
                  min={0}
                  max={60}
                  step={1}
                  disabled={Boolean(doorStopper.autoSetbackByDoor)}
                  onChange={(v) => patchDoorStopper({setbackMm: v})}
                  className="h-7 w-full rounded border border-white/[0.09] bg-[#151924] px-1.5 font-mono text-[11px] tabular-nums text-slate-100 disabled:opacity-45"
                />
              </div>
              <div>
                <label className="mb-0.5 block text-[9px] text-slate-400">
                  Thụt đầu tránh bản lề (mm)
                </label>
                <NumericInput
                  value={doorStopper.hingeClearanceMm ?? 0}
                  min={0}
                  max={140}
                  step={5}
                  onChange={(v) => patchDoorStopper({hingeClearanceMm: v})}
                  className="h-7 w-full rounded border border-white/[0.09] bg-[#151924] px-1.5 font-mono text-[11px] tabular-nums text-slate-100"
                />
              </div>
            </div>

            <div className="rounded bg-blue-500/10 px-2 py-1 font-mono text-[10px] text-blue-300">
              Lùi thực tế mặt chặn: <strong>{effSetback} mm</strong>
              {doorStopper.autoSetbackByDoor
                ? ` (Cánh ${config.boardThickness}mm + Đệm ${doorStopper.bumperThicknessMm ?? 2}mm)`
                : ''}
              {(doorStopper.hingeClearanceMm ?? 0) > 0
                ? ` · Tránh bản lề ${doorStopper.hingeClearanceMm}mm`
                : ''}
            </div>
          </div>

          {/* 3. Scope, Material, Edge Banding & Joinery */}
          <div className="space-y-2 border-t border-white/[0.07] pt-2">
            <span className="block text-[10px] font-semibold text-slate-300">
              3. Phạm vi khoang, vật liệu & liên kết thanh chặn
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="mb-0.5 block text-[9px] text-slate-400">
                  Phạm vi áp dụng
                </label>
                <select
                  value={activeScope}
                  onChange={(e) =>
                    patchDoorStopper({
                      scope: e.target.value as DoorStopperScope,
                      targetBayIndices:
                        e.target.value === 'selected_bays' &&
                        selectedBays.length === 0
                          ? [0]
                          : selectedBays,
                    })
                  }
                  className="h-7 w-full rounded border border-white/[0.09] bg-[#151924] px-1.5 text-[10px] text-slate-100"
                >
                  <option value="all_bays">Tất cả khoang tủ</option>
                  <option value="doors_only">Chỉ khoang có cánh</option>
                  <option value="inset_only">Chỉ khoang cánh lọt lòng</option>
                  <option value="selected_bays">Chọn từng khoang cụ thể</option>
                </select>
              </div>
              <div>
                <label className="mb-0.5 block text-[9px] text-slate-400">
                  Liên kết thanh chặn
                </label>
                <select
                  value={doorStopper.joineryMode ?? 'screw'}
                  onChange={(e) =>
                    patchDoorStopper({
                      joineryMode: e.target.value as DoorStopperJoineryMode,
                    })
                  }
                  className="h-7 w-full rounded border border-white/[0.09] bg-[#151924] px-1.5 text-[10px] text-slate-100"
                >
                  <option value="screw">Vít giấu / Vít gỗ từ ngoài</option>
                  <option value="dowel">Chốt gỗ định vị Ø8</option>
                  <option value="cam">Cam liên kết Ø15</option>
                  <option value="glue_only">Keo ép / Bắn đinh ghim</option>
                </select>
              </div>
            </div>

            {activeScope === 'selected_bays' && (
              <div className="flex flex-wrap items-center gap-1">
                {Array.from({length: activeBayCount}).map((_, bIdx) => {
                  const picked = selectedBays.includes(bIdx);
                  return (
                    <button
                      key={bIdx}
                      type="button"
                      onClick={() => handleToggleTargetBay(bIdx)}
                      className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                        picked
                          ? 'border-blue-500 bg-blue-600 text-white'
                          : 'border-white/[0.1] bg-[#151924] text-slate-400'
                      }`}
                    >
                      Khoang {bIdx + 1}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="mb-0.5 block text-[9px] text-slate-400">
                  Vật liệu thanh chặn
                </label>
                <select
                  value={doorStopper.materialMode ?? 'carcass'}
                  onChange={(e) =>
                    patchDoorStopper({
                      materialMode: e.target
                        .value as DoorStopperMaterialMode,
                    })
                  }
                  className="h-7 w-full rounded border border-white/[0.09] bg-[#151924] px-1.5 text-[10px] text-slate-100"
                >
                  <option value="carcass">Đồng bộ ván thùng</option>
                  <option value="front">Đồng bộ màu cánh</option>
                  {projectMaterials.length > 0 && (
                    <option value="custom">Chọn mã ván riêng...</option>
                  )}
                </select>
              </div>
              {(doorStopper.materialMode ?? 'carcass') === 'custom' &&
                projectMaterials.length > 0 && (
                  <div>
                    <label className="mb-0.5 block text-[9px] text-slate-400">
                      Mã ván thanh chặn
                    </label>
                    <select
                      value={doorStopper.materialId ?? projectMaterials[0]?.id ?? ''}
                      onChange={(e) =>
                        patchDoorStopper({materialId: e.target.value})
                      }
                      className="h-7 w-full rounded border border-white/[0.09] bg-[#151924] px-1.5 text-[10px] text-slate-100"
                    >
                      {projectMaterials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.shortLabel} ({m.thickness}mm)
                        </option>
                      ))}
                    </select>
                  </div>
                )}
            </div>

            <div className="flex flex-col gap-1.5 pt-0.5">
              <label className="flex cursor-pointer items-center justify-between text-[10px] text-slate-300">
                <span>Dán chỉ mặt cạnh nhìn thấy của thanh chặn</span>
                <input
                  type="checkbox"
                  checked={doorStopper.edgeBandingFront !== false}
                  onChange={(e) =>
                    patchDoorStopper({edgeBandingFront: e.target.checked})
                  }
                  className="h-3.5 w-3.5 rounded border-white/[0.15] text-blue-500"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between text-[10px] text-slate-300">
                <span>Tự sinh thanh chặn cho cả ô chia / vùng cánh gộp</span>
                <input
                  type="checkbox"
                  checked={Boolean(doorStopper.applyToMergedZones)}
                  onChange={(e) =>
                    patchDoorStopper({applyToMergedZones: e.target.checked})
                  }
                  className="h-3.5 w-3.5 rounded border-white/[0.15] text-blue-500"
                />
              </label>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
