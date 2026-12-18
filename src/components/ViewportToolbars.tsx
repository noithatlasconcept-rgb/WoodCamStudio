import {useEffect, useRef, useState} from 'react';
import {
  AlignHorizontalJustifyStart,
  Box,
  Crosshair,
  DoorOpen,
  Eye,
  EyeOff,
  Hand,
  Keyboard,
  Layers,
  Magnet,
  Maximize2,
  MousePointer2,
  Move,
  Orbit,
  PaintBucket,
  RotateCcw,
  Ruler,
  Scissors,
  Sliders,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {NumericInput} from './NumericInput';
import {
  CabinetModule,
  CameraViewId,
  Panel,
  PartVisibility,
  RoomConfig,
  SectionCutState,
  SelectionMode,
  ShortcutMap,
  SnapConfig,
  SnapPoint3D,
  ViewportNavTool,
} from '../types/cabinet';

interface ViewportToolbarsProps {
  activeModule: CabinetModule | null;
  room: RoomConfig;
  partVisibility: PartVisibility;
  onChangePartVisibility: (next: PartVisibility) => void;
  hiddenPanels: Panel[];
  selectedPanel: Panel | null;
  onHideSelected: () => void;
  onUnhidePanel: (panelId: string) => void;
  onUnhideAllPanels: () => void;
  shortcuts: ShortcutMap;
  onOpenShortcutsModal: () => void;
  navTool: ViewportNavTool;
  onChangeNavTool: (tool: ViewportNavTool) => void;
  showEdgeBanding3D: boolean;
  onToggleEdgeBanding3D: () => void;
  showJoinery3D: boolean;
  onToggleJoinery3D: () => void;
  showDimensions3D: boolean;
  onToggleDimensions3D: () => void;
  xrayMode: boolean;
  onToggleXrayMode: () => void;
  cameraView: CameraViewId;
  onSelectCameraView: (view: CameraViewId) => void;
  onZoomFit: () => void;
  sectionCut: SectionCutState;
  onChangeSectionCut: (next: SectionCutState) => void;
  selectionMode: SelectionMode;
  onChangeSelectionMode: (mode: SelectionMode) => void;
  moveMode: boolean;
  onToggleMoveMode: () => void;
  snapConfig: SnapConfig;
  onChangeSnapConfig: (next: SnapConfig) => void;
  pointSnapMode: boolean;
  pointSnapSource: SnapPoint3D | null;
  onTogglePointSnapMode: () => void;
  onResetPointSnapSource: () => void;
  alignPanelOpen: boolean;
  onToggleAlignPanel: () => void;
  onOpenDeepEditor: () => void;
  openDoors: boolean;
  onToggleOpenDoors: () => void;
  explodeAmount: number;
  onChangeExplodeAmount: (val: number) => void;
}

type OpenPopover =
  | null
  | 'visibility'
  | 'hidden'
  | 'camera'
  | 'section'
  | 'explode'
  | 'snap';

const CAMERA_VIEWS: {id: CameraViewId; label: string; short: string}[] = [
  {id: 'iso', label: 'Phối cảnh 3D (ISO)', short: '3D'},
  {id: 'front', label: 'Mặt đứng (Front)', short: 'Trước'},
  {id: 'top', label: 'Mặt bằng (Top)', short: 'Trên'},
  {id: 'left', label: 'Mặt trái (Left)', short: 'Trái'},
  {id: 'right', label: 'Mặt phải (Right)', short: 'Phải'},
  {id: 'back', label: 'Mặt sau (Back)', short: 'Sau'},
];

const VISIBILITY_ITEMS: {key: keyof PartVisibility; label: string}[] = [
  {key: 'doors', label: 'Cánh tủ & Mặt kéo'},
  {key: 'carcass', label: 'Thùng tủ (Hồi, Nóc, Đáy)'},
  {key: 'internals', label: 'Đợt & Vách chia trong'},
  {key: 'back', label: 'Tấm hậu 9mm'},
  {key: 'walls', label: 'Khung phòng & Tường'},
];

export function ViewportToolbars({
  activeModule,
  room,
  partVisibility,
  onChangePartVisibility,
  hiddenPanels,
  selectedPanel,
  onHideSelected,
  onUnhidePanel,
  onUnhideAllPanels,
  shortcuts,
  onOpenShortcutsModal,
  navTool,
  onChangeNavTool,
  showEdgeBanding3D,
  onToggleEdgeBanding3D,
  showJoinery3D,
  onToggleJoinery3D,
  showDimensions3D,
  onToggleDimensions3D,
  xrayMode,
  onToggleXrayMode,
  cameraView,
  onSelectCameraView,
  onZoomFit,
  sectionCut,
  onChangeSectionCut,
  selectionMode,
  onChangeSelectionMode,
  moveMode,
  onToggleMoveMode,
  snapConfig,
  onChangeSnapConfig,
  pointSnapMode,
  pointSnapSource,
  onTogglePointSnapMode,
  onResetPointSnapSource,
  alignPanelOpen,
  onToggleAlignPanel,
  onOpenDeepEditor,
  openDoors,
  onToggleOpenDoors,
  explodeAmount,
  onChangeExplodeAmount,
}: ViewportToolbarsProps) {
  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current) return;
      if (!rootRef.current.contains(e.target as Node)) {
        setOpenPopover(null);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, []);

  const togglePopover = (id: OpenPopover) => {
    setOpenPopover((cur) => (cur === id ? null : id));
  };

  const hiddenCount = (
    Object.keys(partVisibility) as (keyof PartVisibility)[]
  ).filter((k) => !partVisibility[k]).length;

  const currentCamShort =
    CAMERA_VIEWS.find((v) => v.id === cameraView)?.short ?? '3D';

  const maxAxisVal =
    sectionCut.axis === 'x'
      ? room.width
      : sectionCut.axis === 'y'
        ? room.ceilingHeight
        : room.depth;

  const canHideNow = Boolean(selectedPanel || activeModule);

  const btnBase =
    'flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0';
  const btnIdle = 'text-slate-300 hover:bg-white/[0.08] hover:text-white';
  const btnActive = 'bg-blue-500/20 text-blue-300 ring-1 ring-blue-400/35';
  const btnSolidActive = 'bg-blue-600 text-white shadow-sm shadow-blue-950/50';
  const dockSurface =
    'rounded-xl border border-white/[0.09] bg-[#131722]/92 shadow-[0_12px_36px_rgba(0,0,0,0.45)] backdrop-blur-md';
  const popoverSurface =
    'rounded-xl border border-white/[0.1] bg-[#161B27]/96 shadow-[0_20px_50px_rgba(0,0,0,0.6)] backdrop-blur-md';

  return (
    <div ref={rootRef} className="pointer-events-none absolute inset-0 z-20">
      {/* TOP-CENTER COMPACT STUDIO STRIP — Positioned safely between Left & Right floating panels */}
      <div className="pointer-events-auto absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5">
        <div className={`relative flex items-center gap-0.5 p-1 ${dockSurface}`}>
          {/* Visibility Popover Trigger */}
          <button
            type="button"
            onClick={() => togglePopover('visibility')}
            title="Ẩn / Hiện nhóm chi tiết"
            className={`${btnBase} ${
              openPopover === 'visibility' || hiddenCount > 0
                ? btnActive
                : btnIdle
            }`}
          >
            {hiddenCount > 0 ? (
              <EyeOff className="h-3.5 w-3.5" />
            ) : (
              <Eye className="h-3.5 w-3.5" />
            )}
            <span className="hidden xl:inline">Hiển thị</span>
            {hiddenCount > 0 && (
              <span className="rounded bg-blue-500/30 px-1 font-mono text-[10px] text-blue-200">
                -{hiddenCount}
              </span>
            )}
          </button>

          {/* Hide Selected Panel/Module */}
          <button
            type="button"
            disabled={!canHideNow}
            onClick={onHideSelected}
            title={
              selectedPanel
                ? `Ẩn tấm ${selectedPanel.code} (${shortcuts.hideSelected})`
                : activeModule
                  ? `Ẩn khối ${activeModule.code} (${shortcuts.hideSelected})`
                  : `Chọn chi tiết để ẩn (${shortcuts.hideSelected})`
            }
            className={`${btnBase} ${
              canHideNow
                ? btnIdle
                : 'cursor-not-allowed text-slate-600'
            }`}
          >
            <EyeOff className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">Ẩn</span>
          </button>

          {/* Hidden Parts Manager Trigger */}
          {hiddenPanels.length > 0 && (
            <button
              type="button"
              onClick={() => togglePopover('hidden')}
              title={`Đang ẩn ${hiddenPanels.length} chi tiết (${shortcuts.unhideAll} để hiện lại)`}
              className={`${btnBase} ${
                openPopover === 'hidden'
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'bg-amber-500/18 text-amber-300 ring-1 ring-amber-400/35 hover:bg-amber-500/28'
              }`}
            >
              <span>Đang ẩn ({hiddenPanels.length})</span>
            </button>
          )}

          <span className="mx-0.5 h-4 w-px bg-white/[0.08]" />

          {/* Overlay toggles */}
          <button
            type="button"
            onClick={onToggleEdgeBanding3D}
            title="Hiện màu nẹp chỉ dán cạnh 3D"
            className={`${btnBase} ${showEdgeBanding3D ? btnActive : btnIdle}`}
          >
            <PaintBucket className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">Nẹp</span>
          </button>

          <button
            type="button"
            onClick={onToggleJoinery3D}
            title="Hiện Cam / Chốt gỗ / Bản lề 3D"
            className={`${btnBase} ${showJoinery3D ? btnActive : btnIdle}`}
          >
            <Wrench className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">Cam</span>
          </button>

          <button
            type="button"
            onClick={onToggleXrayMode}
            title={`Chế độ X-Ray (${shortcuts.toggleXray})`}
            className={`${btnBase} ${xrayMode ? btnActive : btnIdle}`}
          >
            <Layers className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleDimensions3D}
            title="Kích thước bao tủ trên 3D"
            className={`${btnBase} ${showDimensions3D ? btnActive : btnIdle}`}
          >
            <Ruler className="h-3.5 w-3.5" />
          </button>

          <span className="mx-0.5 h-4 w-px bg-white/[0.08]" />

          {/* SketchUp Mouse Navigation Tools */}
          <button
            type="button"
            onClick={() => onChangeNavTool('select')}
            title={`Chọn đối tượng (${shortcuts.selectTool}) · Chuột giữa: Xoay · Shift+Giữa: Pan`}
            className={`${btnBase} ${navTool === 'select' ? btnSolidActive : btnIdle}`}
          >
            <MousePointer2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onChangeNavTool('orbit')}
            title={`Xoay camera kiểu SketchUp (${shortcuts.orbitTool})`}
            className={`${btnBase} ${navTool === 'orbit' ? btnSolidActive : btnIdle}`}
          >
            <Orbit className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onChangeNavTool('pan')}
            title={`Di chuyển camera Pan (${shortcuts.panTool})`}
            className={`${btnBase} ${navTool === 'pan' ? btnSolidActive : btnIdle}`}
          >
            <Hand className="h-3.5 w-3.5" />
          </button>

          <span className="mx-0.5 h-4 w-px bg-white/[0.08]" />

          {/* Camera Views Popover */}
          <button
            type="button"
            onClick={() => togglePopover('camera')}
            title="Góc nhìn Camera"
            className={`${btnBase} ${openPopover === 'camera' ? btnActive : btnIdle}`}
          >
            <Box className="h-3.5 w-3.5" />
            <span>{currentCamShort}</span>
          </button>

          <button
            type="button"
            onClick={onZoomFit}
            title={`Zoom Fit toàn cảnh (${shortcuts.zoomFit})`}
            className={`${btnBase} ${btnIdle}`}
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>

          {/* Section Cut */}
          <button
            type="button"
            onClick={() => togglePopover('section')}
            title="Mặt cắt Section Cut"
            className={`${btnBase} ${
              sectionCut.enabled
                ? 'bg-red-500/20 text-red-300 ring-1 ring-red-400/40'
                : openPopover === 'section'
                  ? btnActive
                  : btnIdle
            }`}
          >
            <Scissors className="h-3.5 w-3.5" />
          </button>

          {/* Keyboard Shortcuts */}
          <button
            type="button"
            onClick={onOpenShortcutsModal}
            title="Cài đặt phím tắt & điều khiển chuột SketchUp"
            className={`${btnBase} ${btnIdle}`}
          >
            <Keyboard className="h-3.5 w-3.5" />
          </button>

          {/* Popover: Part Visibility */}
          {openPopover === 'visibility' && (
            <div className={`absolute top-10 left-0 w-64 p-3 ${popoverSurface}`}>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Hiển thị lớp đối tượng
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChangePartVisibility({
                      doors: true,
                      carcass: true,
                      internals: true,
                      back: true,
                      walls: true,
                    })
                  }
                  className="text-[11px] font-medium text-blue-400 hover:text-blue-300"
                >
                  Hiện tất cả
                </button>
              </div>
              <div className="space-y-1">
                {VISIBILITY_ITEMS.map((item) => {
                  const checked = partVisibility[item.key];
                  return (
                    <label
                      key={item.key}
                      className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-xs text-slate-200 hover:bg-white/[0.06]"
                    >
                      <span>{item.label}</span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          onChangePartVisibility({
                            ...partVisibility,
                            [item.key]: e.target.checked,
                          })
                        }
                        className="h-3.5 w-3.5 accent-blue-500"
                      />
                    </label>
                  );
                })}
              </div>
              <div className="mt-2.5 flex items-center justify-between border-t border-white/[0.08] pt-2">
                <span className="text-[11px] text-slate-400">
                  Ẩn nhanh cánh ({shortcuts.toggleDoors})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChangePartVisibility({
                      ...partVisibility,
                      doors: !partVisibility.doors,
                    })
                  }
                  className="rounded-md bg-white/[0.07] px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/[0.12]"
                >
                  {partVisibility.doors ? 'Ẩn cánh' : 'Hiện cánh'}
                </button>
              </div>
            </div>
          )}

          {/* Popover: Hidden Panels */}
          {openPopover === 'hidden' && (
            <div className={`absolute top-10 left-12 w-72 p-3 ${popoverSurface}`}>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Chi tiết đang ẩn ({hiddenPanels.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onUnhideAllPanels();
                    setOpenPopover(null);
                  }}
                  className="flex items-center gap-1 text-[11px] font-semibold text-blue-400 hover:text-blue-300"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Hiện hết ({shortcuts.unhideAll})</span>
                </button>
              </div>
              <div className="max-h-52 space-y-1 overflow-y-auto pr-0.5">
                {hiddenPanels.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-white/[0.07] bg-white/[0.03] px-2 py-1.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-100">
                        <span className="font-mono text-amber-400">{p.code}</span>{' '}
                        · {p.name}
                      </div>
                      <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {p.finishedLength}×{p.finishedWidth}×{p.thickness}mm
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onUnhidePanel(p.id)}
                      className="flex shrink-0 items-center gap-1 rounded-md border border-white/[0.1] bg-white/[0.06] px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/[0.12]"
                    >
                      <Eye className="h-3 w-3 text-blue-400" />
                      <span>Hiện</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Popover: Camera Views */}
          {openPopover === 'camera' && (
            <div className={`absolute top-10 right-14 w-48 p-1.5 ${popoverSurface}`}>
              {CAMERA_VIEWS.map((view) => (
                <button
                  key={view.id}
                  type="button"
                  onClick={() => {
                    onSelectCameraView(view.id);
                    setOpenPopover(null);
                  }}
                  className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                    cameraView === view.id
                      ? 'bg-blue-500/20 font-semibold text-blue-300'
                      : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <span>{view.label}</span>
                  <span className="font-mono text-[10px] text-slate-500">
                    {view.short}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Popover: Section Cut */}
          {openPopover === 'section' && (
            <div className={`absolute top-10 right-0 w-72 p-3 ${popoverSurface}`}>
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Mặt cắt Section Cut
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChangeSectionCut({
                      ...sectionCut,
                      enabled: !sectionCut.enabled,
                    })
                  }
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    sectionCut.enabled
                      ? 'bg-red-600 text-white hover:bg-red-500'
                      : 'bg-white/[0.08] text-slate-200 hover:bg-white/[0.14]'
                  }`}
                >
                  {sectionCut.enabled ? 'Đang cắt' : 'Bật cắt'}
                </button>
              </div>

              <div className="mb-2.5 grid grid-cols-3 gap-1">
                {(
                  [
                    {axis: 'x', label: 'Trục X (Ngang)'},
                    {axis: 'y', label: 'Trục Y (Cao)'},
                    {axis: 'z', label: 'Trục Z (Sâu)'},
                  ] as const
                ).map((item) => (
                  <button
                    key={item.axis}
                    type="button"
                    onClick={() =>
                      onChangeSectionCut({
                        ...sectionCut,
                        enabled: true,
                        axis: item.axis,
                        positionMm: Math.round(
                          (item.axis === 'x'
                            ? room.width
                            : item.axis === 'y'
                              ? room.ceilingHeight
                              : room.depth) * 0.55,
                        ),
                      })
                    }
                    className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                      sectionCut.axis === item.axis
                        ? 'bg-blue-600 text-white'
                        : 'bg-white/[0.05] text-slate-300 hover:bg-white/[0.1]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Vị trí lát cắt</span>
                  <span className="font-mono font-semibold text-slate-100 tabular-nums">
                    {sectionCut.positionMm} mm
                  </span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={maxAxisVal}
                  step={10}
                  value={Math.min(maxAxisVal, sectionCut.positionMm)}
                  onChange={(e) =>
                    onChangeSectionCut({
                      ...sectionCut,
                      enabled: true,
                      positionMm: Number(e.target.value),
                    })
                  }
                  className="w-full accent-red-500"
                />
                <div className="flex items-center justify-between pt-1">
                  <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300">
                    <input
                      type="checkbox"
                      checked={sectionCut.inverted}
                      onChange={(e) =>
                        onChangeSectionCut({
                          ...sectionCut,
                          inverted: e.target.checked,
                        })
                      }
                      className="accent-red-500"
                    />
                    <span>Đảo chiều cắt</span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeSectionCut({...sectionCut, enabled: false})
                    }
                    className="text-[11px] font-medium text-slate-400 hover:text-slate-200"
                  >
                    Tắt cắt
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Point-to-Point Snap Active Prompt Banner (compact dark HUD right below top strip) */}
      {pointSnapMode && activeModule && (
        <div className="pointer-events-auto absolute top-13 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-lg border border-blue-400/40 bg-[#141A29]/95 px-3 py-1.5 text-xs text-slate-100 shadow-lg backdrop-blur-md">
          <Crosshair className="h-3.5 w-3.5 shrink-0 text-blue-400" />
          {!pointSnapSource ? (
            <span>
              <strong className="text-blue-300">Bước 1:</strong> Chọn điểm mốc trên{' '}
              <span className="font-mono font-semibold text-white">
                {activeModule.code}
              </span>
            </span>
          ) : (
            <span>
              <strong className="text-emerald-400">Bước 2:</strong> Chọn điểm đích để ghép{' '}
              <span className="font-mono font-semibold text-white">
                {activeModule.code}
              </span>
            </span>
          )}
          {pointSnapSource && (
            <button
              type="button"
              onClick={onResetPointSnapSource}
              className="rounded bg-white/[0.08] px-1.5 py-0.5 text-[11px] text-slate-200 hover:bg-white/[0.15]"
            >
              Chọn lại
            </button>
          )}
          <button
            type="button"
            onClick={onTogglePointSnapMode}
            className="rounded bg-blue-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-blue-500"
          >
            Thoát (Esc)
          </button>
        </div>
      )}

      {/* BOTTOM-CENTER FLOATING STUDIO DOCK (Dribbble-inspired 3D tool dock) */}
      <div className="pointer-events-auto absolute bottom-3 left-1/2 -translate-x-1/2">
        <div className={`relative flex items-center gap-1 p-1.5 ${dockSurface}`}>
          {/* Selection Mode: Group vs Single Panel */}
          <div className="flex items-center rounded-lg bg-[#0C0F16] p-0.5 ring-1 ring-white/[0.06]">
            <button
              type="button"
              onClick={() => onChangeSelectionMode('group')}
              title="Chọn cả khối tủ (Nhấp đúp để tách chọn tấm)"
              className={`flex h-7 items-center gap-1 rounded-md px-2.5 text-[11px] font-medium transition-colors ${
                selectionMode === 'group'
                  ? 'bg-[#222839] text-white shadow-xs'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Box className="h-3.5 w-3.5" />
              <span>Khối</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeSelectionMode('panel')}
              title="Chọn trực tiếp từng tấm ván riêng lẻ"
              className={`flex h-7 items-center gap-1 rounded-md px-2.5 text-[11px] font-medium transition-colors ${
                selectionMode === 'panel'
                  ? 'bg-[#222839] text-white shadow-xs'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <MousePointer2 className="h-3.5 w-3.5" />
              <span>Tấm</span>
            </button>
          </div>

          <span className="mx-0.5 h-5 w-px bg-white/[0.08]" />

          {/* Move Gizmo */}
          <button
            type="button"
            disabled={!activeModule}
            onClick={onToggleMoveMode}
            title={`Kéo di chuyển khối tủ (${shortcuts.moveModule})`}
            className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-40 ${
              moveMode ? btnSolidActive : btnIdle
            }`}
          >
            <Move className="h-3.5 w-3.5" />
            <span>Di chuyển</span>
          </button>

          {/* OSNAP Config */}
          <button
            type="button"
            onClick={() => togglePopover('snap')}
            title="Cài đặt Bắt điểm từ tính (OSNAP)"
            className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
              openPopover === 'snap'
                ? btnActive
                : snapConfig.enabled
                  ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30 hover:bg-emerald-500/25'
                  : btnIdle
            }`}
          >
            <Magnet className="h-3.5 w-3.5" />
            <span className="hidden md:inline">OSNAP</span>
          </button>

          {/* Point-to-Point Snap */}
          <button
            type="button"
            disabled={!activeModule}
            onClick={onTogglePointSnapMode}
            title={`Bắt điểm 2 chạm (${shortcuts.pointSnap})`}
            className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-40 ${
              pointSnapMode ? btnSolidActive : btnIdle
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Bắt điểm</span>
          </button>

          {/* Align Panel Toggle */}
          <button
            type="button"
            disabled={!activeModule}
            onClick={onToggleAlignPanel}
            title={`Bảng căn chỉnh Align (${shortcuts.alignPanel})`}
            className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-40 ${
              alignPanelOpen ? btnSolidActive : btnIdle
            }`}
          >
            <AlignHorizontalJustifyStart className="h-3.5 w-3.5" />
            <span>Align</span>
          </button>

          <span className="mx-0.5 h-5 w-px bg-white/[0.08]" />

          {/* Open Doors */}
          <button
            type="button"
            disabled={!activeModule}
            onClick={onToggleOpenDoors}
            title="Mở / Đóng toàn bộ cánh tủ và ngăn kéo"
            className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-40 ${
              openDoors ? btnActive : btnIdle
            }`}
          >
            <DoorOpen className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Mở cánh</span>
          </button>

          {/* Explode View */}
          <button
            type="button"
            disabled={!activeModule}
            onClick={() => togglePopover('explode')}
            title="Tách lắp ghép (Explode View)"
            className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-40 ${
              explodeAmount > 0 || openPopover === 'explode' ? btnActive : btnIdle
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">
              {explodeAmount > 0 ? `Tách ${Math.round(explodeAmount * 100)}%` : 'Tách khối'}
            </span>
          </button>

          <span className="mx-0.5 h-5 w-px bg-white/[0.08]" />

          {/* Deep Studio Editor Primary Action */}
          <button
            type="button"
            disabled={!activeModule}
            onClick={onOpenDeepEditor}
            title="Mở Studio chỉnh sửa chuyên sâu khối tủ & 2D Contour"
            className="flex h-8 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white shadow-sm shadow-blue-950/60 transition-colors hover:bg-blue-500 disabled:opacity-40 whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Chỉnh sâu</span>
          </button>

          {/* Popover: OSNAP Settings */}
          {openPopover === 'snap' && (
            <div className={`absolute bottom-12 left-28 w-72 p-3 ${popoverSurface}`}>
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Bắt điểm từ tính (OSNAP)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChangeSnapConfig({
                      ...snapConfig,
                      enabled: !snapConfig.enabled,
                    })
                  }
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                    snapConfig.enabled
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white/[0.08] text-slate-300'
                  }`}
                >
                  {snapConfig.enabled ? 'Đang bật' : 'Đang tắt'}
                </button>
              </div>
              <div className="space-y-1.5 text-xs text-slate-200">
                <label className="flex cursor-pointer items-center justify-between rounded px-1.5 py-1 hover:bg-white/[0.05]">
                  <span>Bắt góc tủ (Endpoint)</span>
                  <input
                    type="checkbox"
                    checked={snapConfig.corners}
                    onChange={(e) =>
                      onChangeSnapConfig({
                        ...snapConfig,
                        corners: e.target.checked,
                      })
                    }
                    className="accent-emerald-500"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded px-1.5 py-1 hover:bg-white/[0.05]">
                  <span>Bắt trung điểm (Midpoint)</span>
                  <input
                    type="checkbox"
                    checked={snapConfig.midpoints}
                    onChange={(e) =>
                      onChangeSnapConfig({
                        ...snapConfig,
                        midpoints: e.target.checked,
                      })
                    }
                    className="accent-emerald-500"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded px-1.5 py-1 hover:bg-white/[0.05]">
                  <span>Bắt tường phòng & Sàn (0mm)</span>
                  <input
                    type="checkbox"
                    checked={snapConfig.walls}
                    onChange={(e) =>
                      onChangeSnapConfig({
                        ...snapConfig,
                        walls: e.target.checked,
                      })
                    }
                    className="accent-emerald-500"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2 pt-1.5">
                  <div>
                    <div className="mb-1 text-[10px] text-slate-400">
                      Bán kính hút (mm)
                    </div>
                    <NumericInput
                      value={snapConfig.toleranceMm}
                      min={5}
                      max={100}
                      step={5}
                      onChange={(val) =>
                        onChangeSnapConfig({...snapConfig, toleranceMm: val})
                      }
                      className="w-full rounded-md border border-white/[0.1] bg-[#1B1F2B] px-2 py-1 text-xs font-mono text-slate-100"
                    />
                  </div>
                  <div>
                    <div className="mb-1 text-[10px] text-slate-400">
                      Bước lưới (mm)
                    </div>
                    <NumericInput
                      value={snapConfig.gridStepMm}
                      min={1}
                      max={100}
                      step={5}
                      onChange={(val) =>
                        onChangeSnapConfig({...snapConfig, gridStepMm: val})
                      }
                      className="w-full rounded-md border border-white/[0.1] bg-[#1B1F2B] px-2 py-1 text-xs font-mono text-slate-100"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Popover: Explode Slider */}
          {openPopover === 'explode' && (
            <div className={`absolute right-12 bottom-12 w-60 p-3 ${popoverSurface}`}>
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200">
                  Tách lắp ghép (Explode)
                </span>
                <span className="font-mono font-semibold text-blue-400 tabular-nums">
                  {Math.round(explodeAmount * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={explodeAmount}
                onChange={(e) => onChangeExplodeAmount(Number(e.target.value))}
                className="w-full accent-blue-500"
              />
              <div className="mt-2 flex justify-between">
                {[0, 0.35, 0.7, 1].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => onChangeExplodeAmount(v)}
                    className="rounded bg-white/[0.07] px-2 py-0.5 text-[10px] font-mono text-slate-300 hover:bg-white/[0.14]"
                  >
                    {Math.round(v * 100)}%
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
