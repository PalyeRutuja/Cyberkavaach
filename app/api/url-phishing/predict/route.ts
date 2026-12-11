import { NextResponse } from "next/server";

const BACKEND_URL =
  process.env.URL_DETECTION_API_URL ??
  process.env.BACKEND_API_URL ??
  "http://127.0.0.1:8000";

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const response = await fetch(`${BACKEND_URL}/url-detection/predict`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      {
        error: "Failed to analyze URL.",
        detail: message,
      },
      { status: 500 }
    );
  }
}
