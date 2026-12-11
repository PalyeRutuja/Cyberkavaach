import { NextResponse } from "next/server";

type TelegramUpdate = {
  update_id: number;
  message?: TelegramMessage;
  edited_message?: TelegramMessage;
  channel_post?: TelegramMessage;
  edited_channel_post?: TelegramMessage;
};

type TelegramMessage = {
  message_id: number;
  text?: string;
  caption?: string;
  date: number;
  chat: {
    id: number;
    type: string;
    title?: string;
    username?: string;
    first_name?: string;
    last_name?: string;
  };
  from?: {
    id: number;
    is_bot: boolean;
    first_name: string;
    username?: string;
  };
};

type TelegramResponse = {
  ok: boolean;
  result: TelegramUpdate[];
  description?: string;
};

type AnalyzeResponse = {
  message: string;
  is_scam: boolean;
  risk_score: number;
  category: string;
  confidence: number;
  recommendation: string;
  detected_links: string[];
  suspicious_keywords: string[];
  link_flags: Record<string, string[]>;
  source: string;
  created_at: string;
};

type ChatDiagnostic = {
  chat_id: string;
  chat_type: string;
  title: string | null;
  username: string | null;
  preview: string;
};

const backendUrl = (process.env.BACKEND_URL || process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000").replace(
  /\/$/,
  ""
);

async function fetchTelegramUpdates(token: string, offset?: number, limit = 25): Promise<TelegramResponse> {
  const params = new URLSearchParams();
  params.set("timeout", "5");
  params.set("limit", String(limit));
  if (offset) {
    params.set("offset", String(offset));
  }

  const response = await fetch(`https://api.telegram.org/bot${token}/getUpdates?${params.toString()}`, {
    method: "GET",
  });

  return (await response.json()) as TelegramResponse;
}

async function analyzeMessage(message: string) {
  const response = await fetch(`${backendUrl}/analyze/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, source: "telegram" }),
  });

  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload?.detail?.message || payload?.detail || "Analyzer failed.");
  }

  return payload;
}

function getTelegramMessage(update: TelegramUpdate): TelegramMessage | undefined {
  return update.message ?? update.edited_message ?? update.channel_post ?? update.edited_channel_post;
}

function getTelegramText(message: TelegramMessage | undefined): string {
  return message?.text?.trim() || message?.caption?.trim() || "";
}

function buildChatIdCandidates(chatId: string): string[] {
  const normalized = chatId.trim();
  if (!normalized) {
    return [];
  }

  const candidates = new Set<string>([normalized]);
  const digitsOnly = normalized.replace(/[^\d-]/g, "");

  if (digitsOnly) {
    candidates.add(digitsOnly);
    candidates.add(digitsOnly.replace(/^-/, ""));
    candidates.add(`-${digitsOnly.replace(/^-/, "")}`);

    const stripped100 = digitsOnly.replace(/^-?100/, "");
    if (stripped100 && stripped100 !== digitsOnly) {
      candidates.add(stripped100);
      candidates.add(`-100${stripped100}`);
    } else if (/^\d+$/.test(digitsOnly)) {
      candidates.add(`-100${digitsOnly}`);
    }
  }

  return Array.from(candidates);
}

function matchesChat(message: TelegramMessage | undefined, chatId: string, botUsername?: string) {
  if (!message) {
    return false;
  }
  const idCandidates = buildChatIdCandidates(chatId);
  const normalizedUsername = botUsername?.trim().replace(/^@/, "").toLowerCase();
  const messageChatId = String(message.chat.id);
  const chatUsername = message.chat.username?.toLowerCase();

  return (
    idCandidates.includes(messageChatId) ||
    (!!normalizedUsername && chatUsername === normalizedUsername)
  );
}

function collectChatDiagnostics(updates: TelegramUpdate[]): ChatDiagnostic[] {
  const seen = new Map<string, ChatDiagnostic>();

  for (const update of updates) {
    const message = getTelegramMessage(update);
    if (!message) {
      continue;
    }

    const chatId = String(message.chat.id);
    if (seen.has(chatId)) {
      continue;
    }

    seen.set(chatId, {
      chat_id: chatId,
      chat_type: message.chat.type,
      title:
        message.chat.title ||
        [message.chat.first_name, message.chat.last_name].filter(Boolean).join(" ") ||
        null,
      username: message.chat.username || null,
      preview: getTelegramText(message).slice(0, 120),
    });
  }

  return Array.from(seen.values());
}

export async function POST(req: Request) {
  try {
    const { token, chatId, botUsername, offset } = await req.json();

    if (!token || !chatId) {
      return NextResponse.json({ error: "Bot token and chat ID are required." }, { status: 400 });
    }

    const telegramData = await fetchTelegramUpdates(token, offset);

    if (!telegramData.ok) {
      return NextResponse.json(
        { error: telegramData.description || "Telegram API error." },
        { status: 400 }
      );
    }

    const filtered = telegramData.result.filter((update) => {
      const message = getTelegramMessage(update);
      const text = getTelegramText(message);
      return Boolean(text) && matchesChat(message, String(chatId), botUsername);
    });
    const availableChats = collectChatDiagnostics(telegramData.result);

    const analyzed: AnalyzeResponse[] = [];
    const errors: string[] = [];
    for (const update of filtered) {
      const message = getTelegramMessage(update);
      const text = getTelegramText(message);
      if (!text) continue;
      try {
        const result = await analyzeMessage(text);
        analyzed.push(result);
      } catch (err) {
        errors.push(err instanceof Error ? err.message : "Failed to analyze a message.");
      }
    }

    const nextOffset =
      telegramData.result.length > 0
        ? Math.max(...telegramData.result.map((update) => update.update_id)) + 1
        : offset || null;

    return NextResponse.json({
      fetched: telegramData.result.length,
      matchedCount: filtered.length,
      analyzedCount: analyzed.length,
      analyzed,
      availableChats,
      errors,
      nextOffset,
    });
  } catch (error) {
    console.error("Telegram fetch error:", error);
    return NextResponse.json({ error: "Failed to fetch Telegram messages." }, { status: 500 });
  }
}
