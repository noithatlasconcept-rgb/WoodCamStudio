import React, {useRef, useState} from 'react';
import {
  ArrowDown,
  ArrowUp,
  Cpu,
  Download,
  Layers,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import {
  DEFAULT_CAM_MACHINE_SETUP,
  POST_PROCESSOR_PRESETS,
} from '../config/presets';
import {
  CamMachineSetup,
  CncLayerConfig,
  CncLayerStrategy,
  CncTool,
  CncToolType,
  PostPresetId,
} from '../types/cabinet';
import {downloadTextFile} from './NestingTab';
import {NumericInput} from './NumericInput';

export type CamConfigTabId = 'post' | 'tools' | 'layers';

interface CamConfigModalProps {
  isOpen: boolean;
  initialTab?: CamConfigTabId;
  onClose: () => void;
  camSetup: CamMachineSetup;
  onChangeCamSetup: (next: CamMachineSetup) => void;
}

const TOOL_TYPE_LABELS: Record<CncToolType, string> = {
  drill: 'Mũi khoan',
  compression: 'Dao cắt 2 chiều',
  endmill: 'Dao phay thẳng',
  groove: 'Dao phay rãnh',
  vbit: 'Dao V-Bit',
};

const STRATEGY_LABELS: Record<CncLayerStrategy, string> = {
  drill: 'Khoan thẳng (G1)',
  peck_drill: 'Khoan nhấp phá phoi (Peck)',
  on_line: 'Phay tâm đường (On-Line)',
  outside: 'Cắt ngoài biên (+R)',
  inside: 'Cắt trong biên (-R)',
};

export const CamConfigModal: React.FC<CamConfigModalProps> = ({
  isOpen,
  initialTab = 'layers',
  onClose,
  camSetup,
  onChangeCamSetup,
}) => {
  const [tab, setTab] = useState<CamConfigTabId>(initialTab);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync initialTab whenever modal opens
  React.useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setImportError(null);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const {post, tools, layers} = camSetup;

  const updatePost = (patch: Partial<CamMachineSetup['post']>) => {
    onChangeCamSetup({
      ...camSetup,
      post: {...post, ...patch},
    });
  };

  const applyPostPreset = (presetId: Exclude<PostPresetId, 'custom'>) => {
    onChangeCamSetup({
      ...camSetup,
      post: {...POST_PROCESSOR_PRESETS[presetId]},
    });
  };

  // Tool library actions
  const updateTool = (id: string, patch: Partial<CncTool>) => {
    onChangeCamSetup({
      ...camSetup,
      tools: tools.map((t) => (t.id === id ? {...t, ...patch} : t)),
    });
  };

  const addTool = () => {
    const maxNum = tools.reduce((m, t) => Math.max(m, t.toolNumber), 0);
    const newTool: CncTool = {
      id: `tool_custom_${Date.now()}`,
      toolNumber: maxNum + 1,
      name: `Dao CNC mới #${maxNum + 1}`,
      type: 'endmill',
      diameter: 6,
      spindleRpm: 18000,
      feedRate: 4500,
      plungeRate: 1500,
      maxStepdown: 6,
      toolNotes: 'Ghi chú kiểm tra độ bén dao & kẹp phôi trước khi chạy',
    };
    onChangeCamSetup({
      ...camSetup,
      tools: [...tools, newTool],
    });
  };

  const deleteTool = (id: string) => {
    if (tools.length <= 1) return;
    const remaining = tools.filter((t) => t.id !== id);
    const fallbackId = remaining[0].id;
    onChangeCamSetup({
      ...camSetup,
      tools: remaining,
      layers: layers.map((l) =>
        l.toolId === id ? {...l, toolId: fallbackId} : l,
      ),
    });
  };

  // Layer actions
  const sortedLayers = [...layers].sort((a, b) => a.order - b.order);

  const updateLayer = (id: CncLayerConfig['id'], patch: Partial<CncLayerConfig>) => {
    onChangeCamSetup({
      ...camSetup,
      layers: layers.map((l) => (l.id === id ? {...l, ...patch} : l)),
    });
  };

  const moveLayerOrder = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= sortedLayers.length) return;
    const reordered = [...sortedLayers];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    const normalized = reordered.map((l, idx) => ({...l, order: idx + 1}));
    onChangeCamSetup({
      ...camSetup,
      layers: normalized,
    });
  };

  // Export / Import JSON CAM Profile (Post + Tools + Layers)
  const handleExportProfile = () => {
    const json = JSON.stringify(camSetup, null, 2);
    downloadTextFile(
      'WoodCAM_CauHinh_Post_Dao_Layer.json',
      json,
      'application/json',
    );
  };

  const handleImportProfile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as CamMachineSetup;
        if (
          !parsed.post ||
          !Array.isArray(parsed.tools) ||
          !Array.isArray(parsed.layers)
        ) {
          setImportError('File JSON không đúng định dạng cấu hình WoodCAM.');
          return;
        }
        onChangeCamSetup(parsed);
        setImportError(null);
      } catch {
        setImportError('Không thể đọc file JSON cấu hình.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="flex h-[88vh] max-h-[840px] w-full max-w-[1120px] flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#141822] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-white/[0.08] bg-[#10141E] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-bold text-slate-100">
              Cấu hình Xuất G-code: Post máy, Bảng Dao cắt & Thứ tự Layer CNC
            </h2>
            <p className="text-[11px] text-slate-400">
              {post.machineName} · {tools.length} dao trong thư viện ·{' '}
              {layers.filter((l) => l.enabled).length}/{layers.length} layer
              đang bật xuất máy
            </p>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              onChange={handleImportProfile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#141822] px-2.5 py-1.5 text-[11px] font-medium text-slate-500 hover:bg-[#141822]/[0.06]"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Nạp cấu hình</span>
            </button>
            <button
              type="button"
              onClick={handleExportProfile}
              className="flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#141822] px-2.5 py-1.5 text-[11px] font-medium text-slate-500 hover:bg-[#141822]/[0.06]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Lưu cấu hình JSON</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeCamSetup(DEFAULT_CAM_MACHINE_SETUP)}
              title="Khôi phục bộ cấu hình mặc định"
              className="flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#141822] px-2.5 py-1.5 text-[11px] font-medium text-slate-400 hover:bg-[#141822]/[0.06]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Mặc định</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="ml-1 flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-[#141822]/[0.1] hover:text-slate-100"
              aria-label="Đóng"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {importError && (
          <div className="border-b border-red-500/30 bg-red-500/12 px-5 py-2 text-xs text-red-300">
            {importError}
          </div>
        )}

        {/* Sub-navigation */}
        <div className="flex shrink-0 items-center gap-6 border-b border-white/[0.08] bg-[#141822] px-5">
          {(
            [
              {
                id: 'post',
                label: '1. Post máy (Header & Footer)',
                icon: <Cpu className="h-3.5 w-3.5" />,
              },
              {
                id: 'tools',
                label: `2. Bảng Dao cắt & Tool Notes (${tools.length})`,
                icon: <Wrench className="h-3.5 w-3.5" />,
              },
              {
                id: 'layers',
                label: `3. Layer cắt & Thứ tự chạy (${layers.filter((l) => l.enabled).length}/${layers.length})`,
                icon: <Layers className="h-3.5 w-3.5" />,
              },
            ] as {id: CamConfigTabId; label: string; icon: React.ReactNode}[]
          ).map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`relative flex items-center gap-1.5 py-3 text-xs font-semibold transition-colors ${
                  active
                    ? 'text-blue-400'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
                {active && (
                  <span className="absolute right-0 bottom-0 left-0 h-0.5 bg-blue-600" />
                )}
              </button>
            );
          })}
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* ============================================================== */}
          {/* TAB 1: POST-PROCESSOR HEADER / TOOL CHANGE / FOOTER            */}
          {/* ============================================================== */}
          {tab === 'post' && (
            <div className="space-y-5">
              {/* Preset Selector */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {(
                  [
                    {
                      id: 'syntec_atc',
                      title: 'Syntec ATC / CNC 4 Đầu',
                      desc: 'Chuẩn G54, G43 H#, T# M6 thay dao tự động',
                    },
                    {
                      id: 'ncstudio',
                      title: 'NcStudio V5 / V8 / Weihong',
                      desc: 'Chuẩn máy CNC quảng cáo & nội thất phổ biến VN',
                    },
                    {
                      id: 'mach3_dsp',
                      title: 'Mach3 / RichAuto DSP A11',
                      desc: 'Xuất đuôi .tap kèm đánh số dòng N10, N20...',
                    },
                  ] as {
                    id: Exclude<PostPresetId, 'custom'>;
                    title: string;
                    desc: string;
                  }[]
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPostPreset(p.id)}
                    className={`rounded-lg border p-3 text-left transition-colors ${
                      post.presetId === p.id
                        ? 'border-blue-600 bg-blue-500/15'
                        : 'border-white/[0.08] bg-[#141822] hover:bg-[#141822]/[0.06]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-100">
                      {p.title}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      {p.desc}
                    </div>
                  </button>
                ))}
              </div>

              {/* Machine Settings Row */}
              <div className="grid grid-cols-1 gap-4 rounded-lg border border-white/[0.08] bg-[#10141E] p-4 md:grid-cols-4">
                <div className="md:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-500">
                    Tên Post máy CNC
                  </label>
                  <input
                    type="text"
                    value={post.machineName}
                    onChange={(e) =>
                      updatePost({
                        presetId: 'custom',
                        machineName: e.target.value,
                      })
                    }
                    className="h-9 w-full rounded-md border border-white/[0.08] bg-[#141822] px-3 text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-500">
                    Đuôi file xuất máy
                  </label>
                  <select
                    value={post.fileExtension}
                    onChange={(e) =>
                      updatePost({
                        presetId: 'custom',
                        fileExtension: e.target
                          .value as CamMachineSetup['post']['fileExtension'],
                      })
                    }
                    className="h-9 w-full rounded-md border border-white/[0.08] bg-[#141822] px-2.5 font-mono text-xs text-slate-100"
                  >
                    <option value=".nc">.nc (Chuẩn Syntec / NcStudio)</option>
                    <option value=".tap">.tap (Mach3 / DSP)</option>
                    <option value=".gcode">.gcode (GRBL / ISO)</option>
                    <option value=".iso">.iso (Công nghiệp)</option>
                  </select>
                </div>
                <div className="flex flex-col justify-center gap-2">
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-500">
                    <input
                      type="checkbox"
                      checked={post.includeToolNotesHeader}
                      onChange={(e) =>
                        updatePost({includeToolNotesHeader: e.target.checked})
                      }
                      className="h-4 w-4 rounded border-white/[0.12] text-blue-400"
                    />
                    <span>Xuất bảng Tool Notes đầu file</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-500">
                    <input
                      type="checkbox"
                      checked={post.includeLineNumbers}
                      onChange={(e) =>
                        updatePost({includeLineNumbers: e.target.checked})
                      }
                      className="h-4 w-4 rounded border-white/[0.12] text-blue-400"
                    />
                    <span>Đánh số dòng (N10, N20...)</span>
                  </label>
                </div>
              </div>

              {/* Token Reference Bar */}
              <div className="rounded-md border border-white/[0.08] bg-[#10141E] px-3.5 py-2 text-[11px] text-slate-400">
                <span className="font-semibold text-slate-200">
                  Biến tự động hỗ trợ:{' '}
                </span>
                <span className="font-mono text-blue-400">
                  {'{MACHINE_NAME} {PROGRAM_NAME} {SHEET_INDEX} {MATERIAL} {THICKNESS} {SAFE_Z} {HOME_Z} {LAYER_ORDER} {LAYER_CODE} {TOOL_NUM} {TOOL_NAME} {TOOL_DIA} {TOOL_NOTE} {RPM} {FEED}'}
                </span>
              </div>

              {/* Header / Tool Change / Footer Code Editors */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-100">
                    Header (Đầu chương trình)
                  </label>
                  <textarea
                    rows={10}
                    value={post.headerTemplate}
                    onChange={(e) =>
                      updatePost({
                        presetId: 'custom',
                        headerTemplate: e.target.value,
                      })
                    }
                    spellCheck={false}
                    className="w-full rounded-lg border border-white/[0.12] bg-[#0F172A] gcode-terminal p-3 font-mono text-xs leading-relaxed text-emerald-300 focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-100">
                    Lệnh gọi Dao & Tool Notes (Mỗi Layer)
                  </label>
                  <textarea
                    rows={10}
                    value={post.toolChangeTemplate}
                    onChange={(e) =>
                      updatePost({
                        presetId: 'custom',
                        toolChangeTemplate: e.target.value,
                      })
                    }
                    spellCheck={false}
                    className="w-full rounded-lg border border-white/[0.12] bg-[#0F172A] gcode-terminal p-3 font-mono text-xs leading-relaxed text-amber-300 focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-100">
                    Footer (Cuối chương trình)
                  </label>
                  <textarea
                    rows={10}
                    value={post.footerTemplate}
                    onChange={(e) =>
                      updatePost({
                        presetId: 'custom',
                        footerTemplate: e.target.value,
                      })
                    }
                    spellCheck={false}
                    className="w-full rounded-lg border border-white/[0.12] bg-[#0F172A] gcode-terminal p-3 font-mono text-xs leading-relaxed text-sky-300 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 2: BẢNG CẤU HÌNH DAO CẮT & TOOL NOTES                      */}
          {/* ============================================================== */}
          {tab === 'tools' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-slate-400">
                  Khai báo đầy đủ thông số từng mũi khoan / dao phay và{' '}
                  <strong className="text-slate-100">Tool Notes</strong>. Ghi
                  chú dao sẽ được chèn trực tiếp vào bảng đầu file và ngay trước
                  mỗi lệnh thay dao trong mã G-code.
                </p>
                <button
                  type="button"
                  onClick={addTool}
                  className="flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap hover:bg-blue-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Thêm dao cắt</span>
                </button>
              </div>

              <div className="space-y-2.5">
                {tools.map((t) => (
                  <div
                    key={t.id}
                    className="rounded-lg border border-white/[0.08] bg-[#141822] p-3 hover:border-white/[0.18]"
                  >
                    <div className="grid grid-cols-12 gap-2.5 items-end">
                      <div className="col-span-2 sm:col-span-1">
                        <label className="mb-1 block text-[10px] font-medium text-slate-400">
                          Mã T#
                        </label>
                        <div className="relative flex items-center">
                          <span className="pointer-events-none absolute left-2 font-mono text-xs font-bold text-blue-400">
                            T
                          </span>
                          <NumericInput
                            value={t.toolNumber}
                            min={1}
                            max={99}
                            step={1}
                            onChange={(v) =>
                              updateTool(t.id, {toolNumber: Math.round(v)})
                            }
                            className="h-8 w-full rounded border border-white/[0.08] bg-[#10141E] pl-5 pr-1 font-mono text-xs font-bold text-slate-100 tabular-nums focus:border-blue-600 focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="col-span-10 sm:col-span-4">
                        <label className="mb-1 block text-[10px] font-medium text-slate-400">
                          Tên dao cắt / Mũi khoan
                        </label>
                        <input
                          type="text"
                          value={t.name}
                          onChange={(e) =>
                            updateTool(t.id, {name: e.target.value})
                          }
                          className="h-8 w-full rounded border border-white/[0.08] bg-[#141822] px-2.5 text-xs font-medium text-slate-100"
                        />
                      </div>

                      <div className="col-span-4 sm:col-span-2">
                        <label className="mb-1 block text-[10px] font-medium text-slate-400">
                          Loại dao
                        </label>
                        <select
                          value={t.type}
                          onChange={(e) =>
                            updateTool(t.id, {
                              type: e.target.value as CncToolType,
                            })
                          }
                          className="h-8 w-full rounded border border-white/[0.08] bg-[#141822] px-2 text-xs text-slate-200"
                        >
                          {(Object.keys(TOOL_TYPE_LABELS) as CncToolType[]).map(
                            (k) => (
                              <option key={k} value={k}>
                                {TOOL_TYPE_LABELS[k]}
                              </option>
                            ),
                          )}
                        </select>
                      </div>

                      <div className="col-span-2 sm:col-span-1">
                        <label className="mb-1 block text-[10px] font-medium text-slate-400">
                          Ø (mm)
                        </label>
                        <NumericInput
                          value={t.diameter}
                          min={1}
                          max={50}
                          step={0.5}
                          decimals={1}
                          onChange={(v) => updateTool(t.id, {diameter: v})}
                          className="h-8 w-full rounded border border-white/[0.08] bg-[#141822] px-1.5 text-right font-mono text-xs tabular-nums focus:border-blue-600 focus:outline-none"
                        />
                      </div>

                      <div className="col-span-3 sm:col-span-1">
                        <label className="mb-1 block text-[10px] font-medium text-slate-400">
                          RPM
                        </label>
                        <NumericInput
                          value={t.spindleRpm}
                          min={3000}
                          max={24000}
                          step={500}
                          onChange={(v) => updateTool(t.id, {spindleRpm: v})}
                          className="h-8 w-full rounded border border-white/[0.08] bg-[#141822] px-1.5 text-right font-mono text-xs tabular-nums focus:border-blue-600 focus:outline-none"
                        />
                      </div>

                      <div className="col-span-3 sm:col-span-1">
                        <label className="mb-1 block text-[10px] font-medium text-slate-400">
                          Feed
                        </label>
                        <NumericInput
                          value={t.feedRate}
                          min={300}
                          max={15000}
                          step={100}
                          onChange={(v) => updateTool(t.id, {feedRate: v})}
                          className="h-8 w-full rounded border border-white/[0.08] bg-[#141822] px-1.5 text-right font-mono text-xs tabular-nums focus:border-blue-600 focus:outline-none"
                        />
                      </div>

                      <div className="col-span-3 sm:col-span-1">
                        <label className="mb-1 block text-[10px] font-medium text-slate-400">
                          Plunge
                        </label>
                        <NumericInput
                          value={t.plungeRate}
                          min={200}
                          max={6000}
                          step={100}
                          onChange={(v) => updateTool(t.id, {plungeRate: v})}
                          className="h-8 w-full rounded border border-white/[0.08] bg-[#141822] px-1.5 text-right font-mono text-xs tabular-nums focus:border-blue-600 focus:outline-none"
                        />
                      </div>

                      <div className="col-span-1 flex justify-end">
                        <button
                          type="button"
                          disabled={tools.length <= 1}
                          onClick={() => deleteTool(t.id)}
                          title="Xóa dao"
                          className="flex h-8 w-8 items-center justify-center rounded border border-white/[0.08] text-slate-400 hover:border-red-500/40 hover:bg-red-500/15 hover:text-red-400 disabled:opacity-30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Tool Notes Row */}
                    <div className="mt-2 flex items-center gap-2">
                      <span className="shrink-0 text-[11px] font-semibold text-slate-400">
                        Tool Notes:
                      </span>
                      <input
                        type="text"
                        value={t.toolNotes}
                        onChange={(e) =>
                          updateTool(t.id, {toolNotes: e.target.value})
                        }
                        placeholder="Nhập ghi chú dao cắt (vật liệu phù hợp, giới hạn tốc độ, tuổi thọ dao...)"
                        className="h-7 flex-1 rounded border border-white/[0.08] bg-[#10141E] px-2.5 text-[11px] text-slate-500 focus:border-blue-500 focus:bg-[#0F131C] focus:outline-none"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 3: QUY ĐỊNH LAYER CẮT & THỨ TỰ CHẠY LAYER                  */}
          {/* ============================================================== */}
          {tab === 'layers' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-slate-400">
                  Mỗi nguyên công CNC được quy định thành 1{' '}
                  <strong className="text-slate-100">Layer cắt cụ thể</strong>.
                  Dùng nút <strong className="text-slate-100">↑ / ↓</strong> để
                  chỉnh thứ tự chạy máy (mặc định khoan → phay rãnh → cắt phá
                  Onion Skin → cắt đứt chu vi), gán dao tương ứng và tắt/bật
                  từng layer khi xuất G-code & DXF.
                </p>
              </div>

              <div className="overflow-x-auto rounded-lg border border-white/[0.08]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-[#10141E] text-[11px] text-slate-400">
                    <tr className="border-b border-white/[0.08]">
                      <th className="px-2.5 py-2 text-center font-medium">
                        Thứ tự chạy
                      </th>
                      <th className="px-2 py-2 text-center font-medium">Bật</th>
                      <th className="px-2.5 py-2 font-medium">
                        Mã Layer (DXF / CNC)
                      </th>
                      <th className="px-2.5 py-2 font-medium">
                        Dao cắt áp dụng
                      </th>
                      <th className="px-2.5 py-2 font-medium">
                        Chiến lược chạy dao
                      </th>
                      <th className="px-2 py-2 text-right font-medium">
                        Lớp Z / Peck
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {sortedLayers.map((layer, idx) => {
                      const isDrill = layer.id.startsWith('drill_');
                      return (
                        <tr
                          key={layer.id}
                          className={
                            layer.enabled
                              ? 'bg-[#141822] hover:bg-[#141822]/[0.04]'
                              : 'bg-[#10141E] opacity-55'
                          }
                        >
                          {/* Execution Order + Up/Down */}
                          <td className="px-2.5 py-2">
                            <div className="flex items-center justify-center gap-1">
                              <span className="flex h-6 w-6 items-center justify-center rounded bg-blue-600 font-mono text-[11px] font-bold text-white tabular-nums">
                                {idx + 1}
                              </span>
                              <div className="flex flex-col">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => moveLayerOrder(idx, -1)}
                                  className="rounded p-0.5 text-slate-400 hover:bg-[#141822]/[0.1] hover:text-slate-100 disabled:opacity-25"
                                  title="Chạy trước"
                                >
                                  <ArrowUp className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === sortedLayers.length - 1}
                                  onClick={() => moveLayerOrder(idx, 1)}
                                  className="rounded p-0.5 text-slate-400 hover:bg-[#141822]/[0.1] hover:text-slate-100 disabled:opacity-25"
                                  title="Chạy sau"
                                >
                                  <ArrowDown className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          </td>

                          {/* Enabled toggle */}
                          <td className="px-2 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={layer.enabled}
                              onChange={(e) =>
                                updateLayer(layer.id, {
                                  enabled: e.target.checked,
                                })
                              }
                              className="h-4 w-4 rounded border-white/[0.12] text-blue-400"
                            />
                          </td>

                          {/* Layer Code & Name */}
                          <td className="px-2.5 py-2">
                            <div className="flex items-center gap-2">
                              <span
                                className="h-3 w-3 shrink-0 rounded-xs"
                                style={{backgroundColor: layer.colorHex}}
                              />
                              <input
                                type="text"
                                value={layer.layerCode}
                                onChange={(e) =>
                                  updateLayer(layer.id, {
                                    layerCode: e.target.value
                                      .toUpperCase()
                                      .replace(/\s+/g, '_'),
                                  })
                                }
                                className="h-7 w-40 rounded border border-white/[0.08] bg-[#141822] px-2 font-mono text-[11px] font-bold text-slate-100"
                              />
                            </div>
                            <div className="mt-0.5 text-[11px] font-medium text-slate-500">
                              {layer.label}
                            </div>
                          </td>

                          {/* Assigned Tool */}
                          <td className="px-2.5 py-2">
                            <select
                              value={layer.toolId}
                              onChange={(e) =>
                                updateLayer(layer.id, {toolId: e.target.value})
                              }
                              className="h-8 w-52 rounded border border-white/[0.08] bg-[#141822] px-2 text-[11px] text-slate-100"
                            >
                              {tools.map((t) => (
                                <option key={t.id} value={t.id}>
                                  T{t.toolNumber} · Ø{t.diameter}mm · {t.name}
                                </option>
                              ))}
                            </select>
                          </td>

                          {/* Strategy */}
                          <td className="px-2.5 py-2">
                            <select
                              value={layer.strategy}
                              onChange={(e) =>
                                updateLayer(layer.id, {
                                  strategy: e.target.value as CncLayerStrategy,
                                })
                              }
                              className="h-8 w-44 rounded border border-white/[0.08] bg-[#141822] px-2 text-[11px] text-slate-100"
                            >
                              {isDrill ? (
                                <>
                                  <option value="drill">
                                    {STRATEGY_LABELS.drill}
                                  </option>
                                  <option value="peck_drill">
                                    {STRATEGY_LABELS.peck_drill}
                                  </option>
                                </>
                              ) : (
                                <>
                                  <option value="outside">
                                    {STRATEGY_LABELS.outside}
                                  </option>
                                  <option value="on_line">
                                    {STRATEGY_LABELS.on_line}
                                  </option>
                                  <option value="inside">
                                    {STRATEGY_LABELS.inside}
                                  </option>
                                </>
                              )}
                            </select>
                          </td>

                          {/* Z-Passes or Peck depth */}
                          <td className="px-2 py-2 text-right">
                            {isDrill ? (
                              <div className="flex items-center justify-end gap-1">
                                <span className="text-[10px] text-slate-400">
                                  Peck
                                </span>
                                <NumericInput
                                  value={layer.peckDepthMm ?? 6}
                                  disabled={layer.strategy !== 'peck_drill'}
                                  min={2}
                                  max={20}
                                  step={0.5}
                                  decimals={1}
                                  onChange={(v) =>
                                    updateLayer(layer.id, {peckDepthMm: v})
                                  }
                                  className="h-7 w-14 rounded border border-white/[0.08] bg-[#141822] px-1.5 text-right font-mono text-[11px] tabular-nums disabled:opacity-40 focus:border-blue-600 focus:outline-none"
                                />
                                <span className="text-[10px] text-slate-400">
                                  mm
                                </span>
                              </div>
                            ) : (
                              <div className="flex items-center justify-end gap-1">
                                <NumericInput
                                  value={layer.zPasses}
                                  min={1}
                                  max={6}
                                  step={1}
                                  onChange={(v) =>
                                    updateLayer(layer.id, {
                                      zPasses: Math.round(v),
                                    })
                                  }
                                  className="h-7 w-12 rounded border border-white/[0.08] bg-[#141822] px-1.5 text-right font-mono text-[11px] tabular-nums focus:border-blue-600 focus:outline-none"
                                />
                                <span className="text-[10px] text-slate-400">
                                  lớp Z
                                </span>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between border-t border-white/[0.08] bg-[#10141E] px-5 py-3">
          <span className="text-[11px] text-slate-400">
            Cấu hình Post máy, Dao cắt (Tool Notes) và Thứ tự Layer được áp dụng
            ngay vào khung xem trước mã G-code & file xuất {post.fileExtension}.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
          >
            Áp dụng & Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
