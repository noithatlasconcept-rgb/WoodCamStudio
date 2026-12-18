import {
  CabinetConfig,
  CabinetModule,
  Panel,
  ProjectMaterial,
  RoomConfig,
} from '../types/cabinet';
import {generateModulePanels} from './parametric';

export const STANDARD_SHEET_WIDTH_MM = 1220;
export const STANDARD_SHEET_LENGTH_MM = 2440;

export const MAX_SPLIT_COLS = 8;
export const MAX_SPLIT_ROWS = 3;

export interface OversizePanelInfo {
  code: string;
  name: string;
  cutLength: number;
  cutWidth: number;
  reason: string;
}

export interface OversizeAnalysis {
  isOversize: boolean;
  exceedsWidth: boolean; // W > sheetLength
  exceedsHeight: boolean; // H > sheetLength
  exceedsDepth: boolean; // D > sheetWidth
  hasOversizeBackOrWidePanel: boolean; // e.g., back panel > 1220 x 2440
  oversizePanels: OversizePanelInfo[];
  recommendedSplitCols: number; // Horizontal split count along X (1..6)
  recommendedSplitRows: number; // Vertical split count along Y (1..3)
  recommendedBaseHeightMm: number; // Base module height when splitting vertically
  recommendedColWidthsMm: number[]; // Exact recommended column widths summing to config.width
  recommendedRowHeightsMm: number[]; // Exact recommended row heights (bottom -> top) summing to config.height
  recommendedDepthMm: number; // Clamped safe depth <= sheetWidth
  summaryReason: string;
}

export interface SplitModuleCellSpec {
  col: number; // 0-based column index (left -> right)
  row: number; // 0-based row index (0 = bottom tier)
  width: number; // mm
  height: number; // mm
  depth: number; // mm
  label?: string; // Custom label for this module
}

export interface SplitModuleOptions {
  splitCols: number; // Number of side-by-side cabinet modules (1..6)
  splitRows: number; // Number of vertical tiers (1..3)
  baseHeightMm?: number; // Legacy fallback when rowHeightsMm is not passed
  colWidthsMm?: number[]; // Exact width per column (length = splitCols)
  rowHeightsMm?: number[]; // Exact height per tier from bottom to top (length = splitRows)
  depthMm?: number; // Default depth for split modules
  cellSpecs?: SplitModuleCellSpec[]; // Fine-grained per-module W/H/D/label overrides
}

export interface SplitPreviewModuleValidation {
  col: number;
  row: number;
  module: CabinetModule;
  isOversize: boolean;
  oversizePanels: OversizePanelInfo[];
  summaryReason: string;
}

/**
 * Splits a total dimension into `count` clean integers rounded to 5mm (last segment absorbs remainder)
 * so the sum ALWAYS equals `totalMm` exactly.
 */
export function computeEqualSplit(
  totalMm: number,
  count: number,
  minEach = 200,
): number[] {
  const n = Math.max(1, Math.round(count));
  if (n === 1) return [Math.max(minEach, Math.round(totalMm))];
  const result: number[] = [];
  let rem = Math.round(totalMm);
  for (let i = 0; i < n; i++) {
    if (i === n - 1) {
      result.push(Math.max(minEach, rem));
    } else {
      const part = Math.max(
        minEach,
        Math.round(totalMm / n / 5) * 5,
      );
      result.push(part);
      rem -= part;
    }
  }
  return result;
}

/**
 * Computes practical cabinet tier heights from bottom (index 0) to top.
 * For 2 tiers: prioritizes a realistic base wardrobe/cabinet height (up to 2100–2200mm) + upper loft.
 * For 3 tiers: ensures every tier fits comfortably within `sheetLength`.
 */
export function computeRecommendedRowHeights(
  totalH: number,
  rows: number,
  sheetLength = STANDARD_SHEET_LENGTH_MM,
): number[] {
  const r = Math.max(1, Math.min(MAX_SPLIT_ROWS, Math.round(rows)));
  const h = Math.round(totalH);
  if (r === 1) return [Math.max(200, h)];

  if (r === 2) {
    const maxSafeBase = Math.min(sheetLength - 40, 2200);
    let baseH = Math.min(
      maxSafeBase,
      Math.max(400, Math.round((h * 0.75) / 50) * 50),
    );
    if (h - baseH < 300) {
      baseH = Math.max(300, Math.round(h / 2 / 10) * 10);
    }
    const upperH = Math.max(250, h - baseH);
    // If upper still exceeds sheetLength, balance evenly
    if (upperH > sheetLength) {
      return computeEqualSplit(h, 2, 250);
    }
    return [baseH, upperH];
  }

  // 3 tiers
  return computeEqualSplit(h, 3, 250);
}

/**
 * Checks whether a single panel exceeds the standard 1220 × 2440 mm board sheet.
 */
export function isPanelOversizeForStandardSheet(
  cutLength: number,
  cutWidth: number,
  hasGrain: boolean,
  sheetLength = STANDARD_SHEET_LENGTH_MM,
  sheetWidth = STANDARD_SHEET_WIDTH_MM,
): {oversize: boolean; reason: string} {
  const maxDim = Math.max(cutLength, cutWidth);
  const minDim = Math.min(cutLength, cutWidth);

  if (maxDim > sheetLength + 0.1) {
    return {
      oversize: true,
      reason: `Chiều dài ${Math.round(maxDim)}mm > ${sheetLength}mm`,
    };
  }
  if (minDim > sheetWidth + 0.1) {
    return {
      oversize: true,
      reason: `Cả 2 cạnh (${Math.round(cutLength)}×${Math.round(cutWidth)}mm) vượt khổ rộng ${sheetWidth}mm`,
    };
  }
  if (
    hasGrain &&
    (cutLength > sheetLength + 0.1 || cutWidth > sheetWidth + 0.1)
  ) {
    return {
      oversize: true,
      reason: `Theo vân gỗ (${Math.round(cutLength)}×${Math.round(cutWidth)}mm) vượt ${sheetLength}×${sheetWidth}mm`,
    };
  }
  return {oversize: false, reason: ''};
}

/**
 * Analyzes a CabinetConfig (and its generated panels) against the standard 1220 × 2440 mm sheet.
 */
export function analyzeModuleOversize(
  config: CabinetConfig,
  room: RoomConfig,
  projectMaterials: ProjectMaterial[],
  sheetLength = STANDARD_SHEET_LENGTH_MM,
  sheetWidth = STANDARD_SHEET_WIDTH_MM,
): OversizeAnalysis {
  const tempMod: CabinetModule = {
    id: '__oversize_probe__',
    code: 'TMP',
    label: config.name,
    offsetX: 0,
    elevationY: 0,
    offsetZ: 0,
    rotationY: 0,
    config,
    manualEdgeOverrides: {},
    panelMaterialOverrides: {},
    panelContourOverrides: {},
    panelPositionOverrides: {},
  };

  const panels: Panel[] = generateModulePanels(tempMod, room, projectMaterials);
  const oversizePanels: OversizePanelInfo[] = [];

  for (const p of panels) {
    const check = isPanelOversizeForStandardSheet(
      p.cutLength,
      p.cutWidth,
      p.hasGrain,
      sheetLength,
      sheetWidth,
    );
    if (check.oversize) {
      oversizePanels.push({
        code: p.code,
        name: p.name,
        cutLength: Math.round(p.cutLength),
        cutWidth: Math.round(p.cutWidth),
        reason: check.reason,
      });
    }
  }

  const exceedsWidth = config.width > sheetLength;
  const exceedsHeight = config.height > sheetLength;
  const exceedsDepth = config.depth > sheetWidth;
  const hasOversizeBackOrWidePanel =
    oversizePanels.length > 0 && !exceedsWidth && !exceedsHeight && !exceedsDepth;

  const isOversize =
    exceedsWidth || exceedsHeight || exceedsDepth || oversizePanels.length > 0;

  // 1. Recommended vertical rows first so we know max tier height
  let recommendedSplitRows = 1;
  if (exceedsHeight) {
    recommendedSplitRows = Math.min(
      MAX_SPLIT_ROWS,
      Math.max(2, Math.ceil(config.height / (sheetLength - 40))),
    );
  }
  const recommendedRowHeightsMm = computeRecommendedRowHeights(
    config.height,
    recommendedSplitRows,
    sheetLength,
  );
  const recommendedBaseHeightMm = recommendedRowHeightsMm[0] ?? config.height;
  const maxTierH = Math.max(...recommendedRowHeightsMm);

  // 2. Recommended horizontal columns:
  // If cabinet has a back panel (default true) and any tier is taller than sheetWidth (1220mm),
  // a single-piece back panel requires module width <= sheetWidth (1220mm) as well!
  const hasBackPanel = config.customShell?.back !== false;
  const backConstrainedWidth = hasBackPanel && maxTierH > sheetWidth;
  const maxSafeColWidth = backConstrainedWidth
    ? Math.max(400, sheetWidth)
    : Math.max(600, sheetLength - 40);

  let recommendedSplitCols = 1;
  if (exceedsWidth) {
    recommendedSplitCols = Math.min(
      MAX_SPLIT_COLS,
      Math.max(2, Math.ceil(config.width / maxSafeColWidth)),
    );
  } else if (
    (hasOversizeBackOrWidePanel || backConstrainedWidth) &&
    config.width > sheetWidth &&
    oversizePanels.length > 0
  ) {
    recommendedSplitCols = Math.min(
      MAX_SPLIT_COLS,
      Math.max(2, Math.ceil(config.width / sheetWidth)),
    );
  }

  const recommendedColWidthsMm = computeEqualSplit(
    config.width,
    recommendedSplitCols,
    200,
  );
  const recommendedDepthMm = Math.min(sheetWidth, config.depth);

  const reasons: string[] = [];
  if (exceedsWidth) {
    reasons.push(`Rộng ${config.width}mm > ${sheetLength}mm`);
  }
  if (exceedsHeight) {
    reasons.push(`Cao ${config.height}mm > ${sheetLength}mm`);
  }
  if (exceedsDepth) {
    reasons.push(`Sâu ${config.depth}mm > ${sheetWidth}mm`);
  }
  if (reasons.length === 0 && oversizePanels.length > 0) {
    reasons.push(
      `${oversizePanels.length} tấm ván (VD: ${oversizePanels[0].name} ${oversizePanels[0].cutLength}×${oversizePanels[0].cutWidth}mm) vượt khổ ${sheetWidth}×${sheetLength}mm`,
    );
  }

  return {
    isOversize,
    exceedsWidth,
    exceedsHeight,
    exceedsDepth,
    hasOversizeBackOrWidePanel,
    oversizePanels,
    recommendedSplitCols,
    recommendedSplitRows,
    recommendedBaseHeightMm,
    recommendedColWidthsMm,
    recommendedRowHeightsMm,
    recommendedDepthMm,
    summaryReason: reasons.join(' · '),
  };
}

/**
 * Splits a CabinetModule cleanly into seamlessly adjacent / stacked CabinetModules
 * honoring exact per-column, per-tier, and per-module dimensions across all cabinet rotations.
 */
export function buildSplitModulesFromOversize(
  sourceMod: CabinetModule,
  options: SplitModuleOptions,
  allocateCode: () => string,
): CabinetModule[] {
  const cols = Math.max(1, Math.min(MAX_SPLIT_COLS, Math.round(options.splitCols)));
  const rows = Math.max(1, Math.min(MAX_SPLIT_ROWS, Math.round(options.splitRows)));
  const origW = sourceMod.config.width;
  const origH = sourceMod.config.height;
  const defaultD = Math.max(
    150,
    Math.min(
      2440,
      Math.round(
        options.depthMm ?? Math.min(STANDARD_SHEET_WIDTH_MM, sourceMod.config.depth),
      ),
    ),
  );

  // Resolve column widths (either explicit user array or equal split summing to origW)
  const colWidths: number[] =
    options.colWidthsMm && options.colWidthsMm.length === cols
      ? options.colWidthsMm.map((w) => Math.max(150, Math.min(12000, Math.round(w))))
      : computeEqualSplit(origW, cols, 150);

  // Resolve row heights from bottom (r = 0) to top (r = rows - 1)
  let rowHeights: number[];
  if (options.rowHeightsMm && options.rowHeightsMm.length === rows) {
    rowHeights = options.rowHeightsMm.map((h) =>
      Math.max(200, Math.min(6000, Math.round(h))),
    );
  } else if (rows === 2 && options.baseHeightMm !== undefined) {
    const baseH = Math.max(
      250,
      Math.min(origH - 200, Math.round(options.baseHeightMm)),
    );
    rowHeights = [baseH, Math.max(200, origH - baseH)];
  } else {
    rowHeights = computeRecommendedRowHeights(origH, rows);
  }

  // Optional per-cell dimension/label lookup
  const cellMap = new Map<string, SplitModuleCellSpec>();
  if (options.cellSpecs) {
    for (const cs of options.cellSpecs) {
      cellMap.set(`${cs.col}_${cs.row}`, cs);
    }
  }

  // Compute each column's effective footprint width along the cabinet's horizontal run
  const colFootprintW: number[] = [];
  for (let c = 0; c < cols; c++) {
    let maxW = colWidths[c];
    for (let r = 0; r < rows; r++) {
      const cell = cellMap.get(`${c}_${r}`);
      if (cell) {
        maxW = Math.max(150, Math.round(cell.width));
        break;
      }
    }
    colFootprintW.push(maxW);
  }

  const rot = sourceMod.rotationY;
  const runsAlongZ = rot === 90 || rot === -90;

  const created: CabinetModule[] = [];
  let accRun = 0;

  for (let c = 0; c < cols; c++) {
    let accElevY = 0;
    let maxCellWInCol = 0;

    for (let r = 0; r < rows; r++) {
      const cell = cellMap.get(`${c}_${r}`);
      const segW = Math.max(
        150,
        Math.min(12000, Math.round(cell?.width ?? colWidths[c])),
      );
      const segH = Math.max(
        200,
        Math.min(6000, Math.round(cell?.height ?? rowHeights[r])),
      );
      const segD = Math.max(
        150,
        Math.min(2440, Math.round(cell?.depth ?? defaultD)),
      );
      maxCellWInCol = Math.max(maxCellWInCol, segW);

      const isUpper = r > 0;
      const isTopRow = r === rows - 1;
      const isFirst = created.length === 0;
      const clonedCfg: CabinetConfig = structuredClone(sourceMod.config);
      clonedCfg.width = segW;
      clonedCfg.height = segH;
      clonedCfg.depth = segD;
      // Clear dimension-coupled overrides from old envelope
      clonedCfg.spaceAttachments = [];
      clonedCfg.customPanels = [];

      // Distribute columns cleanly if splitting horizontally
      if (cols > 1 && clonedCfg.columns && clonedCfg.columns.length > 0) {
        const totalOrigCols = clonedCfg.columns.length;
        const startIdx = Math.floor((c * totalOrigCols) / cols);
        const endIdx = Math.max(
          startIdx + 1,
          Math.floor(((c + 1) * totalOrigCols) / cols),
        );
        const slice = clonedCfg.columns.slice(
          startIdx,
          c === cols - 1 ? undefined : endIdx,
        );
        clonedCfg.columns =
          slice.length > 0
            ? slice.map((col, idx) => ({
                ...col,
                id: `col_${c}_${r}_${idx}`,
                label: `Khoang ${idx + 1}`,
              }))
            : [
                {
                  ...clonedCfg.columns[0],
                  id: `col_${c}_${r}_0`,
                  label: 'Khoang 1',
                },
              ];
      }

      // Upper loft/stacked module shouldn't have plinth, countertop, or drawers
      if (isUpper) {
        clonedCfg.plinthHeight = 0;
        clonedCfg.baseStyle = 'none';
        clonedCfg.sideToFloor = 'none';
        clonedCfg.hasCountertop = false;
        clonedCfg.hasBacksplash = false;
        clonedCfg.drawerCount = 0;
        if (clonedCfg.customShell) {
          clonedCfg.customShell = {...clonedCfg.customShell, plinth: false};
        }
        if (clonedCfg.columns) {
          clonedCfg.columns = clonedCfg.columns.map((col) => ({
            ...col,
            drawerCount: 0,
            shelfCount: Math.min(col.shelfCount, 1),
            topLoftHeight: 0,
            hasHangingRod: false,
          }));
        }
      }

      // Only the topmost tier keeps the top scribe filler
      if (rows > 1 && !isTopRow && clonedCfg.scribeFillers) {
        clonedCfg.scribeFillers = {
          ...clonedCfg.scribeFillers,
          topEnabled: false,
        };
      }

      // Trim outer scribe fillers to only outer edges when splitting horizontally
      if (cols > 1 && clonedCfg.scribeFillers) {
        clonedCfg.scribeFillers = {
          ...clonedCfg.scribeFillers,
          leftEnabled: c === 0 ? clonedCfg.scribeFillers.leftEnabled : false,
          rightEnabled:
            c === cols - 1 ? clonedCfg.scribeFillers.rightEnabled : false,
        };
      }

      const defaultTierName =
        rows === 2
          ? r === 0
            ? 'Dưới'
            : 'Trên'
          : `Tầng ${r + 1}`;
      const suffixParts: string[] = [];
      if (cols > 1) suffixParts.push(`P${c + 1}`);
      if (rows > 1) suffixParts.push(defaultTierName);
      const fallbackLabel =
        suffixParts.length > 0
          ? `${sourceMod.label} (${suffixParts.join(' · ')})`
          : sourceMod.label;
      const segLabel = cell?.label?.trim() ? cell.label.trim() : fallbackLabel;
      clonedCfg.name = segLabel;

      // Exact flush world placement matching computeModuleWorldOrigin across all 4 rotations:
      // offsetX/offsetZ represent the module's minimum room X/Z corner.
      const worldOffsetX = runsAlongZ
        ? Math.round(sourceMod.offsetX)
        : Math.round(sourceMod.offsetX + accRun);
      const worldOffsetZ = runsAlongZ
        ? Math.round(sourceMod.offsetZ + accRun)
        : Math.round(sourceMod.offsetZ);

      created.push({
        id: isFirst
          ? sourceMod.id
          : `mod_${Date.now()}_${c}_${r}_${Math.floor(Math.random() * 999)}`,
        code: isFirst ? sourceMod.code : allocateCode(),
        label: segLabel,
        offsetX: Math.max(0, worldOffsetX),
        elevationY: Math.round(sourceMod.elevationY + accElevY),
        offsetZ: Math.max(0, worldOffsetZ),
        rotationY: sourceMod.rotationY,
        config: clonedCfg,
        manualEdgeOverrides: {},
        panelMaterialOverrides: {},
        panelContourOverrides: {},
        panelPositionOverrides: {},
        deletedPanelLocalIds: [],
        manualNotchPairs: [],
      });

      accElevY += segH;
    }

    accRun += maxCellWInCol || colFootprintW[c];
  }

  return created;
}

/**
 * Generates live preview modules and runs real panel sheet-fit validation on every resulting module.
 */
export function previewSplitModulesValidation(
  sourceMod: CabinetModule,
  options: SplitModuleOptions,
  room: RoomConfig,
  projectMaterials: ProjectMaterial[],
  sheetLength = STANDARD_SHEET_LENGTH_MM,
  sheetWidth = STANDARD_SHEET_WIDTH_MM,
): SplitPreviewModuleValidation[] {
  let seq = 1;
  const previewMods = buildSplitModulesFromOversize(
    sourceMod,
    options,
    () => `${sourceMod.code}.${seq++}`,
  );
  const cols = Math.max(1, Math.min(MAX_SPLIT_COLS, Math.round(options.splitCols)));
  const rows = Math.max(1, Math.min(MAX_SPLIT_ROWS, Math.round(options.splitRows)));

  const results: SplitPreviewModuleValidation[] = [];
  let idx = 0;
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const mod = previewMods[idx++];
      if (!mod) continue;
      const analysis = analyzeModuleOversize(
        mod.config,
        room,
        projectMaterials,
        sheetLength,
        sheetWidth,
      );
      results.push({
        col: c,
        row: r,
        module: mod,
        isOversize: analysis.isOversize,
        oversizePanels: analysis.oversizePanels,
        summaryReason: analysis.summaryReason,
      });
    }
  }
  return results;
}
