import React, {useMemo, useState} from 'react';
import {
  ArrowRight,
  FolderOpen,
  Layers,
  Moon,
  RefreshCw,
  RotateCcw,
  Sun,
  Trash2,
} from 'lucide-react';
import {
  createDefaultEmptyRoom,
  WALL_COLOR_PRESETS,
} from '../config/presets';
import {
  ProjectDeclaration,
  RoomConfig,
  RoomLayoutType,
  SavedOrderRecord,
} from '../types/cabinet';
import {NumericInput} from './NumericInput';

interface OrderStartScreenProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  draftProject: ProjectDeclaration;
  onChangeDraftProject: (next: ProjectDeclaration) => void;
  draftRoom: RoomConfig;
  onChangeDraftRoom: (next: RoomConfig) => void;
  onOpenMaterialsCatalog: () => void;
  onStartEmptyOrder: (project: ProjectDeclaration, room: RoomConfig) => void;
  hasActiveSession: boolean;
  activeSessionSummary: {
    orderCode: string;
    projectName: string;
    moduleCount: number;
  } | null;
  onResumeActiveSession: () => void;
  savedOrders: SavedOrderRecord[];
  onLoadSavedOrder: (record: SavedOrderRecord) => void;
  onDeleteSavedOrder: (id: string) => void;
}

const ROOM_LAYOUTS: {id: RoomLayoutType; label: string; hint: string}[] = [
  {id: 'i_wall', label: 'Tường chữ I', hint: '1 mặt tường sau'},
  {id: 'l_wall', label: 'Tường chữ L', hint: 'Tường sau + trái'},
  {id: 'u_wall', label: 'Tường chữ U', hint: '3 mặt tường bao'},
  {id: 'open', label: 'Không gian mở', hint: 'Chỉ có mặt sàn'},
];

function generateOrderCode(): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const rand = String(Math.floor(100 + Math.random() * 900));
  return `DH-${yy}${mm}${dd}-${rand}`;
}

function formatSavedDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

/** Minimal architectural schematic SVG previewing the empty room footprint */
function RoomBlueprintPreview({room}: {room: RoomConfig}) {
  const wallColor = room.wallColor || '#cbd5e1';
  const hasRear = room.layout !== 'open';
  const hasLeft = room.layout === 'l_wall' || room.layout === 'u_wall';
  const hasRight = room.layout === 'u_wall';

  const maxW = 220;
  const maxD = 112;
  const ratio = Math.max(0.45, Math.min(1.6, room.depth / Math.max(1200, room.width)));
  const rectW = ratio > 0.72 ? Math.round(maxD / ratio) : maxW;
  const rectH = ratio > 0.72 ? maxD : Math.round(maxW * ratio);
  const x0 = Math.round((300 - rectW) / 2);
  const y0 = Math.round((154 - rectH) / 2) + 4;

  return (
    <div className="relative overflow-hidden rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-3 py-3">
      <svg
        viewBox="0 0 300 162"
        className="h-36 w-full"
        role="img"
        aria-label={`Sơ đồ mặt bằng phòng ${room.width} x ${room.depth} mm`}
      >
        <defs>
          <pattern
            id="daliRoomGrid"
            width="16"
            height="16"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="1" cy="1" r="0.7" fill="currentColor" opacity="0.18" />
          </pattern>
        </defs>
        <rect x="0" y="0" width="300" height="162" fill="url(#daliRoomGrid)" />

        {/* Floor footprint */}
        <rect
          x={x0}
          y={y0}
          width={rectW}
          height={rectH}
          rx="2"
          fill="var(--surface-card)"
          stroke="var(--border-strong)"
          strokeWidth="1"
          strokeDasharray={room.layout === 'open' ? '4 3' : undefined}
        />

        {/* Rear wall */}
        {hasRear && (
          <rect
            x={x0 - 5}
            y={y0 - 7}
            width={rectW + 10}
            height="7"
            rx="1"
            fill={wallColor}
            stroke="var(--accent)"
            strokeWidth="1.2"
          />
        )}
        {/* Left wall */}
        {hasLeft && (
          <rect
            x={x0 - 7}
            y={y0 - 7}
            width="7"
            height={rectH + 7}
            rx="1"
            fill={wallColor}
            stroke="var(--accent)"
            strokeWidth="1.2"
          />
        )}
        {/* Right wall */}
        {hasRight && (
          <rect
            x={x0 + rectW}
            y={y0 - 7}
            width="7"
            height={rectH + 7}
            rx="1"
            fill={wallColor}
            stroke="var(--accent)"
            strokeWidth="1.2"
          />
        )}

        {/* Dimension callouts */}
        <line
          x1={x0}
          y1={y0 + rectH + 14}
          x2={x0 + rectW}
          y2={y0 + rectH + 14}
          stroke="var(--accent)"
          strokeWidth="1"
        />
        <text
          x={x0 + rectW / 2}
          y={y0 + rectH + 26}
          textAnchor="middle"
          fontSize="10"
          fontFamily="var(--font-mono)"
          fill="var(--text-primary)"
        >
          {room.width} mm
        </text>
        <text
          x={x0 + rectW + 14}
          y={y0 + rectH / 2 + 3}
          textAnchor="start"
          fontSize="9.5"
          fontFamily="var(--font-mono)"
          fill="var(--text-secondary)"
        >
          {room.depth}
        </text>
      </svg>

      <div className="mt-1 flex items-center justify-between border-t border-[var(--border)] pt-2 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
        <span>Mặt bằng 2D</span>
        <span>H trần {room.ceilingHeight} mm</span>
      </div>
    </div>
  );
}

export const OrderStartScreen: React.FC<OrderStartScreenProps> = ({
  theme,
  onToggleTheme,
  draftProject,
  onChangeDraftProject,
  draftRoom,
  onChangeDraftRoom,
  onOpenMaterialsCatalog,
  onStartEmptyOrder,
  hasActiveSession,
  activeSessionSummary,
  onResumeActiveSession,
  savedOrders,
  onLoadSavedOrder,
  onDeleteSavedOrder,
}) => {
  const [validationMsg, setValidationMsg] = useState<string | null>(null);
  const [activeNav, setActiveNav] = useState<'new' | 'recent'>('new');

  const enabledHardwareCount = useMemo(
    () => draftProject.hardware.filter((h) => h.enabled).length,
    [draftProject.hardware],
  );

  const layoutLabel =
    ROOM_LAYOUTS.find((l) => l.id === draftRoom.layout)?.label ?? 'Tường chữ L';

  const handleSubmitOrder = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const orderCode = draftProject.orderCode.trim() || generateOrderCode();
    const projectName = draftProject.projectName.trim();
    const customerName = draftProject.customerName.trim();

    if (!projectName) {
      setValidationMsg(
        'Vui lòng nhập Tên công trình / Hạng mục đơn hàng trước khi vào thiết kế.',
      );
      return;
    }

    setValidationMsg(null);
    onStartEmptyOrder(
      {
        ...draftProject,
        orderCode,
        projectName,
        customerName: customerName || 'Khách lẻ xưởng',
      },
      draftRoom,
    );
  };

  const handleResetDraft = () => {
    setValidationMsg(null);
    onChangeDraftProject({
      ...draftProject,
      orderCode: generateOrderCode(),
      projectName: '',
      customerName: '',
      customerPhone: '',
      siteAddress: '',
      deliveryDate: '',
      designerName: '',
      notes: '',
    });
    onChangeDraftRoom(createDefaultEmptyRoom());
  };

  const inputClass = 'dali-input h-10 w-full px-3 text-sm';
  const monoInputClass = 'dali-input h-10 w-full px-3 font-mono text-[13px] tabular-nums';

  return (
    <div className="pb-bottom-tab-bar-spacious relative flex min-h-dvh w-screen flex-col bg-[var(--bg)] text-[var(--text-primary)]">
      <div className="dali-grain-overlay" aria-hidden="true" />

      {/* Strict DALI 3-Zone Frosted Architectural Top Bar (64px) */}
      <header className="dali-header sticky top-0 z-30 h-16 shrink-0">
        <div className="mx-auto flex h-full w-full max-w-[1280px] items-center justify-between gap-8 px-6 lg:px-10">
          {/* Zone 1: Single-line architectural wordmark */}
          <div className="inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0 text-[var(--accent)]"
            >
              <rect
                x="3"
                y="3"
                width="18"
                height="18"
                rx="3.5"
                stroke="currentColor"
                strokeWidth="1.9"
              />
              <line x1="12" y1="3" x2="12" y2="21" stroke="currentColor" strokeWidth="1.6" />
              <line x1="12" y1="12" x2="21" y2="12" stroke="currentColor" strokeWidth="1.6" />
            </svg>
            <span className="text-[17px] font-bold tracking-[-0.025em] text-[var(--text-primary)]">
              WoodCAM Studio
            </span>
          </div>

          {/* Zone 2: Clean typographic nav links with DALI underline */}
          <nav
            aria-label="Điều hướng màn hình bắt đầu"
            className="hidden items-center gap-7 md:flex"
          >
            <button
              type="button"
              onClick={() => setActiveNav('new')}
              className={`dali-nav-link ${activeNav === 'new' ? 'is-active' : ''}`}
            >
              Khai báo đơn hàng
            </button>
            <button
              type="button"
              onClick={() => setActiveNav('recent')}
              className={`dali-nav-link ${activeNav === 'recent' ? 'is-active' : ''}`}
            >
              <span>Đơn hàng gần đây</span>
              <span className="font-mono text-xs tabular-nums opacity-70">
                {savedOrders.length}
              </span>
            </button>
            <button
              type="button"
              onClick={onOpenMaterialsCatalog}
              className="dali-nav-link"
            >
              Danh mục vật tư
            </button>
          </nav>

          {/* Zone 3: Single primary action button (DALI inverted style) */}
          <div className="flex shrink-0 items-center">
            {hasActiveSession && activeSessionSummary ? (
              <button
                type="button"
                onClick={onResumeActiveSession}
                className="dali-btn-invert h-10 px-4 text-[13.5px]"
              >
                <span>Tiếp tục {activeSessionSummary.orderCode}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleSubmitOrder()}
                className="dali-btn-invert h-10 px-4 text-[13.5px]"
              >
                <span>Vào thiết kế</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto w-full max-w-[1280px] flex-1 px-6 py-10 lg:px-10">
        {/* Architectural Editorial Heading */}
        <div className="mb-9 border-b border-[var(--border)] pb-7">
          <div className="mb-3 flex flex-wrap items-center gap-2.5 text-[13px] text-[var(--text-secondary)] tabular-nums">
            <span>{draftProject.materials.length} mã ván chuẩn</span>
            <span aria-hidden="true">·</span>
            <span>{enabledHardwareCount} nhóm phụ kiện đang bật</span>
            <span aria-hidden="true">·</span>
            <span>Khởi tạo không gian 3D trống</span>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl">
              <h1 className="text-[clamp(1.9rem,3.1vw,2.7rem)] font-bold leading-[1.06] tracking-[-0.032em] text-[var(--text-primary)] [text-wrap:balance]">
                {activeNav === 'new'
                  ? 'Khai báo đơn hàng sản xuất mới'
                  : 'Danh sách đơn hàng đã lưu'}
              </h1>
              <p className="mt-3 max-w-[54ch] text-[15px] leading-[1.6] text-[var(--text-secondary)]">
                {activeNav === 'new'
                  ? 'Thiết lập thông tin công trình, kích thước mặt bằng và định mức vật tư chuẩn trước khi mở không gian dựng hình 3D tham số.'
                  : 'Mở lại bất kỳ đơn hàng nào đã lưu để tiếp tục thiết kế 3D, gắn liên kết CNC và xuất file cắt Nesting.'}
              </p>
            </div>

            {activeNav === 'new' && (
              <button
                type="button"
                onClick={handleResetDraft}
                className="dali-btn-ghost h-9 px-3.5 text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Làm mới phiếu</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile Section Switcher */}
        <div className="dali-segmented mb-7 w-full md:hidden">
          <button
            type="button"
            onClick={() => setActiveNav('new')}
            className={`dali-seg-btn flex-1 ${activeNav === 'new' ? 'is-active' : ''}`}
          >
            Khai báo đơn mới
          </button>
          <button
            type="button"
            onClick={() => setActiveNav('recent')}
            className={`dali-seg-btn flex-1 ${activeNav === 'recent' ? 'is-active' : ''}`}
          >
            Đơn gần đây ({savedOrders.length})
          </button>
        </div>

        {activeNav === 'new' ? (
          <form
            onSubmit={handleSubmitOrder}
            className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12"
          >
            {/* LEFT COLUMN: Order Info + Empty Room Envelope + Material Spec */}
            <div className="space-y-6 lg:col-span-8">
              {/* Section 01: Thông tin đơn hàng & Khách hàng */}
              <section className="dali-card p-6 sm:p-7">
                <div className="mb-5 border-b border-[var(--border)] pb-4">
                  <h2 className="text-[15px] font-bold tracking-[-0.015em] text-[var(--text-primary)]">
                    01. Thông tin đơn hàng & Khách hàng
                  </h2>
                  <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
                    Đồng bộ trực tiếp lên tem nhãn tấm cắt, bảng tổng hợp vật tư và chương trình CNC.
                  </p>
                </div>

                {validationMsg && (
                  <div className="mb-5 rounded-[8px] border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-300">
                    {validationMsg}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-[13px] font-medium text-[var(--text-secondary)]">
                      Tên công trình / Hạng mục đơn hàng{' '}
                      <span className="text-red-600 dark:text-red-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={draftProject.projectName}
                      placeholder="VD: Hệ tủ bếp & Tủ áo căn hộ Vinhomes Q9"
                      onChange={(e) => {
                        setValidationMsg(null);
                        onChangeDraftProject({
                          ...draftProject,
                          projectName: e.target.value,
                        });
                      }}
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-[13px] font-medium text-[var(--text-secondary)]">
                      Mã đơn sản xuất
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={draftProject.orderCode}
                        placeholder="DH-2026-001"
                        onChange={(e) =>
                          onChangeDraftProject({
                            ...draftProject,
                            orderCode: e.target.value,
                          })
                        }
                        className="dali-input h-10 flex-1 px-3 font-mono text-[13px] font-medium"
                      />
                      <button
                        type="button"
                        title="Sinh mã đơn hàng tự động"
                        onClick={() =>
                          onChangeDraftProject({
                            ...draftProject,
                            orderCode: generateOrderCode(),
                          })
                        }
                        className="dali-btn-ghost h-10 w-10 p-0"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-[13px] font-medium text-[var(--text-secondary)]">
                      Khách hàng / Chủ đầu tư
                    </label>
                    <input
                      type="text"
                      value={draftProject.customerName}
                      placeholder="VD: Anh Minh / Chị Lan"
                      onChange={(e) =>
                        onChangeDraftProject({
                          ...draftProject,
                          customerName: e.target.value,
                        })
                      }
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-[13px] font-medium text-[var(--text-secondary)]">
                      Số điện thoại
                    </label>
                    <input
                      type="text"
                      value={draftProject.customerPhone ?? ''}
                      placeholder="VD: 0909 123 456"
                      onChange={(e) =>
                        onChangeDraftProject({
                          ...draftProject,
                          customerPhone: e.target.value,
                        })
                      }
                      className={monoInputClass}
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-[13px] font-medium text-[var(--text-secondary)]">
                      Ngày dự kiến giao / lắp đặt
                    </label>
                    <input
                      type="date"
                      value={draftProject.deliveryDate ?? ''}
                      onChange={(e) =>
                        onChangeDraftProject({
                          ...draftProject,
                          deliveryDate: e.target.value,
                        })
                      }
                      className={monoInputClass}
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-[13px] font-medium text-[var(--text-secondary)]">
                      Địa chỉ công trình
                    </label>
                    <input
                      type="text"
                      value={draftProject.siteAddress ?? ''}
                      placeholder="Số nhà, tòa nhà, quận/huyện..."
                      onChange={(e) =>
                        onChangeDraftProject({
                          ...draftProject,
                          siteAddress: e.target.value,
                        })
                      }
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-[13px] font-medium text-[var(--text-secondary)]">
                      Kỹ thuật / Người thiết kế
                    </label>
                    <input
                      type="text"
                      value={draftProject.designerName ?? ''}
                      placeholder="Tên kỹ thuật viên phụ trách"
                      onChange={(e) =>
                        onChangeDraftProject({
                          ...draftProject,
                          designerName: e.target.value,
                        })
                      }
                      className={inputClass}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-[13px] font-medium text-[var(--text-secondary)]">
                      Ghi chú kỹ thuật đơn hàng
                    </label>
                    <textarea
                      rows={2}
                      value={draftProject.notes ?? ''}
                      placeholder="Ghi chú hiện trạng tường, loại ván chủ đạo, tiêu chuẩn phụ kiện hoặc yêu cầu gia công đặc biệt..."
                      onChange={(e) =>
                        onChangeDraftProject({
                          ...draftProject,
                          notes: e.target.value,
                        })
                      }
                      className="dali-input w-full px-3 py-2.5 text-sm"
                    />
                  </div>
                </div>
              </section>

              {/* Section 02: Mặt bằng phòng trống ban đầu */}
              <section className="dali-card p-6 sm:p-7">
                <div className="mb-5 border-b border-[var(--border)] pb-4">
                  <h2 className="text-[15px] font-bold tracking-[-0.015em] text-[var(--text-primary)]">
                    02. Không gian mặt bằng khởi tạo
                  </h2>
                  <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
                    Môi trường 3D khởi tạo mặt bằng trống không có module mẫu để chủ động bố trí từ đầu.
                  </p>
                </div>

                <div className="space-y-5">
                  {/* Layout selector */}
                  <div>
                    <label className="mb-2 block text-[13px] font-medium text-[var(--text-secondary)]">
                      Kiểu tường bao phòng
                    </label>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {ROOM_LAYOUTS.map((item) => {
                        const active = draftRoom.layout === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() =>
                              onChangeDraftRoom({
                                ...draftRoom,
                                layout: item.id,
                                wallDisplay:
                                  item.id === 'open' ? 'hidden' : 'full',
                              })
                            }
                            className={`rounded-[8px] border px-3.5 py-2.5 text-left transition-colors ${
                              active
                                ? 'border-[var(--accent)] bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                                : 'border-[var(--border)] bg-[var(--surface-input)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            <div className="text-[13px] font-semibold whitespace-nowrap">
                              {item.label}
                            </div>
                            <div className="mt-0.5 text-[11.5px] opacity-75">
                              {item.hint}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Room Dimensions */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label className="mb-1.5 block text-[13px] font-medium text-[var(--text-secondary)]">
                        Rộng phòng (mm)
                      </label>
                      <NumericInput
                        value={draftRoom.width}
                        min={1200}
                        max={8000}
                        step={100}
                        onChange={(v) =>
                          onChangeDraftRoom({...draftRoom, width: v})
                        }
                        className={monoInputClass}
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-[13px] font-medium text-[var(--text-secondary)]">
                        Sâu phòng (mm)
                      </label>
                      <NumericInput
                        value={draftRoom.depth}
                        min={1000}
                        max={6000}
                        step={100}
                        onChange={(v) =>
                          onChangeDraftRoom({...draftRoom, depth: v})
                        }
                        className={monoInputClass}
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-[13px] font-medium text-[var(--text-secondary)]">
                        Cao trần (mm)
                      </label>
                      <NumericInput
                        value={draftRoom.ceilingHeight}
                        min={2000}
                        max={3600}
                        step={50}
                        onChange={(v) =>
                          onChangeDraftRoom({...draftRoom, ceilingHeight: v})
                        }
                        className={monoInputClass}
                      />
                    </div>
                  </div>

                  {/* Wall Color Selector (DALI Swatch Style) */}
                  {draftRoom.layout !== 'open' && (
                    <div>
                      <div className="mb-2 flex items-center justify-between">
                        <label className="text-[13px] font-medium text-[var(--text-secondary)]">
                          Màu sơn tường bao
                        </label>
                        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--accent)] hover:underline">
                          <span>Chọn màu tùy chỉnh</span>
                          <input
                            type="color"
                            value={draftRoom.wallColor || '#272E3D'}
                            onChange={(e) =>
                              onChangeDraftRoom({
                                ...draftRoom,
                                wallColor: e.target.value,
                              })
                            }
                            className="h-5 w-6 cursor-pointer rounded border border-[var(--border-strong)] bg-transparent p-0"
                          />
                        </label>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {WALL_COLOR_PRESETS.map((preset) => {
                          const active =
                            (draftRoom.wallColor || '#272E3D').toLowerCase() ===
                            preset.hex.toLowerCase();
                          return (
                            <button
                              key={preset.hex}
                              type="button"
                              onClick={() =>
                                onChangeDraftRoom({
                                  ...draftRoom,
                                  wallColor: preset.hex,
                                })
                              }
                              className={`inline-flex h-9 items-center gap-2 rounded-[8px] border px-3 text-[12.5px] font-medium whitespace-nowrap transition-colors ${
                                active
                                  ? 'border-[var(--accent)] bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                                  : 'border-[var(--border)] bg-[var(--surface-input)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <span
                                className="h-3 w-3 shrink-0 rounded-[3px] border border-black/15 dark:border-white/20"
                                style={{backgroundColor: preset.hex}}
                              />
                              <span>{preset.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Section 03: Khai báo vật tư & phụ kiện */}
              <section className="dali-card flex flex-wrap items-center justify-between gap-4 p-6 sm:p-7">
                <div>
                  <h2 className="text-[15px] font-bold tracking-[-0.015em] text-[var(--text-primary)]">
                    03. Danh mục ván & phụ kiện cho đơn hàng
                  </h2>
                  <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
                    Đang cấu hình {draftProject.materials.length} mã ván công nghiệp và{' '}
                    {enabledHardwareCount} phụ kiện liên kết. Có thể cập nhật bất kỳ lúc nào.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenMaterialsCatalog}
                  className="dali-btn-ghost h-10 px-4 text-[13px]"
                >
                  <Layers className="h-4 w-4 text-[var(--accent)]" />
                  <span>Khai báo vật tư & phụ kiện</span>
                </button>
              </section>
            </div>

            {/* RIGHT COLUMN: DALI Order Configurator Summary & Recent Orders */}
            <aside className="space-y-6 lg:sticky lg:top-24 lg:col-span-4">
              <div className="dali-card p-6">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-[15px] font-bold tracking-[-0.015em] text-[var(--text-primary)]">
                    Tóm tắt khởi tạo
                  </h2>
                  <span className="font-mono text-xs text-[var(--accent)] tabular-nums">
                    {draftProject.orderCode.trim() || 'Tự sinh'}
                  </span>
                </div>

                {/* Live Room Schematic */}
                <RoomBlueprintPreview room={draftRoom} />

                {/* DALI Spec List */}
                <dl className="mt-5 border-t border-[var(--border)] text-[13.5px]">
                  <div className="flex items-baseline justify-between gap-4 border-b border-[var(--border)] py-3">
                    <dt className="text-[var(--text-secondary)]">Công trình</dt>
                    <dd className="max-w-[62%] truncate text-right font-medium text-[var(--text-primary)]">
                      {draftProject.projectName.trim() || 'Chưa nhập tên'}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-4 border-b border-[var(--border)] py-3">
                    <dt className="text-[var(--text-secondary)]">Khách hàng</dt>
                    <dd className="max-w-[62%] truncate text-right font-medium text-[var(--text-primary)]">
                      {draftProject.customerName.trim() || 'Khách lẻ xưởng'}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-4 border-b border-[var(--border)] py-3">
                    <dt className="text-[var(--text-secondary)]">Mặt bằng</dt>
                    <dd className="text-right font-mono text-[13px] font-medium text-[var(--text-primary)] tabular-nums">
                      {draftRoom.width}×{draftRoom.depth}×{draftRoom.ceilingHeight}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-4 border-b border-[var(--border)] py-3">
                    <dt className="text-[var(--text-secondary)]">Kiểu tường</dt>
                    <dd className="text-right font-medium text-[var(--text-primary)]">
                      {layoutLabel}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-4 py-3">
                    <dt className="text-[var(--text-secondary)]">Trạng thái</dt>
                    <dd className="text-right font-medium text-[var(--text-secondary)]">
                      Môi trường trống · 0 tủ
                    </dd>
                  </div>
                </dl>

                <div className="mt-5 space-y-2.5">
                  <button
                    type="submit"
                    className="dali-btn-primary h-11 w-full px-5 text-[14.5px]"
                  >
                    <span>Bắt đầu thiết kế đơn hàng</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  {hasActiveSession && activeSessionSummary && (
                    <button
                      type="button"
                      onClick={onResumeActiveSession}
                      className="dali-btn-ghost h-10 w-full px-4 text-xs"
                    >
                      <span>
                        Quay lại đơn đang mở ({activeSessionSummary.orderCode} ·{' '}
                        {activeSessionSummary.moduleCount} khối)
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* Compact Recent Orders Preview */}
              <div className="dali-card p-6">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
                  <h3 className="text-[13.5px] font-bold text-[var(--text-primary)]">
                    Đơn hàng gần đây ({savedOrders.length})
                  </h3>
                  {savedOrders.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveNav('recent')}
                      className="text-xs font-medium text-[var(--accent)] hover:underline"
                    >
                      Xem tất cả
                    </button>
                  )}
                </div>

                {savedOrders.length === 0 ? (
                  <p className="pt-3.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                    Chưa có đơn hàng nào được lưu trên thiết bị này. Đơn hàng sẽ tự động lưu khi bạn bắt đầu thiết kế.
                  </p>
                ) : (
                  <div className="mt-1 divide-y divide-[var(--border)]">
                    {savedOrders.slice(0, 4).map((ord) => (
                      <div
                        key={ord.id}
                        className="flex items-center justify-between gap-3 py-3"
                      >
                        <button
                          type="button"
                          onClick={() => onLoadSavedOrder(ord)}
                          className="group min-w-0 flex-1 text-left"
                        >
                          <div className="truncate text-[13px] font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)]">
                            {ord.project.projectName || 'Đơn chưa đặt tên'}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-[var(--text-secondary)] tabular-nums">
                            <span className="font-mono">{ord.project.orderCode}</span>
                            <span aria-hidden="true">·</span>
                            <span>{ord.modules.length} khối</span>
                          </div>
                        </button>
                        <button
                          type="button"
                          title="Mở đơn hàng này"
                          onClick={() => onLoadSavedOrder(ord)}
                          className="dali-btn-ghost h-8 px-3 text-xs"
                        >
                          Mở
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </aside>
          </form>
        ) : (
          /* RECENT ORDERS FULL TABLE VIEW */
          <section className="dali-card overflow-hidden">
            {savedOrders.length === 0 ? (
              <div className="px-6 py-16 text-center">
                <p className="text-base font-bold text-[var(--text-primary)]">
                  Chưa có đơn hàng nào được lưu
                </p>
                <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                  Hãy khai báo đơn hàng đầu tiên để mở không gian thiết kế 3D và lưu tự động tại đây.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveNav('new')}
                  className="dali-btn-primary mt-5 h-10 px-5 text-[13.5px]"
                >
                  <span>Tạo đơn hàng mới</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead className="border-b border-[var(--border)] bg-[var(--surface)] text-xs text-[var(--text-secondary)]">
                    <tr>
                      <th className="px-5 py-3.5 font-medium">Mã đơn</th>
                      <th className="px-5 py-3.5 font-medium">Công trình / Hạng mục</th>
                      <th className="px-5 py-3.5 font-medium">Khách hàng</th>
                      <th className="px-5 py-3.5 text-right font-medium">Mặt bằng (mm)</th>
                      <th className="px-5 py-3.5 text-right font-medium">Số khối</th>
                      <th className="px-5 py-3.5 font-medium">Cập nhật</th>
                      <th className="px-5 py-3.5 text-right font-medium">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {savedOrders.map((ord) => (
                      <tr
                        key={ord.id}
                        className="transition-colors hover:bg-[var(--surface)]/60"
                      >
                        <td className="px-5 py-3.5 font-mono font-medium text-[var(--text-primary)] whitespace-nowrap">
                          {ord.project.orderCode}
                        </td>
                        <td className="px-5 py-3.5 font-semibold text-[var(--text-primary)]">
                          {ord.project.projectName}
                        </td>
                        <td className="px-5 py-3.5 text-[var(--text-secondary)]">
                          {ord.project.customerName || '—'}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                          {ord.room.width}×{ord.room.depth}×{ord.room.ceilingHeight}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono font-medium text-[var(--text-primary)] tabular-nums">
                          {ord.modules.length}
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs text-[var(--text-secondary)] whitespace-nowrap">
                          {formatSavedDate(ord.updatedAt)}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onLoadSavedOrder(ord)}
                              className="dali-btn-primary h-8 px-3 text-xs"
                            >
                              <FolderOpen className="h-3.5 w-3.5" />
                              <span>Mở thiết kế</span>
                            </button>
                            <button
                              type="button"
                              title="Xóa đơn đã lưu"
                              onClick={() => onDeleteSavedOrder(ord.id)}
                              className="dali-btn-ghost h-8 w-8 p-0 text-[var(--text-secondary)] hover:border-red-500/40 hover:text-red-600 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>

      {/* Minimal DALI Single-Row Footer with Theme Switch */}
      <footer className="border-t border-[var(--border)] py-6">
        <div className="mx-auto flex w-full max-w-[1280px] flex-wrap items-center justify-between gap-4 px-6 text-[13.5px] text-[var(--text-secondary)] lg:px-10">
          <div className="flex items-center gap-3">
            <span className="font-bold text-[var(--text-primary)]">WoodCAM Studio</span>
            <span aria-hidden="true">·</span>
            <span>Thiết kế nội thất 3D tham số & gia công CNC</span>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={
                theme === 'light'
                  ? 'Chuyển sang giao diện Tối'
                  : 'Chuyển sang giao diện Sáng'
              }
              className="dali-btn-ghost h-9 px-3.5 text-[13px]"
            >
              {theme === 'light' ? (
                <>
                  <Moon className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>Chế độ Tối</span>
                </>
              ) : (
                <>
                  <Sun className="h-3.5 w-3.5 text-amber-400" />
                  <span>Chế độ Sáng</span>
                </>
              )}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
