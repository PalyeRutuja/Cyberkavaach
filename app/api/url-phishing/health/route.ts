import { NextResponse } from "next/server";

const BACKEND_URL =
  process.env.URL_DETECTION_API_URL ??
  process.env.BACKEND_API_URL ??
  "http://127.0.0.1:8000";

export async function GET() {
  try {
    const response = await fetch(`${BACKEND_URL}/url-detection/health`, {
      cache: "no-store",
    });

    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      {
        status: "degraded",
        error: "Failed to reach URL detection backend.",
        detail: message,
      },
      { status: 503 }
    );
  }
}
