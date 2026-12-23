import React, {useState} from 'react';
import {
  Briefcase,
  CopyPlus,
  ExternalLink,
  Layers,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {NumericInput} from './NumericInput';
import {
  applyBlumPresetToHardware,
  BLUM_HARDWARE_PRESETS,
  BLUM_VN_REFERENCE_URL,
  cloneHardwareFromBlum,
  mergeBlumCatalogIntoHardware,
} from '../config/blumCatalog';
import {formatVnd} from '../engine/bom';
import {
  BoardCoreType,
  HardwareCategory,
  ProjectDeclaration,
  ProjectHardwareItem,
  ProjectMaterial,
} from '../types/cabinet';

type CatalogTab = 'info' | 'materials' | 'hardware';

interface ProjectDeclarationModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: ProjectDeclaration;
  onChangeProject: (next: ProjectDeclaration) => void;
}

const CORE_TYPES: BoardCoreType[] = [
  'MDF Lõi xanh',
  'MFC',
  'Plywood',
  'Nhựa WPB',
  'Acrylic',
  'Laminate',
];

const HARDWARE_CATEGORIES: {id: HardwareCategory | 'all'; label: string}[] = [
  {id: 'all', label: 'Tất cả'},
  {id: 'hinge', label: 'Bản lề Blum'},
  {id: 'lift', label: 'Tay nâng AVENTOS'},
  {id: 'box_system', label: 'Ray hộp Blum'},
  {id: 'slide', label: 'Ray trượt gỗ'},
  {id: 'connector', label: 'Liên kết CNC'},
  {id: 'edge_band', label: 'Chỉ dán cạnh'},
  {id: 'accessory', label: 'TIP-ON & Phụ kiện'},
];

function formatHwTechSummary(h: ProjectHardwareItem): string {
  const chips: string[] = [];
  if (h.openingAngleDeg) chips.push(`Góc ${h.openingAngleDeg}°`);
  if (h.drillCupDiaMm && h.drillCupDepthMm) {
    chips.push(`Chén Ø${h.drillCupDiaMm}×${h.drillCupDepthMm}mm`);
  }
  if (h.loadCapacityKg) chips.push(`Tải ${h.loadCapacityKg}kg`);
  if (h.widthDeductionMm) chips.push(`LW−${h.widthDeductionMm}mm`);
  if (h.minCabinetHeightMm && h.maxCabinetHeightMm) {
    chips.push(`KH ${h.minCabinetHeightMm}–${h.maxCabinetHeightMm}`);
  }
  if (h.zeroProtrusion) chips.push('Zero-Protrusion');
  return chips.join(' · ');
}

export const ProjectDeclarationModal: React.FC<ProjectDeclarationModalProps> = ({
  isOpen,
  onClose,
  project,
  onChangeProject,
}) => {
  const [tab, setTab] = useState<CatalogTab>('materials');
  const [hwFilter, setHwFilter] = useState<HardwareCategory | 'all'>('all');

  if (!isOpen) return null;

  const updateMaterial = (id: string, patch: Partial<ProjectMaterial>) => {
    onChangeProject({
      ...project,
      materials: project.materials.map((m) =>
        m.id === id ? {...m, ...patch} : m,
      ),
    });
  };

  const addMaterial = () => {
    const idx = project.materials.length + 1;
    const newMat: ProjectMaterial = {
      id: `mat_custom_${Date.now()}`,
      code: `MS ${400 + idx}`,
      name: `Ván mới dự án #${idx}`,
      shortLabel: `Ván mới #${idx}`,
      coreType: 'MDF Lõi xanh',
      thickness: 17,
      sheetLength: 2440,
      sheetWidth: 1220,
      colorHex: '#B69574',
      grainHex: '#957353',
      roughness: 0.58,
      hasGrain: true,
      unitPriceVnd: 620000,
    };
    onChangeProject({
      ...project,
      materials: [...project.materials, newMat],
    });
  };

  const deleteMaterial = (id: string) => {
    if (project.materials.length <= 2) return;
    onChangeProject({
      ...project,
      materials: project.materials.filter((m) => m.id !== id),
    });
  };

  const updateHardware = (id: string, patch: Partial<ProjectHardwareItem>) => {
    onChangeProject({
      ...project,
      hardware: project.hardware.map((h) =>
        h.id === id ? {...h, ...patch} : h,
      ),
    });
  };

  const addHardware = () => {
    const idx = project.hardware.length + 1;
    const cat: HardwareCategory =
      hwFilter === 'all' ? 'connector' : hwFilter;
    const newHw: ProjectHardwareItem = {
      id: `hw_custom_${Date.now()}`,
      code: `PK-${100 + idx}`,
      category: cat,
      name: 'Phụ kiện / Liên kết mới',
      brand: 'Häfele / Ivan',
      spec: 'Thông số tiêu chuẩn xưởng',
      unit: 'cái',
      diameterMm: cat === 'connector' ? 15 : undefined,
      depthMm: cat === 'connector' ? 13 : undefined,
      unitPriceVnd: 15000,
      enabled: true,
    };
    onChangeProject({
      ...project,
      hardware: [...project.hardware, newHw],
    });
  };

  const deleteHardware = (id: string) => {
    onChangeProject({
      ...project,
      hardware: project.hardware.filter((h) => h.id !== id),
    });
  };

  const handleCloneFromBlum = (item: ProjectHardwareItem) => {
    const customDerivedCount = project.hardware.filter(
      (h) => h.derivedFromCode === item.code,
    ).length;
    const cloned = cloneHardwareFromBlum(item, customDerivedCount);
    const idx = project.hardware.findIndex((h) => h.id === item.id);
    const nextHardware = [...project.hardware];
    nextHardware.splice(idx >= 0 ? idx + 1 : nextHardware.length, 0, cloned);
    onChangeProject({...project, hardware: nextHardware});
  };

  const handleSyncBlumStandard = () => {
    onChangeProject({
      ...project,
      hardware: mergeBlumCatalogIntoHardware(project.hardware),
    });
  };

  const handleApplyBlumPreset = (
    presetId: (typeof BLUM_HARDWARE_PRESETS)[number]['id'],
  ) => {
    onChangeProject({
      ...project,
      hardware: applyBlumPresetToHardware(project.hardware, presetId),
    });
  };

  const blumCount = project.hardware.filter(
    (h) => h.sourceStandard === 'blum_vn',
  ).length;

  const filteredHardware =
    hwFilter === 'all'
      ? project.hardware
      : project.hardware.filter((h) => h.category === hwFilter);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="flex h-[86vh] max-h-[800px] w-full max-w-[1040px] flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#141822] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-white/[0.08] bg-[#10141E] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-bold text-slate-100">
              Khai báo Vật tư Dự án & Phụ kiện Liên kết
            </h2>
            <p className="text-[11px] text-slate-400">
              {project.orderCode} · {project.projectName} — Đồng bộ trực tiếp
              sang gán vật liệu 3D, liên kết CNC và dự toán BOM
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-[#141822]/[0.1] hover:text-slate-100"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub-navigation */}
        <div className="flex shrink-0 items-center gap-6 border-b border-white/[0.08] bg-[#141822] px-5">
          {(
            [
              {
                id: 'materials',
                label: `Ván công nghiệp (${project.materials.length})`,
                icon: <Layers className="h-3.5 w-3.5" />,
              },
              {
                id: 'hardware',
                label: `Phụ kiện & Liên kết (${project.hardware.filter((h) => h.enabled).length}/${project.hardware.length})`,
                icon: <Wrench className="h-3.5 w-3.5" />,
              },
              {
                id: 'info',
                label: 'Thông tin dự án',
                icon: <Briefcase className="h-3.5 w-3.5" />,
              },
            ] as {id: CatalogTab; label: string; icon: React.ReactNode}[]
          ).map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`relative flex items-center gap-1.5 py-3 text-xs font-semibold transition-colors ${
                  active
                    ? 'text-blue-400'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
                {active && (
                  <span className="absolute right-0 bottom-0 left-0 h-0.5 bg-blue-600" />
                )}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* ============================================================== */}
          {/* TAB 1: KHAI BÁO VÁN CÔNG NGHIỆP                                */}
          {/* ============================================================== */}
          {tab === 'materials' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-400">
                  Khai báo mã ván, màu sắc bề mặt, độ dày và đơn giá theo tấm
                  (1220×2440mm) để áp dụng cho thùng, cánh hoặc từng tấm riêng lẻ.
                </p>
                <button
                  type="button"
                  onClick={addMaterial}
                  className="flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap hover:bg-blue-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Thêm mã ván</span>
                </button>
              </div>

              <div className="overflow-x-auto rounded-lg border border-white/[0.08]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-[#10141E] text-[11px] text-slate-400">
                    <tr className="border-b border-white/[0.08]">
                      <th className="px-3 py-2 font-medium">Màu</th>
                      <th className="px-2 py-2 font-medium">Mã ván</th>
                      <th className="px-2 py-2 font-medium">Tên hiển thị ngắn</th>
                      <th className="px-2 py-2 font-medium">Cốt ván</th>
                      <th className="px-2 py-2 text-right font-medium">Dày (mm)</th>
                      <th className="px-2 py-2 text-center font-medium">Vân gỗ</th>
                      <th className="px-2 py-2 text-right font-medium">
                        Đơn giá (VNĐ/tấm)
                      </th>
                      <th className="px-2 py-2 text-center font-medium">Xóa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {project.materials.map((m) => (
                      <tr key={m.id} className="hover:bg-[#141822]/[0.04]">
                        <td className="px-3 py-2">
                          <input
                            type="color"
                            value={m.colorHex}
                            onChange={(e) =>
                              updateMaterial(m.id, {
                                colorHex: e.target.value,
                                grainHex: e.target.value,
                              })
                            }
                            className="h-7 w-7 cursor-pointer rounded border border-white/[0.12] bg-[#141822] p-0.5"
                            title="Chọn màu bề mặt 3D"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={m.code}
                            onChange={(e) =>
                              updateMaterial(m.id, {code: e.target.value})
                            }
                            className="h-8 w-24 rounded border border-white/[0.08] bg-[#141822] px-2 font-mono text-xs text-slate-100"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={m.shortLabel}
                            onChange={(e) =>
                              updateMaterial(m.id, {
                                shortLabel: e.target.value,
                                name: e.target.value,
                              })
                            }
                            className="h-8 w-44 rounded border border-white/[0.08] bg-[#141822] px-2 text-xs font-medium text-slate-100"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <select
                            value={m.coreType}
                            onChange={(e) =>
                              updateMaterial(m.id, {
                                coreType: e.target.value as BoardCoreType,
                              })
                            }
                            className="h-8 rounded border border-white/[0.08] bg-[#141822] px-2 text-xs text-slate-200"
                          >
                            {CORE_TYPES.map((ct) => (
                              <option key={ct} value={ct}>
                                {ct}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-2 text-right">
                          <NumericInput
                            value={m.thickness}
                            min={3}
                            max={36}
                            step={1}
                            onChange={(v) =>
                              updateMaterial(m.id, {thickness: v})
                            }
                            className="h-8 w-16 rounded border border-white/[0.08] bg-[#141822] px-2 text-right font-mono text-xs tabular-nums focus:border-blue-600 focus:outline-none"
                          />
                        </td>
                        <td className="px-2 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={m.hasGrain}
                            onChange={(e) =>
                              updateMaterial(m.id, {hasGrain: e.target.checked})
                            }
                            className="h-4 w-4 rounded border-white/[0.12] text-blue-400"
                          />
                        </td>
                        <td className="px-2 py-2 text-right">
                          <NumericInput
                            value={m.unitPriceVnd}
                            min={0}
                            max={50000000}
                            step={10000}
                            onChange={(v) =>
                              updateMaterial(m.id, {unitPriceVnd: v})
                            }
                            className="h-8 w-28 rounded border border-white/[0.08] bg-[#141822] px-2 text-right font-mono text-xs tabular-nums focus:border-blue-600 focus:outline-none"
                          />
                        </td>
                        <td className="px-2 py-2 text-center">
                          <button
                            type="button"
                            disabled={project.materials.length <= 2}
                            onClick={() => deleteMaterial(m.id)}
                            className="rounded p-1.5 text-slate-400 hover:bg-red-500/15 hover:text-red-400 disabled:opacity-30"
                            title="Xóa mã ván"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 2: KHAI BÁO PHỤ KIỆN & LIÊN KẾT                            */}
          {/* ============================================================== */}
          {tab === 'hardware' && (
            <div className="space-y-3">
              {/* Blum Vietnam Standard Reference Header Banner */}
              <div className="rounded-lg border border-blue-500/25 bg-blue-500/[0.06] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-blue-400" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-100">
                        <span>Hệ phụ kiện chuẩn tham chiếu: Blum Việt Nam</span>
                        <span className="font-mono text-[10px] font-medium text-blue-300">
                          {blumCount} mã chuẩn
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Chuẩn kỹ thuật từ{' '}
                        <a
                          href={BLUM_VN_REFERENCE_URL}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-0.5 font-mono text-blue-400 underline decoration-blue-400/40 underline-offset-2 hover:text-blue-300"
                        >
                          blum.com/vn/vi
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>{' '}
                        (CLIP top BLUMOTION · AVENTOS top · LEGRABOX · MERIVOBOX · MOVENTO · TANDEM · TIP-ON). Nhấn nút nhân bản ở từng dòng để tùy chỉnh thành mã riêng của xưởng.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleSyncBlumStandard}
                    className="flex shrink-0 items-center gap-1.5 rounded-md border border-blue-400/35 bg-blue-600/20 px-2.5 py-1.5 text-[11px] font-semibold text-blue-200 whitespace-nowrap hover:bg-blue-600/30"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Nạp đủ bộ chuẩn Blum</span>
                  </button>
                </div>

                {/* Quick Blum System Presets */}
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-white/[0.07] pt-2.5">
                  <span className="text-[11px] font-medium text-slate-400 mr-1">
                    Cấu hình nhanh:
                  </span>
                  {BLUM_HARDWARE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleApplyBlumPreset(preset.id)}
                      title={preset.shortDesc}
                      className="rounded-md border border-white/[0.1] bg-[#10141E] px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-blue-500/50 hover:bg-blue-500/15 hover:text-white whitespace-nowrap"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1 rounded-md bg-[#0F131C] p-1">
                  {HARDWARE_CATEGORIES.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setHwFilter(c.id)}
                      className={`rounded px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                        hwFilter === c.id
                          ? 'bg-[#1E2536] text-slate-100 shadow-xs ring-1 ring-white/[0.08]'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={addHardware}
                  className="flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap hover:bg-blue-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Thêm phụ kiện / liên kết</span>
                </button>
              </div>

              <div className="overflow-x-auto rounded-lg border border-white/[0.08]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-[#10141E] text-[11px] text-slate-400">
                    <tr className="border-b border-white/[0.08]">
                      <th className="px-2.5 py-2 text-center font-medium">Dùng</th>
                      <th className="px-2 py-2 font-medium">Mã</th>
                      <th className="px-2 py-2 font-medium">Tên phụ kiện / Tiêu chuẩn kỹ thuật</th>
                      <th className="px-2 py-2 font-medium">Hãng</th>
                      <th className="px-2 py-2 font-medium">Quy cách / Khoan CNC</th>
                      <th className="px-2 py-2 text-right font-medium">
                        Đơn giá (VNĐ)
                      </th>
                      <th className="px-2 py-2 text-center font-medium">Tùy chỉnh</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {filteredHardware.map((h) => {
                      const techSummary = formatHwTechSummary(h);
                      const isBlumRef = h.sourceStandard === 'blum_vn';
                      return (
                        <tr
                          key={h.id}
                          className={
                            h.enabled
                              ? 'hover:bg-[#141822]/[0.04]'
                              : 'bg-[#10141E] opacity-55'
                          }
                        >
                          <td className="px-2.5 py-2 text-center align-top pt-3">
                            <input
                              type="checkbox"
                              checked={h.enabled}
                              onChange={(e) =>
                                updateHardware(h.id, {enabled: e.target.checked})
                              }
                              className="h-4 w-4 rounded border-white/[0.12] text-blue-400"
                            />
                          </td>
                          <td className="px-2 py-2 align-top">
                            <input
                              type="text"
                              value={h.code}
                              onChange={(e) =>
                                updateHardware(h.id, {code: e.target.value})
                              }
                              className="h-8 w-28 rounded border border-white/[0.08] bg-[#141822] px-2 font-mono text-[11px] text-slate-100"
                            />
                            {isBlumRef ? (
                              <div className="mt-1 font-mono text-[9px] font-semibold uppercase tracking-wide text-blue-400">
                                Chuẩn Blum VN
                              </div>
                            ) : h.derivedFromCode ? (
                              <div className="mt-1 font-mono text-[9px] text-emerald-400">
                                Từ {h.derivedFromCode}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-2 py-2 align-top">
                            <input
                              type="text"
                              value={h.name}
                              onChange={(e) =>
                                updateHardware(h.id, {name: e.target.value})
                              }
                              className="h-8 w-64 rounded border border-white/[0.08] bg-[#141822] px-2 text-xs font-medium text-slate-100"
                            />
                            {techSummary && (
                              <div className="mt-1 font-mono text-[10px] text-slate-400 tabular-nums">
                                {techSummary}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-2 align-top">
                            <input
                              type="text"
                              value={h.brand}
                              onChange={(e) =>
                                updateHardware(h.id, {brand: e.target.value})
                              }
                              className="h-8 w-20 rounded border border-white/[0.08] bg-[#141822] px-2 text-xs text-slate-300"
                            />
                          </td>
                          <td className="px-2 py-2 align-top">
                            <input
                              type="text"
                              value={h.spec}
                              onChange={(e) =>
                                updateHardware(h.id, {spec: e.target.value})
                              }
                              className="h-8 w-48 rounded border border-white/[0.08] bg-[#141822] px-2 text-[11px] text-slate-400"
                            />
                          </td>
                          <td className="px-2 py-2 text-right align-top">
                            <div className="flex items-center justify-end gap-1">
                              <NumericInput
                                value={h.unitPriceVnd}
                                min={0}
                                max={50000000}
                                step={500}
                                onChange={(v) =>
                                  updateHardware(h.id, {unitPriceVnd: v})
                                }
                                className="h-8 w-24 rounded border border-white/[0.08] bg-[#141822] px-2 text-right font-mono text-xs tabular-nums focus:border-blue-600 focus:outline-none"
                              />
                              <span className="w-6 text-left text-[11px] text-slate-400">
                                /{h.unit}
                              </span>
                            </div>
                          </td>
                          <td className="px-2 py-2 text-center align-top">
                            <div className="flex items-center justify-center gap-1 pt-0.5">
                              <button
                                type="button"
                                onClick={() => handleCloneFromBlum(h)}
                                className="rounded p-1.5 text-slate-400 hover:bg-blue-500/15 hover:text-blue-400"
                                title="Nhân bản mẫu này để tùy chỉnh mã / quy cách riêng của xưởng"
                              >
                                <CopyPlus className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteHardware(h.id)}
                                className="rounded p-1.5 text-slate-400 hover:bg-red-500/15 hover:text-red-400"
                                title="Xóa phụ kiện"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 3: THÔNG TIN DỰ ÁN                                         */}
          {/* ============================================================== */}
          {tab === 'info' && (
            <div className="max-w-xl space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">
                  Tên công trình / Dự án
                </label>
                <input
                  type="text"
                  value={project.projectName}
                  onChange={(e) =>
                    onChangeProject({...project, projectName: e.target.value})
                  }
                  className="h-9 w-full rounded-md border border-white/[0.08] bg-[#141822] px-3 text-sm text-slate-100 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-500">
                    Chủ đầu tư / Khách hàng
                  </label>
                  <input
                    type="text"
                    value={project.customerName}
                    onChange={(e) =>
                      onChangeProject({
                        ...project,
                        customerName: e.target.value,
                      })
                    }
                    className="h-9 w-full rounded-md border border-white/[0.08] bg-[#141822] px-3 text-xs text-slate-100 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-500">
                    Mã đơn sản xuất (Order Code)
                  </label>
                  <input
                    type="text"
                    value={project.orderCode}
                    onChange={(e) =>
                      onChangeProject({...project, orderCode: e.target.value})
                    }
                    className="h-9 w-full rounded-md border border-white/[0.08] bg-[#141822] px-3 font-mono text-xs text-slate-100 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-500">
                    Số điện thoại liên hệ
                  </label>
                  <input
                    type="text"
                    value={project.customerPhone ?? ''}
                    placeholder="VD: 0909 123 456"
                    onChange={(e) =>
                      onChangeProject({
                        ...project,
                        customerPhone: e.target.value,
                      })
                    }
                    className="h-9 w-full rounded-md border border-white/[0.08] bg-[#141822] px-3 font-mono text-xs text-slate-100 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-500">
                    Ngày dự kiến giao / lắp đặt
                  </label>
                  <input
                    type="date"
                    value={project.deliveryDate ?? ''}
                    onChange={(e) =>
                      onChangeProject({
                        ...project,
                        deliveryDate: e.target.value,
                      })
                    }
                    className="h-9 w-full rounded-md border border-white/[0.08] bg-[#141822] px-3 font-mono text-xs text-slate-100 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-500">
                    Địa chỉ công trình
                  </label>
                  <input
                    type="text"
                    value={project.siteAddress ?? ''}
                    placeholder="Số nhà, tòa nhà, quận/huyện..."
                    onChange={(e) =>
                      onChangeProject({
                        ...project,
                        siteAddress: e.target.value,
                      })
                    }
                    className="h-9 w-full rounded-md border border-white/[0.08] bg-[#141822] px-3 text-xs text-slate-100 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-500">
                    Kỹ thuật / Người thiết kế
                  </label>
                  <input
                    type="text"
                    value={project.designerName ?? ''}
                    placeholder="Tên kỹ thuật viên phụ trách"
                    onChange={(e) =>
                      onChangeProject({
                        ...project,
                        designerName: e.target.value,
                      })
                    }
                    className="h-9 w-full rounded-md border border-white/[0.08] bg-[#141822] px-3 text-xs text-slate-100 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">
                  Ghi chú đơn hàng & Yêu cầu sản xuất
                </label>
                <textarea
                  rows={2}
                  value={project.notes ?? ''}
                  placeholder="Ghi chú vật liệu, tiến độ, lưu ý hiện trạng công trình..."
                  onChange={(e) =>
                    onChangeProject({...project, notes: e.target.value})
                  }
                  className="w-full rounded-md border border-white/[0.08] bg-[#141822] px-3 py-2 text-xs text-slate-100 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-3 pt-2">
                <div className="rounded-lg border border-white/[0.08] bg-[#10141E] p-3">
                  <div className="text-[11px] text-slate-400">Mã ván dự án</div>
                  <div className="mt-0.5 font-mono text-base font-bold text-slate-100 tabular-nums">
                    {project.materials.length} loại
                  </div>
                </div>
                <div className="rounded-lg border border-white/[0.08] bg-[#10141E] p-3">
                  <div className="text-[11px] text-slate-400">
                    Phụ kiện đang bật
                  </div>
                  <div className="mt-0.5 font-mono text-base font-bold text-blue-400 tabular-nums">
                    {project.hardware.filter((h) => h.enabled).length} mục
                  </div>
                </div>
                <div className="rounded-lg border border-white/[0.08] bg-[#10141E] p-3">
                  <div className="text-[11px] text-slate-400">
                    Giá ván TB / tấm
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-emerald-400 tabular-nums">
                    {formatVnd(
                      Math.round(
                        project.materials.reduce(
                          (s, m) => s + m.unitPriceVnd,
                          0,
                        ) / Math.max(1, project.materials.length),
                      ),
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between border-t border-white/[0.08] bg-[#10141E] px-5 py-3">
          <span className="text-[11px] text-slate-400">
            Đơn giá vật tư & phụ kiện tự động tính vào Bảng tổng hợp BOM và file
            CSV xuất xưởng.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
          >
            Lưu & Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
