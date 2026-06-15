import { NextResponse } from "next/server";
import { selectRows } from "@/lib/butterbase";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type PatientRow = {
  id: string;
  name: string;
};

type MovementRow = {
  id: string;
  patient_id: string;
  from_status?: string;
  to_status: string;
  room_number?: string;
  reason?: string;
  outcome?: string;
  created_at: string;
};

type EventRow = {
  id: string;
  patient_id: string;
  text: string;
  severity?: string;
  created_at: string;
};

type IncidentRow = {
  id: string;
  patient_id: string;
  emergency_input: string;
  status?: string;
  created_at: string;
};

export async function GET() {
  try {
    const [patients, movements, events, incidents] = await Promise.all([
      selectRows("patients", "user_id=eq.demo_user&order=created_at.desc&limit=200") as Promise<PatientRow[]>,
      selectRows("patient_movements", "order=created_at.desc&limit=20").catch(() => []) as Promise<MovementRow[]>,
      selectRows("health_events", "order=created_at.desc&limit=20").catch(() => []) as Promise<EventRow[]>,
      selectRows("incidents", "order=created_at.desc&limit=20").catch(() => []) as Promise<IncidentRow[]>
    ]);

    const names = new Map(patients.map((patient) => [patient.id, patient.name]));
    const items = [
      ...movements.map((row) => ({
        id: row.id,
        type: "movement",
        patientName: names.get(row.patient_id) || "Unknown patient",
        text: formatMovement(row),
        createdAt: row.created_at
      })),
      ...events.map((row) => ({
        id: row.id,
        type: "timeline",
        patientName: names.get(row.patient_id) || "Unknown patient",
        text: `${row.severity || "watch"} note: ${row.text}`,
        createdAt: row.created_at
      })),
      ...incidents.map((row) => ({
        id: row.id,
        type: "emergency",
        patientName: names.get(row.patient_id) || "Unknown patient",
        text: `Emergency handoff generated: ${row.emergency_input}`,
        createdAt: row.created_at
      }))
    ].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 25);

    return NextResponse.json({ items });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

function formatMovement(row: MovementRow) {
  const status = row.from_status ? `${row.from_status} -> ${row.to_status}` : row.to_status;
  const room = row.room_number ? `, room ${row.room_number}` : "";
  const reason = row.reason ? ` (${row.reason})` : "";
  return `Status ${status}${room}${reason}`;
}
