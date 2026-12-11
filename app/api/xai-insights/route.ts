import { NextResponse } from "next/server";

type InsightRequest = {
  source?: string;
  prompt?: string;
  label?: string;
  risk?: string;
  confidence?: number;
  decision_score?: number;
  cleaned_prompt?: string;
  xai_explanation?: Record<string, unknown> | null;
};

function extractJsonBlock(text: string) {
  const fencedMatch = text.match(/```json\s*([\s\S]*?)```/i);
  if (fencedMatch) {
    return fencedMatch[1].trim();
  }
  return text.trim();
}

export async function POST(request: Request) {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is not configured." },
        { status: 500 }
      );
    }

    const body = (await request.json()) as InsightRequest;

    if (!body.xai_explanation) {
      return NextResponse.json(
        { error: "XAI explanation is required for Gemini insights." },
        { status: 400 }
      );
    }

    const prompt = [
      "You are a cybersecurity analyst helping explain an ML security log to an end user.",
      "Based on the log and XAI evidence below, explain why the event likely happened and how to prevent similar incidents.",
      "Return only valid JSON with this exact shape:",
      '{"why_it_happened":"string","preventive_measures":["string","string","string"]}',
      "Rules:",
      "- Keep the explanation concise and specific.",
      "- Mention the XAI evidence naturally.",
      "- Preventive measures must be practical and non-generic.",
      "- Do not use markdown.",
      "",
      `Source: ${body.source ?? "security_log"}`,
      `Label: ${body.label ?? "Unknown"}`,
      `Risk: ${body.risk ?? "Unknown"}`,
      `Confidence: ${body.confidence ?? "Unknown"}`,
      `Decision score: ${body.decision_score ?? "Unknown"}`,
      `Original prompt: ${body.prompt ?? "Unknown"}`,
      `Cleaned prompt: ${body.cleaned_prompt ?? "Unknown"}`,
      `XAI explanation: ${JSON.stringify(body.xai_explanation)}`,
    ].join("\n");

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [{ text: prompt }],
            },
          ],
        }),
      }
    );

    const data = await response.json();

    if (data.error) {
      return NextResponse.json(
        { error: `Gemini Error: ${data.error.message}` },
        { status: 502 }
      );
    }

    const text =
      data.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text ?? "").join("") ??
      "";

    if (!text) {
      return NextResponse.json(
        { error: "Gemini returned an empty response." },
        { status: 502 }
      );
    }

    const parsed = JSON.parse(extractJsonBlock(text)) as {
      why_it_happened?: string;
      preventive_measures?: string[];
    };

    return NextResponse.json({
      why_it_happened: parsed.why_it_happened ?? "No explanation returned.",
      preventive_measures: Array.isArray(parsed.preventive_measures)
        ? parsed.preventive_measures.slice(0, 3)
        : [],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      {
        error: "Failed to generate XAI insights.",
        detail: message,
      },
      { status: 500 }
    );
  }
}
