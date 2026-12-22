// free signals: https://194-242-56-10.sslip.io/m/gh
import { useState, useEffect, useCallback, useMemo } from 'react';
import { MapPin, Clock, Settings as SettingsIcon, Search, Cloud, Cpu } from 'lucide-react';
import Sidebar from './components/Sidebar';
import DashboardView from './components/DashboardView';
import BinMap from './components/BinMap';
import RoutesView from './components/RoutesView';
import {
  HistoryView,
  AlertsView,
  ReportsView,
} from './components/HistoryAlertsReports';
import Esp32WokwiLab from './components/Esp32WokwiLab';
import SettingsView from './components/SettingsView';
import BinSensorModal from './components/BinSensorModal';
import { STATUS_META, apiPost, resolveApiUrl } from './utils/format';
import { createSupabaseIfConfigured, getCloudConfig } from './lib/supabaseClient';
import { fetchSnapshotFromSupabase } from './lib/supabaseSnapshot';

const PAGE_TITLES = {
  dashboard: {
    title: 'Waste Collection',
    subtitle: 'Real-time bin monitoring for a cleaner city',
  },
  map: {
    title: 'Live City Bin Map',
    subtitle: 'Interactive spatial view of all ESP32 smart dustbins',
  },
  routes: {
    title: 'Collection Routes',
    subtitle: 'Priority-driven route optimization & live truck dispatch',
  },
  history: {
    title: 'Collection History',
    subtitle: 'Audit completed collection runs and efficiency gains',
  },
  alerts: {
    title: 'Overflow & Capacity Alerts',
    subtitle: 'Automated notifications for bins needing urgent collection',
  },
  reports: {
    title: 'Analytics & Reports',
    subtitle: 'Waste generation patterns, forecasts & municipal exports',
  },
  wokwi: {
    title: 'ESP32 & Wokwi Sensor Lab',
    subtitle: 'Per-dustbin HC-SR04 ultrasonic simulation & Wokwi hardware bridge',
  },
  settings: {
    title: 'System Settings',
    subtitle: 'Configure simulation speed, thresholds & deploy new nodes',
  },
};

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [zone, setZone] = useState('All Zones');
  const [rawSnapshot, setRawSnapshot] = useState(null);
  const [selectedBinId, setSelectedBinId] = useState(null);
  const [nowClock, setNowClock] = useState(new Date());
  const [mapSearch, setMapSearch] = useState('');
  const [workerNotice, setWorkerNotice] = useState('');
  const [vehicleRunning, setVehicleRunning] = useState(true);

  const cloudCfg = getCloudConfig();
  const isCloudMode = Boolean(cloudCfg.supabaseUrl && cloudCfg.apiBaseUrl);

  const fetchState = useCallback(async (selectedZone = zone) => {
    try {
      const res = await fetch(
        resolveApiUrl(`/api/state?zone=${encodeURIComponent(selectedZone)}`)
      );
      if (res.ok) {
        const data = await res.json();
        setRawSnapshot(data);
        setWorkerNotice('');
        return;
      }
      const errBody = await res.json().catch(() => ({}));
      if (errBody.error) setWorkerNotice(errBody.error);
    } catch {
      // Fallback to direct Supabase read below
    }

    const supabase = createSupabaseIfConfigured();
    if (supabase) {
      try {
        const sbData = await fetchSnapshotFromSupabase(supabase, selectedZone);
        setRawSnapshot(sbData);
      } catch (err) {
        setWorkerNotice(err.message);
      }
    }
  }, [zone]);

  useEffect(() => {
    fetchState(zone);
  }, [zone, fetchState]);

  // Supabase Realtime + Local WebSocket live subscription
  useEffect(() => {
    const supabase = createSupabaseIfConfigured();
    let channel = null;

    if (supabase) {
      channel = supabase
        .channel('smartbin-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'bins' }, () => fetchState(zone))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'alerts' }, () => fetchState(zone))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'trucks' }, () => fetchState(zone))
        .subscribe();
    }

    if (cloudCfg.apiBaseUrl) {
      // Poll Cloudflare Worker every 2s so Wokwi updates show up immediately
      const pollId = setInterval(() => fetchState(zone), 2000);
      return () => {
        clearInterval(pollId);
        if (channel) supabase?.removeChannel(channel);
      };
    }

    let ws;
    let reconnectTimer;
    let closed = false;

    function connect() {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'snapshot' && msg.data) {
            setRawSnapshot(msg.data);
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (!closed) {
          reconnectTimer = setTimeout(connect, 2500);
        }
      };
    }

    connect();
    return () => {
      closed = true;
      clearTimeout(reconnectTimer);
      ws?.close();
      if (channel) supabase?.removeChannel(channel);
    };
  }, [zone, fetchState, cloudCfg.apiBaseUrl]);

  // Clock tick
  useEffect(() => {
    const id = setInterval(() => setNowClock(new Date()), 15000);
    return () => clearInterval(id);
  }, []);

  // Derive zone-filtered snapshot when WebSocket pushes All Zones data
  const snapshot = useMemo(() => {
    if (!rawSnapshot) return null;
    if (!zone || zone === 'All Zones') return rawSnapshot;

    const bins = (rawSnapshot.bins || []).filter((b) => b.zone === zone);
    const counts = {
      empty: 0,
      partially_filled: 0,
      nearly_full: 0,
      overflowing: 0,
    };
    for (const b of bins) counts[b.status] += 1;

    const activeAlerts = (rawSnapshot.activeAlerts || []).filter(
      (a) => a.zone === zone
    );
    const priorityBins = [...bins].sort(
      (a, b) => b.priorityScore - a.priorityScore || b.fillPct - a.fillPct
    );

    return {
      ...rawSnapshot,
      bins,
      priorityBins,
      activeAlerts,
      analytics: {
        ...rawSnapshot.analytics,
        totalBins: bins.length,
        normalCount: counts.empty + counts.partially_filled,
        counts,
        avgFillPct: bins.length
          ? Math.round(bins.reduce((s, b) => s + b.fillPct, 0) / bins.length)
          : 0,
        activeAlertsCount: activeAlerts.length,
      },
    };
  }, [rawSnapshot, zone]);

  const selectedBin = useMemo(() => {
    if (!selectedBinId || !rawSnapshot?.bins) return null;
    return rawSnapshot.bins.find((b) => b.id === selectedBinId) || null;
  }, [selectedBinId, rawSnapshot]);

  async function handleToggleSimulation() {
    const running = !(rawSnapshot?.settings?.simulationRunning ?? true);
    await apiPost('/api/settings', { simulationRunning: running });
    fetchState(zone);
  }

  async function handleRefillDemoBins() {
    const demoTargets = [
      { id: 'B-104', distanceCm: 5.0 },
      { id: 'B-067', distanceCm: 8.0 },
      { id: 'B-112', distanceCm: 9.0 },
      { id: 'B-031', distanceCm: 14.0 },
      { id: 'B-089', distanceCm: 18.0 },
      { id: 'B-076', distanceCm: 24.0 },
    ];
    await Promise.all(
      demoTargets.map((t) =>
        apiPost(`/api/bins/${t.id}/sensor`, {
          distanceCm: t.distanceCm,
          source: 'virtual-esp32',
        }).catch(() => {})
      )
    );
    await fetchState(zone);
  }

  const headerInfo = PAGE_TITLES[activeTab] || PAGE_TITLES.dashboard;

  return (
    <div className="min-h-screen flex bg-[#F5F6FA] text-[#181B2A]">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        analytics={snapshot?.analytics}
        settings={snapshot?.settings}
        lastUpdated={snapshot?.timestamp}
        onToggleSimulation={handleToggleSimulation}
        onRefillDemoBins={handleRefillDemoBins}
      />

      <main className="flex-1 min-w-0 p-5 lg:p-7 overflow-y-auto">
        {/* Top Header Bar */}
        <header className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <span className="w-1 h-9 rounded-full smartbin-gradient hidden sm:block" />
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-[#181B2A]">
                {headerInfo.title}
              </h1>
              <p className="text-xs text-[#7D859B] mt-0.5">
                {headerInfo.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {/* Quick Circuit Simulator Shortcut */}
            <button
              onClick={() => setActiveTab('wokwi')}
              className={`px-3.5 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer transition-all ${
                activeTab === 'wokwi'
                  ? 'smartbin-gradient text-white'
                  : 'bg-[#F4F0FF] border border-[#E0D6FF] text-[#6C47FF] hover:bg-[#EAE2FF]'
              }`}
              title="Open built-in ESP32 + HC-SR04 Circuit Simulator"
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>Circuit Simulator</span>
            </button>

            {/* Cloud / Local Mode Pill */}
            <button
              onClick={() => setActiveTab('settings')}
              className={`px-3 py-2 rounded-full border text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer ${
                isCloudMode
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-white border-[#ECEEF5] text-[#5C647B] hover:bg-[#FAFBFD]'
              }`}
              title="Configure Supabase & Cloudflare"
            >
              <Cloud className="w-3.5 h-3.5 text-[#6C47FF]" />
              <span>
                {isCloudMode ? 'Cloudflare + Supabase' : 'Local Sim (Cloud Ready)'}
              </span>
            </button>

            {/* Zone Selector */}
            <div className="bg-white border border-[#ECEEF5] rounded-full px-3.5 py-2 flex items-center gap-2 shadow-xs">
              <MapPin className="w-4 h-4 text-[#6C47FF]" />
              <select
                value={zone}
                onChange={(e) => setZone(e.target.value)}
                className="bg-transparent text-xs font-semibold text-[#181B2A] focus:outline-none cursor-pointer pr-1"
              >
                <option value="All Zones">All Zones</option>
                {(rawSnapshot?.zones || []).map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </div>

            {/* Clock + Settings Pill */}
            <div className="bg-white border border-[#ECEEF5] rounded-full pl-3.5 pr-1.5 py-1.5 flex items-center gap-3 shadow-xs">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#7D859B]" />
                <div className="leading-tight">
                  <div className="text-xs font-bold text-[#181B2A]">
                    {nowClock.toLocaleTimeString([], {
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </div>
                  <div className="text-[10px] text-[#7D859B]">
                    {nowClock.toLocaleDateString([], {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                  </div>
                </div>
              </div>
              <button
                onClick={() => setActiveTab('settings')}
                className="w-8 h-8 rounded-full bg-[#F4F5FA] hover:bg-[#E7E9F5] flex items-center justify-center text-[#454D66] cursor-pointer"
                title="Settings"
              >
                <SettingsIcon className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Worker Secret Reminder Banner (when reading directly from Supabase) */}
        {workerNotice && (
          <div className="mb-4 rounded-2xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-800 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Supabase Connected (Read Mode):</strong> {workerNotice} Run{' '}
              <code className="font-mono bg-white px-1.5 py-0.5 rounded border border-amber-200">
                npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
              </code>{' '}
              to enable Wokwi live writes &amp; dashboard actions.
            </span>
          </div>
        )}

        {/* Active View Content */}
        {!snapshot ? (
          <div className="smartbin-card p-16 text-center text-sm text-[#7D859B]">
            Connecting to SmartBin IoT telemetry stream...
          </div>
        ) : (
          <>
            {activeTab === 'dashboard' && (
              <DashboardView
                snapshot={snapshot}
                onSelectBin={(bin) => setSelectedBinId(bin.id)}
                onNavigate={setActiveTab}
                onDispatchRoute={() => setActiveTab('routes')}
                vehicleRunning={vehicleRunning}
                onToggleVehicleRunning={() => setVehicleRunning((v) => !v)}
              />
            )}

            {activeTab === 'map' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-9 smartbin-card p-5">
                  <BinMap
                    bins={snapshot.bins}
                    route={snapshot.route}
                    depot={snapshot.depot}
                    trucks={snapshot.trucks}
                    selectedBinId={selectedBinId}
                    onSelectBin={(bin) => setSelectedBinId(bin.id)}
                    serverTimestamp={snapshot.timestamp}
                    vehicleRunning={vehicleRunning}
                    onToggleVehicleRunning={() => setVehicleRunning((v) => !v)}
                  />
                </div>
                <div className="lg:col-span-3 smartbin-card p-5 flex flex-col">
                  <div className="relative mb-3">
                    <Search className="w-4 h-4 text-[#7D859B] absolute left-3 top-2.5" />
                    <input
                      type="text"
                      placeholder="Search bin ID or street..."
                      value={mapSearch}
                      onChange={(e) => setMapSearch(e.target.value)}
                      className="w-full rounded-xl border border-[#DCE0EE] pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-[#6C47FF]"
                    />
                  </div>
                  <div className="space-y-2 overflow-y-auto max-h-[600px] pr-1">
                    {snapshot.bins
                      .filter(
                        (b) =>
                          b.id
                            .toLowerCase()
                            .includes(mapSearch.toLowerCase()) ||
                          b.location
                            .toLowerCase()
                            .includes(mapSearch.toLowerCase())
                      )
                      .map((b) => {
                        const meta =
                          STATUS_META[b.status] || STATUS_META.partially_filled;
                        return (
                          <button
                            key={b.id}
                            onClick={() => setSelectedBinId(b.id)}
                            className="w-full text-left p-3 rounded-2xl bg-[#FAFBFD] hover:bg-[#F3F4FA] border border-[#ECEEF5] flex items-center justify-between cursor-pointer"
                          >
                            <div>
                              <div className="font-bold text-xs text-[#181B2A]">
                                {b.id} · {b.location}
                              </div>
                              <div className="text-[11px] text-[#7D859B]">
                                {b.deviceId} · {b.distanceCm} cm · ETA{' '}
                                {b.prediction?.hoursToOverflow}h
                              </div>
                            </div>
                            <span
                              className={`text-xs font-bold px-2.5 py-1 rounded-full ${meta.bg} ${meta.text}`}
                            >
                              {b.fillPct}%
                            </span>
                          </button>
                        );
                      })}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'routes' && (
              <RoutesView
                snapshot={snapshot}
                zone={zone}
                onSelectBin={(bin) => setSelectedBinId(bin.id)}
                onRefresh={() => fetchState(zone)}
                vehicleRunning={vehicleRunning}
                onToggleVehicleRunning={() => setVehicleRunning((v) => !v)}
              />
            )}

            {activeTab === 'history' && <HistoryView snapshot={snapshot} />}

            {activeTab === 'alerts' && (
              <AlertsView
                snapshot={snapshot}
                onSelectBin={(bin) => setSelectedBinId(bin.id)}
                onRefresh={() => fetchState(zone)}
              />
            )}

            {activeTab === 'reports' && (
              <ReportsView
                snapshot={snapshot}
                onSelectBin={(bin) => setSelectedBinId(bin.id)}
              />
            )}

            {activeTab === 'wokwi' && (
              <Esp32WokwiLab
                snapshot={snapshot}
                onSelectBin={(bin) => setSelectedBinId(bin.id)}
                onRefresh={() => fetchState(zone)}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                snapshot={snapshot}
                onRefresh={() => fetchState(zone)}
              />
            )}
          </>
        )}
      </main>

      {/* Per-Bin ESP32 Sensor & Prediction Modal */}
      {selectedBin && (
        <BinSensorModal
          bin={selectedBin}
          onClose={() => setSelectedBinId(null)}
          onRefresh={() => fetchState(zone)}
        />
      )}
    </div>
  );
}
