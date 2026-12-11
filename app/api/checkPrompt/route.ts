import { NextResponse } from "next/server";

const BACKEND_URL =
  process.env.PROMPT_INJECTION_API_URL ??
  process.env.BACKEND_API_URL ??
  "http://127.0.0.1:8000";

export async function POST(req: Request) {
  try {
    const { prompt } = await req.json();

    const response = await fetch(`${BACKEND_URL}/prompt-injection/predict`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prompt }),
    });

    const data = await response.json();
    const result = data?.result;

    return NextResponse.json({
      malicious: Boolean(result?.is_malicious),
      label: result?.label ?? null,
      decision_score: result?.decision_score ?? null,
      confidence_estimate: result?.confidence_estimate ?? null,
      xai_explanation: result?.xai_explanation ?? null,
    });
  } catch {

    return NextResponse.json({
      malicious: false,
    });
  }
}
