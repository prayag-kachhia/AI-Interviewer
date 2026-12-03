import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { getEnrichedImprovementPlan, updateRoadmapProgress } from '../services/insights.service';
import { NotFoundError } from '../errors';
import { UpdateRoadmapProgressInput } from '@interview/contracts';

const router = Router();

// GET /api/insights
// Returns the improvement plan for the authenticated candidate.
// Returns 404 if no plan exists.
router.get('/', authenticate, async (req, res) => {
  const userId = req.user!.id;

  const plan = await getEnrichedImprovementPlan(userId);
  if (!plan) {
    throw new NotFoundError('Improvement plan not found');
  }

  res.status(200).json({
    success: true,
    data: plan,
  });
});

// PATCH /api/insights/progress
// Marks roadmap action items done (or undone) for the authenticated candidate (V-6).
// Returns 404 if no plan exists or if action is not found.
router.patch('/progress', authenticate, async (req, res) => {
  const userId = req.user!.id;

  const parsed = UpdateRoadmapProgressInput.safeParse(req.body ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    res.status(400).json({
      success: false,
      message: `${issue.path.join('.') || 'input'}: ${issue.message}`,
    });
    return;
  }

  const { actionId, completed } = parsed.data;
  const plan = await updateRoadmapProgress(userId, actionId, completed);

  res.status(200).json({
    success: true,
    data: plan,
  });
});

export default router;
