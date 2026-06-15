import { existsSync, readFileSync, writeFileSync } from "node:fs";

loadDotEnvLocal();

const appUrl = process.env.CARESIGNAL_APP_URL || "http://localhost:3000";
const telegramToken = process.env.TELEGRAM_BOT_TOKEN;
const aiKey = process.env.AI_GATEWAY_API_KEY || process.env.OPENAI_API_KEY;
const aiBase = process.env.AI_GATEWAY_BASE_URL || "https://api.openai.com/v1";
const aiModel = process.env.AI_GATEWAY_MODEL || process.env.OPENAI_MODEL || "openrouter/free";
const appRequestTimeoutMs = Number(process.env.TELEGRAM_APP_REQUEST_TIMEOUT_MS || 9000);

if (!telegramToken) {
  console.error("Missing TELEGRAM_BOT_TOKEN. Create a bot with @BotFather, then add the token to .env.local.");
  process.exit(1);
}

let offset = 0;
console.log("CareSignal Telegram agent is polling.");
await configureTelegramCommands();

while (true) {
  try {
    const updates = await telegram("getUpdates", {
      offset,
      timeout: 25,
      allowed_updates: ["message"]
    });

    for (const update of updates.result || []) {
      offset = update.update_id + 1;
      const chatId = update.message?.chat?.id;
      const text = update.message?.text?.trim();
      if (!chatId || !text) continue;

      console.log(`incoming chat=${chatId} text=${JSON.stringify(text)}`);
      rememberAlertChat(chatId);
      const reply = await handleMessage(text);
      await sendReply(chatId, reply);
    }
  } catch (error) {
    console.error(error.message);
    await wait(2000);
  }
}

async function handleMessage(text) {
  const intent = await classifyIntent(text);

  if (intent.action === "help") return helpText();
  if (intent.action === "list_patients") return listPatients();
  if (intent.action === "ward_status") return wardStatus();
  if (intent.action === "risk_summary") return riskSummary();
  if (intent.action === "predictive_watch") return predictiveWatch();
  if (intent.action === "live_updates") return liveUpdates();
  if (intent.action === "inpatients") return patientCensus("in");
  if (intent.action === "outpatients") return patientCensus("out");
  if (intent.action === "recent_activity") return recentActivity();
  if (intent.action === "emergency_summary") return emergencySummary();
  if (intent.action === "room_status") return roomStatus(intent);
  if (intent.action === "add_patient") return addPatient(intent);
  if (intent.action === "add_note") return addNote(intent);
  if (intent.action === "ask_patient") return askPatient(intent);
  if (intent.action === "add_vitals") return addVitals(intent);
  if (intent.action === "emergency") return buildEmergency(intent);

  return helpText();
}

async function classifyIntent(text) {
  const heuristic = classifyWithRules(text);
  if (["predictive_watch", "live_updates", "inpatients", "outpatients", "room_status", "ward_status", "risk_summary", "recent_activity", "emergency_summary", "list_patients", "ask_patient", "help"].includes(heuristic.action)) {
    return heuristic;
  }
  if (!aiKey) return heuristic;

  try {
    const response = await fetch(`${aiBase.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${aiKey}`,
        "HTTP-Referer": "http://localhost:3000",
        "X-Title": "CareSignal Hackathon"
      },
      body: JSON.stringify({
        model: aiModel,
        temperature: 0,
        messages: [
          {
            role: "system",
            content: [
              "Classify caregiver Telegram messages for CareSignal.",
              "Return only JSON.",
              "Actions: help, list_patients, ward_status, risk_summary, predictive_watch, live_updates, inpatients, outpatients, recent_activity, emergency_summary, room_status, add_patient, add_note, ask_patient, add_vitals, emergency.",
              "For add_patient include patient: {name, age, conditions, medications, allergies, preferredHospital, notes} and contact if mentioned.",
              "For room_status/add_note/add_vitals/ask_patient/emergency include patientName and text.",
              "For add_vitals include vitals object if mentioned: heartRate, spo2, systolic, diastolic, temperatureF, glucose."
            ].join(" ")
          },
          { role: "user", content: text }
        ]
      })
    });

    if (!response.ok) throw new Error(`LLM classify failed ${response.status}`);
    const payload = await response.json();
    return { ...heuristic, ...JSON.parse(stripCodeFence(payload.choices?.[0]?.message?.content || "{}")) };
  } catch {
    return heuristic;
  }
}

function classifyWithRules(text) {
  const lower = text.toLowerCase();
  if (/^\/?(start|help)$/.test(lower)) return { action: "help" };
  if (/^\/?patients$|list patients/.test(lower)) return { action: "list_patients" };
  if (/^\/?status$|ward status|dashboard/.test(lower)) return { action: "ward_status" };
  if (/^\/?risk$|risk summary|who is risky/.test(lower)) return { action: "risk_summary" };
  if (/^\/?(predict|predictions|forecast)$|who.*might|before.*issue|early warning|deteriorat/.test(lower)) return { action: "predictive_watch" };
  if (/^\/?live$|live updates|latest updates|activity feed/.test(lower)) return { action: "live_updates" };
  if (/^\/?inpatients$|active patients|admitted patients/.test(lower)) return { action: "inpatients" };
  if (/^\/?outpatients$|discharged|left hospital|deceased|inactive patients/.test(lower)) return { action: "outpatients" };
  if (/^\/?recent$|recent activity|latest notes/.test(lower)) return { action: "recent_activity" };
  if (/^\/?emergencies$|emergency summary|alerts/.test(lower)) return { action: "emergency_summary" };

  const patientName = extractName(text);
  if (/room|ward|bed|assign|allot|alloted|allotted|toom/.test(lower)) return { action: "room_status", patientName, text };
  const vitals = extractVitals(text);
  if (Object.keys(vitals).length) return { action: "add_vitals", patientName, text, vitals };
  if (/emergency|urgent|911|handoff|not breathing|chest pain|stroke|confused|fainted|passed out/.test(lower)) {
    return { action: "emergency", patientName, text };
  }
  if (/add patient|new patient|create patient/.test(lower)) return { action: "add_patient", patient: parsePatient(text) };
  if (/what|why|status|trouble|problem|issue|risk|condition|medication|allerg/.test(lower)) return { action: "ask_patient", patientName, text };
  return { action: "add_note", patientName, text };
}

async function listPatients() {
  const record = await getCareRecord();
  const patients = record.patients || [];
  if (!patients.length) return "No patients are admitted yet.";
  const visible = patients.slice(0, 20);
  return [
    "*Patients*",
    ...visible.map((patient) =>
    `*${patient.name}* (${patient.age || "age unknown"})\n${patient.status || "admitted"} · ${patient.acuity || "watch"} · ${patient.roomNumber || "room unassigned"}\n${(patient.conditions || []).join(", ") || "No conditions recorded"}`
    ),
    patients.length > visible.length ? `Showing 20 of ${patients.length}. Use /inpatients or /outpatients for cleaner lists.` : ""
  ].filter(Boolean).join("\n\n");
}

async function wardStatus() {
  const [record, predictionPayload] = await Promise.all([
    getCareRecord(),
    fetchJson("/api/predictions").catch(() => ({ predictions: [] }))
  ]);
  const patients = record.patients || [];
  const counts = summarizeAcuity(patients);
  const inactiveStatuses = new Set(["discharged", "deceased", "left_hospital"]);
  const active = patients.filter((patient) => !inactiveStatuses.has(patient.status || ""));
  const topRisk = (predictionPayload.predictions || []).slice(0, 3);

  return [
    "*CareSignal Ward Status*",
    `Patients: ${patients.length}`,
    `Active inpatients: ${active.length}`,
    `Closed records: ${patients.length - active.length}`,
    `Normal: ${counts.normal || 0}`,
    `Low watch: ${counts["low watch"] || 0}`,
    `Moderate: ${counts.moderate || 0}`,
    `Heavy urgency: ${counts["heavy urgency"] || 0}`,
    "",
    `Top risk: ${topRisk.map((item) => `${item.patientName} (${item.riskBand})`).join(", ") || "none"}`
  ].join("\n");
}

async function riskSummary() {
  const payload = await fetchJson("/api/predictions");
  const predictions = payload.predictions || [];
  if (!predictions.length) return "No active patients available for risk scoring right now.";

  return [
    "*Risk Summary*",
    ...predictions.slice(0, 8).map((item) =>
      `${item.patientName}: ${item.riskBand} score ${item.score} - ${(item.triggers || []).slice(0, 3).join(", ") || "stable"}`
    )
  ].join("\n");
}

async function predictiveWatch() {
  const payload = await fetchJson("/api/predictions");
  const predictions = payload.predictions || [];
  if (!predictions.length) return "No active patients available for prediction right now.";

  return [
    "*Predictive Watch*",
    "_Support tool only - not a diagnosis._",
    ...predictions.slice(0, 8).map((item) => [
      `${item.patientName}: ${item.riskBand} (${item.score})`,
      `${item.room} · ${item.status} · ${item.acuity}`,
      `Likely issue: ${(item.likelyIssues || []).slice(0, 2).join(", ") || "routine watch"}`,
      `Why: ${(item.triggers || []).slice(0, 3).join("; ") || "no major trigger"}`,
      `Check: ${(item.recommendedNurseActions || []).slice(0, 2).join(" ")}`
    ].join("\n"))
  ].join("\n\n");
}

async function liveUpdates() {
  const feed = await fetchJson("/api/live");
  const items = feed.items || [];
  if (!items.length) return "No live updates yet.";

  return [
    "*Live Ward Updates*",
    ...items.slice(0, 12).map((item) => {
      const time = formatShortTime(item.createdAt);
      return `${time} - ${item.patientName}: ${item.text}`;
    })
  ].join("\n");
}

async function patientCensus(kind) {
  const record = await getCareRecord();
  const inactiveStatuses = new Set(["discharged", "deceased", "left_hospital"]);
  const patients = (record.patients || []).filter((patient) => {
    const inactive = inactiveStatuses.has(patient.status || "");
    return kind === "out" ? inactive : !inactive;
  });

  if (!patients.length) {
    return kind === "out" ? "No outpatients or closed records yet." : "No active inpatients right now.";
  }

  const title = kind === "out" ? "*Outpatients / Closed Records*" : "*Active Inpatients*";
  return [
    title,
    ...patients.slice(0, 25).map((patient) => {
      const location = patient.roomNumber || "no active room";
      const clinician = patient.attendingClinician ? ` - ${patient.attendingClinician}` : "";
      const reason = kind === "out" ? ` - ${patient.outcome || patient.dischargeReason || "closed"}` : "";
      return `${patient.name}: ${patient.status || "admitted"} · ${patient.acuity || "watch"} · ${location}${clinician}${reason}`;
    }),
    patients.length > 25 ? `...and ${patients.length - 25} more.` : ""
  ].filter(Boolean).join("\n");
}

async function recentActivity() {
  const feed = await fetchJson("/api/live");
  const items = feed.items || [];
  if (!items.length) return "No recent activity yet.";

  return [
    "*Recent Ward Activity*",
    ...items.slice(0, 8).map((item) => `${formatShortTime(item.createdAt)} - ${item.patientName}: ${item.text}`)
  ].join("\n");
}

async function emergencySummary() {
  const [feed, predictionPayload] = await Promise.all([
    fetchJson("/api/live").catch(() => ({ items: [] })),
    fetchJson("/api/predictions").catch(() => ({ predictions: [] }))
  ]);
  const liveEmergencies = (feed.items || []).filter((item) => item.type === "emergency").slice(0, 5);
  const highRisk = (predictionPayload.predictions || []).filter((item) => item.score >= 10).slice(0, 5);
  if (!liveEmergencies.length && !highRisk.length) return "No current heavy emergency watch found.";

  return [
    "*Emergency Watchlist*",
    ...liveEmergencies.map((item) => `${formatShortTime(item.createdAt)} - ${item.patientName}: ${item.text}`),
    highRisk.length ? "" : "",
    ...highRisk.map((item) => `${item.patientName}: ${item.riskBand} score ${item.score} - ${(item.likelyIssues || []).slice(0, 2).join(", ")}`)
  ].filter(Boolean).join("\n");
}

async function roomStatus(intent) {
  const full = await loadPatientRecord(intent.patientName);
  if (!full.patient) return patientNotFound(intent.patientName);

  const status = full.patient.status || "admitted";
  const inactive = ["discharged", "deceased", "left_hospital"].includes(status);
  if (inactive) {
    return [
      `Room status for *${full.patient.name}*`,
      `Current status: ${status}`,
      `Outcome: ${full.patient.outcome || "not recorded"}`,
      `Reason: ${full.patient.dischargeReason || "not recorded"}`,
      "No active room is assigned because this patient is no longer an active ward admission."
    ].join("\n");
  }

  if (full.patient.roomNumber) {
    return [
      `Room status for *${full.patient.name}*`,
      `Room: ${full.patient.roomNumber}`,
      `Acuity: ${full.patient.acuity || "watch"}`,
      `Attending: ${full.patient.attendingClinician || "not assigned yet"}`,
      `Current status: ${status}`
    ].join("\n");
  }

  return [
    `Room status for *${full.patient.name}*`,
    "No room is assigned yet.",
    `Acuity: ${full.patient.acuity || "watch"}`,
    "The patient is in the admission queue and should receive a ward/room allocation when the next placement event runs."
  ].join("\n");
}

async function addPatient(intent) {
  const patient = normalizePatient(intent.patient);
  if (!patient.name) return "Tell me the patient name. Example: `add patient Maya age 71 diabetes, metformin, allergy penicillin`";

  const saved = await postJson("/api/care-record", {
    patient,
    contact: normalizeContact(intent.contact, patient.name)
  });

  return `Saved *${saved.patient.name}* and created their care profile.`;
}

async function addNote(intent) {
  const full = await loadPatientRecord(intent.patientName);
  if (!full.patient) return patientNotFound(intent.patientName);

  await postJson("/api/memory", {
    patientId: full.patient.id,
    text: `${full.patient.name}: ${intent.text}`,
    severity: /urgent|worse|pain|confused|fall|breath/i.test(intent.text) ? "urgent" : "watch"
  });

  return `Saved note for *${full.patient.name}* into the clinical timeline.`;
}

async function askPatient(intent) {
  const full = await loadPatientRecord(intent.patientName || intent.text);
  if (!full.patient) return patientNotFound(intent.patientName);

  const [rag, predictionPayload] = await Promise.all([
    fetchJson(`/api/rag?patientId=${full.patient.id}&q=${encodeURIComponent(intent.text)}`).catch(() => ({ chunks: [] })),
    fetchJson(`/api/predictions?patientId=${full.patient.id}`).catch(() => ({ predictions: [] }))
  ]);
  const chunks = rag.chunks || [];
  const prediction = predictionPayload.predictions?.[0];

  if (!chunks.length) {
    return [
      `Context for ${full.patient.name}:`,
      `Status: ${full.patient.status || "admitted"} · ${full.patient.acuity || "watch"} · ${full.patient.roomNumber || "no active room"}`,
      `Conditions: ${(full.patient.conditions || []).join(", ") || "none recorded"}`,
      `Medications: ${(full.patient.medications || []).join(", ") || "none recorded"}`,
      full.patient.notes ? `Current note: ${full.patient.notes}` : "",
      prediction ? `Prediction: ${prediction.riskBand} (${prediction.score}) - ${(prediction.likelyIssues || []).slice(0, 3).join(", ")}` : "",
      prediction ? `Why: ${(prediction.triggers || []).slice(0, 4).join("; ")}` : ""
    ].filter(Boolean).join("\n");
  }

  return [
    `Context for ${full.patient.name}:`,
    prediction ? `Prediction: ${prediction.riskBand} (${prediction.score}) - ${(prediction.likelyIssues || []).slice(0, 3).join(", ")}` : "",
    ...chunks.slice(0, 4).map((chunk) => `• ${chunk.title}: ${chunk.text}`)
  ].filter(Boolean).join("\n");
}

async function addVitals(intent) {
  const full = await loadPatientRecord(intent.patientName);
  if (!full.patient) return patientNotFound(intent.patientName);

  const severity = vitalSeverity(intent.vitals || {});
  await postJson("/api/memory", {
    patientId: full.patient.id,
    text: `${full.patient.name}: ${intent.text}`,
    severity: severity.alert ? "urgent" : "watch"
  });

  if (!severity.alert) {
    return `Logged vitals for *${full.patient.name}*. No emergency trigger fired from the simple rules.`;
  }

  const brief = await createBrief(full, `Vitals trigger: ${severity.reasons.join(", ")}. ${intent.text}`);
  return [
    `🚨 Trigger for *${full.patient.name}*: ${severity.reasons.join(", ")}`,
    brief.brief.immediateAction,
    "",
    brief.brief.dispatcherScript
  ].join("\n");
}

async function buildEmergency(intent) {
  const full = await loadPatientRecord(intent.patientName);
  if (!full.patient) return patientNotFound(intent.patientName);

  const brief = await createBrief(full, intent.text);
  return [
    `Emergency handoff for *${full.patient.name}*`,
    brief.brief.immediateAction,
    "",
    brief.brief.dispatcherScript,
    "",
    "Missing info:",
    ...(brief.brief.missingInfo || []).slice(0, 4).map((item) => `• ${item}`)
  ].join("\n");
}

async function createBrief(full, emergencyText) {
  return postJson("/api/emergency", {
    patient: full.patient,
    contacts: full.contact ? [full.contact] : [],
    events: full.events || [],
    documents: full.documents || [],
    emergencyText
  });
}

async function loadPatientRecord(patientName) {
  const record = await getCareRecord();
  const patient = findPatient(record.patients || [], patientName);
  if (!patient) return { patient: null };
  return getCareRecord(patient.id);
}

async function getCareRecord(patientId) {
  return fetchJson(`/api/care-record${patientId ? `?patientId=${patientId}` : ""}`);
}

function vitalSeverity(vitals) {
  const reasons = [];
  if (vitals.spo2 && vitals.spo2 < 92) reasons.push(`SpO2 ${vitals.spo2}%`);
  if (vitals.heartRate && vitals.heartRate > 120) reasons.push(`heart rate ${vitals.heartRate}`);
  if (vitals.systolic && vitals.systolic > 180) reasons.push(`systolic BP ${vitals.systolic}`);
  if (vitals.glucose && (vitals.glucose < 70 || vitals.glucose > 300)) reasons.push(`glucose ${vitals.glucose}`);
  if (vitals.temperatureF && vitals.temperatureF >= 103) reasons.push(`temperature ${vitals.temperatureF}F`);
  return { alert: reasons.length > 0, reasons };
}

async function loadAllRecords() {
  const index = await getCareRecord();
  const records = [];
  for (const patient of index.patients || []) {
    const record = await getCareRecord(patient.id);
    records.push({ ...record, risk: scorePatient(record) });
  }
  return records.sort((a, b) => b.risk.score - a.risk.score);
}

function summarizeRisk(records) {
  return records.reduce((counts, record) => {
    counts[record.risk.level] = (counts[record.risk.level] || 0) + 1;
    return counts;
  }, {});
}

function summarizeAcuity(patients) {
  return patients.reduce((counts, patient) => {
    const level = patient.acuity || "normal";
    counts[level] = (counts[level] || 0) + 1;
    return counts;
  }, {});
}

function scorePatient(record) {
  const text = [
    record.patient?.conditions?.join(" "),
    record.patient?.medications?.join(" "),
    record.patient?.status,
    record.patient?.acuity,
    record.patient?.notes,
    ...(record.events || []).slice(0, 5).map((event) => event.text)
  ].join(" ").toLowerCase();

  let score = 0;
  const reasons = [];
  const add = (amount, reason) => {
    score += amount;
    reasons.push(reason);
  };

  if (/stroke|arm weakness|slurred speech|facial droop/.test(text)) add(4, "neuro/stroke risk");
  if (/heart failure|chest pain|atrial fibrillation|warfarin/.test(text)) add(3, "cardiac/anticoagulation risk");
  if (/spo2 8|oxygen 8|not breathing|shortness of breath|copd|asthma/.test(text)) add(3, "respiratory risk");
  if (/diabetes|insulin|glucose|sweaty|confused/.test(text)) add(2, "diabetes/metabolic risk");
  if (/kidney disease/.test(text)) add(1, "kidney disease");
  if (/deceased|transferred|heavy urgency/.test(text)) add(4, "critical status");
  if ((record.events || []).some((event) => event.severity === "urgent")) add(2, "urgent recent event");

  const level = score >= 7 ? "heavy urgency" : score >= 4 ? "moderate" : score >= 2 ? "low watch" : "normal";
  return { score, level, reasons };
}

function normalizePatient(patient = {}) {
  return {
    id: "telegram_new",
    name: patient.name || "",
    age: Number(patient.age || 0),
    conditions: arrayish(patient.conditions),
    medications: arrayish(patient.medications),
    allergies: arrayish(patient.allergies),
    preferredHospital: patient.preferredHospital || "",
    notes: patient.notes || "Added from Telegram caregiver agent."
  };
}

function normalizeContact(contact = {}, patientName) {
  return {
    id: "telegram_contact",
    patientId: "telegram_new",
    name: contact.name || "",
    relationship: contact.relationship || "",
    phone: contact.phone || "",
    priority: 1
  };
}

function parsePatient(text) {
  const name = text.match(/(?:add|new|create)\s+patient\s+([a-z][a-z\s]+?)(?:\s+age|\s+with|,|$)/i)?.[1]?.trim();
  const age = text.match(/\bage\s+(\d{1,3})\b/i)?.[1];
  return {
    name,
    age,
    conditions: splitAfter(text, /(?:condition|conditions|with)\s+([^.;]+)/i),
    medications: splitAfter(text, /(?:medication|medications|meds|takes)\s+([^.;]+)/i),
    allergies: splitAfter(text, /(?:allergy|allergies|allergic to)\s+([^.;]+)/i),
    preferredHospital: text.match(/(?:hospital|er)\s+([^.;]+)/i)?.[1]?.trim(),
    notes: text
  };
}

function extractVitals(text) {
  return {
    heartRate: numberAfter(text, /\b(?:hr|heart rate|pulse)\s*[:=]?\s*(\d{2,3})/i),
    spo2: numberAfter(text, /\b(?:spo2|oxygen|o2)\s*[:=]?\s*(\d{2,3})/i),
    systolic: numberAfter(text, /\b(?:bp|blood pressure)\s*[:=]?\s*(\d{2,3})\/\d{2,3}/i),
    diastolic: numberAfter(text, /\b(?:bp|blood pressure)\s*[:=]?\s*\d{2,3}\/(\d{2,3})/i),
    temperatureF: numberAfter(text, /\b(?:temp|temperature|fever)\s*[:=]?\s*(\d{2,3}(?:\.\d)?)/i),
    glucose: numberAfter(text, /\b(?:glucose|sugar|blood sugar)\s*[:=]?\s*(\d{2,3})/i)
  };
}

function extractName(text) {
  const direct = text.match(/\b(?:for|about|patient|room for|ward for|bed for)\s+([a-z][a-z\s]+?)(?:\s+yet|\?|$)/i)?.[1]?.trim();
  if (direct) return direct;
  return text.match(/^([a-z][a-z]+(?:\s+[a-z][a-z]+)?)/i)?.[1] || "";
}

function findPatient(patients, name = "") {
  const query = name.trim().toLowerCase();
  if (!query) return patients[0];
  const normalizedQuery = normalizeLookup(query);
  const exact = patients.find((patient) => normalizeLookup(patient.name) === normalizedQuery);
  if (exact) return exact;

  const contains = patients.find((patient) => {
    const normalizedName = normalizeLookup(patient.name);
    return normalizedName.includes(normalizedQuery) || normalizedQuery.includes(normalizedName);
  });
  if (contains) return contains;

  return patients
    .map((patient) => ({ patient, distance: levenshtein(normalizeLookup(patient.name), normalizedQuery) }))
    .filter((candidate) => candidate.distance <= Math.max(2, Math.floor(normalizedQuery.length * 0.25)))
    .sort((a, b) => a.distance - b.distance)[0]?.patient
    || patients.find((patient) => normalizedQuery.includes(normalizeLookup(patient.name.split(" ")[0])));
}

function patientNotFound(name) {
  return `I could not find ${name ? `"${name}"` : "that patient"}. Send \`patients\` to see current records.`;
}

function cleanTelegramText(text) {
  return String(text || "")
    .replace(/[*_`]/g, "")
    .replace(/\n{4,}/g, "\n\n\n")
    .slice(0, 3900);
}

async function telegram(method, body) {
  const response = await fetch(`https://api.telegram.org/bot${telegramToken}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const payload = await response.json();
  if (!payload.ok) throw new Error(payload.description || `Telegram ${method} failed`);
  return payload;
}

async function sendReply(chatId, text) {
  await telegram("sendMessage", {
    chat_id: chatId,
    text: cleanTelegramText(text)
  });
}

async function configureTelegramCommands() {
  await telegram("setMyCommands", {
    commands: [
      { command: "start", description: "Show CareSignal examples" },
      { command: "help", description: "Show commands" },
      { command: "patients", description: "List saved patients" },
      { command: "status", description: "Ward counts and risk levels" },
      { command: "predict", description: "Early warning predictions" },
      { command: "live", description: "Latest ward updates" },
      { command: "inpatients", description: "Active admitted patients" },
      { command: "outpatients", description: "Discharged or closed records" },
      { command: "risk", description: "Top risk patients" },
      { command: "recent", description: "Latest ward activity" },
      { command: "emergencies", description: "Emergency watchlist" }
    ]
  }).catch((error) => console.error(`Command menu setup failed: ${error.message}`));
}

async function fetchJson(path) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), appRequestTimeoutMs);
  try {
    const response = await fetch(`${appUrl}${path}`, { signal: controller.signal });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || `CareSignal API failed: ${response.status}`);
    return payload;
  } finally {
    clearTimeout(timeout);
  }
}

async function postJson(path, body) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), appRequestTimeoutMs);
  try {
    const response = await fetch(`${appUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || `CareSignal API failed: ${response.status}`);
    return payload;
  } finally {
    clearTimeout(timeout);
  }
}

function splitAfter(text, regex) {
  const match = text.match(regex)?.[1];
  return match ? match.split(/,| and /).map((item) => item.trim()).filter(Boolean) : [];
}

function arrayish(value) {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  if (!value) return [];
  return String(value).split(/,| and /).map((item) => item.trim()).filter(Boolean);
}

function numberAfter(text, regex) {
  const value = text.match(regex)?.[1];
  return value ? Number(value) : undefined;
}

function stripCodeFence(text) {
  return text.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/\s*```$/i, "").trim();
}

function formatShortTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function normalizeLookup(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function levenshtein(a, b) {
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const saved = previous[j];
      previous[j] = Math.min(
        previous[j] + 1,
        previous[j - 1] + 1,
        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
      diagonal = saved;
    }
  }
  return previous[b.length];
}

function helpText() {
  return [
    "*CareSignal Telegram agent*",
    "Try:",
    "`patients`",
    "`/status`",
    "`/predict`",
    "`/live`",
    "`/inpatients`",
    "`/outpatients`",
    "`/risk`",
    "`/recent`",
    "`/emergencies`",
    "`add patient Nina age 72 with COPD, hypertension meds albuterol allergy sulfa`",
    "`Elena oxygen 89 heart rate 128 confused`",
    "`what trouble does Elena have with insulin?`",
    "`emergency Robert has slurred speech and arm weakness`"
  ].join("\n");
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function rememberAlertChat(chatId) {
  const line = `TELEGRAM_ALERT_CHAT_ID=${chatId}`;
  const envPath = ".env.local";
  const current = existsSync(envPath) ? readFileSync(envPath, "utf8") : "";

  if (/^TELEGRAM_ALERT_CHAT_ID=/m.test(current)) {
    const next = current.replace(/^TELEGRAM_ALERT_CHAT_ID=.*$/m, line);
    if (next !== current) writeFileSync(envPath, next);
    return;
  }

  writeFileSync(envPath, `${current.trimEnd()}\n${line}\n`);
}
