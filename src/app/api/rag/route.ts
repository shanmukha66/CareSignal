import { NextResponse } from "next/server";
import { searchCareRag } from "@/lib/care-rag";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const patientId = url.searchParams.get("patientId") || "";
  const query = url.searchParams.get("q") || "";

  if (!patientId) {
    return NextResponse.json({ error: "Missing patientId" }, { status: 400 });
  }

  const chunks = await searchCareRag(patientId, query, 8);

  return NextResponse.json({
    patientId,
    query,
    chunks
  });
}
