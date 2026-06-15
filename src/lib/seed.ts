import type { CareDocument, EmergencyContact, HealthEvent, Patient } from "./types";

export const demoPatient: Patient = {
  id: "patient_maria_alvarez",
  name: "Maria Alvarez",
  age: 68,
  conditions: ["Type 2 diabetes", "history of dizziness episodes"],
  medications: ["Metformin 500mg twice daily"],
  allergies: ["Penicillin"],
  preferredHospital: "Stanford ER",
  notes: "Maria gets anxious in hospitals and prefers Rahul to speak first when family is present."
};

export const demoContacts: EmergencyContact[] = [
  {
    id: "contact_rahul",
    patientId: demoPatient.id,
    name: "Rahul Alvarez",
    relationship: "Son",
    phone: "(415) 555-0147",
    priority: 1
  },
  {
    id: "contact_elena",
    patientId: demoPatient.id,
    name: "Elena Alvarez",
    relationship: "Sister",
    phone: "(650) 555-0182",
    priority: 2
  }
];

export const demoEvents: HealthEvent[] = [
  {
    id: "event_dizzy",
    patientId: demoPatient.id,
    text: "Maria felt dizzy yesterday after dinner and sat down for 20 minutes before feeling steady.",
    severity: "watch",
    createdAt: "2026-06-12T18:10:00.000Z"
  },
  {
    id: "event_schedule",
    patientId: demoPatient.id,
    text: "Maria asked whether her monthly medication schedule changed after her last appointment.",
    severity: "routine",
    createdAt: "2026-06-11T20:10:00.000Z"
  }
];

export const demoDocuments: CareDocument[] = [
  {
    id: "doc_discharge_note",
    patientId: demoPatient.id,
    title: "Medication and allergy note",
    source: "seeded-note",
    text:
      "Care note: Patient takes metformin for Type 2 diabetes. Patient reports penicillin allergy. If urgent symptoms occur, bring current medication list and recent symptom notes to emergency care."
  }
];
