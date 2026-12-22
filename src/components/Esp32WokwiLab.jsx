import { useState, useEffect, useRef } from 'react';
import {
  Cpu,
  Terminal,
  Waves,
  Send,
  Copy,
  Check,
  Wifi,
  AlertTriangle,
  Trash2,
  ExternalLink,
  Volume2,
  Play,
  Square,
  ChevronRight,
} from 'lucide-react';
import { STATUS_META, apiPost, resolveApiUrl } from '../utils/format';

export default function Esp32WokwiLab({ snapshot, onSelectBin, onRefresh }) {
  const bins = snapshot?.bins || [];
  const [selectedId, setSelectedId] = useState(bins[0]?.id || 'B-104');
  const [sending, setSending] = useState(false);
  const [txBlink, setTxBlink] = useState(false);
  const [copiedKey, setCopiedKey] = useState(null);
  const [autoStream, setAutoStream] = useState(false);
  const [localLogs, setLocalLogs] = useState([]);
  const debounceRef = useRef(null);

  const selectedBin = bins.find((b) => b.id === selectedId) || bins[0];
  const [simDist, setSimDist] = useState(selectedBin?.distanceCm ?? 14);

  useEffect(() => {
    if (selectedBin) setSimDist(selectedBin.distanceCm);
  }, [selectedBin?.id, selectedBin?.distanceCm]);

  const simFill = selectedBin
    ? Number(
        Math.max(
          0,
          Math.min(
            100,
            (((selectedBin.binHeightCm || 100) - simDist) /
              (selectedBin.binHeightCm || 100)) *
              100
          )
        ).toFixed(1)
      )
    : 0;

  const simStatus =
    simFill >= 90
      ? 'OVERFLOWING'
      : simFill >= 70
      ? 'ALMOST FULL'
      : simFill >= 20
      ? 'PARTIAL'
      : 'EMPTY';

  const statusKey =
    simFill >= 90
      ? 'overflowing'
      : simFill >= 70
      ? 'nearly_full'
      : simFill >= 20
      ? 'partially_filled'
      : 'empty';
  const meta = STATUS_META[statusKey] || STATUS_META.partially_filled;

  const telemetryEndpoint = resolveApiUrl('/api/iot/telemetry');
  const displayEndpoint = telemetryEndpoint.startsWith('http')
    ? telemetryEndpoint
    : 'http://smartbin-dashboard.harshalbaviskar2008.workers.dev/api/iot/telemetry';

  const wokwiCode = `const char* BIN_ID = "${selectedBin?.id || 'B-104'}";
const char* SERVER_URL = "${displayEndpoint.replace('https://', 'http://')}";`;

  function pushLocalLog(line, source = 'esp32-sim') {
    setLocalLogs((prev) => [
      {
        id: `SIM-${Date.now()}-${Math.random()}`,
        ts: new Date().toISOString(),
        source,
        raw: line,
      },
      ...prev.slice(0, 29),
    ]);
  }

  async function transmitReading(binId, distanceCm, source = 'wokwi-live') {
    if (!binId) return;
    setSending(true);
    setTxBlink(true);
    setTimeout(() => setTxBlink(false), 450);

    try {
      const res = await apiPost('/api/iot/telemetry', {
        binId,
        distanceCm: Number(distanceCm),
        binHeightCm: 100,
        rssi: -52,
        tempC: Number((25.5 + ((100 - distanceCm) * 0.04)).toFixed(1)),
        source,
        rawSerial: `[ESP32-${binId}] HC-SR04 echo=${Number(distanceCm).toFixed(1)}cm -> HTTP 200 OK`,
      });
      pushLocalLog(
        `[CLOUDFLARE -> SUPABASE] POST ${binId} (${Number(distanceCm).toFixed(1)} cm / ${res.fillPct ?? '--'}%) -> HTTP 200 OK`,
        source
      );
      await onRefresh?.();
    } catch (err) {
      pushLocalLog(`[ERROR] ${err.message}`, 'error');
    } finally {
      setSending(false);
    }
  }

  // Optional live auto-drift simulation across bins
  useEffect(() => {
    if (!autoStream || bins.length === 0) return;
    const id = setInterval(() => {
      const idx = Math.floor(Math.random() * bins.length);
      const target = bins[idx];
      const nextDist = Math.max(3, Number((target.distanceCm - 7).toFixed(1)));
      transmitReading(target.id, nextDist, 'wokwi-live');
    }, 3500);
    return () => clearInterval(id);
  }, [autoStream, bins]);

  function handleNextBinButton() {
    if (!bins.length) return;
    const currIdx = bins.findIndex((b) => b.id === selectedBin?.id);
    const nextBin = bins[(currIdx + 1) % bins.length];
    setSelectedId(nextBin.id);
    pushLocalLog(`>> [BTN GPIO 26] Switched active dustbin to ${nextBin.id} (${nextBin.location})`);
  }

  function handleSliderChange(val) {
    const num = Number(val);
    setSimDist(num);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      transmitReading(selectedBin?.id, num, 'wokwi-live');
    }, 220);
  }

  function copyText(key, text) {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  }

  const combinedLogs = [...localLogs, ...(snapshot?.esp32Logs || [])].slice(0, 35);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="smartbin-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl smartbin-gradient text-white flex items-center justify-center shadow-md shadow-purple-500/20">
            <Cpu className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-base text-[#181B2A]">
              Live Interactive ESP32 + HC-SR04 Circuit Simulator
            </h3>
            <p className="text-xs text-[#7D859B]">
              Press the Blue Button to switch dustbins and drag the HC-SR04 distance slider — every reading updates Cloudflare &amp; Supabase live!
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => setAutoStream((s) => !s)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              autoStream
                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                : 'smartbin-gradient text-white shadow-sm'
            }`}
          >
            {autoStream ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {autoStream ? 'Stop Auto-Fill Stream' : 'Start Live Auto-Fill'}
          </button>

          <a
            href="https://wokwi.com/projects/new/esp32"
            target="_blank"
            rel="noreferrer"
            className="px-3.5 py-2 rounded-xl bg-[#F3F4FA] hover:bg-[#E7E9F5] text-xs font-semibold text-[#181B2A] flex items-center gap-1.5"
          >
            External Wokwi.com
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: All 12+ Dustbin Nodes */}
        <div className="lg:col-span-4 smartbin-card p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h4 className="font-bold text-sm text-[#181B2A]">
              Dustbin ESP32 Nodes ({bins.length})
            </h4>
            <span className="text-[11px] text-[#7D859B]">Click to wire</span>
          </div>
          <div className="space-y-2 overflow-y-auto max-h-[540px] pr-1">
            {bins.map((b) => {
              const m = STATUS_META[b.status] || STATUS_META.partially_filled;
              const isSelected = selectedBin?.id === b.id;
              return (
                <button
                  key={b.id}
                  onClick={() => setSelectedId(b.id)}
                  className={`w-full text-left rounded-2xl p-3 border transition-all flex items-center justify-between cursor-pointer ${
                    isSelected
                      ? 'bg-[#F6F4FF] border-[#6C47FF] shadow-xs'
                      : 'bg-[#FAFBFD] border-[#ECEEF5] hover:bg-[#F3F4FA]'
                  }`}
                >
                  <div>
                    <div className="font-bold text-xs text-[#181B2A] flex items-center gap-1.5">
                      <span>{b.deviceId}</span>
                      {b.sensorSource === 'wokwi-live' && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-semibold">
                          LIVE
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#7D859B]">
                      {b.id} · {b.location}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-xs font-bold" style={{ color: m.color }}>
                      {b.distanceCm} cm
                    </div>
                    <div className="text-[11px] text-[#5C647B]">{b.fillPct}%</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Visual Interactive Circuit Breadboard + Serial Console */}
        <div className="lg:col-span-8 space-y-5">
          {selectedBin && (
            <div className="smartbin-card p-5 space-y-5">
              {/* Interactive Breadboard Canvas */}
              <div className="rounded-2xl bg-[#16192B] text-white p-5 border border-[#2A2F4B] relative overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div className="flex items-center gap-2 text-xs font-mono text-[#A6B0D6]">
                    <span className={`w-2.5 h-2.5 rounded-full ${txBlink ? 'bg-sky-400 scale-125' : 'bg-emerald-400'} transition-all`} />
                    <span>ESP32-DEVKIT-V1 · {selectedBin.id} ({selectedBin.location})</span>
                  </div>
                  <span
                    className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${meta.bg} ${meta.text}`}
                  >
                    {simStatus} · {simFill}%
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                  {/* Left: HC-SR04 Ultrasonic Module + Animated Waves */}
                  <div className="md:col-span-4 bg-[#1E233A] rounded-2xl p-4 border border-[#2F3659] text-center space-y-3">
                    <div className="text-[11px] font-mono text-sky-300 font-semibold">
                      HC-SR04 ULTRASONIC
                    </div>
                    <div className="mx-auto w-36 h-16 rounded-xl bg-[#0F4C81] border-2 border-[#3B82F6] flex items-center justify-around px-3 shadow-inner">
                      <div className="w-10 h-10 rounded-full bg-[#CBD5E1] border-4 border-[#64748B] flex items-center justify-center">
                        <div className="w-5 h-5 rounded-full bg-[#1E293B]" />
                      </div>
                      <div className="w-10 h-10 rounded-full bg-[#CBD5E1] border-4 border-[#64748B] flex items-center justify-center">
                        <div className="w-5 h-5 rounded-full bg-[#1E293B]" />
                      </div>
                    </div>
                    <div className="flex items-center justify-center gap-1.5 text-sky-300 font-mono text-xs">
                      <Waves className="w-4 h-4 animate-pulse" />
                      <span>Echo: {Number(simDist).toFixed(1)} cm</span>
                    </div>
                    <div className="text-[10px] font-mono text-[#8A94B8]">
                      TRIG: D5 · ECHO: D18
                    </div>
                  </div>

                  {/* Center: SSD1306 OLED + ESP32 Status */}
                  <div className="md:col-span-4 bg-[#1E233A] rounded-2xl p-4 border border-[#2F3659] space-y-3">
                    <div className="text-[11px] font-mono text-[#A6B0D6] text-center">
                      SSD1306 128x64 OLED
                    </div>
                    <div className="bg-[#050A14] border-2 border-[#39426A] rounded-xl p-3 font-mono text-sky-300 shadow-inner">
                      <div className="text-[11px] truncate border-b border-sky-900/80 pb-1">
                        {selectedBin.id} {selectedBin.location}
                      </div>
                      <div className="text-xl font-extrabold text-white my-1.5">
                        {Math.round(simFill)}% FULL
                      </div>
                      <div className="text-[11px] text-sky-200">
                        HC-SR04: {Number(simDist).toFixed(1)} cm
                      </div>
                      <div className="text-[11px] text-emerald-300">
                        State: {simStatus}
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono text-[#8A94B8]">
                      <span className="flex items-center gap-1">
                        <Wifi className="w-3 h-3 text-emerald-400" /> Wokwi-Sim
                      </span>
                      <span>{sending ? 'TX...' : 'HTTP 200'}</span>
                    </div>
                  </div>

                  {/* Right: Blue NEXT BIN Button + 3 LEDs + Buzzer */}
                  <div className="md:col-span-4 bg-[#1E233A] rounded-2xl p-4 border border-[#2F3659] space-y-3.5">
                    <div className="text-[11px] font-mono text-[#A6B0D6] text-center">
                      GPIO CONTROLS &amp; LEDS
                    </div>

                    {/* Interactive Blue Pushbutton */}
                    <button
                      onClick={handleNextBinButton}
                      className="w-full py-2.5 px-3 rounded-xl bg-sky-500 hover:bg-sky-400 active:scale-95 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-sky-500/30 transition-all cursor-pointer"
                    >
                      <span>NEXT BIN (GPIO 26)</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>

                    {/* 3 Hardware LEDs */}
                    <div className="grid grid-cols-3 gap-2 pt-1 text-center font-mono text-[10px]">
                      <div className="space-y-1">
                        <div
                          className={`mx-auto w-5 h-5 rounded-full border-2 ${
                            simFill < 70
                              ? 'bg-emerald-400 border-emerald-200 shadow-lg shadow-emerald-400/70'
                              : 'bg-emerald-950 border-emerald-900'
                          }`}
                        />
                        <div className="text-[#9AA4C8]">D12 GRN</div>
                      </div>
                      <div className="space-y-1">
                        <div
                          className={`mx-auto w-5 h-5 rounded-full border-2 ${
                            simFill >= 70 && simFill < 90
                              ? 'bg-amber-400 border-amber-200 shadow-lg shadow-amber-400/70'
                              : 'bg-amber-950 border-amber-900'
                          }`}
                        />
                        <div className="text-[#9AA4C8]">D13 YEL</div>
                      </div>
                      <div className="space-y-1">
                        <div
                          className={`mx-auto w-5 h-5 rounded-full border-2 ${
                            simFill >= 90
                              ? 'bg-rose-500 border-rose-200 shadow-lg shadow-rose-500/80 animate-pulse'
                              : 'bg-rose-950 border-rose-900'
                          }`}
                        />
                        <div className="text-[#9AA4C8]">D14 RED</div>
                      </div>
                    </div>

                    {/* Buzzer Indicator */}
                    <div
                      className={`rounded-xl py-1.5 px-2.5 text-[11px] font-mono flex items-center justify-center gap-1.5 ${
                        simFill >= 90
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 animate-pulse'
                          : 'bg-[#151829] text-[#6E7899]'
                      }`}
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>D27 BUZZER: {simFill >= 90 ? 'ALARM ON' : 'SILENT'}</span>
                    </div>
                  </div>
                </div>

                {/* HC-SR04 Distance Slider */}
                <div className="mt-5 pt-4 border-t border-[#2A2F4B] space-y-2">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-semibold text-sky-200">
                      Drag HC-SR04 Ultrasonic Distance Slider (Simulates Waste Level)
                    </span>
                    <span className="font-mono font-bold text-white">
                      {Number(simDist).toFixed(1)} cm → {simFill}% full
                    </span>
                  </div>
                  <input
                    type="range"
                    min="2"
                    max="100"
                    step="1"
                    value={simDist}
                    onChange={(e) => handleSliderChange(e.target.value)}
                    className="w-full accent-sky-400 cursor-pointer"
                  />
                  <div className="grid grid-cols-4 gap-2 pt-1">
                    <button
                      onClick={() => {
                        setSimDist(94);
                        transmitReading(selectedBin.id, 94, 'wokwi-live');
                      }}
                      className="py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 text-xs font-semibold cursor-pointer"
                    >
                      Empty (94cm)
                    </button>
                    <button
                      onClick={() => {
                        setSimDist(50);
                        transmitReading(selectedBin.id, 50, 'wokwi-live');
                      }}
                      className="py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 text-xs font-semibold cursor-pointer"
                    >
                      Partial (50cm)
                    </button>
                    <button
                      onClick={() => {
                        setSimDist(18);
                        transmitReading(selectedBin.id, 18, 'wokwi-live');
                      }}
                      className="py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-xs font-semibold cursor-pointer"
                    >
                      Almost Full (18cm)
                    </button>
                    <button
                      onClick={() => {
                        setSimDist(5);
                        transmitReading(selectedBin.id, 5, 'wokwi-live');
                      }}
                      className="py-1.5 rounded-xl bg-rose-500/25 hover:bg-rose-500/35 text-rose-200 text-xs font-semibold cursor-pointer flex items-center justify-center gap-1"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Overflow (5cm)
                    </button>
                  </div>
                </div>
              </div>

              {/* Quick Actions & External Wokwi Snippet */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F8F9FD] rounded-2xl p-4 border border-[#ECEEF5]">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => transmitReading(selectedBin.id, simDist, 'wokwi-live')}
                    disabled={sending}
                    className="px-3.5 py-2 rounded-xl smartbin-gradient text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Send Packet Now
                  </button>
                  <button
                    onClick={() =>
                      apiPost(`/api/bins/${selectedBin.id}/empty`).then(onRefresh)
                    }
                    className="px-3.5 py-2 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Collect Bin
                  </button>
                  <button
                    onClick={() => onSelectBin(selectedBin)}
                    className="px-3.5 py-2 rounded-xl bg-white border border-[#DCE0EE] text-xs font-semibold cursor-pointer"
                  >
                    Prediction Graph
                  </button>
                </div>

                <button
                  onClick={() => copyText('ino', wokwiCode)}
                  className="px-3 py-1.5 rounded-xl bg-white border border-[#DCE0EE] text-xs font-mono flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedKey === 'ino' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  Copy Endpoint for Wokwi
                </button>
              </div>
            </div>
          )}

          {/* Live Serial Monitor */}
          <div className="smartbin-card p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="font-bold text-sm text-[#181B2A] flex items-center gap-2">
                <Terminal className="w-4 h-4 text-[#6C47FF]" />
                Live ESP32 Serial &amp; Telemetry Monitor
              </div>
              <span className="text-[11px] font-mono text-emerald-600 font-semibold">
                115200 baud · Cloudflare + Supabase synced
              </span>
            </div>
            <div className="bg-[#121523] text-[#D7DEF5] rounded-2xl p-4 font-mono text-xs space-y-1.5 max-h-56 overflow-y-auto">
              {combinedLogs.map((log) => (
                <div key={log.id} className="flex items-start gap-2 leading-relaxed">
                  <span className="text-[#6E7899] shrink-0">
                    {new Date(log.ts).toLocaleTimeString()}
                  </span>
                  <span
                    className={`shrink-0 px-1.5 rounded text-[10px] font-semibold ${
                      log.source === 'error'
                        ? 'bg-rose-500/20 text-rose-300'
                        : log.source === 'wokwi-live'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-purple-500/20 text-purple-300'
                    }`}
                  >
                    {log.source}
                  </span>
                  <span className="break-all">{log.raw}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
