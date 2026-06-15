import type { MemoryResult } from "./types";

const EVEROS_BASE_URL = process.env.EVEROS_BASE_URL || "http://127.0.0.1:8000/api/v1";

export async function addMemory(patientId: string, content: string) {
  const response = await fetch(`${EVEROS_BASE_URL}/memory/add`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      session_id: `${patientId}-care-log`,
      messages: [
        {
          sender_id: patientId,
          role: "user",
          timestamp: Date.now(),
          content
        }
      ]
    })
  });

  if (!response.ok) {
    throw new Error(`EverOS memory add failed: ${response.status}`);
  }

  await fetch(`${EVEROS_BASE_URL}/memory/flush`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session_id: `${patientId}-care-log` })
  }).catch(() => undefined);

  return response.json();
}

export async function searchMemory(patientId: string, query: string): Promise<MemoryResult[]> {
  try {
    const response = await fetch(`${EVEROS_BASE_URL}/memory/search`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: patientId,
        query,
        method: "hybrid"
      })
    });

    if (!response.ok) {
      throw new Error(`EverOS memory search failed: ${response.status}`);
    }

    const payload = await response.json();
    const episodes = payload?.data?.episodes || [];
    return episodes.slice(0, 5).map((episode: any) => ({
      summary: episode.summary || episode.episode || "Relevant memory",
      score: episode.score,
      source: "everos" as const
    }));
  } catch {
    return [];
  }
}
