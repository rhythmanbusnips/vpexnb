/**
 * Shared Smart City Street Network & 12-Bin IoT Topology
 * Used by both the frontend map (for road-snapped truck tracks)
 * and the backend/Cloudflare route optimizer (for realistic road distances).
 */

export const ROAD_NODES = {
  // West & School Lane
  n_nw: { id: 'n_nw', x: 140, y: 110, label: 'North-West Ave' },
  n_school: { id: 'n_school', x: 140, y: 230, label: 'School Lane' },
  n_w_mid: { id: 'n_w_mid', x: 140, y: 375, label: 'West Blvd' },
  n_sw: { id: 'n_sw', x: 140, y: 510, label: 'South-West Gate' },

  // Station Road & Riverside West
  n_station_n: { id: 'n_station_n', x: 325, y: 110, label: 'Station North' },
  n_station: { id: 'n_station', x: 325, y: 230, label: 'Station Road' },
  n_depot: { id: 'n_depot', x: 325, y: 375, label: 'Municipal Depot' },
  n_riverside: { id: 'n_riverside', x: 245, y: 510, label: 'Riverside St.' },

  // Central Circle & Civic Spine
  n_park_w: { id: 'n_park_w', x: 520, y: 110, label: 'Park West' },
  n_circle: { id: 'n_circle', x: 520, y: 235, label: 'Civic Circle' },
  n_civic: { id: 'n_civic', x: 520, y: 375, label: 'Civic Center' },
  n_temple: { id: 'n_temple', x: 520, y: 510, label: 'Temple Square' },

  // Market Area & Central Park
  n_park_e: { id: 'n_park_e', x: 695, y: 110, label: 'Central Park' },
  n_market: { id: 'n_market', x: 695, y: 235, label: 'Market Area' },
  n_hospital: { id: 'n_hospital', x: 695, y: 375, label: 'City Hospital' },
  n_south_e: { id: 'n_south_e', x: 695, y: 510, label: 'Bus Depot South' },

  // Lake View & Bus Depot East
  n_lake_n: { id: 'n_lake_n', x: 860, y: 135, label: 'Lake North' },
  n_lake: { id: 'n_lake', x: 860, y: 270, label: 'Lake View' },
  n_bus: { id: 'n_bus', x: 845, y: 405, label: 'Bus Depot' },
  n_plaza: { id: 'n_plaza', x: 845, y: 510, label: 'East Plaza' },
};

export const ROAD_EDGES = [
  // Horizontal Avenues
  ['n_nw', 'n_station_n'],
  ['n_station_n', 'n_park_w'],
  ['n_park_w', 'n_park_e'],
  ['n_park_e', 'n_lake_n'],

  ['n_school', 'n_station'],
  ['n_station', 'n_circle'],
  ['n_circle', 'n_market'],
  ['n_market', 'n_lake'],

  ['n_w_mid', 'n_depot'],
  ['n_depot', 'n_civic'],
  ['n_civic', 'n_hospital'],
  ['n_hospital', 'n_bus'],

  ['n_sw', 'n_riverside'],
  ['n_riverside', 'n_temple'],
  ['n_temple', 'n_south_e'],
  ['n_south_e', 'n_plaza'],

  // Vertical Streets
  ['n_nw', 'n_school'],
  ['n_school', 'n_w_mid'],
  ['n_w_mid', 'n_sw'],

  ['n_station_n', 'n_station'],
  ['n_station', 'n_depot'],
  ['n_depot', 'n_riverside'],

  ['n_park_w', 'n_circle'],
  ['n_circle', 'n_civic'],
  ['n_civic', 'n_temple'],

  ['n_park_e', 'n_market'],
  ['n_market', 'n_hospital'],
  ['n_hospital', 'n_south_e'],

  ['n_lake_n', 'n_lake'],
  ['n_lake', 'n_bus'],
  ['n_bus', 'n_plaza'],

  // Diagonal Connectors
  ['n_depot', 'n_circle'],
  ['n_market', 'n_bus'],
];

export const DEPOT_NODE = {
  id: 'DEPOT-01',
  roadNodeId: 'n_depot',
  name: 'Central Municipal Depot',
  x: ROAD_NODES.n_depot.x,
  y: ROAD_NODES.n_depot.y,
  lat: 28.6139,
  lng: 77.209,
};

// 12 well-spaced smart dustbins across the city street network
export const SEED_BINS_12 = [
  { id: 'B-104', roadNodeId: 'n_market', offsetX: 14, offsetY: -14, location: 'Market Area', zone: 'Market Area', wasteType: 'Mixed Municipal', fillPct: 95, rate: 6.4 },
  { id: 'B-067', roadNodeId: 'n_riverside', offsetX: -12, offsetY: -14, location: 'Riverside St.', zone: 'Riverside St.', wasteType: 'Organic & Plastic', fillPct: 92, rate: 5.8 },
  { id: 'B-112', roadNodeId: 'n_bus', offsetX: 14, offsetY: -12, location: 'Bus Depot', zone: 'Bus Depot', wasteType: 'General Waste', fillPct: 91, rate: 5.5 },
  { id: 'B-031', roadNodeId: 'n_station', offsetX: -14, offsetY: -14, location: 'Station Road', zone: 'Station Road', wasteType: 'Mixed Municipal', fillPct: 86, rate: 4.9 },
  { id: 'B-089', roadNodeId: 'n_park_e', offsetX: 12, offsetY: -14, location: 'Central Park', zone: 'Central Park', wasteType: 'Recyclable', fillPct: 82, rate: 4.4 },
  { id: 'B-076', roadNodeId: 'n_school', offsetX: -14, offsetY: -12, location: 'School Lane', zone: 'School Lane', wasteType: 'Paper & Organic', fillPct: 76, rate: 4.1 },
  { id: 'B-052', roadNodeId: 'n_lake', offsetX: 14, offsetY: -14, location: 'Lake View', zone: 'Lake View', wasteType: 'General Waste', fillPct: 64, rate: 3.6 },
  { id: 'B-018', roadNodeId: 'n_temple', offsetX: -14, offsetY: -12, location: 'Temple Square', zone: 'Temple Square', wasteType: 'Organic', fillPct: 54, rate: 3.2 },
  { id: 'B-045', roadNodeId: 'n_hospital', offsetX: 14, offsetY: 14, location: 'City Hospital', zone: 'Market Area', wasteType: 'Sanitary & General', fillPct: 43, rate: 3.8 },
  { id: 'B-024', roadNodeId: 'n_civic', offsetX: -14, offsetY: -14, location: 'Civic Center', zone: 'Station Road', wasteType: 'Recyclable', fillPct: 32, rate: 2.6 },
  { id: 'B-091', roadNodeId: 'n_park_w', offsetX: -12, offsetY: 14, location: 'Park West Gate', zone: 'Central Park', wasteType: 'Organic', fillPct: 16, rate: 2.2 },
  { id: 'B-014', roadNodeId: 'n_plaza', offsetX: 14, offsetY: -14, location: 'East Plaza', zone: 'Bus Depot', wasteType: 'Plastic & Paper', fillPct: 9, rate: 2.4 },
];

// Build adjacency list with Euclidean pixel weights
const ADJ = {};
for (const id of Object.keys(ROAD_NODES)) ADJ[id] = [];
for (const [a, b] of ROAD_EDGES) {
  const na = ROAD_NODES[a];
  const nb = ROAD_NODES[b];
  if (!na || !nb) continue;
  const dist = Math.hypot(nb.x - na.x, nb.y - na.y);
  ADJ[a].push({ to: b, dist });
  ADJ[b].push({ to: a, dist });
}

/**
 * Shortest road-network path (Dijkstra) returning array of road node IDs.
 */
export function findRoadPath(startId, endId) {
  if (!ROAD_NODES[startId] || !ROAD_NODES[endId]) return [];
  if (startId === endId) return [startId];

  const dist = {};
  const prev = {};
  const unvisited = new Set(Object.keys(ROAD_NODES));

  for (const id of unvisited) dist[id] = Infinity;
  dist[startId] = 0;

  while (unvisited.size > 0) {
    let curr = null;
    let best = Infinity;
    for (const id of unvisited) {
      if (dist[id] < best) {
        best = dist[id];
        curr = id;
      }
    }
    if (curr === null || best === Infinity || curr === endId) break;
    unvisited.delete(curr);

    for (const edge of ADJ[curr] || []) {
      if (!unvisited.has(edge.to)) continue;
      const alt = dist[curr] + edge.dist;
      if (alt < dist[edge.to]) {
        dist[edge.to] = alt;
        prev[edge.to] = curr;
      }
    }
  }

  const path = [];
  let step = endId;
  while (step) {
    path.unshift(step);
    if (step === startId) break;
    step = prev[step];
  }
  return path[0] === startId ? path : [startId, endId];
}

export function roadDistanceKmBetweenNodes(nodeA, nodeB) {
  const path = findRoadPath(nodeA, nodeB);
  let px = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = ROAD_NODES[path[i]];
    const b = ROAD_NODES[path[i + 1]];
    px += Math.hypot(b.x - a.x, b.y - a.y);
  }
  // 1000px canvas represents ~5.0 km across city district
  return (px / 1000) * 5.0;
}

/**
 * Converts a sequence of stop roadNodeIds into continuous road-following SVG coordinates.
 */
export function buildFullRoadTrack(depotNodeId, stopItems) {
  if (!stopItems || stopItems.length === 0) return [];
  const fullNodes = [depotNodeId];
  const stopIndices = []; // waypoint index where each stop sits

  let prevNode = depotNodeId;
  for (const stop of stopItems) {
    const targetNode = stop.roadNodeId || 'n_market';
    const seg = findRoadPath(prevNode, targetNode);
    for (let i = 1; i < seg.length; i++) {
      fullNodes.push(seg[i]);
    }
    stopIndices.push({
      binId: stop.binId,
      order: stop.order,
      waypointIndex: fullNodes.length - 1,
    });
    prevNode = targetNode;
  }

  // Return leg to depot
  const returnSeg = findRoadPath(prevNode, depotNodeId);
  for (let i = 1; i < returnSeg.length; i++) {
    fullNodes.push(returnSeg[i]);
  }

  const waypoints = fullNodes.map((id, idx) => ({
    idx,
    nodeId: id,
    x: ROAD_NODES[id].x,
    y: ROAD_NODES[id].y,
  }));

  return { waypoints, stopIndices };
}

export function nodeToLatLng(x, y) {
  const lat = DEPOT_NODE.lat + ((310 - y) / 620) * 0.042;
  const lng = DEPOT_NODE.lng + ((x - 500) / 1000) * 0.052;
  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
  };
}
