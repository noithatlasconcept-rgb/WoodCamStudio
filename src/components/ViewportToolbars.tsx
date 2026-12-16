import React, {useState} from 'react';
import {
  AlignStartVertical,
  ArrowDownToLine,
  ArrowLeftToLine,
  ArrowRightToLine,
  Box,
  Compass,
  Crosshair,
  DoorClosed,
  DoorOpen,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Hand,
  Home,
  Keyboard,
  Layers,
  LayoutList,
  Magnet,
  Maximize2,
  MousePointer2,
  MousePointerClick,
  Move,
  Orbit,
  Paintbrush,
  PanelBottom,
  Ruler,
  Scissors,
  SlidersHorizontal,
  Square,
  SquareDashed,
  SquareSplitHorizontal,
  X,
} from 'lucide-react';
import {
  CabinetModule,
  CameraViewId,
  Panel,
  PartVisibility,
  RoomConfig,
  SectionCutState,
  SelectionMode,
  ShortcutMap,
  SnapAxisLock,
  SnapConfig,
  SnapPoint3D,
  ViewportNavTool,
} from '../types/cabinet';

interface ViewportToolbarsProps {
  activeModule: CabinetModule | null;
  room: RoomConfig;
  partVisibility: PartVisibility;
  onChangePartVisibility: (next: PartVisibility) => void;
  // Individual part hide / unhide + shortcuts
  hiddenPanels: Panel[];
  selectedPanel: Panel | null;
  onHideSelected: () => void;
  onUnhidePanel: (panelId: string) => void;
  onUnhideAllPanels: () => void;
  shortcuts: ShortcutMap;
  onOpenShortcutsModal: () => void;
  // SketchUp camera navigation tool
  navTool: ViewportNavTool;
  onChangeNavTool: (tool: ViewportNavTool) => void;
  // Visual inspection overlays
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
  // OSNAP & Align props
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

export const ViewportToolbars: React.FC<ViewportToolbarsProps> = ({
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
}) => {
  const [hiddenMenuOpen, setHiddenMenuOpen] = useState(false);

  const togglePart = (key: keyof PartVisibility) => {
    onChangePartVisibility({
      ...partVisibility,
      [key]: !partVisibility[key],
    });
  };

  const sectionRange =
    sectionCut.axis === 'x'
      ? {min: -Math.round(room.width / 2), max: Math.round(room.width / 2)}
      : sectionCut.axis === 'y'
        ? {min: 50, max: Math.round(room.ceilingHeight)}
        : {min: -Math.round(room.depth / 2), max: Math.round(room.depth / 2)};

  const visibilityItems: {
    key: keyof PartVisibility;
    label: string;
    title: string;
    icon: React.ReactNode;
  }[] = [
    {
      key: 'doors',
      label: 'Cánh',
      title: `Ẩn/Hiện cánh tủ & mặt ngăn kéo (Phím ${shortcuts.toggleDoors})`,
      icon: <DoorClosed className="h-3.5 w-3.5" />,
    },
    {
      key: 'carcass',
      label: 'Thùng',
      title: 'Ẩn/Hiện chi tiết thùng tủ (hồi, nóc, đáy, chân đế)',
      icon: <Box className="h-3.5 w-3.5" />,
    },
    {
      key: 'internals',
      label: 'Đợt/Kéo',
      title: 'Ẩn/Hiện đợt ngang & thùng ngăn kéo bên trong',
      icon: <LayoutList className="h-3.5 w-3.5" />,
    },
    {
      key: 'back',
      label: 'Hậu',
      title: 'Ẩn/Hiện tấm hậu tủ',
      icon: <SquareSplitHorizontal className="h-3.5 w-3.5" />,
    },
    {
      key: 'walls',
      label: 'Tường',
      title: 'Ẩn/Hiện tường bao phòng',
      icon: <Home className="h-3.5 w-3.5" />,
    },
  ];

  const cameraButtons: {
    id: CameraViewId;
    label: string;
    title: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'iso',
      label: '3D',
      title: 'Góc nhìn phối cảnh 3D (Isometric)',
      icon: <Compass className="h-3.5 w-3.5" />,
    },
    {
      id: 'front',
      label: 'Trước',
      title: 'Mặt đứng chính diện',
      icon: <Square className="h-3.5 w-3.5" />,
    },
    {
      id: 'back',
      label: 'Sau',
      title: 'Mặt đứng sau',
      icon: <SquareDashed className="h-3.5 w-3.5" />,
    },
    {
      id: 'left',
      label: 'Trái',
      title: 'Mặt cạnh trái',
      icon: <ArrowLeftToLine className="h-3.5 w-3.5" />,
    },
    {
      id: 'right',
      label: 'Phải',
      title: 'Mặt cạnh phải',
      icon: <ArrowRightToLine className="h-3.5 w-3.5" />,
    },
    {
      id: 'top',
      label: 'Bằng',
      title: 'Mặt bằng từ trên xuống',
      icon: <ArrowDownToLine className="h-3.5 w-3.5" />,
    },
  ];

  const axisLocks: {id: SnapAxisLock; label: string; title: string}[] = [
    {id: 'xyz', label: 'XYZ', title: 'Bắt điểm tự do cả 3 trục X, Y, Z'},
    {
      id: 'xz',
      label: 'XZ',
      title: 'Chỉ di chuyển trên mặt bằng ngang (giữ nguyên cao độ Y)',
    },
    {id: 'x', label: 'X', title: 'Khóa chỉ trượt theo trục ngang X'},
    {id: 'y', label: 'Y', title: 'Khóa chỉ nâng/hạ theo cao độ Y'},
    {id: 'z', label: 'Z', title: 'Khóa chỉ trượt ra/vào theo chiều sâu Z'},
  ];

  return (
    <>
      {/* TOP-LEFT: Part Visibility, Hide Selected Detail & Visual Inspection Strip */}
      <div className="absolute top-3 left-3 z-10 flex flex-col items-start gap-1.5">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white px-1.5 py-1 shadow-xs">
          {visibilityItems.map((item) => {
            const visible = partVisibility[item.key];
            return (
              <button
                key={item.key}
                type="button"
                title={item.title}
                onClick={() => togglePart(item.key)}
                className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                  visible
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-400 line-through hover:text-slate-700'
                }`}
              >
                {item.icon}
                <span className="hidden xl:inline">{item.label}</span>
              </button>
            );
          })}

          <span className="mx-0.5 h-4 w-px bg-slate-200" />

          {/* Hide Selected Detail / Module Button */}
          <button
            type="button"
            disabled={!selectedPanel && !activeModule}
            title={
              selectedPanel
                ? `Ẩn tấm đang chọn (${selectedPanel.code}) — Phím ${shortcuts.hideSelected}`
                : activeModule
                  ? `Ẩn toàn bộ khối ${activeModule.code} — Phím ${shortcuts.hideSelected}`
                  : 'Chưa có khối tủ để ẩn'
            }
            onClick={onHideSelected}
            className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-35"
          >
            <EyeOff className="h-3.5 w-3.5 text-slate-600" />
            <span className="hidden 2xl:inline">
              {selectedPanel ? 'Ẩn tấm' : 'Ẩn khối'}
            </span>
          </button>

          {/* Unhide Hidden Parts Counter + Dropdown Trigger */}
          {hiddenPanels.length > 0 && (
            <button
              type="button"
              title={`Đang ẩn ${hiddenPanels.length} chi tiết — Nhấp để hiện từng tấm hoặc nhấn phím ${shortcuts.unhideAll} để hiện tất cả`}
              onClick={() => setHiddenMenuOpen((v) => !v)}
              className="flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Đã ẩn ({hiddenPanels.length})</span>
            </button>
          )}

          <span className="mx-0.5 h-4 w-px bg-slate-200" />

          <button
            type="button"
            title="Hiển thị chỉ dán cạnh 3D"
            onClick={onToggleEdgeBanding3D}
            className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
              showEdgeBanding3D
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Paintbrush className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">Dán cạnh</span>
          </button>

          <button
            type="button"
            title="Hiển thị điểm khoan liên kết CNC"
            onClick={onToggleJoinery3D}
            className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
              showJoinery3D
                ? 'bg-amber-600 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">Liên kết</span>
          </button>

          <button
            type="button"
            title={`Chế độ Xuyên thấu X-Ray (Phím ${shortcuts.toggleXray})`}
            onClick={onToggleXrayMode}
            className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
              xrayMode
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">X-Ray</span>
          </button>

          <button
            type="button"
            title="Hiển thị kích thước 3D (Rộng × Cao × Sâu)"
            onClick={onToggleDimensions3D}
            className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
              showDimensions3D
                ? 'bg-sky-600 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Ruler className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">Kích thước</span>
          </button>
        </div>

        {/* Hidden Parts Quick Restore Popover */}
        {hiddenMenuOpen && hiddenPanels.length > 0 && (
          <div className="w-64 rounded-lg border border-amber-200 bg-white p-2.5 shadow-md space-y-2">
            <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
              <span className="text-[11px] font-bold text-slate-800">
                Chi tiết đang ẩn ({hiddenPanels.length})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onUnhideAllPanels();
                    setHiddenMenuOpen(false);
                  }}
                  className="rounded bg-blue-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-blue-700"
                >
                  Hiện tất cả ({shortcuts.unhideAll})
                </button>
                <button
                  type="button"
                  onClick={() => setHiddenMenuOpen(false)}
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="max-h-44 overflow-y-auto space-y-1">
              {hiddenPanels.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 rounded border border-slate-100 bg-slate-50/70 px-2 py-1 text-[11px]"
                >
                  <div className="min-w-0 truncate">
                    <span className="font-mono font-semibold text-slate-900">
                      {p.code}
                    </span>{' '}
                    <span className="text-slate-600">{p.name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUnhidePanel(p.id)}
                    className="shrink-0 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 hover:bg-blue-50"
                  >
                    Hiện
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* TOP-RIGHT: SketchUp Mouse Nav Tools + Camera Views + Section Cut + Shortcuts */}
      <div className="absolute top-3 right-3 z-10 flex flex-col items-end gap-2">
        <div className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white px-1.5 py-1 shadow-xs">
          {/* SketchUp Navigation Tool Group (Select / Orbit / Pan) */}
          <div className="flex items-center rounded-md bg-slate-100 p-0.5 mr-1">
            <button
              type="button"
              title={`Công cụ Chọn (Phím ${shortcuts.selectTool}) — Giữ chuột giữa để Xoay, Shift + chuột giữa để Trượt`}
              onClick={() => onChangeNavTool('select')}
              className={`rounded p-1 transition-colors ${
                navTool === 'select'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <MousePointer2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title={`Xoay camera 360° kiểu SketchUp (Phím ${shortcuts.orbitTool}) — Hoặc giữ Chuột giữa bất kỳ lúc nào`}
              onClick={() => onChangeNavTool('orbit')}
              className={`rounded p-1 transition-colors ${
                navTool === 'orbit'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Orbit className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title={`Trượt khung nhìn Pan kiểu SketchUp (Phím ${shortcuts.panTool}) — Hoặc Shift + Chuột giữa / Chuột phải`}
              onClick={() => onChangeNavTool('pan')}
              className={`rounded p-1 transition-colors ${
                navTool === 'pan'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Hand className="h-3.5 w-3.5" />
            </button>
          </div>

          {cameraButtons.map((cam) => {
            const active = cameraView === cam.id;
            return (
              <button
                key={cam.id}
                type="button"
                title={cam.title}
                onClick={() => onSelectCameraView(cam.id)}
                className={`flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {cam.icon}
                <span className="hidden 2xl:inline">{cam.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            title={`Thu phóng vừa toàn bộ hệ tủ (Phím ${shortcuts.zoomFit})`}
            onClick={onZoomFit}
            className="flex items-center rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>

          <span className="mx-0.5 h-4 w-px bg-slate-200" />

          <button
            type="button"
            title="Bật / Tắt Mặt cắt 3D (Section Cut)"
            onClick={() =>
              onChangeSectionCut({
                ...sectionCut,
                enabled: !sectionCut.enabled,
              })
            }
            className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
              sectionCut.enabled
                ? 'bg-sky-600 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Scissors className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Mặt cắt</span>
          </button>

          <button
            type="button"
            title="Thiết lập phím tắt tùy chỉnh & hướng dẫn chuột SketchUp"
            onClick={onOpenShortcutsModal}
            className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            <Keyboard className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">Phím tắt</span>
          </button>
        </div>

        {/* Section Cut Interactive Plane Control Card */}
        {sectionCut.enabled && (
          <div className="w-64 rounded-lg border border-sky-200 bg-white p-3 shadow-md space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900">
                Mặt cắt 3D thời gian thực
              </span>
              <span className="font-mono text-[11px] font-semibold text-sky-700 tabular-nums">
                {sectionCut.positionMm} mm
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1 rounded-md bg-slate-100 p-1">
              {(
                [
                  {axis: 'x', label: 'Cắt dọc (X)'},
                  {axis: 'y', label: 'Cắt bằng (Y)'},
                  {axis: 'z', label: 'Cắt sâu (Z)'},
                ] as {axis: 'x' | 'y' | 'z'; label: string}[]
              ).map((item) => (
                <button
                  key={item.axis}
                  type="button"
                  onClick={() =>
                    onChangeSectionCut({
                      ...sectionCut,
                      axis: item.axis,
                      positionMm: item.axis === 'y' ? 900 : 0,
                    })
                  }
                  className={`rounded py-1 text-[10px] font-semibold transition-colors ${
                    sectionCut.axis === item.axis
                      ? 'bg-white text-sky-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <input
              type="range"
              min={sectionRange.min}
              max={sectionRange.max}
              step={10}
              value={Math.max(
                sectionRange.min,
                Math.min(sectionRange.max, sectionCut.positionMm),
              )}
              onChange={(e) =>
                onChangeSectionCut({
                  ...sectionCut,
                  positionMm: Number(e.target.value),
                })
              }
              className="h-1.5 w-full accent-sky-600"
              aria-label="Vị trí mặt cắt"
            />

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  onChangeSectionCut({
                    ...sectionCut,
                    inverted: !sectionCut.inverted,
                  })
                }
                className="flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                <FlipHorizontal2 className="h-3 w-3" />
                <span>Đảo chiều cắt</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeSectionCut({
                    ...sectionCut,
                    enabled: false,
                  })
                }
                className="text-[11px] font-medium text-slate-500 hover:text-slate-900"
              >
                Tắt mặt cắt
              </button>
            </div>
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* ACTIVE POINT-TO-POINT OSNAP GUIDANCE BAR (Compact, Non-Occluding)   */}
      {/* =================================================================== */}
      {pointSnapMode && activeModule && (
        <div className="absolute bottom-16 left-1/2 z-20 flex max-w-[94%] -translate-x-1/2 flex-wrap items-center gap-2 rounded-lg border border-emerald-300 bg-white px-3 py-2 shadow-md">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800 whitespace-nowrap">
            <Crosshair className="h-3.5 w-3.5 text-emerald-600" />
            <span>
              {pointSnapSource
                ? 'Bước 2/2: Chọn điểm đích trên khối khác hoặc tường'
                : `Bước 1/2: Chọn 1 điểm gốc trên khối ${activeModule.code}`}
            </span>
          </div>

          <span className="h-4 w-px bg-slate-200" />

          {/* Axis Lock Segmented Switch */}
          <div className="flex items-center gap-0.5 rounded bg-slate-100 p-0.5">
            {axisLocks.map((al) => (
              <button
                key={al.id}
                type="button"
                title={al.title}
                onClick={() =>
                  onChangeSnapConfig({...snapConfig, axisLock: al.id})
                }
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                  snapConfig.axisLock === al.id
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {al.label}
              </button>
            ))}
          </div>

          {/* OSNAP Point Type Toggles */}
          <div className="hidden items-center gap-2 text-[11px] text-slate-600 md:flex">
            <label className="flex cursor-pointer items-center gap-1">
              <input
                type="checkbox"
                checked={snapConfig.corners}
                onChange={(e) =>
                  onChangeSnapConfig({...snapConfig, corners: e.target.checked})
                }
                className="h-3 w-3 accent-emerald-600"
              />
              <span>Góc</span>
            </label>
            <label className="flex cursor-pointer items-center gap-1">
              <input
                type="checkbox"
                checked={snapConfig.midpoints}
                onChange={(e) =>
                  onChangeSnapConfig({
                    ...snapConfig,
                    midpoints: e.target.checked,
                  })
                }
                className="h-3 w-3 accent-cyan-600"
              />
              <span>Trung điểm</span>
            </label>
            <label className="flex cursor-pointer items-center gap-1">
              <input
                type="checkbox"
                checked={snapConfig.centers}
                onChange={(e) =>
                  onChangeSnapConfig({...snapConfig, centers: e.target.checked})
                }
                className="h-3 w-3 accent-amber-500"
              />
              <span>Tâm</span>
            </label>
            <label className="flex cursor-pointer items-center gap-1">
              <input
                type="checkbox"
                checked={snapConfig.walls}
                onChange={(e) =>
                  onChangeSnapConfig({...snapConfig, walls: e.target.checked})
                }
                className="h-3 w-3 accent-indigo-600"
              />
              <span>Tường</span>
            </label>
          </div>

          {pointSnapSource && (
            <button
              type="button"
              onClick={onResetPointSnapSource}
              className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
            >
              Chọn lại gốc
            </button>
          )}

          <button
            type="button"
            onClick={onTogglePointSnapMode}
            className="flex items-center gap-1 rounded bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-slate-800"
          >
            <X className="h-3 w-3" />
            <span>Thoát</span>
          </button>
        </div>
      )}

      {/* =================================================================== */}
      {/* BOTTOM-CENTER: Mode + Move + OSNAP + Align + Deep Edit + Door Dock  */}
      {/* =================================================================== */}
      <div className="absolute bottom-3.5 left-1/2 z-10 flex max-w-[96%] -translate-x-1/2 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1.5 shadow-sm">
        {/* Selection Mode: Group vs Panel */}
        <div className="flex items-center rounded-md bg-slate-100 p-0.5">
          <button
            type="button"
            title="Chọn cả khối Module (Group)"
            onClick={() => onChangeSelectionMode('group')}
            className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
              selectionMode === 'group'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PanelBottom className="h-3.5 w-3.5" />
            <span>Chọn khối</span>
          </button>
          <button
            type="button"
            title="Vào trong khối để chọn từng chi tiết tấm, ẩn tấm hoặc đổi vật liệu riêng"
            onClick={() => onChangeSelectionMode('panel')}
            className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
              selectionMode === 'panel'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MousePointerClick className="h-3.5 w-3.5" />
            <span>Sửa tấm</span>
          </button>
        </div>

        <button
          type="button"
          disabled={!activeModule}
          title={`Kéo thả di chuyển khối trong 3D (Phím ${shortcuts.moveModule})`}
          onClick={onToggleMoveMode}
          className={`flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors disabled:opacity-40 ${
            moveMode && activeModule
              ? 'bg-orange-600 text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Move className="h-3.5 w-3.5" />
          <span>
            {moveMode && activeModule ? `Di chuyển ${activeModule.code}` : 'Di chuyển'}
          </span>
        </button>

        {/* Magnetic OSNAP quick toggle */}
        <button
          type="button"
          title={
            snapConfig.enabled
              ? 'Đang BẬT hút bắt điểm từ tính (OSNAP) khi kéo thả — Nhấn để tắt'
              : 'Đang TẮT bắt điểm từ tính — Nhấn để bật'
          }
          onClick={() =>
            onChangeSnapConfig({...snapConfig, enabled: !snapConfig.enabled})
          }
          className={`flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
            snapConfig.enabled
              ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
              : 'border border-slate-200 bg-white text-slate-400 hover:text-slate-700'
          }`}
        >
          <Magnet className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Hút điểm</span>
        </button>

        {/* Interactive Point-to-Point OSNAP (Truy bắt điểm 2-chạm) */}
        <button
          type="button"
          disabled={!activeModule}
          title={`Truy bắt điểm 2-chạm (Phím ${shortcuts.pointSnap})`}
          onClick={onTogglePointSnapMode}
          className={`flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors disabled:opacity-40 ${
            pointSnapMode && activeModule
              ? 'bg-emerald-600 text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Crosshair className="h-3.5 w-3.5" />
          <span>Bắt điểm</span>
        </button>

        {/* Docked Align Command Toggle */}
        <button
          type="button"
          disabled={!activeModule}
          title={`Bật/tắt thanh lệnh Align canh chỉnh nhanh bên phải (Phím ${shortcuts.alignPanel})`}
          onClick={onToggleAlignPanel}
          className={`flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors disabled:opacity-40 ${
            alignPanelOpen && activeModule
              ? 'bg-indigo-600 text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <AlignStartVertical className="h-3.5 w-3.5" />
          <span>Align</span>
        </button>

        <button
          type="button"
          disabled={!activeModule}
          title="Mở cửa sổ chỉnh sửa chuyên sâu cho khối tủ đang chọn"
          onClick={onOpenDeepEditor}
          className="flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1.5 text-[11px] font-semibold text-white whitespace-nowrap hover:bg-blue-700 disabled:opacity-40"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>
            {activeModule ? `Chỉnh sâu ${activeModule.code}` : 'Chỉnh sâu'}
          </span>
        </button>

        <span className="h-5 w-px bg-slate-200" />

        <button
          type="button"
          onClick={onToggleOpenDoors}
          className={`flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium whitespace-nowrap ${
            openDoors
              ? 'bg-slate-900 text-white'
              : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
          }`}
        >
          {openDoors ? (
            <DoorOpen className="h-3.5 w-3.5" />
          ) : (
            <DoorClosed className="h-3.5 w-3.5" />
          )}
          <span className="hidden 2xl:inline">
            {openDoors ? 'Đóng cánh' : 'Mở cánh'}
          </span>
        </button>

        <div className="hidden items-center gap-1.5 px-1 lg:flex">
          <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
            Tách khối
          </span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={explodeAmount}
            onChange={(e) => onChangeExplodeAmount(Number(e.target.value))}
            className="h-1.5 w-14 accent-blue-600"
            aria-label="Tách khối 3D"
          />
        </div>
      </div>
    </>
  );
};
