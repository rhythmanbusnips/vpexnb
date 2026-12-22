// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
/**
 * Exact 1024x1024 London Road Network & Bin Positions for /city-map.jpg
 * Leaflet L.CRS.Simple uses [y_from_bottom, x_from_left].
 */

export const MAP_WIDTH = 1024;
export const MAP_HEIGHT = 1024;

export const ROAD_GRAPH_NODES = {
  j_depot: [492, 502],         // A501 / Euston Sq (DEPOT)
  j_camden_mkt: [872, 465],    // B-104 Camden Mkt
  j_camden_town: [760, 488],   // Camden High St
  j_mornington: [628, 515],    // Mornington Crescent / Hampstead Rd
  j_st_pancras: [558, 625],    // B-031 A501 St Pancras
  j_kings_cross: [645, 748],   // B-112 King's Cross A501
  j_judd: [540, 728],          // Judd St
  j_russell_sq: [440, 706],    // B-076 Russell Square / Fitzrovia
  j_holborn: [389, 870],       // B-014 Holborn / Theobalds Rd
  j_kingsway: [332, 748],      // High Holborn / Kingsway
  j_aldwych: [228, 770],       // Strand / Aldwych
  j_waterloo: [168, 775],      // B-067 Waterloo / Thames Embankment
  j_embank_w: [108, 650],      // Victoria Embankment West
  j_temple: [84, 558],         // B-018 Temple
  j_piccadilly: [195, 572],    // Piccadilly Circus
  j_soho: [287, 573],          // B-024 Soho / Regent St
  j_oxford_circus: [322, 512], // Oxford Circus
  j_tcr: [335, 625],           // Tottenham Court Rd / Oxford St
  j_fitzroy_w: [405, 585],     // Fitzrovia / Goodge St
  j_marylebone: [389, 430],    // B-045 Marylebone
  j_a501_portland: [472, 438], // A501 / Great Portland St
  j_a501_baker: [442, 290],    // A501 / Baker St
  j_park_sw: [508, 225],       // Park Rd / Baker St
  j_park_w: [604, 174],        // B-091 Park West Gate (A5205)
  j_lake: [604, 266],          // B-052 Regent's Park Lake
  j_park_n: [742, 272],        // Prince Albert Rd
  j_park_c: [666, 364],        // B-089 The Regent's Park
  j_albany: [642, 432],        // Albany St
};

const ROAD_GRAPH_EDGES = [
  ['j_camden_mkt', 'j_camden_town'],
  ['j_camden_town', 'j_mornington'],
  ['j_mornington', 'j_depot'],
  ['j_camden_town', 'j_park_n'],
  ['j_park_n', 'j_park_w'],
  ['j_park_w', 'j_lake'],
  ['j_lake', 'j_park_sw'],
  ['j_park_sw', 'j_a501_baker'],
  ['j_park_n', 'j_park_c'],
  ['j_park_c', 'j_lake'],
  ['j_park_c', 'j_albany'],
  ['j_albany', 'j_a501_portland'],
  ['j_albany', 'j_mornington'],
  ['j_a501_baker', 'j_a501_portland'],
  ['j_a501_portland', 'j_depot'],
  ['j_depot', 'j_st_pancras'],
  ['j_st_pancras', 'j_kings_cross'],
  ['j_kings_cross', 'j_judd'],
  ['j_judd', 'j_russell_sq'],
  ['j_russell_sq', 'j_holborn'],
  ['j_holborn', 'j_kingsway'],
  ['j_russell_sq', 'j_kingsway'],
  ['j_kingsway', 'j_aldwych'],
  ['j_aldwych', 'j_waterloo'],
  ['j_waterloo', 'j_embank_w'],
  ['j_embank_w', 'j_temple'],
  ['j_temple', 'j_piccadilly'],
  ['j_piccadilly', 'j_soho'],
  ['j_soho', 'j_oxford_circus'],
  ['j_oxford_circus', 'j_tcr'],
  ['j_tcr', 'j_kingsway'],
  ['j_tcr', 'j_soho'],
  ['j_depot', 'j_fitzroy_w'],
  ['j_fitzroy_w', 'j_tcr'],
  ['j_fitzroy_w', 'j_russell_sq'],
  ['j_a501_portland', 'j_marylebone'],
  ['j_a501_baker', 'j_marylebone'],
  ['j_marylebone', 'j_oxford_circus'],
];

export const CUSTOM_DEPOT_POS = ROAD_GRAPH_NODES.j_depot;

export const BIN_TO_ROAD_NODE = {
  'B-104': 'j_camden_mkt',
  'B-067': 'j_waterloo',
  'B-112': 'j_kings_cross',
  'B-031': 'j_st_pancras',
  'B-089': 'j_park_c',
  'B-076': 'j_russell_sq',
  'B-052': 'j_lake',
  'B-018': 'j_temple',
  'B-045': 'j_marylebone',
  'B-024': 'j_soho',
  'B-091': 'j_park_w',
  'B-014': 'j_holborn',
};

export const CUSTOM_BIN_POSITIONS = Object.fromEntries(
  Object.entries(BIN_TO_ROAD_NODE).map(([binId, nodeId]) => [
    binId,
    ROAD_GRAPH_NODES[nodeId],
  ])
);

const ADJ = {};
for (const k of Object.keys(ROAD_GRAPH_NODES)) ADJ[k] = [];
for (const [a, b] of ROAD_GRAPH_EDGES) {
  const pa = ROAD_GRAPH_NODES[a];
  const pb = ROAD_GRAPH_NODES[b];
  const dist = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
  ADJ[a].push({ to: b, dist });
  ADJ[b].push({ to: a, dist });
}

function nearestRoadNode(pos) {
  let best = 'j_depot';
  let bestD = Infinity;
  for (const [id, p] of Object.entries(ROAD_GRAPH_NODES)) {
    const d = Math.hypot(p[0] - pos[0], p[1] - pos[1]);
    if (d < bestD) {
      bestD = d;
      best = id;
    }
  }
  return best;
}

function findRoadNodePath(startId, endId) {
  if (startId === endId) return [startId];
  const dist = {};
  const prev = {};
  const unvisited = new Set(Object.keys(ROAD_GRAPH_NODES));
  for (const k of unvisited) dist[k] = Infinity;
  dist[startId] = 0;

  while (unvisited.size > 0) {
    let curr = null;
    let best = Infinity;
    for (const k of unvisited) {
      if (dist[k] < best) {
        best = dist[k];
        curr = k;
      }
    }
    if (!curr || best === Infinity || curr === endId) break;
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

  const out = [];
  let step = endId;
  while (step) {
    out.unshift(step);
    if (step === startId) break;
    step = prev[step];
  }
  return out[0] === startId ? out : [startId, endId];
}

export function getBinCustomPos(bin) {
  if (bin?.id && CUSTOM_BIN_POSITIONS[bin.id]) {
    return CUSTOM_BIN_POSITIONS[bin.id];
  }
  const lat = Math.max(70, Math.min(950, 950 - ((bin?.y ?? 310) / 620) * 860));
  const lng = Math.max(70, Math.min(950, 70 + ((bin?.x ?? 500) / 1000) * 880));
  return [lat, lng];
}

/**
 * Returns full road-following [lat, lng] coordinates across Depot -> stops -> Depot
 * along the visible roads on /city-map.jpg.
 */
export function buildCustomRoadRoute(stops = []) {
  if (!stops || stops.length === 0) return [];
  const stopNodeIds = stops.map((s) =>
    BIN_TO_ROAD_NODE[s.binId] || nearestRoadNode(getBinCustomPos({ id: s.binId, x: s.x, y: s.y }))
  );

  const nodeSequence = ['j_depot'];
  let prevNode = 'j_depot';
  for (const target of stopNodeIds) {
    const seg = findRoadNodePath(prevNode, target);
    for (let i = 1; i < seg.length; i++) nodeSequence.push(seg[i]);
    prevNode = target;
  }
  const returnSeg = findRoadNodePath(prevNode, 'j_depot');
  for (let i = 1; i < returnSeg.length; i++) nodeSequence.push(returnSeg[i]);

  return nodeSequence.map((id) => ROAD_GRAPH_NODES[id]);
}
