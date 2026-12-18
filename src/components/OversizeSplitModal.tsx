import React, {useEffect, useState} from 'react';
import {AlertTriangle, Columns2, Layers, SplitSquareHorizontal, X} from 'lucide-react';
import {
  OversizeAnalysis,
  SplitModuleOptions,
  STANDARD_SHEET_LENGTH_MM,
  STANDARD_SHEET_WIDTH_MM,
} from '../engine/sheetSplit';
import {NumericInput} from './NumericInput';

interface OversizeSplitModalProps {
  isOpen: boolean;
  moduleCode: string;
  moduleLabel: string;
  width: number;
  height: number;
  depth: number;
  analysis: OversizeAnalysis | null;
  onConfirmSplit: (options: SplitModuleOptions) => void;
  onKeepSingle: () => void;
}

export const OversizeSplitModal: React.FC<OversizeSplitModalProps> = ({
  isOpen,
  moduleCode,
  moduleLabel,
  width,
  height,
  depth,
  analysis,
  onConfirmSplit,
  onKeepSingle,
}) => {
  const [splitCols, setSplitCols] = useState(1);
  const [splitRows, setSplitRows] = useState(1);
  const [baseHeightMm, setBaseHeightMm] = useState(2100);

  useEffect(() => {
    if (!analysis || !isOpen) return;
    setSplitCols(analysis.recommendedSplitCols);
    setSplitRows(analysis.recommendedSplitRows);
    setBaseHeightMm(analysis.recommendedBaseHeightMm);
  }, [analysis, isOpen]);

  if (!isOpen || !analysis) return null;

  const colW = Math.round(width / Math.max(1, splitCols));
  const clampedBaseH = Math.max(400, Math.min(height - 250, baseHeightMm));
  const upperH = splitRows === 2 ? Math.max(250, height - clampedBaseH) : 0;
  const totalParts = Math.max(1, splitCols) * Math.max(1, splitRows);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-4">
      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-amber-500/40 bg-[#151924] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.09] bg-amber-500/10 px-5 py-3.5">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/20 text-amber-400">
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-100">
                Kích thước vượt khổ ván chuẩn {STANDARD_SHEET_WIDTH_MM} ×{' '}
                {STANDARD_SHEET_LENGTH_MM} mm
              </h3>
              <p className="mt-0.5 text-xs text-slate-300">
                Khối <strong className="font-mono text-amber-300">{moduleCode}</strong> ·{' '}
                {moduleLabel} ({width} × {height} × {depth} mm)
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

        {/* Body */}
        <div className="space-y-4 p-5">
          {/* Oversize reason summary */}
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
            <div className="font-semibold text-red-300">
              Phát hiện vượt khổ ván tiêu chuẩn ({STANDARD_SHEET_WIDTH_MM}×{STANDARD_SHEET_LENGTH_MM}mm):
            </div>
            <div className="mt-1">{analysis.summaryReason}</div>
            {analysis.oversizePanels.length > 0 && (
              <div className="mt-2 max-h-24 space-y-1 overflow-y-auto border-t border-red-400/20 pt-2">
                {analysis.oversizePanels.slice(0, 5).map((p) => (
                  <div
                    key={`${p.code}_${p.name}`}
                    className="flex items-center justify-between gap-2 text-[11px]"
                  >
                    <span className="truncate text-slate-200">
                      • {p.name}
                    </span>
                    <span className="shrink-0 font-mono text-red-300 tabular-nums">
                      {p.cutLength}×{p.cutWidth} mm
                    </span>
                  </div>
                ))}
                {analysis.oversizePanels.length > 5 && (
                  <div className="text-[10px] text-red-300/80">
                    + {analysis.oversizePanels.length - 5} tấm vượt khổ khác
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Interactive Split Options */}
          <div className="space-y-3 rounded-lg border border-white/[0.09] bg-[#10141E] p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
              <SplitSquareHorizontal className="h-4 w-4 text-blue-400" />
              <span>Tùy chọn tách không gian tủ trước khi chia</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {/* Split along Width X */}
              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-300">
                  <Columns2 className="h-3 w-3 text-blue-400" />
                  <span>Tách theo chiều rộng (W = {width}mm)</span>
                </label>
                <div className="grid grid-cols-4 gap-1">
                  {[1, 2, 3, 4].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setSplitCols(n)}
                      className={`h-8 rounded border font-mono text-xs font-semibold transition-colors ${
                        splitCols === n
                          ? 'border-blue-500 bg-blue-600 text-white'
                          : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.08]'
                      }`}
                    >
                      {n === 1 ? 'Không' : `${n} khối`}
                    </button>
                  ))}
                </div>
              </div>

              {/* Split along Height Y */}
              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-300">
                  <Layers className="h-3 w-3 text-emerald-400" />
                  <span>Tách tầng theo chiều cao (H = {height}mm)</span>
                </label>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => setSplitRows(1)}
                    className={`h-8 rounded border text-xs font-semibold transition-colors ${
                      splitRows === 1
                        ? 'border-blue-500 bg-blue-600 text-white'
                        : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    1 tầng liền
                  </button>
                  <button
                    type="button"
                    disabled={height < 700}
                    onClick={() => setSplitRows(2)}
                    className={`h-8 rounded border text-xs font-semibold transition-colors disabled:opacity-40 ${
                      splitRows === 2
                        ? 'border-emerald-500 bg-emerald-600 text-white'
                        : 'border-white/[0.09] bg-[#151924] text-slate-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    2 tầng (Trên + Dưới)
                  </button>
                </div>
              </div>
            </div>

            {splitRows === 2 && (
              <div className="flex items-center justify-between gap-3 rounded-md border border-white/[0.08] bg-[#151924] px-3 py-2">
                <span className="text-[11px] text-slate-300">
                  Chiều cao khối dưới (mm):
                </span>
                <div className="flex items-center gap-2">
                  <NumericInput
                    value={clampedBaseH}
                    min={400}
                    max={Math.max(500, height - 250)}
                    step={50}
                    onChange={setBaseHeightMm}
                    className="h-7 w-24 rounded border border-white/[0.12] bg-[#0F131C] px-2 font-mono text-xs text-slate-100 tabular-nums"
                  />
                  <span className="font-mono text-[11px] text-emerald-400">
                    + Tầng trên {upperH} mm
                  </span>
                </div>
              </div>
            )}

            {/* Live Preview Summary of Split Result */}
            <div className="rounded-md border border-blue-500/30 bg-blue-500/10 px-3 py-2 text-[11px] text-blue-200">
              {totalParts > 1 ? (
                <>
                  Sẽ tự động tách thành{' '}
                  <strong className="font-mono text-white">{totalParts} khối tủ ghép khít</strong>:
                  {' '}mỗi khối rộng{' '}
                  <strong className="font-mono text-white">~{colW}mm</strong>
                  {splitRows === 2
                    ? ` · Tầng dưới cao ${clampedBaseH}mm + Tầng trên cao ${upperH}mm`
                    : ` · Cao ${height}mm`}
                  {depth > STANDARD_SHEET_WIDTH_MM
                    ? ` · Sâu tự rút về ${STANDARD_SHEET_WIDTH_MM}mm`
                    : ` · Sâu ${depth}mm`}
                  .
                </>
              ) : depth > STANDARD_SHEET_WIDTH_MM ? (
                <>
                  Chiều sâu {depth}mm vượt {STANDARD_SHEET_WIDTH_MM}mm. Bạn nên chọn tách khối hoặc thu gọn chiều sâu về {STANDARD_SHEET_WIDTH_MM}mm.
                </>
              ) : (
                <>Chọn số khối tách theo chiều rộng hoặc tách 2 tầng trên/dưới để mọi tấm ván lọt khổ {STANDARD_SHEET_WIDTH_MM}×{STANDARD_SHEET_LENGTH_MM}mm.</>
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 border-t border-white/[0.09] bg-[#121620] px-5 py-3">
          <button
            type="button"
            onClick={onKeepSingle}
            className="rounded-md border border-white/[0.1] bg-[#151924] px-3.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/[0.08]"
          >
            Giữ nguyên (Không tách)
          </button>
          <button
            type="button"
            disabled={totalParts <= 1 && depth <= STANDARD_SHEET_WIDTH_MM}
            onClick={() =>
              onConfirmSplit({
                splitCols,
                splitRows,
                baseHeightMm: clampedBaseH,
              })
            }
            className="flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
          >
            <SplitSquareHorizontal className="h-3.5 w-3.5" />
            <span>
              {totalParts > 1
                ? `Đồng ý tách thành ${totalParts} khối`
                : 'Thu gọn về khổ chuẩn'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
