import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const { prompt } = await req.json();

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

    console.log("FULL GEMINI RESPONSE:", data);

    // Handle API errors
    if (data.error) {
      return NextResponse.json({
        response: `Gemini Error: ${data.error.message}`,
      });
    }

    // Extract response safely
    let text = "Gemini returned empty response.";

    if (data.candidates && data.candidates.length > 0) {
      const candidate = data.candidates[0];

      if (candidate.content?.parts?.length > 0) {
        text = candidate.content.parts
          .map((p: any) => p.text)
          .join("");
      }

      // Handle safety blocks
      if (candidate.finishReason === "SAFETY") {
        text = "⚠️ Response blocked due to safety filters.";
      }
    }

    return NextResponse.json({
      response: text,
    });

  } catch (error) {
    console.error("Gemini API error:", error);

    return NextResponse.json({
      response: "Gemini API request failed.",
    });
  }
}