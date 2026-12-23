import React, {useMemo, useState} from 'react';
import {
  Check,
  Layers,
  RotateCcw,
  Ruler,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  DEFAULT_DRAWER_BOX_CONFIG,
  DRAWER_BOTTOM_PRESET_META,
  mergeDrawerBoxConfig,
  resolveDrawerBottomEdges,
} from '../config/presets';
import {
  BLUM_VN_STANDARD_HARDWARE,
  buildDrawerBoxPatchFromBlum,
} from '../config/blumCatalog';
import {
  BackEdgeMode,
  DrawerBottomEdgeConfig,
  DrawerBottomMountPreset,
  DrawerBoxConfig,
  DrawerSlideType,
  DrawerSpacerSides,
  DrawerSplitMode,
} from '../types/cabinet';
import {NumericInput} from './NumericInput';

interface DrawerConfigModalProps {
  isOpen: boolean;
  title?: string;
  subtitle?: string;
  boardThickness: number;
  backThickness: number;
  slideType: DrawerSlideType;
  value?: DrawerBoxConfig;
  drawerRows?: number;
  drawerCols?: number;
  drawerSplitMode?: DrawerSplitMode;
  onChangeSlideType?: (slide: DrawerSlideType) => void;
  onChangeDrawerCols?: (cols: number) => void;
  onChangeDrawerSplitMode?: (mode: DrawerSplitMode) => void;
  onApply: (next: DrawerBoxConfig) => void;
  onClose: () => void;
}

const EDGE_MODE_LABELS: Record<BackEdgeMode, string> = {
  groove: 'Lùa rãnh CNC',
  rabbet: 'Chành hèm',
  overlay: 'Phủ mép dưới',
  inset: 'Lọt lòng',
};

const selectCls =
  'h-8 w-full rounded-md border border-white/[0.1] bg-[#10141E] px-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none';

export const DrawerConfigModal: React.FC<DrawerConfigModalProps> = ({
  isOpen,
  title = 'Tùy chỉnh kết cấu hộp ngăn kéo & Đáy kéo',
  subtitle = 'Cấu hình thành ngăn kéo, liên kết đáy giống hậu tủ và bạ gia giảm chống vướng bản lề',
  boardThickness,
  backThickness,
  slideType,
  value,
  drawerRows,
  drawerCols = 1,
  drawerSplitMode = 'separate_boxes',
  onChangeSlideType,
  onChangeDrawerCols,
  onChangeDrawerSplitMode,
  onApply,
  onClose,
}) => {
  const [draft, setDraft] = useState<DrawerBoxConfig>(() =>
    mergeDrawerBoxConfig(value),
  );
  const [localSlide, setLocalSlide] = useState<DrawerSlideType>(slideType);
  const [localCols, setLocalCols] = useState<number>(drawerCols);
  const [localSplitMode, setLocalSplitMode] =
    useState<DrawerSplitMode>(drawerSplitMode);

  // Sync draft when modal re-opens with new value
  React.useEffect(() => {
    if (isOpen) {
      setDraft(mergeDrawerBoxConfig(value));
      setLocalSlide(slideType);
      setLocalCols(drawerCols);
      setLocalSplitMode(drawerSplitMode);
    }
  }, [isOpen, value, slideType, drawerCols, drawerSplitMode]);

  const edges = useMemo(() => resolveDrawerBottomEdges(draft), [draft]);

  if (!isOpen) return null;

  const patch = (p: Partial<DrawerBoxConfig>) => {
    setDraft((prev) => {
      const next: DrawerBoxConfig = {...prev, ...p};
      if (p.bottomMountPreset && p.bottomMountPreset !== 'custom') {
        next.bottomEdges = resolveDrawerBottomEdges(next);
      }
      if (p.boxKind === 'internal_hinge_spacer') {
        next.spacerEnabled = true;
      }
      return next;
    });
  };

  const patchEdge = (
    edge: keyof DrawerBottomEdgeConfig,
    mode: BackEdgeMode,
  ) => {
    const nextEdges: DrawerBottomEdgeConfig = {...edges, [edge]: mode};
    const allSame =
      nextEdges.left === nextEdges.right &&
      nextEdges.left === nextEdges.front &&
      nextEdges.left === nextEdges.back;
    const nextPreset: DrawerBottomMountPreset = allSame
      ? (nextEdges.left as DrawerBottomMountPreset)
      : 'custom';
    setDraft((prev) => ({
      ...prev,
      bottomMountPreset: nextPreset,
      bottomEdges: nextEdges,
    }));
  };

  const effWallT = draft.wallThicknessMm > 0 ? draft.wallThicknessMm : boardThickness;
  const effBottomT = draft.bottomThicknessMm > 0 ? draft.bottomThicknessMm : backThickness;
  const effSideClear =
    draft.sideClearanceMm > 0
      ? draft.sideClearanceMm
      : localSlide === 'side_mount'
        ? 13
        : 5;

  const isSpacerActive =
    draft.spacerEnabled || draft.boxKind === 'internal_hinge_spacer';
  const spacerLayerCount =
    draft.spacerSplitLayers && draft.spacerThicknessMm > boardThickness
      ? Math.max(1, Math.round(draft.spacerThicknessMm / boardThickness))
      : 1;
  const spacerActualPerSide =
    draft.spacerSplitLayers && draft.spacerThicknessMm > boardThickness
      ? spacerLayerCount * boardThickness
      : draft.spacerThicknessMm;

  const showLeftSpacer = isSpacerActive && draft.spacerSides !== 'right';
  const showRightSpacer = isSpacerActive && draft.spacerSides !== 'left';

  const hasAnyOverlay =
    edges.left === 'overlay' ||
    edges.right === 'overlay' ||
    edges.front === 'overlay' ||
    edges.back === 'overlay';
  const hasAnyRabbet =
    edges.left === 'rabbet' ||
    edges.right === 'rabbet' ||
    edges.front === 'rabbet' ||
    edges.back === 'rabbet';

  const handleSave = () => {
    if (onChangeSlideType && localSlide !== slideType) {
      onChangeSlideType(localSlide);
    }
    if (onChangeDrawerCols && localCols !== drawerCols) {
      onChangeDrawerCols(localCols);
    }
    if (onChangeDrawerSplitMode && localSplitMode !== drawerSplitMode) {
      onChangeDrawerSplitMode(localSplitMode);
    }
    onApply(mergeDrawerBoxConfig(draft));
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-white/[0.12] bg-[#0B0F17] text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="flex items-center justify-between border-b border-white/[0.09] bg-[#10141E] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-blue-500/35 bg-blue-500/15 text-blue-300">
              <SlidersHorizontal className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-100">{title}</h2>
              <p className="text-[11px] text-slate-400">{subtitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDraft({...DEFAULT_DRAWER_BOX_CONFIG})}
              className="flex items-center gap-1 rounded-md border border-white/[0.09] bg-[#151924] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-white/[0.06]"
              title="Đặt lại về thông số tiêu chuẩn"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Mặc định
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-slate-400 hover:bg-white/[0.08] hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-5 lg:grid-cols-12">
          {/* LEFT COLUMN: Controls (7 cols) */}
          <div className="space-y-4 lg:col-span-7">
            {/* Optional 2-Way Drawer Split Section (Rows × Columns) */}
            {onChangeDrawerCols && (
              <section className="space-y-2.5 rounded-lg border border-white/[0.09] bg-[#10141E] p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-100">
                    Chia mặt thoại 2 phương (dọc × ngang)
                  </span>
                  <span className="font-mono text-[11px] text-amber-300 tabular-nums">
                    {drawerRows ?? 1} hàng × {localCols} cột
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[1, 2, 3, 4].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setLocalCols(c)}
                      className={`h-8 rounded-md border font-mono text-xs font-medium transition-colors ${
                        localCols === c
                          ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                          : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.06]'
                      }`}
                    >
                      {c} cột
                    </button>
                  ))}
                </div>
                {localCols > 1 && onChangeDrawerSplitMode && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        {id: 'separate_boxes', label: 'Hộc độc lập + vách giữa'},
                        {id: 'split_front_only', label: 'Chia mặt trên 1 hộc lớn'},
                      ] as {id: DrawerSplitMode; label: string}[]
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setLocalSplitMode(m.id)}
                        className={`h-8 rounded-md border px-2 text-xs font-medium transition-colors ${
                          localSplitMode === m.id
                            ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                            : 'border-white/[0.09] bg-[#151924] text-slate-400 hover:bg-white/[0.06]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* 1. Loại hộp ngăn kéo & Bạ gia giảm tránh bản lề */}
            <section className="space-y-3 rounded-lg border border-white/[0.09] bg-[#10141E] p-3.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                  <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
                  1. Loại hộp ngăn kéo & Bạ gia giảm chống vướng bản lề
                </span>
                {isSpacerActive && (
                  <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                    Bạ {spacerActualPerSide}mm/bên
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    patch({boxKind: 'standard', spacerEnabled: false})
                  }
                  className={`rounded-lg border p-2.5 text-left transition-colors ${
                    draft.boxKind === 'standard' && !draft.spacerEnabled
                      ? 'border-blue-500 bg-blue-500/15'
                      : 'border-white/[0.09] bg-[#151924] hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-100">
                    Hộp kéo tiêu chuẩn
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-400">
                    Ray trượt bắt trực tiếp lên hồi / vách khoang
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    patch({
                      boxKind: 'internal_hinge_spacer',
                      spacerEnabled: true,
                    })
                  }
                  className={`rounded-lg border p-2.5 text-left transition-colors ${
                    draft.boxKind === 'internal_hinge_spacer'
                      ? 'border-amber-500 bg-amber-500/15'
                      : 'border-white/[0.09] bg-[#151924] hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="text-xs font-semibold text-amber-200">
                    Hộp kéo âm có bạ gia giảm
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-400">
                    Bỏ trong cánh tủ, có bạ 2 bên tránh cấn bản lề
                  </div>
                </button>
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded-md border border-white/[0.08] bg-[#151924] px-3 py-2 text-xs text-slate-200">
                <span>Bật tấm bạ gia giảm hai bên thành khoang (đồng bộ CNC)</span>
                <input
                  type="checkbox"
                  checked={isSpacerActive}
                  onChange={(e) =>
                    patch({
                      spacerEnabled: e.target.checked,
                      boxKind: e.target.checked
                        ? draft.boxKind
                        : 'standard',
                    })
                  }
                  className="h-4 w-4 rounded border-white/[0.15] text-amber-500"
                />
              </label>

              {isSpacerActive && (
                <div className="space-y-2.5 rounded-md border border-amber-500/30 bg-amber-500/[0.06] p-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-[10px] font-medium text-slate-300">
                        Vị trí gắn bạ gia giảm
                      </label>
                      <select
                        value={draft.spacerSides}
                        onChange={(e) =>
                          patch({
                            spacerSides: e.target.value as DrawerSpacerSides,
                          })
                        }
                        className={selectCls}
                      >
                        <option value="both">Cả 2 bên (Trái & Phải)</option>
                        <option value="left">Chỉ bên Trái (cánh mở trái)</option>
                        <option value="right">Chỉ bên Phải (cánh mở phải)</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-medium text-slate-300">
                        Chiều sâu thanh bạ
                      </label>
                      <select
                        value={draft.spacerDepthMode ?? 'carcass'}
                        onChange={(e) =>
                          patch({
                            spacerDepthMode: e.target.value as 'box' | 'carcass',
                          })
                        }
                        className={selectCls}
                      >
                        <option value="carcass">Suốt chiều sâu khoang tủ</option>
                        <option value="box">Bằng chiều sâu hộp kéo / ray</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 flex items-center justify-between text-[10px] font-medium text-slate-300">
                        <span>Bề dày bạ mỗi bên (mm)</span>
                        <span className="font-mono text-amber-300">
                          {draft.spacerSplitLayers &&
                          draft.spacerThicknessMm > boardThickness
                            ? `${spacerLayerCount}×${boardThickness}=${spacerActualPerSide}mm`
                            : `${draft.spacerThicknessMm}mm`}
                        </span>
                      </label>
                      <div className="flex items-center gap-1">
                        <NumericInput
                          value={draft.spacerThicknessMm}
                          min={12}
                          max={72}
                          step={1}
                          onChange={(v) => patch({spacerThicknessMm: v})}
                          className="h-7 w-16 rounded border border-white/[0.1] bg-[#10141E] px-2 font-mono text-xs tabular-nums text-slate-100"
                        />
                        {[18, 34, 36, 45].map((presetW) => (
                          <button
                            key={presetW}
                            type="button"
                            onClick={() => patch({spacerThicknessMm: presetW})}
                            className={`h-7 flex-1 rounded border font-mono text-[10px] font-semibold ${
                              draft.spacerThicknessMm === presetW
                                ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                                : 'border-white/[0.09] bg-[#10141E] text-slate-400 hover:bg-white/[0.08]'
                            }`}
                          >
                            {presetW}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-[10px] font-medium text-slate-300">
                        Lùi mặt kéo sau cánh ngoài (mm)
                      </label>
                      <NumericInput
                        value={draft.spacerFrontSetbackMm}
                        min={0}
                        max={75}
                        step={2}
                        onChange={(v) => patch({spacerFrontSetbackMm: v})}
                        className="h-7 w-full rounded border border-white/[0.1] bg-[#10141E] px-2 font-mono text-xs tabular-nums text-slate-100"
                      />
                    </div>
                  </div>

                  <label className="flex cursor-pointer items-center justify-between text-[11px] text-slate-300">
                    <span>
                      Tự tách ghép lớp theo ván chuẩn {boardThickness}mm (tối ưu Nesting CNC)
                    </span>
                    <input
                      type="checkbox"
                      checked={draft.spacerSplitLayers}
                      onChange={(e) =>
                        patch({spacerSplitLayers: e.target.checked})
                      }
                      className="h-3.5 w-3.5 rounded border-white/[0.15] text-amber-500"
                    />
                  </label>
                </div>
              )}
            </section>

            {/* 2. Kích thước thành ngăn kéo & Ray trượt */}
            <section className="space-y-3 rounded-lg border border-white/[0.09] bg-[#10141E] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                  <Ruler className="h-3.5 w-3.5 text-blue-400" />
                  2. Kích thước thành ngăn kéo & Ray trượt
                </div>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const chosen = BLUM_VN_STANDARD_HARDWARE.find(
                      (h) => h.code === e.target.value,
                    );
                    if (!chosen) return;
                    const res = buildDrawerBoxPatchFromBlum(chosen, draft);
                    setLocalSlide(res.slideType);
                    patch(res.patch);
                    e.target.value = '';
                  }}
                  className="h-7 rounded border border-blue-500/35 bg-blue-500/10 px-2 text-[11px] font-medium text-blue-200 focus:border-blue-400 focus:outline-none"
                >
                  <option value="">Áp dụng chuẩn ray Blum...</option>
                  {BLUM_VN_STANDARD_HARDWARE.filter(
                    (h) => h.category === 'slide' || h.category === 'box_system',
                  ).map((h) => (
                    <option key={h.code} value={h.code}>
                      Blum {h.series} ({h.code}) · tải {h.loadCapacityKg}kg
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[10px] font-medium text-slate-300">
                    Loại ray trượt ngăn kéo
                  </label>
                  <select
                    value={localSlide}
                    onChange={(e) =>
                      setLocalSlide(e.target.value as DrawerSlideType)
                    }
                    className={selectCls}
                  >
                    <option value="undermount">Ray âm giảm chấn (khe 5mm/bên)</option>
                    <option value="side_mount">Ray bi 3 tầng (khe 13mm/bên)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[10px] font-medium text-slate-300">
                    Độ dày thành ngăn kéo (mm)
                  </label>
                  <select
                    value={draft.wallThicknessMm}
                    onChange={(e) =>
                      patch({wallThicknessMm: Number(e.target.value)})
                    }
                    className={selectCls}
                  >
                    <option value={0}>Theo ván thùng ({boardThickness} mm)</option>
                    <option value={12}>12 mm (mỏng gọn)</option>
                    <option value={15}>15 mm</option>
                    <option value={17}>17 mm</option>
                    <option value={18}>18 mm</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="mb-1 block text-[10px] font-medium text-slate-300">
                    Chiều cao thành kéo
                  </label>
                  <select
                    value={draft.sideHeightMode}
                    onChange={(e) =>
                      patch({
                        sideHeightMode: e.target.value as 'auto' | 'fixed',
                      })
                    }
                    className={selectCls}
                  >
                    <option value="auto">Tự động theo mặt kéo</option>
                    <option value="fixed">Cố định (mm)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[10px] font-medium text-slate-300">
                    {draft.sideHeightMode === 'fixed'
                      ? 'Cao thành (mm)'
                      : 'Chiều sâu hộp (0=auto)'}
                  </label>
                  {draft.sideHeightMode === 'fixed' ? (
                    <NumericInput
                      value={draft.sideHeightMm}
                      min={55}
                      max={280}
                      step={5}
                      onChange={(v) => patch({sideHeightMm: v})}
                      className="h-8 w-full rounded-md border border-white/[0.1] bg-[#151924] px-2 font-mono text-xs tabular-nums text-slate-100"
                    />
                  ) : (
                    <select
                      value={draft.boxDepthMm}
                      onChange={(e) =>
                        patch({boxDepthMm: Number(e.target.value)})
                      }
                      className={selectCls}
                    >
                      <option value={0}>Tự động theo sâu tủ</option>
                      {[250, 300, 350, 400, 450, 500, 550].map((d) => (
                        <option key={d} value={d}>
                          {d} mm
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-[10px] font-medium text-slate-300">
                    Khe hở ray/bên (0=auto)
                  </label>
                  <NumericInput
                    value={draft.sideClearanceMm}
                    min={0}
                    max={25}
                    step={0.5}
                    onChange={(v) => patch({sideClearanceMm: v})}
                    className="h-8 w-full rounded-md border border-white/[0.1] bg-[#151924] px-2 font-mono text-xs tabular-nums text-slate-100"
                  />
                </div>
              </div>

              {draft.sideHeightMode === 'fixed' && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[10px] font-medium text-slate-300">
                      Chọn nhanh chiều cao thành (mm)
                    </label>
                    <div className="flex gap-1">
                      {[100, 120, 140, 160, 180].map((h) => (
                        <button
                          key={h}
                          type="button"
                          onClick={() => patch({sideHeightMm: h})}
                          className={`h-7 flex-1 rounded border font-mono text-[10px] font-semibold ${
                            draft.sideHeightMm === h
                              ? 'border-blue-500 bg-blue-500/20 text-blue-200'
                              : 'border-white/[0.09] bg-[#151924] text-slate-400 hover:bg-white/[0.08]'
                          }`}
                        >
                          {h}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-medium text-slate-300">
                      Chiều sâu hộp kéo (mm)
                    </label>
                    <select
                      value={draft.boxDepthMm}
                      onChange={(e) =>
                        patch({boxDepthMm: Number(e.target.value)})
                      }
                      className={selectCls}
                    >
                      <option value={0}>Tự động theo sâu tủ</option>
                      {[250, 300, 350, 400, 450, 500, 550].map((d) => (
                        <option key={d} value={d}>
                          {d} mm
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </section>

            {/* 3. Liên kết đáy ngăn kéo (giống quy cách hậu tủ) */}
            <section className="space-y-3 rounded-lg border border-white/[0.09] bg-[#10141E] p-3.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                  <Layers className="h-3.5 w-3.5 text-emerald-400" />
                  3. Liên kết đáy ngăn kéo (giống quy cách hậu tủ)
                </span>
                <span className="font-mono text-[10px] text-emerald-300">
                  Đáy {effBottomT}mm
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[10px] font-medium text-slate-300">
                    Kiểu liên kết đáy ngăn kéo
                  </label>
                  <select
                    value={draft.bottomMountPreset}
                    onChange={(e) =>
                      patch({
                        bottomMountPreset: e.target
                          .value as DrawerBottomMountPreset,
                      })
                    }
                    className={selectCls}
                  >
                    {(
                      Object.keys(
                        DRAWER_BOTTOM_PRESET_META,
                      ) as DrawerBottomMountPreset[]
                    ).map((presetKey) => (
                      <option key={presetKey} value={presetKey}>
                        {DRAWER_BOTTOM_PRESET_META[presetKey].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[10px] font-medium text-slate-300">
                    Độ dày tấm đáy ngăn kéo
                  </label>
                  <select
                    value={draft.bottomThicknessMm}
                    onChange={(e) =>
                      patch({bottomThicknessMm: Number(e.target.value)})
                    }
                    className={selectCls}
                  >
                    <option value={0}>Theo ván hậu tủ ({backThickness} mm)</option>
                    <option value={6}>6 mm</option>
                    <option value={9}>9 mm</option>
                    <option value={12}>12 mm</option>
                    <option value={15}>15 mm</option>
                    <option value={17}>17 mm</option>
                    <option value={18}>18 mm</option>
                  </select>
                </div>
              </div>

              {/* 4-edge independent configuration (matches cabinet backEdges) */}
              <div className="grid grid-cols-4 gap-1.5 rounded-md border border-white/[0.08] bg-[#151924] p-2">
                {(
                  [
                    {key: 'left', label: 'Thành Trái'},
                    {key: 'right', label: 'Thành Phải'},
                    {key: 'front', label: 'Thành Trước'},
                    {key: 'back', label: 'Hậu kéo'},
                  ] as {key: keyof DrawerBottomEdgeConfig; label: string}[]
                ).map((item) => (
                  <div key={item.key}>
                    <label className="mb-1 block text-[10px] text-slate-400">
                      {item.label}
                    </label>
                    <select
                      value={edges[item.key]}
                      onChange={(e) =>
                        patchEdge(item.key, e.target.value as BackEdgeMode)
                      }
                      className="h-7 w-full rounded border border-white/[0.09] bg-[#10141E] px-1.5 text-[10px] text-slate-100"
                    >
                      {(Object.keys(EDGE_MODE_LABELS) as BackEdgeMode[]).map(
                        (m) => (
                          <option key={m} value={m}>
                            {EDGE_MODE_LABELS[m]}
                          </option>
                        ),
                      )}
                    </select>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="mb-1 block text-[10px] font-medium text-slate-300">
                    Lùi đáy từ mép dưới (mm)
                  </label>
                  <NumericInput
                    value={hasAnyOverlay || hasAnyRabbet ? 0 : draft.bottomInsetMm}
                    min={0}
                    max={40}
                    step={1}
                    disabled={hasAnyOverlay || hasAnyRabbet}
                    onChange={(v) => patch({bottomInsetMm: v})}
                    className="h-8 w-full rounded-md border border-white/[0.1] bg-[#151924] px-2 font-mono text-xs tabular-nums text-slate-100 disabled:opacity-45"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-medium text-slate-300">
                    Sâu rãnh âm CNC (mm)
                  </label>
                  <NumericInput
                    value={draft.bottomGrooveDepthMm}
                    min={2}
                    max={Math.max(3, effWallT - 3)}
                    step={0.5}
                    onChange={(v) => patch({bottomGrooveDepthMm: v})}
                    className="h-8 w-full rounded-md border border-white/[0.1] bg-[#151924] px-2 font-mono text-xs tabular-nums text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-medium text-slate-300">
                    Sâu chành hèm CNC (mm)
                  </label>
                  <NumericInput
                    value={draft.bottomRabbetDepthMm}
                    min={2}
                    max={Math.max(3, effWallT - 2)}
                    step={0.5}
                    onChange={(v) => patch({bottomRabbetDepthMm: v})}
                    className="h-8 w-full rounded-md border border-white/[0.1] bg-[#151924] px-2 font-mono text-xs tabular-nums text-slate-100"
                  />
                </div>
              </div>
            </section>
          </div>

          {/* RIGHT COLUMN: Live Technical Section Preview (5 cols) */}
          <div className="flex flex-col gap-3 lg:col-span-5">
            <div className="flex flex-1 flex-col rounded-lg border border-white/[0.09] bg-[#10141E] p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-100">
                  Mặt cắt ngang kết cấu hộp kéo
                </span>
                <span className="font-mono text-[10px] text-slate-400">
                  Tỉ lệ minh họa
                </span>
              </div>

              <div className="flex flex-1 items-center justify-center rounded-md border border-white/[0.07] bg-[#0B0F17] p-3">
                <svg
                  viewBox="0 0 340 245"
                  className="h-auto w-full max-w-[330px]"
                >
                  {/* Cabinet Outer Carcass Left & Right Walls */}
                  <rect
                    x="14"
                    y="16"
                    width="18"
                    height="196"
                    fill="#334155"
                    stroke="#64748B"
                    strokeWidth="1"
                  />
                  <rect
                    x="308"
                    y="16"
                    width="18"
                    height="196"
                    fill="#334155"
                    stroke="#64748B"
                    strokeWidth="1"
                  />
                  <text
                    x="23"
                    y="116"
                    textAnchor="middle"
                    fill="#CBD5E1"
                    fontSize="8"
                    transform="rotate(-90 23 116)"
                  >
                    Hồi tủ ({boardThickness})
                  </text>
                  <text
                    x="317"
                    y="116"
                    textAnchor="middle"
                    fill="#CBD5E1"
                    fontSize="8"
                    transform="rotate(90 317 116)"
                  >
                    Hồi tủ ({boardThickness})
                  </text>

                  {/* Left Hinge-Clearance Spacer */}
                  {showLeftSpacer && (
                    <g>
                      <rect
                        x="32"
                        y="26"
                        width="32"
                        height="176"
                        fill="rgba(245, 158, 11, 0.28)"
                        stroke="#F59E0B"
                        strokeWidth="1.2"
                      />
                      {draft.spacerSplitLayers && spacerLayerCount > 1 && (
                        <line
                          x1="48"
                          y1="26"
                          x2="48"
                          y2="202"
                          stroke="#F59E0B"
                          strokeDasharray="3 2"
                          strokeWidth="0.9"
                        />
                      )}
                      <text
                        x="48"
                        y="114"
                        textAnchor="middle"
                        fill="#FDE68A"
                        fontSize="8"
                        fontWeight="600"
                        transform="rotate(-90 48 114)"
                      >
                        Bạ {spacerActualPerSide}mm
                      </text>
                    </g>
                  )}

                  {/* Right Hinge-Clearance Spacer */}
                  {showRightSpacer && (
                    <g>
                      <rect
                        x="276"
                        y="26"
                        width="32"
                        height="176"
                        fill="rgba(245, 158, 11, 0.28)"
                        stroke="#F59E0B"
                        strokeWidth="1.2"
                      />
                      {draft.spacerSplitLayers && spacerLayerCount > 1 && (
                        <line
                          x1="292"
                          y1="26"
                          x2="292"
                          y2="202"
                          stroke="#F59E0B"
                          strokeDasharray="3 2"
                          strokeWidth="0.9"
                        />
                      )}
                      <text
                        x="292"
                        y="114"
                        textAnchor="middle"
                        fill="#FDE68A"
                        fontSize="8"
                        fontWeight="600"
                        transform="rotate(90 292 114)"
                      >
                        Bạ {spacerActualPerSide}mm
                      </text>
                    </g>
                  )}

                  {/* Drawer Box Geometry */}
                  {(() => {
                    const leftBound = showLeftSpacer ? 64 : 32;
                    const rightBound = showRightSpacer ? 276 : 308;
                    const slideGapPx = localSlide === 'side_mount' ? 16 : 9;
                    const wallPx = 15;
                    const boxTopY = 58;
                    const boxBotY = 186;
                    const botThickPx = Math.max(7, Math.min(16, effBottomT));
                    const insetPx =
                      hasAnyOverlay || hasAnyRabbet
                        ? 0
                        : Math.max(0, Math.min(28, draft.bottomInsetMm * 1.1));
                    const botTopY = boxBotY - insetPx - botThickPx;

                    const leftWallX = leftBound + slideGapPx;
                    const rightWallX = rightBound - slideGapPx - wallPx;
                    const leftWallH =
                      edges.left === 'overlay'
                        ? boxBotY - boxTopY - botThickPx
                        : boxBotY - boxTopY;
                    const rightWallH =
                      edges.right === 'overlay'
                        ? boxBotY - boxTopY - botThickPx
                        : boxBotY - boxTopY;

                    const extPx = (mode: BackEdgeMode) =>
                      mode === 'overlay'
                        ? wallPx
                        : mode === 'rabbet'
                          ? 9
                          : mode === 'groove'
                            ? 7
                            : 0;

                    const botLeftX = leftWallX + wallPx - extPx(edges.left);
                    const botRightX = rightWallX + extPx(edges.right);

                    return (
                      <g>
                        {/* Slide rails indicator */}
                        <rect
                          x={leftBound + 1}
                          y={localSlide === 'undermount' ? boxBotY - 12 : 114}
                          width={slideGapPx - 2}
                          height={localSlide === 'undermount' ? 12 : 24}
                          rx="2"
                          fill="#38BDF8"
                          opacity="0.7"
                        />
                        <rect
                          x={rightBound - slideGapPx + 1}
                          y={localSlide === 'undermount' ? boxBotY - 12 : 114}
                          width={slideGapPx - 2}
                          height={localSlide === 'undermount' ? 12 : 24}
                          rx="2"
                          fill="#38BDF8"
                          opacity="0.7"
                        />

                        {/* Left & Right Drawer Side Walls */}
                        <rect
                          x={leftWallX}
                          y={boxTopY}
                          width={wallPx}
                          height={leftWallH}
                          fill="#C9A77C"
                          stroke="#FDE68A"
                          strokeWidth="1"
                        />
                        <rect
                          x={rightWallX}
                          y={boxTopY}
                          width={wallPx}
                          height={rightWallH}
                          fill="#C9A77C"
                          stroke="#FDE68A"
                          strokeWidth="1"
                        />

                        {/* Drawer Bottom Panel */}
                        <rect
                          x={botLeftX}
                          y={botTopY}
                          width={Math.max(20, botRightX - botLeftX)}
                          height={botThickPx}
                          fill="#34D399"
                          stroke="#A7F3D0"
                          strokeWidth="1"
                        />

                        {/* Labels */}
                        <text
                          x="170"
                          y="45"
                          textAnchor="middle"
                          fill="#93C5FD"
                          fontSize="9"
                          fontWeight="600"
                        >
                          Thành kéo {effWallT}mm ·{' '}
                          {draft.sideHeightMode === 'fixed'
                            ? `Cao ${draft.sideHeightMm}mm`
                            : 'Cao tự động'}
                        </text>
                        <text
                          x="170"
                          y={botTopY - 6}
                          textAnchor="middle"
                          fill="#6EE7B7"
                          fontSize="9"
                          fontWeight="600"
                        >
                          Đáy {effBottomT}mm ·{' '}
                          {DRAWER_BOTTOM_PRESET_META[draft.bottomMountPreset].label}
                        </text>
                        <text
                          x="170"
                          y="228"
                          textAnchor="middle"
                          fill="#94A3B8"
                          fontSize="8.5"
                        >
                          Khe ray {effSideClear}mm/bên
                          {isSpacerActive
                            ? ` · Bạ gia giảm ${spacerActualPerSide}mm (${draft.spacerSides === 'both' ? '2 bên' : draft.spacerSides === 'left' ? 'Trái' : 'Phải'})`
                            : ' · Không có bạ gia giảm'}
                        </text>
                      </g>
                    );
                  })()}
                </svg>
              </div>

              {/* Technical Summary Card */}
              <div className="mt-3 space-y-1.5 rounded-md border border-white/[0.08] bg-[#151924] p-2.5 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-slate-400">Loại hộp kéo:</span>
                  <span className="font-medium text-slate-100">
                    {draft.boxKind === 'internal_hinge_spacer'
                      ? 'Hộp kéo âm trong tủ (có bạ tránh bản lề)'
                      : isSpacerActive
                        ? 'Tiêu chuẩn + Bạ gia giảm'
                        : 'Tiêu chuẩn'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Thành hộp & Ray:</span>
                  <span className="font-mono text-slate-200">
                    Dày {effWallT}mm · Khe ray {effSideClear}mm/bên
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Liên kết đáy:</span>
                  <span className="font-medium text-emerald-300">
                    {DRAWER_BOTTOM_PRESET_META[draft.bottomMountPreset].label} ({effBottomT}mm)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Gia công CNC đáy:</span>
                  <span className="font-mono text-slate-200">
                    {edges.left === 'groove' ||
                    edges.right === 'groove' ||
                    edges.front === 'groove' ||
                    edges.back === 'groove'
                      ? `Rãnh sâu ${draft.bottomGrooveDepthMm}mm · Lùi ${draft.bottomInsetMm}mm`
                      : edges.left === 'rabbet' ||
                          edges.right === 'rabbet' ||
                          edges.front === 'rabbet' ||
                          edges.back === 'rabbet'
                        ? `Chành hèm sâu ${draft.bottomRabbetDepthMm}mm`
                        : 'Không cần phay rãnh'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="flex items-center justify-between border-t border-white/[0.09] bg-[#10141E] px-5 py-3">
          <span className="text-[11px] text-slate-400">
            Mọi tấm bạ gia giảm, thành kéo, đáy kéo & rãnh CNC đều đồng bộ trực tiếp vào 3D, BOM và Nesting.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-white/[0.1] bg-[#151924] px-3.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/[0.06]"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
            >
              <Check className="h-3.5 w-3.5" />
              Áp dụng cấu hình ngăn kéo
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};
