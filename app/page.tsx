"use client";

import React, { useCallback, useSyncExternalStore } from "react";
import { LogOut, RotateCcw, ShieldCheck } from "lucide-react";
import { AuthIngress } from "@/components/AuthIngress";
import { AuthorityWorkspace } from "@/components/AuthorityWorkspace";
import { CitizenWorkspace } from "@/components/CitizenWorkspace";
import { MpWorkspace } from "@/components/MpWorkspace";
import {
  applyCitizenProfileEvent,
  applyGamificationEvent,
  createDefaultCitizenProfile,
  DEFAULT_GAMIFICATION,
  type GamificationEventType,
} from "@/lib/gamification";
import {
  CivicAnalysisSchema,
  type CitizenPublicProfile,
  type CivicReport,
  type GamificationState,
  type UserProfile,
} from "@/lib/schema";
import { SEED_CITIZEN_PROFILES, SEED_REPORTS } from "@/lib/seedData";
import { getRolePillClass } from "@/lib/uiHelpers";

const REPORTS_KEY = "civicsnap_v3_reports";
const PROFILES_KEY = "civicsnap_v3_citizen_profiles";
const GAMIFICATION_KEY = "civicsnap_v3_gamification";
const USER_KEY = "civicsnap_v3_user";

const REPORTS_EVENT = "civicsnap_v3_reports_event";
const PROFILES_EVENT = "civicsnap_v3_profiles_event";
const GAMIFICATION_EVENT = "civicsnap_v3_gamification_event";
const USER_EVENT = "civicsnap_v3_user_event";

let cachedReportsRaw: string | null = null;
let cachedReportsParsed: CivicReport[] = SEED_REPORTS;

let cachedProfilesRaw: string | null = null;
let cachedProfilesParsed: CitizenPublicProfile[] = SEED_CITIZEN_PROFILES;

let cachedGamificationRaw: string | null = null;
let cachedGamificationParsed: GamificationState = DEFAULT_GAMIFICATION;

let cachedUserRaw: string | null = null;
let cachedUserParsed: UserProfile | null = null;

function isCivicReport(val: unknown): val is CivicReport {
  if (!val || typeof val !== "object") return false;
  const obj = val as Record<string, unknown>;
  if (
    typeof obj.id !== "string" ||
    typeof obj.reporterId !== "string" ||
    typeof obj.locationLabel !== "string" ||
    typeof obj.imagePreview !== "string" ||
    typeof obj.corroborationCount !== "number"
  ) {
    return false;
  }
  return CivicAnalysisSchema.safeParse(obj.analysis).success;
}

function isCitizenPublicProfile(val: unknown): val is CitizenPublicProfile {
  if (!val || typeof val !== "object") return false;
  const obj = val as Record<string, unknown>;
  return (
    typeof obj.id === "string" &&
    typeof obj.name === "string" &&
    typeof obj.email === "string" &&
    typeof obj.realUploads === "number" &&
    typeof obj.bluffUploads === "number" &&
    typeof obj.xp === "number" &&
    typeof obj.trustScore === "number" &&
    Array.isArray(obj.unlockedBadges)
  );
}

function getReportsSnapshot(): CivicReport[] {
  if (typeof window === "undefined") return SEED_REPORTS;
  try {
    const raw = localStorage.getItem(REPORTS_KEY);
    if (!raw) {
      cachedReportsRaw = null;
      cachedReportsParsed = SEED_REPORTS;
      return SEED_REPORTS;
    }
    if (raw === cachedReportsRaw) return cachedReportsParsed;
    const parsed: unknown = JSON.parse(raw);
    const valid = Array.isArray(parsed) ? parsed.filter(isCivicReport) : [];
    cachedReportsRaw = raw;
    cachedReportsParsed = valid.length > 0 ? valid : SEED_REPORTS;
    return cachedReportsParsed;
  } catch {
    return SEED_REPORTS;
  }
}

function getReportsServerSnapshot(): CivicReport[] {
  return SEED_REPORTS;
}

function subscribeReports(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", cb);
  window.addEventListener(REPORTS_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(REPORTS_EVENT, cb);
  };
}

function writeReports(next: CivicReport[]): void {
  try {
    const serialized = JSON.stringify(next);
    localStorage.setItem(REPORTS_KEY, serialized);
    cachedReportsRaw = serialized;
    cachedReportsParsed = next;
    window.dispatchEvent(new Event(REPORTS_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

function getProfilesSnapshot(): CitizenPublicProfile[] {
  if (typeof window === "undefined") return SEED_CITIZEN_PROFILES;
  try {
    const raw = localStorage.getItem(PROFILES_KEY);
    if (!raw) {
      cachedProfilesRaw = null;
      cachedProfilesParsed = SEED_CITIZEN_PROFILES;
      return SEED_CITIZEN_PROFILES;
    }
    if (raw === cachedProfilesRaw) return cachedProfilesParsed;
    const parsed: unknown = JSON.parse(raw);
    const valid = Array.isArray(parsed)
      ? parsed.filter(isCitizenPublicProfile)
      : [];
    cachedProfilesRaw = raw;
    cachedProfilesParsed = valid.length > 0 ? valid : SEED_CITIZEN_PROFILES;
    return cachedProfilesParsed;
  } catch {
    return SEED_CITIZEN_PROFILES;
  }
}

function getProfilesServerSnapshot(): CitizenPublicProfile[] {
  return SEED_CITIZEN_PROFILES;
}

function subscribeProfiles(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", cb);
  window.addEventListener(PROFILES_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(PROFILES_EVENT, cb);
  };
}

function writeProfiles(next: CitizenPublicProfile[]): void {
  try {
    const serialized = JSON.stringify(next);
    localStorage.setItem(PROFILES_KEY, serialized);
    cachedProfilesRaw = serialized;
    cachedProfilesParsed = next;
    window.dispatchEvent(new Event(PROFILES_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

function getGamificationSnapshot(): GamificationState {
  if (typeof window === "undefined") return DEFAULT_GAMIFICATION;
  try {
    const raw = localStorage.getItem(GAMIFICATION_KEY);
    if (!raw) {
      cachedGamificationRaw = null;
      cachedGamificationParsed = DEFAULT_GAMIFICATION;
      return DEFAULT_GAMIFICATION;
    }
    if (raw === cachedGamificationRaw) return cachedGamificationParsed;
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof (parsed as Record<string, unknown>).xp === "number"
    ) {
      cachedGamificationRaw = raw;
      cachedGamificationParsed = parsed as GamificationState;
      return cachedGamificationParsed;
    }
    return DEFAULT_GAMIFICATION;
  } catch {
    return DEFAULT_GAMIFICATION;
  }
}

function getGamificationServerSnapshot(): GamificationState {
  return DEFAULT_GAMIFICATION;
}

function subscribeGamification(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", cb);
  window.addEventListener(GAMIFICATION_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(GAMIFICATION_EVENT, cb);
  };
}

function writeGamification(next: GamificationState): void {
  try {
    const serialized = JSON.stringify(next);
    localStorage.setItem(GAMIFICATION_KEY, serialized);
    cachedGamificationRaw = serialized;
    cachedGamificationParsed = next;
    window.dispatchEvent(new Event(GAMIFICATION_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

function getUserSnapshot(): UserProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) {
      cachedUserRaw = null;
      cachedUserParsed = null;
      return null;
    }
    if (raw === cachedUserRaw) return cachedUserParsed;
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof (parsed as Record<string, unknown>).id === "string" &&
      typeof (parsed as Record<string, unknown>).role === "string"
    ) {
      cachedUserRaw = raw;
      cachedUserParsed = parsed as UserProfile;
      return cachedUserParsed;
    }
    return null;
  } catch {
    return null;
  }
}

function getUserServerSnapshot(): UserProfile | null {
  return null;
}

function subscribeUser(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", cb);
  window.addEventListener(USER_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(USER_EVENT, cb);
  };
}

function writeUser(next: UserProfile | null): void {
  try {
    if (!next) {
      localStorage.removeItem(USER_KEY);
      cachedUserRaw = null;
      cachedUserParsed = null;
    } else {
      const serialized = JSON.stringify(next);
      localStorage.setItem(USER_KEY, serialized);
      cachedUserRaw = serialized;
      cachedUserParsed = next;
    }
    window.dispatchEvent(new Event(USER_EVENT));
  } catch {
    // Ignore storage errors
  }
}

function toGamificationState(profile: CitizenPublicProfile): GamificationState {
  return {
    xp: profile.xp,
    trustScore: profile.trustScore,
    streakDays: profile.streakDays,
    verifiedCount: profile.realUploads,
    mergedCount: profile.mergedCount,
    bluffCount: profile.bluffUploads,
    resolvedCount: profile.resolvedCount,
    unlockedBadges: profile.unlockedBadges,
  };
}

export default function CivicSnapHomePage() {
  const user = useSyncExternalStore(
    subscribeUser,
    getUserSnapshot,
    getUserServerSnapshot
  );
  const reports = useSyncExternalStore(
    subscribeReports,
    getReportsSnapshot,
    getReportsServerSnapshot
  );
  const citizenProfiles = useSyncExternalStore(
    subscribeProfiles,
    getProfilesSnapshot,
    getProfilesServerSnapshot
  );
  const gamification = useSyncExternalStore(
    subscribeGamification,
    getGamificationSnapshot,
    getGamificationServerSnapshot
  );

  const handleLogin = useCallback(
    (profile: UserProfile) => {
      if (profile.role === "CITIZEN") {
        const exists = citizenProfiles.some((p) => p.id === profile.id);
        if (!exists) {
          writeProfiles([
            ...citizenProfiles,
            createDefaultCitizenProfile(profile),
          ]);
        }
      }
      writeUser(profile);
    },
    [citizenProfiles]
  );

  const handleSignOut = useCallback(() => {
    writeUser(null);
  }, []);

  const handleUpdateReports = useCallback((nextReports: CivicReport[]) => {
    writeReports(nextReports);
  }, []);

  const activeCitizenProfile: CitizenPublicProfile | null =
    user?.role === "CITIZEN"
      ? (citizenProfiles.find((p) => p.id === user.id) ??
        createDefaultCitizenProfile(user))
      : null;

  const handleApplyGamification = useCallback(
    (eventType: GamificationEventType, distinctDomainsCount: number) => {
      if (!user || user.role !== "CITIZEN") return;

      const currentProfile =
        citizenProfiles.find((p) => p.id === user.id) ??
        createDefaultCitizenProfile(user);
      const updatedProfile = applyCitizenProfileEvent(
        currentProfile,
        eventType,
        { distinctDomainsCount }
      );

      const exists = citizenProfiles.some((p) => p.id === user.id);
      const nextProfiles = exists
        ? citizenProfiles.map((p) => (p.id === user.id ? updatedProfile : p))
        : [...citizenProfiles, updatedProfile];

      writeProfiles(nextProfiles);

      const nextGamification = applyGamificationEvent(
        gamification,
        eventType,
        { distinctDomainsCount }
      );
      writeGamification(nextGamification);
    },
    [citizenProfiles, gamification, user]
  );

  const handleResetDemoLedger = useCallback(() => {
    writeReports(SEED_REPORTS);
    writeProfiles(SEED_CITIZEN_PROFILES);
    writeGamification(DEFAULT_GAMIFICATION);
  }, []);

  if (!user) {
    return <AuthIngress onLogin={handleLogin} />;
  }

  const citizenGamification = activeCitizenProfile
    ? toGamificationState(activeCitizenProfile)
    : gamification;

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F4F7F6] font-sans text-slate-900">
      {/* Strict Role-Isolated Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#23644B] text-white shadow-sm">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-lg font-bold tracking-tight text-slate-900">
                  CivicSnap
                </span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${getRolePillClass(
                    user.role
                  )}`}
                >
                  {user.role}
                </span>
              </div>
              <p className="truncate text-xs text-slate-500">
                {user.name} · {user.jurisdictionScope}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleResetDemoLedger}
              title="Reset shared ledger & citizen profiles to demo defaults"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Reset Seed</span>
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Strictly Isolated Role Workspace */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {user.role === "CITIZEN" && activeCitizenProfile && (
          <CitizenWorkspace
            user={user}
            citizenProfile={activeCitizenProfile}
            reports={reports}
            gamification={citizenGamification}
            onUpdateReports={handleUpdateReports}
            onApplyGamification={handleApplyGamification}
          />
        )}

        {user.role === "AUTHORITY" && (
          <AuthorityWorkspace
            user={user}
            reports={reports}
            citizenProfiles={citizenProfiles}
            onUpdateReports={handleUpdateReports}
          />
        )}

        {user.role === "MP" && (
          <MpWorkspace
            user={user}
            reports={reports}
            citizenProfiles={citizenProfiles}
            onUpdateReports={handleUpdateReports}
          />
        )}
      </main>
    </div>
  );
}
