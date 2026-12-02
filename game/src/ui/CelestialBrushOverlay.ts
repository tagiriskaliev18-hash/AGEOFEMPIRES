import type { BrushPowerId } from '../data/types';

interface BrushTrailPoint {
  x: number;
  y: number;
  time: number;
  width: number;
  power: BrushPowerId;
}

interface InkSpat {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  createdAt: number;
  lifeMs: number;
  power: BrushPowerId;
}

interface EnsoBurst {
  x: number;
  y: number;
  power: BrushPowerId;
  createdAt: number;
  durationMs: number;
  baseRadius: number;
  startAngle: number;
}

const POWER_GLOW_COLOR: Record<BrushPowerId, string> = {
  bloom: '#ff7aa8',
  thunder: '#ffd64f',
  gale: '#4de0cc',
  sunrise: '#ffb838',
};

const POWER_VEIL_KANJI: Record<BrushPowerId, string> = {
  bloom: '桜',
  thunder: '雷',
  gale: '風',
  sunrise: '陽',
};

const POWER_STAMP_KANJI: Record<BrushPowerId, string> = {
  bloom: '桜花!!',
  thunder: '迅雷!!',
  gale: '疾風!!',
  sunrise: '日輪!!',
};

const TRAIL_FADE_MS = 450;
const STAMP_DURATION_MS = 850;
const ENSO_DURATION_MS = 520;

export class CelestialBrushOverlay {
  private readonly veilEl: HTMLElement | null;
  private readonly veilKanjiEl: HTMLElement | null;
  private readonly canvasEl: HTMLCanvasElement | null;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly stampEl: HTMLElement | null;

  private activePower: BrushPowerId | null = null;
  private dpr = 1;
  private cssWidth = 0;
  private cssHeight = 0;

  private trailPoints: BrushTrailPoint[] = [];
  private spatters: InkSpat[] = [];
  private bursts: EnsoBurst[] = [];

  private lastMoveX = 0;
  private lastMoveY = 0;
  private hasLastMove = false;

  private rafId: number | null = null;
  private lastFrameNow = 0;
  private stampTimerId: number | null = null;

  private readonly onPointerMoveBound: (e: PointerEvent) => void;

  constructor() {
    this.veilEl = document.getElementById('celestial-brush-veil');
    this.veilKanjiEl = document.getElementById('brush-veil-kanji');
    this.canvasEl = document.getElementById('brush-stroke-canvas') as HTMLCanvasElement | null;
    this.ctx = this.canvasEl ? this.canvasEl.getContext('2d') : null;
    this.stampEl = document.getElementById('brush-kanji-stamp');

    this.resize();

    this.onPointerMoveBound = this.handlePointerMove.bind(this);
    window.addEventListener('pointermove', this.onPointerMoveBound, { passive: true });
  }

  public setActivePower(power: BrushPowerId | null): void {
    if (this.activePower === power) return;
    this.activePower = power;

    if (power !== null) {
      if (this.veilEl) {
        this.veilEl.dataset['power'] = power;
        this.veilEl.classList.add('is-active');
      }
      if (this.veilKanjiEl) {
        this.veilKanjiEl.textContent = POWER_VEIL_KANJI[power];
      }
      this.trailPoints.length = 0;
      this.spatters.length = 0;
      this.hasLastMove = false;
      this.ensureLoopRunning();
    } else {
      if (this.veilEl) {
        this.veilEl.classList.remove('is-active');
      }
      this.hasLastMove = false;
    }
  }

  public triggerCastStamp(power: BrushPowerId, clientX: number, clientY: number): void {
    const x = Number.isFinite(clientX) ? clientX : (this.cssWidth || window.innerWidth) * 0.5;
    const y = Number.isFinite(clientY) ? clientY : (this.cssHeight || window.innerHeight) * 0.5;
    const now = performance.now();

    // 1. Immediate glowing calligraphic Ensō ink circle burst on canvas
    if (this.ctx && this.canvasEl) {
      this.bursts.push({
        x,
        y,
        power,
        createdAt: now,
        durationMs: ENSO_DURATION_MS,
        baseRadius: 46,
        startAngle: -Math.PI * 0.65 + (Math.random() - 0.5) * 0.6,
      });

      // Organic celebratory sumi-e ink droplets radiating outward
      for (let i = 0; i < 12; i++) {
        const angle = (i / 12) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
        const speed = 75 + Math.random() * 145;
        this.spatters.push({
          x: x + Math.cos(angle) * (18 + Math.random() * 14),
          y: y + Math.sin(angle) * (18 + Math.random() * 14),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: 1.4 + Math.random() * 2.8,
          createdAt: now,
          lifeMs: 360 + Math.random() * 220,
          power,
        });
      }

      this.ensureLoopRunning();
      this.renderFrame(now);
    }

    // 2. Dramatic Japanese hanko calligraphic kanji stamp near cursor
    if (this.stampEl) {
      const vw = this.cssWidth || window.innerWidth;
      const vh = this.cssHeight || window.innerHeight;
      const clampedX = Math.max(96, Math.min(vw - 96, x));
      const clampedY = Math.max(76, Math.min(vh - 76, y - 18));

      this.stampEl.textContent = POWER_STAMP_KANJI[power];
      this.stampEl.dataset['power'] = power;
      this.stampEl.style.left = `${clampedX}px`;
      this.stampEl.style.top = `${clampedY}px`;
      this.stampEl.style.setProperty('--stamp-color', POWER_GLOW_COLOR[power]);

      this.stampEl.classList.remove('is-stamping');
      void this.stampEl.offsetWidth;
      this.stampEl.classList.add('is-stamping');

      if (this.stampTimerId !== null) {
        window.clearTimeout(this.stampTimerId);
      }
      this.stampTimerId = window.setTimeout(() => {
        if (this.stampEl) {
          this.stampEl.classList.remove('is-stamping');
        }
        this.stampTimerId = null;
      }, STAMP_DURATION_MS);
    }
  }

  public resize(): void {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.cssWidth = width;
    this.cssHeight = height;
    this.dpr = dpr;

    if (this.canvasEl) {
      this.canvasEl.width = Math.floor(width * dpr);
      this.canvasEl.height = Math.floor(height * dpr);
    }
  }

  public dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stampTimerId !== null) {
      window.clearTimeout(this.stampTimerId);
      this.stampTimerId = null;
    }
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    this.trailPoints.length = 0;
    this.spatters.length = 0;
    this.bursts.length = 0;
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.activePower === null || !this.ctx) return;

    const x = e.clientX;
    const y = e.clientY;
    const now = performance.now();

    if (this.hasLastMove) {
      const dx = x - this.lastMoveX;
      const dy = y - this.lastMoveY;
      const dist = Math.hypot(dx, dy);
      if (dist < 2.2) return;

      // Fast strokes thin out slightly like a dry sumi-e fude brush; slow strokes pool richer ink
      const speedNorm = Math.min(1, dist / 36);
      const width = 14 - speedNorm * 6.5;

      this.trailPoints.push({
        x,
        y,
        time: now,
        width,
        power: this.activePower,
      });

      if (this.trailPoints.length > 96) {
        this.trailPoints.shift();
      }

      // Tiny organic ink-droplet spatters on brisk brush sweeps
      if (dist > 10 && Math.random() < 0.42) {
        const jitterAngle = Math.atan2(dy, dx) + (Math.random() - 0.5) * 1.4;
        const speed = 22 + Math.random() * 55;
        this.spatters.push({
          x: x + (Math.random() - 0.5) * 8,
          y: y + (Math.random() - 0.5) * 8,
          vx: Math.cos(jitterAngle) * speed,
          vy: Math.sin(jitterAngle) * speed,
          radius: 0.9 + Math.random() * 2.1,
          createdAt: now,
          lifeMs: 280 + Math.random() * 190,
          power: this.activePower,
        });
      }
    } else {
      this.trailPoints.push({
        x,
        y,
        time: now,
        width: 12,
        power: this.activePower,
      });
      this.hasLastMove = true;
    }

    this.lastMoveX = x;
    this.lastMoveY = y;
    this.ensureLoopRunning();
  }

  private ensureLoopRunning(): void {
    if (this.rafId !== null || !this.ctx) return;
    this.lastFrameNow = performance.now();
    const tick = (now: number): void => {
      this.rafId = null;
      this.renderFrame(now);
      if (
        this.activePower !== null ||
        this.trailPoints.length > 0 ||
        this.spatters.length > 0 ||
        this.bursts.length > 0
      ) {
        this.rafId = requestAnimationFrame(tick);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private renderFrame(now: number): void {
    if (!this.ctx || !this.canvasEl) return;
    const ctx = this.ctx;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameNow) / 1000));
    this.lastFrameNow = now;

    // Prune expired trail points, spatters, and bursts
    while (this.trailPoints.length > 0 && now - this.trailPoints[0]!.time > TRAIL_FADE_MS) {
      this.trailPoints.shift();
    }
    for (let i = this.spatters.length - 1; i >= 0; i--) {
      const sp = this.spatters[i]!;
      if (now - sp.createdAt >= sp.lifeMs) {
        this.spatters.splice(i, 1);
      } else {
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vx *= 0.92;
        sp.vy *= 0.92;
      }
    }
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      if (now - this.bursts[i]!.createdAt >= this.bursts[i]!.durationMs) {
        this.bursts.splice(i, 1);
      }
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);

    if (this.trailPoints.length === 0 && this.spatters.length === 0 && this.bursts.length === 0) {
      return;
    }

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. Tapered dry-brush sumi-e ink trail with celestial power aura
    if (this.trailPoints.length >= 2) {
      for (let i = 1; i < this.trailPoints.length; i++) {
        const p0 = this.trailPoints[i - 1]!;
        const p1 = this.trailPoints[i]!;
        const age = now - p1.time;
        const fade = Math.max(0, 1 - age / TRAIL_FADE_MS);
        if (fade <= 0.01) continue;

        const segDist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        if (segDist > 160) continue; // Ignore abrupt pointer teleports

        const taper = (i / this.trailPoints.length) * fade;
        const glow = POWER_GLOW_COLOR[p1.power];
        const w = Math.max(1.2, p1.width * taper);

        // Outer celestial aura
        ctx.save();
        ctx.shadowColor = glow;
        ctx.shadowBlur = 12 * fade;
        ctx.strokeStyle = `rgba(18, 13, 11, ${(0.84 * fade).toFixed(3)})`;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();

        // Dry-brush split bristle side strands for authentic fude paper grain
        if (w > 4.2) {
          const nx = -(p1.y - p0.y) / Math.max(1, segDist);
          const ny = (p1.x - p0.x) / Math.max(1, segDist);
          const offset = w * 0.44;
          ctx.shadowBlur = 0;
          ctx.strokeStyle = `rgba(28, 21, 18, ${(0.42 * fade).toFixed(3)})`;
          ctx.lineWidth = Math.max(0.8, w * 0.24);
          ctx.beginPath();
          ctx.moveTo(p0.x + nx * offset, p0.y + ny * offset);
          ctx.lineTo(p1.x + nx * offset, p1.y + ny * offset);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 2. Organic ink-droplet spatters
    for (let i = 0; i < this.spatters.length; i++) {
      const sp = this.spatters[i]!;
      const fade = Math.max(0, 1 - (now - sp.createdAt) / sp.lifeMs);
      ctx.save();
      ctx.shadowColor = POWER_GLOW_COLOR[sp.power];
      ctx.shadowBlur = 6 * fade;
      ctx.fillStyle = `rgba(18, 13, 11, ${(0.88 * fade).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.radius * (0.65 + 0.35 * fade), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3. Calligraphic Ensō ink circle bursts on cast
    for (let i = 0; i < this.bursts.length; i++) {
      const b = this.bursts[i]!;
      const t = Math.min(1, Math.max(0, (now - b.createdAt) / b.durationMs));
      const easeOut = 1 - Math.pow(1 - t, 3);
      const fade = t < 0.2 ? 1 : Math.max(0, 1 - (t - 0.2) / 0.8);
      const radius = b.baseRadius * (0.72 + easeOut * 0.72);
      const sweep = Math.PI * 1.88 * Math.min(1, t * 2.4);
      const glow = POWER_GLOW_COLOR[b.power];

      ctx.save();
      ctx.shadowColor = glow;
      ctx.shadowBlur = 18 * fade;

      // Tapered calligraphic multi-arc Ensō stroke
      const steps = 14;
      for (let s = 0; s < steps; s++) {
        const f0 = s / steps;
        const f1 = (s + 1) / steps;
        const a0 = b.startAngle + sweep * f0;
        const a1 = b.startAngle + sweep * f1;
        // Thick ink attack at start, tapering dry tail at end
        const profile = Math.sin(Math.PI * (0.15 + f0 * 0.82));
        ctx.strokeStyle = `rgba(16, 11, 9, ${(0.92 * fade * (1 - f0 * 0.25)).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.8, (11.5 - t * 3.5) * profile);
        ctx.beginPath();
        ctx.arc(b.x, b.y, radius, a0, a1);
        ctx.stroke();
      }

      // Inner luminous celestial ring flash
      ctx.strokeStyle = glow;
      ctx.globalAlpha = fade * 0.65;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(b.x, b.y, radius * 0.92, b.startAngle, b.startAngle + sweep);
      ctx.stroke();
      ctx.restore();
    }
  }
}
