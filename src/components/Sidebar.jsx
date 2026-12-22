// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import {
  LayoutDashboard,
  Map as MapIcon,
  Route,
  History,
  Bell,
  FileBarChart2,
  Cpu,
  Settings,
  Trash2,
  Radio,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'map', label: 'Live Map', icon: MapIcon },
  { id: 'routes', label: 'Collection Routes', icon: Route },
  { id: 'history', label: 'History', icon: History },
  { id: 'alerts', label: 'Alerts', icon: Bell },
  { id: 'reports', label: 'Reports', icon: FileBarChart2 },
  { id: 'wokwi', label: 'ESP32 & Wokwi Lab', icon: Cpu },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function Sidebar({
  activeTab,
  onSelectTab,
  analytics,
  settings,
  lastUpdated,
  onToggleSimulation,
  onRefillDemoBins,
}) {
  const activeAlerts = analytics?.activeAlertsCount || 0;
  const totalBins = analytics?.totalBins || 0;
  const wokwiLive = analytics?.wokwiLiveCount || 0;
  const simRunning = settings?.simulationRunning ?? true;

  return (
    <aside className="w-64 shrink-0 bg-white border-r border-[#ECEEF5] flex flex-col justify-between p-4 min-h-screen sticky top-0 h-screen">
      <div>
        {/* Brand Header */}
        <div className="flex items-center gap-3 px-2 py-2 mb-6">
          <div className="w-10 h-10 rounded-xl smartbin-gradient flex items-center justify-center text-white shadow-md shadow-purple-500/20">
            <Trash2 className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold text-[17px] leading-tight text-[#181B2A]">
              SmartBin
            </div>
            <div className="text-xs text-[#7D859B] font-medium">
              Waste Monitoring
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-[14px] font-medium transition-all cursor-pointer ${
                  active
                    ? 'smartbin-gradient text-white shadow-md shadow-purple-500/25'
                    : 'text-[#5C647B] hover:bg-[#F4F5FB] hover:text-[#181B2A]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-[18px] h-[18px]" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'alerts' && activeAlerts > 0 && (
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                      active
                        ? 'bg-white/25 text-white'
                        : 'bg-rose-100 text-rose-600'
                    }`}
                  >
                    {activeAlerts}
                  </span>
                )}
                {item.id === 'wokwi' && wokwiLive > 0 && (
                  <span
                    className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full flex items-center gap-1 ${
                      active
                        ? 'bg-white/25 text-white'
                        : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    {wokwiLive}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom System Status Card */}
      <div className="bg-[#F8F9FD] border border-[#ECEEF5] rounded-2xl p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-sm shadow-emerald-500/40" />
            <span className="text-[13px] font-semibold text-[#181B2A]">
              System Online
            </span>
          </div>
          <Radio className="w-3.5 h-3.5 text-emerald-600" />
        </div>

        <div className="text-[11px] text-[#7D859B] space-y-0.5 leading-relaxed">
          <div>Last updated</div>
          <div className="font-medium text-[#4D556B]">
            {lastUpdated
              ? new Date(lastUpdated).toLocaleString([], {
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                })
              : 'Connecting...'}
          </div>
          <div className="pt-0.5">
            {totalBins} / {totalBins} ESP32 nodes reporting
          </div>
          {wokwiLive > 0 && (
            <div className="text-emerald-600 font-semibold">
              {wokwiLive} Wokwi hardware live
            </div>
          )}
        </div>

        <button
          onClick={onToggleSimulation}
          title="Toggle live virtual sensor simulation"
          className={`w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
            simRunning
              ? 'bg-[#EAEFFE] text-[#3563E9] hover:bg-[#DDE6FD]'
              : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
          }`}
        >
          {simRunning ? (
            <>
              <Pause className="w-3 h-3" />
              <span>Simulation mode · {settings?.simulationSpeed || 1}x</span>
            </>
          ) : (
            <>
              <Play className="w-3 h-3" />
              <span>Simulation paused</span>
            </>
          )}
        </button>

        {onRefillDemoBins && (
          <button
            onClick={onRefillDemoBins}
            title="Refill priority bins so you can demo truck collection again"
            className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white border border-[#DCE1EE] text-[#181B2A] hover:bg-[#F3F4FA] cursor-pointer"
          >
            <RotateCcw className="w-3 h-3 text-[#6C47FF]" />
            <span>Refill Demo Bins</span>
          </button>
        )}
      </div>
    </aside>
  );
}
