import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import {
  createSession,
  getOwnedSession,
  listSessions,
  listTurns,
  addTurn,
  endSession,
  deleteSession,
  updateSessionKeep,
  SessionEndedError,
  validateEndReason,
} from '../services/session.service';
import { mintVoiceToken } from '../services/voice-provider.service';
import { briefingFor, type BriefingOptions } from '../services/briefing.service';
import { generateNextQuestion, type NextQuestionOptions } from '../services/interviewer.service';
import { CreateSessionInput, RoleList, ROLES, VoiceToken } from '@interview/contracts';

const router = Router();

// All session routes require a signed-in candidate.
router.get('/roles', authenticate, async (_req, res) => {
  res.status(200).json({ success: true, data: RoleList.parse(ROLES) });
});

// POST /api/sessions
router.post('/', authenticate, async (req, res) => {
  const userId = req.user!.id;
  const parsed = CreateSessionInput.safeParse(req.body ?? {});

  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    res.status(400).json({ success: false, message: `${issue.path.join('.') || 'input'}: ${issue.message}` });
    return;
  }

  const session = await createSession(userId, parsed.data);
  res.status(201).json({ success: true, data: session });
});

// GET /api/sessions (list sessions for authenticated user)
router.get('/', authenticate, async (req, res) => {
  const userId = req.user!.id;
  const sessions = await listSessions(userId);
  res.status(200).json({ success: true, data: sessions });
});

// GET /api/sessions/:id  (session + its turns, for loading/resuming the interview screen)
router.get('/:id', authenticate, async (req, res) => {
  const userId = req.user!.id;
  const id = req.params.id as string;

  const session = await getOwnedSession(id, userId);
  const turns = await listTurns(id, userId);

  res.status(200).json({ success: true, data: { ...session, turns } });
});

// GET /api/sessions/:id/turns
router.get('/:id/turns', authenticate, async (req, res) => {
  const userId = req.user!.id;
  const id = req.params.id as string;

  const turns = await listTurns(id, userId);
  res.status(200).json({ success: true, data: turns });
});

// POST /api/sessions/:id/turns
router.post('/:id/turns', authenticate, async (req, res) => {
  const userId = req.user!.id;
  const id = req.params.id as string;
  const { speaker, text, latencyMs } = req.body ?? {};

  if (speaker !== 'AI' && speaker !== 'CANDIDATE') {
    res.status(400).json({ success: false, message: 'speaker must be "AI" or "CANDIDATE"' });
    return;
  }
  if (typeof text !== 'string' || !text.trim()) {
    res.status(400).json({ success: false, message: 'text is required' });
    return;
  }
  if (latencyMs !== undefined && latencyMs !== null) {
    if (typeof latencyMs !== 'number' || !Number.isInteger(latencyMs) || latencyMs < 0 || latencyMs > 60000) {
      res.status(400).json({ success: false, message: 'latencyMs must be an integer between 0 and 60000' });
      return;
    }
  }

  const turn = await addTurn(id, userId, speaker, text.trim(), latencyMs ?? null);
  res.status(201).json({ success: true, data: turn });
});

// POST /api/sessions/:id/end
router.post('/:id/end', authenticate, async (req, res) => {
  const userId = req.user!.id;
  const id = req.params.id as string;
  const { endReason } = req.body ?? {};

  const validatedReason = validateEndReason(endReason);
  const session = await endSession(id, userId, validatedReason);
  res.status(200).json({ success: true, data: session });
});
// PATCH /api/sessions/:id/keep

router.patch('/:id/keep', authenticate, async (req, res) => {
  const userId = req.user!.id;
  const id = req.params.id as string;
  const { keep } = req.body ?? {};

  if (typeof keep !== 'boolean') {
    res.status(400).json({
      success: false,
      message: 'keep must be a boolean',
    });
    return;
  }

  const session = await updateSessionKeep(id, userId, keep);

  res.status(200).json({
    success: true,
    data: session,
  });
});
// POST /api/sessions/:id/voice-token
router.post('/:id/voice-token', authenticate, async (req, res) => {
  const userId = req.user!.id;
  const id = req.params.id as string;

  const session = await getOwnedSession(id, userId);
  if (session.status !== 'LIVE') {
    throw new SessionEndedError();
  }

  const briefingOptions: BriefingOptions = req.user?.githubUsername
    ? { verifiedGitHubLogin: req.user.githubUsername }
    : req.user?.isGitHubUser
      ? {
          verifiedGitHubLogin: null,
          isGitHubUser: true,
          supabaseUserId: req.user.supabaseUserId ?? null,
        }
      : { verifiedGitHubLogin: null };

  const briefing = await briefingFor(session, briefingOptions);

  const token = await mintVoiceToken({ briefing });
  res.status(200).json({ success: true, data: VoiceToken.parse({ token }) });
});

// POST /api/sessions/:id/next-question
router.post('/:id/next-question', authenticate, async (req, res) => {
  const userId = req.user!.id;
  const id = req.params.id as string;
  const { remainingSeconds } = req.body ?? {};

  const nextOptions: NextQuestionOptions = {};
  if (typeof remainingSeconds === 'number') {
    nextOptions.remainingSeconds = remainingSeconds;
  }
  if (req.user?.githubUsername) {
    nextOptions.verifiedGitHubLogin = req.user.githubUsername;
  } else if (req.user?.isGitHubUser) {
    nextOptions.verifiedGitHubLogin = null;
    nextOptions.isGitHubUser = true;
    nextOptions.supabaseUserId = req.user.supabaseUserId ?? null;
  }

  const turn =
    Object.keys(nextOptions).length > 0
      ? await generateNextQuestion(id, userId, nextOptions)
      : await generateNextQuestion(id, userId);
  res.status(200).json({ success: true, data: turn });
});

// DELETE /api/sessions/:id
router.delete('/:id', authenticate, async (req, res) => {
  const userId = req.user!.id;
  const id = req.params.id as string;

  await deleteSession(id, userId);
  res.status(200).json({ success: true, message: 'Session deleted successfully' });
});

export default router;
