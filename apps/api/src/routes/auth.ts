import { Router } from 'express';
import {
  authenticate,
  clearAccountDeletionPending,
  createAuthMiddleware,
  markAccountDeletionPending,
} from '../middleware/auth';
import prisma from '../db';
import { getSupabaseClient } from '../supabase';
import { isVerifiedAdmin } from '../services/admin.service';
import {
  maybeEnqueueGithubAnalysis,
  triggerGithubAnalysisIfLinked,
} from '../services/github.service';

const router = Router();
const authenticateForAccountDeletion = createAuthMiddleware({
  skipUserProvisioning: true,
});

// All application auth/profile operations are protected by Supabase Auth.
// Sign-in, sign-up, and sign-out happen directly through Supabase in the
// browser and never send passwords to this API.

/**
 * Return the current application's user profile.
 * Authentication is handled by Supabase before this handler runs.
 */
router.get('/me', authenticate, async (req, res) => {
  const userId = req.user?.id;
  if (!userId) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      supabaseUserId: true,
      name: true,
      email: true,
    },
  });

  if (!user) {
    res.status(404).json({ success: false, message: 'User not found' });
    return;
  }

  const verifiedLogin = req.user?.githubUsername;
  if (verifiedLogin) {
    void maybeEnqueueGithubAnalysis(user.id, verifiedLogin).catch((err) => {
      console.warn(`[auth/me] Failed to enqueue github analysis for user ${user.id}:`, err);
    });
  } else if (req.user?.isGitHubUser && user.supabaseUserId) {
    void triggerGithubAnalysisIfLinked(user.id, user.supabaseUserId).catch((err) => {
      console.warn(`[auth/me] Failed to verify github identity for user ${user.id}:`, err);
    });
  }

  res.status(200).json({
    success: true,
    data: {
      id: user.id,
      supabaseUserId: user.supabaseUserId,
      name: user.name,
      email: user.email,
      isAdmin: isVerifiedAdmin(user.email, req.user?.isEmailConfirmed),
      githubUsername: verifiedLogin ?? null,
    },
  });
});

/**
 * Delete the application user, their resumes, and their Supabase Auth user.
 * The browser only calls this endpoint with its Supabase access token.
 */
router.delete('/account', authenticateForAccountDeletion, async (req, res) => {
  const userId = req.user?.id;
  const supabaseUserId = req.user?.supabaseUserId;

  if (!supabaseUserId) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  let localTxCommitted = false;
  markAccountDeletionPending(supabaseUserId);

  try {
    await prisma.$transaction(async (tx) => {
      // User relations are configured with onDelete: Cascade.
      // deleteMany also avoids a Prisma "record not found" error if
      // the local record has already been removed or on repeated retries.
      await tx.user.deleteMany({
        where: userId ? { id: userId } : { supabaseUserId },
      });
    });
    localTxCommitted = true;

    // Delete the Supabase Auth user only after the local DB transaction commits.
    // If this fails, the local data stays deleted and the user can safely retry
    // with their existing Supabase token without re-creating or linking a local user.
    const { error } = await getSupabaseClient().auth.admin.deleteUser(supabaseUserId);

    if (error) {
      throw error;
    }

    res.status(204).send();
  } catch (error) {
    if (!localTxCommitted) {
      clearAccountDeletionPending(supabaseUserId);
    }
    console.error('Account deletion failed:', error);

    res.status(500).json({
      success: false,
      message: 'Failed to delete account. Please try again.',
    });
  }
});

export default router;
