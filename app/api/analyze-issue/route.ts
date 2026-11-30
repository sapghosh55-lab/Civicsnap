import { GoogleGenAI } from "@google/genai";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  CivicAnalysisSchema,
  REPORT_LANGUAGES,
  clampNonNegative,
  clampScore,
  type ReportLanguage,
} from "@/lib/schema";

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
  name?: string;
  address?: NominatimAddress;
}

const MAX_BASE64_LENGTH = 4_000_000;
const GEMINI_TIMEOUT_MS = 25_000;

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
  const match = trimmed.match(/^data:[^;]+;base64,(.+)$/i);
  return match ? match[1].trim() : trimmed;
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
  const fallbackCoords = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lon)}&addressdetails=1&extratags=1&namedetails=1`;

    const response = await fetch(url, {
      headers: {
        "User-Agent": "CivicSnap-GlobalTriage/3.0",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(4000),
    });

    if (!response.ok) {
      return {
        geoMetadata: `Coordinates: ${fallbackCoords} (reverse geocode HTTP ${response.status})`,
        resolvedAddress: fallbackCoords,
        countryRegion: "Global",
      };
    }

    const data = (await response.json()) as NominatimResponse;
    const addr = data.address;
    const locality =
      addr?.city ?? addr?.town ?? addr?.village ?? addr?.suburb ?? addr?.neighbourhood;
    const country = addr?.country;
    const countryRegion = [addr?.state, country]
      .filter((x): x is string => Boolean(x && x.trim()))
      .join(", ") || "Global";

    const feature = [addr?.amenity, addr?.building, addr?.road]
      .filter((x): x is string => Boolean(x && x.trim()))
      .join(" / ");

    const poiTag = [data.category, data.type]
      .filter((x): x is string => Boolean(x && x.trim()))
      .join(":");

    const displayName = data.display_name?.trim() || fallbackCoords;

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
      geoMetadata: `Coordinates: ${fallbackCoords} (reverse geocode timed out)`,
      resolvedAddress: fallbackCoords,
      countryRegion: "Global",
    };
  }
}

function buildGlobalPrompt(params: {
  geoMetadata: string;
  manualLocation: string;
  userContextNote: string;
  language: ReportLanguage;
}): string {
  return [
    "You are CivicSnap's Global Scenario-Aware Triage & Anti-Bluff Verification Officer.",
    "",
    "CONTEXT INPUTS:",
    `- Reverse Geocode Metadata: ${params.geoMetadata}`,
    `- User Location / Venue Input: ${params.manualLocation || "Not provided"}`,
    `- User Context Note: ${params.userContextNote || "None"}`,
    `- Target Drafting Language: ${params.language}`,
    "",
    "MANDATORY SYSTEM DIRECTIVES:",
    "1. ANTI-BLUFF GATE FIRST: Inspect the photo critically. If it is a selfie, meme, screenshot of a monitor/phone, cartoon, blank/black frame, stock watermark, or everyday non-hazard personal object (e.g., coffee mug, desk clutter), set isAuthenticIssue = false, authenticityScore < 50, and explain clearly in bluffReason.",
    "2. UNIVERSAL GLOBAL SCENARIO UNDERSTANDING: Do NOT default to city municipality. Infer the exact real-world setting from visual clues (railway tracks/platform, hospital corridor/ward, school/college classroom/campus, highway signage, apartment/mall interior, power transformer/utility pole, park/river, or public street) combined with geoMetadata and manualLocation anywhere in the world.",
    "3. CONCERNED AUTHORITY ROUTING: Assign the exact tier1Authority responsible for this scenario and country/region. Set isInternalJurisdiction = true whenever a specialized or internal authority (College/School Estate Office, Hospital Admin, Railway/Metro/Airport Ops, Mall Ops, RWA/Society, Highway Authority, Power/Telecom Utility) must handle the issue before any municipal body. Set isPublicSpillover = true if an internal/private hazard threatens public streets or external citizens. Provide logical tier2Authority (statutory escalation) and tier3Oversight (MP / Parliamentary / Executive oversight).",
    "4. MULTILINGUAL DRAFTING: Write formalSubject, formalComplaint (authoritative 3 paragraphs addressed strictly to tier1Authority with visualEvidence, location, and tier1SlaHours expectation), and publicOrInternalNotice (under 260 chars; internal facility alert without municipal tags if isInternalJurisdiction is true) strictly in the Target Drafting Language.",
  ].join("\n");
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
      geoMetadata: "GPS not provided — rely on visual scene and manual location",
      resolvedAddress: null,
      countryRegion: "Global",
    };

  const resolvedLocation =
    manualLocation && geo.resolvedAddress
      ? `${manualLocation} (${geo.resolvedAddress})`
      : manualLocation || geo.resolvedAddress || "Location inferred from scene";

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: "Server configuration error: GEMINI_API_KEY is not set." },
      { status: 500 }
    );
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const prompt = buildGlobalPrompt({
      geoMetadata: geo.geoMetadata,
      manualLocation,
      userContextNote,
      language,
    });

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [
        {
          inlineData: {
            data: cleanBase64,
            mimeType,
          },
        },
        {
          text: prompt,
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseJsonSchema: z.toJSONSchema(CivicAnalysisSchema),
        abortSignal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
      },
    });

    const rawText = response.text;
    if (!rawText) {
      throw new Error("Gemini returned an empty response.");
    }

    const parsedJson: unknown = JSON.parse(rawText);
    const parsed = CivicAnalysisSchema.parse(parsedJson);

    const analysis = {
      ...parsed,
      authenticityScore: clampScore(parsed.authenticityScore),
      confidenceScore: clampScore(parsed.confidenceScore),
      tier1SlaHours: Math.max(1, clampNonNegative(parsed.tier1SlaHours, 24)),
      estimatedBudgetUsd: clampNonNegative(parsed.estimatedBudgetUsd, 250),
    };

    return NextResponse.json({
      analysis,
      resolvedLocation,
      countryRegion: geo.countryRegion,
    });
  } catch (error) {
    console.error("Global scenario analysis error:", error);
    const isTimeout =
      error instanceof DOMException &&
      (error.name === "TimeoutError" || error.name === "AbortError");
    const message =
      error instanceof Error ? error.message : "Failed to analyze image.";

    if (isTimeout) {
      return NextResponse.json(
        { error: "Gemini analysis timed out. Please retry.", details: message },
        { status: 504 }
      );
    }

    return NextResponse.json(
      { error: "Upstream analysis failed.", details: message },
      { status: 500 }
    );
  }
}
