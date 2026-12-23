import React, {useEffect, useRef, useState} from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Layers,
  Loader2,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  BLUM_HARDWARE_PRESETS,
  BlumHardwarePreset,
} from '../config/blumCatalog';
import {
  requestAiCabinetDesign,
  ResolvedAiDesignResult,
} from '../engine/aiDesignBuilder';
import {
  ProjectHardwareItem,
  ProjectMaterial,
  RoomConfig,
} from '../types/cabinet';

export type AiApplyMode = 'replace' | 'append';

interface AiDesignModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentRoom: RoomConfig;
  existingModuleCount: number;
  projectMaterials: ProjectMaterial[];
  projectHardware: ProjectHardwareItem[];
  onApplyDesign: (
    result: ResolvedAiDesignResult,
    applyMode: AiApplyMode,
    activateBlumHardware: boolean,
  ) => void;
}

const EXAMPLE_PROMPTS: {label: string; prompt: string}[] = [
  {
    label: 'Bếp chữ L kịch trần 2 tầng',
    prompt:
      'Thiết kế hệ tủ bếp chữ L dài 3.8m × 2.2m kịch trần 2 tầng cao 2650mm, tủ lạnh và tủ cột lò nướng bên trái, thùng MDF vân sồi, cánh Acrylic trắng vát 45°, chậu rửa nhựa WPB chống nước, tủ trên có khoang giá bát cánh lật chuẩn tay nâng Blum AVENTOS.',
  },
  {
    label: 'Tủ áo 3 khoang cánh kính',
    prompt:
      'Thiết kế tủ quần áo 3 khoang kịch trần rộng 2400mm cao 2600mm sâu 600mm, thùng MFC óc chó trầm, khoang giữa cánh kính khung nhôm kèm 3 ngăn kéo âm bên dưới, hai khoang bên treo áo dài và đợt gấp, tầng trên để vali.',
  },
  {
    label: 'Kệ TV treo + Tủ trang trí',
    prompt:
      'Thiết kế tổ hợp phòng khách gồm kệ TV treo tường rộng 2200mm cao 420mm sâu 400mm có 3 ngăn kéo nhấn mở không tay nắm TIP-ON, đặt cạnh tủ trang trí đứng cao 2200mm rộng 700mm cánh kính khung nhôm, phối màu óc chó và ghi xám mờ.',
  },
  {
    label: 'Tủ giày kịch trần + Khoang áo',
    prompt:
      'Thiết kế hệ tủ giày kịch trần rộng 1500mm cao 2600mm sâu 380mm gồm 1 khoang tủ giày đợt nghiêng rộng 900mm cánh nan chớp thoáng khí và 1 khoang tủ áo khoác rộng 600mm có thanh treo, gỗ plywood bạch dương kết hợp cánh trắng.',
  },
  {
    label: 'Bếp chữ I chung cư tối giản',
    prompt:
      'Thiết kế tủ bếp chữ I dài 3.2m kịch trần cao 2550mm cho căn hộ chung cư, tủ lạnh bên phải, không cần tủ lò nướng, phong cách Gola không tay nắm, thùng MDF vân sồi, cánh ghi xám mờ, phụ kiện ray hộp Blum LEGRABOX và bản lề giảm chấn.',
  },
];

export const AiDesignModal: React.FC<AiDesignModalProps> = ({
  isOpen,
  onClose,
  currentRoom,
  existingModuleCount,
  projectMaterials,
  projectHardware,
  onApplyDesign,
}) => {
  const [prompt, setPrompt] = useState('');
  const [hardwareTier, setHardwareTier] =
    useState<BlumHardwarePreset['id']>('blum_balanced');
  const [applyMode, setApplyMode] = useState<AiApplyMode>(
    existingModuleCount > 0 ? 'replace' : 'replace',
  );
  const [activateBlumHardware, setActivateBlumHardware] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<ResolvedAiDesignResult | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isLoading) {
      setElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isLoading]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  if (!isOpen) return null;

  const handleGenerate = async () => {
    const cleanPrompt = prompt.trim();
    if (cleanPrompt.length < 4 || isLoading) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setErrorMsg(null);

    try {
      const res = await requestAiCabinetDesign({
        prompt: cleanPrompt,
        hardwareTier,
        currentRoom,
        projectMaterials,
        projectHardware,
        signal: controller.signal,
      });
      setResult(res);
    } catch (err) {
      if ((err as {name?: string})?.name === 'AbortError') {
        return;
      }
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Không thể kết nối tới dịch vụ AI thiết kế.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleCancelRequest = () => {
    abortRef.current?.abort();
    setIsLoading(false);
  };

  const handleApply = () => {
    if (!result) return;
    onApplyDesign(result, applyMode, activateBlumHardware);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isLoading) onClose();
      }}
    >
      <div
        className="flex h-[88vh] max-h-[820px] w-full max-w-[1120px] flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-card)] text-[var(--text-primary)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-5 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-blue-500/35 bg-blue-600/15 text-blue-500">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                Thiết kế Nội thất bằng AI (Gemini Parametric CAD)
              </h2>
              <p className="truncate text-xs text-[var(--text-secondary)]">
                Nhập yêu cầu kích thước, công năng, vật liệu — AI tự sinh mô hình 3D chuẩn CNC &amp; đề xuất hệ phụ kiện Blum
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại thiết kế AI"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Body: 2-column architectural studio layout */}
        <div className="grid flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
          {/* LEFT: Prompt & Parameters (5 cols) */}
          <div className="flex flex-col gap-4 overflow-y-auto border-b border-[var(--border)] p-5 lg:col-span-5 lg:border-r lg:border-b-0">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="ai-design-prompt"
                  className="text-xs font-semibold text-[var(--text-primary)]"
                >
                  Mô tả sản phẩm cần thiết kế
                </label>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  Ctrl + Enter để tạo
                </span>
              </div>
              <textarea
                id="ai-design-prompt"
                rows={5}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    void handleGenerate();
                  }
                }}
                placeholder="VD: Thiết kế tủ quần áo 3 khoang kịch trần rộng 2400 cao 2600 sâu 600, thùng MDF vân sồi, cánh kính nhôm khoang giữa + 3 ngăn kéo âm, phụ kiện Blum..."
                className="dali-input min-h-[124px] w-full resize-none px-3 py-2.5 text-xs leading-relaxed"
              />
            </div>

            {/* Quick Prompt Presets */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Gợi ý nhanh theo công trình
              </div>
              <div className="flex flex-wrap gap-1.5">
                {EXAMPLE_PROMPTS.map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    onClick={() => setPrompt(ex.prompt)}
                    className="rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-left text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:border-blue-500/50 hover:text-[var(--text-primary)]"
                  >
                    {ex.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Blum Hardware Reference Tier */}
            <div className="space-y-2 border-t border-[var(--border)] pt-3.5">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <ShieldCheck className="h-3.5 w-3.5 text-blue-500" />
                <span>Tiêu chuẩn phụ kiện Blum ưu tiên</span>
              </label>
              <div className="space-y-1.5">
                {BLUM_HARDWARE_PRESETS.map((tier) => {
                  const active = hardwareTier === tier.id;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      onClick={() => setHardwareTier(tier.id)}
                      className={`w-full rounded-lg border px-3 py-2 text-left transition-colors ${
                        active
                          ? 'border-blue-500 bg-blue-500/10'
                          : 'border-[var(--border)] bg-[var(--surface-elevated)] hover:border-blue-500/35'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        {tier.label}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                        {tier.shortDesc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Apply Mode */}
            <div className="space-y-2 border-t border-[var(--border)] pt-3.5">
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                Chế độ đưa vào không gian 3D
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setApplyMode('replace')}
                  className={`rounded-md border px-2.5 py-2 text-xs font-medium transition-colors ${
                    applyMode === 'replace'
                      ? 'border-blue-500 bg-blue-500/10 text-[var(--text-primary)]'
                      : 'border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  Thay thế không gian hiện tại
                </button>
                <button
                  type="button"
                  onClick={() => setApplyMode('append')}
                  disabled={existingModuleCount === 0}
                  className={`rounded-md border px-2.5 py-2 text-xs font-medium transition-colors disabled:opacity-45 ${
                    applyMode === 'append'
                      ? 'border-blue-500 bg-blue-500/10 text-[var(--text-primary)]'
                      : 'border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  Thêm nối tiếp ({existingModuleCount} khối sẵn)
                </button>
              </div>
            </div>

            {/* Generate Action */}
            <div className="mt-auto flex items-center gap-2 pt-2">
              <button
                type="button"
                disabled={prompt.trim().length < 4 || isLoading}
                onClick={() => void handleGenerate()}
                className="dali-btn-primary flex h-10 flex-1 items-center justify-center gap-2 rounded-lg px-4 text-xs font-semibold disabled:opacity-50"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Đang phân tích &amp; dựng cấu trúc ({elapsedSec}s)...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Tạo phương án thiết kế bằng Gemini</span>
                  </>
                )}
              </button>
              {isLoading && (
                <button
                  type="button"
                  onClick={handleCancelRequest}
                  className="dali-btn-ghost h-10 rounded-lg px-3 text-xs font-medium"
                >
                  Dừng
                </button>
              )}
            </div>
          </div>

          {/* RIGHT: Engineering Preview & Blum Spec (7 cols) */}
          <div className="flex flex-col overflow-y-auto bg-[var(--bg)] p-5 lg:col-span-7">
            {errorMsg && (
              <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-red-500/35 bg-red-500/10 p-3.5 text-xs text-red-500">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <div className="font-semibold">Không thể tạo thiết kế AI</div>
                  <div className="mt-0.5 text-[11px] opacity-90">{errorMsg}</div>
                </div>
              </div>
            )}

            {!result && !isLoading && (
              <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface-card)] p-8 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-blue-500/25 bg-blue-500/10 text-blue-500">
                  <Layers className="h-6 w-6" />
                </div>
                <h3 className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
                  Bản vẽ tham số 3D &amp; Bảng phụ kiện Blum sẽ hiển thị tại đây
                </h3>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
                  Nhập mô tả kích thước (VD: rộng 2.4m, cao kịch trần 2.6m), phong cách cánh (vát 45°, Gola, cánh kính, Shaker) và vật liệu ở cột trái. Gemini sẽ tính toán chia khoang, tạo đầy đủ tấm cắt CNC và đối chiếu mã phụ kiện chuẩn Blum Việt Nam.
                </p>
              </div>
            )}

            {isLoading && !result && (
              <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-card)] p-8 text-center">
                <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
                <div className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
                  Gemini đang tính toán phương án tủ tham số...
                </div>
                <p className="mt-1 font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                  Chia khoang CNC · Khớp vật liệu dự án · Chọn mã Blum · {elapsedSec}s
                </p>
              </div>
            )}

            {result && (
              <div className="space-y-4">
                {/* Summary Header */}
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-card)] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-blue-500">
                        {result.plan.designType === 'kitchen_system'
                          ? 'Hệ bếp đồng bộ tham số'
                          : 'Tổ hợp module nội thất tham số'}
                      </div>
                      <h3 className="mt-0.5 text-base font-semibold text-[var(--text-primary)]">
                        {result.plan.titleVi}
                      </h3>
                    </div>
                    <span className="rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-2 py-1 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                      Phòng {result.room.width}×{result.room.depth}×{result.room.ceilingHeight} mm
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {result.plan.summaryVi}
                  </p>

                  {/* KPI Strip */}
                  <div className="mt-3.5 grid grid-cols-4 gap-2 border-t border-[var(--border)] pt-3">
                    <div>
                      <div className="text-[10px] text-[var(--text-muted)]">Số khối tủ</div>
                      <div className="font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
                        {result.modules.length} khối
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--text-muted)]">Tấm cắt CNC</div>
                      <div className="font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
                        {result.panelCount} tấm
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--text-muted)]">Diện tích ván</div>
                      <div className="font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
                        {result.totalAreaM2} m²
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--text-muted)]">Ước tính phôi</div>
                      <div className="font-mono text-sm font-bold text-blue-500 tabular-nums">
                        ~{result.estSheets} tấm
                      </div>
                    </div>
                  </div>
                </div>

                {/* Generated Modules Breakdown */}
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-card)] p-4">
                  <div className="mb-2.5 flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-[var(--text-primary)]">
                      Danh sách khối tủ tự sinh ({result.modules.length})
                    </h4>
                    <span className="font-mono text-[10px] text-[var(--text-muted)]">
                      Rộng × Cao × Sâu (mm)
                    </span>
                  </div>
                  <div className="max-h-[210px] divide-y divide-[var(--border)] overflow-y-auto pr-1">
                    {result.modules.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[11px] font-bold text-blue-500">
                            {m.code}
                          </span>
                          <span className="truncate font-medium text-[var(--text-primary)]">
                            {m.label}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-3 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                          <span>
                            {m.config.width}×{m.config.height}×{m.config.depth}
                          </span>
                          {m.elevationY > 0 && (
                            <span className="text-[10px] text-[var(--text-muted)]">
                              Y+{m.elevationY}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Recommended Blum Vietnam Hardware */}
                <div className="rounded-xl border border-blue-500/25 bg-[var(--surface-card)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                      <Wrench className="h-3.5 w-3.5 text-blue-500" />
                      <span>
                        Hệ phụ kiện chuẩn Blum đề xuất ({result.recommendedBlumItems.length} mã)
                      </span>
                    </div>
                    <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                      <input
                        type="checkbox"
                        checked={activateBlumHardware}
                        onChange={(e) => setActivateBlumHardware(e.target.checked)}
                        className="h-3.5 w-3.5 rounded accent-blue-600"
                      />
                      <span>Tự kích hoạt trong danh mục phụ kiện dự án</span>
                    </label>
                  </div>
                  {result.plan.blumRationaleVi && (
                    <p className="mt-1.5 text-[11px] text-[var(--text-secondary)]">
                      {result.plan.blumRationaleVi}
                    </p>
                  )}
                  <div className="mt-2.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {result.recommendedBlumItems.map((h) => (
                      <div
                        key={h.code}
                        className="rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-semibold text-blue-500">
                            {h.code}
                          </span>
                          <span className="font-mono text-[10px] text-[var(--text-muted)]">
                            {h.brand}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] font-medium text-[var(--text-primary)]">
                          {h.name}
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[10px] text-[var(--text-muted)]">
                          {h.spec}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--surface-elevated)] px-5 py-3">
          <span className="text-[11px] text-[var(--text-secondary)]">
            Sau khi áp dụng, bạn có thể chỉnh sửa sâu từng khoang, từng tấm, liên kết CNC và Nesting như bình thường.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="dali-btn-ghost rounded-lg px-3.5 py-2 text-xs font-medium"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={!result}
              onClick={handleApply}
              className="dali-btn-primary flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap disabled:opacity-45"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Áp dụng vào không gian 3D</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};
