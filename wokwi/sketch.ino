/*
 * SmartBin IoT Node - Clean Single-Core ESP32 + HC-SR04 Sketch (Wokwi.com)
 * -------------------------------------------------------------------------
 * - Connects to Wokwi-GUEST WiFi (Channel 6)
 * - Uses fast plain HTTP port 80 -> Cloudflare Worker -> Supabase
 * - Blue Button (GPIO 26) uses interrupt + Serial `NEXT` / `BIN B-067`
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

const char* SERVER_URL = "http://smartbin-dashboard.harshalbaviskar2008.workers.dev/api/iot/telemetry";

const char* WIFI_SSID = "Wokwi-GUEST";
const char* WIFI_PASS = "";
const float BIN_HEIGHT_CM = 100.0;

const int NUM_BINS = 12;
const char* BIN_IDS[NUM_BINS] = {
  "B-104", "B-067", "B-112", "B-031", "B-089", "B-076",
  "B-052", "B-018", "B-045", "B-024", "B-091", "B-014"
};
const char* BIN_ZONES[NUM_BINS] = {
  "Market Area", "Riverside St.", "Bus Depot", "Station Road",
  "Central Park", "School Lane", "Lake View", "Temple Square",
  "City Hospital", "Civic Center", "Park West", "East Plaza"
};

const int TRIG_PIN   = 5;
const int ECHO_PIN   = 18;
const int LED_GREEN  = 12;
const int LED_YELLOW = 13;
const int LED_RED    = 14;
const int BTN_BIN    = 26;
const int BUZZER_PIN = 27;

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, -1);
bool oledReady = false;

volatile int activeBinIndex = 0;
volatile bool buttonPressed = false;
volatile unsigned long lastIsrMs = 0;

float prevDist = -1.0f;
int prevBinIdx = -1;
unsigned long lastSendMs = 0;
unsigned long lastBuzzerMs = 0;

void IRAM_ATTR onButtonISR() {
  unsigned long now = millis();
  if (now - lastIsrMs > 250) {
    lastIsrMs = now;
    buttonPressed = true;
  }
}

float readUltrasonicDistanceCm() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);

  long duration = pulseIn(ECHO_PIN, HIGH, 30000);
  if (duration == 0) return BIN_HEIGHT_CM;
  float dist = (duration * 0.0343f) / 2.0f;
  return constrain(dist, 0.0f, BIN_HEIGHT_CM);
}

const char* classifyStatus(float fillPct) {
  if (fillPct >= 90.0f) return "OVERFLOWING";
  if (fillPct >= 70.0f) return "ALMOST FULL";
  if (fillPct >= 20.0f) return "PARTIAL";
  return "EMPTY";
}

void updateIndicators(float fillPct) {
  digitalWrite(LED_GREEN,  fillPct < 70.0f ? HIGH : LOW);
  digitalWrite(LED_YELLOW, (fillPct >= 70.0f && fillPct < 90.0f) ? HIGH : LOW);
  digitalWrite(LED_RED,    fillPct >= 90.0f ? HIGH : LOW);

  if (fillPct >= 90.0f) {
    if (millis() - lastBuzzerMs > 2500) {
      lastBuzzerMs = millis();
      tone(BUZZER_PIN, 1800, 140);
    }
  } else {
    noTone(BUZZER_PIN);
  }
}

void renderOled(int binIdx, float distanceCm, float fillPct, const char* status) {
  if (!oledReady) return;
  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(0, 0);
  display.print(BIN_IDS[binIdx]);
  display.print(" ");
  display.println(BIN_ZONES[binIdx]);
  display.drawLine(0, 10, 127, 10, SSD1306_WHITE);

  display.setTextSize(2);
  display.setCursor(0, 16);
  display.print(fillPct, 0);
  display.println("% FULL");

  display.setTextSize(1);
  display.setCursor(0, 38);
  display.print("HC-SR04: ");
  display.print(distanceCm, 1);
  display.println(" cm");

  display.setCursor(0, 52);
  display.print("Status: ");
  display.println(status);
  display.display();
}

void postTelemetry(int binIdx, float distCm, float fillPct) {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("[WIFI] Reconnecting...");
    WiFi.begin(WIFI_SSID, WIFI_PASS, 6);
    return;
  }

  String json = "{";
  json += "\"binId\":\"" + String(BIN_IDS[binIdx]) + "\",";
  json += "\"distanceCm\":" + String(distCm, 1) + ",";
  json += "\"fillPct\":" + String(fillPct, 1) + ",";
  json += "\"binHeightCm\":" + String(BIN_HEIGHT_CM, 0) + ",";
  json += "\"rssi\":" + String(WiFi.RSSI()) + ",";
  json += "\"tempC\":" + String(25.5f + fillPct * 0.04f, 1) + ",";
  json += "\"source\":\"wokwi-live\"";
  json += "}";

  Serial.printf("[HTTP] Sending %s (%.1f cm / %.0f%%)...\n",
                BIN_IDS[binIdx], distCm, fillPct);

  HTTPClient http;
  if (http.begin(SERVER_URL)) {
    http.setTimeout(6000);
    http.addHeader("Content-Type", "application/json");
    int code = http.POST(json);
    if (code > 0) {
      Serial.printf("[CLOUDFLARE] POST %s -> HTTP %d | %s\n",
                    BIN_IDS[binIdx], code, http.getString().c_str());
    } else {
      Serial.printf("[CLOUDFLARE] POST failed (%d): %s\n",
                    code, http.errorToString(code).c_str());
    }
    http.end();
  }
}

void handleSerialCommand() {
  if (!Serial.available()) return;
  String cmd = Serial.readStringUntil('\n');
  cmd.trim();
  if (cmd.equalsIgnoreCase("NEXT")) {
    buttonPressed = true;
    return;
  }
  if (cmd.startsWith("BIN ")) {
    String target = cmd.substring(4);
    target.trim();
    for (int i = 0; i < NUM_BINS; i++) {
      if (target.equalsIgnoreCase(BIN_IDS[i])) {
        activeBinIndex = i;
        Serial.printf(">> Active Bin: %s (%s)\n", BIN_IDS[i], BIN_ZONES[i]);
        break;
      }
    }
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  pinMode(LED_GREEN, OUTPUT);
  pinMode(LED_YELLOW, OUTPUT);
  pinMode(LED_RED, OUTPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  pinMode(BTN_BIN, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(BTN_BIN), onButtonISR, FALLING);

  if (display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
    oledReady = true;
    display.clearDisplay();
    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);
    display.setCursor(0, 20);
    display.println("SmartBin Multi-Node");
    display.display();
  }

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS, 6);
  Serial.print("Connecting to Wokwi-GUEST");
  int tries = 0;
  while (WiFi.status() != WL_CONNECTED && tries < 50) {
    delay(200);
    Serial.print(".");
    tries++;
  }
  Serial.println();
  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("WiFi connected! IP: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("WiFi offline — retrying in loop.");
  }
}

void loop() {
  handleSerialCommand();

  if (buttonPressed) {
    buttonPressed = false;
    activeBinIndex = (activeBinIndex + 1) % NUM_BINS;
    Serial.printf(">> Active Bin: %s (%s)\n",
                  BIN_IDS[activeBinIndex], BIN_ZONES[activeBinIndex]);
  }

  int binIdx = activeBinIndex;
  float distanceCm = readUltrasonicDistanceCm();
  float fillPct = constrain(((BIN_HEIGHT_CM - distanceCm) / BIN_HEIGHT_CM) * 100.0f, 0.0f, 100.0f);
  const char* status = classifyStatus(fillPct);

  updateIndicators(fillPct);

  bool changed = abs(distanceCm - prevDist) >= 1.0f || binIdx != prevBinIdx;
  if (changed) {
    renderOled(binIdx, distanceCm, fillPct, status);
    prevDist = distanceCm;
    prevBinIdx = binIdx;
  }

  if (changed || (millis() - lastSendMs > 4000)) {
    lastSendMs = millis();
    postTelemetry(binIdx, distanceCm, fillPct);
  }

  delay(80);
}
