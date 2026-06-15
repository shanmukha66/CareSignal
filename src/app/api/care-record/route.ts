import { NextResponse } from "next/server";
import { insertRow, selectRows } from "@/lib/butterbase";
import { createRagChunk } from "@/lib/care-rag";
import type { CareDocument, EmergencyContact, HealthEvent, Patient } from "@/lib/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const DEMO_USER_ID = "demo_user";

type PatientRow = {
  id: string;
  name: string;
  age?: number;
  conditions?: string;
  medications?: string;
  allergies?: string;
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

type ContactRow = {
  id: string;
  patient_id: string;
  name: string;
  relationship?: string;
  phone?: string;
  priority?: number;
};

type EventRow = {
  id: string;
  patient_id: string;
  text: string;
  severity?: HealthEvent["severity"];
  created_at: string;
};

type DocumentRow = {
  id: string;
  patient_id: string;
  title: string;
  text: string;
  source?: string;
};

type MovementRow = {
  id: string;
  patient_id: string;
  from_status?: string;
  to_status: string;
  acuity?: string;
  room_number?: string;
  attending_clinician?: string;
  reason?: string;
  outcome?: string;
  created_at: string;
};

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const requestedPatientId = url.searchParams.get("patientId");
    const [patients, movements] = await Promise.all([
      selectRows("patients", `user_id=eq.${DEMO_USER_ID}&order=created_at.desc&limit=100`) as Promise<PatientRow[]>,
      selectRows("patient_movements", "order=created_at.desc&limit=500").catch(() => []) as Promise<MovementRow[]>
    ]);
    const latestMovements = latestMovementByPatient(movements);
    const selected = requestedPatientId
      ? patients.find((candidate) => candidate.id === requestedPatientId)
      : patients[0];

    if (!selected) {
      return NextResponse.json({
        patients: patients.map((patient) => mapPatient(patient, latestMovements.get(patient.id))),
        patient: null,
        contact: null,
        events: [],
        documents: []
      });
    }

    const [contacts, events, documents] = await Promise.all([
      selectRows("emergency_contacts", `patient_id=eq.${selected.id}&order=priority.asc&limit=1`) as Promise<ContactRow[]>,
      selectRows("health_events", `patient_id=eq.${selected.id}&order=created_at.desc&limit=50`) as Promise<EventRow[]>,
      selectRows("documents", `patient_id=eq.${selected.id}&order=created_at.desc&limit=20`) as Promise<DocumentRow[]>
    ]);

    return NextResponse.json({
      patients: patients.map((patient) => mapPatient(patient, latestMovements.get(patient.id))),
      patient: mapPatient(selected, latestMovements.get(selected.id)),
      contact: contacts[0] ? mapContact(contacts[0]) : null,
      events: events.map(mapEvent),
      documents: documents.map(mapDocument)
    });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const patient = body.patient as Patient;
    const contact = body.contact as EmergencyContact;

    if (!patient?.name?.trim()) {
      return NextResponse.json({ error: "Missing patient name" }, { status: 400 });
    }

    const patientRows = await insertRow("patients", {
      user_id: DEMO_USER_ID,
      name: patient.name,
      age: patient.age || null,
      conditions_text: patient.conditions.join("\n"),
      medications_text: patient.medications.join("\n"),
      allergies_text: patient.allergies.join("\n"),
      preferred_hospital: patient.preferredHospital || null,
      notes: patient.notes || null,
      status: patient.status || "admitted",
      acuity: patient.acuity || "watch",
      room_number: patient.roomNumber || null,
      attending_clinician: patient.attendingClinician || null,
      outcome: patient.outcome || null,
      discharge_reason: patient.dischargeReason || null
    }) as PatientRow[] | PatientRow;

    const savedPatient = Array.isArray(patientRows) ? patientRows[0] : patientRows;
    const patientId = savedPatient.id;
    let savedContact: ContactRow | null = null;

    if (contact?.name?.trim()) {
      const contactRows = await insertRow("emergency_contacts", {
        patient_id: patientId,
        name: contact.name,
        relationship: contact.relationship || null,
        phone: contact.phone || null,
        priority: contact.priority || 1
      }) as ContactRow[] | ContactRow;

      savedContact = Array.isArray(contactRows) ? contactRows[0] : contactRows;
    }

    await insertRow("patient_movements", {
      patient_id: patientId,
      from_status: null,
      to_status: patient.status || "admitted",
      acuity: patient.acuity || "watch",
      room_number: patient.roomNumber || null,
      attending_clinician: patient.attendingClinician || null,
      reason: "initial admission",
      outcome: patient.outcome || null,
      created_at: new Date().toISOString()
    }).catch(() => undefined);

    await createRagChunk({
      patientId,
      sourceType: "profile",
      sourceId: patientId,
      title: `${patient.name} care profile`,
      text: [
        `Name: ${patient.name}`,
        `Age: ${patient.age || "unknown"}`,
        `Conditions: ${patient.conditions.join(", ") || "none recorded"}`,
        `Medications: ${patient.medications.join(", ") || "none recorded"}`,
        `Allergies: ${patient.allergies.join(", ") || "none recorded"}`,
        `Preferred hospital: ${patient.preferredHospital || "not recorded"}`,
        `Ward status: ${patient.status || "admitted"}`,
        `Acuity: ${patient.acuity || "watch"}`,
        `Room: ${patient.roomNumber || "unassigned"}`,
        `Attending clinician: ${patient.attendingClinician || "unassigned"}`,
        `Care notes: ${patient.notes || "none"}`
      ].join("\n")
    }).catch(() => undefined);

    await insertRow("agent_events", {
      user_id: DEMO_USER_ID,
      action_type: "care_profile_saved",
      input: patient.name,
      output: { patient_id: patientId },
      created_at: new Date().toISOString()
    }).catch(() => undefined);

    return NextResponse.json({
      patient: mapPatient(savedPatient),
      contact: savedContact ? mapContact(savedContact) : null
    });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

function latestMovementByPatient(rows: MovementRow[]) {
  const latest = new Map<string, MovementRow>();
  for (const row of rows) {
    if (!latest.has(row.patient_id)) latest.set(row.patient_id, row);
  }
  return latest;
}

function mapPatient(row: PatientRow, movement?: MovementRow): Patient {
  return {
    id: row.id,
    name: row.name,
    age: row.age || 0,
    conditions: parseList(row.conditions_text),
    medications: parseList(row.medications_text),
    allergies: parseList(row.allergies_text),
    preferredHospital: row.preferred_hospital || "",
    notes: row.notes || "",
    status: movement?.to_status || row.status || "admitted",
    acuity: movement?.acuity || row.acuity || "watch",
    roomNumber: movement?.room_number || row.room_number || "",
    attendingClinician: movement?.attending_clinician || row.attending_clinician || "",
    outcome: movement?.outcome || row.outcome || "",
    dischargeReason: movement?.reason || row.discharge_reason || ""
  };
}

function parseList(value?: string) {
  return String(value || "")
    .split(/\n|,/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function mapContact(row: ContactRow): EmergencyContact {
  return {
    id: row.id,
    patientId: row.patient_id,
    name: row.name,
    relationship: row.relationship || "",
    phone: row.phone || "",
    priority: row.priority || 1
  };
}

function mapEvent(row: EventRow): HealthEvent {
  return {
    id: row.id,
    patientId: row.patient_id,
    text: row.text,
    severity: row.severity || "watch",
    createdAt: row.created_at
  };
}

function mapDocument(row: DocumentRow): CareDocument {
  return {
    id: row.id,
    patientId: row.patient_id,
    title: row.title,
    text: row.text,
    source: row.source === "butterbase-rag" ? "butterbase-rag" : row.source === "care-document" ? "care-document" : "seeded-note"
  };
}
