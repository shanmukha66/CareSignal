import { existsSync, readFileSync } from "node:fs";

loadDotEnvLocal();

const appUrl = process.env.CARESIGNAL_APP_URL || "http://localhost:3000";
const intervalMs = Number(process.env.ADMISSION_INTERVAL_MS || 180000);
const maxPatients = Number(process.env.ADMISSION_MAX_PATIENTS || 100);

const firstNames = ["Maya", "Omar", "Nina", "Luis", "Grace", "Dev", "Samira", "Theo", "Iris", "Andre", "Leah", "Jonah", "Priya", "Mateo", "Hana", "Victor", "Amara", "Noah", "Sofia", "Kenji"];
const lastNames = ["Singh", "Rivera", "Morgan", "Okafor", "Patel", "Chen", "Garcia", "Khan", "Bennett", "Ito", "Wilson", "Rao", "Lopez", "Ahmed", "Brooks", "Nguyen"];
const profiles = [
  {
    level: "stable",
    conditions: ["hypertension"],
    medications: ["amlodipine"],
    allergies: ["none recorded"],
    issue: "admitted for observation after dizziness; vitals currently stable",
    doc: "Stable admission. Continue observation, hydration reminders, and routine blood pressure checks."
  },
  {
    level: "moderate",
    conditions: ["COPD", "hypertension"],
    medications: ["albuterol inhaler", "lisinopril"],
    allergies: ["sulfa drugs"],
    issue: "shortness of breath with exertion; oxygen stable at rest",
    doc: "COPD history with exertional dyspnea. Watch for worsening breathing, low oxygen, or increased inhaler use."
  },
  {
    level: "moderate",
    conditions: ["type 2 diabetes", "kidney disease"],
    medications: ["metformin", "insulin sliding scale"],
    allergies: ["penicillin"],
    issue: "glucose variability after missed meal; currently alert",
    doc: "Diabetes care note. Monitor meals, glucose, confusion, sweating, and kidney-safe medication considerations."
  },
  {
    level: "urgent",
    conditions: ["atrial fibrillation", "prior stroke"],
    medications: ["warfarin", "metoprolol"],
    allergies: ["latex"],
    issue: "reported transient arm weakness before arrival; neuro checks ordered",
    doc: "High-risk stroke history. Escalate slurred speech, facial droop, arm weakness, severe headache, or confusion."
  },
  {
    level: "critical",
    conditions: ["heart failure", "diabetes", "asthma"],
    medications: ["furosemide", "insulin glargine", "albuterol inhaler"],
    allergies: ["aspirin"],
    issue: "borderline oxygen and fatigue; requires close monitoring",
    doc: "High urgency profile. Watch oxygen saturation, breathing work, confusion, chest pain, edema, and glucose extremes."
  }
];
const clinicians = ["Dr. Amina Shah", "Dr. Victor Lee", "Dr. Sofia Nguyen", "Dr. Omar Patel", "Dr. Grace Chen"];
const roomTypes = ["WARD", "WARD", "WARD", "ER", "ICU"];

console.log(`Admission generator running every ${intervalMs / 1000}s until ${maxPatients} patients exist.`);

while (true) {
  try {
    const index = await fetchJson("/api/care-record");
    const count = index.patients?.length || 0;
    if (count >= maxPatients) {
      console.log(`Admission generator complete: ${count}/${maxPatients} patients.`);
      break;
    }

    const created = await admitPatient(count + 1);
    console.log(`Admitted ${created.name} (${created.level}) ${count + 1}/${maxPatients}`);
  } catch (error) {
    console.error(`admission failed: ${error.message}`);
  }

  await wait(intervalMs);
}

async function admitPatient(sequence) {
  const profile = profiles[sequence % profiles.length];
  const first = firstNames[sequence % firstNames.length];
  const last = lastNames[(sequence * 3) % lastNames.length];
  const name = `${first} ${last}`;
  const age = 42 + ((sequence * 7) % 45);
  const hospital = sequence % 2 === 0 ? "UCSF Emergency Department" : "Stanford Emergency Department";

  const patient = {
    id: "admission_new",
    name,
    age,
    conditions: profile.conditions,
    medications: profile.medications,
    allergies: profile.allergies,
    preferredHospital: hospital,
    status: "admitted",
    acuity: profile.level,
    roomNumber: `${roomTypes[sequence % roomTypes.length]}-${100 + sequence}`,
    attendingClinician: clinicians[sequence % clinicians.length],
    notes: `Ward admission ${sequence}. Risk level: ${profile.level}. Baseline issue: ${profile.issue}.`
  };

  const contact = {
    id: "admission_contact",
    patientId: "admission_new",
    name: `${first} Caregiver`,
    relationship: sequence % 3 === 0 ? "Sibling" : "Family contact",
    phone: `(415) 555-${String(1000 + sequence).slice(-4)}`,
    priority: 1
  };

  const saved = await postJson("/api/care-record", { patient, contact });

  await postJson("/api/memory", {
    patientId: saved.patient.id,
    text: `${name}: ${profile.issue}. Admission risk level ${profile.level}.`,
    severity: profile.level === "critical" || profile.level === "urgent" ? "urgent" : profile.level === "moderate" ? "watch" : "routine"
  });

  await postJson("/api/document", {
    patientId: saved.patient.id,
    patientName: name,
    title: `${profile.level} ward care plan`,
    text: profile.doc
  });

  return { name, level: profile.level };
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
