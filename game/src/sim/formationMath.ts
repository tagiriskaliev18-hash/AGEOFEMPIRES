import type { UnitKind, Vec2 } from '../data/types.ts';

export interface FormationSlot {
  x: number;
  z: number;
  role: 'front' | 'back';
  rankIndex: number;
}

/**
 * Returns tactical formation depth rank for a unit kind:
 * - 0: Front melee / cavalry / vanguard / frontline heroes & demons
 * - 1: Mid ranged / support / casters / villagers
 * - 2: Backline artillery / siege (Ozutsu)
 */
export function getUnitFormationRoleRank(kind: UnitKind): number {
  switch (kind as string) {
    case 'ozutsu':
      return 2;
    case 'yumi':
    case 'teppo':
    case 'oda_tanegashima':
    case 'hero_dzumamoto':
    case 'demon_akuryo':
    case 'villager':
    case 'edoia_villager':
    case 'peaceful_peasant':
    case 'quest_wife':
      return 1;
    case 'ashigaru':
    case 'samurai':
    case 'takeda_fire_cav':
    case 'takeda_akazonae':
    case 'tokugawa_hatamoto':
    case 'cavalry':
    case 'uesugi_sohei':
    case 'uesugi_yamabushi':
    case 'sohei':
    case 'daimyo':
    case 'hero_onijutsu':
    case 'hero_shiro':
    case 'demon_suuiba':
    case 'demon_jorogumo':
    case 'demon_ondeko':
    case 'shinobi':
    case 'iga_jonin':
    case 'kansai_dragon':
    case 'terracotta_warrior':
    case 'quest_samurai':
    case 'bandit_raider':
    case 'shumon_rider':
    default:
      return 0;
  }
}

function simplifyPolyline(rawPoints: Vec2[], minSegLen = 0.35): Vec2[] {
  if (rawPoints.length === 0) return [];
  const out: Vec2[] = [{ x: rawPoints[0]!.x, z: rawPoints[0]!.z }];
  for (let i = 1; i < rawPoints.length; i++) {
    const p = rawPoints[i]!;
    const prev = out[out.length - 1]!;
    if (Math.hypot(p.x - prev.x, p.z - prev.z) >= minSegLen) {
      out.push({ x: p.x, z: p.z });
    }
  }
  const lastRaw = rawPoints[rawPoints.length - 1]!;
  const lastOut = out[out.length - 1]!;
  if (
    rawPoints.length > 1 &&
    out.length === 1 &&
    Math.hypot(lastRaw.x - lastOut.x, lastRaw.z - lastOut.z) > 1e-4
  ) {
    out.push({ x: lastRaw.x, z: lastRaw.z });
  }
  return out;
}

interface PolylineSample {
  x: number;
  z: number;
  tx: number;
  tz: number;
}

function samplePolylineAtArc(points: Vec2[], cumDist: number[], s: number): PolylineSample {
  const n = points.length;
  const totalLen = cumDist[n - 1]!;
  const clampedS = s <= 0 ? 0 : s >= totalLen ? totalLen : s;

  let segIdx = 0;
  while (segIdx < n - 2 && cumDist[segIdx + 1]! < clampedS) {
    segIdx++;
  }

  const p0 = points[segIdx]!;
  const p1 = points[segIdx + 1]!;
  const segStart = cumDist[segIdx]!;
  const segLen = Math.max(1e-6, cumDist[segIdx + 1]! - segStart);
  const t = (clampedS - segStart) / segLen;

  const dx = p1.x - p0.x;
  const dz = p1.z - p0.z;
  const invLen = 1 / (Math.hypot(dx, dz) || 1);

  return {
    x: p0.x + dx * t,
    z: p0.z + dz * t,
    tx: dx * invLen,
    tz: dz * invLen,
  };
}

/**
 * BAR / Supreme Commander drag-line formation sampler.
 * Distributes `count` units across 1 or more ranks along a drawn polyline.
 */
export function resamplePolylineToSlots(
  rawPoints: Vec2[],
  count: number,
  minSpacing = 1.75,
  rankDepth = 1.95,
  armyCentroid?: Vec2
): FormationSlot[] {
  if (count <= 0 || rawPoints.length === 0) return [];

  let points = simplifyPolyline(rawPoints, 0.35);
  let totalLen = 0;
  for (let i = 1; i < points.length; i++) {
    totalLen += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.z - points[i - 1]!.z);
  }

  if (points.length < 2 || totalLen < 0.5) {
    const anchor = points[0] ?? rawPoints[0]!;
    if (count === 1) {
      return [{ x: anchor.x, z: anchor.z, role: 'front', rankIndex: 0 }];
    }
    const lineHalf = Math.max(0.8, Math.min(count - 1, 5) * minSpacing * 0.5);
    points = [
      { x: anchor.x - lineHalf, z: anchor.z },
      { x: anchor.x + lineHalf, z: anchor.z },
    ];
    totalLen = lineHalf * 2;
  }

  const cumDist: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    const d = Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.z - points[i - 1]!.z);
    cumDist.push(cumDist[i - 1]! + d);
  }

  const maxPerRank =
    count === 1 ? 1 : Math.max(2, Math.min(count, Math.floor(totalLen / minSpacing) + 1));
  const numRanks = Math.ceil(count / maxPerRank);

  // Choose consistent rear-normal sign: if armyCentroid is provided, rear ranks offset toward armyCentroid
  // so Rank 0 always faces away from armyCentroid (toward the target/enemy direction).
  let rearSign = 1;
  if (armyCentroid) {
    const mid = samplePolylineAtArc(points, cumDist, totalLen * 0.5);
    const toArmyX = armyCentroid.x - mid.x;
    const toArmyZ = armyCentroid.z - mid.z;
    const rightRearX = -mid.tz;
    const rightRearZ = mid.tx;
    if (rightRearX * toArmyX + rightRearZ * toArmyZ < 0) {
      rearSign = -1;
    }
  }

  const slots: FormationSlot[] = [];
  for (let r = 0; r < numRanks; r++) {
    const rankCount = Math.min(maxPerRank, count - r * maxPerRank);
    const role: 'front' | 'back' = r === 0 ? 'front' : 'back';
    const offsetDist = r * rankDepth;

    for (let i = 0; i < rankCount; i++) {
      let s: number;
      if (rankCount === 1) {
        s = totalLen * 0.5;
      } else if (r > 0 && rankCount < maxPerRank && maxPerRank > 1) {
        const span = ((rankCount - 1) / (maxPerRank - 1)) * totalLen;
        const startS = (totalLen - span) * 0.5;
        s = startS + (i / (rankCount - 1)) * span;
      } else {
        s = (i / (rankCount - 1)) * totalLen;
      }

      const sample = samplePolylineAtArc(points, cumDist, s);
      const nx = -sample.tz * rearSign;
      const nz = sample.tx * rearSign;

      slots.push({
        x: sample.x + nx * offsetDist,
        z: sample.z + nz * offsetDist,
        role,
        rankIndex: r,
      });
    }
  }

  return slots;
}

/**
 * Assigns units to formation slots by role rank (melee front, ranged/siege back)
 * and runs greedy nearest matching + up to 3 passes of 2-opt path-uncrossing per rank band.
 */
export function assignUnitsToSlotsUncrossed(
  units: Array<{ id: number; x: number; z: number; roleRank: number }>,
  slots: FormationSlot[]
): Map<number, Vec2> {
  const result = new Map<number, Vec2>();
  if (units.length === 0 || slots.length === 0) return result;

  const sortedUnits = [...units].sort((a, b) => a.roleRank - b.roleRank || a.id - b.id);
  const sortedSlots = [...slots].sort((a, b) => a.rankIndex - b.rankIndex);

  // Group slots into contiguous rank bands
  const slotBands: FormationSlot[][] = [];
  for (let i = 0; i < sortedSlots.length; i++) {
    const s = sortedSlots[i]!;
    const lastBand = slotBands[slotBands.length - 1];
    if (!lastBand || lastBand[0]!.rankIndex !== s.rankIndex) {
      slotBands.push([s]);
    } else {
      lastBand.push(s);
    }
  }

  let unitOffset = 0;
  for (let b = 0; b < slotBands.length && unitOffset < sortedUnits.length; b++) {
    const bandSlots = slotBands[b]!;
    const takeCount = Math.min(bandSlots.length, sortedUnits.length - unitOffset);
    const bandUnits = sortedUnits.slice(unitOffset, unitOffset + takeCount);
    unitOffset += takeCount;

    // Greedy nearest assignment within this rank band
    const usedSlot = new Uint8Array(bandSlots.length);
    const assignedSlots: FormationSlot[] = new Array(bandUnits.length);

    for (let i = 0; i < bandUnits.length; i++) {
      const u = bandUnits[i]!;
      let bestIdx = -1;
      let bestDist = Infinity;
      for (let sIdx = 0; sIdx < bandSlots.length; sIdx++) {
        if (usedSlot[sIdx]) continue;
        const sl = bandSlots[sIdx]!;
        const d = Math.hypot(u.x - sl.x, u.z - sl.z);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = sIdx;
        }
      }
      if (bestIdx === -1) bestIdx = i % bandSlots.length;
      usedSlot[bestIdx] = 1;
      assignedSlots[i] = bandSlots[bestIdx]!;
    }

    // Up to 3 passes of 2-opt path-uncrossing
    const m = bandUnits.length;
    for (let pass = 0; pass < 3; pass++) {
      let swapped = false;
      for (let i = 0; i < m - 1; i++) {
        const ui = bandUnits[i]!;
        for (let j = i + 1; j < m; j++) {
          const uj = bandUnits[j]!;
          const si = assignedSlots[i]!;
          const sj = assignedSlots[j]!;
          const currCost =
            Math.hypot(ui.x - si.x, ui.z - si.z) + Math.hypot(uj.x - sj.x, uj.z - sj.z);
          const swapCost =
            Math.hypot(ui.x - sj.x, ui.z - sj.z) + Math.hypot(uj.x - si.x, uj.z - si.z);
          if (currCost > swapCost + 1e-3) {
            assignedSlots[i] = sj;
            assignedSlots[j] = si;
            swapped = true;
          }
        }
      }
      if (!swapped) break;
    }

    for (let i = 0; i < m; i++) {
      const u = bandUnits[i]!;
      const sl = assignedSlots[i]!;
      result.set(u.id, { x: sl.x, z: sl.z });
    }
  }

  // Fallback if there were more units than slots
  for (let i = unitOffset; i < sortedUnits.length; i++) {
    const u = sortedUnits[i]!;
    const fallback = sortedSlots[i % sortedSlots.length]!;
    result.set(u.id, { x: fallback.x, z: fallback.z });
  }

  return result;
}
