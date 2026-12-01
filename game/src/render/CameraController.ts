import * as THREE from 'three';

export interface CameraControllerOptions {
  canvas: HTMLCanvasElement;
  getGroundHeight?: (x: number, z: number) => number;
  worldHalf?: number;
  edgeScrollEnabled?: boolean;
}

const DEFAULT_YAW = Math.PI / 4; // 45 deg classic isometric
const DEFAULT_PITCH = 0.77; // ~44 deg
const DEFAULT_DISTANCE = 44;
const MIN_DISTANCE = 12;
const MAX_DISTANCE = 85;
const MIN_PITCH = 0.22;
const MAX_PITCH = 1.18;
const PITCH_AT_MIN_DIST = 0.48;
const PITCH_AT_MAX_DIST = 1.10;
const PITCH_CURVE_EXPONENT = 0.92; // hits ~0.77 rad at DEFAULT_DISTANCE=44
const MAX_USER_PITCH_OFFSET = 0.35;
const EDGE_SCROLL_MARGIN = 24;
const PAN_ACCEL_LAMBDA = 18;
const PAN_COAST_LAMBDA = 12;
const SHAKE_DECAY_RATE = 2.2;
const SHAKE_MAX_ROLL_RAD = 0.015;
const SHAKE_MAX_OFFSET = 0.9;
const SHAKE_FALLOFF_RANGE = 65;

export class CameraController {
  public readonly camera: THREE.PerspectiveCamera;
  private readonly canvas: HTMLCanvasElement;
  private canvasRect: DOMRect;
  private resizeObserver: ResizeObserver | null = null;
  private getGroundHeight: (x: number, z: number) => number;
  private worldHalf: number;
  public edgeScrollEnabled: boolean;

  // Target & current smoothed state
  private targetX = -54;
  private targetZ = 52;
  private currentX = -54;
  private currentZ = 52;
  private currentY = 1.8;

  private targetYaw = DEFAULT_YAW;
  private currentYaw = DEFAULT_YAW;
  private userPitchOffset = 0;
  private targetPitch = DEFAULT_PITCH;
  private currentPitch = DEFAULT_PITCH;
  private targetDistance = DEFAULT_DISTANCE;
  private currentDistance = DEFAULT_DISTANCE;

  // Smooth 2D local pan velocity (world units / sec)
  private velRight = 0;
  private velFwd = 0;

  // Trauma / camera shake
  private shakeTrauma = 0;
  private shakeTime = 0;

  // Input tracking
  private readonly keysDown = new Set<string>();
  private mouseClientX = -1;
  private mouseClientY = -1;
  private mouseInside = false;

  private isMiddlePanning = false;
  private isAltOrbiting = false;
  private rotationKeysLocked = false;
  private lastDragX = 0;
  private lastDragY = 0;

  private readonly raycaster = new THREE.Raycaster();
  private readonly scratchCamera: THREE.PerspectiveCamera;
  private readonly tempGroundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly tempHit = new THREE.Vector3();
  private readonly scratchHitBefore = new THREE.Vector3();
  private readonly scratchHitAfter = new THREE.Vector3();
  private readonly tempNdcVec = new THREE.Vector2();
  private readonly ndcCorners: ReadonlyArray<readonly [number, number]> = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  private readonly frustumCornersOut: Array<[number, number]> = [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
  ];

  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onWheelBound: (e: WheelEvent) => void;
  private readonly onMouseDownBound: (e: MouseEvent) => void;
  private readonly onMouseMoveBound: (e: MouseEvent) => void;
  private readonly onMouseUpBound: (e: MouseEvent) => void;
  private readonly onMouseLeaveBound: () => void;
  private readonly onBlurBound: () => void;

  constructor(options: CameraControllerOptions) {
    this.canvas = options.canvas;
    this.getGroundHeight = options.getGroundHeight ?? (() => 1.8);
    this.worldHalf = options.worldHalf ?? 150;
    this.edgeScrollEnabled = options.edgeScrollEnabled ?? true;

    this.canvasRect = this.canvas.getBoundingClientRect();
    const aspect = Math.max(1, this.canvasRect.width || this.canvas.clientWidth) /
      Math.max(1, this.canvasRect.height || this.canvas.clientHeight);
    this.camera = new THREE.PerspectiveCamera(28, aspect, 1.0, 900);
    this.scratchCamera = new THREE.PerspectiveCamera(28, aspect, 1.0, 900);

    this.targetPitch = this.computeTargetPitch(this.targetDistance);
    this.currentPitch = this.targetPitch;
    this.currentY = this.getGroundHeight(this.currentX, this.currentZ);
    this.applyCameraTransform(0, 0, 0, 0);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.canvasRect = this.canvas.getBoundingClientRect();
      });
      this.resizeObserver.observe(this.canvas);
    }

    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onWheelBound = this.handleWheel.bind(this);
    this.onMouseDownBound = this.handleMouseDown.bind(this);
    this.onMouseMoveBound = this.handleMouseMove.bind(this);
    this.onMouseUpBound = this.handleMouseUp.bind(this);
    this.onMouseLeaveBound = () => {
      this.mouseInside = false;
    };
    this.onBlurBound = () => {
      this.keysDown.clear();
      this.isMiddlePanning = false;
      this.isAltOrbiting = false;
      this.mouseInside = false;
    };

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
    this.canvas.addEventListener('wheel', this.onWheelBound, { passive: false });
    this.canvas.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    this.canvas.addEventListener('mouseleave', this.onMouseLeaveBound);
  }

  public setGroundHeightSampler(fn: (x: number, z: number) => number, worldHalf?: number): void {
    this.getGroundHeight = fn;
    if (worldHalf !== undefined) {
      this.worldHalf = worldHalf;
    }
    this.currentY = this.getGroundHeight(this.currentX, this.currentZ);
  }

  public resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    const aspect = width / height;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.scratchCamera.aspect = aspect;
    this.scratchCamera.updateProjectionMatrix();
    this.canvasRect = this.canvas.getBoundingClientRect();
  }

  public focusOn(x: number, z: number, immediate = false): void {
    const bound = Math.max(8, this.worldHalf - 4);
    this.targetX = Math.max(-bound, Math.min(bound, x));
    this.targetZ = Math.max(-bound, Math.min(bound, z));
    if (immediate) {
      this.velRight = 0;
      this.velFwd = 0;
      this.currentX = this.targetX;
      this.currentZ = this.targetZ;
      this.currentY = this.getGroundHeight(this.currentX, this.currentZ);
      this.applyCameraTransform(0, 0, 0, 0);
    }
  }

  public resetAngle(): void {
    this.targetYaw = DEFAULT_YAW;
    this.userPitchOffset = 0;
    this.targetDistance = DEFAULT_DISTANCE;
    this.targetPitch = this.computeTargetPitch(this.targetDistance);
  }

  public addShake(intensity: number): void {
    if (!Number.isFinite(intensity) || intensity <= 0) return;
    this.shakeTrauma = Math.min(1.0, this.shakeTrauma + intensity);
  }

  public addShakeAt(intensity: number, worldX: number, worldZ: number): void {
    if (!Number.isFinite(intensity) || intensity <= 0) return;
    const dx = worldX - this.currentX;
    const dz = worldZ - this.currentZ;
    const dist = Math.hypot(dx, dz);
    const falloff = Math.max(0, 1 - dist / SHAKE_FALLOFF_RANGE);
    this.addShake(intensity * falloff * falloff);
  }

  public isDraggingCamera(): boolean {
    return this.isMiddlePanning || this.isAltOrbiting;
  }

  public getTarget(): { x: number; y: number; z: number } {
    return { x: this.currentX, y: this.currentY, z: this.currentZ };
  }

  public getState(): {
    x: number;
    y: number;
    z: number;
    distance: number;
    pitch: number;
    yaw: number;
  } {
    return {
      x: this.currentX,
      y: this.currentY,
      z: this.currentZ,
      distance: this.currentDistance,
      pitch: this.currentPitch,
      yaw: this.currentYaw,
    };
  }

  public setView(distance?: number, pitch?: number, yaw?: number, immediate = false): void {
    if (distance !== undefined && Number.isFinite(distance)) {
      this.targetDistance = Math.max(MIN_DISTANCE, Math.min(MAX_DISTANCE, distance));
      if (immediate) this.currentDistance = this.targetDistance;
      if (pitch === undefined) {
        this.targetPitch = this.computeTargetPitch(this.targetDistance);
        if (immediate) this.currentPitch = this.targetPitch;
      }
    }
    if (pitch !== undefined && Number.isFinite(pitch)) {
      const clampedPitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, pitch));
      this.userPitchOffset = Math.max(
        -MAX_USER_PITCH_OFFSET,
        Math.min(MAX_USER_PITCH_OFFSET, clampedPitch - this.computeAutoPitch(this.targetDistance)),
      );
      this.targetPitch = clampedPitch;
      if (immediate) this.currentPitch = this.targetPitch;
    }
    if (yaw !== undefined && Number.isFinite(yaw)) {
      this.targetYaw = yaw;
      if (immediate) this.currentYaw = this.targetYaw;
    }
    if (immediate) {
      this.applyCameraTransform(0, 0, 0, 0);
    }
  }

  public update(dt: number): void {
    const clampedDt = Math.min(dt, 0.05);

    // 1. Keyboard pan (WASD / Arrows) & Orbit (Q / E)
    let panFwd = 0;
    let panRight = 0;

    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) panFwd += 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) panFwd -= 1;
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) panRight += 1;
    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) panRight -= 1;

    // Smooth quadratic edge scroll ramp when pointer is near viewport edges
    if (this.edgeScrollEnabled && this.mouseInside && !this.isMiddlePanning && !this.isAltOrbiting) {
      const w = this.canvasRect.width;
      const h = this.canvasRect.height;
      if (w > 100 && h > 100) {
        if (this.mouseClientX < EDGE_SCROLL_MARGIN) {
          const t = Math.max(0, Math.min(1, (EDGE_SCROLL_MARGIN - this.mouseClientX) / EDGE_SCROLL_MARGIN));
          panRight -= 0.25 + 0.75 * t * t;
        } else if (w - this.mouseClientX < EDGE_SCROLL_MARGIN) {
          const dist = w - this.mouseClientX;
          const t = Math.max(0, Math.min(1, (EDGE_SCROLL_MARGIN - dist) / EDGE_SCROLL_MARGIN));
          panRight += 0.25 + 0.75 * t * t;
        }
        if (this.mouseClientY < EDGE_SCROLL_MARGIN) {
          const t = Math.max(0, Math.min(1, (EDGE_SCROLL_MARGIN - this.mouseClientY) / EDGE_SCROLL_MARGIN));
          panFwd += 0.25 + 0.75 * t * t;
        } else if (h - this.mouseClientY < EDGE_SCROLL_MARGIN) {
          const dist = h - this.mouseClientY;
          const t = Math.max(0, Math.min(1, (EDGE_SCROLL_MARGIN - dist) / EDGE_SCROLL_MARGIN));
          panFwd -= 0.25 + 0.75 * t * t;
        }
      }
    }

    const hasPanInput = panFwd !== 0 || panRight !== 0;
    let desiredVelRight = 0;
    let desiredVelFwd = 0;
    if (hasPanInput) {
      const len = Math.hypot(panFwd, panRight);
      const normScale = len > 1 ? 1 / len : 1;
      const baseSpeed = 34 * (0.58 + (this.currentDistance / DEFAULT_DISTANCE) * 0.62);
      desiredVelRight = panRight * normScale * baseSpeed;
      desiredVelFwd = panFwd * normScale * baseSpeed;
    }

    const velLambda = hasPanInput ? PAN_ACCEL_LAMBDA : PAN_COAST_LAMBDA;
    const velDamp = 1 - Math.exp(-velLambda * clampedDt);
    this.velRight += (desiredVelRight - this.velRight) * velDamp;
    this.velFwd += (desiredVelFwd - this.velFwd) * velDamp;

    if (!hasPanInput && Math.abs(this.velRight) < 0.01 && Math.abs(this.velFwd) < 0.01) {
      this.velRight = 0;
      this.velFwd = 0;
    }

    if (this.velRight !== 0 || this.velFwd !== 0) {
      this.panLocal(this.velRight * clampedDt, this.velFwd * clampedDt);
    }

    if (!this.rotationKeysLocked) {
      if (this.keysDown.has('KeyQ')) {
        this.targetYaw += 1.45 * clampedDt;
      }
      if (this.keysDown.has('KeyE')) {
        this.targetYaw -= 1.45 * clampedDt;
      }
    }

    // 2. Critically-damped exponential smoothing
    const posDamp = 1 - Math.exp(-13 * clampedDt);
    const rotDamp = 1 - Math.exp(-14 * clampedDt);
    const zoomDamp = 1 - Math.exp(-12 * clampedDt);

    this.currentX += (this.targetX - this.currentX) * posDamp;
    this.currentZ += (this.targetZ - this.currentZ) * posDamp;

    const desiredY = this.getGroundHeight(this.currentX, this.currentZ);
    this.currentY += (desiredY - this.currentY) * (1 - Math.exp(-8 * clampedDt));

    this.currentYaw += (this.targetYaw - this.currentYaw) * rotDamp;
    this.currentPitch += (this.targetPitch - this.currentPitch) * rotDamp;
    this.currentDistance += (this.targetDistance - this.currentDistance) * zoomDamp;

    // 3. Squirrel Eiserloh Trauma^2 multi-octave noise camera shake + roll
    let shakeOffX = 0;
    let shakeOffY = 0;
    let shakeOffZ = 0;
    let shakeRoll = 0;
    if (this.shakeTrauma > 0.001) {
      this.shakeTime += clampedDt * 24;
      const shake = this.shakeTrauma * this.shakeTrauma;
      shakeOffX = this.fbmNoise1D(this.shakeTime, 1.0) * shake * SHAKE_MAX_OFFSET;
      shakeOffY = this.fbmNoise1D(this.shakeTime, 2.0) * shake * SHAKE_MAX_OFFSET * 0.75;
      shakeOffZ = this.fbmNoise1D(this.shakeTime, 3.0) * shake * SHAKE_MAX_OFFSET;
      shakeRoll = this.fbmNoise1D(this.shakeTime, 4.0) * shake * SHAKE_MAX_ROLL_RAD;
      this.shakeTrauma = Math.max(0, this.shakeTrauma - clampedDt * SHAKE_DECAY_RATE);
    } else {
      this.shakeTrauma = 0;
    }

    this.applyCameraTransform(shakeOffX, shakeOffY, shakeOffZ, shakeRoll);
  }

  public getFrustumGroundCorners(): Array<[number, number]> {
    this.tempGroundPlane.constant = -this.currentY;

    for (let i = 0; i < 4; i++) {
      const corner = this.ndcCorners[i]!;
      this.tempNdcVec.set(corner[0], corner[1]);
      this.raycaster.setFromCamera(this.tempNdcVec, this.camera);
      const hit = this.raycaster.ray.intersectPlane(this.tempGroundPlane, this.tempHit);
      const targetSlot = this.frustumCornersOut[i]!;
      if (hit) {
        targetSlot[0] = hit.x;
        targetSlot[1] = hit.z;
      } else {
        const dir = this.raycaster.ray.direction;
        const origin = this.raycaster.ray.origin;
        targetSlot[0] = origin.x + dir.x * 160;
        targetSlot[1] = origin.z + dir.z * 160;
      }
    }

    return this.frustumCornersOut;
  }

  private panLocal(rightAmount: number, forwardAmount: number): void {
    // Camera looks toward target from offset (sin(yaw), cos(yaw)) in XZ
    const fwdX = -Math.sin(this.currentYaw);
    const fwdZ = -Math.cos(this.currentYaw);
    const rightX = Math.cos(this.currentYaw);
    const rightZ = -Math.sin(this.currentYaw);

    const bound = Math.max(8, this.worldHalf - 4);
    this.targetX = Math.max(-bound, Math.min(bound, this.targetX + rightX * rightAmount + fwdX * forwardAmount));
    this.targetZ = Math.max(-bound, Math.min(bound, this.targetZ + rightZ * rightAmount + fwdZ * forwardAmount));
  }

  private computeAutoPitch(dist: number): number {
    const t = Math.max(0, Math.min(1, (dist - MIN_DISTANCE) / (MAX_DISTANCE - MIN_DISTANCE)));
    return PITCH_AT_MIN_DIST + (PITCH_AT_MAX_DIST - PITCH_AT_MIN_DIST) * Math.pow(t, PITCH_CURVE_EXPONENT);
  }

  private computeTargetPitch(dist: number): number {
    return Math.max(MIN_PITCH, Math.min(MAX_PITCH, this.computeAutoPitch(dist) + this.userPitchOffset));
  }

  private configureCameraPose(
    cam: THREE.PerspectiveCamera,
    x: number,
    y: number,
    z: number,
    dist: number,
    pitch: number,
    yaw: number,
  ): void {
    const horizDist = Math.cos(pitch) * dist;
    const vertDist = Math.sin(pitch) * dist;
    cam.position.set(x + Math.sin(yaw) * horizDist, y + vertDist, z + Math.cos(yaw) * horizDist);
    cam.lookAt(x, y, z);
    cam.updateMatrixWorld();
  }

  private hash1D(n: number, seed: number): number {
    const s = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453123;
    return (s - Math.floor(s)) * 2 - 1;
  }

  private valueNoise1D(x: number, seed: number): number {
    const i = Math.floor(x);
    const f = x - i;
    const u = f * f * (3 - 2 * f);
    const a = this.hash1D(i, seed);
    const b = this.hash1D(i + 1, seed);
    return a + (b - a) * u;
  }

  private fbmNoise1D(t: number, seed: number): number {
    return (
      this.valueNoise1D(t, seed) * 0.6 +
      this.valueNoise1D(t * 2.03 + 17.1, seed + 13.7) * 0.28 +
      this.valueNoise1D(t * 4.11 + 43.3, seed + 29.3) * 0.12
    );
  }

  private applyCameraTransform(shakeOffX: number, shakeOffY: number, shakeOffZ: number, shakeRoll: number): void {
    const horizDist = Math.cos(this.currentPitch) * this.currentDistance;
    const vertDist = Math.sin(this.currentPitch) * this.currentDistance;

    const camX = this.currentX + Math.sin(this.currentYaw) * horizDist + shakeOffX;
    const camY = this.currentY + vertDist + shakeOffY;
    const camZ = this.currentZ + Math.cos(this.currentYaw) * horizDist + shakeOffZ;

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(
      this.currentX + shakeOffX * 0.4,
      this.currentY + shakeOffY * 0.4,
      this.currentZ + shakeOffZ * 0.4,
    );
    if (shakeRoll !== 0) {
      this.camera.rotateZ(shakeRoll);
    }
    this.camera.updateMatrixWorld();
  }

  private isInputFocused(): boolean {
    const el = document.activeElement;
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.isInputFocused()) return;
    if (e.code === 'Home') {
      e.preventDefault();
      this.resetAngle();
      return;
    }
    this.keysDown.add(e.code);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keysDown.delete(e.code);
  }

  private handleWheel(e: WheelEvent): void {
    e.preventDefault();
    const normalizedDeltaY = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 120 : e.deltaY;
    const zoomFactor = Math.pow(1.12, Math.max(-2.5, Math.min(2.5, normalizedDeltaY / 100)));

    const prevDist = this.targetDistance;
    const prevPitch = this.targetPitch;
    const nextDist = Math.max(MIN_DISTANCE, Math.min(MAX_DISTANCE, prevDist * zoomFactor));
    if (Math.abs(nextDist - prevDist) < 1e-6) return;

    const nextPitch = this.computeTargetPitch(nextDist);
    this.targetDistance = nextDist;
    this.targetPitch = nextPitch;

    const rect = this.canvasRect;
    if (rect.width <= 0 || rect.height <= 0) return;

    const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.tempNdcVec.set(ndcX, ndcY);

    if (this.scratchCamera.aspect !== this.camera.aspect) {
      this.scratchCamera.aspect = this.camera.aspect;
      this.scratchCamera.updateProjectionMatrix();
    }

    this.tempGroundPlane.constant = -this.currentY;

    this.configureCameraPose(
      this.scratchCamera,
      this.targetX,
      this.currentY,
      this.targetZ,
      prevDist,
      prevPitch,
      this.targetYaw,
    );
    this.raycaster.setFromCamera(this.tempNdcVec, this.scratchCamera);
    const hitBefore = this.raycaster.ray.intersectPlane(this.tempGroundPlane, this.scratchHitBefore);
    if (!hitBefore) return;

    this.configureCameraPose(
      this.scratchCamera,
      this.targetX,
      this.currentY,
      this.targetZ,
      nextDist,
      nextPitch,
      this.targetYaw,
    );
    this.raycaster.setFromCamera(this.tempNdcVec, this.scratchCamera);
    const hitAfter = this.raycaster.ray.intersectPlane(this.tempGroundPlane, this.scratchHitAfter);
    if (!hitAfter) return;

    const shiftX = Math.max(-24, Math.min(24, hitBefore.x - hitAfter.x));
    const shiftZ = Math.max(-24, Math.min(24, hitBefore.z - hitAfter.z));
    const bound = Math.max(8, this.worldHalf - 4);
    this.targetX = Math.max(-bound, Math.min(bound, this.targetX + shiftX));
    this.targetZ = Math.max(-bound, Math.min(bound, this.targetZ + shiftZ));
  }

  private handleMouseDown(e: MouseEvent): void {
    if (e.button === 1) {
      e.preventDefault();
      this.isMiddlePanning = true;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
    } else if (e.altKey && (e.button === 0 || e.button === 2)) {
      e.preventDefault();
      this.isAltOrbiting = true;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
    }
  }

  private handleMouseMove(e: MouseEvent): void {
    const rect = this.canvasRect;
    this.mouseClientX = e.clientX - rect.left;
    this.mouseClientY = e.clientY - rect.top;
    this.mouseInside =
      rect.width > 0 &&
      rect.height > 0 &&
      this.mouseClientX >= 0 &&
      this.mouseClientY >= 0 &&
      this.mouseClientX <= rect.width &&
      this.mouseClientY <= rect.height;

    if (this.isMiddlePanning) {
      const dx = e.clientX - this.lastDragX;
      const dy = e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      const scale = this.currentDistance * 0.0022;
      this.panLocal(-dx * scale, dy * scale);
    } else if (this.isAltOrbiting) {
      const dx = e.clientX - this.lastDragX;
      const dy = e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      this.targetYaw -= dx * 0.0065;
      this.userPitchOffset = Math.max(
        -MAX_USER_PITCH_OFFSET,
        Math.min(MAX_USER_PITCH_OFFSET, this.userPitchOffset + dy * 0.0055),
      );
      this.targetPitch = this.computeTargetPitch(this.targetDistance);
    }
  }

  private handleMouseUp(e: MouseEvent): void {
    if (e.button === 1) {
      this.isMiddlePanning = false;
    }
    if (!e.altKey || e.button === 0 || e.button === 2) {
      this.isAltOrbiting = false;
    }
  }

  public setRotationKeysLocked(locked: boolean): void {
    this.rotationKeysLocked = locked;
    if (locked) {
      this.keysDown.delete('KeyQ');
      this.keysDown.delete('KeyE');
    }
  }

  public dispose(): void {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    this.canvas.removeEventListener('wheel', this.onWheelBound);
    this.canvas.removeEventListener('mousedown', this.onMouseDownBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    this.canvas.removeEventListener('mouseleave', this.onMouseLeaveBound);
  }
}
