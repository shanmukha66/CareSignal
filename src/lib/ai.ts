import { buildDeterministicBrief } from "./handoff";
import type { CareDocument, EmergencyBrief, EmergencyContact, HealthEvent, MemoryResult, Patient } from "./types";

type AiBriefInput = {
  patient: Patient;
  contacts: EmergencyContact[];
  events: HealthEvent[];
  documents: CareDocument[];
  memories: MemoryResult[];
  emergencyText: string;
  ragChunks: Array<{ text?: string; score?: number }>;
};

const apiKey = process.env.AI_GATEWAY_API_KEY || process.env.OPENAI_API_KEY;
const baseUrl = process.env.AI_GATEWAY_BASE_URL || "https://api.openai.com/v1";
const model = process.env.AI_GATEWAY_MODEL || process.env.OPENAI_MODEL || "gpt-4o-mini";

export async function generateEmergencyBrief(input: AiBriefInput): Promise<EmergencyBrief> {
  if (!apiKey) {
    return buildDeterministicBrief(input);
  }

  try {
    const controller = new AbortController();
    const response = await withTimeout(fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
          "HTTP-Referer": "http://localhost:3000",
          "X-Title": "CareSignal Hackathon"
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          messages: [
            {
              role: "system",
              content:
                "You create emergency handoff briefs for caregivers. Do not diagnose, triage, prescribe, estimate safety, or provide treatment instructions. Always advise emergency services for potentially life-threatening symptoms. Return only valid JSON with the requested fields."
            },
            {
              role: "user",
              content: JSON.stringify({
                task: "Create an emergency handoff brief.",
                requiredJsonShape: {
                  immediateAction: "string",
                  dispatcherScript: "string",
                  knownContext: ["string"],
                  recentChanges: ["string"],
                  medicationAndAllergyNotes: ["string"],
                  familyContactDraft: "string",
                  missingInfo: ["string"],
                  sourcesUsed: ["string"],
                  generatedAt: "ISO string"
                },
                safetyRules: [
                  "No diagnosis",
                  "No medication dosage advice",
                  "No reassurance that the patient is safe",
                  "Separate known facts from the current report",
                  "Mention missing information"
                ],
                input
              })
            }
          ]
        })
      }),
      9000,
      () => controller.abort()
    );

    if (!response.ok) {
      throw new Error(`AI gateway failed: ${response.status}`);
    }

    const payload = await response.json();
    const content = payload?.choices?.[0]?.message?.content;
    const parsed = JSON.parse(stripCodeFence(content || ""));
    return {
      ...parsed,
      generatedAt: parsed.generatedAt || new Date().toISOString()
    };
  } catch {
    return buildDeterministicBrief(input);
  }
}

function stripCodeFence(text: string) {
  return text.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/\s*```$/i, "").trim();
}

async function withTimeout<T>(promise: Promise<T>, ms: number, onTimeout: () => void): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const timer = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => {
      onTimeout();
      reject(new Error("AI gateway timed out"));
    }, ms);
  });

  try {
    return await Promise.race([promise, timer]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}
