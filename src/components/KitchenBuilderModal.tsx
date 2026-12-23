import React, {useMemo, useState} from 'react';
import {
  Check,
  Columns3,
  Layers,
  Palette,
  RotateCcw,
  Ruler,
  X,
} from 'lucide-react';
import {
  DEFAULT_KITCHEN_BUILDER_PARAMS,
  GeneratedKitchenSystem,
  generateKitchenSystem,
  KitchenBuilderParams,
  KitchenLayoutType,
  KitchenStylePreset,
} from '../engine/kitchenBuilder';
import {generateSystemPanels} from '../engine/parametric';
import {ProjectMaterial, RoomConfig} from '../types/cabinet';
import {NumericInput} from './NumericInput';

interface KitchenBuilderModalProps {
  isOpen: boolean;
  onClose: () => void;
  room: RoomConfig;
  projectMaterials: ProjectMaterial[];
  onApplyKitchenSystem: (
    result: GeneratedKitchenSystem,
    updateRoomEnvelope: boolean,
  ) => void;
}

type BuilderTab = 'layout' | 'towers' | 'style';

const QUICK_PRESETS: {
  id: string;
  label: string;
  patch: Partial<KitchenBuilderParams>;
}[] = [
  {
    id: 'l_2tier',
    label: 'Bếp chữ L kịch trần',
    patch: {
      ...DEFAULT_KITCHEN_BUILDER_PARAMS,
      layout: 'l_right',
      mainLength: 3800,
      rightWingLength: 2100,
      totalHeight: 2600,
      upperTier2Enabled: true,
      upperTier2Depth: 560,
      endShelfEnabled: true,
      fridgeEnabled: true,
      ovenTowerEnabled: true,
    },
  },
  {
    id: 'i_modern',
    label: 'Bếp chữ I căn hộ',
    patch: {
      ...DEFAULT_KITCHEN_BUILDER_PARAMS,
      layout: 'i',
      mainLength: 3600,
      totalHeight: 2600,
      upperTier2Enabled: true,
      upperTier2Depth: 560,
      endShelfEnabled: false,
      fridgeEnabled: true,
      ovenTowerEnabled: true,
      towerSide: 'left',
    },
  },
  {
    id: 'u_family',
    label: 'Bếp chữ U 3 cạnh',
    patch: {
      ...DEFAULT_KITCHEN_BUILDER_PARAMS,
      layout: 'u',
      mainLength: 4000,
      rightWingLength: 2200,
      leftWingLength: 2000,
      totalHeight: 2650,
      upperTier2Enabled: true,
      upperTier2Depth: 560,
      endShelfEnabled: false,
      fridgeEnabled: false,
      ovenTowerEnabled: false,
    },
  },
  {
    id: 'l_left',
    label: 'Bếp chữ L góc trái',
    patch: {
      ...DEFAULT_KITCHEN_BUILDER_PARAMS,
      layout: 'l_left',
      mainLength: 3800,
      leftWingLength: 2100,
      totalHeight: 2600,
      upperTier2Enabled: true,
      upperTier2Depth: 560,
      endShelfEnabled: true,
      fridgeEnabled: true,
      ovenTowerEnabled: true,
      towerSide: 'right',
    },
  },
];

const LAYOUT_OPTIONS: {id: KitchenLayoutType; label: string; desc: string}[] = [
  {id: 'i', label: 'Chữ I', desc: '1 cạnh thẳng'},
  {id: 'l_right', label: 'Chữ L phải', desc: 'Quay cánh phải'},
  {id: 'l_left', label: 'Chữ L trái', desc: 'Quay cánh trái'},
  {id: 'u', label: 'Chữ U', desc: '3 cạnh khép kín'},
];

const STYLE_OPTIONS: {
  id: KitchenStylePreset;
  label: string;
  desc: string;
}[] = [
  {
    id: 'bevel_45',
    label: 'Phẳng hiện đại · Vát 45°',
    desc: 'Không tay nắm, vát mép trên (bếp dưới) và mép dưới (tủ trên)',
  },
  {
    id: 'gola',
    label: 'Phẳng hiện đại · Nẹp Gola',
    desc: 'Thanh nhôm âm Gola bếp dưới kết hợp nhấn mở tủ trên',
  },
  {
    id: 'shaker',
    label: 'Tân cổ điển Shaker · Tay thanh',
    desc: 'Cánh khung soi pano Shaker đi kèm tay nắm thanh đồng bộ',
  },
  {
    id: 'push_open',
    label: 'Tối giản · Nhấn mở toàn bộ',
    desc: 'Mặt cánh phẳng liền mạch dùng bản lề nhấn mở Push-to-Open',
  },
];

function PlanBlueprintSvg({
  generated,
}: {
  generated: GeneratedKitchenSystem;
}) {
  const {modules, summary} = generated;

  // Compute bounding box of all modules in mm (X, Z)
  const bounds = useMemo(() => {
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minZ = 0;
    let maxZ = 800;
    for (const m of modules) {
      const rot = m.rotationY;
      const sx = rot === 90 || rot === -90 ? m.config.depth : m.config.width;
      const sz = rot === 90 || rot === -90 ? m.config.width : m.config.depth;
      minX = Math.min(minX, m.offsetX);
      maxX = Math.max(maxX, m.offsetX + sx);
      minZ = Math.min(minZ, m.offsetZ);
      maxZ = Math.max(maxZ, m.offsetZ + sz);
    }
    if (!Number.isFinite(minX)) {
      minX = 0;
      maxX = 3600;
    }
    return {
      minX,
      maxX,
      minZ,
      maxZ,
      spanX: Math.max(1000, maxX - minX),
      spanZ: Math.max(900, maxZ - minZ),
    };
  }, [modules]);

  const vbW = 460;
  const vbH = 200;
  const padX = 48;
  const padTop = 30;
  const padBot = 24;
  const scale = Math.min(
    (vbW - padX * 2) / bounds.spanX,
    (vbH - padTop - padBot) / bounds.spanZ,
  );
  const drawW = bounds.spanX * scale;
  const ox = (vbW - drawW) / 2;
  const oy = padTop;

  const toX = (mm: number) => ox + (mm - bounds.minX) * scale;
  const toY = (mm: number) => oy + (mm - bounds.minZ) * scale;

  const baseAndTower = modules.filter((m) => m.elevationY < 900);
  const upperOnly = modules.filter((m) => m.elevationY >= 900);

  return (
    <svg
      viewBox={`0 0 ${vbW} ${vbH}`}
      className="h-[196px] w-full rounded-lg border border-white/[0.08] bg-[#0B0E14]"
    >
      {/* Rear wall hairline */}
      <line
        x1={toX(bounds.minX) - 12}
        y1={toY(0)}
        x2={toX(bounds.maxX) + 12}
        y2={toY(0)}
        stroke="#475569"
        strokeWidth={2}
      />

      {/* Base & tall modules footprint */}
      {baseAndTower.map((m) => {
        const rot = m.rotationY;
        const sx = rot === 90 || rot === -90 ? m.config.depth : m.config.width;
        const sz = rot === 90 || rot === -90 ? m.config.width : m.config.depth;
        const isTower = m.config.height > 1500;
        const isSink = m.config.preset === 'sink_base';
        const isDrawer = m.config.preset === 'drawer_chest';
        const fill = isTower
          ? '#1E293B'
          : isSink
            ? '#0E2A3A'
            : isDrawer
              ? '#1B2436'
              : '#161D2C';
        const stroke = isTower
          ? '#60A5FA'
          : isSink
            ? '#38BDF8'
            : '#64748B';
        const rx = toX(m.offsetX);
        const ry = toY(m.offsetZ);
        const rw = sx * scale;
        const rh = sz * scale;
        return (
          <g key={m.id}>
            <rect
              x={rx}
              y={ry}
              width={rw}
              height={rh}
              fill={fill}
              stroke={stroke}
              strokeWidth={1}
            />
            {rw > 24 && rh > 16 && (
              <text
                x={rx + rw / 2}
                y={ry + rh / 2 + 3}
                textAnchor="middle"
                fontSize="8"
                fontFamily="monospace"
                fill="#CBD5E1"
              >
                {m.code}
              </text>
            )}
          </g>
        );
      })}

      {/* Upper cabinets dashed projection */}
      {upperOnly.map((m) => {
        const rot = m.rotationY;
        const sx = rot === 90 || rot === -90 ? m.config.depth : m.config.width;
        const sz = rot === 90 || rot === -90 ? m.config.width : m.config.depth;
        return (
          <rect
            key={m.id}
            x={toX(m.offsetX)}
            y={toY(m.offsetZ)}
            width={sx * scale}
            height={sz * scale}
            fill="none"
            stroke="#93C5FD"
            strokeOpacity={0.55}
            strokeWidth={0.9}
            strokeDasharray="3 2"
          />
        );
      })}

      {/* Main length dimension */}
      <g>
        <line
          x1={toX(bounds.minX)}
          y1={14}
          x2={toX(bounds.maxX)}
          y2={14}
          stroke="#60A5FA"
          strokeWidth={1}
        />
        <text
          x={(toX(bounds.minX) + toX(bounds.maxX)) / 2}
          y={11}
          textAnchor="middle"
          fontSize="9"
          fontFamily="monospace"
          fill="#93C5FD"
          fontWeight="600"
        >
          Cạnh chính {summary.mainLengthMm} mm
        </text>
      </g>

      {/* Right wing dimension */}
      {summary.rightWingMm > 0 && (
        <text
          x={toX(bounds.maxX) + 6}
          y={toY(summary.rightWingMm / 2) + 3}
          fontSize="8.5"
          fontFamily="monospace"
          fill="#94A3B8"
        >
          {summary.rightWingMm}
        </text>
      )}

      {/* Left wing dimension */}
      {summary.leftWingMm > 0 && (
        <text
          x={toX(bounds.minX) - 6}
          y={toY(summary.leftWingMm / 2) + 3}
          textAnchor="end"
          fontSize="8.5"
          fontFamily="monospace"
          fill="#94A3B8"
        >
          {summary.leftWingMm}
        </text>
      )}
    </svg>
  );
}

function FrontElevationSvg({
  generated,
}: {
  generated: GeneratedKitchenSystem;
}) {
  const {modules, summary} = generated;
  const frontMods = modules.filter((m) => m.rotationY === 0);

  const bounds = useMemo(() => {
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = summary.totalHeightMm;
    for (const m of frontMods) {
      minX = Math.min(minX, m.offsetX);
      maxX = Math.max(maxX, m.offsetX + m.config.width);
      maxY = Math.max(maxY, m.elevationY + m.config.height);
    }
    if (!Number.isFinite(minX)) {
      minX = 0;
      maxX = summary.mainLengthMm;
    }
    return {
      minX,
      maxX,
      spanX: Math.max(1000, maxX - minX),
      spanY: Math.max(1800, maxY),
    };
  }, [frontMods, summary]);

  const vbW = 460;
  const vbH = 186;
  const padX = 44;
  const padTop = 18;
  const padBot = 20;
  const scale = Math.min(
    (vbW - padX * 2) / bounds.spanX,
    (vbH - padTop - padBot) / bounds.spanY,
  );
  const drawW = bounds.spanX * scale;
  const drawH = bounds.spanY * scale;
  const ox = (vbW - drawW) / 2;
  const floorY = vbH - padBot;

  const toX = (mm: number) => ox + (mm - bounds.minX) * scale;
  const toY = (mm: number) => floorY - mm * scale;

  return (
    <svg
      viewBox={`0 0 ${vbW} ${vbH}`}
      className="h-[184px] w-full rounded-lg border border-white/[0.08] bg-[#0B0E14]"
    >
      {/* Floor baseline */}
      <line
        x1={ox - 12}
        y1={floorY}
        x2={ox + drawW + 12}
        y2={floorY}
        stroke="#475569"
        strokeWidth={1.5}
      />

      {frontMods.map((m) => {
        const x = toX(m.offsetX);
        const y = toY(m.elevationY + m.config.height);
        const w = m.config.width * scale;
        const h = m.config.height * scale;
        const isTier2 = m.elevationY >= 2000;
        const isTower = m.config.height > 1500;
        const isUpper = m.elevationY >= 900 && !isTier2;
        const fill = isTier2
          ? '#1E293B'
          : isTower
            ? '#1A2438'
            : isUpper
              ? '#172033'
              : '#141B29';
        const stroke = isTier2
          ? '#60A5FA'
          : isTower
            ? '#818CF8'
            : '#64748B';

        return (
          <g key={m.id}>
            <rect
              x={x}
              y={y}
              width={w}
              height={h}
              fill={fill}
              stroke={stroke}
              strokeWidth={1}
            />
            {/* Center door seam for double doors */}
            {m.config.doorSwing === 'double' && (
              <line
                x1={x + w / 2}
                y1={y + 1}
                x2={x + w / 2}
                y2={y + h - 1}
                stroke="#475569"
                strokeWidth={0.7}
              />
            )}
            {/* Horizontal drawer seams */}
            {m.config.drawerCount >= 2 && m.config.doorSwing === 'none' && (
              <>
                {Array.from({length: m.config.drawerCount - 1}).map((_, i) => {
                  const dy = y + (h / m.config.drawerCount) * (i + 1);
                  return (
                    <line
                      key={i}
                      x1={x + 1}
                      y1={dy}
                      x2={x + w - 1}
                      y2={dy}
                      stroke="#475569"
                      strokeWidth={0.7}
                    />
                  );
                })}
              </>
            )}
            {w > 22 && h > 16 && (
              <text
                x={x + w / 2}
                y={y + h / 2 + 3}
                textAnchor="middle"
                fontSize="7.5"
                fontFamily="monospace"
                fill="#94A3B8"
              >
                {m.config.width}
              </text>
            )}
          </g>
        );
      })}

      {/* Overall height callout on right */}
      <g>
        <line
          x1={ox + drawW + 10}
          y1={floorY}
          x2={ox + drawW + 10}
          y2={floorY - drawH}
          stroke="#60A5FA"
          strokeWidth={1}
        />
        <text
          x={ox + drawW + 14}
          y={floorY - drawH / 2 + 3}
          fontSize="8.5"
          fontFamily="monospace"
          fill="#93C5FD"
        >
          H{summary.totalHeightMm}
        </text>
      </g>
    </svg>
  );
}

export const KitchenBuilderModal: React.FC<KitchenBuilderModalProps> = ({
  isOpen,
  onClose,
  room,
  projectMaterials,
  onApplyKitchenSystem,
}) => {
  const [params, setParams] = useState<KitchenBuilderParams>(() => ({
    ...DEFAULT_KITCHEN_BUILDER_PARAMS,
  }));
  const [activeTab, setActiveTab] = useState<BuilderTab>('layout');
  const [updateRoomEnvelope, setUpdateRoomEnvelope] = useState(true);

  const generated = useMemo(
    () => generateKitchenSystem(params, room, projectMaterials),
    [params, room, projectMaterials],
  );

  const liveStats = useMemo(() => {
    const panels = generateSystemPanels(
      generated.modules,
      generated.room,
      projectMaterials,
    );
    const totalAreaM2 = panels.reduce(
      (sum, p) => sum + (p.cutLength * p.cutWidth) / 1_000_000,
      0,
    );
    // Typical 1220x2440 sheet usable area ~2.45m² at ~82% nesting yield
    const estSheets = Math.max(1, Math.ceil(totalAreaM2 / 2.35));
    return {
      panelCount: panels.length,
      totalAreaM2: Math.round(totalAreaM2 * 10) / 10,
      estSheets,
    };
  }, [generated, projectMaterials]);

  if (!isOpen) return null;

  const update = (patch: Partial<KitchenBuilderParams>) =>
    setParams((prev) => ({...prev, ...patch}));

  const inputCls =
    'h-8 w-full rounded-md border border-white/[0.1] bg-[#181C27] px-2.5 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none';
  const selectCls =
    'h-8 w-full rounded-md border border-white/[0.1] bg-[#181C27] px-2.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none';

  const hasRightWing = params.layout === 'l_right' || params.layout === 'u';
  const hasLeftWing = params.layout === 'l_left' || params.layout === 'u';

  const boardMaterials = projectMaterials.filter((m) => m.thickness >= 12);
  const backMaterials = projectMaterials.filter((m) => m.thickness <= 12);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070a10]/55 p-4 backdrop-blur-[4px]">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-[14px] border border-[var(--border)] bg-[var(--surface-card)] text-[var(--text-primary)] shadow-[var(--shadow-modal)]">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-100">
              Trình dựng Hệ Tủ Bếp Tự Động
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Dựng trọn bộ bếp Chữ I · Chữ L · Chữ U, tự chia khoang chậu rửa · bếp từ · tủ cột · tủ kịch trần 2 tầng
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Quick Preset Strip */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-white/[0.08] bg-[#0F1219] px-5 py-2.5">
          <span className="mr-1 text-[11px] font-medium text-slate-400">
            Mẫu dựng nhanh:
          </span>
          {QUICK_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => setParams({...DEFAULT_KITCHEN_BUILDER_PARAMS, ...preset.patch})}
              className="whitespace-nowrap rounded-md border border-white/[0.08] bg-[#181C27] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:border-blue-500/50 hover:text-white"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Main 2-Column Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-white/[0.08] overflow-y-auto lg:grid-cols-12 lg:divide-x lg:divide-y-0 lg:overflow-hidden">
          {/* LEFT: Live Dual Blueprint Preview & Real-Time Cut-List Summary */}
          <div className="flex flex-col gap-3 p-4 lg:col-span-6 lg:overflow-y-auto">
            {/* Quantitative Live Telemetry Row (Unboxed, Tabular Numerals) */}
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/[0.07] pb-2.5 text-xs tabular-nums">
              <div className="flex items-center gap-2 font-mono">
                <span className="font-semibold text-blue-400">
                  {generated.summary.moduleCount} khối tủ
                </span>
                <span className="text-slate-600">·</span>
                <span className="font-semibold text-slate-100">
                  {liveStats.panelCount} tấm ván
                </span>
                <span className="text-slate-600">·</span>
                <span className="text-slate-400">
                  {liveStats.totalAreaM2} m² (~{liveStats.estSheets} tấm khổ chuẩn)
                </span>
              </div>
              <div className="text-[11px] text-slate-400">
                Dưới {generated.summary.baseCount} · Trên {generated.summary.upperCount} · Cột {generated.summary.towerCount}
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-[11px] text-slate-400">
                <span className="font-medium text-slate-300">
                  Mặt bằng bố trí 2D (nét đứt: tủ bếp trên)
                </span>
                <span className="font-mono text-[10px] tabular-nums">
                  Phòng {generated.room.width}×{generated.room.depth}×{generated.room.ceilingHeight}
                </span>
              </div>
              <PlanBlueprintSvg generated={generated} />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-[11px] text-slate-400">
                <span className="font-medium text-slate-300">
                  Mặt đứng cạnh chính
                </span>
                <span className="font-mono text-[10px] tabular-nums">
                  {params.upperTier2Enabled
                    ? `2 tầng kịch trần · T2 cao ${generated.summary.tier2HeightMm}mm`
                    : 'Tủ trên 1 tầng'}
                </span>
              </div>
              <FrontElevationSvg generated={generated} />
            </div>

            {/* Generated Modules Manifest */}
            <div className="min-h-0 flex-1">
              <div className="mb-1.5 text-[11px] font-medium text-slate-400">
                Danh sách module sẽ tạo ({generated.modules.length})
              </div>
              <div className="max-h-36 divide-y divide-white/[0.06] overflow-y-auto rounded-lg border border-white/[0.08] bg-[#0B0E14]">
                {generated.modules.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px]"
                  >
                    <div className="min-w-0 truncate">
                      <span className="mr-1.5 font-mono font-semibold text-blue-400">
                        {m.code}
                      </span>
                      <span className="text-slate-200">{m.label}</span>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-slate-400 tabular-nums">
                      {m.config.width}×{m.config.height}×{m.config.depth}
                      {m.elevationY > 0 ? ` · Y${m.elevationY}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* RIGHT: 3-Tab Parameter Controls */}
          <div className="flex min-h-0 flex-col lg:col-span-6">
            {/* Tabs */}
            <div className="flex shrink-0 border-b border-white/[0.08] bg-[#0F1219] px-4 pt-2.5">
              {(
                [
                  {id: 'layout', label: 'Bố cục & Kích thước', icon: Ruler},
                  {id: 'towers', label: 'Tủ cột & Công năng', icon: Columns3},
                  {id: 'style', label: 'Cánh & Vật liệu', icon: Palette},
                ] as {id: BuilderTab; label: string; icon: typeof Ruler}[]
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
                      active
                        ? 'border-[var(--accent)] text-[var(--text-primary)] font-semibold'
                        : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Tab Content */}
            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              {activeTab === 'layout' && (
                <>
                  {/* Layout Type Selector */}
                  <div>
                    <div className="mb-1.5 text-xs font-medium text-slate-300">
                      Kiểu dáng hệ bếp
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {LAYOUT_OPTIONS.map((opt) => {
                        const active = params.layout === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => update({layout: opt.id})}
                            className={`rounded-lg border px-2 py-2 text-left transition-colors ${
                              active
                                ? 'border-blue-500 bg-blue-600/15 text-white'
                                : 'border-white/[0.08] bg-[#181C27] text-slate-300 hover:border-white/[0.2]'
                            }`}
                          >
                            <div className="text-xs font-semibold">
                              {opt.label}
                            </div>
                            <div className="mt-0.5 text-[10px] text-slate-400">
                              {opt.desc}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Primary Lengths */}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <label className="block">
                      <span className="mb-1 block text-[11px] text-slate-400">
                        Dài cạnh chính (mm)
                      </span>
                      <NumericInput
                        value={params.mainLength}
                        min={2200}
                        max={7000}
                        step={50}
                        onChange={(mainLength) => update({mainLength})}
                        className={inputCls}
                      />
                    </label>
                    {hasRightWing && (
                      <label className="block">
                        <span className="mb-1 block text-[11px] text-slate-400">
                          Dài cánh phải (mm)
                        </span>
                        <NumericInput
                          value={params.rightWingLength}
                          min={1100}
                          max={4500}
                          step={50}
                          onChange={(rightWingLength) =>
                            update({rightWingLength})
                          }
                          className={inputCls}
                        />
                      </label>
                    )}
                    {hasLeftWing && (
                      <label className="block">
                        <span className="mb-1 block text-[11px] text-slate-400">
                          Dài cánh trái (mm)
                        </span>
                        <NumericInput
                          value={params.leftWingLength}
                          min={1100}
                          max={4500}
                          step={50}
                          onChange={(leftWingLength) =>
                            update({leftWingLength})
                          }
                          className={inputCls}
                        />
                      </label>
                    )}
                    <label className="block">
                      <span className="mb-1 block text-[11px] text-slate-400">
                        Chiều cao kịch trần (mm)
                      </span>
                      <NumericInput
                        value={params.totalHeight}
                        min={2150}
                        max={3200}
                        step={20}
                        onChange={(totalHeight) => update({totalHeight})}
                        className={inputCls}
                      />
                    </label>
                  </div>

                  {/* Vertical Section Dimensions */}
                  <div className="border-t border-white/[0.07] pt-3.5">
                    <div className="mb-2 text-xs font-medium text-slate-300">
                      Kích thước mặt cắt đứng (mm)
                    </div>
                    <div className="grid grid-cols-3 gap-2.5">
                      <label className="block">
                        <span className="mb-1 block text-[10px] text-slate-400">
                          Cao bếp dưới
                        </span>
                        <NumericInput
                          value={params.baseHeight}
                          min={700}
                          max={940}
                          step={10}
                          onChange={(baseHeight) => update({baseHeight})}
                          className={inputCls}
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[10px] text-slate-400">
                          Sâu bếp dưới
                        </span>
                        <NumericInput
                          value={params.baseDepth}
                          min={520}
                          max={680}
                          step={10}
                          onChange={(baseDepth) => update({baseDepth})}
                          className={inputCls}
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[10px] text-slate-400">
                          Khoảng kính bếp
                        </span>
                        <NumericInput
                          value={params.backsplashHeight}
                          min={500}
                          max={800}
                          step={10}
                          onChange={(backsplashHeight) =>
                            update({backsplashHeight})
                          }
                          className={inputCls}
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[10px] text-slate-400">
                          Cao tủ trên T1
                        </span>
                        <NumericInput
                          value={params.upperTier1Height}
                          min={580}
                          max={960}
                          step={10}
                          onChange={(upperTier1Height) =>
                            update({upperTier1Height})
                          }
                          className={inputCls}
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[10px] text-slate-400">
                          Sâu tủ trên T1
                        </span>
                        <NumericInput
                          value={params.upperDepth}
                          min={300}
                          max={420}
                          step={10}
                          onChange={(upperDepth) => update({upperDepth})}
                          className={inputCls}
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[10px] text-slate-400">
                          Chân đế (Plinth)
                        </span>
                        <NumericInput
                          value={params.plinthHeight}
                          min={0}
                          max={160}
                          step={10}
                          onChange={(plinthHeight) => update({plinthHeight})}
                          className={inputCls}
                        />
                      </label>
                    </div>
                  </div>

                  {/* Upper Tier 2 Soffit */}
                  <div className="space-y-2.5 border-t border-white/[0.07] pt-3.5">
                    <label className="flex cursor-pointer items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-medium text-slate-200">
                          Tủ bếp trên 2 tầng kịch trần
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Tự tính chiều cao tầng 2 = {generated.summary.tier2HeightMm} mm phủ kín tới trần
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={params.upperTier2Enabled}
                        onChange={(e) =>
                          update({upperTier2Enabled: e.target.checked})
                        }
                        className="h-4 w-4 rounded border-white/20 text-blue-500"
                      />
                    </label>

                    {params.upperTier2Enabled && (
                      <div className="flex items-center gap-2">
                        <span className="shrink-0 text-[11px] text-slate-400">
                          Độ sâu tầng 2:
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            update({upperTier2Depth: params.upperDepth})
                          }
                          className={`whitespace-nowrap rounded border px-2 py-1 text-[11px] ${
                            params.upperTier2Depth <= params.upperDepth + 10
                              ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                              : 'border-white/[0.08] bg-[#181C27] text-slate-400'
                          }`}
                        >
                          Bằng T1 ({params.upperDepth}mm)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            update({
                              upperTier2Depth: Math.max(
                                params.upperDepth,
                                params.baseDepth - 20,
                              ),
                            })
                          }
                          className={`whitespace-nowrap rounded border px-2 py-1 text-[11px] ${
                            params.upperTier2Depth > params.upperDepth + 10
                              ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                              : 'border-white/[0.08] bg-[#181C27] text-slate-400'
                          }`}
                        >
                          Phủ sâu ({Math.max(params.upperDepth, params.baseDepth - 20)}mm)
                        </button>
                        <div className="w-20">
                          <NumericInput
                            value={params.upperTier2Depth}
                            min={params.upperDepth}
                            max={params.baseDepth}
                            step={10}
                            onChange={(upperTier2Depth) =>
                              update({upperTier2Depth})
                            }
                            className={inputCls}
                          />
                        </div>
                      </div>
                    )}

                    {(hasRightWing || hasLeftWing) && (
                      <label className="flex cursor-pointer items-center justify-between gap-2 pt-1">
                        <span className="text-xs text-slate-300">
                          Kéo tủ bếp trên sang cả cánh góc chữ L / chữ U
                        </span>
                        <input
                          type="checkbox"
                          checked={params.includeUpperOnWings}
                          onChange={(e) =>
                            update({includeUpperOnWings: e.target.checked})
                          }
                          className="h-4 w-4 rounded border-white/20 text-blue-500"
                        />
                      </label>
                    )}

                    <label className="flex cursor-pointer items-center justify-between gap-2">
                      <span className="text-xs text-slate-300">
                        Hiển thị mặt đá bàn bếp ({params.countertopThickness} mm)
                      </span>
                      <input
                        type="checkbox"
                        checked={params.hasCountertop}
                        onChange={(e) =>
                          update({hasCountertop: e.target.checked})
                        }
                        className="h-4 w-4 rounded border-white/20 text-blue-500"
                      />
                    </label>
                  </div>
                </>
              )}

              {activeTab === 'towers' && (
                <>
                  {/* Tower placement side */}
                  {(params.layout === 'i' || params.layout === 'u') && (
                    <div>
                      <div className="mb-1.5 text-xs font-medium text-slate-300">
                        Vị trí đặt cụm tủ cột cao
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {(
                          [
                            {id: 'left', label: 'Đầu bên trái'},
                            {id: 'right', label: 'Đầu bên phải'},
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => update({towerSide: opt.id})}
                            className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                              params.towerSide === opt.id
                                ? 'border-blue-500 bg-blue-600/15 text-white'
                                : 'border-white/[0.08] bg-[#181C27] text-slate-300'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* End Open Display Shelf */}
                  <div className="space-y-2 border-b border-white/[0.07] pb-3.5">
                    <label className="flex cursor-pointer items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-medium text-slate-200">
                          Kệ hở trang trí đầu hồi
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Hệ kệ 5 tầng trưng bày đồ decor bo gọn cạnh ngoài
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={params.endShelfEnabled}
                        onChange={(e) =>
                          update({endShelfEnabled: e.target.checked})
                        }
                        className="h-4 w-4 rounded border-white/20 text-blue-500"
                      />
                    </label>
                    {params.endShelfEnabled && (
                      <label className="block max-w-[180px]">
                        <span className="mb-1 block text-[10px] text-slate-400">
                          Chiều rộng kệ (mm)
                        </span>
                        <NumericInput
                          value={params.endShelfWidth}
                          min={240}
                          max={450}
                          step={10}
                          onChange={(endShelfWidth) => update({endShelfWidth})}
                          className={inputCls}
                        />
                      </label>
                    )}
                  </div>

                  {/* Fridge Bay + Over-Fridge Cabinet */}
                  <div className="space-y-2 border-b border-white/[0.07] pb-3.5">
                    <label className="flex cursor-pointer items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-medium text-slate-200">
                          Khoang Tủ lạnh + Tủ trên tủ lạnh kịch trần
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Chừa hộc tủ lạnh tiêu chuẩn và gắn khoang 2 cánh phía trên
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={params.fridgeEnabled}
                        onChange={(e) =>
                          update({fridgeEnabled: e.target.checked})
                        }
                        className="h-4 w-4 rounded border-white/20 text-blue-500"
                      />
                    </label>
                    {params.fridgeEnabled && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="block">
                          <span className="mb-1 block text-[10px] text-slate-400">
                            Rộng khoang tủ lạnh (mm)
                          </span>
                          <NumericInput
                            value={params.fridgeWidth}
                            min={700}
                            max={1150}
                            step={10}
                            onChange={(fridgeWidth) => update({fridgeWidth})}
                            className={inputCls}
                          />
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-[10px] text-slate-400">
                            Cao hộc tủ lạnh (mm)
                          </span>
                          <NumericInput
                            value={params.fridgeHeight}
                            min={1680}
                            max={2100}
                            step={10}
                            onChange={(fridgeHeight) => update({fridgeHeight})}
                            className={inputCls}
                          />
                        </label>
                      </div>
                    )}
                  </div>

                  {/* Oven / Microwave Tall Tower */}
                  <div className="space-y-2 border-b border-white/[0.07] pb-3.5">
                    <label className="flex cursor-pointer items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-medium text-slate-200">
                          Tủ cột Lò nướng / Lò vi sóng âm tủ
                        </div>
                        <div className="text-[11px] text-slate-400">
                          2 ngăn kéo dưới · hộc thiết bị 620mm · khoang cánh trên
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={params.ovenTowerEnabled}
                        onChange={(e) =>
                          update({ovenTowerEnabled: e.target.checked})
                        }
                        className="h-4 w-4 rounded border-white/20 text-blue-500"
                      />
                    </label>
                    {params.ovenTowerEnabled && (
                      <label className="block max-w-[180px]">
                        <span className="mb-1 block text-[10px] text-slate-400">
                          Chiều rộng tủ cột (mm)
                        </span>
                        <NumericInput
                          value={params.ovenTowerWidth}
                          min={560}
                          max={700}
                          step={10}
                          onChange={(ovenTowerWidth) =>
                            update({ovenTowerWidth})
                          }
                          className={inputCls}
                        />
                      </label>
                    )}
                  </div>

                  {/* Dish rack flip-up & Board thickness */}
                  <div className="space-y-3">
                    <label className="flex cursor-pointer items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-medium text-slate-200">
                          Cánh lật Piston cho khoang giá bát tủ trên
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Tự động bố trí cánh lật nhôm kính ngay trên khoang chậu rửa
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={params.useFlipUpDishRack}
                        onChange={(e) =>
                          update({useFlipUpDishRack: e.target.checked})
                        }
                        className="h-4 w-4 rounded border-white/20 text-blue-500"
                      />
                    </label>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-slate-300">
                        Độ dày ván thùng &amp; cánh (mm)
                      </span>
                      <div className="flex items-center gap-1.5">
                        {[17, 18].map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => update({boardThickness: t})}
                            className={`rounded-md border px-3 py-1 font-mono text-xs ${
                              params.boardThickness === t
                                ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                                : 'border-white/[0.08] bg-[#181C27] text-slate-400'
                            }`}
                          >
                            {t} mm
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              )}

              {activeTab === 'style' && (
                <>
                  {/* Door & Handle Style */}
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-slate-300">
                      Phong cách cánh &amp; tay nắm đồng bộ toàn hệ
                    </div>
                    <div className="space-y-1.5">
                      {STYLE_OPTIONS.map((opt) => {
                        const active = params.stylePreset === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => update({stylePreset: opt.id})}
                            className={`flex w-full items-start justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                              active
                                ? 'border-blue-500 bg-blue-600/15 text-white'
                                : 'border-white/[0.08] bg-[#181C27] text-slate-300 hover:border-white/[0.18]'
                            }`}
                          >
                            <div>
                              <div className="text-xs font-semibold">
                                {opt.label}
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-400">
                                {opt.desc}
                              </div>
                            </div>
                            {active && (
                              <Check className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Project Material Assignment */}
                  <div className="space-y-2.5 border-t border-white/[0.07] pt-3.5">
                    <div className="text-xs font-medium text-slate-300">
                      Vật liệu đồng bộ (từ danh mục đơn hàng)
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="block">
                        <span className="mb-1 block text-[10px] text-slate-400">
                          Ván thùng chính
                        </span>
                        <select
                          value={params.carcassMaterialId}
                          onChange={(e) =>
                            update({carcassMaterialId: e.target.value})
                          }
                          className={selectCls}
                        >
                          {(boardMaterials.length > 0
                            ? boardMaterials
                            : projectMaterials
                          ).map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.code} · {m.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[10px] text-slate-400">
                          Ván mặt cánh &amp; ngăn kéo
                        </span>
                        <select
                          value={params.frontMaterialId}
                          onChange={(e) =>
                            update({frontMaterialId: e.target.value})
                          }
                          className={selectCls}
                        >
                          {(boardMaterials.length > 0
                            ? boardMaterials
                            : projectMaterials
                          ).map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.code} · {m.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[10px] text-slate-400">
                          Thùng khoang chậu rửa (chống ẩm)
                        </span>
                        <select
                          value={params.sinkMaterialId}
                          onChange={(e) =>
                            update({sinkMaterialId: e.target.value})
                          }
                          className={selectCls}
                        >
                          {(boardMaterials.length > 0
                            ? boardMaterials
                            : projectMaterials
                          ).map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.code} · {m.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[10px] text-slate-400">
                          Ván hậu tủ
                        </span>
                        <select
                          value={params.backMaterialId}
                          onChange={(e) =>
                            update({backMaterialId: e.target.value})
                          }
                          className={selectCls}
                        >
                          {(backMaterials.length > 0
                            ? backMaterials
                            : projectMaterials
                          ).map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.code} · {m.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] bg-[#0F1219] px-5 py-3">
          <div className="flex items-center gap-4">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={updateRoomEnvelope}
                onChange={(e) => setUpdateRoomEnvelope(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-white/20 text-blue-500"
              />
              <span>Tự điều chỉnh khung phòng khớp kích thước bếp</span>
            </label>
            <button
              type="button"
              onClick={() => setParams({...DEFAULT_KITCHEN_BUILDER_PARAMS})}
              className="flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Mặc định</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/[0.1] bg-[#181C27] px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-white/[0.08]"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={() => {
                onApplyKitchenSystem(generated, updateRoomEnvelope);
                onClose();
              }}
              className="flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-500"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>
                Tạo hệ Tủ Bếp ({generated.summary.moduleCount} khối · {liveStats.panelCount} tấm)
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
