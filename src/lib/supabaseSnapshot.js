// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import {
  getBinStatus,
  getStatusLabel,
  predictBinOverflow,
  computePriorityScore,
} from '../../server/analytics.mjs';
import { optimizeCollectionRoute } from '../../server/optimizer.mjs';
import { DEPOT_NODE } from '../../shared/cityGraph.mjs';

export async function fetchSnapshotFromSupabase(supabase, zone = 'All Zones') {
  const [binsRes, readingsRes, alertsRes, runsRes, trucksRes] = await Promise.all([
    supabase.from('bins').select('*').order('id', { ascending: true }),
    supabase
      .from('bin_readings')
      .select('*')
      .order('recorded_at', { ascending: false })
      .limit(250),
    supabase
      .from('alerts')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(60),
    supabase
      .from('collection_runs')
      .select('*')
      .order('completed_at', { ascending: false })
      .limit(30),
    supabase.from('trucks').select('*').order('id', { ascending: true }),
  ]);

  if (binsRes.error) throw new Error(binsRes.error.message);

  const readingsByBin = {};
  for (const r of readingsRes.data || []) {
    if (!readingsByBin[r.bin_id]) readingsByBin[r.bin_id] = [];
    readingsByBin[r.bin_id].push(r);
  }

  const allBins = (binsRes.data || []).map((row) => {
    const history = (readingsByBin[row.id] || [])
      .slice(0, 24)
      .reverse()
      .map((r) => ({
        ts: new Date(r.recorded_at).getTime(),
        fillPct: r.fill_pct,
        distanceCm: r.distance_cm,
      }));

    const base = {
      id: row.id,
      deviceId: row.device_id,
      roadNodeId: row.road_node_id,
      location: row.location,
      zone: row.zone,
      wasteType: row.waste_type,
      x: row.x,
      y: row.y,
      lat: row.lat,
      lng: row.lng,
      capacityKg: row.capacity_kg,
      binHeightCm: row.bin_height_cm,
      fillPct: row.fill_pct,
      distanceCm: row.distance_cm,
      baseFillRatePerHour: row.base_fill_rate_per_hour,
      batteryPct: row.battery_pct,
      rssi: row.rssi,
      tempC: row.temp_c,
      sensorSource: row.sensor_source,
      wokwiLastSeen: row.wokwi_last_seen,
      lastUpdated: row.last_updated,
      lastCollectedAt: row.last_collected_at,
      history,
    };

    const status = getBinStatus(base.fillPct);
    const statusLabel = getStatusLabel(status);
    const prediction = predictBinOverflow(base);
    const enriched = {
      ...base,
      status,
      statusLabel,
      prediction,
      ledState:
        status === 'overflowing'
          ? 'red'
          : status === 'nearly_full'
          ? 'yellow'
          : 'green',
      buzzerActive: status === 'overflowing',
    };
    enriched.priorityScore = computePriorityScore(enriched, prediction);
    return enriched;
  });

  const filteredBins =
    zone && zone !== 'All Zones'
      ? allBins.filter((b) => b.zone === zone)
      : allBins;

  const priorityBins = [...filteredBins].sort(
    (a, b) => b.priorityScore - a.priorityScore || b.fillPct - a.fillPct
  );

  const counts = {
    empty: 0,
    partially_filled: 0,
    nearly_full: 0,
    overflowing: 0,
  };
  for (const b of filteredBins) counts[b.status] += 1;

  const route = optimizeCollectionRoute(filteredBins, DEPOT_NODE, {
    zone,
    maxStops: 8,
  });

  const forecastSeries = [0, 1, 2, 3, 4, 6].map((hrs) => {
    const pt = { horizon: hrs === 0 ? 'Now' : `+${hrs}h` };
    for (const b of priorityBins.slice(0, 5)) {
      pt[b.id] = Math.min(
        100,
        Number((b.fillPct + b.prediction.ratePerHour * hrs).toFixed(1))
      );
    }
    return pt;
  });

  const alerts = (alertsRes.data || []).map((a) => ({
    id: a.id,
    binId: a.bin_id,
    location: a.location,
    zone: a.zone,
    fillPct: a.fill_pct,
    status: a.status,
    statusLabel: a.status_label,
    severity: a.severity,
    message: a.message,
    acknowledged: a.acknowledged,
    resolved: a.resolved,
    createdAt: a.created_at,
  }));

  const hourlyTrend = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22].map((h) => {
    const diurnal =
      h >= 8 && h <= 13 ? 1.35 : h >= 17 && h <= 21 ? 1.45 : h <= 5 ? 0.45 : 0.9;
    return {
      hour: `${String(h).padStart(2, '0')}:00`,
      avgFillPct: Math.round(Math.min(92, Math.max(24, 34 + diurnal * 24))),
      generationRateKgHr: Math.round(45 * diurnal),
    };
  });

  const collectionHistory = (runsRes.data || []).map((r) => ({
    id: r.id,
    truckId: r.truck_id,
    zone: r.zone,
    binsCollected: r.bins_collected,
    binIds: r.bin_ids,
    loadKg: r.load_kg,
    distanceKm: r.distance_km,
    distanceSavedKm: r.distance_saved_km,
    fuelSavedL: r.fuel_saved_l,
    co2SavedKg: r.co2_saved_kg,
    durationMin: r.duration_min,
    completedAt: r.completed_at,
  }));

  return {
    timestamp: new Date().toISOString(),
    cloudMode: 'supabase-direct',
    depot: DEPOT_NODE,
    zones: [...new Set(allBins.map((b) => b.zone))],
    bins: filteredBins,
    priorityBins,
    alerts,
    activeAlerts: alerts.filter((a) => !a.resolved),
    route,
    trucks: (trucksRes.data || []).map((t) => ({
      id: t.id,
      name: t.name,
      driver: t.driver,
      capacityKg: t.capacity_kg,
      status: t.status,
      nextRun: t.next_run,
      x: t.x,
      y: t.y,
      headingDeg: t.heading_deg,
    })),
    collectionHistory,
    esp32Logs: (readingsRes.data || []).slice(0, 30).map((r) => ({
      id: `LOG-${r.id}`,
      binId: r.bin_id,
      deviceId: `ESP32-${r.bin_id}`,
      source: r.source,
      distanceCm: r.distance_cm,
      fillPct: r.fill_pct,
      rssi: r.rssi || -55,
      raw:
        r.raw_serial ||
        `[ESP32-${r.bin_id}] HC-SR04 echo=${r.distance_cm}cm | fill=${r.fill_pct}% | src=${r.source}`,
      ts: r.recorded_at,
    })),
    analytics: {
      totalBins: filteredBins.length,
      normalCount: counts.empty + counts.partially_filled,
      counts,
      avgFillPct: filteredBins.length
        ? Math.round(
            filteredBins.reduce((s, b) => s + b.fillPct, 0) / filteredBins.length
          )
        : 0,
      activeAlertsCount: alerts.filter((a) => !a.resolved).length,
      wokwiLiveCount: filteredBins.filter((b) => b.sensorSource === 'wokwi-live').length,
      hourlyTrend,
      forecastSeries,
      topPredictableBins: priorityBins.slice(0, 5).map((b) => ({
        id: b.id,
        location: b.location,
        fillPct: b.fillPct,
        ratePerHour: b.prediction.ratePerHour,
        hoursToOverflow: b.prediction.hoursToOverflow,
        status: b.status,
      })),
      totals: {
        totalSavedKm: Number(
          collectionHistory.reduce((s, r) => s + r.distanceSavedKm, 0).toFixed(1)
        ),
        totalCo2SavedKg: Number(
          collectionHistory.reduce((s, r) => s + r.co2SavedKg, 0).toFixed(1)
        ),
        totalCollectedKg: collectionHistory.reduce((s, r) => s + r.loadKg, 0),
        totalRuns: collectionHistory.length,
      },
    },
    settings: {
      simulationRunning: false,
      simulationSpeed: 1,
      nearlyFullThreshold: 70,
      overflowThreshold: 90,
      routeMaxStops: 8,
    },
  };
}
