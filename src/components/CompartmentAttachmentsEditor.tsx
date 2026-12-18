import React, {useMemo, useState} from 'react';
import {
  DoorOpen,
  Grid2x2,
  Layers,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  DOOR_STYLE_META,
  DOOR_SWING_META,
  HANDLE_STYLE_META,
} from '../config/presets';
import {
  computeSubdividedSpaces,
  SubdividedSpaceCell,
} from '../engine/parametric';
import {
  CabinetConfig,
  CompartmentSpaceAttachment,
  DoorFaceStyle,
  DoorOverlayType,
  DoorSwingType,
  DrawerFrontMountStyle,
  DrawerSlideType,
  HandleStyle,
  ProjectMaterial,
} from '../types/cabinet';
import {NumericInput} from './NumericInput';

interface CompartmentAttachmentsEditorProps {
  config: CabinetConfig;
  projectMaterials: ProjectMaterial[];
  onChangeAttachments: (next: CompartmentSpaceAttachment[]) => void;
}

const DRAWER_FRONT_STYLE_OPTIONS: {
  value: DrawerFrontMountStyle;
  label: string;
  desc: string;
}[] = [
  {value: 'overlay', label: 'Mặt phủ ngoài', desc: 'Mặt thoại trùm ra ngoài khung ô'},
  {value: 'inset', label: 'Mặt lọt lòng', desc: 'Mặt thoại nằm lọt bằng mặt khung ô'},
  {
    value: 'inner_hidden',
    label: 'Thoại âm trong cánh',
    desc: 'Lùi sâu 22mm bên trong, đóng cánh tủ không cấn',
  },
];

export const CompartmentAttachmentsEditor: React.FC<
  CompartmentAttachmentsEditorProps
> = ({config, projectMaterials, onChangeAttachments}) => {
  const cells = useMemo(() => computeSubdividedSpaces(config), [config]);
  const attachments = config.spaceAttachments ?? [];

  const [selectedSpaceKey, setSelectedSpaceKey] = useState<string>(
    () => cells[0]?.spaceKey ?? '',
  );

  const activeCell: SubdividedSpaceCell | undefined = useMemo(
    () =>
      cells.find((c) => c.spaceKey === selectedSpaceKey) ?? cells[0],
    [cells, selectedSpaceKey],
  );

  const activeAttachment: CompartmentSpaceAttachment | undefined = useMemo(() => {
    if (!activeCell) return undefined;
    return attachments.find((a) => a.spaceKey === activeCell.spaceKey);
  }, [attachments, activeCell]);

  const upsertActiveCell = (patch: Partial<CompartmentSpaceAttachment>) => {
    if (!activeCell) return;
    const existing = attachments.find((a) => a.spaceKey === activeCell.spaceKey);
    const nextItem: CompartmentSpaceAttachment = existing
      ? {
          ...existing,
          // Always keep coordinates fresh with current subdivided cell geometry
          label: activeCell.label,
          xMinMm: activeCell.xMinMm,
          xMaxMm: activeCell.xMaxMm,
          yMinMm: activeCell.yMinMm,
          yMaxMm: activeCell.yMaxMm,
          ...patch,
        }
      : {
          id: `sp_${Date.now()}_${Math.floor(Math.random() * 999)}`,
          spaceKey: activeCell.spaceKey,
          label: activeCell.label,
          xMinMm: activeCell.xMinMm,
          xMaxMm: activeCell.xMaxMm,
          yMinMm: activeCell.yMinMm,
          yMaxMm: activeCell.yMaxMm,
          drawerCount: 0,
          drawerFrontStyle: 'overlay',
          drawerSlideType: config.slideType,
          drawerDepthMm: 0,
          doorMode: 'none',
          doorStyle: config.doorStyle ?? 'flat',
          doorOverlay: config.doorOverlay,
          ...patch,
        };

    const isEmpty =
      (!nextItem.drawerCount || nextItem.drawerCount <= 0) &&
      (!nextItem.doorMode || nextItem.doorMode === 'none');

    if (isEmpty) {
      onChangeAttachments(
        attachments.filter((a) => a.spaceKey !== activeCell.spaceKey),
      );
      return;
    }

    if (existing) {
      onChangeAttachments(
        attachments.map((a) =>
          a.spaceKey === activeCell.spaceKey ? nextItem : a,
        ),
      );
    } else {
      onChangeAttachments([...attachments, nextItem]);
    }
  };

  const handleSyncAllSpaces = () => {
    const cellMap = new Map(cells.map((c) => [c.spaceKey, c]));
    const synced = attachments
      .filter((a) => cellMap.has(a.spaceKey))
      .map((a) => {
        const c = cellMap.get(a.spaceKey)!;
        return {
          ...a,
          label: c.label,
          xMinMm: c.xMinMm,
          xMaxMm: c.xMaxMm,
          yMinMm: c.yMinMm,
          yMaxMm: c.yMaxMm,
        };
      });
    onChangeAttachments(synced);
  };

  const handleClearActive = () => {
    if (!activeCell) return;
    onChangeAttachments(
      attachments.filter((a) => a.spaceKey !== activeCell.spaceKey),
    );
  };

  const handleClearAll = () => {
    onChangeAttachments([]);
  };

  // Compute proportional schematic dimensions
  const totalW = Math.max(250, config.width);
  const totalH = Math.max(250, config.height);
  const schematicH = Math.min(220, Math.max(130, Math.round((totalH / totalW) * 240)));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Grid2x2 className="h-3.5 w-3.5 text-blue-400" />
          <h4 className="text-xs font-semibold text-slate-100">
            Gắn Thoại (Ngăn kéo) & Cánh theo không gian tủ chia
          </h4>
        </div>
        <div className="flex items-center gap-1">
          {attachments.length > 0 && (
            <>
              <button
                type="button"
                onClick={handleSyncAllSpaces}
                title="Đồng bộ kích thước tất cả ô gắn theo kích thước tủ hiện tại"
                className="flex items-center gap-1 rounded border border-white/[0.09] bg-[#151924] px-1.5 py-0.5 text-[10px] font-medium text-slate-300 hover:bg-white/[0.08]"
              >
                <RefreshCw className="h-2.5 w-2.5" />
                <span>Đồng bộ</span>
              </button>
              <button
                type="button"
                onClick={handleClearAll}
                className="rounded border border-red-500/30 bg-red-500/10 px-1.5 py-0.5 text-[10px] font-medium text-red-400 hover:bg-red-500/20"
              >
                Gỡ tất cả ({attachments.length})
              </button>
            </>
          )}
        </div>
      </div>

      <p className="text-[11px] leading-relaxed text-slate-400">
        Chọn trực tiếp một ô không gian đã chia (từ khoang dọc, đợt ngang hoặc tấm chức năng) trên sơ đồ dưới đây để gắn{' '}
        <strong className="text-slate-200">Thoại (ngăn kéo)</strong> hoặc{' '}
        <strong className="text-slate-200">Cánh tủ</strong> độc lập.
      </p>

      {cells.length === 0 ? (
        <div className="rounded-lg border border-dashed border-white/[0.12] bg-[#10141E] p-3 text-center text-[11px] text-slate-400">
          Không gian bên trong quá nhỏ để chia ô. Hãy tăng kích thước tủ.
        </div>
      ) : (
        <>
          {/* Interactive 2D Front-Elevation Compartment Map */}
          <div className="rounded-lg border border-white/[0.1] bg-[#0F131C] p-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[10px] text-slate-400">
              <span>Sơ đồ mặt đứng không gian chia ({cells.length} ô)</span>
              <span className="font-mono">
                {config.width} × {config.height} mm
              </span>
            </div>
            <div
              className="relative w-full overflow-hidden rounded border border-white/[0.12] bg-[#171C28]"
              style={{height: `${schematicH}px`}}
            >
              {cells.map((cell) => {
                const isSel = activeCell?.spaceKey === cell.spaceKey;
                const att = attachments.find((a) => a.spaceKey === cell.spaceKey);
                const hasDrawers = (att?.drawerCount ?? 0) > 0;
                const hasDoor = Boolean(att && att.doorMode !== 'none');

                const leftPct = (cell.xMinMm / totalW) * 100;
                const widthPct = (cell.widthMm / totalW) * 100;
                const bottomPct = (cell.yMinMm / totalH) * 100;
                const heightPct = (cell.heightMm / totalH) * 100;

                return (
                  <button
                    key={cell.spaceKey}
                    type="button"
                    onClick={() => setSelectedSpaceKey(cell.spaceKey)}
                    style={{
                      left: `${leftPct}%`,
                      width: `${widthPct}%`,
                      bottom: `${bottomPct}%`,
                      height: `${heightPct}%`,
                    }}
                    className={`absolute flex flex-col items-center justify-center overflow-hidden border p-1 text-center transition-all ${
                      isSel
                        ? 'z-10 border-blue-400 bg-blue-600/30 ring-1 ring-blue-400'
                        : hasDrawers || hasDoor
                          ? 'border-emerald-400/50 bg-emerald-500/15 hover:bg-emerald-500/25'
                          : 'border-white/[0.14] bg-[#1E2433]/80 hover:bg-white/[0.1]'
                    }`}
                  >
                    <span className="truncate text-[10px] font-bold text-slate-100">
                      {cell.label}
                    </span>
                    <span className="font-mono text-[9px] text-slate-300 tabular-nums">
                      {Math.round(cell.widthMm)}×{Math.round(cell.heightMm)}
                    </span>
                    {(hasDrawers || hasDoor) && (
                      <div className="mt-0.5 flex flex-wrap items-center justify-center gap-0.5">
                        {hasDrawers && (
                          <span className="rounded bg-amber-500/25 px-1 py-0.2 text-[8px] font-semibold text-amber-200">
                            {att!.drawerCount} thoại
                          </span>
                        )}
                        {hasDoor && (
                          <span className="rounded bg-blue-500/30 px-1 py-0.2 text-[8px] font-semibold text-blue-200">
                            {DOOR_SWING_META[att!.doorMode].shortLabel}
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Subdivided Cell Controls */}
          {activeCell && (
            <div className="space-y-3 rounded-lg border border-blue-500/30 bg-blue-500/[0.06] p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded bg-blue-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                      {activeCell.label}
                    </span>
                    <span className="font-mono text-[11px] text-slate-300 tabular-nums">
                      Lọt lòng: {Math.round(activeCell.widthMm)} ×{' '}
                      {Math.round(activeCell.heightMm)} mm
                    </span>
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                    X: {Math.round(activeCell.xMinMm)}→{Math.round(activeCell.xMaxMm)} · Y:{' '}
                    {Math.round(activeCell.yMinMm)}→{Math.round(activeCell.yMaxMm)} mm
                  </div>
                </div>
                {activeAttachment && (
                  <button
                    type="button"
                    onClick={handleClearActive}
                    className="flex items-center gap-1 rounded border border-red-400/35 bg-[#151924] px-2 py-1 text-[10px] font-medium text-red-400 hover:bg-red-500/20"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Gỡ ô này</span>
                  </button>
                )}
              </div>

              {/* SECTION A: Gắn Thoại (Ngăn kéo / Hộc kéo) cho ô chia */}
              <div className="space-y-2 rounded-md border border-white/[0.09] bg-[#141925] p-2.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
                    <Layers className="h-3.5 w-3.5" />
                    <span>Gắn Thoại (Ngăn kéo) vào ô này</span>
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">
                    {activeAttachment?.drawerCount ?? 0} thoại
                  </span>
                </div>

                {/* Quick Drawer Count Selector */}
                <div className="grid grid-cols-7 gap-1">
                  {[0, 1, 2, 3, 4, 5, 6].map((cnt) => {
                    const active = (activeAttachment?.drawerCount ?? 0) === cnt;
                    return (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => upsertActiveCell({drawerCount: cnt})}
                        className={`h-7 rounded border font-mono text-[11px] font-semibold transition-colors ${
                          active
                            ? cnt === 0
                              ? 'border-slate-500 bg-slate-700 text-white'
                              : 'border-amber-500 bg-amber-600 text-white'
                            : 'border-white/[0.09] bg-[#10141E] text-slate-300 hover:bg-white/[0.08]'
                        }`}
                      >
                        {cnt === 0 ? 'Tắt' : cnt}
                      </button>
                    );
                  })}
                </div>

                {(activeAttachment?.drawerCount ?? 0) > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="grid grid-cols-3 gap-1">
                      {DRAWER_FRONT_STYLE_OPTIONS.map((opt) => {
                        const sel =
                          (activeAttachment?.drawerFrontStyle ?? 'overlay') ===
                          opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            title={opt.desc}
                            onClick={() =>
                              upsertActiveCell({drawerFrontStyle: opt.value})
                            }
                            className={`rounded border px-1.5 py-1 text-[10px] font-medium transition-colors ${
                              sel
                                ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                                : 'border-white/[0.09] bg-[#10141E] text-slate-400 hover:bg-white/[0.06]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Ray trượt
                        </label>
                        <select
                          value={
                            activeAttachment?.drawerSlideType ?? config.slideType
                          }
                          onChange={(e) =>
                            upsertActiveCell({
                              drawerSlideType: e.target.value as DrawerSlideType,
                            })
                          }
                          className="h-7 w-full rounded border border-white/[0.09] bg-[#10141E] px-1.5 text-[11px] text-slate-100"
                        >
                          <option value="undermount">Ray âm giảm chấn</option>
                          <option value="side_mount">Ray bi 3 tầng</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Sâu hộp (0=auto)
                        </label>
                        <NumericInput
                          value={activeAttachment?.drawerDepthMm ?? 0}
                          min={0}
                          max={Math.max(200, config.depth - 40)}
                          step={50}
                          onChange={(v) => upsertActiveCell({drawerDepthMm: v})}
                          className="h-7 w-full rounded border border-white/[0.09] bg-[#10141E] px-1.5 font-mono text-[11px] text-slate-100 tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Tay nắm thoại
                        </label>
                        <select
                          value={
                            activeAttachment?.drawerHandleStyle ??
                            config.handleStyle ??
                            'bar'
                          }
                          onChange={(e) =>
                            upsertActiveCell({
                              drawerHandleStyle: e.target.value as HandleStyle,
                            })
                          }
                          className="h-7 w-full rounded border border-white/[0.09] bg-[#10141E] px-1.5 text-[11px] text-slate-100"
                        >
                          {(
                            Object.keys(HANDLE_STYLE_META) as HandleStyle[]
                          ).map((hs) => (
                            <option key={hs} value={hs}>
                              {HANDLE_STYLE_META[hs].label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* SECTION B: Gắn Cánh tủ & Tùy chỉnh loại cánh cho ô chia */}
              <div className="space-y-2 rounded-md border border-white/[0.09] bg-[#141925] p-2.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold text-blue-300">
                    <DoorOpen className="h-3.5 w-3.5" />
                    <span>Gắn Cánh tủ cho ô này</span>
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {DOOR_SWING_META[activeAttachment?.doorMode ?? 'none'].shortLabel}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-0.5 block text-[10px] text-slate-400">
                      Kiểu mở cánh
                    </label>
                    <select
                      value={activeAttachment?.doorMode ?? 'none'}
                      onChange={(e) =>
                        upsertActiveCell({
                          doorMode: e.target.value as DoorSwingType,
                        })
                      }
                      className="h-7 w-full rounded border border-white/[0.09] bg-[#10141E] px-1.5 text-[11px] text-slate-100"
                    >
                      {(Object.keys(DOOR_SWING_META) as DoorSwingType[]).map(
                        (dm) => (
                          <option key={dm} value={dm}>
                            {DOOR_SWING_META[dm].label}
                          </option>
                        ),
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] text-slate-400">
                      Kiểu phủ cánh
                    </label>
                    <select
                      value={activeAttachment?.doorOverlay ?? config.doorOverlay}
                      disabled={(activeAttachment?.doorMode ?? 'none') === 'none'}
                      onChange={(e) =>
                        upsertActiveCell({
                          doorOverlay: e.target.value as DoorOverlayType,
                        })
                      }
                      className="h-7 w-full rounded border border-white/[0.09] bg-[#10141E] px-1.5 text-[11px] text-slate-100 disabled:opacity-40"
                    >
                      <option value="full_overlay">Phủ ngoài</option>
                      <option value="half_overlay">Nửa cạnh</option>
                      <option value="inset">Lọt lòng</option>
                    </select>
                  </div>
                </div>

                {(activeAttachment?.doorMode ?? 'none') !== 'none' && (
                  <div className="grid grid-cols-2 gap-2 pt-0.5">
                    <div>
                      <label className="mb-0.5 block text-[10px] text-slate-400">
                        Loại mặt cánh
                      </label>
                      <select
                        value={
                          activeAttachment?.doorStyle ??
                          config.doorStyle ??
                          'flat'
                        }
                        onChange={(e) =>
                          upsertActiveCell({
                            doorStyle: e.target.value as DoorFaceStyle,
                          })
                        }
                        className="h-7 w-full rounded border border-white/[0.09] bg-[#10141E] px-1.5 text-[11px] text-slate-100"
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
                      <label className="mb-0.5 block text-[10px] text-slate-400">
                        Tay nắm cánh
                      </label>
                      <select
                        value={
                          activeAttachment?.doorHandleStyle ??
                          config.handleStyle ??
                          'bar'
                        }
                        onChange={(e) =>
                          upsertActiveCell({
                            doorHandleStyle: e.target.value as HandleStyle,
                          })
                        }
                        className="h-7 w-full rounded border border-white/[0.09] bg-[#10141E] px-1.5 text-[11px] text-slate-100"
                      >
                        {(
                          Object.keys(HANDLE_STYLE_META) as HandleStyle[]
                        ).map((hs) => (
                          <option key={hs} value={hs}>
                            {HANDLE_STYLE_META[hs].label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {/* Optional Front Material Override for this cell */}
                {((activeAttachment?.drawerCount ?? 0) > 0 ||
                  (activeAttachment?.doorMode ?? 'none') !== 'none') && (
                  <div>
                    <label className="mb-0.5 block text-[10px] text-slate-400">
                      Vật liệu mặt cánh / mặt thoại ô này
                    </label>
                    <select
                      value={activeAttachment?.frontMaterialId ?? ''}
                      onChange={(e) =>
                        upsertActiveCell({
                          frontMaterialId: e.target.value || undefined,
                        })
                      }
                      className="h-7 w-full rounded border border-white/[0.09] bg-[#10141E] px-1.5 text-[11px] text-slate-100"
                    >
                      <option value="">Đồng bộ màu mặt cánh tủ</option>
                      {projectMaterials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.shortLabel} ({m.code} · {m.thickness}mm)
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
