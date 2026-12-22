/**
 * Predictive analytics & status classification for SmartBin IoT waste sensors.
 */

export function getBinStatus(fillPct) {
  if (fillPct >= 90) return 'overflowing';
  if (fillPct >= 70) return 'nearly_full';
  if (fillPct >= 20) return 'partially_filled';
  return 'empty';
}

export function getStatusLabel(status) {
  switch (status) {
    case 'overflowing':
      return 'Overflowing';
    case 'nearly_full':
      return 'Almost Full';
    case 'partially_filled':
      return 'Partially Filled';
    case 'empty':
    default:
      return 'Empty';
  }
}

const ZONE_CRITICALITY = {
  'Market Area': 95,
  'Bus Depot': 90,
  'Station Road': 85,
  'School Lane': 82,
  'Riverside St.': 78,
  'Central Park': 72,
  'Lake View': 68,
  'Temple Square': 75,
};

/**
 * Predicts time to overflow (90%) and full capacity (100%) using weighted
 * linear regression over recent fill-level readings since the last collection.
 */
export function predictBinOverflow(bin, nowMs = Date.now()) {
  const history = bin.history || [];
  // Extract samples after the most recent collection drop (>20% drop)
  let startIdx = 0;
  for (let i = history.length - 1; i > 0; i--) {
    if (history[i - 1].fillPct - history[i].fillPct > 20) {
      startIdx = i;
      break;
    }
  }
  const segment = history.slice(startIdx);

  let regressionSlope = null;
  let confidence = 0.72;

  if (segment.length >= 3) {
    const t0 = segment[0].ts;
    const points = segment.map((pt, idx) => ({
      x: (pt.ts - t0) / 3600000, // hours
      y: pt.fillPct,
      w: (idx + 1) / segment.length, // emphasize recent readings
    }));

    const sumW = points.reduce((s, p) => s + p.w, 0);
    const meanX = points.reduce((s, p) => s + p.w * p.x, 0) / sumW;
    const meanY = points.reduce((s, p) => s + p.w * p.y, 0) / sumW;

    let num = 0;
    let den = 0;
    let ssTot = 0;
    for (const p of points) {
      num += p.w * (p.x - meanX) * (p.y - meanY);
      den += p.w * (p.x - meanX) * (p.x - meanX);
      ssTot += p.w * (p.y - meanY) * (p.y - meanY);
    }

    if (den > 0.001) {
      const slope = num / den;
      if (slope > 0.05) {
        regressionSlope = slope;
        // R^2 estimate for confidence
        const intercept = meanY - slope * meanX;
        let ssRes = 0;
        for (const p of points) {
          const pred = intercept + slope * p.x;
          ssRes += p.w * (p.y - pred) * (p.y - pred);
        }
        const r2 = ssTot > 0 ? Math.max(0, 1 - ssRes / ssTot) : 0.7;
        confidence = Number((0.68 + Math.min(0.29, r2 * 0.29)).toFixed(2));
      }
    }
  }

  const baseRate = bin.baseFillRatePerHour || 3.2;
  const effectiveRate =
    regressionSlope !== null
      ? Number((0.65 * regressionSlope + 0.35 * baseRate).toFixed(2))
      : Number(baseRate.toFixed(2));

  const safeRate = Math.max(0.4, effectiveRate);
  const hoursToOverflow =
    bin.fillPct >= 90 ? 0 : Number(((90 - bin.fillPct) / safeRate).toFixed(1));
  const hoursToFull =
    bin.fillPct >= 100 ? 0 : Number(((100 - bin.fillPct) / safeRate).toFixed(1));

  const predictedOverflowAt = new Date(
    nowMs + hoursToOverflow * 3600000
  ).toISOString();
  const predictedFullAt = new Date(
    nowMs + hoursToFull * 3600000
  ).toISOString();

  let trend = 'steady';
  if (safeRate >= 5.5) trend = 'spiking';
  else if (safeRate <= 2.2) trend = 'slow';

  return {
    ratePerHour: safeRate,
    hoursToOverflow,
    hoursToFull,
    predictedOverflowAt,
    predictedFullAt,
    confidence,
    trend,
  };
}

export function computePriorityScore(bin, prediction) {
  const fillComponent = Math.min(100, bin.fillPct) * 0.65;

  let urgency = 10;
  if (prediction.hoursToOverflow <= 0) urgency = 100;
  else if (prediction.hoursToOverflow <= 1.5) urgency = 92;
  else if (prediction.hoursToOverflow <= 3) urgency = 78;
  else if (prediction.hoursToOverflow <= 6) urgency = 58;
  else if (prediction.hoursToOverflow <= 12) urgency = 35;

  const zoneScore = ZONE_CRITICALITY[bin.zone] || 70;
  const score = fillComponent + urgency * 0.25 + zoneScore * 0.1;
  return Math.round(Math.min(100, score));
}
