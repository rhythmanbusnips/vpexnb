# SmartBin Online Circuit Simulator (Wokwi.com + Cloudflare + Supabase)

This Wokwi ESP32 project lets you change **any of the 12 dustbins' sensor readings** live from the online circuit simulator and see the updates, predictions, alerts, and graphs on the SmartBin dashboard.

## Circuit (`diagram.json`)
- **ESP32 DevKit v1** (`Wokwi-GUEST` WiFi)
- **HC-SR04 Ultrasonic Sensor** (`TRIG=5`, `ECHO=18`) — click in Wokwi and drag the distance slider (`2 cm`–`100 cm`)
- **Blue Pushbutton** (`GPIO 26`) — press to switch between all 12 bins (`B-104`, `B-067`, `B-112`, ...)
- **SSD1306 OLED** (`SDA=21`, `SCL=22`) — displays active `Bin ID`, `Zone`, `Fill %`, and `HC-SR04 cm`
- **Status LEDs + Buzzer** (`Green=12`, `Yellow=13`, `Red=14`, `Buzzer=27`)

## Connecting Wokwi.com to Cloudflare + Supabase
1. Deploy the Cloudflare Worker (`npx wrangler deploy`) with `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
2. In `wokwi/sketch.ino`, set `SERVER_URL` to `https://<your-worker>.workers.dev/api/iot/telemetry`.
3. Open [wokwi.com](https://wokwi.com), paste `sketch.ino`, `diagram.json`, and `libraries.txt`, and click **Start Simulation**.
4. Press the **Blue Button** to choose a dustbin (or type `BIN B-067` in Serial Monitor), drag the **HC-SR04 distance slider**, and watch Supabase + the SmartBin Dashboard update live!
