import React, {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {Canvas, useFrame, useThree} from '@react-three/fiber';
import {
  Line,
  OrbitControls,
  TransformControls,
} from '@react-three/drei';
import * as THREE from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {OrbitControls as OrbitControlsImpl} from 'three-stdlib';
import {computeModuleWorldOrigin} from '../engine/parametric';
import {
  computePointToPointMove,
  DEFAULT_SNAP_CONFIG,
  extractModuleSnapPoints,
  extractRoomSnapPoints,
  getModuleSpans,
  solveMagneticSnap,
} from '../engine/snapping';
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
  SnapConfig,
  SnapGuide3D,
  SnapPoint3D,
  ViewportNavTool,
} from '../types/cabinet';
import {getProceduralBoardTexture} from './woodTextures';

const MM = 0.001;

interface SafeEdgesProps {
  threshold?: number;
  scale?: number;
  color?: THREE.ColorRepresentation;
  opacity?: number;
  transparent?: boolean;
  geometry?: THREE.BufferGeometry;
}

/**
 * Safe drop-in replacement for @react-three/drei's <Edges>.
 * Guards against uninitialized empty BufferGeometries (missing 'position' attribute)
 * during React 19 / R3F v9 reconciliation and disposes EdgesGeometry instances cleanly.
 */
function Edges({
  threshold = 15,
  scale = 1,
  color = '#475569',
  opacity = 1,
  transparent = false,
  geometry: explicitGeometry,
}: SafeEdgesProps) {
  const ref = useRef<THREE.LineSegments>(null);
  const lastGeomRef = useRef<THREE.BufferGeometry | null>(null);
  const lastThresholdRef = useRef<number | null>(null);
  const edgesGeomRef = useRef<THREE.EdgesGeometry | null>(null);

  const syncEdges = () => {
    const line = ref.current;
    if (!line) return;
    const parent = line.parent as THREE.Mesh | null;
    const geom = explicitGeometry ?? parent?.geometry ?? null;
    const posAttr =
      geom && typeof geom.getAttribute === 'function'
        ? geom.getAttribute('position')
        : undefined;

    if (!geom || !posAttr || posAttr.count === 0) {
      if (edgesGeomRef.current) {
        edgesGeomRef.current.dispose();
        edgesGeomRef.current = null;
      }
      lastGeomRef.current = null;
      line.visible = false;
      return;
    }

    if (
      lastGeomRef.current === geom &&
      lastThresholdRef.current === threshold &&
      edgesGeomRef.current
    ) {
      line.visible = true;
      return;
    }

    lastGeomRef.current = geom;
    lastThresholdRef.current = threshold;

    const nextEdges = new THREE.EdgesGeometry(geom, threshold);
    const prevEdges = edgesGeomRef.current;
    edgesGeomRef.current = nextEdges;
    line.geometry = nextEdges;
    line.visible = true;
    prevEdges?.dispose();
  };

  useLayoutEffect(syncEdges);
  useEffect(syncEdges);

  useEffect(() => {
    return () => {
      edgesGeomRef.current?.dispose();
      edgesGeomRef.current = null;
      lastGeomRef.current = null;
    };
  }, []);

  return (
    <lineSegments ref={ref} scale={scale} raycast={() => null}>
      <lineBasicMaterial
        color={color}
        opacity={opacity}
        transparent={transparent || opacity < 1}
        toneMapped={false}
      />
    </lineSegments>
  );
}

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
const _projVec = new THREE.Vector3();
const _zoomRaycaster = new THREE.Raycaster();
const _zoomNdc = new THREE.Vector2();
const _zoomPoint = new THREE.Vector3();
const _zoomPlane = new THREE.Plane();
const _zoomCamDir = new THREE.Vector3();
const _zoomVecA = new THREE.Vector3();
const _zoomVecB = new THREE.Vector3();

function isObjectChainVisible(obj: THREE.Object3D | null): boolean {
  let curr = obj;
  while (curr) {
    if (!curr.visible) return false;
    curr = curr.parent;
  }
  return true;
}

interface OverlayLabel3D {
  id: string;
  worldPos: [number, number, number];
  text: string;
  variant:
    | 'dim-blue'
    | 'dim-sky'
    | 'snap-guide'
    | 'snap-source'
    | 'snap-hover'
    | 'snap-delta';
  colorHex?: string;
}

/**
 * React-19-safe 60fps 3D-to-2D label projector.
 * Updates DOM transforms directly inside useFrame without creating nested ReactDOM roots
 * (avoids @react-three/drei <Html> synchronous unmount / removeChild errors in React 19).
 */
function ScreenLabelProjector({
  labelsRef,
  domNodesRef,
  liveDragOriginRef,
}: {
  labelsRef: React.MutableRefObject<OverlayLabel3D[]>;
  domNodesRef: React.MutableRefObject<Map<string, HTMLDivElement>>;
  liveDragOriginRef: React.MutableRefObject<{
    moduleId: string;
    dx: number;
    dy: number;
    dz: number;
  } | null>;
}) {
  useFrame(({camera, size}) => {
    const labels = labelsRef.current;
    const domNodes = domNodesRef.current;
    if (labels.length === 0) return;

    const dragOffset = liveDragOriginRef.current;

    for (let i = 0; i < labels.length; i++) {
      const item = labels[i];
      const el = domNodes.get(item.id);
      if (!el) continue;

      let wx = item.worldPos[0];
      let wy = item.worldPos[1];
      let wz = item.worldPos[2];
      if (
        dragOffset &&
        (item.variant === 'dim-blue' || item.variant === 'dim-sky')
      ) {
        wx += dragOffset.dx;
        wy += dragOffset.dy;
        wz += dragOffset.dz;
      }

      _projVec.set(wx, wy, wz);
      _projVec.project(camera);

      if (_projVec.z > 1 || _projVec.z < -1) {
        el.style.opacity = '0';
        continue;
      }

      const x = (_projVec.x * 0.5 + 0.5) * size.width;
      const y = (-_projVec.y * 0.5 + 0.5) * size.height;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
      el.style.opacity = '1';
    }
  });

  return null;
}

function isPanelVisible(role: PanelRole, vis: PartVisibility): boolean {
  if (
    role === 'door_left' ||
    role === 'door_right' ||
    role === 'door_flip_up' ||
    role === 'door_sliding' ||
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
    role === 'drawer_bottom' ||
    role === 'drawer_spacer'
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
      const span = Math.max(room.width * MM, room.depth * MM, 2.2);
      return {
        cx: 0,
        cy: Math.min(1.0, room.ceilingHeight * MM * 0.36),
        cz: 0,
        dist: Math.max(3.0, span * 1.15),
      };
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
 * SketchUp / CAD-style Mouse Navigation Controller:
 * - Left / Middle Mouse Drag = Unrestricted 360° Orbit (full sphere, top & underside)
 * - Shift + Middle Mouse Drag (or Right Mouse Drag) = Pan (Screen-space)
 * - Scroll Wheel = True Surface-Aware Raycast Zoom-to-Cursor (down to 20mm close-up)
 * - Active Tool ('select' | 'orbit' | 'pan') adjusts Left Mouse Drag + Cursor
 */
function SketchUpNavigationRig({
  controlsRef,
  navTool,
  modulesGroupRef,
  clipPlanes,
}: {
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  navTool: ViewportNavTool;
  modulesGroupRef: React.RefObject<THREE.Group | null>;
  clipPlanes: THREE.Plane[];
}) {
  const {gl, camera} = useThree();
  const clipPlanesRef = useRef<THREE.Plane[]>(clipPlanes);
  clipPlanesRef.current = clipPlanes;

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    controls.screenSpacePanning = true;
    controls.zoomToCursor = true;
    controls.minPolarAngle = 0;
    controls.maxPolarAngle = Math.PI;
    controls.minAzimuthAngle = -Infinity;
    controls.maxAzimuthAngle = Infinity;
    controls.mouseButtons = {
      LEFT: navTool === 'pan' ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.ROTATE,
      RIGHT: THREE.MOUSE.PAN,
    };
  }, [controlsRef, navTool]);

  useEffect(() => {
    const dom = gl.domElement;

    const applyCursor = (isDragging = false) => {
      if (navTool === 'pan' || navTool === 'orbit') {
        dom.style.cursor = isDragging ? 'grabbing' : 'grab';
      } else {
        dom.style.cursor = 'default';
      }
    };
    applyCursor(false);

    const onPointerDownCapture = (e: PointerEvent) => {
      const controls = controlsRef.current;
      if (!controls) return;
      if (e.button === 1) {
        // Middle mouse button: SketchUp Orbit, or Pan when Shift is held
        controls.mouseButtons.MIDDLE = e.shiftKey
          ? THREE.MOUSE.PAN
          : THREE.MOUSE.ROTATE;
        dom.style.cursor = 'grabbing';
      } else if (e.button === 2) {
        dom.style.cursor = 'grabbing';
      } else if (e.button === 0 && (navTool === 'pan' || navTool === 'orbit')) {
        dom.style.cursor = 'grabbing';
      }
    };

    const onMouseDownMiddleGuard = (e: MouseEvent) => {
      // Prevent browser middle-click autoscroll icon so SketchUp middle-orbit is silky smooth
      if (e.button === 1) {
        e.preventDefault();
      }
    };

    const onPointerUp = () => {
      applyCursor(false);
    };

    const onKeyShift = (e: KeyboardEvent) => {
      const controls = controlsRef.current;
      if (!controls) return;
      controls.mouseButtons.MIDDLE = e.shiftKey
        ? THREE.MOUSE.PAN
        : THREE.MOUSE.ROTATE;
    };

    // True CAD Raycast Zoom-to-Cursor: keeps the exact 3D point under the mouse cursor
    // locked to the same screen pixel while zooming right down to millimeter details.
    const onWheelCapture = (e: WheelEvent) => {
      const controls = controlsRef.current;
      if (!controls || !controls.enabled || !controls.enableZoom) return;

      e.preventDefault();
      e.stopImmediatePropagation();

      let rawDelta = e.deltaY;
      if (e.deltaMode === 1) rawDelta *= 32; // DOM_DELTA_LINE
      else if (e.deltaMode === 2) rawDelta *= 400; // DOM_DELTA_PAGE
      if (Math.abs(rawDelta) < 0.001) return;

      const clampedDelta = THREE.MathUtils.clamp(rawDelta, -260, 260);
      // Scroll up (deltaY < 0) => factor < 1 (zoom in); Scroll down => factor > 1 (zoom out)
      const factor = Math.pow(0.84, -clampedDelta / 120);

      const rect = dom.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      _zoomNdc.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      _zoomRaycaster.setFromCamera(_zoomNdc, camera);
      camera.getWorldDirection(_zoomCamDir);

      // 1. Try raycasting directly onto visible cabinet panels / hardware / holes
      let hitSurface = false;
      const root = modulesGroupRef.current;
      const activeClips = clipPlanesRef.current;
      if (root) {
        const hits = _zoomRaycaster.intersectObject(root, true);
        for (let i = 0; i < hits.length; i++) {
          const hit = hits[i];
          if (hit.distance < 0.006) continue;
          const obj = hit.object;
          if (!(obj as THREE.Mesh).isMesh) continue;
          if (!isObjectChainVisible(obj)) continue;
          const mat = (obj as THREE.Mesh).material;
          if (
            !Array.isArray(mat) &&
            mat &&
            ((mat as THREE.Material).visible === false ||
              ((mat as THREE.Material).transparent &&
                (mat as THREE.Material).opacity <= 0.02))
          ) {
            continue;
          }
          if (
            activeClips.length > 0 &&
            activeClips.some((pl) => pl.distanceToPoint(hit.point) < -1e-4)
          ) {
            continue;
          }
          _zoomPoint.copy(hit.point);
          hitSurface = true;
          break;
        }
      }

      // 2. Fallback: intersect cursor ray with camera-facing plane through controls.target
      if (!hitSurface) {
        _zoomPlane.setFromNormalAndCoplanarPoint(_zoomCamDir, controls.target);
        const hitPlane = _zoomRaycaster.ray.intersectPlane(_zoomPlane, _zoomPoint);
        if (!hitPlane) {
          const fallbackDist = Math.max(
            0.25,
            camera.position.distanceTo(controls.target),
          );
          _zoomPoint
            .copy(_zoomRaycaster.ray.origin)
            .addScaledVector(_zoomRaycaster.ray.direction, fallbackDist);
        }
      }

      const distToAnchor = camera.position.distanceTo(_zoomPoint);
      if (distToAnchor < 1e-5) return;

      const minCloseDist = 0.02; // 20mm macro inspection distance
      const maxFarDist = 32;
      const desiredDist = THREE.MathUtils.clamp(
        distToAnchor * factor,
        minCloseDist,
        maxFarDist,
      );
      const actualFactor = desiredDist / distToAnchor;

      // Cancel any active CameraRig preset transition cleanly
      controls.dispatchEvent({type: 'start', target: controls});

      // Homothetic scaling centered at _zoomPoint keeps _zoomPoint pinned to the exact cursor pixel
      _zoomVecA
        .subVectors(camera.position, _zoomPoint)
        .multiplyScalar(actualFactor);
      camera.position.copy(_zoomPoint).add(_zoomVecA);

      _zoomVecB
        .subVectors(controls.target, _zoomPoint)
        .multiplyScalar(actualFactor);
      controls.target.copy(_zoomPoint).add(_zoomVecB);

      // When zooming IN onto a real 3D part, align orbit target depth to the surface plane
      // along the view ray (zero camera angle drift, makes subsequent orbit spin around the part!)
      if (hitSurface && factor < 1) {
        const projectedDepth = _zoomVecA
          .subVectors(_zoomPoint, camera.position)
          .dot(_zoomCamDir);
        const clampedDepth = THREE.MathUtils.clamp(
          projectedDepth,
          0.02,
          maxFarDist,
        );
        controls.target
          .copy(camera.position)
          .addScaledVector(_zoomCamDir, clampedDepth);
      } else {
        const targetDist = camera.position.distanceTo(controls.target);
        if (targetDist < 0.02 || targetDist > maxFarDist) {
          const clampedTargetDist = THREE.MathUtils.clamp(
            targetDist,
            0.02,
            maxFarDist,
          );
          controls.target
            .copy(camera.position)
            .addScaledVector(_zoomCamDir, clampedTargetDist);
        }
      }

      camera.updateMatrixWorld();
      controls.update();
    };

    dom.addEventListener('wheel', onWheelCapture, {
      passive: false,
      capture: true,
    });
    dom.addEventListener('pointerdown', onPointerDownCapture, {capture: true});
    dom.addEventListener('mousedown', onMouseDownMiddleGuard);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('keydown', onKeyShift);
    window.addEventListener('keyup', onKeyShift);

    return () => {
      dom.style.cursor = 'default';
      dom.removeEventListener('wheel', onWheelCapture, {capture: true});
      dom.removeEventListener('pointerdown', onPointerDownCapture, {
        capture: true,
      });
      dom.removeEventListener('mousedown', onMouseDownMiddleGuard);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeyShift);
      window.removeEventListener('keyup', onKeyShift);
    };
  }, [gl, camera, controlsRef, navTool, modulesGroupRef]);

  return null;
}

/**
 * Architectural Room Floorplan & Colorable Surrounding Walls (I-wall / L-wall / U-wall)
 */
function RoomEnvelope({
  room,
  showWalls,
  clipPlanes,
  theme = 'dark',
}: {
  room: RoomConfig;
  showWalls: boolean;
  clipPlanes: THREE.Plane[];
  theme?: 'dark' | 'light';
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

  const isLight = theme === 'light';
  const rearWallHex = room.wallColor || (isLight ? '#D4DBE6' : '#1F2735');
  const sideWallHex = useMemo(() => {
    const c = new THREE.Color(rearWallHex);
    c.offsetHSL(0, 0, isLight ? -0.035 : -0.03);
    return `#${c.getHexString()}`;
  }, [rearWallHex, isLight]);
  const floorHex = room.floorColor || (isLight ? '#E6EBF2' : '#131822');

  const floorRef = useRef<THREE.Mesh>(null);
  const rearWallRef = useRef<THREE.Mesh>(null);
  const leftWallRef = useRef<THREE.Mesh>(null);
  const rightWallRef = useRef<THREE.Mesh>(null);

  // Auto-hide floor & walls when camera orbits underneath or outside behind them
  // so 360° free inspection (rear panels, bottom plinth, under-cabinet joinery) is never blocked
  useFrame(({camera}) => {
    if (floorRef.current) {
      floorRef.current.visible = camera.position.y >= -0.015;
    }
    if (rearWallRef.current) {
      rearWallRef.current.visible = camera.position.z >= -rd / 2 - 0.01;
    }
    if (leftWallRef.current) {
      leftWallRef.current.visible = camera.position.x >= -rw / 2 - 0.01;
    }
    if (rightWallRef.current) {
      rightWallRef.current.visible = camera.position.x <= rw / 2 + 0.01;
    }
  });

  return (
    <group>
      {/* Clean Matte Dark Studio Architectural Floor Slab (top flush at y = 0, auto-hides from underside) */}
      <mesh
        ref={floorRef}
        position={[0, -0.01, 0]}
        receiveShadow={!IS_SOFTWARE_GL}
      >
        <boxGeometry args={[rw, 0.02, rd]} />
        <meshStandardMaterial
          color={floorHex}
          roughness={0.88}
          metalness={0.05}
          clippingPlanes={clipPlanes}
        />
        <Edges color="#475569" opacity={0.45} transparent />
      </mesh>

      {/* SketchUp-style Subtle RGB Room Origin Axes at rear-left floor corner */}
      <group position={[-rw / 2, 0.003, -rd / 2]}>
        <Line points={[[0, 0, 0], [rw + 0.25, 0, 0]]} color="#DC2626" lineWidth={1.6} />
        <Line points={[[0, 0, 0], [0, 0, rd + 0.25]]} color="#16A34A" lineWidth={1.6} />
        <Line points={[[0, 0, 0], [0, Math.min(wallH, 1.4), 0]]} color="#2563EB" lineWidth={1.4} />
      </group>

      {renderWalls && (
        <>
          {/* Rear Wall */}
          <mesh
            ref={rearWallRef}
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
              color={rearWallHex}
              roughness={0.9}
              metalness={0.02}
              clippingPlanes={clipPlanes}
              side={THREE.DoubleSide}
            />
            <Edges color="#475569" opacity={0.65} transparent />
          </mesh>

          {/* Left Wall */}
          {hasLeftWall && (
            <mesh
              ref={leftWallRef}
              position={[-rw / 2 - wallT / 2, wallH / 2, 0]}
              receiveShadow={!IS_SOFTWARE_GL}
            >
              <boxGeometry args={[wallT, wallH, rd]} />
              <meshStandardMaterial
                color={sideWallHex}
                roughness={0.9}
                metalness={0.02}
                clippingPlanes={clipPlanes}
                side={THREE.DoubleSide}
              />
              <Edges color="#475569" opacity={0.65} transparent />
            </mesh>
          )}

          {/* Right Wall */}
          {hasRightWall && (
            <mesh
              ref={rightWallRef}
              position={[rw / 2 + wallT / 2, wallH / 2, 0]}
              receiveShadow={!IS_SOFTWARE_GL}
            >
              <boxGeometry args={[wallT, wallH, rd]} />
              <meshStandardMaterial
                color={sideWallHex}
                roughness={0.9}
                metalness={0.02}
                clippingPlanes={clipPlanes}
                side={THREE.DoubleSide}
              />
              <Edges color="#475569" opacity={0.65} transparent />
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
    case 'door_sliding':
      return [0, 0, s * 1.35];
    case 'corner_filler':
    case 'scribe_filler':
      return [0, 0, s * 1.2];
    case 'door_stopper':
      return [0, 0, s * 0.75];
    case 'drawer_front':
      return [0, 0, s * 1.5];
    case 'drawer_side':
    case 'drawer_back':
    case 'drawer_inner_front':
    case 'drawer_bottom':
      return [0, 0, s * 0.85];
    case 'drawer_spacer':
      return [0, 0, s * 0.55];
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
  onClickPanel: (panelId: string, moduleId: string, additive?: boolean) => void;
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
  const posAttr = geom.getAttribute('position');
  if (!posAttr || posAttr.count === 0) {
    geom.dispose();
    return null;
  }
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
  const isSlidingDoor = panel.animation?.kind === 'door_sliding';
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
    } else if (isSlidingDoor) {
      const slideX =
        (panel.animation?.slideDistanceX ?? 0) * MM * progressRef.current;
      g.position.set(
        panel.localPosition.x * MM + ex + slideX,
        panel.localPosition.y * MM + ey,
        panel.localPosition.z * MM + ez,
      );
      g.rotation.set(0, 0, 0);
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
    panel.role === 'door_sliding' ||
    panel.role === 'drawer_front';

  const handleStyle = panel.handleStyle ?? 'bar';
  const doorStyle = panel.doorStyle ?? 'flat';
  const isGlassDoor =
    isOperableFront &&
    panel.role !== 'drawer_front' &&
    doorStyle === 'glass_alu' &&
    !xrayMode;
  const isShakerFront = isOperableFront && doorStyle === 'shaker' && !xrayMode;
  const isFlutedFront = isOperableFront && doorStyle === 'fluted' && !xrayMode;
  const isLouverFront =
    isOperableFront &&
    panel.role !== 'drawer_front' &&
    doorStyle === 'louver' &&
    !xrayMode;
  const isBevel45Front =
    isOperableFront && doorStyle === 'bevel_45' && !xrayMode;

  const sx = panel.size3D.x * MM;
  const sy = panel.size3D.y * MM;
  const sz = panel.size3D.z * MM;

  const handlePosMode = panel.handlePosition ?? 'auto';
  const handleOrientMode = panel.handleOrientation ?? 'auto';
  const handleEdgeOffMm = Math.max(
    14,
    Math.min(120, panel.handleEdgeOffsetMm ?? 32),
  );

  const isHandleHorizontal = useMemo(() => {
    if (handleOrientMode === 'horizontal') return true;
    if (handleOrientMode === 'vertical') return false;
    if (
      panel.role === 'drawer_front' ||
      panel.role === 'door_flip_up' ||
      handlePosMode === 'top_center' ||
      handlePosMode === 'bottom_center'
    ) {
      return true;
    }
    return false;
  }, [handleOrientMode, handlePosMode, panel.role]);

  const handleSize: [number, number, number] = useMemo(() => {
    if (isHandleHorizontal) {
      return [Math.min(0.15, Math.max(0.055, sx * 0.48)), 0.012, 0.016];
    }
    return [0.012, Math.min(0.15, Math.max(0.06, sy * 0.42)), 0.016];
  }, [isHandleHorizontal, sx, sy]);

  const handlePos: [number, number, number] = useMemo(() => {
    const zFront = (panel.size3D.z / 2 + 12) * MM;
    const wMm = panel.size3D.x;
    const hMm = panel.size3D.y;
    const hLenXMm = handleSize[0] / MM;
    const hLenYMm = handleSize[1] / MM;
    const clampX = (xMm: number) => {
      const lim = Math.max(0, wMm / 2 - hLenXMm / 2 - 8);
      return Math.max(-lim, Math.min(lim, xMm)) * MM;
    };
    const clampY = (yMm: number) => {
      const lim = Math.max(0, hMm / 2 - hLenYMm / 2 - 8);
      return Math.max(-lim, Math.min(lim, yMm)) * MM;
    };

    const isDoorLeft = panel.role === 'door_left';
    const isDoorRight =
      panel.role === 'door_right' || panel.role === 'door_sliding';
    const openSideXMm = isDoorLeft
      ? wMm / 2 - handleEdgeOffMm - (isHandleHorizontal ? hLenXMm / 2 - 10 : 0)
      : isDoorRight
        ? -wMm / 2 +
          handleEdgeOffMm +
          (isHandleHorizontal ? hLenXMm / 2 - 10 : 0)
        : 0;

    const topYMm =
      hMm / 2 - handleEdgeOffMm - (isHandleHorizontal ? 0 : hLenYMm / 2 - 10);
    const botYMm =
      -hMm / 2 + handleEdgeOffMm + (isHandleHorizontal ? 0 : hLenYMm / 2 - 10);

    switch (handlePosMode) {
      case 'top_edge':
        return [clampX(openSideXMm), clampY(topYMm), zFront];
      case 'middle':
        return [clampX(openSideXMm), 0, zFront];
      case 'bottom_edge':
        return [clampX(openSideXMm), clampY(botYMm), zFront];
      case 'top_center':
        return [0, clampY(hMm / 2 - handleEdgeOffMm), zFront];
      case 'bottom_center':
        return [0, clampY(-hMm / 2 + handleEdgeOffMm), zFront];
      case 'center':
        return [0, 0, zFront];
      case 'auto':
      default:
        if (isDoorLeft || isDoorRight) {
          return [clampX(openSideXMm), 0, zFront];
        }
        if (panel.role === 'door_flip_up') {
          return [0, clampY(-hMm / 2 + handleEdgeOffMm), zFront];
        }
        return [0, clampY(hMm / 2 - handleEdgeOffMm), zFront];
    }
  }, [
    panel.role,
    panel.size3D.x,
    panel.size3D.y,
    panel.size3D.z,
    handlePosMode,
    handleEdgeOffMm,
    handleSize,
    isHandleHorizontal,
  ]);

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
            const additive = Boolean(
              e.nativeEvent.ctrlKey ||
                e.nativeEvent.metaKey ||
                e.nativeEvent.shiftKey,
            );
            onClickPanel(panel.id, panel.moduleId, additive);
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
          key="custom-mesh"
          position={baseOffset}
          geometry={customGeom}
          material={activeMat}
          castShadow={!IS_SOFTWARE_GL && !xrayMode}
          receiveShadow={!IS_SOFTWARE_GL}
          onClick={(e) => {
            e.stopPropagation();
            const additive = Boolean(
              e.nativeEvent.ctrlKey ||
                e.nativeEvent.metaKey ||
                e.nativeEvent.shiftKey,
            );
            onClickPanel(panel.id, panel.moduleId, additive);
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
          key="box-mesh"
          position={baseOffset}
          material={activeMat}
          castShadow={!IS_SOFTWARE_GL && !xrayMode}
          receiveShadow={!IS_SOFTWARE_GL}
          onClick={(e) => {
            e.stopPropagation();
            const additive = Boolean(
              e.nativeEvent.ctrlKey ||
                e.nativeEvent.metaKey ||
                e.nativeEvent.shiftKey,
            );
            onClickPanel(panel.id, panel.moduleId, additive);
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

      {/* Fluted / Nan sóng CNC vertical slatted relief */}
      {isFlutedFront && sx > 0.1 && sy > 0.08 && (() => {
        const ribCount = Math.max(5, Math.min(18, Math.round(sx / 0.026)));
        const stepX = (sx - 0.014) / ribCount;
        const ribW = Math.max(0.006, stepX * 0.56);
        return (
          <group
            position={[
              baseOffset[0],
              baseOffset[1],
              baseOffset[2] + sz / 2 + 0.0025,
            ]}
          >
            {Array.from({length: ribCount}).map((_, rIdx) => {
              const rx = -sx / 2 + 0.007 + stepX * (rIdx + 0.5);
              return (
                <mesh key={rIdx} position={[rx, 0, 0]} material={activeMat}>
                  <boxGeometry args={[ribW, Math.max(0.04, sy - 0.012), 0.0045]} />
                  <Edges color="#334155" opacity={0.28} transparent />
                </mesh>
              );
            })}
          </group>
        );
      })()}

      {/* Louver / Nan chớp thoáng khí frame + angled horizontal blades */}
      {isLouverFront && sx > 0.14 && sy > 0.16 && (() => {
        const innerW = Math.max(0.04, sx - shakerRailW * 2);
        const innerH = Math.max(0.05, sy - shakerRailW * 2);
        const bladeCount = Math.max(4, Math.min(14, Math.round(innerH / 0.036)));
        const stepY = innerH / bladeCount;
        return (
          <group
            position={[
              baseOffset[0],
              baseOffset[1],
              baseOffset[2] + sz / 2 + 0.003,
            ]}
          >
            {[
              {pos: [0, sy / 2 - shakerRailW / 2, 0], size: [sx - 0.002, shakerRailW, 0.005]},
              {pos: [0, -sy / 2 + shakerRailW / 2, 0], size: [sx - 0.002, shakerRailW, 0.005]},
              {pos: [-sx / 2 + shakerRailW / 2, 0, 0], size: [shakerRailW, innerH, 0.005]},
              {pos: [sx / 2 - shakerRailW / 2, 0, 0], size: [shakerRailW, innerH, 0.005]},
            ].map((rail, idx) => (
              <mesh
                key={`lr_${idx}`}
                position={rail.pos as [number, number, number]}
                material={activeMat}
              >
                <boxGeometry args={rail.size as [number, number, number]} />
                <Edges color="#475569" opacity={0.3} transparent />
              </mesh>
            ))}
            {Array.from({length: bladeCount}).map((_, bIdx) => {
              const by = -innerH / 2 + stepY * (bIdx + 0.5);
              return (
                <mesh
                  key={`lb_${bIdx}`}
                  position={[0, by, 0.001]}
                  rotation={[0.45, 0, 0]}
                  material={activeMat}
                >
                  <boxGeometry args={[innerW, Math.max(0.012, stepY * 0.65), 0.004]} />
                  <Edges color="#334155" opacity={0.35} transparent />
                </mesh>
              );
            })}
          </group>
        );
      })()}

      {/* Bevel 45° Chamfered Handleless Edge Strip (directional: top / bottom / left / right / top_bottom) */}
      {isBevel45Front && (() => {
        const bevelEdge =
          panel.bevel45Info?.edge ??
          (panel.role === 'door_flip_up' ? 'bottom' : 'top');
        const bevelRad = (((panel.bevel45Info?.angleDeg ?? 45) * Math.PI) / 180) * 0.72;
        const stripW = Math.min(0.022, Math.max(0.012, sz * 1.05));
        const strips: {
          key: string;
          pos: [number, number, number];
          rot: [number, number, number];
          size: [number, number, number];
        }[] = [];

        if (bevelEdge === 'top' || bevelEdge === 'top_bottom') {
          strips.push({
            key: 'b_top',
            pos: [baseOffset[0], baseOffset[1] + sy / 2 - stripW * 0.55, baseOffset[2] + sz / 2 + 0.0018],
            rot: [bevelRad, 0, 0],
            size: [Math.max(0.05, sx - 0.004), stripW, 0.004],
          });
        }
        if (bevelEdge === 'bottom' || bevelEdge === 'top_bottom') {
          strips.push({
            key: 'b_bot',
            pos: [baseOffset[0], baseOffset[1] - sy / 2 + stripW * 0.55, baseOffset[2] + sz / 2 + 0.0018],
            rot: [-bevelRad, 0, 0],
            size: [Math.max(0.05, sx - 0.004), stripW, 0.004],
          });
        }
        if (bevelEdge === 'left') {
          strips.push({
            key: 'b_left',
            pos: [baseOffset[0] - sx / 2 + stripW * 0.55, baseOffset[1], baseOffset[2] + sz / 2 + 0.0018],
            rot: [0, bevelRad, 0],
            size: [stripW, Math.max(0.05, sy - 0.004), 0.004],
          });
        }
        if (bevelEdge === 'right') {
          strips.push({
            key: 'b_right',
            pos: [baseOffset[0] + sx / 2 - stripW * 0.55, baseOffset[1], baseOffset[2] + sz / 2 + 0.0018],
            rot: [0, -bevelRad, 0],
            size: [stripW, Math.max(0.05, sy - 0.004), 0.004],
          });
        }

        return (
          <group>
            {strips.map((st) => (
              <mesh key={st.key} position={st.pos} rotation={st.rot}>
                <boxGeometry args={st.size} />
                <meshStandardMaterial
                  color="#334155"
                  roughness={0.44}
                  metalness={0.22}
                  clippingPlanes={clipPlanes}
                />
              </mesh>
            ))}
          </group>
        );
      })()}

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

      {isOperableFront &&
        !xrayMode &&
        handleStyle === 'j_pull' &&
        (() => {
          const isVerticalJPull =
            (panel.role === 'door_left' ||
              panel.role === 'door_right' ||
              panel.role === 'door_sliding') &&
            (handlePosMode === 'middle' || handleOrientMode === 'vertical');
          const isBottomJPull =
            handlePosMode === 'bottom_edge' ||
            handlePosMode === 'bottom_center' ||
            (handlePosMode === 'auto' && panel.role === 'door_flip_up');
          const jpPos: [number, number, number] = isVerticalJPull
            ? [
                baseOffset[0] +
                  (panel.role === 'door_left' ? sx / 2 - 0.008 : -sx / 2 + 0.008),
                baseOffset[1],
                baseOffset[2] + sz / 2 + 0.002,
              ]
            : [
                baseOffset[0],
                baseOffset[1] +
                  (isBottomJPull ? -sy / 2 + 0.008 : sy / 2 - 0.008),
                baseOffset[2] + sz / 2 + 0.002,
              ];
          const jpSize: [number, number, number] = isVerticalJPull
            ? [0.012, Math.max(0.08, sy - 0.02), 0.004]
            : [Math.max(0.08, sx - 0.02), 0.012, 0.004];
          return (
            <mesh position={jpPos}>
              <boxGeometry args={jpSize} />
              <meshStandardMaterial
                color="#475569"
                metalness={0.6}
                roughness={0.35}
                clippingPlanes={clipPlanes}
              />
            </mesh>
          );
        })()}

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
  allModules: CabinetModule[];
  room: RoomConfig;
  panels: Panel[];
  accessories: ModuleAccessory3D[];
  ops: MachiningOp[];
  isActiveModule: boolean;
  isAlignReference: boolean;
  selectionMode: SelectionMode;
  moveMode: boolean;
  snapConfig: SnapConfig;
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
  selectedPanelIds?: string[];
  hiddenPanelIds?: Set<string>;
  errorPanelIds: Set<string>;
  clipPlanes: THREE.Plane[];
  sectionEnabled: boolean;
  onClickPanel: (panelId: string, moduleId: string, additive?: boolean) => void;
  onDoubleClickPanel: (panelId: string, moduleId: string) => void;
  onMoveModule: (moduleId: string, nextOffsetX: number, nextElevationY: number, nextOffsetZ: number) => void;
  onActiveGuidesChange: (guides: SnapGuide3D[]) => void;
  liveDragOriginRef: React.MutableRefObject<{
    moduleId: string;
    dx: number;
    dy: number;
    dz: number;
  } | null>;
}

function ModuleGroup3D({
  mod,
  allModules,
  room,
  panels,
  accessories,
  ops,
  isActiveModule,
  isAlignReference,
  selectionMode,
  moveMode,
  snapConfig,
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
  selectedPanelIds,
  hiddenPanelIds,
  errorPanelIds,
  clipPlanes,
  sectionEnabled,
  onClickPanel,
  onDoubleClickPanel,
  onMoveModule,
  onActiveGuidesChange,
  liveDragOriginRef,
}: ModuleGroup3DProps) {
  const {gl} = useThree();
  const maxAniso = gl.capabilities.getMaxAnisotropy();
  const [groupNode, setGroupNode] = useState<THREE.Group | null>(null);
  const lastSnapResultRef = useRef<{
    offsetX: number;
    elevationY: number;
    offsetZ: number;
  } | null>(null);
  const isSnappingRef = useRef(false);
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
    () =>
      panels.filter(
        (p) =>
          isPanelVisible(p.role, partVisibility) &&
          !(hiddenPanelIds && hiddenPanelIds.has(p.id)),
      ),
    [panels, partVisibility, hiddenPanelIds],
  );
  const visiblePanelIds = useMemo(
    () => new Set(visiblePanels.map((p) => p.id)),
    [visiblePanels],
  );
  const isEntireModuleHidden = panels.length > 0 && visiblePanels.length === 0;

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

  // LED grooves are architectural features — always visible on visible panels
  const ledGrooves = useMemo(
    () =>
      ops.filter(
        (o) => o.kind === 'led_groove' && visiblePanelIds.has(o.panelId),
      ),
    [ops, visiblePanelIds],
  );

  const panelsById = useMemo(
    () => new Map(panels.map((p) => [p.id, p])),
    [panels],
  );

  const wM = config.width * MM;
  const hM = config.height * MM;
  const dM = config.depth * MM;

  const showGizmo = isActiveModule && moveMode;

  const handleGizmoObjectChange = () => {
    if (!groupNode || isSnappingRef.current) return;
    isSnappingRef.current = true;
    try {
      const res = solveMagneticSnap(
        mod,
        {
          x: groupNode.position.x / MM,
          y: groupNode.position.y / MM,
          z: groupNode.position.z / MM,
        },
        allModules,
        room,
        snapConfig,
      );
      groupNode.position.set(
        res.worldXMm * MM,
        res.worldYMm * MM,
        res.worldZMm * MM,
      );
      lastSnapResultRef.current = {
        offsetX: res.offsetX,
        elevationY: res.elevationY,
        offsetZ: res.offsetZ,
      };
      liveDragOriginRef.current = {
        moduleId: mod.id,
        dx: (res.worldXMm - originWorld.x) * MM,
        dy: (res.worldYMm - originWorld.y) * MM,
        dz: (res.worldZMm - originWorld.z) * MM,
      };
      onActiveGuidesChange(res.guides);
    } finally {
      isSnappingRef.current = false;
    }
  };

  const commitDragPosition = () => {
    if (!groupNode) return;
    const res =
      lastSnapResultRef.current ??
      solveMagneticSnap(
        mod,
        {
          x: groupNode.position.x / MM,
          y: groupNode.position.y / MM,
          z: groupNode.position.z / MM,
        },
        allModules,
        room,
        snapConfig,
      );
    lastSnapResultRef.current = null;
    liveDragOriginRef.current = null;
    onActiveGuidesChange([]);
    onMoveModule(mod.id, res.offsetX, res.elevationY, res.offsetZ);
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
          const isPanelSelected =
            (selectedPanelIds && selectedPanelIds.length > 0
              ? selectedPanelIds.includes(panel.id)
              : false) ||
            (selectionMode === 'panel' && selectedPanelId === panel.id);

          return (
            <ModulePanelMesh
              key={panel.id}
              panel={panel}
              material={mat}
              selectedMaterial={panelMaterialMap.selectedMat}
              isSelected={isPanelSelected}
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

        {/* Recessed LED Aluminum-Profile Grooves (always visible on panels) */}
        {ledGrooves.map((op) => {
          const panel = panelsById.get(op.panelId);
          const [ex, ey, ez] = panel ? getExplodeOffset(panel, explodeAmount) : [0, 0, 0];
          const sz = op.grooveSize3D ?? {x: 17, y: 8, z: 400};
          const n = op.localNormal;
          const isNormalX = Math.abs(n.x) > 0.5;
          const isNormalY = Math.abs(n.y) > 0.5;
          const isNormalZ = !isNormalX && !isNormalY;

          // Diffuser strip sits flush at the open mouth of the aluminum channel
          const stripThickMm = 1.6;
          const diffuserShift = {
            x: isNormalX ? Math.sign(n.x) * (sz.x / 2 - stripThickMm / 2 + 0.25) : 0,
            y: isNormalY ? Math.sign(n.y) * (sz.y / 2 - stripThickMm / 2 + 0.25) : 0,
            z: isNormalZ ? Math.sign(n.z) * (sz.z / 2 - stripThickMm / 2 + 0.25) : 0,
          };
          const diffScale = 0.68;
          const diffSize = {
            x: isNormalX ? stripThickMm : sz.x * (sz.x <= op.diameter + 1 ? diffScale : 0.995),
            y: isNormalY ? stripThickMm : sz.y * (sz.y <= op.diameter + 1 ? diffScale : 0.995),
            z: isNormalZ ? stripThickMm : sz.z * (sz.z <= op.diameter + 1 ? diffScale : 0.995),
          };
          const px = op.localPos.x * MM + ex;
          const py = op.localPos.y * MM + ey;
          const pz = op.localPos.z * MM + ez;
          return (
            <group key={op.id} position={[px, py, pz]}>
              {/* Dark anodized aluminum LED channel housing */}
              <mesh>
                <boxGeometry args={[sz.x * MM, sz.y * MM, sz.z * MM]} />
                <meshStandardMaterial
                  color="#1E293B"
                  metalness={0.65}
                  roughness={0.35}
                  clippingPlanes={clipPlanes}
                />
              </mesh>
              {/* Warm-white / amber LED diffuser strip */}
              <mesh
                position={[
                  diffuserShift.x * MM,
                  diffuserShift.y * MM,
                  diffuserShift.z * MM,
                ]}
              >
                <boxGeometry
                  args={[diffSize.x * MM, diffSize.y * MM, diffSize.z * MM]}
                />
                <meshStandardMaterial
                  color="#FEF3C7"
                  emissive="#F59E0B"
                  emissiveIntensity={0.85}
                  roughness={0.2}
                  clippingPlanes={clipPlanes}
                />
              </mesh>
            </group>
          );
        })}

        {/* 3D Architectural Accessories (Hanging Rods, Gola Rails, ABS Legs, Stone Countertop, Oven Frame) */}
        {!xrayMode &&
          !isEntireModuleHidden &&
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

        {/* Empty Frame (Khung trống) Visible Wireframe Cage when module has 0 panels */}
        {panels.length === 0 && (
          <mesh
            position={[0, hM / 2, 0]}
            onClick={(e) => {
              e.stopPropagation();
              onClickPanel(`__empty_${mod.id}`, mod.id);
            }}
          >
            <boxGeometry args={[wM, hM, dM]} />
            <meshBasicMaterial
              color="#3B82F6"
              transparent
              opacity={isActiveModule ? 0.1 : 0.05}
              depthWrite={false}
              clippingPlanes={clipPlanes}
            />
            <Edges
              scale={1}
              color={isActiveModule ? '#2563EB' : '#64748B'}
              opacity={0.9}
              transparent
            />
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

        {/* Align Reference Module Highlight Wireframe */}
        {isAlignReference && !isActiveModule && (
          <mesh position={[0, hM / 2, 0]}>
            <boxGeometry args={[wM + 0.018, hM + 0.018, dM + 0.018]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            <Edges scale={1} color="#059669" opacity={0.95} transparent />
          </mesh>
        )}

        {/* Live 3D CAD Dimension Leader Lines (MelaminaPRO Cotas) on Active Module */}
        {isActiveModule && showDimensions3D && !hideHtmlOverlays && (
          <group>
            {/* Width Dimension */}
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

            {/* Height Dimension */}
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

            {/* Depth Dimension */}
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
          </group>
        )}
      </group>

      {showGizmo && groupNode && (
        <TransformControls
          object={groupNode}
          mode="translate"
          translationSnap={
            snapConfig.enabled ? null : Math.max(1, snapConfig.gridStepMm) * MM
          }
          size={0.75}
          onObjectChange={handleGizmoObjectChange}
          onMouseUp={commitDragPosition}
        />
      )}
    </>
  );
}

/**
 * Live 3D Magnetic Alignment Guide Lines rendered while dragging a module with OSNAP active
 */
function SnapGuides3D({guides}: {guides: SnapGuide3D[]}) {
  if (guides.length === 0) return null;

  return (
    <group>
      {guides.map((g) => {
        const p1: [number, number, number] = [
          g.fromMm.x * MM,
          g.fromMm.y * MM,
          g.fromMm.z * MM,
        ];
        const p2: [number, number, number] = [
          g.toMm.x * MM,
          g.toMm.y * MM,
          g.toMm.z * MM,
        ];
        return (
          <Line
            key={g.id}
            points={[p1, p2]}
            color={g.colorHex}
            lineWidth={2}
            dashed
            dashSize={0.045}
            gapSize={0.025}
          />
        );
      })}
    </group>
  );
}

/**
 * Interactive 2-Click CAD Object Snap (Truy bắt điểm 2-chạm: Điểm gốc -> Điểm đích)
 * Displays color-coded 3D OSNAP markers (Corner=Emerald cube, Midpoint=Cyan octahedron, Center=Amber sphere, Wall=Indigo ring),
 * live distance vector, and translucent destination ghost wireframe before confirming.
 */
function ObjectSnap3DOverlay({
  activeModule,
  modules,
  room,
  snapConfig,
  sourcePoint,
  onSelectSourcePoint,
  onSnapToTargetPoint,
  onHoverPointChange,
}: {
  activeModule: CabinetModule;
  modules: CabinetModule[];
  room: RoomConfig;
  snapConfig: SnapConfig;
  sourcePoint: SnapPoint3D | null;
  onSelectSourcePoint: (pt: SnapPoint3D) => void;
  onSnapToTargetPoint: (pt: SnapPoint3D) => void;
  onHoverPointChange: (pt: SnapPoint3D | null) => void;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const visiblePoints = useMemo<SnapPoint3D[]>(() => {
    if (!sourcePoint) {
      // Step 1: pick a source point on the active module
      return extractModuleSnapPoints(activeModule, room, snapConfig);
    }
    // Step 2: pick a target point on any OTHER module or room walls
    const pts: SnapPoint3D[] = [];
    for (const m of modules) {
      if (m.id === activeModule.id) continue;
      pts.push(...extractModuleSnapPoints(m, room, snapConfig));
    }
    pts.push(...extractRoomSnapPoints(room, snapConfig));
    return pts;
  }, [activeModule, modules, room, snapConfig, sourcePoint]);

  const hoveredPoint = useMemo(
    () => visiblePoints.find((p) => p.id === hoveredId) ?? null,
    [visiblePoints, hoveredId],
  );

  useEffect(() => {
    onHoverPointChange(hoveredPoint);
  }, [hoveredPoint, onHoverPointChange]);

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'default';
      onHoverPointChange(null);
    };
  }, [onHoverPointChange]);

  // Destination ghost preview during Step 2 hover
  const ghostPreview = useMemo(() => {
    if (!sourcePoint || !hoveredPoint) return null;
    const move = computePointToPointMove(
      activeModule,
      sourcePoint,
      hoveredPoint,
      snapConfig.axisLock,
      room,
    );
    const {spanX, spanY, spanZ} = getModuleSpans(activeModule);
    const worldCenterX = (-room.width / 2 + move.offsetX + spanX / 2) * MM;
    const worldCenterY = (move.elevationY + spanY / 2) * MM;
    const worldCenterZ = (-room.depth / 2 + move.offsetZ + spanZ / 2) * MM;
    return {
      center: [worldCenterX, worldCenterY, worldCenterZ] as [number, number, number],
      size: [spanX * MM, spanY * MM, spanZ * MM] as [number, number, number],
      delta: move.delta,
    };
  }, [activeModule, sourcePoint, hoveredPoint, snapConfig.axisLock, room]);

  const getMarkerColor = (kind: SnapPoint3D['kind'], isHovered: boolean) => {
    if (isHovered) return '#2563EB';
    switch (kind) {
      case 'corner':
        return '#10B981';
      case 'midpoint':
        return '#06B6D4';
      case 'center':
        return '#F59E0B';
      case 'wall':
        return '#6366F1';
    }
  };

  return (
    <group>
      {/* Locked Source Point (Step 2) */}
      {sourcePoint && (
        <group
          position={[
            sourcePoint.worldMm.x * MM,
            sourcePoint.worldMm.y * MM,
            sourcePoint.worldMm.z * MM,
          ]}
        >
          <mesh renderOrder={30}>
            <sphereGeometry args={[0.024, 16, 16]} />
            <meshBasicMaterial color="#EA580C" depthTest={false} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={30}>
            <ringGeometry args={[0.032, 0.044, 24]} />
            <meshBasicMaterial
              color="#EA580C"
              side={THREE.DoubleSide}
              depthTest={false}
            />
          </mesh>
        </group>
      )}

      {/* Interactive OSNAP Candidate Markers */}
      {visiblePoints.map((pt) => {
        const isHovered = hoveredId === pt.id;
        const color = getMarkerColor(pt.kind, isHovered);
        const s = isHovered ? 1.55 : 1.0;

        return (
          <group
            key={pt.id}
            position={[pt.worldMm.x * MM, pt.worldMm.y * MM, pt.worldMm.z * MM]}
          >
            {/* Larger invisible hit sphere for effortless CAD clicking */}
            <mesh
              onPointerOver={(e) => {
                e.stopPropagation();
                setHoveredId(pt.id);
                document.body.style.cursor = 'crosshair';
              }}
              onPointerOut={(e) => {
                e.stopPropagation();
                setHoveredId((cur) => (cur === pt.id ? null : cur));
                document.body.style.cursor = 'default';
              }}
              onClick={(e) => {
                e.stopPropagation();
                document.body.style.cursor = 'default';
                if (!sourcePoint) {
                  onSelectSourcePoint(pt);
                } else {
                  onSnapToTargetPoint(pt);
                }
              }}
            >
              <sphereGeometry args={[0.045, 10, 10]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>

            {/* Crisp geometric OSNAP symbol */}
            <mesh scale={s} renderOrder={25}>
              {pt.kind === 'corner' ? (
                <boxGeometry args={[0.026, 0.026, 0.026]} />
              ) : pt.kind === 'midpoint' ? (
                <octahedronGeometry args={[0.02, 0]} />
              ) : pt.kind === 'center' ? (
                <sphereGeometry args={[0.017, 14, 14]} />
              ) : (
                <torusGeometry args={[0.024, 0.006, 10, 20]} />
              )}
              <meshBasicMaterial
                color={color}
                depthTest={false}
                transparent
                opacity={isHovered ? 1 : 0.88}
              />
            </mesh>
          </group>
        );
      })}

      {/* Live Snap Vector + Ghost Destination Box (Step 2 hover) */}
      {sourcePoint && hoveredPoint && ghostPreview && (
        <group>
          <Line
            points={[
              [
                sourcePoint.worldMm.x * MM,
                sourcePoint.worldMm.y * MM,
                sourcePoint.worldMm.z * MM,
              ],
              [
                hoveredPoint.worldMm.x * MM,
                hoveredPoint.worldMm.y * MM,
                hoveredPoint.worldMm.z * MM,
              ],
            ]}
            color="#2563EB"
            lineWidth={2.5}
            dashed
            dashSize={0.05}
            gapSize={0.025}
          />
          <mesh position={ghostPreview.center} renderOrder={22}>
            <boxGeometry args={ghostPreview.size} />
            <meshBasicMaterial
              color="#3B82F6"
              transparent
              opacity={0.14}
              depthWrite={false}
            />
            <Edges color="#1D4ED8" opacity={0.95} transparent />
          </mesh>
        </group>
      )}
    </group>
  );
}

/**
 * Single Global InstancedMesh for ALL stationary CNC holes across ALL visible panels
 */
function SystemInstancedDrillHoles({
  ops,
  visibility,
  partVisibility,
  hiddenPanelIds,
  explodeAmount,
  panelsById,
  clipPlanes,
}: {
  ops: MachiningOp[];
  visibility: JoineryVisibility;
  partVisibility: PartVisibility;
  hiddenPanelIds?: Set<string>;
  explodeAmount: number;
  panelsById: Map<string, Panel>;
  clipPlanes: THREE.Plane[];
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const explodeRef = useRef(explodeAmount);

  const visibleHoles = useMemo(() => {
    return ops.filter((op) => {
      if (
        op.kind === 'back_groove' ||
        op.kind === 'led_groove' ||
        op.kind === 'hinge_cup'
      ) {
        return false;
      }
      if (hiddenPanelIds && hiddenPanelIds.has(op.panelId)) return false;
      const p = panelsById.get(op.panelId);
      if (p && !isPanelVisible(p.role, partVisibility)) return false;
      if (op.kind === 'cam_housing' || op.kind === 'cam_bolt') return visibility.cam;
      if (op.kind === 'dowel') return visibility.dowel;
      if (op.kind === 'hinge_plate') return visibility.hinge;
      if (op.kind === 'slide_hole') return visibility.slide;
      return visibility.other;
    });
  }, [ops, visibility, partVisibility, hiddenPanelIds, panelsById]);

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
  snapConfig?: SnapConfig;
  pointSnapMode?: boolean;
  pointSnapSource?: SnapPoint3D | null;
  onSelectPointSnapSource?: (pt: SnapPoint3D) => void;
  onSnapToTargetPoint?: (pt: SnapPoint3D) => void;
  alignReferenceId?: string | null;
  openDoors: boolean;
  explodeAmount: number;
  xrayMode: boolean;
  showJoinery: boolean;
  showEdgeBanding3D: boolean;
  showDimensions3D: boolean;
  hideHtmlOverlays?: boolean;
  isolatedStudio?: boolean;
  theme?: 'dark' | 'light';
  joineryVisibility: JoineryVisibility;
  selectedPanelId: string | null;
  selectedPanelIds?: string[];
  hiddenPanelIds?: Set<string>;
  navTool?: ViewportNavTool;
  errorPanelIds: Set<string>;
  cameraView: CameraViewId;
  presetTick: number;
  onClickPanel: (panelId: string, moduleId: string, additive?: boolean) => void;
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
  const modulesGroupRef = useRef<THREE.Group | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [activeSnapGuides, setActiveSnapGuides] = useState<SnapGuide3D[]>([]);
  const [hoveredSnapPoint, setHoveredSnapPoint] = useState<SnapPoint3D | null>(null);
  const labelDomNodesRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const liveDragOriginRef = useRef<{
    moduleId: string;
    dx: number;
    dy: number;
    dz: number;
  } | null>(null);
  const effectiveSnapConfig = props.snapConfig ?? DEFAULT_SNAP_CONFIG;
  const activeModule = useMemo(
    () =>
      props.modules.find((m) => m.id === props.activeModuleId) ??
      props.modules[0],
    [props.modules, props.activeModuleId],
  );

  // Build React-native 2D screen-space projected labels (replaces Drei <Html>)
  const overlayLabels = useMemo<OverlayLabel3D[]>(() => {
    if (props.hideHtmlOverlays) return [];
    const items: OverlayLabel3D[] = [];

    // 1. Live 3D CAD W/H/D Dimensions on active module
    if (activeModule && props.showDimensions3D) {
      const origin = computeModuleWorldOrigin(activeModule, props.room);
      const rotRad = (activeModule.rotationY * Math.PI) / 180;
      const cos = Math.cos(rotRad);
      const sin = Math.sin(rotRad);
      const wM = activeModule.config.width * MM;
      const hM = activeModule.config.height * MM;
      const dM = activeModule.config.depth * MM;

      const toWorld = (lx: number, ly: number, lz: number): [number, number, number] => [
        origin.x * MM + lx * cos + lz * sin,
        origin.y * MM + ly,
        origin.z * MM - lx * sin + lz * cos,
      ];

      items.push(
        {
          id: 'dim-w',
          worldPos: toWorld(0, 0.014, dM / 2 + 0.22),
          text: `W ${activeModule.config.width}`,
          variant: 'dim-blue',
        },
        {
          id: 'dim-h',
          worldPos: toWorld(wM / 2 + 0.25, hM / 2, dM / 2 + 0.02),
          text: `H ${activeModule.config.height}`,
          variant: 'dim-blue',
        },
        {
          id: 'dim-d',
          worldPos: toWorld(wM / 2 + 0.1, hM + 0.16, 0),
          text: `D ${activeModule.config.depth}`,
          variant: 'dim-sky',
        },
      );
    }

    // 2. Live Magnetic Snap Guide Labels
    for (const g of activeSnapGuides) {
      items.push({
        id: `guide-${g.id}`,
        worldPos: [
          ((g.fromMm.x + g.toMm.x) / 2) * MM,
          ((g.fromMm.y + g.toMm.y) / 2) * MM + 0.06,
          ((g.fromMm.z + g.toMm.z) / 2) * MM,
        ],
        text: g.label,
        variant: 'snap-guide',
        colorHex: g.colorHex,
      });
    }

    // 3. Interactive 2-Click OSNAP Badges
    if (props.pointSnapMode && !props.isolatedStudio && activeModule) {
      const src = props.pointSnapSource ?? null;
      if (src) {
        items.push({
          id: 'osnap-source',
          worldPos: [
            src.worldMm.x * MM,
            src.worldMm.y * MM + 0.08,
            src.worldMm.z * MM,
          ],
          text: `Gốc: ${src.label}`,
          variant: 'snap-source',
        });
      }
      if (hoveredSnapPoint) {
        items.push({
          id: 'osnap-hover',
          worldPos: [
            hoveredSnapPoint.worldMm.x * MM,
            hoveredSnapPoint.worldMm.y * MM + 0.075,
            hoveredSnapPoint.worldMm.z * MM,
          ],
          text: hoveredSnapPoint.label,
          variant: 'snap-hover',
        });
      }
      if (src && hoveredSnapPoint) {
        const move = computePointToPointMove(
          activeModule,
          src,
          hoveredSnapPoint,
          effectiveSnapConfig.axisLock,
          props.room,
        );
        items.push({
          id: 'osnap-delta',
          worldPos: [
            ((src.worldMm.x + hoveredSnapPoint.worldMm.x) / 2) * MM,
            ((src.worldMm.y + hoveredSnapPoint.worldMm.y) / 2) * MM + 0.06,
            ((src.worldMm.z + hoveredSnapPoint.worldMm.z) / 2) * MM,
          ],
          text: `ΔX:${move.delta.x} · ΔY:${move.delta.y} · ΔZ:${move.delta.z} mm`,
          variant: 'snap-delta',
        });
      }
    }

    return items;
  }, [
    props.hideHtmlOverlays,
    props.showDimensions3D,
    props.room,
    props.pointSnapMode,
    props.isolatedStudio,
    props.pointSnapSource,
    activeModule,
    activeSnapGuides,
    hoveredSnapPoint,
    effectiveSnapConfig.axisLock,
  ]);

  const overlayLabelsRef = useRef<OverlayLabel3D[]>(overlayLabels);
  overlayLabelsRef.current = overlayLabels;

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
      <div className="flex h-full w-full items-center justify-center bg-[#0E1117] p-6 text-center">
        <div className="max-w-sm space-y-3 rounded-xl border border-white/10 bg-[#151821] p-6 shadow-2xl">
          <p className="text-sm font-semibold text-slate-100">
            Ngữ cảnh WebGL tạm ngắt
          </p>
          <p className="text-xs text-slate-400">
            Trình điều khiển đồ họa vừa đặt lại. Nhấn nút dưới để khôi phục khung nhìn 3D ngay lập tức.
          </p>
          <button
            type="button"
            onClick={() => setContextLost(false)}
            className="mt-1 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors"
          >
            Khôi phục khung nhìn 3D
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0E1117]">
      <Canvas
        shadows={!IS_SOFTWARE_GL}
        dpr={IS_SOFTWARE_GL ? 1 : [1, 2]}
        camera={{position: [2.2, 1.8, 3.0], fov: 36, near: 0.005, far: 80}}
        gl={{
          antialias: !IS_SOFTWARE_GL,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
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
        <color
          attach="background"
          args={[props.theme === 'light' ? '#F0F3F8' : '#0B0E14']}
        />
        <fog
          attach="fog"
          args={[props.theme === 'light' ? '#F0F3F8' : '#0B0E14', 18, 46]}
        />

        <StudioEnvironment />

        {/* Calibrated 3-Point DALI Architectural Studio Lighting */}
        <hemisphereLight
          args={
            props.theme === 'light'
              ? ['#FFFFFF', '#D2DAE6', 0.92]
              : ['#E4EBF5', '#171E2B', 0.66]
          }
        />
        <directionalLight
          position={[4.5, 6.2, 4.8]}
          intensity={props.theme === 'light' ? 1.18 : 1.32}
          color="#FFFBF4"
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
          position={[-4.0, 3.2, -3.0]}
          intensity={props.theme === 'light' ? 0.46 : 0.56}
          color={props.theme === 'light' ? '#D6E4FA' : '#8FB3F2'}
        />
        <directionalLight
          position={[0, 2.6, -4.8]}
          intensity={props.theme === 'light' ? 0.24 : 0.32}
          color={props.theme === 'light' ? '#C5D6F2' : '#7CA2EC'}
        />

        {!props.isolatedStudio && (
          <RoomEnvelope
            room={props.room}
            showWalls={props.partVisibility.walls}
            clipPlanes={clipPlanes}
            theme={props.theme}
          />
        )}

        <SectionPlaneVisual sectionCut={props.sectionCut} room={props.room} />

        <group
          ref={modulesGroupRef}
          onPointerMissed={() => props.onClearSelection()}
        >
          {props.modules.map((mod) => (
            <ModuleGroup3D
              key={mod.id}
              mod={mod}
              allModules={props.modules}
              room={props.room}
              panels={panelsByModule.get(mod.id) ?? []}
              accessories={accessoriesByModule.get(mod.id) ?? []}
              ops={opsByModule.get(mod.id) ?? []}
              isActiveModule={mod.id === props.activeModuleId}
              isAlignReference={
                Boolean(props.alignReferenceId) &&
                mod.id === props.alignReferenceId
              }
              selectionMode={props.selectionMode}
              moveMode={props.moveMode && !props.pointSnapMode}
              snapConfig={effectiveSnapConfig}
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
              selectedPanelIds={props.selectedPanelIds}
              hiddenPanelIds={props.hiddenPanelIds}
              errorPanelIds={props.errorPanelIds}
              clipPlanes={clipPlanes}
              sectionEnabled={props.sectionCut.enabled}
              onClickPanel={props.onClickPanel}
              onDoubleClickPanel={props.onDoubleClickPanel}
              onMoveModule={props.onMoveModule}
              onActiveGuidesChange={setActiveSnapGuides}
              liveDragOriginRef={liveDragOriginRef}
            />
          ))}

          {/* Live Magnetic Snap Alignment Laser Guides */}
          <SnapGuides3D guides={activeSnapGuides} />

          {/* Interactive 2-Click Point-to-Point OSNAP Markers */}
          {props.pointSnapMode &&
            !props.isolatedStudio &&
            activeModule &&
            props.onSelectPointSnapSource &&
            props.onSnapToTargetPoint && (
              <ObjectSnap3DOverlay
                activeModule={activeModule}
                modules={props.modules}
                room={props.room}
                snapConfig={effectiveSnapConfig}
                sourcePoint={props.pointSnapSource ?? null}
                onSelectSourcePoint={props.onSelectPointSnapSource}
                onSnapToTargetPoint={props.onSnapToTargetPoint}
                onHoverPointChange={setHoveredSnapPoint}
              />
            )}

          {props.showJoinery && (
            <SystemInstancedDrillHoles
              ops={props.ops}
              visibility={props.joineryVisibility}
              partVisibility={props.partVisibility}
              hiddenPanelIds={props.hiddenPanelIds}
              explodeAmount={props.explodeAmount}
              panelsById={panelsById}
              clipPlanes={clipPlanes}
            />
          )}
        </group>

        <OrbitControls
          ref={controlsRef}
          makeDefault
          screenSpacePanning
          zoomToCursor
          enableDamping={!IS_SOFTWARE_GL}
          dampingFactor={0.08}
          rotateSpeed={0.95}
          zoomSpeed={1.25}
          minDistance={0.015}
          maxDistance={35}
          minPolarAngle={0}
          maxPolarAngle={Math.PI}
          minAzimuthAngle={-Infinity}
          maxAzimuthAngle={Infinity}
          target={[0, 0.9, -0.4]}
        />

        <SketchUpNavigationRig
          controlsRef={controlsRef}
          navTool={props.navTool ?? 'select'}
          modulesGroupRef={modulesGroupRef}
          clipPlanes={clipPlanes}
        />

        <CameraRig
          room={props.room}
          modules={props.modules}
          cameraView={props.cameraView}
          presetTick={props.presetTick}
          controlsRef={controlsRef}
        />

        <ScreenLabelProjector
          labelsRef={overlayLabelsRef}
          domNodesRef={labelDomNodesRef}
          liveDragOriginRef={liveDragOriginRef}
        />
      </Canvas>

      {/* React-19-native 2D Screen-Space Projected Label Layer (Zero nested roots, zero z-index bleed) */}
      {overlayLabels.length > 0 && (
        <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden select-none">
          {overlayLabels.map((item) => {
            let badgeClass =
              'rounded border border-blue-400/35 bg-[#0F131C]/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-blue-300 shadow-lg backdrop-blur-xs whitespace-nowrap tabular-nums';
            if (item.variant === 'dim-sky') {
              badgeClass =
                'rounded border border-sky-400/35 bg-[#0F131C]/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-300 shadow-lg backdrop-blur-xs whitespace-nowrap tabular-nums';
            } else if (item.variant === 'snap-guide') {
              badgeClass =
                'rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white shadow-md whitespace-nowrap';
            } else if (item.variant === 'snap-source') {
              badgeClass =
                'rounded bg-orange-600 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white shadow-md whitespace-nowrap';
            } else if (item.variant === 'snap-hover') {
              badgeClass =
                'rounded border border-blue-400/40 bg-[#0F131C]/95 px-2 py-0.5 font-mono text-[10px] font-semibold text-blue-200 shadow-md backdrop-blur-xs whitespace-nowrap';
            } else if (item.variant === 'snap-delta') {
              badgeClass =
                'rounded bg-blue-600 px-2 py-0.5 font-mono text-[10px] font-semibold text-white shadow-md whitespace-nowrap tabular-nums';
            }

            return (
              <div
                key={item.id}
                ref={(node) => {
                  if (node) labelDomNodesRef.current.set(item.id, node);
                  else labelDomNodesRef.current.delete(item.id);
                }}
                className="absolute top-0 left-0 will-change-transform"
                style={{opacity: 0}}
              >
                <div
                  className={badgeClass}
                  style={
                    item.variant === 'snap-guide' && item.colorHex
                      ? {backgroundColor: item.colorHex}
                      : undefined
                  }
                >
                  {item.text}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
