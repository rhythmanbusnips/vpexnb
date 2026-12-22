import { useState } from 'react';
import { Cloud, PlusCircle, Sliders, Check } from 'lucide-react';
import { apiPost } from '../utils/format';
import { getCloudConfig } from '../lib/supabaseClient';

export default function SettingsView({ snapshot, onRefresh }) {
  const settings = snapshot?.settings || {};
  const existingCloud = getCloudConfig();

  const [cloudCfg, setCloudCfg] = useState({
    apiBaseUrl: existingCloud.apiBaseUrl,
    supabaseUrl: existingCloud.supabaseUrl,
    supabaseAnonKey: existingCloud.supabaseAnonKey,
  });
  const [cloudSaved, setCloudSaved] = useState(false);

  const [newBin, setNewBin] = useState({
    id: '',
    location: '',
    zone: snapshot?.zones?.[0] || 'Market Area',
    wasteType: 'Mixed Municipal',
    fillPct: 22,
  });
  const [msg, setMsg] = useState('');

  async function updateSetting(partial) {
    await apiPost('/api/settings', partial);
    onRefresh?.();
  }

  function handleSaveCloud(e) {
    e.preventDefault();
    window.localStorage.setItem('smartbin_api_base_url', cloudCfg.apiBaseUrl.trim());
    window.localStorage.setItem('smartbin_supabase_url', cloudCfg.supabaseUrl.trim());
    window.localStorage.setItem('smartbin_supabase_anon_key', cloudCfg.supabaseAnonKey.trim());
    setCloudSaved(true);
    setTimeout(() => {
      setCloudSaved(false);
      window.location.reload();
    }, 900);
  }

  async function handleAddBin(e) {
    e.preventDefault();
    setMsg('');
    try {
      const created = await apiPost('/api/bins', {
        ...newBin,
        id: newBin.id.trim() || undefined,
        location: newBin.location.trim() || `${newBin.zone} Sensor Node`,
        fillPct: Number(newBin.fillPct),
      });
      setMsg(`Added virtual ESP32 bin ${created.id} (${created.location})`);
      setNewBin({ ...newBin, id: '', location: '' });
      onRefresh?.();
    } catch (err) {
      setMsg(err.message);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* Supabase & Cloudflare Cloud Configuration */}
      <div className="smartbin-card p-6 space-y-4 lg:col-span-2">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 font-bold text-base text-[#181B2A]">
            <Cloud className="w-4 h-4 text-[#6C47FF]" />
            Supabase &amp; Cloudflare Edge Configuration
          </div>
          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-purple-50 text-[#6C47FF]">
            {cloudCfg.supabaseUrl ? 'Supabase Configured' : 'Local Engine Active (Cloud Ready)'}
          </span>
        </div>
        <p className="text-xs text-[#7D859B]">
          Connect your deployed Cloudflare Worker (<code className="font-mono">cloudflare/worker.js</code>) and Supabase project (<code className="font-mono">supabase/schema.sql</code>) so Wokwi.com ESP32 simulations sync straight into cloud Postgres &amp; Realtime.
        </p>

        <form onSubmit={handleSaveCloud} className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="font-semibold block mb-1">
              Cloudflare Worker API URL
            </label>
            <input
              type="url"
              placeholder="https://smartbin-iot-api.user.workers.dev"
              value={cloudCfg.apiBaseUrl}
              onChange={(e) => setCloudCfg({ ...cloudCfg, apiBaseUrl: e.target.value })}
              className="w-full rounded-xl border border-[#DCE0EE] px-3 py-2 font-mono text-[11px]"
            />
          </div>
          <div>
            <label className="font-semibold block mb-1">Supabase Project URL</label>
            <input
              type="url"
              placeholder="https://xyzproject.supabase.co"
              value={cloudCfg.supabaseUrl}
              onChange={(e) => setCloudCfg({ ...cloudCfg, supabaseUrl: e.target.value })}
              className="w-full rounded-xl border border-[#DCE0EE] px-3 py-2 font-mono text-[11px]"
            />
          </div>
          <div>
            <label className="font-semibold block mb-1">Supabase Anon Key</label>
            <div className="flex gap-2">
              <input
                type="password"
                placeholder="eyJhbGciOi..."
                value={cloudCfg.supabaseAnonKey}
                onChange={(e) =>
                  setCloudCfg({ ...cloudCfg, supabaseAnonKey: e.target.value })
                }
                className="flex-1 rounded-xl border border-[#DCE0EE] px-3 py-2 font-mono text-[11px]"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl smartbin-gradient text-white font-semibold cursor-pointer flex items-center gap-1 shrink-0"
              >
                {cloudSaved ? <Check className="w-3.5 h-3.5" /> : null}
                {cloudSaved ? 'Saved' : 'Connect'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Simulation & Threshold Controls */}
      <div className="smartbin-card p-6 space-y-5">
        <div className="flex items-center gap-2 font-bold text-base text-[#181B2A]">
          <Sliders className="w-4 h-4 text-[#6C47FF]" />
          IoT Simulation &amp; Alert Thresholds
        </div>

        <div className="space-y-4 text-sm">
          <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[#F8F9FD] border border-[#ECEEF5]">
            <div>
              <div className="font-semibold text-[#181B2A]">
                Virtual Sensor Simulation
              </div>
              <div className="text-xs text-[#7D859B]">
                Continuously simulates waste accumulation across ESP32 bins
              </div>
            </div>
            <button
              onClick={() =>
                updateSetting({ simulationRunning: !settings.simulationRunning })
              }
              className={`px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                settings.simulationRunning
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {settings.simulationRunning ? 'Running' : 'Paused'}
            </button>
          </div>

          <div>
            <div className="flex justify-between text-xs font-semibold mb-1.5">
              <span>Simulation Speed Multiplier</span>
              <span className="text-[#6C47FF]">{settings.simulationSpeed || 1}x</span>
            </div>
            <div className="flex gap-2">
              {[1, 2, 5].map((spd) => (
                <button
                  key={spd}
                  onClick={() => updateSetting({ simulationSpeed: spd })}
                  className={`flex-1 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                    settings.simulationSpeed === spd
                      ? 'smartbin-gradient text-white'
                      : 'bg-[#F3F4FA] text-[#5C647B]'
                  }`}
                >
                  {spd}x Speed
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs font-semibold mb-1">
              <span>Nearly Full Alert Threshold</span>
              <span className="text-amber-600">
                {settings.nearlyFullThreshold || 70}%
              </span>
            </div>
            <input
              type="range"
              min="50"
              max="85"
              value={settings.nearlyFullThreshold || 70}
              onChange={(e) =>
                updateSetting({ nearlyFullThreshold: Number(e.target.value) })
              }
              className="w-full accent-amber-500 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs font-semibold mb-1">
              <span>Critical Overflow Threshold</span>
              <span className="text-rose-600">
                {settings.overflowThreshold || 90}%
              </span>
            </div>
            <input
              type="range"
              min="80"
              max="98"
              value={settings.overflowThreshold || 90}
              onChange={(e) =>
                updateSetting({ overflowThreshold: Number(e.target.value) })
              }
              className="w-full accent-rose-500 cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* Add New Virtual Dustbin */}
      <div className="smartbin-card p-6 space-y-4">
        <div className="flex items-center gap-2 font-bold text-base text-[#181B2A]">
          <PlusCircle className="w-4 h-4 text-[#6C47FF]" />
          Provision New Smart Dustbin + ESP32 Node
        </div>
        <p className="text-xs text-[#7D859B]">
          Add an additional dustbin node snapped to a city intersection.
        </p>

        <form onSubmit={handleAddBin} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold block mb-1">Bin ID (optional)</label>
              <input
                type="text"
                placeholder="e.g. B-140"
                value={newBin.id}
                onChange={(e) => setNewBin({ ...newBin, id: e.target.value })}
                className="w-full rounded-xl border border-[#DCE0EE] px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Zone</label>
              <select
                value={newBin.zone}
                onChange={(e) => setNewBin({ ...newBin, zone: e.target.value })}
                className="w-full rounded-xl border border-[#DCE0EE] px-3 py-2 bg-white"
              >
                {(snapshot?.zones || ['Market Area']).map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="font-semibold block mb-1">Street / Location</label>
            <input
              type="text"
              placeholder="e.g. North Gate Plaza"
              value={newBin.location}
              onChange={(e) => setNewBin({ ...newBin, location: e.target.value })}
              className="w-full rounded-xl border border-[#DCE0EE] px-3 py-2"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold block mb-1">Waste Stream</label>
              <select
                value={newBin.wasteType}
                onChange={(e) =>
                  setNewBin({ ...newBin, wasteType: e.target.value })
                }
                className="w-full rounded-xl border border-[#DCE0EE] px-3 py-2 bg-white"
              >
                <option>Mixed Municipal</option>
                <option>Organic</option>
                <option>Recyclable</option>
                <option>Plastic &amp; Paper</option>
              </select>
            </div>
            <div>
              <label className="font-semibold block mb-1">
                Initial Fill Level ({newBin.fillPct}%)
              </label>
              <input
                type="range"
                min="0"
                max="98"
                value={newBin.fillPct}
                onChange={(e) =>
                  setNewBin({ ...newBin, fillPct: Number(e.target.value) })
                }
                className="w-full accent-[#6C47FF] mt-2"
              />
            </div>
          </div>

          {msg && (
            <div className="text-xs font-semibold text-[#6C47FF] bg-purple-50 px-3 py-2 rounded-xl">
              {msg}
            </div>
          )}

          <button
            type="submit"
            className="w-full py-2.5 rounded-2xl smartbin-gradient text-white font-semibold text-sm cursor-pointer shadow-md shadow-purple-500/20"
          >
            Deploy Smart Bin Node
          </button>
        </form>
      </div>
    </div>
  );
}
