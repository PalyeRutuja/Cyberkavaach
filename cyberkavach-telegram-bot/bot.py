from telegram import Update
from telegram.ext import ApplicationBuilder, MessageHandler, filters, ContextTypes
import asyncio
import json
import os
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from dotenv import load_dotenv

# Load .env file
load_dotenv(".env.local")

# Get token and backend URL from env
TOKEN = os.getenv("TOKEN")
BACKEND_URL = (os.getenv("BACKEND_URL") or "http://localhost:8000").rstrip("/")
ANALYZE_URL = f"{BACKEND_URL}/analyze/"


def _post_analyze(message: str) -> dict:
    payload = json.dumps({"message": message, "source": "telegram"}).encode("utf-8")
    request = Request(
        ANALYZE_URL,
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urlopen(request, timeout=10) as response:
        return json.loads(response.read().decode("utf-8"))


async def analyze_message(message: str) -> dict:
    return await asyncio.to_thread(_post_analyze, message)

async def handle_message(update: Update, context: ContextTypes.DEFAULT_TYPE):
    if not update.message or not update.message.text:
        return

    user_message = update.message.text.strip()
    if not user_message:
        await update.message.reply_text("Please send a text message to analyze.")
        return

    try:
        result = await analyze_message(user_message)
        risk_score = result.get("risk_score", "N/A")
        category = result.get("category", "unknown")
        recommendation = result.get("recommendation", "")
        reply = (
            "CyberKavach analysis complete.\n"
            f"Risk score: {risk_score}/100\n"
            f"Category: {category}\n"
            f"Recommendation: {recommendation}"
        )
        await update.message.reply_text(reply)
    except (HTTPError, URLError, TimeoutError) as exc:
        await update.message.reply_text(
            "CyberKavach could not reach the analyzer service. Please try again later."
        )
        print(f"Analyze request failed: {exc}")
    except Exception as exc:
        await update.message.reply_text("An unexpected error occurred while analyzing the message.")
        print(f"Analyze request failed: {exc}")

app = ApplicationBuilder().token(TOKEN).build()

app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, handle_message))

print("CyberKavach Bot Running...")

app.run_polling()
