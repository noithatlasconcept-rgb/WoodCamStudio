import React, {useEffect, useMemo, useState} from 'react';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  FlipHorizontal2,
  Lightbulb,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  CabinetModule,
  LedGrooveAxis,
  LedGrooveOffsetAnchor,
  LedGrooveWireEnd,
  Panel,
  PanelLedGroove,
} from '../types/cabinet';

export interface DuplicatePanelRequest {
  axis: 'x' | 'y' | 'z';
  stepMm: number;
  count: number;
  copyContour: boolean;
  copyLedGrooves: boolean;
}

interface PanelLedAndCopyPanelProps {
  panel: Panel;
  module: CabinetModule;
  onUpdateGrooves: (nextGrooves: PanelLedGroove[]) => void;
  onDuplicatePanel: (req: DuplicatePanelRequest) => void;
}

const LED_PRESETS: Array<{label: string; widthMm: number; depthMm: number}> = [
  {label: '10×8', widthMm: 10, depthMm: 8},
  {label: '12×8', widthMm: 12, depthMm: 8},
  {label: '17×8', widthMm: 17, depthMm: 8},
  {label: '17×10', widthMm: 17, depthMm: 10},
  {label: '20×10', widthMm: 20, depthMm: 10},
];

const OFFSET_CHIPS = [25, 35, 50, 60, 80];

function getDefaultNormalAxis(panel: Panel): 'x' | 'y' | 'z' {
  const n = panel.axisMap.nAxis;
  if (Math.abs(n.y) >= Math.abs(n.x) && Math.abs(n.y) >= Math.abs(n.z)) {
    return 'y';
  }
  if (Math.abs(n.x) >= Math.abs(n.z)) {
    return 'x';
  }
  return 'z';
}

function getFaceLabels(panel: Panel): {front: string; back: string; defaultFace: 'front' | 'back'} {
  const n = panel.axisMap.nAxis;
  if (Math.abs(n.y) > 0.5) {
    // Horizontal shelf/top/bottom: usually LED shines downward (bottom face)
    const isUp = n.y > 0;
    return {
      front: isUp ? 'Mặt trên' : 'Mặt dưới',
      back: isUp ? 'Mặt dưới' : 'Mặt trên',
      defaultFace: isUp ? 'back' : 'front',
    };
  }
  if (Math.abs(n.x) > 0.5) {
    // Vertical side/divider: inner face is usually +nAxis for left side, -nAxis for right side
    const isPos = n.x > 0;
    return {
      front: isPos ? 'Mặt phải (+X)' : 'Mặt trái (-X)',
      back: isPos ? 'Mặt trái (-X)' : 'Mặt phải (+X)',
      defaultFace: panel.role === 'side_right' ? 'back' : 'front',
    };
  }
  const isPosZ = n.z > 0;
  return {
    front: isPosZ ? 'Mặt trước (+Z)' : 'Mặt sau (-Z)',
    back: isPosZ ? 'Mặt sau (-Z)' : 'Mặt trước (+Z)',
    defaultFace: 'front',
  };
}

function createDraftGroove(panel: Panel, index: number): PanelLedGroove {
  const faceInfo = getFaceLabels(panel);
  const maxDepth = Math.max(2, Math.round((panel.thickness - 2) * 10) / 10);
  return {
    id: `led_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    label: `Rãnh LED ${index + 1}`,
    face: faceInfo.defaultFace,
    axis: 'along_u',
    offsetFrom: 'start',
    offsetMm: 50,
    widthMm: 17,
    depthMm: Math.min(8, maxDepth),
    startMarginMm: 0,
    endMarginMm: 0,
    wireHoleEnabled: false,
    wireHoleDiaMm: 8,
    wireHoleEnd: 'end',
  };
}

export const PanelLedAndCopyPanel: React.FC<PanelLedAndCopyPanelProps> = ({
  panel,
  module,
  onUpdateGrooves,
  onDuplicatePanel,
}) => {
  const existingGrooves = useMemo(
    () => module.panelLedGrooves?.[panel.localId] ?? [],
    [module.panelLedGrooves, panel.localId],
  );

  const faceInfo = useMemo(() => getFaceLabels(panel), [panel]);
  const maxDepthMm = Math.max(2, Math.round((panel.thickness - 2) * 10) / 10);

  // LED Groove form state
  const [ledOpen, setLedOpen] = useState(false);
  const [editingGrooveId, setEditingGrooveId] = useState<string | null>(null);
  const [draft, setDraft] = useState<PanelLedGroove>(() =>
    createDraftGroove(panel, existingGrooves.length),
  );

  // Copy panel state
  const [copyOpen, setCopyOpen] = useState(false);
  const [copyAxis, setCopyAxis] = useState<'x' | 'y' | 'z'>(() =>
    getDefaultNormalAxis(panel),
  );
  const [copyStepMm, setCopyStepMm] = useState<number>(250);
  const [copyCount, setCopyCount] = useState<number>(1);
  const [copyContourAndLed, setCopyContourAndLed] = useState<boolean>(true);

  // Sync defaults when user clicks a different panel
  useEffect(() => {
    setLedOpen(false);
    setEditingGrooveId(null);
    setDraft(createDraftGroove(panel, (module.panelLedGrooves?.[panel.localId] ?? []).length));
    const defAxis = getDefaultNormalAxis(panel);
    setCopyAxis(defAxis);
    setCopyStepMm(defAxis === 'y' ? 250 : defAxis === 'x' ? 300 : 120);
    setCopyCount(1);
  }, [panel.id]);

  const handleOpenNewGroove = () => {
    setEditingGrooveId(null);
    setDraft(createDraftGroove(panel, existingGrooves.length));
    setLedOpen(true);
  };

  const handleEditGroove = (g: PanelLedGroove) => {
    setEditingGrooveId(g.id);
    setDraft({...g});
    setLedOpen(true);
  };

  const handleSaveGroove = () => {
    const clampedDepth = Math.max(2, Math.min(maxDepthMm, draft.depthMm || 8));
    const cleaned: PanelLedGroove = {
      ...draft,
      label: draft.label.trim() || `Rãnh LED ${existingGrooves.length + 1}`,
      widthMm: Math.max(4, Math.min(40, draft.widthMm || 17)),
      depthMm: clampedDepth,
      offsetMm: Number.isFinite(draft.offsetMm) ? draft.offsetMm : 50,
      startMarginMm: Math.max(0, draft.startMarginMm || 0),
      endMarginMm: Math.max(0, draft.endMarginMm || 0),
      wireHoleDiaMm: Math.max(4, Math.min(20, draft.wireHoleDiaMm ?? 8)),
    };
    if (editingGrooveId) {
      onUpdateGrooves(
        existingGrooves.map((g) => (g.id === editingGrooveId ? cleaned : g)),
      );
    } else {
      onUpdateGrooves([...existingGrooves, cleaned]);
    }
    setLedOpen(false);
    setEditingGrooveId(null);
  };

  const handleDeleteGroove = (id: string) => {
    onUpdateGrooves(existingGrooves.filter((g) => g.id !== id));
    if (editingGrooveId === id) {
      setLedOpen(false);
      setEditingGrooveId(null);
    }
  };

  const handleFlipGrooveFace = (id: string) => {
    onUpdateGrooves(
      existingGrooves.map((g) =>
        g.id === id
          ? {...g, face: g.face === 'front' ? 'back' : 'front'}
          : g,
      ),
    );
  };

  const handleSubmitCopy = () => {
    onDuplicatePanel({
      axis: copyAxis,
      stepMm: Number.isFinite(copyStepMm) ? copyStepMm : 250,
      count: Math.max(1, Math.min(8, Math.round(copyCount || 1))),
      copyContour: copyContourAndLed,
      copyLedGrooves: copyContourAndLed,
    });
    setCopyOpen(false);
  };

  const axisLabels: Record<'x' | 'y' | 'z', string> = {
    x: 'X Ngang',
    y: 'Y Cao',
    z: 'Z Sâu',
  };

  return (
    <div className="space-y-2 pt-1">
      {/* ============================================================ */}
      {/* 1. TẠO RÃNH LED TRÊN TẤM                                     */}
      {/* ============================================================ */}
      <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-card)] p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Lightbulb className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span className="truncate text-[11.5px] font-semibold text-[var(--text-primary)]">
              Rãnh LED âm tấm
            </span>
            {existingGrooves.length > 0 && (
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-400">
                {existingGrooves.length}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() =>
              ledOpen && !editingGrooveId
                ? setLedOpen(false)
                : handleOpenNewGroove()
            }
            className="flex shrink-0 items-center gap-1 rounded-[7px] border border-amber-500/35 bg-amber-500/12 px-2 py-1 text-[10.5px] font-semibold text-amber-400 transition-colors hover:bg-amber-500/22"
          >
            <Plus className="h-3 w-3" />
            <span>Thêm rãnh</span>
          </button>
        </div>

        {/* Existing LED grooves list */}
        {existingGrooves.length > 0 && (
          <div className="space-y-1.5">
            {existingGrooves.map((g) => {
              const faceLabel =
                g.face === 'front' ? faceInfo.front : faceInfo.back;
              const axisTag = g.axis === 'along_u' ? 'Dọc L' : 'Ngang W';
              const anchorTag =
                g.offsetFrom === 'center'
                  ? 'Giữa'
                  : g.offsetFrom === 'end'
                    ? `Cuối -${g.offsetMm}`
                    : `Đầu +${g.offsetMm}`;
              return (
                <div
                  key={g.id}
                  className="flex items-center justify-between gap-1.5 rounded-[7px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" />
                      <span className="truncate text-[11px] font-semibold text-[var(--text-primary)]">
                        {g.label}
                      </span>
                      <span className="font-mono text-[10px] text-amber-400">
                        {g.widthMm}×{g.depthMm}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-[10px] text-[var(--text-muted)]">
                      {faceLabel} · {axisTag} · {anchorTag}mm
                      {g.wireHoleEnabled ? ` · Dây Ø${g.wireHoleDiaMm ?? 8}` : ''}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => handleFlipGrooveFace(g.id)}
                      title="Đảo mặt phay LED"
                      className="rounded p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-elevated)] hover:text-amber-400"
                    >
                      <FlipHorizontal2 className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEditGroove(g)}
                      title="Chỉnh sửa rãnh LED"
                      className="rounded p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteGroove(g.id)}
                      title="Xóa rãnh LED"
                      className="rounded p-1 text-[var(--text-muted)] transition-colors hover:bg-red-500/15 hover:text-red-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Add / Edit LED Groove Editor */}
        {ledOpen && (
          <div className="space-y-2.5 rounded-[8px] border border-amber-500/30 bg-[var(--surface)] p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-amber-400">
                {editingGrooveId ? 'Chỉnh sửa rãnh LED' : 'Tạo rãnh LED mới'}
              </span>
              <span className="font-mono text-[10px] text-[var(--text-muted)]">
                Ván dày {panel.thickness}mm (sâu ≤ {maxDepthMm}mm)
              </span>
            </div>

            {/* Quick aluminum profile presets */}
            <div>
              <span className="text-[10px] font-medium text-[var(--text-secondary)]">
                Thanh nhôm LED chuẩn (Rộng × Sâu mm)
              </span>
              <div className="mt-1 grid grid-cols-5 gap-1">
                {LED_PRESETS.map((p) => {
                  const active =
                    Math.abs(draft.widthMm - p.widthMm) < 0.2 &&
                    Math.abs(draft.depthMm - Math.min(p.depthMm, maxDepthMm)) < 0.2;
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          widthMm: p.widthMm,
                          depthMm: Math.min(p.depthMm, maxDepthMm),
                        }))
                      }
                      className={`rounded-[6px] border py-1 font-mono text-[10px] font-semibold transition-colors ${
                        active
                          ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                          : 'border-[var(--border)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Face & Axis */}
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <span className="text-[10px] font-medium text-[var(--text-secondary)]">
                  Mặt phay
                </span>
                <div className="mt-1 grid grid-cols-2 gap-1">
                  {(['front', 'back'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setDraft((prev) => ({...prev, face: f}))}
                      className={`rounded-[6px] border px-1.5 py-1 text-[10px] font-medium transition-colors ${
                        draft.face === f
                          ? 'border-amber-500 bg-amber-500/18 text-amber-300'
                          : 'border-[var(--border)] bg-[var(--surface-card)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {f === 'front' ? faceInfo.front : faceInfo.back}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="text-[10px] font-medium text-[var(--text-secondary)]">
                  Phương chạy
                </span>
                <div className="mt-1 grid grid-cols-2 gap-1">
                  {(
                    [
                      {id: 'along_u' as LedGrooveAxis, label: 'Dọc L'},
                      {id: 'along_v' as LedGrooveAxis, label: 'Ngang W'},
                    ] as const
                  ).map((ax) => (
                    <button
                      key={ax.id}
                      type="button"
                      onClick={() => setDraft((prev) => ({...prev, axis: ax.id}))}
                      className={`rounded-[6px] border px-1.5 py-1 text-[10px] font-medium transition-colors ${
                        draft.axis === ax.id
                          ? 'border-amber-500 bg-amber-500/18 text-amber-300'
                          : 'border-[var(--border)] bg-[var(--surface-card)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {ax.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Offset anchor & distance */}
            <div className="space-y-1.5">
              <span className="text-[10px] font-medium text-[var(--text-secondary)]">
                Vị trí rãnh &amp; khoảng lùi mép (mm)
              </span>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    {id: 'start' as LedGrooveOffsetAnchor, label: 'Từ mép đầu'},
                    {id: 'center' as LedGrooveOffsetAnchor, label: 'Giữa tâm'},
                    {id: 'end' as LedGrooveOffsetAnchor, label: 'Từ mép cuối'},
                  ] as const
                ).map((anc) => (
                  <button
                    key={anc.id}
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        offsetFrom: anc.id,
                        offsetMm: anc.id === 'center' ? 0 : prev.offsetMm || 50,
                      }))
                    }
                    className={`rounded-[6px] border px-1.5 py-1 text-[10px] font-medium transition-colors ${
                      draft.offsetFrom === anc.id
                        ? 'border-amber-500 bg-amber-500/18 text-amber-300'
                        : 'border-[var(--border)] bg-[var(--surface-card)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {anc.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  value={draft.offsetMm}
                  step={5}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v)) {
                      setDraft((prev) => ({...prev, offsetMm: v}));
                    }
                  }}
                  className="dali-input w-20 px-2 py-1 font-mono text-[11px]"
                />
                <div className="flex flex-1 items-center gap-1">
                  {OFFSET_CHIPS.map((mm) => (
                    <button
                      key={mm}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          offsetFrom:
                            prev.offsetFrom === 'center'
                              ? 'start'
                              : prev.offsetFrom,
                          offsetMm: mm,
                        }))
                      }
                      className="flex-1 rounded-[5px] border border-[var(--border)] bg-[var(--surface-card)] py-0.5 font-mono text-[10px] text-[var(--text-secondary)] hover:border-amber-500/50 hover:text-amber-300"
                    >
                      {mm}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Width / Depth / Margins */}
            <div className="grid grid-cols-4 gap-1.5">
              <label className="space-y-0.5">
                <span className="block text-[9.5px] text-[var(--text-muted)]">
                  Rộng (mm)
                </span>
                <input
                  type="number"
                  min={4}
                  max={40}
                  step={0.5}
                  value={draft.widthMm}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      widthMm: Number(e.target.value) || 17,
                    }))
                  }
                  className="dali-input w-full px-1.5 py-1 font-mono text-[11px]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="block text-[9.5px] text-[var(--text-muted)]">
                  Sâu (mm)
                </span>
                <input
                  type="number"
                  min={2}
                  max={maxDepthMm}
                  step={0.5}
                  value={draft.depthMm}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      depthMm: Math.min(maxDepthMm, Number(e.target.value) || 8),
                    }))
                  }
                  className="dali-input w-full px-1.5 py-1 font-mono text-[11px]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="block text-[9.5px] text-[var(--text-muted)]">
                  Chừa đầu
                </span>
                <input
                  type="number"
                  min={0}
                  max={500}
                  step={5}
                  value={draft.startMarginMm}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      startMarginMm: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="dali-input w-full px-1.5 py-1 font-mono text-[11px]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="block text-[9.5px] text-[var(--text-muted)]">
                  Chừa cuối
                </span>
                <input
                  type="number"
                  min={0}
                  max={500}
                  step={5}
                  value={draft.endMarginMm}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      endMarginMm: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="dali-input w-full px-1.5 py-1 font-mono text-[11px]"
                />
              </label>
            </div>

            {/* Wire routing through-hole */}
            <div className="space-y-1.5 rounded-[7px] border border-[var(--border)] bg-[var(--surface-card)] px-2 py-1.5">
              <label className="flex cursor-pointer items-center gap-2 text-[10.5px] font-medium text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={Boolean(draft.wireHoleEnabled)}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      wireHoleEnabled: e.target.checked,
                    }))
                  }
                  className="h-3.5 w-3.5 accent-amber-500"
                />
                <span>Khoan lỗ xuyên luồn dây nguồn LED</span>
              </label>
              {draft.wireHoleEnabled && (
                <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-[var(--text-muted)]">Ø</span>
                    {[6, 8, 10, 12].map((dia) => (
                      <button
                        key={dia}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({...prev, wireHoleDiaMm: dia}))
                        }
                        className={`flex-1 rounded border py-0.5 font-mono text-[10px] ${
                          (draft.wireHoleDiaMm ?? 8) === dia
                            ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                            : 'border-[var(--border)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {dia}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        {id: 'start' as LedGrooveWireEnd, label: 'Đầu'},
                        {id: 'end' as LedGrooveWireEnd, label: 'Cuối'},
                        {id: 'both' as LedGrooveWireEnd, label: '2 đầu'},
                      ] as const
                    ).map((we) => (
                      <button
                        key={we.id}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({...prev, wireHoleEnd: we.id}))
                        }
                        className={`rounded border py-0.5 text-[10px] ${
                          (draft.wireHoleEnd ?? 'end') === we.id
                            ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                            : 'border-[var(--border)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {we.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleSaveGroove}
                className="flex-1 rounded-[7px] bg-amber-500 py-1.5 text-[11px] font-semibold text-slate-950 transition-colors hover:bg-amber-400"
              >
                {editingGrooveId ? 'Cập nhật rãnh LED' : 'Áp dụng rãnh LED'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setLedOpen(false);
                  setEditingGrooveId(null);
                }}
                className="rounded-[7px] border border-[var(--border)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Hủy
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ============================================================ */}
      {/* 2. SAO CHÉP TẤM (SINGLE / ARRAY DUPLICATE)                   */}
      {/* ============================================================ */}
      <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-card)] p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setCopyOpen((v) => !v)}
            className="flex flex-1 items-center gap-1.5 text-left min-w-0"
          >
            <Copy className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
            <span className="truncate text-[11.5px] font-semibold text-[var(--text-primary)]">
              Sao chép tấm
            </span>
            {panel.isCloned && (
              <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[9.5px] font-semibold text-[var(--accent)]">
                Bản sao
              </span>
            )}
            {copyOpen ? (
              <ChevronUp className="ml-auto h-3.5 w-3.5 text-[var(--text-muted)]" />
            ) : (
              <ChevronDown className="ml-auto h-3.5 w-3.5 text-[var(--text-muted)]" />
            )}
          </button>
          {!copyOpen && (
            <button
              type="button"
              onClick={handleSubmitCopy}
              title={`Nhân bản nhanh +${copyStepMm}mm theo trục ${copyAxis.toUpperCase()}`}
              className="shrink-0 rounded-[7px] border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-2 py-1 text-[10.5px] font-semibold text-[var(--accent)] transition-colors hover:bg-[var(--accent)] hover:text-white"
            >
              +1 Bản sao
            </button>
          )}
        </div>

        {copyOpen && (
          <div className="space-y-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] p-2.5">
            {/* Axis selector */}
            <div>
              <span className="text-[10px] font-medium text-[var(--text-secondary)]">
                Trục dịch chuyển bản sao
              </span>
              <div className="mt-1 grid grid-cols-3 gap-1">
                {(['x', 'y', 'z'] as const).map((ax) => (
                  <button
                    key={ax}
                    type="button"
                    onClick={() => setCopyAxis(ax)}
                    className={`rounded-[6px] border py-1 text-[10.5px] font-semibold transition-colors ${
                      copyAxis === ax
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border)] bg-[var(--surface-card)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {axisLabels[ax]}
                  </button>
                ))}
              </div>
            </div>

            {/* Step & Count */}
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-0.5">
                <span className="block text-[10px] text-[var(--text-secondary)]">
                  Bước dịch (mm)
                </span>
                <input
                  type="number"
                  step={10}
                  value={copyStepMm}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v)) setCopyStepMm(v);
                  }}
                  className="dali-input w-full px-2 py-1 font-mono text-[11px]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="block text-[10px] text-[var(--text-secondary)]">
                  Số bản sao (1–8)
                </span>
                <input
                  type="number"
                  min={1}
                  max={8}
                  step={1}
                  value={copyCount}
                  onChange={(e) =>
                    setCopyCount(
                      Math.max(1, Math.min(8, Math.round(Number(e.target.value) || 1))),
                    )
                  }
                  className="dali-input w-full px-2 py-1 font-mono text-[11px]"
                />
              </label>
            </div>

            {/* Quick step presets */}
            <div className="grid grid-cols-5 gap-1">
              {[
                {label: `+${panel.thickness}`, val: panel.thickness},
                {label: `-${panel.thickness}`, val: -panel.thickness},
                {label: '+200', val: 200},
                {label: '+300', val: 300},
                {label: '-300', val: -300},
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => setCopyStepMm(chip.val)}
                  className="rounded-[5px] border border-[var(--border)] bg-[var(--surface-card)] py-0.5 font-mono text-[10px] text-[var(--text-secondary)] hover:border-[var(--accent)]/50 hover:text-[var(--accent)]"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {/* Copy Contour & LED toggle */}
            <label className="flex cursor-pointer items-center gap-2 text-[10.5px] font-medium text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={copyContourAndLed}
                onChange={(e) => setCopyContourAndLed(e.target.checked)}
                className="h-3.5 w-3.5 accent-[var(--accent)]"
              />
              <span>Sao chép kèm rãnh LED &amp; biên dạng 2D</span>
            </label>

            <button
              type="button"
              onClick={handleSubmitCopy}
              className="flex w-full items-center justify-center gap-1.5 rounded-[7px] bg-[var(--accent)] py-1.5 text-[11.5px] font-semibold text-white transition-opacity hover:opacity-90"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>
                Tạo {copyCount} bản sao ({copyStepMm >= 0 ? `+${copyStepMm}` : copyStepMm}mm · {copyAxis.toUpperCase()})
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
