import type {
  CitizenPublicProfile,
  CivicReport,
  CivicSeverity,
  ReportStatus,
  UserRole,
} from "./schema";

export function resolveCitizenProfileForReport(
  report: CivicReport,
  profiles: CitizenPublicProfile[]
): CitizenPublicProfile {
  const found = profiles.find((p) => p.id === report.reporterId);
  if (found) return found;
  return {
    id: report.reporterId || "cit_unknown",
    name: report.reporterName,
    email: "citizen@civicsnap.org",
    realUploads: 1,
    bluffUploads: 0,
    mergedCount: 0,
    resolvedCount: 0,
    xp: 50,
    trustScore: 85,
    streakDays: 1,
    unlockedBadges: ["First Responder"],
  };
}

export function formatCoordinates(coords: { lat: number; lon: number }): string {
  const latDir = coords.lat >= 0 ? "N" : "S";
  const lonDir = coords.lon >= 0 ? "E" : "W";
  return `${Math.abs(coords.lat).toFixed(4)}° ${latDir}, ${Math.abs(
    coords.lon
  ).toFixed(4)}° ${lonDir}`;
}

export function getRolePillClass(role: UserRole): string {
  switch (role) {
    case "MP":
      return "bg-rose-50 text-rose-600 border-rose-200";
    case "CITIZEN":
      return "bg-blue-50 text-blue-600 border-blue-200";
    case "AUTHORITY":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
}

export function getTruthBadgeClass(truthProbability: number): string {
  if (truthProbability >= 80) {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (truthProbability >= 50) {
    return "bg-amber-50 text-amber-700 border-amber-200";
  }
  return "bg-rose-50 text-rose-700 border-rose-200";
}

export function getSeverityBadgeClass(severity: CivicSeverity): string {
  switch (severity) {
    case "Critical":
      return "bg-rose-50 text-rose-700 border-rose-200";
    case "High":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "Medium":
      return "bg-yellow-50 text-yellow-700 border-yellow-200";
    case "Low":
    default:
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
}

export function getStatusBadgeClass(status: ReportStatus): string {
  switch (status) {
    case "Resolved":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Escalated":
      return "bg-rose-50 text-rose-700 border-rose-200";
    case "In Progress":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "Acknowledged":
      return "bg-indigo-50 text-indigo-700 border-indigo-200";
    case "Quarantined":
      return "bg-rose-100 text-rose-800 border-rose-300";
    case "Open":
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}
