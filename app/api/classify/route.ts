import { NextResponse } from "next/server";

const BACKEND_URL =
  process.env.CLASSIFY_API_URL ??
  process.env.BACKEND_API_URL ??
  "http://127.0.0.1:8000";

export async function POST(request: Request) {
  try {
    const { payload } = await request.json();

    const response = await fetch(`${BACKEND_URL}/classify/analyze`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ payload }),
    });

    const data = await response.json();
    return NextResponse.json(data);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("Error in classify API:", error);
    return NextResponse.json(
      { error: "Failed to classify payload", details: message },
      { status: 500 }
    );
  }
}
