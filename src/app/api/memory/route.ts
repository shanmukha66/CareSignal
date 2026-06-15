import { NextResponse } from "next/server";
import { insertRow } from "@/lib/butterbase";
import { createRagChunk } from "@/lib/care-rag";
import { addMemory } from "@/lib/evermind";

export async function POST(request: Request) {
  const body = await request.json();
  const patientId = body.patientId || "demo_patient";
  const text = body.text || "";
  const severity = body.severity || "routine";

  if (!text.trim()) {
    return NextResponse.json({ error: "Missing text" }, { status: 400 });
  }

  const butterbase = await insertRow("health_events", {
    patient_id: patientId,
    text,
    severity,
    created_at: new Date().toISOString()
  }).catch((error) => ({ error: error.message }));

  const savedEvent = Array.isArray(butterbase) ? butterbase[0] : butterbase;
  const rag = await createRagChunk({
    patientId,
    sourceType: "health_event",
    sourceId: typeof savedEvent?.id === "string" ? savedEvent.id : undefined,
    title: `${severity} timeline note`,
    text
  }).catch((error) => ({ error: error.message }));

  const everos = await addMemory(patientId, text).catch((error) => ({
    error: error.message,
    localOnly: true
  }));

  await insertRow("agent_events", {
    user_id: "demo_user",
    action_type: "memory_add",
    input: text,
    output: { butterbase, rag, everos },
    created_at: new Date().toISOString()
  }).catch(() => undefined);

  return NextResponse.json({ ok: true, butterbase, rag, everos });
}
