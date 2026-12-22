import { useState, useEffect } from 'react';
import {
  Truck,
  Navigation,
  Fuel,
  Leaf,
  Clock,
  Play,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import BinMap from './BinMap';
import { STATUS_META, apiPost } from '../utils/format';
import { nodeToLatLng } from '../../shared/cityGraph.mjs';
import { CUSTOM_DEPOT_POS, buildCustomRoadRoute } from '../utils/customMapCoords';

export default function RoutesView({
  snapshot,
  zone,
  onSelectBin,
  onRefresh,
  vehicleRunning,
  onToggleVehicleRunning,
}) {
  const [minFillPct, setMinFillPct] = useState(70);
  const [maxStops, setMaxStops] = useState(snapshot?.settings?.routeMaxStops || 8);
  const [selectedTruck, setSelectedTruck] = useState('T-07');
  const [customRoute, setCustomRoute] = useState(null);
  const [busy, setBusy] = useState(false);
  const [animTruck, setAnimTruck] = useState(null);

  const activeRoute = customRoute || snapshot?.route;
  const baseTruck =
    snapshot?.trucks?.find((t) => t.id === selectedTruck) ||
    snapshot?.trucks?.[0];
  const truckObj = animTruck || baseTruck;

  const displayTrucks = (snapshot?.trucks || []).map((t) =>
    animTruck && t.id === animTruck.id ? animTruck : t
  );

  useEffect(() => {
    let cancelled = false;
    apiPost('/api/route/optimize', {
      zone,
      minFillPct,
      maxStops,
    })
      .then((res) => {
        if (!cancelled) setCustomRoute(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [zone, minFillPct, maxStops, snapshot?.timestamp]);

  async function handleDispatch() {
    const waypoints = activeRoute?.roadTrack?.waypoints || [];
    const stops = activeRoute?.stops || [];
    if (!stops.length) return;

    setBusy(true);
    try {
      await apiPost('/api/route/dispatch', {
        truckId: selectedTruck,
        zone,
        minFillPct,
      });

      const roadPts = buildCustomRoadRoute(stops);
      const waypointsList = roadPts.length > 1
        ? roadPts.map((pos) => ({ pos, x: 325, y: 375 }))
        : [{ pos: CUSTOM_DEPOT_POS, x: 325, y: 375 }];

      // Interpolate smooth frames along every road segment
      const smoothFrames = [];
      for (let i = 0; i < waypointsList.length - 1; i++) {
        const a = waypointsList[i];
        const b = waypointsList[i + 1];
        for (let step = 0; step < 3; step++) {
          const t = step / 3;
          smoothFrames.push({
            customLat: a.pos[0] + (b.pos[0] - a.pos[0]) * t,
            customLng: a.pos[1] + (b.pos[1] - a.pos[1]) * t,
            x: a.x,
            y: a.y,
          });
        }
      }
      smoothFrames.push({
        customLat: CUSTOM_DEPOT_POS[0],
        customLng: CUSTOM_DEPOT_POS[1],
        x: snapshot?.depot?.x ?? 325,
        y: snapshot?.depot?.y ?? 375,
      });

      for (let i = 0; i < smoothFrames.length; i++) {
        const curr = smoothFrames[i];
        const prev = i > 0 ? smoothFrames[i - 1] : curr;
        const dx = curr.customLng - prev.customLng;
        const dy = -(curr.customLat - prev.customLat);
        const headingDeg =
          Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1
            ? Math.round((Math.atan2(dy, dx) * 180) / Math.PI)
            : 0;
        const ll = nodeToLatLng(curr.x, curr.y);
        setAnimTruck({
          ...(baseTruck || { id: selectedTruck, name: `Truck ${selectedTruck}` }),
          status: 'en_route',
          customLat: curr.customLat,
          customLng: curr.customLng,
          x: curr.x,
          y: curr.y,
          lat: ll.lat,
          lng: ll.lng,
          headingDeg,
          activeStops: stops,
          collectedInRun: Math.min(
            stops.length,
            Math.ceil(((i + 1) / smoothFrames.length) * stops.length)
          ),
        });
        await new Promise((r) => setTimeout(r, 150));
      }
      setAnimTruck(null);

      await onRefresh?.();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Optimizer Controls + Savings Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 smartbin-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-base text-[#181B2A] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#6C47FF]" />
              Route Optimizer
            </h3>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-purple-50 text-[#6C47FF]">
              NN + 2-Opt
            </span>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <div className="flex justify-between font-semibold mb-1">
                <span>Collection Fill Threshold</span>
                <span className="text-[#6C47FF]">{minFillPct}%+</span>
              </div>
              <input
                type="range"
                min="40"
                max="95"
                step="5"
                value={minFillPct}
                onChange={(e) => setMinFillPct(Number(e.target.value))}
                className="w-full accent-[#6C47FF] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between font-semibold mb-1">
                <span>Max Stops per Run</span>
                <span className="text-[#6C47FF]">{maxStops} bins</span>
              </div>
              <input
                type="range"
                min="3"
                max="15"
                step="1"
                value={maxStops}
                onChange={(e) => setMaxStops(Number(e.target.value))}
                className="w-full accent-[#6C47FF] cursor-pointer"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">Assigned Truck</label>
              <select
                value={selectedTruck}
                onChange={(e) => setSelectedTruck(e.target.value)}
                className="w-full rounded-xl border border-[#DCE0EE] px-3 py-2 bg-white text-xs font-medium text-[#181B2A]"
              >
                {(snapshot?.trucks || []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.driver}) · {t.capacityKg} kg
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            onClick={handleDispatch}
            disabled={
              busy ||
              truckObj?.status === 'en_route' ||
              !activeRoute?.stops?.length
            }
            className="w-full py-3 rounded-2xl smartbin-gradient smartbin-gradient-hover text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-purple-500/20 disabled:opacity-50 cursor-pointer"
          >
            <Play className="w-4 h-4" />
            {truckObj?.status === 'en_route'
              ? `Collecting (${truckObj.collectedInRun}/${truckObj.activeStops?.length || 0})...`
              : `Dispatch ${selectedTruck} (${activeRoute?.stops?.length || 0} stops)`}
          </button>
        </div>

        {/* Route Efficiency Comparison Cards */}
        <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="smartbin-card p-4 flex flex-col justify-between">
            <div className="w-9 h-9 rounded-xl bg-purple-50 text-[#6C47FF] flex items-center justify-center mb-3">
              <Navigation className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs text-[#7D859B]">Optimized Distance</div>
              <div className="text-2xl font-extrabold text-[#181B2A] mt-0.5">
                {activeRoute?.optimizedDistanceKm || 0} km
              </div>
              <div className="text-[11px] text-[#7D859B] mt-1">
                vs {activeRoute?.baselineDistanceKm || 0} km unoptimized
              </div>
            </div>
          </div>

          <div className="smartbin-card p-4 flex flex-col justify-between">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-3">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs text-[#7D859B]">Distance Saved</div>
              <div className="text-2xl font-extrabold text-emerald-600 mt-0.5">
                -{activeRoute?.distanceSavedKm || 0} km
              </div>
              <div className="text-[11px] text-emerald-700 font-semibold mt-1">
                {activeRoute?.efficiencyGainPct || 0}% shorter route
              </div>
            </div>
          </div>

          <div className="smartbin-card p-4 flex flex-col justify-between">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-3">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs text-[#7D859B]">Est. Run Duration</div>
              <div className="text-2xl font-extrabold text-[#181B2A] mt-0.5">
                {activeRoute?.estimatedMinutes || 0} min
              </div>
              <div className="text-[11px] text-amber-700 mt-1">
                Saves {activeRoute?.timeSavedMin || 0} min · {activeRoute?.estimatedLoadKg || 0} kg load
              </div>
            </div>
          </div>

          <div className="smartbin-card p-4 flex flex-col justify-between">
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center mb-3">
              <Leaf className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs text-[#7D859B]">Fuel &amp; CO₂ Saved</div>
              <div className="text-2xl font-extrabold text-[#181B2A] mt-0.5">
                {activeRoute?.co2SavedKg || 0} kg
              </div>
              <div className="text-[11px] text-sky-700 mt-1 flex items-center gap-1">
                <Fuel className="w-3 h-3" /> {activeRoute?.fuelSavedL || 0} L diesel saved
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Map + Stop Sequence Manifest */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 smartbin-card p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="font-bold text-base text-[#181B2A] flex items-center gap-2">
              <Truck className="w-4 h-4 text-[#6C47FF]" />
              Optimized Collection Path
            </div>
            <span className="text-xs text-[#7D859B]">
              Depot → {activeRoute?.stops?.length || 0} priority stops → Depot
            </span>
          </div>
          <BinMap
            bins={snapshot?.bins || []}
            route={activeRoute}
            depot={snapshot?.depot}
            trucks={displayTrucks}
            onSelectBin={onSelectBin}
            showRoute={true}
            serverTimestamp={snapshot?.timestamp}
            vehicleRunning={vehicleRunning}
            onToggleVehicleRunning={onToggleVehicleRunning}
          />
        </div>

        <div className="lg:col-span-5 smartbin-card p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-base text-[#181B2A]">
              Turn-by-Turn Collection Manifest
            </h3>
            <span className="text-xs font-semibold text-[#6C47FF]">
              {activeRoute?.stops?.length || 0} stops
            </span>
          </div>

          {!activeRoute?.stops?.length ? (
            <div className="flex-1 flex items-center justify-center text-sm text-[#7D859B] py-12">
              No bins meet the {minFillPct}% fill threshold right now.
            </div>
          ) : (
            <div className="space-y-2.5 overflow-y-auto max-h-[460px] pr-1">
              {activeRoute.stops.map((stop) => {
                const meta =
                  STATUS_META[stop.status] || STATUS_META.nearly_full;
                const binObj = snapshot?.bins?.find(
                  (b) => b.id === stop.binId
                );
                return (
                  <button
                    key={stop.binId}
                    onClick={() => binObj && onSelectBin(binObj)}
                    className="w-full text-left rounded-2xl p-3 bg-[#FAFBFD] hover:bg-[#F3F4FA] border border-[#ECEEF5] flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-7 h-7 rounded-full text-white text-xs font-bold flex items-center justify-center shrink-0"
                        style={{ backgroundColor: meta.color }}
                      >
                        {stop.order}
                      </span>
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-[#181B2A]">
                          {stop.binId} · {stop.location}
                        </div>
                        <div className="text-xs text-[#7D859B]">
                          Leg +{stop.legKm} km · Total {stop.cumulativeKm} km · ETA +{stop.etaMinutes}m
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className="text-sm font-extrabold"
                        style={{ color: meta.color }}
                      >
                        {stop.fillPct}%
                      </div>
                      <div className="text-[11px] text-[#7D859B]">
                        P{stop.priorityScore}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
