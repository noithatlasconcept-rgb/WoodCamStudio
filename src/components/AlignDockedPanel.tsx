import {
  AlignCenterHorizontal,
  AlignEndHorizontal,
  AlignHorizontalDistributeCenter,
  AlignHorizontalJustifyEnd,
  AlignHorizontalJustifyStart,
  AlignStartHorizontal,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  ArrowDownToLine,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpToLine,
  Crosshair,
  Magnet,
  X,
} from 'lucide-react';
import {NumericInput} from './NumericInput';
import {
  AlignActionId,
  CabinetModule,
  RoomConfig,
  SnapConfig,
} from '../types/cabinet';

interface AlignDockedPanelProps {
  activeModule: CabinetModule;
  modules: CabinetModule[];
  room: RoomConfig;
  alignReferenceId: string | null;
  onChangeAlignReferenceId: (id: string | null) => void;
  alignGapMm: number;
  onChangeAlignGapMm: (gap: number) => void;
  onExecuteAlign: (action: AlignActionId) => void;
  onMoveActiveModule: (nx: number, ny: number, nz: number) => void;
  onAutoPackLine: () => void;
  onDistributeHorizontal: () => void;
  snapConfig: SnapConfig;
  onChangeSnapConfig: (next: SnapConfig) => void;
  onLaunchPointSnap: () => void;
  onClose: () => void;
}

export function AlignDockedPanel({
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
}: AlignDockedPanelProps) {
  const otherModules = modules.filter((m) => m.id !== activeModule.id);
  const referenceModule =
    otherModules.find((m) => m.id === alignReferenceId) ??
    otherModules[0] ??
    null;

  const spanX =
    activeModule.rotationY === 90 || activeModule.rotationY === -90
      ? activeModule.config.depth
      : activeModule.config.width;
  const spanZ =
    activeModule.rotationY === 90 || activeModule.rotationY === -90
      ? activeModule.config.width
      : activeModule.config.depth;

  const btnAction =
    'flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#1B1F2B] px-2.5 py-2 text-left text-[11px] font-medium text-slate-200 transition-colors hover:border-blue-400/50 hover:bg-blue-500/15 hover:text-blue-200 disabled:opacity-40';

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-3.5 py-2.5">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-100">
            Căn chỉnh & Ghép khối (Align)
          </div>
          <div className="truncate text-[11px] text-slate-400">
            Đang căn:{' '}
            <span className="font-mono font-semibold text-blue-400">
              {activeModule.code}
            </span>{' '}
            · {activeModule.label}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Đóng bảng Align (Esc)"
          className="rounded-md p-1 text-slate-400 hover:bg-white/[0.08] hover:text-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-4 overflow-y-auto p-3.5">
        {/* Direct Coordinates (X, Y, Z) */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Tọa độ khối {activeModule.code} (mm)
            </span>
            <span className="font-mono text-[10px] text-slate-500 tabular-nums">
              {spanX}×{activeModule.config.height}×{spanZ}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <label className="block">
              <span className="mb-1 block text-[10px] font-medium text-slate-400">
                Trái (X)
              </span>
              <NumericInput
                value={activeModule.offsetX}
                min={0}
                max={Math.max(0, room.width - spanX)}
                step={5}
                onChange={(val) =>
                  onMoveActiveModule(
                    val,
                    activeModule.elevationY,
                    activeModule.offsetZ,
                  )
                }
                className="w-full rounded-md border border-white/[0.1] bg-[#1B1F2B] px-2 py-1.5 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] font-medium text-slate-400">
                Cao sàn (Y)
              </span>
              <NumericInput
                value={activeModule.elevationY}
                min={0}
                max={Math.max(0, room.ceilingHeight - activeModule.config.height)}
                step={5}
                onChange={(val) =>
                  onMoveActiveModule(
                    activeModule.offsetX,
                    val,
                    activeModule.offsetZ,
                  )
                }
                className="w-full rounded-md border border-white/[0.1] bg-[#1B1F2B] px-2 py-1.5 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] font-medium text-slate-400">
                Cách tường (Z)
              </span>
              <NumericInput
                value={activeModule.offsetZ}
                min={0}
                max={Math.max(0, room.depth - spanZ)}
                step={5}
                onChange={(val) =>
                  onMoveActiveModule(
                    activeModule.offsetX,
                    activeModule.elevationY,
                    val,
                  )
                }
                className="w-full rounded-md border border-white/[0.1] bg-[#1B1F2B] px-2 py-1.5 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
              />
            </label>
          </div>
        </section>

        {/* Reference Module & Gap */}
        <section className="rounded-lg border border-white/[0.08] bg-[#10131C] p-2.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Khối chuẩn (Gốc căn)
            </span>
            {referenceModule && (
              <span className="font-mono text-[10px] font-semibold text-emerald-400">
                Đang viền xanh: {referenceModule.code}
              </span>
            )}
          </div>
          {otherModules.length === 0 ? (
            <div className="text-[11px] text-slate-500">
              Thêm ít nhất 2 khối tủ để căn chỉnh tương quan.
            </div>
          ) : (
            <div className="space-y-2">
              <select
                value={referenceModule?.id ?? ''}
                onChange={(e) => onChangeAlignReferenceId(e.target.value)}
                className="w-full rounded-md border border-white/[0.1] bg-[#1B1F2B] px-2.5 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                {otherModules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.code} · {m.label} ({m.config.width}×{m.config.height}mm)
                  </option>
                ))}
              </select>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">
                  Khe hở ghép (Gap mm)
                </span>
                <div className="flex items-center gap-1">
                  {[0, 2, 18].map((presetGap) => (
                    <button
                      key={presetGap}
                      type="button"
                      onClick={() => onChangeAlignGapMm(presetGap)}
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                        alignGapMm === presetGap
                          ? 'bg-blue-600 text-white'
                          : 'bg-white/[0.07] text-slate-300 hover:bg-white/[0.14]'
                      }`}
                    >
                      {presetGap}
                    </button>
                  ))}
                  <NumericInput
                    value={alignGapMm}
                    min={0}
                    max={500}
                    step={1}
                    onChange={onChangeAlignGapMm}
                    className="w-14 rounded-md border border-white/[0.1] bg-[#1B1F2B] px-1.5 py-1 text-right font-mono text-xs text-slate-100"
                  />
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Relative Align Actions */}
        {referenceModule && (
          <>
            <section>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Ghép tiếp giáp với {referenceModule.code}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onExecuteAlign('butt_right')}
                  className={btnAction}
                >
                  <ArrowRightToLine className="h-3.5 w-3.5 shrink-0 text-blue-400" />
                  <span>Ghép bên phải</span>
                </button>
                <button
                  type="button"
                  onClick={() => onExecuteAlign('butt_left')}
                  className={btnAction}
                >
                  <ArrowLeftToLine className="h-3.5 w-3.5 shrink-0 text-blue-400" />
                  <span>Ghép bên trái</span>
                </button>
                <button
                  type="button"
                  onClick={() => onExecuteAlign('stack_top')}
                  className={btnAction}
                >
                  <ArrowUpToLine className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>Chồng lên trên</span>
                </button>
                <button
                  type="button"
                  onClick={() => onExecuteAlign('align_center_y')}
                  className={btnAction}
                >
                  <ArrowDownToLine className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>Đồng tâm cao (Y)</span>
                </button>
              </div>
            </section>

            <section>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Bằng mặt & Đồng trục với {referenceModule.code}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onExecuteAlign('align_front')}
                  className={btnAction}
                >
                  <AlignVerticalJustifyEnd className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                  <span>Bằng mặt trước</span>
                </button>
                <button
                  type="button"
                  onClick={() => onExecuteAlign('align_back')}
                  className={btnAction}
                >
                  <AlignVerticalJustifyStart className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                  <span>Bằng mặt sau</span>
                </button>
                <button
                  type="button"
                  onClick={() => onExecuteAlign('align_top')}
                  className={btnAction}
                >
                  <AlignStartHorizontal className="h-3.5 w-3.5 shrink-0 text-violet-400" />
                  <span>Bằng đỉnh (Top)</span>
                </button>
                <button
                  type="button"
                  onClick={() => onExecuteAlign('align_bottom')}
                  className={btnAction}
                >
                  <AlignEndHorizontal className="h-3.5 w-3.5 shrink-0 text-violet-400" />
                  <span>Bằng đáy (Bottom)</span>
                </button>
                <button
                  type="button"
                  onClick={() => onExecuteAlign('align_left')}
                  className={btnAction}
                >
                  <AlignHorizontalJustifyStart className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>Thẳng mép trái</span>
                </button>
                <button
                  type="button"
                  onClick={() => onExecuteAlign('align_right')}
                  className={btnAction}
                >
                  <AlignHorizontalJustifyEnd className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>Thẳng mép phải</span>
                </button>
                <button
                  type="button"
                  onClick={() => onExecuteAlign('align_center_x')}
                  className={`col-span-2 justify-center ${btnAction}`}
                >
                  <AlignCenterHorizontal className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>Đồng tâm theo phương ngang (X)</span>
                </button>
              </div>
            </section>
          </>
        )}

        {/* Snap to Room Surfaces */}
        <section>
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Áp sát bề mặt phòng
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onExecuteAlign('drop_floor')}
              className={btnAction}
            >
              <span>Đặt sát sàn (Y=0)</span>
            </button>
            <button
              type="button"
              onClick={() => onExecuteAlign('flush_rear_wall')}
              className={btnAction}
            >
              <span>Áp sát tường sau</span>
            </button>
            <button
              type="button"
              onClick={() => onExecuteAlign('flush_left_wall')}
              className={btnAction}
            >
              <span>Áp tường trái</span>
            </button>
            <button
              type="button"
              onClick={() => onExecuteAlign('flush_right_wall')}
              className={btnAction}
            >
              <span>Áp tường phải</span>
            </button>
          </div>
        </section>

        {/* Batch Row Tools */}
        <section className="space-y-1.5 border-t border-white/[0.08] pt-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Sắp xếp dãy & Bắt điểm nâng cao
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={modules.length < 2}
              onClick={onAutoPackLine}
              className={btnAction}
            >
              <Magnet className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>Ghép khít dãy</span>
            </button>
            <button
              type="button"
              disabled={modules.length < 3}
              onClick={onDistributeHorizontal}
              className={btnAction}
            >
              <AlignHorizontalDistributeCenter className="h-3.5 w-3.5 shrink-0 text-blue-400" />
              <span>Chia đều ngang</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onLaunchPointSnap}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-500"
          >
            <Crosshair className="h-3.5 w-3.5" />
            <span>Bắt điểm 2 chạm (Point-to-Point)</span>
          </button>

          <label className="mt-2 flex cursor-pointer items-center justify-between rounded-lg border border-white/[0.07] bg-[#10131C] px-2.5 py-2 text-[11px] text-slate-300">
            <span>Bật hút từ tính OSNAP khi kéo 3D</span>
            <input
              type="checkbox"
              checked={snapConfig.enabled}
              onChange={(e) =>
                onChangeSnapConfig({...snapConfig, enabled: e.target.checked})
              }
              className="accent-emerald-500"
            />
          </label>
        </section>
      </div>
    </div>
  );
}
