import {
  getBinStatus,
  getStatusLabel,
  predictBinOverflow,
  computePriorityScore,
} from './analytics.mjs';
import { optimizeCollectionRoute } from './optimizer.mjs';
import {
  ROAD_NODES,
  DEPOT_NODE,
  SEED_BINS_12,
  nodeToLatLng,
} from '../shared/cityGraph.mjs';

export const DEPOT = DEPOT_NODE;

function buildSeedHistory(fillPct, rate, binHeightCm, nowMs) {
  const history = [];
  const points = 12; // every 1.5h over 18h
  let cursor = fillPct;
  const arr = [];
  for (let i = 0; i < points; i++) {
    const ts = nowMs - i * 90 * 60 * 1000;
    const clamped = Math.max(4, Math.min(100, Number(cursor.toFixed(1))));
    arr.unshift({
      ts,
      fillPct: clamped,
      distanceCm: Number((((100 - clamped) / 100) * binHeightCm).toFixed(1)),
    });
    const stepDrop = rate * 1.5 * (0.85 + Math.random() * 0.3);
    cursor -= stepDrop;
    if (cursor < 5 && i < points - 3) {
      cursor = 86;
    }
  }
  history.push(...arr);
  return history;
}

export class SmartWasteEngine {
  constructor() {
    this.listeners = new Set();
    this.settings = {
      simulationRunning: true,
      simulationSpeed: 1,
      nearlyFullThreshold: 70,
      overflowThreshold: 90,
      autoAlerts: true,
      routeMaxStops: 8,
    };

    const nowMs = Date.now();
    this.bins = SEED_BINS_12.map((seed, idx) => {
      const roadNode = ROAD_NODES[seed.roadNodeId] || ROAD_NODES.n_market;
      const x = roadNode.x + (seed.offsetX || 0);
      const y = roadNode.y + (seed.offsetY || 0);
      const { lat, lng } = nodeToLatLng(x, y);
      const binHeightCm = 100;
      const distanceCm = Number(
        (((100 - seed.fillPct) / 100) * binHeightCm).toFixed(1)
      );

      const bin = {
        id: seed.id,
        deviceId: `ESP32-${seed.id}`,
        roadNodeId: seed.roadNodeId,
        location: seed.location,
        zone: seed.zone,
        wasteType: seed.wasteType,
        x,
        y,
        lat,
        lng,
        capacityKg: 120,
        binHeightCm,
        fillPct: seed.fillPct,
        distanceCm,
        baseFillRatePerHour: seed.rate,
        batteryPct: Math.round(78 + ((idx * 5) % 21)),
        rssi: -52 - ((idx * 3) % 20),
        tempC: Number((24.4 + ((idx * 1.2) % 7.5)).toFixed(1)),
        sensorSource: 'virtual-esp32',
        wokwiLastSeen: null,
        lastUpdated: new Date(nowMs - ((idx * 35) % 140) * 1000).toISOString(),
        lastCollectedAt: new Date(
          nowMs - (5 + (idx % 14)) * 3600 * 1000
        ).toISOString(),
        history: buildSeedHistory(seed.fillPct, seed.rate, binHeightCm, nowMs),
      };
      return this.#enrichBin(bin, nowMs);
    });

    this.alerts = this.#seedInitialAlerts(nowMs);
    this.collectionHistory = this.#seedCollectionHistory(nowMs);
    this.esp32Logs = this.#seedEsp32Logs(nowMs);

    this.trucks = [
      {
        id: 'T-07',
        name: 'Truck T-07',
        driver: 'A. Sharma',
        capacityKg: 1500,
        status: 'ready',
        nextRun: '4:30 PM',
        x: DEPOT.x,
        y: DEPOT.y,
        headingDeg: 0,
        activeWaypointIndex: -1,
        activeWaypoints: [],
        activeStopIndex: -1,
        activeStops: [],
        collectedInRun: 0,
      },
      {
        id: 'T-04',
        name: 'Truck T-04',
        driver: 'M. Verma',
        capacityKg: 1200,
        status: 'ready',
        nextRun: '6:00 PM',
        x: DEPOT.x,
        y: DEPOT.y,
        headingDeg: 0,
        activeWaypointIndex: -1,
        activeWaypoints: [],
        activeStopIndex: -1,
        activeStops: [],
        collectedInRun: 0,
      },
    ];

    this.activeRouteRunTimer = null;
    this.simTimer = setInterval(() => {
      if (this.settings.simulationRunning) {
        this.tickSimulation();
      }
    }, 3500);
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  #broadcast(eventType = 'state_update', extra = {}) {
    const payload = {
      type: eventType,
      timestamp: new Date().toISOString(),
      ...extra,
    };
    for (const fn of this.listeners) {
      try {
        fn(payload);
      } catch {
        // ignore closed listener
      }
    }
  }

  #enrichBin(bin, nowMs = Date.now()) {
    const status = getBinStatus(bin.fillPct);
    const statusLabel = getStatusLabel(status);
    const prediction = predictBinOverflow(bin, nowMs);
    const enriched = {
      ...bin,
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

  #seedInitialAlerts(nowMs) {
    const criticalBins = this.bins
      .filter((b) => b.fillPct >= 75)
      .sort((a, b) => b.fillPct - a.fillPct);
    return criticalBins.map((b, idx) => ({
      id: `ALT-${1000 + idx}`,
      binId: b.id,
      location: b.location,
      zone: b.zone,
      fillPct: b.fillPct,
      status: b.status,
      statusLabel: b.statusLabel,
      severity: b.fillPct >= 90 ? 'critical' : 'warning',
      message:
        b.fillPct >= 90
          ? `Overflowing at ${b.fillPct}% capacity — immediate dispatch required`
          : `Approaching capacity (${b.fillPct}%) — predicted overflow in ${b.prediction.hoursToOverflow}h`,
      createdAt: new Date(nowMs - idx * 4 * 60 * 1000).toISOString(),
      acknowledged: false,
      resolved: false,
    }));
  }

  #seedCollectionHistory(nowMs) {
    const records = [
      { truckId: 'T-07', zone: 'Market Area', binsCollected: 5, loadKg: 495, distanceKm: 6.4, savedKm: 2.3, durationMin: 34, hoursAgo: 4 },
      { truckId: 'T-04', zone: 'Station Road', binsCollected: 4, loadKg: 390, distanceKm: 5.2, savedKm: 1.9, durationMin: 28, hoursAgo: 11 },
      { truckId: 'T-07', zone: 'Central Park', binsCollected: 4, loadKg: 365, distanceKm: 5.0, savedKm: 1.7, durationMin: 26, hoursAgo: 22 },
      { truckId: 'T-04', zone: 'Riverside St.', binsCollected: 6, loadKg: 580, distanceKm: 7.4, savedKm: 2.9, durationMin: 40, hoursAgo: 31 },
      { truckId: 'T-07', zone: 'Bus Depot', binsCollected: 5, loadKg: 510, distanceKm: 6.8, savedKm: 2.5, durationMin: 35, hoursAgo: 48 },
    ];
    return records.map((r, idx) => ({
      id: `COL-${202600 + idx}`,
      truckId: r.truckId,
      zone: r.zone,
      binsCollected: r.binsCollected,
      binIds: this.bins.slice(0, r.binsCollected).map((b) => b.id),
      loadKg: r.loadKg,
      distanceKm: r.distanceKm,
      distanceSavedKm: r.savedKm,
      fuelSavedL: Number((r.savedKm * 0.38).toFixed(2)),
      co2SavedKg: Number((r.savedKm * 0.38 * 2.68).toFixed(2)),
      durationMin: r.durationMin,
      completedAt: new Date(nowMs - r.hoursAgo * 3600 * 1000).toISOString(),
    }));
  }

  #seedEsp32Logs(nowMs) {
    return this.bins.slice(0, 6).map((b, i) => ({
      id: `LOG-${nowMs}-${i}`,
      binId: b.id,
      deviceId: b.deviceId,
      source: b.sensorSource,
      distanceCm: b.distanceCm,
      fillPct: b.fillPct,
      status: b.statusLabel,
      rssi: b.rssi,
      raw: `[${b.deviceId}] HC-SR04 echo=${b.distanceCm}cm | fill=${b.fillPct}% | LED=${b.ledState.toUpperCase()} | RSSI=${b.rssi}dBm`,
      ts: new Date(nowMs - i * 4000).toISOString(),
    }));
  }

  #maybeEmitAlert(bin) {
    if (!this.settings.autoAlerts) return;
    if (bin.fillPct < this.settings.nearlyFullThreshold) return;

    const existingActive = this.alerts.find(
      (a) => !a.resolved && a.binId === bin.id
    );
    const severity =
      bin.fillPct >= this.settings.overflowThreshold ? 'critical' : 'warning';

    if (existingActive) {
      if (existingActive.severity !== severity) {
        existingActive.severity = severity;
        existingActive.fillPct = bin.fillPct;
        existingActive.status = bin.status;
        existingActive.statusLabel = bin.statusLabel;
        existingActive.message =
          severity === 'critical'
            ? `Overflowing at ${bin.fillPct}% capacity — immediate dispatch required`
            : `Approaching capacity (${bin.fillPct}%) — predicted overflow in ${bin.prediction.hoursToOverflow}h`;
        existingActive.createdAt = new Date().toISOString();
      } else {
        existingActive.fillPct = bin.fillPct;
      }
      return;
    }

    this.alerts.unshift({
      id: `ALT-${Date.now()}-${Math.floor(Math.random() * 100)}`,
      binId: bin.id,
      location: bin.location,
      zone: bin.zone,
      fillPct: bin.fillPct,
      status: bin.status,
      statusLabel: bin.statusLabel,
      severity,
      message:
        severity === 'critical'
          ? `Overflowing at ${bin.fillPct}% capacity — immediate dispatch required`
          : `Approaching capacity (${bin.fillPct}%) — predicted overflow in ${bin.prediction.hoursToOverflow}h`,
      createdAt: new Date().toISOString(),
      acknowledged: false,
      resolved: false,
    });
  }

  tickSimulation() {
    const nowMs = Date.now();
    const simHours = (6 / 60) * this.settings.simulationSpeed;

    this.bins = this.bins.map((bin) => {
      if (
        bin.sensorSource === 'wokwi-live' &&
        bin.wokwiLastSeen &&
        nowMs - new Date(bin.wokwiLastSeen).getTime() < 25000
      ) {
        return bin;
      }

      if (
        bin.sensorSource === 'wokwi-live' &&
        bin.wokwiLastSeen &&
        nowMs - new Date(bin.wokwiLastSeen).getTime() > 50000
      ) {
        bin.sensorSource = 'virtual-esp32';
      }

      const noise = 0.5 + Math.random() * 1.05;
      const delta = bin.baseFillRatePerHour * simHours * noise;
      const nextFill = Math.min(100, Number((bin.fillPct + delta).toFixed(1)));
      const nextDist = Number(
        (((100 - nextFill) / 100) * bin.binHeightCm).toFixed(1)
      );

      const history = [...bin.history];
      const lastHist = history[history.length - 1];
      if (!lastHist || nowMs - lastHist.ts >= 15000) {
        history.push({ ts: nowMs, fillPct: nextFill, distanceCm: nextDist });
        if (history.length > 32) history.shift();
      }

      const updated = this.#enrichBin(
        {
          ...bin,
          fillPct: nextFill,
          distanceCm: nextDist,
          rssi: Math.max(-85, Math.min(-42, bin.rssi + Math.round((Math.random() - 0.5) * 2))),
          tempC: Number((bin.tempC + (Math.random() - 0.48) * 0.1).toFixed(1)),
          lastUpdated: new Date(nowMs).toISOString(),
          history,
        },
        nowMs
      );
      this.#maybeEmitAlert(updated);
      return updated;
    });

    this.#broadcast('tick');
  }

  ingestEsp32Telemetry({
    binId,
    distanceCm,
    fillPct,
    binHeightCm,
    rssi,
    batteryPct,
    tempC,
    source = 'wokwi-live',
    rawSerial = null,
  }) {
    const idx = this.bins.findIndex(
      (b) => b.id.toLowerCase() === String(binId).toLowerCase()
    );
    if (idx === -1) throw new Error(`Bin ${binId} not found`);

    const nowMs = Date.now();
    const current = this.bins[idx];
    const height = Number(binHeightCm) || current.binHeightCm || 100;

    let computedFill = fillPct;
    let computedDist = distanceCm;

    if (typeof distanceCm === 'number' && !Number.isNaN(distanceCm)) {
      computedDist = Math.max(0, Math.min(height, Number(distanceCm.toFixed(1))));
      computedFill = Number(
        Math.max(0, Math.min(100, ((height - computedDist) / height) * 100)).toFixed(1)
      );
    } else if (typeof fillPct === 'number' && !Number.isNaN(fillPct)) {
      computedFill = Math.max(0, Math.min(100, Number(fillPct.toFixed(1))));
      computedDist = Number((((100 - computedFill) / 100) * height).toFixed(1));
    } else {
      throw new Error('Either distanceCm or fillPct is required');
    }

    const history = [
      ...current.history,
      { ts: nowMs, fillPct: computedFill, distanceCm: computedDist },
    ].slice(-32);

    const updated = this.#enrichBin(
      {
        ...current,
        binHeightCm: height,
        fillPct: computedFill,
        distanceCm: computedDist,
        rssi: typeof rssi === 'number' ? rssi : current.rssi,
        batteryPct:
          typeof batteryPct === 'number' ? batteryPct : current.batteryPct,
        tempC: typeof tempC === 'number' ? tempC : current.tempC,
        sensorSource: source,
        wokwiLastSeen:
          source === 'wokwi-live'
            ? new Date(nowMs).toISOString()
            : current.wokwiLastSeen,
        lastUpdated: new Date(nowMs).toISOString(),
        history,
      },
      nowMs
    );

    this.bins[idx] = updated;

    if (updated.fillPct < this.settings.nearlyFullThreshold) {
      this.alerts.forEach((a) => {
        if (a.binId === updated.id && !a.resolved) a.resolved = true;
      });
    } else {
      this.#maybeEmitAlert(updated);
    }

    const logEntry = {
      id: `LOG-${nowMs}-${Math.floor(Math.random() * 999)}`,
      binId: updated.id,
      deviceId: updated.deviceId,
      source,
      distanceCm: updated.distanceCm,
      fillPct: updated.fillPct,
      status: updated.statusLabel,
      rssi: updated.rssi,
      raw:
        rawSerial ||
        `[${updated.deviceId}] HC-SR04 echo=${updated.distanceCm}cm | fill=${updated.fillPct}% | LED=${updated.ledState.toUpperCase()} | src=${source}`,
      ts: new Date(nowMs).toISOString(),
    };
    this.esp32Logs.unshift(logEntry);
    if (this.esp32Logs.length > 50) this.esp32Logs = this.esp32Logs.slice(0, 50);

    this.#broadcast('telemetry', { binId: updated.id, log: logEntry });
    return { bin: updated, log: logEntry };
  }

  emptyBin(binId) {
    const idx = this.bins.findIndex((b) => b.id === binId);
    if (idx === -1) throw new Error(`Bin ${binId} not found`);
    const nowMs = Date.now();
    const current = this.bins[idx];
    const fillPct = 4;
    const distanceCm = Number((((100 - fillPct) / 100) * current.binHeightCm).toFixed(1));
    const history = [...current.history, { ts: nowMs, fillPct, distanceCm }].slice(-32);

    const updated = this.#enrichBin(
      {
        ...current,
        fillPct,
        distanceCm,
        lastCollectedAt: new Date(nowMs).toISOString(),
        lastUpdated: new Date(nowMs).toISOString(),
        history,
      },
      nowMs
    );
    this.bins[idx] = updated;

    this.alerts.forEach((a) => {
      if (a.binId === binId && !a.resolved) a.resolved = true;
    });

    this.#broadcast('bin_collected', { binId });
    return updated;
  }

  addBin({ id, location, zone, wasteType, roadNodeId, fillPct = 18, baseFillRatePerHour = 3.4 }) {
    const cleanId = id || `B-${Math.floor(130 + Math.random() * 800)}`;
    if (this.bins.some((b) => b.id === cleanId)) {
      throw new Error(`Bin ID ${cleanId} already exists`);
    }
    const nowMs = Date.now();
    const nodeKeys = Object.keys(ROAD_NODES);
    const chosenNodeId =
      roadNodeId && ROAD_NODES[roadNodeId]
        ? roadNodeId
        : nodeKeys[this.bins.length % nodeKeys.length];
    const node = ROAD_NODES[chosenNodeId];
    const x = node.x + 12;
    const y = node.y - 12;
    const { lat, lng } = nodeToLatLng(x, y);
    const binHeightCm = 100;
    const distanceCm = Number((((100 - fillPct) / 100) * binHeightCm).toFixed(1));

    const newBin = this.#enrichBin(
      {
        id: cleanId,
        deviceId: `ESP32-${cleanId}`,
        roadNodeId: chosenNodeId,
        location: location || node.label,
        zone: zone || 'Market Area',
        wasteType: wasteType || 'Mixed Municipal',
        x,
        y,
        lat,
        lng,
        capacityKg: 120,
        binHeightCm,
        fillPct,
        distanceCm,
        baseFillRatePerHour,
        batteryPct: 100,
        rssi: -49,
        tempC: 25.0,
        sensorSource: 'virtual-esp32',
        wokwiLastSeen: null,
        lastUpdated: new Date(nowMs).toISOString(),
        lastCollectedAt: new Date(nowMs).toISOString(),
        history: [{ ts: nowMs, fillPct, distanceCm }],
      },
      nowMs
    );

    this.bins.push(newBin);
    this.#maybeEmitAlert(newBin);
    this.#broadcast('bin_added', { binId: newBin.id });
    return newBin;
  }

  getOptimizedRoute(options = {}) {
    return optimizeCollectionRoute(this.bins, DEPOT, {
      maxStops: this.settings.routeMaxStops,
      ...options,
    });
  }

  dispatchCollectionRun({ truckId = 'T-07', zone = 'All Zones', minFillPct = 70, binIds = null } = {}) {
    const truck = this.trucks.find((t) => t.id === truckId) || this.trucks[0];
    if (truck.status === 'en_route') {
      return { message: 'Truck is already en route', truck, route: null };
    }

    const route = this.getOptimizedRoute({ zone, minFillPct, binIds });
    if (route.stops.length === 0) {
      return { message: 'No bins require collection right now', truck, route };
    }

    const { waypoints, stopIndices } = route.roadTrack;
    truck.status = 'en_route';
    truck.activeStops = route.stops;
    truck.activeWaypoints = waypoints;
    truck.activeWaypointIndex = 0;
    truck.activeStopIndex = 0;
    truck.collectedInRun = 0;
    const totalLoadBefore = route.estimatedLoadKg;

    if (this.activeRouteRunTimer) clearInterval(this.activeRouteRunTimer);

    this.#broadcast('dispatch_started', { truckId: truck.id, route });

    // Build lookup from waypointIndex -> list of binIds at that road intersection
    const stopAtWaypoint = new Map();
    for (const s of stopIndices) {
      if (!stopAtWaypoint.has(s.waypointIndex)) {
        stopAtWaypoint.set(s.waypointIndex, []);
      }
      stopAtWaypoint.get(s.waypointIndex).push(s.binId);
    }

    let wpIdx = 0;
    this.activeRouteRunTimer = setInterval(() => {
      if (wpIdx < waypoints.length) {
        const curr = waypoints[wpIdx];
        const prev = wpIdx > 0 ? waypoints[wpIdx - 1] : curr;
        const dx = curr.x - prev.x;
        const dy = curr.y - prev.y;
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
          truck.headingDeg = Math.round((Math.atan2(dy, dx) * 180) / Math.PI);
        }
        truck.x = curr.x;
        truck.y = curr.y;
        truck.activeWaypointIndex = wpIdx;

        const binsHere = stopAtWaypoint.get(wpIdx) || [];
        for (const bid of binsHere) {
          this.emptyBin(bid);
          truck.collectedInRun += 1;
        }
        wpIdx += 1;
        this.#broadcast('truck_progress', {
          truckId: truck.id,
          waypoint: wpIdx,
          totalWaypoints: waypoints.length,
        });
      } else {
        clearInterval(this.activeRouteRunTimer);
        this.activeRouteRunTimer = null;
        truck.status = 'ready';
        truck.x = DEPOT.x;
        truck.y = DEPOT.y;
        truck.headingDeg = 0;
        truck.activeWaypointIndex = -1;
        truck.activeStopIndex = -1;
        truck.activeWaypoints = [];

        const record = {
          id: `COL-${Date.now().toString().slice(-6)}`,
          truckId: truck.id,
          zone: zone === 'All Zones' ? 'Multi-Zone Priority' : zone,
          binsCollected: route.stops.length,
          binIds: route.stops.map((s) => s.binId),
          loadKg: totalLoadBefore,
          distanceKm: route.optimizedDistanceKm,
          distanceSavedKm: route.distanceSavedKm,
          fuelSavedL: route.fuelSavedL,
          co2SavedKg: route.co2SavedKg,
          durationMin: route.estimatedMinutes,
          completedAt: new Date().toISOString(),
        };
        this.collectionHistory.unshift(record);
        truck.activeStops = [];
        this.#broadcast('dispatch_completed', { truckId: truck.id, record });
      }
    }, 650);

    return { message: 'Dispatch started along city road track', truck, route };
  }

  acknowledgeAlert(alertId) {
    const alert = this.alerts.find((a) => a.id === alertId);
    if (alert) {
      alert.acknowledged = true;
      this.#broadcast('alert_updated');
    }
    return alert;
  }

  resolveAlert(alertId) {
    const alert = this.alerts.find((a) => a.id === alertId);
    if (alert) {
      alert.resolved = true;
      this.#broadcast('alert_updated');
    }
    return alert;
  }

  updateSettings(partial) {
    this.settings = { ...this.settings, ...partial };
    this.#broadcast('settings_updated');
    return this.settings;
  }

  getAnalyticsSummary() {
    const total = this.bins.length;
    const counts = {
      empty: 0,
      partially_filled: 0,
      nearly_full: 0,
      overflowing: 0,
    };
    const zoneMap = {};

    for (const b of this.bins) {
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

    const zones = Object.values(zoneMap).map((z) => ({
      ...z,
      avgFill: Math.round(z.avgFill / z.total),
      avgRate: Number((z.avgRate / z.total).toFixed(2)),
    }));

    const hourlyTrend = [];
    for (let h = 0; h < 24; h += 2) {
      const label = `${String(h).padStart(2, '0')}:00`;
      const diurnal =
        h >= 8 && h <= 13
          ? 1.35
          : h >= 17 && h <= 21
          ? 1.45
          : h >= 0 && h <= 5
          ? 0.45
          : 0.9;
      hourlyTrend.push({
        hour: label,
        avgFillPct: Math.round(
          Math.min(92, Math.max(24, 34 + diurnal * 24 + Math.sin((h / 24) * Math.PI * 2) * 8))
        ),
        generationRateKgHr: Math.round(45 * diurnal),
      });
    }

    // Predictable dustbins forecast series for the Dashboard Graph
    const forecastSeries = [0, 1, 2, 3, 4, 6].map((hrs) => {
      const point = { horizon: hrs === 0 ? 'Now' : `+${hrs}h` };
      const topBins = [...this.bins]
        .sort((a, b) => b.fillPct - a.fillPct)
        .slice(0, 5);
      for (const b of topBins) {
        point[b.id] = Math.min(
          100,
          Number((b.fillPct + b.prediction.ratePerHour * hrs).toFixed(1))
        );
      }
      return point;
    });

    const topPredictableBins = [...this.bins]
      .sort((a, b) => b.fillPct - a.fillPct)
      .slice(0, 5)
      .map((b) => ({
        id: b.id,
        location: b.location,
        fillPct: b.fillPct,
        ratePerHour: b.prediction.ratePerHour,
        hoursToOverflow: b.prediction.hoursToOverflow,
        status: b.status,
      }));

    const totalSavedKm = Number(
      this.collectionHistory.reduce((s, r) => s + r.distanceSavedKm, 0).toFixed(1)
    );
    const totalCo2SavedKg = Number(
      this.collectionHistory.reduce((s, r) => s + r.co2SavedKg, 0).toFixed(1)
    );
    const totalCollectedKg = this.collectionHistory.reduce(
      (s, r) => s + r.loadKg,
      0
    );

    return {
      totalBins: total,
      normalCount: counts.empty + counts.partially_filled,
      counts,
      avgFillPct: Math.round(
        this.bins.reduce((s, b) => s + b.fillPct, 0) / Math.max(1, total)
      ),
      activeAlertsCount: this.alerts.filter((a) => !a.resolved).length,
      wokwiLiveCount: this.bins.filter((b) => b.sensorSource === 'wokwi-live').length,
      zones,
      hourlyTrend,
      forecastSeries,
      topPredictableBins,
      totals: {
        totalSavedKm,
        totalCo2SavedKg,
        totalCollectedKg,
        totalRuns: this.collectionHistory.length,
      },
    };
  }

  getSnapshot(zone = 'All Zones') {
    const filteredBins =
      zone && zone !== 'All Zones'
        ? this.bins.filter((b) => b.zone === zone)
        : this.bins;

    const priorityBins = [...filteredBins].sort(
      (a, b) => b.priorityScore - a.priorityScore || b.fillPct - a.fillPct
    );

    const activeAlerts = this.alerts.filter((a) => !a.resolved);
    const route = this.getOptimizedRoute({ zone });

    return {
      timestamp: new Date().toISOString(),
      depot: DEPOT,
      zones: [...new Set(this.bins.map((b) => b.zone))],
      bins: filteredBins,
      allBinsCount: this.bins.length,
      priorityBins,
      alerts: this.alerts,
      activeAlerts,
      route,
      trucks: this.trucks,
      collectionHistory: this.collectionHistory,
      esp32Logs: this.esp32Logs,
      analytics: this.getAnalyticsSummary(),
      settings: this.settings,
    };
  }
}
