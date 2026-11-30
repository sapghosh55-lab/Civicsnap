import type {
  CitizenPublicProfile,
  GamificationState,
  UserProfile,
} from "./schema";

export type GamificationEventType =
  | "verified_submission"
  | "duplicate_merge"
  | "proof_of_fix"
  | "bluff_penalty";

export interface RankTier {
  title: string;
  minXp: number;
  nextRankTitle: string | null;
  nextRankXp: number | null;
}

export const RANK_TIERS: readonly RankTier[] = [
  {
    title: "Civic Scout",
    minXp: 0,
    nextRankTitle: "Area Watchdog",
    nextRankXp: 150,
  },
  {
    title: "Area Watchdog",
    minXp: 150,
    nextRankTitle: "Scenario Sentinel",
    nextRankXp: 350,
  },
  {
    title: "Scenario Sentinel",
    minXp: 350,
    nextRankTitle: "Civic Champion",
    nextRankXp: 600,
  },
  {
    title: "Civic Champion",
    minXp: 600,
    nextRankTitle: null,
    nextRankXp: null,
  },
] as const;

export interface BadgeDefinition {
  id: string;
  name: string;
  description: string;
}

export const BADGE_CATALOG: readonly BadgeDefinition[] = [
  {
    id: "First Responder",
    name: "First Responder",
    description: "Submit your first AI-verified issue report",
  },
  {
    id: "Duplicate Buster",
    name: "Duplicate Buster",
    description: "Merge & corroborate an open hazard within 50m",
  },
  {
    id: "Multi-Domain Scout",
    name: "Multi-Domain Scout",
    description: "Report or corroborate across 2+ scenario domains",
  },
  {
    id: "Proof Verifier",
    name: "Proof Verifier",
    description: "Upload a resolution photo to close an active ticket",
  },
  {
    id: "High Trust (90%+)",
    name: "High Trust (90%+)",
    description: "Maintain a 90% or higher Civic Trust Score",
  },
] as const;

export const DEFAULT_GAMIFICATION: GamificationState = {
  xp: 120,
  trustScore: 88,
  streakDays: 4,
  verifiedCount: 2,
  mergedCount: 0,
  bluffCount: 0,
  resolvedCount: 0,
  unlockedBadges: ["First Responder"],
};

export interface LeaderboardEntry {
  id: string;
  name: string;
  region: string;
  rank: string;
  xp: number;
  trustScore: number;
  isUser?: boolean;
}

export const SEED_LEADERBOARD: readonly Omit<LeaderboardEntry, "rank">[] = [
  {
    id: "lb-ananya",
    name: "Ananya Sen",
    region: "Panihati · Ward 14",
    xp: 520,
    trustScore: 96,
  },
  {
    id: "lb-rohit",
    name: "Rohit Chatterjee",
    region: "Salt Lake · Sector V",
    xp: 365,
    trustScore: 92,
  },
  {
    id: "lb-meera",
    name: "Meera Nair",
    region: "Howrah Transit Zone",
    xp: 230,
    trustScore: 90,
  },
  {
    id: "lb-arjun",
    name: "Arjun Das",
    region: "Metro Rail Corridor",
    xp: 95,
    trustScore: 81,
  },
];

export function getRankInfo(xp: number): {
  currentRank: string;
  nextRank: string | null;
  nextRankXp: number | null;
  progressPercent: number;
} {
  let matched = RANK_TIERS[0];
  for (const tier of RANK_TIERS) {
    if (xp >= tier.minXp) {
      matched = tier;
    }
  }

  if (matched.nextRankXp === null) {
    return {
      currentRank: matched.title,
      nextRank: null,
      nextRankXp: null,
      progressPercent: 100,
    };
  }

  const span = matched.nextRankXp - matched.minXp;
  const gained = xp - matched.minXp;
  const progressPercent = Math.min(
    100,
    Math.max(0, Math.round((gained / span) * 100))
  );

  return {
    currentRank: matched.title,
    nextRank: matched.nextRankTitle,
    nextRankXp: matched.nextRankXp,
    progressPercent,
  };
}

export function computeTruthProbability(
  realUploads: number,
  bluffUploads: number
): number {
  const safeReal = Math.max(0, realUploads);
  const safeBluff = Math.max(0, bluffUploads);
  const total = safeReal + safeBluff;
  if (total === 0) return 100;
  return Math.round((safeReal / total) * 100);
}

interface BadgeEligible {
  verifiedCount: number;
  mergedCount: number;
  resolvedCount: number;
  trustScore: number;
  unlockedBadges: string[];
}

function evaluateBadges(
  state: BadgeEligible,
  distinctDomainsCount: number
): string[] {
  const unlocked = new Set<string>(state.unlockedBadges);

  if (state.verifiedCount >= 1) {
    unlocked.add("First Responder");
  }
  if (state.mergedCount >= 1) {
    unlocked.add("Duplicate Buster");
  }
  if (distinctDomainsCount >= 2 || state.verifiedCount >= 3) {
    unlocked.add("Multi-Domain Scout");
  }
  if (state.resolvedCount >= 1) {
    unlocked.add("Proof Verifier");
  }
  if (state.trustScore >= 90) {
    unlocked.add("High Trust (90%+)");
  }

  return BADGE_CATALOG.map((b) => b.id).filter((id) => unlocked.has(id));
}

export function createDefaultCitizenProfile(
  user: UserProfile
): CitizenPublicProfile {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    realUploads: 0,
    bluffUploads: 0,
    mergedCount: 0,
    resolvedCount: 0,
    xp: 0,
    trustScore: 85,
    streakDays: 1,
    unlockedBadges: [],
  };
}

export function applyCitizenProfileEvent(
  profile: CitizenPublicProfile,
  eventType: GamificationEventType,
  options?: { distinctDomainsCount?: number }
): CitizenPublicProfile {
  const next: CitizenPublicProfile = {
    ...profile,
    unlockedBadges: [...profile.unlockedBadges],
  };

  switch (eventType) {
    case "verified_submission":
      next.realUploads += 1;
      next.xp += 50;
      next.trustScore = Math.min(100, next.trustScore + 4);
      break;
    case "duplicate_merge":
      next.realUploads += 1;
      next.mergedCount += 1;
      next.xp += 30;
      next.trustScore = Math.min(100, next.trustScore + 2);
      break;
    case "proof_of_fix":
      next.resolvedCount += 1;
      next.xp += 25;
      next.trustScore = Math.min(100, next.trustScore + 2);
      break;
    case "bluff_penalty":
      next.bluffUploads += 1;
      next.xp = Math.max(0, next.xp - 25);
      next.trustScore = Math.max(0, next.trustScore - 15);
      break;
  }

  next.unlockedBadges = evaluateBadges(
    {
      verifiedCount: next.realUploads,
      mergedCount: next.mergedCount,
      resolvedCount: next.resolvedCount,
      trustScore: next.trustScore,
      unlockedBadges: next.unlockedBadges,
    },
    options?.distinctDomainsCount ?? 1
  );

  return next;
}

export function applyGamificationEvent(
  state: GamificationState,
  eventType: GamificationEventType,
  options?: { distinctDomainsCount?: number }
): GamificationState {
  const next: GamificationState = {
    ...state,
    unlockedBadges: [...state.unlockedBadges],
  };

  switch (eventType) {
    case "verified_submission":
      next.xp += 50;
      next.trustScore = Math.min(100, next.trustScore + 4);
      next.verifiedCount += 1;
      break;
    case "duplicate_merge":
      next.xp += 30;
      next.trustScore = Math.min(100, next.trustScore + 2);
      next.mergedCount += 1;
      break;
    case "proof_of_fix":
      next.xp += 25;
      next.trustScore = Math.min(100, next.trustScore + 2);
      next.resolvedCount += 1;
      break;
    case "bluff_penalty":
      next.xp = Math.max(0, next.xp - 25);
      next.trustScore = Math.max(0, next.trustScore - 15);
      next.bluffCount += 1;
      break;
  }

  next.unlockedBadges = evaluateBadges(
    next,
    options?.distinctDomainsCount ?? 1
  );
  return next;
}

export function buildLeaderboard(
  userState: GamificationState,
  userName = "Vikram Chatterjee",
  userRegion = "Active Citizen"
): LeaderboardEntry[] {
  const userRank = getRankInfo(userState.xp).currentRank;
  const userEntry: LeaderboardEntry = {
    id: "lb-you",
    name: `${userName} (You)`,
    region: userRegion,
    rank: userRank,
    xp: userState.xp,
    trustScore: userState.trustScore,
    isUser: true,
  };

  const peers: LeaderboardEntry[] = SEED_LEADERBOARD.map((peer) => ({
    ...peer,
    rank: getRankInfo(peer.xp).currentRank,
  }));

  return [...peers, userEntry].sort((a, b) => {
    if (b.xp !== a.xp) return b.xp - a.xp;
    return b.trustScore - a.trustScore;
  });
}
