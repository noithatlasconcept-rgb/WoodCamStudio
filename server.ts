import 'dotenv/config';
import express, {type Request, type Response} from 'express';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {GoogleGenAI} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const GEMINI_MODEL = 'gemini-helium';

const AI_DESIGN_JSON_SCHEMA = {
  type: 'object',
  properties: {
    designType: {
      type: 'string',
      enum: ['kitchen_system', 'custom_modules'],
      description:
        'Use "kitchen_system" for full kitchen runs (I, L, U shape with base/upper cabinets, fridge bay, oven tower). Use "custom_modules" for wardrobes, walk-in closets, TV consoles, shoe cabinets, pantry cabinets, study/office storage, or mixed multi-cabinet assemblies.',
    },
    titleVi: {
      type: 'string',
      description: 'Short Vietnamese title of the generated furniture design.',
    },
    summaryVi: {
      type: 'string',
      description:
        'Concise Vietnamese engineering summary explaining layout, dimensions, materials, and Blum hardware selection (2-3 sentences).',
    },
    recommendedBlumCodes: {
      type: 'array',
      items: {type: 'string'},
      description:
        'List of recommended official Blum Vietnam hardware codes from the catalog provided in the prompt (e.g. "71B3550", "71B7550", "173L6100", "22K2500", "22K2700", "20K1101", "LEGRABOX-M", "MERIVOBOX-M", "378M-ANTARO", "760H-MOVENTO", "560H-TANDEM", "956.1004", "T60L7540").',
    },
    blumRationaleVi: {
      type: 'string',
      description:
        '1-2 sentence Vietnamese rationale for why these Blum hardware items match the cabinet design.',
    },
    kitchenParams: {
      type: 'object',
      description:
        'Required when designType is "kitchen_system". Parametric kitchen dimensions in mm.',
      properties: {
        layout: {type: 'string', enum: ['i', 'l_right', 'l_left', 'u']},
        mainLength: {type: 'number'},
        rightWingLength: {type: 'number'},
        leftWingLength: {type: 'number'},
        totalHeight: {type: 'number'},
        baseHeight: {type: 'number'},
        baseDepth: {type: 'number'},
        countertopThickness: {type: 'number'},
        backsplashHeight: {type: 'number'},
        upperTier1Height: {type: 'number'},
        upperDepth: {type: 'number'},
        upperTier2Enabled: {type: 'boolean'},
        upperTier2Depth: {type: 'number'},
        towerSide: {type: 'string', enum: ['left', 'right']},
        endShelfEnabled: {type: 'boolean'},
        endShelfWidth: {type: 'number'},
        fridgeEnabled: {type: 'boolean'},
        fridgeWidth: {type: 'number'},
        fridgeHeight: {type: 'number'},
        ovenTowerEnabled: {type: 'boolean'},
        ovenTowerWidth: {type: 'number'},
        includeUpperOnWings: {type: 'boolean'},
        useFlipUpDishRack: {type: 'boolean'},
        hasCountertop: {type: 'boolean'},
        stylePreset: {
          type: 'string',
          enum: ['bevel_45', 'gola', 'shaker', 'push_open'],
        },
        carcassMaterialId: {type: 'string'},
        frontMaterialId: {type: 'string'},
        sinkMaterialId: {type: 'string'},
        boardThickness: {type: 'number'},
        plinthHeight: {type: 'number'},
      },
    },
    room: {
      type: 'object',
      description:
        'Room enclosure dimensions in mm (used when designType is "custom_modules").',
      properties: {
        layout: {type: 'string', enum: ['i_wall', 'l_wall', 'u_wall', 'open']},
        width: {type: 'number'},
        depth: {type: 'number'},
        ceilingHeight: {type: 'number'},
      },
    },
    modules: {
      type: 'array',
      description:
        'Required when designType is "custom_modules". Array of 1 to 10 parametric cabinet modules.',
      items: {
        type: 'object',
        properties: {
          preset: {
            type: 'string',
            enum: [
              'base_kitchen',
              'drawer_chest',
              'sink_base',
              'corner_base',
              'wall_kitchen',
              'wall_flip_up',
              'appliance_tower',
              'pantry_tall',
              'wardrobe',
              'closet_3bay',
              'shoe_cabinet',
              'tv_console',
            ],
          },
          label: {type: 'string'},
          width: {type: 'number'},
          height: {type: 'number'},
          depth: {type: 'number'},
          elevationY: {type: 'number'},
          offsetX: {type: 'number'},
          offsetZ: {type: 'number'},
          rotationY: {type: 'number', enum: [0, 90, -90, 180]},
          boardThickness: {type: 'number'},
          plinthHeight: {type: 'number'},
          baseStyle: {type: 'string', enum: ['plinth', 'legs', 'none']},
          carcassMaterialId: {type: 'string'},
          frontMaterialId: {type: 'string'},
          doorSwing: {
            type: 'string',
            enum: ['left', 'right', 'double', 'flip_up', 'sliding_2', 'sliding_3', 'none'],
          },
          doorStyle: {
            type: 'string',
            enum: ['flat', 'shaker', 'glass_alu', 'fluted', 'louver', 'bevel_45'],
          },
          doorOverlay: {
            type: 'string',
            enum: ['full_overlay', 'half_overlay', 'inset'],
          },
          handleStyle: {
            type: 'string',
            enum: ['bar', 'gola', 'j_pull', 'push_open'],
          },
          slideType: {type: 'string', enum: ['undermount', 'side_mount']},
          hasCountertop: {type: 'boolean'},
          columns: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: {type: 'string'},
                widthRatio: {type: 'number'},
                topLoftHeight: {type: 'number'},
                shelfCount: {type: 'number'},
                slantedShelves: {type: 'boolean'},
                hasHangingRod: {type: 'boolean'},
                drawerCount: {type: 'number'},
                drawersPosition: {type: 'string', enum: ['bottom', 'top']},
                doorMode: {
                  type: 'string',
                  enum: ['left', 'right', 'double', 'flip_up', 'sliding_2', 'sliding_3', 'none'],
                },
                doorStyle: {
                  type: 'string',
                  enum: ['flat', 'shaker', 'glass_alu', 'fluted', 'louver', 'bevel_45'],
                },
                applianceNicheHeight: {type: 'number'},
              },
              required: ['label', 'widthRatio', 'shelfCount', 'drawerCount', 'doorMode'],
            },
          },
        },
        required: ['preset', 'label', 'width', 'height', 'depth'],
      },
    },
  },
  required: ['designType', 'titleVi', 'summaryVi', 'recommendedBlumCodes', 'blumRationaleVi'],
};

const SYSTEM_INSTRUCTION = `You are a senior Vietnamese architectural cabinetry & CNC woodworking CAD/CAM engineer for WoodCAM Studio.
Convert the user's natural language request (Vietnamese or English) into a precise, buildable 3D parametric cabinet blueprint using ONLY real woodworking dimensions (millimeters) and the official Blum Vietnam hardware standard (https://www.blum.com/vn/vi/).

CRITICAL ENGINEERING RULES:
1. Choose designType carefully:
   - Use "kitchen_system" for ANY kitchen layout (tủ bếp chữ I, chữ L, chữ U, tủ bếp kịch trần, có tủ lạnh/lò nướng/bồn rửa). Fill kitchenParams completely and realistically.
   - Use "custom_modules" for wardrobes (tủ quần áo), walk-in closets, TV consoles (kệ TV), shoe cabinets (tủ giày), pantry/display cabinets, bookshelves, study/office cabinets, or custom multi-module room combinations.
2. Dimensions in millimeters (mm):
   - Always convert meters to mm (e.g. 3.6m -> 3600, 2.4m -> 2400).
   - Standard depths: kitchen base 580mm, kitchen upper 350mm, wardrobe 580-600mm, shoe cabinet 350-380mm, TV console 400-450mm.
   - Standard heights: kitchen base 810mm (+20mm countertop), ceiling-flush ("kịch trần") 2550-2750mm, standard wardrobe 2200-2600mm, TV console 420-520mm (or wall-mounted elevationY: 250-350mm with baseStyle: "none", plinthHeight: 0).
   - For "custom_modules": place floor cabinets side-by-side cleanly along X starting at offsetX: 150 with zero overlap (next offsetX = prev offsetX + prev width), offsetZ: 0, rotationY: 0. Wall-mounted cabinets go above with appropriate elevationY (e.g. 1450mm or 1500mm) and plinthHeight: 0, baseStyle: "none".
   - If a wardrobe or closet has width >= 1800mm, either split into 2-3 adjacent modules (e.g. 900 + 900 + 600) OR use 3-4 well-proportioned columns so each bay is 450-900mm wide.
   - For wardrobe columns: include topLoftHeight (400-500mm) when "kịch trần" or tall >= 2400mm; set hasHangingRod: true on hanging bays; set drawerCount: 2-4 on drawer bays; set slantedShelves: true on shoe cabinets.
3. Materials:
   - ONLY pick carcassMaterialId, frontMaterialId, sinkMaterialId from the exact material IDs supplied in the user context. If user mentions "trắng" / "Acrylic", pick "acrylic_white"; "vân sồi" / "sồi", pick "mdf_oak"; "óc chó" / "nâu trầm", pick "mfc_walnut"; "ghi xám" / "xám mờ", pick "matte_slate"; "plywood" / "bạch dương", pick "plywood_birch"; "chậu rửa" / "chống nước" / "nhựa", pick "wpb_white".
4. Blum Vietnam Hardware Standard (https://www.blum.com/vn/vi/):
   - Always recommend specific matching Blum codes from the provided catalog:
     * Standard swing doors: "71B3550" (full overlay 110°) or "71B3650"/"71B3750" + "173L6100" (CLIP plate).
     * Internal drawers behind swing doors / pantry tall / SPACE TOWER: include "71B7550" (CLIP top BLUMOTION 155° Zero-Protrusion).
     * Flip-up upper doors: "22K2500" (AVENTOS HF top bi-fold) or "22K2700" (AVENTOS HK top) or "20K1101" (AVENTOS HK-XS for over-fridge/compact).
     * Drawers: "LEGRABOX-M" or "MERIVOBOX-M" or "378M-ANTARO" for premium metal box systems, OR "760H-MOVENTO" (40kg) / "560H-TANDEM" (30kg) for wooden drawer boxes.
     * Handleless push-to-open: "956.1004" (TIP-ON) and/or "T60L7540" (TIP-ON BLUMOTION).
5. Return ONLY valid JSON adhering strictly to the provided JSON Schema.`;

interface AiDesignRequestBody {
  prompt?: string;
  hardwareTier?: 'blum_flagship' | 'blum_balanced' | 'blum_handleless';
  currentRoom?: {
    width?: number;
    depth?: number;
    ceilingHeight?: number;
    layout?: string;
  };
  availableMaterials?: Array<{
    id: string;
    code: string;
    name: string;
    thickness: number;
    coreType: string;
  }>;
  availableBlumHardware?: Array<{
    code: string;
    category: string;
    name: string;
    spec: string;
  }>;
}

function getHttpStatusFromError(err: unknown): number {
  if (typeof err === 'object' && err !== null) {
    const anyErr = err as {status?: number; statusCode?: number; code?: number};
    const status = anyErr.status ?? anyErr.statusCode ?? anyErr.code;
    if (typeof status === 'number' && status >= 400 && status < 600) {
      return status;
    }
  }
  return 500;
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string') return err;
  return 'Lỗi không xác định khi gọi Gemini API.';
}

async function createAiDesignInteraction(
  ai: GoogleGenAI,
  userContent: string,
): Promise<string> {
  const maxAttempts = 2;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        system_instruction: SYSTEM_INSTRUCTION,
        input: userContent,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: AI_DESIGN_JSON_SCHEMA,
        } as unknown as Record<string, unknown>,
        store: false,
      });

      const outputText =
        (interaction as unknown as {output_text?: string}).output_text ??
        (() => {
          const outputs = (
            interaction as unknown as {
              outputs?: Array<{type?: string; text?: string}>;
            }
          ).outputs;
          if (!Array.isArray(outputs)) return '';
          return outputs
            .filter((o) => o && typeof o.text === 'string')
            .map((o) => o.text)
            .join('');
        })();

      if (!outputText || !outputText.trim()) {
        throw new Error('Gemini không trả về dữ liệu thiết kế JSON hợp lệ.');
      }
      return outputText.trim();
    } catch (err) {
      lastError = err;
      const status = getHttpStatusFromError(err);
      const isRetryable = status >= 500 || status === 429;
      if (attempt < maxAttempts && isRetryable) {
        await new Promise((r) => setTimeout(r, 900 * attempt));
        continue;
      }
      throw err;
    }
  }

  throw lastError ?? new Error('Không thể kết nối tới Gemini API.');
}

async function startServer() {
  const app = express();
  app.use(express.json({limit: '2mb'}));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      model: GEMINI_MODEL,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  app.post('/api/ai-design', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as AiDesignRequestBody;
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';

    if (!prompt || prompt.length < 4) {
      res.status(400).json({
        error: 'Vui lòng nhập mô tả sản phẩm cần thiết kế (tối thiểu 4 ký tự).',
      });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error:
          'Chưa cấu hình GEMINI_API_KEY trên máy chủ. Vui lòng kiểm tra biến môi trường GEMINI_API_KEY trong AI Studio Secrets.',
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {'User-Agent': 'aistudio-build'},
      },
    });

    const materialsList = Array.isArray(body.availableMaterials)
      ? body.availableMaterials
          .map(
            (m) =>
              `- id="${m.id}" (${m.code}): ${m.name} · ${m.coreType} ${m.thickness}mm`,
          )
          .join('\n')
      : '- id="mdf_oak", "mfc_walnut", "acrylic_white", "matte_slate", "plywood_birch", "wpb_white", "back_mdf_9"';

    const blumList = Array.isArray(body.availableBlumHardware)
      ? body.availableBlumHardware
          .map((h) => `- code="${h.code}" [${h.category}]: ${h.name} (${h.spec})`)
          .join('\n')
      : '- 71B3550, 71B3650, 71B3750, 71B7550, 173L6100, 22K2500, 22K2700, 20K1101, LEGRABOX-M, MERIVOBOX-M, 378M-ANTARO, 760H-MOVENTO, 560H-TANDEM, 956.1004, T60L7540';

    const roomCtx = body.currentRoom
      ? `Current room reference: layout=${body.currentRoom.layout ?? 'l_wall'}, width=${body.currentRoom.width ?? 3600}mm, depth=${body.currentRoom.depth ?? 2400}mm, ceilingHeight=${body.currentRoom.ceilingHeight ?? 2650}mm.`
      : 'Current room reference: width=3600mm, depth=2400mm, ceilingHeight=2650mm.';

    const tierLabel =
      body.hardwareTier === 'blum_flagship'
        ? 'Blum Cao cấp (ưu tiên LEGRABOX + AVENTOS HF/HK top + CLIP top BLUMOTION 110°/155°)'
        : body.hardwareTier === 'blum_handleless'
          ? 'Blum Không tay nắm (ưu tiên TIP-ON / TIP-ON BLUMOTION + MOVENTO 760H + CLIP top BLUMOTION)'
          : 'Blum Tiêu chuẩn xưởng (ưu tiên TANDEM 560H + CLIP top BLUMOTION + AVENTOS HK top / HK-XS)';

    const composedInput = [
      `USER DESIGN PROMPT:\n${prompt}`,
      `\nHARDWARE STANDARD PREFERENCE:\n${tierLabel}`,
      `\n${roomCtx}`,
      `\nAVAILABLE PROJECT MATERIALS (use exact IDs):\n${materialsList}`,
      `\nOFFICIAL BLUM VIETNAM CATALOG (use exact codes):\n${blumList}`,
    ].join('\n');

    try {
      const rawJsonText = await createAiDesignInteraction(ai, composedInput);
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawJsonText);
      } catch {
        // Strip markdown code fence if model wrapped JSON
        const stripped = rawJsonText
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();
        parsed = JSON.parse(stripped);
      }

      res.json({
        ok: true,
        model: GEMINI_MODEL,
        plan: parsed,
      });
    } catch (err) {
      const status = getHttpStatusFromError(err);
      const message = getErrorMessage(err);
      console.error('[ai-design] Gemini request failed:', status, message);
      res.status(status).json({
        error:
          status === 429
            ? 'Gemini API đang vượt giới hạn tần suất (429). Vui lòng thử lại sau ít giây.'
            : status === 403 || status === 401
              ? 'Khóa GEMINI_API_KEY không hợp lệ hoặc chưa được cấp quyền.'
              : `Không thể tạo thiết kế AI: ${message}`,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[WoodCAM Studio] Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[WoodCAM Studio] Failed to start server:', err);
  process.exit(1);
});
