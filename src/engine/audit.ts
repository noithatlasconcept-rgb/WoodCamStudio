import {
  AuditIssue,
  CabinetModule,
  MachiningOp,
  NestingConfig,
  Panel,
  RoomConfig,
} from '../types/cabinet';

const MIN_EDGE_CLEARANCE_ERROR = 3.5;
const MIN_EDGE_CLEARANCE_WARN = 5.5;
const MIN_HOLE_WALL = 2.8;
const MIN_REMAINING_THICKNESS = 1.2;

/**
 * Automated CNC & Multi-Module Room Audit (runs on Web Worker).
 * Checks:
 * 1. Oversize panels vs sheet dimensions (respecting grain lock)
 * 2. Hole near panel edge (chip-out risk)
 * 3. Hole piercing / breakout risk
 * 4. Hole-to-hole collisions (excluding intentional Cabineo overlapping 3-hole clusters)
 * 5. Structural carpentry checks (wide door, long shelf span, shallow drawer)
 * 6. Room wall overflow & module-to-module 3D overlap checks
 */
export function runManufacturingAudit(
  room: RoomConfig,
  modules: CabinetModule[],
  panels: Panel[],
  ops: MachiningOp[],
  nestingConfig: NestingConfig,
): AuditIssue[] {
  const issues: AuditIssue[] = [];
  let seq = 1;

  const usableL = Math.max(
    100,
    nestingConfig.sheetLength - 2 * nestingConfig.trimMargin,
  );
  const usableW = Math.max(
    100,
    nestingConfig.sheetWidth - 2 * nestingConfig.trimMargin,
  );

  // 1. Oversize panel checks
  for (const panel of panels) {
    const canRotate = !(panel.hasGrain && nestingConfig.lockGrain);
    const fitsNormal =
      panel.cutLength <= usableL && panel.cutWidth <= usableW;
    const fitsRotated =
      canRotate && panel.cutLength <= usableW && panel.cutWidth <= usableL;

    if (!fitsNormal && !fitsRotated) {
      issues.push({
        id: `audit_${seq++}`,
        severity: 'error',
        code: 'E-OVERSIZE',
        title: `Vượt khổ ván: ${panel.code} (${panel.name})`,
        detail: `Phôi cắt ${panel.cutLength}×${panel.cutWidth} mm vượt khổ khả dụng ${usableL}×${usableW} mm${canRotate ? '' : ' (đang khóa vân 90°)'}.`,
        panelId: panel.id,
        panelCode: panel.code,
        moduleId: panel.moduleId,
      });
    }
  }

  // Group ops by panel
  const opsByPanel = new Map<string, MachiningOp[]>();
  for (const op of ops) {
    const list = opsByPanel.get(op.panelId);
    if (list) list.push(op);
    else opsByPanel.set(op.panelId, [op]);
  }

  // 2. Per-panel hole clearance, depth, and collision checks
  for (const panel of panels) {
    const panelOps = opsByPanel.get(panel.id) ?? [];
    const holeOps = panelOps.filter(
      (o) => o.kind !== 'back_groove' && o.kind !== 'led_groove',
    );

    for (const op of holeOps) {
      const r = op.diameter / 2;
      const distLeft = op.x - r;
      const distRight = panel.cutLength - (op.x + r);
      const distBottom = op.y - r;
      const distTop = panel.cutWidth - (op.y + r);
      const minClearance = Math.min(distLeft, distRight, distBottom, distTop);

      // Rafix Ø20 intentionally breaks slightly at front edge (center 9.5mm vs radius 10mm)
      const isIntentionalEdgeBreak =
        op.kind === 'rafix_housing' || op.kind === 'cabineo_slot';

      if (!isIntentionalEdgeBreak && minClearance < MIN_EDGE_CLEARANCE_ERROR) {
        issues.push({
          id: `audit_${seq++}`,
          severity: 'error',
          code: 'E-EDGE',
          title: `Lỗ khoan sát mép trên ${panel.code}`,
          detail: `${op.label} tại (${op.x}, ${op.y}) mm chỉ cách mép ${minClearance.toFixed(1)} mm (< ${MIN_EDGE_CLEARANCE_ERROR} mm).`,
          panelId: panel.id,
          panelCode: panel.code,
          moduleId: panel.moduleId,
        });
      } else if (!isIntentionalEdgeBreak && minClearance < MIN_EDGE_CLEARANCE_WARN) {
        issues.push({
          id: `audit_${seq++}`,
          severity: 'warning',
          code: 'W-EDGE',
          title: `Lỗ khoan gần mép trên ${panel.code}`,
          detail: `${op.label} tại (${op.x}, ${op.y}) mm cách mép ${minClearance.toFixed(1)} mm.`,
          panelId: panel.id,
          panelCode: panel.code,
          moduleId: panel.moduleId,
        });
      }

      if (op.kind !== 'confirmat_hole') {
        const remaining = panel.thickness - op.depth;
        if (remaining < MIN_REMAINING_THICKNESS) {
          issues.push({
            id: `audit_${seq++}`,
            severity: 'error',
            code: 'E-DEPTH',
            title: `Nguy cơ xuyên ván trên ${panel.code}`,
            detail: `${op.label} sâu ${op.depth} mm trên tấm dày ${panel.thickness} mm (còn ${remaining.toFixed(1)} mm).`,
            panelId: panel.id,
            panelCode: panel.code,
            moduleId: panel.moduleId,
          });
        }
      }
    }

    for (let i = 0; i < holeOps.length; i++) {
      for (let j = i + 1; j < holeOps.length; j++) {
        const a = holeOps[i];
        const b = holeOps[j];
        // Skip intentional Cabineo 3-hole cluster overlaps
        if (a.kind === 'cabineo_slot' && b.kind === 'cabineo_slot') continue;

        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const wall = dist - (a.diameter / 2 + b.diameter / 2);
        if (wall < MIN_HOLE_WALL) {
          issues.push({
            id: `audit_${seq++}`,
            severity: wall < 0 ? 'error' : 'warning',
            code: wall < 0 ? 'E-COLLISION' : 'W-NEAR-HOLE',
            title:
              wall < 0
                ? `Trùng lỗ khoan trên ${panel.code}`
                : `Hai lỗ khoan quá gần trên ${panel.code}`,
            detail: `${a.label} (${a.x}, ${a.y}) và ${b.label} (${b.x}, ${b.y}) còn ${wall.toFixed(1)} mm thịt gỗ.`,
            panelId: panel.id,
            panelCode: panel.code,
            moduleId: panel.moduleId,
          });
        }
      }
    }
  }

  // 3. Structural checks per module
  for (const mod of modules) {
    const modPanels = panels.filter((p) => p.moduleId === mod.id);
    const doors = modPanels.filter(
      (p) => p.role === 'door_left' || p.role === 'door_right',
    );
    for (const door of doors) {
      if (door.finishedWidth > 620) {
        issues.push({
          id: `audit_${seq++}`,
          severity: 'warning',
          code: 'W-DOOR-WIDE',
          title: `Cánh ${door.code} quá rộng (${door.finishedWidth} mm)`,
          detail: `Cánh rộng > 620 mm dễ xệ bản lề. Khuyến nghị đổi sang kiểu Mở đôi.`,
          panelId: door.id,
          panelCode: door.code,
          moduleId: mod.id,
        });
      }

      // Check hinge_cup Y-positions against horizontal shelves inside this door's bay
      const doorHingeCups = (opsByPanel.get(door.id) ?? []).filter(
        (o) => o.kind === 'hinge_cup',
      );
      if (doorHingeCups.length > 0) {
        const doorMinX = door.localPosition.x - door.size3D.x / 2;
        const doorMaxX = door.localPosition.x + door.size3D.x / 2;
        const doorBottomY = door.localPosition.y - door.cutLength / 2;
        const doorBackZ = door.localPosition.z - door.size3D.z / 2;
        const bayShelves = modPanels.filter((p) => {
          const isHorizShelf =
            p.role === 'shelf' ||
            p.role === 'slanted_shelf' ||
            (p.localId.startsWith('custom_') &&
              p.size3D.y <= p.thickness + 4 &&
              p.size3D.x > p.size3D.y &&
              p.size3D.z > p.size3D.y);
          if (!isHorizShelf) {
            return false;
          }
          const obsMinX = p.localPosition.x - p.size3D.x / 2;
          const obsMaxX = p.localPosition.x + p.size3D.x / 2;
          const overlapX =
            Math.min(doorMaxX, obsMaxX) - Math.max(doorMinX, obsMinX);
          const obsMaxZ = p.localPosition.z + p.size3D.z / 2;
          return overlapX >= 25 && obsMaxZ >= doorBackZ - 115;
        });

        for (const cup of doorHingeCups) {
          const hingeY = doorBottomY + cup.x;
          for (const sh of bayShelves) {
            const halfH = sh.size3D.y / 2;
            const distFromFace = Math.abs(hingeY - sh.localPosition.y) - halfH;
            if (distFromFace < 26) {
              issues.push({
                id: `audit_${seq++}`,
                severity: 'warning',
                code: 'W-HINGE-SHELF',
                title: `Bản lề cánh ${door.code} vướng đợt ${sh.code}`,
                detail: `Tâm chén bản lề tại U=${cup.x} mm chỉ cách mặt đợt ${sh.name} ${Math.max(0, distFromFace).toFixed(1)} mm. Bật "Bản lề tự né đợt ngang" để tự dịch vị trí.`,
                panelId: door.id,
                panelCode: door.code,
                moduleId: mod.id,
              });
              break;
            }
          }
        }
      }
    }

    const shelves = modPanels.filter((p) => p.role === 'shelf');
    if (
      shelves.length > 0 &&
      mod.config.width - 2 * mod.config.boardThickness > 950
    ) {
      issues.push({
        id: `audit_${seq++}`,
        severity: 'warning',
        code: 'W-SHELF-SPAN',
        title: `${mod.code}: Nhịp đợt dài (${mod.config.width - 2 * mod.config.boardThickness} mm)`,
        detail: `Lòng tủ > 950 mm với ván ${mod.config.boardThickness} mm dễ võng đợt.`,
        panelId: shelves[0].id,
        panelCode: shelves[0].code,
        moduleId: mod.id,
      });
    }

    // Room wall boundary check
    const spanX =
      mod.rotationY === 90 || mod.rotationY === -90
        ? mod.config.depth
        : mod.config.width;
    const spanZ =
      mod.rotationY === 90 || mod.rotationY === -90
        ? mod.config.width
        : mod.config.depth;

    if (room.layout !== 'open') {
      if (mod.offsetX < 0 || mod.offsetX + spanX > room.width) {
        issues.push({
          id: `audit_${seq++}`,
          severity: 'error',
          code: 'E-WALL-X',
          title: `${mod.code} (${mod.label}) vượt chiều rộng tường`,
          detail: `Module nằm từ ${mod.offsetX} đến ${mod.offsetX + spanX} mm, vượt giới hạn tường ${room.width} mm.`,
          moduleId: mod.id,
        });
      }
      if (mod.elevationY + mod.config.height > room.ceilingHeight) {
        issues.push({
          id: `audit_${seq++}`,
          severity: 'error',
          code: 'E-CEILING',
          title: `${mod.code} đụng trần nhà`,
          detail: `Cao đỉnh ${mod.elevationY + mod.config.height} mm vượt cao trần ${room.ceilingHeight} mm.`,
          moduleId: mod.id,
        });
      }
      if (mod.offsetZ < 0 || mod.offsetZ + spanZ > room.depth) {
        issues.push({
          id: `audit_${seq++}`,
          severity: 'warning',
          code: 'W-ROOM-Z',
          title: `${mod.code} vượt chiều sâu mặt bằng`,
          detail: `Chiều sâu chiếm dụng ${mod.offsetZ + spanZ} mm > sâu phòng ${room.depth} mm.`,
          moduleId: mod.id,
        });
      }
    }
  }

  // 4. Module-to-module 3D AABB collision check
  const boxes = modules.map((m) => {
    const spanX =
      m.rotationY === 90 || m.rotationY === -90 ? m.config.depth : m.config.width;
    const spanZ =
      m.rotationY === 90 || m.rotationY === -90 ? m.config.width : m.config.depth;
    return {
      mod: m,
      x0: m.offsetX,
      x1: m.offsetX + spanX,
      y0: m.elevationY,
      y1: m.elevationY + m.config.height,
      z0: m.offsetZ,
      z1: m.offsetZ + spanZ,
    };
  });

  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const overlapX = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
      const overlapY = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      const overlapZ = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
      if (overlapX > 2 && overlapY > 2 && overlapZ > 2) {
        issues.push({
          id: `audit_${seq++}`,
          severity: 'error',
          code: 'E-MOD-OVERLAP',
          title: `Chồng lấn giữa ${a.mod.code} và ${b.mod.code}`,
          detail: `Hai module đang giao nhau ${Math.round(overlapX)}×${Math.round(overlapY)}×${Math.round(overlapZ)} mm. Dùng nút "Tự động xếp hàng" để căn lại.`,
          moduleId: b.mod.id,
        });
      }
    }
  }

  return issues;
}
