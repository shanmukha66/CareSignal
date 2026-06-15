import { existsSync, readFileSync } from "node:fs";

loadDotEnvLocal();

const appUrl = process.env.CARESIGNAL_APP_URL || "http://localhost:3000";
const telegramToken = process.env.TELEGRAM_BOT_TOKEN;
const alertChatId = process.env.TELEGRAM_ALERT_CHAT_ID || readAlertChatId();
const targetTotal = Number(process.env.BULK_ADMISSION_TARGET || 50);
const notifyTelegram = process.env.BULK_ADMISSION_NOTIFY === "true";

const firstNames = [
  "Anika", "Marcus", "Jules", "Farah", "Leo", "Mei", "Camila", "Ethan", "Nora", "Bilal",
  "Tara", "Rafael", "Zoe", "Imani", "Caleb", "Mina", "Arjun", "Elise", "Dante", "Noor",
  "Keira", "Hugo", "Lena", "Malik", "Yara", "Rowan", "Selene", "Owen", "Nadia", "Felix",
  "Mira", "Isaac", "Alina", "Jonas", "Rina", "Eli", "Sana", "Adrian", "Layla", "Miles",
  "Tessa", "Nikhil", "Aya", "Roman", "Ivy", "Kai", "Marlon", "Esme", "Rohan", "Clara",
  "Dina", "Oscar", "Pia", "Amir", "Sloane", "Rey", "Bianca", "Kiran", "Malia", "Drew"
];

const lastNames = [
  "Shah", "Kim", "Torres", "Allen", "Hassan", "Park", "Vasquez", "Reed", "Mensah", "Novak",
  "Chowdhury", "Stone", "Ibrahim", "Kaur", "Bishop", "Fernandez", "Wu", "Cole", "Nair", "Santos",
  "Murphy", "Das", "Vega", "Hale", "Ali", "Foster", "Lin", "Baker", "Costa", "Roy",
  "Diaz", "Price", "Jain", "Grant", "Morales", "Singh", "Walsh", "Khan", "Morris", "Ahmed"
];

const clinicians = [
  { name: "Dr. Amina Shah", specialty: "Emergency medicine" },
  { name: "Dr. Victor Lee", specialty: "Pulmonology" },
  { name: "Dr. Sofia Nguyen", specialty: "Endocrinology" },
  { name: "Dr. Omar Patel", specialty: "Cardiology" },
  { name: "Dr. Grace Chen", specialty: "Neurology" },
  { name: "Dr. Priya Raman", specialty: "Nephrology" },
  { name: "Dr. Miles Carter", specialty: "Trauma" },
  { name: "Dr. Hana Ito", specialty: "Geriatrics" }
];

const wards = [
  { prefix: "ER", label: "Emergency Room", base: 200 },
  { prefix: "WARD-A", label: "Medical Ward A", base: 100 },
  { prefix: "WARD-B", label: "Medical Ward B", base: 140 },
  { prefix: "WARD-C", label: "Step-down Ward", base: 180 },
  { prefix: "ICU", label: "ICU", base: 300 },
  { prefix: "OBS", label: "Observation", base: 230 },
  { prefix: "TRAUMA", label: "Trauma Bay", base: 10 },
  { prefix: "CARD", label: "Cardiac Unit", base: 400 },
  { prefix: "PULM", label: "Respiratory Unit", base: 500 },
  { prefix: "NEURO", label: "Neuro Unit", base: 600 }
];

const scenarios = [
  {
    acuity: "heavy urgency",
    conditions: ["heart failure", "chronic kidney disease", "hypertension"],
    medications: ["furosemide", "carvedilol", "lisinopril"],
    allergies: ["aspirin"],
    issue: "rapid weight gain, swollen legs, and worsening shortness of breath while lying flat",
    plan: "Strict fluid monitoring, oxygen trend, daily weight, kidney-safe diuretic review, and escalation for chest pain or SpO2 drop."
  },
  {
    acuity: "heavy urgency",
    conditions: ["atrial fibrillation", "prior stroke", "hypertension"],
    medications: ["warfarin", "metoprolol"],
    allergies: ["latex"],
    issue: "new facial droop reported by family with transient right arm weakness",
    plan: "Neuro checks, anticoagulation awareness, stroke symptom escalation, and immediate handoff for speech or weakness changes."
  },
  {
    acuity: "moderate",
    conditions: ["type 2 diabetes", "peripheral neuropathy"],
    medications: ["metformin", "insulin sliding scale"],
    allergies: ["penicillin"],
    issue: "dizziness after missed meal with sweating and variable glucose readings",
    plan: "Meal coordination, glucose trend, fall precautions, and alerting for confusion, sweating, or very low/high glucose."
  },
  {
    acuity: "moderate",
    conditions: ["COPD", "sleep apnea"],
    medications: ["albuterol inhaler", "tiotropium"],
    allergies: ["sulfa drugs"],
    issue: "increased cough, wheezing, and shortness of breath after walking to bathroom",
    plan: "Respiratory therapy check, inhaler timing review, oxygen trend, and escalation for SpO2 under 92 or increased work of breathing."
  },
  {
    acuity: "low watch",
    conditions: ["hypertension", "migraine"],
    medications: ["amlodipine", "sumatriptan as needed"],
    allergies: ["none recorded"],
    issue: "severe headache improved after medication, still light sensitive",
    plan: "Quiet room, hydration, repeat neuro screen, and escalation for weakness, confusion, fever, or worst headache."
  },
  {
    acuity: "normal",
    conditions: ["dehydration after stomach illness"],
    medications: ["ondansetron as needed"],
    allergies: ["shellfish"],
    issue: "vomiting stopped but patient is weak and mildly dizzy when standing",
    plan: "Oral hydration, orthostatic vitals, anti-nausea timing, and discharge readiness when walking safely."
  },
  {
    acuity: "heavy urgency",
    conditions: ["sepsis risk", "urinary tract infection", "diabetes"],
    medications: ["ceftriaxone", "insulin glargine"],
    allergies: ["contrast dye"],
    issue: "fever, fast heart rate, confusion, and low blood pressure trend",
    plan: "Sepsis screen, fluids as ordered, glucose monitoring, blood pressure trend, and rapid escalation for worsening mentation."
  },
  {
    acuity: "moderate",
    conditions: ["post-operative knee replacement", "anemia"],
    medications: ["acetaminophen", "apixaban"],
    allergies: ["morphine"],
    issue: "new calf tightness and reduced walking tolerance after surgery",
    plan: "DVT symptom watch, pain control review, mobility support, and escalation for chest pain or sudden breathlessness."
  },
  {
    acuity: "low watch",
    conditions: ["asthma", "seasonal allergies"],
    medications: ["albuterol inhaler", "fluticasone"],
    allergies: ["ibuprofen"],
    issue: "mild chest tightness after pollen exposure, speaking full sentences",
    plan: "Peak-flow or symptom trend, inhaler response, avoid triggers, and escalation for poor speech or worsening wheeze."
  },
  {
    acuity: "heavy urgency",
    conditions: ["sickle cell disease", "chronic pain"],
    medications: ["hydroxyurea", "acetaminophen"],
    allergies: ["ketorolac"],
    issue: "severe limb pain with chest discomfort and fatigue",
    plan: "Pain crisis protocol awareness, oxygen trend, chest symptom escalation, hydration, and rapid handoff if breathing worsens."
  },
  {
    acuity: "moderate",
    conditions: ["pregnancy", "gestational hypertension"],
    medications: ["labetalol", "prenatal vitamin"],
    allergies: ["none recorded"],
    issue: "headache and elevated home blood pressure before arrival",
    plan: "Blood pressure checks, headache/vision symptom watch, obstetric notification, and escalation for severe BP or abdominal pain."
  },
  {
    acuity: "normal",
    conditions: ["minor laceration", "tetanus status unknown"],
    medications: ["none recorded"],
    allergies: ["adhesive tape"],
    issue: "forearm cut cleaned and dressed, no active bleeding",
    plan: "Wound check, infection education, tetanus review, and discharge if bleeding remains controlled."
  },
  {
    acuity: "moderate",
    conditions: ["kidney stone", "nausea"],
    medications: ["tamsulosin", "ondansetron"],
    allergies: ["codeine"],
    issue: "right flank pain with nausea, pain comes in waves",
    plan: "Pain trend, hydration if allowed, urine output check, and escalation for fever or uncontrolled pain."
  },
  {
    acuity: "heavy urgency",
    conditions: ["anaphylaxis history", "peanut allergy"],
    medications: ["epinephrine auto-injector", "cetirizine"],
    allergies: ["peanuts"],
    issue: "throat tightness improved after epinephrine, still hoarse",
    plan: "Airway observation, repeat symptom checks, allergy documentation, and rapid escalation for swelling, wheeze, or low BP."
  },
  {
    acuity: "low watch",
    conditions: ["mild concussion"],
    medications: ["acetaminophen"],
    allergies: ["none recorded"],
    issue: "brief confusion after fall, now oriented but nauseated",
    plan: "Neuro checks, fall precautions, nausea tracking, and escalation for vomiting, severe headache, or sleepiness."
  },
  {
    acuity: "moderate",
    conditions: ["cellulitis", "lymphedema"],
    medications: ["cephalexin"],
    allergies: ["doxycycline"],
    issue: "red warm lower leg with spreading border marked in triage",
    plan: "Skin border checks, fever monitoring, antibiotic tolerance, and escalation for rapid spread or confusion."
  },
  {
    acuity: "heavy urgency",
    conditions: ["GI bleed risk", "atrial fibrillation"],
    medications: ["apixaban", "pantoprazole"],
    allergies: ["sulfa drugs"],
    issue: "black stools, dizziness, and low hemoglobin concern",
    plan: "Bleeding precautions, orthostatic vitals, anticoagulant awareness, and urgent handoff for fainting or worsening weakness."
  },
  {
    acuity: "normal",
    conditions: ["panic attacks", "insomnia"],
    medications: ["sertraline"],
    allergies: ["none recorded"],
    issue: "palpitations after panic episode, ECG cleared in triage",
    plan: "Reassurance, breathing support, repeat vitals if symptoms recur, and behavioral health follow-up planning."
  },
  {
    acuity: "moderate",
    conditions: ["rheumatoid arthritis", "immunosuppression"],
    medications: ["methotrexate", "prednisone"],
    allergies: ["penicillin"],
    issue: "fever and painful swollen wrist after recent medication dose",
    plan: "Infection vigilance, joint pain trend, fever checks, and escalation for chills, confusion, or spreading redness."
  },
  {
    acuity: "heavy urgency",
    conditions: ["DKA risk", "type 1 diabetes"],
    medications: ["insulin pump"],
    allergies: ["latex"],
    issue: "vomiting, abdominal pain, and very high glucose after pump site failure",
    plan: "Ketone/DKA protocol awareness, fluids as ordered, glucose trend, mental status checks, and rapid handoff if breathing changes."
  },
  {
    acuity: "low watch",
    conditions: ["vertigo", "hearing loss"],
    medications: ["meclizine"],
    allergies: ["none recorded"],
    issue: "room spinning sensation with nausea but no weakness or speech change",
    plan: "Fall precautions, nausea control, neuro screen repeat, and escalation if stroke-like symptoms appear."
  },
  {
    acuity: "moderate",
    conditions: ["pneumonia", "asthma"],
    medications: ["azithromycin", "albuterol inhaler"],
    allergies: ["macrolide intolerance noted previously"],
    issue: "fever and cough with borderline oxygen during sleep",
    plan: "Oxygen checks, fever trend, antibiotic tolerance review, and escalation for SpO2 drop or respiratory distress."
  },
  {
    acuity: "heavy urgency",
    conditions: ["trauma after car crash", "rib fractures"],
    medications: ["acetaminophen", "lidocaine patch"],
    allergies: ["morphine"],
    issue: "rib pain with shallow breathing and dizziness after imaging",
    plan: "Breathing depth support, pain control, trauma reassessment, and escalation for low oxygen or worsening chest pain."
  },
  {
    acuity: "normal",
    conditions: ["uncomplicated UTI"],
    medications: ["nitrofurantoin"],
    allergies: ["ciprofloxacin"],
    issue: "burning urination, no fever, tolerating oral fluids",
    plan: "Antibiotic education, hydration, fever watch, and discharge follow-up if stable."
  },
  {
    acuity: "moderate",
    conditions: ["alcohol withdrawal risk"],
    medications: ["thiamine", "benzodiazepine protocol if needed"],
    allergies: ["none recorded"],
    issue: "tremor, anxiety, and elevated heart rate after last drink yesterday",
    plan: "Withdrawal scoring, seizure precautions, hydration, and escalation for hallucinations, seizures, or severe agitation."
  }
];

const hospitals = ["UCSF Emergency Department", "Stanford Emergency Department", "Santa Clara Valley Medical Center", "Kaiser San Jose ED"];

console.log(`Bulk admission: ensuring at least ${targetTotal} patients.`);

const index = await fetchJson("/api/care-record");
const existing = index.patients || [];
let created = 0;
let sequence = existing.length;

while (existing.length + created < targetTotal) {
  sequence += 1;
  const admission = buildAdmission(sequence);
  const saved = await postJson("/api/care-record", {
    patient: admission.patient,
    contact: admission.contact
  });

  await postJson("/api/memory", {
    patientId: saved.patient.id,
    text: `${saved.patient.name}: ${admission.scenario.issue}. Assigned ${admission.ward.label}, ${admission.patient.roomNumber}.`,
    severity: admission.patient.acuity === "heavy urgency" ? "urgent" : admission.patient.acuity === "moderate" ? "watch" : "routine"
  });

  await postJson("/api/document", {
    patientId: saved.patient.id,
    patientName: saved.patient.name,
    title: `${admission.ward.label} care plan`,
    text: [
      `Ward: ${admission.ward.label}`,
      `Room: ${admission.patient.roomNumber}`,
      `Attending: ${admission.patient.attendingClinician}`,
      `Primary concern: ${admission.scenario.issue}`,
      `Care plan: ${admission.scenario.plan}`,
      `Escalation criteria: abnormal vitals, confusion, worsening pain, breathing trouble, new weakness, or caregiver concern.`
    ].join("\n")
  });

  created += 1;
  const line = `Admitted ${saved.patient.name} -> ${admission.patient.roomNumber} (${admission.ward.label}), ${admission.patient.acuity}`;
  console.log(line);
  if (notifyTelegram) await notifyRoomAssigned(saved.patient, admission.ward, admission.scenario);
  await wait(250);
}

await sendTelegram([
  "CareSignal admission batch complete",
  `Total target: ${targetTotal} patients`,
  `New admissions created now: ${created}`,
  "Each new patient has a ward, room, attending clinician, timeline event, care plan, and searchable clinical context."
].join("\n"));

console.log(`Bulk admission complete: created ${created}.`);

function buildAdmission(sequence) {
  const scenario = scenarios[(sequence - 1) % scenarios.length];
  const ward = wards[(sequence * 7) % wards.length];
  const clinician = clinicians[(sequence * 5) % clinicians.length];
  const first = firstNames[(sequence * 11) % firstNames.length];
  const last = lastNames[(sequence * 13) % lastNames.length];
  const name = `${first} ${last}-${String(sequence).padStart(2, "0")}`;
  const age = 18 + ((sequence * 9) % 72);
  const bed = ward.base + ((sequence * 3) % 36);
  const roomNumber = `${ward.prefix}-${bed}`;
  const hospital = hospitals[sequence % hospitals.length];

  return {
    ward,
    clinician,
    scenario,
    patient: {
      id: "bulk_admission",
      name,
      age,
      conditions: scenario.conditions,
      medications: scenario.medications,
      allergies: scenario.allergies,
      preferredHospital: hospital,
      status: "admitted",
      acuity: scenario.acuity,
      roomNumber,
      attendingClinician: `${clinician.name} (${clinician.specialty})`,
      notes: [
        `Bulk live admission ${sequence}.`,
        `Ward: ${ward.label}.`,
        `Room: ${roomNumber}.`,
        `Current issue: ${scenario.issue}.`,
        `Escalation: ${scenario.plan}`
      ].join(" ")
    },
    contact: {
      id: "bulk_contact",
      patientId: "bulk_admission",
      name: `${first} ${["Caregiver", "Daughter", "Son", "Partner", "Brother", "Sister"][sequence % 6]}`,
      relationship: ["Family contact", "Partner", "Sibling", "Adult child", "Neighbor"][sequence % 5],
      phone: `(669) 555-${String(2000 + sequence).slice(-4)}`,
      priority: 1
    }
  };
}

async function notifyRoomAssigned(patient, ward, scenario) {
  await sendTelegram([
    `Room assigned: ${patient.name}`,
    `${ward.label} - ${patient.roomNumber}`,
    `Acuity: ${patient.acuity}`,
    `Attending: ${patient.attendingClinician}`,
    `Primary concern: ${scenario.issue}`
  ].join("\n"));
}

async function sendTelegram(text) {
  if (!telegramToken || !alertChatId) return;
  const response = await fetch(`https://api.telegram.org/bot${telegramToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: alertChatId, text })
  });
  const payload = await response.json();
  if (!payload.ok) {
    console.log(`Telegram notification skipped: ${payload.description || "unknown Telegram error"}`);
  }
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

function readAlertChatId() {
  if (!existsSync(".env.local")) return "";
  return readFileSync(".env.local", "utf8").match(/^TELEGRAM_ALERT_CHAT_ID=(.+)$/m)?.[1]?.trim() || "";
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
