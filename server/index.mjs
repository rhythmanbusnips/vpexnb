import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { WebSocketServer } from 'ws';
import { SmartWasteEngine } from './simulation.mjs';

const PORT = process.env.PORT || 3001;
const app = express();

app.use(cors());
app.use(express.json());

const engine = new SmartWasteEngine();

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'SmartBin IoT Engine', bins: engine.bins.length });
});

app.get('/api/state', (req, res) => {
  const zone = req.query.zone || 'All Zones';
  res.json(engine.getSnapshot(zone));
});

app.get('/api/bins/:id', (req, res) => {
  const bin = engine.bins.find((b) => b.id === req.params.id);
  if (!bin) return res.status(404).json({ error: 'Bin not found' });
  res.json(bin);
});

app.post('/api/bins', (req, res) => {
  try {
    const bin = engine.addBin(req.body || {});
    res.status(201).json(bin);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/bins/:id/empty', (req, res) => {
  try {
    const bin = engine.emptyBin(req.params.id);
    res.json(bin);
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

app.post('/api/bins/:id/sensor', (req, res) => {
  try {
    const { distanceCm, fillPct, source } = req.body || {};
    const result = engine.ingestEsp32Telemetry({
      binId: req.params.id,
      distanceCm: distanceCm !== undefined ? Number(distanceCm) : undefined,
      fillPct: fillPct !== undefined ? Number(fillPct) : undefined,
      source: source || 'virtual-esp32',
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * Primary Wokwi / Physical ESP32 Telemetry Ingestion Endpoint
 * Accepts JSON from ESP32 HTTPClient or Wokwi bridge:
 * { "binId": "B-104", "distanceCm": 12.4, "binHeightCm": 100, "rssi": -54, "batteryPct": 92, "tempC": 27.3 }
 */
app.post('/api/iot/telemetry', (req, res) => {
  try {
    const body = req.body || {};
    if (!body.binId) {
      return res.status(400).json({ error: 'binId is required' });
    }
    const result = engine.ingestEsp32Telemetry({
      binId: body.binId,
      distanceCm:
        body.distanceCm !== undefined ? Number(body.distanceCm) : undefined,
      fillPct: body.fillPct !== undefined ? Number(body.fillPct) : undefined,
      binHeightCm:
        body.binHeightCm !== undefined ? Number(body.binHeightCm) : undefined,
      rssi: body.rssi !== undefined ? Number(body.rssi) : undefined,
      batteryPct:
        body.batteryPct !== undefined ? Number(body.batteryPct) : undefined,
      tempC: body.tempC !== undefined ? Number(body.tempC) : undefined,
      source: body.source || 'wokwi-live',
      rawSerial: body.rawSerial || null,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/route/optimize', (req, res) => {
  const { zone = 'All Zones', minFillPct = 70, maxStops = 8, binIds = null } =
    req.body || {};
  const route = engine.getOptimizedRoute({
    zone,
    minFillPct: Number(minFillPct),
    maxStops: Number(maxStops),
    binIds,
  });
  res.json(route);
});

app.post('/api/route/dispatch', (req, res) => {
  const result = engine.dispatchCollectionRun(req.body || {});
  res.json(result);
});

app.post('/api/alerts/:id/acknowledge', (req, res) => {
  const alert = engine.acknowledgeAlert(req.params.id);
  if (!alert) return res.status(404).json({ error: 'Alert not found' });
  res.json(alert);
});

app.post('/api/alerts/:id/resolve', (req, res) => {
  const alert = engine.resolveAlert(req.params.id);
  if (!alert) return res.status(404).json({ error: 'Alert not found' });
  res.json(alert);
});

app.post('/api/settings', (req, res) => {
  const updated = engine.updateSettings(req.body || {});
  res.json(updated);
});

app.post('/api/simulation/tick', (_req, res) => {
  engine.tickSimulation();
  res.json({ ok: true });
});

app.get('/api/reports/export', (_req, res) => {
  const headers = [
    'Bin ID',
    'Device ID',
    'Location',
    'Zone',
    'Waste Type',
    'Fill %',
    'Distance (cm)',
    'Status',
    'Priority Score',
    'Rate (%/hr)',
    'Predicted Hours to Overflow',
    'Sensor Source',
    'Last Updated',
  ];
  const rows = engine.bins.map((b) => [
    b.id,
    b.deviceId,
    `"${b.location}"`,
    `"${b.zone}"`,
    `"${b.wasteType}"`,
    b.fillPct,
    b.distanceCm,
    b.statusLabel,
    b.priorityScore,
    b.prediction.ratePerHour,
    b.prediction.hoursToOverflow,
    b.sensorSource,
    b.lastUpdated,
  ]);
  const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="smartbin-municipal-report.csv"'
  );
  res.send(csv);
});

const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/ws')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  ws.send(
    JSON.stringify({
      type: 'snapshot',
      data: engine.getSnapshot('All Zones'),
    })
  );
});

engine.subscribe((event) => {
  const msg = JSON.stringify({
    type: 'snapshot',
    event: event.type,
    data: engine.getSnapshot('All Zones'),
  });
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      client.send(msg);
    }
  }
});

server.listen(PORT, () => {
  console.log(`SmartBin IoT Backend listening on http://localhost:${PORT}`);
});
