import '@testing-library/jest-dom/vitest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { ResumeMatchScreen } from './ResumeMatch';
import * as api from '../../lib/api';
import type { ResumeMatch } from '@interview/contracts';

const mockNavigate = vi.fn();
vi.mock('react-router', async () => {
  const actual = await vi.importActual('react-router');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('../../lib/api', () => ({
  getLatestResume: vi.fn(),
  getResumeMatches: vi.fn(),
  createResumeMatch: vi.fn(),
  deleteResumeMatch: vi.fn(),
}));

const mockResume = {
  resumeId: 'res-123',
  fileName: 'Jane_Doe_Resume.pdf',
  createdAt: '2026-11-20T10:00:00.000Z',
  profile: {
    name: 'Jane Doe',
    email: 'jane@example.com',
    phone: '',
    summary: 'Senior Software Engineer',
    education: ['B.S. in Computer Science'],
    skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL'],
    projects: ['AI Interviewer platform'],
    experience: ['5 years at TechCorp'],
    certifications: [],
    achievements: [],
    languages: ['English'],
  },
};

const mockMatchAi: ResumeMatch = {
  id: 'match-1',
  resumeId: 'res-123',
  jobDescription: 'Senior TypeScript & React Full-Stack Developer with PostgreSQL experience.',
  score: 88,
  source: 'ai',
  categories: [
    { category: 'Skills match', score: 92, comment: 'Strong match on core frontend & backend stacks.' },
    { category: 'Experience relevance', score: 85, comment: 'Relevant senior engineering background.' },
    { category: 'Keyword coverage', score: 90, comment: 'High density of key technical terms.' },
    { category: 'Education and credentials', score: 80, comment: 'B.S. in Computer Science meets requirements.' },
  ],
  matchedKeywords: ['TypeScript', 'React', 'Node.js', 'PostgreSQL'],
  missingKeywords: ['Docker', 'Kubernetes'],
  strengths: ['Deep expertise in TypeScript ecosystem', 'Strong full-stack foundations'],
  gaps: ['No explicit container orchestration mentioned'],
  suggestions: ['Highlight any Docker or CI/CD experience in summary'],
  createdAt: '2026-11-28T10:00:00.000Z',
};

const mockMatchKeywords: ResumeMatch = {
  id: 'match-2',
  resumeId: 'res-123',
  jobDescription: 'Python & Django Engineer',
  score: 62,
  source: 'keywords',
  categories: [
    { category: 'Skills match', score: 55, comment: 'Keyword-based heuristic estimation.' },
    { category: 'Experience relevance', score: 60, comment: 'Keyword-based heuristic estimation.' },
    { category: 'Keyword coverage', score: 70, comment: 'Keyword-based heuristic estimation.' },
    { category: 'Education and credentials', score: 75, comment: 'Keyword-based heuristic estimation.' },
  ],
  matchedKeywords: ['PostgreSQL'],
  missingKeywords: ['Python', 'Django'],
  strengths: ['Database experience aligns'],
  gaps: ['Missing primary backend language'],
  suggestions: ['Tailor resume with Python experience if applicable'],
  createdAt: '2026-11-27T15:30:00.000Z',
};

describe('ResumeMatchScreen (RJ-16, FR-34, Issue #294)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockNavigate.mockReset();
  });

  // Acceptance Criterion 1: Empty state when no resume exists
  it('renders empty state with link to Dashboard when candidate has no resume', async () => {
    vi.mocked(api.getLatestResume).mockResolvedValueOnce({
      success: false,
    });

    render(
      <MemoryRouter>
        <ResumeMatchScreen />
      </MemoryRouter>
    );

    expect(await screen.findByText('No resume found')).toBeInTheDocument();
    expect(
      screen.getByText(
        'You need to upload a resume before you can check how it fits a job description.'
      )
    ).toBeInTheDocument();

    const uploadBtn = screen.getByRole('button', {
      name: /Go to Dashboard to upload resume/i,
    });
    expect(uploadBtn).toBeInTheDocument();

    fireEvent.click(uploadBtn);
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard');
  });

  // Acceptance Criterion 2: Successful submission displaying returned result
  it('submits job description and renders full evaluation result with score, categories, badges, and qualitative sections', async () => {
    vi.mocked(api.getLatestResume).mockResolvedValueOnce({
      success: true,
      data: mockResume,
    });
    vi.mocked(api.getResumeMatches).mockResolvedValueOnce({
      success: true,
      data: [],
    });
    vi.mocked(api.createResumeMatch).mockResolvedValueOnce({
      success: true,
      data: mockMatchAi,
    });

    render(
      <MemoryRouter>
        <ResumeMatchScreen />
      </MemoryRouter>
    );

    // Resume header badge
    expect(await screen.findByText('Jane_Doe_Resume.pdf')).toBeInTheDocument();

    // Verify empty history indicator initially
    expect(await screen.findByTestId('empty-history')).toBeInTheDocument();

    // Fill job description
    const textarea = screen.getByRole('textbox', { name: /Job description/i });
    fireEvent.change(textarea, {
      target: {
        value: 'Senior TypeScript & React Full-Stack Developer with PostgreSQL experience.',
      },
    });

    // Check fit button
    const checkBtn = screen.getByRole('button', { name: /^Check fit$/i });
    expect(checkBtn).not.toBeDisabled();
    fireEvent.click(checkBtn);

    // Expect API call
    await waitFor(() => {
      expect(api.createResumeMatch).toHaveBeenCalledWith('res-123', {
        jobDescription:
          'Senior TypeScript & React Full-Stack Developer with PostgreSQL experience.',
      });
    });

    // Verify overall score and progress
    const overallScore = await screen.findByTestId('overall-score');
    expect(overallScore).toHaveTextContent('88%');
    expect(screen.getByLabelText('Overall match score')).toBeInTheDocument();

    // Verify AI source badge and disclaimer
    const sourceBadge = screen.getByTestId('source-badge');
    expect(sourceBadge).toHaveTextContent('AI estimate');
    expect(
      screen.getByText('Score is an estimate, not a verdict.')
    ).toBeInTheDocument();

    // Verify all four category scores
    expect(screen.getByTestId('category-skills-match')).toHaveTextContent('92%');
    expect(screen.getByTestId('category-experience-relevance')).toHaveTextContent('85%');
    expect(screen.getByTestId('category-keyword-coverage')).toHaveTextContent('90%');
    expect(screen.getByTestId('category-education-and-credentials')).toHaveTextContent('80%');

    // Verify category comments
    expect(
      screen.getByText('Strong match on core frontend & backend stacks.')
    ).toBeInTheDocument();

    // Verify matched and missing keywords
    const matchedSection = screen.getByTestId('matched-keywords');
    expect(within(matchedSection).getByText('TypeScript')).toBeInTheDocument();
    expect(within(matchedSection).getByText('React')).toBeInTheDocument();

    const missingSection = screen.getByTestId('missing-keywords');
    expect(within(missingSection).getByText('Docker')).toBeInTheDocument();
    expect(within(missingSection).getByText('Kubernetes')).toBeInTheDocument();

    // Verify qualitative sections
    expect(screen.getByTestId('strengths-section')).toHaveTextContent(
      'Deep expertise in TypeScript ecosystem'
    );
    expect(screen.getByTestId('gaps-section')).toHaveTextContent(
      'No explicit container orchestration mentioned'
    );
    expect(screen.getByTestId('suggestions-section')).toHaveTextContent(
      'Highlight any Docker or CI/CD experience in summary'
    );
  });

  // Acceptance Criterion 3: Keyword fallback source indication
  it('displays "Keyword match, no AI" source badge when Gemini falls back to heuristic matching', async () => {
    vi.mocked(api.getLatestResume).mockResolvedValueOnce({
      success: true,
      data: mockResume,
    });
    vi.mocked(api.getResumeMatches).mockResolvedValueOnce({
      success: true,
      data: [mockMatchKeywords],
    });

    render(
      <MemoryRouter>
        <ResumeMatchScreen />
      </MemoryRouter>
    );

    const sourceBadge = await screen.findByTestId('source-badge');
    expect(sourceBadge).toHaveTextContent('Keyword match, no AI');
    expect(screen.getByTestId('overall-score')).toHaveTextContent('62%');
  });

  // Acceptance Criterion 4: Deleting an earlier result with confirmation dialog
  it('opens confirmation dialog on delete click, calls DELETE API on confirm, and selects the next remaining match', async () => {
    vi.mocked(api.getLatestResume).mockResolvedValueOnce({
      success: true,
      data: mockResume,
    });
    vi.mocked(api.getResumeMatches).mockResolvedValueOnce({
      success: true,
      data: [mockMatchAi, mockMatchKeywords],
    });
    vi.mocked(api.deleteResumeMatch).mockResolvedValueOnce({ success: true });

    render(
      <MemoryRouter>
        <ResumeMatchScreen />
      </MemoryRouter>
    );

    // Initial state: mockMatchAi is active
    expect(await screen.findByTestId('overall-score')).toHaveTextContent('88%');

    // Click delete on mockMatchAi (first item)
    const deleteButtons = screen.getAllByRole('button', { name: /Delete match/i });
    expect(deleteButtons.length).toBe(2);

    fireEvent.click(deleteButtons[0]);

    // Confirmation dialog opens and API has not been called yet
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Delete Resume Match?')).toBeInTheDocument();
    expect(api.deleteResumeMatch).not.toHaveBeenCalled();

    // Confirm deletion
    const confirmBtn = within(dialog).getByRole('button', { name: 'Delete match' });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(api.deleteResumeMatch).toHaveBeenCalledTimes(1);
      expect(api.deleteResumeMatch).toHaveBeenCalledWith('res-123', 'match-1');
    });

    // Dialog closes and selected result remains consistent: switches to mockMatchKeywords
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(screen.getByTestId('overall-score')).toHaveTextContent('62%');
      expect(screen.getByTestId('source-badge')).toHaveTextContent('Keyword match, no AI');
    });
  });

  // Review feedback: Cancel closes confirmation dialog without deleting match
  it('closes confirmation dialog on Cancel without calling DELETE API or removing match', async () => {
    vi.mocked(api.getLatestResume).mockResolvedValueOnce({
      success: true,
      data: mockResume,
    });
    vi.mocked(api.getResumeMatches).mockResolvedValueOnce({
      success: true,
      data: [mockMatchAi, mockMatchKeywords],
    });

    render(
      <MemoryRouter>
        <ResumeMatchScreen />
      </MemoryRouter>
    );

    expect(await screen.findByTestId('overall-score')).toHaveTextContent('88%');

    const deleteButtons = screen.getAllByRole('button', { name: /Delete match/i });
    fireEvent.click(deleteButtons[0]);

    const dialog = await screen.findByRole('alertdialog');
    const cancelBtn = within(dialog).getByRole('button', { name: 'Cancel' });
    fireEvent.click(cancelBtn);

    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
    expect(api.deleteResumeMatch).not.toHaveBeenCalled();
    expect(screen.getByText('2 matches')).toBeInTheDocument();
    expect(screen.getByTestId('overall-score')).toHaveTextContent('88%');
  });

  // Review feedback: Duplicate deletion prevention while delete request is pending
  it('prevents duplicate delete requests while deletion is in progress', async () => {
    let resolveDelete!: (value: { success: boolean }) => void;
    const pendingDelete = new Promise<{ success: boolean }>((resolve) => {
      resolveDelete = resolve;
    });

    vi.mocked(api.getLatestResume).mockResolvedValueOnce({
      success: true,
      data: mockResume,
    });
    vi.mocked(api.getResumeMatches).mockResolvedValueOnce({
      success: true,
      data: [mockMatchAi, mockMatchKeywords],
    });
    vi.mocked(api.deleteResumeMatch).mockReturnValueOnce(pendingDelete);

    render(
      <MemoryRouter>
        <ResumeMatchScreen />
      </MemoryRouter>
    );

    expect(await screen.findByTestId('overall-score')).toHaveTextContent('88%');

    const deleteButtons = screen.getAllByRole('button', { name: /Delete match/i });
    fireEvent.click(deleteButtons[0]);

    const dialog = await screen.findByRole('alertdialog');
    const confirmBtn = within(dialog).getByRole('button', { name: 'Delete match' });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(confirmBtn).toBeDisabled();
      expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled();
    });

    // Clicking confirm again while pending must not send another request
    fireEvent.click(confirmBtn);
    expect(api.deleteResumeMatch).toHaveBeenCalledTimes(1);

    resolveDelete({ success: true });

    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(screen.getByTestId('overall-score')).toHaveTextContent('62%');
    });
  });

  // Acceptance Criterion 5: API error message & preserved textarea
  it('displays API error via Alert component and preserves the entered job description on failure', async () => {
    vi.mocked(api.getLatestResume).mockResolvedValueOnce({
      success: true,
      data: mockResume,
    });
    vi.mocked(api.getResumeMatches).mockResolvedValueOnce({
      success: true,
      data: [],
    });
    vi.mocked(api.createResumeMatch).mockRejectedValueOnce({
      response: {
        data: {
          message: 'The AI service timed out while analyzing your match.',
        },
      },
    });

    render(
      <MemoryRouter>
        <ResumeMatchScreen />
      </MemoryRouter>
    );

    const textarea = (await screen.findByRole('textbox', {
      name: /Job description/i,
    })) as HTMLTextAreaElement;

    const testDescription = 'Staff Infrastructure Engineer specializing in Kubernetes, Terraform, and Go.';
    fireEvent.change(textarea, { target: { value: testDescription } });

    const checkBtn = screen.getByRole('button', { name: /^Check fit$/i });
    fireEvent.click(checkBtn);

    // Alert with error message is displayed
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The AI service timed out while analyzing your match.');

    // Crucial check: input is NOT erased/cleared
    expect(textarea.value).toBe(testDescription);
  });

  // Focused Test: Job description validation and live character counter
  it('disables submission for empty/whitespace input and shows live character counter up to 4000', async () => {
    vi.mocked(api.getLatestResume).mockResolvedValueOnce({
      success: true,
      data: mockResume,
    });
    vi.mocked(api.getResumeMatches).mockResolvedValueOnce({
      success: true,
      data: [],
    });

    render(
      <MemoryRouter>
        <ResumeMatchScreen />
      </MemoryRouter>
    );

    const textarea = await screen.findByRole('textbox', {
      name: /Job description/i,
    });
    const checkBtn = screen.getByRole('button', { name: /^Check fit$/i });

    // Initially empty: disabled
    expect(checkBtn).toBeDisabled();
    expect(screen.getByText('0/4,000 characters')).toBeInTheDocument();

    // Whitespace only: still disabled
    fireEvent.change(textarea, { target: { value: '    \n   ' } });
    expect(checkBtn).toBeDisabled();

    // Valid text updates character counter
    fireEvent.change(textarea, { target: { value: 'Frontend Developer' } });
    expect(checkBtn).not.toBeDisabled();
    expect(screen.getByText('18/4,000 characters')).toBeInTheDocument();
  });

  // Focused Test: Viewing earlier result from history
  it('allows clicking "View" on an earlier match to display its full evaluation details', async () => {
    vi.mocked(api.getLatestResume).mockResolvedValueOnce({
      success: true,
      data: mockResume,
    });
    vi.mocked(api.getResumeMatches).mockResolvedValueOnce({
      success: true,
      data: [mockMatchAi, mockMatchKeywords],
    });

    render(
      <MemoryRouter>
        <ResumeMatchScreen />
      </MemoryRouter>
    );

    // Initially activeMatch is mockMatchAi (88%)
    expect(await screen.findByTestId('overall-score')).toHaveTextContent('88%');

    // Click "View" for the second match (score 62%)
    const viewBtn = screen.getByRole('button', {
      name: /View match result with score 62%/i,
    });
    fireEvent.click(viewBtn);

    // Active result now reflects mockMatchKeywords (62%)
    expect(screen.getByTestId('overall-score')).toHaveTextContent('62%');
    expect(screen.getByTestId('source-badge')).toHaveTextContent('Keyword match, no AI');
  });

  // Focused Test: Loading and duplicate submission prevention
  it('prevents duplicate submissions while a request is already pending', async () => {
    let resolveCreate: any;
    const pendingPromise = new Promise((resolve) => {
      resolveCreate = resolve;
    });

    vi.mocked(api.getLatestResume).mockResolvedValueOnce({
      success: true,
      data: mockResume,
    });
    vi.mocked(api.getResumeMatches).mockResolvedValueOnce({
      success: true,
      data: [],
    });
    vi.mocked(api.createResumeMatch).mockReturnValueOnce(pendingPromise as any);

    render(
      <MemoryRouter>
        <ResumeMatchScreen />
      </MemoryRouter>
    );

    const textarea = await screen.findByRole('textbox', {
      name: /Job description/i,
    });
    fireEvent.change(textarea, { target: { value: 'Backend Go Engineer' } });

    const checkBtn = screen.getByRole('button', { name: /^Check fit$/i });
    fireEvent.click(checkBtn);

    // During pending state, button is loading and disabled
    expect(checkBtn).toBeDisabled();

    // Additional click attempts must not trigger additional API calls
    fireEvent.click(checkBtn);
    fireEvent.click(checkBtn);
    expect(api.createResumeMatch).toHaveBeenCalledTimes(1);

    // Resolve request
    resolveCreate({
      success: true,
      data: mockMatchAi,
    });

    await waitFor(() => {
      expect(screen.getByTestId('overall-score')).toHaveTextContent('88%');
    });
  });

  // Focused Test: Frontend history caps at maximum 20 saved matches (Check 3)
  it('enforces maximum 20 saved matches in history when a new match is created', async () => {
    // Generate 20 existing matches
    const existingTwentyMatches: ResumeMatch[] = Array.from({ length: 20 }, (_, idx) => ({
      ...mockMatchAi,
      id: `match-existing-${idx + 1}`,
      jobDescription: `Job description #${idx + 1}`,
      score: 70 + (idx % 20),
      createdAt: new Date(Date.now() - (idx + 1) * 60000).toISOString(),
    }));

    vi.mocked(api.getLatestResume).mockResolvedValueOnce({
      success: true,
      data: mockResume,
    });
    vi.mocked(api.getResumeMatches).mockResolvedValueOnce({
      success: true,
      data: existingTwentyMatches,
    });

    const newTwentyFirstMatch: ResumeMatch = {
      ...mockMatchAi,
      id: 'match-twenty-first',
      jobDescription: 'New 21st evaluation',
      score: 95,
      createdAt: new Date().toISOString(),
    };

    vi.mocked(api.createResumeMatch).mockResolvedValueOnce({
      success: true,
      data: newTwentyFirstMatch,
    });

    render(
      <MemoryRouter>
        <ResumeMatchScreen />
      </MemoryRouter>
    );

    // Initial count is 20
    expect(await screen.findByText('20 matches')).toBeInTheDocument();

    const textarea = screen.getByRole('textbox', { name: /Job description/i });
    fireEvent.change(textarea, { target: { value: 'New 21st evaluation' } });

    const checkBtn = screen.getByRole('button', { name: /^Check fit$/i });
    fireEvent.click(checkBtn);

    // After adding 21st match, history count remains capped at 20
    await waitFor(() => {
      expect(screen.getByText('20 matches')).toBeInTheDocument();
      const historyList = screen.getByRole('list', { name: /Previous match results/i });
      expect(within(historyList).getByText('New 21st evaluation')).toBeInTheDocument();
      // Oldest match (id match-existing-20) is evicted
      expect(screen.queryByText('Job description #20')).not.toBeInTheDocument();
    });
  });
});
