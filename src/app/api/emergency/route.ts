import { NextResponse } from "next/server";
import { insertRow } from "@/lib/butterbase";
import { searchCareRag } from "@/lib/care-rag";
import { searchMemory } from "@/lib/evermind";
import { generateEmergencyBrief } from "@/lib/ai";
import { buildDeterministicBrief } from "@/lib/handoff";
import type { CareDocument, EmergencyContact, HealthEvent, Patient } from "@/lib/types";

export async function POST(request: Request) {
  const body = await request.json();
  const patient = body.patient as Patient;
  const contacts = (body.contacts || []) as EmergencyContact[];
  const events = (body.events || []) as HealthEvent[];
  const documents = (body.documents || []) as CareDocument[];
  const emergencyText = String(body.emergencyText || "").trim();
  const fastMode = Boolean(body.fastMode);

  if (!patient || !emergencyText) {
    return NextResponse.json({ error: "Missing patient or emergency text" }, { status: 400 });
  }

  const searchQuery = [
    emergencyText,
    patient.name,
    "medications allergies conditions recent symptoms caregiver preferences"
  ].join(" ");

  const [memories, ragChunks] = await Promise.all([
    searchMemory(patient.id, searchQuery),
    searchCareRag(patient.id, searchQuery, 6).catch(() => [])
  ]);

  const briefInput = {
    patient,
    contacts,
    events,
    documents,
    memories,
    emergencyText,
    ragChunks
  };
  const brief = fastMode ? buildDeterministicBrief(briefInput) : await generateEmergencyBrief(briefInput);

  await insertRow("incidents", {
    patient_id: patient.id,
    status: "ready",
    emergency_input: emergencyText,
    created_at: brief.generatedAt
  }).catch(() => undefined);

  await insertRow("incident_outputs", {
    patient_id: patient.id,
    emergency_input: emergencyText,
    remembered_context: { everos: memories, butterbase_rag: ragChunks },
    generated_handoff: brief,
    created_at: brief.generatedAt
  }).catch(() => undefined);

  await insertRow("agent_events", {
    user_id: "demo_user",
    action_type: "emergency_brief_generate",
    input: emergencyText,
    output: brief,
    created_at: brief.generatedAt
  }).catch(() => undefined);

  return NextResponse.json({ brief, memories, ragChunks });
}
