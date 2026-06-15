import { existsSync, readFileSync } from "node:fs";

loadDotEnvLocal();

const appUrl = process.env.CARESIGNAL_APP_URL || "http://localhost:3000";
const telegramToken = process.env.TELEGRAM_BOT_TOKEN;
const monitorIntervalMs = Number(process.env.WARD_MONITOR_INTERVAL_MS || 5000);
const emergencyIntervalMs = Number(process.env.WARD_EMERGENCY_EVERY_MS || 300000);
const pushAlerts = process.env.WARD_PUSH_ALERTS === "true";

let lastEmergencyAt = 0;
let rotation = 0;

console.log(`Ward orchestrator scanning every ${monitorIntervalMs / 1000}s; emergency every ${emergencyIntervalMs / 1000}s.`);

while (true) {
  try {
    const snapshot = await loadWardSnapshot();
    console.log(formatWardSummary(snapshot));

    if (Date.now() - lastEmergencyAt >= emergencyIntervalMs) {
      await createEmergency(snapshot);
      lastEmergencyAt = Date.now();
    }
  } catch (error) {
    console.error(`ward orchestrator failed: ${error.message}`);
  }

  await wait(monitorIntervalMs);
}

async function loadWardSnapshot() {
  const index = await fetchJson("/api/care-record");
  const records = [];

  for (const patient of index.patients || []) {
    const record = await fetchJson(`/api/care-record?patientId=${patient.id}`);
    records.push({
      ...record,
      risk: scorePatient(record)
    });
  }

  records.sort((a, b) => b.risk.score - a.risk.score);
  return records;
}

async function createEmergency(records) {
  const candidates = records.filter((record) => record.risk.score >= 2);
  const targetPool = candidates.length ? candidates : records;
  if (!targetPool.length) return;

  const target = targetPool[rotation % targetPool.length];
  rotation += 1;

  const eventText = emergencySignalFor(target);
  await postJson("/api/memory", {
    patientId: target.patient.id,
    text: `${target.patient.name}: ${eventText}`,
    severity: "urgent"
  });

  const refreshed = await fetchJson(`/api/care-record?patientId=${target.patient.id}`);
  const emergency = await postJson("/api/emergency", {
    patient: refreshed.patient,
    contacts: refreshed.contact ? [refreshed.contact] : [],
    events: refreshed.events || [],
    documents: refreshed.documents || [],
    emergencyText: eventText,
    fastMode: true
  });

  const alert = [
    `CareSignal ward emergency: ${target.patient.name}`,
    `Risk score: ${target.risk.score} (${target.risk.level})`,
    eventText,
    "",
    emergency.brief?.immediateAction || "If this may be life-threatening, call emergency services now.",
    "",
    emergency.brief?.dispatcherScript || ""
  ].join("\n");

  console.log(alert);
  await sendTelegram(alert);
}

function scorePatient(record) {
  const text = [
    record.patient?.conditions?.join(" "),
    record.patient?.medications?.join(" "),
    record.patient?.notes,
    ...(record.events || []).slice(0, 5).map((event) => event.text)
  ].join(" ").toLowerCase();

  let score = 0;
  const reasons = [];
  const add = (amount, reason) => {
    score += amount;
    reasons.push(reason);
  };

  if (/stroke|arm weakness|slurred speech|facial droop/.test(text)) add(4, "neuro/stroke risk");
  if (/heart failure|chest pain|atrial fibrillation|warfarin/.test(text)) add(3, "cardiac/anticoagulation risk");
  if (/spo2 8|oxygen 8|not breathing|shortness of breath|copd|asthma/.test(text)) add(3, "respiratory risk");
  if (/diabetes|insulin|glucose|sweaty|confused/.test(text)) add(2, "diabetes/metabolic risk");
  if (/kidney disease/.test(text)) add(1, "kidney disease");
  if ((record.events || []).some((event) => event.severity === "urgent")) add(2, "urgent recent event");

  const level = score >= 7 ? "heavy urgency" : score >= 4 ? "moderate" : score >= 2 ? "low watch" : "normal";
  return { score, level, reasons };
}

function emergencySignalFor(record) {
  const conditions = record.patient.conditions.join(", ") || "unknown conditions";
  if (/diabetes|insulin/i.test(conditions + " " + record.patient.medications.join(" "))) {
    return "Ward monitor: glucose concern with confusion and sweating. SpO2 89, heart rate 128. Escalating for rapid caregiver handoff.";
  }
  if (/stroke|atrial fibrillation|warfarin/i.test(conditions + " " + record.patient.medications.join(" "))) {
    return "Ward monitor: sudden slurred speech and arm weakness reported. Escalating for rapid caregiver handoff.";
  }
  if (/copd|asthma|heart failure/i.test(conditions)) {
    return "Ward monitor: breathing worsened with SpO2 89 and increased work of breathing. Escalating for rapid caregiver handoff.";
  }
  return "Ward monitor: acute confusion, abnormal vitals, and caregiver concern. Escalating for rapid caregiver handoff.";
}

function formatWardSummary(records) {
  const counts = records.reduce((acc, record) => {
    acc[record.risk.level] = (acc[record.risk.level] || 0) + 1;
    return acc;
  }, {});
  const top = records.slice(0, 3).map((record) => `${record.patient.name}:${record.risk.level}`).join(", ");
  return `Ward scan: ${records.length} patients | normal ${counts.normal || 0}, low ${counts["low watch"] || 0}, moderate ${counts.moderate || 0}, heavy ${counts["heavy urgency"] || 0} | top ${top}`;
}

async function sendTelegram(text) {
  if (!pushAlerts) {
    console.log("Telegram push disabled; use /live or /emergencies to review updates.");
    return;
  }

  const chatId = process.env.TELEGRAM_ALERT_CHAT_ID || readAlertChatId();
  if (!telegramToken || !chatId) {
    console.log("Telegram ward alert not sent: TELEGRAM_ALERT_CHAT_ID is missing.");
    return;
  }

  const response = await fetch(`https://api.telegram.org/bot${telegramToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text })
  });
  const payload = await response.json();
  if (!payload.ok) throw new Error(payload.description || "Telegram send failed");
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

function readAlertChatId() {
  if (!existsSync(".env.local")) return "";
  return readFileSync(".env.local", "utf8").match(/^TELEGRAM_ALERT_CHAT_ID=(.+)$/m)?.[1]?.trim() || "";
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
