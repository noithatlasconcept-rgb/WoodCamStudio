import React, {useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Code2,
  Copy,
  Cpu,
  Download,
  FileCode2,
  Hand,
  Layers,
  LayoutGrid,
  Magnet,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Trash2,
  Wrench,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {NumericInput} from './NumericInput';
import {
  generateSheetDXF,
  generateSheetGCode,
  mapOpToLayerKind,
} from '../engine/gcode';
import {
  detectSheetCollisions,
  movePlacedPanel,
  recalculateSheetMetrics,
  rotatePlacedPanel90,
  snapManualPosition,
} from '../engine/manualNesting';
import {
  CabinetModule,
  CamMachineSetup,
  CncLayerConfig,
  NestedSheet,
  NestingAlgorithmId,
  NestingConfig,
  NestingResult,
  Panel,
  PlacedPanel,
  StockOffcut,
} from '../types/cabinet';
import type {CamConfigTabId} from './CamConfigModal';

function downloadTextFile(filename: string, content: string, mime = 'text/plain') {
  const blob = new Blob([content], {type: `${mime};charset=utf-8`});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

interface NestingSidebarProps {
  modules: CabinetModule[];
  panels: Panel[];
  attachedJoineryModuleIds: Set<string>;
  nestingTargetModuleIds: string[];
  onChangeNestingTargetModuleIds: (ids: string[]) => void;
  nestingStale: boolean;
  lastNestedModuleCodes: string[];
  onClearNesting: () => void;
  nestingConfig: NestingConfig;
  onChangeConfig: (next: NestingConfig) => void;
  camSetup: CamMachineSetup;
  onChangeCamSetup: (next: CamMachineSetup) => void;
  onOpenCamModal: (tab: CamConfigTabId) => void;
  nestingResult: NestingResult | null;
  hasManualEdits: boolean;
  onResetManualEdits: () => void;
  isComputing: boolean;
  onRecompute: () => void;
  activeSheet: NestedSheet | null;
  onDownloadCurrentNC: () => void;
  onDownloadAllNC: () => void;
  onDownloadCurrentDXF: () => void;
}

export const NestingSidebar: React.FC<NestingSidebarProps> = ({
  modules,
  panels,
  attachedJoineryModuleIds,
  nestingTargetModuleIds,
  onChangeNestingTargetModuleIds,
  nestingStale,
  lastNestedModuleCodes,
  onClearNesting,
  nestingConfig,
  onChangeConfig,
  camSetup,
  onChangeCamSetup,
  onOpenCamModal,
  nestingResult,
  hasManualEdits,
  onResetManualEdits,
  isComputing,
  onRecompute,
  activeSheet,
  onDownloadCurrentNC,
  onDownloadAllNC,
  onDownloadCurrentDXF,
}) => {
  const validTargetIds = useMemo(
    () =>
      nestingTargetModuleIds.filter((id) => modules.some((m) => m.id === id)),
    [nestingTargetModuleIds, modules],
  );
  const panelCountByModule = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of panels) {
      map.set(p.moduleId, (map.get(p.moduleId) ?? 0) + 1);
    }
    return map;
  }, [panels]);
  const selectedPanelCount = useMemo(
    () =>
      validTargetIds.reduce(
        (sum, id) => sum + (panelCountByModule.get(id) ?? 0),
        0,
      ),
    [validTargetIds, panelCountByModule],
  );
  const toggleNestModule = (id: string) => {
    if (validTargetIds.includes(id)) {
      onChangeNestingTargetModuleIds(validTargetIds.filter((x) => x !== id));
    } else {
      onChangeNestingTargetModuleIds([...validTargetIds, id]);
    }
  };
  const [offcutLen, setOffcutLen] = useState(1100);
  const [offcutWid, setOffcutWid] = useState(800);
  const [offcutThk, setOffcutThk] = useState(17);

  const update = <K extends keyof NestingConfig>(
    key: K,
    value: NestingConfig[K],
  ) => {
    onChangeConfig({...nestingConfig, [key]: value});
  };

  const addStockOffcut = () => {
    const newItem: StockOffcut = {
      id: `off_${Date.now()}`,
      label: `Đề-xê ${offcutLen}×${offcutWid}`,
      materialKey: 'any',
      thickness: offcutThk,
      length: Math.max(300, offcutLen),
      width: Math.max(200, offcutWid),
      quantity: 1,
    };
    update('stockOffcuts', [...nestingConfig.stockOffcuts, newItem]);
  };

  const removeStockOffcut = (id: string) => {
    update(
      'stockOffcuts',
      nestingConfig.stockOffcuts.filter((o) => o.id !== id),
    );
  };

  const sortedLayers = useMemo(
    () => [...camSetup.layers].sort((a, b) => a.order - b.order),
    [camSetup.layers],
  );

  const toolsById = useMemo(
    () => new Map(camSetup.tools.map((t) => [t.id, t])),
    [camSetup.tools],
  );

  const toggleLayerEnabled = (id: CncLayerConfig['id']) => {
    onChangeCamSetup({
      ...camSetup,
      layers: camSetup.layers.map((l) =>
        l.id === id ? {...l, enabled: !l.enabled} : l,
      ),
    });
  };

  const reorderLayer = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= sortedLayers.length) return;
    const next = [...sortedLayers];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    onChangeCamSetup({
      ...camSetup,
      layers: next.map((l, i) => ({...l, order: i + 1})),
    });
  };

  return (
    <div className="divide-y divide-white/[0.08]">
      {/* 0. Chọn hệ tủ chạy xếp ván Nesting (Manual Trigger) */}
      <section className="space-y-2.5 bg-[#10141E] p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-semibold text-slate-100">
              Chọn hệ tủ chạy Nesting ({validTargetIds.length}/{modules.length})
            </h2>
            <p className="text-[10px] text-slate-400">
              Không tự chạy — chọn từng hệ tủ cần xếp ván rồi nhấn chạy
            </p>
          </div>
          {modules.length > 0 && (
            <div className="flex items-center gap-1.5 shrink-0 text-[10px]">
              <button
                type="button"
                onClick={() =>
                  onChangeNestingTargetModuleIds(modules.map((m) => m.id))
                }
                className="font-medium text-blue-400 hover:underline"
              >
                Tất cả
              </button>
              <span className="text-slate-600">·</span>
              <button
                type="button"
                onClick={() => onChangeNestingTargetModuleIds([])}
                className="font-medium text-slate-400 hover:text-slate-200"
              >
                Bỏ chọn
              </button>
            </div>
          )}
        </div>

        {modules.length === 0 ? (
          <div className="rounded-lg border border-dashed border-white/[0.12] bg-[#141822] p-3 text-center text-[11px] text-slate-400">
            Chưa có hệ tủ nào trong đơn hàng.
          </div>
        ) : (
          <div className="max-h-44 space-y-1 overflow-y-auto pr-0.5">
            {modules.map((mod) => {
              const checked = validTargetIds.includes(mod.id);
              const pCount = panelCountByModule.get(mod.id) ?? 0;
              const hasJoinery = attachedJoineryModuleIds.has(mod.id);
              return (
                <label
                  key={mod.id}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                    checked
                      ? 'border-blue-500/45 bg-blue-500/12'
                      : 'border-white/[0.08] bg-[#141822] hover:border-white/[0.16]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleNestModule(mod.id)}
                      className="h-3.5 w-3.5 shrink-0 rounded border-white/[0.2] text-blue-600"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] font-bold text-blue-400">
                          {mod.code}
                        </span>
                        <span className="truncate text-[11px] font-medium text-slate-200">
                          {mod.label}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 tabular-nums">
                        {pCount} tấm
                      </div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 font-mono text-[10px] ${
                      hasJoinery ? 'text-emerald-400' : 'text-slate-500'
                    }`}
                  >
                    {hasJoinery ? '+ CNC' : 'Chỉ cắt biên'}
                  </span>
                </label>
              );
            })}
          </div>
        )}

        {nestingResult && nestingStale && (
          <div className="rounded-lg border border-amber-500/35 bg-amber-500/12 px-2.5 py-1.5 text-[11px] text-amber-300">
            Thiết kế, liên kết hoặc lựa chọn hệ tủ đã thay đổi — nhấn chạy lại để cập nhật sơ đồ.
          </div>
        )}

        {nestingResult && lastNestedModuleCodes.length > 0 && !nestingStale && (
          <div className="text-[10px] text-emerald-400 font-mono">
            Đã xếp: {lastNestedModuleCodes.join(', ')}
          </div>
        )}

        <div className="flex items-center gap-1.5 pt-0.5">
          <button
            type="button"
            disabled={validTargetIds.length === 0 || isComputing}
            onClick={onRecompute}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-40"
          >
            {isComputing ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            <span>
              Chạy Nesting ({validTargetIds.length} tủ · {selectedPanelCount}{' '}
              tấm)
            </span>
          </button>
          {nestingResult && (
            <button
              type="button"
              onClick={onClearNesting}
              title="Xóa kết quả sơ đồ cắt hiện tại"
              className="flex items-center justify-center rounded-lg border border-white/[0.1] bg-[#141822] p-2 text-slate-400 hover:border-red-500/40 hover:bg-red-500/12 hover:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </section>

      {/* 1. Cấu hình Post máy, Dao cắt (Tool Notes) & Layer CNC */}
      <section className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-xs font-semibold text-slate-100">
              Post máy, Dao cắt & Layer CNC
            </h2>
            <p className="truncate text-[11px] text-slate-400">
              {camSetup.post.machineName} ({camSetup.post.fileExtension})
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => onOpenCamModal('post')}
            className="flex flex-col items-center justify-center gap-1 rounded-md border border-white/[0.08] bg-[#141822] px-1.5 py-2 text-[11px] font-medium text-slate-500 hover:border-blue-500/60 hover:bg-blue-500/12 hover:text-blue-300"
          >
            <Cpu className="h-3.5 w-3.5 text-blue-400" />
            <span>Post H/F</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenCamModal('tools')}
            className="flex flex-col items-center justify-center gap-1 rounded-md border border-white/[0.08] bg-[#141822] px-1.5 py-2 text-[11px] font-medium text-slate-500 hover:border-blue-500/60 hover:bg-blue-500/12 hover:text-blue-300"
          >
            <Wrench className="h-3.5 w-3.5 text-amber-400" />
            <span>Dao ({camSetup.tools.length})</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenCamModal('layers')}
            className="flex flex-col items-center justify-center gap-1 rounded-md border border-white/[0.08] bg-[#141822] px-1.5 py-2 text-[11px] font-medium text-slate-500 hover:border-blue-500/60 hover:bg-blue-500/12 hover:text-blue-300"
          >
            <Layers className="h-3.5 w-3.5 text-emerald-400" />
            <span>Cấu hình Layer</span>
          </button>
        </div>

        {/* Live Layer Execution Order List */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="font-medium">Thứ tự chạy Layer xuất G-code</span>
            <span className="font-mono">
              {sortedLayers.filter((l) => l.enabled).length}/
              {sortedLayers.length} bật
            </span>
          </div>

          <div className="max-h-56 overflow-y-auto rounded-md border border-white/[0.08] divide-y divide-white/[0.06]">
            {sortedLayers.map((layer, idx) => {
              const tool = toolsById.get(layer.toolId);
              return (
                <div
                  key={layer.id}
                  className={`flex items-center justify-between gap-1.5 px-2 py-1.5 ${
                    layer.enabled ? 'bg-[#141822]' : 'bg-[#10141E] opacity-50'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-4 font-mono text-[10px] font-bold text-slate-400 tabular-nums">
                      {idx + 1}.
                    </span>
                    <input
                      type="checkbox"
                      checked={layer.enabled}
                      onChange={() => toggleLayerEnabled(layer.id)}
                      className="h-3.5 w-3.5 shrink-0 rounded border-white/[0.12] text-blue-400"
                    />
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-xs"
                      style={{backgroundColor: layer.colorHex}}
                    />
                    <button
                      type="button"
                      onClick={() => onOpenCamModal('layers')}
                      className="min-w-0 text-left hover:text-blue-300"
                      title={layer.label}
                    >
                      <div className="truncate font-mono text-[10px] font-semibold text-slate-200">
                        {layer.layerCode}
                      </div>
                      <div className="truncate text-[10px] text-slate-400">
                        {tool ? `T${tool.toolNumber} Ø${tool.diameter}mm` : '—'}
                      </div>
                    </button>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => reorderLayer(idx, -1)}
                      className="rounded p-0.5 text-slate-400 hover:bg-[#141822]/[0.08] hover:text-slate-100 disabled:opacity-25"
                      title="Đưa lên chạy trước"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === sortedLayers.length - 1}
                      onClick={() => reorderLayer(idx, 1)}
                      className="rounded p-0.5 text-slate-400 hover:bg-[#141822]/[0.08] hover:text-slate-100 disabled:opacity-25"
                      title="Đưa xuống chạy sau"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. Thuật toán tối ưu KSU & Khổ ván */}
      <section className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold text-slate-100">
            Xếp ván KSU tự động
          </h2>
          <div className="flex items-center gap-1">
            {hasManualEdits && (
              <button
                type="button"
                onClick={onResetManualEdits}
                title="Hủy bố trí thủ công, trả về kết quả tự động"
                className="flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/15 px-2 py-1 text-[11px] font-medium text-amber-300 hover:bg-amber-500/25"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Về tự động</span>
              </button>
            )}
            <button
              type="button"
              onClick={onRecompute}
              disabled={isComputing}
              className="flex items-center gap-1 rounded border border-white/[0.08] bg-[#141822] px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-[#141822]/[0.06] disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${isComputing ? 'animate-spin' : ''}`} />
              <span>Tối ưu</span>
            </button>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-400">
            Chiến lược xếp ván
          </label>
          <select
            value={nestingConfig.algorithm}
            onChange={(e) =>
              update('algorithm', e.target.value as NestingAlgorithmId)
            }
            className="h-8 w-full rounded border border-white/[0.08] bg-[#141822] px-2 text-xs text-slate-100 focus:border-blue-600 focus:outline-none"
          >
            <option value="auto_best">
              KSU Auto Best (So sánh 4 thuật toán)
            </option>
            <option value="maxrects_bssf">MaxRects BSSF (Cạnh ngắn)</option>
            <option value="maxrects_baf">MaxRects BAF (Diện tích)</option>
            <option value="maxrects_bl">MaxRects BL (Góc dưới-trái)</option>
            <option value="guillotine">Guillotine (Cưa bàn trượt)</option>
          </select>
        </div>

        {nestingResult && nestingResult.benchmarks.length > 0 && (
          <div className="rounded border border-white/[0.08]">
            <table className="w-full border-collapse text-left text-[11px]">
              <thead className="bg-[#10141E] text-slate-400">
                <tr className="border-b border-white/[0.08]">
                  <th className="px-2 py-1 font-medium">Thuật toán</th>
                  <th className="px-1.5 py-1 text-right font-medium">Ván</th>
                  <th className="px-1.5 py-1 text-right font-medium">Tận dụng</th>
                  <th className="px-2 py-1 text-right font-medium">Đề-xê</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] font-mono tabular-nums">
                {nestingResult.benchmarks.map((b) => (
                  <tr
                    key={b.algorithm}
                    className={
                      b.selected
                        ? 'bg-blue-500/15 font-semibold text-blue-200'
                        : 'text-slate-500'
                    }
                  >
                    <td className="px-2 py-1 font-sans text-[11px]">
                      {b.label.split(' ')[0]} {b.label.split(' ')[1]}
                    </td>
                    <td className="px-1.5 py-1 text-right">{b.sheetCount}</td>
                    <td className="px-1.5 py-1 text-right">
                      {b.averageUtilizationPct}%
                    </td>
                    <td className="px-2 py-1 text-right">
                      {b.usableOffcutAreaM2}m²
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400">
              Dài ván X (mm)
            </label>
            <NumericInput
              value={nestingConfig.sheetLength}
              min={600}
              max={3600}
              step={10}
              onChange={(v) => update('sheetLength', v)}
              className="h-8 w-full rounded border border-white/[0.08] bg-[#141822] px-2 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400">
              Rộng ván Y (mm)
            </label>
            <NumericInput
              value={nestingConfig.sheetWidth}
              min={600}
              max={2440}
              step={10}
              onChange={(v) => update('sheetWidth', v)}
              className="h-8 w-full rounded border border-white/[0.08] bg-[#141822] px-2 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400">
              Lẹm biên (mm)
            </label>
            <NumericInput
              value={nestingConfig.trimMargin}
              min={0}
              max={50}
              step={1}
              onChange={(v) => update('trimMargin', v)}
              className="h-8 w-full rounded border border-white/[0.08] bg-[#141822] px-2 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400">
              Mạch dao Kerf (mm)
            </label>
            <NumericInput
              value={nestingConfig.kerf}
              min={2}
              max={16}
              step={0.5}
              decimals={1}
              onChange={(v) =>
                onChangeConfig({...nestingConfig, kerf: v, toolDiameter: v})
              }
              className="h-8 w-full rounded border border-white/[0.08] bg-[#141822] px-2 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-2 pt-1">
          <label className="flex cursor-pointer items-center justify-between">
            <span className="text-xs text-slate-500">Khóa xoay 90° vân gỗ</span>
            <input
              type="checkbox"
              checked={nestingConfig.lockGrain}
              onChange={(e) => update('lockGrain', e.target.checked)}
              className="h-4 w-4 rounded border-white/[0.12] text-blue-400"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between">
            <span className="text-xs text-slate-500">
              Onion Skin (chừa {nestingConfig.onionSkinThickness}mm tấm nhỏ)
            </span>
            <input
              type="checkbox"
              checked={nestingConfig.enableOnionSkin}
              onChange={(e) => update('enableOnionSkin', e.target.checked)}
              className="h-4 w-4 rounded border-white/[0.12] text-blue-400"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between">
            <span className="text-xs text-slate-500">
              Cầu giữ tấm (Tabs) lượt cuối
            </span>
            <input
              type="checkbox"
              checked={nestingConfig.enableTabs}
              onChange={(e) => update('enableTabs', e.target.checked)}
              className="h-4 w-4 rounded border-white/[0.12] text-blue-400"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between">
            <span className="text-xs text-slate-500">
              Hiện thứ tự cắt TSP
            </span>
            <input
              type="checkbox"
              checked={nestingConfig.showToolpathOrder}
              onChange={(e) => update('showToolpathOrder', e.target.checked)}
              className="h-4 w-4 rounded border-white/[0.12] text-blue-400"
            />
          </label>
        </div>
      </section>

      {/* 3. Kho ván dư tái sử dụng */}
      <section className="space-y-2 p-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-xs font-semibold text-slate-100">
            Kho ván dư (Đề-xê)
          </h2>
          <span className="font-mono text-[11px] text-slate-400">
            {nestingConfig.stockOffcuts.length} tấm
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <NumericInput
            value={offcutLen}
            min={200}
            max={2440}
            step={10}
            onChange={setOffcutLen}
            placeholder="Dài"
            className="h-7 rounded border border-white/[0.08] bg-[#141822] px-2 font-mono text-[11px] tabular-nums focus:border-blue-600 focus:outline-none"
          />
          <NumericInput
            value={offcutWid}
            min={200}
            max={1220}
            step={10}
            onChange={setOffcutWid}
            placeholder="Rộng"
            className="h-7 rounded border border-white/[0.08] bg-[#141822] px-2 font-mono text-[11px] tabular-nums focus:border-blue-600 focus:outline-none"
          />
          <select
            value={offcutThk}
            onChange={(e) => setOffcutThk(Number(e.target.value))}
            className="h-7 rounded border border-white/[0.08] bg-[#141822] px-1 font-mono text-[11px]"
          >
            <option value={17}>17mm</option>
            <option value={18}>18mm</option>
            <option value={9}>9mm</option>
          </select>
        </div>

        <button
          type="button"
          onClick={addStockOffcut}
          className="flex w-full items-center justify-center gap-1 rounded border border-dashed border-white/[0.12] bg-[#141822] py-1.5 text-[11px] font-medium text-slate-500 hover:border-blue-500 hover:text-blue-300"
        >
          <Plus className="h-3 w-3" />
          <span>Thêm ván dư ưu tiên xếp trước</span>
        </button>

        {nestingConfig.stockOffcuts.length > 0 && (
          <div className="space-y-1">
            {nestingConfig.stockOffcuts.map((off) => (
              <div
                key={off.id}
                className="flex items-center justify-between rounded border border-white/[0.08] bg-[#10141E] px-2 py-1 text-[11px]"
              >
                <span className="font-mono text-slate-500 tabular-nums">
                  {off.length}×{off.width}×{off.thickness} mm
                </span>
                <button
                  type="button"
                  onClick={() => removeStockOffcut(off.id)}
                  className="text-slate-400 hover:text-red-400"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. Xuất file CNC */}
      <section className="space-y-2.5 p-4">
        {nestingResult && (
          <div className="grid grid-cols-3 divide-x divide-white/[0.08] rounded-md border border-white/[0.08] bg-[#10141E] py-2 text-center">
            <div className="px-1">
              <div className="text-[10px] text-slate-400">Tổng ván</div>
              <div className="font-mono text-xs font-semibold text-slate-100 tabular-nums">
                {nestingResult.sheets.length} tấm
              </div>
            </div>
            <div className="px-1">
              <div className="text-[10px] text-slate-400">Đường cắt</div>
              <div className="font-mono text-xs font-semibold text-blue-400 tabular-nums">
                {nestingResult.totalCutLengthM} m
              </div>
            </div>
            <div className="px-1">
              <div className="text-[10px] text-slate-400">Ước tính CNC</div>
              <div className="font-mono text-xs font-semibold text-emerald-400 tabular-nums">
                {nestingResult.totalEstimatedMinutes} phút
              </div>
            </div>
          </div>
        )}

        <button
          type="button"
          disabled={!activeSheet}
          onClick={onDownloadCurrentNC}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
        >
          <Download className="h-3.5 w-3.5" />
          <span>
            Tải G-code Tấm #{activeSheet?.sheetIndex ?? 1} (
            {camSetup.post.fileExtension})
          </span>
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!nestingResult || nestingResult.sheets.length === 0}
            onClick={onDownloadAllNC}
            className="flex items-center justify-center gap-1.5 rounded-md border border-white/[0.08] bg-[#141822] px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-[#141822]/[0.06] disabled:opacity-40"
          >
            <FileCode2 className="h-3.5 w-3.5" />
            <span>Tất cả {camSetup.post.fileExtension}</span>
          </button>
          <button
            type="button"
            disabled={!activeSheet}
            onClick={onDownloadCurrentDXF}
            className="flex items-center justify-center gap-1.5 rounded-md border border-white/[0.08] bg-[#141822] px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-[#141822]/[0.06] disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Xuất DXF 2D</span>
          </button>
        </div>
      </section>
    </div>
  );
};

interface NestingViewportProps {
  theme?: 'dark' | 'light';
  selectedModuleCount: number;
  selectedPanelCount: number;
  nestingStale: boolean;
  lastNestedModuleCodes: string[];
  onRunNesting: () => void;
  nestingResult: NestingResult | null;
  nestingConfig: NestingConfig;
  camSetup: CamMachineSetup;
  onOpenCamModal: (tab: CamConfigTabId) => void;
  activeSheetIndex: number;
  onSelectSheetIndex: (idx: number) => void;
  onUpdateManualSheets: (nextSheets: NestedSheet[]) => void;
  hasManualEdits: boolean;
  onResetManualEdits: () => void;
  isComputing: boolean;
}

export const NestingViewport: React.FC<NestingViewportProps> = ({
  theme = 'dark',
  selectedModuleCount,
  selectedPanelCount,
  nestingStale,
  lastNestedModuleCodes,
  onRunNesting,
  nestingResult,
  nestingConfig,
  camSetup,
  onOpenCamModal,
  activeSheetIndex,
  onSelectSheetIndex,
  onUpdateManualSheets,
  hasManualEdits,
  onResetManualEdits,
  isComputing,
}) => {
  const isLight = theme === 'light';
  const [viewMode, setViewMode] = useState<'svg' | 'gcode'>('svg');
  const [manualMode, setManualMode] = useState(false);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragStateRef = useRef<{
    panelId: string;
    grabOffsetX: number;
    grabOffsetY: number;
  } | null>(null);

  const sheets = nestingResult?.sheets ?? [];
  const safeIdx = Math.min(activeSheetIndex, Math.max(0, sheets.length - 1));
  const activeSheet = sheets[safeIdx] ?? null;

  const selectedPart = useMemo(
    () =>
      activeSheet?.placements.find((p) => p.panelId === selectedPartId) ?? null,
    [activeSheet, selectedPartId],
  );

  const layerByKind = useMemo(
    () => new Map(camSetup.layers.map((l) => [l.id, l])),
    [camSetup.layers],
  );

  const collidingIds = useMemo(() => {
    if (!activeSheet) return new Set<string>();
    return detectSheetCollisions(activeSheet, nestingConfig.kerf);
  }, [activeSheet, nestingConfig.kerf]);

  const gcodeText = useMemo(() => {
    if (!activeSheet) return '';
    return generateSheetGCode(activeSheet, nestingConfig, camSetup);
  }, [activeSheet, nestingConfig, camSetup]);

  const gcodeLines = useMemo(() => gcodeText.split('\n'), [gcodeText]);

  const handleCopyGcode = async () => {
    try {
      await navigator.clipboard.writeText(gcodeText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  // Manual Nesting mutation helpers
  const mutateActiveSheet = (updater: (sheet: NestedSheet) => NestedSheet) => {
    if (!activeSheet) return;
    const nextSheets = sheets.map((s, idx) =>
      idx === safeIdx
        ? recalculateSheetMetrics(updater(s), nestingConfig)
        : s,
    );
    onUpdateManualSheets(nextSheets);
  };

  const clientToCncCoords = (
    clientX: number,
    clientY: number,
    sheetH: number,
  ): {x: number; y: number} | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const svgPt = pt.matrixTransform(ctm.inverse());
    return {
      x: svgPt.x,
      y: sheetH - svgPt.y,
    };
  };

  const handlePartPointerDown = (
    e: React.PointerEvent<SVGGElement>,
    part: PlacedPanel,
  ) => {
    e.stopPropagation();
    setSelectedPartId(part.panelId);
    if (!manualMode || !activeSheet) return;
    const cncPt = clientToCncCoords(
      e.clientX,
      e.clientY,
      activeSheet.sheetWidth,
    );
    if (!cncPt) return;
    dragStateRef.current = {
      panelId: part.panelId,
      grabOffsetX: cncPt.x - part.x,
      grabOffsetY: cncPt.y - part.y,
    };
    (e.currentTarget as SVGGElement).setPointerCapture(e.pointerId);
  };

  const handlePartPointerMove = (e: React.PointerEvent<SVGGElement>) => {
    const drag = dragStateRef.current;
    if (!drag || !manualMode || !activeSheet) return;
    const cncPt = clientToCncCoords(
      e.clientX,
      e.clientY,
      activeSheet.sheetWidth,
    );
    if (!cncPt) return;

    const part = activeSheet.placements.find((p) => p.panelId === drag.panelId);
    if (!part) return;
    const otherParts = activeSheet.placements.filter(
      (p) => p.panelId !== drag.panelId,
    );

    const snapped = snapManualPosition(
      part,
      cncPt.x - drag.grabOffsetX,
      cncPt.y - drag.grabOffsetY,
      otherParts,
      activeSheet,
      nestingConfig.kerf,
      snapEnabled,
    );

    mutateActiveSheet((s) => ({
      ...s,
      usableOffcuts: [],
      placements: s.placements.map((p) =>
        p.panelId === drag.panelId
          ? movePlacedPanel(p, snapped.x, snapped.y)
          : p,
      ),
    }));
  };

  const handlePartPointerUp = (e: React.PointerEvent<SVGGElement>) => {
    if (dragStateRef.current) {
      dragStateRef.current = null;
      try {
        (e.currentTarget as SVGGElement).releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  const handleManualRotateSelected = () => {
    if (!selectedPart || !activeSheet) return;
    mutateActiveSheet((s) => ({
      ...s,
      usableOffcuts: [],
      placements: s.placements.map((p) =>
        p.panelId === selectedPart.panelId
          ? rotatePlacedPanel90(p, s, nestingConfig)
          : p,
      ),
    }));
  };

  const handleManualMoveSelected = (nextX: number, nextY: number) => {
    if (!selectedPart || !activeSheet) return;
    const clampedX = Math.max(
      0,
      Math.min(activeSheet.sheetLength - selectedPart.width, nextX),
    );
    const clampedY = Math.max(
      0,
      Math.min(activeSheet.sheetWidth - selectedPart.height, nextY),
    );
    mutateActiveSheet((s) => ({
      ...s,
      usableOffcuts: [],
      placements: s.placements.map((p) =>
        p.panelId === selectedPart.panelId
          ? movePlacedPanel(p, clampedX, clampedY)
          : p,
      ),
    }));
  };

  const handleShiftCutOrder = (delta: -1 | 1) => {
    if (!selectedPart || !activeSheet) return;
    const ordered = [...activeSheet.placements].sort(
      (a, b) => a.cutOrder - b.cutOrder,
    );
    const idx = ordered.findIndex((p) => p.panelId === selectedPart.panelId);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= ordered.length) return;
    const [moved] = ordered.splice(idx, 1);
    ordered.splice(target, 0, moved);
    const orderMap = new Map(ordered.map((p, i) => [p.panelId, i + 1]));
    mutateActiveSheet((s) => ({
      ...s,
      placements: s.placements.map((p) => ({
        ...p,
        cutOrder: orderMap.get(p.panelId) ?? p.cutOrder,
      })),
    }));
  };

  const handleAddBlankSheet = () => {
    if (!activeSheet) return;
    const newSheetIndex = sheets.length + 1;
    const blank: NestedSheet = {
      sheetIndex: newSheetIndex,
      isStockOffcut: false,
      materialKey: activeSheet.materialKey,
      materialLabel: activeSheet.materialLabel,
      thickness: activeSheet.thickness,
      sheetLength: nestingConfig.sheetLength,
      sheetWidth: nestingConfig.sheetWidth,
      trimMargin: nestingConfig.trimMargin,
      algorithmUsed: activeSheet.algorithmUsed,
      placements: [],
      usableOffcuts: [],
      usedAreaMm2: 0,
      totalUsableAreaMm2:
        (nestingConfig.sheetLength - 2 * nestingConfig.trimMargin) *
        (nestingConfig.sheetWidth - 2 * nestingConfig.trimMargin),
      utilizationPct: 0,
      estimatedCutLengthM: 0,
      estimatedCncMinutes: 0,
    };
    onUpdateManualSheets([...sheets, blank]);
    onSelectSheetIndex(sheets.length);
    setSelectedPartId(null);
  };

  const handleMovePartToSheet = (targetSheetIdx: number) => {
    if (!selectedPart || !activeSheet || targetSheetIdx === safeIdx) return;
    const targetSheet = sheets[targetSheetIdx];
    if (!targetSheet) return;

    const movedPart = movePlacedPanel(
      selectedPart,
      targetSheet.trimMargin,
      targetSheet.trimMargin,
    );

    const nextSheets = sheets.map((s, idx) => {
      if (idx === safeIdx) {
        const remaining = s.placements
          .filter((p) => p.panelId !== selectedPart.panelId)
          .map((p, i) => ({...p, cutOrder: i + 1}));
        return recalculateSheetMetrics(
          {...s, usableOffcuts: [], placements: remaining},
          nestingConfig,
        );
      }
      if (idx === targetSheetIdx) {
        const added = {
          ...movedPart,
          cutOrder: s.placements.length + 1,
        };
        return recalculateSheetMetrics(
          {...s, usableOffcuts: [], placements: [...s.placements, added]},
          nestingConfig,
        );
      }
      return s;
    });

    onUpdateManualSheets(nextSheets);
    onSelectSheetIndex(targetSheetIdx);
    setSelectedPartId(movedPart.panelId);
  };

  if (isComputing && !nestingResult) {
    return (
      <div className="flex h-full items-center justify-center bg-[#10141E] text-xs text-slate-400">
        Đang chạy tối ưu hóa KSU trên Web Worker...
      </div>
    );
  }

  if (!activeSheet) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-[#10141E] p-6 text-center">
        <div className="max-w-md space-y-3 rounded-2xl border border-white/[0.08] bg-[#141822] p-6 shadow-xl">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/15 text-blue-400 ring-1 ring-blue-500/30">
            <LayoutGrid className="h-5 w-5" />
          </div>
          <h3 className="text-sm font-semibold text-slate-100">
            {selectedModuleCount > 0
              ? 'Sẵn sàng xếp ván Nesting KSU'
              : 'Chưa chọn hệ tủ để chạy Nesting'}
          </h3>
          <p className="text-xs leading-relaxed text-slate-400">
            {selectedModuleCount > 0
              ? `Phần mềm không tự động chạy Nesting. Đang chọn ${selectedModuleCount} hệ tủ (${selectedPanelCount} tấm ván) — nhấn nút bên dưới để chạy xếp ván tối ưu & tạo mã G-code.`
              : 'Hãy tích chọn một hoặc nhiều hệ tủ ở cột bên trái rồi nhấn Chạy Nesting.'}
          </p>
          {selectedModuleCount > 0 && (
            <button
              type="button"
              disabled={isComputing}
              onClick={onRunNesting}
              className="mt-1 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-blue-500 disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5" />
              <span>
                Chạy xếp ván Nesting ({selectedModuleCount} hệ tủ ·{' '}
                {selectedPanelCount} tấm)
              </span>
            </button>
          )}
        </div>
      </div>
    );
  }

  const sheetW = activeSheet.sheetLength;
  const sheetH = activeSheet.sheetWidth;
  const margin = activeSheet.trimMargin;
  const pad = 65;

  const orderedPlacements = [...activeSheet.placements].sort(
    (a, b) => a.cutOrder - b.cutOrder,
  );
  const tspPoints = orderedPlacements
    .map((p) => `${p.x + p.width / 2},${sheetH - (p.y + p.height / 2)}`)
    .join(' ');

  const profileEnabled = layerByKind.get('cut_profile')?.enabled ?? true;
  const onionLayerEnabled = layerByKind.get('cut_onion_skin')?.enabled ?? true;

  const compatibleTargetSheets = sheets
    .map((s, idx) => ({sheet: s, idx}))
    .filter(
      ({sheet, idx}) =>
        idx !== safeIdx &&
        sheet.materialKey === activeSheet.materialKey &&
        sheet.thickness === activeSheet.thickness,
    );

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#10141E]">
      {/* Top Bar: Sheet Switcher + Manual Mode + View Mode */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#141822] px-4 py-2">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {sheets.map((s, idx) => {
            const active = idx === safeIdx;
            return (
              <button
                key={`${s.materialKey}_${s.sheetIndex}_${idx}`}
                type="button"
                onClick={() => {
                  onSelectSheetIndex(idx);
                  setSelectedPartId(null);
                }}
                className={`rounded-md border px-2.5 py-1.5 text-left text-xs whitespace-nowrap transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-500/15 font-semibold text-blue-200'
                    : 'border-white/[0.08] bg-[#141822] text-slate-400 hover:bg-[#141822]/[0.06]'
                }`}
              >
                <span>
                  {s.isStockOffcut ? `Kho #${s.sheetIndex}` : `Tấm #${s.sheetIndex}`}
                </span>
                <span className="mx-1.5 text-slate-500">·</span>
                <span>{s.materialLabel}</span>
                <span className="mx-1.5 text-slate-500">·</span>
                <span className="font-mono tabular-nums">{s.utilizationPct}%</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {viewMode === 'svg' && (
            <button
              type="button"
              onClick={() => setManualMode((v) => !v)}
              className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                manualMode
                  ? 'border-orange-600 bg-orange-600 text-white'
                  : 'border-white/[0.08] bg-[#141822] text-slate-500 hover:bg-[#141822]/[0.06]'
              }`}
            >
              <Hand className="h-3.5 w-3.5" />
              <span>{manualMode ? 'Đang xếp thủ công' : 'Xếp thủ công'}</span>
            </button>
          )}

          <div className="flex items-center rounded-md bg-[#0F131C] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('svg')}
              className={`flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                viewMode === 'svg'
                  ? 'bg-[#1E2536] text-slate-100 shadow-xs ring-1 ring-white/[0.08]'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Sơ đồ 2D</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('gcode')}
              className={`flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                viewMode === 'gcode'
                  ? 'bg-[#1E2536] text-slate-100 shadow-xs ring-1 ring-white/[0.08]'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>Mã G-code ({camSetup.post.fileExtension})</span>
            </button>
          </div>
        </div>
      </div>

      {viewMode === 'svg' ? (
        <div className="relative flex flex-1 min-h-0 flex-col">
          {/* Manual Nesting Control Bar (appears when Manual Mode is active) */}
          {manualMode && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/12 px-4 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSnapEnabled((v) => !v)}
                  className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium ${
                    snapEnabled
                      ? 'border-amber-500/60 bg-[#141822] text-amber-300'
                      : 'border-white/[0.08] bg-[#141822] text-slate-400'
                  }`}
                >
                  <Magnet className="h-3 w-3" />
                  <span>Hút mép Kerf {nestingConfig.kerf}mm</span>
                </button>

                {selectedPart ? (
                  <>
                    <span className="h-4 w-px bg-amber-500/30" />
                    <span className="font-mono text-[11px] font-bold text-slate-100">
                      {selectedPart.code}
                    </span>

                    <button
                      type="button"
                      onClick={handleManualRotateSelected}
                      className="flex items-center gap-1 rounded border border-white/[0.08] bg-[#141822] px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-[#141822]/[0.06]"
                      title="Xoay tấm 90 độ (đồng bộ tọa độ lỗ khoan)"
                    >
                      <RotateCw className="h-3 w-3 text-blue-400" />
                      <span>Xoay 90°</span>
                    </button>

                    {/* Direct X / Y numeric inputs */}
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] text-slate-400">X</span>
                      <NumericInput
                        value={Math.round(selectedPart.x)}
                        min={0}
                        max={sheetW}
                        step={5}
                        onChange={(v) =>
                          handleManualMoveSelected(v, selectedPart.y)
                        }
                        className="h-7 w-16 rounded border border-white/[0.08] bg-[#141822] px-1.5 font-mono text-[11px] tabular-nums focus:border-blue-600 focus:outline-none"
                      />
                      <span className="text-[11px] text-slate-400">Y</span>
                      <NumericInput
                        value={Math.round(selectedPart.y)}
                        min={0}
                        max={sheetH}
                        step={5}
                        onChange={(v) =>
                          handleManualMoveSelected(selectedPart.x, v)
                        }
                        className="h-7 w-16 rounded border border-white/[0.08] bg-[#141822] px-1.5 font-mono text-[11px] tabular-nums focus:border-blue-600 focus:outline-none"
                      />
                    </div>

                    {/* Nudge arrows (±5mm) */}
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          handleManualMoveSelected(
                            selectedPart.x - 5,
                            selectedPart.y,
                          )
                        }
                        className="rounded border border-white/[0.08] bg-[#141822] p-1 text-slate-400 hover:bg-[#141822]/[0.08]"
                        title="Dịch trái 5mm"
                      >
                        <ArrowLeft className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleManualMoveSelected(
                            selectedPart.x + 5,
                            selectedPart.y,
                          )
                        }
                        className="rounded border border-white/[0.08] bg-[#141822] p-1 text-slate-400 hover:bg-[#141822]/[0.08]"
                        title="Dịch phải 5mm"
                      >
                        <ArrowRight className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleManualMoveSelected(
                            selectedPart.x,
                            selectedPart.y + 5,
                          )
                        }
                        className="rounded border border-white/[0.08] bg-[#141822] p-1 text-slate-400 hover:bg-[#141822]/[0.08]"
                        title="Dịch lên 5mm"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleManualMoveSelected(
                            selectedPart.x,
                            selectedPart.y - 5,
                          )
                        }
                        className="rounded border border-white/[0.08] bg-[#141822] p-1 text-slate-400 hover:bg-[#141822]/[0.08]"
                        title="Dịch xuống 5mm"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                    </div>

                    {/* Cut Order shift */}
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] text-slate-400">
                        Cắt #{selectedPart.cutOrder}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleShiftCutOrder(-1)}
                        className="rounded border border-white/[0.08] bg-[#141822] px-1.5 py-0.5 text-[10px] hover:bg-[#141822]/[0.08]"
                        title="Cắt sớm hơn"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        onClick={() => handleShiftCutOrder(1)}
                        className="rounded border border-white/[0.08] bg-[#141822] px-1.5 py-0.5 text-[10px] hover:bg-[#141822]/[0.08]"
                        title="Cắt muộn hơn"
                      >
                        ↓
                      </button>
                    </div>

                    {/* Move to another sheet */}
                    {compatibleTargetSheets.length > 0 && (
                      <select
                        value=""
                        onChange={(e) => {
                          if (e.target.value !== '') {
                            handleMovePartToSheet(Number(e.target.value));
                          }
                        }}
                        className="h-7 rounded border border-white/[0.08] bg-[#141822] px-2 text-[11px] text-slate-500"
                      >
                        <option value="">Chuyển sang tấm...</option>
                        {compatibleTargetSheets.map(({sheet, idx}) => (
                          <option key={idx} value={idx}>
                            Tấm #{sheet.sheetIndex} ({sheet.placements.length}{' '}
                            tấm)
                          </option>
                        ))}
                      </select>
                    )}
                  </>
                ) : (
                  <span className="text-[11px] text-amber-200">
                    Kéo thả trực tiếp bất kỳ tấm nào trên phôi ván để xếp thủ
                    công (tự đồng bộ tọa độ khoan CNC)
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleAddBlankSheet}
                  className="flex items-center gap-1 rounded border border-white/[0.08] bg-[#141822] px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-[#141822]/[0.06]"
                >
                  <Plus className="h-3 w-3" />
                  <span>Tấm trắng mới</span>
                </button>
                {hasManualEdits && (
                  <button
                    type="button"
                    onClick={onResetManualEdits}
                    className="flex items-center gap-1 rounded border border-amber-500/40 bg-[#141822] px-2 py-1 text-[11px] font-medium text-amber-300 hover:bg-amber-500/25"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Khôi phục KSU</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Legend & Zoom */}
          <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] bg-[#141822]/95 px-4 py-1.5 text-[11px] text-slate-400">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {camSetup.layers
                .filter((l) => l.enabled)
                .sort((a, b) => a.order - b.order)
                .map((l, idx) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => onOpenCamModal('layers')}
                    className="flex items-center gap-1 hover:text-slate-100"
                    title={`${l.label} (Nhấp để cấu hình dao & thứ tự layer)`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-xs"
                      style={{backgroundColor: l.colorHex}}
                    />
                    <span className="font-mono text-[10px]">
                      {idx + 1}.{l.layerCode}
                    </span>
                  </button>
                ))}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setZoom((z) =>
                    Math.max(0.6, Math.round((z - 0.15) * 100) / 100),
                  )
                }
                className="flex h-6 w-6 items-center justify-center rounded border border-white/[0.08] bg-[#141822] text-slate-400 hover:bg-[#141822]/[0.06]"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="h-6 rounded border border-white/[0.08] bg-[#141822] px-2 font-mono text-[11px] tabular-nums hover:bg-[#141822]/[0.06]"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() =>
                  setZoom((z) =>
                    Math.min(2.2, Math.round((z + 0.15) * 100) / 100),
                  )
                }
                className="flex h-6 w-6 items-center justify-center rounded border border-white/[0.08] bg-[#141822] text-slate-400 hover:bg-[#141822]/[0.06]"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-1 items-center justify-center overflow-auto p-5">
            <div
              style={{
                width: `${Math.round(zoom * 100)}%`,
                maxWidth: zoom <= 1 ? '1080px' : 'none',
              }}
            >
              <svg
                ref={svgRef}
                viewBox={`${-pad} ${-pad} ${sheetW + pad * 2} ${sheetH + pad * 2}`}
                className="h-auto w-full select-none rounded-md border border-white/[0.12] bg-[#141822] shadow-xs"
                onClick={() => setSelectedPartId(null)}
              >
                {/* Raw Sheet */}
                <rect
                  x={0}
                  y={0}
                  width={sheetW}
                  height={sheetH}
                  fill={isLight ? '#E2E8F0' : '#111622'}
                  stroke={isLight ? '#475569' : '#475569'}
                  strokeWidth={3}
                />
                {/* Usable Margin */}
                <rect
                  x={margin}
                  y={margin}
                  width={sheetW - 2 * margin}
                  height={sheetH - 2 * margin}
                  fill={isLight ? '#FFFFFF' : '#161D2C'}
                  stroke={isLight ? '#94A3B8' : '#475569'}
                  strokeWidth={2}
                  strokeDasharray="16 10"
                />

                {/* Usable Offcuts */}
                {activeSheet.usableOffcuts.map((off, idx) => {
                  const oy = sheetH - (off.y + off.height);
                  return (
                    <g key={`off_${idx}`}>
                      <rect
                        x={off.x}
                        y={oy}
                        width={off.width}
                        height={off.height}
                        fill="#0C4A6E"
                        fillOpacity={0.35}
                        stroke="#38BDF8"
                        strokeWidth={2.5}
                        strokeDasharray="14 8"
                      />
                      <text
                        x={off.x + off.width / 2}
                        y={oy + off.height / 2 - 8}
                        textAnchor="middle"
                        fontSize={24}
                        fontWeight={600}
                        fontFamily="Plus Jakarta Sans, sans-serif"
                        fill="#7DD3FC"
                      >
                        VÁN DƯ TÁI DÙNG
                      </text>
                      <text
                        x={off.x + off.width / 2}
                        y={oy + off.height / 2 + 24}
                        textAnchor="middle"
                        fontSize={22}
                        fontFamily="JetBrains Mono, monospace"
                        fill="#38BDF8"
                      >
                        {off.width}×{off.height} mm ({off.areaM2} m²)
                      </text>
                    </g>
                  );
                })}

                {/* Dimensions */}
                <text
                  x={sheetW / 2}
                  y={-22}
                  textAnchor="middle"
                  fontSize={32}
                  fontFamily="JetBrains Mono, monospace"
                  fill="#94A3B8"
                >
                  {sheetW} mm ({hasManualEdits ? 'XẾP THỦ CÔNG' : activeSheet.algorithmUsed.toUpperCase()} · Vân →)
                </text>
                <text
                  x={-24}
                  y={sheetH / 2}
                  textAnchor="middle"
                  fontSize={32}
                  fontFamily="JetBrains Mono, monospace"
                  fill="#94A3B8"
                  transform={`rotate(-90 -24 ${sheetH / 2})`}
                >
                  {sheetH} mm
                </text>

                {/* CNC Origin */}
                <circle cx={0} cy={sheetH} r={14} fill="#F87171" />
                <text
                  x={22}
                  y={sheetH + 40}
                  fontSize={26}
                  fontFamily="JetBrains Mono, monospace"
                  fill="#F87171"
                >
                  Gốc CNC (0,0)
                </text>

                {/* Placed Parts */}
                {activeSheet.placements.map((part) => {
                  const svgX = part.x;
                  const svgY = sheetH - (part.y + part.height);
                  const isSel = selectedPartId === part.panelId;
                  const isColliding = collidingIds.has(part.panelId);
                  const minDim = Math.min(part.width, part.height);
                  const fontSize = Math.max(17, Math.min(32, minDim * 0.14));

                  const eb = part.edgeBanding;
                  const ebColor = (t: number) =>
                    t >= 1.8 ? '#EA580C' : t >= 0.8 ? '#16A34A' : '#0D9488';

                  return (
                    <g
                      key={part.panelId}
                      onPointerDown={(e) => handlePartPointerDown(e, part)}
                      onPointerMove={handlePartPointerMove}
                      onPointerUp={handlePartPointerUp}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedPartId(part.panelId);
                      }}
                      className={manualMode ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'}
                    >
                      {part.customContour && part.customContour.length >= 3 ? (
                        <>
                          {/* Subtle bounding box guide */}
                          <rect
                            x={svgX}
                            y={svgY}
                            width={part.width}
                            height={part.height}
                            fill="none"
                            stroke="#334155"
                            strokeWidth={1.5}
                            strokeDasharray="8 6"
                          />
                          {/* Exact CNC custom polygon contour */}
                          <polygon
                            points={part.customContour
                              .map((pt) => `${pt.x},${sheetH - pt.y}`)
                              .join(' ')}
                            fill={
                              isColliding
                                ? isLight
                                  ? '#FEE2E2'
                                  : '#450A0A'
                                : isSel
                                  ? isLight
                                    ? '#DBEAFE'
                                    : '#1E3A5F'
                                  : isLight
                                    ? '#EFF6FF'
                                    : '#1D2B44'
                            }
                            stroke={
                              isColliding
                                ? '#DC2626'
                                : isSel
                                  ? isLight
                                    ? '#1D4ED8'
                                    : '#60A5FA'
                                  : profileEnabled
                                    ? isLight
                                      ? '#1D4ED8'
                                      : '#60A5FA'
                                    : '#94A3B8'
                            }
                            strokeDasharray={profileEnabled ? undefined : '10 8'}
                            strokeWidth={isColliding || isSel ? 5.5 : 3.2}
                          />
                        </>
                      ) : (
                        <rect
                          x={svgX}
                          y={svgY}
                          width={part.width}
                          height={part.height}
                          fill={
                            isColliding
                              ? isLight
                                ? '#FEE2E2'
                                : '#450A0A'
                              : isSel
                                ? isLight
                                  ? '#DBEAFE'
                                  : '#1E3A5F'
                                : part.usesOnionSkin && onionLayerEnabled
                                  ? isLight
                                    ? '#FFF7ED'
                                    : '#3B2613'
                                  : isLight
                                    ? '#FEF9EE'
                                    : '#222B3E'
                          }
                          stroke={
                            isColliding
                              ? '#DC2626'
                              : isSel
                                ? isLight
                                  ? '#1D4ED8'
                                  : '#60A5FA'
                                : profileEnabled
                                  ? isLight
                                    ? '#334155'
                                    : '#64748B'
                                  : '#94A3B8'
                          }
                          strokeDasharray={profileEnabled ? undefined : '10 8'}
                          strokeWidth={isColliding || isSel ? 5.5 : 2.5}
                        />
                      )}

                      {/* Edge Banding Bars */}
                      {!part.rotated && (
                        <>
                          {eb.right > 0 && (
                            <line
                              x1={svgX + 4}
                              y1={svgY + 4}
                              x2={svgX + part.width - 4}
                              y2={svgY + 4}
                              stroke={ebColor(eb.right)}
                              strokeWidth={5}
                            />
                          )}
                          {eb.left > 0 && (
                            <line
                              x1={svgX + 4}
                              y1={svgY + part.height - 4}
                              x2={svgX + part.width - 4}
                              y2={svgY + part.height - 4}
                              stroke={ebColor(eb.left)}
                              strokeWidth={5}
                            />
                          )}
                          {eb.bottom > 0 && (
                            <line
                              x1={svgX + 4}
                              y1={svgY + 4}
                              x2={svgX + 4}
                              y2={svgY + part.height - 4}
                              stroke={ebColor(eb.bottom)}
                              strokeWidth={5}
                            />
                          )}
                          {eb.top > 0 && (
                            <line
                              x1={svgX + part.width - 4}
                              y1={svgY + 4}
                              x2={svgX + part.width - 4}
                              y2={svgY + part.height - 4}
                              stroke={ebColor(eb.top)}
                              strokeWidth={5}
                            />
                          )}
                        </>
                      )}

                      {/* Mapped CNC Ops filtered by active Layer Config */}
                      {part.ops.map((op) => {
                        const lKind = mapOpToLayerKind(op);
                        const lCfg = layerByKind.get(lKind);
                        if (lCfg && !lCfg.enabled) return null;
                        const color = lCfg?.colorHex ?? '#0D9488';

                        const ox = op.x;
                        const oy = sheetH - op.y;
                        if (
                          op.kind === 'led_groove' &&
                          op.x2 !== undefined &&
                          op.y2 !== undefined
                        ) {
                          return (
                            <g key={op.id}>
                              <line
                                x1={ox}
                                y1={oy}
                                x2={op.x2}
                                y2={sheetH - op.y2}
                                stroke="#F59E0B"
                                strokeWidth={Math.max(8, op.diameter)}
                                strokeOpacity={0.55}
                              />
                              <line
                                x1={ox}
                                y1={oy}
                                x2={op.x2}
                                y2={sheetH - op.y2}
                                stroke="#FEF3C7"
                                strokeWidth={Math.max(2.5, op.diameter * 0.25)}
                                strokeOpacity={0.95}
                              />
                            </g>
                          );
                        }
                        if (
                          op.kind === 'back_groove' &&
                          op.x2 !== undefined &&
                          op.y2 !== undefined
                        ) {
                          return (
                            <line
                              key={op.id}
                              x1={ox}
                              y1={oy}
                              x2={op.x2}
                              y2={sheetH - op.y2}
                              stroke={color}
                              strokeWidth={Math.max(6, op.diameter)}
                              strokeOpacity={0.7}
                            />
                          );
                        }

                        return (
                          <circle
                            key={op.id}
                            cx={ox}
                            cy={oy}
                            r={Math.max(6, op.diameter / 2)}
                            fill={color}
                            fillOpacity={0.85}
                            stroke="#0B0D11"
                            strokeWidth={1.5}
                          />
                        );
                      })}

                      {/* Holding Tabs */}
                      {nestingConfig.enableTabs &&
                        profileEnabled &&
                        part.tabs.map((tab, tIdx) => (
                          <line
                            key={tIdx}
                            x1={tab.x1}
                            y1={sheetH - tab.y1}
                            x2={tab.x2}
                            y2={sheetH - tab.y2}
                            stroke="#059669"
                            strokeWidth={10}
                            strokeLinecap="round"
                          />
                        ))}

                      {/* Cut Order Badge */}
                      {nestingConfig.showToolpathOrder && (
                        <g>
                          <circle
                            cx={svgX + 24}
                            cy={svgY + 24}
                            r={16}
                            fill={isColliding ? '#DC2626' : '#0B0D11'}
                            stroke={isColliding ? '#FCA5A5' : '#64748B'}
                            strokeWidth={2}
                            fillOpacity={0.92}
                          />
                          <text
                            x={svgX + 24}
                            y={svgY + 31}
                            textAnchor="middle"
                            fontSize={18}
                            fontWeight={700}
                            fontFamily="JetBrains Mono, monospace"
                            fill="#F8FAFC"
                          >
                            {part.cutOrder}
                          </text>
                        </g>
                      )}

                      {/* Part Code + Size */}
                      <text
                        x={svgX + part.width / 2}
                        y={svgY + part.height / 2 - fontSize * 0.25}
                        textAnchor="middle"
                        fontSize={fontSize}
                        fontWeight={700}
                        fontFamily="Plus Jakarta Sans, sans-serif"
                        fill={isLight ? '#0F172A' : '#F1F5F9'}
                      >
                        {part.code}
                        {part.rotated ? ' ↻90°' : ''}
                      </text>
                      <text
                        x={svgX + part.width / 2}
                        y={svgY + part.height / 2 + fontSize * 0.8}
                        textAnchor="middle"
                        fontSize={Math.max(14, fontSize * 0.75)}
                        fontFamily="JetBrains Mono, monospace"
                        fill={isLight ? '#475569' : '#94A3B8'}
                      >
                        {part.cutLength}×{part.cutWidth}
                        {part.usesOnionSkin && onionLayerEnabled ? ' · SKIN' : ''}
                      </text>
                    </g>
                  );
                })}

                {/* TSP Rapid Toolpath Overlay */}
                {nestingConfig.showToolpathOrder &&
                  orderedPlacements.length > 1 && (
                    <polyline
                      points={tspPoints}
                      fill="none"
                      stroke="#DC2626"
                      strokeWidth={3}
                      strokeOpacity={0.45}
                      strokeDasharray="12 10"
                      pointerEvents="none"
                    />
                  )}
              </svg>
            </div>
          </div>

          {/* Bottom Inspector */}
          <div className="flex items-center justify-between gap-4 border-t border-white/[0.08] bg-[#141822] px-4 py-2 text-xs text-slate-400">
            {collidingIds.size > 0 ? (
              <div className="flex items-center gap-1.5 font-semibold text-red-400">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Cảnh báo: {collidingIds.size} tấm bị chồng lấn mạch dao hoặc
                  vượt mép lẹm biên! Kéo điều chỉnh lại trước khi xuất G-code.
                </span>
              </div>
            ) : selectedPart ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-semibold text-slate-100">
                  #{selectedPart.cutOrder} · {selectedPart.code} (
                  {selectedPart.name})
                </span>
                <span className="text-slate-500">|</span>
                <span className="font-mono tabular-nums">
                  Cắt: {selectedPart.cutLength}×{selectedPart.cutWidth} mm
                </span>
                <span className="text-slate-500">|</span>
                <span className="font-mono tabular-nums">
                  X={selectedPart.x}, Y={selectedPart.y}
                </span>
              </div>
            ) : (
              <span>
                Tấm #{activeSheet.sheetIndex}: {activeSheet.placements.length}{' '}
                chi tiết · Tận dụng {activeSheet.utilizationPct}% · Ước tính{' '}
                {activeSheet.estimatedCncMinutes} phút CNC
              </span>
            )}
            <span className="shrink-0 font-mono text-[11px] text-slate-400 tabular-nums">
              {nestingStale
                ? '⚠ Cần chạy lại · '
                : lastNestedModuleCodes.length > 0
                  ? `${lastNestedModuleCodes.join(', ')} · `
                  : ''}
              Post: {camSetup.post.machineName.split(' ')[0]} ·{' '}
              {camSetup.layers.filter((l) => l.enabled).length} layer
            </span>
          </div>
        </div>
      ) : (
        /* Live G-code Preview with Post Header/Footer, Tool Notes & Layer Order */
        <div className="flex flex-1 min-h-0 flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#141822] px-4 py-2 text-xs">
            <div className="text-slate-400 tabular-nums">
              <span className="font-semibold text-slate-100">
                Sheet_{activeSheet.sheetIndex}_{activeSheet.materialKey}
                {camSetup.post.fileExtension}
              </span>
              <span className="mx-2 text-slate-500">·</span>
              <span className="font-mono">{gcodeLines.length} dòng</span>
              <span className="mx-2 text-slate-500">·</span>
              <span>{camSetup.post.machineName}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenCamModal('post')}
                className="flex items-center gap-1 rounded border border-white/[0.08] bg-[#141822] px-2.5 py-1 text-xs font-medium text-blue-400 hover:bg-blue-500/15"
              >
                <Cpu className="h-3.5 w-3.5" />
                <span>Sửa Post / Dao / Layer</span>
              </button>
              <button
                type="button"
                onClick={handleCopyGcode}
                className="flex items-center gap-1.5 rounded border border-white/[0.08] bg-[#141822] px-2.5 py-1 text-xs font-medium text-slate-500 hover:bg-[#141822]/[0.06]"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Đã chép</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Sao chép</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    `WoodCAM_Sheet${activeSheet.sheetIndex}_${activeSheet.thickness}mm${camSetup.post.fileExtension}`,
                    gcodeText,
                  )
                }
                className="flex items-center gap-1.5 rounded bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Tải {camSetup.post.fileExtension}</span>
              </button>
            </div>
          </div>

          <div className="gcode-terminal flex-1 overflow-auto bg-[#0B0E15] p-4 font-mono text-xs leading-relaxed text-slate-200">
            <table className="w-full border-collapse">
              <tbody>
                {gcodeLines.map((line, i) => {
                  const trimmed = line.trim();
                  const isNote =
                    trimmed.includes('TOOL NOTE') || trimmed.includes('NOTE:');
                  const isLayerHeader = trimmed.includes('--- LAYER');
                  const isComment = trimmed.startsWith('(');
                  const isTool =
                    /^T\d+/.test(trimmed) || /^N\d+\s+T\d+/.test(trimmed);
                  const isTabOrSkin =
                    trimmed.includes('Holding Tab') ||
                    trimmed.includes('ONION SKIN');
                  return (
                    <tr key={i} className="hover:bg-blue-500/60">
                      <td className="w-12 select-none pr-4 text-right text-slate-400 tabular-nums">
                        {i + 1}
                      </td>
                      <td
                        className={
                          isLayerHeader
                            ? 'font-semibold text-sky-300'
                            : isNote
                              ? 'text-teal-300'
                              : isTabOrSkin
                                ? 'text-emerald-400'
                                : isTool
                                  ? 'font-semibold text-amber-300'
                                  : isComment
                                    ? 'text-slate-400'
                                    : 'text-slate-100'
                        }
                      >
                        {line || ' '}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export {downloadTextFile, generateSheetDXF, generateSheetGCode};
