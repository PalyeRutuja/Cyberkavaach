import { NextResponse } from "next/server";

const BACKEND_URL =
  process.env.PROMPT_INJECTION_API_URL ??
  process.env.BACKEND_API_URL ??
  "http://127.0.0.1:8000";

export async function POST(request: Request) {
  try {
    const { prompt } = await request.json();

    if (!prompt || typeof prompt !== "string") {
      return NextResponse.json(
        { error: "Invalid request. 'prompt' field is required and must be a string." },
        { status: 400 }
      );
    }

    // Proxy to backend prompt injection API via main.py
    // The main.py exposes the prompt-injection service on /prompt-injection/predict
    const response = await fetch(`${BACKEND_URL}/prompt-injection/predict`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prompt }),
    });

    if (!response.ok) {
      const errorData = await response.json();
      return NextResponse.json(
        { error: "Backend API error", details: errorData },
        { status: response.status }
      );
    }

    const data = await response.json();
    return NextResponse.json(data);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("Error in prompt-injection API:", error);
    return NextResponse.json(
      { error: "Failed to analyze prompt", details: message },
      { status: 500 }
    );
  }
}
