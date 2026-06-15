export type Patient = {
  id: string;
  name: string;
  age: number;
  conditions: string[];
  medications: string[];
  allergies: string[];
  preferredHospital: string;
  notes: string;
  status?: string;
  acuity?: string;
  roomNumber?: string;
  attendingClinician?: string;
  outcome?: string;
  dischargeReason?: string;
};

export type EmergencyContact = {
  id: string;
  patientId: string;
  name: string;
  relationship: string;
  phone: string;
  priority: number;
};

export type HealthEvent = {
  id: string;
  patientId: string;
  text: string;
  severity: "routine" | "watch" | "urgent";
  createdAt: string;
};

export type CareDocument = {
  id: string;
  patientId: string;
  title: string;
  text: string;
  source: "butterbase-rag" | "seeded-note" | "care-document";
};

export type MemoryResult = {
  summary: string;
  score?: number;
  source: "everos" | "local-demo";
};

export type EmergencyBrief = {
  immediateAction: string;
  dispatcherScript: string;
  knownContext: string[];
  recentChanges: string[];
  medicationAndAllergyNotes: string[];
  familyContactDraft: string;
  missingInfo: string[];
  sourcesUsed: string[];
  generatedAt: string;
};
