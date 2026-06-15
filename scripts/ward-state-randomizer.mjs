import { existsSync, readFileSync } from "node:fs";

loadDotEnvLocal();

const appId = process.env.BUTTERBASE_APP_ID;
const baseUrl = (process.env.BUTTERBASE_API_BASE || "https://api.butterbase.ai").replace(/\/$/, "");
const serviceKey = process.env.BUTTERBASE_SERVICE_KEY;
const intervalMs = Number(process.env.WARD_STATE_INTERVAL_MS || 30000);
const requestTimeoutMs = Number(process.env.WARD_STATE_REQUEST_TIMEOUT_MS || 8000);

if (!appId || !serviceKey) {
  console.error("Butterbase env is required for ward state randomizer.");
  process.exit(1);
}

const outcomes = [
  { status: "admitted", outcome: "", reason: "continues inpatient monitoring", weight: 45 },
  { status: "observation", outcome: "", reason: "stable but needs more vitals trend", weight: 20 },
  { status: "discharged", outcome: "recovered", reason: "symptoms improved and care team cleared discharge", weight: 18 },
  { status: "transferred", outcome: "higher_level_of_care", reason: "requires specialist or ICU monitoring", weight: 8 },
  { status: "left_hospital", outcome: "left_against_medical_advice", reason: "patient/family elected to leave before full evaluation", weight: 6 },
  { status: "deceased", outcome: "deceased", reason: "critical deterioration despite escalation", weight: 3 }
];
const acuities = ["normal", "low watch", "moderate", "heavy urgency"];
const rooms = ["WARD-101", "WARD-102", "WARD-103", "WARD-104", "ER-201", "ER-202", "ICU-301", "ICU-302"];
const clinicians = ["Dr. Amina Shah", "Dr. Victor Lee", "Dr. Sofia Nguyen", "Dr. Omar Patel", "Dr. Grace Chen"];

console.log(`Ward state randomizer running every ${intervalMs / 1000}s.`);

while (true) {
  try {
    await tick();
  } catch (error) {
    console.error(`ward state update failed: ${error.message}`);
  }

  await wait(intervalMs);
}

async function tick() {
  const [patients, movements] = await Promise.all([
    butterbase("patients", "user_id=eq.demo_user&order=created_at.desc&limit=100"),
    butterbase("patient_movements", "order=created_at.desc&limit=500").catch(() => [])
  ]);
  const latest = latestMovementByPatient(movements);
  const active = patients
    .map((patient) => ({ ...patient, live_status: latest.get(patient.id)?.to_status || patient.status || "admitted" }))
    .filter((patient) => !["discharged", "deceased", "left_hospital"].includes(patient.live_status));
  if (!patients.length) {
    console.log("Ward empty: no patients in Butterbase.");
    return;
  }
  if (!active.length) {
    console.log(`Ward has ${patients.length} historical patients and no active admissions.`);
    return;
  }

  const selected = active[Math.floor(Math.random() * active.length)];
  const outcome = weightedPick(outcomes);
  const acuity = outcome.status === "deceased" || outcome.status === "transferred"
    ? "heavy urgency"
    : acuities[Math.floor(Math.random() * acuities.length)];
  const room = outcome.status === "discharged" || outcome.status === "left_hospital" || outcome.status === "deceased"
    ? ""
    : rooms[Math.floor(Math.random() * rooms.length)];
  const clinician = clinicians[Math.floor(Math.random() * clinicians.length)];

  await butterbasePost("patient_movements", {
    patient_id: selected.id,
    from_status: selected.live_status || selected.status || "admitted",
    to_status: outcome.status,
    acuity,
    room_number: room || null,
    attending_clinician: clinician,
    reason: outcome.reason,
    outcome: outcome.outcome || `${acuity} under ${clinician}`,
    created_at: new Date().toISOString()
  });

  console.log(`${selected.name}: ${selected.live_status || selected.status || "admitted"} -> ${outcome.status}; ${outcome.reason}`);
}

function latestMovementByPatient(rows) {
  const latest = new Map();
  for (const row of rows) {
    if (!latest.has(row.patient_id)) latest.set(row.patient_id, row);
  }
  return latest;
}

async function butterbase(table, query = "") {
  const path = `${baseUrl}/v1/${appId}/${table}${query ? `?${query}` : ""}`;
  const response = await fetchWithTimeout(path, { headers: authHeaders() });
  const payload = await response.json();
  if (!response.ok) throw new Error(`${table} failed: ${JSON.stringify(payload)}`);
  return payload;
}

async function butterbasePost(table, body) {
  const response = await fetchWithTimeout(`${baseUrl}/v1/${appId}/${table}`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body)
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(`${table} insert failed: ${JSON.stringify(payload)}`);
  return payload;
}

async function fetchWithTimeout(url, init = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), requestTimeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function authHeaders() {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${serviceKey}`
  };
}

function weightedPick(items) {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let cursor = Math.random() * total;
  for (const item of items) {
    cursor -= item.weight;
    if (cursor <= 0) return item;
  }
  return items[0];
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
