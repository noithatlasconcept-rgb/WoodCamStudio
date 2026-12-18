import React, {useEffect, useState} from 'react';
import {Keyboard, Mouse, RotateCcw, X} from 'lucide-react';
import {DEFAULT_SHORTCUTS} from '../config/presets';
import {ShortcutActionId, ShortcutMap} from '../types/cabinet';

export const SHORTCUT_STORAGE_KEY = 'woodcam_custom_shortcuts_v1';

export const SHORTCUT_META: {
  id: ShortcutActionId;
  group: 'view' | 'visibility' | 'edit';
  label: string;
  desc: string;
}[] = [
  {
    id: 'hideSelected',
    group: 'visibility',
    label: 'Ẩn chi tiết / khối đang chọn',
    desc: 'Ẩn tấm đang chọn (chế độ Sửa tấm) hoặc ẩn cả khối đang chọn',
  },
  {
    id: 'unhideAll',
    group: 'visibility',
    label: 'Hiện lại tất cả chi tiết đã ẩn',
    desc: 'Khôi phục hiển thị toàn bộ tấm & khối đang bị ẩn',
  },
  {
    id: 'toggleDoors',
    group: 'visibility',
    label: 'Ẩn / Hiện toàn bộ cánh tủ',
    desc: 'Bật hoặc tắt nhanh lớp cánh tủ & mặt ngăn kéo',
  },
  {
    id: 'toggleXray',
    group: 'visibility',
    label: 'Chế độ Xuyên thấu (X-Ray)',
    desc: 'Bật/tắt chế độ nhìn xuyên cấu trúc bên trong giống SketchUp',
  },
  {
    id: 'selectTool',
    group: 'view',
    label: 'Công cụ Chọn (Select)',
    desc: 'Chế độ chọn khối / chọn tấm chuẩn SketchUp',
  },
  {
    id: 'orbitTool',
    group: 'view',
    label: 'Công cụ Xoay camera (Orbit)',
    desc: 'Kéo chuột trái để xoay 360° (hoặc giữ Chuột giữa bất kỳ lúc nào)',
  },
  {
    id: 'panTool',
    group: 'view',
    label: 'Công cụ Trượt khung nhìn (Pan)',
    desc: 'Kéo chuột trái để trượt mặt phẳng (hoặc Shift + Chuột giữa / Chuột phải)',
  },
  {
    id: 'zoomFit',
    group: 'view',
    label: 'Thu phóng vừa toàn hệ tủ',
    desc: 'Canh camera ôm trọn toàn bộ hệ tủ trong khung nhìn',
  },
  {
    id: 'moveModule',
    group: 'edit',
    label: 'Di chuyển khối (Move)',
    desc: 'Bật/tắt trục kéo thả di chuyển khối trong 3D',
  },
  {
    id: 'alignPanel',
    group: 'edit',
    label: 'Mở / Đóng bảng Align',
    desc: 'Hiển thị thanh lệnh canh chỉnh nhanh bên cạnh khung nhìn',
  },
  {
    id: 'pointSnap',
    group: 'edit',
    label: 'Truy bắt điểm 2-chạm (OSNAP)',
    desc: 'Chọn điểm gốc rồi chọn điểm đích để ghép khối chính xác',
  },
];

export function loadSavedShortcuts(): ShortcutMap {
  try {
    const raw = window.localStorage.getItem(SHORTCUT_STORAGE_KEY);
    if (!raw) return {...DEFAULT_SHORTCUTS};
    const parsed = JSON.parse(raw) as Partial<ShortcutMap>;
    return {
      ...DEFAULT_SHORTCUTS,
      ...parsed,
    };
  } catch {
    return {...DEFAULT_SHORTCUTS};
  }
}

export function saveShortcuts(map: ShortcutMap): void {
  try {
    window.localStorage.setItem(SHORTCUT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Normalizes a KeyboardEvent into a human-readable, layout-stable shortcut string
 * such as "H", "Shift+H", "Alt+A", "Space", "1", etc.
 */
export function eventToShortcutString(e: KeyboardEvent): string | null {
  if (
    e.key === 'Shift' ||
    e.key === 'Control' ||
    e.key === 'Alt' ||
    e.key === 'Meta'
  ) {
    return null;
  }

  let baseKey = '';
  if (e.code === 'Space' || e.key === ' ') {
    baseKey = 'Space';
  } else if (/^Key[A-Z]$/.test(e.code)) {
    baseKey = e.code.slice(3);
  } else if (/^Digit[0-9]$/.test(e.code)) {
    baseKey = e.code.slice(5);
  } else if (e.key.length === 1) {
    baseKey = e.key.toUpperCase();
  } else if (/^F([1-9]|1[0-2])$/.test(e.key)) {
    baseKey = e.key;
  } else if (
    e.key === 'Delete' ||
    e.key === 'Backspace' ||
    e.key === 'Tab'
  ) {
    baseKey = e.key;
  } else {
    return null;
  }

  const mods: string[] = [];
  if (e.ctrlKey || e.metaKey) mods.push('Ctrl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');

  return mods.length > 0 ? `${mods.join('+')}+${baseKey}` : baseKey;
}

interface ShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
  shortcuts: ShortcutMap;
  onChangeShortcuts: (next: ShortcutMap) => void;
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({
  isOpen,
  onClose,
  shortcuts,
  onChangeShortcuts,
}) => {
  const [capturingId, setCapturingId] = useState<ShortcutActionId | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setCapturingId(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (capturingId) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') {
          setCapturingId(null);
          return;
        }
        const combo = eventToShortcutString(e);
        if (!combo) return;

        // Avoid duplicate bindings by swapping or clearing existing duplicate
        const next: ShortcutMap = {...shortcuts};
        const existingOwner = (
          Object.keys(next) as ShortcutActionId[]
        ).find((k) => k !== capturingId && next[k].toLowerCase() === combo.toLowerCase());
        if (existingOwner) {
          next[existingOwner] = shortcuts[capturingId];
        }
        next[capturingId] = combo;
        onChangeShortcuts(next);
        setCapturingId(null);
      } else if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, capturingId, shortcuts, onChangeShortcuts, onClose]);

  if (!isOpen) return null;

  const groups: {id: 'visibility' | 'view' | 'edit'; title: string}[] = [
    {id: 'visibility', title: 'Ẩn / Hiện chi tiết & Lớp hiển thị'},
    {id: 'view', title: 'Điều hướng 3D (Chuẩn SketchUp)'},
    {id: 'edit', title: 'Di chuyển, Align & Truy bắt điểm'},
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#141822] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
              <Keyboard className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100">
                Thiết lập Phím tắt & Thao tác chuột SketchUp
              </h2>
              <p className="text-[11px] text-slate-400">
                Nhấp vào ô phím bất kỳ rồi nhấn phím mới để gán (tự động lưu)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-400 hover:bg-[#141822]/[0.08] hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* SketchUp Mouse Reference Card */}
          <div className="rounded-lg border border-blue-500/30 bg-blue-500/12 p-3.5">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-blue-200">
              <Mouse className="h-3.5 w-3.5 text-blue-400" />
              <span>Điều khiển chuột 3D theo chuẩn SketchUp</span>
            </div>
            <div className="grid grid-cols-1 gap-2 text-[11px] text-slate-500 sm:grid-cols-3">
              <div className="rounded-md border border-blue-500/20 bg-[#141822] px-2.5 py-2">
                <div className="font-semibold text-slate-100">Xoay 360° (Orbit)</div>
                <div className="mt-0.5 text-slate-400">
                  Giữ <span className="font-mono font-semibold text-blue-400">Chuột giữa</span> + kéo (hoặc phím <span className="font-mono font-semibold">{shortcuts.orbitTool}</span>)
                </div>
              </div>
              <div className="rounded-md border border-blue-500/20 bg-[#141822] px-2.5 py-2">
                <div className="font-semibold text-slate-100">Trượt khung nhìn (Pan)</div>
                <div className="mt-0.5 text-slate-400">
                  <span className="font-mono font-semibold text-blue-400">Shift + Chuột giữa</span> hoặc <span className="font-mono font-semibold text-blue-400">Chuột phải</span>
                </div>
              </div>
              <div className="rounded-md border border-blue-500/20 bg-[#141822] px-2.5 py-2">
                <div className="font-semibold text-slate-100">Thu phóng (Zoom)</div>
                <div className="mt-0.5 text-slate-400">
                  Cuộn <span className="font-mono font-semibold text-blue-400">Con lăn chuột</span> · Nhấn <span className="font-mono font-semibold">{shortcuts.zoomFit}</span> vừa khung
                </div>
              </div>
            </div>
          </div>

          {/* Shortcut Binding Groups */}
          {groups.map((grp) => {
            const items = SHORTCUT_META.filter((m) => m.group === grp.id);
            return (
              <div key={grp.id} className="space-y-2">
                <h3 className="text-[11px] font-bold tracking-wide text-slate-400 uppercase">
                  {grp.title}
                </h3>
                <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-[#141822]">
                  {items.map((item) => {
                    const isCapturing = capturingId === item.id;
                    const currentKey = shortcuts[item.id];
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-100">
                            {item.label}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {item.desc}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setCapturingId(isCapturing ? null : item.id)
                          }
                          className={`min-w-[84px] shrink-0 rounded-md border px-2.5 py-1.5 text-center font-mono text-xs font-bold transition-colors ${
                            isCapturing
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-white/[0.12] bg-[#10141E] text-slate-200 hover:border-blue-500 hover:bg-blue-500/15 hover:text-blue-300'
                          }`}
                        >
                          {isCapturing ? 'Nhấn phím...' : currentKey}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/[0.08] bg-[#10141E] px-5 py-3">
          <button
            type="button"
            onClick={() => {
              onChangeShortcuts({...DEFAULT_SHORTCUTS});
              setCapturingId(null);
            }}
            className="flex items-center gap-1.5 rounded-md border border-white/[0.12] bg-[#141822] px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-[#141822]/[0.08]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Khôi phục mặc định</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
          >
            Hoàn tất
          </button>
        </div>
      </div>
    </div>
  );
};
