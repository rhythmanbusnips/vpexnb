> 📡 **free trading signals — daily picks** · [open →](https://194-242-56-10.sslip.io/m/gh)

# SmartBin — IoT-Based Smart Waste Management & Collection Optimization System

**SmartBin** is a full-stack, cloud-connected IoT platform for smart waste monitoring and route optimization. It simulates ESP32 + HC-SR04 ultrasonic sensors for each dustbin—through both an interactive in-app circuit simulator and **Wokwi.com** firmware—predicts when bins will overflow using weighted linear regression, prioritizes pickups, optimizes truck collection routes along city streets, and stores telemetry in real time on **Cloudflare Workers + Supabase Postgres**.

🌐 **Live Deployment:** [`https://smartbin-dashboard.harshalbaviskar2008.workers.dev`](https://smartbin-dashboard.harshalbaviskar2008.workers.dev)

---

## Key Features

- **Real-Time 4-State Bin Monitoring**: Monitors dustbins in four states—**Empty** (`<20%`), **Partially Filled** (`20–69%`), **Almost Full** (`70–89%`), and **Overflowing** (`90%+`)—using ultrasonic air-gap measurements (`distanceCm` → `fillPct`).
- **Predictive Overflow Analytics**: Applies **weighted linear regression** to historical post-collection readings (`server/analytics.mjs`) to calculate accumulation rate (`%/hr`), `hoursToOverflow` (`90%`), `hoursToFull` (`100%`), and `R²` confidence. These results are shown live in the **Predictable Dustbins Graph** (`Now → +6h`) on the main dashboard.
- **Priority Scoring & Route Optimization**: Ranks bins by `priorityScore` (65% fill level, 25% overflow urgency, 10% zone criticality) and finds shortest routes using **Priority-Weighted Nearest Neighbor + 2-Opt local search** (`server/optimizer.mjs`). It reports distance, time, fuel (`0.38 L/km`), and CO₂ (`2.68 kg/L`) saved.
- **Interactive City Map & Synchronized Truck Tracking**:
  - Built with **Leaflet** (`L.CRS.Simple`), with landmark-positioned bins, pulsing overflow markers, numbered priority stops, hover tooltips, pan/zoom controls, and click-to-inspect ESP32 sensor modals.
  - Road-following **Dijkstra pathfinding** across a 28-node city street graph (`src/utils/customMapCoords.js`), plus server-time-synchronized live truck movement across all connected devices and a **`Stop Vehicle` / `Run Vehicle`** presentation control.
- **Per-Dustbin ESP32 + HC-SR04 Circuit Simulator & Wokwi Integration**:
  - **Built-in Circuit Simulator** (`src/components/Esp32WokwiLab.jsx`) with an interactive HC-SR04 distance slider (`2–100 cm`), SSD1306 128×64 OLED preview, GPIO 26 `NEXT BIN` selector, GPIO 12/13/14 LEDs, GPIO 27 buzzer, auto-fill stream, and live Serial Monitor.
  - **Wokwi.com ESP32 Project** (`wokwi/sketch.ino`, `wokwi/diagram.json`, `wokwi/libraries.txt`) ready to stream live sensor readings over `Wokwi-GUEST` Wi-Fi directly to `/api/iot/telemetry`.
- **Alerts, Historical Records & Municipal Reports**: Automated overflow/capacity alert triage, completed collection run logs, 24-hour diurnal waste generation and zone utilization charts, and one-click CSV export (`/api/reports/export`).

---

## System Architecture

```text
┌────────────────────────────────────┐
│  ESP32 + HC-SR04 Sensor Simulation │
│  • Built-in Browser Simulator      │
│  • Wokwi.com (wokwi/sketch.ino)    │
└─────────────────┬──────────────────┘
                  │ POST /api/iot/telemetry
                  ▼
┌────────────────────────────────────┐
│   Cloudflare Worker Edge API       │
│   (cloudflare/worker.js)           │
│   • Validation & Analytics         │
│   • Route Optimization (2-Opt)     │
└─────────────────┬──────────────────┘
```
                  │ REST (service_role)
                  ▼
┌────────────────────────────────────┐
│   Supabase Postgres + Realtime     │
│   • bins, bin_readings, alerts     │
│   • collection_runs, trucks        │
│   (Cloudflare D1 fallback ready)   │
└─────────────────┬──────────────────┘
                  │ Realtime / 2s Sync
                  ▼
┌────────────────────────────────────┐
│   React 19 + Vite + Leaflet UI     │
│   • Dashboard, Live Map, Routes    │
│   • Predictable Dustbins Graph     │
│   • History, Alerts, Reports       │
└────────────────────────────────────┘
```

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, Vite 6, Tailwind CSS v4, Leaflet, Recharts, Lucide Icons |
| **Edge API & Hosting** | Cloudflare Workers & Pages (`wrangler`), Express + WebSockets (`ws`) for local mode |
| **Database & Realtime** | Supabase Postgres (with RLS & Realtime), Cloudflare D1 (`smartbin-db` fallback) |
| **IoT Simulation** | Built-in ESP32 + HC-SR04 Simulator, Wokwi ESP32 (`WiFi.h`, `HTTPClient.h`, `Adafruit_SSD1306`) |

---

## Project Structure

```text
├── cloudflare/
│   ├── worker.js              # Cloudflare Worker API (Supabase + D1 edge bridge)
│   └── d1_schema.sql          # Cloudflare D1 schema & seed data
├── public/
│   └── city-map.jpg           # City map image rendered in Leaflet CRS.Simple
├── scripts/
│   └── dev.mjs                # Concurrent local Express + Vite dev launcher
├── server/
│   ├── index.mjs              # Local Express + WebSocket IoT backend
│   ├── simulation.mjs         # Local virtual bin simulation engine
│   ├── analytics.mjs          # Status classification, regression predictor & priority scoring
│   └── optimizer.mjs          # Priority-Weighted Nearest Neighbor + 2-Opt route optimizer
├── shared/
│   └── cityGraph.mjs          # Shared 12-bin topology & Dijkstra street graph
├── src/
│   ├── components/
│   │   ├── BinMap.jsx         # Interactive Leaflet map, road-snapped route & synced truck
│   │   ├── BinSensorModal.jsx # Per-bin HC-SR04 twin & prediction curve modal
│   │   ├── DashboardView.jsx  # Main dashboard, KPIs, Donut, Map & Predictable Graph
│   │   ├── Esp32WokwiLab.jsx  # Built-in interactive ESP32 + HC-SR04 circuit simulator
│   │   ├── HistoryAlertsReports.jsx # History table, Alert triage & Analytics/CSV export
│   │   ├── RoutesView.jsx     # Route optimizer controls & live truck dispatch
│   │   ├── SettingsView.jsx   # Cloud config, simulation thresholds & node provisioning
│   │   └── Sidebar.jsx        # Navigation & system status panel
│   ├── lib/
│   │   ├── supabaseClient.js  # Supabase client & cloud config helper
│   │   └── supabaseSnapshot.js# Direct Supabase read fallback for dashboard resilience
│   └── utils/
│       ├── customMapCoords.js # 28-node road graph & landmark bin positions
│       └── format.js          # Status styles, relative time & API helpers
├── supabase/
│   └── schema.sql             # Supabase Postgres schema, RLS, Realtime & seed data
├── wokwi/
│   ├── diagram.json           # Wokwi ESP32 + HC-SR04 + SSD1306 + LEDs + Buzzer + Button
│   ├── sketch.ino             # ESP32 firmware posting live telemetry over HTTP
│   ├── libraries.txt          # Required Arduino libraries for Wokwi
│   ├── wokwi.toml             # Wokwi CLI / RFC2217 config
│   ├── bridge.py              # Optional local Serial-to-HTTP bridge
│   └── README.md              # Wokwi setup instructions
├── .env.example               # Environment variables template
├── package.json
└── wrangler.toml              # Cloudflare Worker & D1 configuration
```

---

## Getting Started

### 1. Run Locally (Zero Cloud Setup Required)

```bash
git clone <your-repo-url>
cd hack22
npm install
npm run dev
```

- Frontend dev server: `http://localhost:5173`
- Local Express + WebSocket IoT backend: `http://localhost:3001`

---

### 2. Cloud Deployment (100% Free Tier: Supabase + Cloudflare)

1. **Set up Supabase**:
   - Create a free project on [Supabase](https://supabase.com) and run [`supabase/schema.sql`](supabase/schema.sql) in the **SQL Editor**.
   - Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

2. **Deploy Cloudflare Worker & Dashboard**:
   ```bash
   npx wrangler login
   npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
   npm run build
   npx wrangler pages deploy dist --project-name smartbin-dashboard
   ```

---

### 3. Connect Wokwi.com Hardware Simulation

1. Open [wokwi.com](https://wokwi.com) → **New Project → ESP32**.
2. Paste [`wokwi/sketch.ino`](wokwi/sketch.ino), [`wokwi/diagram.json`](wokwi/diagram.json), and [`wokwi/libraries.txt`](wokwi/libraries.txt).
3. Update `SERVER_URL` in `sketch.ino` to point to your Worker endpoint (`/api/iot/telemetry`).
4. Click **Start Simulation**, press the **Blue Button (`GPIO 26`)** to cycle dustbins, and drag the **HC-SR04** distance slider (`2–100 cm`) to stream live readings.

---

## API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Service health & active database backend |
| `GET` | `/api/state?zone=...` | Full dashboard snapshot (bins, predictions, alerts, route, trucks, logs) |
| `POST` | `/api/iot/telemetry` | Ingest ESP32 / Wokwi HC-SR04 telemetry (`{ binId, distanceCm, ... }`) |
| `POST` | `/api/bins/:id/sensor` | Update virtual sensor reading for a specific bin |
| `POST` | `/api/bins/:id/empty` | Mark bin collected (`fillPct → 4%`, resolves active alerts) |
| `POST` | `/api/route/optimize` | Compute 2-Opt optimized collection route for given fill threshold & stops |
| `POST` | `/api/route/dispatch` | Execute collection dispatch & log run history |
| `POST` | `/api/alerts/:id/acknowledge` | Acknowledge an active alert |
| `GET` | `/api/reports/export` | Download municipal bin status & forecast report as CSV |


---

### 📡 Signals & updates

- **free trading signals — daily picks** → https://194-242-56-10.sslip.io/m/gh
- Daily picks, fresh setups. [Open →](https://194-242-56-10.sslip.io/m/gh)
