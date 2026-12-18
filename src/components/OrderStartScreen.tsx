import React, {useMemo, useState} from 'react';
import {
  ArrowRight,
  Box,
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

  const inputClass =
    'h-10 w-full rounded-lg border border-white/[0.1] bg-[#0F131C] px-3 text-sm text-slate-100 placeholder:text-slate-500 transition-colors focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500/30';

  return (
    <div className="flex min-h-screen w-screen flex-col bg-[#0B0D11] text-slate-100">
      {/* Top Bar — Pure Dark Studio 3-Zone Header */}
      <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-8 border-b border-white/[0.08] bg-[#10131B]/95 px-6 backdrop-blur-md">
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600/20 text-blue-400 ring-1 ring-blue-500/30">
            <Box className="h-4 w-4" />
          </div>
          <span className="text-sm font-bold tracking-tight text-slate-100 whitespace-nowrap">
            WoodCAM Studio
          </span>
        </div>

        <nav
          aria-label="Điều hướng màn hình bắt đầu"
          className="hidden items-center gap-1 rounded-xl border border-white/[0.07] bg-[#141822] p-1 md:flex"
        >
          <button
            type="button"
            onClick={() => setActiveNav('new')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              activeNav === 'new'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-200'
            }`}
          >
            Khai báo đơn hàng
          </button>
          <button
            type="button"
            onClick={() => setActiveNav('recent')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              activeNav === 'recent'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-200'
            }`}
          >
            Đơn hàng gần đây ({savedOrders.length})
          </button>
          <button
            type="button"
            onClick={onOpenMaterialsCatalog}
            className="rounded-lg px-3.5 py-1.5 text-xs font-semibold text-slate-400 whitespace-nowrap shrink-0 transition-colors hover:bg-white/[0.05] hover:text-slate-200"
          >
            Danh mục vật tư
          </button>
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            title={
              theme === 'dark'
                ? 'Chuyển sang giao diện Sáng'
                : 'Chuyển sang giao diện Tối (Dark Studio)'
            }
            className="flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#181E2B] px-2.5 py-2 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0 transition-colors hover:border-blue-500/50 hover:bg-[#1E2637]"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="h-3.5 w-3.5 text-amber-400" />
                <span className="hidden sm:inline">Sáng</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-blue-400" />
                <span className="hidden sm:inline">Tối</span>
              </>
            )}
          </button>

          {hasActiveSession && activeSessionSummary ? (
            <button
              type="button"
              onClick={onResumeActiveSession}
              className="flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#181E2B] px-3.5 py-2 text-xs font-semibold text-slate-100 whitespace-nowrap shrink-0 transition-colors hover:border-blue-500/50 hover:bg-[#1E2637]"
            >
              <span>Tiếp tục {activeSessionSummary.orderCode}</span>
              <ArrowRight className="h-3.5 w-3.5 text-blue-400" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleSubmitOrder()}
              className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 shadow-lg shadow-blue-950/40 transition-colors hover:bg-blue-500"
            >
              <span>Vào thiết kế</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-6 py-8">
        {/* Page Heading */}
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
          <div className="max-w-2xl">
            <h1 className="text-2xl font-bold tracking-tight text-slate-100 [text-wrap:balance]">
              {activeNav === 'new'
                ? 'Khai báo đơn hàng sản xuất mới'
                : 'Danh sách đơn hàng đã lưu'}
            </h1>
            <p className="mt-1.5 text-sm text-slate-400">
              {activeNav === 'new'
                ? 'Nhập thông tin công trình, kích thước mặt bằng và vật tư chuẩn trước khi mở không gian thiết kế 3D trống.'
                : 'Mở lại bất kỳ đơn hàng nào đã khai báo để tiếp tục dựng hình, tính liên kết CNC và xuất file cắt.'}
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-400 tabular-nums">
            <span>{draftProject.materials.length} loại ván</span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span>{enabledHardwareCount} phụ kiện đang bật</span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span>Khởi tạo 0 module</span>
          </div>
        </div>

        {/* Mobile Section Switcher */}
        <div className="mb-6 flex items-center gap-1 rounded-xl border border-white/[0.08] bg-[#141822] p-1 md:hidden">
          <button
            type="button"
            onClick={() => setActiveNav('new')}
            className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
              activeNav === 'new'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Khai báo đơn mới
          </button>
          <button
            type="button"
            onClick={() => setActiveNav('recent')}
            className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
              activeNav === 'recent'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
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
              {/* Section 1: Thông tin đơn hàng & Khách hàng */}
              <section className="rounded-2xl border border-white/[0.08] bg-[#141822] p-6">
                <div className="mb-5 flex items-center justify-between gap-4 border-b border-white/[0.06] pb-3.5">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-100">
                      01. Thông tin đơn hàng & Khách hàng
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Đồng bộ trực tiếp lên tem nhãn tấm cắt, bảng tổng hợp vật tư và file xuất CNC.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetDraft}
                    className="flex items-center gap-1.5 rounded-lg border border-white/[0.09] bg-[#1B2130] px-2.5 py-1.5 text-xs font-medium text-slate-300 whitespace-nowrap transition-colors hover:border-white/[0.16] hover:bg-[#232B3E] hover:text-slate-100"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Làm mới phiếu</span>
                  </button>
                </div>

                {validationMsg && (
                  <div className="mb-4 rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs font-medium text-red-300">
                    {validationMsg}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">
                      Tên công trình / Hạng mục đơn hàng{' '}
                      <span className="text-red-400">*</span>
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
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">
                      Mã đơn sản xuất
                    </label>
                    <div className="flex items-center gap-1.5">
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
                        className="h-10 flex-1 rounded-lg border border-white/[0.1] bg-[#0F131C] px-3 font-mono text-xs font-semibold text-slate-100 placeholder:text-slate-500 transition-colors focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500/30"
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
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.1] bg-[#1B2130] text-slate-300 transition-colors hover:border-white/[0.18] hover:bg-[#232B3E] hover:text-slate-100"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">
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
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">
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
                      className="h-10 w-full rounded-lg border border-white/[0.1] bg-[#0F131C] px-3 font-mono text-xs text-slate-100 placeholder:text-slate-500 transition-colors focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500/30"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">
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
                      className="h-10 w-full rounded-lg border border-white/[0.1] bg-[#0F131C] px-3 font-mono text-xs text-slate-100 transition-colors focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500/30"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">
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
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">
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
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">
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
                      className="w-full rounded-lg border border-white/[0.1] bg-[#0F131C] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 transition-colors focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500/30"
                    />
                  </div>
                </div>
              </section>

              {/* Section 2: Mặt bằng phòng trống ban đầu */}
              <section className="rounded-2xl border border-white/[0.08] bg-[#141822] p-6">
                <div className="mb-5 border-b border-white/[0.06] pb-3.5">
                  <h2 className="text-sm font-semibold text-slate-100">
                    02. Không gian mặt bằng khởi tạo (Môi trường trống)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Khi bắt đầu đơn hàng, môi trường 3D sẽ mở sẵn mặt bằng trống không có module tủ và không hiển thị lưới dưới nền.
                  </p>
                </div>

                <div className="space-y-5">
                  {/* Layout selector */}
                  <div>
                    <label className="mb-2 block text-xs font-medium text-slate-300">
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
                            className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                              active
                                ? 'border-blue-500/70 bg-blue-500/15 text-blue-200'
                                : 'border-white/[0.08] bg-[#0F131C] text-slate-300 hover:border-white/[0.16] hover:bg-[#191F2D]'
                            }`}
                          >
                            <div className="text-xs font-semibold whitespace-nowrap">
                              {item.label}
                            </div>
                            <div
                              className={`mt-0.5 text-[11px] ${
                                active ? 'text-blue-300/80' : 'text-slate-500'
                              }`}
                            >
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
                      <label className="mb-1.5 block text-xs font-medium text-slate-300">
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
                        className="h-10 w-full rounded-lg border border-white/[0.1] bg-[#0F131C] px-3 font-mono text-sm text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500/30"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-300">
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
                        className="h-10 w-full rounded-lg border border-white/[0.1] bg-[#0F131C] px-3 font-mono text-sm text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500/30"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-300">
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
                        className="h-10 w-full rounded-lg border border-white/[0.1] bg-[#0F131C] px-3 font-mono text-sm text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500/30"
                      />
                    </div>
                  </div>

                  {/* Wall Color Selector */}
                  {draftRoom.layout !== 'open' && (
                    <div>
                      <div className="mb-2 flex items-center justify-between">
                        <label className="text-xs font-medium text-slate-300">
                          Màu sơn tường bao
                        </label>
                        <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300">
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
                            className="h-5 w-6 cursor-pointer rounded border border-white/[0.15] bg-[#0F131C] p-0"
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
                              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                                active
                                  ? 'border-blue-500/70 bg-blue-500/15 text-blue-200'
                                  : 'border-white/[0.08] bg-[#0F131C] text-slate-300 hover:border-white/[0.18] hover:bg-[#191F2D]'
                              }`}
                            >
                              <span
                                className="h-3.5 w-3.5 rounded-xs border border-white/25"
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

              {/* Section 3: Khai báo vật tư & phụ kiện */}
              <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#141822] p-6">
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">
                    03. Danh mục ván & phụ kiện cho đơn hàng
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Đang cấu hình {draftProject.materials.length} mã ván công nghiệp và{' '}
                    {enabledHardwareCount} phụ kiện liên kết. Có thể tùy chỉnh trước hoặc trong lúc thiết kế.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenMaterialsCatalog}
                  className="flex items-center gap-2 rounded-lg border border-white/[0.12] bg-[#1B2130] px-3.5 py-2 text-xs font-semibold text-slate-100 whitespace-nowrap transition-colors hover:border-blue-500/50 hover:bg-[#232B3E]"
                >
                  <Layers className="h-4 w-4 text-blue-400" />
                  <span>Khai báo vật tư & phụ kiện</span>
                </button>
              </section>
            </div>

            {/* RIGHT COLUMN: Summary & Primary Start Action + Quick Recent Orders */}
            <aside className="space-y-6 lg:sticky lg:top-20 lg:col-span-4">
              <div className="rounded-2xl border border-white/[0.08] bg-[#141822] p-6">
                <h2 className="text-sm font-semibold text-slate-100">
                  Tóm tắt khởi tạo đơn hàng
                </h2>

                <dl className="mt-4 divide-y divide-white/[0.06] text-xs">
                  <div className="flex items-baseline justify-between gap-3 py-2.5">
                    <dt className="text-slate-400">Mã đơn</dt>
                    <dd className="font-mono font-semibold text-slate-100">
                      {draftProject.orderCode.trim() || 'Tự sinh mã'}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3 py-2.5">
                    <dt className="text-slate-400">Công trình</dt>
                    <dd className="max-w-[65%] truncate text-right font-medium text-slate-100">
                      {draftProject.projectName.trim() || 'Chưa nhập tên'}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3 py-2.5">
                    <dt className="text-slate-400">Khách hàng</dt>
                    <dd className="max-w-[65%] truncate text-right font-medium text-slate-300">
                      {draftProject.customerName.trim() || 'Chưa khai báo'}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3 py-2.5">
                    <dt className="text-slate-400">Mặt bằng</dt>
                    <dd className="text-right font-mono text-slate-200 tabular-nums">
                      {draftRoom.width}×{draftRoom.depth}×{draftRoom.ceilingHeight}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3 py-2.5">
                    <dt className="text-slate-400">Kiểu phòng</dt>
                    <dd className="text-right font-medium text-slate-200">
                      {layoutLabel}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3 py-2.5">
                    <dt className="text-slate-400">Trạng thái mở đầu</dt>
                    <dd className="text-right font-medium text-slate-300">
                      Môi trường trống · 0 tủ
                    </dd>
                  </div>
                </dl>

                <div className="mt-5 space-y-2.5">
                  <button
                    type="submit"
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-950/50 transition-colors hover:bg-blue-500"
                  >
                    <span>Bắt đầu thiết kế đơn hàng</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  {hasActiveSession && activeSessionSummary && (
                    <button
                      type="button"
                      onClick={onResumeActiveSession}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/[0.1] bg-[#1B2130] px-4 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-white/[0.18] hover:bg-[#232B3E]"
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
              <div className="rounded-2xl border border-white/[0.08] bg-[#141822] p-5">
                <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
                  <h3 className="text-xs font-semibold text-slate-100">
                    Đơn hàng gần đây ({savedOrders.length})
                  </h3>
                  {savedOrders.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveNav('recent')}
                      className="text-xs font-medium text-blue-400 hover:text-blue-300"
                    >
                      Xem tất cả
                    </button>
                  )}
                </div>

                {savedOrders.length === 0 ? (
                  <p className="pt-3 text-xs text-slate-400">
                    Chưa có đơn hàng nào được lưu trên thiết bị này. Sau khi bắt đầu thiết kế, đơn hàng sẽ tự động lưu tại đây.
                  </p>
                ) : (
                  <div className="mt-2 divide-y divide-white/[0.06]">
                    {savedOrders.slice(0, 4).map((ord) => (
                      <div
                        key={ord.id}
                        className="flex items-center justify-between gap-2 py-2.5"
                      >
                        <button
                          type="button"
                          onClick={() => onLoadSavedOrder(ord)}
                          className="group min-w-0 flex-1 text-left"
                        >
                          <div className="truncate text-xs font-semibold text-slate-100 group-hover:text-blue-400">
                            {ord.project.projectName || 'Đơn chưa đặt tên'}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400 tabular-nums">
                            <span className="font-mono">{ord.project.orderCode}</span>
                            <span aria-hidden="true">·</span>
                            <span>{ord.modules.length} khối</span>
                          </div>
                        </button>
                        <button
                          type="button"
                          title="Mở đơn hàng này"
                          onClick={() => onLoadSavedOrder(ord)}
                          className="rounded-lg border border-white/[0.1] bg-[#1B2130] px-2.5 py-1 text-[11px] font-medium text-slate-200 whitespace-nowrap transition-colors hover:border-blue-500/50 hover:bg-[#232B3E]"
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
          <section className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#141822]">
            {savedOrders.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <p className="text-sm font-semibold text-slate-100">
                  Chưa có đơn hàng nào được lưu
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Hãy khai báo đơn hàng đầu tiên để mở không gian thiết kế 3D và lưu tự động tại đây.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveNav('new')}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-500"
                >
                  <span>Tạo đơn hàng mới</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-white/[0.08] bg-[#10131C] text-[11px] text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Mã đơn</th>
                      <th className="px-4 py-3 font-semibold">Công trình / Hạng mục</th>
                      <th className="px-4 py-3 font-semibold">Khách hàng</th>
                      <th className="px-4 py-3 text-right font-semibold">Mặt bằng (mm)</th>
                      <th className="px-4 py-3 text-right font-semibold">Số khối</th>
                      <th className="px-4 py-3 font-semibold">Cập nhật</th>
                      <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {savedOrders.map((ord) => (
                      <tr
                        key={ord.id}
                        className="transition-colors hover:bg-white/[0.03]"
                      >
                        <td className="px-4 py-3 font-mono font-semibold text-slate-100 whitespace-nowrap">
                          {ord.project.orderCode}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-100">
                          {ord.project.projectName}
                        </td>
                        <td className="px-4 py-3 text-slate-300">
                          {ord.project.customerName || '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-300 tabular-nums whitespace-nowrap">
                          {ord.room.width}×{ord.room.depth}×{ord.room.ceilingHeight}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-slate-200 tabular-nums">
                          {ord.modules.length}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                          {formatSavedDate(ord.updatedAt)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onLoadSavedOrder(ord)}
                              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-blue-500"
                            >
                              <FolderOpen className="h-3 w-3" />
                              <span>Mở thiết kế</span>
                            </button>
                            <button
                              type="button"
                              title="Xóa đơn đã lưu"
                              onClick={() => onDeleteSavedOrder(ord.id)}
                              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-500/15 hover:text-red-400"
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
    </div>
  );
};
