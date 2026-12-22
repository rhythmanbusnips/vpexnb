import {
  roadDistanceKmBetweenNodes,
  buildFullRoadTrack,
} from '../shared/cityGraph.mjs';

/**
 * Collection route optimization engine using Priority-Weighted Nearest Neighbor
 * + 2-Opt local search over the city street road graph.
 */

function legDistanceKm(a, b) {
  if (a.roadNodeId && b.roadNodeId) {
    return roadDistanceKmBetweenNodes(a.roadNodeId, b.roadNodeId);
  }
  return (Math.hypot((b.x || 0) - (a.x || 0), (b.y || 0) - (a.y || 0)) / 1000) * 5.0;
}

function routeDistanceKm(stops, depot) {
  if (!stops.length) return 0;
  let total = legDistanceKm(depot, stops[0]);
  for (let i = 0; i < stops.length - 1; i++) {
    total += legDistanceKm(stops[i], stops[i + 1]);
  }
  total += legDistanceKm(stops[stops.length - 1], depot);
  return total;
}

export function optimizeCollectionRoute(
  allBins,
  depot,
  { minFillPct = 70, maxStops = 8, zone = 'All Zones', binIds = null } = {}
) {
  let candidates = allBins.filter((b) => {
    if (binIds && binIds.length > 0) return binIds.includes(b.id);
    if (zone && zone !== 'All Zones' && b.zone !== zone) return false;
    return b.fillPct >= minFillPct;
  });

  candidates = [...candidates]
    .sort((a, b) => b.priorityScore - a.priorityScore || b.fillPct - a.fillPct)
    .slice(0, maxStops);

  if (candidates.length === 0) {
    return {
      stops: [],
      roadTrack: { waypoints: [], stopIndices: [] },
      baselineDistanceKm: 0,
      optimizedDistanceKm: 0,
      distanceSavedKm: 0,
      efficiencyGainPct: 0,
      estimatedMinutes: 0,
      timeSavedMin: 0,
      fuelSavedL: 0,
      co2SavedKg: 0,
      estimatedLoadKg: 0,
    };
  }

  // Baseline route: unoptimized static ID order
  const baselineOrder = [...candidates].sort((a, b) =>
    a.id.localeCompare(b.id)
  );
  const baselineDistanceKm = routeDistanceKm(baselineOrder, depot);

  // Step 1: Priority-Weighted Nearest Neighbor along street network
  const remaining = [...candidates];
  const route = [];
  let current = depot;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestCost = Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i];
      const dist = legDistanceKm(current, cand);
      const urgencyDiscount =
        cand.fillPct >= 90 ? 0.72 : cand.fillPct >= 80 ? 0.88 : 1.0;
      const cost = dist * urgencyDiscount;
      if (cost < bestCost) {
        bestCost = cost;
        bestIdx = i;
      }
    }

    const nextStop = remaining.splice(bestIdx, 1)[0];
    route.push(nextStop);
    current = nextStop;
  }

  // Step 2: 2-Opt local search to remove crossing street paths
  let improved = true;
  let iterations = 0;
  while (improved && iterations < 50) {
    improved = false;
    iterations++;
    for (let i = 0; i < route.length - 1; i++) {
      for (let j = i + 1; j < route.length; j++) {
        const candidateRoute = [
          ...route.slice(0, i),
          ...route.slice(i, j + 1).reverse(),
          ...route.slice(j + 1),
        ];
        if (
          routeDistanceKm(candidateRoute, depot) + 0.001 <
          routeDistanceKm(route, depot)
        ) {
          route.splice(0, route.length, ...candidateRoute);
          improved = true;
        }
      }
    }
  }

  const optimizedDistanceKm = routeDistanceKm(route, depot);
  const effectiveBaselineKm = Math.max(baselineDistanceKm, optimizedDistanceKm);
  const distanceSavedKm = Math.max(0, effectiveBaselineKm - optimizedDistanceKm);
  const efficiencyGainPct =
    effectiveBaselineKm > 0
      ? Number(((distanceSavedKm / effectiveBaselineKm) * 100).toFixed(1))
      : 0;

  const avgSpeedKmH = 26;
  const serviceMinPerBin = 4;
  const estimatedMinutes = Math.round(
    (optimizedDistanceKm / avgSpeedKmH) * 60 + route.length * serviceMinPerBin
  );
  const baselineMinutes = Math.round(
    (effectiveBaselineKm / avgSpeedKmH) * 60 + route.length * serviceMinPerBin
  );
  const timeSavedMin = Math.max(0, baselineMinutes - estimatedMinutes);

  const fuelSavedL = Number((distanceSavedKm * 0.38).toFixed(2));
  const co2SavedKg = Number((fuelSavedL * 2.68).toFixed(2));
  const estimatedLoadKg = Math.round(
    route.reduce((sum, b) => sum + (b.fillPct / 100) * (b.capacityKg || 120), 0)
  );

  let cumKm = 0;
  let prev = depot;
  const stops = route.map((b, idx) => {
    const legKm = legDistanceKm(prev, b);
    cumKm += legKm;
    prev = b;
    return {
      order: idx + 1,
      binId: b.id,
      roadNodeId: b.roadNodeId,
      location: b.location,
      zone: b.zone,
      fillPct: b.fillPct,
      status: b.status,
      priorityScore: b.priorityScore,
      x: b.x,
      y: b.y,
      lat: b.lat,
      lng: b.lng,
      legKm: Number(legKm.toFixed(2)),
      cumulativeKm: Number(cumKm.toFixed(2)),
      etaMinutes: Math.round((cumKm / avgSpeedKmH) * 60 + idx * serviceMinPerBin),
    };
  });

  const roadTrack = buildFullRoadTrack(depot.roadNodeId || 'n_depot', stops);

  return {
    stops,
    roadTrack,
    baselineDistanceKm: Number(effectiveBaselineKm.toFixed(2)),
    optimizedDistanceKm: Number(optimizedDistanceKm.toFixed(2)),
    distanceSavedKm: Number(distanceSavedKm.toFixed(2)),
    efficiencyGainPct,
    estimatedMinutes,
    timeSavedMin,
    fuelSavedL,
    co2SavedKg,
    estimatedLoadKg,
  };
}
