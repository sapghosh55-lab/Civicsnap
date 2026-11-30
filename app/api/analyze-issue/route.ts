import { NextRequest, NextResponse } from "next/server";
import {
  CIVIC_CATEGORIES,
  CIVIC_SEVERITIES,
  CivicAnalysisSchema,
  REPORT_LANGUAGES,
  SCENARIO_DOMAINS,
  clampNonNegative,
  clampScore,
  type CivicAnalysis,
  type CivicCategory,
  type CivicSeverity,
  type ReportLanguage,
  type ScenarioDomain,
} from "@/lib/schema";

export const maxDuration = 60;

const GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.6-flash",
  "gemini-3.8-flash",
  "gemini-3.1-flash-lite",
] as const;

const GROQ_VISION_MODEL = "qwen/qwen3.8-27b";
const NOMINATIM_TIMEOUT_MS = 2_000;
const PROVIDER_TIMEOUT_MS = 12_000;
const MAX_BASE64_LENGTH = 4_000_000;

interface AnalyzeRequestBody {
  imageBase64?: unknown;
  mimeType?: unknown;
  lat?: unknown;
  lon?: unknown;
  manualLocation?: unknown;
  userContextNote?: unknown;
  language?: unknown;
}

interface NominatimAddress {
  country?: string;
  state?: string;
  city?: string;
  town?: string;
  village?: string;
  suburb?: string;
  neighbourhood?: string;
  amenity?: string;
  building?: string;
  road?: string;
}

interface NominatimResponse {
  display_name?: string;
  category?: string;
  type?: string;
  address?: NominatimAddress;
}

interface GeminiRestResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  error?: {
    message?: string;
    code?: number;
  };
}

interface GroqChatResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
  error?: {
    message?: string;
  };
}

function isValidCoord(val: unknown, min: number, max: number): val is number {
  return (
    typeof val === "number" &&
    Number.isFinite(val) &&
    val >= min &&
    val <= max
  );
}

function normalizeBase64(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^data:image\/[^;]+;base64,(.+)$/i);
  if (match) return match[1].trim();
  const genericMatch = trimmed.match(/^data:[^;]+;base64,(.+)$/i);
  return genericMatch ? genericMatch[1].trim() : trimmed;
}

function normalizeLanguage(value: unknown): ReportLanguage {
  if (
    typeof value === "string" &&
    (REPORT_LANGUAGES as readonly string[]).includes(value)
  ) {
    return value as ReportLanguage;
  }
  return "English";
}

interface ReverseGeoOutcome {
  geoMetadata: string;
  resolvedAddress: string | null;
  countryRegion: string;
}

async function reverseGeocodeGlobal(
  lat: number,
  lon: number
): Promise<ReverseGeoOutcome> {
  const rawCoords = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lon)}&addressdetails=1&extratags=1&namedetails=1`;

    const response = await fetch(url, {
      headers: {
        "User-Agent": "CivicSnap-GlobalTriage/3.0",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(NOMINATIM_TIMEOUT_MS),
    });

    if (!response.ok) {
      return {
        geoMetadata: `Coordinates: ${rawCoords}`,
        resolvedAddress: rawCoords,
        countryRegion: "Global",
      };
    }

    const data = (await response.json()) as NominatimResponse;
    const addr = data.address;
    const locality =
      addr?.city ??
      addr?.town ??
      addr?.village ??
      addr?.suburb ??
      addr?.neighbourhood;
    const country = addr?.country;
    const countryRegion =
      [addr?.state, country]
        .filter((x): x is string => Boolean(x && x.trim()))
        .join(", ") || "Global";

    const feature = [addr?.amenity, addr?.building, addr?.road]
      .filter((x): x is string => Boolean(x && x.trim()))
      .join(" / ");

    const poiTag = [data.category, data.type]
      .filter((x): x is string => Boolean(x && x.trim()))
      .join(":");

    const displayName = data.display_name?.trim() || rawCoords;

    const geoMetadata = [
      `display_name=${displayName}`,
      poiTag ? `osm_poi=${poiTag}` : "",
      feature ? `feature=${feature}` : "",
      locality ? `locality=${locality}` : "",
      country ? `country=${country}` : "",
    ]
      .filter(Boolean)
      .join(" | ");

    return {
      geoMetadata,
      resolvedAddress: displayName,
      countryRegion,
    };
  } catch {
    return {
      geoMetadata: `Coordinates: ${rawCoords}`,
      resolvedAddress: rawCoords,
      countryRegion: "Global",
    };
  }
}

function buildVisionPrompt(
  geoMetadata: string,
  manualLocation: string,
  userContextNote: string,
  language: ReportLanguage
): string {
  return [
    "You are CivicSnap's Global Scenario-Aware Triage & Anti-Bluff Verification Officer.",
    "Inspect the attached image and return ONE raw JSON object ONLY (no markdown fences, no commentary).",
    "",
    "CONTEXT:",
    `- Reverse Geocode Metadata: ${geoMetadata}`,
    `- User Location / Venue Input: ${manualLocation || "Not provided"}`,
    `- User Context Note: ${userContextNote || "None"}`,
    `- Output Language (strictly one of English, Hindi, Bengali): ${language}`,
    "",
    "CRITICAL RULES:",
    "1. ANTI-BLUFF VERIFICATION FIRST: Reject selfies, memes, screenshots of screens, cartoons, blank frames, stock watermarks, or personal indoor non-hazard items (e.g., coffee mug, keyboard, desk clutter) by setting isAuthenticIssue=false, authenticityScore<50, and explaining why in bluffReason.",
    "2. GLOBAL SCENARIO ROUTING ACROSS ALL DOMAINS: Infer the real-world setting from visual clues + geoMetadata + manualLocation anywhere in the world. Never default to city municipality if inside a school/campus, hospital, railway/metro/airport, highway, apartment/mall, or utility facility.",
    "3. CONCERNED AUTHORITY ROUTING: Assign exact tier1Authority, tier1ContactHint, tier1SlaHours, tier2Authority, and tier3Oversight. Set isInternalJurisdiction=true when an institutional/specialized authority handles Tier 1 before a municipality.",
    `4. LANGUAGE: Write formalSubject, formalComplaint (3 authoritative paragraphs addressed to tier1Authority), and publicOrInternalNotice (<260 chars; internal notice without municipal tags if isInternalJurisdiction=true) strictly in ${language}.`,
    "",
    "REQUIRED JSON KEYS & ALLOWED ENUM VALUES:",
    "{",
    '  "isAuthenticIssue": boolean,',
    '  "authenticityScore": number (0 to 100),',
    '  "bluffReason": string (empty string "" if authentic),',
    '  "containsPii": boolean (true if clear human faces or vehicle license plates are visible),',
    '  "issueTitle": string (concise 4-7 word headline),',
    `  "scenarioDomain": one of [${SCENARIO_DOMAINS.map((d) => `"${d}"`).join(", ")}],`,
    '  "isInternalJurisdiction": boolean,',
    '  "isPublicSpillover": boolean,',
    `  "category": one of [${CIVIC_CATEGORIES.map((c) => `"${c}"`).join(", ")}],`,
    `  "severity": one of [${CIVIC_SEVERITIES.map((s) => `"${s}"`).join(", ")}],`,
    '  "confidenceScore": number (0 to 100),',
    '  "tier1Authority": string,',
    '  "tier1ContactHint": string,',
    '  "tier1SlaHours": number (e.g. 6, 12, 24, 48),',
    '  "tier2Authority": string,',
    '  "tier3Oversight": string,',
    '  "visualEvidence": string (objective 2-sentence audit of visible hazard, scale, and risk),',
    '  "estimatedBudgetUsd": number (rough repair cost in USD),',
    '  "formalSubject": string,',
    '  "formalComplaint": string (3 paragraphs addressed strictly to tier1Authority),',
    '  "publicOrInternalNotice": string (under 260 characters)',
    "}",
  ].join("\n");
}

function extractJsonObjectString(rawText: string): string {
  const withoutFences = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const firstBrace = withoutFences.indexOf("{");
  const lastBrace = withoutFences.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return withoutFences.slice(firstBrace, lastBrace + 1);
  }
  return withoutFences;
}

function matchEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T
): T {
  if (typeof value === "string") {
    const exact = allowed.find((item) => item === value);
    if (exact) return exact;
    const ci = allowed.find(
      (item) => item.toLowerCase() === value.trim().toLowerCase()
    );
    if (ci) return ci;
  }
  return fallback;
}

function asNonEmptyString(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : fallback;
}

function parseAndNormalizeAnalysis(rawText: string): CivicAnalysis {
  const jsonString = extractJsonObjectString(rawText);
  const parsedRaw: unknown = JSON.parse(jsonString);

  if (!parsedRaw || typeof parsedRaw !== "object") {
    throw new Error("Model output is not a JSON object.");
  }

  const obj = parsedRaw as Record<string, unknown>;
  const isAuthentic =
    typeof obj.isAuthenticIssue === "boolean" ? obj.isAuthenticIssue : true;
  const authScore = clampScore(
    typeof obj.authenticityScore === "number"
      ? obj.authenticityScore
      : isAuthentic
        ? 85
        : 20
  );
  const confScore = clampScore(
    typeof obj.confidenceScore === "number" ? obj.confidenceScore : 85
  );

  const scenarioDomain = matchEnum<ScenarioDomain>(
    obj.scenarioDomain,
    SCENARIO_DOMAINS,
    "MUNICIPAL_CIVIC"
  );
  const category = matchEnum<CivicCategory>(
    obj.category,
    CIVIC_CATEGORIES,
    "Public Safety Hazard"
  );
  const severity = matchEnum<CivicSeverity>(
    obj.severity,
    CIVIC_SEVERITIES,
    "Medium"
  );

  const tier1Authority = asNonEmptyString(
    obj.tier1Authority,
    "Concerned Local Operations Authority"
  );
  const issueTitle = asNonEmptyString(
    obj.issueTitle,
    "Reported Civic Infrastructure Hazard"
  );

  const normalizedCandidate: Record<string, unknown> = {
    isAuthenticIssue: isAuthentic,
    authenticityScore: authScore,
    bluffReason: typeof obj.bluffReason === "string" ? obj.bluffReason.trim() : "",
    containsPii: typeof obj.containsPii === "boolean" ? obj.containsPii : false,
    issueTitle,
    scenarioDomain,
    isInternalJurisdiction:
      typeof obj.isInternalJurisdiction === "boolean"
        ? obj.isInternalJurisdiction
        : false,
    isPublicSpillover:
      typeof obj.isPublicSpillover === "boolean" ? obj.isPublicSpillover : false,
    category,
    severity,
    confidenceScore: confScore,
    tier1Authority,
    tier1ContactHint: asNonEmptyString(
      obj.tier1ContactHint,
      "operations-desk@authority.local"
    ),
    tier1SlaHours: Math.max(
      1,
      clampNonNegative(
        typeof obj.tier1SlaHours === "number" ? obj.tier1SlaHours : 24,
        24
      )
    ),
    tier2Authority: asNonEmptyString(
      obj.tier2Authority,
      "Statutory Supervisory Directorate"
    ),
    tier3Oversight: asNonEmptyString(
      obj.tier3Oversight,
      "Parliamentary / MP Constituency Oversight"
    ),
    visualEvidence: asNonEmptyString(
      obj.visualEvidence,
      "Visual inspection indicates an actionable infrastructure or safety issue requiring field verification."
    ),
    estimatedBudgetUsd: clampNonNegative(
      typeof obj.estimatedBudgetUsd === "number" ? obj.estimatedBudgetUsd : 300,
      300
    ),
    formalSubject: asNonEmptyString(
      obj.formalSubject,
      `Action Required: ${issueTitle}`
    ),
    formalComplaint: asNonEmptyString(
      obj.formalComplaint,
      `To ${tier1Authority},\n\nThis report documents "${issueTitle}" observed at the submitted location. Please inspect the hazard and initiate remedial maintenance.\n\nKindly acknowledge receipt and provide a tracking reference.`
    ),
    publicOrInternalNotice: asNonEmptyString(
      obj.publicOrInternalNotice,
      `${issueTitle} logged for ${tier1Authority}. #CivicSnap`
    ),
  };

  const validated = CivicAnalysisSchema.safeParse(normalizedCandidate);
  if (!validated.success) {
    throw new Error(
      `Schema validation failed: ${validated.error.issues
        .map((i) => i.path.join("."))
        .join(", ")}`
    );
  }

  return validated.data;
}

async function callGeminiRest(
  model: string,
  apiKey: string,
  mimeType: string,
  cleanBase64: string,
  prompt: string
): Promise<CivicAnalysis> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              inline_data: {
                mime_type: mimeType,
                data: cleanBase64,
              },
            },
            {
              text: prompt,
            },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.2,
      },
    }),
  });

  if (!response.ok) {
    let errDetail = `HTTP ${response.status}`;
    try {
      const errJson = (await response.json()) as GeminiRestResponse;
      if (errJson.error?.message) {
        errDetail = `HTTP ${response.status} (${errJson.error.message})`;
      }
    } catch {
      // Ignore non-JSON error body
    }
    throw new Error(errDetail);
  }

  const data = (await response.json()) as GeminiRestResponse;
  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error("Empty candidate text");
  }

  return parseAndNormalizeAnalysis(rawText);
}

async function callGroqVision(
  groqKey: string,
  mimeType: string,
  cleanBase64: string,
  prompt: string
): Promise<CivicAnalysis> {
  const response = await fetch(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${groqKey}`,
      },
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      body: JSON.stringify({
        model: GROQ_VISION_MODEL,
        response_format: { type: "json_object" },
        temperature: 0.2,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              {
                type: "image_url",
                image_url: {
                  url: `data:${mimeType};base64,${cleanBase64}`,
                },
              },
            ],
          },
        ],
      }),
    }
  );

  if (!response.ok) {
    let errDetail = `HTTP ${response.status}`;
    try {
      const errJson = (await response.json()) as GroqChatResponse;
      if (errJson.error?.message) {
        errDetail = `HTTP ${response.status} (${errJson.error.message})`;
      }
    } catch {
      // Ignore non-JSON error body
    }
    throw new Error(errDetail);
  }

  const data = (await response.json()) as GroqChatResponse;
  const rawText = data.choices?.[0]?.message?.content;
  if (!rawText) {
    throw new Error("Empty Groq completion content");
  }

  return parseAndNormalizeAnalysis(rawText);
}

export async function POST(request: NextRequest) {
  let body: AnalyzeRequestBody;

  try {
    body = (await request.json()) as AnalyzeRequestBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  if (
    !body ||
    typeof body.imageBase64 !== "string" ||
    !normalizeBase64(body.imageBase64)
  ) {
    return NextResponse.json(
      { error: "Missing or empty imageBase64." },
      { status: 400 }
    );
  }

  const cleanBase64 = normalizeBase64(body.imageBase64);
  if (cleanBase64.length > MAX_BASE64_LENGTH) {
    return NextResponse.json(
      { error: "Image payload exceeds 4 MB limit." },
      { status: 413 }
    );
  }

  const mimeType =
    typeof body.mimeType === "string" && body.mimeType.trim()
      ? body.mimeType.trim()
      : "image/jpeg";

  const hasValidCoords =
    isValidCoord(body.lat, -90, 90) && isValidCoord(body.lon, -180, 180);
  const coords = hasValidCoords
    ? { lat: body.lat as number, lon: body.lon as number }
    : null;

  const manualLocation =
    typeof body.manualLocation === "string" ? body.manualLocation.trim() : "";
  const userContextNote =
    typeof body.userContextNote === "string" ? body.userContextNote.trim() : "";
  const language = normalizeLanguage(body.language);

  const geo = coords
    ? await reverseGeocodeGlobal(coords.lat, coords.lon)
    : {
        geoMetadata:
          "GPS not provided — rely on visual scene and manual location",
        resolvedAddress: null,
        countryRegion: "Global",
      };

  const resolvedLocation =
    manualLocation && geo.resolvedAddress
      ? `${manualLocation} (${geo.resolvedAddress})`
      : manualLocation || geo.resolvedAddress || "Location inferred from scene";

  const prompt = buildVisionPrompt(
    geo.geoMetadata,
    manualLocation,
    userContextNote,
    language
  );

  const attemptErrors: string[] = [];
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const groqKey = process.env.GROQ_API_KEY?.trim();

  const tryProvider = async (
    label: string,
    executor: () => Promise<CivicAnalysis>
  ): Promise<CivicAnalysis | null> => {
    try {
      return await executor();
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === "TimeoutError"
          ? "Timed out after 12s"
          : err instanceof Error
            ? err.message
            : "Unknown error";
      const entry = `${label}: ${msg}`;
      console.error(`[Vision Cascade] ${entry}`);
      attemptErrors.push(entry);
      return null;
    }
  };

  // Step A: Gemini REST Cascade
  if (geminiKey) {
    for (const model of GEMINI_MODELS) {
      const analysis = await tryProvider(model, () =>
        callGeminiRest(model, geminiKey, mimeType, cleanBase64, prompt)
      );
      if (analysis) {
        return NextResponse.json({
          analysis,
          resolvedLocation,
          countryRegion: geo.countryRegion,
          modelUsed: model,
        });
      }
    }
  } else {
    attemptErrors.push("Gemini skipped: GEMINI_API_KEY not configured");
  }

  // Step B: Groq Vision Fallback
  if (groqKey) {
    const analysis = await tryProvider(`groq/${GROQ_VISION_MODEL}`, () =>
      callGroqVision(groqKey, mimeType, cleanBase64, prompt)
    );
    if (analysis) {
      return NextResponse.json({
        analysis,
        resolvedLocation,
        countryRegion: geo.countryRegion,
        modelUsed: `groq/${GROQ_VISION_MODEL}`,
      });
    }
  } else {
    attemptErrors.push("Groq skipped: GROQ_API_KEY not configured");
  }

  return NextResponse.json(
    { error: attemptErrors.join(" | ") },
    { status: 502 }
  );
}
