import { useState, useEffect, useRef, useMemo } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Plus,
  Minus,
  LocateFixed,
  Truck,
  Navigation,
  Play,
  Pause,
} from 'lucide-react';
import { DEPOT_NODE } from '../../shared/cityGraph.mjs';
import { STATUS_META } from '../utils/format';
import {
  MAP_WIDTH,
  MAP_HEIGHT,
  CUSTOM_DEPOT_POS,
  getBinCustomPos,
  buildCustomRoadRoute,
} from '../utils/customMapCoords';

const VIEW_BOUNDS = [
  [35, 30],
  [990, 994],
];

const PATROL_FALLBACK_STOPS = [
  { binId: 'B-104' },
  { binId: 'B-112' },
  { binId: 'B-067' },
  { binId: 'B-018' },
  { binId: 'B-089' },
];

function buildPinHtml(bin, stopOrder, isSelected) {
  const meta = STATUS_META[bin.status] || STATUS_META.partially_filled;
  const isOverflow = bin.status === 'overflowing';
  const isWokwi = bin.sensorSource === 'wokwi-live';
  const size = stopOrder ? 32 : 24;

  return `
    <div style="position:relative;display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);cursor:pointer;">
      ${
        isOverflow
          ? `<span class="animate-pulse-ring" style="position:absolute;width:${size + 16}px;height:${size + 16}px;border-radius:999px;background:${meta.color};opacity:0.36;"></span>`
          : ''
      }
      <div style="
        position:relative;
        width:${size}px;
        height:${size}px;
        border-radius:999px;
        background:${meta.color};
        border:${isSelected ? '3px solid #181B2A' : '2.5px solid #FFFFFF'};
        box-shadow:0 4px 12px rgba(15,23,42,0.34);
        display:flex;
        align-items:center;
        justify-content:center;
      ">
        ${
          stopOrder
            ? `<span style="color:#FFFFFF;font-weight:800;font-size:13px;line-height:1;">${stopOrder}</span>`
            : `<span style="width:7px;height:7px;border-radius:999px;background:#FFFFFF;opacity:0.95;"></span>`
        }
      </div>
      ${
        isWokwi
          ? `<span style="position:absolute;top:-3px;right:-3px;width:10px;height:10px;border-radius:999px;background:#10B981;border:2px solid #FFFFFF;"></span>`
          : ''
      }
      <span style="
        margin-top:3px;
        background:${isSelected ? '#181B2A' : 'rgba(255,255,255,0.94)'};
        color:${isSelected ? '#FFFFFF' : '#181B2A'};
        border:1px solid ${isSelected ? '#181B2A' : '#D9DFEE'};
        border-radius:999px;
        padding:1px 6px;
        font-size:9.5px;
        font-weight:800;
        white-space:nowrap;
        box-shadow:0 2px 6px rgba(15,23,42,0.16);
      ">${bin.id}</span>
    </div>
  `;
}

function buildDepotHtml() {
  return `
    <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);">
      <div style="width:30px;height:30px;border-radius:10px;background:#FFFFFF;border:3px solid #6C47FF;box-shadow:0 4px 12px rgba(108,71,255,0.35);display:flex;align-items:center;justify-content:center;">
        <div style="width:11px;height:11px;border-radius:3px;background:#6C47FF;"></div>
      </div>
      <span style="margin-top:3px;background:#6C47FF;color:#FFFFFF;border-radius:999px;padding:1px 7px;font-size:9px;font-weight:800;letter-spacing:0.4px;box-shadow:0 2px 6px rgba(108,71,255,0.35);">DEPOT</span>
    </div>
  `;
}

function buildTruckHtml(truck) {
  const angle = truck.headingDeg || 0;
  const flip = Math.abs(angle) > 90;
  const rot = flip ? angle + 180 : angle;
  const scaleX = flip ? -1 : 1;
  return `
    <div style="transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;">
      <div style="
        width:44px;height:44px;border-radius:999px;
        background:rgba(108,71,255,0.22);
        display:flex;align-items:center;justify-content:center;
      ">
        <div style="transform:rotate(${rot}deg) scale(${scaleX},1);width:36px;height:23px;border-radius:7px;background:#6C47FF;border:2px solid #FFFFFF;box-shadow:0 4px 14px rgba(108,71,255,0.45);display:flex;align-items:center;padding:2px 3px;gap:2px;">
          <div style="flex:1;height:13px;border-radius:3px;background:#FFFFFF;"></div>
          <div style="width:8px;height:11px;border-radius:2px;background:#EDE9FE;display:flex;align-items:center;justify-content:center;">
            <div style="width:4px;height:6px;border-radius:1px;background:#6C47FF;"></div>
          </div>
        </div>
      </div>
      <span style="margin-top:1px;background:#181B2A;color:#FFFFFF;border-radius:999px;padding:1px 6px;font-size:9px;font-weight:700;">${truck.id}</span>
    </div>
  `;
}

export default function BinMap({
  bins = [],
  route = null,
  depot = DEPOT_NODE,
  trucks = [],
  selectedBinId = null,
  onSelectBin,
  compact = false,
  showRoute = true,
  filterStatus: controlledFilter = null,
  onChangeFilter = null,
  serverTimestamp = null,
  vehicleRunning = true,
  onToggleVehicleRunning = null,
}) {
  const [internalFilter, setInternalFilter] = useState('all');
  const [patrolLeg, setPatrolLeg] = useState(1);

  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const routeGroupRef = useRef(null);
  const markerGroupRef = useRef(null);
  const truckGroupRef = useRef(null);
  const truckMarkerRef = useRef(null);
  const serverClockOffsetRef = useRef(0);
  const lastTruckPosRef = useRef(null);
  const lastTruckHeadingRef = useRef(0);

  useEffect(() => {
    if (!serverTimestamp) return;
    const srvMs = new Date(serverTimestamp).getTime();
    if (!Number.isNaN(srvMs)) {
      const offset = srvMs - Date.now();
      if (Math.abs(offset - serverClockOffsetRef.current) > 1500) {
        serverClockOffsetRef.current = offset;
      }
    }
  }, [serverTimestamp]);

  const filter = controlledFilter ?? internalFilter;
  const setFilter = onChangeFilter ?? setInternalFilter;

  const stopOrderMap = useMemo(() => {
    const m = new Map();
    if (route?.stops) {
      route.stops.forEach((s) => m.set(s.binId, s.order));
    }
    return m;
  }, [route]);

  const visibleBins = useMemo(
    () => bins.filter((b) => (filter === 'all' ? true : b.status === filter)),
    [bins, filter]
  );

  const activeTruck = trucks.find((t) => t.status === 'en_route') || trucks[0];

  // Initialize Leaflet City Map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      crs: L.CRS.Simple,
      minZoom: -1,
      maxZoom: 3,
      zoomSnap: 0.2,
      zoomControl: false,
      attributionControl: false,
    });

    const fullBounds = [
      [0, 0],
      [MAP_HEIGHT, MAP_WIDTH],
    ];
    L.imageOverlay('/city-map.jpg', fullBounds).addTo(map);
    map.setMaxBounds(fullBounds);
    map.fitBounds(VIEW_BOUNDS, { animate: false });

    routeGroupRef.current = L.layerGroup().addTo(map);
    markerGroupRef.current = L.layerGroup().addTo(map);
    truckGroupRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(mapContainerRef.current);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  const hasActiveStops = Boolean(route?.stops?.length);

  // Keep a fallback patrol road route if all bins are currently empty (<70%)
  const effectiveStops = useMemo(() => {
    if (route?.stops?.length > 0) return route.stops;
    return PATROL_FALLBACK_STOPS;
  }, [route?.stops]);

  const routeSig = useMemo(
    () =>
      `${showRoute}-${hasActiveStops}-${effectiveStops
        .map((s) => s.binId)
        .join(',')}`,
    [showRoute, hasActiveStops, effectiveStops]
  );

  const routePoints = useMemo(() => {
    if (!showRoute || !effectiveStops.length) return [];
    return buildCustomRoadRoute(effectiveStops);
  }, [routeSig]);

  // Render Road-Following Route Polyline
  useEffect(() => {
    const group = routeGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (routePoints.length < 2) return;

    L.polyline(routePoints, {
      color: hasActiveStops ? '#6C47FF' : '#94A3B8',
      weight: 9,
      opacity: hasActiveStops ? 0.22 : 0.14,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(group);

    L.polyline(routePoints, {
      color: hasActiveStops ? '#6C47FF' : '#64748B',
      weight: 4.5,
      opacity: hasActiveStops ? 0.92 : 0.55,
      dashArray: '9 8',
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(group);
  }, [routePoints, hasActiveStops]);

  // Render Depot & Positioned Bin Markers
  useEffect(() => {
    const group = markerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const depotIcon = L.divIcon({
      className: 'gmap-div-icon',
      html: buildDepotHtml(),
      iconSize: [60, 48],
      iconAnchor: [0, 0],
    });
    L.marker(CUSTOM_DEPOT_POS, { icon: depotIcon, zIndexOffset: 200 })
      .bindTooltip(
        `<div style="font-weight:700;font-size:12px;">${depot.name || 'Central Municipal Depot'}</div><div style="font-size:11px;color:#667085;">Dispatch Hub</div>`,
        { direction: 'top', className: 'gmap-tooltip', offset: [0, -14] }
      )
      .addTo(group);

    visibleBins.forEach((bin) => {
      const stopOrder = stopOrderMap.get(bin.id);
      const isSelected = selectedBinId === bin.id;
      const meta = STATUS_META[bin.status] || STATUS_META.partially_filled;
      const pos = getBinCustomPos(bin);

      const icon = L.divIcon({
        className: 'gmap-div-icon',
        html: buildPinHtml(bin, stopOrder, isSelected),
        iconSize: [48, 52],
        iconAnchor: [0, 0],
      });

      const marker = L.marker(pos, {
        icon,
        zIndexOffset: stopOrder ? 400 - stopOrder : 100,
      });

      const etaText =
        bin.prediction?.hoursToOverflow === 0
          ? 'Overflowing Now'
          : `Overflow in ${bin.prediction?.hoursToOverflow}h`;

      marker.bindTooltip(
        `
          <div style="min-width:175px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:3px;">
              <strong style="font-size:12px;">${bin.id} · ${bin.location}</strong>
              <span style="font-size:10px;font-weight:700;color:${meta.color};">${bin.fillPct}%</span>
            </div>
            <div style="font-size:11px;color:#5C647B;">
              HC-SR04: <b>${bin.distanceCm} cm</b> · ${etaText}
            </div>
            <div style="font-size:10px;color:#6C47FF;font-weight:600;margin-top:3px;">
              Click pin to inspect ESP32 sensor →
            </div>
          </div>
        `,
        { direction: 'top', className: 'gmap-tooltip', offset: [0, -20] }
      );

      marker.on('click', () => onSelectBin?.(bin));
      marker.addTo(group);
    });
  }, [visibleBins, depot, stopOrderMap, selectedBinId, onSelectBin]);

  // Render & Synchronously Animate Truck Along Roads + Auto-Collect Full Bins
  useEffect(() => {
    const group = truckGroupRef.current;
    if (!group) return;
    group.clearLayers();
    truckMarkerRef.current = null;

    if (!activeTruck) return;

    if (activeTruck.status === 'en_route') {
      const pos =
        activeTruck.customLat !== undefined && activeTruck.customLng !== undefined
          ? [activeTruck.customLat, activeTruck.customLng]
          : CUSTOM_DEPOT_POS;
      const truckIcon = L.divIcon({
        className: 'gmap-div-icon',
        html: buildTruckHtml(activeTruck),
        iconSize: [52, 54],
        iconAnchor: [0, 0],
      });
      truckMarkerRef.current = L.marker(pos, {
        icon: truckIcon,
        zIndexOffset: 900,
      }).addTo(group);
      return;
    }

    const startPos =
      lastTruckPosRef.current ||
      (routePoints.length >= 2 ? routePoints[0] : CUSTOM_DEPOT_POS);
    let lastHeading = lastTruckHeadingRef.current || activeTruck.headingDeg || 0;
    const marker = L.marker(startPos, {
      icon: L.divIcon({
        className: 'gmap-div-icon',
        html: buildTruckHtml({ ...activeTruck, headingDeg: lastHeading }),
        iconSize: [52, 54],
        iconAnchor: [0, 0],
      }),
      zIndexOffset: 900,
    }).addTo(group);
    truckMarkerRef.current = marker;

    if (!vehicleRunning || routePoints.length < 2) return;

    const segments = [];
    let totalLen = 0;
    for (let i = 0; i < routePoints.length - 1; i++) {
      const a = routePoints[i];
      const b = routePoints[i + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 0.0001;
      const dLat = b[0] - a[0];
      const dLng = b[1] - a[1];
      const heading = Math.round((Math.atan2(-dLat, dLng) * 180) / Math.PI);
      segments.push({ a, b, len, startDist: totalLen, heading });
      totalLen += len;
    }

    const cycleMs = Math.max(16000, segments.length * 2600);
    let prevLeg = -1;

    const updatePosition = () => {
      if (!truckMarkerRef.current) return;
      const syncedNow = Date.now() + serverClockOffsetRef.current;
      const progress = (((syncedNow % cycleMs) + cycleMs) % cycleMs) / cycleMs;
      const dist = progress * totalLen;

      let segIdx = 0;
      for (let i = 0; i < segments.length; i++) {
        if (dist >= segments[i].startDist) segIdx = i;
      }
      const seg = segments[segIdx];
      const localT = Math.min(1, (dist - seg.startDist) / seg.len);
      const lat = seg.a[0] + (seg.b[0] - seg.a[0]) * localT;
      const lng = seg.a[1] + (seg.b[1] - seg.a[1]) * localT;

      lastTruckPosRef.current = [lat, lng];
      lastTruckHeadingRef.current = seg.heading;
      marker.setLatLng([lat, lng]);

      if (Math.abs(seg.heading - lastHeading) > 4) {
        lastHeading = seg.heading;
        marker.setIcon(
          L.divIcon({
            className: 'gmap-div-icon',
            html: buildTruckHtml({ ...activeTruck, headingDeg: seg.heading }),
            iconSize: [52, 54],
            iconAnchor: [0, 0],
          })
        );
      }

      const stopCount = route?.stops?.length || effectiveStops.length;
      const targetStop = Math.min(
        stopCount,
        Math.max(1, Math.ceil(progress * stopCount))
      );
      if (targetStop !== prevLeg) {
        prevLeg = targetStop;
        setPatrolLeg(targetStop);
      }
    };

    updatePosition();
    const timer = setInterval(updatePosition, 50);

    return () => clearInterval(timer);
  }, [
    activeTruck?.id,
    activeTruck?.status,
    activeTruck?.customLat,
    activeTruck?.customLng,
    activeTruck?.headingDeg,
    routeSig,
    vehicleRunning,
  ]);

  function handleRecenter() {
    mapInstanceRef.current?.fitBounds(VIEW_BOUNDS);
  }

  return (
    <div className="flex flex-col h-full">
      {/* Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {[
            { id: 'all', label: 'All' },
            { id: 'empty', label: 'Empty' },
            { id: 'partially_filled', label: 'Partial' },
            { id: 'nearly_full', label: 'Almost Full' },
            { id: 'overflowing', label: 'Overflowing' },
          ].map((pill) => (
            <button
              key={pill.id}
              onClick={() => setFilter(pill.id)}
              className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                filter === pill.id
                  ? 'bg-[#6C47FF] text-white shadow-sm shadow-purple-500/25'
                  : 'bg-[#F3F4FA] text-[#5C647B] hover:bg-[#E9EBF5]'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        {showRoute && hasActiveStops && (
          <span className="text-[11px] font-semibold text-[#6C47FF] flex items-center gap-1">
            <Navigation className="w-3 h-3" />
            Optimized route · {route.stops.length} stops
          </span>
        )}
      </div>

      {/* City Map Container */}
      <div
        className={`relative w-full rounded-2xl overflow-hidden border border-[#DCE1EE] shadow-inner ${
          compact ? 'h-[450px] flex-1 min-h-[430px]' : 'h-[620px]'
        }`}
      >
        <div ref={mapContainerRef} className="w-full h-full z-0" />

        {/* Top-Left Live Truck Pill + Presentation Stop/Run Button */}
        {activeTruck && (
          <div className="absolute left-3 top-3 z-[400] flex flex-wrap items-center gap-2">
            <div className="bg-white/95 backdrop-blur px-3 py-1.5 rounded-full border border-[#E2E5F0] shadow-md flex items-center gap-2 text-xs">
              <Truck className="w-3.5 h-3.5 text-[#6C47FF]" />
              <span className="font-bold text-[#181B2A]">{activeTruck.name}</span>
              <span
                className={`px-2 py-0.5 rounded-full font-semibold ${
                  activeTruck.status === 'en_route'
                    ? 'bg-purple-100 text-purple-700 animate-pulse'
                    : !vehicleRunning
                    ? 'bg-amber-100 text-amber-800'
                    : routePoints.length >= 2
                    ? 'bg-purple-100 text-purple-700 animate-pulse'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {activeTruck.status === 'en_route'
                  ? `Collecting ${activeTruck.collectedInRun}/${activeTruck.activeStops?.length || 0}`
                  : !vehicleRunning
                  ? 'Stopped'
                  : hasActiveStops
                  ? `Live Route · Stop ${patrolLeg}/${route?.stops?.length || 0}`
                  : 'Patrolling City Roads'}
              </span>
            </div>

            {onToggleVehicleRunning && activeTruck.status !== 'en_route' && (
              <button
                onClick={onToggleVehicleRunning}
                className={`px-3 py-1.5 rounded-full border text-xs font-semibold shadow-md flex items-center gap-1.5 cursor-pointer ${
                  vehicleRunning
                    ? 'bg-white/95 hover:bg-rose-50 text-rose-600 border-rose-200'
                    : 'bg-emerald-500 hover:bg-emerald-600 text-white border-emerald-400'
                }`}
                title="Stop or run vehicle movement for presentation"
              >
                {vehicleRunning ? (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    <span>Stop Vehicle</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    <span>Run Vehicle</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}

        {/* Bottom-Right Zoom & Recenter Stack */}
        <div className="absolute right-3 bottom-3 z-[400] flex flex-col gap-2">
          <button
            onClick={handleRecenter}
            className="w-9 h-9 rounded-xl bg-white/95 hover:bg-white border border-[#DCE1EE] shadow-md flex items-center justify-center text-[#374151] cursor-pointer"
            title="Recenter City Map"
          >
            <LocateFixed className="w-4 h-4 text-[#6C47FF]" />
          </button>
          <div className="bg-white/95 border border-[#DCE1EE] rounded-xl shadow-md flex flex-col overflow-hidden">
            <button
              onClick={() => mapInstanceRef.current?.zoomIn(0.4)}
              className="w-9 h-9 hover:bg-[#F3F4FA] flex items-center justify-center text-[#374151] border-b border-[#ECEEF5] cursor-pointer"
              title="Zoom in"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              onClick={() => mapInstanceRef.current?.zoomOut(0.4)}
              className="w-9 h-9 hover:bg-[#F3F4FA] flex items-center justify-center text-[#374151] cursor-pointer"
              title="Zoom out"
            >
              <Minus className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 text-xs text-[#5C647B]">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />
            Empty (&lt;20%)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            Partial (20–69%)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
            Almost Full (70–89%)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
            Overflowing (90%+)
          </span>
        </div>
        <span className="text-[11px] text-[#7D859B]">
          Drag to pan · Scroll to zoom · Click any pin
        </span>
      </div>
    </div>
  );
}
