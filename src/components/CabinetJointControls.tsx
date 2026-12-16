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
import {BACK_PRESET_EDGES, resolveBackEdges} from '../engine/parametric';
import {
  BackEdgeConfig,
  BackEdgeMode,
  BackMountPreset,
  CabinetConfig,
  CustomFunctionalPanel,
  CustomPanelKind,
  HorizontalJointType,
  ProjectMaterial,
} from '../types/cabinet';

const JOINT_OPTIONS: {value: HorizontalJointType; label: string}[] = [
  {value: 'inset', label: 'Lọt 2 hồi'},
  {value: 'overlay', label: 'Phủ 2 hồi'},
  {value: 'overlay_left', label: 'Phủ trái'},
  {value: 'overlay_right', label: 'Phủ phải'},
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

interface CarcassJointControlsProps {
  config: CabinetConfig;
  onPatchConfig: (patch: Partial<CabinetConfig>) => void;
}

export const CarcassJointControls: React.FC<CarcassJointControlsProps> = ({
  config,
  onPatchConfig,
}) => {
  const topJoint: HorizontalJointType = config.topJoint ?? 'inset';
  const bottomJoint: HorizontalJointType = config.bottomJoint ?? 'inset';
  const backPreset: BackMountPreset = config.backMountPreset ?? 'groove';
  const backEdges = resolveBackEdges(config);
  const hasBack = config.customShell?.back ?? true;

  const handleSelectBackPreset = (preset: Exclude<BackMountPreset, 'custom'>) => {
    onPatchConfig({
      backMountPreset: preset,
      backEdges: {...BACK_PRESET_EDGES[preset]},
    });
  };

  const handleChangeSingleBackEdge = (
    edge: keyof BackEdgeConfig,
    mode: BackEdgeMode,
  ) => {
    const nextEdges: BackEdgeConfig = {
      ...backEdges,
      [edge]: mode,
    };
    onPatchConfig({
      backMountPreset: 'custom',
      backEdges: nextEdges,
    });
  };

  const usesGroove =
    backEdges.left === 'groove' ||
    backEdges.right === 'groove' ||
    backEdges.top === 'groove' ||
    backEdges.bottom === 'groove';
  const usesRabbet =
    backEdges.left === 'rabbet' ||
    backEdges.right === 'rabbet' ||
    backEdges.top === 'rabbet' ||
    backEdges.bottom === 'rabbet';

  return (
    <div className="space-y-4">
      {/* Top & Bottom Joint Construction (Nóc lọt / Nóc phủ / Đáy lọt / Đáy phủ) */}
      <div className="space-y-2.5">
        <h4 className="text-xs font-semibold text-slate-900">
          Liên kết Nóc & Đáy với Hồi (Lọt / Phủ)
        </h4>
        <div className="space-y-2">
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-600">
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
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-600">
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
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Back Panel Construction (Lùa rãnh / Chành hèm / Phủ trái / Phủ phải / 4 cạnh độc lập) */}
      <div className="space-y-2.5 border-t border-slate-200 pt-3.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold text-slate-900">
            Kỹ thuật lắp Hậu (Chành hèm / Phủ trái – phải / Rãnh)
          </h4>
          {!hasBack && (
            <span className="text-[10px] font-medium text-amber-600">
              Đang tắt tấm hậu
            </span>
          )}
        </div>

        <div className={`space-y-2.5 ${!hasBack ? 'opacity-50' : ''}`}>
          <div className="grid grid-cols-3 gap-1.5">
            {BACK_PRESET_OPTIONS.map((p) => {
              const active = backPreset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectBackPreset(p.id)}
                  className={`rounded-md border px-2 py-1.5 text-left transition-colors ${
                    active
                      ? 'border-blue-600 bg-blue-50/80 text-blue-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-[11px] font-semibold truncate">
                    {p.label}
                  </div>
                  <div className="text-[9px] text-slate-500 truncate">
                    {p.desc}
                  </div>
                </button>
              );
            })}
          </div>

          {/* 4-Edge Individual Back Mount Overrides */}
          <div className="rounded-md border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-800">
                Can thiệp độc lập từng cạnh hậu
              </span>
              {backPreset === 'custom' && (
                <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                  Tùy biến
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
                  <span className="w-16 shrink-0 text-[11px] text-slate-600">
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
                    className="h-7 flex-1 rounded border border-slate-200 bg-white px-1.5 text-[11px] font-medium text-slate-900"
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
          </div>

          {/* Groove & Rabbet Technical Mill Depths */}
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block text-[10px] font-medium text-slate-600">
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
                    ? 'border-blue-300 bg-white text-slate-900'
                    : 'border-slate-200 bg-slate-50 text-slate-500'
                }`}
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-medium text-slate-600">
                Lùi rãnh hậu (mm)
              </label>
              <NumericInput
                value={config.backInset}
                min={8}
                max={40}
                step={1}
                onChange={(v) => onPatchConfig({backInset: v})}
                className={`h-7 w-full rounded border px-2 font-mono text-xs tabular-nums ${
                  usesGroove
                    ? 'border-blue-300 bg-white text-slate-900'
                    : 'border-slate-200 bg-slate-50 text-slate-500'
                }`}
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-medium text-slate-600">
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
                    ? 'border-blue-300 bg-white text-slate-900'
                    : 'border-slate-200 bg-slate-50 text-slate-500'
                }`}
              />
            </div>
          </div>
        </div>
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
          <h4 className="text-xs font-semibold text-slate-900">
            Thêm từng tấm chức năng ({list.length})
          </h4>
          {list.length > 0 && (
            <button
              type="button"
              onClick={() => onChangeCustomPanels([])}
              className="text-[10px] font-medium text-red-600 hover:underline"
            >
              Xóa hết tấm phụ
            </button>
          )}
        </div>
        <p className="mt-0.5 text-[11px] text-slate-500">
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
              className="flex items-center justify-center gap-1 rounded-md border border-blue-200 bg-blue-50/70 px-2 py-1.5 text-[11px] font-semibold text-blue-800 hover:bg-blue-100/80 transition-colors"
            >
              <Plus className="h-3 w-3 shrink-0" />
              <span className="truncate">{meta.label}</span>
            </button>
          );
        })}
      </div>

      {/* Added Functional Panels List */}
      {list.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/60 px-3 py-4 text-center">
          <div className="text-xs font-medium text-slate-700">
            Chưa có tấm chức năng tùy chỉnh nào
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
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
                className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2 hover:border-blue-300 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <span className="flex h-6 px-1.5 shrink-0 items-center gap-1 rounded bg-slate-100 text-[10px] font-semibold text-slate-700">
                      {meta.icon}
                      <span>{meta.short}</span>
                    </span>
                    <input
                      type="text"
                      value={cp.name}
                      onChange={(e) =>
                        handleUpdate(cp.id, {name: e.target.value})
                      }
                      className="h-6 min-w-0 flex-1 rounded border border-transparent px-1.5 text-xs font-semibold text-slate-900 hover:border-slate-200 focus:border-blue-600 focus:outline-none"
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
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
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
                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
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
                        <label className="mb-0.5 block text-[10px] text-slate-500">
                          Cao độ Y (mm)
                        </label>
                        <NumericInput
                          value={cp.yStartMm}
                          min={0}
                          max={H - 20}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {yStartMm: v})}
                          className="h-7 w-full rounded border border-slate-200 px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-500">
                          X bắt đầu (mm)
                        </label>
                        <NumericInput
                          value={cp.xStartMm}
                          min={0}
                          max={W - 40}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {xStartMm: v})}
                          className="h-7 w-full rounded border border-slate-200 px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-500">
                          Rộng (0=auto)
                        </label>
                        <NumericInput
                          value={cp.spanWidthMm}
                          min={0}
                          max={W}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {spanWidthMm: v})}
                          className="h-7 w-full rounded border border-slate-200 px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-500">
                          Sâu (0=auto)
                        </label>
                        <NumericInput
                          value={cp.depthMm}
                          min={0}
                          max={D}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {depthMm: v})}
                          className="h-7 w-full rounded border border-slate-200 px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-500">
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
                          className="h-7 w-full rounded border border-slate-200 px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                    </>
                  )}

                  {cp.kind === 'vertical_divider' && (
                    <>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-500">
                          Vị trí X (mm)
                        </label>
                        <NumericInput
                          value={cp.xStartMm}
                          min={0}
                          max={W - 20}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {xStartMm: v})}
                          className="h-7 w-full rounded border border-slate-200 px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-500">
                          Y bắt đầu (mm)
                        </label>
                        <NumericInput
                          value={cp.yStartMm}
                          min={0}
                          max={H - 40}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {yStartMm: v})}
                          className="h-7 w-full rounded border border-slate-200 px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-500">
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
                          className="h-7 w-full rounded border border-slate-200 px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-500">
                          Sâu (0=auto)
                        </label>
                        <NumericInput
                          value={cp.depthMm}
                          min={0}
                          max={D}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {depthMm: v})}
                          className="h-7 w-full rounded border border-slate-200 px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-500">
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
                          className="h-7 w-full rounded border border-slate-200 px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                    </>
                  )}

                  {cp.kind === 'stretcher_rail' && (
                    <>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-500">
                          Cao độ Y (mm)
                        </label>
                        <NumericInput
                          value={cp.yStartMm}
                          min={0}
                          max={H - 40}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {yStartMm: v})}
                          className="h-7 w-full rounded border border-slate-200 px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-500">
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
                          className="h-7 w-full rounded border border-slate-200 px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-500">
                          Vị trí Z
                        </label>
                        <select
                          value={cp.anchor ?? 'front'}
                          onChange={(e) =>
                            handleUpdate(cp.id, {
                              anchor: e.target.value as 'front' | 'back' | 'center',
                            })
                          }
                          className="h-7 w-full rounded border border-slate-200 bg-white px-1 text-[11px]"
                        >
                          <option value="front">Mặt trước</option>
                          <option value="back">Sát hậu</option>
                          <option value="center">Giữa thùng</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-500">
                          X bắt đầu
                        </label>
                        <NumericInput
                          value={cp.xStartMm}
                          min={0}
                          max={W - 40}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {xStartMm: v})}
                          className="h-7 w-full rounded border border-slate-200 px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-500">
                          Rộng (0=auto)
                        </label>
                        <NumericInput
                          value={cp.spanWidthMm}
                          min={0}
                          max={W}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {spanWidthMm: v})}
                          className="h-7 w-full rounded border border-slate-200 px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                    </>
                  )}

                  {cp.kind === 'front_filler' && (
                    <>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-500">
                          X bắt đầu
                        </label>
                        <NumericInput
                          value={cp.xStartMm}
                          min={0}
                          max={W - 30}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {xStartMm: v})}
                          className="h-7 w-full rounded border border-slate-200 px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-500">
                          Rộng (mm)
                        </label>
                        <NumericInput
                          value={cp.spanWidthMm || 70}
                          min={30}
                          max={W}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {spanWidthMm: v})}
                          className="h-7 w-full rounded border border-slate-200 px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-500">
                          Y bắt đầu
                        </label>
                        <NumericInput
                          value={cp.yStartMm}
                          min={0}
                          max={H - 40}
                          step={10}
                          onChange={(v) => handleUpdate(cp.id, {yStartMm: v})}
                          className="h-7 w-full rounded border border-slate-200 px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-500">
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
                          className="h-7 w-full rounded border border-slate-200 px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-500">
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
                          className="h-7 w-full rounded border border-slate-200 px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                    </>
                  )}

                  {cp.kind === 'side_cladding' && (
                    <>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-500">
                          Bên ốp
                        </label>
                        <select
                          value={cp.anchor === 'right' ? 'right' : 'left'}
                          onChange={(e) =>
                            handleUpdate(cp.id, {
                              anchor: e.target.value as 'left' | 'right',
                            })
                          }
                          className="h-7 w-full rounded border border-slate-200 bg-white px-1 text-[11px]"
                        >
                          <option value="left">Ốp hồi trái</option>
                          <option value="right">Ốp hồi phải</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-500">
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
                          className="h-7 w-full rounded border border-slate-200 px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-500">
                          Sâu (0=D+18)
                        </label>
                        <NumericInput
                          value={cp.depthMm}
                          min={0}
                          max={D + 120}
                          step={5}
                          onChange={(v) => handleUpdate(cp.id, {depthMm: v})}
                          className="h-7 w-full rounded border border-slate-200 px-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                    </>
                  )}

                  {/* Thickness override (shared) */}
                  <div>
                    <label className="mb-0.5 block text-[10px] text-slate-500">
                      Dày ván (mm)
                    </label>
                    <select
                      value={cp.thicknessOverride ?? 0}
                      onChange={(e) =>
                        handleUpdate(cp.id, {
                          thicknessOverride: Number(e.target.value) || undefined,
                        })
                      }
                      className="h-7 w-full rounded border border-slate-200 bg-white px-1 font-mono text-[11px]"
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
                  <span className="text-[10px] text-slate-500 shrink-0">
                    Vật liệu:
                  </span>
                  <select
                    value={cp.materialId ?? ''}
                    onChange={(e) =>
                      handleUpdate(cp.id, {
                        materialId: e.target.value || undefined,
                      })
                    }
                    className="h-6 flex-1 rounded border border-slate-200 bg-slate-50 px-1.5 text-[11px] text-slate-800"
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
