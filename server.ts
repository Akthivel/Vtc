import "dotenv/config";
import express from "express";
import type { Request, Response } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const apiKey = process.env.GEMINI_API_KEY;

const ai = new GoogleGenAI({
  apiKey,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Speech generation (speechMetadata and speechConfig) requires v1beta on @google/genai >= 3.0.0
const ttsAi = new GoogleGenAI({
  apiKey,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const ALLOWED_VOICES = new Set(["Puck", "Charon", "Kore", "Fenrir", "Zephyr"]);
const ALLOWED_MODELS = new Set(["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"]);

interface DialogueTurnInput {
  speaker: string;
  voice: string;
  style: string;
  text: string;
}

function sanitizeSpokenText(rawText: string, cleanEmojis: boolean): { spokenText: string; emojiCue: string } {
  let emojiCue = "";
  if (rawText.includes("😎")) {
    emojiCue = "confident, playful swagger";
  } else if (rawText.includes("😂") || rawText.includes("🤣")) {
    emojiCue = "warm, cheerful laughter";
  } else if (rawText.includes("🔥")) {
    emojiCue = "high-energy, hyped delivery";
  }

  let spokenText = rawText.trim();
  if (cleanEmojis) {
    spokenText = spokenText
      .replace(/\p{Extended_Pictographic}/gu, " ")
      .replace(/\uFE0F/gu, "")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\s+([!?,.;:])/g, "$1")
      .trim();
  }

  return { spokenText, emojiCue };
}

function extractErrorDetails(err: unknown): { status: number; message: string } {
  if (err && typeof err === "object") {
    const record = err as Record<string, unknown>;
    const rawStatus = typeof record.status === "number" ? record.status : 500;
    const message =
      typeof record.message === "string"
        ? record.message
        : "Voice generation request failed.";
    if (message.includes("API_KEY_INVALID") || message.includes("PERMISSION_DENIED") || rawStatus === 403) {
      return {
        status: 403,
        message: "Gemini API key permission denied or invalid. Please verify your API key in Settings > Secrets.",
      };
    }
    if (message.includes("RESOURCE_EXHAUSTED") || rawStatus === 429) {
      return {
        status: 429,
        message: "Rate limit or quota reached for voice generation. Please wait a moment and try again.",
      };
    }
    return { status: rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500, message };
  }
  return { status: 500, message: "Unexpected error during voice generation." };
}

async function generateWithRetry<T>(fn: () => Promise<T>, retries = 1): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const { status } = extractErrorDetails(err);
      if (status >= 400 && status < 500 && status !== 429) {
        throw err;
      }
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
      }
    }
  }
  throw lastError;
}

const app = express();
app.use(express.json({ limit: "2mb" }));

app.post("/api/tts", async (req: Request, res: Response) => {
  if (!apiKey) {
    res.status(500).json({
      error: "GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.",
    });
    return;
  }

  try {
    const body = req.body as Record<string, unknown>;
    const mode = body.mode === "dialogue" ? "dialogue" : "single";
    const requestedModel = typeof body.model === "string" && ALLOWED_MODELS.has(body.model)
      ? body.model
      : "gemini-3.8-flash-tts";
    const cleanEmojis = body.cleanEmojis !== false;

    if (mode === "dialogue") {
      const rawDialogue = Array.isArray(body.dialogue) ? (body.dialogue as DialogueTurnInput[]) : [];
      if (rawDialogue.length !== 2) {
        res.status(400).json({ error: "Dual dialogue mode requires exactly 2 speakers." });
        return;
      }

      const [turnA, turnB] = rawDialogue;
      const speakerAName = (turnA.speaker || "டக்கு").trim().slice(0, 40) || "Speaker 1";
      const speakerBName = (turnB.speaker || "நண்பன்").trim().slice(0, 40) || "Speaker 2";
      const finalSpeakerBName =
        speakerBName === speakerAName ? `${speakerBName} 2` : speakerBName;

      const voiceA = ALLOWED_VOICES.has(turnA.voice) ? turnA.voice : "Puck";
      const voiceB = ALLOWED_VOICES.has(turnB.voice) ? turnB.voice : "Kore";

      const cleanA = sanitizeSpokenText(String(turnA.text || ""), cleanEmojis);
      const cleanB = sanitizeSpokenText(String(turnB.text || ""), cleanEmojis);

      if (!cleanA.spokenText || !cleanB.spokenText) {
        res.status(400).json({ error: "Both speakers must have dialogue text to generate." });
        return;
      }

      const styleA = [turnA.style?.trim(), cleanA.emojiCue].filter(Boolean).join(", ");
      const styleB = [turnB.style?.trim(), cleanB.emojiCue].filter(Boolean).join(", ");

      const response = await generateWithRetry(() =>
        ttsAi.models.generateContent({
          model: "gemini-3.8-flash-tts",
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: `${speakerAName}: ${cleanA.spokenText}`,
                  speechMetadata: {
                    speaker: speakerAName,
                    ...(styleA ? { style: styleA } : {}),
                  },
                },
                {
                  text: `${finalSpeakerBName}: ${cleanB.spokenText}`,
                  speechMetadata: {
                    speaker: finalSpeakerBName,
                    ...(styleB ? { style: styleB } : {}),
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              multiSpeakerVoiceConfig: {
                speakerVoiceConfigs: [
                  {
                    speaker: speakerAName,
                    voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceA } },
                  },
                  {
                    speaker: finalSpeakerBName,
                    voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceB } },
                  },
                ],
              },
            },
          },
        })
      );

      const parts = response.candidates?.[0]?.content?.parts ?? [];
      const audioPart = parts.find((p) => p.inlineData?.data);
      const audioBase64 = audioPart?.inlineData?.data;
      const mimeType = audioPart?.inlineData?.mimeType || "audio/wav";

      if (!audioBase64) {
        res.status(502).json({ error: "The speech model did not return audio data. Try adjusting the script or cues." });
        return;
      }

      const wavBuffer = Buffer.from(audioBase64, "base64");
      res.json({
        audioBase64,
        mimeType,
        spokenText: `${speakerAName}: ${cleanA.spokenText}\n${finalSpeakerBName}: ${cleanB.spokenText}`,
        appliedStyle: [styleA, styleB].filter(Boolean).join(" / "),
        model: "gemini-3.8-flash-tts",
        byteLength: wavBuffer.byteLength,
      });
      return;
    }

    // Single-speaker mode
    const rawText = typeof body.text === "string" ? body.text : "";
    const voiceName = typeof body.voiceName === "string" && ALLOWED_VOICES.has(body.voiceName)
      ? body.voiceName
      : "Puck";
    const userStyle = typeof body.style === "string" ? body.style.trim() : "";

    const { spokenText, emojiCue } = sanitizeSpokenText(rawText, cleanEmojis);
    if (!spokenText) {
      res.status(400).json({ error: "Please enter a Tamil or multilingual script before generating voice-over." });
      return;
    }
    if (spokenText.length > 2500) {
      res.status(400).json({ error: "Script is too long for a single take (max 2,500 characters)." });
      return;
    }

    const appliedStyle = [
      userStyle || "Natural, expressive Tamil creator voice-over with crisp pronunciation",
      emojiCue && !userStyle.toLowerCase().includes("swagger") ? emojiCue : "",
    ]
      .filter(Boolean)
      .join(", ");

    // Use gemini-3.8-flash-tts automatically if vocal burst / backchanneling tags are used
    const usesExpressiveCues = /<(laugh|breath|gasp|sigh)>|\|(yeah|mhm)\|/i.test(spokenText);
    const activeModel = usesExpressiveCues ? "gemini-3.8-flash-tts" : requestedModel;

    const response = await generateWithRetry(() =>
      ttsAi.models.generateContent({
        model: activeModel,
        contents: [
          {
            role: "user",
            parts: [
              {
                text: spokenText,
                speechMetadata: {
                  style: appliedStyle,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      })
    );

    const parts = response.candidates?.[0]?.content?.parts ?? [];
    const audioPart = parts.find((p) => p.inlineData?.data);
    const audioBase64 = audioPart?.inlineData?.data;
    const mimeType = audioPart?.inlineData?.mimeType || "audio/wav";

    if (!audioBase64) {
      res.status(502).json({ error: "No audio bytes were returned by the speech synthesizer. Please try again." });
      return;
    }

    const wavBuffer = Buffer.from(audioBase64, "base64");
    res.json({
      audioBase64,
      mimeType,
      spokenText,
      appliedStyle,
      model: activeModel,
      byteLength: wavBuffer.byteLength,
    });
  } catch (err) {
    console.error("TTS generation error:", err);
    const { status, message } = extractErrorDetails(err);
    res.status(status).json({ error: message });
  }
});

app.post("/api/script/polish", async (req: Request, res: Response) => {
  if (!apiKey) {
    res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server." });
    return;
  }

  try {
    const body = req.body as Record<string, unknown>;
    const rawScript = typeof body.text === "string" ? body.text.trim() : "";
    if (!rawScript) {
      res.status(400).json({ error: "Script text is required." });
      return;
    }

    const response = await generateWithRetry(() =>
      ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: `Original Tamil creator script: "${rawScript}"

Create 3 distinct Tamil voice-over delivery variations tailored for a charismatic Tamil creator (like "உங்க டக்கு" introducing "அழகிகள் உலகம் பார்ட் 2").
Keep the Tamil natural, spoken/colloquial (பேச்சுத் தமிழ்), punchy, and authentic—never stiff textbook Tamil.
You may optionally weave in subtle expressive audio cues like <breath> or <laugh> where natural for voice synthesis.`,
        config: {
          systemInstruction:
            "You are a Tamil YouTube & Reels voice-over director. Return exactly 3 short, natural spoken Tamil variations with matching English delivery style directions for a TTS voice director.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: {
                  type: Type.STRING,
                  description: "Short 2-3 word label like Mass Reel Hook or Chill Comedy Intro",
                },
                deliveryStyle: {
                  type: Type.STRING,
                  description: "Short English TTS voice style prompt (max 15 words)",
                },
                script: {
                  type: Type.STRING,
                  description: "Natural spoken Tamil script ready for voice-over",
                },
              },
              required: ["title", "deliveryStyle", "script"],
            },
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? "[]").trim());
    res.json({ variations: Array.isArray(parsed) ? parsed : [] });
  } catch (err) {
    console.error("Script polish error:", err);
    const { status, message } = extractErrorDetails(err);
    res.status(status).json({ error: message });
  }
});

async function startServer() {
  const port = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*splat}", (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, "index.html");
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send("Build artifacts not found. Run npm run build first.");
      }
    });
  }

  app.listen(port, "0.0.0.0", () => {
    console.log(`Kural Studio server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
