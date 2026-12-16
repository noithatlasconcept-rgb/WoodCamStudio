import React from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpToLine,
  Crosshair,
  Magnet,
  X,
} from 'lucide-react';
import {getModuleSpans} from '../engine/snapping';
import {
  AlignActionId,
  CabinetModule,
  RoomConfig,
  SnapConfig,
} from '../types/cabinet';
import {NumericInput} from './NumericInput';

interface AlignDockedPanelProps {
  activeModule: CabinetModule;
  modules: CabinetModule[];
  room: RoomConfig;
  alignReferenceId: string | null;
  onChangeAlignReferenceId: (id: string | null) => void;
  alignGapMm: number;
  onChangeAlignGapMm: (gap: number) => void;
  onExecuteAlign: (action: AlignActionId) => void;
  onMoveActiveModule: (
    nextOffsetX: number,
    nextElevationY: number,
    nextOffsetZ: number,
  ) => void;
  onAutoPackLine: () => void;
  onDistributeHorizontal: () => void;
  snapConfig: SnapConfig;
  onChangeSnapConfig: (next: SnapConfig) => void;
  onLaunchPointSnap: () => void;
  onClose: () => void;
}

/**
 * Non-occluding Docked CAD Align Panel (sits cleanly beside the right edge of the 3D viewport
 * as a flex sibling so the 3D cabinets are NEVER covered while aligning).
 */
export const AlignDockedPanel: React.FC<AlignDockedPanelProps> = ({
  activeModule,
  modules,
  room,
  alignReferenceId,
  onChangeAlignReferenceId,
  alignGapMm,
  onChangeAlignGapMm,
  onExecuteAlign,
  onMoveActiveModule,
  onAutoPackLine,
  onDistributeHorizontal,
  snapConfig,
  onChangeSnapConfig,
  onLaunchPointSnap,
  onClose,
}) => {
  const otherModules = modules.filter((m) => m.id !== activeModule.id);
  const hasRefModule = Boolean(
    alignReferenceId && otherModules.some((m) => m.id === alignReferenceId),
  );
  const {spanX} = getModuleSpans(activeModule);
  const distRightWall = Math.round(room.width - activeModule.offsetX - spanX);

  return (
    <aside className="flex w-[268px] shrink-0 flex-col border-l border-slate-200 bg-white">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
            <AlignStartVertical className="h-3.5 w-3.5 text-indigo-600" />
            <span>Canh chỉnh (Align)</span>
          </div>
          <div className="truncate text-[10px] text-slate-500">
            Đang canh: <span className="font-semibold text-blue-700">{activeModule.code}</span> · {activeModule.label}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Đóng bảng Align (Esc)"
          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
        {/* 1. Reference Target & Gap */}
        <div className="space-y-2.5 p-3">
          <div>
            <label className="mb-1 block text-[10px] font-semibold text-slate-500">
              Đối tượng làm chuẩn (viền xanh lá trên 3D)
            </label>
            <select
              value={alignReferenceId ?? '__room__'}
              onChange={(e) =>
                onChangeAlignReferenceId(
                  e.target.value === '__room__' ? null : e.target.value,
                )
              }
              className="h-8 w-full rounded-md border border-emerald-300 bg-emerald-50/50 px-2 text-xs font-semibold text-emerald-900 focus:border-emerald-600 focus:outline-none"
            >
              {otherModules.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} · {m.label}
                </option>
              ))}
              <option value="__room__">Tường & Sàn phòng</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-600">
              Khe hở khi Align (mm)
            </span>
            <div className="flex items-center gap-1">
              <NumericInput
                value={alignGapMm}
                min={-300}
                max={1000}
                step={5}
                onChange={onChangeAlignGapMm}
                className="h-7 w-16 rounded border border-slate-200 bg-white px-2 text-right font-mono text-xs text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
              />
              <span className="font-mono text-[10px] text-slate-400">mm</span>
            </div>
          </div>
        </div>

        {/* 2. Trục X (Ngang) */}
        <div className="space-y-1.5 p-3">
          <div className="text-[10px] font-bold tracking-wide text-slate-500 uppercase">
            Trục X · Canh ngang
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={!hasRefModule}
              onClick={() => onExecuteAlign('butt_left')}
              title="Đặt khối sát ngay bên TRÁI khối chuẩn"
              className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-800 hover:border-blue-400 hover:bg-blue-50/60 disabled:opacity-40"
            >
              <ArrowLeftToLine className="h-3.5 w-3.5 shrink-0 text-blue-600" />
              <span className="truncate">Áp sát trái</span>
            </button>
            <button
              type="button"
              disabled={!hasRefModule}
              onClick={() => onExecuteAlign('butt_right')}
              title="Đặt khối sát ngay bên PHẢI khối chuẩn"
              className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-800 hover:border-blue-400 hover:bg-blue-50/60 disabled:opacity-40"
            >
              <ArrowRightToLine className="h-3.5 w-3.5 shrink-0 text-blue-600" />
              <span className="truncate">Áp sát phải</span>
            </button>
            <button
              type="button"
              disabled={!hasRefModule}
              onClick={() => onExecuteAlign('align_left')}
              className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:border-blue-400 hover:bg-blue-50/50 disabled:opacity-40"
            >
              <AlignStartVertical className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span className="truncate">Thẳng trái</span>
            </button>
            <button
              type="button"
              disabled={!hasRefModule}
              onClick={() => onExecuteAlign('align_right')}
              className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:border-blue-400 hover:bg-blue-50/50 disabled:opacity-40"
            >
              <AlignEndVertical className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span className="truncate">Thẳng phải</span>
            </button>
            <button
              type="button"
              disabled={!hasRefModule}
              onClick={() => onExecuteAlign('align_center_x')}
              className="col-span-2 flex items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-800 hover:border-blue-400 hover:bg-blue-50/60 disabled:opacity-40"
            >
              <AlignCenterVertical className="h-3.5 w-3.5 shrink-0 text-blue-600" />
              <span>Đồng tâm ngang (Tim X)</span>
            </button>
          </div>
        </div>

        {/* 3. Trục Y (Cao độ) */}
        <div className="space-y-1.5 p-3">
          <div className="text-[10px] font-bold tracking-wide text-slate-500 uppercase">
            Trục Y · Cao độ
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={!hasRefModule}
              onClick={() => onExecuteAlign('stack_top')}
              className="col-span-2 flex items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-800 hover:border-emerald-400 hover:bg-emerald-50/60 disabled:opacity-40"
            >
              <ArrowUpToLine className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>Chồng khít lên đỉnh</span>
            </button>
            <button
              type="button"
              disabled={!hasRefModule}
              onClick={() => onExecuteAlign('align_top')}
              className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:border-emerald-400 hover:bg-emerald-50/50 disabled:opacity-40"
            >
              <AlignStartHorizontal className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span className="truncate">Thẳng nóc</span>
            </button>
            <button
              type="button"
              disabled={!hasRefModule}
              onClick={() => onExecuteAlign('align_bottom')}
              className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:border-emerald-400 hover:bg-emerald-50/50 disabled:opacity-40"
            >
              <AlignEndHorizontal className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span className="truncate">Thẳng đáy</span>
            </button>
            <button
              type="button"
              disabled={!hasRefModule}
              onClick={() => onExecuteAlign('align_center_y')}
              className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:border-emerald-400 hover:bg-emerald-50/50 disabled:opacity-40"
            >
              <AlignCenterHorizontal className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span className="truncate">Tâm cao Y</span>
            </button>
            <button
              type="button"
              onClick={() => onExecuteAlign('drop_floor')}
              className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-800 hover:border-emerald-400 hover:bg-emerald-50/50"
            >
              <ArrowDownToLine className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span className="truncate">Sát sàn</span>
            </button>
          </div>
        </div>

        {/* 4. Trục Z & Áp Tường */}
        <div className="space-y-1.5 p-3">
          <div className="text-[10px] font-bold tracking-wide text-slate-500 uppercase">
            Trục Z · Mặt phẳng & Tường
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={!hasRefModule}
              onClick={() => onExecuteAlign('align_front')}
              className="col-span-2 flex items-center justify-center rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-800 hover:border-sky-400 hover:bg-sky-50/60 disabled:opacity-40"
            >
              Thẳng mặt trước (Phẳng cánh)
            </button>
            <button
              type="button"
              disabled={!hasRefModule}
              onClick={() => onExecuteAlign('align_back')}
              className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:border-sky-400 hover:bg-sky-50/50 disabled:opacity-40"
            >
              Thẳng lưng
            </button>
            <button
              type="button"
              onClick={() => onExecuteAlign('flush_rear_wall')}
              className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-800 hover:border-sky-400 hover:bg-sky-50/50"
            >
              Áp tường sau
            </button>
            <button
              type="button"
              onClick={() => onExecuteAlign('flush_left_wall')}
              className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:border-sky-400 hover:bg-sky-50/50"
            >
              Áp tường trái
            </button>
            <button
              type="button"
              onClick={() => onExecuteAlign('flush_right_wall')}
              className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:border-sky-400 hover:bg-sky-50/50"
            >
              Áp tường phải
            </button>
          </div>
        </div>

        {/* 5. Exact Custom Cabinet-to-Wall Clearances (mm) */}
        <div className="space-y-2 p-3">
          <div className="text-[10px] font-bold tracking-wide text-slate-500 uppercase">
            Khoảng cách {activeModule.code} tới tường (mm)
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-0.5 block text-[10px] text-slate-500">
                Cách tường sau
              </label>
              <NumericInput
                value={activeModule.offsetZ}
                min={-200}
                max={room.depth}
                step={5}
                onChange={(v) =>
                  onMoveActiveModule(
                    activeModule.offsetX,
                    activeModule.elevationY,
                    v,
                  )
                }
                className="h-7 w-full rounded border border-slate-200 bg-white px-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-0.5 block text-[10px] text-slate-500">
                Cao độ sàn (Y)
              </label>
              <NumericInput
                value={activeModule.elevationY}
                min={0}
                max={room.ceilingHeight}
                step={10}
                onChange={(v) =>
                  onMoveActiveModule(
                    activeModule.offsetX,
                    v,
                    activeModule.offsetZ,
                  )
                }
                className="h-7 w-full rounded border border-slate-200 bg-white px-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-0.5 block text-[10px] text-slate-500">
                Cách tường trái
              </label>
              <NumericInput
                value={activeModule.offsetX}
                min={-300}
                max={room.width}
                step={10}
                onChange={(v) =>
                  onMoveActiveModule(
                    v,
                    activeModule.elevationY,
                    activeModule.offsetZ,
                  )
                }
                className="h-7 w-full rounded border border-slate-200 bg-white px-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-0.5 block text-[10px] text-slate-500">
                Cách tường phải
              </label>
              <NumericInput
                value={distRightWall}
                min={-300}
                max={room.width}
                step={10}
                onChange={(v) =>
                  onMoveActiveModule(
                    Math.round(room.width - spanX - v),
                    activeModule.elevationY,
                    activeModule.offsetZ,
                  )
                }
                className="h-7 w-full rounded border border-slate-200 bg-white px-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* 6. Multi-Module Pack & OSNAP */}
        <div className="space-y-1.5 p-3">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onAutoPackLine}
              className="flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
            >
              <ArrowLeftRight className="h-3 w-3" />
              <span>Ghép khít dãy</span>
            </button>
            <button
              type="button"
              disabled={modules.length < 3}
              onClick={onDistributeHorizontal}
              className="flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-40"
            >
              <AlignHorizontalDistributeCenter className="h-3 w-3" />
              <span>Chia đều</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              onChangeSnapConfig({...snapConfig, enabled: !snapConfig.enabled})
            }
            className={`flex w-full items-center justify-center gap-1.5 rounded-md border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
              snapConfig.enabled
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-slate-50 text-slate-500'
            }`}
          >
            <Magnet className="h-3.5 w-3.5" />
            <span>Hút bắt điểm khi kéo: {snapConfig.enabled ? 'Bật' : 'Tắt'}</span>
          </button>

          <button
            type="button"
            onClick={onLaunchPointSnap}
            className="flex w-full items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
          >
            <Crosshair className="h-3.5 w-3.5" />
            <span>Truy bắt điểm 2-chạm</span>
          </button>
        </div>
      </div>
    </aside>
  );
};
