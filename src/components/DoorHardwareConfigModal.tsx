import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  DoorOpen,
  ShieldCheck,
  SlidersHorizontal,
  Wrench,
  X,
} from 'lucide-react';
import {
  DOOR_STYLE_META,
  DOOR_SWING_META,
  HANDLE_ORIENTATION_META,
  HANDLE_POSITION_META,
  HANDLE_STYLE_META,
} from '../config/presets';
import {
  applyBlumHingeSpecToJoinery,
  BLUM_VN_STANDARD_HARDWARE,
} from '../config/blumCatalog';
import {analyzeDoorHingeShelfAvoidance} from '../engine/joinery';
import {
  mapDoorOverlayToDrawerMount,
  resolveModuleColumns,
} from '../engine/parametric';
import {
  Bevel45EdgeMode,
  CabinetConfig,
  DoorFaceStyle,
  DoorOverlayType,
  DoorSwingType,
  HandleOrientation,
  HandlePosition,
  HandleStyle,
  HingeAvoidDirection,
  JoineryRules,
  Panel,
  ProjectMaterial,
} from '../types/cabinet';
import {DoorStopperControls} from './CabinetJointControls';
import {NumericInput} from './NumericInput';

export type DoorHardwareTab = 'door' | 'hardware' | 'stopper';

interface DoorHardwareConfigModalProps {
  isOpen: boolean;
  initialTab?: DoorHardwareTab;
  moduleCode: string;
  moduleLabel: string;
  config: CabinetConfig;
  modulePanels: Panel[];
  projectMaterials: ProjectMaterial[];
  joineryRules: JoineryRules;
  onPatchConfig: (patch: Partial<CabinetConfig>) => void;
  onChangeJoineryRules: (next: JoineryRules) => void;
  onClose: () => void;
}

const selectCls =
  'h-8 w-full rounded-md border border-white/[0.1] bg-[#10141E] px-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none';
const inputCls =
  'h-8 w-full rounded-md border border-white/[0.1] bg-[#10141E] px-2 font-mono text-xs tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none';

export const DoorHardwareConfigModal: React.FC<DoorHardwareConfigModalProps> = ({
  isOpen,
  initialTab = 'door',
  moduleCode,
  moduleLabel,
  config,
  modulePanels,
  projectMaterials,
  joineryRules,
  onPatchConfig,
  onChangeJoineryRules,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<DoorHardwareTab>(initialTab);

  React.useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  const columns = useMemo(() => resolveModuleColumns(config), [config]);

  const hingeReports = useMemo(
    () => analyzeDoorHingeShelfAvoidance(modulePanels, joineryRules),
    [modulePanels, joineryRules],
  );

  const totalHinges = useMemo(
    () => hingeReports.reduce((sum, r) => sum + r.hinges.length, 0),
    [hingeReports],
  );
  const totalShifted = useMemo(
    () => hingeReports.reduce((sum, r) => sum + r.shiftedCount, 0),
    [hingeReports],
  );
  const totalCollisions = useMemo(
    () => hingeReports.reduce((sum, r) => sum + r.collisionCount, 0),
    [hingeReports],
  );

  if (!isOpen) return null;

  const autoAvoid = joineryRules.hingeAutoAvoidShelves !== false;
  const clearanceMm = joineryRules.hingeShelfClearanceMm ?? 38;
  const endOffsetMm = joineryRules.hingeEndOffsetMm ?? 100;
  const avoidDir: HingeAvoidDirection = joineryRules.hingeAvoidDirection ?? 'auto';

  const handleChangeAllDoors = (doorSwing: DoorSwingType) => {
    const nextCols = columns.map((c) => ({...c, doorMode: doorSwing}));
    onPatchConfig({doorSwing, columns: nextCols});
  };

  const handleChangeDoorOverlay = (doorOverlay: DoorOverlayType) => {
    const nextCols = columns.map((c) => ({...c, doorOverlay: undefined}));
    const mappedDrawerMount = mapDoorOverlayToDrawerMount(doorOverlay);
    const nextAttachments = config.spaceAttachments?.map((a) => ({
      ...a,
      doorOverlay,
      drawerFrontStyle:
        a.drawerFrontStyle === 'inner_hidden'
          ? 'inner_hidden'
          : mappedDrawerMount,
    }));
    onPatchConfig({
      doorOverlay,
      columns: nextCols,
      ...(nextAttachments ? {spaceAttachments: nextAttachments} : {}),
    });
  };

  const handleStyleDisabled =
    (config.handleStyle ?? 'bar') === 'push_open' ||
    (config.handleStyle ?? 'bar') === 'gola';

  const tabs: {id: DoorHardwareTab; label: string; icon: React.ReactNode}[] = [
    {
      id: 'door',
      label: 'Mặt cánh & Vát 45°',
      icon: <DoorOpen className="h-3.5 w-3.5" />,
    },
    {
      id: 'hardware',
      label: 'Tay nắm & Bản lề né đợt',
      icon: <Wrench className="h-3.5 w-3.5" />,
    },
    {
      id: 'stopper',
      label: 'Thanh chặn cánh',
      icon: <ShieldCheck className="h-3.5 w-3.5" />,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-white/[0.1] bg-[#141822] text-slate-100 shadow-2xl">
        {/* Header */}
        <header className="flex items-center justify-between gap-4 border-b border-white/[0.08] bg-[#10141E] px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 shrink-0 text-blue-400" />
              <h2 className="truncate text-sm font-semibold text-slate-100">
                Cấu hình Cánh, Tay nắm, Bản lề & Thanh chặn
              </h2>
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-400">
              <span className="font-mono font-semibold text-blue-400">
                {moduleCode}
              </span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{moduleLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {config.width}×{config.height}×{config.depth} mm
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Segmented Multi-Option Tab Strip */}
        <div className="border-b border-white/[0.08] bg-[#121620] px-5 py-2.5">
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0D1018] p-1">
            {tabs.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-100'
                  }`}
                >
                  {t.icon}
                  <span className="truncate">{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* =============================================================== */}
          {/* TAB 1: MẶT CÁNH, KIỂU TRÙM & VÁT 45°                            */}
          {/* =============================================================== */}
          {activeTab === 'door' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3.5">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-300">
                    Gắn cánh tủ (mặc định khoang)
                  </span>
                  <select
                    value={config.doorSwing}
                    onChange={(e) =>
                      handleChangeAllDoors(e.target.value as DoorSwingType)
                    }
                    className={selectCls}
                  >
                    {(Object.keys(DOOR_SWING_META) as DoorSwingType[]).map(
                      (dm) => (
                        <option key={dm} value={dm}>
                          {DOOR_SWING_META[dm].label}
                        </option>
                      ),
                    )}
                  </select>
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-300">
                    Kiểu trùm cánh & mặt thoại
                  </span>
                  <select
                    value={config.doorOverlay}
                    onChange={(e) =>
                      handleChangeDoorOverlay(e.target.value as DoorOverlayType)
                    }
                    className={selectCls}
                  >
                    <option value="full_overlay">Phủ ngoài (Bản lề thẳng)</option>
                    <option value="half_overlay">Nửa cạnh (Bản lề cong vừa)</option>
                    <option value="inset">Lọt lòng (Bản lề cong nhiều)</option>
                  </select>
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-300">
                    Loại mặt cánh / mặt thoại
                  </span>
                  <select
                    value={config.doorStyle ?? 'flat'}
                    onChange={(e) =>
                      onPatchConfig({
                        doorStyle: e.target.value as DoorFaceStyle,
                      })
                    }
                    className={selectCls}
                  >
                    {(Object.keys(DOOR_STYLE_META) as DoorFaceStyle[]).map(
                      (st) => (
                        <option key={st} value={st}>
                          {DOOR_STYLE_META[st].label}
                        </option>
                      ),
                    )}
                  </select>
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-300">
                    Khe hở giữa các cánh (mm)
                  </span>
                  <NumericInput
                    value={config.doorGap}
                    min={1.5}
                    max={6}
                    step={0.5}
                    decimals={1}
                    onChange={(doorGap) => onPatchConfig({doorGap})}
                    className={inputCls}
                  />
                </label>
              </div>

              {/* Bevel 45° Dedicated Group */}
              {(config.doorStyle ?? 'flat') === 'bevel_45' ? (
                <div className="space-y-3.5 border-t border-white/[0.08] pt-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold text-cyan-300">
                        Thông số chi tiết cánh vát 45° (móc tay không tay nắm)
                      </h3>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        Tự trừ kích thước tạo khe móc tay và đồng bộ biên dạng vát lên 3D &amp; bản vẽ.
                      </p>
                    </div>
                    <span className="font-mono text-xs font-semibold text-cyan-200 tabular-nums whitespace-nowrap">
                      {config.bevel45GapMm ?? 22} mm · {config.bevel45AngleDeg ?? 45}°
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3.5">
                    <div>
                      <span className="mb-1.5 block text-xs font-medium text-slate-300">
                        Khe hở móc tay (mm)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <NumericInput
                          value={config.bevel45GapMm ?? 22}
                          min={0}
                          max={45}
                          step={1}
                          onChange={(bevel45GapMm) =>
                            onPatchConfig({bevel45GapMm})
                          }
                          className="h-8 w-16 rounded-md border border-white/[0.1] bg-[#10141E] px-2 font-mono text-xs tabular-nums text-slate-100"
                        />
                        <div className="flex flex-1 items-center gap-1">
                          {[15, 20, 22, 25, 30].map((gp) => (
                            <button
                              key={gp}
                              type="button"
                              onClick={() => onPatchConfig({bevel45GapMm: gp})}
                              className={`h-8 flex-1 rounded-md border font-mono text-[11px] font-medium transition-colors ${
                                (config.bevel45GapMm ?? 22) === gp
                                  ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                                  : 'border-white/[0.08] bg-[#10141E] text-slate-400 hover:bg-white/[0.06]'
                              }`}
                            >
                              {gp}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div>
                      <span className="mb-1.5 block text-xs font-medium text-slate-300">
                        Góc vát cạnh cánh
                      </span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {[45, 35].map((deg) => (
                          <button
                            key={deg}
                            type="button"
                            onClick={() => onPatchConfig({bevel45AngleDeg: deg})}
                            className={`h-8 rounded-md border font-mono text-xs font-medium transition-colors ${
                              (config.bevel45AngleDeg ?? 45) === deg
                                ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                                : 'border-white/[0.08] bg-[#10141E] text-slate-400 hover:bg-white/[0.06]'
                            }`}
                          >
                            Vát {deg}°
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-slate-300">
                      Vị trí cạnh vát &amp; khe móc tay
                    </span>
                    <select
                      value={config.bevel45Edge ?? 'auto'}
                      onChange={(e) =>
                        onPatchConfig({
                          bevel45Edge: e.target.value as Bevel45EdgeMode,
                        })
                      }
                      className={selectCls}
                    >
                      <option value="auto">
                        Tự động (Tủ dưới/thoại: trên · Tủ treo/lật: dưới · Tủ cao: cạnh đứng)
                      </option>
                      <option value="top">Cạnh trên (tạo khe phía trên cánh / mặt thoại)</option>
                      <option value="bottom">Cạnh dưới (tạo khe phía dưới cánh)</option>
                      <option value="vertical_open">Cạnh đứng mở cánh (tủ cao / giữa 2 cánh)</option>
                      <option value="both_horizontal">Cả 2 cạnh trên &amp; dưới</option>
                    </select>
                  </label>

                  <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/[0.08] bg-[#10141E] px-3 py-2.5 text-xs text-slate-200">
                    <span>Tự sinh thanh lót nền khe vát chống lọt sáng (đồng bộ CNC &amp; BOM)</span>
                    <input
                      type="checkbox"
                      checked={Boolean(config.bevel45ShadowBacking)}
                      onChange={(e) =>
                        onPatchConfig({bevel45ShadowBacking: e.target.checked})
                      }
                      className="h-4 w-4 rounded border-white/[0.2] accent-cyan-500"
                    />
                  </label>
                </div>
              ) : (
                <div className="border-t border-white/[0.08] pt-3 text-xs text-slate-400">
                  Mẹo: Chọn <span className="font-medium text-slate-200">Vát 45° móc tay</span> ở mục Loại mặt cánh để tinh chỉnh khe hở vát, góc vát và thanh lót nền.
                </div>
              )}
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 2: TAY NẮM & BẢN LỀ TỰ NÉ ĐỢT NGANG                         */}
          {/* =============================================================== */}
          {activeTab === 'hardware' && (
            <div className="space-y-5">
              {/* Group A: Handles */}
              <div className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <h3 className="text-xs font-semibold text-slate-100">
                    Tay nắm cửa &amp; mặt thoại
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    {HANDLE_STYLE_META[config.handleStyle ?? 'bar'].label}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-slate-300">
                      Loại tay nắm
                    </span>
                    <select
                      value={config.handleStyle ?? 'bar'}
                      onChange={(e) =>
                        onPatchConfig({
                          handleStyle: e.target.value as HandleStyle,
                        })
                      }
                      className={selectCls}
                    >
                      {(Object.keys(HANDLE_STYLE_META) as HandleStyle[]).map(
                        (hs) => (
                          <option key={hs} value={hs}>
                            {HANDLE_STYLE_META[hs].label}
                          </option>
                        ),
                      )}
                    </select>
                  </label>

                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-slate-300">
                      Vị trí gắn tay nắm
                    </span>
                    <select
                      value={config.handlePosition ?? 'auto'}
                      disabled={handleStyleDisabled}
                      onChange={(e) =>
                        onPatchConfig({
                          handlePosition: e.target.value as HandlePosition,
                        })
                      }
                      className={`${selectCls} disabled:opacity-45`}
                    >
                      {(
                        Object.keys(HANDLE_POSITION_META) as HandlePosition[]
                      ).map((hp) => (
                        <option key={hp} value={hp}>
                          {HANDLE_POSITION_META[hp].label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-slate-300">
                      Hướng đặt tay nắm
                    </span>
                    <select
                      value={config.handleOrientation ?? 'auto'}
                      disabled={handleStyleDisabled}
                      onChange={(e) =>
                        onPatchConfig({
                          handleOrientation: e.target
                            .value as HandleOrientation,
                        })
                      }
                      className={`${selectCls} disabled:opacity-45`}
                    >
                      {(
                        Object.keys(
                          HANDLE_ORIENTATION_META,
                        ) as HandleOrientation[]
                      ).map((ho) => (
                        <option key={ho} value={ho}>
                          {HANDLE_ORIENTATION_META[ho].label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-slate-300">
                      Lùi mép tay nắm (mm)
                    </span>
                    <NumericInput
                      value={config.handleEdgeOffsetMm ?? 32}
                      min={14}
                      max={120}
                      step={2}
                      disabled={handleStyleDisabled}
                      onChange={(handleEdgeOffsetMm) =>
                        onPatchConfig({handleEdgeOffsetMm})
                      }
                      className={`${inputCls} disabled:opacity-45`}
                    />
                  </label>
                </div>
              </div>

              {/* Group B: Smart Shelf-Avoiding Door Hinges */}
              <div className="space-y-3.5 border-t border-white/[0.08] pt-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-100">
                      Bản lề cửa tự né các đợt ngang
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Tự động quét đợt ngang / đợt cố định trong khoang và dịch đồng bộ chén Ø35 + đế Ø5 tránh đụng đợt.
                    </p>
                  </div>
                  <label className="flex shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-white/[0.1] bg-[#10141E] px-3 py-1.5 text-xs font-medium text-slate-100">
                    <input
                      type="checkbox"
                      checked={autoAvoid}
                      onChange={(e) =>
                        onChangeJoineryRules({
                          ...joineryRules,
                          hingeAutoAvoidShelves: e.target.checked,
                        })
                      }
                      className="h-4 w-4 rounded accent-blue-600"
                    />
                    <span>{autoAvoid ? 'Đang bật' : 'Đã tắt'}</span>
                  </label>
                </div>

                {/* Blum CLIP top BLUMOTION Reference Quick Selector */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-500/25 bg-blue-500/[0.06] px-3 py-2">
                  <div className="text-[11px] text-slate-300">
                    <span className="font-semibold text-blue-300">
                      Chuẩn bản lề Blum (CLIP top BLUMOTION):
                    </span>{' '}
                    Chén Ø35×13mm · Hệ lỗ đế 32mm
                  </div>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const h = BLUM_VN_STANDARD_HARDWARE.find(
                        (item) => item.code === e.target.value,
                      );
                      if (!h) return;
                      if (h.code === '71B3550' || h.code === '71B7550') {
                        handleChangeDoorOverlay('full_overlay');
                      } else if (h.code === '71B3650') {
                        handleChangeDoorOverlay('half_overlay');
                      } else if (h.code === '71B3750') {
                        handleChangeDoorOverlay('inset');
                      }
                      onChangeJoineryRules(
                        applyBlumHingeSpecToJoinery(h, joineryRules),
                      );
                      e.target.value = '';
                    }}
                    className="h-7 rounded border border-blue-400/35 bg-[#10141E] px-2 text-[11px] font-medium text-blue-200 focus:border-blue-400 focus:outline-none"
                  >
                    <option value="">Áp dụng thông số Blum...</option>
                    {BLUM_VN_STANDARD_HARDWARE.filter(
                      (h) => h.category === 'hinge' && h.code !== '173L6100',
                    ).map((h) => (
                      <option key={h.code} value={h.code}>
                        {h.code} · {h.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-slate-300">
                      Khoảng né mặt đợt (mm)
                    </span>
                    <NumericInput
                      value={clearanceMm}
                      min={20}
                      max={80}
                      step={2}
                      disabled={!autoAvoid}
                      onChange={(hingeShelfClearanceMm) =>
                        onChangeJoineryRules({
                          ...joineryRules,
                          hingeShelfClearanceMm,
                        })
                      }
                      className={`${inputCls} disabled:opacity-45`}
                    />
                    <div className="mt-1 flex items-center gap-1">
                      {[32, 38, 45, 50].map((v) => (
                        <button
                          key={v}
                          type="button"
                          disabled={!autoAvoid}
                          onClick={() =>
                            onChangeJoineryRules({
                              ...joineryRules,
                              hingeShelfClearanceMm: v,
                            })
                          }
                          className={`flex-1 rounded border py-0.5 font-mono text-[10px] transition-colors disabled:opacity-40 ${
                            clearanceMm === v
                              ? 'border-blue-500 bg-blue-500/20 text-blue-200'
                              : 'border-white/[0.08] bg-[#10141E] text-slate-400 hover:bg-white/[0.06]'
                          }`}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-slate-300">
                      Lùi bản lề đầu/cuối (mm)
                    </span>
                    <NumericInput
                      value={endOffsetMm}
                      min={55}
                      max={200}
                      step={5}
                      onChange={(hingeEndOffsetMm) =>
                        onChangeJoineryRules({
                          ...joineryRules,
                          hingeEndOffsetMm,
                        })
                      }
                      className={inputCls}
                    />
                    <div className="mt-1 text-[10px] text-slate-500">
                      Chuẩn xưởng: 90 – 110 mm
                    </div>
                  </div>

                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-slate-300">
                      Hướng ưu tiên né đợt
                    </span>
                    <select
                      value={avoidDir}
                      disabled={!autoAvoid}
                      onChange={(e) =>
                        onChangeJoineryRules({
                          ...joineryRules,
                          hingeAvoidDirection: e.target
                            .value as HingeAvoidDirection,
                        })
                      }
                      className={`${selectCls} disabled:opacity-45`}
                    >
                      <option value="auto">Tự động (gần nhất)</option>
                      <option value="up">Ưu tiên đẩy lên trên đợt</option>
                      <option value="down">Ưu tiên hạ xuống dưới đợt</option>
                    </select>
                  </div>
                </div>

                {/* Live Hinge Shelf-Avoidance Preview for This Module */}
                <div className="rounded-lg border border-white/[0.08] bg-[#10141E] p-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-200">
                      Kiểm tra bản lề khối {moduleCode}
                    </span>
                    {hingeReports.length === 0 ? (
                      <span className="text-slate-500">Khối chưa có cánh mở</span>
                    ) : totalCollisions > 0 ? (
                      <span className="flex items-center gap-1 font-medium text-amber-300 tabular-nums">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {totalCollisions} bản lề đang vướng đợt ngang
                      </span>
                    ) : totalShifted > 0 ? (
                      <span className="flex items-center gap-1 font-medium text-emerald-400 tabular-nums">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Đã tự né {totalShifted}/{totalHinges} bản lề khỏi đợt
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-emerald-400 tabular-nums">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {totalHinges} bản lề thông thoáng
                      </span>
                    )}
                  </div>

                  {hingeReports.length > 0 && (
                    <div className="mt-2.5 divide-y divide-white/[0.06] text-[11px]">
                      {hingeReports.map((rep) => (
                        <div
                          key={rep.doorPanelId}
                          className="flex flex-wrap items-center justify-between gap-2 py-1.5"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-mono font-semibold text-blue-400">
                              {rep.doorCode}
                            </span>
                            <span className="truncate text-slate-300">
                              {rep.doorName}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] tabular-nums">
                            {rep.hinges.map((h, idx) => (
                              <span
                                key={idx}
                                className={
                                  h.collidingUnresolved
                                    ? 'font-semibold text-amber-300'
                                    : h.shifted
                                      ? 'font-semibold text-emerald-400'
                                      : 'text-slate-400'
                                }
                              >
                                H{idx + 1}:{h.u}mm
                                {h.shifted
                                  ? ` (${h.shiftDeltaMm > 0 ? '+' : ''}${h.shiftDeltaMm} né ${h.avoidedShelfCode ?? 'đợt'})`
                                  : h.collidingUnresolved
                                    ? ` (vướng ${h.avoidedShelfCode ?? 'đợt'})`
                                    : ''}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 3: THANH CHẶN CÁNH (DOOR STOPPER)                           */}
          {/* =============================================================== */}
          {activeTab === 'stopper' && (
            <DoorStopperControls
              config={config}
              onPatchConfig={onPatchConfig}
              projectMaterials={projectMaterials}
            />
          )}
        </div>

        {/* Footer */}
        <footer className="flex items-center justify-between border-t border-white/[0.08] bg-[#10141E] px-5 py-3">
          <span className="text-xs text-slate-400">
            Mọi thay đổi cập nhật trực tiếp lên mô hình 3D, bản vẽ CNC và bảng vật tư.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-500 whitespace-nowrap shrink-0"
          >
            <Check className="h-3.5 w-3.5" />
            <span>Hoàn tất</span>
          </button>
        </footer>
      </div>
    </div>
  );
};
