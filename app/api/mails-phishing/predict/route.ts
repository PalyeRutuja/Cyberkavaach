import { NextResponse } from "next/server";

const BACKEND_URL =
  process.env.PHISHING_API_URL ??
  process.env.BACKEND_API_URL ??
  "http://127.0.0.1:8000";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { texts?: string[] };
    const texts = Array.isArray(body.texts) ? body.texts.filter((item) => typeof item === "string") : [];

    if (texts.length === 0) {
      return NextResponse.json(
        { error: "Invalid request. 'texts' must be a non-empty string array." },
        { status: 400 }
      );
    }

    const response = await fetch(`${BACKEND_URL}/phishing/predict-batch`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ texts }),
    });

    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      {
        error: "Failed to analyze emails for phishing.",
        detail: message,
      },
      { status: 500 }
    );
  }
}
