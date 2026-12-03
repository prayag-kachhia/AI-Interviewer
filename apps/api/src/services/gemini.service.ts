import { getResumeAnalysisPrompt } from '../prompts/resume.prompt';
import { CandidateProfile } from '@interview/contracts';
import { extractResumeHeuristically, isResumeHeuristically } from './heuristic.service';
import {
  DEFAULT_GEMINI_TEXT_MODEL,
  generateTextWithFallback,
  isPlaceholderGeminiApiKey,
} from './gemini-client';

export const RESUME_ANALYSIS_TIMEOUT_MS = 22_000;

export interface AnalyzeResumeResult {
  profile: CandidateProfile;
  source: 'ai' | 'heuristic';
  looksLikeResume: boolean;
}

export const analyzeResumeWithAI = async (extractedText: string): Promise<AnalyzeResumeResult> => {
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  // If apiKey is missing or a placeholder like "AIzaSy...", use heuristic analysis directly
  if (!isPlaceholderGeminiApiKey(apiKey)) {
    try {
      const result = await generateTextWithFallback({
        service: 'gemini-resume',
        model: process.env.GEMINI_RESUME_MODEL?.trim() || DEFAULT_GEMINI_TEXT_MODEL,
        contents: getResumeAnalysisPrompt(extractedText),
        config: { responseMimeType: 'application/json' },
        timeoutMs: RESUME_ANALYSIS_TIMEOUT_MS,
        apiKey,
      });
      const responseText = result.text;
      
      // Validate Gemini's JSON with CandidateProfile contract
      const raw = JSON.parse(responseText);
      const profile = CandidateProfile.parse(raw);
      const looksLikeResume = typeof raw.looksLikeResume === 'boolean' ? raw.looksLikeResume : true;

      return {
        profile,
        source: 'ai',
        looksLikeResume,
      };
    } catch (error: any) {
      // Logged as an error so a broken key or retired model is visible in the logs, not hidden.
      console.error('[AI Service] Gemini resume analysis failed; using the heuristic parser instead:', error.message || error);
    }
  } else {
    console.info('[AI Service] Using intelligent heuristic resume analyzer (no external Gemini API key configured).');
  }

  // Resilient fallback to heuristic parser
  return {
    profile: extractResumeHeuristically(extractedText),
    source: 'heuristic',
    looksLikeResume: isResumeHeuristically(extractedText),
  };
};
