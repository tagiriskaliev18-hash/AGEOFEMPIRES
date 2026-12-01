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

export class CameraController {
  public readonly camera: THREE.PerspectiveCamera;
  private readonly canvas: HTMLCanvasElement;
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
  private targetPitch = DEFAULT_PITCH;
  private currentPitch = DEFAULT_PITCH;
  private targetDistance = DEFAULT_DISTANCE;
  private currentDistance = DEFAULT_DISTANCE;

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
  private readonly tempGroundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly tempHit = new THREE.Vector3();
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

    const aspect = Math.max(1, this.canvas.clientWidth) / Math.max(1, this.canvas.clientHeight);
    this.camera = new THREE.PerspectiveCamera(28, aspect, 1.0, 900);

    this.currentY = this.getGroundHeight(this.currentX, this.currentZ);
    this.applyCameraTransform(0, 0);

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
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  public focusOn(x: number, z: number, immediate = false): void {
    const bound = Math.max(8, this.worldHalf - 4);
    this.targetX = Math.max(-bound, Math.min(bound, x));
    this.targetZ = Math.max(-bound, Math.min(bound, z));
    if (immediate) {
      this.currentX = this.targetX;
      this.currentZ = this.targetZ;
      this.currentY = this.getGroundHeight(this.currentX, this.currentZ);
      this.applyCameraTransform(0, 0);
    }
  }

  public resetAngle(): void {
    this.targetYaw = DEFAULT_YAW;
    this.targetPitch = DEFAULT_PITCH;
    this.targetDistance = DEFAULT_DISTANCE;
  }

  public addShake(intensity: number): void {
    this.shakeTrauma = Math.min(1.0, this.shakeTrauma + Math.max(0, intensity));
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
    }
    if (pitch !== undefined && Number.isFinite(pitch)) {
      this.targetPitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, pitch));
      if (immediate) this.currentPitch = this.targetPitch;
    }
    if (yaw !== undefined && Number.isFinite(yaw)) {
      this.targetYaw = yaw;
      if (immediate) this.currentYaw = this.targetYaw;
    }
    if (immediate) {
      this.applyCameraTransform(0, 0);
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

    // Optional edge scroll when pointer is near viewport edges
    if (this.edgeScrollEnabled && this.mouseInside && !this.isMiddlePanning && !this.isAltOrbiting) {
      const margin = 16;
      const w = this.canvas.clientWidth;
      const h = this.canvas.clientHeight;
      if (w > 100 && h > 100) {
        if (this.mouseClientX <= margin) panRight -= 0.75;
        else if (this.mouseClientX >= w - margin) panRight += 0.75;
        if (this.mouseClientY <= margin) panFwd += 0.75;
        else if (this.mouseClientY >= h - margin) panFwd -= 0.75;
      }
    }

    if (panFwd !== 0 || panRight !== 0) {
      const len = Math.hypot(panFwd, panRight);
      const nf = panFwd / Math.max(1, len);
      const nr = panRight / Math.max(1, len);
      // Scale pan speed gently with zoom distance
      const panSpeed = 32 * (0.65 + (this.currentDistance / DEFAULT_DISTANCE) * 0.55);
      this.panLocal(nr * panSpeed * clampedDt, nf * panSpeed * clampedDt);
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

    // 3. Camera shake decay
    let shakeOffX = 0;
    let shakeOffY = 0;
    if (this.shakeTrauma > 0.001) {
      this.shakeTime += clampedDt * 42;
      const power = this.shakeTrauma * this.shakeTrauma * 0.85;
      shakeOffX = Math.sin(this.shakeTime * 1.7) * power;
      shakeOffY = Math.cos(this.shakeTime * 2.3) * power * 0.7;
      this.shakeTrauma = Math.max(0, this.shakeTrauma - clampedDt * 2.1);
    } else {
      this.shakeTrauma = 0;
    }

    this.applyCameraTransform(shakeOffX, shakeOffY);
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

  private applyCameraTransform(shakeOffX: number, shakeOffY: number): void {
    const horizDist = Math.cos(this.currentPitch) * this.currentDistance;
    const vertDist = Math.sin(this.currentPitch) * this.currentDistance;

    const camX = this.currentX + Math.sin(this.currentYaw) * horizDist + shakeOffX;
    const camY = this.currentY + vertDist + shakeOffY;
    const camZ = this.currentZ + Math.cos(this.currentYaw) * horizDist;

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(this.currentX + shakeOffX * 0.4, this.currentY + shakeOffY * 0.4, this.currentZ);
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
    const step = e.deltaY * 0.032;
    this.targetDistance = Math.max(MIN_DISTANCE, Math.min(MAX_DISTANCE, this.targetDistance + step));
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
    const rect = this.canvas.getBoundingClientRect();
    this.mouseClientX = e.clientX - rect.left;
    this.mouseClientY = e.clientY - rect.top;
    this.mouseInside =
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
      this.targetPitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, this.targetPitch + dy * 0.0055));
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
