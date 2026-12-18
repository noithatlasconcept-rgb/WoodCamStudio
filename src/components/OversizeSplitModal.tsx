import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Columns2,
  Layers,
  Lock,
  RotateCcw,
  Sparkles,
  SplitSquareHorizontal,
  Unlock,
  X,
} from 'lucide-react';
import {
  computeEqualSplit,
  computeRecommendedRowHeights,
  MAX_SPLIT_COLS,
  MAX_SPLIT_ROWS,
  OversizeAnalysis,
  previewSplitModulesValidation,
  SplitModuleCellSpec,
  SplitModuleOptions,
  STANDARD_SHEET_LENGTH_MM,
  STANDARD_SHEET_WIDTH_MM,
} from '../engine/sheetSplit';
import {
  CabinetModule,
  ProjectMaterial,
  RoomConfig,
} from '../types/cabinet';
import {NumericInput} from './NumericInput';

interface OversizeSplitModalProps {
  isOpen: boolean;
  sourceModule: CabinetModule | null;
  room: RoomConfig;
  projectMaterials: ProjectMaterial[];
  sheetLength?: number;
  sheetWidth?: number;
  analysis: OversizeAnalysis | null;
  onConfirmSplit: (options: SplitModuleOptions) => void;
  onKeepSingle: () => void;
}

interface CellOverrideDraft {
  width: number;
  height: number;
  depth: number;
  label: string;
}

export const OversizeSplitModal: React.FC<OversizeSplitModalProps> = ({
  isOpen,
  sourceModule,
  room,
  projectMaterials,
  sheetLength = STANDARD_SHEET_LENGTH_MM,
  sheetWidth = STANDARD_SHEET_WIDTH_MM,
  analysis,
  onConfirmSplit,
  onKeepSingle,
}) => {
  const width = sourceModule?.config.width ?? 0;
  const height = sourceModule?.config.height ?? 0;
  const depth = sourceModule?.config.depth ?? 0;
  const moduleCode = sourceModule?.code ?? '';
  const moduleLabel = sourceModule?.label ?? '';

  const [splitCols, setSplitCols] = useState(1);
  const [splitRows, setSplitRows] = useState(1);
  const [colWidths, setColWidths] = useState<number[]>([800]);
  const [rowHeights, setRowHeights] = useState<number[]>([2100]);
  const [defaultDepth, setDefaultDepth] = useState(600);
  const [lockTotalW, setLockTotalW] = useState(true);
  const [lockTotalH, setLockTotalH] = useState(true);
  const [customCellMap, setCustomCellMap] = useState<
    Record<string, CellOverrideDraft>
  >({});
  const [selectedCellKey, setSelectedCellKey] = useState<string | null>(null);

  const defaultLabelForCell = (
    baseLabel: string,
    c: number,
    r: number,
    cols: number,
    rows: number,
  ) => {
    const tierName =
      rows === 2 ? (r === 0 ? 'Dưới' : 'Trên') : `Tầng ${r + 1}`;
    const parts: string[] = [];
    if (cols > 1) parts.push(`P${c + 1}`);
    if (rows > 1) parts.push(tierName);
    return parts.length > 0 ? `${baseLabel} (${parts.join(' · ')})` : baseLabel;
  };

  // Sync defaults when modal opens for a module
  useEffect(() => {
    if (!analysis || !isOpen || !sourceModule) return;
    const initCols = analysis.isOversize
      ? analysis.recommendedSplitCols
      : Math.min(MAX_SPLIT_COLS, Math.max(2, analysis.recommendedSplitCols));
    const initRows = analysis.recommendedSplitRows;
    const initColW =
      initCols === analysis.recommendedSplitCols &&
      analysis.recommendedColWidthsMm.length === initCols
        ? [...analysis.recommendedColWidthsMm]
        : computeEqualSplit(sourceModule.config.width, initCols, 150);
    const initRowH =
      initRows === analysis.recommendedSplitRows &&
      analysis.recommendedRowHeightsMm.length === initRows
        ? [...analysis.recommendedRowHeightsMm]
        : computeRecommendedRowHeights(
            sourceModule.config.height,
            initRows,
            sheetLength,
          );

    setSplitCols(initCols);
    setSplitRows(initRows);
    setColWidths(initColW);
    setRowHeights(initRowH);
    setDefaultDepth(Math.min(sheetWidth, sourceModule.config.depth));
    setLockTotalW(true);
    setLockTotalH(true);
    setCustomCellMap({});
    setSelectedCellKey(null);
  }, [analysis, isOpen, sourceModule, sheetLength, sheetWidth]);

  const handleChangeCols = (nextCols: number) => {
    const clamped = Math.max(1, Math.min(MAX_SPLIT_COLS, nextCols));
    setSplitCols(clamped);
    setColWidths(computeEqualSplit(width, clamped, 150));
    setCustomCellMap({});
  };

  const handleChangeRows = (nextRows: number) => {
    const clamped = Math.max(1, Math.min(MAX_SPLIT_ROWS, nextRows));
    setSplitRows(clamped);
    setRowHeights(computeRecommendedRowHeights(height, clamped, sheetLength));
    setCustomCellMap({});
  };

  const handleChangeColWidth = (colIdx: number, nextW: number) => {
    const clampedW = Math.max(150, Math.min(12000, Math.round(nextW)));
    setColWidths((prev) => {
      const next = [...prev];
      next[colIdx] = clampedW;
      if (lockTotalW && next.length > 1) {
        const adjustIdx = colIdx === next.length - 1 ? next.length - 2 : next.length - 1;
        const otherSum = next.reduce(
          (acc, v, i) => (i === adjustIdx ? acc : acc + v),
          0,
        );
        next[adjustIdx] = Math.max(150, width - otherSum);
      }
      return next;
    });
    // Sync per-cell width in that column unless overridden separately
    setCustomCellMap((prev) => {
      const next = {...prev};
      for (let r = 0; r < splitRows; r++) {
        const k = `${colIdx}_${r}`;
        if (next[k]) {
          next[k] = {...next[k], width: clampedW};
        }
      }
      return next;
    });
  };

  const handleChangeRowHeight = (rowIdx: number, nextH: number) => {
    const clampedH = Math.max(200, Math.min(6000, Math.round(nextH)));
    setRowHeights((prev) => {
      const next = [...prev];
      next[rowIdx] = clampedH;
      if (lockTotalH && next.length > 1) {
        const adjustIdx = rowIdx === next.length - 1 ? next.length - 2 : next.length - 1;
        const otherSum = next.reduce(
          (acc, v, i) => (i === adjustIdx ? acc : acc + v),
          0,
        );
        next[adjustIdx] = Math.max(200, height - otherSum);
      }
      return next;
    });
    setCustomCellMap((prev) => {
      const next = {...prev};
      for (let c = 0; c < splitCols; c++) {
        const k = `${c}_${rowIdx}`;
        if (next[k]) {
          next[k] = {...next[k], height: clampedH};
        }
      }
      return next;
    });
  };

  const handleChangeDefaultDepth = (nextD: number) => {
    const clampedD = Math.max(150, Math.min(2440, Math.round(nextD)));
    setDefaultDepth(clampedD);
    setCustomCellMap((prev) => {
      const next = {...prev};
      for (const k of Object.keys(next)) {
        next[k] = {...next[k], depth: clampedD};
      }
      return next;
    });
  };

  const handleUpdateCellField = (
    c: number,
    r: number,
    patch: Partial<CellOverrideDraft>,
  ) => {
    const key = `${c}_${r}`;
    // If width is edited on a cell and lockTotalW is ON, also update the column width cleanly so columns stay flush
    if (patch.width !== undefined && splitRows > 1 && lockTotalW) {
      handleChangeColWidth(c, patch.width);
      return;
    }
    if (patch.height !== undefined && splitCols > 1 && lockTotalH) {
      handleChangeRowHeight(r, patch.height);
      return;
    }
    setCustomCellMap((prev) => {
      const cur: CellOverrideDraft = prev[key] ?? {
        width: colWidths[c] ?? 600,
        height: rowHeights[r] ?? height,
        depth: defaultDepth,
        label: defaultLabelForCell(moduleLabel, c, r, splitCols, splitRows),
      };
      return {
        ...prev,
        [key]: {...cur, ...patch},
      };
    });
    // Keep column/row header arrays synchronized when there's only 1 row or 1 col
    if (patch.width !== undefined && splitRows === 1) {
      handleChangeColWidth(c, patch.width);
    }
    if (patch.height !== undefined && splitCols === 1) {
      handleChangeRowHeight(r, patch.height);
    }
  };

  const handleApplyRecommended = () => {
    if (!analysis) return;
    const recCols = Math.max(1, analysis.recommendedSplitCols);
    const recRows = Math.max(1, analysis.recommendedSplitRows);
    setSplitCols(recCols);
    setSplitRows(recRows);
    setColWidths([...analysis.recommendedColWidthsMm]);
    setRowHeights([...analysis.recommendedRowHeightsMm]);
    setDefaultDepth(analysis.recommendedDepthMm);
    setCustomCellMap({});
  };

  const handleEqualize = () => {
    setColWidths(computeEqualSplit(width, splitCols, 150));
    setRowHeights(computeEqualSplit(height, splitRows, 200));
    setCustomCellMap({});
  };

  const splitOptions: SplitModuleOptions = useMemo(() => {
    const cellSpecs: SplitModuleCellSpec[] = [];
    for (let c = 0; c < splitCols; c++) {
      for (let r = 0; r < splitRows; r++) {
        const key = `${c}_${r}`;
        const ov = customCellMap[key];
        cellSpecs.push({
          col: c,
          row: r,
          width: ov?.width ?? colWidths[c] ?? Math.round(width / splitCols),
          height: ov?.height ?? rowHeights[r] ?? Math.round(height / splitRows),
          depth: ov?.depth ?? defaultDepth,
          label:
            ov?.label ??
            defaultLabelForCell(moduleLabel, c, r, splitCols, splitRows),
        });
      }
    }
    return {
      splitCols,
      splitRows,
      colWidthsMm: colWidths,
      rowHeightsMm: rowHeights,
      depthMm: defaultDepth,
      baseHeightMm: rowHeights[0],
      cellSpecs,
    };
  }, [
    splitCols,
    splitRows,
    colWidths,
    rowHeights,
    defaultDepth,
    customCellMap,
    width,
    height,
    moduleLabel,
  ]);

  // Run real panel sheet-fit validation on every resulting module!
  const previewModules = useMemo(() => {
    if (!isOpen || !sourceModule) return [];
    return previewSplitModulesValidation(
      sourceModule,
      splitOptions,
      room,
      projectMaterials,
      sheetLength,
      sheetWidth,
    );
  }, [
    isOpen,
    sourceModule,
    splitOptions,
    room,
    projectMaterials,
    sheetLength,
    sheetWidth,
  ]);

  if (!isOpen || !analysis || !sourceModule) return null;

  const totalParts = Math.max(1, splitCols) * Math.max(1, splitRows);
  const sumW = colWidths.reduce((s, v) => s + v, 0);
  const sumH = rowHeights.reduce((s, v) => s + v, 0);
  const oversizeCount = previewModules.filter((pm) => pm.isOversize).length;
  const allFitSheet = previewModules.length > 0 && oversizeCount === 0;
  const hasAnyDimensionChange =
    totalParts > 1 ||
    sumW !== width ||
    sumH !== height ||
    defaultDepth !== depth ||
    Object.keys(customCellMap).length > 0;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-3 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-white/[0.12] bg-[#151924] shadow-2xl">
        {/* Header */}
        <div
          className={`flex shrink-0 items-start justify-between gap-3 border-b border-white/[0.09] px-5 py-3.5 ${
            analysis.isOversize ? 'bg-amber-500/10' : 'bg-blue-500/10'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <div
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                analysis.isOversize
                  ? 'bg-amber-500/20 text-amber-400'
                  : 'bg-blue-500/20 text-blue-400'
              }`}
            >
              {analysis.isOversize ? (
                <AlertTriangle className="h-4 w-4" />
              ) : (
                <SplitSquareHorizontal className="h-4 w-4" />
              )}
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-100">
                {analysis.isOversize
                  ? `Tách không gian tủ vượt khổ ván chuẩn ${sheetWidth} × ${sheetLength} mm`
                  : `Tách không gian & quy định kích thước từng module`}
              </h3>
              <p className="mt-0.5 text-xs text-slate-300">
                Khối gốc{' '}
                <strong className="font-mono text-amber-300">{moduleCode}</strong>{' '}
                · {moduleLabel} (
                <span className="font-mono">
                  {width} × {height} × {depth} mm
                </span>
                )
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onKeepSingle}
            className="rounded-md p-1 text-slate-400 hover:bg-white/[0.08] hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Oversize reason summary (only when source module actually exceeds sheet) */}
          {analysis.isOversize && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
              <div className="font-semibold text-red-300">
                Phát hiện vượt khổ ván tiêu chuẩn ({sheetWidth}×{sheetLength}mm):
              </div>
              <div className="mt-0.5">{analysis.summaryReason}</div>
              {analysis.oversizePanels.length > 0 && (
                <div className="mt-2 grid max-h-20 grid-cols-1 gap-1 overflow-y-auto border-t border-red-400/20 pt-2 sm:grid-cols-2">
                  {analysis.oversizePanels.slice(0, 6).map((p) => (
                    <div
                      key={`${p.code}_${p.name}`}
                      className="flex items-center justify-between gap-2 text-[11px]"
                    >
                      <span className="truncate text-slate-200">• {p.name}</span>
                      <span className="shrink-0 font-mono text-red-300 tabular-nums">
                        {p.cutLength}×{p.cutWidth} mm
                      </span>
                    </div>
                  ))}
                  {analysis.oversizePanels.length > 6 && (
                    <div className="text-[10px] text-red-300/80">
                      + {analysis.oversizePanels.length - 6} tấm vượt khổ khác
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Section 1: Grid Split Counts + Quick Actions */}
          <div className="space-y-3 rounded-lg border border-white/[0.09] bg-[#10141E] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                <SplitSquareHorizontal className="h-4 w-4 text-blue-400" />
                <span>Cấu trúc chia không gian (Cột ngang × Tầng dọc)</span>
              </div>
              <div className="flex items-center gap-1.5">
                {analysis.isOversize && (
                  <button
                    type="button"
                    onClick={handleApplyRecommended}
                    className="flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>Gợi ý chuẩn {sheetWidth}×{sheetLength}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleEqualize}
                  className="flex items-center gap-1 rounded border border-white/[0.1] bg-[#151924] px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-white/[0.08]"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Chia đều</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {/* Split along Width */}
              <div className="md:col-span-2">
                <label className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-300">
                  <span className="flex items-center gap-1">
                    <Columns2 className="h-3 w-3 text-blue-400" />
                    Số khối ngang (Cột)
                  </span>
                  <button
                    type="button"
                    onClick={() => setLockTotalW((v) => !v)}
                    className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      lockTotalW
                        ? 'bg-blue-500/20 text-blue-300'
                        : 'bg-white/[0.06] text-slate-400'
                    }`}
                    title="Khóa tổng chiều rộng bằng tủ gốc khi sửa 1 cột"
                  >
                    {lockTotalW ? (
                      <Lock className="h-2.5 w-2.5" />
                    ) : (
                      <Unlock className="h-2.5 w-2.5" />
                    )}
                    <span>
                      Tổng W: {sumW}mm {sumW !== width ? `(gốc ${width})` : ''}
                    </span>
                  </button>
                </label>
                <div className="grid grid-cols-4 gap-1 sm:grid-cols-8">
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => handleChangeCols(n)}
                      className={`h-8 rounded border font-mono text-xs font-semibold transition-colors ${
                        splitCols === n
                          ? 'border-blue-500 bg-blue-600 text-white'
                          : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.08]'
                      }`}
                    >
                      {n === 1 ? '1' : `${n}c`}
                    </button>
                  ))}
                </div>
              </div>

              {/* Split along Height */}
              <div>
                <label className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-300">
                  <span className="flex items-center gap-1">
                    <Layers className="h-3 w-3 text-emerald-400" />
                    Số tầng dọc
                  </span>
                  <button
                    type="button"
                    onClick={() => setLockTotalH((v) => !v)}
                    className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      lockTotalH
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-white/[0.06] text-slate-400'
                    }`}
                    title="Khóa tổng chiều cao bằng tủ gốc khi sửa 1 tầng"
                  >
                    {lockTotalH ? (
                      <Lock className="h-2.5 w-2.5" />
                    ) : (
                      <Unlock className="h-2.5 w-2.5" />
                    )}
                    <span>{sumH}mm</span>
                  </button>
                </label>
                <div className="grid grid-cols-3 gap-1">
                  {[1, 2, 3].map((r) => (
                    <button
                      key={r}
                      type="button"
                      disabled={r === 2 ? height < 500 : r === 3 ? height < 800 : false}
                      onClick={() => handleChangeRows(r)}
                      className={`h-8 rounded border font-mono text-xs font-semibold transition-colors disabled:opacity-40 ${
                        splitRows === r
                          ? 'border-emerald-500 bg-emerald-600 text-white'
                          : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.08]'
                      }`}
                    >
                      {r} tầng
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Quick Column Widths + Row Heights + Default Depth bar */}
            <div className="grid grid-cols-1 gap-2.5 border-t border-white/[0.07] pt-3 md:grid-cols-3">
              {/* Column widths */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Rộng từng cột (W · mm)
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {colWidths.map((cw, ci) => (
                    <label
                      key={`colw_${ci}`}
                      className="flex items-center justify-between gap-1.5 rounded border border-white/[0.08] bg-[#151924] px-2 py-1"
                    >
                      <span className="text-[11px] font-medium text-blue-300">
                        C{ci + 1}
                      </span>
                      <NumericInput
                        value={cw}
                        min={150}
                        max={12000}
                        step={10}
                        onChange={(v) => handleChangeColWidth(ci, v)}
                        className="h-6 w-20 rounded border border-white/[0.1] bg-[#0F131C] px-1.5 text-right font-mono text-xs text-slate-100 tabular-nums"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* Row heights */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Cao từng tầng (H · mm)
                </div>
                <div className="space-y-1.5">
                  {rowHeights.map((rh, ri) => (
                    <label
                      key={`rowh_${ri}`}
                      className="flex items-center justify-between gap-1.5 rounded border border-white/[0.08] bg-[#151924] px-2 py-1"
                    >
                      <span className="text-[11px] font-medium text-emerald-300">
                        {splitRows === 1
                          ? 'Toàn tủ'
                          : splitRows === 2
                            ? ri === 0
                              ? 'Tầng dưới'
                              : 'Tầng trên'
                            : `Tầng ${ri + 1}`}
                      </span>
                      <NumericInput
                        value={rh}
                        min={200}
                        max={6000}
                        step={10}
                        onChange={(v) => handleChangeRowHeight(ri, v)}
                        className="h-6 w-24 rounded border border-white/[0.1] bg-[#0F131C] px-1.5 text-right font-mono text-xs text-slate-100 tabular-nums"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* Default Depth */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Chiều sâu chung (D · mm)
                </div>
                <label className="flex items-center justify-between gap-1.5 rounded border border-white/[0.08] bg-[#151924] px-2 py-1.5">
                  <span className="text-[11px] text-slate-300">Sâu (D)</span>
                  <NumericInput
                    value={defaultDepth}
                    min={150}
                    max={2440}
                    step={10}
                    onChange={handleChangeDefaultDepth}
                    className="h-6 w-24 rounded border border-white/[0.1] bg-[#0F131C] px-1.5 text-right font-mono text-xs text-slate-100 tabular-nums"
                  />
                </label>
                <p className="text-[10px] leading-snug text-slate-400">
                  Có thể chỉnh chiều sâu (D) & tên riêng cho từng khối trong bảng bên dưới (VD: tủ kịch trần sâu 400mm).
                </p>
              </div>
            </div>
          </div>

          {/* Section 2: Proportional 2D Elevation Diagram */}
          <div className="rounded-lg border border-white/[0.09] bg-[#0D1119] p-3">
            <div className="mb-2 flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-200">
                Sơ đồ mặt đứng chia module ({totalParts} khối · Tổng {sumW} × {sumH} mm)
              </span>
              <span
                className={`flex items-center gap-1 font-semibold ${
                  allFitSheet ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {allFitSheet ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>100% khối đạt khổ {sheetWidth}×{sheetLength}</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>Còn {oversizeCount}/{totalParts} khối vượt khổ</span>
                  </>
                )}
              </span>
            </div>

            <div className="flex h-36 w-full flex-col-reverse gap-1 rounded-md border border-white/[0.08] bg-[#151924] p-1.5">
              {Array.from({length: splitRows}, (_, r) => {
                const rowH = rowHeights[r] ?? 500;
                const rowFlex = Math.max(0.15, rowH / Math.max(1, sumH));
                return (
                  <div
                    key={`vis_row_${r}`}
                    style={{flex: rowFlex}}
                    className="flex min-h-0 gap-1"
                  >
                    {Array.from({length: splitCols}, (_, c) => {
                      const pm = previewModules.find(
                        (item) => item.col === c && item.row === r,
                      );
                      const cellKey = `${c}_${r}`;
                      const cellW = pm?.module.config.width ?? colWidths[c] ?? 500;
                      const cellH = pm?.module.config.height ?? rowH;
                      const cellD = pm?.module.config.depth ?? defaultDepth;
                      const colFlex = Math.max(0.15, cellW / Math.max(1, sumW));
                      const isSel = selectedCellKey === cellKey;
                      const isBad = Boolean(pm?.isOversize);

                      return (
                        <button
                          key={cellKey}
                          type="button"
                          onClick={() => setSelectedCellKey(cellKey)}
                          style={{flex: colFlex}}
                          className={`flex min-w-0 flex-col items-center justify-center rounded border px-1 text-center transition-all ${
                            isBad
                              ? 'border-red-500/60 bg-red-500/15 text-red-200 hover:bg-red-500/25'
                              : 'border-emerald-500/45 bg-emerald-500/12 text-emerald-100 hover:bg-emerald-500/20'
                          } ${isSel ? 'ring-2 ring-blue-400' : ''}`}
                        >
                          <span className="truncate font-mono text-[11px] font-bold">
                            {pm?.module.code ?? `C${c + 1}T${r + 1}`}
                          </span>
                          <span className="truncate font-mono text-[10px] opacity-90 tabular-nums">
                            {cellW}×{cellH}×{cellD}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section 3: Per-Module Dimension Table ("Quy định kích thước cho từng module") */}
          <div className="overflow-hidden rounded-lg border border-white/[0.09] bg-[#10141E]">
            <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#151924] px-3 py-2">
              <span className="text-xs font-semibold text-slate-100">
                Quy định kích thước chi tiết cho từng module ({previewModules.length} khối)
              </span>
              <span className="text-[10px] text-slate-400">
                Kiểm tra thực tế theo từng tấm ván cắt CNC
              </span>
            </div>

            <div className="max-h-56 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-white/[0.08] bg-[#131823] text-[10px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-2.5 py-2">Mã / Vị trí</th>
                    <th className="px-2 py-2">Tên module</th>
                    <th className="px-2 py-2 text-right">Rộng W</th>
                    <th className="px-2 py-2 text-right">Cao H</th>
                    <th className="px-2 py-2 text-right">Sâu D</th>
                    <th className="px-2.5 py-2 text-right">Khổ ván</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {previewModules.map((pm) => {
                    const key = `${pm.col}_${pm.row}`;
                    const ov = customCellMap[key];
                    const curW = ov?.width ?? pm.module.config.width;
                    const curH = ov?.height ?? pm.module.config.height;
                    const curD = ov?.depth ?? pm.module.config.depth;
                    const curLabel = ov?.label ?? pm.module.label;
                    const isSel = selectedCellKey === key;

                    return (
                      <tr
                        key={key}
                        onClick={() => setSelectedCellKey(key)}
                        className={`transition-colors ${
                          isSel
                            ? 'bg-blue-500/12'
                            : 'hover:bg-white/[0.03]'
                        }`}
                      >
                        <td className="whitespace-nowrap px-2.5 py-1.5">
                          <div className="font-mono text-[11px] font-bold text-slate-100">
                            {pm.module.code}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Cột {pm.col + 1} · Tầng {pm.row + 1}
                          </div>
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            value={curLabel}
                            onChange={(e) =>
                              handleUpdateCellField(pm.col, pm.row, {
                                label: e.target.value,
                              })
                            }
                            className="h-7 w-full min-w-[130px] rounded border border-white/[0.1] bg-[#0F131C] px-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                          />
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <NumericInput
                            value={curW}
                            min={150}
                            max={12000}
                            step={10}
                            onChange={(v) =>
                              handleUpdateCellField(pm.col, pm.row, {width: v})
                            }
                            className="h-7 w-20 rounded border border-white/[0.1] bg-[#0F131C] px-1.5 text-right font-mono text-xs text-slate-100 tabular-nums"
                          />
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <NumericInput
                            value={curH}
                            min={200}
                            max={6000}
                            step={10}
                            onChange={(v) =>
                              handleUpdateCellField(pm.col, pm.row, {height: v})
                            }
                            className="h-7 w-20 rounded border border-white/[0.1] bg-[#0F131C] px-1.5 text-right font-mono text-xs text-slate-100 tabular-nums"
                          />
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <NumericInput
                            value={curD}
                            min={150}
                            max={2440}
                            step={10}
                            onChange={(v) =>
                              handleUpdateCellField(pm.col, pm.row, {depth: v})
                            }
                            className="h-7 w-20 rounded border border-white/[0.1] bg-[#0F131C] px-1.5 text-right font-mono text-xs text-slate-100 tabular-nums"
                          />
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-1.5 text-right">
                          {pm.isOversize ? (
                            <span
                              title={pm.summaryReason}
                              className="inline-flex items-center gap-1 rounded bg-red-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-red-300"
                            >
                              <AlertTriangle className="h-3 w-3" />
                              Vượt ({pm.oversizePanels.length})
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                              <CheckCircle2 className="h-3 w-3" />
                              Đạt khổ
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-white/[0.09] bg-[#121620] px-5 py-3">
          <div className="text-[11px] text-slate-400">
            {totalParts > 1
              ? `Các module sẽ tự động ghép khít theo đúng góc xoay (${sourceModule.rotationY}°) và cao độ Y.`
              : 'Tăng số cột hoặc số tầng để tách thành nhiều module riêng biệt.'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onKeepSingle}
              className="rounded-md border border-white/[0.1] bg-[#151924] px-3.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/[0.08]"
            >
              {analysis.isOversize ? 'Giữ nguyên (Không tách)' : 'Hủy'}
            </button>
            <button
              type="button"
              disabled={!hasAnyDimensionChange}
              onClick={() => onConfirmSplit(splitOptions)}
              className="flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
            >
              <SplitSquareHorizontal className="h-3.5 w-3.5" />
              <span>
                {totalParts > 1
                  ? `Tách thành ${totalParts} module`
                  : 'Áp dụng kích thước mới'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
