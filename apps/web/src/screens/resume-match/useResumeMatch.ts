import { useEffect, useState } from 'react';
import type {
  CreateResumeMatchInput,
  ResumeMatch,
} from '@interview/contracts';
import { JOB_DESCRIPTION_MAX } from '@interview/contracts';
import {
  createResumeMatch,
  deleteResumeMatch,
  getLatestResume,
  getResumeMatches,
} from '../../lib/api';
import type { ResumeData } from '../../types';

export const MAX_SAVED_MATCHES = 20;

export function useResumeMatch() {
  const [resume, setResume] = useState<ResumeData | null>(null);
  const [loadingResume, setLoadingResume] = useState(true);
  const [resumeError, setResumeError] = useState<string | null>(null);

  const [matches, setMatches] = useState<ResumeMatch[]>([]);
  const [loadingMatches, setLoadingMatches] = useState(false);
  const [matchesError, setMatchesError] = useState<string | null>(null);

  const [jobDescription, setJobDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [activeMatch, setActiveMatch] = useState<ResumeMatch | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Load latest resume on mount
  useEffect(() => {
    let cancelled = false;

    async function loadResume() {
      setLoadingResume(true);
      setResumeError(null);

      try {
        const res = await getLatestResume();
        if (cancelled) return;

        if (res.success && res.data) {
          setResume(res.data);
        } else {
          setResume(null);
        }
      } catch (err: any) {
        if (cancelled) return;
        // A 404 simply means no resume has been uploaded yet
        if (err.response?.status === 404) {
          setResume(null);
        } else {
          setResumeError(
            err.response?.data?.message ||
              err.message ||
              'Unable to load resume profile.'
          );
          setResume(null);
        }
      } finally {
        if (!cancelled) {
          setLoadingResume(false);
        }
      }
    }

    loadResume();

    return () => {
      cancelled = true;
    };
  }, []);

  // When a resume is available, load its previous matches
  useEffect(() => {
    if (!resume?.resumeId) {
      setMatches([]);
      setActiveMatch(null);
      return;
    }

    let cancelled = false;

    async function loadMatches(resumeId: string) {
      setLoadingMatches(true);
      setMatchesError(null);

      try {
        const res = await getResumeMatches(resumeId);
        if (cancelled) return;

        if (res.success && Array.isArray(res.data)) {
          const capped = res.data.slice(0, MAX_SAVED_MATCHES);
          setMatches(capped);
          if (capped.length > 0) {
            setActiveMatch(capped[0]);
          }
        } else {
          setMatches([]);
        }
      } catch (err: any) {
        if (cancelled) return;
        setMatchesError(
          err.response?.data?.message ||
            err.message ||
            'Unable to load previous match history.'
        );
        setMatches([]);
      } finally {
        if (!cancelled) {
          setLoadingMatches(false);
        }
      }
    }

    loadMatches(resume.resumeId);

    return () => {
      cancelled = true;
    };
  }, [resume?.resumeId]);

  // Handle checking fit against a job description
  const handleCheckFit = async () => {
    if (submitting) return;

    const trimmed = jobDescription.trim();
    if (!trimmed) {
      setSubmitError('Job description is required.');
      return;
    }

    if (trimmed.length > JOB_DESCRIPTION_MAX) {
      setSubmitError(
        `Job description must not exceed ${JOB_DESCRIPTION_MAX.toLocaleString(
          'en-US'
        )} characters.`
      );
      return;
    }

    if (!resume?.resumeId) {
      setSubmitError('Please upload a resume first.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    try {
      const payload: CreateResumeMatchInput = {
        jobDescription: trimmed,
      };

      const res = await createResumeMatch(resume.resumeId, payload);

      if (res.success && res.data) {
        const newMatch = res.data;
        // Prepend to matches (newest first) capped at maximum 20 retention
        setMatches((prev) =>
          [newMatch, ...prev.filter((m) => m.id !== newMatch.id)].slice(
            0,
            MAX_SAVED_MATCHES
          )
        );
        setActiveMatch(newMatch);
      } else {
        setSubmitError(res.message || 'Failed to match resume with job description.');
      }
    } catch (err: any) {
      const message =
        err.response?.data?.message ||
        err.message ||
        'Failed to match resume with job description.';
      setSubmitError(message);
      // Notice: jobDescription is preserved on error!
    } finally {
      setSubmitting(false);
    }
  };

  // Handle deleting a match
  const handleDeleteMatch = async (matchId: string) => {
    if (!resume?.resumeId || deletingId) return;

    setDeletingId(matchId);
    setDeleteError(null);

    try {
      await deleteResumeMatch(resume.resumeId, matchId);

      setMatches((prev) => {
        const remaining = prev.filter((m) => m.id !== matchId);

        // Keep selected result consistent when deleted
        if (activeMatch?.id === matchId) {
          setActiveMatch(remaining.length > 0 ? remaining[0] : null);
        }

        return remaining;
      });
    } catch (err: any) {
      const message =
        err.response?.data?.message ||
        err.message ||
        'Failed to delete match result.';
      setDeleteError(message);
    } finally {
      setDeletingId(null);
    }
  };

  return {
    resume,
    loadingResume,
    resumeError,
    matches,
    loadingMatches,
    matchesError,
    jobDescription,
    setJobDescription,
    submitting,
    submitError,
    setSubmitError,
    activeMatch,
    setActiveMatch,
    deletingId,
    deleteError,
    handleCheckFit,
    handleDeleteMatch,
  };
}
