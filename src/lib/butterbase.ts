type ButterbaseRow = Record<string, unknown>;

const baseUrl = process.env.BUTTERBASE_API_BASE || "https://api.butterbase.ai";
const appId = process.env.BUTTERBASE_APP_ID;
const serviceKey = process.env.BUTTERBASE_SERVICE_KEY;

export function hasButterbaseConfig() {
  return Boolean(appId && serviceKey);
}

async function butterbaseFetch(path: string, init: RequestInit = {}) {
  if (!appId || !serviceKey) {
    throw new Error("Butterbase is not configured");
  }

  const response = await fetch(`${baseUrl.replace(/\/$/, "")}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${serviceKey}`,
      ...(init.headers || {})
    }
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(`Butterbase request failed ${response.status}: ${message}`);
  }

  if (response.status === 204) return null;
  return response.json();
}

export async function insertRow(table: string, row: ButterbaseRow) {
  if (!hasButterbaseConfig()) {
    return { localOnly: true, table, row };
  }

  return butterbaseFetch(dataPath(table), {
    method: "POST",
    body: JSON.stringify(row)
  });
}

export async function selectRows(table: string, query = "") {
  if (!hasButterbaseConfig()) {
    return [];
  }

  const path = `${dataPath(table)}${query ? `?${query}` : ""}`;
  return butterbaseFetch(path);
}

export async function queryButterbaseRag(query: string) {
  if (!hasButterbaseConfig()) {
    return [];
  }

  const collection = process.env.BUTTERBASE_RAG_COLLECTION || "care-docs";
  const payload = await butterbaseFetch(dataPath(`rag/collections/${collection}/query`), {
    method: "POST",
    body: JSON.stringify({ query, topK: 4, synthesize: false })
  });

  return payload?.chunks || [];
}

function dataPath(path: string) {
  if (baseUrl.includes(`/v1/${appId}`)) {
    return `/${path}`;
  }

  return `/v1/${appId}/${path}`;
}
