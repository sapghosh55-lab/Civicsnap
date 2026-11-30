"use client";

import React, { useCallback, useRef, useState } from "react";
import {
  Award,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Code2,
  Copy,
  Crosshair,
  ExternalLink,
  EyeOff,
  Flame,
  GitMerge,
  Globe2,
  History,
  Loader2,
  Lock,
  Mail,
  MapPin,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldBan,
  ShieldCheck,
  Sparkles,
  Trophy,
  Upload,
  Users,
  X,
} from "lucide-react";
import {
  BADGE_CATALOG,
  buildLeaderboard,
  computeTruthProbability,
  getRankInfo,
  type GamificationEventType,
} from "@/lib/gamification";
import {
  buildOpen311Payload,
  computeEscalatedSeverity,
  findNearbyDuplicate,
} from "@/lib/geo";
import {
  applyPrivacyBlurToDataUrl,
  compressAndHashImage,
  hammingDistanceHex,
} from "@/lib/imageUtils";
import { DEMO_SCENARIOS, type DemoScenarioKey } from "@/lib/seedData";
import {
  formatDomainLabel,
  getOpen311ServiceCode,
  REPORT_LANGUAGES,
  type CitizenPublicProfile,
  type CivicAnalysis,
  type CivicReport,
  type GamificationState,
  type ReportLanguage,
  type UserProfile,
} from "@/lib/schema";
import {
  formatCoordinates,
  getSeverityBadgeClass,
  getStatusBadgeClass,
  getTruthBadgeClass,
} from "@/lib/uiHelpers";

const MAX_RAW_FILE_BYTES = 20 * 1024 * 1024;
const MAX_COMPRESSED_BASE64_CHARS = 3_500_000;
const ANALYZE_TIMEOUT_MS = 35_000;
const DUPLICATE_RADIUS_METERS = 50;
const DHASH_REUSE_THRESHOLD = 6;

interface AnalyzeApiResponse {
  analysis: CivicAnalysis;
  resolvedLocation: string;
  countryRegion: string;
}

interface PendingDuplicate {
  candidate: CivicReport;
  existingMatch: CivicReport;
  distanceMeters: number;
}

interface CitizenWorkspaceProps {
  user: UserProfile;
  citizenProfile: CitizenPublicProfile;
  reports: CivicReport[];
  gamification: GamificationState;
  onUpdateReports: (nextReports: CivicReport[]) => void;
  onApplyGamification: (
    eventType: GamificationEventType,
    distinctDomainsCount: number
  ) => void;
}

function countDistinctDomains(items: CivicReport[]): number {
  const domains = new Set(
    items
      .filter((r) => r.status !== "Quarantined")
      .map((r) => r.analysis.scenarioDomain)
  );
  return domains.size;
}

function extractEmailIfPresent(hint: string): string {
  const match = hint.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return match ? match[0] : "";
}

function buildReportFromScenario(
  scenario: (typeof DEMO_SCENARIOS)[DemoScenarioKey],
  reporterId: string,
  reporterName: string
): CivicReport {
  return {
    id: `rep-demo-${Date.now()}`,
    open311ServiceCode: getOpen311ServiceCode(scenario.analysis.category),
    timestamp: new Date().toISOString(),
    reporterId,
    reporterName,
    locationLabel: scenario.locationLabel,
    countryRegion: scenario.countryRegion,
    coordinates: scenario.coordinates,
    imagePreview: scenario.imagePreview,
    imageHash: scenario.imageHash,
    captureSource: scenario.captureSource,
    currentTier: 1,
    slaBreached: false,
    corroborationCount: 1,
    status: "Open",
    language: scenario.language,
    analysis: scenario.analysis,
  };
}

export function CitizenWorkspace({
  user,
  citizenProfile,
  reports,
  gamification,
  onUpdateReports,
  onApplyGamification,
}: CitizenWorkspaceProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const proofInputRef = useRef<HTMLInputElement | null>(null);

  const [activeReport, setActiveReport] = useState<CivicReport | null>(null);
  const [pendingDuplicate, setPendingDuplicate] =
    useState<PendingDuplicate | null>(null);
  const [proofTargetId, setProofTargetId] = useState<string | null>(null);

  // Evidence state
  const [imagePreview, setImagePreview] = useState<string>("");
  const [originalPreview, setOriginalPreview] = useState<string>("");
  const [imageBase64, setImageBase64] = useState<string>("");
  const [imageMimeType, setImageMimeType] = useState<string>("image/jpeg");
  const [imageHash, setImageHash] = useState<string>("");
  const [captureSource, setCaptureSource] = useState<"live" | "gallery">(
    "live"
  );
  const [isBlurred, setIsBlurred] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isCompressing, setIsCompressing] = useState<boolean>(false);

  // Location & context
  const [coordinates, setCoordinates] = useState<{
    lat: number;
    lon: number;
  } | null>(null);
  const [manualLocation, setManualLocation] = useState<string>("");
  const [userContextNote, setUserContextNote] = useState<string>("");
  const [language, setLanguage] = useState<ReportLanguage>("English");
  const [isPinningGps, setIsPinningGps] = useState<boolean>(false);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);

  // Triage & UI tabs
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [dispatchTab, setDispatchTab] = useState<
    "formal" | "social" | "open311"
  >("formal");
  const [bottomTab, setBottomTab] = useState<"reports" | "leaderboard">(
    "reports"
  );
  const [copiedKey, setCopiedKey] = useState<
    "formal" | "social" | "open311" | null
  >(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3500);
  }, []);

  const handlePinGps = useCallback(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGpsNotice("Geolocation is unavailable in this browser.");
      return;
    }

    setIsPinningGps(true);
    setGpsNotice(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoordinates({ lat: pos.coords.latitude, lon: pos.coords.longitude });
        setIsPinningGps(false);
        setGpsNotice(null);
      },
      (err) => {
        setIsPinningGps(false);
        setGpsNotice(
          err.code === err.PERMISSION_DENIED
            ? "GPS denied — type your venue, building, or street manually."
            : "GPS timed out — enter location manually or retry."
        );
      },
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
    );
  }, []);

  const finalizeCandidate = useCallback(
    (candidate: CivicReport, checkPerceptualReuse: boolean) => {
      if (checkPerceptualReuse && candidate.imageHash) {
        const matched = reports.find(
          (r) =>
            r.id !== candidate.id &&
            r.imageHash &&
            hammingDistanceHex(candidate.imageHash, r.imageHash) <=
              DHASH_REUSE_THRESHOLD
        );
        if (matched) {
          const quarantined: CivicReport = {
            ...candidate,
            status: "Quarantined",
            analysis: {
              ...candidate.analysis,
              isAuthenticIssue: false,
              authenticityScore: Math.min(
                candidate.analysis.authenticityScore,
                20
              ),
              bluffReason: `Perceptual dHash match with earlier submission "${matched.analysis.issueTitle}". Reused media submissions are quarantined.`,
            },
          };
          const next = [quarantined, ...reports];
          onUpdateReports(next);
          onApplyGamification("bluff_penalty", countDistinctDomains(next));
          setPendingDuplicate(null);
          setActiveReport(quarantined);
          notify("Quarantined: Reused photo detected (-25 XP, -15% Trust)");
          return;
        }
      }

      if (
        !candidate.analysis.isAuthenticIssue ||
        candidate.analysis.authenticityScore < 50
      ) {
        const quarantined: CivicReport = {
          ...candidate,
          status: "Quarantined",
        };
        const next = [quarantined, ...reports];
        onUpdateReports(next);
        onApplyGamification("bluff_penalty", countDistinctDomains(next));
        setPendingDuplicate(null);
        setActiveReport(quarantined);
        notify("Bluff Shield Quarantined Submission (-25 XP, -15% Trust)");
        return;
      }

      if (candidate.coordinates) {
        const dup = findNearbyDuplicate(
          reports,
          candidate.analysis.category,
          candidate.coordinates.lat,
          candidate.coordinates.lon,
          DUPLICATE_RADIUS_METERS
        );
        if (dup) {
          setPendingDuplicate({
            candidate,
            existingMatch: dup.match,
            distanceMeters: dup.distanceMeters,
          });
          setActiveReport(null);
          return;
        }
      }

      const next = [candidate, ...reports];
      onUpdateReports(next);
      onApplyGamification("verified_submission", countDistinctDomains(next));
      setPendingDuplicate(null);
      setActiveReport(candidate);
      setDispatchTab("formal");
      notify(
        `+50 XP · Authentic Issue Verified · Routed to ${candidate.analysis.tier1Authority}`
      );
    },
    [notify, onApplyGamification, onUpdateReports, reports]
  );

  const runAnalysisPipeline = useCallback(
    async (params: {
      base64: string;
      mimeType: string;
      dataUrl: string;
      dHash: string;
      source: "live" | "gallery";
      isReanalysis: boolean;
      existingReportId?: string;
    }) => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setErrorMessage(
          "You appear offline. Reconnect or try the 3 Demo Global Scenarios above."
        );
        return;
      }

      setIsAnalyzing(true);
      setErrorMessage(null);
      setPendingDuplicate(null);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), ANALYZE_TIMEOUT_MS);

      try {
        const response = await fetch("/api/analyze-issue", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            imageBase64: params.base64,
            mimeType: params.mimeType,
            lat: coordinates?.lat ?? null,
            lon: coordinates?.lon ?? null,
            manualLocation: manualLocation.trim(),
            userContextNote: userContextNote.trim(),
            language,
          }),
        });

        let payload: AnalyzeApiResponse | { error?: string; details?: string } =
          {};
        try {
          payload = (await response.json()) as
            | AnalyzeApiResponse
            | { error?: string; details?: string };
        } catch {
          throw new Error(`Server returned HTTP ${response.status}.`);
        }

        if (!response.ok || !("analysis" in payload)) {
          const msg =
            "error" in payload && payload.error
              ? payload.details
                ? `${payload.error} (${payload.details})`
                : payload.error
              : `Triage failed (HTTP ${response.status}).`;
          throw new Error(msg);
        }

        if (params.isReanalysis && params.existingReportId) {
          const existing = reports.find(
            (r) => r.id === params.existingReportId
          );
          if (existing) {
            const refreshed: CivicReport = {
              ...existing,
              open311ServiceCode: getOpen311ServiceCode(
                payload.analysis.category
              ),
              locationLabel: payload.resolvedLocation,
              countryRegion: payload.countryRegion,
              coordinates,
              language,
              analysis: payload.analysis,
            };
            onUpdateReports(
              reports.map((r) => (r.id === refreshed.id ? refreshed : r))
            );
            setActiveReport(refreshed);
            notify("Re-analyzed with updated location & language");
            return;
          }
        }

        const candidate: CivicReport = {
          id: `rep-${Date.now()}`,
          open311ServiceCode: getOpen311ServiceCode(payload.analysis.category),
          timestamp: new Date().toISOString(),
          reporterId: user.id,
          reporterName: user.name,
          locationLabel: payload.resolvedLocation,
          countryRegion: payload.countryRegion,
          coordinates,
          imagePreview: params.dataUrl,
          imageHash: params.dHash,
          captureSource: params.source,
          currentTier: 1,
          slaBreached: false,
          corroborationCount: 1,
          status: "Open",
          language,
          analysis: payload.analysis,
        };

        finalizeCandidate(candidate, false);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          setErrorMessage("Request timed out (35s). Please retry.");
        } else {
          setErrorMessage(
            err instanceof Error ? err.message : "Failed to analyze issue."
          );
        }
      } finally {
        clearTimeout(timer);
        setIsAnalyzing(false);
      }
    },
    [
      coordinates,
      finalizeCandidate,
      language,
      manualLocation,
      notify,
      onUpdateReports,
      reports,
      user.id,
      user.name,
      userContextNote,
    ]
  );

  const processFile = useCallback(
    async (file: File | undefined | null) => {
      if (!file) return;
      if (file.size === 0) {
        setErrorMessage("Selected file is empty. Please choose another photo.");
        return;
      }
      if (file.size > MAX_RAW_FILE_BYTES) {
        setErrorMessage("Photo exceeds 20 MB limit. Choose a smaller image.");
        return;
      }
      if (file.type && !file.type.startsWith("image/")) {
        setErrorMessage("Please select an image file (JPEG, PNG, WebP).");
        return;
      }

      setErrorMessage(null);
      setIsCompressing(true);

      try {
        const res = await compressAndHashImage(file);
        if (res.base64.length > MAX_COMPRESSED_BASE64_CHARS) {
          setErrorMessage("Compressed image is still too large for upload.");
          return;
        }
        setImagePreview(res.dataUrl);
        setOriginalPreview(res.dataUrl);
        setImageBase64(res.base64);
        setImageMimeType(res.mimeType);
        setImageHash(res.dHash);
        setCaptureSource(res.captureSource);
        setIsBlurred(false);
        setActiveReport(null);
        setPendingDuplicate(null);

        if (!coordinates) {
          handlePinGps();
        }

        // Immediate perceptual dHash reuse check before remote vision call
        const matched = reports.find(
          (r) =>
            r.imageHash &&
            hammingDistanceHex(res.dHash, r.imageHash) <= DHASH_REUSE_THRESHOLD
        );
        if (matched) {
          const quarantinedReport: CivicReport = {
            id: `rep-${Date.now()}`,
            open311ServiceCode: matched.open311ServiceCode,
            timestamp: new Date().toISOString(),
            reporterId: user.id,
            reporterName: user.name,
            locationLabel: manualLocation.trim() || "Unverified Upload",
            countryRegion: "Global",
            coordinates,
            imagePreview: res.dataUrl,
            imageHash: res.dHash,
            captureSource: res.captureSource,
            currentTier: 1,
            slaBreached: false,
            corroborationCount: 1,
            status: "Quarantined",
            language,
            analysis: {
              ...matched.analysis,
              isAuthenticIssue: false,
              authenticityScore: 18,
              bluffReason: `Reused photo detected (perceptual dHash matches earlier submission "${matched.analysis.issueTitle}"). Duplicate media is automatically quarantined.`,
            },
          };
          const next = [quarantinedReport, ...reports];
          onUpdateReports(next);
          onApplyGamification("bluff_penalty", countDistinctDomains(next));
          setActiveReport(quarantinedReport);
          notify("Quarantined: Reused photo detected (-25 XP, -15% Trust)");
          return;
        }

        // Automatic On-Upload Authenticity & Scenario Verification
        await runAnalysisPipeline({
          base64: res.base64,
          mimeType: res.mimeType,
          dataUrl: res.dataUrl,
          dHash: res.dHash,
          source: res.captureSource,
          isReanalysis: false,
        });
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Failed to process image."
        );
      } finally {
        setIsCompressing(false);
      }
    },
    [
      coordinates,
      handlePinGps,
      language,
      manualLocation,
      notify,
      onApplyGamification,
      onUpdateReports,
      reports,
      runAnalysisPipeline,
      user.id,
      user.name,
    ]
  );

  const handleAnalyze = async () => {
    if (!imageBase64 || isAnalyzing || isCompressing) return;
    await runAnalysisPipeline({
      base64: imageBase64,
      mimeType: imageMimeType,
      dataUrl: imagePreview,
      dHash: imageHash,
      source: captureSource,
      isReanalysis: Boolean(activeReport && activeReport.status !== "Quarantined"),
      existingReportId: activeReport?.id,
    });
  };

  const handleLoadDemoScenario = (key: DemoScenarioKey) => {
    const scenario = DEMO_SCENARIOS[key];
    setErrorMessage(null);
    setGpsNotice(null);
    setImagePreview(scenario.imagePreview);
    setOriginalPreview(scenario.imagePreview);
    setImageBase64("");
    setImageHash(scenario.imageHash);
    setCaptureSource(scenario.captureSource);
    setIsBlurred(false);
    setCoordinates(scenario.coordinates);
    setManualLocation(scenario.locationLabel);
    setLanguage(scenario.language);

    const candidate = buildReportFromScenario(scenario, user.id, user.name);
    finalizeCandidate(candidate, false);
  };

  const handleMergeDuplicate = () => {
    if (!pendingDuplicate) return;
    const { existingMatch } = pendingDuplicate;
    const nextCount = existingMatch.corroborationCount + 1;
    const nextSeverity = computeEscalatedSeverity(
      existingMatch.analysis.severity,
      nextCount
    );

    const updatedParent: CivicReport = {
      ...existingMatch,
      corroborationCount: nextCount,
      analysis: {
        ...existingMatch.analysis,
        severity: nextSeverity,
      },
    };

    const nextReports = reports.map((r) =>
      r.id === existingMatch.id ? updatedParent : r
    );
    onUpdateReports(nextReports);
    onApplyGamification("duplicate_merge", countDistinctDomains(nextReports));
    setPendingDuplicate(null);
    setActiveReport(updatedParent);
    setDispatchTab("formal");
    notify(
      `Merged! Corroborations: ${nextCount} · Severity: ${nextSeverity} (+30 XP)`
    );
  };

  const handleKeepSeparate = () => {
    if (!pendingDuplicate) return;
    const nextReports = [pendingDuplicate.candidate, ...reports];
    onUpdateReports(nextReports);
    onApplyGamification(
      "verified_submission",
      countDistinctDomains(nextReports)
    );
    setActiveReport(pendingDuplicate.candidate);
    setPendingDuplicate(null);
    setDispatchTab("formal");
    notify("+50 XP · Filed as Separate Report");
  };

  const handleSimulateSlaBreach = (report: CivicReport) => {
    const nextTier: 2 | 3 = report.currentTier === 1 ? 2 : 3;
    const escalated: CivicReport = {
      ...report,
      currentTier: nextTier,
      slaBreached: true,
      status: "Escalated",
    };
    onUpdateReports(reports.map((r) => (r.id === report.id ? escalated : r)));
    setActiveReport(escalated);
    notify(`SLA Breach Simulated — Escalated to Tier ${nextTier}`);
  };

  const handleToggleBlur = async () => {
    const src = originalPreview || activeReport?.imagePreview || imagePreview;
    if (!src) return;
    try {
      if (isBlurred) {
        setImagePreview(src);
        setIsBlurred(false);
        if (activeReport) {
          const updated = { ...activeReport, imagePreview: src };
          setActiveReport(updated);
          onUpdateReports(
            reports.map((r) => (r.id === updated.id ? updated : r))
          );
        }
      } else {
        const blurred = await applyPrivacyBlurToDataUrl(src);
        setOriginalPreview(src);
        setImagePreview(blurred);
        setIsBlurred(true);
        if (activeReport) {
          const updated = { ...activeReport, imagePreview: blurred };
          setActiveReport(updated);
          onUpdateReports(
            reports.map((r) => (r.id === updated.id ? updated : r))
          );
        }
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Unable to blur preview."
      );
    }
  };

  const handleUpdateDraftField = (
    field: "formalSubject" | "formalComplaint" | "publicOrInternalNotice",
    value: string
  ) => {
    if (!activeReport) return;
    const updated: CivicReport = {
      ...activeReport,
      analysis: { ...activeReport.analysis, [field]: value },
    };
    setActiveReport(updated);
    onUpdateReports(reports.map((r) => (r.id === updated.id ? updated : r)));
  };

  const handleMarkAcknowledgedDispatch = (report: CivicReport) => {
    if (report.status !== "Open") return;
    const updated: CivicReport = { ...report, status: "Acknowledged" };
    setActiveReport(updated);
    onUpdateReports(reports.map((r) => (r.id === updated.id ? updated : r)));
    notify("Dispatched to concerned authority");
  };

  const handleProofUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !proofTargetId) return;

    try {
      const compressed = await compressAndHashImage(file);
      const nextReports = reports.map((r) =>
        r.id === proofTargetId
          ? {
              ...r,
              status: "Resolved" as const,
              resolutionProofImage: compressed.dataUrl,
            }
          : r
      );
      onUpdateReports(nextReports);
      onApplyGamification("proof_of_fix", countDistinctDomains(nextReports));
      if (activeReport?.id === proofTargetId) {
        setActiveReport({
          ...activeReport,
          status: "Resolved",
          resolutionProofImage: compressed.dataUrl,
        });
      }
      notify("Proof-of-Fix verified! Issue Resolved (+25 XP)");
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to upload proof photo."
      );
    } finally {
      setProofTargetId(null);
    }
  };

  const handleCopy = async (
    text: string,
    key: "formal" | "social" | "open311"
  ) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((cur) => (cur === key ? null : cur));
      }, 2000);
    } catch {
      setErrorMessage("Clipboard blocked — please copy text manually.");
    }
  };

  const rankInfo = getRankInfo(gamification.xp);
  const truthProbability = computeTruthProbability(
    citizenProfile.realUploads,
    citizenProfile.bluffUploads
  );
  const leaderboard = buildLeaderboard(gamification, user.name);
  const isInternalLocked =
    Boolean(activeReport?.analysis.isInternalJurisdiction) &&
    !activeReport?.analysis.isPublicSpillover &&
    activeReport?.currentTier === 1;

  return (
    <div className="space-y-6">
      <input
        ref={proofInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleProofUpload}
        className="sr-only"
      />

      {/* Compact Top Ribbon */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_8px_30px_rgb(0,0,0,0.05)]">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded-xl bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 border border-blue-200">
              <Trophy className="h-4 w-4 text-blue-600" />
              <span>{rankInfo.currentRank}</span>
              <span className="font-mono">· {gamification.xp} XP</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 border border-emerald-200">
              <ShieldCheck className="h-4 w-4" />
              <span>{gamification.trustScore}% Trust</span>
            </div>
            <div
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold ${getTruthBadgeClass(
                truthProbability
              )}`}
            >
              <span>
                Truth Prob: {truthProbability}% · {citizenProfile.realUploads}{" "}
                Real / {citizenProfile.bluffUploads} Bluff
              </span>
            </div>
            <div className="flex items-center gap-1.5 rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-700 border border-amber-200">
              <Flame className="h-4 w-4 text-amber-600" />
              <span>{gamification.streakDays}d Streak</span>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Demo Global Scenarios:
            </span>
            <div className="grid grid-cols-1 gap-1.5 sm:flex sm:flex-wrap">
              {(Object.keys(DEMO_SCENARIOS) as DemoScenarioKey[]).map((key) => {
                const sc = DEMO_SCENARIOS[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleLoadDemoScenario(key)}
                    disabled={isAnalyzing}
                    className="min-h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-[#23644B]/40 hover:bg-emerald-50/60 hover:text-[#23644B] disabled:opacity-50"
                  >
                    {sc.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {toast && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 shadow-sm"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            {toast}
          </span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg hover:bg-emerald-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Panel (5 cols) */}
        <section className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_30px_rgb(0,0,0,0.05)] lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Evidence &amp; Global Location
              </h2>
              <p className="text-xs text-slate-500">
                On-device dHash + Gemini scenario detection
              </p>
            </div>
            <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-500">
              GLOBAL AI
            </span>
          </div>

          {/* Photo Capture */}
          <div
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDragging(false);
              void processFile(e.dataTransfer.files?.[0]);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (!isDragging) setIsDragging(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDragging(false);
            }}
            className={`relative overflow-hidden rounded-2xl border-2 border-dashed transition ${
              isDragging
                ? "border-[#23644B] bg-emerald-50/50"
                : imagePreview
                  ? "border-slate-200 bg-slate-50"
                  : "border-slate-300 bg-slate-50/70 hover:border-[#23644B]/60"
            }`}
          >
            <input
              ref={fileInputRef}
              id="citizen-photo-upload"
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                void processFile(f);
              }}
              className="sr-only"
            />

            {imagePreview ? (
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imagePreview}
                  alt="Evidence preview"
                  className="h-56 w-full object-cover"
                />
                <div className="absolute left-3 right-3 top-3 flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-bold shadow-sm ${
                      captureSource === "live"
                        ? "border-emerald-200 bg-white/95 text-emerald-700"
                        : "border-amber-200 bg-white/95 text-amber-700"
                    }`}
                  >
                    {captureSource === "live" ? "Live Capture" : "Gallery"}
                  </span>

                  <button
                    type="button"
                    onClick={() => void handleToggleBlur()}
                    className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold shadow-sm transition ${
                      isBlurred
                        ? "border-[#23644B] bg-[#23644B] text-white"
                        : activeReport?.analysis.containsPii
                          ? "border-amber-300 bg-amber-50 text-amber-800"
                          : "border-slate-200 bg-white/95 text-slate-700 hover:border-slate-300"
                    }`}
                  >
                    <EyeOff className="h-3.5 w-3.5" />
                    {isBlurred ? "Unblur PII" : "Privacy PII Blur"}
                  </button>
                </div>

                <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
                  {activeReport && activeReport.status !== "Quarantined" ? (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/95 px-2.5 py-1 text-[11px] font-bold text-emerald-700 shadow-sm">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                      Authentic Issue Verified
                    </span>
                  ) : (
                    <span className="truncate rounded-lg bg-slate-900/80 px-2.5 py-1 font-mono text-[11px] text-white">
                      dHash: {imageHash ? imageHash.slice(0, 10) : "demo"}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 px-3 py-1.5 text-xs font-bold text-slate-800 shadow-sm hover:bg-white"
                  >
                    <RefreshCw className="h-3.5 w-3.5 text-[#23644B]" />
                    Change
                  </button>
                </div>
              </div>
            ) : (
              <label
                htmlFor="citizen-photo-upload"
                className="flex h-56 cursor-pointer flex-col items-center justify-center px-6 text-center"
              >
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-[#23644B]">
                  {isCompressing ? (
                    <Loader2 className="h-6 w-6 animate-spin" />
                  ) : (
                    <Camera className="h-6 w-6" />
                  )}
                </div>
                <p className="text-sm font-bold text-slate-800">
                  {isCompressing
                    ? "Compressing & hashing image..."
                    : "Tap to snap or drag & drop photo"}
                </p>
                <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                  <Upload className="h-3.5 w-3.5" />
                  Resized to 1024px JPEG · 64-bit dHash
                </p>
              </label>
            )}
          </div>

          {/* Location & Context Inputs */}
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="citizen-location-input"
                className="text-[11px] font-bold uppercase tracking-wider text-slate-500"
              >
                LOCATION / BUILDING / VENUE
              </label>
              {coordinates && (
                <button
                  type="button"
                  onClick={() => setCoordinates(null)}
                  className="inline-flex min-h-11 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 font-mono text-[11px] font-semibold text-emerald-700"
                >
                  <MapPin className="h-3 w-3" />
                  {formatCoordinates(coordinates)}
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={handlePinGps}
                disabled={isPinningGps}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-bold text-slate-700 hover:border-[#23644B]/40 hover:bg-emerald-50/50 hover:text-[#23644B]"
              >
                {isPinningGps ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Crosshair className="h-4 w-4 text-[#23644B]" />
                )}
                {isPinningGps ? "Pinning..." : "Pin GPS"}
              </button>

              <input
                id="citizen-location-input"
                type="text"
                value={manualLocation}
                onChange={(e) => setManualLocation(e.target.value)}
                placeholder="e.g. Howrah Platform 4, Apollo Wing C, or any address"
                className="min-h-11 w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-[#23644B] focus:bg-white"
              />
            </div>

            {gpsNotice && (
              <p className="text-xs font-medium text-amber-700">{gpsNotice}</p>
            )}

            <div>
              <label
                htmlFor="citizen-context-note"
                className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500"
              >
                OPTIONAL CONTEXT NOTE
              </label>
              <input
                id="citizen-context-note"
                type="text"
                value={userContextNote}
                onChange={(e) => setUserContextNote(e.target.value)}
                placeholder="e.g. Inside 2nd floor ICU corridor / near Gate 3"
                className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-[#23644B] focus:bg-white"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                LANGUAGE
              </span>
              <div className="flex flex-wrap gap-1">
                {REPORT_LANGUAGES.map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setLanguage(lang)}
                    className={`min-h-11 rounded-lg px-2.5 text-xs font-bold transition ${
                      language === lang
                        ? "bg-[#23644B] text-white"
                        : "text-slate-600 hover:bg-slate-200/70"
                    }`}
                  >
                    {lang}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
            >
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                aria-label="Dismiss error"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg hover:bg-rose-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {isAnalyzing && (
            <div
              role="status"
              className="mt-4 flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800"
            >
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#23644B]" />
              <span>Verifying photo authenticity &amp; detecting scenario...</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleAnalyze()}
            disabled={
              !imageBase64 ||
              isAnalyzing ||
              isCompressing ||
              activeReport?.status === "Quarantined"
            }
            className="mt-5 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#23644B] px-4 py-3 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-[#1B4F3B] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Verifying photo authenticity &amp; detecting scenario...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>Re-Analyze with Updated Location / Language</span>
              </>
            )}
          </button>
        </section>

        {/* Right Panel: Adaptive Triage Output (7 cols) */}
        <section className="min-w-0 lg:col-span-7">
          {activeReport && activeReport.status === "Quarantined" ? (
            /* Bluff / Reused Photo Quarantine Card */
            <div className="rounded-2xl border border-rose-200 bg-white p-6 shadow-[0_8px_30px_rgb(0,0,0,0.05)]">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-rose-100 pb-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 border border-rose-200">
                    <ShieldBan className="h-6 w-6" />
                  </div>
                  <div>
                    <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-rose-700">
                      QUARANTINED · ANTI-BLUFF SHIELD
                    </span>
                    <h3 className="mt-1.5 text-lg font-bold text-slate-900">
                      {activeReport.analysis.issueTitle}
                    </h3>
                  </div>
                </div>
                <span className="rounded-full border border-rose-200 bg-rose-50 px-3 py-1 font-mono text-xs font-bold text-rose-700">
                  -25 XP / -15% Trust
                </span>
              </div>

              <div className="mt-4 rounded-xl border border-rose-100 bg-rose-50/60 p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-rose-600">
                  VERIFICATION REJECTION REASON
                </p>
                <p className="mt-1 text-sm text-slate-800">
                  {activeReport.analysis.bluffReason ||
                    "Photo failed civic/facility authenticity inspection."}
                </p>
              </div>

              <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-medium text-slate-600">
                <Lock className="h-4 w-4 shrink-0 text-rose-500" />
                Authority dispatch, public notices, and Open311 submission are
                locked for quarantined uploads.
              </div>
            </div>
          ) : pendingDuplicate ? (
            /* 50m Duplicate Intercept Card */
            <div className="rounded-2xl border border-amber-200 bg-white p-6 shadow-[0_8px_30px_rgb(0,0,0,0.05)]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-700">
                    <GitMerge className="h-5 w-5" />
                  </div>
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                      50M SPATIAL DUPLICATE INTERCEPT
                    </span>
                    <h3 className="text-lg font-bold text-slate-900">
                      Matching Open Issue Found {pendingDuplicate.distanceMeters}m
                      Away
                    </h3>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">
                  <Users className="h-3.5 w-3.5" />
                  {pendingDuplicate.existingMatch.corroborationCount} Citizens
                </span>
              </div>

              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-sm font-bold text-slate-900">
                  {pendingDuplicate.existingMatch.analysis.issueTitle}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {pendingDuplicate.existingMatch.locationLabel}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-slate-700">
                  {pendingDuplicate.existingMatch.analysis.visualEvidence}
                </p>
              </div>

              <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onClick={handleMergeDuplicate}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#23644B] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#1B4F3B]"
                >
                  <GitMerge className="h-4 w-4" />
                  Merge &amp; Corroborate (+1 Citizen &amp; +30 XP)
                </button>
                <button
                  type="button"
                  onClick={handleKeepSeparate}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Keep Separate
                </button>
              </div>
            </div>
          ) : activeReport ? (
            /* Verified Scenario Routing Card */
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_30px_rgb(0,0,0,0.05)] sm:p-6">
              {/* 3-Tier Escalation Ladder Strip */}
              <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  3-TIER SCENARIO ESCALATION LADDER
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {[
                    {
                      tier: 1 as const,
                      label: `Tier 1: ${activeReport.analysis.tier1Authority}`,
                    },
                    {
                      tier: 2 as const,
                      label: `Tier 2: ${activeReport.analysis.tier2Authority}`,
                    },
                    {
                      tier: 3 as const,
                      label: `Tier 3: ${activeReport.analysis.tier3Oversight}`,
                    },
                  ].map((item) => {
                    const active = activeReport.currentTier === item.tier;
                    return (
                      <div
                        key={item.tier}
                        className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold ${
                          active
                            ? "border-[#23644B] bg-emerald-50 text-[#23644B]"
                            : "border-slate-200 bg-white text-slate-500"
                        }`}
                      >
                        <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                        <span className="line-clamp-2">{item.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Specialized / Internal Authority Shield */}
              {activeReport.analysis.isInternalJurisdiction && (
                <div className="mb-4 flex flex-col gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-2.5 text-xs text-indigo-900">
                    <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
                    <div>
                      <p className="font-bold">
                        Specialized / Internal Authority Shield (
                        {formatDomainLabel(activeReport.analysis.scenarioDomain)}
                        )
                      </p>
                      <p className="mt-0.5 text-indigo-700">
                        {isInternalLocked
                          ? "Municipal & public X escalation held back at Tier 1 so the concerned internal authority resolves first."
                          : "Escalated past Tier 1 due to SLA breach or public spillover."}
                      </p>
                    </div>
                  </div>
                  {activeReport.currentTier < 3 && (
                    <button
                      type="button"
                      onClick={() => handleSimulateSlaBreach(activeReport)}
                      className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border border-indigo-300 bg-white px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                    >
                      Simulate SLA Breach → Escalate to Tier{" "}
                      {activeReport.currentTier + 1}
                    </button>
                  )}
                </div>
              )}

              {/* Metadata Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${getSeverityBadgeClass(
                        activeReport.analysis.severity
                      )}`}
                    >
                      {activeReport.analysis.severity}
                    </span>
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                      {formatDomainLabel(activeReport.analysis.scenarioDomain)}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                      Authentic Issue Verified ({activeReport.analysis.authenticityScore}%)
                    </span>
                    <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                      {activeReport.corroborationCount} Citizens
                    </span>
                  </div>
                  <h3 className="break-words text-lg font-bold text-slate-900 sm:text-xl">
                    {activeReport.analysis.issueTitle}
                  </h3>
                  <p className="flex items-start gap-1.5 text-xs text-slate-500">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#23644B]" />
                    <span className="break-words">
                      {activeReport.locationLabel}
                    </span>
                  </p>
                </div>

                <span
                  className={`rounded-full border px-3 py-1 text-xs font-bold ${getStatusBadgeClass(
                    activeReport.status
                  )}`}
                >
                  {activeReport.status}
                </span>
              </div>

              {/* Authority & SLA cards */}
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <Building2 className="h-3.5 w-3.5 text-[#23644B]" />
                    TIER 1 AUTHORITY
                  </div>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {activeReport.analysis.tier1Authority}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                    {activeReport.analysis.tier1ContactHint}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <Clock className="h-3.5 w-3.5 text-amber-600" />
                    TARGET SLA &amp; EST. COST
                  </div>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {activeReport.analysis.tier1SlaHours} Hours
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Est. Budget: $
                    {activeReport.analysis.estimatedBudgetUsd.toLocaleString()}
                  </p>
                </div>
              </div>

              {/* Visual Evidence */}
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  OBJECTIVE VISUAL AUDIT
                </p>
                <p className="mt-1 text-sm leading-relaxed text-slate-700">
                  {activeReport.analysis.visualEvidence}
                </p>
              </div>

              {/* Dispatch Tabs */}
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                <div className="grid grid-cols-1 gap-1 rounded-xl bg-slate-200/70 p-1 sm:grid-cols-3">
                  {(
                    [
                      { id: "formal", label: "Formal Dispatch", icon: Mail },
                      {
                        id: "social",
                        label: "Notice / Social",
                        icon: ExternalLink,
                      },
                      { id: "open311", label: "Open311 JSON", icon: Code2 },
                    ] as const
                  ).map((t) => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setDispatchTab(t.id)}
                        className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition ${
                          dispatchTab === t.id
                            ? "bg-white text-slate-900 shadow-sm"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 text-[#23644B]" />
                        {t.label}
                      </button>
                    );
                  })}
                </div>

                {dispatchTab === "formal" && (
                  <div className="mt-3 space-y-3">
                    <input
                      type="text"
                      value={activeReport.analysis.formalSubject}
                      onChange={(e) =>
                        handleUpdateDraftField("formalSubject", e.target.value)
                      }
                      aria-label="Formal Complaint Subject"
                      className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-900 outline-none focus:border-[#23644B]"
                    />
                    <textarea
                      rows={6}
                      value={activeReport.analysis.formalComplaint}
                      onChange={(e) =>
                        handleUpdateDraftField(
                          "formalComplaint",
                          e.target.value
                        )
                      }
                      aria-label="Formal Complaint Body"
                      className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-700 outline-none focus:border-[#23644B] sm:text-sm"
                    />
                    <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(
                            `Subject: ${activeReport.analysis.formalSubject}\n\n${activeReport.analysis.formalComplaint}`,
                            "formal"
                          )
                        }
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        {copiedKey === "formal" ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedKey === "formal" ? "Copied!" : "Copy Letter"}
                      </button>
                      <a
                        href={`mailto:${extractEmailIfPresent(
                          activeReport.analysis.tier1ContactHint
                        )}?subject=${encodeURIComponent(
                          activeReport.analysis.formalSubject
                        )}&body=${encodeURIComponent(
                          activeReport.analysis.formalComplaint
                        )}`}
                        onClick={() =>
                          handleMarkAcknowledgedDispatch(activeReport)
                        }
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#23644B] px-4 text-xs font-bold text-white hover:bg-[#1B4F3B]"
                      >
                        <Send className="h-3.5 w-3.5" />
                        Dispatch via Mail
                      </a>
                    </div>
                  </div>
                )}

                {dispatchTab === "social" && (
                  <div className="mt-3 space-y-3">
                    <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <span>
                        {isInternalLocked
                          ? "Internal Facility Notice"
                          : "Public Accountability Post"}
                      </span>
                      <span className="font-mono">
                        {activeReport.analysis.publicOrInternalNotice.length}/280
                      </span>
                    </div>
                    <textarea
                      rows={4}
                      value={activeReport.analysis.publicOrInternalNotice}
                      onChange={(e) =>
                        handleUpdateDraftField(
                          "publicOrInternalNotice",
                          e.target.value
                        )
                      }
                      aria-label="Notice or Social Draft"
                      className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-800 outline-none focus:border-[#23644B]"
                    />
                    <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(
                            activeReport.analysis.publicOrInternalNotice,
                            "social"
                          )
                        }
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        {copiedKey === "social" ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedKey === "social" ? "Copied!" : "Copy Notice"}
                      </button>
                      {isInternalLocked ? (
                        <span className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 text-xs font-bold text-indigo-700">
                          <Lock className="h-3.5 w-3.5" />
                          Public X Locked (Internal Tier 1)
                        </span>
                      ) : (
                        <a
                          href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(
                            activeReport.analysis.publicOrInternalNotice
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Post on X
                        </a>
                      )}
                    </div>
                  </div>
                )}

                {dispatchTab === "open311" && (
                  <div className="mt-3 space-y-3">
                    <pre className="max-h-64 overflow-auto rounded-xl border border-slate-200 bg-slate-900 p-3.5 font-mono text-xs text-emerald-300">
                      {JSON.stringify(
                        buildOpen311Payload(activeReport),
                        null,
                        2
                      )}
                    </pre>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(
                            JSON.stringify(
                              buildOpen311Payload(activeReport),
                              null,
                              2
                            ),
                            "open311"
                          )
                        }
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        {copiedKey === "open311" ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedKey === "open311" ? "Copied!" : "Copy JSON"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Clean Empty State */
            <div className="flex min-h-[420px] flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_rgb(0,0,0,0.05)] sm:p-8">
              <div className="text-center sm:pt-4">
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-[#23644B]">
                  <Globe2 className="h-7 w-7" />
                </div>
                <h3 className="text-lg font-bold text-slate-900">
                  Global Scenario-Aware Civic Triage
                </h3>
                <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
                  Upload any street, railway, hospital, campus, or utility photo
                  on the left—or click one of the 4 Demo Scenarios above to test
                  live routing and deduplication.
                </p>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[
                  {
                    step: "1. Snap & Hash",
                    desc: "64-bit dHash & Gemini Anti-Bluff Shield block fakes.",
                  },
                  {
                    step: "2. Route Jurisdiction",
                    desc: "Auto-routes to Rail, Hospital, Campus, or Municipal Ops.",
                  },
                  {
                    step: "3. Merge & Verify",
                    desc: "50m duplicate intercept + Proof-of-Fix XP closure.",
                  },
                ].map((c) => (
                  <div
                    key={c.step}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                  >
                    <p className="text-xs font-bold text-[#23644B]">{c.step}</p>
                    <p className="mt-1 text-xs text-slate-600">{c.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Bottom Compact Strip */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_30px_rgb(0,0,0,0.05)]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setBottomTab("reports")}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition ${
                bottomTab === "reports"
                  ? "bg-[#23644B] text-white"
                  : "bg-slate-100 text-slate-600 hover:text-slate-900"
              }`}
            >
              <History className="h-4 w-4" />
              My &amp; Nearby Reports ({reports.length})
            </button>
            <button
              type="button"
              onClick={() => setBottomTab("leaderboard")}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition ${
                bottomTab === "leaderboard"
                  ? "bg-[#23644B] text-white"
                  : "bg-slate-100 text-slate-600 hover:text-slate-900"
              }`}
            >
              <Award className="h-4 w-4" />
              Civic Leaderboard &amp; Badges
            </button>
          </div>
        </div>

        {bottomTab === "reports" ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {reports.map((report) => (
              <div
                key={report.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 sm:flex-row sm:items-center"
              >
                <button
                  type="button"
                  onClick={() => {
                    setPendingDuplicate(null);
                    setActiveReport(report);
                    setImagePreview(report.imagePreview);
                    setOriginalPreview(report.imagePreview);
                    setCoordinates(report.coordinates);
                    setManualLocation(report.locationLabel);
                  }}
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={report.resolutionProofImage || report.imagePreview}
                    alt={report.analysis.issueTitle}
                    className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {report.analysis.issueTitle}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {report.locationLabel}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${getSeverityBadgeClass(
                          report.analysis.severity
                        )}`}
                      >
                        {report.analysis.severity}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${getStatusBadgeClass(
                          report.status
                        )}`}
                      >
                        {report.status}
                      </span>
                      <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                        {formatDomainLabel(report.analysis.scenarioDomain)}
                      </span>
                    </div>
                  </div>
                </button>

                {report.status !== "Quarantined" &&
                  report.status !== "Resolved" && (
                    <button
                      type="button"
                      onClick={() => {
                        setProofTargetId(report.id);
                        proofInputRef.current?.click();
                      }}
                      className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Upload Proof-of-Fix (+25 XP)
                    </button>
                  )}
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-2 lg:col-span-6">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                LOCAL CITIZEN LEADERBOARD
              </p>
              {leaderboard.map((row, idx) => (
                <div
                  key={row.id}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs ${
                    row.isUser
                      ? "border-[#23644B] bg-emerald-50/70 font-bold text-slate-900"
                      : "border-slate-200 bg-slate-50/50 text-slate-700"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="font-mono text-slate-500">#{idx + 1}</span>
                    <div className="min-w-0">
                      <p className="truncate">{row.name}</p>
                      <p className="truncate text-[11px] text-slate-500">
                        {row.region} · {row.rank}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono font-bold text-[#23644B]">
                    {row.xp} XP
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-2 lg:col-span-6">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                EARNED CIVIC BADGES
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {BADGE_CATALOG.map((badge) => {
                  const unlocked = gamification.unlockedBadges.includes(
                    badge.id
                  );
                  return (
                    <div
                      key={badge.id}
                      className={`rounded-xl border p-3 text-xs ${
                        unlocked
                          ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                          : "border-slate-200 bg-slate-50 text-slate-400"
                      }`}
                    >
                      <div className="flex items-center justify-between font-bold">
                        <span>{badge.name}</span>
                        {unlocked ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        ) : (
                          <Lock className="h-3.5 w-3.5" />
                        )}
                      </div>
                      <p className="mt-1 text-[11px] opacity-85">
                        {badge.description}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
