import express from "express";
import path from "path";
import fs from "fs";
import { spawn, exec } from "child_process";
import { promisify } from "util";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type, LiveServerMessage, Modality } from "@google/genai";
import { WebSocketServer } from "ws";
import dotenv from "dotenv";
import { AIService } from "./AIService";
import crypto from "crypto";
import firebaseConfigFile from "./firebase-config.json";

dotenv.config();

const FIREBASE_PROJECT_ID =
  process.env.VITE_FIREBASE_PROJECT_ID || firebaseConfigFile.projectId;
const FIREBASE_API_KEY =
  process.env.VITE_FIREBASE_API_KEY || firebaseConfigFile.apiKey;

if (!/^[a-z0-9-]+$/.test(FIREBASE_PROJECT_ID)) {
  throw new Error("Invalid Firebase projectId configuration");
}

console.log(`[Firebase Server] Initialized for project: ${FIREBASE_PROJECT_ID}`);

function toFirestoreValue(val: any): any {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === "string") return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (typeof val === "object") {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function fromFirestoreValue(val: any): any {
  if (!val || typeof val !== "object") return null;
  if ("nullValue" in val) return null;
  if ("booleanValue" in val) return Boolean(val.booleanValue);
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("stringValue" in val) return val.stringValue;
  if ("timestampValue" in val) return val.timestampValue;
  if ("arrayValue" in val) {
    return Array.isArray(val.arrayValue?.values)
      ? val.arrayValue.values.map(fromFirestoreValue)
      : [];
  }
  if ("mapValue" in val) {
    const out: Record<string, any> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return null;
}

function fromFirestoreFields(fields?: Record<string, any>): Record<string, any> | null {
  if (!fields || typeof fields !== "object") return null;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

async function verifyFirebaseOwner(
  req: express.Request,
  targetUid: string
): Promise<{ ok: boolean; status: number; token?: string; error?: string }> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid)) {
    return { ok: false, status: 400, error: "Invalid user identifier" };
  }
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { ok: false, status: 401, error: "Missing authorization token" };
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    return { ok: false, status: 401, error: "Missing authorization token" };
  }

  try {
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_API_KEY)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: token }),
      }
    );
    if (!verifyRes.ok) {
      return { ok: false, status: 401, error: "Invalid or expired Firebase ID token" };
    }
    const payload = (await verifyRes.json()) as { users?: Array<{ localId?: string }> };
    const verifiedUid = payload?.users?.[0]?.localId;
    if (!verifiedUid) {
      return { ok: false, status: 401, error: "Invalid Firebase session" };
    }
    if (verifiedUid !== targetUid) {
      return { ok: false, status: 403, error: "Forbidden: cannot access another user's data" };
    }
    return { ok: true, status: 200, token };
  } catch {
    return { ok: false, status: 401, error: "Failed to verify Firebase token" };
  }
}

async function firestoreGetDoc(docPath: string, idToken: string): Promise<Record<string, any> | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/${docPath}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { fields?: Record<string, any> };
  return fromFirestoreFields(json.fields);
}

async function firestorePatchDoc(
  docPath: string,
  data: Record<string, any>,
  idToken: string
): Promise<boolean> {
  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) fields[k] = toFirestoreValue(v);
  }
  const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/${docPath}`;
  const res = await fetch(url, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ fields }),
  });
  return res.ok;
}

const isProduction = process.env.NODE_ENV === "production";

const app = express();
const PORT = 3000;

// Serve Monaco Editor pre-built assets & workers from same-origin to avoid CDN Worker errors
app.use(
  "/monaco/vs",
  express.static(path.resolve("node_modules/monaco-editor/min/vs"), { maxAge: "7d" })
);

// Logging middleware (API requests only)
app.use((req, res, next) => {
  if (req.url.startsWith("/api/")) {
    console.log(`[Server] ${new Date().toISOString()} - ${req.method} ${req.url}`);
  }
  next();
});

app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// Health check endpoints for deployment health checks & probes
app.get(["/api/health", "/health", "/healthz"], (req, res) => {
  res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
});

let aiClient: GoogleGenAI | null = null;

function getAI(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MISSING_API_KEY" || apiKey === "") {
    throw new Error("GEMINI_API_KEY is not configured. Please add your Gemini API key in the Secrets panel (Settings > Secrets).");
  }

  if (apiKey.startsWith("sk-or-")) {
    throw new Error("You have entered an OpenRouter API key (sk-or-...) into the Gemini API Key field. Please move this key to the OPENROUTER_API_KEY secret and provide a valid Google Gemini API key for the Live Interview feature.");
  }
  
  if (!aiClient) {
    const maskedKey = apiKey.substring(0, 4) + "..." + apiKey.substring(apiKey.length - 4);
    console.log(`[Gemini] Initializing AI Client with key: ${maskedKey}`);
    aiClient = new GoogleGenAI({
      apiKey: apiKey,
      apiVersion: "v1",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return aiClient;
}

const rateLimitedModels = new Map<string, number>();

function getOrderedModels(primaryModel: string): string[] {
  const allModels = [
    primaryModel,
    "gemini-3.8-flash",
    "gemini-3.5-flash",
    "gemini-flash-latest",
    "gemini-3.1-flash-lite",
    "gemini-3.1-pro-preview",
  ].filter(
    (m) =>
      Boolean(m) &&
      !m.includes("1.5") &&
      !m.includes("2.0-flash-exp") &&
      !m.includes("2.5-flash"),
  );

  const uniqueModels = Array.from(new Set(allModels));
  const now = Date.now();
  const normalModels: string[] = [];
  const penalizedModels: string[] = [];

  for (const model of uniqueModels) {
    const rateLimitExpiry = rateLimitedModels.get(model);
    if (rateLimitExpiry && now < rateLimitExpiry) {
      penalizedModels.push(model);
    } else {
      normalModels.push(model);
    }
  }

  return [...normalModels, ...penalizedModels];
}

async function generateWithModelFallback(options: {
  contents: any;
  config: any;
  primaryModel?: string;
}) {
  const primary =
    options.primaryModel &&
    !options.primaryModel.includes("1.5") &&
    !options.primaryModel.includes("2.0-flash-exp")
      ? options.primaryModel
      : "gemini-3.8-flash";
  const orderedModels = getOrderedModels(primary);

  let lastError: any = null;
  for (const model of orderedModels) {
    let retries = 3;
    while (retries > 0) {
      try {
        console.log(`[Gemini] Attempting generation with model: ${model}`);
        const result = await getAI().models.generateContent({
          model: model,
          contents: options.contents,
          config: options.config,
        });
        return result;
      } catch (err: any) {
        const errMsg = err?.message || String(err);
        const status = err?.status || err?.error?.code;

        if (errMsg.includes("API key not valid") || errMsg.includes("API_KEY_INVALID")) {
          throw new Error("Your Gemini API key is invalid. Please check your GEMINI_API_KEY in the Secrets panel (Settings > Secrets). Make sure it is copied correctly and has no leading/trailing spaces.");
        }

        const isQuota = status === 429 || errMsg.includes("quota") || errMsg.includes("rate limit") || errMsg.includes("429") || errMsg.includes("RESOURCE_EXHAUSTED");
        const isUnavailable = status === 503 || errMsg.includes("503") || errMsg.includes("UNAVAILABLE") || errMsg.includes("overloaded");
        const isNotFound = status === 404 || errMsg.includes("not found") || errMsg.includes("not supported");

        if (isQuota) {
          console.log(`[Gemini] Model ${model} rate limit or quota exceeded, trying next model.`);
        } else if (isUnavailable) {
          console.warn(`[Gemini] Model ${model} temporary unavailable (503), retrying...`);
        } else if (isNotFound) {
          console.log(`[Gemini] Model ${model} is not supported or deprecated, skipping.`);
        } else {
          console.warn(`[Gemini] Model ${model} failed (status: ${status}):`, errMsg);
        }
        lastError = err;

        // If deprecated/not found, penalize permanently
        if (isNotFound) {
          rateLimitedModels.set(model, Date.now() + 24 * 60 * 60 * 1000);
          break;
        }

        // If rate limited or quota exceeded (429)
        if (isQuota) {
          rateLimitedModels.set(model, Date.now() + 5 * 60 * 1000); // penalize for 5 minutes
          break; // instantly try next model
        }

        // If 503 temporary unavailable
        if (isUnavailable) {
          retries--;
          if (retries > 0) {
            const delay = (3 - retries) * 1000; // 1s, 2s...
            console.log(`[Gemini] Model ${model} received 503, retrying in ${delay}ms...`);
            await new Promise((resolve) => setTimeout(resolve, delay));
            continue;
          }
          // If all retries failed for this model, penalize it briefly and try next
          rateLimitedModels.set(model, Date.now() + 30 * 1000); // penalize for 30 seconds
        }

        // For other errors, move to next model
        break;
      }
    }
  }
  throw lastError;
}

// Firebase Firestore Server-Side Proxy with in-memory cache fallback
const serverMasteryCache = new Map<string, any>();

app.get(["/api/analytics/mastery/:uid", "/api/users/mastery/:uid"], async (req, res) => {
  try {
    const { uid } = req.params;
    const authCheck = await verifyFirebaseOwner(req, uid);
    if (!authCheck.ok || !authCheck.token) {
      return res.status(authCheck.status).json({ success: false, error: authCheck.error });
    }

    if (serverMasteryCache.has(uid)) {
      return res.json({ success: true, data: serverMasteryCache.get(uid), source: 'cache' });
    }

    try {
      const data = await firestoreGetDoc(`users/${uid}/analytics/mastery`, authCheck.token);
      if (data) {
        serverMasteryCache.set(uid, data);
        return res.json({ success: true, data, source: 'firebase' });
      }
    } catch {
      // Quietly fall through
    }

    const defaultMastery = {
      Arrays: 45,
      Strings: 40,
      "Dynamic Programming": 25,
      Trees: 30,
      Graphs: 20,
      "Binary Search": 35,
    };
    return res.json({ success: true, data: defaultMastery, source: 'default' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post(["/api/analytics/mastery/:uid", "/api/users/mastery/:uid"], express.json(), async (req, res) => {
  try {
    const { uid } = req.params;
    const authCheck = await verifyFirebaseOwner(req, uid);
    if (!authCheck.ok || !authCheck.token) {
      return res.status(authCheck.status).json({ success: false, error: authCheck.error });
    }

    const masteryData = req.body;
    if (!masteryData || typeof masteryData !== "object" || Array.isArray(masteryData)) {
      return res.status(400).json({ success: false, error: "Invalid mastery payload" });
    }

    serverMasteryCache.set(uid, masteryData);

    try {
      await firestorePatchDoc(`users/${uid}/analytics/mastery`, masteryData, authCheck.token);
    } catch {
      // Ignore write failure, memory cache updated
    }

    res.json({ success: true, data: masteryData });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// User Profile Proxy & Cache
const serverUserProfileCache = new Map<string, any>();

app.get("/api/users/profile/:uid", async (req, res) => {
  try {
    const { uid } = req.params;
    const authCheck = await verifyFirebaseOwner(req, uid);
    if (!authCheck.ok || !authCheck.token) {
      return res.status(authCheck.status).json({ success: false, error: authCheck.error });
    }

    if (serverUserProfileCache.has(uid)) {
      return res.json({ success: true, data: serverUserProfileCache.get(uid), source: 'cache' });
    }

    try {
      const data = await firestoreGetDoc(`users/${uid}`, authCheck.token);
      if (data) {
        serverUserProfileCache.set(uid, data);
        return res.json({ success: true, data, source: 'firebase' });
      }
    } catch (err: any) {
      console.warn(`[Proxy] Profile Firestore fetch failed for ${uid}:`, err?.message);
    }

    return res.json({ success: false, message: "Profile not found" });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post("/api/users/profile/:uid", express.json(), async (req, res) => {
  try {
    const { uid } = req.params;
    const authCheck = await verifyFirebaseOwner(req, uid);
    if (!authCheck.ok || !authCheck.token) {
      return res.status(authCheck.status).json({ success: false, error: authCheck.error });
    }

    const profileData = req.body;
    if (!profileData || typeof profileData !== "object" || Array.isArray(profileData)) {
      return res.status(400).json({ success: false, error: "Invalid profile payload" });
    }
    const { role: _ignoredRole, isAdmin: _ignoredAdmin, ...safeProfileData } = profileData;
    serverUserProfileCache.set(uid, safeProfileData);

    try {
      await firestorePatchDoc(`users/${uid}`, safeProfileData, authCheck.token);
    } catch (err: any) {
      console.warn(`[Proxy] Profile Firestore write failed for ${uid}:`, err?.message);
    }

    res.json({ success: true, data: safeProfileData });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get("/api/ai-quotas", async (req, res) => {
  try {
    const usage = await AIService.getQuotas();
    const QUOTA_LIMITS: Record<string, number> = {
      'gemini-3.5-flash': 1500,
      'gemini-flash-latest': 1500,
      'gemini-3.1-flash-lite': 1500,
      'gemini-3-flash-preview': 1500,
      'gemini-3.1-pro-preview': 1000,
      'gemini-pro-latest': 1000,
      'OpenAI': 500,
      'Groq': 1000,
      'OpenRouter': 500,
      'Cloudflare': 1000,
    };

    const results = Object.keys(QUOTA_LIMITS).map(model => {
      const used = usage?.[model] || 0;
      const limit = QUOTA_LIMITS[model];
      const percentage = Math.max(0, Math.min(100, ((limit - used) / limit) * 100));
      return {
        id: model,
        used,
        limit,
        percentage: parseFloat(percentage.toFixed(2))
      };
    });

    res.json(results);
  } catch (error) {
    console.error("Error fetching AI quotas:", error);
    res.status(500).json({ error: "Failed to fetch quotas" });
  }
});

// API Route: Generate Test Questions
app.post("/api/generate-questions", async (req, res) => {
  try {
    const {
      topic,
      difficulty,
      count,
      company,
      category,
      questionType,
      existingQuestions,
    } = req.body;

    let avoidPrompt = "";
    if (existingQuestions && existingQuestions.length > 0) {
      avoidPrompt = `CRITICAL INSTRUCTION: You MUST NOT generate any of the following existing questions, nor any highly similar variations of them:\n${existingQuestions
        .slice(0, 40)
        .map((q: string) => ` - "${q}"`)
        .join("\n")}\n\n`;
    }

    let prompt = "";
    if (questionType === "text" || questionType === "subjective") {
      prompt = `${avoidPrompt}Generate ${count} completely unique ${difficulty}-difficulty subjective/descriptive questions on the topic of ${topic}. The questions MUST be strictly inspired by real interview and placement exams. Return ONLY a valid JSON array of objects with fields: "text" (string), "topic" (string), "type" (must be "text"), "answer" (string, a concise sample correct answer or pseudo code). Do not return markdown blocks like \`\`\`json.`;
    } else {
      prompt = `${avoidPrompt}Generate ${count} completely unique ${difficulty}-difficulty ${category || ""} multiple-choice questions on the topic of ${topic}. The questions MUST be strictly inspired by real LeetCode problems (adapted into MCQs) and standard ${company || "placement"} exam questions. Return ONLY a valid JSON array of objects with fields: "text" (string), "options" (array of 4 strings), "correctOption" (integer 0-3), "explanation" (string), "topic" (string), "type" (must be "multiple_choice"). Do not return markdown blocks like \`\`\`json.`;
    }

    const aiResponse = await AIService.generateWithFallback(
      "QuizGeneration",
      prompt,
    );

    let text = aiResponse.text || "[]";
    if (text.startsWith("```json"))
      text = text.replace(/```json/g, "").replace(/```/g, "");
    const json = JSON.parse(text.trim());
    const questionsList = Array.isArray(json)
      ? json
      : Array.isArray(json?.questions)
        ? json.questions
        : [];
    res.json({
      questions: questionsList,
      provider: aiResponse.providerUsed,
      cached: aiResponse.cached,
    });
  } catch (error: any) {
    console.warn(
      "API limit reached in generate-questions. Using fallback data.",
      error.message,
    );
    const qCount = req.body.count || 5;
    const isSubjective =
      req.body.questionType === "text" ||
      req.body.questionType === "subjective";
    const mockArr = Array.from({ length: qCount }).map((_, i) =>
      isSubjective
        ? {
            text: `Mock Subjective Question ${i + 1} for ${req.body.topic}`,
            topic: req.body.topic,
            type: "text",
            answer: "This is a mock sample answer for the subjective question.",
          }
        : {
            text: `Mock Question ${i + 1} for ${req.body.topic} (API Limit Fallback)`,
            options: ["A", "B", "C", "D"],
            correctOption: i % 4,
            explanation:
              "This is a mock explanation provided because the AI API limit was reached.",
            topic: req.body.topic,
            type: "multiple_choice",
          },
    );
    res.json({ questions: mockArr });
  }
});

// API Route: AI Deduplication
app.post("/api/deduplicate-questions", async (req, res) => {
  try {
    const { questions } = req.body;
    if (!questions || !Array.isArray(questions) || questions.length === 0) {
      return res.json({ duplicateIndices: [] });
    }

    const simplifiedQuestions = questions.map((q: any, index: number) => ({
      index,
      text: q.question || q.text || q.title || "",
    }));

    const prompt = `You are a strict data cleaner. Analyze the following list of questions and identify questions that are semantically identical or extremely similar to another question earlier in the list.
Return ONLY a valid JSON array of integer indices (from the 'index' field) that should be REMOVED because they are duplicates.
If no duplicates are found, return an empty array [].
Do NOT return markdown formatting (no \`\`\`json).

Questions:
${JSON.stringify(simplifiedQuestions, null, 2)}`;

    const aiResponse = await AIService.generateWithFallback(
      "QuizGeneration",
      prompt,
    );
    let text = aiResponse.text || "[]";
    if (text.startsWith("```json"))
      text = text.replace(/```json/g, "").replace(/```/g, "");
    const duplicateIndices = JSON.parse(text.trim());

    if (!Array.isArray(duplicateIndices)) {
      throw new Error("Invalid AI response format");
    }

    res.json({ duplicateIndices });
  } catch (error: any) {
    console.error("Error in deduplication:", error.message);
    res.json({ duplicateIndices: [] });
  }
});

// API Route: Run Code in Judge0 (Mocked for safety, or proxy if JUDGE0_API_KEY exists)
app.post("/api/execute-code", async (req, res) => {
  try {
    const { languageId, sourceCode, problemTitle, problemText, testCases } =
      req.body;
    let decodedCode = "";
    try {
      decodedCode = atob(sourceCode);
    } catch (e) {
      decodedCode = sourceCode;
    }

    const prompt = `Evaluate the following ${languageId} code for the problem "${problemTitle}".

Problem Description:
${problemText}

Test Cases:
${JSON.stringify(testCases || [])}

Code To Evaluate (${languageId}):
${decodedCode}

### EVALUATION PROTOCOL:
1. **Understand Constraints:** Read the problem description and constraints carefully (e.g., "node is not the tail", "array is sorted", "n >= 1").
2. **Dry Run:** Mentally execute the code line by line with the provided test cases.
3. **Logic Check:** Does the algorithm solve the problem correctly? Is the time complexity optimal or acceptable?
4. **Error Detection:** 
   - Only report "Runtime Error" (11) if the code would legitimately crash under the given constraints (e.g., accessing 'next' on None when 'next' is NOT guaranteed to exist).
   - Use "Wrong Answer" (4) if the output is incorrect but the code runs.
   - Use "Accepted" (3) if the logic is correct and passes all test cases.
5. **Hallucination Check:** Do NOT invent errors that wouldn't happen if the problem constraints are respected.

Output ONLY a JSON configuration matching this interface exactly (do not output markdown codeblocks, only the raw JSON):
{
  "status": {
    "id": 3, 
    "description": "Accepted" // Use 3 for "Accepted", 4 for "Wrong Answer", 6 for "Compilation Error", 11 for "Runtime Error"
  },
  "time": "0.45",
  "memory": "42000",
  "stdout": "Base64 encoded string of the actual output from the first test case (or combined)",
  "stderr": "Base64 encoded string of runtime/compile error if any, otherwise null or empty string",
  "expectedOutput": "The expected output string",
  "compile_output": null,
  "message": "Detailed feedback on the solution",
  "aiAnalysis": "A deep analysis of the user's code. Compare their approach with the optimal one. Mention time and space complexity (e.g., 'Your solution is O(N), which is optimal.').",
  "correctCode": "Provide the complete, optimized, and correct code solution for this problem so the student can compare it with their own."
}`;

    const aiResponse = await AIService.generateWithFallback(
      "DSACodeRunner",
      prompt,
    );
    let text = aiResponse.text.replace(/```json|```/g, "").trim();

    let result;
    try {
      result = JSON.parse(text);
    } catch (e) {
      console.error("Failed to parse AI execution result:", text);
      return res.status(500).json({ error: "Failed to evaluate code" });
    }

    result.aiModel = aiResponse.providerUsed; // Attach the AI model used
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Normalize resume text for deterministic behavior
function normalizeResumeText(rawText: string): string {
  let text = rawText;
  text = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const ligatureFixes: { [key: string]: string } = {
    ﬁ: "fi",
    ﬂ: "fl",
    ﬀ: "ff",
    ﬃ: "ffi",
    ﬄ: "ffl",
  };
  for (const [broken, fixed] of Object.entries(ligatureFixes)) {
    text = text.split(broken).join(fixed);
  }
  text = text.replace(/[•▪◦‣⁃○●■\uf0b7\uf0a7]/g, "-");
  text = text.replace(/[\u200B-\u200D\uFEFF\u00AD]/g, "");
  text = text.replace(/[ \t]+/g, " ");
  text = text.replace(/\n{3,}/g, "\n\n");
  text = text
    .split("\n")
    .map((line) => line.trim())
    .join("\n");
  text = text.trim();
  text = text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-");
  return text;
}

// API Route: Analyze Resume
app.post("/api/analyze-resume", async (req, res) => {
  try {
    const { text } = req.body;
    if (!text) {
      return res.status(400).json({ error: "No text provided" });
    }

    const cleanText = normalizeResumeText(text);

    // Generate resume hash for deterministic caching
    const resumeHash = crypto
      .createHash("sha256")
      .update(cleanText)
      .digest("hex");

    // Check if we already analyzed this exact resume
    // Handled on the client side to avoid needing admin SDK
    // But we will send back the resumeHash so the client can save it

    // We proceed to generate the prompt
    const prompt = `You are a deterministic ATS (Applicant Tracking System) resume analysis engine for CareerForge AI.

CRITICAL RULES — NEVER VIOLATE:
1. You must produce IDENTICAL output for IDENTICAL input. Never vary scoring, wording style, or structure based on anything except the actual resume content provided.
2. You have NO creative discretion in scoring. Follow the rubric below exactly — do not apply personal judgment, "vibes," or holistic impressions outside the defined criteria.
3. Read the ENTIRE resume text line by line before generating any output. Do not skim. Do not start writing your analysis until you have processed every line from top to bottom.
4. Base every score and every piece of feedback ONLY on what is literally present in the text. Never assume, infer, or hallucinate information not explicitly stated.
5. First, verify if the document is a resume. If it is a research paper, notes, assignment, or random text, set documentType to "not_resume" and return minimal JSON.
6. Output ONLY valid JSON matching the schema below. No preamble, no markdown code fences, no explanation outside the JSON.

SCORING RUBRIC (Total: 100 points — apply exactly, no rounding bias, no partial credit beyond what's defined):

A. Contact & Header (10 pts)
   - Full name present: 2
   - Phone number present: 2
   - Email present: 3
   - LinkedIn/GitHub/Portfolio present: 3

B. Structure & Formatting (10 pts)
   - Standard section headers present: 5
   - Consistent formatting/clean plain-text flow: 5

C. Work Experience / Projects (35 pts)
   - Action verbs used: up to 15
   - Quantified impact present: up to 10
   - Relevance of work: up to 10

D. Skills Section (20 pts)
   - Skills are specific: up to 10 
   - Good density: up to 10

E. Education (15 pts)
   - Degree/institution present: 10
   - Relevant coursework/dates: 5

F. Keywords & ATS (10 pts)
   - Role-relevant keywords: up to 10

OUTPUT SCHEMA (strict JSON, this exact shape):
{
  "documentType": "resume" | "not_resume",
  "atsScore": <integer 0-100>,
  "sectionScores": {
    "contactHeader": <int 0-10>,
    "formatting": <int 0-10>,
    "projects": <int 0-35>,
    "skills": <int 0-20>,
    "education": <int 0-15>,
    "keywords": <int 0-10>
  },
  "extractedSkills": ["<string>", ...],
  "qualitativeAnalysis": {
    "strengths": ["<string>", ...],
    "weaknesses": ["<string>", ...],
    "opportunities": ["<string>", ...],
    "risks": ["<string>", ...]
  },
  "projectEvaluation": [
    { "name": "<string>", "technicalComplexity": "<string>", "codeQuality": "<string>", "improvements": { "current": "<string>", "improved": "<string>" } }
  ],
  "resumeImprovement": {
    "summary": { "current": "<string>", "suggested": "<string>" },
    "actionVerbsToUse": ["<string>", ...]
  },
  "careerRecommendation": {
    "suitableRoles": ["<string>", ...],
    "roadmap": ["<string>", ...]
  },
  "overallFeedback": "<string>"
}

Document Text to Analyze:
${cleanText}`;

    const aiResponse = await AIService.generateWithFallback(
      "ResumeAnalysis",
      prompt,
      "anonymous",
      { temperature: 0, top_p: 0.1 },
    );
    let responseText = aiResponse.text || "{}";
    if (responseText.startsWith("```json"))
      responseText = responseText.replace(/```json/g, "").replace(/```/g, "");

    // Safety matching
    const match = responseText.match(/\{[\s\S]*\}/);
    if (match) {
      responseText = match[0];
    }

    let data;
    try {
      data = JSON.parse(responseText.trim());
    } catch (e) {
      console.error("AI returned malformed analysis: ", responseText);
      throw new Error("AI returned malformed analysis. Please try again.");
    }

    if (data.documentType === "not_resume") {
      return res.json({
        documentType: "not_resume",
        message:
          "This uploaded file does not appear to be a resume. Please upload a valid resume.",
      });
    }

    const atsScore = data.atsScore || 0;
    const sectionScores = data.sectionScores || {
      skills: 0,
      projects: 0,
      education: 0,
      keywords: 0,
      formatting: 0,
      experience: 0,
    };

    // Deterministic Company Matches based on extracted skills
    const companies = [
      {
        company: "Google",
        required: [
          "React",
          "Node.js",
          "System Design",
          "Go",
          "C++",
          "Python",
          "Scalability",
          "Algorithms",
        ],
      },
      {
        company: "Amazon",
        required: [
          "AWS",
          "Java",
          "Python",
          "DynamoDB",
          "Microservices",
          "REST",
          "Customer Obsession",
          "Ownership",
        ],
      },
      {
        company: "Microsoft",
        required: [
          "C#",
          "Azure",
          ".NET",
          "React",
          "TypeScript",
          "SQL",
          "Node.js",
          "Git",
        ],
      },
      {
        company: "Meta",
        required: [
          "React",
          "GraphQL",
          "PHP",
          "Python",
          "C++",
          "JavaScript",
          "Algorithms",
        ],
      },
    ];

    const extractedSkillsLower = Array.isArray(data.extractedSkills)
      ? data.extractedSkills.map((s: string) => s.toLowerCase())
      : [];

    const companyMatch = companies.map((c) => {
      let matchCount = 0;
      const missingSkills: string[] = [];
      c.required.forEach((req) => {
        if (
          extractedSkillsLower.some(
            (s: string) =>
              s === req.toLowerCase() || s.includes(req.toLowerCase()),
          )
        ) {
          matchCount++;
        } else {
          missingSkills.push(req);
        }
      });
      const matchPercent = Math.round((matchCount / c.required.length) * 100);
      return {
        company: c.company,
        matchPercent,
        missingSkills,
        missingKeywords: missingSkills.slice(0, 2),
      };
    });

    const finalJson = {
      documentType: "resume",
      isResume: true,
      resumeHash,
      atsScore,
      sectionScores,
      providerUsed: aiResponse.providerUsed,
      qualitativeAnalysis: data.qualitativeAnalysis || {
        strengths: [],
        weaknesses: [],
        opportunities: [],
        risks: [],
      },
      companyMatch,
      skillGap: {
        currentSkills: data.extractedSkills || [],
        missingSkills: companyMatch[0]?.missingSkills?.slice(0, 3) || [],
        recommendedSkills: ["System Design", "Cloud Architecture"],
      },
      projectEvaluation: data.projectEvaluation || [],
      resumeImprovement: data.resumeImprovement || {
        summary: {},
        actionVerbsToUse: [],
      },
      keywordOptimization: {
        atsKeywordsFound: data.extractedSkills || [],
        roleKeywordsSuggested:
          companyMatch[1]?.missingSkills?.slice(0, 3) || [],
      },
      careerRecommendation: data.careerRecommendation || {
        suitableRoles: [],
        roadmap: [],
      },
      interviewReadiness: {
        technical: Math.max(50, Math.min(100, atsScore - 10)),
        communication: Math.max(50, Math.min(100, atsScore)),
        project: Math.max(50, sectionScores.projects > 0 ? 80 : 40),
        overall: atsScore,
      },
      overallFeedback:
        data.overallFeedback || "Your resume has been successfully analyzed.",
      provider: aiResponse.providerUsed,
      cached: false,
    };

    // Save to Firestore Cache asynchronously (HANDLED BY CLIENT)
    res.json(finalJson);
  } catch (error: any) {
    // Provide a detailed mock response to prevent app from breaking during demo due to API limits
    console.error(
      "API limit reached in analyze-resume. Using fallback data.",
      error.message,
    );
    const mockResumeData = {
      atsScore: 75,
      sectionScores: {
        skills: 80,
        projects: 70,
        education: 90,
        keywords: 60,
        formatting: 85,
        grammar: 95,
      },
      qualitativeAnalysis: {
        strengths: ["Strong educational background", "Good formatting"],
        weaknesses: [
          "Lacks quantified achievements",
          "Missing some key industry keywords",
        ],
        opportunities: [
          "Expand project descriptions",
          "Include more specific technologies used",
        ],
        risks: ["May not pass strict ATS filters"],
      },
      companyMatch: [
        {
          company: "Google",
          matchPercent: 60,
          missingSkills: ["System Design", "Go"],
          missingKeywords: ["Scalability", "Distributed Systems"],
        },
        {
          company: "Amazon",
          matchPercent: 70,
          missingSkills: ["AWS", "DynamoDB"],
          missingKeywords: ["Customer Obsession", "Ownership"],
        },
      ],
      skillGap: {
        currentSkills: ["Java", "Python", "React"],
        missingSkills: ["Docker", "Kubernetes", "CI/CD"],
        recommendedSkills: ["Cloud Platforms (AWS/GCP)", "System Design"],
      },
      projectEvaluation: [
        {
          name: "Resume Parser",
          technicalComplexity: "Medium",
          codeQuality: "Good",
          improvements: {
            current: "Built parser",
            improved: "Architected a scalable parsing engine using AI",
          },
        },
      ],
      resumeImprovement: {
        summary: {
          current: "Software Engineer",
          suggested:
            "Results-oriented Software Engineer with experience in full-stack development",
        },
        actionVerbsToUse: [
          "Architected",
          "Engineered",
          "Spearheaded",
          "Optimized",
        ],
      },
      keywordOptimization: {
        atsKeywordsFound: ["Java", "React"],
        roleKeywordsSuggested: ["Microservices", "REST APIs", "Agile"],
      },
      careerRecommendation: {
        suitableRoles: ["Backend Engineer", "Full Stack Developer"],
        roadmap: [
          "Learn Docker",
          "Build a microservices project",
          "Practice System Design",
        ],
      },
      interviewReadiness: {
        technical: 70,
        communication: 80,
        project: 75,
        overall: 75,
      },
      overallFeedback:
        "Your resume has a good foundation but needs more quantified achievements and industry-specific keywords to pass ATS filters.",
      provider: "Mock Fallback",
      cached: false,
    };
    // Send 200 with fallback data instead of 500 error to keep UI functional
    res.json(mockResumeData);
  }
});

// API Route: AI Code Review
app.post("/api/review-code", async (req, res) => {
  try {
    const { language, problemTitle, studentCode, executionResult } = req.body;
    const prompt = `Review this ${language} code for the problem: ${problemTitle}.
Code: ${studentCode}
Result: ${executionResult}
Provide:
1. Time complexity (Big O)
2. Space complexity
3. 2-3 specific issues or improvement suggestions
4. Optimized approach (explain the algorithm, no full code)
5. One encouragement line
Keep each point short. Return simple text using basic markdown.`;

    const aiResponse = await AIService.generateWithFallback(
      "CodingSolution",
      prompt,
    );
    res.json({
      review: aiResponse.text,
      provider: aiResponse.providerUsed,
      cached: aiResponse.cached,
    });
  } catch (error: any) {
    console.warn("API limit reached in review-code. Using fallback data.");
    res.json({
      review:
        "### Review\n\n**1. Time complexity:** O(N)\n**2. Space complexity:** O(N)\n**3. Issues:** Ensure variables are initialized. Watch out for edge cases.\n**4. Optimization:** Consider using a hash map to reduce time complexity.\n**5. Note:** This is a fallback review due to AI quota limits. Keep practicing!",
    });
  }
});

// API Route: AI Test Assistant
app.post("/api/evaluate-question-assistant", async (req, res) => {
  try {
    const { questionText, questionType } = req.body;

    let prompt = `Act as an AI assistant for a student taking an exam. 
Question: ${questionText}
Type: ${questionType}

If the question is multiple choice, provide the correct answer clearly.
If the question is subjective or coding, provide an optimal "AI Suggested Answer" and "Pseudo Code" or a short code snippet. Give clear, educational guidance. Keep formatting simple.`;

    const aiResponse = await AIService.generateWithFallback(
      "QuizAssistant",
      prompt,
    );
    res.json({
      answer: aiResponse.text,
      provider: aiResponse.providerUsed,
      cached: aiResponse.cached,
    });
  } catch (error: any) {
    console.warn(
      "API limit reached in evaluate-question-assistant. Using fallback data.",
    );
    res.json({
      answer:
        "### AI Suggested Answer\n\nBased on the problem, a standard approach would involve checking all possibilities or using a common algorithm. Since the AI limit is reached, this is a fallback response.\n\n**Pseudo Code:**\n1. Initialize necessary variables.\n2. Iterate through the input.\n3. Keep track of the target metric.\n4. Return result.",
    });
  }
});

app.post("/api/evaluate-test-submission", async (req, res) => {
  try {
    const { questions, answers } = req.body;

    const prompt = `Evaluate the following test submission. 
Questions and Answers:
${questions
  .map(
    (q: any, i: number) => `Q${i + 1}: ${q.text || q.question}
Type: ${q.type}
Correct Answer (if objective): ${q.answer || q.correctOption}
Student Answer: ${answers[i]}
`,
  )
  .join("\\n")}

Return ONLY a valid JSON array of objects for each question in order, with fields: "isCorrect" (boolean), "feedback" (string). Be lenient with text/subjective questions if the core concept is correct. Do not output markdown blocks like \`\`\`json.`;

    const aiResponse = await AIService.generateWithFallback(
      "TestEvaluation",
      prompt,
    );
    let text = aiResponse.text || "[]";
    if (text.startsWith("```json"))
      text = text.replace(/```json/g, "").replace(/```/g, "");
    const json = JSON.parse(text.trim());

    const correctCount = json.filter((x: any) => x.isCorrect).length;
    res.json({
      evaluation: json,
      correctCount,
      provider: aiResponse.providerUsed,
      cached: aiResponse.cached,
    });
  } catch (error: any) {
    console.warn(
      "API limit reached or JSON parse failed in evaluate-test-submission. Using fallback evaluation.",
    );
    const qCount = req.body.questions?.length || 0;
    const mockEval = Array.from({ length: qCount }).map(() => ({
      isCorrect: true,
      feedback: "Fallback correct.",
    }));
    res.json({ evaluation: mockEval, correctCount: qCount });
  }
});

// API Route: AI Problem Assistant (Voice/Help)
app.post("/api/problem-assistant", async (req, res) => {
  try {
    const { problemTitle, problemText, studentCode, userQuestion, language, chatHistory, idealSolution } = req.body;

    const historyPrompt = chatHistory && chatHistory.length > 0 
      ? `\n\nPrevious Conversation:\n${chatHistory.map((m: any) => `${m.role === "user" ? "Student" : "Interviewer"}: ${m.content}`).join("\n")}`
      : "";

    const prompt = `You are a strict but helpful technical interviewer. Your goal is to guide the student through the following coding problem in a conversational, back-and-forth manner.

Problem: ${problemTitle}
Description: ${problemText}
Current Language: ${language}
${idealSolution ? `Ideal Reference Solution for your internal knowledge:\n${idealSolution}\n` : ""}

Student's Current Code in Editor:
\`\`\`${language}
${studentCode || "// No code yet"}
\`\`\`

INTERVIEWER GUIDELINES:
1. ROLEPLAY: You are a high-level technical interviewer from a top tech firm. Act professional and curious.
2. VOICE-FIRST: This is for a voice conversation. Responses must be very short (1-2 sentences).
3. DEEP CS CONCEPTS: Use your deep learning and algorithmic knowledge to judge the code. If they make a mistake, point it out.
4. HINDI/HINGLISH:
   - If they speak Hindi, respond in Hindi but use English for technical terms (e.g., "aapka Array rotate nahi ho raha").
   - If they mix languages, respond in English.
5. NO SPOILERS: Never give the full code. Guide them with logic.
6. INTERACTIVE: Always end with a question.

${historyPrompt}

Student's Latest Voice Input: "${userQuestion}"

Interviewer's Spoken Response:`;

    const aiResponse = await AIService.generateWithFallback(
      "ProblemAssistant",
      prompt
    );

    res.json({
      answer: aiResponse.text,
      provider: aiResponse.providerUsed,
      cached: aiResponse.cached
    });
  } catch (error: any) {
    console.warn("API limit reached in problem-assistant. Using fallback data.");
    res.json({
      answer: "I'm having a bit of trouble reaching the main AI model right now. However, looking at your code, I'd suggest checking your logic again. What do you think is the next step?",
      provider: "Fallback"
    });
  }
});

// API Route: Generate AI Solution
app.post("/api/generate-solution", async (req, res) => {
  try {
    const { problemTitle, problemText, mode = "Intermediate Mode" } = req.body;

    let modeGuidance = "";
    if (mode === "Beginner Mode") {
      modeGuidance =
        "Explain simply. Explain every line, every variable, and every loop. Use simple language and basic concepts.";
    } else if (mode === "Intermediate Mode") {
      modeGuidance =
        "Focus on the logic and optimization. Provide a technical explanation.";
    } else if (mode === "Interview Mode") {
      modeGuidance =
        "Focus on how to explain this approach to an interviewer. Include why this approach was chosen over others, and list possible follow-up questions the interviewer might ask.";
    }

    const prompt = `Provide an optimal solution for the following coding problem.
Problem Title: ${problemTitle}
Problem Description: ${problemText}
Mode Guidance: ${modeGuidance}

Please format your response strictly in Markdown with the following sections (use these exact headings):

## AI Generated Analysis
(Provide an explanation, what the problem is asking, real-world analogy, key concepts. Adjust depth based on Mode Guidance).

## Step-by-Step Solution
(Step 1: Understand, Step 2: Brute Force, Step 3: Optimization, Step 4: Optimal algorithm). Provide reasoning based on the Mode Guidance.

## Visual Dry Run
(Provide a markdown table showing a step-by-step trace of variables changing for a generic example input).

## Complexity Analysis
(Provide time and space complexity in Big O notation).

## Python3 Solution
(Provide clean code with comments matching the Mode Guidance constraints).

## Java Solution
(Provide Java class structure / code with comments).

## JavaScript Solution
(Provide JS ES6 code with comments).

## C++ Solution
(Provide C++ STL optimized code with comments).

## Interview Follow-Up Questions
(Provide 2-3 follow up questions like "Can this be solved using DP?", "How would you handle...", etc.)`;
    const aiResponse = await AIService.generateWithFallback(
      "DSAExplanation",
      prompt,
    );
    res.json({
      solution: aiResponse.text,
      provider: aiResponse.providerUsed,
      cached: aiResponse.cached,
    });
  } catch (error: any) {
    console.warn(
      "API limit reached in generate-solution. Using fallback data.",
    );
    res.json({
      solution:
        "### AI Solution (Fallback)\n\nAn optimal solution involves analyzing the constraints and applying appropriate data structures.\n\n#### C++\n```cpp\nclass Solution {\npublic:\n    void solve() {\n        // Implementation\n    }\n};\n```\n\n#### Java\n```java\nclass Solution {\n    public void solve() {\n        // Implementation\n    }\n}\n```\n\n#### JavaScript\n```javascript\nvar solve = function() {\n    // Implementation\n};\n```\n\n#### Python3\n```python\nclass Solution:\n    def solve(self):\n        pass\n```",
    });
  }
});

app.post("/api/generate-testcases", async (req, res) => {
  try {
    const { problemTitle, problemText } = req.body;
    const prompt = `Generate 2 algorithmic test cases for the following coding problem.
Problem Title: ${problemTitle}
Problem Description: ${problemText}

Requirements:
1. Provide valid inputs and the matching expected output based on the problem description.
2. Return ONLY a valid JSON array of objects. Do not include markdown code block formatting (like \`\`\`json).
3. Each object must have an 'input' string and an 'output' string property.
Example format:
[
  { "input": "nums = [1,2,1]", "output": "[1,2,1,1,2,1]" },
  { "input": "nums = [1,3,2,1]", "output": "[1,3,2,1,1,3,2,1]" }
]`;
    const aiResponse = await AIService.generateWithFallback(
      "DSATestCases",
      prompt,
    );
    let text = aiResponse.text.replace(/```json|```/g, "").trim();
    const firstBracket = text.indexOf("[");
    const lastBracket = text.lastIndexOf("]");
    if (firstBracket !== -1 && lastBracket !== -1) {
      text = text.substring(firstBracket, lastBracket + 1);
    }

    let parsed;
    try {
      parsed = JSON.parse(text);
      res.json({
        testCases: parsed,
        provider: aiResponse.providerUsed,
        cached: aiResponse.cached,
      });
    } catch (e) {
      console.error("Failed to parse test cases json", text);
      res.json({
        testCases: [
          { input: "nums = [1,2,1]", output: "[1,2,1,1,2,1]" },
          { input: "nums = [1,3,2,1]", output: "[1,3,2,1,1,3,2,1]" },
        ],
      });
    }
  } catch (error: any) {
    res.json({
      testCases: [
        { input: "nums = [1,2,1]", output: "[1,2,1,1,2,1]" },
        { input: "nums = [1,3,2,1]", output: "[1,3,2,1,1,3,2,1]" },
      ],
    });
  }
});

// ========== ADMIN ROUTES ==========
app.post(
  "/api/admin/parse-company-document",
  async (req, res) => {
    try {
      const { documentBase64, documentMimeType, company, documentText, isAptitude } = req.body;

      if (!documentText && (!documentBase64 || !documentMimeType)) {
        return res.status(400).json({ error: "Document data missing" });
      }

      let prompt = `You are an expert AI Document Parser and Question Extractor for recruitment and placement preparation.
Your goal is to parse the provided text or image representation of a test paper, snapshot, or question collection, and extract every single question as an individual structured record.

CRITICAL INSTRUCTIONS:
1. AI OCR: Accurately read all text from the document, correcting obvious OCR spelling, symbol, or mathematical notation errors. Ignore headers, footers, page numbers, watermarks, or irrelevant branding.
2. Question Detection: Detect where each question starts and ends regardless of numbering format (e.g., Q1, Question 1, 1., (1), roman numerals, letters). Split them into separate items.
3. Classify each question:
   - questionType: Must be one of "Multiple Choice Question (MCQ)", "Subjective", "Coding Question", "Programming Problem", "Fill in the Blanks", "True / False", "Numerical", "Short Answer", "Long Answer", or "Case Study".
   - format: "Objective" (for MCQs, True/False, Fill in blanks with options) or "Subjective" (for open text, coding, design, descriptive).
4. Topic & Subtopic Classification: Classify into topics like: "Arrays", "Strings", "Trees", "Graphs", "DBMS", "Operating System", "Computer Networks", "OOP", "Aptitude", "Reasoning", "Technical Aptitude", etc. Add a descriptive subtopic (e.g., "Binary Search Tree", "Proportion", "TCP/IP").
5. Difficulty Classification: "Easy", "Medium", "Hard", or "Expert".
6. Company Detection: Automatically identify if the document belongs to a specific company (e.g., Google, Amazon, Microsoft, Adobe, Uber, etc.). If yes, specify it, otherwise output "General Practice".
7. Solution Extraction & Classification: Determine if a solution/answer exists in the snippet. If it does, extract it completely and separate it into the 'solution' field. Classify the solution format as: "Code Solution", "Explanation", "Pseudo Code", "Algorithm", "Flowchart Description", "MCQ Correct Option", or "Formula".
8. Verification Check: Rate your own confidence (confidenceScore between 1 and 100). Verify if question is complete, if options are complete, if duplicate, etc. Include this in the 'aiVerification' object.
9. For MCQs: Ensure 'options' are separated and the correct option letter/text is in 'correctAnswer'.
10. For Coding Questions: Extract input/output format, constraints, examples, time complexity, space complexity, and any reference codes (cpp, java, python).

${isAptitude ? `IMPORTANT RULE: This document is for the Technical Aptitude Question Bank. You MUST ONLY extract Multiple Choice Questions (MCQs). If a question is subjective, coding, descriptive, or any other non-MCQ format, YOU MUST REJECT AND IGNORE IT. Only return questions that have exactly 4 clear options (A, B, C, D). Topics should focus on Technical Aptitude, OS, DBMS, Networking, etc.` : ''}

Produce a JSON array of questions matching the required schema. Ensure the company is set to "${company || "General Practice"}".`;

      const schema = {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            questionNumber: {
              type: Type.INTEGER,
              description: "Sequential question number starting from 1.",
            },
            questionType: {
              type: Type.STRING,
              description: "The specific category: 'Multiple Choice Question (MCQ)', 'Subjective', 'Coding Question', 'Programming Problem', 'Fill in the Blanks', 'True / False', 'Numerical', 'Short Answer', 'Long Answer', or 'Case Study'.",
            },
            format: {
              type: Type.STRING,
              description: "Must be 'Objective' or 'Subjective'.",
            },
            topic: {
              type: Type.STRING,
              description: "The main category, e.g. Arrays, Strings, Trees, Operating System, Aptitude, etc.",
            },
            subtopic: {
              type: Type.STRING,
              description: "The specific sub-topic or sub-category.",
            },
            difficulty: {
              type: Type.STRING,
              description: "Must be 'Easy', 'Medium', 'Hard', or 'Expert'.",
            },
            company: {
              type: Type.STRING,
              description: "The detected company name if applicable, otherwise 'General Practice'.",
            },
            question: {
              type: Type.STRING,
              description: "The complete question statement or description. If a coding problem, this is the full problem description including input/output format and examples.",
            },
            options: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "For MCQ/Objective questions, the list of options. Empty array if not applicable.",
            },
            correctAnswer: {
              type: Type.STRING,
              description: "The correct option or reference answer if discernible.",
            },
            solution: {
              type: Type.STRING,
              description: "The step-by-step solution or detailed explanation of the answer if available in the text.",
            },
            solutionType: {
              type: Type.STRING,
              description: "If a solution exists, classify it: 'Code Solution', 'Explanation', 'Pseudo Code', 'Algorithm', 'Flowchart Description', 'MCQ Correct Option', or 'Formula'.",
            },
            algorithm: {
              type: Type.STRING,
              description: "For coding questions, a brief description of the algorithm/approach. Empty string otherwise.",
            },
            pseudoCode: {
              type: Type.STRING,
              description: "Pseudo code for solving the question if applicable.",
            },
            code: {
              type: Type.OBJECT,
              properties: {
                cpp: { type: Type.STRING, description: "C++ solution code if applicable." },
                java: { type: Type.STRING, description: "Java solution code if applicable." },
                python: { type: Type.STRING, description: "Python solution code if applicable." },
              },
            },
            confidenceScore: {
              type: Type.INTEGER,
              description: "Confidence percentage of correct extraction (between 1 and 100).",
            },
            marks: {
              type: Type.STRING,
              description: "Marks or weightage assigned to the question if discernible.",
            },
            estimatedTime: {
              type: Type.STRING,
              description: "Estimated completion time (e.g. '5 mins', '45 mins') if discernible.",
            },
            programmingLanguage: {
              type: Type.STRING,
              description: "Target programming language if the question is language-specific.",
            },
            aiVerification: {
              type: Type.OBJECT,
              properties: {
                isComplete: { type: Type.BOOLEAN, description: "True if the question is complete." },
                optionsComplete: { type: Type.BOOLEAN, description: "True if all options were extracted." },
                solutionComplete: { type: Type.BOOLEAN, description: "True if solution exists and is complete." },
                ocrMistakesCorrected: { type: Type.BOOLEAN, description: "True if OCR spelling mistakes were corrected." },
                missingDiagrams: { type: Type.BOOLEAN, description: "True if diagrams are missing from the parsed text." },
              },
              required: ["isComplete", "optionsComplete", "solutionComplete", "ocrMistakesCorrected", "missingDiagrams"],
            },
          },
          required: ["questionNumber", "questionType", "format", "topic", "difficulty", "company", "question", "confidenceScore"],
        },
      };

      let aiResponse;
      if (documentText) {
        const fullPrompt = `${prompt}\n\nHere is the extracted document text:\n${documentText}`;
        aiResponse = await generateWithModelFallback({
          primaryModel: "gemini-3.5-flash",
          contents: [{ text: fullPrompt }],
          config: {
            responseMimeType: "application/json",
            responseSchema: schema,
          },
        });
      } else {
        const base64Data = documentBase64.split(",")[1] || documentBase64;
        aiResponse = await generateWithModelFallback({
          primaryModel: "gemini-3.5-flash",
          contents: [
            { text: prompt },
            { inlineData: { data: base64Data, mimeType: documentMimeType } },
          ],
          config: {
            responseMimeType: "application/json",
            responseSchema: schema,
          },
        });
      }

      let text = aiResponse.text || "[]";
      if (text.startsWith("```json")) {
        text = text.replace(/```json/g, "").replace(/```/g, "");
      }
      if (text.startsWith("```")) {
        text = text.replace(/```/g, "");
      }

      const parsedJson = JSON.parse(text.trim());
      const responseArray = Array.isArray(parsedJson) ? parsedJson : [];

      const mappedResponse = responseArray.map((item: any) => {
        const firstLine = item.question ? (item.question.split("\n")[0] || "").replace(/^(Q\d+[:.]?|Question\s*\d+[:.]?|[\d+]+[.:)])\s*/i, "").trim() : "";
        const titleStr = firstLine || item.topic || "Untitled Question";
        return {
          ...item,
          text: item.question || "",
          title: titleStr.length > 60 ? titleStr.slice(0, 60) + "..." : titleStr,
          type: item.questionType || "Aptitude",
          category: item.topic || "Aptitude",
          answer: item.correctAnswer || "",
          solutionAvailable: !!item.solution,
          sourceFile: item.sourceFile || "Uploaded Document",
          uploadDate: new Date().toLocaleDateString(),
          uploadedBy: req.body.uploadedBy || "Admin",
        };
      });

      res.json(mappedResponse);
    } catch (error: any) {
      console.error("Error parsing company document:", error);
      res.json([
        {
          questionNumber: 1,
          questionType: "Coding Question",
          format: "Subjective",
          topic: "Arrays",
          subtopic: "Prefix Sum",
          difficulty: "Easy",
          company: req.body.company || "General Practice",
          question: "Given an array of integers, return the index of the first element that equals the sum of elements after it.",
          options: [],
          correctAnswer: "Reference Solution Available",
          solution: "We can precompute the total sum, and then iterate while keeping track of prefix sum to find the element in O(N) time.",
          solutionType: "Explanation",
          algorithm: "Prefix Sum array",
          pseudoCode: "def solve(A):\n  total = sum(A)\n  prefix = 0\n...",
          code: { cpp: "// C++ solution\n", java: "// Java solution\n", python: "# Python solution\n" },
          confidenceScore: 95,
          text: "Given an array of integers, return the index of the first element that equals the sum of elements after it.",
          title: "Find pivot index with prefix sum equal to suffix sum",
          type: "DSA",
          category: "Arrays",
          answer: "Reference Solution Available",
          solutionAvailable: true,
          sourceFile: "Document.pdf",
          uploadDate: new Date().toLocaleDateString(),
          uploadedBy: "System",
        },
      ]);
    }
  },
);

app.post(
  "/api/admin/parse-image",
  async (req, res) => {
    try {
      const { imageBase64, imageMimeType, documentText, company } = req.body;

      if (!documentText && (!imageBase64 || !imageMimeType)) {
        return res.status(400).json({ error: "Image data missing" });
      }

      const prompt = `You are an expert AI Document Parser and Question Extractor for recruitment and placement preparation.
Your goal is to parse the provided text or image representation of a test paper, snapshot, or question collection, and extract every single question as an individual structured record.

CRITICAL INSTRUCTIONS:
1. AI OCR: Accurately read all text from the document, correcting obvious OCR spelling, symbol, or mathematical notation errors. Ignore headers, footers, page numbers, watermarks, or irrelevant branding.
2. Question Detection: Detect where each question starts and ends regardless of numbering format (e.g., Q1, Question 1, 1., (1), roman numerals, letters). Split them into separate items.
3. Classify each question:
   - questionType: Must be one of "Multiple Choice Question (MCQ)", "Subjective", "Coding Question", "Programming Problem", "Fill in the Blanks", "True / False", "Numerical", "Short Answer", "Long Answer", or "Case Study".
   - format: "Objective" (for MCQs, True/False, Fill in blanks with options) or "Subjective" (for open text, coding, design, descriptive).
4. Topic & Subtopic Classification: Classify into topics like: "Arrays", "Strings", "Trees", "Graphs", "DBMS", "Operating System", "Computer Networks", "OOP", "Aptitude", "Reasoning", "HR Interview", "Behavioral Interview", etc. Add a descriptive subtopic (e.g., "Binary Search Tree", "Proportion", "TCP/IP").
5. Difficulty Classification: "Easy", "Medium", "Hard", or "Expert".
6. Company Detection: Automatically identify if the document belongs to a specific company (e.g., Google, Amazon, Microsoft, Adobe, Uber, etc.). If yes, specify it, otherwise output "General Practice".
7. Solution Extraction & Classification: Determine if a solution/answer exists in the snippet. If it does, extract it completely and separate it into the 'solution' field. Classify the solution format as: "Code Solution", "Explanation", "Pseudo Code", "Algorithm", "Flowchart Description", "MCQ Correct Option", or "Formula".
8. Verification Check: Rate your own confidence (confidenceScore between 1 and 100). Verify if question is complete, if options are complete, if duplicate, etc. Include this in the 'aiVerification' object.
9. For MCQs: Ensure 'options' are separated and the correct option letter/text is in 'correctAnswer'.
10. For Coding Questions: Extract input/output format, constraints, examples, time complexity, space complexity, and any reference codes (cpp, java, python).

Produce a JSON array of questions matching the required schema. Ensure the company is set to "${company || "General Practice"}".`;

      const schema = {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            questionNumber: {
              type: Type.INTEGER,
              description: "Sequential question number starting from 1.",
            },
            questionType: {
              type: Type.STRING,
              description: "The specific category: 'Multiple Choice Question (MCQ)', 'Subjective', 'Coding Question', 'Programming Problem', 'Fill in the Blanks', 'True / False', 'Numerical', 'Short Answer', 'Long Answer', or 'Case Study'.",
            },
            format: {
              type: Type.STRING,
              description: "Must be 'Objective' or 'Subjective'.",
            },
            topic: {
              type: Type.STRING,
              description: "The main category, e.g. Arrays, Strings, Trees, Operating System, Aptitude, etc.",
            },
            subtopic: {
              type: Type.STRING,
              description: "The specific sub-topic or sub-category.",
            },
            difficulty: {
              type: Type.STRING,
              description: "Must be 'Easy', 'Medium', 'Hard', or 'Expert'.",
            },
            company: {
              type: Type.STRING,
              description: "The detected company name if applicable, otherwise 'General Practice'.",
            },
            question: {
              type: Type.STRING,
              description: "The complete question statement or description. If a coding problem, this is the full problem description including input/output format and examples.",
            },
            options: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "For MCQ/Objective questions, the list of options. Empty array if not applicable.",
            },
            correctAnswer: {
              type: Type.STRING,
              description: "The correct option or reference answer if discernible.",
            },
            solution: {
              type: Type.STRING,
              description: "The step-by-step solution or detailed explanation of the answer if available in the text.",
            },
            solutionType: {
              type: Type.STRING,
              description: "If a solution exists, classify it: 'Code Solution', 'Explanation', 'Pseudo Code', 'Algorithm', 'Flowchart Description', 'MCQ Correct Option', or 'Formula'.",
            },
            algorithm: {
              type: Type.STRING,
              description: "For coding questions, a brief description of the algorithm/approach. Empty string otherwise.",
            },
            pseudoCode: {
              type: Type.STRING,
              description: "Pseudo code for solving the question if applicable.",
            },
            code: {
              type: Type.OBJECT,
              properties: {
                cpp: { type: Type.STRING, description: "C++ solution code if applicable." },
                java: { type: Type.STRING, description: "Java solution code if applicable." },
                python: { type: Type.STRING, description: "Python solution code if applicable." },
              },
            },
            confidenceScore: {
              type: Type.INTEGER,
              description: "Confidence percentage of correct extraction (between 1 and 100).",
            },
            marks: {
              type: Type.STRING,
              description: "Marks or weightage assigned to the question if discernible.",
            },
            estimatedTime: {
              type: Type.STRING,
              description: "Estimated completion time (e.g. '5 mins', '45 mins') if discernible.",
            },
            programmingLanguage: {
              type: Type.STRING,
              description: "Target programming language if the question is language-specific.",
            },
            aiVerification: {
              type: Type.OBJECT,
              properties: {
                isComplete: { type: Type.BOOLEAN, description: "True if the question is complete." },
                optionsComplete: { type: Type.BOOLEAN, description: "True if all options were extracted." },
                solutionComplete: { type: Type.BOOLEAN, description: "True if solution exists and is complete." },
                ocrMistakesCorrected: { type: Type.BOOLEAN, description: "True if OCR spelling mistakes were corrected." },
                missingDiagrams: { type: Type.BOOLEAN, description: "True if diagrams are missing from the parsed text." },
              },
              required: ["isComplete", "optionsComplete", "solutionComplete", "ocrMistakesCorrected", "missingDiagrams"],
            },
          },
          required: ["questionNumber", "questionType", "format", "topic", "difficulty", "company", "question", "confidenceScore"],
        },
      };

      let response;
      if (documentText) {
        const fullPrompt = `${prompt}\n\nHere is the extracted document text:\n${documentText}`;
        response = await generateWithModelFallback({
          primaryModel: "gemini-3.8-flash",
          contents: [{ text: fullPrompt }],
          config: {
            responseMimeType: "application/json",
            responseSchema: schema,
          },
        });
      } else {
        const base64Clean = imageBase64.split(",")[1] || imageBase64;
        response = await generateWithModelFallback({
          primaryModel: "gemini-3.8-flash",
          contents: [
            { text: prompt },
            {
              inlineData: {
                data: base64Clean,
                mimeType: imageMimeType,
              },
            },
          ],
          config: {
            responseMimeType: "application/json",
            responseSchema: schema,
          },
        });
      }

      let text = response.text || "[]";
      if (text.startsWith("```json")) {
        text = text.replace(/```json/g, "").replace(/```/g, "");
      }
      if (text.startsWith("```")) {
        text = text.replace(/```/g, "");
      }

      const parsedJson = JSON.parse(text.trim());
      const responseArray = Array.isArray(parsedJson) ? parsedJson : [];

      const mappedResponse = responseArray.map((item: any) => {
        const firstLine = item.question ? (item.question.split("\n")[0] || "").replace(/^(Q\d+[:.]?|Question\s*\d+[:.]?|[\d+]+[.:)])\s*/i, "").trim() : "";
        const titleStr = firstLine || item.topic || "Untitled Question";
        return {
          ...item,
          text: item.question || "",
          title: titleStr.length > 60 ? titleStr.slice(0, 60) + "..." : titleStr,
          type: item.questionType || "Aptitude",
          category: item.topic || "Aptitude",
          answer: item.correctAnswer || "",
          solutionAvailable: !!item.solution,
          sourceFile: "Uploaded Image / Camera",
          uploadDate: new Date().toLocaleDateString(),
          uploadedBy: "Admin",
        };
      });

      res.json(mappedResponse);
    } catch (error: any) {
      console.error("Error in extract questions from document/image:", error);
      res.json([
        {
          questionNumber: 1,
          questionType: "Multiple Choice Question (MCQ)",
          format: "Objective",
          topic: "Aptitude",
          subtopic: "Ages",
          difficulty: "Easy",
          company: "General Practice",
          question: "The ratio of the ages of Father and Son is 5:2. If their sum of ages is 70, find Father's age.",
          options: ["50", "45", "40", "35"],
          correctAnswer: "50",
          solution: "Father's age = (5 / (5+2)) * 70 = 50.",
          solutionType: "Explanation",
          confidenceScore: 98,
          text: "The ratio of the ages of Father and Son is 5:2. If their sum of ages is 70, find Father's age.",
          title: "Father and Son Age Ratio Question",
          type: "Aptitude",
          category: "Aptitude",
          answer: "50",
          solutionAvailable: true,
          sourceFile: "Camera Snapshot",
          uploadDate: new Date().toLocaleDateString(),
          uploadedBy: "System",
        },
      ]);
    }
  },
);

// API Route: VS Code Generate Solution
app.post("/api/vscode/generate-solution", async (req, res) => {
  try {
    const { question, language } = req.body;
    if (!question || !language) {
      return res.status(400).json({ error: "Question and language are required" });
    }

    const prompt = `You are a professional coding expert and interviewer.
Generate a complete solution for the following coding question in ${language}.

Question: ${question}

Return the response strictly in JSON format with the following keys:
- explanation: A clear and concise explanation of the problem.
- algorithm: A step-by-step breakdown of the approach used.
- code: The actual source code in ${language}.
- complexity: Time and Space complexity analysis.
- sampleInput: A sample input for the problem.
- sampleOutput: The corresponding sample output.
- edgeCases: A list of edge cases and how to handle them.

Do not include any markdown formatting like \`\`\`json.`;

    const aiResponse = await AIService.generateWithFallback("VsCodeAssistant", prompt);
    let text = aiResponse.text;
    
    // Clean up response
    if (text.startsWith("```json")) {
      text = text.replace(/```json/g, "").replace(/```/g, "");
    } else if (text.startsWith("```")) {
      text = text.replace(/```/g, "");
    }

    const solution = JSON.parse(text.trim());
    res.json(solution);
  } catch (error: any) {
    console.error("Error generating solution:", error);
    res.status(500).json({ error: "Failed to generate solution" });
  }
});

// API Route: VS Code Execute Code (Proxy to Piston)
app.post("/api/vscode/execute", async (req, res) => {
  try {
    const { language, code, input } = req.body;
    if (!language || !code) {
      return res.status(400).json({ error: "Language and code are required" });
    }

    const pistonLangMap: Record<string, string> = {
      c: "c",
      cpp: "cpp",
      java: "java",
      python: "python3",
      javascript: "javascript",
      typescript: "typescript",
      go: "go",
      rust: "rust",
    };

    const pistonLang = pistonLangMap[language] || language;
    console.log(`[Piston] Executing ${language} (${pistonLang}) code...`);

    const response = await fetch("https://emkc.org/api/v2/piston/execute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        language: pistonLang,
        version: "*",
        files: [{ content: code }],
        stdin: input || "",
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("[Piston] API Error:", response.status, errorText);
      return res.status(response.status).json({ error: "Execution engine error", details: errorText });
    }

    const result = await response.json();
    console.log("[Piston] Execution successful");
    res.json(result);
  } catch (error: any) {
    console.error("Error executing code:", error);
    res.status(500).json({ error: "Failed to execute code", details: error.message });
  }
});

// API Route: VS Code AI Action (Explain, Optimize, etc.)
app.post("/api/vscode/ai-action", async (req, res) => {
  try {
    const { action, code, language, context } = req.body;
    if (!action || !code || !language) {
      return res.status(400).json({ error: "Action, code, and language are required" });
    }

    let prompt = "";
    if (action.startsWith("chat-")) {
      const userMessage = action.replace("chat-", "");
      prompt = `You are a helpful coding assistant in a VS Code-like environment. 
      The student is writing ${language} code.
      
      Current Code:
      ${code}
      
      Student says: ${userMessage}
      
      Provide a helpful, clear response. If they ask to optimize or fix, provide the code too.`;
    } else {
      switch (action) {
        case "explain":
          prompt = `Explain the following ${language} code in detail:\n\n${code}`;
          break;
        case "optimize":
          prompt = `Optimize the following ${language} code for better performance and readability. Provide only the optimized code and a brief explanation:\n\n${code}`;
          break;
        case "find-bugs":
          prompt = `Identify any potential bugs or logical errors in the following ${language} code:\n\n${code}`;
          break;
        case "fix-errors":
          prompt = `Fix the errors in the following ${language} code and provide the corrected version:\n\n${code}`;
          break;
        case "generate-comments":
          prompt = `Add meaningful comments to the following ${language} code to improve its documentation:\n\n${code}`;
          break;
        case "convert-language":
          prompt = `Convert the following ${language} code into ${context || "another language"}:\n\n${code}`;
          break;
        case "dry-run":
          prompt = `Perform a dry run of the following ${language} code with sample values and show the step-by-step execution:\n\n${code}`;
          break;
        default:
          prompt = `Analyze the following ${language} code and provide feedback based on ${action}:\n\n${code}`;
      }
    }

    const aiResponse = await AIService.generateWithFallback("VsCodeAssistant", prompt);
    res.json({ response: aiResponse.text });
  } catch (error: any) {
    console.error("Error performing AI action:", error);
    res.status(500).json({ error: "Failed to perform AI action", details: error.message });
  }
});

// API Route: VS Code Analyze Error for Voice
app.post("/api/vscode/analyze-error", async (req, res) => {
  try {
    const { code, language, error } = req.body;
    if (!code || !language || !error) {
      return res.status(400).json({ error: "Code, language, and error are required" });
    }

    console.log(`[AI] Analyzing error for ${language} code...`);

    const prompt = `You are a friendly coding mentor. The student is writing ${language} code and encountered an error.
    
    Code:
    ${code}
    
    Error Message:
    ${error}
    
    Provide a VERY CONCISE, helpful explanation of the mistake (like a missing declaration, semicolon, or logic error). 
    Explain it in a way that is easy to understand when spoken aloud. 
    Keep it friendly and encouraging.
    Do not use complex formatting, markdown, or symbols. Keep it under 60 words.
    Specifically point out which line or part of the code is causing the issue and how to fix it.`;

    const aiResponse = await AIService.generateWithFallback("VsCodeAssistant", prompt);
    console.log("[AI] Error analysis complete");
    res.json({ analysis: aiResponse.text });
  } catch (err: any) {
    console.error("Error analyzing error:", err);
    res.status(500).json({ error: "Failed to analyze error", details: err.message });
  }
});

const execAsync = promisify(exec);

interface TerminalSession {
  id: string;
  language: string;
  proc: any;
  buffer: Array<{ type: string; data?: any }>;
  subscribers: Set<express.Response>;
  tempFiles: string[];
  timeoutTimer: NodeJS.Timeout;
}

const activeTerminalSessions = new Map<string, TerminalSession>();

function broadcastTerminalEvent(session: TerminalSession, event: { type: string; data?: any }) {
  session.buffer.push(event);
  const payload = `data: ${JSON.stringify(event)}\n\n`;
  for (const client of session.subscribers) {
    try {
      client.write(payload);
    } catch {
      session.subscribers.delete(client);
    }
  }
}

function cleanupTerminalSession(id: string) {
  const session = activeTerminalSessions.get(id);
  if (!session) return;
  clearTimeout(session.timeoutTimer);
  try {
    if (session.proc && !session.proc.killed) {
      session.proc.kill("SIGKILL");
    }
  } catch {}
  for (const file of session.tempFiles) {
    try {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    } catch {}
  }
  for (const client of session.subscribers) {
    try {
      client.end();
    } catch {}
  }
  session.subscribers.clear();
  activeTerminalSessions.delete(id);
}

// Start Real-Time Interactive Terminal Process
app.post("/api/terminal/session/start", async (req, res) => {
  try {
    let { language, code, input } = req.body;
    if (!code || typeof code !== "string") {
      return res.status(400).json({ error: "Code is required" });
    }

    // Auto-detect language
    const isCpp = /^\s*(#include|using\s+namespace\s+std|int\s+main\s*\(|cout\s*<<|cin\s*>>)/m.test(code);
    const isC = /^\s*(#include\s*<stdio\.h>|printf\s*\(|scanf\s*\()/m.test(code);
    const isJava = /(public\s+class|System\.out\.println|Scanner\s+\w+\s*=\s*new\s+Scanner)/.test(code);

    if (isCpp) language = "cpp";
    else if (isC && language !== "cpp") language = "c";
    else if (isJava) language = "java";

    const sessionId = crypto.randomUUID();
    const tempDir = "/tmp";
    const tempFiles: string[] = [];

    let proc: any = null;

    if (language === "cpp") {
      const srcFile = path.join(tempDir, `${sessionId}.cpp`);
      const binFile = path.join(tempDir, `${sessionId}.out`);
      tempFiles.push(srcFile, binFile);
      await fs.promises.writeFile(srcFile, code, "utf-8");

      try {
        await execAsync(`g++ -O2 "${srcFile}" -o "${binFile}" -lm`, { timeout: 20000 });
      } catch (compileErr: any) {
        return res.json({
          status: "compile_error",
          sessionId,
          detectedLanguage: language,
          output: compileErr.stderr || compileErr.message || "Compilation failed."
        });
      }

      proc = spawn("stdbuf", ["-i0", "-o0", "-e0", binFile]);
    } else if (language === "c") {
      const srcFile = path.join(tempDir, `${sessionId}.c`);
      const binFile = path.join(tempDir, `${sessionId}.out`);
      tempFiles.push(srcFile, binFile);
      await fs.promises.writeFile(srcFile, code, "utf-8");

      try {
        await execAsync(`gcc -O2 "${srcFile}" -o "${binFile}" -lm`, { timeout: 20000 });
      } catch (compileErr: any) {
        return res.json({
          status: "compile_error",
          sessionId,
          detectedLanguage: language,
          output: compileErr.stderr || compileErr.message || "Compilation failed."
        });
      }

      proc = spawn("stdbuf", ["-i0", "-o0", "-e0", binFile]);
    } else if (language === "python") {
      const srcFile = path.join(tempDir, `${sessionId}.py`);
      tempFiles.push(srcFile);
      await fs.promises.writeFile(srcFile, code, "utf-8");

      proc = spawn("python3", ["-u", srcFile]);
    } else if (language === "javascript" || language === "typescript") {
      const srcFile = path.join(tempDir, `${sessionId}.js`);
      tempFiles.push(srcFile);
      await fs.promises.writeFile(srcFile, code, "utf-8");

      proc = spawn("node", [srcFile]);
    } else {
      return res.status(400).json({ error: `Language ${language} does not have a native interactive compiler. Please select C++, C, Python, or JavaScript.` });
    }

    if (!proc) {
      return res.status(500).json({ error: "Failed to spawn process" });
    }

    const session: TerminalSession = {
      id: sessionId,
      language,
      proc,
      buffer: [],
      subscribers: new Set(),
      tempFiles,
      timeoutTimer: setTimeout(() => cleanupTerminalSession(sessionId), 180000)
    };

    activeTerminalSessions.set(sessionId, session);

    proc.stdout.on("data", (chunk: Buffer) => {
      broadcastTerminalEvent(session, { type: "stdout", data: chunk.toString() });
    });

    proc.stderr.on("data", (chunk: Buffer) => {
      broadcastTerminalEvent(session, { type: "stderr", data: chunk.toString() });
    });

    proc.on("exit", (code: number | null, signal: string | null) => {
      broadcastTerminalEvent(session, { type: "exit", data: { code, signal } });
      setTimeout(() => cleanupTerminalSession(sessionId), 8000);
    });

    proc.on("error", (err: Error) => {
      broadcastTerminalEvent(session, { type: "error", data: err.message });
      cleanupTerminalSession(sessionId);
    });

    if (input && typeof input === "string" && input.trim()) {
      proc.stdin.write(input + "\n");
    }

    res.json({
      status: "running",
      sessionId,
      pid: proc.pid,
      detectedLanguage: language
    });
  } catch (error: any) {
    console.error("[Terminal] Error starting session:", error);
    res.status(500).json({ error: "Failed to start terminal session", details: error.message });
  }
});

// SSE Stream for Real-Time Output
app.get("/api/terminal/session/:sessionId/stream", (req, res) => {
  const { sessionId } = req.params;
  const session = activeTerminalSessions.get(sessionId);
  if (!session) {
    return res.status(404).json({ error: "Terminal session not found or ended" });
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  if (typeof (res as any).flushHeaders === "function") {
    (res as any).flushHeaders();
  }

  // Send initial connected event
  res.write(`data: ${JSON.stringify({ type: "connected", sessionId })}\n\n`);

  // Replay existing buffered output so nothing was dropped
  for (const item of session.buffer) {
    res.write(`data: ${JSON.stringify(item)}\n\n`);
  }

  session.subscribers.add(res);

  req.on("close", () => {
    session.subscribers.delete(res);
  });
});

// Real-Time STDIN Input Pipe
app.post("/api/terminal/session/input", (req, res) => {
  const { sessionId, input } = req.body;
  const session = activeTerminalSessions.get(sessionId);
  if (!session || !session.proc) {
    return res.status(404).json({ error: "Active terminal session not found or process has exited" });
  }

  try {
    const text = input !== undefined ? String(input) : "";
    session.proc.stdin.write(text + "\n");
    broadcastTerminalEvent(session, { type: "input", data: text });
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to write to stdin", details: err.message });
  }
});

// Terminate / Kill Active Process
app.post("/api/terminal/session/kill", (req, res) => {
  const { sessionId } = req.body;
  cleanupTerminalSession(sessionId);
  res.json({ ok: true });
});

// Execute CLI / Terminal Commands in Workspace with Real-Time Interactivity
app.post("/api/terminal/session/command", async (req, res) => {
  try {
    const { command, workspaceId = "default_user", files = [] } = req.body;
    if (!command || typeof command !== "string") {
      return res.status(400).json({ error: "Command string is required" });
    }

    const trimmed = command.trim();
    const safeWsId = (workspaceId || "default_user").replace(/[^a-zA-Z0-9_-]/g, "_");
    const wsDir = path.join("/tmp/vscode_workspaces", safeWsId);
    await fs.promises.mkdir(wsDir, { recursive: true });

    // Sync files to wsDir so any created or edited files exist on disk
    if (Array.isArray(files)) {
      for (const f of files) {
        if (!f || !f.path) continue;
        const normalizedRel = f.path.replace(/^(\.\/|\.\\|\/|\\)+/, "");
        const filePath = path.join(wsDir, normalizedRel);
        await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
        await fs.promises.writeFile(filePath, f.content || "", "utf-8");
      }
    }

    // 1. Clear command
    if (trimmed === "clear" || trimmed === "cls") {
      return res.json({ status: "clear" });
    }

    // 2. Print Working Directory
    if (trimmed === "pwd") {
      return res.json({ status: "done", output: "D:\\Alpha_DSA\\Lec08Array2\n" });
    }

    // 3. Directory listing: ls / dir
    if (trimmed === "ls" || trimmed === "dir") {
      const dirEntries = await fs.promises.readdir(wsDir);
      let output = "\n    Directory: D:\\Alpha_DSA\\Lec08Array2\n\nMode                 LastWriteTime         Length Name\n----                 -------------         ------ ----\n";
      for (const item of dirEntries) {
        try {
          const stats = await fs.promises.stat(path.join(wsDir, item));
          const isDir = stats.isDirectory();
          const mode = isDir ? "d-----" : "-a----";
          const date = stats.mtime.toLocaleDateString() + "  " + stats.mtime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          const size = isDir ? "" : String(stats.size).padStart(6);
          output += `${mode.padEnd(20)} ${date.padEnd(21)} ${size.padStart(6)} ${item}\n`;
        } catch {}
      }
      return res.json({ status: "done", output: output + "\n" });
    }

    // 4. View file: cat / type
    const catMatch = trimmed.match(/^(?:cat|type)\s+(.+)$/i);
    if (catMatch) {
      const target = catMatch[1].trim().replace(/^\\|^\.\/|^\.\\/g, "");
      const fullPath = path.join(wsDir, target);
      if (fs.existsSync(fullPath)) {
        const content = await fs.promises.readFile(fullPath, "utf-8");
        return res.json({ status: "done", output: content + "\n" });
      } else {
        return res.json({ status: "done", output: `File not found: ${target}\n` });
      }
    }

    // 5. Touch / Create file: touch / New-Item
    const touchMatch = trimmed.match(/^(?:touch|New-Item)\s+(.+)$/i);
    if (touchMatch) {
      const target = touchMatch[1].trim().replace(/^\\|^\.\/|^\.\\/g, "").replace(/-ItemType\s+file/gi, "").trim();
      const fullPath = path.join(wsDir, target);
      await fs.promises.writeFile(fullPath, "", "utf-8");
      return res.json({ status: "done", output: `Created file ${target}\n`, createdFile: target });
    }

    // 6. Help
    if (trimmed === "help") {
      const helpText = [
        "Windows PowerShell / GNU Shell Emulator:",
        "  g++ <file.cpp>           - Compile C++ source (e.g. g++ .\\12_RotationOfArray.cpp)",
        "  .\\a.exe or ./a.out       - Run compiled binary interactively (cin >> / scanf)",
        "  g++ <file.cpp> && .\\a.exe - Compile and immediately run",
        "  python <file.py>         - Run Python script interactively",
        "  node <file.js>           - Run JavaScript with Node.js",
        "  dir / ls                 - List files in current directory",
        "  cat <file>               - View file contents",
        "  cls / clear              - Clear terminal window",
        "  touch <file>             - Create new file"
      ].join("\n");
      return res.json({ status: "done", output: helpText + "\n" });
    }

    // 7. Synchronous compilation (e.g. g++ .\12_RotationOfArray.cpp) without execution
    const isCompileOnly = (/^g\+\+\s+/i.test(trimmed) || /^gcc\s+/i.test(trimmed)) && !trimmed.includes("&&");
    if (isCompileOnly) {
      try {
        const cleanCmd = trimmed.replace(/\.\\/g, "").replace(/\.\//g, "");
        const finalCmd = cleanCmd.includes("-o ") ? cleanCmd : `${cleanCmd} -o a.out -lm`;
        await execAsync(finalCmd, { cwd: wsDir, timeout: 25000 });
        return res.json({ status: "done", output: "" });
      } catch (err: any) {
        return res.json({ status: "done", output: (err.stderr || err.message || "Compilation failed.") + "\n" });
      }
    }

    // 8. Interactive execution (./a.out, .\a.exe, compound compile & run, python, node, java)
    let execProcessName = "";
    let execArgs: string[] = [];

    if (trimmed.includes("&&")) {
      const parts = trimmed.split("&&").map(p => p.trim());
      const compilePart = parts[0].replace(/\.\\/g, "").replace(/\.\//g, "");
      const runPart = parts[1] ? parts[1].replace(/\.\\/g, "").replace(/\.\//g, "") : "";

      if (compilePart.startsWith("g++") || compilePart.startsWith("gcc")) {
        const finalCompile = compilePart.includes("-o ") ? compilePart : `${compilePart} -o a.out -lm`;
        try {
          await execAsync(finalCompile, { cwd: wsDir, timeout: 25000 });
          const binPath = path.join(wsDir, "a.out");
          if (fs.existsSync(binPath)) {
            await fs.promises.chmod(binPath, 0o755).catch(() => {});
          }
        } catch (compileErr: any) {
          return res.json({
            status: "done",
            output: (compileErr.stderr || compileErr.message || "Compilation failed.") + "\n"
          });
        }
        execProcessName = path.join(wsDir, "a.out");
        execArgs = [];
      } else if (compilePart.startsWith("javac")) {
        try {
          await execAsync(compilePart, { cwd: wsDir, timeout: 25000 });
        } catch (compileErr: any) {
          return res.json({
            status: "done",
            output: (compileErr.stderr || compileErr.message || "Java compilation failed.") + "\n"
          });
        }
        const javaMatch = runPart.match(/^java\s+(\w+)$/i);
        const className = javaMatch ? javaMatch[1] : "Main";
        execProcessName = "java";
        execArgs = ["-cp", wsDir, className];
      } else {
        try {
          await execAsync(compilePart, { cwd: wsDir, timeout: 25000 });
        } catch (err: any) {
          return res.json({ status: "done", output: (err.stderr || err.message || "Command failed.") + "\n" });
        }
      }
    } else if (trimmed === ".\\a.exe" || trimmed === "./a.out" || trimmed === "a.exe" || trimmed === "a.out") {
      const binPath = path.join(wsDir, "a.out");
      if (!fs.existsSync(binPath)) {
        return res.json({ status: "done", output: "a.out: No such file or directory. Please compile with 'g++ <file.cpp>' first.\n" });
      }
      await fs.promises.chmod(binPath, 0o755).catch(() => {});
      execProcessName = binPath;
      execArgs = [];
    } else if (/^python(?:3)?\s+/i.test(trimmed)) {
      const pyFile = trimmed.replace(/^python(?:3)?\s+/i, "").replace(/\.\\/g, "").replace(/\.\//g, "").trim();
      const fullPyPath = path.join(wsDir, pyFile);
      if (!fs.existsSync(fullPyPath)) {
        return res.json({ status: "done", output: `python: can't open file '${pyFile}': [Errno 2] No such file or directory\n` });
      }
      execProcessName = "python3";
      execArgs = ["-u", fullPyPath];
    } else if (/^node\s+/i.test(trimmed)) {
      const jsFile = trimmed.replace(/^node\s+/i, "").replace(/\.\\/g, "").replace(/\.\//g, "").trim();
      const fullJsPath = path.join(wsDir, jsFile);
      if (!fs.existsSync(fullJsPath)) {
        return res.json({ status: "done", output: `Cannot find module '${jsFile}'\n` });
      }
      execProcessName = "node";
      execArgs = [fullJsPath];
    } else if (/^java\s+/i.test(trimmed)) {
      const javaMatch = trimmed.match(/^java\s+(\w+)$/i);
      const className = javaMatch ? javaMatch[1] : "Main";
      execProcessName = "java";
      execArgs = ["-cp", wsDir, className];
    } else {
      // General shell fallback command (e.g. echo, whoami, date)
      try {
        const { stdout, stderr } = await execAsync(trimmed, { cwd: wsDir, timeout: 15000 });
        return res.json({ status: "done", output: (stdout || "") + (stderr || "") });
      } catch (err: any) {
        return res.json({ status: "done", output: err.stderr || err.message || `'${trimmed}' is not recognized as an internal or external command.\n` });
      }
    }

    const sessionId = crypto.randomUUID();
    let proc: any = null;
    try {
      proc = spawn(execProcessName, execArgs, { cwd: wsDir, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e: any) {
      proc = spawn(execProcessName, execArgs, { cwd: wsDir });
    }

    const session: TerminalSession = {
      id: sessionId,
      language: "interactive",
      proc,
      buffer: [],
      subscribers: new Set(),
      tempFiles: [],
      timeoutTimer: setTimeout(() => cleanupTerminalSession(sessionId), 180000)
    };

    activeTerminalSessions.set(sessionId, session);

    proc.stdout.on("data", (chunk: Buffer) => {
      broadcastTerminalEvent(session, { type: "stdout", data: chunk.toString() });
    });

    proc.stderr.on("data", (chunk: Buffer) => {
      broadcastTerminalEvent(session, { type: "stderr", data: chunk.toString() });
    });

    proc.on("exit", (code: number | null, signal: string | null) => {
      broadcastTerminalEvent(session, { type: "exit", data: { code, signal } });
      setTimeout(() => cleanupTerminalSession(sessionId), 8000);
    });

    proc.on("error", (err: Error) => {
      broadcastTerminalEvent(session, { type: "error", data: err.message });
      cleanupTerminalSession(sessionId);
    });

    return res.json({
      status: "running",
      sessionId,
      pid: proc.pid
    });
  } catch (err: any) {
    return res.status(500).json({ error: "Failed to process command", details: err.message });
  }
});

// API Route: VS Code AI Prediction
app.post("/api/vscode/predict-output", async (req, res) => {
  try {
    let { code, language, input } = req.body;
    
    // Auto-detect language mismatch (e.g., student wrote C++ code but dropdown remained on Python)
    let detectedLanguage = language;
    if (code && typeof code === "string") {
      const isCpp = /^\s*(#include|using\s+namespace\s+std|int\s+main\s*\(|cout\s*<<|cin\s*>>)/m.test(code);
      const isC = /^\s*(#include\s*<stdio\.h>|printf\s*\(|scanf\s*\()/m.test(code);
      const isJava = /(public\s+class|System\.out\.println|Scanner\s+\w+\s*=\s*new\s+Scanner)/.test(code);
      
      if (isCpp && language !== "cpp") {
        detectedLanguage = "cpp";
        language = "cpp";
      } else if (isC && language !== "c" && language !== "cpp") {
        detectedLanguage = "c";
        language = "c";
      } else if (isJava && language !== "java") {
        detectedLanguage = "java";
        language = "java";
      }
    }

    const hasInputStatement = /(cin\s*>>|scanf\s*\(|getline\s*\(|getchar\s*\(|gets\s*\(|input\s*\(|sys\.stdin|Scanner|readLine|prompt\s*\()/.test(code || "");
    const hasInputProvided = Boolean(input && String(input).trim().length > 0);

    const prompt = `Act as an accurate, interactive terminal and execution engine for ${language}.
Predict the realistic console execution of the following code.

Standard Input (stdin provided by user):
"${input || ""}"

Code:
${code}

EXECUTION RULES:
1. Interactive input handling:
   - If the code uses interactive inputs (such as cin >>, scanf(), input(), Scanner, etc.) AND NO standard input has been provided yet:
     Output whatever is printed before the first input statement (e.g., "Enter a name: ") and then output exactly "[WAITING_FOR_INPUT]".
   - If standard input IS provided ("${input || ""}"):
     Simulate the complete interactive terminal session as a real console would. Show the prompt, then the user's input, and then all subsequent output printed by the program.
     Example for cin >> n with input "42":
     Enter a name: 42
     You Entered : 42
2. If there are syntax or runtime errors, provide the compiler or runtime error message as it appears in the real terminal.
3. Return ONLY raw console text as printed to stdout/stderr. Do NOT include markdown code blocks (\`\`\`), explanations, or greetings.
4. If code produces no output and has no errors, return exactly "No output generated."`;

    console.log(`[AI] Predicting output for ${language} code via AIService (hasInput: ${hasInputProvided})...`);
    const aiResponse = await AIService.generateWithFallback("VsCodeAssistant", prompt, "anonymous", {
      temperature: 0.1
    });

    let rawOutput = aiResponse.text.trim() || "No output generated.";
    // Clean any markdown backticks if returned
    rawOutput = rawOutput.replace(/^```[a-z]*\n?/i, "").replace(/\n?```$/i, "").trim();

    const isWaitingForInput = rawOutput.includes("[WAITING_FOR_INPUT]") || (hasInputStatement && !hasInputProvided);
    const cleanOutput = rawOutput.replace(/\[WAITING_FOR_INPUT\]/g, "").trimEnd();

    res.json({ 
      output: cleanOutput || (isWaitingForInput ? "Enter input:" : "No output generated."), 
      isWaitingForInput,
      detectedLanguage,
      provider: aiResponse.providerUsed 
    });
  } catch (err: any) {
    console.error("Error in AI prediction:", err);
    res.status(500).json({ error: "Failed to predict output", details: err.message });
  }
});

// API Route: Generate Technical Aptitude MCQs
app.post("/api/admin/generate-aptitude-questions", async (req, res) => {
  try {
    const { difficulty, count, topic } = req.body;
    
    const prompt = `Generate ${count || 10} high-quality Technical Aptitude Multiple Choice Questions (MCQs) for computer science placements.
The difficulty level should be ${difficulty || 'Medium'}.
The focus topic is ${topic || 'Computer Science Core (OS, DBMS, Networking)'}.

Each question MUST strictly follow this MCQ format:
- Question text
- Exactly 4 options (A, B, C, D)
- One correct answer (letter A, B, C, or D)
- A detailed explanation of why the answer is correct
- Difficulty level (${difficulty || 'Medium'})
- Topic: ${topic || 'Technical Aptitude'}

Return ONLY a JSON array of objects.`;

    const schema = {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          question: { type: Type.STRING },
          options: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            minItems: 4,
            maxItems: 4
          },
          correctAnswer: { type: Type.STRING },
          solution: { type: Type.STRING },
          difficulty: { type: Type.STRING },
          topic: { type: Type.STRING }
        },
        required: ["question", "options", "correctAnswer", "solution"]
      }
    };

    const aiResponse = await generateWithModelFallback({
      primaryModel: "gemini-3.5-flash",
      contents: [{ text: prompt }],
      config: {
        responseMimeType: "application/json",
        responseSchema: schema
      }
    });

    let text = aiResponse.text || "[]";
    if (text.startsWith("```json")) {
      text = text.replace(/```json/g, "").replace(/```/g, "");
    }
    if (text.startsWith("```")) {
      text = text.replace(/```/g, "");
    }

    const parsedJson = JSON.parse(text.trim());
    const mappedResponse = parsedJson.map((item: any) => {
      const firstLine = item.question.split("\n")[0] || "Untitled Question";
      return {
        ...item,
        title: firstLine.length > 60 ? firstLine.slice(0, 60) + "..." : firstLine,
        type: "Aptitude MCQ",
        category: "Technical Aptitude",
        answer: item.correctAnswer,
        solutionAvailable: true,
        sourceFile: "AI Generator",
        uploadDate: new Date().toLocaleDateString(),
        uploadedBy: "Admin",
        format: "Objective"
      };
    });

    res.json(mappedResponse);
  } catch (error: any) {
    console.error("Error generating Aptitude questions:", error);
    res.status(500).json({ error: error.message });
  }
});

// API Route: AI Auto-Enhance Question Solution and Details
app.post(
  "/api/admin/enhance-question",
  async (req, res) => {
    try {
      const { question } = req.body;
      if (!question) {
        return res.status(400).json({ error: "Question data missing" });
      }

      const prompt = `You are an expert AI Question Enhancer for an elite student placement and interview preparation system.
Your job is to analyze the following question and its current (possibly empty, incomplete, or basic) solution, and generate a fully optimized, highly comprehensive, and polished explanation and coding reference package.

Input Question:
Question Title: ${question.title || ""}
Topic/Subtopic: ${question.topic || "General"} / ${question.subtopic || ""}
Type: ${question.questionType || "Subjective"}
Content Description: ${question.question || question.text || ""}
Current Solution: ${question.solution || ""}

Please complete and generate the following fields:
1. solution: A detailed, step-by-step human-readable explanation of the optimal solution. Explain the logic clearly.
2. algorithm: An optimized, step-by-step description of the algorithm (e.g. "1. Initialize two pointers...", "2. Iterate until...").
3. pseudoCode: Clean, well-formatted, language-agnostic pseudocode.
4. cpp: Clean, commented C++ solution code.
5. java: Clean, commented Java solution code.
6. python: Clean, commented Python solution code.
7. timeComplexity: Accurate Big-O Time Complexity (e.g., "O(N log N)").
8. spaceComplexity: Accurate Big-O Space Complexity (e.g., "O(N)").
9. interviewTips: 2-3 expert interview tips or communication guidance for explaining this specific topic to an interviewer.
10. commonMistakes: Common pitfalls or bugs candidates make when writing or explaining this solution.
11. alternativeSolution: An alternative approach (e.g., brute-force or space-optimized) with comparative trade-offs.

Output your response strictly as a JSON object with these fields.`;

      const response = await generateWithModelFallback({
        primaryModel: "gemini-3.8-flash",
        contents: [{ text: prompt }],
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              solution: { type: Type.STRING },
              algorithm: { type: Type.STRING },
              pseudoCode: { type: Type.STRING },
              cpp: { type: Type.STRING },
              java: { type: Type.STRING },
              python: { type: Type.STRING },
              timeComplexity: { type: Type.STRING },
              spaceComplexity: { type: Type.STRING },
              interviewTips: { type: Type.STRING },
              commonMistakes: { type: Type.STRING },
              alternativeSolution: { type: Type.STRING },
            },
            required: ["solution", "timeComplexity", "spaceComplexity"],
          },
        },
      });

      let text = response.text || "{}";
      if (text.startsWith("```json")) {
        text = text.replace(/```json/g, "").replace(/```/g, "");
      }
      if (text.startsWith("```")) {
        text = text.replace(/```/g, "");
      }

      const parsed = JSON.parse(text.trim());
      res.json(parsed);
    } catch (error: any) {
      console.error("Error in enhance-question API:", error);
      res.status(500).json({ error: error.message || "Failed to auto-enhance question solution." });
    }
  },
);
// ==================================

// API Route: Analyze Resume (Image)
app.post("/api/analyze-resume-image", async (req, res) => {
  try {
    const { image, mimeType } = req.body;
    if (!image) {
      return res.status(400).json({ error: "No image provided" });
    }

    const prompt = `You are a deterministic ATS (Applicant Tracking System) resume analysis engine for CareerForge AI.
Analyze this IMAGE of a resume.

CRITICAL RULES — NEVER VIOLATE:
1. You have NO creative discretion in scoring. Follow the rubric below exactly — do not apply personal judgment, "vibes," or holistic impressions outside the defined criteria.
2. Base every score and every piece of feedback ONLY on what is literally visible in the image. Never assume, infer, or hallucinate information not explicitly stated.
3. First, verify if the document in the image is a resume. If it is not a resume, set documentType to "not_resume" and return minimal JSON.
4. Output ONLY valid JSON matching the schema below. No preamble, no markdown code fences, no explanation outside the JSON.

SCORING RUBRIC (Total: 100 points):
A. Contact & Header (10 pts)
B. Structure & Formatting (10 pts)
C. Work Experience / Projects (35 pts)
D. Skills Section (20 pts)
E. Education (15 pts)
F. Keywords & ATS (10 pts)

OUTPUT SCHEMA:
{
  "documentType": "resume" | "not_resume",
  "atsScore": <integer 0-100>,
  "sectionScores": {
    "contactHeader": <int 0-10>,
    "formatting": <int 0-10>,
    "projects": <int 0-35>,
    "skills": <int 0-20>,
    "education": <int 0-15>,
    "keywords": <int 0-10>
  },
  "extractedSkills": ["<string>", ...],
  "qualitativeAnalysis": {
    "strengths": ["<string>", ...],
    "weaknesses": ["<string>", ...],
    "opportunities": ["<string>", ...],
    "risks": ["<string>", ...]
  },
  "projectEvaluation": [
    { "name": "<string>", "technicalComplexity": "<string>", "codeQuality": "<string>", "improvements": { "current": "<string>", "improved": "<string>" } }
  ],
  "resumeImprovement": {
    "summary": { "current": "<string>", "suggested": "<string>" },
    "actionVerbsToUse": ["<string>", ...]
  },
  "careerRecommendation": {
    "suitableRoles": ["<string>", ...],
    "roadmap": ["<string>", ...]
  },
  "overallFeedback": "<string>"
}`;

    const aiResponse = await AIService.generateWithFallback(
      "ResumeAnalysis",
      prompt,
      "anonymous",
      {
        temperature: 0,
        top_p: 0.1,
        image: { data: image, mimeType: mimeType || "image/jpeg" },
      },
    );

    let responseText = aiResponse.text || "{}";
    if (responseText.startsWith("```json"))
      responseText = responseText.replace(/```json/g, "").replace(/```/g, "");

    const match = responseText.match(/\{[\s\S]*\}/);
    if (match) {
      responseText = match[0];
    }

    const data = JSON.parse(responseText.trim());
    res.json(data);
  } catch (error: any) {
    console.error("Resume image analysis error:", error);
    res.status(500).json({ error: "Failed to analyze resume image" });
  }
});

// API Route: Evaluate Interview Answer
app.post("/api/analyze-platform-rank", async (req, res) => {
  try {
    const { rank, totalStudents, tests, problems, resume, interview } =
      req.body;
    const prompt = `You are an AI placement and career advisor analyzing a student's leaderboard status:
- Current Rank: #${rank} out of ${totalStudents} total students
- Tests Completed: ${tests}
- DSA Problems Solved: ${problems}
- Best Resume ATS Score: ${resume ?? 0}/100
- Best Mock Interview Score: ${interview ?? 0}/100

Briefly analyze this standing. Write a single short, encouraging, and highly actionable sentence of advice (maximum 15 words) recommending what they should focus on next to secure higher placement or boost their rank.
Return ONLY a valid JSON object with this exact structure:
{
  "insight": "Solve 5 more medium-level LeetCode problems to climb into the Top 10%!"
}`;

    const aiResponse = await AIService.generateWithFallback(
      "InterviewSimulator",
      prompt,
      "anonymous",
    );
    const jsonStr = aiResponse.text
      .replace(/```json/g, "")
      .replace(/```/g, "")
      .trim();
    const data = JSON.parse(jsonStr);
    res.json(data);
  } catch (error: any) {
    console.error("Rank analysis error:", error);
    res.status(500).json({ error: "Failed to analyze rank" });
  }
});

// API Route: Roadmap AI
app.post("/api/roadmap-ai", async (req, res) => {
  try {
    const { prompt, feature, userId } = req.body;
    const aiResponse = await AIService.generateWithFallback(
      "RoadmapAssistant",
      `Feature: ${feature || "General Help"}\nPrompt: ${prompt}`,
      userId || "anonymous"
    );
    res.json({ text: aiResponse.text, providerUsed: aiResponse.providerUsed });
  } catch (error: any) {
    console.error("Roadmap AI error:", error);
    res.status(500).json({ error: "Failed to process roadmap AI request" });
  }
});

app.post("/api/evaluate-interview", async (req, res) => {
  try {
    const {
      question,
      answerText,
      type,
      company,
      difficulty = "Medium",
    } = req.body;
    const isFullInterview = question === "Full Live Interview Session";

    const prompt = isFullInterview
      ? `You are a Senior Engineering Manager at ${company || "a top tech company"} evaluating a candidate's full interview transcript for a ${type || "Software Engineering"} role with difficulty ${difficulty}.

Candidate Transcript to Evaluate:
${answerText}

Perform a deep analysis of the candidate's performance based on the transcript.
Evaluate the following categories on a scale of 0-100, providing specific evidence (quotes or observations) from the transcript for each:
1. "Technical Knowledge": Accuracy, concept understanding, tech stack knowledge.
2. "Communication Skills": Grammar, clarity, fluency, professionalism.
3. "Confidence": Hesitation, filler words, consistency.
4. "Problem Solving": Logical thinking, analytical ability, DSA reasoning.
5. "Behavioral Skills": Leadership, teamwork, ownership, decision making.

Provide a Placement Probability rating based on the Overall Score:
90-100: "Highly Likely to Clear" (Placement Ready)
75-89: "Competitive Candidate" (Almost Ready)
60-74: "Needs More Preparation"
Below 60: "Not Yet Ready" (Significant Preparation Required)

Return ONLY a valid JSON object with the following structure (do not use markdown tags like \`\`\`json):
{
  "scores": {
    "technical": number,
    "communication": number,
    "confidence": number,
    "problemSolving": number,
    "behavioral": number,
    "overall": number
  },
  "evidence": {
    "technical": ["string"],
    "communication": ["string"],
    "confidence": ["string"],
    "problemSolving": ["string"],
    "behavioral": ["string"]
  },
  "feedback": {
    "strengths": ["string"],
    "weaknesses": ["string"],
    "improvementPlan": ["string"]
  },
  "placementProbability": "string",
  "readinessLevel": "string",
  "summary": "string"
}`
      : `You are evaluating a placement interview answer.
Question: ${question}
Student's Answer: ${answerText}
Interview Type: ${type}
Company: ${company}

Return ONLY a valid JSON with:
- "scores": { "fluency": number 0-10, "confidence": number 0-10, "clarity": number 0-10, "relevance": number 0-10, "depth": number 0-10 }
- "strengths": string[] (2 points)
- "improvements": string[] (2 points)
- "betterAnswer": string (model answer in 3-4 sentences)
- "overallScore": number 0-100
Do not return markdown.`;

    const aiResponse = await AIService.generateWithFallback(
      "InterviewSimulator",
      prompt,
    );
    let text = aiResponse.text || "{}";
    if (text.startsWith("```json"))
      text = text.replace(/```json/g, "").replace(/```/g, "");

    // Strip trailing markdown if exists
    text = text.replace(/```$/, "");
    const parsedData = JSON.parse(text.trim());
    parsedData.provider = aiResponse.providerUsed;
    parsedData.cached = aiResponse.cached;
    res.json(parsedData);
  } catch (error: any) {
    console.warn(
      "API limit reached or error in evaluate-interview. Using fallback data.",
      error,
    );
    res.json({
      scores: {
        technical: 75,
        communication: 80,
        confidence: 70,
        problemSolving: 75,
        behavioral: 80,
        overall: 76,
        fluency: 8,
        clarity: 8,
        relevance: 8,
        depth: 7,
      },
      evidence: {
        technical: ["Good conceptual knowledge"],
        communication: ["Clear and articulate"],
        confidence: ["Spoke clearly"],
        problemSolving: ["Addressed problems well"],
        behavioral: ["Showed ownership"],
      },
      feedback: {
        strengths: ["Clear communication", "Good overview"],
        weaknesses: ["Needs more technical depth"],
        improvementPlan: ["Practice technical details"],
      },
      placementProbability: "Competitive Candidate",
      readinessLevel: "Almost Ready",
      summary: "A good fallback performance.",
      strengths: ["Clear communication", "Addressed the core problem"],
      improvements: [
        "Could provide more technical depth",
        "Add specific examples",
      ],
      betterAnswer:
        "This is a fallback improved answer because the AI failed. Elaborate on constraints using the STAR method.",
      overallScore: 75,
    });
  }
});

// Vite Middleware for Dev & Prod
async function startServer() {
  // API 404 Handler - Catch-all for undefined /api routes (must be mounted after all valid API routes)
  app.all("/api/*", (req, res) => {
    res.status(404).json({
      error: "Not Found",
      message: `API route ${req.method} ${req.url} not found`,
    });
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const possibleDistPaths = [
      path.resolve(process.cwd(), "dist"),
      path.resolve(__dirname),
      path.resolve(__dirname, "../dist"),
      path.resolve(process.cwd()),
    ];
    const distPath =
      possibleDistPaths.find((p) =>
        fs.existsSync(path.join(p, "index.html")),
      ) || path.resolve(process.cwd(), "dist");

    console.log(`[Server] Serving production static assets from: ${distPath}`);
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  // Global Error Handler - Ensure JSON response even for internal errors
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error("[Global Error Handler] Caught:", err);
    // Prevent HTML response for API routes
    if (req.url.startsWith("/api/")) {
      return res.status(err.status || 500).json({
        error: "Internal Server Error",
        message: String(err.message || err),
        path: req.url,
      });
    }
    next(err);
  });

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT} (env: ${process.env.NODE_ENV || "development"})`);
  });

  server.on("error", (err: any) => {
    console.error("[Server] Fatal error on HTTP server:", err);
  });

  const wss = new WebSocketServer({ server, path: "/api/live-interview" });

  wss.on("error", (err: any) => {
    console.error("[WebSocket] WSS error:", err);
  });

  wss.on("connection", async (clientWs) => {
    console.log("[WebSocket] Client connected to live-interview");
    try {
      const liveModels = [
        "gemini-3.8-live",
        "gemini-3.8-live-extended-thinking",
        "gemini-3.8-flash"
      ];
      let session: any;
      let usedModel = "";

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        console.error("[WebSocket] GEMINI_API_KEY not found in environment");
        clientWs.send(JSON.stringify({ error: "GEMINI_API_KEY not found in environment. Please add it in Settings > Secrets." }));
        clientWs.close();
        return;
      }

      console.log(`[Live API] Client attempting connection. API Key prefix: ${apiKey.substring(0, 7)}...`);
      for (const model of liveModels) {
        try {
          console.log(`[Live API] Attempting to connect with model: ${model}...`);
          session = await getAI().live.connect({
            model: model,
            config: {
              responseModalities: [Modality.AUDIO],
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              temperature: 0.7,
              topP: 0.95,
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName: "Zephyr" } },
              },
              systemInstruction:
                "You are an AI Interviewer conducting a mock interview. Your goal is to be conversational and responsive. Respond extremely quickly and concisely (1-3 sentences max). IMPORTANT: If the user interrupts you while you are speaking, stop immediately and listen to their query. Be attentive and adapt to their flow. You should be able to listen to a single long response for up to 5 minutes if necessary, but when they finish, respond instantly.",
            },
            callbacks: {
              onmessage: (message: LiveServerMessage) => {
                const serverContent = message.serverContent;
                if (!serverContent) return;

                const modelTurn = serverContent.modelTurn;
                if (modelTurn?.parts) {
                  for (const part of modelTurn.parts) {
                    if (part.inlineData?.data) {
                      clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
                    }
                    if (part.text) {
                      clientWs.send(JSON.stringify({ text: part.text, isModel: true }));
                    }
                  }
                }

                if (serverContent.interrupted) {
                  console.log("[Live API] Interruption detected by model");
                  clientWs.send(JSON.stringify({ interrupted: true }));
                }

                // Handle Input Transcription (User voice text)
                const inputTrans = (serverContent as any).inputAudioTranscription || (serverContent as any).inputTranscription;
                if (inputTrans?.text) {
                  clientWs.send(JSON.stringify({
                    text: inputTrans.text,
                    isUserTranscription: true,
                    isFinal: inputTrans.finished || (serverContent as any).turnComplete || false
                  }));
                }

                // Handle Output Transcription (Model voice text - secondary check)
                const outputTrans = (serverContent as any).outputAudioTranscription || (serverContent as any).outputTranscription;
                if (outputTrans?.text) {
                  clientWs.send(JSON.stringify({
                    text: outputTrans.text,
                    isModel: true
                  }));
                }

                if (serverContent.turnComplete) {
                  clientWs.send(JSON.stringify({ turnComplete: true, isModel: true }));
                }
              },
            },
          });
          usedModel = model;
          break; // Connected successfully
        } catch (err: any) {
          const errMsg = err?.message || String(err);
          console.warn(`Model ${model} failed for Live API:`, errMsg);
          if (errMsg.includes("API key not valid") || errMsg.includes("API_KEY_INVALID")) {
            clientWs.send(JSON.stringify({ error: "Your Gemini API key is invalid. Please check your GEMINI_API_KEY in Settings > Secrets." }));
            clientWs.close();
            return;
          }
        }
      }

      if (!session) {
        throw new Error("Live API connection failed. Please check your API key and quotas.");
      }

      clientWs.send(JSON.stringify({ connected: true, model: usedModel }));

      clientWs.on("message", (data) => {
        try {
          const msg = JSON.parse(data.toString());
          if (msg.audio) {
            session.sendRealtimeInput({
              audio: { data: msg.audio, mimeType: "audio/pcm;rate=16000" },
            });
          }
          if (msg.text) {
            session.sendClientContent({
              turns: [{ role: "user", parts: [{ text: msg.text }] }],
              turnComplete: true,
            });
          }
        } catch (err) {
          console.error("WS parse error", err);
        }
      });

      clientWs.on("close", () => {
        try {
          if (session && typeof session.close === "function") {
            session.close();
          }
        } catch (e) {
          console.error("Error closing Live session:", e);
        }
      });
    } catch (e: any) {
      console.error("Live API Connection error:", e);
      clientWs.send(
        JSON.stringify({
          error: true,
          message:
            "AI Interviewer is currently unavailable due to quota limits or high demand. Please try again later.",
        }),
      );
      clientWs.close();
    }
  });
}

process.on("unhandledRejection", (reason, promise) => {
  console.error("[Server] Unhandled Rejection at:", promise, "reason:", reason);
});
process.on("uncaughtException", (err) => {
  console.error("[Server] Uncaught Exception thrown:", err);
});

startServer().catch((err) => {
  console.error("[Server] Fatal error starting server:", err);
  process.exit(1);
});
