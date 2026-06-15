import { existsSync, readFileSync, writeFileSync } from "node:fs";

loadDotEnvLocal();

const appUrl = process.env.CARESIGNAL_APP_URL || "http://localhost:3000";
const telegramToken = process.env.TELEGRAM_BOT_TOKEN;
const alertChatId = process.env.TELEGRAM_ALERT_CHAT_ID;
const intervalMs = Number(process.env.MONITOR_INTERVAL_MS || 30000);
const statePath = ".patient-monitor-state.json";

let state = loadState();

console.log(`CareSignal patient monitor running every ${intervalMs / 1000}s.`);

while (true) {
  try {
    await scanAllPatients();
  } catch (error) {
    console.error(`monitor scan failed: ${error.message}`);
  }

  await wait(intervalMs);
}

async function scanAllPatients() {
  const index = await fetchJson("/api/care-record");
  const patients = index.patients || [];

  for (const patient of patients) {
    const record = await fetchJson(`/api/care-record?patientId=${patient.id}`);
    const riskyEvents = (record.events || []).filter((event) => !state.seenEvents[event.id]);

    for (const event of riskyEvents) {
      state.seenEvents[event.id] = new Date().toISOString();
      const risk = scoreRisk(event.text, event.severity);
      if (!risk.alert) continue;

      const brief = await postJson("/api/emergency", {
        patient: record.patient,
        contacts: record.contact ? [record.contact] : [],
        events: record.events || [],
        documents: record.documents || [],
        emergencyText: `Monitor trigger: ${risk.reasons.join(", ")}. ${event.text}`
      });

      const message = formatAlert(record.patient, event, risk, brief.brief);
      console.log(message);
      await sendTelegram(message);
    }
  }

  saveState();
}

function scoreRisk(text, severity) {
  const vitals = extractVitals(text);
  const reasons = [];
  const lower = text.toLowerCase();

  if (severity === "urgent") reasons.push("urgent timeline event");
  if (vitals.spo2 && vitals.spo2 < 92) reasons.push(`SpO2 ${vitals.spo2}%`);
  if (vitals.heartRate && vitals.heartRate > 120) reasons.push(`heart rate ${vitals.heartRate}`);
  if (vitals.systolic && vitals.systolic > 180) reasons.push(`systolic BP ${vitals.systolic}`);
  if (vitals.glucose && (vitals.glucose < 70 || vitals.glucose > 300)) reasons.push(`glucose ${vitals.glucose}`);
  if (vitals.temperatureF && vitals.temperatureF >= 103) reasons.push(`temperature ${vitals.temperatureF}F`);
  if (/chest pain|not breathing|fainted|passed out|slurred speech|arm weakness|confused|stroke|seizure/.test(lower)) {
    reasons.push("high-risk symptom language");
  }

  return { alert: reasons.length > 0, reasons };
}

function formatAlert(patient, event, risk, brief) {
  return [
    `CareSignal monitor alert: ${patient.name}`,
    `Trigger: ${risk.reasons.join(", ")}`,
    `Latest note: ${event.text}`,
    "",
    brief?.immediateAction || "If this may be life-threatening, call emergency services now.",
    "",
    brief?.dispatcherScript || ""
  ].join("\n");
}

async function sendTelegram(text) {
  if (!telegramToken || !alertChatId) return;

  const response = await fetch(`https://api.telegram.org/bot${telegramToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: alertChatId,
      text
    })
  });

  const payload = await response.json();
  if (!payload.ok) throw new Error(payload.description || "Telegram alert failed");
}

async function fetchJson(path) {
  const response = await fetch(`${appUrl}${path}`);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || `CareSignal API failed: ${response.status}`);
  return payload;
}

async function postJson(path, body) {
  const response = await fetch(`${appUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || `CareSignal API failed: ${response.status}`);
  return payload;
}

function extractVitals(text) {
  return {
    heartRate: numberAfter(text, /\b(?:hr|heart rate|pulse)\s*[:=]?\s*(\d{2,3})/i),
    spo2: numberAfter(text, /\b(?:spo2|oxygen|o2)\s*[:=]?\s*(\d{2,3})/i),
    systolic: numberAfter(text, /\b(?:bp|blood pressure)\s*[:=]?\s*(\d{2,3})\/\d{2,3}/i),
    glucose: numberAfter(text, /\b(?:glucose|sugar|blood sugar)\s*[:=]?\s*(\d{2,3})/i),
    temperatureF: numberAfter(text, /\b(?:temp|temperature|fever)\s*[:=]?\s*(\d{2,3}(?:\.\d)?)/i)
  };
}

function numberAfter(text, regex) {
  const value = text.match(regex)?.[1];
  return value ? Number(value) : undefined;
}

function loadState() {
  if (!existsSync(statePath)) return { seenEvents: {} };

  try {
    return JSON.parse(readFileSync(statePath, "utf8"));
  } catch {
    return { seenEvents: {} };
  }
}

function saveState() {
  writeFileSync(statePath, JSON.stringify(state, null, 2));
}

function loadDotEnvLocal() {
  if (!existsSync(".env.local")) return;

  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const index = trimmed.indexOf("=");
    if (index === -1) continue;

    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim().replace(/^["']|["']$/g, "");
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
