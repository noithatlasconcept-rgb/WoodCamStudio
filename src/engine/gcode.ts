import {DEFAULT_CAM_MACHINE_SETUP} from '../config/presets';
import {
  CamMachineSetup,
  CncLayerConfig,
  CncLayerKind,
  CncTool,
  HoldingTab2D,
  NestedOp2D,
  NestedSheet,
  NestingConfig,
  Panel,
  PlacedPanel,
} from '../types/cabinet';

function f(n: number): string {
  return n.toFixed(2);
}

/**
 * Strip Vietnamese diacritics for industrial CNC controllers that only accept ASCII comments.
 */
function toAsciiComment(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[()]/g, '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .trim();
}

export function mapOpToLayerKind(op: NestedOp2D): CncLayerKind {
  if (op.kind === 'back_groove' || op.kind === 'led_groove') return 'groove_back';
  if (op.kind === 'hinge_cup' || op.diameter >= 30) return 'drill_hinge';
  if (op.kind === 'rafix_housing' || (op.diameter >= 19 && op.diameter < 30)) {
    return 'drill_rafix';
  }
  if (
    op.kind === 'cam_housing' ||
    op.kind === 'cabineo_slot' ||
    (op.diameter >= 12 && op.diameter < 19)
  ) {
    return 'drill_cam';
  }
  if (
    op.kind === 'dowel' ||
    (op.kind === 'cam_bolt' && op.diameter >= 7.5) ||
    (op.diameter >= 7.5 && op.diameter < 12)
  ) {
    return 'drill_dowel';
  }
  return 'drill_small';
}

function renderTemplate(
  template: string,
  vars: Record<string, string | number>,
): string[] {
  let rendered = template;
  for (const [k, v] of Object.entries(vars)) {
    rendered = rendered.split(`{${k}}`).join(String(v));
  }
  return rendered.split('\n');
}

function resolveToolForLayer(
  layer: CncLayerConfig,
  tools: CncTool[],
  fallbackDia: number,
  config: NestingConfig,
): CncTool {
  const found = tools.find((t) => t.id === layer.toolId);
  if (found) return found;
  return (
    tools[0] ?? {
      id: 'fallback',
      toolNumber: 1,
      name: `Cutter D${fallbackDia}mm`,
      type: 'compression',
      diameter: fallbackDia,
      spindleRpm: config.spindleRpm,
      feedRate: config.cutFeedRate,
      plungeRate: config.plungeFeedRate,
      maxStepdown: 6,
      toolNotes: '',
    }
  );
}

function orderOpsNearestNeighbor<T extends {op: NestedOp2D}>(items: T[]): T[] {
  const remaining = [...items];
  const ordered: T[] = [];
  let cx = 0;
  let cy = 0;
  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < remaining.length; i++) {
      const d = Math.hypot(remaining[i].op.x - cx, remaining[i].op.y - cy);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const next = remaining.splice(bestIdx, 1)[0];
    ordered.push(next);
    cx = next.op.x;
    cy = next.op.y;
  }
  return ordered;
}

/**
 * Generates industrial ISO G-code (.nc/.tap) honoring:
 * 1. Custom Post-Processor Header, Tool Change & Footer templates
 * 2. Configured Tool Library (T#, diameter, RPM, Feed, Plunge & Tool Notes)
 * 3. Explicit CNC Layers executed strictly in user-defined layer.order
 * 4. KSU TSP order, Onion Skin, Multi-pass Z & Holding Tabs
 */
export function generateSheetGCode(
  sheet: NestedSheet,
  config: NestingConfig,
  camSetup: CamMachineSetup = DEFAULT_CAM_MACHINE_SETUP,
): string {
  const lines: string[] = [];
  const post = camSetup.post;
  const safeZ = config.safeZ;
  const homeZ = safeZ + 20;
  const rapidZ = 3.0;
  const programName = `SHEET_${sheet.sheetIndex}_${toAsciiComment(sheet.materialKey).toUpperCase()}`;
  const today = new Date().toISOString().slice(0, 10);

  // Collect operations grouped by explicit CncLayerKind
  const opsByLayer = new Map<
    CncLayerKind,
    {partCode: string; op: NestedOp2D}[]
  >();
  for (const part of sheet.placements) {
    for (const op of part.ops) {
      const kind = mapOpToLayerKind(op);
      const list = opsByLayer.get(kind);
      if (list) list.push({partCode: part.code, op});
      else opsByLayer.set(kind, [{partCode: part.code, op}]);
    }
  }

  const orderedLayers = [...camSetup.layers]
    .filter((l) => l.enabled)
    .sort((a, b) => a.order - b.order);

  // Determine which tools are actually active on this sheet
  const activeTools = new Map<string, CncTool>();
  for (const layer of orderedLayers) {
    const hasWork =
      layer.id === 'cut_profile'
        ? sheet.placements.length > 0
        : layer.id === 'cut_onion_skin'
          ? config.enableOnionSkin &&
            sheet.placements.some((p) => p.usesOnionSkin)
          : (opsByLayer.get(layer.id)?.length ?? 0) > 0;
    if (hasWork) {
      const tool = resolveToolForLayer(
        layer,
        camSetup.tools,
        config.toolDiameter,
        config,
      );
      activeTools.set(tool.id, tool);
    }
  }

  // 1. POST-PROCESSOR HEADER
  const baseVars: Record<string, string | number> = {
    MACHINE_NAME: toAsciiComment(post.machineName),
    PROGRAM_NAME: programName,
    SHEET_INDEX: sheet.sheetIndex,
    MATERIAL: toAsciiComment(sheet.materialLabel),
    THICKNESS: sheet.thickness,
    SHEET_LENGTH: sheet.sheetLength,
    SHEET_WIDTH: sheet.sheetWidth,
    PART_COUNT: sheet.placements.length,
    YIELD: sheet.utilizationPct,
    SAFE_Z: f(safeZ),
    HOME_Z: f(homeZ),
    DATE: today,
  };

  lines.push(...renderTemplate(post.headerTemplate, baseVars));

  // Optional Tool List & Tool Notes Summary Table in G-code Header
  if (post.includeToolNotesHeader && activeTools.size > 0) {
    lines.push('(=== DANH SACH DAO SU DUNG & TOOL NOTES ===)');
    const sortedUsed = [...activeTools.values()].sort(
      (a, b) => a.toolNumber - b.toolNumber,
    );
    for (const t of sortedUsed) {
      const note = t.toolNotes ? ` | NOTE: ${toAsciiComment(t.toolNotes)}` : '';
      lines.push(
        `(T${t.toolNumber}: ${toAsciiComment(t.name)} | D${t.diameter}mm | S${t.spindleRpm} | F${t.feedRate}${note})`,
      );
    }
    lines.push('(===========================================)');
  }
  lines.push('');

  const onionSkinLayerExecuted = orderedLayers.some(
    (l) =>
      l.id === 'cut_onion_skin' &&
      config.enableOnionSkin &&
      sheet.placements.some((p) => p.usesOnionSkin),
  );

  // 2. EXECUTE ENABLED LAYERS IN STRICT USER ORDER
  let stepIndex = 1;
  for (const layer of orderedLayers) {
    const tool = resolveToolForLayer(
      layer,
      camSetup.tools,
      config.toolDiameter,
      config,
    );

    const toolVars: Record<string, string | number> = {
      ...baseVars,
      LAYER_ORDER: stepIndex,
      LAYER_CODE: toAsciiComment(layer.layerCode),
      LAYER_LABEL: toAsciiComment(layer.label),
      TOOL_NUM: tool.toolNumber,
      TOOL_NAME: toAsciiComment(tool.name),
      TOOL_DIA: tool.diameter,
      TOOL_NOTE: toAsciiComment(tool.toolNotes || 'Khong co ghi chu'),
      RPM: tool.spindleRpm,
      FEED: tool.feedRate,
      PLUNGE: tool.plungeRate,
    };

    // --- A. DRILLING LAYERS ---
    if (
      layer.id === 'drill_small' ||
      layer.id === 'drill_dowel' ||
      layer.id === 'drill_cam' ||
      layer.id === 'drill_rafix' ||
      layer.id === 'drill_hinge'
    ) {
      const items = opsByLayer.get(layer.id) ?? [];
      if (items.length === 0) continue;

      const ordered = orderOpsNearestNeighbor(items);
      lines.push(...renderTemplate(post.toolChangeTemplate, toolVars));

      const isPeck = layer.strategy === 'peck_drill';
      const peckStep = Math.max(
        2,
        layer.peckDepthMm ?? tool.maxStepdown ?? 6,
      );

      for (const {partCode, op} of ordered) {
        lines.push(
          `(Part ${partCode} | ${layer.layerCode} | D${op.diameter} Z-${f(op.depth)})`,
        );
        lines.push(`G0 X${f(op.x)} Y${f(op.y)}`);
        lines.push(`G0 Z${f(rapidZ)}`);

        if (isPeck && op.depth > peckStep + 0.5) {
          let curZ = 0;
          while (curZ < op.depth - 0.01) {
            curZ = Math.min(op.depth, curZ + peckStep);
            lines.push(`G1 Z-${f(curZ)} F${tool.plungeRate}`);
            if (curZ < op.depth - 0.01) {
              lines.push(`G0 Z${f(rapidZ)} (Peck retract)`);
              lines.push(`G0 Z-${f(Math.max(0, curZ - 1.5))}`);
            }
          }
        } else {
          lines.push(`G1 Z-${f(op.depth)} F${tool.plungeRate}`);
        }
        lines.push(`G0 Z${f(safeZ)}`);
      }
      lines.push('');
      stepIndex++;
      continue;
    }

    // --- B. BACK & LED GROOVE LAYER ---
    if (layer.id === 'groove_back') {
      const grooves = opsByLayer.get('groove_back') ?? [];
      if (grooves.length === 0) continue;

      lines.push(...renderTemplate(post.toolChangeTemplate, toolVars));
      const passes = Math.max(1, Math.min(4, Math.round(layer.zPasses)));

      for (const {partCode, op} of grooves) {
        if (op.x2 === undefined || op.y2 === undefined) continue;
        const isLed = op.kind === 'led_groove';
        const tag = isLed ? 'LED Groove' : 'Groove';
        const dx = op.x2 - op.x;
        const dy = op.y2 - op.y;
        const len = Math.hypot(dx, dy);
        // Perpendicular unit vector for width stepover when LED groove is wider than tool diameter
        const nx = len > 0.01 ? -dy / len : 0;
        const ny = len > 0.01 ? dx / len : 1;
        const halfExtra = Math.max(0, (op.diameter - tool.diameter) / 2);
        const offsets: number[] = [];
        if (halfExtra > 0.25) {
          const stepover = Math.max(1, tool.diameter * 0.72);
          const steps = Math.max(1, Math.ceil((halfExtra * 2) / stepover));
          for (let s = 0; s <= steps; s++) {
            offsets.push(-halfExtra + (halfExtra * 2 * s) / steps);
          }
        } else {
          offsets.push(0);
        }

        lines.push(
          `(${tag} ${partCode} | ${layer.layerCode} | W=${op.diameter} D=${op.depth} | ${passes}z x ${offsets.length}w pass)`,
        );
        for (const off of offsets) {
          const sx = op.x + nx * off;
          const sy = op.y + ny * off;
          const ex = op.x2 + nx * off;
          const ey = op.y2 + ny * off;
          lines.push(`G0 X${f(sx)} Y${f(sy)}`);
          lines.push(`G0 Z${f(rapidZ)}`);
          for (let p = 1; p <= passes; p++) {
            const zVal = -((op.depth / passes) * p);
            const forward = p % 2 === 1;
            lines.push(`G1 Z${f(zVal)} F${tool.plungeRate}`);
            lines.push(
              `G1 X${f(forward ? ex : sx)} Y${f(forward ? ey : sy)} F${tool.feedRate}`,
            );
          }
          lines.push(`G0 Z${f(safeZ)}`);
        }
      }
      lines.push('');
      stepIndex++;
      continue;
    }

    // --- C. ONION SKIN PRE-CUT LAYER (Small Parts) ---
    if (layer.id === 'cut_onion_skin') {
      if (!config.enableOnionSkin) continue;
      const smallParts = [...sheet.placements]
        .filter((p) => p.usesOnionSkin)
        .sort((a, b) => a.cutOrder - b.cutOrder);
      if (smallParts.length === 0) continue;

      lines.push(...renderTemplate(post.toolChangeTemplate, toolVars));
      const offset = computeStrategyOffset(layer.strategy, tool.diameter / 2);
      const skinDepth = Math.max(1, sheet.thickness - config.onionSkinThickness);
      const passes = Math.max(1, Math.min(5, Math.round(layer.zPasses)));

      for (const part of smallParts) {
        emitPartContour(
          lines,
          part,
          offset,
          Array.from(
            {length: passes},
            (_, i) => -((skinDepth / passes) * (i + 1)),
          ),
          false,
          0,
          tool.feedRate,
          tool.plungeRate,
          safeZ,
          rapidZ,
          `ONION SKIN ${config.onionSkinThickness}mm`,
        );
      }
      lines.push('');
      stepIndex++;
      continue;
    }

    // --- D. FULL PERIMETER PROFILE CUT LAYER ---
    if (layer.id === 'cut_profile') {
      if (sheet.placements.length === 0) continue;

      lines.push(...renderTemplate(post.toolChangeTemplate, toolVars));
      const offset = computeStrategyOffset(layer.strategy, tool.diameter / 2);
      const overcut = layer.overcutMm ?? config.spoilboardOvercut;
      const totalCutDepth = sheet.thickness + overcut;
      const passes = Math.max(
        1,
        Math.min(6, Math.round(layer.zPasses || config.zPasses)),
      );
      const tabZ = -Math.max(0.5, sheet.thickness - config.tabHeight);

      const orderedParts = [...sheet.placements].sort(
        (a, b) => a.cutOrder - b.cutOrder,
      );

      for (const part of orderedParts) {
        const passDepths: number[] = [];
        if (part.usesOnionSkin && onionSkinLayerExecuted) {
          // Already pre-cut by CAT_ONION_SKIN layer -> final clean peel-through pass only!
          passDepths.push(-totalCutDepth);
        } else if (part.usesOnionSkin && config.enableOnionSkin && passes >= 2) {
          const skinDepth = Math.max(
            1,
            sheet.thickness - config.onionSkinThickness,
          );
          for (let p = 1; p < passes; p++) {
            passDepths.push(-((skinDepth / (passes - 1)) * p));
          }
          passDepths.push(-totalCutDepth);
        } else {
          for (let p = 1; p <= passes; p++) {
            passDepths.push(
              -Math.min(totalCutDepth, (totalCutDepth / passes) * p),
            );
          }
        }

        const useTabs = config.enableTabs && part.tabs.length > 0;
        emitPartContour(
          lines,
          part,
          offset,
          passDepths,
          useTabs,
          tabZ,
          tool.feedRate,
          tool.plungeRate,
          safeZ,
          rapidZ,
          part.usesOnionSkin && onionSkinLayerExecuted
            ? 'FINAL PEEL PASS'
            : layer.layerCode,
        );
      }
      lines.push('');
      stepIndex++;
    }
  }

  // 3. POST-PROCESSOR FOOTER
  lines.push(...renderTemplate(post.footerTemplate, baseVars));

  if (post.includeLineNumbers) {
    let n = 10;
    return lines
      .map((line) => {
        const trimmed = line.trim();
        if (!trimmed || trimmed === '%' || trimmed.startsWith('(')) {
          return line;
        }
        const numbered = `N${n} ${line}`;
        n += 10;
        return numbered;
      })
      .join('\n');
  }

  return lines.join('\n');
}

function computeStrategyOffset(
  strategy: CncLayerConfig['strategy'],
  toolRadius: number,
): number {
  if (strategy === 'outside') return toolRadius;
  if (strategy === 'inside') return -toolRadius;
  return 0;
}

function emitPartContour(
  lines: string[],
  part: PlacedPanel,
  offset: number,
  passDepths: number[],
  useTabsOnFinal: boolean,
  tabZ: number,
  cutFeed: number,
  plungeFeed: number,
  safeZ: number,
  rapidZ: number,
  tag: string,
): void {
  // If the panel has a custom geometric contour, trace its exact closed polygon
  if (part.customContour && part.customContour.length >= 3) {
    const pts = part.customContour;
    lines.push(
      `(#${part.cutOrder} Part ${part.code}: ${toAsciiComment(part.name)} | CUSTOM CONTOUR ${pts.length} PTS [${tag}])`,
    );
    lines.push(`G0 X${f(pts[0].x)} Y${f(pts[0].y)}`);
    lines.push(`G0 Z${f(rapidZ)}`);
    for (let idx = 0; idx < passDepths.length; idx++) {
      const targetZ = passDepths[idx];
      lines.push(`(Pass ${idx + 1}/${passDepths.length} Z=${f(targetZ)} CUSTOM PROFILE)`);
      lines.push(`G1 Z${f(targetZ)} F${plungeFeed}`);
      for (let k = 1; k < pts.length; k++) {
        lines.push(`G1 X${f(pts[k].x)} Y${f(pts[k].y)} F${cutFeed}`);
      }
      lines.push(`G1 X${f(pts[0].x)} Y${f(pts[0].y)} F${cutFeed}`);
    }
    lines.push(`G0 Z${f(safeZ)}`);
    return;
  }

  const x0 = part.x - offset;
  const y0 = part.y - offset;
  const x1 = part.x + part.width + offset;
  const y1 = part.y + part.height + offset;

  lines.push(
    `(#${part.cutOrder} Part ${part.code}: ${toAsciiComment(part.name)} | ${part.cutLength}x${part.cutWidth}${part.rotated ? ' [ROT 90]' : ''} [${tag}])`,
  );
  lines.push(`G0 X${f(x0)} Y${f(y0)}`);
  lines.push(`G0 Z${f(rapidZ)}`);

  for (let idx = 0; idx < passDepths.length; idx++) {
    const targetZ = passDepths[idx];
    const isFinalPass = idx === passDepths.length - 1;
    const activeTabs = isFinalPass && useTabsOnFinal;

    lines.push(
      `(Pass ${idx + 1}/${passDepths.length} Z=${f(targetZ)}${activeTabs ? ' WITH HOLDING TABS' : ''})`,
    );
    lines.push(`G1 Z${f(targetZ)} F${plungeFeed}`);

    emitEdgeWithTabs(
      lines,
      x0,
      y0,
      x1,
      y0,
      activeTabs ? part.tabs.filter((t) => t.edge === 'bottom') : [],
      targetZ,
      tabZ,
      cutFeed,
      plungeFeed,
    );
    emitEdgeWithTabs(
      lines,
      x1,
      y0,
      x1,
      y1,
      activeTabs ? part.tabs.filter((t) => t.edge === 'right') : [],
      targetZ,
      tabZ,
      cutFeed,
      plungeFeed,
    );
    emitEdgeWithTabs(
      lines,
      x1,
      y1,
      x0,
      y1,
      activeTabs ? part.tabs.filter((t) => t.edge === 'top') : [],
      targetZ,
      tabZ,
      cutFeed,
      plungeFeed,
    );
    emitEdgeWithTabs(
      lines,
      x0,
      y1,
      x0,
      y0,
      activeTabs ? part.tabs.filter((t) => t.edge === 'left') : [],
      targetZ,
      tabZ,
      cutFeed,
      plungeFeed,
    );
  }

  lines.push(`G0 Z${f(safeZ)}`);
}

function emitEdgeWithTabs(
  lines: string[],
  sx: number,
  sy: number,
  ex: number,
  ey: number,
  tabs: HoldingTab2D[],
  cutZ: number,
  tabZ: number,
  cutFeed: number,
  plungeFeed: number,
): void {
  if (tabs.length === 0) {
    lines.push(`G1 X${f(ex)} Y${f(ey)} F${cutFeed}`);
    return;
  }

  const dx = ex - sx;
  const dy = ey - sy;
  const edgeLen = Math.hypot(dx, dy);
  if (edgeLen < 1) return;

  const intervals = tabs
    .map((tab) => {
      const mx = (tab.x1 + tab.x2) / 2;
      const my = (tab.y1 + tab.y2) / 2;
      const halfSpan = Math.hypot(tab.x2 - tab.x1, tab.y2 - tab.y1) / 2;
      const tMid = ((mx - sx) * dx + (my - sy) * dy) / (edgeLen * edgeLen);
      const dt = halfSpan / edgeLen;
      return {
        t0: Math.max(0.05, tMid - dt),
        t1: Math.min(0.95, tMid + dt),
      };
    })
    .filter((iv) => iv.t1 > iv.t0)
    .sort((a, b) => a.t0 - b.t0);

  for (const iv of intervals) {
    const px0 = sx + dx * iv.t0;
    const py0 = sy + dy * iv.t0;
    const px1 = sx + dx * iv.t1;
    const py1 = sy + dy * iv.t1;

    lines.push(`G1 X${f(px0)} Y${f(py0)} F${cutFeed}`);
    lines.push(`G1 Z${f(tabZ)} F${plungeFeed} (Lift over Holding Tab)`);
    lines.push(`G1 X${f(px1)} Y${f(py1)} F${cutFeed}`);
    lines.push(`G1 Z${f(cutZ)} F${plungeFeed} (Plunge after Tab)`);
  }

  lines.push(`G1 X${f(ex)} Y${f(ey)} F${cutFeed}`);
}

/**
 * Exports 2D DXF using the exact configured CNC Layer Codes (skipping disabled layers).
 */
export function generateSheetDXF(
  sheet: NestedSheet,
  camSetup: CamMachineSetup = DEFAULT_CAM_MACHINE_SETUP,
): string {
  const out: string[] = ['0', 'SECTION', '2', 'ENTITIES'];
  const layerMap = new Map(camSetup.layers.map((l) => [l.id, l]));

  const addLine = (
    layer: string,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
  ) => {
    out.push(
      '0',
      'LINE',
      '8',
      layer,
      '10',
      f(x1),
      '20',
      f(y1),
      '30',
      '0.0',
      '11',
      f(x2),
      '21',
      f(y2),
      '31',
      '0.0',
    );
  };

  const addRect = (layer: string, x: number, y: number, w: number, h: number) => {
    addLine(layer, x, y, x + w, y);
    addLine(layer, x + w, y, x + w, y + h);
    addLine(layer, x + w, y + h, x, y + h);
    addLine(layer, x, y + h, x, y);
  };

  const addCircle = (layer: string, cx: number, cy: number, r: number) => {
    out.push(
      '0',
      'CIRCLE',
      '8',
      layer,
      '10',
      f(cx),
      '20',
      f(cy),
      '30',
      '0.0',
      '40',
      f(r),
    );
  };

  addRect('SHEET_BORDER', 0, 0, sheet.sheetLength, sheet.sheetWidth);
  addRect(
    'TRIM_MARGIN',
    sheet.trimMargin,
    sheet.trimMargin,
    sheet.sheetLength - 2 * sheet.trimMargin,
    sheet.sheetWidth - 2 * sheet.trimMargin,
  );

  for (const off of sheet.usableOffcuts) {
    addRect('USABLE_OFFCUT', off.x, off.y, off.width, off.height);
  }

  const profileLayer = layerMap.get('cut_profile');
  const onionLayer = layerMap.get('cut_onion_skin');

  const addPartOutline = (layer: string, part: PlacedPanel) => {
    if (part.customContour && part.customContour.length >= 3) {
      const pts = part.customContour;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        addLine(layer, a.x, a.y, b.x, b.y);
      }
    } else {
      addRect(layer, part.x, part.y, part.width, part.height);
    }
  };

  for (const part of sheet.placements) {
    if (part.usesOnionSkin && onionLayer?.enabled) {
      addPartOutline(onionLayer.layerCode, part);
    }
    if (!profileLayer || profileLayer.enabled) {
      addPartOutline(profileLayer?.layerCode ?? 'CAT_CHU_VI', part);
    }

    for (const op of part.ops) {
      const lKind = mapOpToLayerKind(op);
      const lCfg = layerMap.get(lKind);
      if (lCfg && !lCfg.enabled) continue;
      const layerName = lCfg?.layerCode ?? `DRILL_D${op.diameter}`;

      if (
        (op.kind === 'back_groove' || op.kind === 'led_groove') &&
        op.x2 !== undefined &&
        op.y2 !== undefined
      ) {
        const grooveLayer =
          op.kind === 'led_groove'
            ? `PHAY_LED_W${Math.round(op.diameter)}_D${Math.round(op.depth)}`
            : layerName;
        addLine(grooveLayer, op.x, op.y, op.x2, op.y2);
      } else {
        addCircle(layerName, op.x, op.y, op.diameter / 2);
      }
    }
  }

  out.push('0', 'ENDSEC', '0', 'EOF');
  return out.join('\n');
}

export function generateCutListCSV(panels: Panel[]): string {
  const header = [
    'Ma Tem',
    'Module',
    'Ten Chi Tiet',
    'Vat Lieu',
    'Day (mm)',
    'Dai Thanh Pham (mm)',
    'Rong Thanh Pham (mm)',
    'Nep Tren',
    'Nep Duoi',
    'Nep Trai',
    'Nep Phai',
    'Dai Cat Phoi (mm)',
    'Rong Cat Phoi (mm)',
    'Van Go',
  ].join(',');

  const rows = panels.map((p) =>
    [
      p.code,
      `"${p.moduleCode} - ${p.moduleLabel}"`,
      `"${p.name}"`,
      `"${p.materialLabel}"`,
      p.thickness,
      p.finishedLength,
      p.finishedWidth,
      p.edgeBanding.top,
      p.edgeBanding.bottom,
      p.edgeBanding.left,
      p.edgeBanding.right,
      p.cutLength,
      p.cutWidth,
      p.hasGrain ? 'Khoa van doc' : 'Tu do',
    ].join(','),
  );

  return '\uFEFF' + [header, ...rows].join('\n');
}
