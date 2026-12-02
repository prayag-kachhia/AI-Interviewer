export type {
  CandidateProfile,
  Role,
  SessionStatus,
  TurnSpeaker,
  InterviewMode,
  EndReason,
  ImprovementPlan,
  TopicPlan,
  PlanAction,
  TopicScore,
  LearningResource,
  InsightTopic,
  UpdateRoadmapProgressInput,
  CategoryScore,
  GitHubContributionsSummary,
  GitHubContributionSummaryItem,
} from '@interview/contracts';
import type { CandidateProfile, Role, Session, Turn, ImprovementPlan, CategoryScore, ResumeMatch } from '@interview/contracts';

export interface User {
  id: string;
  name: string;
  email: string;
}

export interface MeProfile {
  id: string;
  supabaseUserId: string | null;
  name: string;
  email: string;
  isAdmin: boolean;
  githubUsername: string | null;
}

export type MeResponse =
  | {
      success: true;
      data: MeProfile;
    }
  | {
      success: false;
      message: string;
    };

export interface AuthResponse {
  success: boolean;
  message?: string;
  data?: {
    token: string;
    user: User;
  };
}

export interface ResumeData {
  resumeId: string;
  fileName: string;
  createdAt: string;
  profile: CandidateProfile;
  source?: 'ai' | 'heuristic';
}

export interface ResumeResponse {
  success: boolean;
  message?: string;
  data?: ResumeData;
}

// ---------------------------------------------------------------------------
// Slice A — Live Session
// ---------------------------------------------------------------------------

export type InterviewVoiceState =
  | 'IDLE'
  | 'AI_SPEAKING'
  | 'LISTENING'
  | 'CANDIDATE_SPEAKING'
  | 'PROCESSING'
  | 'RECONNECTING'
  | 'ERROR';

export type TurnData = Turn;

export interface HistorySession extends Session {
  overallScore?: number | null;
  categoryScores?: CategoryScore[] | null;
}

export type SessionData = HistorySession;

export interface SessionsListResponse {
  success: boolean;
  message?: string;
  data?: HistorySession[];
}

export interface RolesResponse {
  success: boolean;
  message?: string;
  data?: Role[];
}

export interface SessionResponse {
  success: boolean;
  message?: string;
  data?: SessionData;
}

export interface TurnResponse {
  success: boolean;
  message?: string;
  data?: TurnData;
}

export interface InsightsResponse {
  success: boolean;
  message?: string;
  data?: ImprovementPlan;
}

// ---------------------------------------------------------------------------
// Resume Match (FR-34, RJ-16)
// ---------------------------------------------------------------------------

export {
  JOB_DESCRIPTION_MAX,
  RESUME_MATCH_CATEGORIES,
  RESUME_MATCH_CATEGORY_WEIGHTS,
  CreateResumeMatchInput,
  ResumeMatchSource,
  ResumeMatchCategoryScore,
  ResumeMatchResult,
  ResumeMatch,
} from '@interview/contracts';

export type {
  ResumeMatchCategory,
} from '@interview/contracts';

export interface ResumeMatchResponse {
  success: boolean;
  message?: string;
  data?: ResumeMatch;
}

export interface ResumeMatchesListResponse {
  success: boolean;
  message?: string;
  data?: ResumeMatch[];
}
