import React, {useMemo, useState} from 'react';
import {
  Combine,
  DoorOpen,
  Grid2x2,
  Layers,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  SplitSquareHorizontal,
  Trash2,
} from 'lucide-react';
import {
  DOOR_STYLE_META,
  DOOR_SWING_META,
  DRAWER_BOTTOM_PRESET_META,
  HANDLE_POSITION_META,
  HANDLE_STYLE_META,
  mergeDrawerBoxConfig,
} from '../config/presets';
import {
  computeSubdividedSpaces,
  mapDoorOverlayToDrawerMount,
  SubdividedSpaceCell,
} from '../engine/parametric';
import {
  Bevel45EdgeMode,
  CabinetConfig,
  CompartmentSpaceAttachment,
  DoorFaceStyle,
  DoorOverlayType,
  DoorSwingType,
  DrawerFrontMountStyle,
  DrawerSlideType,
  DrawerSplitMode,
  HandlePosition,
  HandleStyle,
  ProjectMaterial,
} from '../types/cabinet';
import {DrawerConfigModal} from './DrawerConfigModal';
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
  {
    value: 'overlay',
    label: 'Phủ ngoài',
    desc: 'Đồng nhất cánh phủ ngoài: trùm hết ván hồi/nóc/đáy ngoài',
  },
  {
    value: 'half_overlay',
    label: 'Nửa cạnh',
    desc: 'Đồng nhất cánh nửa cạnh: trùm nửa độ dày ván khung ô',
  },
  {
    value: 'inset',
    label: 'Lọt lòng',
    desc: 'Đồng nhất cánh lọt lòng: nằm lọt phẳng bên trong khung ô',
  },
  {
    value: 'inner_hidden',
    label: 'Âm trong cánh',
    desc: 'Lùi sâu 22mm bên trong, đóng cánh tủ không cấn',
  },
];

const BEVEL_EDGE_OPTIONS: {value: Bevel45EdgeMode; label: string}[] = [
  {value: 'auto', label: 'Tự động theo loại tủ'},
  {value: 'top', label: 'Cạnh trên (tủ dưới / thoại)'},
  {value: 'bottom', label: 'Cạnh dưới (tủ treo / cánh lật)'},
  {value: 'vertical_open', label: 'Cạnh đứng mở cánh (tủ cao)'},
  {value: 'both_horizontal', label: 'Cả 2 cạnh trên & dưới'},
];

export const CompartmentAttachmentsEditor: React.FC<
  CompartmentAttachmentsEditorProps
> = ({config, projectMaterials, onChangeAttachments}) => {
  const cells = useMemo(() => computeSubdividedSpaces(config), [config]);
  const attachments = config.spaceAttachments ?? [];

  const mergedGroups = useMemo(
    () =>
      attachments.filter(
        (a) => a.isMergedGroup || (a.mergedSpaceKeys?.length ?? 0) > 1,
      ),
    [attachments],
  );

  const singleAttachments = useMemo(
    () =>
      attachments.filter(
        (a) => !a.isMergedGroup && (a.mergedSpaceKeys?.length ?? 0) <= 1,
      ),
    [attachments],
  );

  // Selection can target either a single cell OR a merged door group
  const [selectedSpaceKey, setSelectedSpaceKey] = useState<string>(
    () => cells[0]?.spaceKey ?? '',
  );
  const [selectedMergedId, setSelectedMergedId] = useState<string | null>(null);

  // Merge multi-select mode
  const [mergeMode, setMergeMode] = useState(false);
  const [mergeDraftKeys, setMergeDraftKeys] = useState<string[]>([]);
  const [cellDrawerModalOpen, setCellDrawerModalOpen] = useState(false);

  const activeMergedGroup: CompartmentSpaceAttachment | undefined = useMemo(
    () =>
      selectedMergedId
        ? mergedGroups.find((g) => g.id === selectedMergedId)
        : undefined,
    [mergedGroups, selectedMergedId],
  );

  const activeCell: SubdividedSpaceCell | undefined = useMemo(
    () =>
      cells.find((c) => c.spaceKey === selectedSpaceKey) ?? cells[0],
    [cells, selectedSpaceKey],
  );

  const activeSingleAttachment: CompartmentSpaceAttachment | undefined =
    useMemo(() => {
      if (!activeCell) return undefined;
      return singleAttachments.find((a) => a.spaceKey === activeCell.spaceKey);
    }, [singleAttachments, activeCell]);

  // Map each cell key to any merged group covering it
  const cellToMergedMap = useMemo(() => {
    const map = new Map<string, CompartmentSpaceAttachment>();
    mergedGroups.forEach((g) => {
      (g.mergedSpaceKeys ?? []).forEach((k) => map.set(k, g));
    });
    return map;
  }, [mergedGroups]);

  // Compute rectangular bounding preview of mergeDraftKeys
  const mergePreview = useMemo(() => {
    if (mergeDraftKeys.length === 0) return null;
    const picked = cells.filter((c) => mergeDraftKeys.includes(c.spaceKey));
    if (picked.length === 0) return null;
    const xMinMm = Math.min(...picked.map((c) => c.xMinMm));
    const xMaxMm = Math.max(...picked.map((c) => c.xMaxMm));
    const yMinMm = Math.min(...picked.map((c) => c.yMinMm));
    const yMaxMm = Math.max(...picked.map((c) => c.yMaxMm));

    // Include every cell whose center lies inside the union bounding box
    const enclosed = cells.filter((c) => {
      const cx = (c.xMinMm + c.xMaxMm) / 2;
      const cy = (c.yMinMm + c.yMaxMm) / 2;
      return cx >= xMinMm && cx <= xMaxMm && cy >= yMinMm && cy <= yMaxMm;
    });
    return {
      xMinMm,
      xMaxMm,
      yMinMm,
      yMaxMm,
      widthMm: Math.round(xMaxMm - xMinMm),
      heightMm: Math.round(yMaxMm - yMinMm),
      cells: enclosed,
      keys: enclosed.map((c) => c.spaceKey),
    };
  }, [cells, mergeDraftKeys]);

  const toggleDraftCell = (spaceKey: string) => {
    setMergeDraftKeys((prev) =>
      prev.includes(spaceKey)
        ? prev.filter((k) => k !== spaceKey)
        : [...prev, spaceKey],
    );
  };

  const handleConfirmMerge = () => {
    if (!mergePreview || mergePreview.keys.length < 2) return;
    const coveredSet = new Set(mergePreview.keys);

    // Preserve drawers on subsumed single cells, clear individual doorMode on them,
    // and remove any existing merged groups that overlap with the new merged zone
    const cleaned = attachments
      .filter((a) => {
        if (a.isMergedGroup || (a.mergedSpaceKeys?.length ?? 0) > 1) {
          const overlaps = (a.mergedSpaceKeys ?? []).some((k) =>
            coveredSet.has(k),
          );
          return !overlaps;
        }
        return true;
      })
      .map((a) => {
        if (
          !a.isMergedGroup &&
          (a.mergedSpaceKeys?.length ?? 0) <= 1 &&
          coveredSet.has(a.spaceKey)
        ) {
          return {...a, doorMode: 'none' as DoorSwingType};
        }
        return a;
      })
      .filter(
        (a) =>
          (a.drawerCount ?? 0) > 0 || (a.doorMode && a.doorMode !== 'none'),
      );

    const newId = `mg_${Date.now()}_${Math.floor(Math.random() * 999)}`;
    const defaultMode: DoorSwingType =
      mergePreview.widthMm >= 680 ? 'double' : 'left';
    const label = `Gộp ${mergePreview.keys.length} ô (${mergePreview.cells[0]?.label}→${mergePreview.cells[mergePreview.cells.length - 1]?.label})`;

    const mergedAtt: CompartmentSpaceAttachment = {
      id: newId,
      spaceKey: `merged_${newId}`,
      label,
      isMergedGroup: true,
      mergedSpaceKeys: mergePreview.keys,
      xMinMm: mergePreview.xMinMm,
      xMaxMm: mergePreview.xMaxMm,
      yMinMm: mergePreview.yMinMm,
      yMaxMm: mergePreview.yMaxMm,
      drawerCount: 0,
      doorMode: defaultMode,
      doorStyle: config.doorStyle ?? 'flat',
      doorOverlay: config.doorOverlay,
      doorHandleStyle: config.handleStyle ?? 'bar',
      bevel45GapMm: config.bevel45GapMm ?? 22,
      bevel45Edge: config.bevel45Edge ?? 'auto',
    };

    onChangeAttachments([...cleaned, mergedAtt]);
    setMergeDraftKeys([]);
    setMergeMode(false);
    setSelectedMergedId(newId);
  };

  const handleQuickMergeKeys = (keys: string[]) => {
    if (keys.length < 2) return;
    setMergeMode(true);
    setMergeDraftKeys(keys);
  };

  const handleUnmergeGroup = (groupId: string) => {
    onChangeAttachments(attachments.filter((a) => a.id !== groupId));
    if (selectedMergedId === groupId) setSelectedMergedId(null);
  };

  const patchMergedGroup = (
    groupId: string,
    patch: Partial<CompartmentSpaceAttachment>,
  ) => {
    const next = attachments
      .map((a) => (a.id === groupId ? {...a, ...patch} : a))
      .filter((a) => {
        if (a.id !== groupId) return true;
        return a.doorMode !== 'none';
      });
    onChangeAttachments(next);
    if (patch.doorMode === 'none') setSelectedMergedId(null);
  };

  const upsertActiveCell = (patch: Partial<CompartmentSpaceAttachment>) => {
    if (!activeCell) return;
    const existing = singleAttachments.find(
      (a) => a.spaceKey === activeCell.spaceKey,
    );
    const nextItem: CompartmentSpaceAttachment = existing
      ? {
          ...existing,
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
          drawerCols: 1,
          drawerSplitMode: 'separate_boxes',
          drawerFrontStyle: mapDoorOverlayToDrawerMount(config.doorOverlay),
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
        attachments.filter(
          (a) =>
            a.isMergedGroup ||
            (a.mergedSpaceKeys?.length ?? 0) > 1 ||
            a.spaceKey !== activeCell.spaceKey,
        ),
      );
      return;
    }

    if (existing) {
      onChangeAttachments(
        attachments.map((a) => (a.id === existing.id ? nextItem : a)),
      );
    } else {
      onChangeAttachments([...attachments, nextItem]);
    }
  };

  const handleSyncAllSpaces = () => {
    const cellMap = new Map(cells.map((c) => [c.spaceKey, c]));
    const synced: CompartmentSpaceAttachment[] = [];
    for (const a of attachments) {
      if (a.isMergedGroup || (a.mergedSpaceKeys?.length ?? 0) > 1) {
        const matched = (a.mergedSpaceKeys ?? [])
          .map((k) => cellMap.get(k))
          .filter((c): c is SubdividedSpaceCell => Boolean(c));
        if (matched.length >= 2) {
          synced.push({
            ...a,
            xMinMm: Math.min(...matched.map((c) => c.xMinMm)),
            xMaxMm: Math.max(...matched.map((c) => c.xMaxMm)),
            yMinMm: Math.min(...matched.map((c) => c.yMinMm)),
            yMaxMm: Math.max(...matched.map((c) => c.yMaxMm)),
          });
        }
      } else {
        const c = cellMap.get(a.spaceKey);
        if (c) {
          synced.push({
            ...a,
            label: c.label,
            xMinMm: c.xMinMm,
            xMaxMm: c.xMaxMm,
            yMinMm: c.yMinMm,
            yMaxMm: c.yMaxMm,
          });
        }
      }
    }
    onChangeAttachments(synced);
  };

  const handleClearActive = () => {
    if (!activeCell) return;
    onChangeAttachments(
      attachments.filter(
        (a) =>
          a.isMergedGroup ||
          (a.mergedSpaceKeys?.length ?? 0) > 1 ||
          a.spaceKey !== activeCell.spaceKey,
      ),
    );
  };

  const handleClearAll = () => {
    onChangeAttachments([]);
    setSelectedMergedId(null);
    setMergeDraftKeys([]);
    setMergeMode(false);
  };

  // Compute proportional schematic dimensions
  const totalW = Math.max(250, config.width);
  const totalH = Math.max(250, config.height);
  const schematicH = Math.min(
    235,
    Math.max(135, Math.round((totalH / totalW) * 245)),
  );

  // Helper to render Bevel 45° sub-controls for either single cell or merged group
  const renderBevel45SubControls = (
    currentGap: number | undefined,
    currentEdge: Bevel45EdgeMode | undefined,
    onPatch: (p: {bevel45GapMm?: number; bevel45Edge?: Bevel45EdgeMode}) => void,
  ) => {
    const gapVal = currentGap ?? config.bevel45GapMm ?? 22;
    const edgeVal = currentEdge ?? config.bevel45Edge ?? 'auto';
    return (
      <div className="space-y-1.5 rounded border border-cyan-500/30 bg-cyan-500/[0.06] p-2">
        <div className="flex items-center justify-between text-[10px]">
          <span className="font-semibold text-cyan-300">
            Khe hở móc tay vát 45°
          </span>
          <span className="font-mono text-cyan-200">{gapVal} mm</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <div>
            <label className="mb-0.5 block text-[9px] text-slate-400">
              Độ rộng khe vát (mm)
            </label>
            <div className="flex items-center gap-1">
              <NumericInput
                value={gapVal}
                min={0}
                max={45}
                step={1}
                onChange={(v) => onPatch({bevel45GapMm: v})}
                className="h-6 w-14 rounded border border-white/[0.1] bg-[#10141E] px-1.5 font-mono text-[10px] text-slate-100 tabular-nums"
              />
              {[18, 22, 25].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onPatch({bevel45GapMm: preset})}
                  className={`h-6 rounded border px-1.5 font-mono text-[9px] font-semibold ${
                    gapVal === preset
                      ? 'border-cyan-400 bg-cyan-500/25 text-cyan-200'
                      : 'border-white/[0.09] bg-[#10141E] text-slate-400 hover:bg-white/[0.08]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="mb-0.5 block text-[9px] text-slate-400">
              Cạnh vát 45°
            </label>
            <select
              value={edgeVal}
              onChange={(e) =>
                onPatch({bevel45Edge: e.target.value as Bevel45EdgeMode})
              }
              className="h-6 w-full rounded border border-white/[0.1] bg-[#10141E] px-1 text-[10px] text-slate-100"
            >
              {BEVEL_EDGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    );
  };

  const activeColCells = activeCell
    ? cells.filter((c) => c.colIdx === activeCell.colIdx)
    : [];
  const activeRowCells = activeCell
    ? cells.filter((c) => c.rowIdx === activeCell.rowIdx)
    : [];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Grid2x2 className="h-3.5 w-3.5 text-blue-400" />
          <h4 className="text-xs font-semibold text-slate-100">
            Gắn Thoại & Cánh (hỗ trợ Gộp không gian cánh)
          </h4>
        </div>
        <div className="flex items-center gap-1">
          {attachments.length > 0 && (
            <>
              <button
                type="button"
                onClick={handleSyncAllSpaces}
                title="Đồng bộ kích thước tất cả ô gắn & vùng gộp theo kích thước tủ hiện tại"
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

      {/* Mode Switcher: Single Cell vs Merge Spaces for Door */}
      {cells.length >= 2 && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-white/[0.09] bg-[#10141E] p-1.5">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setMergeMode(false);
                setMergeDraftKeys([]);
              }}
              className={`flex items-center gap-1 rounded px-2 py-1 text-[10px] font-semibold transition-colors ${
                !mergeMode
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:bg-white/[0.07]'
              }`}
            >
              <Grid2x2 className="h-3 w-3" />
              <span>Chọn từng ô</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMergeMode(true);
                setSelectedMergedId(null);
                if (activeCell && mergeDraftKeys.length === 0) {
                  setMergeDraftKeys([activeCell.spaceKey]);
                }
              }}
              className={`flex items-center gap-1 rounded px-2 py-1 text-[10px] font-semibold transition-colors ${
                mergeMode
                  ? 'bg-violet-600 text-white'
                  : 'text-violet-300 hover:bg-violet-500/15'
              }`}
            >
              <Combine className="h-3 w-3" />
              <span>Gộp ô làm cánh</span>
            </button>
          </div>

          {/* 1-click quick merge helpers */}
          <div className="flex flex-wrap items-center gap-1">
            {activeColCells.length >= 2 && (
              <button
                type="button"
                onClick={() =>
                  handleQuickMergeKeys(activeColCells.map((c) => c.spaceKey))
                }
                className="rounded border border-violet-500/30 bg-violet-500/10 px-1.5 py-0.5 text-[9px] font-medium text-violet-200 hover:bg-violet-500/20"
              >
                Gộp dọc cột ({activeColCells.length})
              </button>
            )}
            {activeRowCells.length >= 2 && (
              <button
                type="button"
                onClick={() =>
                  handleQuickMergeKeys(activeRowCells.map((c) => c.spaceKey))
                }
                className="rounded border border-violet-500/30 bg-violet-500/10 px-1.5 py-0.5 text-[9px] font-medium text-violet-200 hover:bg-violet-500/20"
              >
                Gộp ngang hàng ({activeRowCells.length})
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                handleQuickMergeKeys(cells.map((c) => c.spaceKey))
              }
              className="rounded border border-white/[0.1] bg-[#151924] px-1.5 py-0.5 text-[9px] font-medium text-slate-300 hover:bg-white/[0.08]"
            >
              Gộp tất cả ({cells.length})
            </button>
          </div>
        </div>
      )}

      {mergeMode && (
        <div className="space-y-2 rounded-lg border border-violet-500/40 bg-violet-500/[0.08] p-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[11px] text-violet-200">
              <span className="font-semibold">Chế độ Gộp không gian cánh:</span>{' '}
              nhấn chọn từ 2 ô trở lên trên sơ đồ để phủ chung 1 bộ cánh (vẫn giữ nguyên đợt, vách và thoại âm bên trong).
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-violet-300 tabular-nums">
              {mergePreview
                ? `Đã chọn vùng gộp ${mergePreview.keys.length} ô · ${mergePreview.widthMm} × ${mergePreview.heightMm} mm`
                : 'Chưa chọn ô nào'}
            </span>
            <div className="flex items-center gap-1.5">
              {mergeDraftKeys.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMergeDraftKeys([])}
                  className="rounded border border-white/[0.12] bg-[#151924] px-2 py-1 text-[10px] text-slate-300 hover:bg-white/[0.08]"
                >
                  Chọn lại
                </button>
              )}
              <button
                type="button"
                disabled={!mergePreview || mergePreview.keys.length < 2}
                onClick={handleConfirmMerge}
                className="flex items-center gap-1 rounded bg-violet-600 px-2.5 py-1 text-[10px] font-semibold text-white transition-colors hover:bg-violet-500 disabled:opacity-40"
              >
                <Combine className="h-3 w-3" />
                <span>
                  Xác nhận gộp {mergePreview?.keys.length ?? 0} ô làm cánh
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {cells.length === 0 ? (
        <div className="rounded-lg border border-dashed border-white/[0.12] bg-[#10141E] p-3 text-center text-[11px] text-slate-400">
          Không gian bên trong quá nhỏ để chia ô. Hãy tăng kích thước tủ.
        </div>
      ) : (
        <>
          {/* Interactive 2D Front-Elevation Compartment Map */}
          <div className="rounded-lg border border-white/[0.1] bg-[#0F131C] p-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[10px] text-slate-400">
              <span>
                Sơ đồ mặt đứng ({cells.length} ô chia
                {mergedGroups.length > 0
                  ? ` · ${mergedGroups.length} vùng cánh gộp`
                  : ''}
                )
              </span>
              <span className="font-mono">
                {config.width} × {config.height} mm
              </span>
            </div>
            <div
              className="relative w-full overflow-hidden rounded border border-white/[0.12] bg-[#171C28]"
              style={{height: `${schematicH}px`}}
            >
              {/* Individual Subdivided Cells */}
              {cells.map((cell) => {
                const isSelSingle =
                  !mergeMode &&
                  !selectedMergedId &&
                  activeCell?.spaceKey === cell.spaceKey;
                const isInDraft =
                  mergeMode &&
                  (mergePreview?.keys.includes(cell.spaceKey) ?? false);
                const att = singleAttachments.find(
                  (a) => a.spaceKey === cell.spaceKey,
                );
                const coveringMerge = cellToMergedMap.get(cell.spaceKey);
                const hasDrawers = (att?.drawerCount ?? 0) > 0;
                const hasDoor =
                  !coveringMerge && Boolean(att && att.doorMode !== 'none');

                const leftPct = (cell.xMinMm / totalW) * 100;
                const widthPct = (cell.widthMm / totalW) * 100;
                const bottomPct = (cell.yMinMm / totalH) * 100;
                const heightPct = (cell.heightMm / totalH) * 100;

                return (
                  <button
                    key={cell.spaceKey}
                    type="button"
                    onClick={() => {
                      if (mergeMode) {
                        toggleDraftCell(cell.spaceKey);
                      } else {
                        setSelectedMergedId(null);
                        setSelectedSpaceKey(cell.spaceKey);
                      }
                    }}
                    style={{
                      left: `${leftPct}%`,
                      width: `${widthPct}%`,
                      bottom: `${bottomPct}%`,
                      height: `${heightPct}%`,
                    }}
                    className={`absolute flex flex-col items-center justify-center overflow-hidden border p-1 text-center transition-all ${
                      isInDraft
                        ? 'z-10 border-violet-400 bg-violet-600/35 ring-1 ring-violet-400'
                        : isSelSingle
                          ? 'z-10 border-blue-400 bg-blue-600/30 ring-1 ring-blue-400'
                          : hasDrawers || hasDoor
                            ? 'border-emerald-400/50 bg-emerald-500/15 hover:bg-emerald-500/25'
                            : 'border-white/[0.14] bg-[#1E2433]/80 hover:bg-white/[0.1]'
                    }`}
                  >
                    {/* Visual 2D drawer grid preview lines (rows × cols) */}
                    {hasDrawers && (
                      <div className="pointer-events-none absolute inset-0">
                        {Array.from(
                          {length: Math.max(0, (att?.drawerCount ?? 1) - 1)},
                          (_, ri) => (
                            <div
                              key={`hr_${ri}`}
                              style={{
                                top: `${((ri + 1) / (att?.drawerCount ?? 1)) * 100}%`,
                              }}
                              className="absolute inset-x-0 border-t border-dashed border-amber-300/45"
                            />
                          ),
                        )}
                        {Array.from(
                          {length: Math.max(0, (att?.drawerCols ?? 1) - 1)},
                          (_, ci) => (
                            <div
                              key={`vc_${ci}`}
                              style={{
                                left: `${((ci + 1) / (att?.drawerCols ?? 1)) * 100}%`,
                              }}
                              className="absolute inset-y-0 border-l border-dashed border-amber-300/55"
                            />
                          ),
                        )}
                      </div>
                    )}
                    <span className="relative truncate text-[10px] font-bold text-slate-100">
                      {cell.label}
                    </span>
                    <span className="relative font-mono text-[9px] text-slate-300 tabular-nums">
                      {Math.round(cell.widthMm)}×{Math.round(cell.heightMm)}
                    </span>
                    {(hasDrawers || hasDoor) && (
                      <div className="relative mt-0.5 flex flex-wrap items-center justify-center gap-0.5">
                        {hasDrawers && (
                          <span className="rounded bg-amber-500/30 px-1 py-0.2 text-[8px] font-semibold text-amber-200">
                            {(att?.drawerCols ?? 1) > 1
                              ? `${att!.drawerCount}×${att!.drawerCols} thoại`
                              : `${att!.drawerCount} thoại`}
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

              {/* Visual Overlay Frames for Active Merged Door Regions */}
              {!mergeMode &&
                mergedGroups.map((mg) => {
                  const isSelMg = selectedMergedId === mg.id;
                  const leftPct = (mg.xMinMm / totalW) * 100;
                  const widthPct = ((mg.xMaxMm - mg.xMinMm) / totalW) * 100;
                  const bottomPct = (mg.yMinMm / totalH) * 100;
                  const heightPct = ((mg.yMaxMm - mg.yMinMm) / totalH) * 100;
                  return (
                    <div
                      key={mg.id}
                      style={{
                        left: `${leftPct}%`,
                        width: `${widthPct}%`,
                        bottom: `${bottomPct}%`,
                        height: `${heightPct}%`,
                      }}
                      className={`pointer-events-none absolute z-20 rounded-sm border-2 border-dashed transition-all ${
                        isSelMg
                          ? 'border-violet-400 bg-violet-500/20 shadow-[inset_0_0_0_1px_rgba(167,139,250,0.5)]'
                          : 'border-cyan-400/80 bg-cyan-500/10'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedMergedId(mg.id)}
                        className="pointer-events-auto absolute top-1 left-1 flex items-center gap-1 rounded bg-violet-600/95 px-1.5 py-0.5 text-[9px] font-bold text-white shadow hover:bg-violet-500"
                      >
                        <Combine className="h-2.5 w-2.5" />
                        <span>
                          Gộp {mg.mergedSpaceKeys?.length ?? 2} ô ·{' '}
                          {DOOR_SWING_META[mg.doorMode].shortLabel}
                        </span>
                      </button>
                    </div>
                  );
                })}

              {/* Live Bounding Preview Box while picking cells in Merge Mode */}
              {mergeMode && mergePreview && mergePreview.keys.length >= 2 && (
                <div
                  style={{
                    left: `${(mergePreview.xMinMm / totalW) * 100}%`,
                    width: `${(mergePreview.widthMm / totalW) * 100}%`,
                    bottom: `${(mergePreview.yMinMm / totalH) * 100}%`,
                    height: `${(mergePreview.heightMm / totalH) * 100}%`,
                  }}
                  className="pointer-events-none absolute z-30 rounded-sm border-2 border-dashed border-cyan-300 bg-cyan-400/10"
                />
              )}
            </div>

            {/* Quick selector strip for existing Merged Door Groups */}
            {mergedGroups.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-white/[0.08] pt-2">
                <span className="text-[10px] font-semibold text-violet-300">
                  Vùng cánh gộp:
                </span>
                {mergedGroups.map((mg) => {
                  const active = selectedMergedId === mg.id;
                  return (
                    <div
                      key={mg.id}
                      className={`inline-flex items-center overflow-hidden rounded border text-[10px] ${
                        active
                          ? 'border-violet-400 bg-violet-600 text-white'
                          : 'border-violet-500/35 bg-violet-500/15 text-violet-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setMergeMode(false);
                          setSelectedMergedId(mg.id);
                        }}
                        className="px-2 py-0.5 font-semibold hover:bg-white/10"
                      >
                        {mg.label} · {DOOR_SWING_META[mg.doorMode].shortLabel}
                      </button>
                      <button
                        type="button"
                        title="Tách lại (Hủy gộp vùng cánh này)"
                        onClick={() => handleUnmergeGroup(mg.id)}
                        className="border-l border-white/15 px-1.5 py-0.5 hover:bg-red-500/40"
                      >
                        <SplitSquareHorizontal className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* INSPECTOR A: Merged Door Group Inspector */}
          {activeMergedGroup && !mergeMode && (
            <div className="space-y-2.5 rounded-lg border border-violet-500/40 bg-violet-500/[0.07] p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded bg-violet-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      <Combine className="h-3 w-3" />
                      <span>Vùng gộp {activeMergedGroup.mergedSpaceKeys?.length ?? 2} ô</span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-200 tabular-nums">
                      {Math.round(activeMergedGroup.xMaxMm - activeMergedGroup.xMinMm)}{' '}
                      ×{' '}
                      {Math.round(activeMergedGroup.yMaxMm - activeMergedGroup.yMinMm)}{' '}
                      mm
                    </span>
                  </div>
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    Cánh tủ phủ chung toàn bộ các ô gộp. Nhấn vào từng ô riêng trên sơ đồ để gắn thoại âm bên trong.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleUnmergeGroup(activeMergedGroup.id)}
                  className="flex shrink-0 items-center gap-1 rounded border border-red-400/35 bg-[#151924] px-2 py-1 text-[10px] font-medium text-red-400 hover:bg-red-500/20"
                >
                  <SplitSquareHorizontal className="h-3 w-3" />
                  <span>Tách vùng gộp</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-0.5 block text-[10px] text-slate-400">
                    Kiểu mở cánh vùng gộp
                  </label>
                  <select
                    value={activeMergedGroup.doorMode}
                    onChange={(e) =>
                      patchMergedGroup(activeMergedGroup.id, {
                        doorMode: e.target.value as DoorSwingType,
                      })
                    }
                    className="h-7 w-full rounded border border-white/[0.1] bg-[#10141E] px-1.5 text-[11px] text-slate-100"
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
                    value={activeMergedGroup.doorOverlay ?? config.doorOverlay}
                    onChange={(e) =>
                      patchMergedGroup(activeMergedGroup.id, {
                        doorOverlay: e.target.value as DoorOverlayType,
                      })
                    }
                    className="h-7 w-full rounded border border-white/[0.1] bg-[#10141E] px-1.5 text-[11px] text-slate-100"
                  >
                    <option value="full_overlay">Phủ ngoài</option>
                    <option value="half_overlay">Nửa cạnh</option>
                    <option value="inset">Lọt lòng</option>
                  </select>
                </div>
                <div>
                  <label className="mb-0.5 block text-[10px] text-slate-400">
                    Loại mặt cánh
                  </label>
                  <select
                    value={
                      activeMergedGroup.doorStyle ?? config.doorStyle ?? 'flat'
                    }
                    onChange={(e) =>
                      patchMergedGroup(activeMergedGroup.id, {
                        doorStyle: e.target.value as DoorFaceStyle,
                      })
                    }
                    className="h-7 w-full rounded border border-white/[0.1] bg-[#10141E] px-1.5 text-[11px] text-slate-100"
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
                      activeMergedGroup.doorHandleStyle ??
                      config.handleStyle ??
                      'bar'
                    }
                    onChange={(e) =>
                      patchMergedGroup(activeMergedGroup.id, {
                        doorHandleStyle: e.target.value as HandleStyle,
                      })
                    }
                    className="h-7 w-full rounded border border-white/[0.1] bg-[#10141E] px-1.5 text-[11px] text-slate-100"
                  >
                    {(Object.keys(HANDLE_STYLE_META) as HandleStyle[]).map(
                      (hs) => (
                        <option key={hs} value={hs}>
                          {HANDLE_STYLE_META[hs].label}
                        </option>
                      ),
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-0.5 block text-[10px] text-slate-400">
                  Vị trí tay nắm cánh vùng gộp
                </label>
                <select
                  value={
                    activeMergedGroup.doorHandlePosition ??
                    config.handlePosition ??
                    'auto'
                  }
                  onChange={(e) =>
                    patchMergedGroup(activeMergedGroup.id, {
                      doorHandlePosition: e.target.value as HandlePosition,
                    })
                  }
                  className="h-7 w-full rounded border border-white/[0.1] bg-[#10141E] px-1.5 text-[11px] text-slate-100"
                >
                  {(
                    Object.keys(HANDLE_POSITION_META) as HandlePosition[]
                  ).map((hp) => (
                    <option key={hp} value={hp}>
                      {HANDLE_POSITION_META[hp].label}
                    </option>
                  ))}
                </select>
              </div>

              {(activeMergedGroup.doorStyle ?? config.doorStyle ?? 'flat') ===
                'bevel_45' &&
                renderBevel45SubControls(
                  activeMergedGroup.bevel45GapMm,
                  activeMergedGroup.bevel45Edge,
                  (p) => patchMergedGroup(activeMergedGroup.id, p),
                )}

              <div>
                <label className="mb-0.5 block text-[10px] text-slate-400">
                  Vật liệu cánh vùng gộp
                </label>
                <select
                  value={activeMergedGroup.frontMaterialId ?? ''}
                  onChange={(e) =>
                    patchMergedGroup(activeMergedGroup.id, {
                      frontMaterialId: e.target.value || undefined,
                    })
                  }
                  className="h-7 w-full rounded border border-white/[0.1] bg-[#10141E] px-1.5 text-[11px] text-slate-100"
                >
                  <option value="">Đồng bộ màu mặt cánh tủ</option>
                  {projectMaterials.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.shortLabel} ({m.code} · {m.thickness}mm)
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* INSPECTOR B: Active Single Subdivided Cell Controls */}
          {!activeMergedGroup && !mergeMode && activeCell && (() => {
            const coveringMerge = cellToMergedMap.get(activeCell.spaceKey);
            return (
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
                      X: {Math.round(activeCell.xMinMm)}→
                      {Math.round(activeCell.xMaxMm)} · Y:{' '}
                      {Math.round(activeCell.yMinMm)}→
                      {Math.round(activeCell.yMaxMm)} mm
                    </div>
                  </div>
                  {activeSingleAttachment && (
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

                {/* SECTION A: Gắn Thoại (Ngăn kéo / Hộc kéo) cho ô chia — hỗ trợ chia 2 phương dọc × ngang */}
                <div className="space-y-2 rounded-md border border-white/[0.09] bg-[#141925] p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
                      <Layers className="h-3.5 w-3.5" />
                      <span>Gắn Thoại (Ngăn kéo) · Chia 2 phương</span>
                    </span>
                    <span className="font-mono text-[10px] text-amber-200">
                      {(activeSingleAttachment?.drawerCount ?? 0) > 0
                        ? `${activeSingleAttachment!.drawerCount} hàng × ${activeSingleAttachment?.drawerCols ?? 1} cột = ${activeSingleAttachment!.drawerCount * (activeSingleAttachment?.drawerCols ?? 1)} mặt`
                        : '0 thoại'}
                    </span>
                  </div>

                  {/* Row Count (Vertical Subdivision) */}
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[10px] text-slate-400">
                      <span>Chia phương dọc (Số hàng / tầng thoại)</span>
                      <span className="font-mono text-slate-300">
                        {activeSingleAttachment?.drawerCount ?? 0} hàng
                      </span>
                    </div>
                    <div className="grid grid-cols-7 gap-1">
                      {[0, 1, 2, 3, 4, 5, 6].map((cnt) => {
                        const active =
                          (activeSingleAttachment?.drawerCount ?? 0) === cnt;
                        return (
                          <button
                            key={cnt}
                            type="button"
                            onClick={() =>
                              upsertActiveCell({
                                drawerCount: cnt,
                                drawerCols:
                                  cnt === 0
                                    ? 1
                                    : activeSingleAttachment?.drawerCols ?? 1,
                                drawerFrontStyle:
                                  coveringMerge && cnt > 0
                                    ? 'inner_hidden'
                                    : activeSingleAttachment?.drawerFrontStyle ??
                                      mapDoorOverlayToDrawerMount(
                                        config.doorOverlay,
                                      ),
                              })
                            }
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
                  </div>

                  {(activeSingleAttachment?.drawerCount ?? 0) > 0 && (
                    <div className="space-y-2 pt-1">
                      {/* Column Count (Horizontal Subdivision — 2nd Axis) */}
                      <div>
                        <div className="mb-1 flex items-center justify-between text-[10px] text-slate-400">
                          <span>Chia phương ngang (Số cột mặt thoại)</span>
                          <span className="font-mono text-amber-300">
                            {activeSingleAttachment?.drawerCols ?? 1} cột
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-1">
                          {[1, 2, 3, 4].map((cols) => {
                            const active =
                              (activeSingleAttachment?.drawerCols ?? 1) === cols;
                            return (
                              <button
                                key={cols}
                                type="button"
                                onClick={() =>
                                  upsertActiveCell({drawerCols: cols})
                                }
                                className={`h-7 rounded border font-mono text-[10px] font-semibold transition-colors ${
                                  active
                                    ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                                    : 'border-white/[0.09] bg-[#10141E] text-slate-300 hover:bg-white/[0.08]'
                                }`}
                              >
                                {cols} cột
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Horizontal Split Construction Mode */}
                      {(activeSingleAttachment?.drawerCols ?? 1) > 1 && (
                        <div className="grid grid-cols-2 gap-1.5 rounded border border-amber-500/25 bg-amber-500/[0.06] p-1.5">
                          {(
                            [
                              {
                                id: 'separate_boxes',
                                label: 'Hộc độc lập (có vách giữa)',
                                desc: 'Tự tạo vách đứng giữa và hộc ray riêng từng cột',
                              },
                              {
                                id: 'split_front_only',
                                label: 'Chia mặt trên 1 hộc lớn',
                                desc: '1 hộp kéo nguyên rộng, tách rời mặt thoại trước',
                              },
                            ] as {
                              id: DrawerSplitMode;
                              label: string;
                              desc: string;
                            }[]
                          ).map((opt) => {
                            const sel =
                              (activeSingleAttachment?.drawerSplitMode ??
                                'separate_boxes') === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                title={opt.desc}
                                onClick={() =>
                                  upsertActiveCell({drawerSplitMode: opt.id})
                                }
                                className={`rounded border px-2 py-1 text-left text-[10px] font-medium transition-colors ${
                                  sel
                                    ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                                    : 'border-white/[0.08] bg-[#10141E] text-slate-400 hover:bg-white/[0.06]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Unified 4-Mode Overlay Style (matches doors 1-to-1) */}
                      <div>
                        <label className="mb-1 block text-[10px] text-slate-400">
                          Kiểu trùm mặt thoại (đồng nhất kiểu trùm cánh)
                        </label>
                        <div className="grid grid-cols-4 gap-1">
                          {DRAWER_FRONT_STYLE_OPTIONS.map((opt) => {
                            const effectiveStyle =
                              activeSingleAttachment?.drawerFrontStyle ??
                              mapDoorOverlayToDrawerMount(config.doorOverlay);
                            const sel = effectiveStyle === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                title={opt.desc}
                                onClick={() =>
                                  upsertActiveCell({
                                    drawerFrontStyle: opt.value,
                                  })
                                }
                                className={`rounded border px-1 py-1 text-[10px] font-medium transition-colors ${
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
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-0.5 block text-[10px] text-slate-400">
                            Loại mặt thoại
                          </label>
                          <select
                            value={
                              activeSingleAttachment?.drawerStyle ??
                              activeSingleAttachment?.doorStyle ??
                              config.doorStyle ??
                              'flat'
                            }
                            onChange={(e) =>
                              upsertActiveCell({
                                drawerStyle: e.target.value as DoorFaceStyle,
                              })
                            }
                            className="h-7 w-full rounded border border-white/[0.09] bg-[#10141E] px-1.5 text-[11px] text-slate-100"
                          >
                            {(
                              Object.keys(DOOR_STYLE_META) as DoorFaceStyle[]
                            ).map((st) => (
                              <option key={st} value={st}>
                                {DOOR_STYLE_META[st].label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[10px] text-slate-400">
                            Tay nắm thoại
                          </label>
                          <select
                            value={
                              activeSingleAttachment?.drawerHandleStyle ??
                              config.handleStyle ??
                              'bar'
                            }
                            onChange={(e) =>
                              upsertActiveCell({
                                drawerHandleStyle: e.target
                                  .value as HandleStyle,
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

                      {(activeSingleAttachment?.drawerStyle ??
                        activeSingleAttachment?.doorStyle ??
                        config.doorStyle ??
                        'flat') === 'bevel_45' &&
                        (activeSingleAttachment?.doorMode ?? 'none') ===
                          'none' &&
                        renderBevel45SubControls(
                          activeSingleAttachment?.bevel45GapMm,
                          activeSingleAttachment?.bevel45Edge,
                          (p) => upsertActiveCell(p),
                        )}

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-0.5 block text-[10px] text-slate-400">
                            Ray trượt
                          </label>
                          <select
                            value={
                              activeSingleAttachment?.drawerSlideType ??
                              config.slideType
                            }
                            onChange={(e) =>
                              upsertActiveCell({
                                drawerSlideType: e.target
                                  .value as DrawerSlideType,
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
                            Vị trí tay nắm thoại
                          </label>
                          <select
                            value={
                              activeSingleAttachment?.drawerHandlePosition ??
                              config.handlePosition ??
                              'auto'
                            }
                            onChange={(e) =>
                              upsertActiveCell({
                                drawerHandlePosition: e.target
                                  .value as HandlePosition,
                              })
                            }
                            className="h-7 w-full rounded border border-white/[0.09] bg-[#10141E] px-1.5 text-[11px] text-slate-100"
                          >
                            {(
                              Object.keys(
                                HANDLE_POSITION_META,
                              ) as HandlePosition[]
                            ).map((hp) => (
                              <option key={hp} value={hp}>
                                {HANDLE_POSITION_META[hp].label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Internal drawer box with hinge-clearance spacers + Drawer Config Dialog */}
                      {(() => {
                        const cellDrwCfg = mergeDrawerBoxConfig(
                          config.drawerBoxConfig,
                          activeSingleAttachment?.drawerBoxConfig,
                        );
                        const hasCellSpacer =
                          cellDrwCfg.spacerEnabled ||
                          cellDrwCfg.boxKind === 'internal_hinge_spacer';
                        return (
                          <div className="space-y-1.5 rounded border border-amber-500/25 bg-amber-500/[0.05] p-2">
                            <div className="flex items-center justify-between gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  const nextEnable = !hasCellSpacer;
                                  upsertActiveCell({
                                    drawerFrontStyle: nextEnable
                                      ? 'inner_hidden'
                                      : activeSingleAttachment?.drawerFrontStyle,
                                    drawerBoxConfig: {
                                      ...cellDrwCfg,
                                      boxKind: nextEnable
                                        ? 'internal_hinge_spacer'
                                        : 'standard',
                                      spacerEnabled: nextEnable,
                                    },
                                  });
                                }}
                                className={`flex flex-1 items-center justify-center gap-1 rounded border px-2 py-1 text-[10px] font-semibold transition-colors ${
                                  hasCellSpacer
                                    ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                                    : 'border-white/[0.1] bg-[#10141E] text-slate-300 hover:bg-white/[0.07]'
                                }`}
                              >
                                <ShieldCheck className="h-3 w-3" />
                                {hasCellSpacer
                                  ? `Bạ gia giảm ${cellDrwCfg.spacerThicknessMm}mm (${cellDrwCfg.spacerSides === 'both' ? '2 bên' : cellDrwCfg.spacerSides === 'left' ? 'Trái' : 'Phải'})`
                                  : 'Hộp kéo âm + Bạ gia giảm 2 bên'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setCellDrawerModalOpen(true)}
                                className="flex items-center gap-1 rounded border border-blue-500/40 bg-blue-500/15 px-2 py-1 text-[10px] font-semibold text-blue-200 hover:bg-blue-500/25"
                              >
                                <SlidersHorizontal className="h-3 w-3" />
                                Hộp & Đáy kéo
                              </button>
                            </div>
                            <div className="text-[10px] text-slate-400">
                              Đáy:{' '}
                              <span className="text-slate-200">
                                {
                                  DRAWER_BOTTOM_PRESET_META[
                                    cellDrwCfg.bottomMountPreset
                                  ].label
                                }
                              </span>{' '}
                              · Thành:{' '}
                              <span className="font-mono text-slate-200">
                                {cellDrwCfg.sideHeightMode === 'fixed'
                                  ? `H${cellDrwCfg.sideHeightMm}`
                                  : 'Auto'}
                              </span>
                            </div>
                          </div>
                        );
                      })()}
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
                      {coveringMerge
                        ? `Đang nằm trong vùng gộp`
                        : DOOR_SWING_META[
                            activeSingleAttachment?.doorMode ?? 'none'
                          ].shortLabel}
                    </span>
                  </div>

                  {coveringMerge ? (
                    <div className="flex items-center justify-between gap-2 rounded border border-violet-500/35 bg-violet-500/10 px-2.5 py-2 text-[10px] text-violet-200">
                      <span>
                        Ô này đang dùng chung cánh của{' '}
                        <strong>{coveringMerge.label}</strong>.
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedMergedId(coveringMerge.id)}
                        className="shrink-0 rounded bg-violet-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-violet-500"
                      >
                        Chỉnh cánh vùng gộp
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-0.5 block text-[10px] text-slate-400">
                            Kiểu mở cánh
                          </label>
                          <select
                            value={activeSingleAttachment?.doorMode ?? 'none'}
                            onChange={(e) =>
                              upsertActiveCell({
                                doorMode: e.target.value as DoorSwingType,
                              })
                            }
                            className="h-7 w-full rounded border border-white/[0.09] bg-[#10141E] px-1.5 text-[11px] text-slate-100"
                          >
                            {(
                              Object.keys(DOOR_SWING_META) as DoorSwingType[]
                            ).map((dm) => (
                              <option key={dm} value={dm}>
                                {DOOR_SWING_META[dm].label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[10px] text-slate-400">
                            Kiểu phủ cánh
                          </label>
                          <select
                            value={
                              activeSingleAttachment?.doorOverlay ??
                              config.doorOverlay
                            }
                            disabled={
                              (activeSingleAttachment?.doorMode ?? 'none') ===
                              'none'
                            }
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

                      {(activeSingleAttachment?.doorMode ?? 'none') !==
                        'none' && (
                        <>
                          <div className="grid grid-cols-2 gap-2 pt-0.5">
                            <div>
                              <label className="mb-0.5 block text-[10px] text-slate-400">
                                Loại mặt cánh
                              </label>
                              <select
                                value={
                                  activeSingleAttachment?.doorStyle ??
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
                                {(
                                  Object.keys(
                                    DOOR_STYLE_META,
                                  ) as DoorFaceStyle[]
                                ).map((st) => (
                                  <option key={st} value={st}>
                                    {DOOR_STYLE_META[st].label}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="mb-0.5 block text-[10px] text-slate-400">
                                Tay nắm cánh
                              </label>
                              <select
                                value={
                                  activeSingleAttachment?.doorHandleStyle ??
                                  config.handleStyle ??
                                  'bar'
                                }
                                onChange={(e) =>
                                  upsertActiveCell({
                                    doorHandleStyle: e.target
                                      .value as HandleStyle,
                                  })
                                }
                                className="h-7 w-full rounded border border-white/[0.09] bg-[#10141E] px-1.5 text-[11px] text-slate-100"
                              >
                                {(
                                  Object.keys(
                                    HANDLE_STYLE_META,
                                  ) as HandleStyle[]
                                ).map((hs) => (
                                  <option key={hs} value={hs}>
                                    {HANDLE_STYLE_META[hs].label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <div>
                            <label className="mb-0.5 block text-[10px] text-slate-400">
                              Vị trí tay nắm cánh ô này
                            </label>
                            <select
                              value={
                                activeSingleAttachment?.doorHandlePosition ??
                                config.handlePosition ??
                                'auto'
                              }
                              onChange={(e) =>
                                upsertActiveCell({
                                  doorHandlePosition: e.target
                                    .value as HandlePosition,
                                })
                              }
                              className="h-7 w-full rounded border border-white/[0.09] bg-[#10141E] px-1.5 text-[11px] text-slate-100"
                            >
                              {(
                                Object.keys(
                                  HANDLE_POSITION_META,
                                ) as HandlePosition[]
                              ).map((hp) => (
                                <option key={hp} value={hp}>
                                  {HANDLE_POSITION_META[hp].label}
                                </option>
                              ))}
                            </select>
                          </div>

                          {(activeSingleAttachment?.doorStyle ??
                            config.doorStyle ??
                            'flat') === 'bevel_45' &&
                            renderBevel45SubControls(
                              activeSingleAttachment?.bevel45GapMm,
                              activeSingleAttachment?.bevel45Edge,
                              (p) => upsertActiveCell(p),
                            )}
                        </>
                      )}
                    </>
                  )}

                  {/* Optional Front Material Override for this cell */}
                  {((activeSingleAttachment?.drawerCount ?? 0) > 0 ||
                    (!coveringMerge &&
                      (activeSingleAttachment?.doorMode ?? 'none') !==
                        'none')) && (
                    <div>
                      <label className="mb-0.5 block text-[10px] text-slate-400">
                        Vật liệu mặt cánh / mặt thoại ô này
                      </label>
                      <select
                        value={activeSingleAttachment?.frontMaterialId ?? ''}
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
            );
          })()}
        </>
      )}

      {activeCell && (
        <DrawerConfigModal
          isOpen={cellDrawerModalOpen}
          title={`Tùy chỉnh hộp ngăn kéo · ${activeCell.label}`}
          boardThickness={config.boardThickness}
          backThickness={config.backThickness}
          slideType={
            activeSingleAttachment?.drawerSlideType ?? config.slideType
          }
          value={mergeDrawerBoxConfig(
            config.drawerBoxConfig,
            activeSingleAttachment?.drawerBoxConfig,
          )}
          onChangeSlideType={(nextSlide) =>
            upsertActiveCell({drawerSlideType: nextSlide})
          }
          onApply={(nextCfg) =>
            upsertActiveCell({
              drawerBoxConfig: nextCfg,
              drawerDepthMm: nextCfg.boxDepthMm,
              drawerFrontStyle:
                nextCfg.boxKind === 'internal_hinge_spacer'
                  ? 'inner_hidden'
                  : activeSingleAttachment?.drawerFrontStyle,
            })
          }
          onClose={() => setCellDrawerModalOpen(false)}
        />
      )}
    </div>
  );
};
