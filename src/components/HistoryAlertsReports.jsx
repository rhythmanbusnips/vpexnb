// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import { useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Gauge,
  Download,
  Truck,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { STATUS_META, apiPost, timeAgo, resolveApiUrl } from '../utils/format';

export function HistoryView({ snapshot }) {
  const records = snapshot?.collectionHistory || [];
  const totals = snapshot?.analytics?.totals || {};

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="smartbin-card p-4">
          <div className="text-xs text-[#7D859B]">Completed Runs</div>
          <div className="text-2xl font-extrabold text-[#181B2A] mt-1">
            {totals.totalRuns || records.length}
          </div>
        </div>
        <div className="smartbin-card p-4">
          <div className="text-xs text-[#7D859B]">Total Waste Collected</div>
          <div className="text-2xl font-extrabold text-[#181B2A] mt-1">
            {(totals.totalCollectedKg || 0).toLocaleString()} kg
          </div>
        </div>
        <div className="smartbin-card p-4">
          <div className="text-xs text-[#7D859B]">Cumulative Distance Saved</div>
          <div className="text-2xl font-extrabold text-emerald-600 mt-1">
            {totals.totalSavedKm || 0} km
          </div>
        </div>
        <div className="smartbin-card p-4">
          <div className="text-xs text-[#7D859B]">CO₂ Emissions Avoided</div>
          <div className="text-2xl font-extrabold text-[#6C47FF] mt-1">
            {totals.totalCo2SavedKg || 0} kg
          </div>
        </div>
      </div>

      <div className="smartbin-card p-5 overflow-x-auto">
        <h3 className="font-bold text-base text-[#181B2A] mb-4 flex items-center gap-2">
          <Truck className="w-4 h-4 text-[#6C47FF]" />
          Historical Collection Records
        </h3>
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-[#ECEEF5] text-xs text-[#7D859B]">
              <th className="py-2.5 pr-4 font-semibold">Run ID</th>
              <th className="py-2.5 pr-4 font-semibold">Truck</th>
              <th className="py-2.5 pr-4 font-semibold">Zone</th>
              <th className="py-2.5 pr-4 font-semibold">Bins</th>
              <th className="py-2.5 pr-4 font-semibold">Load</th>
              <th className="py-2.5 pr-4 font-semibold">Distance</th>
              <th className="py-2.5 pr-4 font-semibold">Saved</th>
              <th className="py-2.5 pr-4 font-semibold">Duration</th>
              <th className="py-2.5 font-semibold">Completed</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F3F9]">
            {records.map((rec) => (
              <tr key={rec.id} className="hover:bg-[#FAFBFD]">
                <td className="py-3 pr-4 font-mono text-xs font-semibold text-[#181B2A]">
                  {rec.id}
                </td>
                <td className="py-3 pr-4 font-semibold">{rec.truckId}</td>
                <td className="py-3 pr-4 text-[#5C647B]">{rec.zone}</td>
                <td className="py-3 pr-4 font-semibold">{rec.binsCollected}</td>
                <td className="py-3 pr-4">{rec.loadKg} kg</td>
                <td className="py-3 pr-4">{rec.distanceKm} km</td>
                <td className="py-3 pr-4 text-emerald-600 font-semibold">
                  -{rec.distanceSavedKm} km ({rec.co2SavedKg} kg CO₂)
                </td>
                <td className="py-3 pr-4 text-[#5C647B]">{rec.durationMin} min</td>
                <td className="py-3 text-xs text-[#7D859B]">
                  {new Date(rec.completedAt).toLocaleString([], {
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AlertsView({ snapshot, onSelectBin, onRefresh }) {
  const [filter, setFilter] = useState('active');
  const alerts = (snapshot?.alerts || []).filter((a) => {
    if (filter === 'active') return !a.resolved;
    if (filter === 'critical') return !a.resolved && a.severity === 'critical';
    if (filter === 'resolved') return a.resolved;
    return true;
  });

  async function handleAck(id) {
    await apiPost(`/api/alerts/${id}/acknowledge`);
    onRefresh?.();
  }

  async function handleCollectBin(binId) {
    await apiPost(`/api/bins/${binId}/empty`);
    onRefresh?.();
  }

  return (
    <div className="space-y-4">
      <div className="smartbin-card p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-base text-[#181B2A]">
            Automated Overflow &amp; Capacity Alerts
          </h3>
          <p className="text-xs text-[#7D859B]">
            Generated automatically when ESP32 sensors cross configured thresholds
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {[
            { id: 'active', label: 'Active' },
            { id: 'critical', label: 'Critical Overflow' },
            { id: 'resolved', label: 'Resolved' },
            { id: 'all', label: 'All' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                filter === tab.id
                  ? 'bg-[#6C47FF] text-white'
                  : 'bg-[#F3F4FA] text-[#5C647B]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        {alerts.length === 0 ? (
          <div className="smartbin-card p-10 text-center text-sm text-[#7D859B]">
            No alerts match this filter.
          </div>
        ) : (
          alerts.map((alert) => {
            const isCrit = alert.severity === 'critical';
            const binObj = snapshot?.bins?.find((b) => b.id === alert.binId);
            return (
              <div
                key={alert.id}
                className={`smartbin-card p-4 flex flex-wrap items-center justify-between gap-4 border-l-4 ${
                  alert.resolved
                    ? 'border-l-emerald-400 opacity-75'
                    : isCrit
                    ? 'border-l-rose-500'
                    : 'border-l-amber-500'
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <span
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      alert.resolved
                        ? 'bg-emerald-50 text-emerald-600'
                        : isCrit
                        ? 'bg-rose-50 text-rose-600'
                        : 'bg-amber-50 text-amber-600'
                    }`}
                  >
                    {alert.resolved ? (
                      <CheckCircle2 className="w-5 h-5" />
                    ) : isCrit ? (
                      <AlertTriangle className="w-5 h-5" />
                    ) : (
                      <Gauge className="w-5 h-5" />
                    )}
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-[#181B2A]">
                        Bin {alert.binId} · {alert.location}
                      </span>
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[#F3F4FA] text-[#5C647B]">
                        {alert.zone}
                      </span>
                      {alert.acknowledged && !alert.resolved && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                          Acknowledged
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[#5C647B] mt-0.5">
                      {alert.message} ·{' '}
                      <span className="text-[#7D859B]">
                        {timeAgo(alert.createdAt)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {binObj && (
                    <button
                      onClick={() => onSelectBin(binObj)}
                      className="px-3 py-1.5 rounded-xl bg-[#F4F5FA] hover:bg-[#E8EAF5] text-xs font-semibold text-[#181B2A] cursor-pointer"
                    >
                      Inspect ESP32
                    </button>
                  )}
                  {!alert.acknowledged && !alert.resolved && (
                    <button
                      onClick={() => handleAck(alert.id)}
                      className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-xs font-semibold text-indigo-700 cursor-pointer"
                    >
                      Acknowledge
                    </button>
                  )}
                  {!alert.resolved && (
                    <button
                      onClick={() => handleCollectBin(alert.binId)}
                      className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-700 flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Collect Now
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export function ReportsView({ snapshot, onSelectBin }) {
  const analytics = snapshot?.analytics || {};
  const hourly = analytics.hourlyTrend || [];
  const zones = analytics.zones || [];
  const predictiveBins = [...(snapshot?.bins || [])].sort(
    (a, b) =>
      (a.prediction?.hoursToOverflow ?? 99) -
      (b.prediction?.hoursToOverflow ?? 99)
  );

  return (
    <div className="space-y-5">
      {/* Header + CSV Export */}
      <div className="smartbin-card p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-base text-[#181B2A] flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#6C47FF]" />
            Municipal Waste Analytics &amp; Predictive Overflow Reports
          </h3>
          <p className="text-xs text-[#7D859B]">
            Analyze diurnal waste generation patterns, zone utilization, and predicted bin overflow windows
          </p>
        </div>
        <a
          href={resolveApiUrl('/api/reports/export')}
          download="smartbin-municipal-report.csv"
          className="px-4 py-2 rounded-xl smartbin-gradient text-white text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-purple-500/20"
        >
          <Download className="w-3.5 h-3.5" />
          Export CSV Report
        </a>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="smartbin-card p-5">
          <h4 className="font-bold text-sm text-[#181B2A] mb-1">
            24-Hour Waste Generation Pattern
          </h4>
          <p className="text-xs text-[#7D859B] mb-4">
            Average city fill % vs hourly waste inflow (kg/hr)
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={hourly}>
                <defs>
                  <linearGradient id="reportGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6C47FF" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#6C47FF" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#ECEEF5" />
                <XAxis dataKey="hour" tick={{ fontSize: 11, fill: '#7D859B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#7D859B' }} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="avgFillPct"
                  name="Avg Fill %"
                  stroke="#6C47FF"
                  strokeWidth={2.5}
                  fill="url(#reportGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="generationRateKgHr"
                  name="Inflow (kg/hr)"
                  stroke="#10B981"
                  strokeWidth={2}
                  fillOpacity={0}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="smartbin-card p-5">
          <h4 className="font-bold text-sm text-[#181B2A] mb-1">
            Zone-Level Fill &amp; Accumulation Rate
          </h4>
          <p className="text-xs text-[#7D859B] mb-4">
            Average fill level (%) per municipal zone
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={zones}>
                <CartesianGrid strokeDasharray="3 3" stroke="#ECEEF5" />
                <XAxis dataKey="zone" tick={{ fontSize: 10, fill: '#7D859B' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#7D859B' }} />
                <Tooltip />
                <Bar
                  dataKey="avgFill"
                  name="Avg Fill %"
                  fill="#6C47FF"
                  radius={[8, 8, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Predictive Forecast Table */}
      <div className="smartbin-card p-5 overflow-x-auto">
        <div className="flex items-center justify-between mb-3">
          <h4 className="font-bold text-sm text-[#181B2A] flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#6C47FF]" />
            Predictive Overflow Forecast (All Monitored Bins)
          </h4>
          <span className="text-xs text-[#7D859B]">
            Click any row to inspect ESP32 telemetry
          </span>
        </div>
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-[#ECEEF5] text-xs text-[#7D859B]">
              <th className="py-2.5 pr-4 font-semibold">Bin ID</th>
              <th className="py-2.5 pr-4 font-semibold">Location</th>
              <th className="py-2.5 pr-4 font-semibold">Current Fill</th>
              <th className="py-2.5 pr-4 font-semibold">Status</th>
              <th className="py-2.5 pr-4 font-semibold">Fill Rate</th>
              <th className="py-2.5 pr-4 font-semibold">Predicted Overflow</th>
              <th className="py-2.5 font-semibold">Confidence</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F3F9]">
            {predictiveBins.slice(0, 15).map((bin) => {
              const meta =
                STATUS_META[bin.status] || STATUS_META.partially_filled;
              return (
                <tr
                  key={bin.id}
                  onClick={() => onSelectBin(bin)}
                  className="hover:bg-[#FAFBFD] cursor-pointer"
                >
                  <td className="py-2.5 pr-4 font-bold text-[#181B2A]">
                    {bin.id}
                  </td>
                  <td className="py-2.5 pr-4 text-[#5C647B]">
                    {bin.location}
                  </td>
                  <td className="py-2.5 pr-4 font-mono font-semibold">
                    {bin.fillPct}% ({bin.distanceCm} cm)
                  </td>
                  <td className="py-2.5 pr-4">
                    <span
                      className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${meta.bg} ${meta.text}`}
                    >
                      {meta.label}
                    </span>
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-xs">
                    +{bin.prediction?.ratePerHour}%/hr
                  </td>
                  <td className="py-2.5 pr-4 font-semibold">
                    {bin.prediction?.hoursToOverflow === 0 ? (
                      <span className="text-rose-600">Overflowing Now</span>
                    ) : (
                      <span>{bin.prediction?.hoursToOverflow} hrs</span>
                    )}
                  </td>
                  <td className="py-2.5 text-xs text-[#5C647B]">
                    {Math.round((bin.prediction?.confidence || 0.85) * 100)}%
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
