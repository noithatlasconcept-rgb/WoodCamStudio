import {
  HoldingTab2D,
  NestedSheet,
  NestingConfig,
  PlacedPanel,
} from '../types/cabinet';

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * Generates Holding Tabs along the perimeter of a PlacedPanel at its current (x, y, width, height).
 */
export function buildManualHoldingTabs(
  x: number,
  y: number,
  w: number,
  h: number,
  config: NestingConfig,
): HoldingTab2D[] {
  if (!config.enableTabs) return [];
  const halfTab = Math.min(config.tabLength / 2, Math.min(w, h) * 0.18);
  const tabs: HoldingTab2D[] = [];
  if (w >= 90) {
    const mx = x + w / 2;
    tabs.push({
      x1: round1(mx - halfTab),
      y1: round1(y),
      x2: round1(mx + halfTab),
      y2: round1(y),
      edge: 'bottom',
    });
    tabs.push({
      x1: round1(mx - halfTab),
      y1: round1(y + h),
      x2: round1(mx + halfTab),
      y2: round1(y + h),
      edge: 'top',
    });
  }
  if (config.tabsPerPart >= 4 && h >= 90) {
    const my = y + h / 2;
    tabs.push({
      x1: round1(x),
      y1: round1(my - halfTab),
      x2: round1(x),
      y2: round1(my + halfTab),
      edge: 'left',
    });
    tabs.push({
      x1: round1(x + w),
      y1: round1(my - halfTab),
      x2: round1(x + w),
      y2: round1(my + halfTab),
      edge: 'right',
    });
  }
  return tabs;
}

/**
 * Moves a PlacedPanel to (nextX, nextY) and translates every CNC hole, groove, and holding tab in lockstep.
 */
export function movePlacedPanel(
  part: PlacedPanel,
  nextX: number,
  nextY: number,
): PlacedPanel {
  const rx = round1(nextX);
  const ry = round1(nextY);
  const dx = rx - part.x;
  const dy = ry - part.y;

  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) return part;

  return {
    ...part,
    x: rx,
    y: ry,
    ops: part.ops.map((op) => ({
      ...op,
      x: round1(op.x + dx),
      y: round1(op.y + dy),
      x2: op.x2 !== undefined ? round1(op.x2 + dx) : undefined,
      y2: op.y2 !== undefined ? round1(op.y2 + dy) : undefined,
    })),
    tabs: part.tabs.map((t) => ({
      ...t,
      x1: round1(t.x1 + dx),
      y1: round1(t.y1 + dy),
      x2: round1(t.x2 + dx),
      y2: round1(t.y2 + dy),
    })),
    customContour: part.customContour
      ? part.customContour.map((pt) => ({
          x: round1(pt.x + dx),
          y: round1(pt.y + dy),
        }))
      : undefined,
  };
}

/**
 * Rotates a PlacedPanel 90° clockwise around its bottom-left corner, clamps inside sheet bounds,
 * transforms all CNC holes & grooves accurately, and regenerates holding tabs.
 */
export function rotatePlacedPanel90(
  part: PlacedPanel,
  sheet: NestedSheet,
  config: NestingConfig,
): PlacedPanel {
  const oldW = part.width;
  const oldH = part.height;
  const newW = oldH;
  const newH = oldW;

  const minX = sheet.trimMargin;
  const minY = sheet.trimMargin;
  const maxX = Math.max(minX, sheet.sheetLength - sheet.trimMargin - newW);
  const maxY = Math.max(minY, sheet.sheetWidth - sheet.trimMargin - newH);

  const nextX = round1(Math.max(minX, Math.min(maxX, part.x)));
  const nextY = round1(Math.max(minY, Math.min(maxY, part.y)));

  // 90° CCW transform in CNC Y-up sheet coordinates: (lx, ly) -> (oldH - ly, lx)
  const mapPoint = (px: number, py: number) => {
    const lx = px - part.x;
    const ly = py - part.y;
    const nlx = oldH - ly;
    const nly = lx;
    return {
      x: round1(nextX + nlx),
      y: round1(nextY + nly),
    };
  };

  return {
    ...part,
    x: nextX,
    y: nextY,
    width: newW,
    height: newH,
    rotated: !part.rotated,
    ops: part.ops.map((op) => {
      const p1 = mapPoint(op.x, op.y);
      const p2 =
        op.x2 !== undefined && op.y2 !== undefined
          ? mapPoint(op.x2, op.y2)
          : undefined;
      return {
        ...op,
        x: p1.x,
        y: p1.y,
        x2: p2?.x,
        y2: p2?.y,
      };
    }),
    tabs: buildManualHoldingTabs(nextX, nextY, newW, newH, config),
    customContour: part.customContour
      ? part.customContour.map((pt) => mapPoint(pt.x, pt.y))
      : undefined,
  };
}

/**
 * Magnetic snap helper for manual dragging:
 * Snaps to sheet margins, adjacent parts (with kerf spacing), aligned edges, and 5mm grid.
 */
export function snapManualPosition(
  part: PlacedPanel,
  rawX: number,
  rawY: number,
  otherParts: PlacedPanel[],
  sheet: NestedSheet,
  kerf: number,
  snapEnabled: boolean,
): {x: number; y: number} {
  const margin = sheet.trimMargin;
  const maxX = Math.max(margin, sheet.sheetLength - margin - part.width);
  const maxY = Math.max(margin, sheet.sheetWidth - margin - part.height);

  let x = Math.max(0, Math.min(sheet.sheetLength - part.width, rawX));
  let y = Math.max(0, Math.min(sheet.sheetWidth - part.height, rawY));

  if (!snapEnabled) {
    return {x: round1(x), y: round1(y)};
  }

  const threshold = 16;
  const xCandidates: number[] = [margin, maxX];
  const yCandidates: number[] = [margin, maxY];

  for (const other of otherParts) {
    // Edge-to-edge with kerf gap + flush alignment
    xCandidates.push(
      other.x + other.width + kerf,
      other.x - part.width - kerf,
      other.x,
      other.x + other.width - part.width,
    );
    yCandidates.push(
      other.y + other.height + kerf,
      other.y - part.height - kerf,
      other.y,
      other.y + other.height - part.height,
    );
  }

  let bestX = x;
  let bestDx = threshold + 1;
  for (const cx of xCandidates) {
    const d = Math.abs(x - cx);
    if (d < bestDx) {
      bestDx = d;
      bestX = cx;
    }
  }
  x = bestDx <= threshold ? bestX : Math.round(x / 5) * 5;

  let bestY = y;
  let bestDy = threshold + 1;
  for (const cy of yCandidates) {
    const d = Math.abs(y - cy);
    if (d < bestDy) {
      bestDy = d;
      bestY = cy;
    }
  }
  y = bestDy <= threshold ? bestY : Math.round(y / 5) * 5;

  return {
    x: round1(Math.max(0, Math.min(sheet.sheetLength - part.width, x))),
    y: round1(Math.max(0, Math.min(sheet.sheetWidth - part.height, y))),
  };
}

/**
 * Detects overlapping parts (violating kerf clearance) or parts outside sheet trim margin.
 */
export function detectSheetCollisions(
  sheet: NestedSheet,
  kerf: number,
): Set<string> {
  const colliding = new Set<string>();
  const margin = sheet.trimMargin;
  const gap = Math.max(0, kerf - 0.5);

  for (let i = 0; i < sheet.placements.length; i++) {
    const a = sheet.placements[i];
    if (
      a.x < margin - 0.5 ||
      a.y < margin - 0.5 ||
      a.x + a.width > sheet.sheetLength - margin + 0.5 ||
      a.y + a.height > sheet.sheetWidth - margin + 0.5
    ) {
      colliding.add(a.panelId);
    }

    for (let j = i + 1; j < sheet.placements.length; j++) {
      const b = sheet.placements[j];
      const overlapX = a.x < b.x + b.width + gap && a.x + a.width + gap > b.x;
      const overlapY = a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;
      if (overlapX && overlapY) {
        colliding.add(a.panelId);
        colliding.add(b.panelId);
      }
    }
  }

  return colliding;
}

/**
 * Recomputes sheet area utilization & estimated CNC runtime after manual edits.
 */
export function recalculateSheetMetrics(
  sheet: NestedSheet,
  config: NestingConfig,
): NestedSheet {
  const usedAreaMm2 = sheet.placements.reduce(
    (s, p) => s + p.width * p.height,
    0,
  );
  const usableW = Math.max(1, sheet.sheetLength - 2 * sheet.trimMargin);
  const usableH = Math.max(1, sheet.sheetWidth - 2 * sheet.trimMargin);
  const totalUsableAreaMm2 = usableW * usableH;
  const utilizationPct =
    Math.round((usedAreaMm2 / totalUsableAreaMm2) * 1000) / 10;

  let cutLenMm = 0;
  let drillCount = 0;
  for (const p of sheet.placements) {
    cutLenMm += 2 * (p.width + p.height) * config.zPasses;
    for (const op of p.ops) {
      if (
        (op.kind === 'back_groove' || op.kind === 'led_groove') &&
        op.x2 !== undefined &&
        op.y2 !== undefined
      ) {
        cutLenMm += Math.hypot(op.x2 - op.x, op.y2 - op.y);
      } else {
        drillCount++;
      }
    }
  }

  const estimatedCutLengthM = Math.round((cutLenMm / 1000) * 10) / 10;
  const estimatedCncMinutes =
    Math.round(
      (cutLenMm / Math.max(800, config.cutFeedRate) + drillCount * 0.035 + 0.4) *
        10,
    ) / 10;

  return {
    ...sheet,
    usedAreaMm2,
    totalUsableAreaMm2,
    utilizationPct,
    estimatedCutLengthM,
    estimatedCncMinutes,
  };
}
