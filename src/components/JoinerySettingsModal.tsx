import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  DoorOpen,
  Link2,
  Pencil,
  Plus,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {JOINERY_CONNECTORS} from '../config/presets';
import {formatVnd} from '../engine/bom';
import {analyzeDoorHingeShelfAvoidance} from '../engine/joinery';
import {
  BuiltinJoineryConnectorType,
  CustomConnectorDef,
  HingeAvoidDirection,
  JoineryConnectorType,
  JoineryRules,
  Panel,
} from '../types/cabinet';
import {NumericInput} from './NumericInput';

export type JoinerySettingsTab = 'rules' | 'hinges' | 'custom';

interface JoinerySettingsModalProps {
  isOpen: boolean;
  initialTab?: JoinerySettingsTab;
  panels: Panel[];
  joineryRules: JoineryRules;
  onChangeJoineryRules: (next: JoineryRules) => void;
  onToggleJoinery3D?: (val: boolean) => void;
  onClose: () => void;
}

const CONNECTOR_COLOR_SWATCHES = [
  '#0891B2',
  '#7C3AED',
  '#EA580C',
  '#059669',
  '#DB2777',
  '#2563EB',
];

const selectCls =
  'h-8 w-full rounded-md border border-white/[0.1] bg-[#10141E] px-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none';
const inputCls =
  'h-8 w-full rounded-md border border-white/[0.1] bg-[#10141E] px-2 font-mono text-xs tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none';

function createEmptyConnectorDraft(existingCount: number): CustomConnectorDef {
  const num = existingCount + 1;
  return {
    id: `custom_conn_${Date.now()}_${num}`,
    code: `TC-${String(num).padStart(2, '0')}`,
    label: `Liên kết tùy chọn #${num}`,
    description: 'Khoan mặt + bắt hồi + chốt định vị',
    colorHex: CONNECTOR_COLOR_SWATCHES[(num - 1) % CONNECTOR_COLOR_SWATCHES.length],
    faceBoreEnabled: true,
    faceBoreDia: 15,
    faceBoreDepth: 13.5,
    faceBoreSetback: 34,
    faceBoreCount: 1,
    faceBorePitch: 16,
    sideBoreEnabled: true,
    sideBoreDia: 8,
    sideBoreDepth: 11,
    dowelEnabled: true,
    dowelDia: 8,
    dowelDepth: 12,
    dowelOffset: 32,
    dowelSymmetric: false,
    unitPriceVnd: 5500,
  };
}

function describeCustomConnector(def: CustomConnectorDef): string {
  const parts: string[] = [];
  if (def.faceBoreEnabled) {
    const countPrefix = def.faceBoreCount > 1 ? `${def.faceBoreCount}×` : '';
    parts.push(
      `Mặt ${countPrefix}Ø${def.faceBoreDia}×${def.faceBoreDepth}mm (lùi ${def.faceBoreSetback}mm)`,
    );
  }
  if (def.sideBoreEnabled) {
    parts.push(`Hồi Ø${def.sideBoreDia}×${def.sideBoreDepth}mm`);
  }
  if (def.dowelEnabled) {
    parts.push(
      `${def.dowelSymmetric ? '2 chốt' : '1 chốt'} Ø${def.dowelDia} cách ${def.dowelOffset}mm`,
    );
  }
  return parts.length > 0 ? parts.join(' + ') : 'Chưa bật lỗ khoan';
}

function ConnectorCrossSectionDiagram({def}: {def: CustomConnectorDef}) {
  const accent = def.colorHex || '#0891B2';
  const count = Math.max(1, Math.min(3, Math.round(def.faceBoreCount)));
  const scale = 1.65;
  const sidePanelX = 24;
  const sidePanelW = 28;
  const horizStartX = sidePanelX + sidePanelW;
  const horizY = 38;
  const horizH = 28;

  const boreCenters: number[] = [];
  if (def.faceBoreEnabled) {
    for (let i = 0; i < count; i++) {
      const mmFromEdge = def.faceBoreSetback + i * def.faceBorePitch;
      boreCenters.push(Math.min(256, horizStartX + mmFromEdge * scale));
    }
  }

  return (
    <div className="rounded-lg border border-white/[0.08] bg-[#10141E] p-2.5">
      <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
        <span>Sơ đồ mặt cắt liên kết</span>
        <span className="font-mono font-semibold text-slate-300">{def.code}</span>
      </div>
      <svg
        viewBox="0 0 280 96"
        className="h-24 w-full rounded border border-white/[0.08] bg-[#141822]"
      >
        <rect
          x={sidePanelX}
          y={8}
          width={sidePanelW}
          height={80}
          fill="#1E2638"
          stroke="#64748B"
          strokeWidth={1.2}
        />
        <text
          x={sidePanelX + sidePanelW / 2}
          y={20}
          textAnchor="middle"
          fontSize="8"
          fill="#94A3B8"
          fontWeight="600"
        >
          Hồi
        </text>
        <rect
          x={horizStartX}
          y={horizY}
          width={215}
          height={horizH}
          fill="#182030"
          stroke="#64748B"
          strokeWidth={1.2}
        />
        <text
          x={258}
          y={horizY + 17}
          textAnchor="end"
          fontSize="8"
          fill="#94A3B8"
          fontWeight="600"
        >
          Nóc / Đáy / Đợt
        </text>
        {def.sideBoreEnabled && (
          <g>
            <rect
              x={sidePanelX + sidePanelW - Math.min(24, def.sideBoreDepth * 1.4)}
              y={horizY + horizH / 2 - Math.max(3, Math.min(8, def.sideBoreDia * 0.45))}
              width={Math.min(24, def.sideBoreDepth * 1.4)}
              height={Math.max(6, Math.min(16, def.sideBoreDia * 0.9))}
              fill="#F59E0B"
              opacity={0.9}
              rx={1}
            />
            {def.faceBoreEnabled && boreCenters.length > 0 && (
              <line
                x1={sidePanelX + sidePanelW}
                y1={horizY + horizH / 2}
                x2={boreCenters[0]}
                y2={horizY + horizH / 2}
                stroke="#D97706"
                strokeWidth={2.2}
                strokeDasharray="3 2"
              />
            )}
          </g>
        )}
        {boreCenters.map((cx, idx) => {
          const r = Math.max(4.5, Math.min(11, def.faceBoreDia * 0.52));
          const depthH = Math.max(6, Math.min(horizH - 3, def.faceBoreDepth * 1.35));
          return (
            <g key={idx}>
              <rect
                x={cx - r}
                y={horizY + horizH - depthH}
                width={r * 2}
                height={depthH}
                fill={accent}
                opacity={0.85}
                rx={1.5}
              />
              <circle cx={cx} cy={horizY + horizH / 2} r={2} fill="#FFFFFF" />
            </g>
          );
        })}
        {def.dowelEnabled && (
          <rect
            x={sidePanelX + sidePanelW - 14}
            y={horizY + 4}
            width={28}
            height={5}
            fill="#3B82F6"
            opacity={0.9}
            rx={1.5}
          />
        )}
      </svg>
    </div>
  );
}

export const JoinerySettingsModal: React.FC<JoinerySettingsModalProps> = ({
  isOpen,
  initialTab = 'rules',
  panels,
  joineryRules,
  onChangeJoineryRules,
  onToggleJoinery3D,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<JoinerySettingsTab>(initialTab);
  const [editingConnector, setEditingConnector] =
    useState<CustomConnectorDef | null>(null);
  const [isNewConnector, setIsNewConnector] = useState(false);

  React.useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setEditingConnector(null);
      setIsNewConnector(false);
    }
  }, [isOpen, initialTab]);

  const customConnectors = joineryRules.customConnectors ?? [];

  const hingeReports = useMemo(
    () => analyzeDoorHingeShelfAvoidance(panels, joineryRules),
    [panels, joineryRules],
  );
  const totalHinges = useMemo(
    () => hingeReports.reduce((s, r) => s + r.hinges.length, 0),
    [hingeReports],
  );
  const totalShifted = useMemo(
    () => hingeReports.reduce((s, r) => s + r.shiftedCount, 0),
    [hingeReports],
  );
  const totalCollisions = useMemo(
    () => hingeReports.reduce((s, r) => s + r.collisionCount, 0),
    [hingeReports],
  );

  if (!isOpen) return null;

  const autoAvoid = joineryRules.hingeAutoAvoidShelves !== false;
  const clearanceMm = joineryRules.hingeShelfClearanceMm ?? 38;
  const endOffsetMm = joineryRules.hingeEndOffsetMm ?? 100;
  const avoidDir: HingeAvoidDirection = joineryRules.hingeAvoidDirection ?? 'auto';

  const activeCarcassSpec =
    JOINERY_CONNECTORS[
      joineryRules.carcassConnector as BuiltinJoineryConnectorType
    ]?.spec ??
    customConnectors.find((c) => c.id === joineryRules.carcassConnector)
      ?.description ??
    'Liên kết tùy chọn';

  const handleOpenCreate = () => {
    setEditingConnector(createEmptyConnectorDraft(customConnectors.length));
    setIsNewConnector(true);
  };

  const handleOpenEdit = (def: CustomConnectorDef) => {
    setEditingConnector({...def});
    setIsNewConnector(false);
  };

  const handleDuplicate = (def: CustomConnectorDef) => {
    const num = customConnectors.length + 1;
    const copy: CustomConnectorDef = {
      ...def,
      id: `custom_conn_${Date.now()}_${num}`,
      code: `TC-${String(num).padStart(2, '0')}`,
      label: `${def.label} (bản sao)`,
    };
    onChangeJoineryRules({
      ...joineryRules,
      customConnectors: [...customConnectors, copy],
    });
  };

  const handleDelete = (id: string) => {
    onChangeJoineryRules({
      ...joineryRules,
      customConnectors: customConnectors.filter((c) => c.id !== id),
      carcassConnector:
        joineryRules.carcassConnector === id
          ? 'cam_dowel'
          : joineryRules.carcassConnector,
      shelfConnector:
        joineryRules.shelfConnector === id
          ? 'shelf_pin'
          : joineryRules.shelfConnector,
      drawerConnector:
        joineryRules.drawerConnector === id
          ? 'confirmat'
          : joineryRules.drawerConnector,
    });
    if (editingConnector?.id === id) setEditingConnector(null);
  };

  const handleSaveConnector = (applyToCarcass = false) => {
    if (!editingConnector) return;
    const sanitized: CustomConnectorDef = {
      ...editingConnector,
      label: editingConnector.label.trim() || 'Liên kết tùy chọn',
      code: editingConnector.code.trim() || 'TC-01',
      faceBoreCount: Math.max(
        1,
        Math.min(3, Math.round(editingConnector.faceBoreCount)),
      ),
    };
    const nextList = isNewConnector
      ? [...customConnectors, sanitized]
      : customConnectors.map((c) => (c.id === sanitized.id ? sanitized : c));

    onChangeJoineryRules({
      ...joineryRules,
      customConnectors: nextList,
      carcassConnector: applyToCarcass
        ? sanitized.id
        : joineryRules.carcassConnector,
    });
    if (applyToCarcass) onToggleJoinery3D?.(true);
    setEditingConnector(null);
    setIsNewConnector(false);
  };

  const tabs: {id: JoinerySettingsTab; label: string; icon: React.ReactNode}[] = [
    {
      id: 'rules',
      label: 'Liên kết Thùng & Đợt',
      icon: <Link2 className="h-3.5 w-3.5" />,
    },
    {
      id: 'hinges',
      label: 'Bản lề tự né đợt',
      icon: <DoorOpen className="h-3.5 w-3.5" />,
    },
    {
      id: 'custom',
      label: `Liên kết tùy chọn (${customConnectors.length})`,
      icon: <Wrench className="h-3.5 w-3.5" />,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-white/[0.1] bg-[#141822] text-slate-100 shadow-2xl">
        {/* Header */}
        <header className="flex items-center justify-between gap-4 border-b border-white/[0.08] bg-[#10141E] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Cấu hình Liên kết CNC, Bản lề &amp; Mẫu tùy chọn
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Quy tắc khoan Cam / Chốt gỗ / Đợt ngang, bản lề cửa tự né đợt và thư viện liên kết tự định nghĩa.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Tab Bar */}
        <div className="border-b border-white/[0.08] bg-[#121620] px-5 py-2.5">
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0D1018] p-1">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                  activeTab === t.id
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-100'
                }`}
              >
                {t.icon}
                <span className="truncate">{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* TAB 1: CONNECTOR RULES */}
          {activeTab === 'rules' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-300">
                    Liên kết khung thùng (Nóc, Đáy, Giằng, Vách)
                  </span>
                  <select
                    value={joineryRules.carcassConnector}
                    onChange={(e) =>
                      onChangeJoineryRules({
                        ...joineryRules,
                        carcassConnector: e.target.value as JoineryConnectorType,
                      })
                    }
                    className={selectCls}
                  >
                    <optgroup label="Liên kết tiêu chuẩn (ABF / OneClick)">
                      {Object.values(JOINERY_CONNECTORS).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label} ({c.softwareRef})
                        </option>
                      ))}
                    </optgroup>
                    {customConnectors.length > 0 && (
                      <optgroup label="Liên kết tùy chọn">
                        {customConnectors.map((c) => (
                          <option key={c.id} value={c.id}>
                            [{c.code}] {c.label}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {activeCarcassSpec}
                  </p>
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-300">
                    Liên kết đợt ngang
                  </span>
                  <select
                    value={joineryRules.shelfConnector}
                    onChange={(e) =>
                      onChangeJoineryRules({
                        ...joineryRules,
                        shelfConnector: e.target
                          .value as JoineryRules['shelfConnector'],
                      })
                    }
                    className={selectCls}
                  >
                    <option value="shelf_pin">
                      Chốt đỡ đợt di động Ø5 (Hệ 32mm)
                    </option>
                    <optgroup label="Đợt cố định — Chuẩn ABF / OneClick">
                      {Object.values(JOINERY_CONNECTORS).map((c) => (
                        <option key={c.id} value={c.id}>
                          Đợt cố định: {c.label}
                        </option>
                      ))}
                    </optgroup>
                    {customConnectors.length > 0 && (
                      <optgroup label="Đợt cố định — Tùy chọn">
                        {customConnectors.map((c) => (
                          <option key={c.id} value={c.id}>
                            Đợt cố định: [{c.code}] {c.label}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-300">
                    Liên kết hộp ngăn kéo
                  </span>
                  <select
                    value={joineryRules.drawerConnector}
                    onChange={(e) =>
                      onChangeJoineryRules({
                        ...joineryRules,
                        drawerConnector: e.target.value as JoineryConnectorType,
                      })
                    }
                    className={selectCls}
                  >
                    {Object.values(JOINERY_CONNECTORS).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-300">
                    Số mức lỗ chốt đỡ đợt Hệ 32mm
                  </span>
                  <NumericInput
                    value={joineryRules.shelfPinLevels}
                    min={1}
                    max={9}
                    step={2}
                    onChange={(shelfPinLevels) =>
                      onChangeJoineryRules({...joineryRules, shelfPinLevels})
                    }
                    className={inputCls}
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-4 border-t border-white/[0.08] pt-4">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-300">
                    Lùi mép đầu/cuối liên kết (mm)
                  </span>
                  <NumericInput
                    value={joineryRules.edgeSetback}
                    min={25}
                    max={120}
                    step={5}
                    onChange={(edgeSetback) =>
                      onChangeJoineryRules({...joineryRules, edgeSetback})
                    }
                    className={inputCls}
                  />
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-300">
                    Bước chia khoảng cách tối đa (mm)
                  </span>
                  <NumericInput
                    value={joineryRules.maxSpacing}
                    min={120}
                    max={500}
                    step={20}
                    onChange={(maxSpacing) =>
                      onChangeJoineryRules({...joineryRules, maxSpacing})
                    }
                    className={inputCls}
                  />
                </label>
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/[0.08] bg-[#10141E] px-3.5 py-2.5 text-xs text-slate-200">
                <span>Đảo mặt khoan ốc cam (giấu ốc bên dưới hoặc bên trên tấm)</span>
                <input
                  type="checkbox"
                  checked={joineryRules.flipCamFace}
                  onChange={(e) =>
                    onChangeJoineryRules({
                      ...joineryRules,
                      flipCamFace: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded accent-blue-600"
                />
              </label>
            </div>
          )}

          {/* TAB 2: SHELF-AVOIDING DOOR HINGES */}
          {activeTab === 'hinges' && (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-4 rounded-lg border border-white/[0.08] bg-[#10141E] p-3.5">
                <div>
                  <h3 className="text-xs font-semibold text-slate-100">
                    Bản lề cửa tự động né các đợt ngang
                  </h3>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                    Khi bản lề trùng cao độ với đợt ngang, đợt cố định hoặc sàn tầng trên nằm trong khoang cánh mở, hệ thống tự dịch chuyển đồng bộ chén bản lề Ø35 trên cánh và 2 lỗ đế bản lề Ø5 trên hồi/vách chia.
                  </p>
                </div>
                <label className="flex shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-white/[0.1] bg-[#141822] px-3 py-1.5 text-xs font-semibold text-slate-100">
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

              <div className="grid grid-cols-3 gap-3.5">
                <div>
                  <span className="mb-1.5 block text-xs font-medium text-slate-300">
                    Khoảng né từ mặt đợt (mm)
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
                  <div className="mt-1.5 flex items-center gap-1">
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
                    Lùi tâm bản lề đầu/cuối (mm)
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
                  <p className="mt-1 text-[10px] text-slate-500">
                    Khoảng cách từ mép trên/dưới cánh tới tâm chén Ø35.
                  </p>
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
                    <option value="auto">Tự động (khoảng dịch ngắn nhất)</option>
                    <option value="up">Ưu tiên đẩy lên trên đợt</option>
                    <option value="down">Ưu tiên hạ xuống dưới đợt</option>
                  </select>
                </div>
              </div>

              {/* System-wide Hinge Diagnostics Table */}
              <div className="rounded-lg border border-white/[0.08] bg-[#10141E] p-3.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-200">
                    Kết quả phân bố bản lề toàn hệ ({hingeReports.length} cánh mở)
                  </span>
                  {hingeReports.length === 0 ? (
                    <span className="text-slate-500">Chưa có cánh mở nào</span>
                  ) : totalCollisions > 0 ? (
                    <span className="flex items-center gap-1 font-medium text-amber-300 tabular-nums">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {totalCollisions} bản lề bị vướng đợt
                    </span>
                  ) : totalShifted > 0 ? (
                    <span className="flex items-center gap-1 font-medium text-emerald-400 tabular-nums">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Đã tự né {totalShifted}/{totalHinges} bản lề khỏi đợt
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-emerald-400 tabular-nums">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {totalHinges} bản lề không vướng đợt
                    </span>
                  )}
                </div>

                {hingeReports.length > 0 && (
                  <div className="mt-2.5 max-h-52 divide-y divide-white/[0.06] overflow-y-auto pr-1 text-[11px]">
                    {hingeReports.map((rep) => (
                      <div
                        key={rep.doorPanelId}
                        className="flex flex-wrap items-center justify-between gap-2 py-1.5"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono font-semibold text-blue-400">
                            {rep.doorCode}
                          </span>
                          <span className="truncate text-slate-300">
                            {rep.doorName}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5 font-mono text-[10px] tabular-nums">
                          {rep.hinges.map((h, i) => (
                            <span
                              key={i}
                              className={
                                h.collidingUnresolved
                                  ? 'font-semibold text-amber-300'
                                  : h.shifted
                                    ? 'font-semibold text-emerald-400'
                                    : 'text-slate-400'
                              }
                            >
                              H{i + 1}:{h.u}mm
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
          )}

          {/* TAB 3: CUSTOM CONNECTOR BUILDER */}
          {activeTab === 'custom' && (
            <div className="space-y-4">
              {!editingConnector ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-slate-400">
                      Tự khai báo đường kính mũi khoan mặt, khoan hồi, chốt gỗ và đơn giá BOM.
                    </p>
                    <button
                      type="button"
                      onClick={handleOpenCreate}
                      className="flex shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Tạo liên kết mới</span>
                    </button>
                  </div>

                  {customConnectors.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-white/[0.12] bg-[#10141E] p-6 text-center text-xs text-slate-400">
                      Chưa có liên kết tự định nghĩa. Nhấn <strong>Tạo liên kết mới</strong> để bắt đầu.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {customConnectors.map((def) => {
                        const isCarcassActive =
                          joineryRules.carcassConnector === def.id;
                        const isShelfActive =
                          joineryRules.shelfConnector === def.id;
                        return (
                          <div
                            key={def.id}
                            className={`rounded-lg border p-3 space-y-2.5 transition-colors ${
                              isCarcassActive || isShelfActive
                                ? 'border-blue-500/60 bg-blue-500/10'
                                : 'border-white/[0.08] bg-[#10141E]'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span
                                    className="h-3 w-3 shrink-0 rounded-sm"
                                    style={{backgroundColor: def.colorHex}}
                                  />
                                  <span className="font-mono text-xs font-bold text-slate-300">
                                    {def.code}
                                  </span>
                                  <span className="truncate text-xs font-semibold text-slate-100">
                                    {def.label}
                                  </span>
                                </div>
                                <div className="mt-1 text-[11px] text-slate-400">
                                  {describeCustomConnector(def)} · BOM:{' '}
                                  <span className="font-mono tabular-nums text-slate-300">
                                    {formatVnd(def.unitPriceVnd)}/bộ
                                  </span>
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  title="Chỉnh sửa"
                                  onClick={() => handleOpenEdit(def)}
                                  className="rounded p-1.5 text-slate-400 hover:bg-white/[0.08] hover:text-blue-300"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Nhân bản"
                                  onClick={() => handleDuplicate(def)}
                                  className="rounded p-1.5 text-slate-400 hover:bg-white/[0.08] hover:text-slate-100"
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Xóa"
                                  onClick={() => handleDelete(def.id)}
                                  className="rounded p-1.5 text-slate-400 hover:bg-red-500/15 hover:text-red-400"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2 border-t border-white/[0.06] pt-2">
                              <button
                                type="button"
                                onClick={() => {
                                  onChangeJoineryRules({
                                    ...joineryRules,
                                    carcassConnector: def.id,
                                  });
                                  onToggleJoinery3D?.(true);
                                }}
                                className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                                  isCarcassActive
                                    ? 'bg-blue-600 text-white'
                                    : 'border border-white/[0.08] bg-[#141822] text-slate-300 hover:border-blue-500/50 hover:text-blue-200'
                                }`}
                              >
                                {isCarcassActive
                                  ? '✓ Đang dùng cho khung thùng'
                                  : 'Áp cho khung thùng'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onChangeJoineryRules({
                                    ...joineryRules,
                                    shelfConnector: def.id,
                                  });
                                  onToggleJoinery3D?.(true);
                                }}
                                className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                                  isShelfActive
                                    ? 'bg-blue-600 text-white'
                                    : 'border border-white/[0.08] bg-[#141822] text-slate-300 hover:border-blue-500/50 hover:text-blue-200'
                                }`}
                              >
                                {isShelfActive
                                  ? '✓ Đang dùng cho đợt cố định'
                                  : 'Áp cho đợt cố định'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
                    <span className="text-xs font-semibold text-slate-100">
                      {isNewConnector
                        ? 'Tạo liên kết CNC mới'
                        : `Chỉnh sửa liên kết: ${editingConnector.code}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingConnector(null)}
                      className="text-xs text-slate-400 hover:text-slate-100"
                    >
                      ← Quay lại danh sách
                    </button>
                  </div>

                  <ConnectorCrossSectionDiagram def={editingConnector} />

                  <div className="grid grid-cols-3 gap-3">
                    <label className="block">
                      <span className="mb-1 block text-[11px] text-slate-400">
                        Mã hiệu
                      </span>
                      <input
                        type="text"
                        value={editingConnector.code}
                        onChange={(e) =>
                          setEditingConnector({
                            ...editingConnector,
                            code: e.target.value,
                          })
                        }
                        className={inputCls}
                      />
                    </label>
                    <label className="col-span-2 block">
                      <span className="mb-1 block text-[11px] text-slate-400">
                        Tên liên kết
                      </span>
                      <input
                        type="text"
                        value={editingConnector.label}
                        onChange={(e) =>
                          setEditingConnector({
                            ...editingConnector,
                            label: e.target.value,
                          })
                        }
                        className="h-8 w-full rounded-md border border-white/[0.1] bg-[#10141E] px-2.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-3 items-end">
                    <div>
                      <span className="mb-1 block text-[11px] text-slate-400">
                        Màu hiển thị 3D
                      </span>
                      <div className="flex h-8 items-center gap-2">
                        {CONNECTOR_COLOR_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() =>
                              setEditingConnector({
                                ...editingConnector,
                                colorHex: hex,
                              })
                            }
                            className={`h-5 w-5 rounded-md border transition-transform ${
                              editingConnector.colorHex === hex
                                ? 'scale-110 border-white ring-2 ring-blue-500/50'
                                : 'border-white/25'
                            }`}
                            style={{backgroundColor: hex}}
                          />
                        ))}
                      </div>
                    </div>
                    <label className="block">
                      <span className="mb-1 block text-[11px] text-slate-400">
                        Đơn giá BOM (VNĐ/bộ)
                      </span>
                      <NumericInput
                        value={editingConnector.unitPriceVnd}
                        min={0}
                        max={200000}
                        step={500}
                        onChange={(unitPriceVnd) =>
                          setEditingConnector({
                            ...editingConnector,
                            unitPriceVnd,
                          })
                        }
                        className={inputCls}
                      />
                    </label>
                  </div>

                  {/* Face Bore, Side Bore, Dowel in 3 compact panels */}
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    <div className="space-y-2 rounded-lg border border-white/[0.08] bg-[#10141E] p-3">
                      <label className="flex cursor-pointer items-center justify-between text-xs font-medium text-slate-200">
                        <span>1. Khoan mặt ngang</span>
                        <input
                          type="checkbox"
                          checked={editingConnector.faceBoreEnabled}
                          onChange={(e) =>
                            setEditingConnector({
                              ...editingConnector,
                              faceBoreEnabled: e.target.checked,
                            })
                          }
                          className="h-3.5 w-3.5 accent-blue-600"
                        />
                      </label>
                      {editingConnector.faceBoreEnabled && (
                        <div className="grid grid-cols-2 gap-2">
                          <label className="block">
                            <span className="text-[10px] text-slate-400">Ø (mm)</span>
                            <NumericInput
                              value={editingConnector.faceBoreDia}
                              min={3}
                              max={35}
                              step={1}
                              onChange={(faceBoreDia) =>
                                setEditingConnector({
                                  ...editingConnector,
                                  faceBoreDia,
                                })
                              }
                              className={inputCls}
                            />
                          </label>
                          <label className="block">
                            <span className="text-[10px] text-slate-400">Sâu Z</span>
                            <NumericInput
                              value={editingConnector.faceBoreDepth}
                              min={4}
                              max={25}
                              step={0.5}
                              decimals={1}
                              onChange={(faceBoreDepth) =>
                                setEditingConnector({
                                  ...editingConnector,
                                  faceBoreDepth,
                                })
                              }
                              className={inputCls}
                            />
                          </label>
                          <label className="block">
                            <span className="text-[10px] text-slate-400">Lùi mép</span>
                            <NumericInput
                              value={editingConnector.faceBoreSetback}
                              min={6}
                              max={80}
                              step={1}
                              onChange={(faceBoreSetback) =>
                                setEditingConnector({
                                  ...editingConnector,
                                  faceBoreSetback,
                                })
                              }
                              className={inputCls}
                            />
                          </label>
                          <label className="block">
                            <span className="text-[10px] text-slate-400">Số lỗ</span>
                            <NumericInput
                              value={editingConnector.faceBoreCount}
                              min={1}
                              max={3}
                              step={1}
                              onChange={(faceBoreCount) =>
                                setEditingConnector({
                                  ...editingConnector,
                                  faceBoreCount,
                                })
                              }
                              className={inputCls}
                            />
                          </label>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2 rounded-lg border border-white/[0.08] bg-[#10141E] p-3">
                      <label className="flex cursor-pointer items-center justify-between text-xs font-medium text-slate-200">
                        <span>2. Khoan mặt hồi</span>
                        <input
                          type="checkbox"
                          checked={editingConnector.sideBoreEnabled}
                          onChange={(e) =>
                            setEditingConnector({
                              ...editingConnector,
                              sideBoreEnabled: e.target.checked,
                            })
                          }
                          className="h-3.5 w-3.5 accent-blue-600"
                        />
                      </label>
                      {editingConnector.sideBoreEnabled && (
                        <div className="grid grid-cols-2 gap-2">
                          <label className="block">
                            <span className="text-[10px] text-slate-400">Ø (mm)</span>
                            <NumericInput
                              value={editingConnector.sideBoreDia}
                              min={3}
                              max={20}
                              step={1}
                              onChange={(sideBoreDia) =>
                                setEditingConnector({
                                  ...editingConnector,
                                  sideBoreDia,
                                })
                              }
                              className={inputCls}
                            />
                          </label>
                          <label className="block">
                            <span className="text-[10px] text-slate-400">Sâu Z</span>
                            <NumericInput
                              value={editingConnector.sideBoreDepth}
                              min={4}
                              max={25}
                              step={0.5}
                              decimals={1}
                              onChange={(sideBoreDepth) =>
                                setEditingConnector({
                                  ...editingConnector,
                                  sideBoreDepth,
                                })
                              }
                              className={inputCls}
                            />
                          </label>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2 rounded-lg border border-white/[0.08] bg-[#10141E] p-3">
                      <label className="flex cursor-pointer items-center justify-between text-xs font-medium text-slate-200">
                        <span>3. Chốt định vị</span>
                        <input
                          type="checkbox"
                          checked={editingConnector.dowelEnabled}
                          onChange={(e) =>
                            setEditingConnector({
                              ...editingConnector,
                              dowelEnabled: e.target.checked,
                            })
                          }
                          className="h-3.5 w-3.5 accent-blue-600"
                        />
                      </label>
                      {editingConnector.dowelEnabled && (
                        <div className="space-y-2">
                          <div className="grid grid-cols-2 gap-2">
                            <label className="block">
                              <span className="text-[10px] text-slate-400">Ø chốt</span>
                              <NumericInput
                                value={editingConnector.dowelDia}
                                min={4}
                                max={12}
                                step={1}
                                onChange={(dowelDia) =>
                                  setEditingConnector({
                                    ...editingConnector,
                                    dowelDia,
                                  })
                                }
                                className={inputCls}
                              />
                            </label>
                            <label className="block">
                              <span className="text-[10px] text-slate-400">Cách tâm</span>
                              <NumericInput
                                value={editingConnector.dowelOffset}
                                min={16}
                                max={96}
                                step={4}
                                onChange={(dowelOffset) =>
                                  setEditingConnector({
                                    ...editingConnector,
                                    dowelOffset,
                                  })
                                }
                                className={inputCls}
                              />
                            </label>
                          </div>
                          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300">
                            <input
                              type="checkbox"
                              checked={editingConnector.dowelSymmetric}
                              onChange={(e) =>
                                setEditingConnector({
                                  ...editingConnector,
                                  dowelSymmetric: e.target.checked,
                                })
                              }
                              className="h-3.5 w-3.5 accent-blue-600"
                            />
                            <span>2 chốt đối xứng</span>
                          </label>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleSaveConnector(false)}
                      className="rounded-lg border border-white/[0.12] bg-[#10141E] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06]"
                    >
                      Lưu mẫu
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveConnector(true)}
                      className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Lưu &amp; Áp cho khung thùng</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <footer className="flex items-center justify-between border-t border-white/[0.08] bg-[#10141E] px-5 py-3">
          <span className="text-xs text-slate-400">
            Nhấn <span className="font-medium text-slate-200">Gắn liên kết</span> ở bảng bên phải sau khi đổi quy tắc để áp dụng lên hệ tủ.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 whitespace-nowrap shrink-0"
          >
            <Check className="h-3.5 w-3.5" />
            <span>Đóng</span>
          </button>
        </footer>
      </div>
    </div>
  );
};
