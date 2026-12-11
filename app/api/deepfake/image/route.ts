import { NextResponse } from "next/server";

const BACKEND_URL =
  process.env.DEEPFAKE_API_URL ??
  process.env.BACKEND_API_URL ??
  "http://127.0.0.1:8000";

export async function POST(request: Request) {
  try {
    const incomingFormData = await request.formData();
    const file = incomingFormData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "An image file is required." }, { status: 400 });
    }

    const formData = new FormData();
    formData.append("file", file, file.name);

    const response = await fetch(`${BACKEND_URL}/deepfake/predict-file`, {
      method: "POST",
      body: formData,
    });

    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      {
        error: "Failed to analyze image.",
        detail: message,
      },
      { status: 500 }
    );
  }
}
