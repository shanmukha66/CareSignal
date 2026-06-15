import { Spectrum } from "spectrum-ts";
import { whatsappBusiness } from "spectrum-ts/providers";

const appUrl = process.env.CARESIGNAL_APP_URL || "http://localhost:3000";
const projectId = process.env.PHOTON_PROJECT_ID;
const projectSecret = process.env.PHOTON_PROJECT_SECRET;
const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
const appSecret = process.env.WHATSAPP_APP_SECRET;

async function main() {
  assertWhatsAppConfig();

  const provider = whatsappBusiness.config({
    accessToken: accessToken!,
    phoneNumberId: phoneNumberId!,
    appSecret
  });
  const app = projectId && projectSecret
    ? await Spectrum({ projectId, projectSecret, providers: [provider] })
    : await Spectrum({ providers: [provider] });

  console.log("CareSignal Spectrum WhatsApp agent is listening.");

  for await (const [space, message] of app.messages) {
    await space.responding(async () => {
      const text = extractText(message);
      const reply = await routeCareSignalCommand(text);
      await message.reply(reply);
    });
  }
}

async function routeCareSignalCommand(text: string) {
  const normalized = text.trim();

  if (!normalized || /^help$/i.test(normalized)) {
    return [
      "CareSignal WhatsApp commands:",
      "patients",
      "rag <patient name>: <question>",
      "note <patient name>: <observation>",
      "handoff <patient name>: <current emergency>"
    ].join("\n");
  }

  if (/^patients$/i.test(normalized)) {
    const record = await getCareRecord();
    const patients = record.patients || [];
    return patients.length
      ? patients.map((patient: { name: string; age?: number; conditions?: string[] }) =>
          `${patient.name} (${patient.age || "age unknown"}) - ${(patient.conditions || []).slice(0, 3).join(", ") || "no conditions recorded"}`
        ).join("\n")
      : "No patients are saved in Butterbase yet.";
  }

  const commandMatch = normalized.match(/^(handoff|note|rag)\s+([^:]+):\s+([\s\S]+)$/i);
  if (!commandMatch) {
    return "I did not understand that. Send help for commands.";
  }

  const [, command, patientName, body] = commandMatch;
  const record = await getCareRecord();
  const patient = findPatient(record.patients || [], patientName);

  if (!patient) {
    return `I could not find "${patientName}" in Butterbase. Send patients to see saved profiles.`;
  }

  const fullRecord = await getCareRecord(patient.id);

  if (command.toLowerCase() === "note") {
    await postJson("/api/memory", {
      patientId: patient.id,
      text: `${patient.name}: ${body}`,
      severity: "watch"
    });
    return `Saved note for ${patient.name} into Butterbase and the RAG chunk table.`;
  }

  if (command.toLowerCase() === "rag") {
    const rag = await fetchJson(`/api/rag?patientId=${patient.id}&q=${encodeURIComponent(body)}`);
    const chunks = rag.chunks || [];
    return chunks.length
      ? chunks.slice(0, 3).map((chunk: { title: string; text: string; score?: number }) =>
          `${chunk.title} (score ${chunk.score || 0})\n${chunk.text}`
        ).join("\n\n")
      : `No RAG chunks matched for ${patient.name}.`;
  }

  const briefPayload = await postJson("/api/emergency", {
    patient: fullRecord.patient,
    contacts: fullRecord.contact ? [fullRecord.contact] : [],
    events: fullRecord.events || [],
    documents: fullRecord.documents || [],
    emergencyText: body
  });

  const brief = briefPayload.brief;
  return [
    `Emergency handoff for ${patient.name}`,
    brief.immediateAction,
    "",
    brief.dispatcherScript,
    "",
    "Missing info:",
    ...(brief.missingInfo || []).slice(0, 4).map((item: string) => `- ${item}`)
  ].join("\n");
}

async function getCareRecord(patientId?: string) {
  return fetchJson(`/api/care-record${patientId ? `?patientId=${patientId}` : ""}`);
}

async function fetchJson(path: string) {
  const response = await fetch(`${appUrl}${path}`);
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || `CareSignal API failed: ${response.status}`);
  }

  return payload;
}

async function postJson(path: string, body: unknown) {
  const response = await fetch(`${appUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || `CareSignal API failed: ${response.status}`);
  }

  return payload;
}

function findPatient(patients: Array<{ id: string; name: string }>, name: string) {
  const query = name.trim().toLowerCase();
  return patients.find((patient) => patient.name.toLowerCase() === query)
    || patients.find((patient) => patient.name.toLowerCase().includes(query));
}

function extractText(message: unknown) {
  const candidate = message as {
    text?: string;
    content?: { text?: string };
    contents?: Array<{ text?: string }>;
  };

  return candidate.text
    || candidate.content?.text
    || candidate.contents?.map((item) => item.text).filter(Boolean).join("\n")
    || "";
}

function assertWhatsAppConfig() {
  const missing = [
    ["WHATSAPP_ACCESS_TOKEN", accessToken],
    ["WHATSAPP_PHONE_NUMBER_ID", phoneNumberId],
    ["WHATSAPP_APP_SECRET", appSecret]
  ].filter(([, value]) => !value).map(([name]) => name);

  if (missing.length) {
    throw new Error(`Missing WhatsApp/Spectrum env vars: ${missing.join(", ")}`);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
