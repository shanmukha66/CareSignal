import { NextResponse } from "next/server";
import { insertRow, selectRows } from "@/lib/butterbase";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type PatientRow = {
  id: string;
  name: string;
  age?: number;
  conditions_text?: string;
  medications_text?: string;
  allergies_text?: string;
  preferred_hospital?: string;
  notes?: string;
  status?: string;
  acuity?: string;
  room_number?: string;
  attending_clinician?: string;
  outcome?: string;
  discharge_reason?: string;
};

type EventRow = {
  id: string;
  patient_id: string;
  text: string;
  severity?: string;
  created_at: string;
};

type MovementRow = {
  id: string;
  patient_id: string;
  from_status?: string;
  to_status: string;
  room_number?: string;
  reason?: string;
  outcome?: string;
  created_at: string;
};

type DocumentRow = {
  id: string;
  patient_id: string;
  title: string;
  text: string;
};

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const patientId = url.searchParams.get("patientId");
    const [patients, events, movements, documents] = await Promise.all([
      selectRows("patients", "user_id=eq.demo_user&order=created_at.desc&limit=200") as Promise<PatientRow[]>,
      selectRows("health_events", "order=created_at.desc&limit=1000").catch(() => []) as Promise<EventRow[]>,
      selectRows("patient_movements", "order=created_at.desc&limit=1000").catch(() => []) as Promise<MovementRow[]>,
      selectRows("documents", "order=created_at.desc&limit=1000").catch(() => []) as Promise<DocumentRow[]>
    ]);

    const eventsByPatient = groupBy(events, "patient_id");
    const docsByPatient = groupBy(documents, "patient_id");
    const latestMovement = latestMovementByPatient(movements);
    const activeStatuses = new Set(["admitted", "observation", "transferred"]);
    const predictions = patients
      .map((patient) => ({ patient, movement: latestMovement.get(patient.id) }))
      .filter(({ patient, movement }) => {
        if (patientId && patient.id !== patientId) return false;
        const status = movement?.to_status || patient.status || "admitted";
        return patientId || activeStatuses.has(status);
      })
      .map(({ patient, movement }) => predictPatient(patient, movement, eventsByPatient.get(patient.id) || [], docsByPatient.get(patient.id) || []))
      .sort((a, b) => b.score - a.score);

    await insertRow("agent_events", {
      user_id: "demo_user",
      action_type: "risk_prediction_run",
      input: patientId || "all_active_patients",
      output: { top: predictions.slice(0, 10) },
      created_at: new Date().toISOString()
    }).catch(() => undefined);

    return NextResponse.json({
      generatedAt: new Date().toISOString(),
      model: "CareSignal early-warning scoring",
      note: "Prediction support only. Not a diagnosis or treatment recommendation.",
      predictions
    });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

function predictPatient(patient: PatientRow, movement: MovementRow | undefined, events: EventRow[], docs: DocumentRow[]) {
  const latestEvents = events.slice(0, 8);
  const status = movement?.to_status || patient.status || "admitted";
  const acuity = patient.acuity || "watch";
  const text = [
    patient.conditions_text,
    patient.medications_text,
    patient.allergies_text,
    patient.notes,
    status,
    acuity,
    movement?.reason,
    movement?.outcome,
    ...latestEvents.map((event) => `${event.severity || "watch"} ${event.text}`),
    ...docs.slice(0, 3).map((doc) => `${doc.title} ${doc.text}`)
  ].join(" ").toLowerCase();

  const triggers: string[] = [];
  const likelyIssues = new Set<string>();
  const actions = new Set<string>();
  let score = 0;

  const add = (points: number, trigger: string, issue: string, action: string) => {
    score += points;
    triggers.push(trigger);
    likelyIssues.add(issue);
    actions.add(action);
  };

  if (/heavy urgency|critical/.test(acuity.toLowerCase())) add(5, "High acuity flag", "near-term deterioration risk", "Prioritize bedside check and confirm escalation plan.");
  if (/observation|transferred/.test(status)) add(2, `Live status is ${status}`, "status instability", "Review latest movement reason and reassess placement.");
  if (latestEvents.some((event) => event.severity === "urgent")) add(4, "Urgent recent timeline note", "active worsening symptoms", "Review newest note and repeat vitals.");

  const vitals = extractVitals(text);
  if (vitals.spo2 && vitals.spo2 < 92) add(6, `SpO2 ${vitals.spo2}%`, "respiratory decline", "Repeat oxygen saturation and notify clinician if persistent.");
  if (vitals.heartRate && vitals.heartRate > 120) add(4, `heart rate ${vitals.heartRate}`, "tachycardia / physiologic stress", "Repeat pulse and check pain, fever, dehydration, or distress.");
  if (vitals.systolic && vitals.systolic < 90) add(6, `systolic BP ${vitals.systolic}`, "shock / low perfusion concern", "Repeat blood pressure and escalate immediately if confirmed.");
  if (vitals.systolic && vitals.systolic > 180) add(4, `systolic BP ${vitals.systolic}`, "severe hypertension concern", "Repeat blood pressure and screen for headache, chest pain, neuro changes.");
  if (vitals.temperatureF && vitals.temperatureF >= 103) add(4, `temperature ${vitals.temperatureF}F`, "high fever / infection risk", "Recheck temperature and review infection symptoms.");
  if (vitals.glucose && (vitals.glucose < 70 || vitals.glucose > 300)) add(5, `glucose ${vitals.glucose}`, "glucose crisis risk", "Repeat glucose and assess mentation, sweating, vomiting, or weakness.");

  if (/stroke|facial droop|slurred speech|arm weakness|prior stroke|warfarin|apixaban/.test(text)) add(5, "Neuro or anticoagulation signal", "stroke/bleeding risk", "Perform neuro screen and escalate new weakness, speech change, or severe headache.");
  if (/heart failure|chest pain|atrial fibrillation|swollen legs|orthopnea/.test(text)) add(4, "Cardiac risk signal", "cardiac or fluid overload risk", "Check breathing, edema, chest pain, and recent weight/fluid trend.");
  if (/copd|asthma|pneumonia|wheezing|shortness of breath|increased work of breathing/.test(text)) add(4, "Respiratory condition/symptom signal", "respiratory decline", "Repeat respiratory assessment and oxygen trend.");
  if (/sepsis|fever|confusion|low blood pressure|fast heart rate|uti/.test(text)) add(5, "Infection/sepsis signal", "infection deterioration risk", "Recheck vitals, mental status, and infection escalation criteria.");
  if (/fall|concussion|dizzy|dizziness|weak|dehydration/.test(text)) add(3, "Fall or weakness signal", "fall/functional decline risk", "Use fall precautions and reassess gait before ambulation.");
  if (/pain|crying|unable to walk|calf tightness|severe limb pain/.test(text)) add(3, "Pain or mobility signal", "pain escalation / mobility risk", "Assess pain trend, mobility safety, and new swelling or neurovascular changes.");

  return {
    patientId: patient.id,
    patientName: patient.name,
    room: movement?.room_number || patient.room_number || "no active room",
    status,
    acuity,
    riskBand: score >= 16 ? "critical watch" : score >= 10 ? "high watch" : score >= 5 ? "moderate watch" : "routine watch",
    score,
    likelyIssues: [...likelyIssues].slice(0, 5),
    triggers: triggers.slice(0, 7),
    recommendedNurseActions: [...actions].slice(0, 5),
    confidence: triggers.length >= 5 ? "high" : triggers.length >= 3 ? "medium" : "low",
    generatedAt: new Date().toISOString()
  };
}

function extractVitals(text: string) {
  return {
    heartRate: numberAfter(text, /\b(?:hr|heart rate|pulse)\s*[:=]?\s*(\d{2,3})/i),
    spo2: numberAfter(text, /\b(?:spo2|oxygen|o2)\s*[:=]?\s*(\d{2,3})/i),
    systolic: numberAfter(text, /\b(?:bp|blood pressure)\s*[:=]?\s*(\d{2,3})\/\d{2,3}/i),
    temperatureF: numberAfter(text, /\b(?:temp|temperature|fever)\s*[:=]?\s*(\d{2,3}(?:\.\d)?)/i),
    glucose: numberAfter(text, /\b(?:glucose|sugar|blood sugar)\s*[:=]?\s*(\d{2,3})/i)
  };
}

function numberAfter(text: string, regex: RegExp) {
  const value = text.match(regex)?.[1];
  return value ? Number(value) : undefined;
}

function groupBy<T extends Record<string, unknown>>(rows: T[], key: keyof T) {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    const value = String(row[key] || "");
    if (!grouped.has(value)) grouped.set(value, []);
    grouped.get(value)?.push(row);
  }
  return grouped;
}

function latestMovementByPatient(rows: MovementRow[]) {
  const latest = new Map<string, MovementRow>();
  for (const row of rows) {
    if (!latest.has(row.patient_id)) latest.set(row.patient_id, row);
  }
  return latest;
}
