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

export interface OversizePanelInfo {
  code: string;
  name: string;
  cutLength: number;
  cutWidth: number;
  reason: string;
}

export interface OversizeAnalysis {
  isOversize: boolean;
  exceedsWidth: boolean; // W > 2440
  exceedsHeight: boolean; // H > 2440
  exceedsDepth: boolean; // D > 1220
  hasOversizeBackOrWidePanel: boolean; // e.g., back panel > 1220 x 2440
  oversizePanels: OversizePanelInfo[];
  recommendedSplitCols: number; // Horizontal split count along X (1..4)
  recommendedSplitRows: number; // Vertical split count along Y (1..2)
  recommendedBaseHeightMm: number; // Base module height when splitting vertically
  summaryReason: string;
}

export interface SplitModuleOptions {
  splitCols: number; // Number of side-by-side cabinet modules along X
  splitRows: number; // 1 = no vertical split, 2 = Base + Upper/Loft stacked
  baseHeightMm?: number; // Height of lower cabinet when splitRows === 2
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
  if (hasGrain && (cutLength > sheetLength + 0.1 || cutWidth > sheetWidth + 0.1)) {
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

  let recommendedSplitCols = 1;
  if (exceedsWidth) {
    recommendedSplitCols = Math.min(4, Math.max(2, Math.ceil(config.width / 2400)));
  } else if (hasOversizeBackOrWidePanel && config.width > sheetWidth) {
    recommendedSplitCols = Math.min(4, Math.max(2, Math.ceil(config.width / sheetWidth)));
  }

  let recommendedSplitRows = 1;
  let recommendedBaseHeightMm = config.height;
  if (exceedsHeight) {
    recommendedSplitRows = 2;
    recommendedBaseHeightMm = Math.min(
      2200,
      Math.max(1200, Math.round((config.height * 0.78) / 50) * 50),
    );
    if (config.height - recommendedBaseHeightMm < 300) {
      recommendedBaseHeightMm = Math.round(config.height / 2 / 10) * 10;
    }
  }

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
    summaryReason: reasons.join(' · '),
  };
}

/**
 * Splits an oversized CabinetModule cleanly into seamlessly adjacent / stacked CabinetModules
 * whose panels fit within the standard 1220 × 2440 mm sheet.
 */
export function buildSplitModulesFromOversize(
  sourceMod: CabinetModule,
  options: SplitModuleOptions,
  allocateCode: () => string,
): CabinetModule[] {
  const cols = Math.max(1, Math.min(4, Math.round(options.splitCols)));
  const rows = Math.max(1, Math.min(2, Math.round(options.splitRows)));
  const origW = sourceMod.config.width;
  const origH = sourceMod.config.height;
  const origD = Math.min(STANDARD_SHEET_WIDTH_MM, sourceMod.config.depth);

  // Compute column widths summing accurately to origW
  const colWidths: number[] = [];
  let remW = origW;
  for (let c = 0; c < cols; c++) {
    const w =
      c === cols - 1 ? remW : Math.round((origW / cols) / 5) * 5;
    colWidths.push(Math.max(250, w));
    remW -= w;
  }

  // Compute row heights summing accurately to origH
  const rowSpecs: {height: number; elevOffset: number; isUpper: boolean}[] = [];
  if (rows === 2) {
    const baseH = Math.max(
      400,
      Math.min(
        origH - 250,
        options.baseHeightMm ?? Math.round((origH * 0.78) / 50) * 50,
      ),
    );
    const upperH = Math.max(250, origH - baseH);
    rowSpecs.push({height: baseH, elevOffset: 0, isUpper: false});
    rowSpecs.push({height: upperH, elevOffset: baseH, isUpper: true});
  } else {
    rowSpecs.push({height: origH, elevOffset: 0, isUpper: false});
  }

  const rotRad = (sourceMod.rotationY * Math.PI) / 180;
  const cos = Math.cos(rotRad);
  const sin = Math.sin(rotRad);

  const created: CabinetModule[] = [];
  let accLocalX = 0;

  for (let c = 0; c < cols; c++) {
    const segW = colWidths[c];
    for (let r = 0; r < rowSpecs.length; r++) {
      const row = rowSpecs[r];
      const isFirst = created.length === 0;
      const clonedCfg: CabinetConfig = structuredClone(sourceMod.config);
      clonedCfg.width = segW;
      clonedCfg.height = row.height;
      clonedCfg.depth = origD;
      clonedCfg.spaceAttachments = []; // Clear zone attachments tied to old outer dimensions

      // Distribute columns cleanly if splitting horizontally
      if (cols > 1 && clonedCfg.columns && clonedCfg.columns.length > 0) {
        const perCol = Math.max(1, Math.round(clonedCfg.columns.length / cols));
        const slice = clonedCfg.columns.slice(
          c * perCol,
          c === cols - 1 ? undefined : (c + 1) * perCol,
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
      if (row.isUpper) {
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
      } else if (rows === 2) {
        // Lower module keeps base; trim top scribe filler to upper module
        if (clonedCfg.scribeFillers) {
          clonedCfg.scribeFillers = {
            ...clonedCfg.scribeFillers,
            topEnabled: false,
          };
        }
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

      const suffixParts: string[] = [];
      if (cols > 1) suffixParts.push(`P${c + 1}`);
      if (rows > 1) suffixParts.push(row.isUpper ? 'Trên' : 'Dưới');
      const segLabel = `${sourceMod.label} (${suffixParts.join(' · ')})`;
      clonedCfg.name = segLabel;

      const worldOffsetX = Math.round(sourceMod.offsetX + accLocalX * cos);
      const worldOffsetZ = Math.round(sourceMod.offsetZ - accLocalX * sin);

      created.push({
        id: isFirst
          ? sourceMod.id
          : `mod_${Date.now()}_${c}_${r}_${Math.floor(Math.random() * 999)}`,
        code: isFirst ? sourceMod.code : allocateCode(),
        label: segLabel,
        offsetX: Math.max(0, worldOffsetX),
        elevationY: Math.round(sourceMod.elevationY + row.elevOffset),
        offsetZ: Math.max(0, worldOffsetZ),
        rotationY: sourceMod.rotationY,
        config: clonedCfg,
        manualEdgeOverrides: {},
        panelMaterialOverrides: {},
        panelContourOverrides: {},
        panelPositionOverrides: {},
      });
    }
    accLocalX += segW;
  }

  return created;
}
