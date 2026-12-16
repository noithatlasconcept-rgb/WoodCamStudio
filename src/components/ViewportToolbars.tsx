import React from 'react';
import {
  ArrowDownToLine,
  ArrowLeftToLine,
  ArrowRightToLine,
  Box,
  Compass,
  DoorClosed,
  DoorOpen,
  Eye,
  FlipHorizontal2,
  Home,
  Layers,
  LayoutList,
  Maximize2,
  MousePointerClick,
  Move,
  Paintbrush,
  PanelBottom,
  Ruler,
  Scissors,
  SlidersHorizontal,
  Square,
  SquareDashed,
  SquareSplitHorizontal,
} from 'lucide-react';
import {
  CabinetModule,
  CameraViewId,
  PartVisibility,
  RoomConfig,
  SectionCutState,
  SelectionMode,
} from '../types/cabinet';

interface ViewportToolbarsProps {
  activeModule: CabinetModule;
  room: RoomConfig;
  partVisibility: PartVisibility;
  onChangePartVisibility: (next: PartVisibility) => void;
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
  onOpenDeepEditor,
  openDoors,
  onToggleOpenDoors,
  explodeAmount,
  onChangeExplodeAmount,
}) => {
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
      title: 'Ẩn/Hiện cánh tủ & mặt ngăn kéo',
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

  return (
    <>
      {/* TOP-LEFT: Part Visibility & Visual Inspection Icon Strip */}
      <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white px-1.5 py-1 shadow-xs">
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
          title="Chế độ Xuyên thấu (X-Ray)"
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

      {/* TOP-RIGHT: Camera View Icon Bar + Section Cut (Mặt cắt 3D) */}
      <div className="absolute top-3 right-3 z-10 flex flex-col items-end gap-2">
        <div className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white px-1.5 py-1 shadow-xs">
          {cameraButtons.map((cam) => {
            const active = cameraView === cam.id;
            return (
              <button
                key={cam.id}
                type="button"
                title={cam.title}
                onClick={() => onSelectCameraView(cam.id)}
                className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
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
            title="Thu phóng vừa toàn bộ hệ tủ"
            onClick={onZoomFit}
            className="flex items-center rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>

          <span className="mx-1 h-4 w-px bg-slate-200" />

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
            <span>Mặt cắt</span>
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

      {/* BOTTOM-CENTER: Group / Panel Mode + Move Gizmo + Deep Edit + Door/Explode Dock */}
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
            title="Vào trong khối để chọn từng chi tiết tấm & đổi vật liệu riêng"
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
          title="Bật trục kéo thả di chuyển trực tiếp khối tủ trong 3D (bước nhảy 10mm)"
          onClick={onToggleMoveMode}
          className={`flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
            moveMode
              ? 'bg-orange-600 text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Move className="h-3.5 w-3.5" />
          <span>{moveMode ? `Đang di chuyển ${activeModule.code}` : 'Di chuyển'}</span>
        </button>

        <button
          type="button"
          title="Mở hộp thoại chỉnh sửa chuyên sâu cho khối tủ đang chọn"
          onClick={onOpenDeepEditor}
          className="flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1.5 text-[11px] font-semibold text-white whitespace-nowrap hover:bg-blue-700"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Chỉnh sâu {activeModule.code}</span>
        </button>

        <span className="h-5 w-px bg-slate-200" />

        <button
          type="button"
          onClick={onToggleOpenDoors}
          className={`flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap ${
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
          <span>{openDoors ? 'Đóng cánh' : 'Mở cánh'}</span>
        </button>

        <div className="hidden items-center gap-1.5 px-1 sm:flex">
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
            className="h-1.5 w-16 accent-blue-600"
            aria-label="Tách khối 3D"
          />
        </div>
      </div>
    </>
  );
};
