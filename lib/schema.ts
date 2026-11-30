import { z } from "zod";

export type UserRole = "CITIZEN" | "AUTHORITY" | "MP";

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  subtitle: string;
  jurisdictionScope: string;
}

export const SCENARIO_DOMAINS = [
  "EDUCATIONAL_INSTITUTION",
  "HEALTHCARE_FACILITY",
  "TRANSIT_RAIL_AIRPORT",
  "HIGHWAY_EXPRESSWAY",
  "PRIVATE_RESIDENTIAL_COMMERCIAL",
  "POWER_WATER_TELECOM_UTILITY",
  "ENVIRONMENT_PARKS",
  "PUBLIC_SAFETY_EMERGENCY",
  "MUNICIPAL_CIVIC",
] as const;

export type ScenarioDomain = (typeof SCENARIO_DOMAINS)[number];

export const CIVIC_CATEGORIES = [
  "Road & Pothole",
  "Sanitation & Waste",
  "Electrical & Lighting",
  "Water & Drainage",
  "Structural & Facility",
  "Transit & Station",
  "Public Safety Hazard",
  "Environmental Hazard",
] as const;

export type CivicCategory = (typeof CIVIC_CATEGORIES)[number];

export const CIVIC_SEVERITIES = ["Low", "Medium", "High", "Critical"] as const;
export type CivicSeverity = (typeof CIVIC_SEVERITIES)[number];

export const REPORT_LANGUAGES = ["English", "Hindi", "Bengali"] as const;
export type ReportLanguage = (typeof REPORT_LANGUAGES)[number];

export type ReportStatus =
  | "Quarantined"
  | "Open"
  | "Acknowledged"
  | "In Progress"
  | "Escalated"
  | "Resolved";

/**
 * Flat, Gemini-compatible structured output schema.
 * Strictly omits Zod numeric .min()/.max()/.positive()/.int() validators so
 * z.toJSONSchema() remains accepted by Gemini Structured Outputs.
 */
export const CivicAnalysisSchema = z.object({
  isAuthenticIssue: z
    .boolean()
    .describe(
      "true if genuine real-world infrastructure, facility, safety, transit, utility, or sanitation issue; false if selfie, meme, blank, stock watermark, screen-of-screen photo, or prank/bluff"
    ),
  authenticityScore: z
    .number()
    .describe(
      "0 to 100 confidence that photo is authentic real-world evidence"
    ),
  bluffReason: z
    .string()
    .describe(
      "Short reason if rejected as bluff/non-issue; otherwise empty string"
    ),
  containsPii: z
    .boolean()
    .describe(
      "true if clear human faces or vehicle license plates are visible"
    ),
  issueTitle: z.string().describe("Concise 4-7 word headline"),
  scenarioDomain: z
    .enum(SCENARIO_DOMAINS)
    .describe(
      "Dynamically inferred from BOTH visual scene cues and global location/POI context — never assume municipality if inside a school, hospital, railway station, highway, apartment complex, mall, or utility asset"
    ),
  isInternalJurisdiction: z
    .boolean()
    .describe(
      "true if primary jurisdiction belongs to an internal/specialized body like a College Estate Office, Hospital Admin, Rail Authority, RWA, Mall Ops, or Utility Discom rather than general city municipality"
    ),
  isPublicSpillover: z
    .boolean()
    .describe(
      "true if an internal/private hazard poses immediate danger to public streets or external citizens"
    ),
  category: z.enum(CIVIC_CATEGORIES).describe("Primary hazard category"),
  severity: z.enum(CIVIC_SEVERITIES).describe("Urgency and public risk level"),
  confidenceScore: z.number().describe("0 to 100"),
  tier1Authority: z
    .string()
    .describe(
      "Exact primary concerned authority for this specific scenario and region, e.g. 'Hospital Medical Superintendent & Facilities', 'Station Master / Railway Operations', 'Campus Estate & Maintenance Office', 'Power Discom Emergency Control', 'RWA Management Committee', or 'Local Municipal Engineering Wing'"
    ),
  tier1ContactHint: z
    .string()
    .describe("Suggested contact email or official desk name for Tier 1"),
  tier1SlaHours: z
    .number()
    .describe("Recommended resolution SLA in hours, e.g. 6, 24, 48, 72"),
  tier2Authority: z
    .string()
    .describe(
      "Next-level statutory or municipal escalation authority if Tier 1 breaches SLA"
    ),
  tier3Oversight: z
    .string()
    .describe(
      "Parliamentary / MP / Executive oversight body for unresolved critical hotspots"
    ),
  visualEvidence: z
    .string()
    .describe(
      "Objective 2-sentence audit of visible hazard, approximate scale, and risk to people"
    ),
  estimatedBudgetUsd: z
    .number()
    .describe(
      "Rough estimated repair cost in USD for executive budget planning, e.g. 150, 1200, 5000"
    ),
  formalSubject: z
    .string()
    .describe("Official subject line tailored to Tier 1 authority"),
  formalComplaint: z
    .string()
    .describe(
      "Authoritative 3-paragraph complaint in the requested language addressed strictly to tier1Authority, with exact visual evidence, location, and SLA expectation"
    ),
  publicOrInternalNotice: z
    .string()
    .describe(
      "Under 260-char X/Twitter civic post for public domains, OR an internal facility alert notice without municipal tagging when isInternalJurisdiction is true"
    ),
});

export type CivicAnalysis = z.infer<typeof CivicAnalysisSchema>;

export interface CivicReport {
  id: string;
  open311ServiceCode: string;
  timestamp: string;
  reporterId: string;
  reporterName: string;
  locationLabel: string;
  countryRegion: string;
  coordinates: { lat: number; lon: number } | null;
  imagePreview: string;
  imageHash: string;
  captureSource: "live" | "gallery";
  currentTier: 1 | 2 | 3;
  slaBreached: boolean;
  corroborationCount: number;
  status: ReportStatus;
  language: ReportLanguage;
  analysis: CivicAnalysis;
  authorityNote?: string;
  assignedTeam?: string;
  resolutionProofImage?: string;
  mpDirective?: string;
  budgetApproved?: boolean;
  approvedBudgetUsd?: number;
}

export interface GamificationState {
  xp: number;
  trustScore: number;
  streakDays: number;
  verifiedCount: number;
  mergedCount: number;
  bluffCount: number;
  resolvedCount: number;
  unlockedBadges: string[];
}

export interface CitizenPublicProfile {
  id: string;
  name: string;
  email: string;
  realUploads: number;
  bluffUploads: number;
  mergedCount: number;
  resolvedCount: number;
  xp: number;
  trustScore: number;
  streakDays: number;
  unlockedBadges: string[];
}

export function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function clampNonNegative(value: number, fallback: number): number {
  if (!Number.isFinite(value) || value < 0) return fallback;
  return Math.round(value);
}

export function getOpen311ServiceCode(category: CivicCategory): string {
  switch (category) {
    case "Road & Pothole":
      return "CS-ROAD-01";
    case "Sanitation & Waste":
      return "CS-SAN-02";
    case "Electrical & Lighting":
      return "CS-ELEC-03";
    case "Water & Drainage":
      return "CS-WATER-04";
    case "Structural & Facility":
      return "CS-FAC-05";
    case "Transit & Station":
      return "CS-TRANSIT-06";
    case "Public Safety Hazard":
      return "CS-SAFE-07";
    case "Environmental Hazard":
    default:
      return "CS-ENV-08";
  }
}

export function formatDomainLabel(domain: ScenarioDomain): string {
  switch (domain) {
    case "EDUCATIONAL_INSTITUTION":
      return "Educational";
    case "HEALTHCARE_FACILITY":
      return "Healthcare";
    case "TRANSIT_RAIL_AIRPORT":
      return "Transit & Rail";
    case "HIGHWAY_EXPRESSWAY":
      return "Highway";
    case "PRIVATE_RESIDENTIAL_COMMERCIAL":
      return "Residential / Mall";
    case "POWER_WATER_TELECOM_UTILITY":
      return "Utility";
    case "ENVIRONMENT_PARKS":
      return "Environment & Parks";
    case "PUBLIC_SAFETY_EMERGENCY":
      return "Public Safety";
    case "MUNICIPAL_CIVIC":
    default:
      return "Municipal";
  }
}
