import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Canvas, useFrame, useThree} from '@react-three/fiber';
import {
  Edges,
  Grid,
  Html,
  Line,
  OrbitControls,
  TransformControls,
} from '@react-three/drei';
import * as THREE from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {OrbitControls as OrbitControlsImpl} from 'three-stdlib';
import {computeModuleWorldOrigin} from '../engine/parametric';
import {
  CabinetModule,
  CameraViewId,
  JoineryVisibility,
  MachiningOp,
  ModuleAccessory3D,
  Panel,
  PanelRole,
  PartVisibility,
  RoomConfig,
  SectionCutState,
  SelectionMode,
} from '../types/cabinet';
import {getProceduralBoardTexture} from './woodTextures';

const MM = 0.001;

function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

const IS_SOFTWARE_GL = detectSoftwareWebGL();

// Scratch objects outside frame loop (zero GC)
const _up = new THREE.Vector3(0, 1, 0);
const _normal = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _mat = new THREE.Matrix4();
const _color = new THREE.Color();
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();

function isPanelVisible(role: PanelRole, vis: PartVisibility): boolean {
  if (
    role === 'door_left' ||
    role === 'door_right' ||
    role === 'door_flip_up' ||
    role === 'drawer_front' ||
    role === 'corner_filler'
  ) {
    return vis.doors;
  }
  if (role === 'back') {
    return vis.back;
  }
  if (
    role === 'shelf' ||
    role === 'slanted_shelf' ||
    role === 'drawer_side' ||
    role === 'drawer_back' ||
    role === 'drawer_inner_front' ||
    role === 'drawer_bottom'
  ) {
    return vis.internals;
  }
  return vis.carcass;
}

function StudioEnvironment() {
  const {gl, scene} = useThree();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    return () => {
      scene.environment = null;
      envRT.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);

  return null;
}

interface CameraRigProps {
  room: RoomConfig;
  modules: CabinetModule[];
  cameraView: CameraViewId;
  presetTick: number;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
}

function CameraRig({
  room,
  modules,
  cameraView,
  presetTick,
  controlsRef,
}: CameraRigProps) {
  const {camera} = useThree();
  const activeTransition = useRef(false);

  const bounds = useMemo(() => {
    if (modules.length === 0) {
      return {cx: 0, cy: 0.9, cz: 0, dist: 3.2};
    }
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = 0.8;
    let minZ = Number.POSITIVE_INFINITY;
    let maxZ = Number.NEGATIVE_INFINITY;

    for (const m of modules) {
      const o = computeModuleWorldOrigin(m, room);
      const spanX =
        m.rotationY === 90 || m.rotationY === -90
          ? m.config.depth
          : m.config.width;
      const spanZ =
        m.rotationY === 90 || m.rotationY === -90
          ? m.config.width
          : m.config.depth;
      minX = Math.min(minX, (o.x - spanX / 2) * MM);
      maxX = Math.max(maxX, (o.x + spanX / 2) * MM);
      maxY = Math.max(maxY, (m.elevationY + m.config.height) * MM);
      minZ = Math.min(minZ, (o.z - spanZ / 2) * MM);
      maxZ = Math.max(maxZ, (o.z + spanZ / 2) * MM);
    }
    const span = Math.max(maxX - minX, maxY, maxZ - minZ, 1.0);
    return {
      cx: (minX + maxX) / 2,
      cy: maxY / 2,
      cz: (minZ + maxZ) / 2,
      dist: Math.max(2.1, span * 1.65),
    };
  }, [modules, room]);

  useEffect(() => {
    activeTransition.current = true;
  }, [cameraView, presetTick]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls || !activeTransition.current) return;

    _camGoalTarget.set(bounds.cx, bounds.cy, bounds.cz);

    switch (cameraView) {
      case 'front':
        _camGoalPos.set(bounds.cx, bounds.cy + 0.04, bounds.cz + bounds.dist * 1.18);
        break;
      case 'back':
        _camGoalPos.set(bounds.cx, bounds.cy + 0.08, bounds.cz - bounds.dist * 1.2);
        break;
      case 'right':
        _camGoalPos.set(bounds.cx + bounds.dist * 1.2, bounds.cy + 0.08, bounds.cz + 0.05);
        break;
      case 'left':
        _camGoalPos.set(bounds.cx - bounds.dist * 1.2, bounds.cy + 0.08, bounds.cz + 0.05);
        break;
      case 'top':
        _camGoalPos.set(bounds.cx, bounds.cy + bounds.dist * 1.48, bounds.cz + 0.12);
        break;
      default: // iso
        _camGoalPos.set(
          bounds.cx + bounds.dist * 0.68,
          bounds.cy + bounds.dist * 0.38,
          bounds.cz + bounds.dist * 0.92,
        );
        break;
    }

    const dt = Math.min(delta, 0.05);
    camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoalPos.x, 7.5, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoalPos.y, 7.5, dt);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoalPos.z, 7.5, dt);

    controls.target.x = THREE.MathUtils.damp(controls.target.x, _camGoalTarget.x, 7.5, dt);
    controls.target.y = THREE.MathUtils.damp(controls.target.y, _camGoalTarget.y, 7.5, dt);
    controls.target.z = THREE.MathUtils.damp(controls.target.z, _camGoalTarget.z, 7.5, dt);
    controls.update();

    if (
      camera.position.distanceTo(_camGoalPos) < 0.01 &&
      controls.target.distanceTo(_camGoalTarget) < 0.01
    ) {
      activeTransition.current = false;
    }
  });

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    const stop = () => {
      activeTransition.current = false;
    };
    controls.addEventListener('start', stop);
    return () => {
      controls.removeEventListener('start', stop);
    };
  }, [controlsRef]);

  return null;
}

/**
 * Architectural Room Floorplan & Surrounding Walls (I-wall / L-wall / U-wall)
 */
function RoomEnvelope({
  room,
  showWalls,
  clipPlanes,
}: {
  room: RoomConfig;
  showWalls: boolean;
  clipPlanes: THREE.Plane[];
}) {
  const rw = room.width * MM;
  const rd = room.depth * MM;
  const wallT = room.wallThickness * MM;
  const wallH =
    room.wallDisplay === 'low'
      ? Math.min(1.25, room.ceilingHeight * MM)
      : room.ceilingHeight * MM;

  const renderWalls =
    showWalls && room.layout !== 'open' && room.wallDisplay !== 'hidden';
  const hasLeftWall = room.layout === 'l_wall' || room.layout === 'u_wall';
  const hasRightWall = room.layout === 'u_wall';

  return (
    <group>
      {/* Room Floor Slab */}
      <mesh position={[0, -0.012, 0]} receiveShadow={!IS_SOFTWARE_GL}>
        <boxGeometry args={[rw, 0.02, rd]} />
        <meshStandardMaterial
          color="#E5E7EB"
          roughness={0.88}
          metalness={0}
          clippingPlanes={clipPlanes}
        />
        <Edges color="#94A3B8" opacity={0.45} transparent />
      </mesh>

      {renderWalls && (
        <>
          {/* Rear Wall */}
          <mesh
            position={[0, wallH / 2, -rd / 2 - wallT / 2]}
            receiveShadow={!IS_SOFTWARE_GL}
          >
            <boxGeometry
              args={[
                rw + (hasLeftWall ? wallT : 0) + (hasRightWall ? wallT : 0),
                wallH,
                wallT,
              ]}
            />
            <meshStandardMaterial
              color="#F1F5F9"
              roughness={0.92}
              clippingPlanes={clipPlanes}
              side={THREE.DoubleSide}
            />
            <Edges color="#CBD5E1" opacity={0.75} transparent />
          </mesh>

          {/* Left Wall */}
          {hasLeftWall && (
            <mesh
              position={[-rw / 2 - wallT / 2, wallH / 2, 0]}
              receiveShadow={!IS_SOFTWARE_GL}
            >
              <boxGeometry args={[wallT, wallH, rd]} />
              <meshStandardMaterial
                color="#EEF2F6"
                roughness={0.92}
                clippingPlanes={clipPlanes}
                side={THREE.DoubleSide}
              />
              <Edges color="#CBD5E1" opacity={0.75} transparent />
            </mesh>
          )}

          {/* Right Wall */}
          {hasRightWall && (
            <mesh
              position={[rw / 2 + wallT / 2, wallH / 2, 0]}
              receiveShadow={!IS_SOFTWARE_GL}
            >
              <boxGeometry args={[wallT, wallH, rd]} />
              <meshStandardMaterial
                color="#EEF2F6"
                roughness={0.92}
                clippingPlanes={clipPlanes}
                side={THREE.DoubleSide}
              />
              <Edges color="#CBD5E1" opacity={0.75} transparent />
            </mesh>
          )}
        </>
      )}
    </group>
  );
}

/**
 * Translucent cyan architectural Section Cut plane visual indicator
 */
function SectionPlaneVisual({
  sectionCut,
  room,
}: {
  sectionCut: SectionCutState;
  room: RoomConfig;
}) {
  if (!sectionCut.enabled) return null;

  const posM = sectionCut.positionMm * MM;
  const spanX = Math.max(room.width * MM + 0.6, 3.2);
  const spanY = Math.max(room.ceilingHeight * MM + 0.3, 2.8);
  const spanZ = Math.max(room.depth * MM + 0.6, 2.4);

  let position: [number, number, number] = [0, spanY / 2, posM];
  let rotation: [number, number, number] = [0, 0, 0];
  let args: [number, number] = [spanX, spanY];

  if (sectionCut.axis === 'x') {
    position = [posM, spanY / 2, 0];
    rotation = [0, Math.PI / 2, 0];
    args = [spanZ, spanY];
  } else if (sectionCut.axis === 'y') {
    position = [0, posM, 0];
    rotation = [-Math.PI / 2, 0, 0];
    args = [spanX, spanZ];
  } else {
    position = [0, spanY / 2, posM];
    rotation = [0, 0, 0];
    args = [spanX, spanY];
  }

  return (
    <mesh position={position} rotation={rotation} renderOrder={20}>
      <planeGeometry args={args} />
      <meshBasicMaterial
        color="#0284C7"
        transparent
        opacity={0.08}
        side={THREE.DoubleSide}
        depthWrite={false}
      />
      <Edges color="#0284C7" opacity={0.85} transparent />
    </mesh>
  );
}

function getExplodeOffset(panel: Panel, amount: number): [number, number, number] {
  if (amount <= 0.001) return [0, 0, 0];
  const s = amount * 0.22;
  switch (panel.role) {
    case 'side_left':
      return [-s, 0, 0];
    case 'side_right':
      return [s, 0, 0];
    case 'top':
    case 'stretcher':
      return [0, s * 0.8, 0];
    case 'bottom':
      return [0, -s * 0.45, 0];
    case 'plinth':
      return [0, -s * 0.8, 0];
    case 'back':
      return [0, 0, -s * 1.1];
    case 'door_left':
      return [-s * 0.35, 0, s * 1.3];
    case 'door_right':
      return [s * 0.35, 0, s * 1.3];
    case 'door_flip_up':
      return [0, s * 0.45, s * 1.3];
    case 'corner_filler':
      return [0, 0, s * 1.2];
    case 'drawer_front':
      return [0, 0, s * 1.5];
    case 'drawer_side':
    case 'drawer_back':
    case 'drawer_inner_front':
    case 'drawer_bottom':
      return [0, 0, s * 0.85];
    case 'divider':
      return [0, s * 0.15, 0];
    default:
      return [0, 0, s * 0.3];
  }
}

function getEdgeBandColor(thickness: number): string {
  if (thickness >= 1.8) return '#EA580C';
  if (thickness >= 0.8) return '#16A34A';
  return '#0D9488';
}

function PanelEdgeBandOverlay({
  panel,
  offset,
  clipPlanes,
}: {
  panel: Panel;
  offset: [number, number, number];
  clipPlanes: THREE.Plane[];
}) {
  const eb = panel.edgeBanding;
  if (eb.top <= 0 && eb.bottom <= 0 && eb.left <= 0 && eb.right <= 0) {
    return null;
  }

  const {uAxis, vAxis} = panel.axisMap;
  const halfU = (panel.finishedLength / 2) * MM;
  const halfV = (panel.finishedWidth / 2) * MM;
  const sx = panel.size3D.x * MM;
  const sy = panel.size3D.y * MM;
  const sz = panel.size3D.z * MM;
  const stripThick = 0.0045;

  const makeEdgeStrip = (
    axisSign: 1 | -1,
    alongAxis: 'u' | 'v',
    thicknessMm: number,
    key: string,
  ) => {
    const dir = alongAxis === 'u' ? uAxis : vAxis;
    const dist = alongAxis === 'u' ? halfU : halfV;

    const px = offset[0] + dir.x * axisSign * (dist + stripThick * 0.35);
    const py = offset[1] + dir.y * axisSign * (dist + stripThick * 0.35);
    const pz = offset[2] + dir.z * axisSign * (dist + stripThick * 0.35);

    const bx = Math.abs(dir.x) > 0.5 ? stripThick : sx + 0.0025;
    const by = Math.abs(dir.y) > 0.5 ? stripThick : sy + 0.0025;
    const bz = Math.abs(dir.z) > 0.5 ? stripThick : sz + 0.0025;

    return (
      <mesh key={key} position={[px, py, pz]}>
        <boxGeometry args={[bx, by, bz]} />
        <meshStandardMaterial
          color={getEdgeBandColor(thicknessMm)}
          roughness={0.35}
          metalness={0.05}
          clippingPlanes={clipPlanes}
        />
      </mesh>
    );
  };

  return (
    <group>
      {eb.top > 0 && makeEdgeStrip(1, 'u', eb.top, 'top')}
      {eb.bottom > 0 && makeEdgeStrip(-1, 'u', eb.bottom, 'bottom')}
      {eb.right > 0 && makeEdgeStrip(1, 'v', eb.right, 'right')}
      {eb.left > 0 && makeEdgeStrip(-1, 'v', eb.left, 'left')}
    </group>
  );
}

interface ModulePanelMeshProps {
  panel: Panel;
  material: THREE.MeshStandardMaterial;
  selectedMaterial: THREE.MeshStandardMaterial;
  isSelected: boolean;
  isErrorPanel: boolean;
  openDoors: boolean;
  explodeAmount: number;
  xrayMode: boolean;
  showEdgeBanding3D: boolean;
  clipPlanes: THREE.Plane[];
  onClickPanel: (panelId: string, moduleId: string) => void;
  onDoubleClickPanel: (panelId: string, moduleId: string) => void;
  hingeCupOpsForDoor?: MachiningOp[];
  showHingeCups: boolean;
}

/**
 * Builds an extruded 3D BufferGeometry for a panel that has a custom 2D geometric contour
 * defined in panel (U, V) mm space, transformed accurately into module local XYZ space.
 */
function buildCustomContourGeometry(panel: Panel): THREE.ExtrudeGeometry | null {
  const pts = panel.customContour;
  if (!pts || pts.length < 3) return null;

  const shape = new THREE.Shape();
  const halfU = panel.cutLength / 2;
  const halfV = panel.cutWidth / 2;

  pts.forEach((pt, idx) => {
    const ux = (pt.x - halfU) * MM;
    const vy = (pt.y - halfV) * MM;
    if (idx === 0) shape.moveTo(ux, vy);
    else shape.lineTo(ux, vy);
  });
  shape.closePath();

  const thickM = Math.max(0.004, panel.thickness * MM);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: thickM,
    bevelEnabled: false,
    curveSegments: 12,
  });
  // Center along Z before rotating into panel's (uAxis, vAxis, u×v) basis
  geom.translate(0, 0, -thickM / 2);

  // Normalize UVs smoothly so wood grain texture stays natural
  const uv = geom.attributes.uv;
  if (uv) {
    const scaleU = Math.max(0.1, panel.cutLength * MM);
    const scaleV = Math.max(0.1, panel.cutWidth * MM);
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) / scaleU + 0.5, uv.getY(i) / scaleV + 0.5);
    }
    uv.needsUpdate = true;
  }

  const uVec = new THREE.Vector3(
    panel.axisMap.uAxis.x,
    panel.axisMap.uAxis.y,
    panel.axisMap.uAxis.z,
  ).normalize();
  const vVec = new THREE.Vector3(
    panel.axisMap.vAxis.x,
    panel.axisMap.vAxis.y,
    panel.axisMap.vAxis.z,
  ).normalize();
  const wVec = new THREE.Vector3().crossVectors(uVec, vVec).normalize();

  const basis = new THREE.Matrix4().makeBasis(uVec, vVec, wVec);
  geom.applyMatrix4(basis);
  geom.computeVertexNormals();
  return geom;
}

function ModulePanelMesh({
  panel,
  material,
  selectedMaterial,
  isSelected,
  isErrorPanel,
  openDoors,
  explodeAmount,
  xrayMode,
  showEdgeBanding3D,
  clipPlanes,
  onClickPanel,
  onDoubleClickPanel,
  hingeCupOpsForDoor,
  showHingeCups,
}: ModulePanelMeshProps) {
  const groupRef = useRef<THREE.Group>(null);
  const progressRef = useRef(0);
  const explodeRef = useRef(0);

  const customGeom = useMemo(
    () => buildCustomContourGeometry(panel),
    [panel.customContour, panel.cutLength, panel.cutWidth, panel.thickness, panel.axisMap],
  );

  useEffect(() => {
    return () => {
      customGeom?.dispose();
    };
  }, [customGeom]);

  const isDoor =
    panel.animation?.kind === 'door_left' ||
    panel.animation?.kind === 'door_right' ||
    panel.animation?.kind === 'door_flip_up';
  const isFlipUp = panel.animation?.kind === 'door_flip_up';
  const isDrawer = panel.animation?.kind === 'drawer';

  const pivotX = (panel.animation?.pivot?.x ?? panel.localPosition.x) * MM;
  const pivotY = (panel.animation?.pivot?.y ?? panel.localPosition.y) * MM;
  const pivotZ = (panel.animation?.pivot?.z ?? panel.localPosition.z) * MM;

  const relX = panel.localPosition.x * MM - pivotX;
  const relY = panel.localPosition.y * MM - pivotY;
  const relZ = panel.localPosition.z * MM - pivotZ;

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    progressRef.current = THREE.MathUtils.damp(
      progressRef.current,
      openDoors ? 1 : 0,
      6.5,
      dt,
    );
    explodeRef.current = THREE.MathUtils.damp(
      explodeRef.current,
      explodeAmount,
      7.5,
      dt,
    );

    const g = groupRef.current;
    if (!g) return;

    const [ex, ey, ez] = getExplodeOffset(panel, explodeRef.current);

    if (isFlipUp) {
      g.position.set(pivotX + ex, pivotY + ey, pivotZ + ez);
      g.rotation.set(-progressRef.current * 1.32, 0, 0);
    } else if (isDoor) {
      g.position.set(pivotX + ex, pivotY + ey, pivotZ + ez);
      const maxAngle = 1.48;
      const dir = panel.animation?.kind === 'door_left' ? -1 : 1;
      g.rotation.set(0, dir * progressRef.current * maxAngle, 0);
    } else if (isDrawer) {
      const pull =
        (panel.animation?.pullDistance ?? 260) * MM * progressRef.current;
      const stagger = 1 - (panel.animation?.drawerIndex ?? 0) * 0.08;
      g.position.set(
        panel.localPosition.x * MM + ex,
        panel.localPosition.y * MM + ey,
        panel.localPosition.z * MM + ez + pull * Math.max(0.55, stagger),
      );
      g.rotation.set(0, 0, 0);
    } else {
      g.position.set(
        panel.localPosition.x * MM + ex,
        panel.localPosition.y * MM + ey,
        panel.localPosition.z * MM + ez,
      );
      g.rotation.set(panel.tiltAngleRad ?? 0, 0, 0);
    }
  });

  const activeMat = isSelected ? selectedMaterial : material;
  const edgeColor = isSelected
    ? '#1D4ED8'
    : isErrorPanel
      ? '#DC2626'
      : panel.hasCustomMaterial
        ? '#0284C7'
        : xrayMode
          ? '#475569'
          : '#334155';

  const isOperableFront =
    panel.role === 'door_left' ||
    panel.role === 'door_right' ||
    panel.role === 'door_flip_up' ||
    panel.role === 'drawer_front';

  const handleStyle = panel.handleStyle ?? 'bar';
  const doorStyle = panel.doorStyle ?? 'flat';
  const isGlassDoor =
    isOperableFront &&
    panel.role !== 'drawer_front' &&
    doorStyle === 'glass_alu' &&
    !xrayMode;
  const isShakerFront = isOperableFront && doorStyle === 'shaker' && !xrayMode;

  const sx = panel.size3D.x * MM;
  const sy = panel.size3D.y * MM;
  const sz = panel.size3D.z * MM;

  const handlePos: [number, number, number] = useMemo(() => {
    const zFront = (panel.size3D.z / 2 + 12) * MM;
    if (panel.role === 'door_left')
      return [(panel.size3D.x / 2 - 28) * MM, 0, zFront];
    if (panel.role === 'door_right')
      return [(-panel.size3D.x / 2 + 28) * MM, 0, zFront];
    if (panel.role === 'door_flip_up')
      return [0, (-panel.size3D.y / 2 + 26) * MM, zFront];
    return [0, (panel.size3D.y / 2 - 26) * MM, zFront];
  }, [panel.role, panel.size3D.x, panel.size3D.y, panel.size3D.z]);

  const handleSize: [number, number, number] =
    panel.role === 'drawer_front' || panel.role === 'door_flip_up'
      ? [0.14, 0.012, 0.016]
      : [0.012, 0.14, 0.016];

  const baseOffset: [number, number, number] = isDoor
    ? [relX, relY, relZ]
    : [0, 0, 0];

  // Shaker perimeter frame strip thickness (55mm rail width, 5mm relief)
  const shakerRailW = Math.min(0.055, sx * 0.24, sy * 0.24);
  const aluFrameW = Math.min(0.026, sx * 0.16, sy * 0.16);

  return (
    <group
      ref={groupRef}
      position={[
        isDoor ? pivotX : panel.localPosition.x * MM,
        isDoor ? pivotY : panel.localPosition.y * MM,
        isDoor ? pivotZ : panel.localPosition.z * MM,
      ]}
      rotation={[panel.tiltAngleRad ?? 0, 0, 0]}
    >
      {isGlassDoor ? (
        <group
          position={baseOffset}
          onClick={(e) => {
            e.stopPropagation();
            onClickPanel(panel.id, panel.moduleId);
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onDoubleClickPanel(panel.id, panel.moduleId);
          }}
        >
          {/* Smoked Glass Pane */}
          <mesh>
            <boxGeometry
              args={[
                Math.max(0.02, sx - aluFrameW * 2),
                Math.max(0.02, sy - aluFrameW * 2),
                0.005,
              ]}
            />
            <meshStandardMaterial
              color={isSelected ? '#60A5FA' : '#334155'}
              transparent
              opacity={0.34}
              roughness={0.12}
              metalness={0.18}
              clippingPlanes={clipPlanes}
            />
          </mesh>
          {/* 4-sided Anodized Dark Aluminum Frame */}
          {[
            {pos: [0, sy / 2 - aluFrameW / 2, 0], size: [sx, aluFrameW, sz]},
            {pos: [0, -sy / 2 + aluFrameW / 2, 0], size: [sx, aluFrameW, sz]},
            {
              pos: [-sx / 2 + aluFrameW / 2, 0, 0],
              size: [aluFrameW, Math.max(0.01, sy - aluFrameW * 2), sz],
            },
            {
              pos: [sx / 2 - aluFrameW / 2, 0, 0],
              size: [aluFrameW, Math.max(0.01, sy - aluFrameW * 2), sz],
            },
          ].map((bar, idx) => (
            <mesh
              key={idx}
              position={bar.pos as [number, number, number]}
              castShadow={!IS_SOFTWARE_GL}
            >
              <boxGeometry args={bar.size as [number, number, number]} />
              <meshStandardMaterial
                color={isSelected ? '#2563EB' : '#1E293B'}
                metalness={0.72}
                roughness={0.28}
                clippingPlanes={clipPlanes}
              />
            </mesh>
          ))}
        </group>
      ) : customGeom ? (
        <mesh
          position={baseOffset}
          geometry={customGeom}
          material={activeMat}
          castShadow={!IS_SOFTWARE_GL && !xrayMode}
          receiveShadow={!IS_SOFTWARE_GL}
          onClick={(e) => {
            e.stopPropagation();
            onClickPanel(panel.id, panel.moduleId);
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onDoubleClickPanel(panel.id, panel.moduleId);
          }}
        >
          <Edges
            scale={1.001}
            threshold={18}
            color={isSelected ? '#1D4ED8' : '#0284C7'}
            opacity={0.95}
            transparent
          />
        </mesh>
      ) : (
        <mesh
          position={baseOffset}
          material={activeMat}
          castShadow={!IS_SOFTWARE_GL && !xrayMode}
          receiveShadow={!IS_SOFTWARE_GL}
          onClick={(e) => {
            e.stopPropagation();
            onClickPanel(panel.id, panel.moduleId);
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onDoubleClickPanel(panel.id, panel.moduleId);
          }}
        >
          <boxGeometry args={[sx, sy, sz]} />
          <Edges
            scale={1.001}
            threshold={15}
            color={edgeColor}
            opacity={
              isSelected || isErrorPanel || panel.hasCustomMaterial ? 0.95 : 0.42
            }
            transparent
          />
        </mesh>
      )}

      {/* Shaker 5-piece Raised Perimeter Frame Overlay */}
      {isShakerFront && sx > 0.14 && sy > 0.1 && (
        <group position={[baseOffset[0], baseOffset[1], baseOffset[2] + sz / 2 + 0.0025]}>
          {[
            {pos: [0, sy / 2 - shakerRailW / 2, 0], size: [sx - 0.002, shakerRailW, 0.005]},
            {pos: [0, -sy / 2 + shakerRailW / 2, 0], size: [sx - 0.002, shakerRailW, 0.005]},
            {
              pos: [-sx / 2 + shakerRailW / 2, 0, 0],
              size: [shakerRailW, Math.max(0.01, sy - shakerRailW * 2), 0.005],
            },
            {
              pos: [sx / 2 - shakerRailW / 2, 0, 0],
              size: [shakerRailW, Math.max(0.01, sy - shakerRailW * 2), 0.005],
            },
          ].map((rail, idx) => (
            <mesh
              key={idx}
              position={rail.pos as [number, number, number]}
              material={activeMat}
            >
              <boxGeometry args={rail.size as [number, number, number]} />
              <Edges color="#475569" opacity={0.32} transparent />
            </mesh>
          ))}
        </group>
      )}

      {showEdgeBanding3D && (
        <PanelEdgeBandOverlay
          panel={panel}
          offset={baseOffset}
          clipPlanes={clipPlanes}
        />
      )}

      {/* Handle Rendering: Bar / J-Pull (Gola & Push-open are cleanly handleless) */}
      {isOperableFront && !xrayMode && handleStyle === 'bar' && (
        <mesh
          position={[
            baseOffset[0] + handlePos[0],
            baseOffset[1] + handlePos[1],
            baseOffset[2] + handlePos[2],
          ]}
        >
          <boxGeometry args={handleSize} />
          <meshStandardMaterial
            color="#94A3B8"
            metalness={0.85}
            roughness={0.22}
            clippingPlanes={clipPlanes}
          />
        </mesh>
      )}

      {isOperableFront && !xrayMode && handleStyle === 'j_pull' && (
        <mesh
          position={[
            baseOffset[0],
            baseOffset[1] +
              (panel.role === 'door_flip_up'
                ? -sy / 2 + 0.008
                : sy / 2 - 0.008),
            baseOffset[2] + sz / 2 + 0.002,
          ]}
        >
          <boxGeometry args={[Math.max(0.08, sx - 0.02), 0.012, 0.004]} />
          <meshStandardMaterial
            color="#475569"
            metalness={0.6}
            roughness={0.35}
            clippingPlanes={clipPlanes}
          />
        </mesh>
      )}

      {isDoor &&
        showHingeCups &&
        hingeCupOpsForDoor &&
        hingeCupOpsForDoor.map((op) => (
          <mesh
            key={op.id}
            position={[
              op.localPos.x * MM - pivotX,
              op.localPos.y * MM - pivotY,
              op.localPos.z * MM - pivotZ,
            ]}
            rotation={[Math.PI / 2, 0, 0]}
          >
            <cylinderGeometry
              args={[
                (op.diameter / 2) * MM,
                (op.diameter / 2) * MM,
                0.004,
                20,
              ]}
            />
            <meshStandardMaterial
              color="#E11D48"
              roughness={0.35}
              metalness={0.25}
              clippingPlanes={clipPlanes}
            />
          </mesh>
        ))}
    </group>
  );
}

interface ModuleGroup3DProps {
  mod: CabinetModule;
  room: RoomConfig;
  panels: Panel[];
  accessories: ModuleAccessory3D[];
  ops: MachiningOp[];
  isActiveModule: boolean;
  selectionMode: SelectionMode;
  moveMode: boolean;
  partVisibility: PartVisibility;
  openDoors: boolean;
  explodeAmount: number;
  xrayMode: boolean;
  showJoinery: boolean;
  showEdgeBanding3D: boolean;
  showDimensions3D: boolean;
  hideHtmlOverlays?: boolean;
  joineryVisibility: JoineryVisibility;
  selectedPanelId: string | null;
  errorPanelIds: Set<string>;
  clipPlanes: THREE.Plane[];
  sectionEnabled: boolean;
  onClickPanel: (panelId: string, moduleId: string) => void;
  onDoubleClickPanel: (panelId: string, moduleId: string) => void;
  onMoveModule: (moduleId: string, nextOffsetX: number, nextElevationY: number, nextOffsetZ: number) => void;
}

function ModuleGroup3D({
  mod,
  room,
  panels,
  accessories,
  ops,
  isActiveModule,
  selectionMode,
  moveMode,
  partVisibility,
  openDoors,
  explodeAmount,
  xrayMode,
  showJoinery,
  showEdgeBanding3D,
  showDimensions3D,
  hideHtmlOverlays = false,
  joineryVisibility,
  selectedPanelId,
  errorPanelIds,
  clipPlanes,
  sectionEnabled,
  onClickPanel,
  onDoubleClickPanel,
  onMoveModule,
}: ModuleGroup3DProps) {
  const {gl} = useThree();
  const maxAniso = gl.capabilities.getMaxAnisotropy();
  const [groupNode, setGroupNode] = useState<THREE.Group | null>(null);
  const config = mod.config;
  const originWorld = computeModuleWorldOrigin(mod, room);
  const rotRad = (mod.rotationY * Math.PI) / 180;

  // Build cached PBR materials per unique panel appearance signature (supports per-part custom materials)
  const panelMaterialMap = useMemo(() => {
    const map = new Map<string, THREE.MeshStandardMaterial>();
    for (const p of panels) {
      const sig = `${p.colorHex}|${p.grainHex}|${p.hasGrain ? 1 : 0}|${p.roughness.toFixed(2)}|${p.isFront ? 1 : 0}`;
      if (map.has(sig)) continue;
      const tex = getProceduralBoardTexture(
        p.colorHex,
        p.grainHex,
        p.hasGrain,
        maxAniso,
      );
      const isGlossy = p.roughness < 0.25;
      map.set(
        sig,
        new THREE.MeshStandardMaterial({
          map: tex,
          roughness: p.roughness,
          metalness: isGlossy ? 0.08 : 0.02,
          transparent: xrayMode,
          opacity: xrayMode ? (p.isFront ? 0.22 : 0.34) : 1,
          depthWrite: !xrayMode,
          side: sectionEnabled ? THREE.DoubleSide : THREE.FrontSide,
          clippingPlanes: clipPlanes,
          clipShadows: true,
        }),
      );
    }
    const selectedMat = new THREE.MeshStandardMaterial({
      color: '#60A5FA',
      roughness: 0.42,
      metalness: 0.08,
      transparent: xrayMode,
      opacity: xrayMode ? 0.55 : 0.92,
      side: sectionEnabled ? THREE.DoubleSide : THREE.FrontSide,
      clippingPlanes: clipPlanes,
      clipShadows: true,
    });
    return {map, selectedMat};
  }, [panels, xrayMode, maxAniso, clipPlanes, sectionEnabled]);

  useEffect(() => {
    return () => {
      panelMaterialMap.map.forEach((m) => m.dispose());
      panelMaterialMap.selectedMat.dispose();
    };
  }, [panelMaterialMap]);

  // Keep group position synced when module coordinates change externally
  useEffect(() => {
    if (groupNode) {
      groupNode.position.set(
        originWorld.x * MM,
        originWorld.y * MM,
        originWorld.z * MM,
      );
    }
  }, [groupNode, originWorld.x, originWorld.y, originWorld.z]);

  const visiblePanels = useMemo(
    () => panels.filter((p) => isPanelVisible(p.role, partVisibility)),
    [panels, partVisibility],
  );
  const visiblePanelIds = useMemo(
    () => new Set(visiblePanels.map((p) => p.id)),
    [visiblePanels],
  );

  const hingeCupsByDoor = useMemo(() => {
    const map = new Map<string, MachiningOp[]>();
    for (const op of ops) {
      if (op.kind === 'hinge_cup') {
        const list = map.get(op.panelId);
        if (list) list.push(op);
        else map.set(op.panelId, [op]);
      }
    }
    return map;
  }, [ops]);

  const grooves = useMemo(
    () =>
      showJoinery && joineryVisibility.groove
        ? ops.filter(
            (o) => o.kind === 'back_groove' && visiblePanelIds.has(o.panelId),
          )
        : [],
    [ops, showJoinery, joineryVisibility.groove, visiblePanelIds],
  );

  const panelsById = useMemo(
    () => new Map(panels.map((p) => [p.id, p])),
    [panels],
  );

  const wM = config.width * MM;
  const hM = config.height * MM;
  const dM = config.depth * MM;

  const showGizmo = isActiveModule && moveMode;

  const commitDragPosition = () => {
    if (!groupNode) return;
    const worldXmm = groupNode.position.x / MM;
    const worldYmm = groupNode.position.y / MM;
    const worldZmm = groupNode.position.z / MM;

    const spanX =
      mod.rotationY === 90 || mod.rotationY === -90
        ? config.depth
        : config.width;
    const spanZ =
      mod.rotationY === 90 || mod.rotationY === -90
        ? config.width
        : config.depth;

    const rawOffsetX = worldXmm + room.width / 2 - spanX / 2;
    const rawOffsetZ = worldZmm + room.depth / 2 - spanZ / 2;
    const snap10 = (v: number) => Math.round(v / 10) * 10;

    const nextOffsetX = Math.max(-300, Math.min(room.width + 300, snap10(rawOffsetX)));
    const nextElevationY = Math.max(0, Math.min(room.ceilingHeight - 200, snap10(worldYmm)));
    const nextOffsetZ = Math.max(-200, Math.min(room.depth + 300, snap10(rawOffsetZ)));

    onMoveModule(mod.id, nextOffsetX, nextElevationY, nextOffsetZ);
  };

  return (
    <>
      <group
        ref={setGroupNode}
        position={[originWorld.x * MM, originWorld.y * MM, originWorld.z * MM]}
        rotation={[0, rotRad, 0]}
      >
        {visiblePanels.map((panel) => {
          const sig = `${panel.colorHex}|${panel.grainHex}|${panel.hasGrain ? 1 : 0}|${panel.roughness.toFixed(2)}|${panel.isFront ? 1 : 0}`;
          const mat = panelMaterialMap.map.get(sig) ?? panelMaterialMap.selectedMat;

          return (
            <ModulePanelMesh
              key={panel.id}
              panel={panel}
              material={mat}
              selectedMaterial={panelMaterialMap.selectedMat}
              isSelected={selectionMode === 'panel' && selectedPanelId === panel.id}
              isErrorPanel={errorPanelIds.has(panel.id)}
              openDoors={openDoors}
              explodeAmount={explodeAmount}
              xrayMode={xrayMode}
              showEdgeBanding3D={showEdgeBanding3D}
              clipPlanes={clipPlanes}
              onClickPanel={onClickPanel}
              onDoubleClickPanel={onDoubleClickPanel}
              hingeCupOpsForDoor={hingeCupsByDoor.get(panel.id)}
              showHingeCups={showJoinery && joineryVisibility.hinge}
            />
          );
        })}

        {/* Back Grooves */}
        {grooves.map((op) => {
          const panel = panelsById.get(op.panelId);
          const [ex, ey, ez] = panel ? getExplodeOffset(panel, explodeAmount) : [0, 0, 0];
          const sz = op.grooveSize3D ?? {x: 8, y: 100, z: 9.5};
          return (
            <mesh
              key={op.id}
              position={[
                op.localPos.x * MM + ex,
                op.localPos.y * MM + ey,
                op.localPos.z * MM + ez,
              ]}
            >
              <boxGeometry args={[sz.x * MM, sz.y * MM, sz.z * MM]} />
              <meshStandardMaterial
                color="#7C3AED"
                transparent
                opacity={0.78}
                roughness={0.4}
                clippingPlanes={clipPlanes}
              />
            </mesh>
          );
        })}

        {/* 3D Architectural Accessories (Hanging Rods, Gola Rails, ABS Legs, Stone Countertop, Oven Frame) */}
        {!xrayMode &&
          accessories.map((acc) => {
            if (acc.kind === 'hanging_rod' && !partVisibility.internals) return null;
            if (
              (acc.kind === 'countertop' ||
                acc.kind === 'backsplash' ||
                acc.kind === 'adjustable_leg' ||
                acc.kind === 'gola_rail') &&
              !partVisibility.carcass
            ) {
              return null;
            }
            const px = acc.localPosition.x * MM;
            const py = acc.localPosition.y * MM;
            const pz = acc.localPosition.z * MM;
            const sx = acc.size3D.x * MM;
            const sy = acc.size3D.y * MM;
            const sz = acc.size3D.z * MM;

            if (acc.kind === 'hanging_rod') {
              return (
                <group key={acc.id} position={[px, py, pz]}>
                  <mesh rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[0.011, 0.011, sx, 16]} />
                    <meshStandardMaterial
                      color="#CBD5E1"
                      metalness={0.88}
                      roughness={0.18}
                      clippingPlanes={clipPlanes}
                    />
                  </mesh>
                  <mesh position={[-sx / 2 + 0.004, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[0.02, 0.02, 0.008, 16]} />
                    <meshStandardMaterial color="#64748B" metalness={0.7} roughness={0.3} clippingPlanes={clipPlanes} />
                  </mesh>
                  <mesh position={[sx / 2 - 0.004, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[0.02, 0.02, 0.008, 16]} />
                    <meshStandardMaterial color="#64748B" metalness={0.7} roughness={0.3} clippingPlanes={clipPlanes} />
                  </mesh>
                </group>
              );
            }

            if (acc.kind === 'adjustable_leg') {
              return (
                <group key={acc.id} position={[px, py, pz]}>
                  <mesh>
                    <cylinderGeometry args={[0.015, 0.016, sy, 14]} />
                    <meshStandardMaterial
                      color="#1E293B"
                      roughness={0.55}
                      metalness={0.15}
                      clippingPlanes={clipPlanes}
                    />
                  </mesh>
                  <mesh position={[0, -sy / 2 + 0.006, 0]}>
                    <cylinderGeometry args={[0.023, 0.024, 0.012, 14]} />
                    <meshStandardMaterial color="#0F172A" roughness={0.7} clippingPlanes={clipPlanes} />
                  </mesh>
                </group>
              );
            }

            if (acc.kind === 'gola_rail') {
              return (
                <mesh key={acc.id} position={[px, py, pz]}>
                  <boxGeometry args={[sx, sy, sz]} />
                  <meshStandardMaterial
                    color="#94A3B8"
                    metalness={0.78}
                    roughness={0.26}
                    clippingPlanes={clipPlanes}
                  />
                  <Edges color="#475569" opacity={0.45} transparent />
                </mesh>
              );
            }

            if (acc.kind === 'oven_frame') {
              return (
                <group key={acc.id} position={[px, py, pz]}>
                  {/* Dark Tempered Glass Oven Face */}
                  <mesh>
                    <boxGeometry args={[sx, sy, sz]} />
                    <meshStandardMaterial
                      color="#0F172A"
                      roughness={0.14}
                      metalness={0.45}
                      clippingPlanes={clipPlanes}
                    />
                    <Edges color="#475569" opacity={0.7} transparent />
                  </mesh>
                  {/* Control Panel Top Strip */}
                  <mesh position={[0, sy / 2 - 0.055, sz / 2 + 0.003]}>
                    <boxGeometry args={[sx - 0.02, 0.075, 0.004]} />
                    <meshStandardMaterial
                      color="#334155"
                      metalness={0.68}
                      roughness={0.28}
                      clippingPlanes={clipPlanes}
                    />
                  </mesh>
                  {/* Stainless Steel Oven Door Handle */}
                  <mesh position={[0, sy / 2 - 0.135, sz / 2 + 0.02]}>
                    <boxGeometry args={[sx * 0.72, 0.014, 0.016]} />
                    <meshStandardMaterial
                      color="#CBD5E1"
                      metalness={0.9}
                      roughness={0.18}
                      clippingPlanes={clipPlanes}
                    />
                  </mesh>
                  {/* Inner Viewing Glass Window */}
                  <mesh position={[0, -0.05, sz / 2 + 0.002]}>
                    <boxGeometry args={[sx * 0.76, sy * 0.56, 0.003]} />
                    <meshStandardMaterial
                      color="#1E293B"
                      roughness={0.08}
                      metalness={0.6}
                      clippingPlanes={clipPlanes}
                    />
                  </mesh>
                </group>
              );
            }

            // Countertop & Backsplash Stone
            return (
              <mesh
                key={acc.id}
                position={[px, py, pz]}
                castShadow={!IS_SOFTWARE_GL}
                receiveShadow={!IS_SOFTWARE_GL}
              >
                <boxGeometry args={[sx, sy, sz]} />
                <meshStandardMaterial
                  color={acc.colorHex ?? '#F1F5F9'}
                  roughness={0.24}
                  metalness={0.04}
                  clippingPlanes={clipPlanes}
                />
                <Edges color="#94A3B8" opacity={0.55} transparent />
              </mesh>
            );
          })}

        {/* Đồng tim bếp – hút mùi */}
        {config.showCenterline && (
          <mesh position={[0, hM / 2, dM / 2 + 0.035]}>
            <boxGeometry args={[0.004, hM + 0.25, 0.004]} />
            <meshBasicMaterial color="#0284C7" clippingPlanes={clipPlanes} />
          </mesh>
        )}

        {/* Active Module Group Bounding Wireframe */}
        {isActiveModule && (
          <mesh position={[0, hM / 2, 0]}>
            <boxGeometry args={[wM + 0.014, hM + 0.014, dM + 0.014]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            <Edges
              scale={1}
              color={moveMode ? '#EA580C' : selectionMode === 'group' ? '#2563EB' : '#0EA5E9'}
              opacity={selectionMode === 'group' || moveMode ? 0.9 : 0.45}
              transparent
            />
          </mesh>
        )}

        {/* Live 3D CAD Dimensions (MelaminaPRO Cotas) on Active Module */}
        {isActiveModule && showDimensions3D && !hideHtmlOverlays && (
          <group>
            {/* Width Dimension (bottom front — label cleanly offset forward so line never strikes text) */}
            <Line
              points={[
                [-wM / 2, 0.014, dM / 2 + 0.13],
                [wM / 2, 0.014, dM / 2 + 0.13],
              ]}
              color="#2563EB"
              lineWidth={1.5}
            />
            <Line
              points={[
                [-wM / 2, 0.014, dM / 2 + 0.04],
                [-wM / 2, 0.014, dM / 2 + 0.16],
              ]}
              color="#93C5FD"
              lineWidth={1}
            />
            <Line
              points={[
                [wM / 2, 0.014, dM / 2 + 0.04],
                [wM / 2, 0.014, dM / 2 + 0.16],
              ]}
              color="#93C5FD"
              lineWidth={1}
            />
            <Html
              position={[0, 0.014, dM / 2 + 0.22]}
              center
              zIndexRange={[8, 0]}
            >
              <div className="pointer-events-none select-none rounded border border-blue-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-blue-700 shadow-xs whitespace-nowrap tabular-nums">
                W {config.width}
              </div>
            </Html>

            {/* Height Dimension (right front — label offset right of the vertical line) */}
            <Line
              points={[
                [wM / 2 + 0.13, 0, dM / 2 + 0.02],
                [wM / 2 + 0.13, hM, dM / 2 + 0.02],
              ]}
              color="#2563EB"
              lineWidth={1.5}
            />
            <Line
              points={[
                [wM / 2 + 0.04, 0, dM / 2 + 0.02],
                [wM / 2 + 0.16, 0, dM / 2 + 0.02],
              ]}
              color="#93C5FD"
              lineWidth={1}
            />
            <Line
              points={[
                [wM / 2 + 0.04, hM, dM / 2 + 0.02],
                [wM / 2 + 0.16, hM, dM / 2 + 0.02],
              ]}
              color="#93C5FD"
              lineWidth={1}
            />
            <Html
              position={[wM / 2 + 0.25, hM / 2, dM / 2 + 0.02]}
              center
              zIndexRange={[8, 0]}
            >
              <div className="pointer-events-none select-none rounded border border-blue-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-blue-700 shadow-xs whitespace-nowrap tabular-nums">
                H {config.height}
              </div>
            </Html>

            {/* Depth Dimension (top right — label offset cleanly above depth line) */}
            <Line
              points={[
                [wM / 2 + 0.08, hM + 0.07, -dM / 2],
                [wM / 2 + 0.08, hM + 0.07, dM / 2],
              ]}
              color="#0284C7"
              lineWidth={1.5}
            />
            <Line
              points={[
                [wM / 2 + 0.04, hM + 0.07, -dM / 2],
                [wM / 2 + 0.12, hM + 0.07, -dM / 2],
              ]}
              color="#7DD3FC"
              lineWidth={1}
            />
            <Line
              points={[
                [wM / 2 + 0.04, hM + 0.07, dM / 2],
                [wM / 2 + 0.12, hM + 0.07, dM / 2],
              ]}
              color="#7DD3FC"
              lineWidth={1}
            />
            <Html
              position={[wM / 2 + 0.1, hM + 0.16, 0]}
              center
              zIndexRange={[8, 0]}
            >
              <div className="pointer-events-none select-none rounded border border-sky-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-700 shadow-xs whitespace-nowrap tabular-nums">
                D {config.depth}
              </div>
            </Html>
          </group>
        )}
      </group>

      {showGizmo && groupNode && (
        <TransformControls
          object={groupNode}
          mode="translate"
          translationSnap={0.01}
          size={0.75}
          onMouseUp={commitDragPosition}
        />
      )}
    </>
  );
}

/**
 * Single Global InstancedMesh for ALL stationary CNC holes across ALL visible panels
 */
function SystemInstancedDrillHoles({
  ops,
  visibility,
  partVisibility,
  explodeAmount,
  panelsById,
  clipPlanes,
}: {
  ops: MachiningOp[];
  visibility: JoineryVisibility;
  partVisibility: PartVisibility;
  explodeAmount: number;
  panelsById: Map<string, Panel>;
  clipPlanes: THREE.Plane[];
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const explodeRef = useRef(explodeAmount);

  const visibleHoles = useMemo(() => {
    return ops.filter((op) => {
      if (op.kind === 'back_groove' || op.kind === 'hinge_cup') return false;
      const p = panelsById.get(op.panelId);
      if (p && !isPanelVisible(p.role, partVisibility)) return false;
      if (op.kind === 'cam_housing' || op.kind === 'cam_bolt') return visibility.cam;
      if (op.kind === 'dowel') return visibility.dowel;
      if (op.kind === 'hinge_plate') return visibility.hinge;
      if (op.kind === 'slide_hole') return visibility.slide;
      return visibility.other;
    });
  }, [ops, visibility, partVisibility, panelsById]);

  const capacity = Math.max(1, visibleHoles.length);

  useFrame((_, delta) => {
    const inst = meshRef.current;
    if (!inst) return;
    explodeRef.current = THREE.MathUtils.damp(
      explodeRef.current,
      explodeAmount,
      7.5,
      Math.min(delta, 0.05),
    );

    const count = visibleHoles.length;
    inst.count = count;
    if (count === 0) return;

    for (let i = 0; i < count; i++) {
      const op = visibleHoles[i];
      const panel = panelsById.get(op.panelId);
      let ex = 0;
      let ey = 0;
      let ez = 0;
      if (panel && explodeRef.current > 0.001) {
        const [lx, ly, lz] = getExplodeOffset(panel, explodeRef.current);
        const cos = Math.cos(panel.moduleRotationYRad);
        const sin = Math.sin(panel.moduleRotationYRad);
        ex = lx * cos + lz * sin;
        ey = ly;
        ez = -lx * sin + lz * cos;
      }

      _pos.set(
        op.worldPos.x * MM + ex,
        op.worldPos.y * MM + ey,
        op.worldPos.z * MM + ez,
      );
      _normal.set(op.worldNormal.x, op.worldNormal.y, op.worldNormal.z).normalize();
      _quat.setFromUnitVectors(_up, _normal);

      const radiusM = (op.diameter / 2) * MM;
      _scale.set(radiusM, 0.004, radiusM);
      _mat.compose(_pos, _quat, _scale);
      inst.setMatrixAt(i, _mat);

      if (op.customColorHex) {
        _color.set(op.customColorHex);
      } else {
        switch (op.kind) {
          case 'cam_housing':
            _color.set('#D97706');
            break;
          case 'cam_bolt':
            _color.set('#F59E0B');
            break;
          case 'rafix_housing':
            _color.set('#C026D3');
            break;
          case 'cabineo_slot':
            _color.set('#EA580C');
            break;
          case 'confirmat_hole':
            _color.set('#4F46E5');
            break;
          case 'dowel':
            _color.set('#2563EB');
            break;
          case 'shelf_pin':
            _color.set('#0284C7');
            break;
          case 'hinge_plate':
            _color.set('#E11D48');
            break;
          case 'custom_connector':
            _color.set('#059669');
            break;
          case 'custom_hole':
            _color.set('#0284C7');
            break;
          default:
            _color.set('#0D9488');
        }
      }
      inst.setColorAt(i, _color);
    }

    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  });

  if (visibleHoles.length === 0) return null;

  return (
    <instancedMesh
      key={`sys_holes_${capacity}_${clipPlanes.length}`}
      ref={meshRef}
      args={[undefined, undefined, capacity]}
      frustumCulled={false}
    >
      <cylinderGeometry args={[1, 1, 1, 16]} />
      <meshStandardMaterial
        roughness={0.35}
        metalness={0.2}
        clippingPlanes={clipPlanes}
      />
    </instancedMesh>
  );
}

export interface CabinetScene3DProps {
  room: RoomConfig;
  modules: CabinetModule[];
  activeModuleId: string;
  panels: Panel[];
  accessories: ModuleAccessory3D[];
  ops: MachiningOp[];
  partVisibility: PartVisibility;
  sectionCut: SectionCutState;
  selectionMode: SelectionMode;
  moveMode: boolean;
  openDoors: boolean;
  explodeAmount: number;
  xrayMode: boolean;
  showJoinery: boolean;
  showEdgeBanding3D: boolean;
  showDimensions3D: boolean;
  hideHtmlOverlays?: boolean;
  isolatedStudio?: boolean;
  joineryVisibility: JoineryVisibility;
  selectedPanelId: string | null;
  errorPanelIds: Set<string>;
  cameraView: CameraViewId;
  presetTick: number;
  onClickPanel: (panelId: string, moduleId: string) => void;
  onDoubleClickPanel: (panelId: string, moduleId: string) => void;
  onClearSelection: () => void;
  onMoveModule: (
    moduleId: string,
    nextOffsetX: number,
    nextElevationY: number,
    nextOffsetZ: number,
  ) => void;
}

export const CabinetScene3D: React.FC<CabinetScene3DProps> = (props) => {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const [contextLost, setContextLost] = useState(false);

  // Reactive THREE.Plane for Section Cut (Mặt cắt 3D thời gian thực)
  const clipPlanes = useMemo<THREE.Plane[]>(() => {
    if (!props.sectionCut.enabled) return [];
    const sign = props.sectionCut.inverted ? 1 : -1;
    const posM = props.sectionCut.positionMm * MM;
    const normal = new THREE.Vector3(
      props.sectionCut.axis === 'x' ? sign : 0,
      props.sectionCut.axis === 'y' ? sign : 0,
      props.sectionCut.axis === 'z' ? sign : 0,
    );
    const constant = -sign * posM;
    return [new THREE.Plane(normal, constant)];
  }, [
    props.sectionCut.enabled,
    props.sectionCut.axis,
    props.sectionCut.positionMm,
    props.sectionCut.inverted,
  ]);

  const panelsById = useMemo(
    () => new Map(props.panels.map((p) => [p.id, p])),
    [props.panels],
  );

  const panelsByModule = useMemo(() => {
    const map = new Map<string, Panel[]>();
    for (const p of props.panels) {
      const list = map.get(p.moduleId);
      if (list) list.push(p);
      else map.set(p.moduleId, [p]);
    }
    return map;
  }, [props.panels]);

  const accessoriesByModule = useMemo(() => {
    const map = new Map<string, ModuleAccessory3D[]>();
    for (const a of props.accessories) {
      const list = map.get(a.moduleId);
      if (list) list.push(a);
      else map.set(a.moduleId, [a]);
    }
    return map;
  }, [props.accessories]);

  const opsByModule = useMemo(() => {
    const map = new Map<string, MachiningOp[]>();
    for (const o of props.ops) {
      const list = map.get(o.moduleId);
      if (list) list.push(o);
      else map.set(o.moduleId, [o]);
    }
    return map;
  }, [props.ops]);

  if (contextLost) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-slate-100 p-6 text-center">
        <div className="max-w-sm space-y-2">
          <p className="text-sm font-semibold text-slate-900">
            Ngữ cảnh WebGL tạm ngắt
          </p>
          <button
            type="button"
            onClick={() => setContextLost(false)}
            className="mt-2 rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
          >
            Khôi phục khung nhìn 3D
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full w-full bg-[#EEF2F6]">
      <Canvas
        shadows={!IS_SOFTWARE_GL}
        dpr={IS_SOFTWARE_GL ? 1 : [1, 2]}
        camera={{position: [2.2, 1.8, 3.0], fov: 36, near: 0.05, far: 50}}
        gl={{
          antialias: !IS_SOFTWARE_GL,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.06,
          powerPreference: 'high-performance',
        }}
        onCreated={({gl}) => {
          gl.outputColorSpace = THREE.SRGBColorSpace;
          gl.localClippingEnabled = true;
          const dom = gl.domElement;
          dom.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            setContextLost(true);
          });
          dom.addEventListener('webglcontextrestored', () => {
            setContextLost(false);
          });
        }}
      >
        <color attach="background" args={['#EEF2F6']} />
        <fog attach="fog" args={['#EEF2F6', 10, 26]} />

        <StudioEnvironment />

        <hemisphereLight args={['#F8FAFC', '#CBD5E1', 0.85]} />
        <directionalLight
          position={[4.5, 6.2, 4.8]}
          intensity={1.22}
          color="#FFFBF5"
          castShadow={!IS_SOFTWARE_GL}
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-bias={-0.0004}
          shadow-normalBias={0.02}
          shadow-camera-left={-3.5}
          shadow-camera-right={3.5}
          shadow-camera-top={3.5}
          shadow-camera-bottom={-1.5}
        />
        <directionalLight
          position={[-3.8, 3.0, -2.8]}
          intensity={0.45}
          color="#DBEAFE"
        />

        <Grid
          position={[0, -0.001, 0]}
          args={[16, 16]}
          cellSize={0.1}
          cellThickness={0.5}
          cellColor="#CBD5E1"
          sectionSize={0.5}
          sectionThickness={1}
          sectionColor="#94A3B8"
          fadeDistance={12}
          fadeStrength={1.4}
        />

        {!props.isolatedStudio && (
          <RoomEnvelope
            room={props.room}
            showWalls={props.partVisibility.walls}
            clipPlanes={clipPlanes}
          />
        )}

        <SectionPlaneVisual sectionCut={props.sectionCut} room={props.room} />

        <group onPointerMissed={() => props.onClearSelection()}>
          {props.modules.map((mod) => (
            <ModuleGroup3D
              key={mod.id}
              mod={mod}
              room={props.room}
              panels={panelsByModule.get(mod.id) ?? []}
              accessories={accessoriesByModule.get(mod.id) ?? []}
              ops={opsByModule.get(mod.id) ?? []}
              isActiveModule={mod.id === props.activeModuleId}
              selectionMode={props.selectionMode}
              moveMode={props.moveMode}
              partVisibility={props.partVisibility}
              openDoors={props.openDoors}
              explodeAmount={props.explodeAmount}
              xrayMode={props.xrayMode}
              showJoinery={props.showJoinery}
              showEdgeBanding3D={props.showEdgeBanding3D}
              showDimensions3D={props.showDimensions3D}
              hideHtmlOverlays={props.hideHtmlOverlays}
              joineryVisibility={props.joineryVisibility}
              selectedPanelId={props.selectedPanelId}
              errorPanelIds={props.errorPanelIds}
              clipPlanes={clipPlanes}
              sectionEnabled={props.sectionCut.enabled}
              onClickPanel={props.onClickPanel}
              onDoubleClickPanel={props.onDoubleClickPanel}
              onMoveModule={props.onMoveModule}
            />
          ))}

          {props.showJoinery && (
            <SystemInstancedDrillHoles
              ops={props.ops}
              visibility={props.joineryVisibility}
              partVisibility={props.partVisibility}
              explodeAmount={props.explodeAmount}
              panelsById={panelsById}
              clipPlanes={clipPlanes}
            />
          )}
        </group>

        <OrbitControls
          ref={controlsRef}
          makeDefault
          enableDamping={!IS_SOFTWARE_GL}
          dampingFactor={0.08}
          minDistance={0.55}
          maxDistance={12}
          maxPolarAngle={Math.PI / 2 - 0.02}
          target={[0, 0.9, -0.4]}
        />

        <CameraRig
          room={props.room}
          modules={props.modules}
          cameraView={props.cameraView}
          presetTick={props.presetTick}
          controlsRef={controlsRef}
        />
      </Canvas>
    </div>
  );
};
