import { insertRow, selectRows } from "@/lib/butterbase";

export type RagChunk = {
  id: string;
  patientId: string;
  sourceType: "health_event" | "care_document" | "profile";
  sourceId?: string;
  title: string;
  text: string;
  score?: number;
  createdAt?: string;
};

type RagChunkRow = {
  id: string;
  patient_id: string;
  source_type: RagChunk["sourceType"];
  source_id?: string;
  title: string;
  text: string;
  created_at?: string;
};

export async function createRagChunk(input: {
  patientId: string;
  sourceType: RagChunk["sourceType"];
  sourceId?: string;
  title: string;
  text: string;
}) {
  const text = input.text.trim();
  if (!input.patientId || !text) return null;

  return insertRow("rag_chunks", {
    patient_id: input.patientId,
    source_type: input.sourceType,
    source_id: input.sourceId || null,
    title: input.title,
    text,
    created_at: new Date().toISOString()
  });
}

export async function searchCareRag(patientId: string, query: string, limit = 6): Promise<RagChunk[]> {
  if (!patientId) return [];

  const rows = await selectRows("rag_chunks", `patient_id=eq.${patientId}&order=created_at.desc&limit=100`)
    .catch(() => []) as RagChunkRow[];

  const terms = tokenize(query);
  return rows
    .map((row) => ({ ...mapRagChunk(row), score: scoreChunk(row, terms) }))
    .filter((chunk) => !terms.length || (chunk.score || 0) > 0)
    .sort((a, b) => (b.score || 0) - (a.score || 0))
    .slice(0, limit);
}

function mapRagChunk(row: RagChunkRow): RagChunk {
  return {
    id: row.id,
    patientId: row.patient_id,
    sourceType: row.source_type,
    sourceId: row.source_id,
    title: row.title,
    text: row.text,
    createdAt: row.created_at
  };
}

function scoreChunk(row: RagChunkRow, terms: string[]) {
  if (!terms.length) return 1;

  const haystack = `${row.title} ${row.text}`.toLowerCase();
  return terms.reduce((score, term) => score + countOccurrences(haystack, term), 0);
}

function countOccurrences(text: string, term: string) {
  let count = 0;
  let index = text.indexOf(term);

  while (index !== -1) {
    count += 1;
    index = text.indexOf(term, index + term.length);
  }

  return count;
}

function tokenize(query: string) {
  return query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map((term) => term.trim())
    .filter((term) => term.length > 2);
}
