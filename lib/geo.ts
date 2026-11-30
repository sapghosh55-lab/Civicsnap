import type { CivicAnalysis, CivicReport, ScenarioDomain } from "./schema";

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Computes great-circle distance in meters between two WGS84 coordinates.
 */
export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const earthRadiusMeters = 6_371_000;
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
    Math.cos(toRadians(lat2)) *
    Math.sin(dLon / 2) *
    Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusMeters * c;
}

/**
 * Finds the closest active CivicReport of the same category within `radiusMeters`.
 * Ignores Quarantined and Resolved reports.
 */
export function findNearbyDuplicate(
  reports: CivicReport[],
  category: string,
  lat: number | null,
  lon: number | null,
  radiusMeters = 50
): { match: CivicReport; distanceMeters: number } | null {
  if (
    typeof lat !== "number" ||
    !Number.isFinite(lat) ||
    typeof lon !== "number" ||
    !Number.isFinite(lon)
  ) {
    return null;
  }

  let closest: { match: CivicReport; distanceMeters: number } | null = null;

  for (const report of reports) {
    if (report.status === "Quarantined" || report.status === "Resolved") {
      continue;
    }

    if (report.analysis.category !== category || !report.coordinates) {
      continue;
    }

    const distance = haversineDistanceMeters(
      lat,
      lon,
      report.coordinates.lat,
      report.coordinates.lon
    );

    if (distance <= radiusMeters) {
      if (!closest || distance < closest.distanceMeters) {
        closest = {
          match: report,
          distanceMeters: Math.round(distance),
        };
      }
    }
  }

  return closest;
}

/**
 * Escalates severity as citizen corroboration count grows:
 * Low -> Medium at 2+, Medium -> High at 3+, High -> Critical at 5+.
 */
export function computeEscalatedSeverity(
  baseSeverity: CivicAnalysis["severity"],
  corroborations: number
): CivicAnalysis["severity"] {
  if (baseSeverity === "Critical") return "Critical";
  if (corroborations >= 5) return "Critical";
  if (corroborations >= 3) return "High";
  if (corroborations >= 2 && baseSeverity === "Low") return "Medium";
  return baseSeverity;
}

export interface Open311GeoReportV2 {
  service_request_id: string;
  status: "open" | "closed";
  service_code: string;
  service_name: string;
  description: string;
  agency_responsible: string;
  requested_datetime: string;
  lat: number | null;
  long: number | null;
  address_string: string;
  corroborations: number;
  scenario_domain: ScenarioDomain;
  active_tier: 1 | 2 | 3;
}

/**
 * Maps a CivicReport into an Open311 GeoReport v2 compliant JSON object.
 */
export function buildOpen311Payload(report: CivicReport): Open311GeoReportV2 {
  const activeAuthority =
    report.currentTier === 3
      ? report.analysis.tier3Oversight
      : report.currentTier === 2
        ? report.analysis.tier2Authority
        : report.analysis.tier1Authority;

  return {
    service_request_id: report.id,
    status: report.status === "Resolved" ? "closed" : "open",
    service_code: report.open311ServiceCode,
    service_name: report.analysis.category,
    description: `${report.analysis.issueTitle} — ${report.analysis.visualEvidence}`,
    agency_responsible: activeAuthority,
    requested_datetime: report.timestamp,
    lat: report.coordinates?.lat ?? null,
    long: report.coordinates?.lon ?? null,
    address_string: report.locationLabel,
    corroborations: report.corroborationCount,
    scenario_domain: report.analysis.scenarioDomain,
    active_tier: report.currentTier,
  };
}
