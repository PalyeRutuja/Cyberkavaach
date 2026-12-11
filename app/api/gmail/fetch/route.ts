import { NextResponse } from "next/server";
import { google } from "googleapis";

type GmailHeader = { name?: string | null; value?: string | null };

type GmailPayload = {
  mimeType?: string | null;
  body?: { data?: string | null };
  headers?: GmailHeader[];
  parts?: GmailPayload[];
};

const backendUrl = (process.env.BACKEND_URL || process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000").replace(
  /\/$/,
  ""
);

const maxFetch = (value: number) => Math.min(Math.max(value, 1), 20);

const decodeBase64Url = (input: string) => {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf-8");
};

const stripHtml = (input: string) => input.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

const getHeader = (headers: GmailHeader[] | undefined, name: string) => {
  const match = headers?.find((header) => header.name?.toLowerCase() === name.toLowerCase());
  return match?.value || "";
};

const extractTextFromPayload = (payload?: GmailPayload): string => {
  if (!payload) return "";
  if (payload.mimeType?.startsWith("text/plain") && payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }
  if (payload.mimeType?.startsWith("text/html") && payload.body?.data) {
    return stripHtml(decodeBase64Url(payload.body.data));
  }
  if (payload.parts?.length) {
    for (const part of payload.parts) {
      const text = extractTextFromPayload(part);
      if (text) return text;
    }
  }
  return "";
};

async function analyzeMessage(message: string) {
  const response = await fetch(`${backendUrl}/analyze/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, source: "gmail" }),
  });

  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload?.detail?.message || payload?.detail || "Analyzer failed.");
  }
  return payload;
}

export async function POST(req: Request) {
  try {
    const { maxResults = 5, query = "", pageToken = undefined } = await req.json();

    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    const refreshToken = process.env.GMAIL_REFRESH_TOKEN || process.env.GOOGLE_REFRESH_TOKEN;
    const userId = process.env.GMAIL_USER || "me";

    if (!clientId || !clientSecret || !refreshToken) {
      return NextResponse.json(
        { error: "Missing Gmail OAuth credentials. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GMAIL_REFRESH_TOKEN." },
        { status: 400 }
      );
    }

    const auth = new google.auth.OAuth2(clientId, clientSecret);
    auth.setCredentials({ refresh_token: refreshToken });
    const gmail = google.gmail({ version: "v1", auth });

    const list = await gmail.users.messages.list({
      userId,
      maxResults: maxFetch(Number(maxResults) || 5),
      q: query || undefined,
      pageToken: pageToken || undefined,
    });

    const messages = list.data.messages || [];
    const analyzed: any[] = [];
    const errors: string[] = [];

    for (const message of messages) {
      if (!message.id) continue;
      try {
        const detail = await gmail.users.messages.get({
          userId,
          id: message.id,
          format: "full",
        });

        const payload = detail.data.payload as GmailPayload | undefined;
        const headers = payload?.headers || [];
        const subject = getHeader(headers, "Subject");
        const from = getHeader(headers, "From");
        const date = getHeader(headers, "Date");
        const snippet = detail.data.snippet || "";
        const bodyText = extractTextFromPayload(payload);
        const content = [subject, bodyText || snippet].filter(Boolean).join("\n").trim();

        const analysis = content ? await analyzeMessage(content) : null;

        analyzed.push({
          id: message.id,
          threadId: detail.data.threadId,
          subject,
          from,
          date,
          snippet,
          analysis,
        });
      } catch (err) {
        errors.push(err instanceof Error ? err.message : "Failed to analyze an email.");
      }
    }

    return NextResponse.json({
      fetched: messages.length,
      analyzedCount: analyzed.length,
      nextPageToken: list.data.nextPageToken || null,
      analyzed,
      errors,
    });
  } catch (error) {
    console.error("Gmail fetch error:", error);
    return NextResponse.json({ error: "Failed to fetch Gmail messages." }, { status: 500 });
  }
}
