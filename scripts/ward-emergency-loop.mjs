import { existsSync, readFileSync } from "node:fs";

loadDotEnvLocal();

const appUrl = process.env.CARESIGNAL_APP_URL || "http://localhost:3000";
const telegramToken = process.env.TELEGRAM_BOT_TOKEN;
const intervalMs = Number(process.env.WARD_EMERGENCY_INTERVAL_MS || 30000);
const patientQuery = process.env.WARD_EMERGENCY_PATIENT || "Elena";

console.log(`CareSignal ward emergency loop running every ${intervalMs / 1000}s for ${patientQuery}.`);

while (true) {
  try {
    await runPipeline();
  } catch (error) {
    console.error(`ward loop failed: ${error.message}`);
  }

  await wait(intervalMs);
}

async function runPipeline() {
  const alertChatId = process.env.TELEGRAM_ALERT_CHAT_ID || readAlertChatId();
  console.log("ward loop: loading patients");
  const index = await fetchJson("/api/care-record");
  const patient = findPatient(index.patients || [], patientQuery);
  if (!patient) throw new Error(`No patient matching ${patientQuery}`);

  console.log(`ward loop: loading ${patient.name}`);
  const record = await fetchJson(`/api/care-record?patientId=${patient.id}`);
  const eventText = buildEmergencySignal(record.patient);

  console.log("ward loop: writing urgent memory event");
  await postJson("/api/memory", {
    patientId: record.patient.id,
    text: `${record.patient.name}: ${eventText}`,
    severity: "urgent"
  });

  console.log("ward loop: refreshing patient context");
  const refreshed = await fetchJson(`/api/care-record?patientId=${patient.id}`);
  console.log("ward loop: generating emergency handoff");
  const emergency = await postJson("/api/emergency", {
    patient: refreshed.patient,
    contacts: refreshed.contact ? [refreshed.contact] : [],
    events: refreshed.events || [],
    documents: refreshed.documents || [],
    emergencyText: eventText,
    fastMode: true
  });

  const message = formatTelegramAlert(refreshed.patient, eventText, emergency.brief);
  console.log(message);

  if (alertChatId && telegramToken) {
    await sendTelegram(alertChatId, message);
  } else {
    console.log("Telegram alert not sent yet: TELEGRAM_ALERT_CHAT_ID is missing. Send any message to the bot first.");
  }
}

function buildEmergencySignal(patient) {
  const now = new Date().toISOString();
  return [
    `Ward monitor signal at ${now}.`,
    "SpO2 89, heart rate 128.",
    `${patient.name} is confused and sweaty after insulin.`,
    "CareSignal monitor is escalating this as an emergency handoff."
  ].join(" ");
}

function formatTelegramAlert(patient, eventText, brief) {
  return [
    `CareSignal emergency notification: ${patient.name}`,
    eventText,
    "",
    brief?.immediateAction || "If this may be life-threatening, call emergency services now.",
    "",
    brief?.dispatcherScript || "",
    "",
    `Sources: ${(brief?.sourcesUsed || []).slice(0, 3).join("; ")}`
  ].join("\n");
}

async function sendTelegram(chatId, text) {
  const response = await fetch(`https://api.telegram.org/bot${telegramToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text })
  });
  const payload = await response.json();
  if (!payload.ok) throw new Error(payload.description || "Telegram send failed");
}

async function fetchJson(path) {
  const response = await fetchWithTimeout(`${appUrl}${path}`);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || `CareSignal API failed: ${response.status}`);
  return payload;
}

async function postJson(path, body) {
  const response = await fetchWithTimeout(`${appUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || `CareSignal API failed: ${response.status}`);
  return payload;
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Number(process.env.WARD_REQUEST_TIMEOUT_MS || 25000));

  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function findPatient(patients, query) {
  const needle = query.toLowerCase();
  return patients.find((patient) => patient.name.toLowerCase().includes(needle));
}

function readAlertChatId() {
  if (!existsSync(".env.local")) return "";
  const match = readFileSync(".env.local", "utf8").match(/^TELEGRAM_ALERT_CHAT_ID=(.+)$/m);
  return match?.[1]?.trim() || "";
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
