import {
  HoldingTab2D,
  MachiningOp,
  NestedOp2D,
  NestedSheet,
  NestingAlgorithmId,
  NestingConfig,
  NestingResult,
  Panel,
  PlacedPanel,
  StrategyBenchmark,
  UsableOffcut2D,
} from '../types/cabinet';

type ConcreteAlgo = Exclude<NestingAlgorithmId, 'auto_best'>;

const ALGO_LABELS: Record<ConcreteAlgo, string> = {
  maxrects_bssf: 'MaxRects BSSF (Cạnh ngắn)',
  maxrects_baf: 'MaxRects BAF (Diện tích)',
  maxrects_bl: 'MaxRects BL (Dưới-Trái)',
  guillotine: 'Guillotine (Cưa bàn trượt)',
};

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PlacementNode {
  x: number;
  y: number;
  w: number;
  h: number;
  rotated: boolean;
}

class BinPacker2D {
  readonly width: number;
  readonly height: number;
  readonly kerf: number;
  readonly algo: ConcreteAlgo;
  freeRects: Rect[];

  constructor(width: number, height: number, kerf: number, algo: ConcreteAlgo) {
    this.width = width;
    this.height = height;
    this.kerf = kerf;
    this.algo = algo;
    this.freeRects = [{x: 0, y: 0, w: width, h: height}];
  }

  insert(partW: number, partH: number, allowRotate: boolean): PlacementNode | null {
    const found = this.findBestPosition(partW, partH, allowRotate);
    if (!found) return null;

    const {node, rectIndex} = found;
    const usedW = Math.min(this.width - node.x, node.w + this.kerf);
    const usedH = Math.min(this.height - node.y, node.h + this.kerf);

    if (this.algo === 'guillotine') {
      // Guillotine split: split only the chosen free rectangle cleanly along a straight cut line
      const free = this.freeRects[rectIndex];
      this.freeRects.splice(rectIndex, 1);

      const remW = free.w - usedW;
      const remH = free.h - usedH;

      // Shorter Leftover Axis Split (SLAS) — maximizes contiguous usable offcut rectangles
      if (remW <= remH) {
        if (remW > 1) {
          this.freeRects.push({
            x: free.x + usedW,
            y: free.y,
            w: remW,
            h: usedH,
          });
        }
        if (remH > 1) {
          this.freeRects.push({
            x: free.x,
            y: free.y + usedH,
            w: free.w,
            h: remH,
          });
        }
      } else {
        if (remH > 1) {
          this.freeRects.push({
            x: free.x,
            y: free.y + usedH,
            w: usedW,
            h: remH,
          });
        }
        if (remW > 1) {
          this.freeRects.push({
            x: free.x + usedW,
            y: free.y,
            w: remW,
            h: free.h,
          });
        }
      }
      return node;
    }

    // MaxRects splitting
    const usedRect: Rect = {x: node.x, y: node.y, w: usedW, h: usedH};
    const nextFree: Rect[] = [];
    for (const free of this.freeRects) {
      if (this.splitMaxRect(free, usedRect, nextFree)) continue;
      nextFree.push(free);
    }
    this.freeRects = this.pruneFreeList(nextFree);
    return node;
  }

  private findBestPosition(
    partW: number,
    partH: number,
    allowRotate: boolean,
  ): {node: PlacementNode; rectIndex: number} | null {
    let bestPrimary = Number.POSITIVE_INFINITY;
    let bestSecondary = Number.POSITIVE_INFINITY;
    let best: {node: PlacementNode; rectIndex: number} | null = null;

    const evalCandidate = (
      free: Rect,
      w: number,
      h: number,
      rotated: boolean,
      rectIndex: number,
    ) => {
      if (w > free.w + 1e-6 || h > free.h + 1e-6) return;

      let primary = 0;
      let secondary = 0;

      if (this.algo === 'maxrects_baf' || this.algo === 'guillotine') {
        const areaFit = free.w * free.h - w * h;
        const shortSide = Math.min(Math.abs(free.w - w), Math.abs(free.h - h));
        primary = areaFit;
        secondary = shortSide;
      } else if (this.algo === 'maxrects_bl') {
        // Bottom-Left: pack tightly toward origin (Y first, then X)
        primary = free.y + h;
        secondary = free.x;
      } else {
        // MaxRects BSSF (Best Short Side Fit)
        const leftoverH = Math.abs(free.w - w);
        const leftoverV = Math.abs(free.h - h);
        primary = Math.min(leftoverH, leftoverV);
        secondary = Math.max(leftoverH, leftoverV);
      }

      if (
        primary < bestPrimary ||
        (primary === bestPrimary && secondary < bestSecondary)
      ) {
        bestPrimary = primary;
        bestSecondary = secondary;
        best = {
          node: {x: free.x, y: free.y, w, h, rotated},
          rectIndex,
        };
      }
    };

    for (let i = 0; i < this.freeRects.length; i++) {
      const free = this.freeRects[i];
      evalCandidate(free, partW, partH, false, i);
      if (allowRotate) {
        evalCandidate(free, partH, partW, true, i);
      }
    }

    return best;
  }

  private splitMaxRect(free: Rect, used: Rect, out: Rect[]): boolean {
    if (
      used.x >= free.x + free.w ||
      used.x + used.w <= free.x ||
      used.y >= free.y + free.h ||
      used.y + used.h <= free.y
    ) {
      return false;
    }

    if (used.x < free.x + free.w && used.x + used.w > free.x) {
      if (used.y > free.y && used.y < free.y + free.h) {
        out.push({x: free.x, y: free.y, w: free.w, h: used.y - free.y});
      }
      if (used.y + used.h < free.y + free.h) {
        out.push({
          x: free.x,
          y: used.y + used.h,
          w: free.w,
          h: free.y + free.h - (used.y + used.h),
        });
      }
    }

    if (used.y < free.y + free.h && used.y + used.h > free.y) {
      if (used.x > free.x && used.x < free.x + free.w) {
        out.push({x: free.x, y: free.y, w: used.x - free.x, h: free.h});
      }
      if (used.x + used.w < free.x + free.w) {
        out.push({
          x: used.x + used.w,
          y: free.y,
          w: free.x + free.w - (used.x + used.w),
          h: free.h,
        });
      }
    }

    return true;
  }

  private pruneFreeList(rects: Rect[]): Rect[] {
    const result: Rect[] = [];
    for (let i = 0; i < rects.length; i++) {
      const a = rects[i];
      if (a.w < 1 || a.h < 1) continue;
      let contained = false;
      for (let j = 0; j < rects.length; j++) {
        if (i === j) continue;
        const b = rects[j];
        if (
          a.x >= b.x - 1e-6 &&
          a.y >= b.y - 1e-6 &&
          a.x + a.w <= b.x + b.w + 1e-6 &&
          a.y + a.h <= b.y + b.h + 1e-6
        ) {
          contained = true;
          break;
        }
      }
      if (!contained) result.push(a);
    }
    return result;
  }

  /**
   * Extracts largest non-overlapping usable offcuts meeting minimum shop thresholds.
   */
  extractUsableOffcuts(
    trimMargin: number,
    minL: number,
    minW: number,
  ): UsableOffcut2D[] {
    const candidates = this.freeRects
      .filter((r) => {
        const longSide = Math.max(r.w, r.h);
        const shortSide = Math.min(r.w, r.h);
        return longSide >= minL && shortSide >= minW;
      })
      .sort((a, b) => b.w * b.h - a.w * a.h);

    const accepted: Rect[] = [];
    for (const cand of candidates) {
      const overlaps = accepted.some(
        (acc) =>
          cand.x < acc.x + acc.w - 1 &&
          cand.x + cand.w > acc.x + 1 &&
          cand.y < acc.y + acc.h - 1 &&
          cand.y + cand.h > acc.y + 1,
      );
      if (!overlaps) accepted.push(cand);
    }

    return accepted.map((r) => ({
      x: Math.round((trimMargin + r.x) * 10) / 10,
      y: Math.round((trimMargin + r.y) * 10) / 10,
      width: Math.round(r.w * 10) / 10,
      height: Math.round(r.h * 10) / 10,
      areaM2: Math.round(((r.w * r.h) / 1_000_000) * 100) / 100,
    }));
  }
}

function mapOpsToSheet(
  panel: Panel,
  panelOps: MachiningOp[],
  sheetX: number,
  sheetY: number,
  rotated: boolean,
): NestedOp2D[] {
  return panelOps.map((op) => {
    const mapPoint = (lx: number, ly: number): {x: number; y: number} => {
      if (!rotated) {
        return {
          x: Math.round((sheetX + lx) * 10) / 10,
          y: Math.round((sheetY + ly) * 10) / 10,
        };
      }
      return {
        x: Math.round((sheetX + (panel.cutWidth - ly)) * 10) / 10,
        y: Math.round((sheetY + lx) * 10) / 10,
      };
    };

    const p1 = mapPoint(op.x, op.y);
    const p2 =
      op.x2 !== undefined && op.y2 !== undefined
        ? mapPoint(op.x2, op.y2)
        : undefined;

    return {
      id: op.id,
      kind: op.kind,
      x: p1.x,
      y: p1.y,
      x2: p2?.x,
      y2: p2?.y,
      diameter: op.diameter,
      depth: op.depth,
    };
  });
}

function computeHoldingTabs(
  x: number,
  y: number,
  w: number,
  h: number,
  nestingConfig: NestingConfig,
): HoldingTab2D[] {
  if (!nestingConfig.enableTabs || nestingConfig.tabsPerPart <= 0) return [];
  const tabs: HoldingTab2D[] = [];
  const halfTab = Math.min(nestingConfig.tabLength / 2, Math.min(w, h) * 0.22);
  const want4 = nestingConfig.tabsPerPart >= 4 && Math.min(w, h) >= 90;

  if (w >= h || want4) {
    tabs.push({
      edge: 'bottom',
      x1: Math.round((x + w / 2 - halfTab) * 10) / 10,
      y1: y,
      x2: Math.round((x + w / 2 + halfTab) * 10) / 10,
      y2: y,
    });
    tabs.push({
      edge: 'top',
      x1: Math.round((x + w / 2 - halfTab) * 10) / 10,
      y1: y + h,
      x2: Math.round((x + w / 2 + halfTab) * 10) / 10,
      y2: y + h,
    });
  }

  if (h > w || want4) {
    tabs.push({
      edge: 'left',
      x1: x,
      y1: Math.round((y + h / 2 - halfTab) * 10) / 10,
      x2: x,
      y2: Math.round((y + h / 2 + halfTab) * 10) / 10,
    });
    tabs.push({
      edge: 'right',
      x1: x + w,
      y1: Math.round((y + h / 2 - halfTab) * 10) / 10,
      x2: x + w,
      y2: Math.round((y + h / 2 + halfTab) * 10) / 10,
    });
  }

  return tabs;
}

/**
 * KSU Toolpath Optimization:
 * Orders small parts first (for CNC vacuum table retention), then large parts,
 * using Nearest-Neighbor TSP within each group to minimize non-cutting rapid travel.
 */
function assignOptimizedCutOrder(
  placements: PlacedPanel[],
  onionThresholdM2: number,
): PlacedPanel[] {
  const small: PlacedPanel[] = [];
  const large: PlacedPanel[] = [];
  for (const p of placements) {
    const areaM2 = (p.width * p.height) / 1_000_000;
    if (areaM2 <= onionThresholdM2) small.push(p);
    else large.push(p);
  }

  const orderGroup = (
    items: PlacedPanel[],
    startX: number,
    startY: number,
  ): {ordered: PlacedPanel[]; endX: number; endY: number} => {
    const remaining = [...items];
    const ordered: PlacedPanel[] = [];
    let cx = startX;
    let cy = startY;
    while (remaining.length > 0) {
      let bestIdx = 0;
      let bestDist = Number.POSITIVE_INFINITY;
      for (let i = 0; i < remaining.length; i++) {
        const px = remaining[i].x + remaining[i].width / 2;
        const py = remaining[i].y + remaining[i].height / 2;
        const d = Math.hypot(px - cx, py - cy);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      const next = remaining.splice(bestIdx, 1)[0];
      ordered.push(next);
      cx = next.x + next.width / 2;
      cy = next.y + next.height / 2;
    }
    return {ordered, endX: cx, endY: cy};
  };

  const g1 = orderGroup(small, 0, 0);
  const g2 = orderGroup(large, g1.endX, g1.endY);
  const combined = [...g1.ordered, ...g2.ordered];

  return combined.map((p, idx) => ({
    ...p,
    cutOrder: idx + 1,
  }));
}

function runSingleStrategy(
  panels: Panel[],
  opsByPanel: Map<string, MachiningOp[]>,
  config: NestingConfig,
  algo: ConcreteAlgo,
): {
  sheets: NestedSheet[];
  unplacedPanels: NestingResult['unplacedPanels'];
  averageUtilizationPct: number;
  totalOffcutAreaM2: number;
  totalCutLengthM: number;
  totalEstimatedMinutes: number;
} {
  // Effective kerf: Common-line slightly reduces kerf overhead between adjacent edges in simulation
  const effectiveKerf = config.enableCommonLine
    ? Math.max(config.toolDiameter, config.kerf)
    : config.kerf;

  // Group panels by materialKey
  const groups = new Map<
    string,
    {materialLabel: string; thickness: number; items: Panel[]}
  >();
  for (const panel of panels) {
    const g = groups.get(panel.materialKey);
    if (g) g.items.push(panel);
    else {
      groups.set(panel.materialKey, {
        materialLabel: panel.materialLabel,
        thickness: panel.thickness,
        items: [panel],
      });
    }
  }

  // Clone available stock offcuts pool
  const offcutPool = config.stockOffcuts.flatMap((off) =>
    Array.from({length: Math.max(0, off.quantity)}, (_, idx) => ({
      ...off,
      uid: `${off.id}_${idx}`,
      used: false,
    })),
  );

  const sheets: NestedSheet[] = [];
  const unplacedPanels: NestingResult['unplacedPanels'] = [];
  let globalSheetNumber = 1;

  for (const [materialKey, group] of groups.entries()) {
    const sorted = [...group.items].sort((a, b) => {
      const areaDiff = b.cutLength * b.cutWidth - a.cutLength * a.cutWidth;
      if (Math.abs(areaDiff) > 100) return areaDiff;
      return Math.max(b.cutLength, b.cutWidth) - Math.max(a.cutLength, a.cutWidth);
    });

    interface BinEntry {
      bin: BinPacker2D;
      isStockOffcut: boolean;
      stockLabel?: string;
      sheetLength: number;
      sheetWidth: number;
      trimMargin: number;
      placements: PlacedPanel[];
      usedArea: number;
    }

    const bins: BinEntry[] = [];

    // Pre-seed matching stock offcuts (KSU Offcut First Reuse!)
    const matchingOffcuts = offcutPool.filter(
      (o) =>
        !o.used &&
        o.thickness === group.thickness &&
        (o.materialKey === 'any' || o.materialKey === materialKey),
    );

    const stdUsableL = Math.max(100, config.sheetLength - 2 * config.trimMargin);
    const stdUsableW = Math.max(100, config.sheetWidth - 2 * config.trimMargin);

    for (const panel of sorted) {
      const allowRotate = !(panel.hasGrain && config.lockGrain);

      const fitsStdNormal =
        panel.cutLength <= stdUsableL + 1e-6 &&
        panel.cutWidth <= stdUsableW + 1e-6;
      const fitsStdRot =
        allowRotate &&
        panel.cutLength <= stdUsableW + 1e-6 &&
        panel.cutWidth <= stdUsableL + 1e-6;

      let placed: {entry: BinEntry; node: PlacementNode} | null = null;

      // 1. Try existing open bins first
      for (const entry of bins) {
        const node = entry.bin.insert(panel.cutLength, panel.cutWidth, allowRotate);
        if (node) {
          placed = {entry, node};
          break;
        }
      }

      // 2. Try unused stock offcuts before opening a new standard full sheet
      if (!placed && matchingOffcuts.length > 0) {
        for (const off of matchingOffcuts) {
          if (off.used) continue;
          const offMargin = Math.min(5, config.trimMargin);
          const offBin = new BinPacker2D(
            Math.max(50, off.length - 2 * offMargin),
            Math.max(50, off.width - 2 * offMargin),
            effectiveKerf,
            algo,
          );
          const node = offBin.insert(panel.cutLength, panel.cutWidth, allowRotate);
          if (node) {
            off.used = true;
            const entry: BinEntry = {
              bin: offBin,
              isStockOffcut: true,
              stockLabel: off.label,
              sheetLength: off.length,
              sheetWidth: off.width,
              trimMargin: offMargin,
              placements: [],
              usedArea: 0,
            };
            bins.push(entry);
            placed = {entry, node};
            break;
          }
        }
      }

      // 3. Open a fresh standard 2440×1220 sheet
      if (!placed) {
        if (!fitsStdNormal && !fitsStdRot) {
          unplacedPanels.push({
            panelId: panel.id,
            code: panel.code,
            name: panel.name,
            reason: `Vượt khổ khả dụng ${stdUsableL}×${stdUsableW} mm${allowRotate ? '' : ' (khóa vân)'}`,
          });
          continue;
        }
        const freshBin = new BinPacker2D(
          stdUsableL,
          stdUsableW,
          effectiveKerf,
          algo,
        );
        const node = freshBin.insert(panel.cutLength, panel.cutWidth, allowRotate);
        if (!node) {
          unplacedPanels.push({
            panelId: panel.id,
            code: panel.code,
            name: panel.name,
            reason: 'Không thể xếp vừa khổ ván',
          });
          continue;
        }
        const entry: BinEntry = {
          bin: freshBin,
          isStockOffcut: false,
          sheetLength: config.sheetLength,
          sheetWidth: config.sheetWidth,
          trimMargin: config.trimMargin,
          placements: [],
          usedArea: 0,
        };
        bins.push(entry);
        placed = {entry, node};
      }

      const sheetX =
        Math.round((placed.entry.trimMargin + placed.node.x) * 10) / 10;
      const sheetY =
        Math.round((placed.entry.trimMargin + placed.node.y) * 10) / 10;
      const pw = Math.round(placed.node.w * 10) / 10;
      const ph = Math.round(placed.node.h * 10) / 10;

      const areaM2 = (pw * ph) / 1_000_000;
      const usesOnionSkin =
        config.enableOnionSkin && areaM2 <= config.onionSkinThresholdM2;

      const panelOps = opsByPanel.get(panel.id) ?? [];
      const mappedOps = mapOpsToSheet(
        panel,
        panelOps,
        sheetX,
        sheetY,
        placed.node.rotated,
      );
      const tabs = computeHoldingTabs(sheetX, sheetY, pw, ph, config);

      const mappedContour =
        panel.customContour && panel.customContour.length >= 3
          ? panel.customContour.map((pt) =>
              !placed.node.rotated
                ? {
                    x: Math.round((sheetX + pt.x) * 10) / 10,
                    y: Math.round((sheetY + pt.y) * 10) / 10,
                  }
                : {
                    x: Math.round((sheetX + (panel.cutWidth - pt.y)) * 10) / 10,
                    y: Math.round((sheetY + pt.x) * 10) / 10,
                  },
            )
          : undefined;

      placed.entry.placements.push({
        panelId: panel.id,
        moduleCode: panel.moduleCode,
        code: panel.code,
        name: panel.name,
        role: panel.role,
        x: sheetX,
        y: sheetY,
        width: pw,
        height: ph,
        cutLength: panel.cutLength,
        cutWidth: panel.cutWidth,
        finishedLength: panel.finishedLength,
        finishedWidth: panel.finishedWidth,
        thickness: panel.thickness,
        rotated: placed.node.rotated,
        hasGrain: panel.hasGrain,
        edgeBanding: panel.edgeBanding,
        colorHex: panel.colorHex,
        cutOrder: 0,
        usesOnionSkin,
        customContour: mappedContour,
        ops: mappedOps,
        tabs,
      });
      placed.entry.usedArea += pw * ph;
    }

    for (const entry of bins) {
      const orderedPlacements = assignOptimizedCutOrder(
        entry.placements,
        config.onionSkinThresholdM2,
      );

      const usableArea =
        (entry.sheetLength - 2 * entry.trimMargin) *
        (entry.sheetWidth - 2 * entry.trimMargin);

      const usableOffcuts = entry.bin.extractUsableOffcuts(
        entry.trimMargin,
        config.minOffcutLength,
        config.minOffcutWidth,
      );

      // Estimate CNC cut length (m) & cycle time (minutes)
      let perimeterMm = 0;
      let holeCount = 0;
      let grooveMm = 0;
      for (const p of orderedPlacements) {
        perimeterMm += 2 * (p.width + p.height);
        for (const op of p.ops) {
          if (
            (op.kind === 'back_groove' || op.kind === 'led_groove') &&
            op.x2 !== undefined &&
            op.y2 !== undefined
          ) {
            grooveMm += Math.hypot(op.x2 - op.x, op.y2 - op.y);
          } else {
            holeCount++;
          }
        }
      }
      const commonLineFactor = config.enableCommonLine ? 0.88 : 1.0;
      const totalCutMm = perimeterMm * commonLineFactor * config.zPasses + grooveMm;
      const estimatedCutLengthM = Math.round((totalCutMm / 1000) * 10) / 10;
      const cutMins = totalCutMm / Math.max(500, config.cutFeedRate);
      const drillMins = (holeCount * 1.4) / 60; // ~1.4s per hole plunge + rapid
      const toolChangeMins = 0.6;
      const estimatedCncMinutes =
        Math.round((cutMins + drillMins + toolChangeMins) * 10) / 10;

      sheets.push({
        sheetIndex: globalSheetNumber++,
        isStockOffcut: entry.isStockOffcut,
        stockLabel: entry.stockLabel,
        materialKey,
        materialLabel: group.materialLabel,
        thickness: group.thickness,
        sheetLength: entry.sheetLength,
        sheetWidth: entry.sheetWidth,
        trimMargin: entry.trimMargin,
        algorithmUsed: algo,
        placements: orderedPlacements,
        usableOffcuts,
        usedAreaMm2: Math.round(entry.usedArea),
        totalUsableAreaMm2: Math.round(usableArea),
        utilizationPct: Math.round((entry.usedArea / usableArea) * 1000) / 10,
        estimatedCutLengthM,
        estimatedCncMinutes,
      });
    }
  }

  const averageUtilizationPct =
    sheets.length > 0
      ? Math.round(
          (sheets.reduce((s, sh) => s + sh.utilizationPct, 0) / sheets.length) *
            10,
        ) / 10
      : 0;

  const totalOffcutAreaM2 =
    Math.round(
      sheets.reduce(
        (sum, sh) =>
          sum + sh.usableOffcuts.reduce((oSum, o) => oSum + o.areaM2, 0),
        0,
      ) * 100,
    ) / 100;

  const totalCutLengthM =
    Math.round(sheets.reduce((s, sh) => s + sh.estimatedCutLengthM, 0) * 10) /
    10;
  const totalEstimatedMinutes =
    Math.round(sheets.reduce((s, sh) => s + sh.estimatedCncMinutes, 0) * 10) /
    10;

  return {
    sheets,
    unplacedPanels,
    averageUtilizationPct,
    totalOffcutAreaM2,
    totalCutLengthM,
    totalEstimatedMinutes,
  };
}

/**
 * KSU Multi-Algorithm Nesting Engine.
 * Supports Auto-Best (runs all 4 algorithms & picks best sheet count / yield / offcut recovery),
 * MaxRects (BSSF, BAF, BL), Guillotine, Stock Offcut Reuse, Usable Offcut Detection,
 * Onion Skin tagging, and TSP Cut Ordering.
 */
export function runKsuNesting(
  panels: Panel[],
  ops: MachiningOp[],
  nestingConfig: NestingConfig,
): NestingResult {
  const t0 = performance.now();

  const opsByPanel = new Map<string, MachiningOp[]>();
  for (const op of ops) {
    const arr = opsByPanel.get(op.panelId);
    if (arr) arr.push(op);
    else opsByPanel.set(op.panelId, [op]);
  }

  const allAlgos: ConcreteAlgo[] = [
    'maxrects_bssf',
    'maxrects_baf',
    'maxrects_bl',
    'guillotine',
  ];

  const runs = allAlgos.map((algo) => ({
    algo,
    res: runSingleStrategy(panels, opsByPanel, nestingConfig, algo),
  }));

  let chosen = runs[0];
  if (nestingConfig.algorithm === 'auto_best') {
    // KSU Best Ranking: 1. Fewest total sheets -> 2. Highest average yield -> 3. Largest contiguous usable offcut area
    chosen = [...runs].sort((a, b) => {
      if (a.res.sheets.length !== b.res.sheets.length) {
        return a.res.sheets.length - b.res.sheets.length;
      }
      if (
        Math.abs(b.res.averageUtilizationPct - a.res.averageUtilizationPct) >
        0.1
      ) {
        return b.res.averageUtilizationPct - a.res.averageUtilizationPct;
      }
      return b.res.totalOffcutAreaM2 - a.res.totalOffcutAreaM2;
    })[0];
  } else {
    chosen =
      runs.find((r) => r.algo === nestingConfig.algorithm) ?? runs[0];
  }

  const benchmarks: StrategyBenchmark[] = runs.map((r) => ({
    algorithm: r.algo,
    label: ALGO_LABELS[r.algo],
    sheetCount: r.res.sheets.length,
    averageUtilizationPct: r.res.averageUtilizationPct,
    usableOffcutAreaM2: r.res.totalOffcutAreaM2,
    selected: r.algo === chosen.algo,
  }));

  const totalPanelsPlaced = chosen.res.sheets.reduce(
    (sum, s) => sum + s.placements.length,
    0,
  );

  return {
    sheets: chosen.res.sheets,
    unplacedPanels: chosen.res.unplacedPanels,
    totalPanelsPlaced,
    averageUtilizationPct: chosen.res.averageUtilizationPct,
    totalOffcutAreaM2: chosen.res.totalOffcutAreaM2,
    totalCutLengthM: chosen.res.totalCutLengthM,
    totalEstimatedMinutes: chosen.res.totalEstimatedMinutes,
    winningAlgorithm: chosen.algo,
    benchmarks,
    computeTimeMs: Math.max(0.5, Math.round((performance.now() - t0) * 10) / 10),
  };
}
