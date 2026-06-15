import { NextResponse } from "next/server";
import { insertRow } from "@/lib/butterbase";
import { createRagChunk } from "@/lib/care-rag";
import { addMemory } from "@/lib/evermind";

export async function POST(request: Request) {
  const body = await request.json();
  const patientId = body.patientId;
  const patientName = body.patientName || "Patient";
  const title = body.title || "Care document";
  const text = String(body.text || "").trim();

  if (!patientId || !text) {
    return NextResponse.json({ error: "Missing patientId or text" }, { status: 400 });
  }

  const document = await insertRow("documents", {
    patient_id: patientId,
    title,
    text,
    source: "care-document"
  });

  const savedDocument = Array.isArray(document) ? document[0] : document;
  const rag = await createRagChunk({
    patientId,
    sourceType: "care_document",
    sourceId: typeof savedDocument?.id === "string" ? savedDocument.id : undefined,
    title,
    text
  }).catch((error) => ({ error: error.message }));

  const memory = await addMemory(patientId, `${patientName} care document: ${text}`).catch((error) => ({
    error: error.message,
    localOnly: true
  }));

  await insertRow("agent_events", {
    user_id: "demo_user",
    action_type: "document_added",
    input: text,
    output: { document, rag, memory },
    created_at: new Date().toISOString()
  }).catch(() => undefined);

  return NextResponse.json({ document, rag, memory });
}
