import { computeFingerAnchor } from './fingerAnchor';
import type {
  AnchorBasis,
  FingerId,
  Handedness,
  PlacementAnchor,
  RingAnchor,
  Vector3Like,
} from './types';

export interface OneEuroFilterConfig {
  /** Minimum cutoff frequency in Hz (lower = smoother when stationary). */
  minCutoff: number;
  /** Speed coefficient (higher = less lag during fast motion). */
  beta: number;
  /** Cutoff frequency in Hz for the derivative low-pass filter. */
  dCutoff: number;
}

export const DEFAULT_ONE_EURO_CONFIG: OneEuroFilterConfig = {
  minCutoff: 1.6,
  beta: 0.35,
  dCutoff: 1.0,
};

function computeAlpha(cutoffHz: number, dtSeconds: number): number {
  const tau = 1 / (2 * Math.PI * Math.max(cutoffHz, 1e-4));
  return 1 / (1 + tau / Math.max(dtSeconds, 1e-4));
}

export class OneEuroScalarFilter {
  private readonly config: OneEuroFilterConfig;
  private lastTimestampMs: number | null = null;
  private lastFilteredValue = 0;
  private lastFilteredDerivative = 0;

  constructor(config: Partial<OneEuroFilterConfig> = {}) {
    this.config = {
      minCutoff: config.minCutoff ?? DEFAULT_ONE_EURO_CONFIG.minCutoff,
      beta: config.beta ?? DEFAULT_ONE_EURO_CONFIG.beta,
      dCutoff: config.dCutoff ?? DEFAULT_ONE_EURO_CONFIG.dCutoff,
    };
  }

  reset(): void {
    this.lastTimestampMs = null;
    this.lastFilteredValue = 0;
    this.lastFilteredDerivative = 0;
  }

  filter(value: number, timestampMs: number): number {
    if (!Number.isFinite(value)) {
      return this.lastTimestampMs !== null ? this.lastFilteredValue : 0;
    }

    if (this.lastTimestampMs === null) {
      this.lastTimestampMs = timestampMs;
      this.lastFilteredValue = value;
      this.lastFilteredDerivative = 0;
      return value;
    }

    const dtSeconds = Math.max((timestampMs - this.lastTimestampMs) / 1000, 1 / 240);
    this.lastTimestampMs = timestampMs;

    const rawDerivative = (value - this.lastFilteredValue) / dtSeconds;
    const alphaDerivative = computeAlpha(this.config.dCutoff, dtSeconds);
    const filteredDerivative =
      alphaDerivative * rawDerivative + (1 - alphaDerivative) * this.lastFilteredDerivative;
    this.lastFilteredDerivative = filteredDerivative;

    const adaptiveCutoff = this.config.minCutoff + this.config.beta * Math.abs(filteredDerivative);
    const alphaValue = computeAlpha(adaptiveCutoff, dtSeconds);
    const filteredValue = alphaValue * value + (1 - alphaValue) * this.lastFilteredValue;
    this.lastFilteredValue = filteredValue;

    return filteredValue;
  }
}

class OneEuroVector3Filter {
  private readonly fx: OneEuroScalarFilter;
  private readonly fy: OneEuroScalarFilter;
  private readonly fz: OneEuroScalarFilter;

  constructor(config: Partial<OneEuroFilterConfig> = {}) {
    this.fx = new OneEuroScalarFilter(config);
    this.fy = new OneEuroScalarFilter(config);
    this.fz = new OneEuroScalarFilter(config);
  }

  reset(): void {
    this.fx.reset();
    this.fy.reset();
    this.fz.reset();
  }

  filter(v: Vector3Like, timestampMs: number): Vector3Like {
    return {
      x: this.fx.filter(v.x, timestampMs),
      y: this.fy.filter(v.y, timestampMs),
      z: this.fz.filter(v.z, timestampMs),
    };
  }
}

function normalizeVec(v: Vector3Like, fallback: Vector3Like): Vector3Like {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-6) {
    return fallback;
  }
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function crossVec(a: Vector3Like, b: Vector3Like): Vector3Like {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function orthonormalizeBasis(rawAxis: Vector3Like, rawNormal: Vector3Like): AnchorBasis {
  const axis = normalizeVec(rawAxis, { x: 0, y: -1, z: 0 });
  const fallbackNormal = Math.abs(axis.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
  const side = normalizeVec(crossVec(rawNormal, axis), crossVec(fallbackNormal, axis));
  const normal = normalizeVec(crossVec(axis, side), fallbackNormal);

  return { axis, normal, side };
}

export class RingAnchorSmoother {
  private readonly posFilter: OneEuroVector3Filter;
  private readonly mcpFilter: OneEuroVector3Filter;
  private readonly pipFilter: OneEuroVector3Filter;
  private readonly axisFilter: OneEuroVector3Filter;
  private readonly normalFilter: OneEuroVector3Filter;
  private readonly proximalFilter: OneEuroScalarFilter;
  private readonly palmWidthFilter: OneEuroScalarFilter;

  private activeFinger: FingerId | null = null;
  private activeHandedness: Handedness | null = null;

  constructor(config: Partial<OneEuroFilterConfig> = {}) {
    this.posFilter = new OneEuroVector3Filter(config);
    this.mcpFilter = new OneEuroVector3Filter(config);
    this.pipFilter = new OneEuroVector3Filter(config);
    this.axisFilter = new OneEuroVector3Filter(config);
    this.normalFilter = new OneEuroVector3Filter(config);
    this.proximalFilter = new OneEuroScalarFilter(config);
    this.palmWidthFilter = new OneEuroScalarFilter(config);
  }

  reset(): void {
    this.posFilter.reset();
    this.mcpFilter.reset();
    this.pipFilter.reset();
    this.axisFilter.reset();
    this.normalFilter.reset();
    this.proximalFilter.reset();
    this.palmWidthFilter.reset();
    this.activeFinger = null;
    this.activeHandedness = null;
  }

  smooth(anchor: RingAnchor, timestampMs: number): RingAnchor {
    if (
      (this.activeFinger !== null && this.activeFinger !== anchor.finger) ||
      (this.activeHandedness !== null && this.activeHandedness !== anchor.handedness)
    ) {
      this.reset();
    }

    this.activeFinger = anchor.finger;
    this.activeHandedness = anchor.handedness;

    const position = this.posFilter.filter(anchor.position, timestampMs);
    const mcp = this.mcpFilter.filter(anchor.mcp, timestampMs);
    const pip = this.pipFilter.filter(anchor.pip, timestampMs);
    const rawAxis = this.axisFilter.filter(anchor.basis.axis, timestampMs);
    const rawNormal = this.normalFilter.filter(anchor.basis.normal, timestampMs);
    const basis = orthonormalizeBasis(rawAxis, rawNormal);

    return {
      finger: anchor.finger,
      handedness: anchor.handedness,
      position,
      mcp,
      pip,
      basis,
      proximalLength: this.proximalFilter.filter(anchor.proximalLength, timestampMs),
      palmWidth: this.palmWidthFilter.filter(anchor.palmWidth, timestampMs),
    };
  }
}

class SlotAnchorFilter {
  private readonly posFilter: OneEuroVector3Filter;
  private readonly axisFilter: OneEuroVector3Filter;
  private readonly normalFilter: OneEuroVector3Filter;
  private readonly scaleFilter: OneEuroScalarFilter;

  constructor(config: Partial<OneEuroFilterConfig> = {}) {
    this.posFilter = new OneEuroVector3Filter(config);
    this.axisFilter = new OneEuroVector3Filter(config);
    this.normalFilter = new OneEuroVector3Filter(config);
    this.scaleFilter = new OneEuroScalarFilter(config);
  }

  reset(): void {
    this.posFilter.reset();
    this.axisFilter.reset();
    this.normalFilter.reset();
    this.scaleFilter.reset();
  }

  smooth(anchor: PlacementAnchor, timestampMs: number): PlacementAnchor {
    const position = this.posFilter.filter(anchor.position, timestampMs);
    const rawAxis = this.axisFilter.filter(anchor.basis.axis, timestampMs);
    const rawNormal = this.normalFilter.filter(anchor.basis.normal, timestampMs);
    const basis = orthonormalizeBasis(rawAxis, rawNormal);
    const scaleReference = this.scaleFilter.filter(anchor.scaleReference, timestampMs);

    return {
      ...anchor,
      position,
      basis,
      scaleReference,
    };
  }
}

export class MultiAnchorSmoother {
  private readonly config: Partial<OneEuroFilterConfig>;
  private readonly slotFilters = new Map<string, SlotAnchorFilter>();

  constructor(config: Partial<OneEuroFilterConfig> = {}) {
    this.config = config;
  }

  reset(): void {
    for (const filter of this.slotFilters.values()) {
      filter.reset();
    }
    this.slotFilters.clear();
  }

  smoothAll(anchors: readonly PlacementAnchor[], timestampMs: number): PlacementAnchor[] {
    const activeIds = new Set<string>();
    const smoothed = anchors.map((anchor) => {
      activeIds.add(anchor.slotId);
      let slotFilter = this.slotFilters.get(anchor.slotId);
      if (!slotFilter) {
        slotFilter = new SlotAnchorFilter(this.config);
        this.slotFilters.set(anchor.slotId, slotFilter);
      }
      if (!anchor.visible) {
        slotFilter.reset();
        return anchor;
      }
      return slotFilter.smooth(anchor, timestampMs);
    });

    for (const [id, filter] of this.slotFilters.entries()) {
      if (!activeIds.has(id)) {
        filter.reset();
        this.slotFilters.delete(id);
      }
    }

    return smoothed;
  }
}

export const DEFAULT_TRACKING_GRACE_MS = 220;

export { computeFingerAnchor };
