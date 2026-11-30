import type {
  CitizenPublicProfile,
  CivicAnalysis,
  CivicReport,
  ReportLanguage,
  UserProfile,
  UserRole,
} from "./schema";

function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

const POTHOLE_SVG = svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500">
  <rect width="800" height="185" fill="#cbd5e1"/>
  <rect x="0" y="185" width="800" height="315" fill="#334155"/>
  <polygon points="80,240 190,240 180,252 70,252" fill="#f8fafc" opacity="0.55"/>
  <polygon points="590,240 700,240 710,252 600,252" fill="#f8fafc" opacity="0.55"/>
  <path d="M180,320 Q290,275 415,288 Q560,280 618,340 Q632,408 508,438 Q340,455 202,415 Q150,375 180,320 Z" fill="#0f172a" opacity="0.72"/>
  <ellipse cx="395" cy="362" rx="158" ry="48" fill="#451a03" stroke="#94a3b8" stroke-width="4"/>
  <polygon points="295,328 378,322 360,362 278,356" fill="#78716c"/>
  <line x1="360" y1="342" x2="408" y2="356" stroke="#dc2626" stroke-width="4" stroke-linecap="round"/>
  <polygon points="590,342 630,342 620,258 600,258" fill="#ea580c"/>
  <rect x="20" y="20" width="275" height="32" rx="8" fill="#0f172a" opacity="0.82"/>
  <circle cx="38" cy="36" r="5" fill="#ef4444"/>
  <text x="52" y="41" font-family="monospace" font-size="13" fill="#f8fafc" font-weight="bold">22.6941° N, 88.3745° E • BT RD</text>
</svg>
`);

const DUPLICATE_POTHOLE_SVG = svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500">
  <rect width="800" height="140" fill="#e2e8f0"/>
  <rect x="0" y="140" width="800" height="360" fill="#1e293b"/>
  <path d="M235,280 Q365,245 535,278 Q605,342 545,412 Q390,445 250,400 Q195,342 235,280 Z" fill="#1c1917" stroke="#a8a29e" stroke-width="5"/>
  <ellipse cx="402" cy="342" rx="135" ry="52" fill="#451a03"/>
  <ellipse cx="398" cy="348" rx="92" ry="26" fill="#78350f" opacity="0.7"/>
  <rect x="20" y="20" width="295" height="32" rx="8" fill="#0f172a" opacity="0.82"/>
  <circle cx="38" cy="36" r="5" fill="#f59e0b"/>
  <text x="52" y="41" font-family="monospace" font-size="13" fill="#f8fafc" font-weight="bold">22.6942° N, 88.3746° E • 15M AWAY</text>
</svg>
`);

const RAIL_PLATFORM_SVG = svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500">
  <rect width="800" height="220" fill="#e2e8f0"/>
  <!-- Station canopy & indicator board -->
  <polygon points="0,0 800,0 760,95 40,95" fill="#475569"/>
  <rect x="270" y="108" width="260" height="44" rx="6" fill="#0f172a" stroke="#64748b" stroke-width="3"/>
  <text x="292" y="135" font-family="monospace" font-size="15" fill="#f59e0b" font-weight="bold">PF-4 • SIGNAL FAULT</text>
  <!-- Railway tracks & sleepers -->
  <rect x="0" y="370" width="800" height="130" fill="#44403c"/>
  <line x1="0" y1="410" x2="800" y2="410" stroke="#94a3b8" stroke-width="6"/>
  <line x1="0" y1="455" x2="800" y2="455" stroke="#94a3b8" stroke-width="6"/>
  <!-- Platform concrete & tactile yellow edge cracked -->
  <rect x="0" y="220" width="800" height="150" fill="#cbd5e1"/>
  <rect x="0" y="344" width="800" height="18" fill="#eab308"/>
  <polygon points="310,330 465,332 452,374 296,372" fill="#1e293b" stroke="#64748b" stroke-width="3"/>
  <line x1="335" y1="336" x2="365" y2="368" stroke="#ef4444" stroke-width="3"/>
  <line x1="420" y1="335" x2="442" y2="369" stroke="#ef4444" stroke-width="3"/>
  <rect x="20" y="20" width="310" height="32" rx="8" fill="#0f172a" opacity="0.85"/>
  <circle cx="38" cy="36" r="5" fill="#ef4444"/>
  <text x="52" y="41" font-family="monospace" font-size="13" fill="#f8fafc" font-weight="bold">TRANSIT RAIL • HOWRAH JN PF-4</text>
</svg>
`);

const HOSPITAL_CORRIDOR_SVG = svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500">
  <rect width="800" height="500" fill="#f1f5f9"/>
  <!-- Hospital corridor walls & floor -->
  <polygon points="0,0 160,95 160,360 0,500" fill="#e2e8f0"/>
  <polygon points="800,0 640,95 640,360 800,500" fill="#e2e8f0"/>
  <rect x="160" y="95" width="480" height="265" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
  <polygon points="160,360 640,360 800,500 0,500" fill="#cbd5e1"/>
  <!-- Red cross medical sign -->
  <rect x="372" y="130" width="56" height="56" rx="10" fill="#fee2e2" stroke="#fca5a5" stroke-width="2"/>
  <rect x="394" y="142" width="12" height="32" fill="#dc2626"/>
  <rect x="384" y="152" width="32" height="12" fill="#dc2626"/>
  <!-- Burst ceiling pipe & water leak puddle -->
  <rect x="190" y="102" width="420" height="14" fill="#64748b"/>
  <path d="M310,116 Q315,245 304,395" fill="none" stroke="#38bdf8" stroke-width="5" stroke-dasharray="10 6"/>
  <ellipse cx="325" cy="422" rx="145" ry="34" fill="#0284c7" opacity="0.45"/>
  <!-- Overflowing yellow bio-waste bin -->
  <rect x="490" y="290" width="76" height="92" rx="6" fill="#eab308" stroke="#854d0e" stroke-width="3"/>
  <path d="M494,290 Q515,256 540,268 Q560,258 564,290 Z" fill="#dc2626" opacity="0.85"/>
  <rect x="20" y="20" width="320" height="32" rx="8" fill="#0f172a" opacity="0.85"/>
  <circle cx="38" cy="36" r="5" fill="#10b981"/>
  <text x="52" y="41" font-family="monospace" font-size="13" fill="#f8fafc" font-weight="bold">HEALTHCARE • WING C CORRIDOR</text>
</svg>
`);

const CAMPUS_ELECTRICAL_SVG = svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500">
  <rect width="800" height="500" fill="#e2e8f0"/>
  <rect x="90" y="70" width="620" height="360" rx="12" fill="#f8fafc" stroke="#94a3b8" stroke-width="3"/>
  <!-- Electrical distribution cabinet open with sparks -->
  <rect x="290" y="130" width="220" height="250" rx="8" fill="#334155" stroke="#1e293b" stroke-width="4"/>
  <rect x="315" y="155" width="170" height="200" fill="#0f172a"/>
  <path d="M350,180 L350,315 M395,180 L395,315 M445,180 L445,315" stroke="#ef4444" stroke-width="5"/>
  <polygon points="395,215 430,235 405,252 435,280 385,258 405,240" fill="#f59e0b"/>
  <rect x="20" y="20" width="325" height="32" rx="8" fill="#1e1b4b" opacity="0.88"/>
  <circle cx="38" cy="36" r="5" fill="#818cf8"/>
  <text x="52" y="41" font-family="monospace" font-size="13" fill="#e0e7ff" font-weight="bold">UNIVERSITY LAB BLOCK • TIER 1</text>
</svg>
`);

export const DEMO_USERS: Record<UserRole, UserProfile> = {
  MP: {
    id: "mp_1",
    name: "Amit Roy",
    email: "mp.oversight@civicsnap.gov",
    role: "MP",
    subtitle: "Constituency oversight, SLA escalations & budget",
    jurisdictionScope: "Parliamentary Constituency — All Domains",
  },
  CITIZEN: {
    id: "cit_1",
    name: "Vikram Chatterjee",
    email: "citizen@civicsnap.org",
    role: "CITIZEN",
    subtitle: "Snap hazards, corroborate hotspots & track fixes",
    jurisdictionScope: "Global Citizen Reporter",
  },
  AUTHORITY: {
    id: "auth_1",
    name: "Priya Sen (Ops Lead)",
    email: "ops.authority@civicsnap.gov",
    role: "AUTHORITY",
    subtitle: "Departmental triage, field dispatch & SLA closure",
    jurisdictionScope: "Multi-Domain Civil & Institutional Ops",
  },
};

export const SEED_CITIZEN_PROFILES: CitizenPublicProfile[] = [
  {
    id: "cit_1",
    name: "Vikram Chatterjee",
    email: "citizen@civicsnap.org",
    realUploads: 3,
    bluffUploads: 0,
    mergedCount: 1,
    resolvedCount: 0,
    xp: 120,
    trustScore: 88,
    streakDays: 4,
    unlockedBadges: ["First Responder"],
  },
  {
    id: "cit_2",
    name: "Ananya Das",
    email: "ananya.das@civicsnap.org",
    realUploads: 9,
    bluffUploads: 0,
    mergedCount: 3,
    resolvedCount: 2,
    xp: 520,
    trustScore: 96,
    streakDays: 9,
    unlockedBadges: [
      "First Responder",
      "Duplicate Buster",
      "Multi-Domain Scout",
      "Proof Verifier",
      "High Trust (90%+)",
    ],
  },
  {
    id: "cit_3",
    name: "Rohan Sen",
    email: "rohan.sen@civicsnap.org",
    realUploads: 6,
    bluffUploads: 1,
    mergedCount: 2,
    resolvedCount: 1,
    xp: 340,
    trustScore: 85,
    streakDays: 5,
    unlockedBadges: [
      "First Responder",
      "Duplicate Buster",
      "Multi-Domain Scout",
      "Proof Verifier",
    ],
  },
];

export const SEED_REPORTS: CivicReport[] = [
  {
    id: "rep-seed-pothole-01",
    open311ServiceCode: "CS-ROAD-01",
    timestamp: "2026-11-30T08:15:00+05:30",
    reporterId: "cit_2",
    reporterName: "Ananya Das",
    locationLabel: "BT Road near Sodepur Traffic More, Panihati",
    countryRegion: "West Bengal, India",
    coordinates: { lat: 22.6941, lon: 88.3745 },
    imagePreview: POTHOLE_SVG,
    imageHash: "a8f1c4d2e9304b17",
    captureSource: "live",
    currentTier: 1,
    slaBreached: false,
    corroborationCount: 3,
    status: "Open",
    language: "English",
    analysis: {
      isAuthenticIssue: true,
      authenticityScore: 95,
      bluffReason: "",
      containsPii: false,
      issueTitle: "Waterlogged Storm Drain Crater on BT Road",
      scenarioDomain: "MUNICIPAL_CIVIC",
      isInternalJurisdiction: false,
      isPublicSpillover: true,
      category: "Road & Pothole",
      severity: "High",
      confidenceScore: 94,
      tier1Authority: "Panihati Municipality Roads & Engineering Wing",
      tier1ContactHint: "roads.panihati@municipal.gov.in",
      tier1SlaHours: 24,
      tier2Authority: "KMDA Arterial Roads Directorate",
      tier3Oversight: "Office of the Member of Parliament (Barrackpore)",
      visualEvidence:
        "A broken concrete storm-drain slab has collapsed along the outer carriageway, exposing a 1.7-meter waterlogged cavity with protruding rebar. Standing water hides the drop, posing an acute skid and axle-damage risk to buses and two-wheelers.",
      estimatedBudgetUsd: 650,
      formalSubject:
        "URGENT: Collapsed Storm Drain & Waterlogged Crater on BT Road (22.6941° N, 88.3745° E)",
      formalComplaint:
        "To the Executive Engineer, Panihati Municipality Roads & Engineering Wing,\n\nThree independent citizens have corroborated a collapsed roadside storm-drain slab on BT Road near Sodepur Traffic More (GPS: 22.6941° N, 88.3745° E). The cavity spans approximately 1.7 meters with exposed reinforcement bars.\n\nOpaque rainwater masks the depth of the crater, forcing arterial traffic and two-wheeler commuters into dangerous swerves.\n\nKindly place reflective barricades immediately and complete structural slab restoration within the 24-hour SLA, providing an official ticket reference.",
      publicOrInternalNotice:
        "Critical road hazard on BT Road, Panihati (22.6941, 88.3745): 1.7m waterlogged drain crater corroborated by 3 citizens. Needs immediate barricading! #CivicSnap #Panihati #RoadSafety",
    },
  },
  {
    id: "rep-seed-rail-02",
    open311ServiceCode: "CS-TRANSIT-06",
    timestamp: "2026-11-29T17:10:00+05:30",
    reporterId: "cit_3",
    reporterName: "Rohan Sen",
    locationLabel: "Howrah Junction Platform 4 Footbridge Approach",
    countryRegion: "West Bengal, India",
    coordinates: { lat: 22.5839, lon: 88.3426 },
    imagePreview: RAIL_PLATFORM_SVG,
    imageHash: "f203b9a411cd8e75",
    captureSource: "live",
    currentTier: 3,
    slaBreached: true,
    corroborationCount: 6,
    status: "Escalated",
    language: "English",
    authorityNote:
      "Awaiting structural girder material clearance from Divisional Rail Engineering.",
    assignedTeam: "Divisional Rail Track & Platform Unit",
    analysis: {
      isAuthenticIssue: true,
      authenticityScore: 97,
      bluffReason: "",
      containsPii: false,
      issueTitle: "Cracked Platform Edge & Signal Fault at PF-4",
      scenarioDomain: "TRANSIT_RAIL_AIRPORT",
      isInternalJurisdiction: true,
      isPublicSpillover: false,
      category: "Transit & Station",
      severity: "Critical",
      confidenceScore: 96,
      tier1Authority: "Station Master & Divisional Rail Operations (Howrah)",
      tier1ContactHint: "drm.control@indianrail.gov.in",
      tier1SlaHours: 12,
      tier2Authority: "Zonal Chief Safety Commissioner — Eastern Railway",
      tier3Oversight: "Parliamentary Standing Committee & MP Transit Oversight",
      visualEvidence:
        "A 1.5-meter section of concrete coping and tactile warning strip along Platform 4 has fractured right beside active electrified tracks, accompanied by an indicator display fault. Peak-hour commuters risk slipping onto the track bed.",
      estimatedBudgetUsd: 4200,
      formalSubject:
        "CRITICAL TRANSIT SAFETY: Fractured Platform 4 Coping & Indicator Fault (SLA Breached)",
      formalComplaint:
        "To the Station Master & Divisional Rail Operations (Howrah),\n\nSix passengers have corroborated a fractured concrete platform edge and broken tactile strip along Platform 4 at Howrah Junction (22.5839° N, 88.3426° E).\n\nBecause the failure sits directly above active rail tracks during high-volume commuter boarding, the Tier-1 12-hour SLA breach presents an unacceptable passenger fall hazard.\n\nImmediate temporary steel plating, safety marshals, and emergency concrete restoration are requested.",
      publicOrInternalNotice:
        "Transit Safety Alert (Howrah Jn Platform 4): Cracked platform edge near tracks escalated to Tier-3 MP & Zonal Rail Oversight after SLA breach. Passengers advised caution near Coach Bay 6.",
    },
  },
  {
    id: "rep-seed-hospital-03",
    open311ServiceCode: "CS-WATER-04",
    timestamp: "2026-11-30T07:50:00+05:30",
    reporterId: "cit_2",
    reporterName: "Ananya Das",
    locationLabel: "General Wing C Corridor, District Referral Hospital",
    countryRegion: "West Bengal, India",
    coordinates: { lat: 22.5742, lon: 88.4315 },
    imagePreview: HOSPITAL_CORRIDOR_SVG,
    imageHash: "791e2b45d0a13f98",
    captureSource: "live",
    currentTier: 1,
    slaBreached: false,
    corroborationCount: 2,
    status: "Acknowledged",
    language: "English",
    authorityNote:
      "Plumbing isolation valve shut; sanitation & electrical inspection dispatched.",
    assignedTeam: "Hospital Bio-Safety & Plumbing Team",
    analysis: {
      isAuthenticIssue: true,
      authenticityScore: 93,
      bluffReason: "",
      containsPii: false,
      issueTitle: "Hospital Wing C Pipe Leak & Bio-Bin Overflow",
      scenarioDomain: "HEALTHCARE_FACILITY",
      isInternalJurisdiction: true,
      isPublicSpillover: false,
      category: "Water & Drainage",
      severity: "High",
      confidenceScore: 92,
      tier1Authority: "Hospital Medical Superintendent & Facilities Cell",
      tier1ContactHint: "ms.facilities@hospital-admin.org",
      tier1SlaHours: 6,
      tier2Authority: "State Chief Medical Officer of Health (CMOH)",
      tier3Oversight: "MP Constituency Health & Infrastructure Desk",
      visualEvidence:
        "An overhead chilled-water pipe joint is leaking steadily onto the Wing C tiled corridor beside an overflowing yellow bio-waste bin. Standing water poses an immediate patient slip and adjacent wall-socket hazard.",
      estimatedBudgetUsd: 480,
      formalSubject:
        "URGENT INTERNAL FACILITY: Pipe Leak & Bio-Waste Overflow in Wing C Corridor",
      formalComplaint:
        "To the Hospital Medical Superintendent & Facilities Cell,\n\nA ruptured overhead pipe in General Wing C Corridor is pooling water across patient transit flooring next to an unemptied bio-hazard waste receptacle.\n\nThis creates immediate slip-and-fall risk for elderly patients and hygiene non-compliance inside a clinical wing.\n\nKindly isolate the ceiling line, clear and sanitize the bio-waste bin, and dry the corridor within the 6-hour clinical SLA.",
      publicOrInternalNotice:
        "Internal Facility Notice (Hospital Wing C): Plumbing leak & bio-bin clearance logged with Hospital Medical Superintendent (6h SLA). Keep corridor clear for maintenance crew.",
    },
  },
  {
    id: "rep-seed-campus-04",
    open311ServiceCode: "CS-ELEC-03",
    timestamp: "2026-11-30T09:05:00+05:30",
    reporterId: "cit_1",
    reporterName: "Vikram Chatterjee",
    locationLabel: "Academic Lab Block B, Panihati Engineering Campus",
    countryRegion: "West Bengal, India",
    coordinates: { lat: 22.6952, lon: 88.3788 },
    imagePreview: CAMPUS_ELECTRICAL_SVG,
    imageHash: "c34a90b12e775d02",
    captureSource: "live",
    currentTier: 1,
    slaBreached: false,
    corroborationCount: 1,
    status: "In Progress",
    language: "English",
    authorityNote:
      "Sub-main breaker isolated; replacement MCB panel being installed.",
    assignedTeam: "Campus Electrical Maintenance Cell",
    analysis: {
      isAuthenticIssue: true,
      authenticityScore: 94,
      bluffReason: "",
      containsPii: false,
      issueTitle: "Sparking Electrical Distribution Panel in Lab Block",
      scenarioDomain: "EDUCATIONAL_INSTITUTION",
      isInternalJurisdiction: true,
      isPublicSpillover: false,
      category: "Electrical & Lighting",
      severity: "High",
      confidenceScore: 94,
      tier1Authority: "Campus Estate & Maintenance Office",
      tier1ContactHint: "estate.office@campus.edu.in",
      tier1SlaHours: 8,
      tier2Authority: "State Technical Education Infrastructure Board",
      tier3Oversight: "MP Education & Youth Safety Oversight Desk",
      visualEvidence:
        "An unlocked corridor electrical distribution cabinet shows scorched busbar conductors and intermittent arcing near exposed wiring. Students passing through the lab wing face electrocution and smoke-fire hazards.",
      estimatedBudgetUsd: 350,
      formalSubject:
        "CAMPUS ELECTRICAL HAZARD: Arcing Distribution Panel in Academic Lab Block B",
      formalComplaint:
        "To the Campus Estate & Maintenance Office,\n\nAn electrical distribution cabinet in Academic Lab Block B is unlatched with visible arcing on internal conductors (Campus GPS: 22.6952° N, 88.3788° E).\n\nHigh student footfall near the lab wing creates acute risk of short-circuit fire or accidental contact.\n\nPlease lock out power to the feeder, replace damaged switchgear, and secure the enclosure within 8 hours.",
      publicOrInternalNotice:
        "Campus Maintenance Alert (Lab Block B): Electrical panel arcing reported to Campus Estate Office. Area cordoned off; electricians on site.",
    },
  },
];

export type DemoScenarioKey =
  | "RAIL_TRANSIT"
  | "HOSPITAL_INTERNAL"
  | "DUPLICATE_ROAD";

export interface DemoScenario {
  key: DemoScenarioKey;
  label: string;
  locationLabel: string;
  countryRegion: string;
  coordinates: { lat: number; lon: number };
  imagePreview: string;
  imageHash: string;
  captureSource: "live" | "gallery";
  language: ReportLanguage;
  analysis: CivicAnalysis;
}

export const DEMO_SCENARIOS: Record<DemoScenarioKey, DemoScenario> = {
  RAIL_TRANSIT: {
    key: "RAIL_TRANSIT",
    label: "1. Railway Platform",
    locationLabel: "Sealdah Terminal Platform 7, Kolkata",
    countryRegion: "West Bengal, India",
    coordinates: { lat: 22.5675, lon: 88.3708 },
    imagePreview: RAIL_PLATFORM_SVG,
    imageHash: "19de4a7728c103b4",
    captureSource: "live",
    language: "English",
    analysis: {
      isAuthenticIssue: true,
      authenticityScore: 96,
      bluffReason: "",
      containsPii: false,
      issueTitle: "Broken Platform Edge & Indicator Failure at PF-7",
      scenarioDomain: "TRANSIT_RAIL_AIRPORT",
      isInternalJurisdiction: true,
      isPublicSpillover: false,
      category: "Transit & Station",
      severity: "Critical",
      confidenceScore: 95,
      tier1Authority: "Station Master / Railway Operations (Sealdah Division)",
      tier1ContactHint: "sm.sealdah@indianrail.gov.in",
      tier1SlaHours: 12,
      tier2Authority: "Divisional Railway Manager (DRM) Safety Cell",
      tier3Oversight: "MP Railway & Passenger Safety Oversight",
      visualEvidence:
        "A 1.4-meter stretch of concrete platform coping and yellow tactile safety strip has broken away right at the track edge beneath a malfunctioning digital train indicator. Commuters rushing during peak arrival risk tripping directly into the track pit.",
      estimatedBudgetUsd: 2800,
      formalSubject:
        "URGENT RAILWAY OPERATIONS: Cracked Platform 7 Coping & Signal Board Fault",
      formalComplaint:
        "To the Station Master / Railway Operations (Sealdah Division),\n\nI am reporting a critical passenger safety hazard at Sealdah Terminal Platform 7 (GPS: 22.5675° N, 88.3708° E). A 1.4-meter section of platform edge concrete and tactile paving has fractured beside active tracks.\n\nCombined with an unreadable overhead indicator board, dense commuter crowds face severe fall and injury risk.\n\nKindly deploy platform safety barriers immediately and dispatch Divisional Rail Engineering within the 12-hour Tier-1 SLA.",
      publicOrInternalNotice:
        "Rail Operations Alert (Sealdah PF-7): Cracked platform edge reported directly to Station Master & Rail Ops (Tier-1 Internal). Commuters advised to stand behind yellow line.",
    },
  },
  HOSPITAL_INTERNAL: {
    key: "HOSPITAL_INTERNAL",
    label: "2. Hospital Internal",
    locationLabel: "Emergency Triage Corridor, City Medical Center",
    countryRegion: "West Bengal, India",
    coordinates: { lat: 22.5892, lon: 88.4071 },
    imagePreview: HOSPITAL_CORRIDOR_SVG,
    imageHash: "84b2c710f5e3a691",
    captureSource: "live",
    language: "English",
    analysis: {
      isAuthenticIssue: true,
      authenticityScore: 94,
      bluffReason: "",
      containsPii: false,
      issueTitle: "Leaking Clinical Pipe & Overflowing Bio-Bin",
      scenarioDomain: "HEALTHCARE_FACILITY",
      isInternalJurisdiction: true,
      isPublicSpillover: false,
      category: "Water & Drainage",
      severity: "High",
      confidenceScore: 93,
      tier1Authority: "Hospital Medical Superintendent & Facilities",
      tier1ContactHint: "facilities@citymedical.org",
      tier1SlaHours: 6,
      tier2Authority: "District Health & Hospital Safety Directorate",
      tier3Oversight: "MP Healthcare Infrastructure Oversight",
      visualEvidence:
        "Water is dripping continuously from an exposed corridor ceiling pipe onto tiled hospital flooring next to an overflowing yellow bio-medical waste bin. Wet flooring endangers patients and staff while unsealed bio-waste creates infection-control risk.",
      estimatedBudgetUsd: 420,
      formalSubject:
        "URGENT HOSPITAL FACILITIES: Corridor Pipe Leak & Bio-Waste Overflow",
      formalComplaint:
        "To the Hospital Medical Superintendent & Facilities,\n\nAn overhead water line in the Emergency Triage Corridor (22.5892° N, 88.4071° E) is leaking onto clinical walkway tiles immediately adjacent to an overflowing bio-waste bin.\n\nThis poses an urgent patient slip hazard and bio-safety protocol breach inside an active healthcare wing.\n\nPlease dispatch hospital plumbing and housekeeping teams to repair the joint and sanitize the area within 6 hours.",
      publicOrInternalNotice:
        "Internal Hospital Facilities Notice (Emergency Corridor): Water leak & bio-bin overflow logged with Medical Superintendent (6h SLA).",
    },
  },
  DUPLICATE_ROAD: {
    key: "DUPLICATE_ROAD",
    label: "3. 50m Duplicate Merge",
    locationLabel: "BT Road (15m South of Sodepur Traffic More), Panihati",
    countryRegion: "West Bengal, India",
    coordinates: { lat: 22.6942, lon: 88.3746 },
    imagePreview: DUPLICATE_POTHOLE_SVG,
    imageHash: "51b9e302c7fa8d44",
    captureSource: "live",
    language: "English",
    analysis: {
      isAuthenticIssue: true,
      authenticityScore: 92,
      bluffReason: "",
      containsPii: false,
      issueTitle: "Waterlogged Road Cavity Near Sodepur More",
      scenarioDomain: "MUNICIPAL_CIVIC",
      isInternalJurisdiction: false,
      isPublicSpillover: true,
      category: "Road & Pothole",
      severity: "High",
      confidenceScore: 91,
      tier1Authority: "Panihati Municipality Roads & Engineering Wing",
      tier1ContactHint: "roads.panihati@municipal.gov.in",
      tier1SlaHours: 24,
      tier2Authority: "KMDA Arterial Roads Directorate",
      tier3Oversight: "Office of the Member of Parliament (Barrackpore)",
      visualEvidence:
        "A sunken asphalt crater roughly 1.5 meters wide filled with muddy rainwater sits in the active left lane of BT Road, surrounded by loose broken aggregate. Commuters brake sharply and swerve into adjacent traffic.",
      estimatedBudgetUsd: 600,
      formalSubject:
        "Road Hazard Corroboration: Waterlogged Crater on BT Road (22.6942° N, 88.3746° E)",
      formalComplaint:
        "To the Executive Engineer, Panihati Municipality Roads & Engineering Wing,\n\nI am reporting a deep waterlogged pothole on BT Road near Sodepur Traffic More (GPS: 22.6942° N, 88.3746° E). The crater spans 1.5 meters across the active commuter lane.\n\nPassing buses and two-wheelers face immediate skid and suspension failure risks.\n\nKindly barricade and resurface the damaged stretch within 24 hours.",
      publicOrInternalNotice:
        "Commuter alert on BT Road near Sodepur More (22.6942, 88.3746): Deep waterlogged pothole causing sharp swerves. Needs urgent repair! #CivicSnap #Panihati",
    },
  },
};
