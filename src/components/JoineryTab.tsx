import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  Layers,
  Link2,
  Pencil,
  Play,
  Plus,
  Printer,
  Scissors,
  Trash2,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import {JOINERY_CONNECTORS} from '../config/presets';
import {
  computeSystemBOM,
  formatVnd,
  generateBOMCSV,
  generateLabelsCSV,
} from '../engine/bom';
import {detectJoinablePairs} from '../engine/notches';
import {
  AuditIssue,
  BuiltinJoineryConnectorType,
  CabinetModule,
  CustomConnectorDef,
  JoineryConnectorType,
  JoineryRules,
  JoineryVisibility,
  MachiningOp,
  ManualJoineryOp,
  NestingResult,
  NotchCornerRelief,
  Panel,
  ProjectDeclaration,
} from '../types/cabinet';
import {downloadTextFile} from './NestingTab';
import {NumericInput} from './NumericInput';

type JoinerySubTab = 'connectors' | 'labels' | 'bom';

interface JoineryTabProps {
  project: ProjectDeclaration;
  onOpenProjectCatalog: () => void;
  modules: CabinetModule[];
  panels: Panel[];
  ops: MachiningOp[];
  joineryRules: JoineryRules;
  onChangeJoineryRules: (next: JoineryRules) => void;
  auditIssues: AuditIssue[];
  nestingResult: NestingResult | null;
  isComputing: boolean;
  showJoinery3D: boolean;
  onToggleJoinery3D: (val: boolean) => void;
  xrayMode: boolean;
  onToggleXray: (val: boolean) => void;
  visibility: JoineryVisibility;
  onChangeVisibility: (next: JoineryVisibility) => void;
  selectedPanelId: string | null;
  selectedPanelIds: string[];
  multiSelectMode: boolean;
  onToggleMultiSelectMode: () => void;
  onToggleSelectPanelId: (panelId: string) => void;
  onClearSelectedPanels: () => void;
  onApplyManualNotchToSelected: (
    panelIds: string[],
    cornerRelief: NotchCornerRelief,
    toolDiameterMm: number,
    clearanceMm: number,
  ) => {created: number; totalPairs: number};
  onRemoveManualNotchPair: (moduleId: string, pairId: string) => void;
  onApplyTargetedJoineryToSelected: (
    panelIds: string[],
    connector: JoineryConnectorType,
  ) => {created: number; totalPairs: number};
  onRemoveTargetedJoint: (jointId: string) => void;
  onSelectPanel: (panelId: string | null, moduleId?: string) => void;
  attachedJoineryByModule: Record<
    string,
    {
      ops: MachiningOp[];
      connectorLabel: string;
      stale: boolean;
    }
  >;
  joineryTargetModuleIds: string[];
  onChangeJoineryTargetModuleIds: (ids: string[]) => void;
  onRunJoineryForModules: (moduleIds: string[]) => void;
  onClearJoineryForModules: (moduleIds: string[]) => void;
}

const CONNECTOR_COLOR_SWATCHES = [
  '#0891B2', // Cyan
  '#7C3AED', // Violet
  '#EA580C', // Orange
  '#059669', // Emerald
  '#DB2777', // Pink
  '#2563EB', // Blue
];

function createEmptyConnectorDraft(existingCount: number): CustomConnectorDef {
  const num = existingCount + 1;
  return {
    id: `custom_conn_${Date.now()}_${num}`,
    code: `TC-${String(num).padStart(2, '0')}`,
    label: `Liên kết tùy chọn #${num}`,
    description: 'Khoan mặt + bắt hồi + chốt định vị',
    colorHex: CONNECTOR_COLOR_SWATCHES[(num - 1) % CONNECTOR_COLOR_SWATCHES.length],
    faceBoreEnabled: true,
    faceBoreDia: 15,
    faceBoreDepth: 13.5,
    faceBoreSetback: 34,
    faceBoreCount: 1,
    faceBorePitch: 16,
    sideBoreEnabled: true,
    sideBoreDia: 8,
    sideBoreDepth: 11,
    dowelEnabled: true,
    dowelDia: 8,
    dowelDepth: 12,
    dowelOffset: 32,
    dowelSymmetric: false,
    unitPriceVnd: 5500,
  };
}

function describeCustomConnector(def: CustomConnectorDef): string {
  const parts: string[] = [];
  if (def.faceBoreEnabled) {
    const countPrefix = def.faceBoreCount > 1 ? `${def.faceBoreCount}×` : '';
    parts.push(
      `Mặt ${countPrefix}Ø${def.faceBoreDia}×${def.faceBoreDepth}mm (lùi ${def.faceBoreSetback}mm)`,
    );
  }
  if (def.sideBoreEnabled) {
    parts.push(`Hồi Ø${def.sideBoreDia}×${def.sideBoreDepth}mm`);
  }
  if (def.dowelEnabled) {
    parts.push(
      `${def.dowelSymmetric ? '2 chốt' : '1 chốt'} Ø${def.dowelDia} cách ${def.dowelOffset}mm`,
    );
  }
  return parts.length > 0 ? parts.join(' + ') : 'Chưa bật lỗ khoan';
}

/**
 * Live 2D Cross-Section SVG Diagram of a Custom Joinery Connector
 */
function CustomConnectorDiagram({def}: {def: CustomConnectorDef}) {
  const accent = def.colorHex || '#0891B2';
  const count = Math.max(1, Math.min(3, Math.round(def.faceBoreCount)));
  const scale = 1.65; // px per mm
  const sidePanelX = 24;
  const sidePanelW = 28;
  const horizStartX = sidePanelX + sidePanelW;
  const horizY = 38;
  const horizH = 28;

  const boreCenters: number[] = [];
  if (def.faceBoreEnabled) {
    for (let i = 0; i < count; i++) {
      const mmFromEdge = def.faceBoreSetback + i * def.faceBorePitch;
      boreCenters.push(Math.min(256, horizStartX + mmFromEdge * scale));
    }
  }

  return (
    <div className="rounded-md border border-white/[0.08] bg-[#10141E] p-2">
      <div className="mb-1 flex items-center justify-between text-[10px] text-slate-400">
        <span className="font-semibold text-slate-500">
          Sơ đồ mặt cắt liên kết (tỉ lệ trực quan)
        </span>
        <span className="font-mono">{def.code}</span>
      </div>
      <svg
        viewBox="0 0 280 96"
        className="h-24 w-full rounded border border-white/[0.08] bg-[#141822]"
      >
        {/* Side / vertical receiving panel */}
        <rect
          x={sidePanelX}
          y={8}
          width={sidePanelW}
          height={80}
          fill="#1E2638"
          stroke="#64748B"
          strokeWidth={1.2}
        />
        <text
          x={sidePanelX + sidePanelW / 2}
          y={20}
          textAnchor="middle"
          fontSize="8"
          fill="#94A3B8"
          fontWeight="600"
        >
          Hồi
        </text>

        {/* Horizontal / abutting panel */}
        <rect
          x={horizStartX}
          y={horizY}
          width={215}
          height={horizH}
          fill="#182030"
          stroke="#64748B"
          strokeWidth={1.2}
        />
        <text
          x={258}
          y={horizY + 17}
          textAnchor="end"
          fontSize="8"
          fill="#94A3B8"
          fontWeight="600"
        >
          Nóc / Đáy / Đợt
        </text>

        {/* Side bore & bolt */}
        {def.sideBoreEnabled && (
          <g>
            <rect
              x={sidePanelX + sidePanelW - Math.min(24, def.sideBoreDepth * 1.4)}
              y={horizY + horizH / 2 - Math.max(3, Math.min(8, def.sideBoreDia * 0.45))}
              width={Math.min(24, def.sideBoreDepth * 1.4)}
              height={Math.max(6, Math.min(16, def.sideBoreDia * 0.9))}
              fill="#F59E0B"
              opacity={0.9}
              rx={1}
            />
            {def.faceBoreEnabled && boreCenters.length > 0 && (
              <line
                x1={sidePanelX + sidePanelW}
                y1={horizY + horizH / 2}
                x2={boreCenters[0]}
                y2={horizY + horizH / 2}
                stroke="#D97706"
                strokeWidth={2.2}
                strokeDasharray="3 2"
              />
            )}
          </g>
        )}

        {/* Face bores on horizontal panel */}
        {boreCenters.map((cx, idx) => {
          const r = Math.max(4.5, Math.min(11, def.faceBoreDia * 0.52));
          const depthH = Math.max(6, Math.min(horizH - 3, def.faceBoreDepth * 1.35));
          return (
            <g key={idx}>
              <rect
                x={cx - r}
                y={horizY + horizH - depthH}
                width={r * 2}
                height={depthH}
                fill={accent}
                opacity={0.85}
                rx={1.5}
              />
              <circle
                cx={cx}
                cy={horizY + horizH / 2}
                r={2}
                fill="#FFFFFF"
              />
            </g>
          );
        })}

        {/* Companion Dowel indicator */}
        {def.dowelEnabled && (
          <g>
            <rect
              x={sidePanelX + sidePanelW - 14}
              y={horizY - 12}
              width={32}
              height={7}
              fill="#2563EB"
              opacity={0.85}
              rx={2}
            />
            <text
              x={sidePanelX + sidePanelW + 24}
              y={horizY - 6}
              fontSize="7.5"
              fill="#60A5FA"
              fontWeight="600"
            >
              {def.dowelSymmetric ? '2×' : '1×'} Chốt Ø{def.dowelDia} (±
              {def.dowelOffset}mm)
            </text>
          </g>
        )}

        {/* Setback dimension callout */}
        {def.faceBoreEnabled && boreCenters.length > 0 && (
          <g>
            <line
              x1={horizStartX}
              y1={horizY + horizH + 14}
              x2={boreCenters[0]}
              y2={horizY + horizH + 14}
              stroke="#CBD5E1"
              strokeWidth={1}
            />
            <line
              x1={horizStartX}
              y1={horizY + horizH + 10}
              x2={horizStartX}
              y2={horizY + horizH + 18}
              stroke="#CBD5E1"
              strokeWidth={1}
            />
            <line
              x1={boreCenters[0]}
              y1={horizY + horizH + 10}
              x2={boreCenters[0]}
              y2={horizY + horizH + 18}
              stroke="#CBD5E1"
              strokeWidth={1}
            />
            <text
              x={(horizStartX + boreCenters[0]) / 2}
              y={horizY + horizH + 25}
              textAnchor="middle"
              fontSize="8"
              fontFamily="monospace"
              fill="#E2E8F0"
              fontWeight="600"
            >
              {def.faceBoreSetback}mm
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}

/**
 * Deterministic crisp SVG barcode lines for CNC shop labels
 */
function MiniBarcodeSvg({code}: {code: string}) {
  const bars: {x: number; w: number}[] = [];
  let cursor = 0;
  for (let i = 0; i < code.length; i++) {
    const ch = code.charCodeAt(i);
    const w1 = (ch % 2) + 1;
    const g1 = ((ch >> 1) % 2) + 1;
    const w2 = ((ch >> 2) % 3) + 1;
    bars.push({x: cursor, w: w1});
    cursor += w1 + g1;
    bars.push({x: cursor, w: w2});
    cursor += w2 + 1.5;
  }
  const totalW = Math.max(40, cursor);
  return (
    <svg
      viewBox={`0 0 ${totalW} 14`}
      className="h-3.5 w-24 shrink-0"
      aria-hidden="true"
    >
      {bars.map((b, i) => (
        <rect key={i} x={b.x} y={0} width={b.w} height={14} fill="#E2E8F0" />
      ))}
    </svg>
  );
}

export const JoineryTab: React.FC<JoineryTabProps> = ({
  project,
  onOpenProjectCatalog,
  modules,
  panels,
  ops,
  joineryRules,
  onChangeJoineryRules,
  auditIssues,
  nestingResult,
  isComputing,
  showJoinery3D,
  onToggleJoinery3D,
  xrayMode,
  onToggleXray,
  visibility,
  onChangeVisibility,
  selectedPanelId,
  selectedPanelIds,
  multiSelectMode,
  onToggleMultiSelectMode,
  onToggleSelectPanelId,
  onClearSelectedPanels,
  onApplyManualNotchToSelected,
  onRemoveManualNotchPair,
  onApplyTargetedJoineryToSelected,
  onRemoveTargetedJoint,
  onSelectPanel,
  attachedJoineryByModule,
  joineryTargetModuleIds,
  onChangeJoineryTargetModuleIds,
  onRunJoineryForModules,
  onClearJoineryForModules,
}) => {
  const validTargetModuleIds = useMemo(
    () =>
      joineryTargetModuleIds.filter((id) => modules.some((m) => m.id === id)),
    [joineryTargetModuleIds, modules],
  );
  const selectedTargetsAttachedCount = useMemo(
    () =>
      validTargetModuleIds.filter(
        (id) => Boolean(attachedJoineryByModule[id]?.ops.length),
      ).length,
    [validTargetModuleIds, attachedJoineryByModule],
  );
  const panelCountByModule = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of panels) {
      map.set(p.moduleId, (map.get(p.moduleId) ?? 0) + 1);
    }
    return map;
  }, [panels]);
  const toggleTargetModule = (id: string) => {
    if (validTargetModuleIds.includes(id)) {
      onChangeJoineryTargetModuleIds(
        validTargetModuleIds.filter((x) => x !== id),
      );
    } else {
      onChangeJoineryTargetModuleIds([...validTargetModuleIds, id]);
    }
  };
  const [subTab, setSubTab] = useState<JoinerySubTab>('connectors');
  const [labelPrefix, setLabelPrefix] = useState('WC-');
  const [labelSize, setLabelSize] = useState<'70x40' | '60x40' | '50x30'>('70x40');
  const [labelModuleFilter, setLabelModuleFilter] = useState<string>('all');

  // Custom connector builder form state
  const [editingConnector, setEditingConnector] =
    useState<CustomConnectorDef | null>(null);
  const [isNewConnector, setIsNewConnector] = useState(false);

  // Manual per-panel custom drill hole form state
  const [manualLabel, setManualLabel] = useState('Lỗ tùy chọn Ø8');
  const [manualX, setManualX] = useState(100);
  const [manualY, setManualY] = useState(100);
  const [manualDia, setManualDia] = useState(8);
  const [manualDepth, setManualDepth] = useState(12);
  const [showAddManualHole, setShowAddManualHole] = useState(false);

  const customConnectors = joineryRules.customConnectors ?? [];
  const manualOps = joineryRules.manualOps ?? [];
  const targetedJoints = joineryRules.targetedJoints ?? [];

  // Multi-panel targeted joinery & interlocking notch UI state
  const [pickerModuleId, setPickerModuleId] = useState<string>('');
  const [targetedConnector, setTargetedConnector] =
    useState<JoineryConnectorType>(joineryRules.carcassConnector);
  const [notchRelief, setNotchRelief] = useState<NotchCornerRelief>('dogbone');
  const [notchToolDia, setNotchToolDia] = useState<number>(6);
  const [notchClearance, setNotchClearance] = useState<number>(0.4);
  const [multiFeedback, setMultiFeedback] = useState<string | null>(null);
  const [showPanelChecklist, setShowPanelChecklist] = useState(false);

  const selectedPanelsList = useMemo(() => {
    const byId = new Map(panels.map((p) => [p.id, p]));
    return selectedPanelIds
      .map((id) => byId.get(id))
      .filter((p): p is Panel => Boolean(p));
  }, [panels, selectedPanelIds]);

  const detectedMultiPairs = useMemo(
    () =>
      selectedPanelsList.length >= 2
        ? detectJoinablePairs(selectedPanelsList)
        : [],
    [selectedPanelsList],
  );

  const effectivePickerModuleId = useMemo(() => {
    if (pickerModuleId && modules.some((m) => m.id === pickerModuleId)) {
      return pickerModuleId;
    }
    if (selectedPanelsList[0]) return selectedPanelsList[0].moduleId;
    return modules[0]?.id ?? '';
  }, [pickerModuleId, modules, selectedPanelsList]);

  const pickerPanels = useMemo(
    () => panels.filter((p) => p.moduleId === effectivePickerModuleId),
    [panels, effectivePickerModuleId],
  );

  const allManualNotchEntries = useMemo(() => {
    const list: {
      moduleId: string;
      moduleCode: string;
      pairId: string;
      labelA: string;
      labelB: string;
      relief: NotchCornerRelief;
      toolDia: number;
      modeLabel: string;
    }[] = [];
    const panelByKey = new Map(
      panels.map((p) => [`${p.moduleId}::${p.localId}`, p]),
    );
    for (const m of modules) {
      for (const np of m.manualNotchPairs ?? []) {
        const pA = panelByKey.get(`${m.id}::${np.panelALocalId}`);
        const pB = panelByKey.get(`${m.id}::${np.panelBLocalId}`);
        list.push({
          moduleId: m.id,
          moduleCode: m.code,
          pairId: np.id,
          labelA: pA ? `${pA.code} (${pA.name})` : np.panelALocalId,
          labelB: pB ? `${pB.code} (${pB.name})` : np.panelBLocalId,
          relief: np.cornerRelief,
          toolDia: np.toolDiameterMm,
          modeLabel:
            np.mode === 'half_lap' ? 'Khấu giao 50/50' : 'Khấu âm dương T',
        });
      }
    }
    return list;
  }, [modules, panels]);

  const sheetIndexByPanelId = useMemo(() => {
    const map = new Map<string, number>();
    if (nestingResult) {
      for (const s of nestingResult.sheets) {
        for (const pl of s.placements) {
          map.set(pl.panelId, s.sheetIndex);
        }
      }
    }
    return map;
  }, [nestingResult]);

  const bom = useMemo(
    () =>
      computeSystemBOM(
        modules,
        panels,
        ops,
        nestingResult,
        project,
        customConnectors,
      ),
    [modules, panels, ops, nestingResult, project, customConnectors],
  );

  const counts = useMemo(() => {
    let cam = 0;
    let dowel = 0;
    let hinge = 0;
    let groove = 0;
    let slide = 0;
    let other = 0;
    for (const op of ops) {
      if (op.kind === 'cam_housing' || op.kind === 'cam_bolt') cam++;
      else if (op.kind === 'dowel') dowel++;
      else if (op.kind === 'hinge_cup' || op.kind === 'hinge_plate') hinge++;
      else if (op.kind === 'back_groove') groove++;
      else if (op.kind === 'slide_hole') slide++;
      else other++;
    }
    return {cam, dowel, hinge, groove, slide, other};
  }, [ops]);

  const errorCount = auditIssues.filter((i) => i.severity === 'error').length;
  const warnCount = auditIssues.filter((i) => i.severity === 'warning').length;

  const selectedPanel = panels.find((p) => p.id === selectedPanelId) ?? null;
  const selectedPanelOps = useMemo(
    () => (selectedPanelId ? ops.filter((o) => o.panelId === selectedPanelId) : []),
    [ops, selectedPanelId],
  );

  const selectedPanelManualOps = useMemo(() => {
    if (!selectedPanel) return [];
    return manualOps.filter(
      (m) =>
        m.moduleId === selectedPanel.moduleId &&
        m.panelLocalId === selectedPanel.localId,
    );
  }, [manualOps, selectedPanel]);

  const filteredLabelPanels = useMemo(
    () =>
      labelModuleFilter === 'all'
        ? panels
        : panels.filter((p) => p.moduleId === labelModuleFilter),
    [panels, labelModuleFilter],
  );

  // Safe spec resolution for both built-in and custom connectors
  const activeCarcassSpec = useMemo(() => {
    const builtin =
      JOINERY_CONNECTORS[
        joineryRules.carcassConnector as BuiltinJoineryConnectorType
      ];
    if (builtin) return builtin.spec;
    const custom = customConnectors.find(
      (c) => c.id === joineryRules.carcassConnector,
    );
    if (custom) {
      return `${custom.code} · ${describeCustomConnector(custom)}`;
    }
    return 'Liên kết tùy chọn';
  }, [joineryRules.carcassConnector, customConnectors]);

  const handleOpenCreateConnector = () => {
    setEditingConnector(createEmptyConnectorDraft(customConnectors.length));
    setIsNewConnector(true);
  };

  const handleOpenEditConnector = (def: CustomConnectorDef) => {
    setEditingConnector({...def});
    setIsNewConnector(false);
  };

  const handleDuplicateConnector = (def: CustomConnectorDef) => {
    const num = customConnectors.length + 1;
    const copy: CustomConnectorDef = {
      ...def,
      id: `custom_conn_${Date.now()}_${num}`,
      code: `TC-${String(num).padStart(2, '0')}`,
      label: `${def.label} (bản sao)`,
    };
    onChangeJoineryRules({
      ...joineryRules,
      customConnectors: [...customConnectors, copy],
    });
  };

  const handleDeleteConnector = (id: string) => {
    const remaining = customConnectors.filter((c) => c.id !== id);
    onChangeJoineryRules({
      ...joineryRules,
      customConnectors: remaining,
      carcassConnector:
        joineryRules.carcassConnector === id
          ? 'cam_dowel'
          : joineryRules.carcassConnector,
      shelfConnector:
        joineryRules.shelfConnector === id
          ? 'shelf_pin'
          : joineryRules.shelfConnector,
      drawerConnector:
        joineryRules.drawerConnector === id
          ? 'cam_dowel'
          : joineryRules.drawerConnector,
    });
    if (editingConnector?.id === id) {
      setEditingConnector(null);
    }
  };

  const handleSaveConnector = (applyToCarcass = false) => {
    if (!editingConnector) return;
    const trimmedLabel = editingConnector.label.trim() || 'Liên kết tùy chọn';
    const trimmedCode = editingConnector.code.trim() || 'TC-01';
    const sanitized: CustomConnectorDef = {
      ...editingConnector,
      label: trimmedLabel,
      code: trimmedCode,
      faceBoreCount: Math.max(1, Math.min(3, Math.round(editingConnector.faceBoreCount))),
    };
    const nextList = isNewConnector
      ? [...customConnectors, sanitized]
      : customConnectors.map((c) => (c.id === sanitized.id ? sanitized : c));

    onChangeJoineryRules({
      ...joineryRules,
      customConnectors: nextList,
      carcassConnector: applyToCarcass
        ? sanitized.id
        : joineryRules.carcassConnector,
    });
    if (applyToCarcass) {
      onToggleJoinery3D(true);
    }
    setEditingConnector(null);
    setIsNewConnector(false);
  };

  const handleAddManualHole = () => {
    if (!selectedPanel) return;
    const newOp: ManualJoineryOp = {
      id: `man_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      moduleId: selectedPanel.moduleId,
      panelLocalId: selectedPanel.localId,
      label: manualLabel.trim() || `Lỗ Ø${manualDia}`,
      x: Math.max(5, Math.min(selectedPanel.cutLength - 5, manualX)),
      y: Math.max(5, Math.min(selectedPanel.cutWidth - 5, manualY)),
      diameter: manualDia,
      depth: Math.min(selectedPanel.thickness, manualDepth),
      colorHex: '#0891B2',
    };
    onChangeJoineryRules({
      ...joineryRules,
      manualOps: [...manualOps, newOp],
    });
    onToggleJoinery3D(true);
  };

  const handleDeleteManualHole = (id: string) => {
    onChangeJoineryRules({
      ...joineryRules,
      manualOps: manualOps.filter((m) => m.id !== id),
    });
  };

  const handleDownloadPrintableLabelsHTML = () => {
    const [lw, lh] = labelSize.split('x');
    const cardsHtml = filteredLabelPanels
      .map((p) => {
        const sheetNo = sheetIndexByPanelId.get(p.id) ?? 1;
        const eb = p.edgeBanding;
        return `
        <div class="lbl">
          <div class="row top">
            <strong>${labelPrefix}${p.code}</strong>
            <span>Sheet #${sheetNo} · ${p.thickness}mm</span>
          </div>
          <div class="name">${p.name} (${p.moduleLabel})</div>
          <div class="mat">${p.materialLabel} · ${p.hasGrain ? 'Vân dọc' : 'Tự do'}</div>
          <div class="dims">
            <span>TP: <b>${p.finishedLength}×${p.finishedWidth}</b></span>
            <span>Cắt: <b>${p.cutLength}×${p.cutWidth}</b></span>
          </div>
          <div class="edges">
            T:${eb.top || '-'} · D:${eb.bottom || '-'} · Tr:${eb.left || '-'} · Ph:${eb.right || '-'}
          </div>
        </div>`;
      })
      .join('\n');

    const html = `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>Tem nhãn CNC - WoodCAM Studio</title>
<style>
  body { font-family: Arial, sans-serif; margin: 12px; color: #0f172a; }
  .toolbar { margin-bottom: 12px; }
  .grid { display: flex; flex-wrap: wrap; gap: 6px; }
  .lbl { width: ${lw}mm; height: ${lh}mm; border: 1px solid #334155; padding: 3mm; box-sizing: border-box; display: flex; flex-direction: column; justify-content: space-between; font-size: 9pt; page-break-inside: avoid; }
  .row.top { display: flex; justify-content: space-between; border-bottom: 1px solid #cbd5e1; padding-bottom: 1mm; }
  .name { font-weight: 600; font-size: 8.5pt; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .mat { font-size: 7.5pt; color: #475569; }
  .dims { display: flex; justify-content: space-between; font-family: monospace; font-size: 8.5pt; }
  .edges { font-family: monospace; font-size: 7.5pt; border-top: 1px dashed #cbd5e1; padding-top: 1mm; }
  @media print { .toolbar { display: none; } body { margin: 0; } }
</style>
</head>
<body>
  <div class="toolbar"><button onclick="window.print()">In tem nhãn (${filteredLabelPanels.length} tem · ${labelSize}mm)</button></div>
  <div class="grid">${cardsHtml}</div>
</body>
</html>`;

    downloadTextFile(
      `WoodCAM_TemNhan_${labelSize}mm.html`,
      html,
      'text/html',
    );
  };

  const layerRows: {
    key: keyof JoineryVisibility;
    label: string;
    count: number;
    swatch: string;
  }[] = [
    {key: 'cam', label: 'Cam Ø15 & Ty cam', count: counts.cam, swatch: 'bg-amber-500'},
    {key: 'dowel', label: 'Chốt gỗ Ø8', count: counts.dowel, swatch: 'bg-blue-600'},
    {
      key: 'other',
      label: 'Rafix / Cabineo / Tùy chọn / Đỡ đợt',
      count: counts.other,
      swatch: 'bg-cyan-600',
    },
    {key: 'hinge', label: 'Bản lề Ø35 & Đế Ø5', count: counts.hinge, swatch: 'bg-rose-600'},
    {key: 'groove', label: 'Rãnh hậu', count: counts.groove, swatch: 'bg-violet-600'},
    {key: 'slide', label: 'Lỗ vít ray Ø5', count: counts.slide, swatch: 'bg-teal-600'},
  ];

  return (
    <div className="flex flex-col">
      {/* Compact Internal Segmented Switcher */}
      <div className="sticky top-0 z-10 border-b border-white/[0.08] bg-[#141822] px-3 py-2.5">
        <div className="grid grid-cols-3 gap-1 rounded-md bg-[#0F131C] p-1">
          {(
            [
              {id: 'connectors', label: 'Liên kết & Lỗi'},
              {id: 'labels', label: `Tem nhãn (${panels.length})`},
              {id: 'bom', label: 'Vật tư BOM'},
            ] as {id: JoinerySubTab; label: string}[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`rounded px-1.5 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
                subTab === t.id
                  ? 'bg-[#1E2536] text-slate-100 shadow-xs ring-1 ring-white/[0.08]'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* =================================================================== */}
      {/* SUB-TAB 1: CẤU HÌNH LIÊN KẾT ABF / ONECLICK & LIÊN KẾT TÙY CHỌN     */}
      {/* =================================================================== */}
      {subTab === 'connectors' && (
        <div className="divide-y divide-white/[0.08]">
          {/* 0. MANUAL PER-MODULE JOINERY EXECUTION */}
          <section className="space-y-2.5 bg-[#10141E] p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-semibold text-slate-100">
                  Chọn hệ tủ gắn liên kết ({validTargetModuleIds.length}/
                  {modules.length})
                </h2>
                <p className="text-[10px] text-slate-400">
                  Không tự chạy — chọn từng hệ tủ rồi nhấn gắn liên kết bên dưới
                </p>
              </div>
              {modules.length > 0 && (
                <div className="flex items-center gap-1.5 shrink-0 text-[10px]">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeJoineryTargetModuleIds(modules.map((m) => m.id))
                    }
                    className="font-medium text-blue-400 hover:underline"
                  >
                    Tất cả
                  </button>
                  <span className="text-slate-600">·</span>
                  <button
                    type="button"
                    onClick={() => onChangeJoineryTargetModuleIds([])}
                    className="font-medium text-slate-400 hover:text-slate-200"
                  >
                    Bỏ chọn
                  </button>
                </div>
              )}
            </div>

            {modules.length === 0 ? (
              <div className="rounded-lg border border-dashed border-white/[0.12] bg-[#141822] p-3 text-center text-[11px] text-slate-400">
                Chưa có hệ tủ nào trong bản vẽ 3D.
              </div>
            ) : (
              <div className="max-h-44 space-y-1 overflow-y-auto pr-0.5">
                {modules.map((mod) => {
                  const checked = validTargetModuleIds.includes(mod.id);
                  const attached = attachedJoineryByModule[mod.id];
                  const pCount = panelCountByModule.get(mod.id) ?? 0;
                  return (
                    <label
                      key={mod.id}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                        checked
                          ? 'border-blue-500/45 bg-blue-500/12'
                          : 'border-white/[0.08] bg-[#141822] hover:border-white/[0.16]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleTargetModule(mod.id)}
                          className="h-3.5 w-3.5 shrink-0 rounded border-white/[0.2] text-blue-600"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[10px] font-bold text-blue-400">
                              {mod.code}
                            </span>
                            <span className="truncate text-[11px] font-medium text-slate-200">
                              {mod.label}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 tabular-nums">
                            {pCount} tấm
                            {attached && attached.ops.length > 0
                              ? ` · ${attached.connectorLabel}`
                              : ''}
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0 text-right font-mono text-[10px] tabular-nums">
                        {attached && attached.ops.length > 0 ? (
                          attached.stale ? (
                            <span className="font-semibold text-amber-300">
                              Cần gắn lại
                            </span>
                          ) : (
                            <span className="font-semibold text-emerald-400">
                              ✓ {attached.ops.length} lỗ
                            </span>
                          )
                        ) : (
                          <span className="text-slate-500">Chưa gắn</span>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            )}

            <div className="flex items-center gap-1.5 pt-0.5">
              <button
                type="button"
                disabled={validTargetModuleIds.length === 0}
                onClick={() => onRunJoineryForModules(validTargetModuleIds)}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5" />
                <span>
                  Gắn liên kết ({validTargetModuleIds.length} hệ tủ)
                </span>
              </button>
              {selectedTargetsAttachedCount > 0 && (
                <button
                  type="button"
                  onClick={() => onClearJoineryForModules(validTargetModuleIds)}
                  title="Gỡ liên kết CNC đã gắn của các hệ tủ đang chọn"
                  className="flex items-center gap-1 rounded-lg border border-red-500/35 bg-red-500/12 px-2.5 py-2 text-[11px] font-semibold text-red-300 hover:bg-red-500/20 whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Gỡ</span>
                </button>
              )}
            </div>
          </section>

          {/* MULTI-PANEL TARGETED JOINERY & INTERLOCKING NOTCHES (2+ SELECTED PANELS) */}
          <section className="space-y-2.5 bg-cyan-500/[0.04] p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-1.5 text-xs font-semibold text-cyan-200">
                  <Layers className="h-3.5 w-3.5 text-cyan-400" />
                  <span>Chọn 2+ chi tiết: Khấu âm dương & Liên kết</span>
                </h2>
                <p className="text-[10px] text-slate-400">
                  Giữ <kbd className="rounded bg-white/[0.1] px-1 font-mono text-[9px]">Ctrl</kbd> /{' '}
                  <kbd className="rounded bg-white/[0.1] px-1 font-mono text-[9px]">Shift</kbd> + Click tấm trên 3D hoặc chọn trong danh sách
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleMultiSelectMode}
                className={`shrink-0 rounded-md px-2 py-1 text-[10px] font-semibold transition-colors ${
                  multiSelectMode
                    ? 'bg-cyan-500 text-slate-950 shadow-xs'
                    : 'border border-cyan-500/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
                }`}
              >
                {multiSelectMode ? '✓ Đang chọn 3D' : 'Chọn nhiều 3D'}
              </button>
            </div>

            {/* Expandable Inline Panel Picker Checklist */}
            <div className="rounded-lg border border-white/[0.08] bg-[#141822]">
              <button
                type="button"
                onClick={() => setShowPanelChecklist((v) => !v)}
                className="flex w-full items-center justify-between px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-white/[0.04]"
              >
                <span>
                  Chọn nhanh từ danh sách tấm ({selectedPanelsList.length} đang chọn)
                </span>
                <span className="text-[10px] text-cyan-300">
                  {showPanelChecklist ? 'Thu gọn ▲' : 'Mở danh sách ▼'}
                </span>
              </button>

              {showPanelChecklist && (
                <div className="space-y-1.5 border-t border-white/[0.08] p-2">
                  {modules.length > 1 && (
                    <select
                      value={effectivePickerModuleId}
                      onChange={(e) => setPickerModuleId(e.target.value)}
                      className="h-7 w-full rounded border border-white/[0.1] bg-[#10141E] px-2 text-[11px] text-slate-100"
                    >
                      {modules.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.code} · {m.label}
                        </option>
                      ))}
                    </select>
                  )}
                  <div className="max-h-36 space-y-1 overflow-y-auto pr-0.5">
                    {pickerPanels.map((p) => {
                      const picked = selectedPanelIds.includes(p.id);
                      return (
                        <label
                          key={p.id}
                          className={`flex cursor-pointer items-center justify-between gap-2 rounded border px-2 py-1 text-[11px] transition-colors ${
                            picked
                              ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-100'
                              : 'border-white/[0.06] bg-[#10141E] text-slate-300 hover:border-white/[0.14]'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={picked}
                              onChange={() => onToggleSelectPanelId(p.id)}
                              className="h-3.5 w-3.5 shrink-0 rounded border-white/[0.2] text-cyan-500"
                            />
                            <span className="font-mono text-[10px] font-bold text-cyan-400">
                              {p.code}
                            </span>
                            <span className="truncate">{p.name}</span>
                          </div>
                          <span className="shrink-0 font-mono text-[9px] text-slate-400">
                            {p.cutLength}×{p.cutWidth}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Selected Panel Chips + Live Pair Detection */}
            {selectedPanelsList.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-medium text-slate-300">
                    Chi tiết đang chọn ({selectedPanelsList.length}):
                  </span>
                  <button
                    type="button"
                    onClick={onClearSelectedPanels}
                    className="text-slate-400 hover:text-slate-100"
                  >
                    Bỏ chọn hết
                  </button>
                </div>
                <div className="flex flex-wrap gap-1">
                  {selectedPanelsList.map((sp) => (
                    <span
                      key={sp.id}
                      className="inline-flex items-center gap-1 rounded border border-cyan-400/35 bg-[#10141E] px-1.5 py-0.5 text-[10px] text-cyan-200"
                    >
                      <span className="font-mono font-bold">{sp.code}</span>
                      <span className="max-w-[95px] truncate text-slate-300">
                        {sp.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => onToggleSelectPanelId(sp.id)}
                        className="text-slate-400 hover:text-white"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  ))}
                </div>
                {selectedPanelsList.length >= 2 && (
                  <div className="rounded border border-white/[0.08] bg-[#10141E] px-2 py-1.5 text-[10px]">
                    {detectedMultiPairs.length > 0 ? (
                      <div className="space-y-0.5">
                        <div className="font-semibold text-emerald-300">
                          ✓ Tìm thấy {detectedMultiPairs.length} cặp vuông góc hợp lệ:
                        </div>
                        {detectedMultiPairs.slice(0, 4).map((dp, i) => (
                          <div key={i} className="font-mono text-[9px] text-slate-300">
                            • {dp.panelA.code} ↔ {dp.panelB.code} (
                            {dp.kind === 'cross_lap'
                              ? 'Giao chéo 50/50'
                              : `Tiếp xúc T · ${Math.round(dp.ovLen)}mm`}
                            )
                          </div>
                        ))}
                        {detectedMultiPairs.length > 4 && (
                          <div className="text-[9px] text-slate-400">
                            + {detectedMultiPairs.length - 4} cặp khác...
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-amber-300">
                        Chưa có cặp tấm vuông góc nào giao cắt hoặc tiếp xúc trong {selectedPanelsList.length} tấm đã chọn.
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Action 1: Targeted CNC Joinery for Selected 2+ Panels */}
            <div className="space-y-1.5 rounded-lg border border-white/[0.09] bg-[#141822] p-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-100">
                <Link2 className="h-3.5 w-3.5 text-blue-400" />
                <span>1. Gắn liên kết CNC giữa các chi tiết chọn</span>
              </div>
              <div className="flex items-center gap-1.5">
                <select
                  value={targetedConnector}
                  onChange={(e) =>
                    setTargetedConnector(e.target.value as JoineryConnectorType)
                  }
                  className="h-7 flex-1 rounded border border-white/[0.1] bg-[#10141E] px-2 text-[11px] text-slate-100"
                >
                  {(
                    Object.keys(
                      JOINERY_CONNECTORS,
                    ) as BuiltinJoineryConnectorType[]
                  ).map((k) => (
                    <option key={k} value={k}>
                      {JOINERY_CONNECTORS[k].label}
                    </option>
                  ))}
                  {customConnectors.map((cc) => (
                    <option key={cc.id} value={cc.id}>
                      ★ {cc.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={detectedMultiPairs.length === 0}
                  onClick={() => {
                    const res = onApplyTargetedJoineryToSelected(
                      selectedPanelIds,
                      targetedConnector,
                    );
                    setMultiFeedback(
                      res.created > 0
                        ? `✓ Đã gắn liên kết CNC cho ${res.created} cặp chi tiết`
                        : 'Chọn ít nhất 2 tấm vuông góc tiếp xúc/giao nhau',
                    );
                  }}
                  className="h-7 shrink-0 rounded bg-blue-600 px-2.5 text-[11px] font-semibold text-white hover:bg-blue-500 disabled:opacity-40"
                >
                  Gắn ({detectedMultiPairs.length})
                </button>
              </div>
            </div>

            {/* Action 2: Interlocking Notches (Khấu âm dương) for Selected 2+ Panels */}
            <div className="space-y-1.5 rounded-lg border border-white/[0.09] bg-[#141822] p-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-100">
                <Scissors className="h-3.5 w-3.5 text-amber-400" />
                <span>2. Khấu âm dương cho các chi tiết chọn</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <select
                  value={notchRelief}
                  onChange={(e) =>
                    setNotchRelief(e.target.value as NotchCornerRelief)
                  }
                  className="col-span-2 h-7 rounded border border-white/[0.1] bg-[#10141E] px-1.5 text-[10px] text-slate-100"
                >
                  <option value="dogbone">Khử góc Dogbone</option>
                  <option value="tbone">Khử góc T-Bone</option>
                  <option value="none">Góc vuông</option>
                </select>
                <NumericInput
                  value={notchToolDia}
                  min={2}
                  max={12}
                  step={1}
                  onChange={setNotchToolDia}
                  className="h-7 rounded border border-white/[0.1] bg-[#10141E] px-1.5 font-mono text-[10px] text-slate-100"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-[10px] text-slate-400">
                  <span>Khe hở lắp (mm):</span>
                  <NumericInput
                    value={notchClearance}
                    min={0}
                    max={2}
                    step={0.1}
                    onChange={setNotchClearance}
                    className="h-6 w-14 rounded border border-white/[0.1] bg-[#10141E] px-1.5 font-mono text-[10px] text-slate-100"
                  />
                </label>
                <button
                  type="button"
                  disabled={detectedMultiPairs.length === 0}
                  onClick={() => {
                    const res = onApplyManualNotchToSelected(
                      selectedPanelIds,
                      notchRelief,
                      notchToolDia,
                      notchClearance,
                    );
                    setMultiFeedback(
                      res.created > 0
                        ? `✓ Đã tạo khấu âm dương cho ${res.created} cặp chi tiết`
                        : 'Chọn ít nhất 2 tấm vuông góc giao hoặc tiếp xúc',
                    );
                  }}
                  className="h-7 shrink-0 rounded bg-amber-500/25 px-2.5 text-[11px] font-semibold text-amber-200 ring-1 ring-amber-400/45 hover:bg-amber-500/35 disabled:opacity-40"
                >
                  Tạo khấu ({detectedMultiPairs.length})
                </button>
              </div>
            </div>

            {multiFeedback && (
              <div className="flex items-center justify-between rounded bg-emerald-500/15 px-2.5 py-1.5 text-[10px] text-emerald-300">
                <span>{multiFeedback}</span>
                <button
                  type="button"
                  onClick={() => setMultiFeedback(null)}
                  className="text-emerald-200 hover:text-white"
                >
                  ×
                </button>
              </div>
            )}

            {/* Active Targeted Joints & Manual Notch Pairs List */}
            {(targetedJoints.length > 0 || allManualNotchEntries.length > 0) && (
              <div className="space-y-1 pt-0.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Đã áp dụng theo cặp chọn (
                  {targetedJoints.length + allManualNotchEntries.length})
                </div>
                <div className="max-h-32 space-y-1 overflow-y-auto pr-0.5">
                  {targetedJoints.map((tj) => {
                    const pA = panels.find(
                      (p) =>
                        p.moduleId === tj.moduleId &&
                        p.localId === tj.panelALocalId,
                    );
                    const pB = panels.find(
                      (p) =>
                        p.moduleId === tj.moduleId &&
                        p.localId === tj.panelBLocalId,
                    );
                    const connLabel =
                      JOINERY_CONNECTORS[
                        tj.connector as BuiltinJoineryConnectorType
                      ]?.label ??
                      customConnectors.find((c) => c.id === tj.connector)
                        ?.label ??
                      tj.connector;
                    return (
                      <div
                        key={tj.id}
                        className="flex items-center justify-between gap-1.5 rounded border border-blue-500/30 bg-blue-500/10 px-2 py-1 text-[10px]"
                      >
                        <div className="min-w-0 truncate text-blue-100">
                          <span className="font-semibold text-blue-300">
                            [LK]
                          </span>{' '}
                          {pA?.code ?? tj.panelALocalId} ↔{' '}
                          {pB?.code ?? tj.panelBLocalId} · {connLabel}
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveTargetedJoint(tj.id)}
                          title="Xóa liên kết cặp này"
                          className="shrink-0 text-slate-400 hover:text-red-300"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    );
                  })}
                  {allManualNotchEntries.map((mn) => (
                    <div
                      key={mn.pairId}
                      className="flex items-center justify-between gap-1.5 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[10px]"
                    >
                      <div className="min-w-0 truncate text-amber-100">
                        <span className="font-semibold text-amber-300">
                          [Khấu]
                        </span>{' '}
                        {mn.labelA} ↔ {mn.labelB} · {mn.modeLabel}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onRemoveManualNotchPair(mn.moduleId, mn.pairId)
                        }
                        title="Xóa khấu âm dương cặp này"
                        className="shrink-0 text-slate-400 hover:text-red-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* ABF / OneClick Connector Selector */}
          <section className="space-y-3 p-4">
            <div className="flex items-baseline justify-between">
              <h2 className="text-xs font-semibold text-slate-100">
                Cấu hình liên kết áp dụng
              </h2>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {ops.length} điểm CNC đã gắn
              </span>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">
                Liên kết khung thùng (Nóc, Đáy, Giằng, Vách)
              </label>
              <select
                value={joineryRules.carcassConnector}
                onChange={(e) =>
                  onChangeJoineryRules({
                    ...joineryRules,
                    carcassConnector: e.target.value as JoineryConnectorType,
                  })
                }
                className="h-8 w-full rounded border border-white/[0.08] bg-[#141822] px-2 text-xs text-slate-100 focus:border-blue-600 focus:outline-none"
              >
                <optgroup label="Liên kết tiêu chuẩn (ABF / OneClick)">
                  {Object.values(JOINERY_CONNECTORS).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label} ({c.softwareRef})
                    </option>
                  ))}
                </optgroup>
                {customConnectors.length > 0 && (
                  <optgroup label="Liên kết tùy chọn của bạn">
                    {customConnectors.map((c) => (
                      <option key={c.id} value={c.id}>
                        [{c.code}] {c.label}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <p className="mt-1 text-[11px] text-slate-400">
                {activeCarcassSpec}
              </p>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">
                Liên kết đợt ngang
              </label>
              <select
                value={joineryRules.shelfConnector}
                onChange={(e) =>
                  onChangeJoineryRules({
                    ...joineryRules,
                    shelfConnector: e.target.value as JoineryRules['shelfConnector'],
                  })
                }
                className="h-8 w-full rounded border border-white/[0.08] bg-[#141822] px-2 text-xs text-slate-100 focus:border-blue-600 focus:outline-none"
              >
                <option value="shelf_pin">
                  Chốt đỡ đợt di động Ø5 (Hệ 32mm · Chỉnh độ cao)
                </option>
                <optgroup label="Đợt cố định — Chuẩn ABF / OneClick">
                  {Object.values(JOINERY_CONNECTORS).map((c) => (
                    <option key={c.id} value={c.id}>
                      Đợt cố định: {c.label}
                    </option>
                  ))}
                </optgroup>
                {customConnectors.length > 0 && (
                  <optgroup label="Đợt cố định — Liên kết tùy chọn">
                    {customConnectors.map((c) => (
                      <option key={c.id} value={c.id}>
                        Đợt cố định: [{c.code}] {c.label}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-400">
                  Lùi mép đầu (mm)
                </label>
                <NumericInput
                  value={joineryRules.edgeSetback}
                  min={25}
                  max={120}
                  step={5}
                  onChange={(v) =>
                    onChangeJoineryRules({
                      ...joineryRules,
                      edgeSetback: v,
                    })
                  }
                  className="h-8 w-full rounded border border-white/[0.08] bg-[#141822] px-2 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-400">
                  Bước chia tối đa (mm)
                </label>
                <NumericInput
                  value={joineryRules.maxSpacing}
                  min={120}
                  max={500}
                  step={20}
                  onChange={(v) =>
                    onChangeJoineryRules({
                      ...joineryRules,
                      maxSpacing: v,
                    })
                  }
                  className="h-8 w-full rounded border border-white/[0.08] bg-[#141822] px-2 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-center justify-between pt-0.5">
              <span className="text-xs text-slate-500">
                Đảo mặt khoan ốc cam (giấu ốc bên dưới/trên)
              </span>
              <input
                type="checkbox"
                checked={joineryRules.flipCamFace}
                onChange={(e) =>
                  onChangeJoineryRules({
                    ...joineryRules,
                    flipCamFace: e.target.checked,
                  })
                }
                className="h-4 w-4 rounded border-white/[0.12] text-blue-400"
              />
            </label>
          </section>

          {/* =============================================================== */}
          {/* MỤC TẠO LIÊN KẾT TÙY CHỌN (CUSTOM CONNECTOR BUILDER)            */}
          {/* =============================================================== */}
          <section className="space-y-3 bg-[#10141E] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Wrench className="h-3.5 w-3.5 text-blue-400" />
                <h2 className="text-xs font-semibold text-slate-100">
                  Tạo liên kết tùy chọn ({customConnectors.length})
                </h2>
              </div>
              {!editingConnector && (
                <button
                  type="button"
                  onClick={handleOpenCreateConnector}
                  className="flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
                >
                  <Plus className="h-3 w-3" />
                  <span>Tạo mới</span>
                </button>
              )}
            </div>

            {/* Existing Custom Connectors List */}
            {!editingConnector && (
              <div className="space-y-2">
                {customConnectors.length === 0 ? (
                  <div className="rounded-md border border-dashed border-white/[0.12] bg-[#141822] p-3 text-center text-[11px] text-slate-400">
                    Chưa có liên kết tự định nghĩa. Nhấn <strong>Tạo mới</strong>{' '}
                    để tự khai báo đường kính mũi khoan, độ sâu, lùi mép và chốt
                    đi kèm.
                  </div>
                ) : (
                  customConnectors.map((def) => {
                    const isCarcassActive =
                      joineryRules.carcassConnector === def.id;
                    const isShelfActive = joineryRules.shelfConnector === def.id;
                    return (
                      <div
                        key={def.id}
                        className={`rounded-lg border bg-[#141822] p-2.5 space-y-2 transition-colors ${
                          isCarcassActive || isShelfActive
                            ? 'border-blue-500 bg-blue-500/10'
                            : 'border-white/[0.08]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2 min-w-0">
                            <span
                              className="mt-1 h-3 w-3 shrink-0 rounded-full border border-black/15"
                              style={{backgroundColor: def.colorHex}}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-[10px] font-bold text-slate-400">
                                  {def.code}
                                </span>
                                <span className="truncate text-xs font-semibold text-slate-100">
                                  {def.label}
                                </span>
                              </div>
                              <div className="mt-0.5 text-[10px] leading-snug text-slate-400">
                                {describeCustomConnector(def)}
                              </div>
                              <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                                Đơn giá BOM: {formatVnd(def.unitPriceVnd)}/bộ
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              title="Chỉnh sửa thông số liên kết"
                              onClick={() => handleOpenEditConnector(def)}
                              className="rounded p-1 text-slate-400 hover:bg-[#141822]/[0.08] hover:text-blue-300"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Nhân bản liên kết"
                              onClick={() => handleDuplicateConnector(def)}
                              className="rounded p-1 text-slate-400 hover:bg-[#141822]/[0.08] hover:text-slate-100"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Xóa liên kết tùy chọn"
                              onClick={() => handleDeleteConnector(def.id)}
                              className="rounded p-1 text-slate-400 hover:bg-red-500/15 hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Quick Apply Row */}
                        <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-white/[0.06]">
                          <button
                            type="button"
                            onClick={() => {
                              onChangeJoineryRules({
                                ...joineryRules,
                                carcassConnector: def.id,
                              });
                              onToggleJoinery3D(true);
                            }}
                            className={`rounded px-2 py-1 text-[10px] font-semibold transition-colors ${
                              isCarcassActive
                                ? 'bg-blue-600 text-white'
                                : 'border border-white/[0.08] bg-[#10141E] text-slate-500 hover:border-blue-500/45 hover:text-blue-300'
                            }`}
                          >
                            {isCarcassActive
                              ? '✓ Đang dùng cho thùng'
                              : 'Áp cho khung thùng'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onChangeJoineryRules({
                                ...joineryRules,
                                shelfConnector: def.id,
                              });
                              onToggleJoinery3D(true);
                            }}
                            className={`rounded px-2 py-1 text-[10px] font-semibold transition-colors ${
                              isShelfActive
                                ? 'bg-blue-600 text-white'
                                : 'border border-white/[0.08] bg-[#10141E] text-slate-500 hover:border-blue-500/45 hover:text-blue-300'
                            }`}
                          >
                            {isShelfActive
                              ? '✓ Đang dùng cho đợt'
                              : 'Áp cho đợt cố định'}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Inline Custom Connector Editor Form */}
            {editingConnector && (
              <div className="space-y-3 rounded-lg border border-blue-500/45 bg-[#141822] p-3 shadow-xs">
                <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                  <span className="text-xs font-bold text-slate-100">
                    {isNewConnector
                      ? 'Tạo mới liên kết CNC'
                      : `Chỉnh sửa: ${editingConnector.code}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingConnector(null)}
                    className="rounded p-1 text-slate-400 hover:bg-[#141822]/[0.08] hover:text-slate-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Live Cross-Section SVG Diagram */}
                <CustomConnectorDiagram def={editingConnector} />

                {/* Identity & Color */}
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-[10px] font-medium text-slate-400">
                      Mã hiệu
                    </label>
                    <input
                      type="text"
                      value={editingConnector.code}
                      onChange={(e) =>
                        setEditingConnector({
                          ...editingConnector,
                          code: e.target.value,
                        })
                      }
                      className="h-7 w-full rounded border border-white/[0.08] px-2 font-mono text-xs text-slate-100 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="mb-1 block text-[10px] font-medium text-slate-400">
                      Tên liên kết
                    </label>
                    <input
                      type="text"
                      value={editingConnector.label}
                      onChange={(e) =>
                        setEditingConnector({
                          ...editingConnector,
                          label: e.target.value,
                        })
                      }
                      className="h-7 w-full rounded border border-white/[0.08] px-2 text-xs text-slate-100 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 items-end">
                  <div>
                    <label className="mb-1 block text-[10px] font-medium text-slate-400">
                      Màu hiển thị 3D
                    </label>
                    <div className="flex items-center gap-1.5 h-7">
                      {CONNECTOR_COLOR_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() =>
                            setEditingConnector({
                              ...editingConnector,
                              colorHex: hex,
                            })
                          }
                          className={`h-5 w-5 rounded-full border-2 transition-transform ${
                            editingConnector.colorHex === hex
                              ? 'scale-110 border-white'
                              : 'border-white shadow-xs'
                          }`}
                          style={{backgroundColor: hex}}
                        />
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-medium text-slate-400">
                      Đơn giá BOM (VNĐ/bộ)
                    </label>
                    <NumericInput
                      value={editingConnector.unitPriceVnd}
                      min={0}
                      max={200000}
                      step={500}
                      onChange={(v) =>
                        setEditingConnector({
                          ...editingConnector,
                          unitPriceVnd: v,
                        })
                      }
                      className="h-7 w-full rounded border border-white/[0.08] px-2 font-mono text-xs text-slate-100 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>

                {/* 1. Face Bore (Horizontal Panel) */}
                <div className="rounded border border-white/[0.08] bg-[#10141E] p-2 space-y-2">
                  <label className="flex cursor-pointer items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-200">
                      1. Lỗ khoan mặt tấm ngang (Nóc / Đáy / Đợt)
                    </span>
                    <input
                      type="checkbox"
                      checked={editingConnector.faceBoreEnabled}
                      onChange={(e) =>
                        setEditingConnector({
                          ...editingConnector,
                          faceBoreEnabled: e.target.checked,
                        })
                      }
                      className="h-3.5 w-3.5 rounded border-white/[0.12] text-blue-400"
                    />
                  </label>

                  {editingConnector.faceBoreEnabled && (
                    <div className="grid grid-cols-3 gap-1.5">
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Đ.kính Ø (mm)
                        </label>
                        <NumericInput
                          value={editingConnector.faceBoreDia}
                          min={3}
                          max={35}
                          step={0.5}
                          decimals={1}
                          onChange={(v) =>
                            setEditingConnector({
                              ...editingConnector,
                              faceBoreDia: v,
                            })
                          }
                          className="h-7 w-full rounded border border-white/[0.08] bg-[#141822] px-1.5 font-mono text-[11px]"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Độ sâu Z (mm)
                        </label>
                        <NumericInput
                          value={editingConnector.faceBoreDepth}
                          min={2}
                          max={25}
                          step={0.5}
                          decimals={1}
                          onChange={(v) =>
                            setEditingConnector({
                              ...editingConnector,
                              faceBoreDepth: v,
                            })
                          }
                          className="h-7 w-full rounded border border-white/[0.08] bg-[#141822] px-1.5 font-mono text-[11px]"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Lùi mép (mm)
                        </label>
                        <NumericInput
                          value={editingConnector.faceBoreSetback}
                          min={8}
                          max={80}
                          step={1}
                          decimals={1}
                          onChange={(v) =>
                            setEditingConnector({
                              ...editingConnector,
                              faceBoreSetback: v,
                            })
                          }
                          className="h-7 w-full rounded border border-white/[0.08] bg-[#141822] px-1.5 font-mono text-[11px]"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Số lỗ (1–3)
                        </label>
                        <NumericInput
                          value={editingConnector.faceBoreCount}
                          min={1}
                          max={3}
                          step={1}
                          onChange={(v) =>
                            setEditingConnector({
                              ...editingConnector,
                              faceBoreCount: Math.round(v),
                            })
                          }
                          className="h-7 w-full rounded border border-white/[0.08] bg-[#141822] px-1.5 font-mono text-[11px]"
                        />
                      </div>
                      {editingConnector.faceBoreCount > 1 && (
                        <div className="col-span-2">
                          <label className="mb-0.5 block text-[10px] text-slate-400">
                            Bước giữa các lỗ (mm)
                          </label>
                          <NumericInput
                            value={editingConnector.faceBorePitch}
                            min={8}
                            max={64}
                            step={1}
                            decimals={1}
                            onChange={(v) =>
                              setEditingConnector({
                                ...editingConnector,
                                faceBorePitch: v,
                              })
                            }
                            className="h-7 w-full rounded border border-white/[0.08] bg-[#141822] px-1.5 font-mono text-[11px]"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* 2. Side Bore (Vertical Panel) */}
                <div className="rounded border border-white/[0.08] bg-[#10141E] p-2 space-y-2">
                  <label className="flex cursor-pointer items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-200">
                      2. Lỗ khoan tấm hồi / vách đứng
                    </span>
                    <input
                      type="checkbox"
                      checked={editingConnector.sideBoreEnabled}
                      onChange={(e) =>
                        setEditingConnector({
                          ...editingConnector,
                          sideBoreEnabled: e.target.checked,
                        })
                      }
                      className="h-3.5 w-3.5 rounded border-white/[0.12] text-blue-400"
                    />
                  </label>

                  {editingConnector.sideBoreEnabled && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Đường kính Ø (mm)
                        </label>
                        <NumericInput
                          value={editingConnector.sideBoreDia}
                          min={3}
                          max={25}
                          step={0.5}
                          decimals={1}
                          onChange={(v) =>
                            setEditingConnector({
                              ...editingConnector,
                              sideBoreDia: v,
                            })
                          }
                          className="h-7 w-full rounded border border-white/[0.08] bg-[#141822] px-1.5 font-mono text-[11px]"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-slate-400">
                          Độ sâu Z (mm)
                        </label>
                        <NumericInput
                          value={editingConnector.sideBoreDepth}
                          min={4}
                          max={25}
                          step={0.5}
                          decimals={1}
                          onChange={(v) =>
                            setEditingConnector({
                              ...editingConnector,
                              sideBoreDepth: v,
                            })
                          }
                          className="h-7 w-full rounded border border-white/[0.08] bg-[#141822] px-1.5 font-mono text-[11px]"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* 3. Companion Wooden Dowels */}
                <div className="rounded border border-white/[0.08] bg-[#10141E] p-2 space-y-2">
                  <label className="flex cursor-pointer items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-200">
                      3. Chốt gỗ định vị đi kèm
                    </span>
                    <input
                      type="checkbox"
                      checked={editingConnector.dowelEnabled}
                      onChange={(e) =>
                        setEditingConnector({
                          ...editingConnector,
                          dowelEnabled: e.target.checked,
                        })
                      }
                      className="h-3.5 w-3.5 rounded border-white/[0.12] text-blue-400"
                    />
                  </label>

                  {editingConnector.dowelEnabled && (
                    <div className="space-y-2">
                      <div className="grid grid-cols-3 gap-1.5">
                        <div>
                          <label className="mb-0.5 block text-[10px] text-slate-400">
                            Ø chốt (mm)
                          </label>
                          <NumericInput
                            value={editingConnector.dowelDia}
                            min={4}
                            max={12}
                            step={1}
                            onChange={(v) =>
                              setEditingConnector({
                                ...editingConnector,
                                dowelDia: v,
                              })
                            }
                            className="h-7 w-full rounded border border-white/[0.08] bg-[#141822] px-1.5 font-mono text-[11px]"
                          />
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[10px] text-slate-400">
                            Sâu Z (mm)
                          </label>
                          <NumericInput
                            value={editingConnector.dowelDepth}
                            min={6}
                            max={20}
                            step={0.5}
                            decimals={1}
                            onChange={(v) =>
                              setEditingConnector({
                                ...editingConnector,
                                dowelDepth: v,
                              })
                            }
                            className="h-7 w-full rounded border border-white/[0.08] bg-[#141822] px-1.5 font-mono text-[11px]"
                          />
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[10px] text-slate-400">
                            Cách tâm (mm)
                          </label>
                          <NumericInput
                            value={editingConnector.dowelOffset}
                            min={16}
                            max={96}
                            step={4}
                            onChange={(v) =>
                              setEditingConnector({
                                ...editingConnector,
                                dowelOffset: v,
                              })
                            }
                            className="h-7 w-full rounded border border-white/[0.08] bg-[#141822] px-1.5 font-mono text-[11px]"
                          />
                        </div>
                      </div>
                      <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-500">
                        <input
                          type="checkbox"
                          checked={editingConnector.dowelSymmetric}
                          onChange={(e) =>
                            setEditingConnector({
                              ...editingConnector,
                              dowelSymmetric: e.target.checked,
                            })
                          }
                          className="h-3.5 w-3.5 rounded border-white/[0.12] text-blue-400"
                        />
                        <span>Khoan 2 chốt đối xứng 2 bên (±{editingConnector.dowelOffset}mm)</span>
                      </label>
                    </div>
                  )}
                </div>

                {/* Action buttons */}
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => handleSaveConnector(false)}
                    className="flex items-center justify-center gap-1 rounded-md border border-white/[0.12] bg-[#141822] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-[#141822]/[0.06]"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Lưu mẫu</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveConnector(true)}
                    className="flex items-center justify-center gap-1 rounded-md bg-blue-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Lưu & Áp thùng</span>
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* 3D Visibility Layer Toggles */}
          <section className="space-y-2.5 p-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onToggleJoinery3D(!showJoinery3D)}
                className={`flex items-center justify-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                  showJoinery3D
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-white/[0.08] bg-[#141822] text-slate-500 hover:bg-[#141822]/[0.06]'
                }`}
              >
                {showJoinery3D ? (
                  <Eye className="h-3.5 w-3.5" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" />
                )}
                <span>{showJoinery3D ? 'Hiện điểm khoan' : 'Ẩn điểm khoan'}</span>
              </button>
              <button
                type="button"
                onClick={() => onToggleXray(!xrayMode)}
                className={`flex items-center justify-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                  xrayMode
                    ? 'border-white bg-blue-600 text-white'
                    : 'border-white/[0.08] bg-[#141822] text-slate-500 hover:bg-[#141822]/[0.06]'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>{xrayMode ? 'Tắt xuyên thấu' : 'Soi xuyên thấu'}</span>
              </button>
            </div>

            <div className="space-y-1">
              {layerRows.map((row) => (
                <label
                  key={row.key}
                  className="flex cursor-pointer items-center justify-between rounded border border-white/[0.08] bg-[#141822] px-2.5 py-1.5 hover:bg-[#141822]/[0.06]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-xs ${row.swatch}`} />
                    <span className="truncate text-xs text-slate-200">
                      {row.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-xs font-medium text-slate-400 tabular-nums">
                      {row.count}
                    </span>
                    <input
                      type="checkbox"
                      checked={visibility[row.key]}
                      disabled={!showJoinery3D}
                      onChange={() =>
                        onChangeVisibility({
                          ...visibility,
                          [row.key]: !visibility[row.key],
                        })
                      }
                      className="h-3.5 w-3.5 rounded border-white/[0.12] text-blue-400 disabled:opacity-40"
                    />
                  </div>
                </label>
              ))}
            </div>
          </section>

          {/* Automated CNC & Room Audit */}
          <section className="space-y-2.5 p-4">
            <div className="flex items-baseline justify-between">
              <h2 className="text-xs font-semibold text-slate-100">
                Kiểm tra lỗi toàn hệ
              </h2>
              <div className="text-[11px] tabular-nums">
                {isComputing ? (
                  <span className="text-slate-400">Đang kiểm tra...</span>
                ) : (
                  <>
                    <span className={errorCount > 0 ? 'font-semibold text-red-400' : 'text-slate-400'}>
                      {errorCount} lỗi
                    </span>
                    <span className="mx-1.5 text-slate-500">·</span>
                    <span className={warnCount > 0 ? 'font-semibold text-amber-400' : 'text-slate-400'}>
                      {warnCount} cảnh báo
                    </span>
                  </>
                )}
              </div>
            </div>

            {auditIssues.length === 0 ? (
              <div className="flex items-start gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/12 p-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <div className="text-[11px] leading-relaxed text-emerald-200">
                  Đạt chuẩn sản xuất CNC & lắp đặt — không vượt khổ ván, không
                  va chạm lỗ khoan hay chồng lấn module.
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                {auditIssues.map((issue) => {
                  const isErr = issue.severity === 'error';
                  return (
                    <button
                      key={issue.id}
                      type="button"
                      onClick={() => {
                        if (issue.panelId) {
                          onSelectPanel(issue.panelId, issue.moduleId);
                          onToggleXray(true);
                        }
                      }}
                      className={`w-full rounded-md border p-2 text-left transition-colors ${
                        isErr
                          ? 'border-red-500/30 bg-red-500/12/50 hover:bg-red-500/15'
                          : 'border-amber-500/30 bg-amber-500/15/50 hover:bg-amber-500/15'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        {isErr ? (
                          <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                        ) : (
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-100">
                              {issue.title}
                            </span>
                            <span className="font-mono text-[10px] text-slate-400">
                              {issue.code}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            {issue.detail}
                          </p>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Selected Panel Drill Table + Add Manual Custom Hole */}
          {selectedPanel && (
            <section className="space-y-2.5 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-slate-100">
                    Tọa độ CNC: {selectedPanel.code} ({selectedPanel.name})
                  </div>
                  <div className="font-mono text-[10px] text-slate-400">
                    Phôi {selectedPanel.cutLength}×{selectedPanel.cutWidth}×
                    {selectedPanel.thickness} mm
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowAddManualHole((v) => !v)}
                    className="flex items-center gap-1 rounded border border-blue-500/30 bg-blue-500/15 px-2 py-0.5 text-[10px] font-semibold text-blue-400 hover:bg-blue-100"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Thêm lỗ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectPanel(null)}
                    className="text-[11px] font-medium text-slate-400 hover:text-slate-200"
                  >
                    Đóng
                  </button>
                </div>
              </div>

              {showAddManualHole && (
                <div className="space-y-2 rounded-md border border-blue-500/30 bg-blue-500/15/40 p-2.5">
                  <div className="text-[11px] font-semibold text-slate-200">
                    Thêm lỗ khoan thủ công lên tấm {selectedPanel.code}
                  </div>
                  <input
                    type="text"
                    value={manualLabel}
                    onChange={(e) => setManualLabel(e.target.value)}
                    placeholder="Tên lỗ khoan..."
                    className="h-7 w-full rounded border border-white/[0.08] bg-[#141822] px-2 text-xs"
                  />
                  <div className="grid grid-cols-4 gap-1.5">
                    <div>
                      <label className="block text-[9px] text-slate-400">X (mm)</label>
                      <NumericInput
                        value={manualX}
                        min={5}
                        max={Math.max(10, selectedPanel.cutLength - 5)}
                        step={5}
                        onChange={setManualX}
                        className="h-7 w-full rounded border border-white/[0.08] bg-[#141822] px-1.5 font-mono text-[11px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-slate-400">Y (mm)</label>
                      <NumericInput
                        value={manualY}
                        min={5}
                        max={Math.max(10, selectedPanel.cutWidth - 5)}
                        step={5}
                        onChange={setManualY}
                        className="h-7 w-full rounded border border-white/[0.08] bg-[#141822] px-1.5 font-mono text-[11px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-slate-400">Ø (mm)</label>
                      <NumericInput
                        value={manualDia}
                        min={3}
                        max={60}
                        step={1}
                        decimals={1}
                        onChange={setManualDia}
                        className="h-7 w-full rounded border border-white/[0.08] bg-[#141822] px-1.5 font-mono text-[11px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-slate-400">Sâu Z</label>
                      <NumericInput
                        value={manualDepth}
                        min={2}
                        max={selectedPanel.thickness}
                        step={1}
                        decimals={1}
                        onChange={setManualDepth}
                        className="h-7 w-full rounded border border-white/[0.08] bg-[#141822] px-1.5 font-mono text-[11px]"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddManualHole}
                    className="w-full rounded bg-blue-600 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
                  >
                    + Thêm lỗ khoan vào tấm này
                  </button>
                </div>
              )}

              {selectedPanelManualOps.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-semibold text-cyan-800">
                    Lỗ thủ công đã thêm ({selectedPanelManualOps.length})
                  </div>
                  {selectedPanelManualOps.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between rounded border border-cyan-500/30 bg-cyan-500/12/50 px-2 py-1 text-[11px]"
                    >
                      <span className="truncate font-medium text-slate-200">
                        {m.label} ({m.x}, {m.y}) · Ø{m.diameter}×{m.depth}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteManualHole(m.id)}
                        className="ml-2 text-slate-400 hover:text-red-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="max-h-44 overflow-y-auto rounded border border-white/[0.08]">
                <table className="w-full border-collapse text-left text-[11px]">
                  <thead className="sticky top-0 bg-[#10141E] text-slate-400">
                    <tr className="border-b border-white/[0.08]">
                      <th className="px-2 py-1 font-medium">Loại</th>
                      <th className="px-2 py-1 text-right font-medium">X</th>
                      <th className="px-2 py-1 text-right font-medium">Y</th>
                      <th className="px-2 py-1 text-right font-medium">Ø</th>
                      <th className="px-2 py-1 text-right font-medium">Z</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] font-mono tabular-nums">
                    {selectedPanelOps.map((op) => (
                      <tr key={op.id}>
                        <td className="px-2 py-1 font-sans text-slate-500">
                          {op.label}
                        </td>
                        <td className="px-2 py-1 text-right">{op.x.toFixed(1)}</td>
                        <td className="px-2 py-1 text-right">{op.y.toFixed(1)}</td>
                        <td className="px-2 py-1 text-right">{op.diameter}</td>
                        <td className="px-2 py-1 text-right">{op.depth}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-TAB 2: QUẢN LÝ TEM NHÃN CNC (BARCODE + SƠ ĐỒ DÁN CẠNH)          */}
      {/* =================================================================== */}
      {subTab === 'labels' && (
        <div className="divide-y divide-white/[0.08]">
          <section className="space-y-3 p-4">
            <h2 className="text-xs font-semibold text-slate-100">
              Cấu hình & In tem nhãn sản xuất
            </h2>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-400">
                  Tiền tố mã
                </label>
                <input
                  type="text"
                  value={labelPrefix}
                  onChange={(e) => setLabelPrefix(e.target.value)}
                  className="h-8 w-full rounded border border-white/[0.08] bg-[#141822] px-2 font-mono text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-400">
                  Khổ tem
                </label>
                <select
                  value={labelSize}
                  onChange={(e) =>
                    setLabelSize(e.target.value as '70x40' | '60x40' | '50x30')
                  }
                  className="h-8 w-full rounded border border-white/[0.08] bg-[#141822] px-1.5 font-mono text-xs text-slate-100"
                >
                  <option value="70x40">70×40 mm</option>
                  <option value="60x40">60×40 mm</option>
                  <option value="50x30">50×30 mm</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-400">
                  Lọc Module
                </label>
                <select
                  value={labelModuleFilter}
                  onChange={(e) => setLabelModuleFilter(e.target.value)}
                  className="h-8 w-full rounded border border-white/[0.08] bg-[#141822] px-1.5 text-xs text-slate-100"
                >
                  <option value="all">Tất cả ({panels.length})</option>
                  {modules.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.code} · {m.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleDownloadPrintableLabelsHTML}
                className="flex items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Xuất trang in tem</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    `WoodCAM_TemNhan.csv`,
                    generateLabelsCSV(
                      filteredLabelPanels,
                      labelPrefix,
                      sheetIndexByPanelId,
                    ),
                    'text/csv',
                  )
                }
                className="flex items-center justify-center gap-1.5 rounded-md border border-white/[0.08] bg-[#141822] px-3 py-2 text-xs font-medium text-slate-500 hover:bg-[#141822]/[0.06]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Tải CSV máy in</span>
              </button>
            </div>
          </section>

          {/* Live Shop Label Preview Cards */}
          <section className="space-y-2 p-4">
            <div className="flex items-baseline justify-between text-[11px] text-slate-400">
              <span>Xem trước {filteredLabelPanels.length} tem dán phôi</span>
              <span className="font-mono">{labelSize} mm</span>
            </div>

            <div className="space-y-2">
              {filteredLabelPanels.map((p) => {
                const sheetNo = sheetIndexByPanelId.get(p.id) ?? 1;
                const eb = p.edgeBanding;
                const isSelected = p.id === selectedPanelId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectPanel(p.id, p.moduleId)}
                    className={`w-full rounded-md border p-2.5 text-left transition-colors ${
                      isSelected
                        ? 'border-blue-600 bg-blue-500/15/60'
                        : 'border-white/[0.08] bg-[#141822] hover:bg-[#141822]/[0.06]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] pb-1.5">
                      <span className="font-mono text-xs font-bold text-slate-100">
                        {labelPrefix}
                        {p.code}
                      </span>
                      <MiniBarcodeSvg code={`${labelPrefix}${p.code}`} />
                    </div>

                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-slate-200">
                          {p.name}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {p.materialLabel} · Sheet #{sheetNo}
                        </div>
                      </div>

                      {/* Mini 4-Edge Banding Diagram on Label */}
                      <div
                        className="flex h-9 w-12 shrink-0 items-center justify-center rounded-xs bg-[#10141E] font-mono text-[9px] text-slate-400"
                        style={{
                          borderTop:
                            eb.top > 0
                              ? `3px solid ${eb.top >= 1.8 ? '#EA580C' : '#16A34A'}`
                              : '1px dashed #CBD5E1',
                          borderBottom:
                            eb.bottom > 0
                              ? `3px solid ${eb.bottom >= 1.8 ? '#EA580C' : '#16A34A'}`
                              : '1px dashed #CBD5E1',
                          borderLeft:
                            eb.left > 0
                              ? `3px solid ${eb.left >= 1.8 ? '#EA580C' : '#16A34A'}`
                              : '1px dashed #CBD5E1',
                          borderRight:
                            eb.right > 0
                              ? `3px solid ${eb.right >= 1.8 ? '#EA580C' : '#16A34A'}`
                              : '1px dashed #CBD5E1',
                        }}
                        title={`Dán cạnh: T:${eb.top} D:${eb.bottom} Tr:${eb.left} Ph:${eb.right}`}
                      >
                        {p.hasGrain ? '↑Vân' : 'Tự do'}
                      </div>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between border-t border-white/[0.06] pt-1 font-mono text-[11px] tabular-nums">
                      <span className="text-slate-400">
                        TP: {p.finishedLength}×{p.finishedWidth}
                      </span>
                      <span className="font-semibold text-blue-400">
                        Cắt: {p.cutLength}×{p.cutWidth} mm
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-TAB 3: THỐNG KÊ VẬT TƯ & PHỤ KIỆN TỔNG HỢP (BOM)                */}
      {/* =================================================================== */}
      {subTab === 'bom' && (
        <div className="divide-y divide-white/[0.08]">
          {/* Headline KPI Strip & Project Estimate */}
          <section className="space-y-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="truncate text-xs font-semibold text-slate-100">
                  Dự toán vật tư ({modules.length} khối)
                </h2>
                <p className="truncate text-[11px] text-slate-400">
                  {project.orderCode} · {project.projectName}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onOpenProjectCatalog}
                  className="rounded border border-white/[0.08] bg-[#141822] px-2 py-1 text-[11px] font-medium text-blue-400 hover:bg-blue-500/15"
                >
                  Đơn giá
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      `WoodCAM_ThongKeVatTu_BOM.csv`,
                      generateBOMCSV(bom, project),
                      'text/csv',
                    )
                  }
                  className="flex items-center gap-1 rounded border border-white/[0.08] bg-[#141822] px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-[#141822]/[0.06]"
                >
                  <Download className="h-3 w-3" />
                  <span>CSV</span>
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-blue-500/30 bg-blue-500/15/60 px-3 py-2.5 flex items-baseline justify-between">
              <span className="text-xs font-medium text-slate-500">
                Tổng ước tính vật tư + phụ kiện
              </span>
              <span className="font-mono text-sm font-bold text-blue-300 tabular-nums">
                {formatVnd(bom.totalCostVnd)}
              </span>
            </div>

            <div className="grid grid-cols-3 divide-x divide-white/[0.08] rounded-md border border-white/[0.08] bg-[#10141E] py-2 text-center">
              <div className="px-1">
                <div className="text-[11px] text-slate-400">Ván 1220×2440</div>
                <div className="font-mono text-sm font-semibold text-slate-100 tabular-nums">
                  {bom.totalSheets} tấm
                </div>
              </div>
              <div className="px-1">
                <div className="text-[11px] text-slate-400">Diện tích ròng</div>
                <div className="font-mono text-sm font-semibold text-blue-400 tabular-nums">
                  {bom.totalNetAreaM2} m²
                </div>
              </div>
              <div className="px-1">
                <div className="text-[11px] text-slate-400">Chỉ dán cạnh</div>
                <div className="font-mono text-sm font-semibold text-emerald-400 tabular-nums">
                  {bom.totalEdgeMeters} m
                </div>
              </div>
            </div>
          </section>

          {/* 1. Ván công nghiệp */}
          <section className="space-y-2 p-4">
            <h3 className="text-xs font-semibold text-slate-100">
              1. Ván công nghiệp
            </h3>
            <div className="rounded border border-white/[0.08]">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead className="bg-[#10141E] text-slate-400">
                  <tr className="border-b border-white/[0.08]">
                    <th className="px-2.5 py-1.5 font-medium">Vật liệu</th>
                    <th className="px-2 py-1.5 text-right font-medium">SL</th>
                    <th className="px-2.5 py-1.5 text-right font-medium">
                      Thành tiền
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {bom.boards.map((b) => (
                    <tr key={b.materialKey}>
                      <td className="px-2.5 py-1.5">
                        <div className="font-medium text-slate-200">
                          {b.materialLabel}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {b.panelCount} tấm · {b.netAreaM2}m² · Hao hụt{' '}
                          {b.wastePct}%
                        </div>
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono font-semibold tabular-nums text-slate-100 whitespace-nowrap">
                        {b.sheetCount} tấm
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatVnd(b.subtotalVnd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 2. Chỉ dán cạnh */}
          <section className="space-y-2 p-4">
            <h3 className="text-xs font-semibold text-slate-100">
              2. Chỉ nẹp dán cạnh (+10% hao hụt máy)
            </h3>
            <div className="rounded border border-white/[0.08]">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead className="bg-[#10141E] text-slate-400">
                  <tr className="border-b border-white/[0.08]">
                    <th className="px-2.5 py-1.5 font-medium">Loại chỉ</th>
                    <th className="px-2 py-1.5 text-right font-medium">Dự trù</th>
                    <th className="px-2.5 py-1.5 text-right font-medium">
                      Thành tiền
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] font-mono tabular-nums">
                  {bom.edgeBands.map((e) => (
                    <tr key={e.thickness}>
                      <td className="px-2.5 py-1.5 font-sans font-medium text-slate-200">
                        Chỉ PVC/Acrylic {e.thickness} mm
                      </td>
                      <td className="px-2 py-1.5 text-right font-semibold text-emerald-400 whitespace-nowrap">
                        {e.orderMeters} m
                      </td>
                      <td className="px-2.5 py-1.5 text-right text-slate-500 whitespace-nowrap">
                        {formatVnd(e.subtotalVnd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 3. Phụ kiện & Kim khí */}
          <section className="space-y-2 p-4">
            <h3 className="text-xs font-semibold text-slate-100">
              3. Phụ kiện liên kết & Kim khí
            </h3>
            <div className="rounded border border-white/[0.08]">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead className="bg-[#10141E] text-slate-400">
                  <tr className="border-b border-white/[0.08]">
                    <th className="px-2.5 py-1.5 font-medium">Tên phụ kiện</th>
                    <th className="px-2 py-1.5 text-right font-medium">SL</th>
                    <th className="px-2.5 py-1.5 text-right font-medium">
                      Thành tiền
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {bom.hardware.map((h) => (
                    <tr key={h.code}>
                      <td className="px-2.5 py-1.5">
                        <div className="font-medium text-slate-200">{h.name}</div>
                        <div className="text-[10px] text-slate-400">
                          {h.brand} · {h.spec}
                        </div>
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono font-semibold whitespace-nowrap tabular-nums text-slate-100">
                        {h.quantity} {h.unit}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatVnd(h.subtotalVnd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
