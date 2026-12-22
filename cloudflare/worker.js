// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
/**
 * SmartBin Cloudflare Worker API (Cloudflare D1 + Supabase Edge Sync)
 * -------------------------------------------------------------------
 * - Uses Supabase Postgres automatically when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set.
 * - Uses Cloudflare D1 (`env.DB`) automatically out-of-the-box so Wokwi.com and the Dashboard
 *   work 100% live with zero extra setup!
 */

import {
  getBinStatus,
  getStatusLabel,
  predictBinOverflow,
  computePriorityScore,
} from '../server/analytics.mjs';
import { optimizeCollectionRoute } from '../server/optimizer.mjs';
import { DEPOT_NODE, ROAD_NODES, nodeToLatLng } from '../shared/cityGraph.mjs';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

function hasSupabaseAdmin(env) {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

async function sbFetch(env, path, options = {}) {
  const url = `${env.SUPABASE_URL}/rest/v1/${path}`;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const authHeaders = key.startsWith('sb_')
    ? { apikey: key }
    : { apikey: key, Authorization: `Bearer ${key}` };

  const res = await fetch(url, {
    ...options,
    headers: {
      ...authHeaders,
      'Content-Type': 'application/json',
      Prefer: options.prefer || 'return=representation',
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Supabase error (${res.status}): ${errText}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : [];
}

function hydrateBin(row, readingsByBin) {
  const readings = (readingsByBin[row.id] || [])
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
    history: readings,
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
}

async function loadRawTables(env) {
  if (hasSupabaseAdmin(env)) {
    const [binRows, readingRows, alertRows, runRows, truckRows] = await Promise.all([
      sbFetch(env, 'bins?select=*&order=id.asc'),
      sbFetch(env, 'bin_readings?select=*&order=recorded_at.desc&limit=300'),
      sbFetch(env, 'alerts?select=*&order=created_at.desc&limit=60'),
      sbFetch(env, 'collection_runs?select=*&order=completed_at.desc&limit=30'),
      sbFetch(env, 'trucks?select=*&order=id.asc'),
    ]);
    return {
      backend: 'cloudflare-supabase',
      binRows,
      readingRows,
      alertRows,
      runRows,
      truckRows,
    };
  }

  if (env.DB) {
    const [binsQ, readingsQ, alertsQ, runsQ, trucksQ] = await Promise.all([
      env.DB.prepare('SELECT * FROM bins ORDER BY id ASC').all(),
      env.DB.prepare('SELECT * FROM bin_readings ORDER BY recorded_at DESC LIMIT 300').all(),
      env.DB.prepare('SELECT * FROM alerts ORDER BY created_at DESC LIMIT 60').all(),
      env.DB.prepare('SELECT * FROM collection_runs ORDER BY completed_at DESC LIMIT 30').all(),
      env.DB.prepare('SELECT * FROM trucks ORDER BY id ASC').all(),
    ]);
    return {
      backend: 'cloudflare-d1',
      binRows: binsQ.results || [],
      readingRows: readingsQ.results || [],
      alertRows: alertsQ.results || [],
      runRows: (runsQ.results || []).map((r) => ({
        ...r,
        bin_ids: typeof r.bin_ids === 'string' ? JSON.parse(r.bin_ids) : r.bin_ids,
      })),
      truckRows: trucksQ.results || [],
    };
  }

  throw new Error('No database configured (missing D1 binding and Supabase service key).');
}

async function buildSnapshot(env, zone = 'All Zones') {
  const { backend, binRows, readingRows, alertRows, runRows, truckRows } =
    await loadRawTables(env);

  const readingsByBin = {};
  for (const r of readingRows) {
    if (!readingsByBin[r.bin_id]) readingsByBin[r.bin_id] = [];
    readingsByBin[r.bin_id].push(r);
  }

  const allBins = binRows.map((row) => hydrateBin(row, readingsByBin));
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
  const zoneMap = {};
  for (const b of filteredBins) {
    counts[b.status] += 1;
    if (!zoneMap[b.zone]) {
      zoneMap[b.zone] = {
        zone: b.zone,
        total: 0,
        avgFill: 0,
        overflowing: 0,
        nearlyFull: 0,
        avgRate: 0,
      };
    }
    const z = zoneMap[b.zone];
    z.total += 1;
    z.avgFill += b.fillPct;
    z.avgRate += b.prediction.ratePerHour;
    if (b.status === 'overflowing') z.overflowing += 1;
    if (b.status === 'nearly_full') z.nearlyFull += 1;
  }

  const zonesSummary = Object.values(zoneMap).map((z) => ({
    ...z,
    avgFill: Math.round(z.avgFill / z.total),
    avgRate: Number((z.avgRate / z.total).toFixed(2)),
  }));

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

  const hourlyTrend = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22].map((h) => {
    const diurnal =
      h >= 8 && h <= 13 ? 1.35 : h >= 17 && h <= 21 ? 1.45 : h <= 5 ? 0.45 : 0.9;
    return {
      hour: `${String(h).padStart(2, '0')}:00`,
      avgFillPct: Math.round(Math.min(92, Math.max(24, 34 + diurnal * 24))),
      generationRateKgHr: Math.round(45 * diurnal),
    };
  });

  const alerts = alertRows.map((a) => ({
    id: a.id,
    binId: a.bin_id,
    location: a.location,
    zone: a.zone,
    fillPct: a.fill_pct,
    status: a.status,
    statusLabel: a.status_label,
    severity: a.severity,
    message: a.message,
    acknowledged: Boolean(a.acknowledged),
    resolved: Boolean(a.resolved),
    createdAt: a.created_at,
  }));

  const collectionHistory = runRows.map((r) => ({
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
    cloudMode: backend,
    depot: DEPOT_NODE,
    zones: [...new Set(allBins.map((b) => b.zone))],
    bins: filteredBins,
    priorityBins,
    alerts,
    activeAlerts: alerts.filter((a) => !a.resolved),
    route,
    trucks: truckRows.map((t) => ({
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
    esp32Logs: readingRows.slice(0, 30).map((r) => ({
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
      zones: zonesSummary,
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
      simulationRunning: true,
      simulationSpeed: 1,
      nearlyFullThreshold: 70,
      overflowThreshold: 90,
      routeMaxStops: 8,
    },
  };
}

async function handleTelemetry(env, body) {
  if (!body.binId) throw new Error('binId is required');
  const nowIso = new Date().toISOString();
  const source = body.source || 'wokwi-live';

  let binRow = null;
  if (hasSupabaseAdmin(env)) {
    const existing = await sbFetch(
      env,
      `bins?id=eq.${encodeURIComponent(body.binId)}&select=*`
    );
    binRow = existing[0];
  } else if (env.DB) {
    binRow = await env.DB.prepare('SELECT * FROM bins WHERE lower(id) = lower(?)')
      .bind(body.binId)
      .first();
  }

  if (!binRow) throw new Error(`Bin ${body.binId} not found`);

  const height = Number(body.binHeightCm) || binRow.bin_height_cm || 100;
  let distanceCm = Number(body.distanceCm);
  let fillPct = Number(body.fillPct);

  if (!Number.isNaN(distanceCm)) {
    distanceCm = Math.max(0, Math.min(height, Number(distanceCm.toFixed(1))));
    fillPct = Number(
      Math.max(0, Math.min(100, ((height - distanceCm) / height) * 100)).toFixed(1)
    );
  } else if (!Number.isNaN(fillPct)) {
    fillPct = Math.max(0, Math.min(100, Number(fillPct.toFixed(1))));
    distanceCm = Number((((100 - fillPct) / 100) * height).toFixed(1));
  } else {
    throw new Error('distanceCm or fillPct required');
  }

  const rssi = typeof body.rssi === 'number' ? body.rssi : binRow.rssi;
  const tempC = typeof body.tempC === 'number' ? body.tempC : binRow.temp_c;
  const wokwiLastSeen = source === 'wokwi-live' ? nowIso : binRow.wokwi_last_seen;
  const status = getBinStatus(fillPct);
  const statusLabel = getStatusLabel(status);
  const severity = fillPct >= 90 ? 'critical' : 'warning';
  const alertMsg =
    severity === 'critical'
      ? `Overflowing at ${fillPct}% capacity — immediate dispatch required`
      : `Approaching capacity (${fillPct}%) — urgent collection soon`;

  if (hasSupabaseAdmin(env)) {
    await sbFetch(env, `bins?id=eq.${encodeURIComponent(binRow.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        fill_pct: fillPct,
        distance_cm: distanceCm,
        rssi,
        temp_c: tempC,
        sensor_source: source,
        wokwi_last_seen: wokwiLastSeen,
        last_updated: nowIso,
      }),
    });
    await sbFetch(env, 'bin_readings', {
      method: 'POST',
      body: JSON.stringify({
        bin_id: binRow.id,
        fill_pct: fillPct,
        distance_cm: distanceCm,
        rssi,
        temp_c: tempC,
        source,
        raw_serial: body.rawSerial || null,
        recorded_at: nowIso,
      }),
    });
    if (fillPct >= 70) {
      await sbFetch(env, 'alerts', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates',
        body: JSON.stringify({
          id: `ALT-${binRow.id}`,
          bin_id: binRow.id,
          location: binRow.location,
          zone: binRow.zone,
          fill_pct: fillPct,
          status,
          status_label: statusLabel,
          severity,
          message: alertMsg,
          resolved: false,
          created_at: nowIso,
        }),
      });
    } else {
      await sbFetch(
        env,
        `alerts?bin_id=eq.${encodeURIComponent(binRow.id)}&resolved=eq.false`,
        { method: 'PATCH', body: JSON.stringify({ resolved: true }) }
      );
    }
  } else if (env.DB) {
    await env.DB.prepare(
      `UPDATE bins SET fill_pct = ?, distance_cm = ?, rssi = ?, temp_c = ?, sensor_source = ?, wokwi_last_seen = ?, last_updated = ? WHERE id = ?`
    )
      .bind(fillPct, distanceCm, rssi, tempC, source, wokwiLastSeen, nowIso, binRow.id)
      .run();

    await env.DB.prepare(
      `INSERT INTO bin_readings (bin_id, fill_pct, distance_cm, rssi, temp_c, source, raw_serial, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(binRow.id, fillPct, distanceCm, rssi, tempC, source, body.rawSerial || null, nowIso)
      .run();

    if (fillPct >= 70) {
      await env.DB.prepare(
        `INSERT INTO alerts (id, bin_id, location, zone, fill_pct, status, status_label, severity, message, acknowledged, resolved, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
         ON CONFLICT(id) DO UPDATE SET fill_pct=excluded.fill_pct, status=excluded.status, status_label=excluded.status_label, severity=excluded.severity, message=excluded.message, resolved=0, created_at=excluded.created_at`
      )
        .bind(
          `ALT-${binRow.id}`,
          binRow.id,
          binRow.location,
          binRow.zone,
          fillPct,
          status,
          statusLabel,
          severity,
          alertMsg,
          nowIso
        )
        .run();
    } else {
      await env.DB.prepare(
        `UPDATE alerts SET resolved = 1 WHERE bin_id = ? AND resolved = 0`
      )
        .bind(binRow.id)
        .run();
    }
  }

  return { ok: true, binId: binRow.id, fillPct, distanceCm, status };
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (path === '/api/health') {
        return jsonResponse({
          ok: true,
          runtime: 'cloudflare-worker',
          database: hasSupabaseAdmin(env) ? 'supabase' : env.DB ? 'cloudflare-d1' : 'none',
        });
      }

      if (path === '/api/state' && request.method === 'GET') {
        const zone = url.searchParams.get('zone') || 'All Zones';
        return jsonResponse(await buildSnapshot(env, zone));
      }

      if (path === '/api/iot/telemetry' && request.method === 'POST') {
        const body = await request.json();
        return jsonResponse(await handleTelemetry(env, body));
      }

      const sensorMatch = path.match(/^\/api\/bins\/([^/]+)\/sensor$/);
      if (sensorMatch && request.method === 'POST') {
        const binId = decodeURIComponent(sensorMatch[1]);
        const body = await request.json();
        return jsonResponse(
          await handleTelemetry(env, {
            ...body,
            binId,
            source: body.source || 'virtual-esp32',
          })
        );
      }

      const emptyMatch = path.match(/^\/api\/bins\/([^/]+)\/empty$/);
      if (emptyMatch && request.method === 'POST') {
        const binId = decodeURIComponent(emptyMatch[1]);
        const res = await handleTelemetry(env, {
          binId,
          fillPct: 4,
          source: 'collection',
        });
        return jsonResponse(res);
      }

      if (path === '/api/bins' && request.method === 'POST') {
        const body = await request.json();
        const cleanId = body.id || `B-${Math.floor(130 + Math.random() * 800)}`;
        const nodeKeys = Object.keys(ROAD_NODES);
        const roadNodeId = body.roadNodeId && ROAD_NODES[body.roadNodeId] ? body.roadNodeId : nodeKeys[0];
        const node = ROAD_NODES[roadNodeId];
        const x = node.x + 12;
        const y = node.y - 12;
        const { lat, lng } = nodeToLatLng(x, y);
        const fillPct = Number(body.fillPct ?? 18);
        const distanceCm = Number((((100 - fillPct) / 100) * 100).toFixed(1));
        const nowIso = new Date().toISOString();

        if (hasSupabaseAdmin(env)) {
          await sbFetch(env, 'bins', {
            method: 'POST',
            body: JSON.stringify({
              id: cleanId,
              device_id: `ESP32-${cleanId}`,
              road_node_id: roadNodeId,
              location: body.location || node.label,
              zone: body.zone || 'Market Area',
              waste_type: body.wasteType || 'Mixed Municipal',
              x,
              y,
              lat,
              lng,
              fill_pct: fillPct,
              distance_cm: distanceCm,
              last_updated: nowIso,
            }),
          });
        } else if (env.DB) {
          await env.DB.prepare(
            `INSERT INTO bins (id, device_id, road_node_id, location, zone, waste_type, x, y, lat, lng, fill_pct, distance_cm, last_updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
            .bind(
              cleanId,
              `ESP32-${cleanId}`,
              roadNodeId,
              body.location || node.label,
              body.zone || 'Market Area',
              body.wasteType || 'Mixed Municipal',
              x,
              y,
              lat,
              lng,
              fillPct,
              distanceCm,
              nowIso
            )
            .run();
        }
        return jsonResponse({ id: cleanId, location: body.location || node.label }, 201);
      }

      if (path === '/api/route/optimize' && request.method === 'POST') {
        const body = await request.json();
        const snapshot = await buildSnapshot(env, body.zone || 'All Zones');
        const route = optimizeCollectionRoute(snapshot.bins, DEPOT_NODE, {
          zone: body.zone || 'All Zones',
          minFillPct: Number(body.minFillPct ?? 70),
          maxStops: Number(body.maxStops ?? 8),
        });
        return jsonResponse(route);
      }

      if (path === '/api/route/dispatch' && request.method === 'POST') {
        const body = await request.json();
        const snapshot = await buildSnapshot(env, body.zone || 'All Zones');
        const route = optimizeCollectionRoute(snapshot.bins, DEPOT_NODE, {
          zone: body.zone || 'All Zones',
          minFillPct: Number(body.minFillPct ?? 70),
          maxStops: 8,
        });
        if (!route.stops.length) {
          return jsonResponse({ message: 'No bins require collection right now', route });
        }

        for (const stop of route.stops) {
          await handleTelemetry(env, {
            binId: stop.binId,
            fillPct: 4,
            source: 'collection',
          });
        }

        const nowIso = new Date().toISOString();
        const runId = `COL-${Date.now().toString().slice(-6)}`;
        const binIds = route.stops.map((s) => s.binId);
        const zoneName =
          body.zone && body.zone !== 'All Zones' ? body.zone : 'Multi-Zone Priority';

        if (hasSupabaseAdmin(env)) {
          await sbFetch(env, 'collection_runs', {
            method: 'POST',
            body: JSON.stringify({
              id: runId,
              truck_id: body.truckId || 'T-07',
              zone: zoneName,
              bins_collected: route.stops.length,
              bin_ids: binIds,
              load_kg: route.estimatedLoadKg,
              distance_km: route.optimizedDistanceKm,
              distance_saved_km: route.distanceSavedKm,
              fuel_saved_l: route.fuelSavedL,
              co2_saved_kg: route.co2SavedKg,
              duration_min: route.estimatedMinutes,
              completed_at: nowIso,
            }),
          });
        } else if (env.DB) {
          await env.DB.prepare(
            `INSERT INTO collection_runs (id, truck_id, zone, bins_collected, bin_ids, load_kg, distance_km, distance_saved_km, fuel_saved_l, co2_saved_kg, duration_min, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
            .bind(
              runId,
              body.truckId || 'T-07',
              zoneName,
              route.stops.length,
              JSON.stringify(binIds),
              route.estimatedLoadKg,
              route.optimizedDistanceKm,
              route.distanceSavedKm,
              route.fuelSavedL,
              route.co2SavedKg,
              route.estimatedMinutes,
              nowIso
            )
            .run();
        }

        return jsonResponse({ ok: true, message: 'Collection run completed', route });
      }

      const ackMatch = path.match(/^\/api\/alerts\/([^/]+)\/acknowledge$/);
      if (ackMatch && request.method === 'POST') {
        const alertId = decodeURIComponent(ackMatch[1]);
        if (hasSupabaseAdmin(env)) {
          await sbFetch(env, `alerts?id=eq.${encodeURIComponent(alertId)}`, {
            method: 'PATCH',
            body: JSON.stringify({ acknowledged: true }),
          });
        } else if (env.DB) {
          await env.DB.prepare('UPDATE alerts SET acknowledged = 1 WHERE id = ?')
            .bind(alertId)
            .run();
        }
        return jsonResponse({ ok: true });
      }

      const resMatch = path.match(/^\/api\/alerts\/([^/]+)\/resolve$/);
      if (resMatch && request.method === 'POST') {
        const alertId = decodeURIComponent(resMatch[1]);
        if (hasSupabaseAdmin(env)) {
          await sbFetch(env, `alerts?id=eq.${encodeURIComponent(alertId)}`, {
            method: 'PATCH',
            body: JSON.stringify({ resolved: true }),
          });
        } else if (env.DB) {
          await env.DB.prepare('UPDATE alerts SET resolved = 1 WHERE id = ?')
            .bind(alertId)
            .run();
        }
        return jsonResponse({ ok: true });
      }

      if (path === '/api/settings' && request.method === 'POST') {
        return jsonResponse({ ok: true, ...(await request.json()) });
      }

      if (path === '/api/reports/export' && request.method === 'GET') {
        const snapshot = await buildSnapshot(env, 'All Zones');
        const headers = [
          'Bin ID',
          'Device ID',
          'Location',
          'Zone',
          'Fill %',
          'Distance (cm)',
          'Status',
          'Priority Score',
          'Rate (%/hr)',
          'Overflow ETA (hrs)',
        ];
        const rows = snapshot.bins.map((b) => [
          b.id,
          b.deviceId,
          `"${b.location}"`,
          `"${b.zone}"`,
          b.fillPct,
          b.distanceCm,
          b.statusLabel,
          b.priorityScore,
          b.prediction?.ratePerHour ?? 0,
          b.prediction?.hoursToOverflow ?? 0,
        ]);
        const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
        return new Response(csv, {
          status: 200,
          headers: {
            'Content-Type': 'text/csv',
            'Content-Disposition': 'attachment; filename="smartbin-municipal-report.csv"',
            ...CORS_HEADERS,
          },
        });
      }

      return jsonResponse({ error: 'Not found' }, 404);
    } catch (err) {
      return jsonResponse({ error: err.message }, 500);
    }
  },
};
