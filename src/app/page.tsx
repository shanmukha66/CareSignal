"use client";

import {
  Activity,
  AlertTriangle,
  Archive,
  Bell,
  CheckCircle2,
  ClipboardList,
  Database,
  FileText,
  HeartPulse,
  Loader2,
  Radio,
  Search,
  ShieldCheck,
  Sparkles,
  UserRound
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import type { CareDocument, EmergencyBrief, EmergencyContact, HealthEvent, Patient } from "@/lib/types";

const severityLabels = {
  routine: "Routine",
  watch: "Watch",
  urgent: "Urgent"
};

const emptyPatient: Patient = {
  id: "patient_live_profile",
  name: "",
  age: 0,
  conditions: [],
  medications: [],
  allergies: [],
  preferredHospital: "",
  notes: ""
};

const emptyContact: EmergencyContact = {
  id: "contact_primary",
  patientId: emptyPatient.id,
  name: "",
  relationship: "",
  phone: "",
  priority: 1
};

type RagChunkResult = {
  id: string;
  title: string;
  text: string;
  sourceType: string;
  score?: number;
};

type LiveUpdate = {
  id: string;
  type: string;
  patientName: string;
  text: string;
  createdAt: string;
};

type PredictionResult = {
  patientId: string;
  patientName: string;
  room: string;
  status: string;
  acuity: string;
  riskBand: string;
  score: number;
  likelyIssues: string[];
  triggers: string[];
  recommendedNurseActions: string[];
  confidence: string;
};

export default function Home() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [patient, setPatient] = useState<Patient>(emptyPatient);
  const [contact, setContact] = useState<EmergencyContact>(emptyContact);
  const [events, setEvents] = useState<HealthEvent[]>([]);
  const [documents, setDocuments] = useState<CareDocument[]>([]);
  const [newNote, setNewNote] = useState("");
  const [newDocument, setNewDocument] = useState("");
  const [severity, setSeverity] = useState<HealthEvent["severity"]>("watch");
  const [syncState, setSyncState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [emergencyText, setEmergencyText] = useState("");
  const [brief, setBrief] = useState<EmergencyBrief | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [activeTab, setActiveTab] = useState<"overview" | "profile" | "timeline" | "documents" | "brief">("overview");
  const [profileStatus, setProfileStatus] = useState<"loading" | "idle" | "saving" | "saved" | "error">("loading");
  const [ragQuery, setRagQuery] = useState("");
  const [ragResults, setRagResults] = useState<RagChunkResult[]>([]);
  const [ragStatus, setRagStatus] = useState<"idle" | "searching" | "done" | "error">("idle");
  const [patientSearch, setPatientSearch] = useState("");
  const [liveUpdates, setLiveUpdates] = useState<LiveUpdate[]>([]);
  const [predictions, setPredictions] = useState<PredictionResult[]>([]);
  const [dashboardStatus, setDashboardStatus] = useState<"loading" | "idle" | "error">("loading");

  const hasProfile = patient.name.trim().length > 0;
  const sortedEvents = useMemo(
    () => [...events].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    [events]
  );
  const activePatients = useMemo(
    () => patients.filter((record) => !["discharged", "deceased", "left_hospital"].includes(record.status || "")),
    [patients]
  );
  const closedPatients = useMemo(
    () => patients.filter((record) => ["discharged", "deceased", "left_hospital"].includes(record.status || "")),
    [patients]
  );
  const filteredPatients = useMemo(() => {
    return rankedPatientSearch(patients, patientSearch);
  }, [patients, patientSearch]);

  useEffect(() => {
    loadCareRecord();
    loadDashboard();
  }, []);

  useEffect(() => {
    if (!isUuid(patient.id)) return;

    const timer = window.setInterval(() => {
      loadCareRecord(patient.id, { preserveRag: true });
    }, 5000);

    return () => window.clearInterval(timer);
  }, [patient.id]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      loadDashboard();
    }, 10000);

    return () => window.clearInterval(timer);
  }, []);

  async function loadCareRecord(patientId?: string, options: { preserveRag?: boolean } = {}) {
    try {
      const response = await fetch(`/api/care-record${patientId ? `?patientId=${patientId}` : ""}`);
      const payload = await response.json();

      setPatients(payload.patients || []);
      if (payload.patient) {
        setPatient(payload.patient);
        setContact(payload.contact || { ...emptyContact, patientId: payload.patient.id });
        setEvents(payload.events || []);
        setDocuments(payload.documents || []);
        if (!options.preserveRag) {
          setRagResults([]);
          setRagQuery("");
        }
      }
      setProfileStatus("idle");
    } catch {
      setProfileStatus("error");
    }
  }

  async function loadDashboard() {
    try {
      const [liveResponse, predictionResponse] = await Promise.all([
        fetch("/api/live"),
        fetch("/api/predictions")
      ]);
      const [livePayload, predictionPayload] = await Promise.all([
        liveResponse.json(),
        predictionResponse.json()
      ]);

      setLiveUpdates(livePayload.items || []);
      setPredictions(predictionPayload.predictions || []);
      setDashboardStatus("idle");
    } catch {
      setDashboardStatus("error");
    }
  }

  function updatePatient<K extends keyof Patient>(key: K, value: Patient[K]) {
    setPatient((current) => ({ ...current, [key]: value }));
  }

  function updateContact<K extends keyof EmergencyContact>(key: K, value: EmergencyContact[K]) {
    setContact((current) => ({ ...current, [key]: value }));
  }

  function clearProfile() {
    setPatient(emptyPatient);
    setContact(emptyContact);
    setEvents([]);
    setDocuments([]);
    setRagResults([]);
    setRagQuery("");
    setEmergencyText("");
    setBrief(null);
    setActiveTab("profile");
  }

  async function searchRag(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (!isUuid(patient.id)) return;

    setRagStatus("searching");
    try {
      const query = ragQuery.trim() || `${patient.name} medications allergies conditions recent symptoms`;
      const response = await fetch(`/api/rag?patientId=${patient.id}&q=${encodeURIComponent(query)}`);
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error || "RAG search failed");
      }

      setRagResults(payload.chunks || []);
      setRagStatus("done");
    } catch {
      setRagStatus("error");
    }
  }

  async function saveProfile() {
    if (!hasProfile) return;

    setProfileStatus("saving");
    try {
      const response = await fetch("/api/care-record", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patient, contact })
      });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error || "Failed to save profile");
      }

      setPatient(payload.patient);
      setContact(payload.contact || { ...contact, patientId: payload.patient.id });
      await loadCareRecord(payload.patient.id);
      setProfileStatus("saved");
    } catch {
      setProfileStatus("error");
    }
  }

  async function addHealthEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = newNote.trim();
    if (!text || !hasProfile) return;

    const created: HealthEvent = {
      id: `event_${Date.now()}`,
      patientId: patient.id,
      text,
      severity,
      createdAt: new Date().toISOString()
    };

    setEvents((current) => [created, ...current]);
    setNewNote("");
    setSyncState("saving");

    try {
      await fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId: patient.id,
          text: `${patient.name}: ${text}`,
          severity
        })
      });
      setSyncState("saved");
    } catch {
      setSyncState("error");
    }
  }

  function addDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = newDocument.trim();
    if (!text || !hasProfile) return;

    const document: CareDocument = {
      id: `doc_${Date.now()}`,
      patientId: patient.id,
      title: `Care note ${documents.length + 1}`,
      text,
      source: "care-document"
    };

    setDocuments((current) => [document, ...current]);
    setNewDocument("");

    fetch("/api/document", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        patientId: patient.id,
        patientName: patient.name,
        title: document.title,
        text
      })
    }).catch(() => undefined);
  }

  async function generateBrief() {
    if (!hasProfile || !emergencyText.trim()) {
      setActiveTab("profile");
      return;
    }

    setIsGenerating(true);
    setActiveTab("brief");

    try {
      const response = await fetch("/api/emergency", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patient,
          contacts: contact.name ? [contact] : [],
          events,
          documents,
          emergencyText
        })
      });
      const payload = await response.json();
      setBrief(payload.brief);
    } finally {
      setIsGenerating(false);
    }
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <HeartPulse size={22} />
          </div>
          <div>
            <p>CareSignal</p>
            <span>Responder handoff builder</span>
          </div>
        </div>

        <section className="patient-card">
          <div className="patient-avatar">
            <UserRound size={30} />
          </div>
          <div>
            <h1>{hasProfile ? patient.name : "No profile yet"}</h1>
            <p>
              {hasProfile
                ? `Age ${patient.age || "unknown"} · ${patient.status || "admitted"} · ${patient.roomNumber || patient.preferredHospital || "room not set"}`
                : "Create a live care profile"}
            </p>
          </div>
        </section>

        <section className="patient-switcher">
          <div className="switcher-heading">
            <h2>Patients</h2>
            <button onClick={clearProfile}>New</button>
          </div>
          <label className="patient-search">
            <Search size={15} />
            <input value={patientSearch} onChange={(event) => setPatientSearch(event.target.value)} placeholder="Search name, room, issue" />
          </label>
          <div className="patient-list">
            {filteredPatients.length ? filteredPatients.map((record) => (
              <button
                key={record.id}
                className={record.id === patient.id ? "active" : ""}
                onClick={() => loadCareRecord(record.id)}
              >
                <span>{record.name}</span>
                <small>{record.status || "admitted"} · {record.acuity || "watch"} · {record.roomNumber || "no room"}</small>
              </button>
            )) : <p>No matching patients</p>}
          </div>
        </section>

        <nav className="nav-list" aria-label="Care workspace">
          <button className={activeTab === "overview" ? "active" : ""} onClick={() => setActiveTab("overview")}>
            <Activity size={18} /> Ward overview
          </button>
          <button className={activeTab === "profile" ? "active" : ""} onClick={() => setActiveTab("profile")}>
            <UserRound size={18} /> Care profile
          </button>
          <button className={activeTab === "timeline" ? "active" : ""} onClick={() => setActiveTab("timeline")}>
            <ClipboardList size={18} /> Health timeline
          </button>
          <button className={activeTab === "documents" ? "active" : ""} onClick={() => setActiveTab("documents")}>
            <FileText size={18} /> Document memory
          </button>
          <button className={activeTab === "brief" ? "active" : ""} onClick={() => setActiveTab("brief")}>
            <Radio size={18} /> Emergency mode
          </button>
        </nav>

        <div className="vendor-stack">
          <h2>Operations</h2>
          <div><Database size={16} /> Live patient records</div>
          <div><Archive size={16} /> Searchable care context</div>
          <div><Radio size={16} /> Telegram nurse assistant</div>
          <div><Sparkles size={16} /> Early warning monitor</div>
        </div>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div>
            <p className="eyebrow">Caregiver emergency workflow</p>
            <h2>Ward command center</h2>
          </div>
          <div className="top-actions">
            <button className="emergency-button" onClick={generateBrief} disabled={isGenerating || !hasProfile || !isUuid(patient.id)}>
              {isGenerating ? <Loader2 className="spin" size={18} /> : <AlertTriangle size={18} />}
              Generate handoff
            </button>
          </div>
        </header>

        <section className="status-strip">
          <div>
            <span>Live profile mode</span>
            <p>{profileStatus === "saved" ? "Latest profile saved." : "Profiles, notes, rooms, and incidents stay synced."}</p>
          </div>
          <div>
            <span>Early warning</span>
            <p>{dashboardStatus === "loading" ? "Loading predictions..." : `${predictions.length} active patients scored for near-term risk.`}</p>
          </div>
          <div>
            <span>Quiet Telegram</span>
            <p>Routine updates stay in /live, /predict, /inpatients, and /outpatients instead of spamming chat.</p>
          </div>
        </section>

        {activeTab === "overview" && (
          <section className="dashboard-layout">
            <section className="dashboard-band">
              <MetricCard label="Total patients" value={patients.length} />
              <MetricCard label="Inpatients" value={activePatients.length} tone="green" />
              <MetricCard label="Outpatients" value={closedPatients.length} tone="blue" />
              <MetricCard label="Critical watch" value={predictions.filter((item) => item.riskBand === "critical watch").length} tone="red" />
            </section>

            <section className="panel dashboard-panel">
              <div className="section-heading split-heading">
                <div>
                  <h3>Predictive watch</h3>
                  <p>Patients most likely to need attention before an emergency fully develops.</p>
                </div>
                <button className="secondary-button compact" onClick={loadDashboard}>Refresh</button>
              </div>
              <div className="prediction-list">
                {predictions.length ? predictions.slice(0, 8).map((item) => (
                  <button key={item.patientId} className="prediction-row" onClick={() => loadCareRecord(item.patientId)}>
                    <div>
                      <span className={`risk-pill ${riskClass(item.riskBand)}`}>{item.riskBand}</span>
                      <h4>{item.patientName}</h4>
                      <p>{item.room} · {item.status} · {item.acuity}</p>
                    </div>
                    <div>
                      <strong>{item.score}</strong>
                      <p>{item.likelyIssues.slice(0, 2).join(", ") || "routine watch"}</p>
                      <small>{item.triggers.slice(0, 2).join(" · ") || "No major trigger"}</small>
                    </div>
                  </button>
                )) : <EmptyState title="No predictions yet" text="Prediction data appears when active patients and clinical context are available." />}
              </div>
            </section>

            <section className="overview-grid">
              <section className="panel dashboard-panel">
                <div className="section-heading">
                  <h3>Live updates</h3>
                  <p>Same information as Telegram /live, available here without chat noise.</p>
                </div>
                <LiveUpdateList updates={liveUpdates} />
              </section>

              <section className="panel dashboard-panel">
                <div className="section-heading">
                  <h3>Patient census</h3>
                  <p>Fast operational split for nurses.</p>
                </div>
                <CensusList title="Inpatients" patients={activePatients} onSelect={loadCareRecord} />
                <CensusList title="Outpatients" patients={closedPatients} onSelect={loadCareRecord} />
              </section>
            </section>
          </section>
        )}

        <section className="summary-grid">
          <InfoBlock title="Conditions" items={patient.conditions} empty="Add conditions" icon={<Activity size={18} />} />
          <InfoBlock title="Medications" items={patient.medications} empty="Add medications" icon={<ShieldCheck size={18} />} />
          <InfoBlock title="Allergies" items={patient.allergies} empty="Add allergies" icon={<AlertTriangle size={18} />} warning />
          <InfoBlock
            title="Primary contact"
            items={contact.name ? [`${contact.name}, ${contact.relationship || "contact"}`, contact.phone || "phone not set"] : []}
            empty="Add contact"
            icon={<Bell size={18} />}
          />
        </section>

        {activeTab === "profile" && (
          <section className="panel">
            <div className="section-heading">
              <h3>Create the care profile</h3>
              <p>This is the real intake step families actually need before an emergency happens.</p>
            </div>

            <div className="profile-grid">
              <label>
                Patient name
                <input value={patient.name} onChange={(event) => updatePatient("name", event.target.value)} placeholder="e.g. Priya Rao" />
              </label>
              <label>
                Age
                <input
                  value={patient.age || ""}
                  onChange={(event) => updatePatient("age", Number(event.target.value))}
                  placeholder="68"
                  inputMode="numeric"
                />
              </label>
              <label>
                Preferred hospital
                <input value={patient.preferredHospital} onChange={(event) => updatePatient("preferredHospital", event.target.value)} placeholder="nearest ER or preferred hospital" />
              </label>
              <label>
                Conditions
                <input value={patient.conditions.join(", ")} onChange={(event) => updatePatient("conditions", splitList(event.target.value))} placeholder="diabetes, asthma, hypertension" />
              </label>
              <label>
                Medications
                <input value={patient.medications.join(", ")} onChange={(event) => updatePatient("medications", splitList(event.target.value))} placeholder="metformin, albuterol inhaler" />
              </label>
              <label>
                Allergies
                <input value={patient.allergies.join(", ")} onChange={(event) => updatePatient("allergies", splitList(event.target.value))} placeholder="penicillin, peanuts" />
              </label>
              <label>
                Contact name
                <input value={contact.name} onChange={(event) => updateContact("name", event.target.value)} placeholder="family member or caregiver" />
              </label>
              <label>
                Contact relationship
                <input value={contact.relationship} onChange={(event) => updateContact("relationship", event.target.value)} placeholder="son, sister, neighbor" />
              </label>
              <label>
                Contact phone
                <input value={contact.phone} onChange={(event) => updateContact("phone", event.target.value)} placeholder="phone number" />
              </label>
              <label className="wide-field">
                Care notes
                <textarea value={patient.notes} onChange={(event) => updatePatient("notes", event.target.value)} placeholder="Communication preferences, mobility needs, baseline behavior, language, anxiety triggers..." />
              </label>
            </div>

            <div className="form-actions">
              <button className="secondary-button" onClick={clearProfile}>Clear</button>
              <button className="secondary-button" onClick={saveProfile} disabled={!hasProfile || profileStatus === "saving"}>
                {profileStatus === "saving" ? "Saving..." : "Save profile"}
              </button>
              <button className="primary-button" onClick={() => setActiveTab("timeline")} disabled={!hasProfile || !isUuid(patient.id)}>Continue to timeline</button>
            </div>
            {!isUuid(patient.id) && hasProfile ? <p className="save-hint">Save the profile to Butterbase before adding timeline notes or generating a handoff.</p> : null}
          </section>
        )}

        {activeTab === "timeline" && (
          <section className="panel two-column">
            <div>
              <div className="section-heading">
                <h3>Health memory log</h3>
                <p>These notes update the clinical timeline and prediction layer.</p>
              </div>

              <form className="note-form" onSubmit={addHealthEvent}>
                <textarea
                  value={newNote}
                  onChange={(event) => setNewNote(event.target.value)}
                  placeholder={hasProfile ? "Add a real observation: symptoms, medication changes, baseline behavior, recent calls..." : "Create and save a care profile first."}
                  disabled={!hasProfile || !isUuid(patient.id)}
                />
                <div className="form-row">
                  <select value={severity} onChange={(event) => setSeverity(event.target.value as HealthEvent["severity"])} disabled={!hasProfile || !isUuid(patient.id)}>
                    <option value="routine">Routine</option>
                    <option value="watch">Watch</option>
                    <option value="urgent">Urgent</option>
                  </select>
                  <button type="submit" disabled={!hasProfile || !isUuid(patient.id)}>Save memory</button>
                </div>
              </form>

              <div className={`sync-state ${syncState}`}>
                {syncState === "idle" && "Ready to sync new notes"}
                {syncState === "saving" && "Syncing clinical note..."}
                {syncState === "saved" && "Last note synced"}
                {syncState === "error" && "Local note saved; remote sync needs env setup"}
              </div>
            </div>

            <Timeline events={sortedEvents} />
          </section>
        )}

        {activeTab === "documents" && (
          <section className="panel two-column">
            <div>
                <div className="section-heading">
                  <h3>Document memory</h3>
                <p>Paste medication lists, discharge instructions, or care plans. They become searchable clinical context.</p>
                </div>
              <form className="note-form" onSubmit={addDocument}>
                <textarea
                  value={newDocument}
                  onChange={(event) => setNewDocument(event.target.value)}
                  placeholder={hasProfile ? "Paste a medication list, discharge note, doctor instruction, or care plan..." : "Create and save a care profile first."}
                  disabled={!hasProfile || !isUuid(patient.id)}
                />
                <div className="form-row">
                  <span className="small-note">Stored as document context for the handoff.</span>
                  <button type="submit" disabled={!hasProfile || !isUuid(patient.id)}>Add document</button>
                </div>
              </form>

              <form className="rag-search" onSubmit={searchRag}>
                <label>
                  Search clinical context
                  <input
                    value={ragQuery}
                    onChange={(event) => setRagQuery(event.target.value)}
                    placeholder="e.g. allergy, breathing, insulin, hospital"
                    disabled={!hasProfile || !isUuid(patient.id)}
                  />
                </label>
                <button type="submit" disabled={!hasProfile || !isUuid(patient.id) || ragStatus === "searching"}>
                  {ragStatus === "searching" ? "Searching..." : "Search"}
                </button>
                {ragStatus === "done" ? <span>{ragResults.length} matches found</span> : null}
                {ragStatus === "error" ? <span>Clinical search is unavailable right now</span> : null}
              </form>
            </div>
            <div className="document-list single">
              {ragResults.length ? (
                <div className="rag-results">
                  <h4>Retrieved context</h4>
                  {ragResults.map((chunk) => (
                    <article key={chunk.id} className="document-card rag-card">
                      <div>
                        <Search size={18} />
                        <h4>{chunk.title}</h4>
                      </div>
                      <p>{chunk.text}</p>
                      <span>{chunk.sourceType.replace("_", " ")} · score {chunk.score || 0}</span>
                    </article>
                  ))}
                </div>
              ) : null}
              {documents.length ? documents.map((document) => (
                <article key={document.id} className="document-card">
                  <div>
                    <FileText size={19} />
                    <h4>{document.title}</h4>
                  </div>
                  <p>{document.text}</p>
                  <span>{document.source === "care-document" ? "Care document" : "Care note"}</span>
                </article>
              )) : <EmptyState title="No documents yet" text="Paste one care note or medication list to make the handoff more credible." />}
            </div>
          </section>
        )}

        {activeTab === "brief" && (
          <section className="panel">
            <div className="emergency-entry">
              <div>
                <div className="section-heading">
                  <h3>Emergency mode</h3>
                  <p>Combines the live care profile, timeline, documents, and EverOS search into one responder script.</p>
                </div>
                <textarea
                  value={emergencyText}
                  onChange={(event) => setEmergencyText(event.target.value)}
                  placeholder={hasProfile ? `What is happening with ${patient.name}?` : "Create and save a care profile first."}
                  disabled={!hasProfile || !isUuid(patient.id)}
                />
              </div>
              <button onClick={generateBrief} disabled={isGenerating || !hasProfile || !isUuid(patient.id) || !emergencyText.trim()}>
                {isGenerating ? <Loader2 className="spin" size={18} /> : <Search size={18} />}
                Build handoff
              </button>
            </div>

            {brief ? <EmergencyBriefView brief={brief} /> : <EmptyBrief isGenerating={isGenerating} />}
          </section>
        )}
      </section>
    </main>
  );
}

function InfoBlock({
  title,
  items,
  icon,
  warning,
  empty
}: {
  title: string;
  items: string[];
  icon: React.ReactNode;
  warning?: boolean;
  empty: string;
}) {
  return (
    <article className={warning ? "info-block warning" : "info-block"}>
      <div>
        {icon}
        <h3>{title}</h3>
      </div>
      {items.length ? items.map((item) => (
        <p key={item}>{item}</p>
      )) : <p className="empty-copy">{empty}</p>}
    </article>
  );
}

function MetricCard({ label, value, tone = "default" }: { label: string; value: number; tone?: "default" | "green" | "blue" | "red" }) {
  return (
    <article className={`metric-card ${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  );
}

function LiveUpdateList({ updates }: { updates: LiveUpdate[] }) {
  if (!updates.length) {
    return <EmptyState title="No live updates yet" text="Ward movements, notes, and incidents will appear here." />;
  }

  return (
    <div className="live-list">
      {updates.slice(0, 12).map((item) => (
        <article key={item.id} className="live-row">
          <span className={`live-type ${item.type}`}>{item.type}</span>
          <div>
            <h4>{item.patientName}</h4>
            <p>{item.text}</p>
            <time>{formatEventTime(item.createdAt)}</time>
          </div>
        </article>
      ))}
    </div>
  );
}

function CensusList({ title, patients, onSelect }: { title: string; patients: Patient[]; onSelect: (patientId: string) => void }) {
  return (
    <div className="census-list">
      <h4>{title}</h4>
      {patients.length ? patients.slice(0, 10).map((record) => (
        <button key={record.id} onClick={() => onSelect(record.id)}>
          <span>{record.name}</span>
          <small>{record.status || "admitted"} · {record.roomNumber || "no active room"} · {record.acuity || "watch"}</small>
        </button>
      )) : <p>No records in this group.</p>}
      {patients.length > 10 ? <p>{patients.length - 10} more not shown.</p> : null}
    </div>
  );
}

function Timeline({ events }: { events: HealthEvent[] }) {
  if (!events.length) {
    return <EmptyState title="No timeline notes yet" text="Add recent symptoms, baseline behavior, medication changes, or family preferences." />;
  }

  return (
    <div className="timeline">
      {events.map((event) => (
        <article key={event.id} className="timeline-item">
          <span className={`severity ${event.severity}`}>{severityLabels[event.severity]}</span>
          <p>{event.text}</p>
          <time>{formatEventTime(event.createdAt)}</time>
        </article>
      ))}
    </div>
  );
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty-state">
      <ClipboardList size={28} />
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}

function splitList(value: string) {
  return value.split(",").map((item) => item.trim()).filter(Boolean);
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function formatEventTime(isoDate: string) {
  const date = new Date(isoDate);
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][date.getUTCMonth()];
  const hour = String(date.getUTCHours()).padStart(2, "0");
  const minute = String(date.getUTCMinutes()).padStart(2, "0");
  return `${month} ${date.getUTCDate()}, ${hour}:${minute} UTC`;
}

function normalizeLookup(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function rankedPatientSearch(records: Patient[], rawQuery: string) {
  const query = normalizeLookup(rawQuery);
  if (!query) return records;

  return records
    .map((record) => ({ record, score: patientSearchScore(record, query) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.record.name.localeCompare(b.record.name))
    .map((item) => item.record);
}

function patientSearchScore(record: Patient, query: string) {
  const name = normalizeLookup(record.name);
  const room = normalizeLookup(record.roomNumber || "");
  const status = normalizeLookup(record.status || "");
  const acuity = normalizeLookup(record.acuity || "");
  const doctor = normalizeLookup(record.attendingClinician || "");
  const conditions = normalizeLookup((record.conditions || []).join(" "));
  const notes = normalizeLookup(record.notes || "");

  if (name === query) return 120;
  if (name.startsWith(query)) return 110;
  if (name.includes(query)) return 100;
  if (room === query) return 95;
  if (room.includes(query)) return 88;

  const nameDistance = levenshtein(name, query);
  if (query.length >= 4 && nameDistance <= Math.max(1, Math.floor(query.length * 0.25))) {
    return 82 - nameDistance;
  }

  const tokens = record.name.split(/\s+|-/).map(normalizeLookup).filter(Boolean);
  const tokenHit = tokens.some((token) => token === query || token.startsWith(query) || token.includes(query));
  if (tokenHit) return 78;

  const compactName = normalizeLookup(record.name.replace(/-/g, ""));
  if (compactName.includes(query) || query.includes(compactName)) return 76;

  if (status.includes(query)) return 45;
  if (acuity.includes(query)) return 42;
  if (doctor.includes(query)) return 40;
  if (conditions.includes(query)) return 35;
  if (notes.includes(query)) return 25;

  if (query.length >= 5) {
    const bestTokenDistance = Math.min(...tokens.map((token) => levenshtein(token, query)));
    if (bestTokenDistance <= 2) return 60 - bestTokenDistance;
  }

  return 0;
}

function levenshtein(a: string, b: string) {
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

function riskClass(riskBand: string) {
  if (riskBand.includes("critical")) return "critical";
  if (riskBand.includes("high")) return "high";
  if (riskBand.includes("moderate")) return "moderate";
  return "routine";
}

function EmptyBrief({ isGenerating }: { isGenerating: boolean }) {
  return (
    <div className="empty-brief">
      {isGenerating ? <Loader2 className="spin" size={32} /> : <Radio size={32} />}
      <h3>{isGenerating ? "Building incident brief..." : "No emergency handoff yet"}</h3>
      <p>Create a care profile, add notes, then enter the current situation.</p>
    </div>
  );
}

function EmergencyBriefView({ brief }: { brief: EmergencyBrief }) {
  return (
    <div className="brief-grid">
      <article className="brief-section urgent">
        <h3>Immediate Action</h3>
        <p>{brief.immediateAction}</p>
      </article>
      <article className="brief-section script">
        <h3>Dispatcher Script</h3>
        <p>{brief.dispatcherScript}</p>
      </article>
      <BriefList title="Known Patient Context" items={brief.knownContext} />
      <BriefList title="Recent Changes" items={brief.recentChanges} />
      <BriefList title="Medication & Allergy Notes" items={brief.medicationAndAllergyNotes} />
      <article className="brief-section">
        <h3>Family Contact Draft</h3>
        <p>{brief.familyContactDraft}</p>
      </article>
      <BriefList title="Missing Info To Gather" items={brief.missingInfo} />
      <BriefList title="Sources Used" items={brief.sourcesUsed} check />
    </div>
  );
}

function BriefList({ title, items, check }: { title: string; items: string[]; check?: boolean }) {
  return (
    <article className="brief-section">
      <h3>{title}</h3>
      <ul>
        {items.map((item) => (
          <li key={item}>{check ? <CheckCircle2 size={15} /> : null}{item}</li>
        ))}
      </ul>
    </article>
  );
}
