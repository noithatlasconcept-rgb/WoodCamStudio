import React, {useState} from 'react';
import {Check, Layers, Plus, RefreshCw, X} from 'lucide-react';
import {
  CABINET_PRESETS,
  DOOR_STYLE_META,
  HANDLE_STYLE_META,
  PresetDefinition,
} from '../config/presets';
import {CabinetPresetId, ModuleLibraryCategory} from '../types/cabinet';

interface ModuleLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeModuleCode: string | null;
  onInsertModule: (presetId: CabinetPresetId) => void;
  onReplaceActiveModule: (presetId: CabinetPresetId) => void;
  onLoadSystemTemplate: (templateId: 'kitchen' | 'shaker' | 'wardrobe') => void;
  onOpenKitchenBuilder?: () => void;
}

type CatalogFilter = 'all' | ModuleLibraryCategory | 'systems';

/**
 * Clean architectural elevation schematic preview for each MelaminaPRO dynamic component
 */
function ModuleSchematicSVG({preset}: {preset: PresetDefinition}) {
  const cfg = preset.config;
  const cols = cfg.columns ?? [];
  const totalRatio =
    cols.reduce((s, c) => s + Math.max(0.25, c.widthRatio || 1), 0) || 1;

  // Normalize aspect ratio inside 120x88 viewBox
  const maxW = 92;
  const maxH = 74;
  const scale = Math.min(maxW / cfg.width, maxH / cfg.height);
  const w = Math.max(26, cfg.width * scale);
  const h = Math.max(24, cfg.height * scale);
  const x0 = (120 - w) / 2;
  const y0 = (88 - h) / 2;
  const plinthH =
    cfg.baseStyle === 'none' ? 0 : Math.min(h * 0.16, cfg.plinthHeight * scale);
  const bodyH = h - plinthH;

  let cursorX = x0 + 2;
  const innerW = w - 4;

  return (
    <svg
      viewBox="0 0 120 88"
      className="h-24 w-full rounded-md border border-white/[0.08] bg-[#10141E]"
    >
      {/* Countertop indicator */}
      {cfg.hasCountertop && (
        <rect
          x={x0 - 2}
          y={y0 - 3}
          width={w + 4}
          height={3}
          fill="#94A3B8"
          rx={0.5}
        />
      )}

      {/* Outer Cabinet Box */}
      <rect
        x={x0}
        y={y0}
        width={w}
        height={bodyH}
        fill="#141A26"
        stroke="#94A3B8"
        strokeWidth={1.3}
      />

      {/* Plinth or Legs */}
      {plinthH > 0 && cfg.baseStyle === 'legs' ? (
        <>
          <rect x={x0 + 4} y={y0 + bodyH} width={2.5} height={plinthH} fill="#94A3B8" />
          <rect
            x={x0 + w - 6.5}
            y={y0 + bodyH}
            width={2.5}
            height={plinthH}
            fill="#94A3B8"
          />
        </>
      ) : plinthH > 0 ? (
        <rect
          x={x0 + 2}
          y={y0 + bodyH}
          width={w - 4}
          height={plinthH}
          fill="#1E2738"
          stroke="#64748B"
          strokeWidth={1}
        />
      ) : null}

      {/* Gola top bar indicator */}
      {cfg.handleStyle === 'gola' && cfg.height <= 1200 && (
        <rect
          x={x0 + 1}
          y={y0 + 1}
          width={w - 2}
          height={3}
          fill="#475569"
        />
      )}

      {/* Columns / Bays */}
      {cols.map((col, idx) => {
        const bw = (innerW * Math.max(0.25, col.widthRatio || 1)) / totalRatio;
        const bx = cursorX;
        cursorX += bw;

        const hasLoft = col.topLoftHeight > 120;
        const loftY = hasLoft ? y0 + Math.min(bodyH * 0.25, col.topLoftHeight * scale) : y0;
        const nicheH =
          col.applianceNicheHeight > 200
            ? Math.min(bodyH * 0.36, col.applianceNicheHeight * scale)
            : 0;

        const elements: React.ReactNode[] = [];

        // Vertical divider line on right
        if (idx < cols.length - 1) {
          elements.push(
            <line
              key={`div-${idx}`}
              x1={bx + bw}
              y1={y0}
              x2={bx + bw}
              y2={y0 + bodyH}
              stroke="#64748B"
              strokeWidth={1.1}
            />,
          );
        }

        // Loft line
        if (hasLoft) {
          elements.push(
            <line
              key={`loft-${idx}`}
              x1={bx}
              y1={loftY}
              x2={bx + bw}
              y2={loftY}
              stroke="#64748B"
              strokeWidth={1}
            />,
          );
        }

        // Hanging rod
        if (col.hasHangingRod) {
          elements.push(
            <line
              key={`rod-${idx}`}
              x1={bx + 2}
              y1={loftY + 6}
              x2={bx + bw - 2}
              y2={loftY + 6}
              stroke="#60A5FA"
              strokeWidth={1.6}
            />,
          );
        }

        // Appliance niche (dark oven box)
        if (nicheH > 0) {
          const nicheY = y0 + bodyH * 0.34;
          elements.push(
            <g key={`niche-${idx}`}>
              <rect
                x={bx + 1.5}
                y={nicheY}
                width={bw - 3}
                height={nicheH}
                fill="#0B0F17"
                rx={1}
              />
              <line
                x1={bx + 4}
                y1={nicheY + 4}
                x2={bx + bw - 4}
                y2={nicheY + 4}
                stroke="#CBD5E1"
                strokeWidth={1.2}
              />
            </g>,
          );
        }

        // Drawers
        if (col.drawerCount > 0) {
          const dZoneH =
            col.doorMode === 'none' && col.shelfCount === 0 && nicheH === 0
              ? bodyH - 2
              : Math.min(bodyH * 0.42, col.drawerCount * 10);
          const dStartY =
            col.drawersPosition === 'top' && nicheH === 0
              ? y0 + 2
              : y0 + bodyH - dZoneH;
          const rowH = dZoneH / col.drawerCount;
          for (let d = 0; d < col.drawerCount; d++) {
            const ry = dStartY + d * rowH;
            elements.push(
              <rect
                key={`drw-${idx}-${d}`}
                x={bx + 1.5}
                y={ry + 1}
                width={bw - 3}
                height={Math.max(4, rowH - 2)}
                fill="#1A2233"
                stroke="#64748B"
                strokeWidth={0.8}
              />,
            );
          }
        }

        // Shelves (or slanted shoe shelves)
        if (col.shelfCount > 0 && nicheH === 0) {
          const sCount = Math.min(5, col.shelfCount);
          const topBound = hasLoft ? loftY + 2 : y0 + (col.drawersPosition === 'top' ? bodyH * 0.28 : 4);
          const botBound =
            col.drawerCount > 0 && col.drawersPosition === 'bottom'
              ? y0 + bodyH * 0.56
              : y0 + bodyH - 4;
          const span = Math.max(8, botBound - topBound);
          for (let s = 0; s < sCount; s++) {
            const sy = topBound + (span / (sCount + 1)) * (s + 1);
            elements.push(
              <line
                key={`sh-${idx}-${s}`}
                x1={bx + 2}
                y1={col.slantedShelves ? sy - 2 : sy}
                x2={bx + bw - 2}
                y2={col.slantedShelves ? sy + 2 : sy}
                stroke={col.slantedShelves ? '#0284C7' : '#94A3B8'}
                strokeWidth={0.9}
                strokeDasharray={col.slantedShelves ? undefined : '2,1.5'}
              />,
            );
          }
        }

        // Blind corner filler
        if (col.blindFillerWidth && col.blindFillerWidth > 100) {
          elements.push(
            <rect
              key={`blind-${idx}`}
              x={bx + 1}
              y={y0 + 2}
              width={bw * 0.48}
              height={bodyH - 4}
              fill="#1E2738"
              stroke="#64748B"
              strokeWidth={0.8}
            />,
          );
        }

        // Door swing lines (architectural dashed triangles)
        if (col.doorMode === 'double') {
          const midX = bx + bw / 2;
          elements.push(
            <line
              key={`dl-${idx}`}
              x1={midX}
              y1={y0 + 2}
              x2={midX}
              y2={y0 + bodyH - 2}
              stroke="#94A3B8"
              strokeWidth={0.9}
            />,
          );
        } else if (col.doorMode === 'flip_up') {
          elements.push(
            <polyline
              key={`flip-${idx}`}
              points={`${bx + 2},${y0 + bodyH - 2} ${bx + bw / 2},${y0 + 3} ${bx + bw - 2},${y0 + bodyH - 2}`}
              fill="none"
              stroke="#60A5FA"
              strokeWidth={0.9}
              strokeDasharray="2,2"
            />,
          );
        }

        // Shaker inner box hint
        if (cfg.doorStyle === 'shaker' && col.doorMode !== 'none') {
          elements.push(
            <rect
              key={`shaker-${idx}`}
              x={bx + 4}
              y={y0 + 5}
              width={Math.max(4, bw - 8)}
              height={Math.max(6, bodyH - 10)}
              fill="none"
              stroke="#64748B"
              strokeWidth={0.7}
            />,
          );
        }

        // Glass aluminum tint hint
        if (cfg.doorStyle === 'glass_alu' && col.doorMode !== 'none') {
          elements.push(
            <rect
              key={`glass-${idx}`}
              x={bx + 2.5}
              y={y0 + 2.5}
              width={Math.max(4, bw - 5)}
              height={Math.max(6, bodyH - 5)}
              fill="#94A3B8"
              fillOpacity={0.14}
              stroke="#60A5FA"
              strokeWidth={1.2}
            />,
          );
        }

        return <g key={col.id}>{elements}</g>;
      })}
    </svg>
  );
}

export const ModuleLibraryModal: React.FC<ModuleLibraryModalProps> = ({
  isOpen,
  onClose,
  activeModuleCode,
  onInsertModule,
  onReplaceActiveModule,
  onLoadSystemTemplate,
  onOpenKitchenBuilder,
}) => {
  const [filter, setFilter] = useState<CatalogFilter>('all');

  if (!isOpen) return null;

  const allPresets = Object.values(CABINET_PRESETS);
  const filteredPresets =
    filter === 'all'
      ? allPresets
      : filter === 'systems'
        ? []
        : allPresets.filter((p) => p.category === filter);

  const counts = {
    all: allPresets.length,
    kitchen: allPresets.filter((p) => p.category === 'kitchen').length,
    closet: allPresets.filter((p) => p.category === 'closet').length,
    living: allPresets.filter((p) => p.category === 'living').length,
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="flex h-[86vh] max-h-[780px] w-full max-w-[1040px] flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#141822] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-white/[0.08] bg-[#10141E] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-blue-600 text-white">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Thư viện Module Động chuẩn MelaminaPRO
              </h2>
              <p className="text-[11px] text-slate-400">
                Chèn nhanh 12 khối tủ tham số (Tủ bếp Gola/Shaker, Tủ cột lò nướng, Cánh lật Piston, Walk-in Closet, Tủ giày đợt nghiêng) — tự động đồng bộ khoan CNC & Nesting
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-[#141822]/[0.1] hover:text-slate-100"
            aria-label="Đóng thư viện"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex shrink-0 items-center gap-2 border-b border-white/[0.08] bg-[#141822] px-5 py-2.5 overflow-x-auto">
          {(
            [
              {id: 'all', label: `Tất cả khối (${counts.all})`},
              {id: 'kitchen', label: `Tủ bếp (${counts.kitchen})`},
              {id: 'closet', label: `Tủ áo & Giày (${counts.closet})`},
              {id: 'living', label: `Phòng khách (${counts.living})`},
              {id: 'systems', label: 'Hệ không gian mẫu (3)'},
            ] as {id: CatalogFilter; label: string}[]
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#0F131C] text-slate-500 hover:bg-[#141822]/[0.1]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
          {onOpenKitchenBuilder && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenKitchenBuilder();
              }}
              className="ml-auto flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-emerald-500/40 bg-emerald-500/12 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/20"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Dựng Tủ Bếp Tự Động (I · L · U)</span>
            </button>
          )}
        </div>

        {/* Grid Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {filter === 'systems' ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {[
                {
                  id: 'kitchen' as const,
                  title: 'Hệ bếp Gola hiện đại (4 khối)',
                  subtitle: 'Tủ cột lò nướng + Bếp dưới Gola + Ngăn kéo + Cánh lật khung nhôm kính',
                  specs: 'Phòng 3200×2200mm · Mặt đá 20mm · Hệ nhôm Gola',
                },
                {
                  id: 'shaker' as const,
                  title: 'Hệ bếp Tân cổ điển Shaker (4 khối)',
                  subtitle: 'Tủ kho Pantry Shaker + Chậu rửa WPB chống nước + Bếp dưới & trên Shaker',
                  specs: 'Phòng 3400×2200mm · Cánh khung Pano Shaker · Tay nắm thanh',
                },
                {
                  id: 'wardrobe' as const,
                  title: 'Hệ Walk-in Closet + Tủ giày (2 khối)',
                  subtitle: 'Tủ thay đồ 3 khoang mở (2 thanh treo + 4 kéo) + Tủ giày 5 đợt nghiêng 18°',
                  specs: 'Phòng 3400×2000mm · Vách ngăn đứng chia khoang',
                },
              ].map((sys) => (
                <div
                  key={sys.id}
                  className="flex flex-col justify-between rounded-lg border border-white/[0.08] bg-[#141822] p-4 hover:border-blue-500/45"
                >
                  <div className="space-y-2">
                    <div className="text-sm font-semibold text-slate-100">
                      {sys.title}
                    </div>
                    <p className="text-xs leading-relaxed text-slate-400">
                      {sys.subtitle}
                    </p>
                    <div className="rounded bg-[#10141E] px-2.5 py-1.5 font-mono text-[11px] text-slate-400">
                      {sys.specs}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onLoadSystemTemplate(sys.id);
                      onClose();
                    }}
                    className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Nạp toàn bộ hệ mẫu này</span>
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredPresets.map((preset) => {
                const cfg = preset.config;
                const bayCount = cfg.columns?.length ?? 1;
                const styleLabel =
                  DOOR_STYLE_META[cfg.doorStyle ?? 'flat'].label.split(' ')[0];
                const handleLabel =
                  HANDLE_STYLE_META[cfg.handleStyle ?? 'bar'].label;

                return (
                  <div
                    key={preset.id}
                    className="flex flex-col justify-between rounded-lg border border-white/[0.08] bg-[#141822] p-3.5 transition-colors hover:border-blue-500/60"
                  >
                    <div>
                      <ModuleSchematicSVG preset={preset} />
                      <div className="mt-2.5 flex items-start justify-between gap-2">
                        <h3 className="text-xs font-semibold text-slate-100">
                          {preset.label}
                        </h3>
                        <span className="shrink-0 font-mono text-[10px] font-medium text-slate-400 tabular-nums">
                          {preset.dimensionsSummary}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-slate-400">
                        {preset.shortDesc}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[10px] text-slate-400">
                        <span>{bayCount} khoang</span>
                        <span>·</span>
                        <span>{styleLabel}</span>
                        <span>·</span>
                        <span>{handleLabel}</span>
                      </div>
                    </div>

                    <div
                      className={`mt-3 grid gap-2 pt-2 border-t border-white/[0.06] ${
                        activeModuleCode ? 'grid-cols-2' : 'grid-cols-1'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onInsertModule(preset.id);
                          onClose();
                        }}
                        className="flex items-center justify-center gap-1 rounded-md bg-blue-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-700"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Chèn vào phòng</span>
                      </button>
                      {activeModuleCode && (
                        <button
                          type="button"
                          onClick={() => {
                            onReplaceActiveModule(preset.id);
                            onClose();
                          }}
                          className="flex items-center justify-center gap-1 rounded-md border border-white/[0.08] bg-[#141822] px-2.5 py-1.5 text-[11px] font-medium text-slate-500 hover:bg-[#141822]/[0.06]"
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>Đổi khối {activeModuleCode}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
