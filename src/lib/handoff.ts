import type { CareDocument, EmergencyBrief, EmergencyContact, HealthEvent, MemoryResult, Patient } from "./types";

type BuildBriefInput = {
  patient: Patient;
  contacts: EmergencyContact[];
  events: HealthEvent[];
  documents: CareDocument[];
  memories: MemoryResult[];
  emergencyText: string;
  ragChunks: Array<{ text?: string; score?: number }>;
};

export function buildDeterministicBrief(input: BuildBriefInput): EmergencyBrief {
  const primaryContact = [...input.contacts].sort((a, b) => a.priority - b.priority)[0];
  const currentConcern = trimSentence(input.emergencyText);
  const recentEvents = [...input.events]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 3);
  const documentFacts = input.ragChunks.map((chunk) => chunk.text).filter(Boolean) as string[];
  const seededDocFacts = input.documents.map((doc) => doc.text);
  const memoryFacts = input.memories.map((memory) => memory.summary);

  return {
    immediateAction:
      "If this may be life-threatening, call emergency services now. CareSignal is organizing known context only; it is not diagnosing or giving treatment instructions.",
    dispatcherScript:
      `I am calling about ${input.patient.name}, age ${input.patient.age}. Current concern: ${currentConcern}. ` +
      `Known conditions include ${input.patient.conditions.join(", ") || "none recorded"}. ` +
      `Known medications: ${input.patient.medications.join(", ") || "none recorded"}. ` +
      `Known allergies: ${input.patient.allergies.join(", ") || "none recorded"}. ` +
      `Preferred hospital is ${input.patient.preferredHospital || "not recorded"}.`,
    knownContext: [
      `${input.patient.name} is ${input.patient.age}.`,
      `Conditions: ${input.patient.conditions.join(", ") || "none recorded"}.`,
      `Care note: ${input.patient.notes || "No special care note recorded."}`,
      ...memoryFacts.slice(0, 2)
    ],
    recentChanges: recentEvents.map((event) => event.text),
    medicationAndAllergyNotes: [
      `Medications: ${input.patient.medications.join(", ") || "none recorded"}.`,
      `Allergies: ${input.patient.allergies.join(", ") || "none recorded"}.`,
      ...(documentFacts.length ? documentFacts : seededDocFacts).slice(0, 2)
    ],
    familyContactDraft: primaryContact
      ? `Text ${primaryContact.name}: "Emergency update for ${input.patient.name}: ${currentConcern}. I am preparing a responder handoff with medications, allergies, and recent symptoms. Please be reachable at ${primaryContact.phone}."`
      : "No emergency contact is recorded. Add a primary contact before sharing.",
    missingInfo: [
      "Exact onset time of the current symptoms",
      "Current location and whether the patient is alone",
      "Recent medication changes or missed doses",
      "Whether the patient can speak normally and stay awake"
    ],
    sourcesUsed: [
      "Butterbase patient profile",
      "Butterbase health timeline",
      input.memories.length ? "EverOS memory search" : "Local demo memory fallback",
      documentFacts.length ? "Butterbase RAG document chunks" : "Butterbase care document"
    ],
    generatedAt: new Date().toISOString()
  };
}

function trimSentence(value: string) {
  return value.trim().replace(/[.!?]+$/, "");
}
