import { google } from "googleapis";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const envPath = path.resolve(process.cwd(), ".env.local");
if (fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, "utf-8");
  for (const line of content.split(/\r?\n/)) {
    if (!line || line.trim().startsWith("#") || !line.includes("=")) continue;
    const [rawKey, ...rest] = line.split("=");
    const key = rawKey.trim();
    const value = rest.join("=").trim();
    if (key && value && !process.env[key]) {
      process.env[key] = value;
    }
  }
}

const CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error("Missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET in environment.");
  process.exit(1);
}

const PORT = 8899;
const REDIRECT_URI = `http://localhost:${PORT}`;
const SCOPES = ["https://www.googleapis.com/auth/gmail.readonly"];

const oauth2Client = new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);

const authUrl = oauth2Client.generateAuthUrl({
  access_type: "offline",
  scope: SCOPES,
  prompt: "consent",
});

console.log("Open this URL in your browser to authorize Gmail access:");
console.log(authUrl);
console.log("");
console.log("Waiting for OAuth response on", REDIRECT_URI);

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "", REDIRECT_URI);
    const code = url.searchParams.get("code");
    if (!code) {
      res.writeHead(400, { "Content-Type": "text/plain" });
      res.end("Missing code parameter.");
      return;
    }

    const { tokens } = await oauth2Client.getToken(code);
    const refreshToken = tokens.refresh_token;

    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("Authorization complete. You can close this tab now.");

    if (!refreshToken) {
      console.error("No refresh token returned. Try again with prompt=consent.");
    } else {
      console.log("\nYour GMAIL_REFRESH_TOKEN:\n");
      console.log(refreshToken);
      console.log("\nAdd it to .env.local as GMAIL_REFRESH_TOKEN=");
    }
  } catch (error) {
    console.error("Failed to exchange code for tokens:", error);
  } finally {
    server.close(() => {
      process.exit(0);
    });
  }
});

server.listen(PORT);
