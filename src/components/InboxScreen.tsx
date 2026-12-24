import React, {useMemo, useState} from 'react';
import {
  ArrowUpRight,
  Check,
  CheckCheck,
  Mail,
  MailOpen,
  Moon,
  Plus,
  Sun,
  Trash2,
} from 'lucide-react';
import {AuditIssue} from '../types/cabinet';
import {BottomNavDestination} from './BottomTabBar';

export type InboxCategory = 'production' | 'hardware' | 'client' | 'note';

export interface InboxMessage {
  id: string;
  sender: string;
  role: string;
  subject: string;
  body: string;
  category: InboxCategory;
  orderCode: string;
  timestamp: string;
  unread: boolean;
  targetDestination?: BottomNavDestination;
}

export const INITIAL_INBOX_MESSAGES: InboxMessage[] = [
  {
    id: 'msg-blum-hardware',
    sender: 'Trần Minh Quân',
    role: 'Vật tư & Phụ kiện',
    subject: 'Xác nhận bản lề Blum CLIP top BLUMOTION 110° cho đơn tủ bếp',
    body: 'Kho đã kiểm kê đủ 24 bộ bản lề Blum CLIP top BLUMOTION 110° đế thẳng và 6 bộ ray trượt TANDEMBOX antaro 500mm. Bạn có thể kiểm tra lại cấu hình né đợt và chốt BOM phụ kiện trước khi xuất cắt CNC.',
    category: 'hardware',
    orderCode: 'DH-261223-101',
    timestamp: '10 phút trước',
    unread: true,
    targetDestination: 'studio',
  },
  {
    id: 'msg-led-groove',
    sender: 'Lê Hoàng Nam',
    role: 'Kỹ thuật CNC',
    subject: 'Yêu cầu kiểm tra rãnh phay LED 17×8mm trên đợt tủ trên',
    body: 'Xưởng đề nghị lùi tâm rãnh nhôm LED 1707 cách mép trước 50mm, sâu 8mm và khoan thêm lỗ Ø8mm luồn dây nguồn ở đầu phải để giấu dây vào khoang hậu. Vui lòng cập nhật trực tiếp trên tấm và chạy lại Nesting.',
    category: 'production',
    orderCode: 'DH-261223-101',
    timestamp: '42 phút trước',
    unread: true,
    targetDestination: 'studio',
  },
  {
    id: 'msg-sheet-stock',
    sender: 'Nguyễn Thị Thảo',
    role: 'Điều phối sản xuất',
    subject: 'Cập nhật tồn kho ván MDF chống ẩm An Cường 17mm',
    body: 'Lô ván melamine 1220×2440mm dày 17mm mã vân gỗ Sồi và Trắng mờ vừa về xưởng. Có thể chạy sơ đồ xếp ván KSU và xuất file G-code cho ca cắt sáng mai.',
    category: 'production',
    orderCode: 'DH-261223-101',
    timestamp: '2 giờ trước',
    unread: true,
    targetDestination: 'nesting',
  },
  {
    id: 'msg-client-signoff',
    sender: 'Phạm Quốc Bảo',
    role: 'Tư vấn khách hàng',
    subject: 'Khách hàng xác nhận kích thước mặt bằng chữ L 3200×2400mm',
    body: 'Khách đã duyệt phương án bố trí hệ tủ chữ L và màu cánh trắng mờ kết hợp vân gỗ. Yêu cầu giữ nguyên lịch bàn giao cuối tuần sau.',
    category: 'client',
    orderCode: 'DH-261223-101',
    timestamp: 'Hôm qua · 16:40',
    unread: true,
    targetDestination: 'orders',
  },
  {
    id: 'msg-cnc-calibration',
    sender: 'Lê Hoàng Nam',
    role: 'Kỹ thuật CNC',
    subject: 'Đã hiệu chuẩn dao phay nén Ø6mm & mũi khoan cam Ø15mm',
    body: 'Máy CNC router 4 đầu đã hoàn tất kiểm tra độ sâu khoan cam 13.5mm và rãnh hậu 8mm. Mọi thông số trong bảng dao CAM đều khớp thực tế.',
    category: 'production',
    orderCode: 'XƯỞNG-CNC',
    timestamp: 'Hôm qua · 09:15',
    unread: false,
    targetDestination: 'nesting',
  },
];

const CATEGORY_LABELS: Record<InboxCategory, string> = {
  production: 'Sản xuất & CNC',
  hardware: 'Phụ kiện Blum',
  client: 'Khách hàng',
  note: 'Ghi chú xưởng',
};

interface InboxScreenProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  messages: InboxMessage[];
  onChangeMessages: React.Dispatch<React.SetStateAction<InboxMessage[]>>;
  auditIssues: AuditIssue[];
  activeOrderCode: string;
  onNavigateDestination: (dest: BottomNavDestination) => void;
}

export const InboxScreen: React.FC<InboxScreenProps> = ({
  theme,
  onToggleTheme,
  messages,
  onChangeMessages,
  auditIssues,
  activeOrderCode,
  onNavigateDestination,
}) => {
  const [filter, setFilter] = useState<'all' | 'unread' | 'production'>('all');
  const [selectedId, setSelectedId] = useState<string>(() => messages[0]?.id ?? '');
  const [composing, setComposing] = useState(false);
  const [draftSubject, setDraftSubject] = useState('');
  const [draftBody, setDraftBody] = useState('');

  const unreadCount = useMemo(
    () => messages.filter((m) => m.unread).length,
    [messages],
  );

  const filteredMessages = useMemo(() => {
    if (filter === 'unread') return messages.filter((m) => m.unread);
    if (filter === 'production') {
      return messages.filter(
        (m) => m.category === 'production' || m.category === 'hardware',
      );
    }
    return messages;
  }, [messages, filter]);

  const activeMessage = useMemo(() => {
    return (
      filteredMessages.find((m) => m.id === selectedId) ??
      filteredMessages[0] ??
      null
    );
  }, [filteredMessages, selectedId]);

  const handleSelectMessage = (msg: InboxMessage) => {
    setSelectedId(msg.id);
    if (msg.unread) {
      onChangeMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? {...m, unread: false} : m)),
      );
    }
  };

  const handleToggleRead = (id: string) => {
    onChangeMessages((prev) =>
      prev.map((m) => (m.id === id ? {...m, unread: !m.unread} : m)),
    );
  };

  const handleMarkAllRead = () => {
    onChangeMessages((prev) => prev.map((m) => ({...m, unread: false})));
  };

  const handleDeleteMessage = (id: string) => {
    onChangeMessages((prev) => prev.filter((m) => m.id !== id));
    if (selectedId === id) {
      setSelectedId('');
    }
  };

  const handleCreateNote = (e: React.FormEvent) => {
    e.preventDefault();
    const subject = draftSubject.trim();
    const body = draftBody.trim();
    if (!subject) return;

    const newMsg: InboxMessage = {
      id: `msg_${Date.now().toString(36)}`,
      sender: 'Kỹ thuật viên',
      role: 'Ghi chú nội bộ',
      subject,
      body: body || 'Đã tạo ghi chú xử lý cho đơn hàng hiện tại.',
      category: 'note',
      orderCode: activeOrderCode || 'DH-MOI',
      timestamp: 'Vừa xong',
      unread: true,
      targetDestination: 'studio',
    };
    onChangeMessages((prev) => [newMsg, ...prev]);
    setSelectedId(newMsg.id);
    setDraftSubject('');
    setDraftBody('');
    setComposing(false);
  };

  const criticalAuditIssues = useMemo(
    () => auditIssues.filter((i) => i.severity === 'error'),
    [auditIssues],
  );

  return (
    <div className="pb-bottom-tab-bar-spacious min-h-dvh w-full bg-[var(--bg)] text-[var(--text-primary)]">
      {/* Top Header */}
      <header className="dali-header sticky top-0 z-30 flex h-14 items-center justify-between gap-6 px-4 sm:px-6">
        <div className="flex items-center gap-3 whitespace-nowrap">
          <h1 className="text-[16px] font-bold tracking-[-0.02em] text-[var(--text-primary)]">
            Inbox
          </h1>
          <span aria-hidden="true" className="text-[var(--text-muted)]">
            ·
          </span>
          <span className="text-xs font-medium text-[var(--text-secondary)] tabular-nums">
            {unreadCount} chưa đọc
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="dali-btn-ghost h-9 px-3 text-xs"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Đánh dấu đã đọc</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setComposing((v) => !v)}
            className="dali-btn-primary h-9 px-3.5 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tạo ghi chú</span>
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="dali-btn-ghost flex h-9 w-9 items-center justify-center p-0"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4 text-amber-400" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>
        </div>
      </header>

      <div className="mx-auto w-full max-w-6xl space-y-5 px-4 pt-5 sm:px-6">
        {/* Live CNC Audit Alerts Strip (if present) */}
        {criticalAuditIssues.length > 0 && (
          <section className="dali-card flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-red-500">
                Cảnh báo kiểm định CNC ({criticalAuditIssues.length} lỗi cần xử lý)
              </div>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                {criticalAuditIssues[0].title} — {criticalAuditIssues[0].detail}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateDestination('studio')}
              className="dali-btn-ghost h-9 px-3.5 text-xs"
            >
              <span>Mở Studio kiểm tra</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </section>
        )}

        {/* Compose Workshop Note Form */}
        {composing && (
          <form
            onSubmit={handleCreateNote}
            className="dali-card space-y-3 p-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Thêm ghi chú hộp thư xưởng
              </h2>
              <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                {activeOrderCode || 'DH-MOI'}
              </span>
            </div>
            <input
              type="text"
              required
              value={draftSubject}
              onChange={(e) => setDraftSubject(e.target.value)}
              placeholder="Tiêu đề ngắn gọn (vd: Kiểm tra lại khoảng lùi rãnh LED tủ áo)..."
              className="dali-input h-10 w-full px-3 text-sm"
            />
            <textarea
              rows={3}
              value={draftBody}
              onChange={(e) => setDraftBody(e.target.value)}
              placeholder="Nội dung chi tiết cần bàn giao cho xưởng hoặc bộ phận thiết kế..."
              className="dali-input w-full px-3 py-2 text-sm"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setComposing(false)}
                className="dali-btn-ghost h-9 px-4 text-xs"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="dali-btn-primary h-9 px-4 text-xs"
              >
                Lưu vào Inbox
              </button>
            </div>
          </form>
        )}

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="dali-segmented" role="group" aria-label="Filter inbox messages">
            {(
              [
                {id: 'all', label: `Tất cả (${messages.length})`},
                {id: 'unread', label: `Chưa đọc (${unreadCount})`},
                {id: 'production', label: 'Sản xuất & Phụ kiện'},
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`dali-seg-btn tabular-nums ${filter === tab.id ? 'is-active' : ''}`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="text-xs text-[var(--text-muted)] tabular-nums">
            Đang hiển thị {filteredMessages.length} mục
          </div>
        </div>

        {/* Master-Detail Inbox Layout */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Message List */}
          <div className="dali-card overflow-hidden lg:col-span-5">
            {filteredMessages.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
                <MailOpen className="h-8 w-8 text-[var(--text-muted)]" />
                <p className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
                  Không có thông báo mới
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Tất cả mục trong bộ lọc hiện tại đã được xử lý.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {filteredMessages.map((msg) => {
                  const isSelected = activeMessage?.id === msg.id;
                  return (
                    <li key={msg.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectMessage(msg)}
                        className={`flex w-full flex-col gap-1.5 px-4 py-3.5 text-left transition-colors ${
                          isSelected
                            ? 'bg-[var(--accent-soft)]'
                            : 'hover:bg-[var(--surface)]/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`truncate text-[13px] ${
                              msg.unread
                                ? 'font-bold text-[var(--text-primary)]'
                                : 'font-medium text-[var(--text-secondary)]'
                            }`}
                          >
                            {msg.sender}
                          </span>
                          <span className="shrink-0 text-[11px] text-[var(--text-muted)] tabular-nums">
                            {msg.timestamp}
                          </span>
                        </div>
                        <div
                          className={`line-clamp-1 text-[13.5px] ${
                            msg.unread
                              ? 'font-semibold text-[var(--text-primary)]'
                              : 'font-medium text-[var(--text-secondary)]'
                          }`}
                        >
                          {msg.subject}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)]">
                          <span>{CATEGORY_LABELS[msg.category]}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{msg.orderCode}</span>
                          {msg.unread && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-[var(--accent)]">
                                Chưa đọc
                              </span>
                            </>
                          )}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Message Detail Pane */}
          <div className="dali-card flex flex-col justify-between p-5 lg:col-span-7">
            {activeMessage ? (
              <>
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-4">
                    <div className="min-w-0 space-y-1">
                      <h2 className="text-lg font-bold leading-snug text-[var(--text-primary)]">
                        {activeMessage.subject}
                      </h2>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-secondary)]">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {activeMessage.sender}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{activeMessage.role}</span>
                        <span aria-hidden="true">·</span>
                        <span>{CATEGORY_LABELS[activeMessage.category]}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {activeMessage.orderCode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{activeMessage.timestamp}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleRead(activeMessage.id)}
                        className="dali-btn-ghost h-9 px-3 text-xs"
                      >
                        {activeMessage.unread ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            <span>Đã đọc</span>
                          </>
                        ) : (
                          <>
                            <Mail className="h-3.5 w-3.5" />
                            <span>Đánh dấu chưa đọc</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteMessage(activeMessage.id)}
                        aria-label="Xóa thông báo"
                        className="dali-btn-ghost flex h-9 w-9 items-center justify-center p-0 text-[var(--text-muted)] hover:text-red-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <p className="max-w-2xl text-[15px] leading-relaxed text-[var(--text-primary)]">
                    {activeMessage.body}
                  </p>
                </div>

                {activeMessage.targetDestination && (
                  <div className="mt-6 flex items-center justify-between border-t border-[var(--border)] pt-4">
                    <span className="text-xs text-[var(--text-secondary)]">
                      Đi tới khu vực làm việc liên quan để thao tác ngay
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigateDestination(activeMessage.targetDestination!)
                      }
                      className="dali-btn-primary h-10 px-4 text-xs"
                    >
                      <span>
                        Mở{' '}
                        {activeMessage.targetDestination === 'studio'
                          ? 'Studio 3D'
                          : activeMessage.targetDestination === 'nesting'
                            ? 'Nesting & CNC'
                            : 'Đơn hàng'}
                      </span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center py-14 text-center">
                <Mail className="h-8 w-8 text-[var(--text-muted)]" />
                <p className="mt-3 text-sm font-medium text-[var(--text-secondary)]">
                  Chọn một mục bên trái để xem nội dung chi tiết.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
