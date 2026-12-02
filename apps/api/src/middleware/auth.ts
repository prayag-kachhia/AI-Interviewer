
import { Request, Response, NextFunction } from 'express';
import prisma from '../db';
import { getSupabaseClient } from '../supabase';
import { extractVerifiedGitHubLogin } from '../services/github.service';

export interface AuthenticateOptions {
  unauthorizedStatus?: number;
  unauthorizedMessage?: string;
  skipUserProvisioning?: boolean;
}

const DELETION_GUARD_TTL_MS = 15 * 60 * 1000;
const MAX_DELETION_GUARD_ENTRIES = 10_000;
const pendingOrCompletedDeletions = new Map<string, number>();

function pruneExpiredDeletions(now: number): void {
  for (const [id, expiresAt] of pendingOrCompletedDeletions) {
    if (expiresAt <= now) {
      pendingOrCompletedDeletions.delete(id);
    }
  }
}

export function isAccountDeletionPending(supabaseUserId: string): boolean {
  const expiresAt = pendingOrCompletedDeletions.get(supabaseUserId);
  if (expiresAt === undefined) return false;
  if (expiresAt <= Date.now()) {
    pendingOrCompletedDeletions.delete(supabaseUserId);
    return false;
  }
  return true;
}

export function markAccountDeletionPending(supabaseUserId: string): void {
  const now = Date.now();
  pruneExpiredDeletions(now);
  if (
    !pendingOrCompletedDeletions.has(supabaseUserId) &&
    pendingOrCompletedDeletions.size >= MAX_DELETION_GUARD_ENTRIES
  ) {
    const oldestKey = pendingOrCompletedDeletions.keys().next().value;
    if (oldestKey !== undefined) {
      pendingOrCompletedDeletions.delete(oldestKey);
    }
  }
  // Re-insert so insertion order reflects recency for bounded eviction.
  pendingOrCompletedDeletions.delete(supabaseUserId);
  pendingOrCompletedDeletions.set(supabaseUserId, now + DELETION_GUARD_TTL_MS);
}

export function clearAccountDeletionPending(supabaseUserId: string): void {
  pendingOrCompletedDeletions.delete(supabaseUserId);
}

/**
 * Creates an authentication middleware instance.
 *
 * Configurable with custom unauthorized status (e.g. 404 for admin endpoints to prevent
 * enumeration per FR-27, while defaulting to 401 for standard protected routes).
 */
export const createAuthMiddleware = (options: AuthenticateOptions = {}) => {
  const status = options.unauthorizedStatus ?? 401;
  const defaultMessage = status === 404 ? 'Not found' : 'Authentication required';
  const invalidMessage = status === 404 ? 'Not found' : 'Invalid or expired token';
  const noEmailMessage = status === 404 ? 'Not found' : 'Authenticated user has no email address';
  const conflictMessage = status === 404 ? 'Not found' : 'This email is linked to another authentication account';
  const unconfirmedLinkMessage =
    status === 404 ? 'Not found' : 'Email confirmation is required to link an existing account';
  const accountDeletedMessage =
    status === 404 ? 'Not found' : 'Account deletion is in progress or pending completion';

  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(status).json({ success: false, message: options.unauthorizedMessage || defaultMessage });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(status).json({ success: false, message: options.unauthorizedMessage || defaultMessage });
      return;
    }

    try {
      const {
        data: { user },
        error,
      } = await getSupabaseClient().auth.getUser(token);

      if (error || !user) {
        res.status(status).json({
          success: false,
          message: options.unauthorizedMessage || invalidMessage,
        });
        return;
      }

      const rejectIfDeletionPending = (supabaseUserId: string): boolean => {
        if (!options.skipUserProvisioning && isAccountDeletionPending(supabaseUserId)) {
          res.status(status).json({
            success: false,
            message: options.unauthorizedMessage || accountDeletedMessage,
          });
          return true;
        }
        return false;
      };

      if (rejectIfDeletionPending(user.id)) {
        return;
      }

      const email = user.email?.trim().toLowerCase();
      if (!email) {
        res.status(status).json({
          success: false,
          message: options.unauthorizedMessage || noEmailMessage,
        });
        return;
      }

      // Strictly require email_confirmed_at; Supabase's confirmed_at can be
      // populated solely by phone_confirmed_at without email verification.
      const isEmailConfirmed = Boolean(user.email_confirmed_at);

      // Link the Supabase identity to the application's users table.
      let localUser = await prisma.user.findUnique({
        where: { supabaseUserId: user.id },
      });

      if (!localUser && !options.skipUserProvisioning) {
        if (rejectIfDeletionPending(user.id)) {
          return;
        }

        const existingEmailUser = await prisma.user.findUnique({
          where: { email },
        });

        if (rejectIfDeletionPending(user.id)) {
          return;
        }

        if (existingEmailUser) {
          if (
            existingEmailUser.supabaseUserId &&
            existingEmailUser.supabaseUserId !== user.id
          ) {
            res.status(status).json({
              success: false,
              message: options.unauthorizedMessage || conflictMessage,
            });
            return;
          }

          if (!isEmailConfirmed) {
            res.status(status).json({
              success: false,
              message: options.unauthorizedMessage || unconfirmedLinkMessage,
            });
            return;
          }

          localUser = await prisma.user.update({
            where: { id: existingEmailUser.id },
            data: { supabaseUserId: user.id },
          });
        } else {
          localUser = await prisma.user.create({
            data: {
              supabaseUserId: user.id,
              email,
              name:
                user.user_metadata?.full_name ||
                user.user_metadata?.name ||
                'Candidate',
            },
          });
        }
      }

      const appMetadata = (user as any).app_metadata;
      const signupProvider =
        typeof appMetadata?.provider === 'string' && appMetadata.provider.trim().length > 0
          ? appMetadata.provider.trim().toLowerCase()
          : null;

      // Fail-safe provider validation:
      // Require the original app_metadata.providers array to contain ONLY non-empty strings.
      // Do not silently filter invalid entries and classify the remaining array as GitHub-only.
      const isValidProvidersArray =
        Array.isArray(appMetadata?.providers) &&
        appMetadata.providers.every(
          (p: unknown): p is string => typeof p === 'string' && p.trim().length > 0
        );

      const rawProviders: string[] = isValidProvidersArray
        ? appMetadata.providers.map((p: string) => p.trim().toLowerCase())
        : [];

      // isGitHubUser is true ONLY when:
      // 1. the original app_metadata.providers array is valid and contains only non-empty strings;
      // 2. after normalization, it contains exactly one provider;
      // 3. that provider is 'github'.
      const isGitHubUser =
        isValidProvidersArray &&
        rawProviders.length === 1 &&
        rawProviders[0] === 'github';
      const verifiedLogin = extractVerifiedGitHubLogin(user);

      req.user = {
        id: localUser?.id ?? (options.skipUserProvisioning ? '' : user.id),
        supabaseUserId: localUser?.supabaseUserId ?? user.id,
        email: localUser?.email ?? email,
        name:
          localUser?.name ||
          user.user_metadata?.full_name ||
          user.user_metadata?.name ||
          'Candidate',
        isEmailConfirmed,
        githubUsername: verifiedLogin,
        provider: signupProvider,
        providers: rawProviders,
        isGitHubUser,
      };

      next();
    } catch (error) {
      console.error('Supabase authentication error:', error);
      res.status(status).json({
        success: false,
        message: options.unauthorizedMessage || invalidMessage,
      });
    }
  };
};

/**
 * Authenticate every protected API request with the Supabase access token
 * supplied by the browser as: Authorization: Bearer <access_token>.
 *
 * No application-generated/local tokens are accepted here. Supabase Auth is
 * the single authentication authority for the application.
 */
export const authenticate = createAuthMiddleware();
