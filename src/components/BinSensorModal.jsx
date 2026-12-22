// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import { useState, useEffect, useRef } from 'react';
import {
  X,
  Cpu,
  Wifi,
  Battery,
  Thermometer,
  Trash2,
  Waves,
  Sparkles,
  Copy,
  Check,
  Send,
  AlertTriangle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { STATUS_META, apiPost, timeAgo } from '../utils/format';

export default function BinSensorModal({ bin, onClose, onRefresh }) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sliderDist, setSliderDist] = useState(bin?.distanceCm ?? 50);
  const debounceRef = useRef(null);

  useEffect(() => {
    if (bin) setSliderDist(bin.distanceCm);
  }, [bin?.id, bin?.distanceCm]);

  if (!bin) return null;
  const meta = STATUS_META[bin.status] || STATUS_META.partially_filled;

  const chartData = (bin.history || []).map((h, i) => ({
    label: i === bin.history.length - 1 ? 'Now' : new Date(h.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    fillPct: h.fillPct,
  }));

  // Add predicted future point
  if (bin.prediction && bin.fillPct < 100) {
    chartData.push({
      label: `+${bin.prediction.hoursToOverflow}h (Pred)`,
      fillPct: Math.min(100, 90),
      predicted: true,
    });
  }

  async function handleDistanceChange(distCm) {
    setBusy(true);
    try {
      await apiPost(`/api/bins/${bin.id}/sensor`, {
        distanceCm: Number(distCm),
        source: 'virtual-esp32',
      });
      await onRefresh?.();
    } finally {
      setBusy(false);
    }
  }

  async function handleEmpty() {
    setBusy(true);
    try {
      await apiPost(`/api/bins/${bin.id}/empty`);
      await onRefresh?.();
    } finally {
      setBusy(false);
    }
  }

  async function handleSimulateWokwiPacket() {
    setBusy(true);
    try {
      const sampleDist = Math.max(4, Number((bin.distanceCm - 8).toFixed(1)));
      await apiPost('/api/iot/telemetry', {
        binId: bin.id,
        distanceCm: sampleDist,
        binHeightCm: bin.binHeightCm,
        rssi: -51,
        tempC: Number((bin.tempC + 0.3).toFixed(1)),
        source: 'wokwi-live',
        rawSerial: `[ESP32-${bin.id}] WOKWI HC-SR04 echo=${sampleDist}cm | HTTP 200 OK`,
      });
      await onRefresh?.();
    } finally {
      setBusy(false);
    }
  }

  const wokwiSnippet = `const char* BIN_ID = "${bin.id}";
const char* SERVER_URL = "http://smartbin-dashboard.harshalbaviskar2008.workers.dev/api/iot/telemetry";`;

  function handleCopySnippet() {
    navigator.clipboard?.writeText(wokwiSnippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="fixed inset-0 z-50 bg-[#111322]/45 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl border border-[#ECEEF5] shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto animate-modal-pop">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 p-6 border-b border-[#ECEEF5]">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl smartbin-gradient text-white flex items-center justify-center shadow-md shadow-purple-500/20">
              <Cpu className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-xl font-bold text-[#181B2A]">
                  {bin.id} — {bin.location}
                </h2>
                <span
                  className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${meta.bg} ${meta.text}`}
                >
                  {meta.label} · {bin.fillPct}%
                </span>
                <span
                  className={`text-xs font-semibold px-2.5 py-0.5 rounded-full flex items-center gap-1 ${
                    bin.sensorSource === 'wokwi-live'
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-indigo-50 text-indigo-700'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      bin.sensorSource === 'wokwi-live'
                        ? 'bg-emerald-500 animate-pulse'
                        : 'bg-indigo-500'
                    }`}
                  />
                  {bin.sensorSource === 'wokwi-live'
                    ? 'Wokwi ESP32 Live'
                    : 'Virtual ESP32 Twin'}
                </span>
              </div>
              <p className="text-xs text-[#7D859B] mt-1">
                Device {bin.deviceId} · Zone: {bin.zone} · Waste: {bin.wasteType} · Updated {timeAgo(bin.lastUpdated)}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-[#F4F5FA] hover:bg-[#E9EBF5] flex items-center justify-center text-[#5C647B] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Physical Bin + HC-SR04 Ultrasonic Simulator */}
          <div className="lg:col-span-5 bg-[#F8F9FD] rounded-2xl border border-[#ECEEF5] p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="text-sm font-bold text-[#181B2A] flex items-center gap-1.5">
                  <Waves className="w-4 h-4 text-[#6C47FF]" />
                  HC-SR04 Ultrasonic Twin
                </span>
                <span className="font-mono text-xs font-semibold text-[#5C647B]">
                  GPIO 5/18
                </span>
              </div>

              {/* Visual Cross-Section of Smart Dustbin */}
              <div className="flex items-center gap-5 my-3">
                <div className="relative w-32 h-48 rounded-b-2xl rounded-t-lg border-2 border-[#CBD2E5] bg-white overflow-hidden flex flex-col justify-end shadow-inner shrink-0">
                  {/* Top HC-SR04 Sensor Module */}
                  <div className="absolute top-0 inset-x-0 h-5 bg-[#1E2438] flex items-center justify-center gap-2 z-10">
                    <span className="w-2.5 h-2.5 rounded-full bg-sky-300 border border-slate-500" />
                    <span className="w-2.5 h-2.5 rounded-full bg-sky-300 border border-slate-500" />
                  </div>

                  {/* Ultrasonic Wave Visual */}
                  <div
                    className="absolute top-5 inset-x-0 flex flex-col items-center pointer-events-none"
                    style={{ height: `${Math.max(8, 100 - bin.fillPct)}%` }}
                  >
                    <div className="w-px h-full border-l-2 border-dashed border-[#6C47FF]/55" />
                    <span className="absolute top-1/2 -translate-y-1/2 bg-[#6C47FF] text-white font-mono text-[10px] font-bold px-1.5 py-0.5 rounded shadow">
                      {bin.distanceCm} cm
                    </span>
                  </div>

                  {/* Waste Level Fill */}
                  <div
                    className="w-full transition-all duration-300 flex items-center justify-center text-white font-bold text-sm"
                    style={{
                      height: `${bin.fillPct}%`,
                      backgroundColor: meta.color,
                      opacity: 0.88,
                    }}
                  >
                    {bin.fillPct >= 18 && `${bin.fillPct}%`}
                  </div>
                </div>

                {/* Live Sensor Readouts & Hardware LEDs */}
                <div className="flex-1 space-y-2.5 text-xs">
                  <div className="bg-white rounded-xl p-2.5 border border-[#ECEEF5]">
                    <div className="text-[#7D859B]">Measured Distance</div>
                    <div className="font-mono font-bold text-base text-[#181B2A]">
                      {bin.distanceCm} cm{' '}
                      <span className="text-[11px] font-normal text-[#7D859B]">
                        / {bin.binHeightCm} cm
                      </span>
                    </div>
                  </div>

                  <div className="bg-white rounded-xl p-2.5 border border-[#ECEEF5] flex items-center justify-between">
                    <span className="text-[#7D859B]">ESP32 LEDs</span>
                    <div className="flex items-center gap-2">
                      <span
                        title="Normal LED (GPIO 12)"
                        className={`w-3 h-3 rounded-full ${
                          bin.ledState === 'green'
                            ? 'bg-emerald-500 shadow-sm shadow-emerald-500'
                            : 'bg-slate-200'
                        }`}
                      />
                      <span
                        title="Nearly Full LED (GPIO 13)"
                        className={`w-3 h-3 rounded-full ${
                          bin.ledState === 'yellow'
                            ? 'bg-amber-400 shadow-sm shadow-amber-400'
                            : 'bg-slate-200'
                        }`}
                      />
                      <span
                        title="Overflow LED (GPIO 14)"
                        className={`w-3 h-3 rounded-full ${
                          bin.ledState === 'red'
                            ? 'bg-rose-500 shadow-sm shadow-rose-500 animate-pulse'
                            : 'bg-slate-200'
                        }`}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <div className="bg-white rounded-lg p-2 border border-[#ECEEF5] text-center">
                      <Wifi className="w-3.5 h-3.5 mx-auto text-[#6C47FF] mb-0.5" />
                      <div className="font-mono font-semibold text-[11px]">
                        {bin.rssi}dBm
                      </div>
                    </div>
                    <div className="bg-white rounded-lg p-2 border border-[#ECEEF5] text-center">
                      <Battery className="w-3.5 h-3.5 mx-auto text-emerald-600 mb-0.5" />
                      <div className="font-mono font-semibold text-[11px]">
                        {bin.batteryPct}%
                      </div>
                    </div>
                    <div className="bg-white rounded-lg p-2 border border-[#ECEEF5] text-center">
                      <Thermometer className="w-3.5 h-3.5 mx-auto text-amber-500 mb-0.5" />
                      <div className="font-mono font-semibold text-[11px]">
                        {bin.tempC}°C
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Interactive Distance Slider */}
              <div className="mt-4 bg-white rounded-xl p-3.5 border border-[#ECEEF5] space-y-2">
                <div className="flex justify-between text-xs font-semibold text-[#181B2A]">
                  <span>Simulate HC-SR04 Distance</span>
                  <span className="font-mono text-[#6C47FF]">
                    {sliderDist} cm ({Math.round(((bin.binHeightCm - sliderDist) / bin.binHeightCm) * 100)}% full)
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max={bin.binHeightCm}
                  step="1"
                  value={sliderDist}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setSliderDist(next);
                    if (debounceRef.current) clearTimeout(debounceRef.current);
                    debounceRef.current = setTimeout(() => {
                      handleDistanceChange(next);
                    }, 180);
                  }}
                  className="w-full accent-[#6C47FF] cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-[#7D859B]">
                  <span>0 cm (100% Full)</span>
                  <span>50 cm (Half)</span>
                  <span>{bin.binHeightCm} cm (Empty)</span>
                </div>
              </div>
            </div>

            {/* Quick Simulation Actions */}
            <div className="grid grid-cols-3 gap-2 mt-4">
              <button
                onClick={() => handleDistanceChange(Math.max(2, bin.distanceCm - 15))}
                disabled={busy}
                className="px-2.5 py-2 rounded-xl bg-amber-50 text-amber-700 hover:bg-amber-100 text-xs font-semibold cursor-pointer"
              >
                +15% Trash
              </button>
              <button
                onClick={() => handleDistanceChange(5)}
                disabled={busy}
                className="px-2.5 py-2 rounded-xl bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold cursor-pointer flex items-center justify-center gap-1"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                Overflow
              </button>
              <button
                onClick={handleEmpty}
                disabled={busy}
                className="px-2.5 py-2 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold cursor-pointer flex items-center justify-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Collect
              </button>
            </div>
          </div>

          {/* Right: Predictive Analytics + Live Wokwi Integration */}
          <div className="lg:col-span-7 space-y-5">
            {/* Prediction Metrics */}
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-2xl border border-[#ECEEF5] p-3.5 bg-[#FCFCFF]">
                <div className="text-xs text-[#7D859B]">Accumulation Rate</div>
                <div className="text-lg font-bold text-[#181B2A] mt-0.5">
                  +{bin.prediction?.ratePerHour} %/hr
                </div>
                <div className="text-[11px] text-[#6C47FF] font-medium capitalize">
                  {bin.prediction?.trend} pattern
                </div>
              </div>
              <div className="rounded-2xl border border-[#ECEEF5] p-3.5 bg-[#FCFCFF]">
                <div className="text-xs text-[#7D859B]">Predicted Overflow</div>
                <div className="text-lg font-bold text-[#181B2A] mt-0.5">
                  {bin.prediction?.hoursToOverflow === 0
                    ? 'Overflowing Now'
                    : `In ${bin.prediction?.hoursToOverflow} hrs`}
                </div>
                <div className="text-[11px] text-[#7D859B]">
                  Confidence {Math.round((bin.prediction?.confidence || 0.85) * 100)}%
                </div>
              </div>
              <div className="rounded-2xl border border-[#ECEEF5] p-3.5 bg-[#FCFCFF]">
                <div className="text-xs text-[#7D859B]">Priority Score</div>
                <div className="text-lg font-bold text-[#181B2A] mt-0.5">
                  {bin.priorityScore} / 100
                </div>
                <div className="text-[11px] text-[#7D859B]">
                  Capacity {bin.capacityKg} kg
                </div>
              </div>
            </div>

            {/* Historical & Predictive Fill Curve */}
            <div className="rounded-2xl border border-[#ECEEF5] p-4 bg-white">
              <div className="flex items-center justify-between mb-2">
                <div className="text-sm font-bold text-[#181B2A] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#6C47FF]" />
                  Fill History & Predictive Overflow Curve
                </div>
                <span className="text-[11px] text-[#7D859B]">
                  Weighted linear regression
                </span>
              </div>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData}>
                    <defs>
                      <linearGradient id="binFillGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#6C47FF" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#6C47FF" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#7D859B' }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#7D859B' }} />
                    <Tooltip />
                    <ReferenceLine
                      y={90}
                      stroke="#EF4444"
                      strokeDasharray="4 4"
                      label={{ value: '90% Overflow', fontSize: 10, fill: '#EF4444', position: 'insideTopRight' }}
                    />
                    <Area
                      type="monotone"
                      dataKey="fillPct"
                      stroke="#6C47FF"
                      strokeWidth={2.5}
                      fill="url(#binFillGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Live Wokwi ESP32 Connection Box */}
            <div className="rounded-2xl border border-[#E2DCFF] bg-[#F9F7FF] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <div className="text-sm font-bold text-[#181B2A]">
                    Connect Wokwi ESP32 Hardware Simulation
                  </div>
                  <div className="text-xs text-[#5C647B]">
                    Set <code className="font-mono bg-white px-1.5 py-0.5 rounded border border-[#E2DCFF]">BIN_ID = &quot;{bin.id}&quot;</code> in <code className="font-mono">wokwi/sketch.ino</code> to stream live HC-SR04 data to this bin.
                  </div>
                </div>
                <button
                  onClick={handleSimulateWokwiPacket}
                  disabled={busy}
                  className="px-3 py-1.5 rounded-xl smartbin-gradient text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Test Wokwi Packet
                </button>
              </div>

              <div className="relative bg-[#181B2A] text-[#E4E7F5] rounded-xl p-3 font-mono text-[11px] overflow-x-auto">
                <pre>{wokwiSnippet}</pre>
                <button
                  onClick={handleCopySnippet}
                  className="absolute right-2.5 top-2.5 px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center gap-1 text-[10px] cursor-pointer"
                >
                  {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
