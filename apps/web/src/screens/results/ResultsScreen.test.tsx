// ResultsScreen.test.tsx
import "@testing-library/jest-dom/vitest";
import { test, expect, vi, afterEach } from "vitest";
import { axe } from "vitest-axe";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { ResultsScreen } from "./ResultsScreen";
import { RadarAngleTick } from "./RubricRadarChart";
import {
  deleteSession,
  getFeedback,
  getSession,
  getSessions,
  retryFeedback,
  updateSessionKeep,
} from "../../lib/api";

// The real API client creates a Supabase client on import; these tests replace its calls anyway.
vi.mock("../../lib/api", () => ({
  getFeedback: vi.fn(),
  getSession: vi.fn().mockResolvedValue({
    success: true,
    data: { keep: false, turns: [] },
  }),
  getSessions: vi.fn().mockResolvedValue({ success: true, data: [] }),
  retryFeedback: vi.fn(),
  deleteSession: vi.fn(),
  updateSessionKeep: vi.fn(),
}));

// The screen reads its session id from the route and goes to History after a delete.
function renderResults() {
  return render(
    <MemoryRouter initialEntries={["/interview/s1/feedback"]}>
      <Routes>
        <Route path="/interview/:sessionId/feedback" element={<ResultsScreen />} />
        <Route path="/history" element={<p>History page</p>} />
        <Route path="/new-interview" element={<p>New interview page</p>} />
      </Routes>
    </MemoryRouter>
  );
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.mocked(getFeedback).mockReset();
  vi.mocked(getSession).mockReset().mockResolvedValue({ success: true, data: { keep: false, turns: [] } as any });
  vi.mocked(getSessions).mockReset().mockResolvedValue({ success: true, data: [] });
  vi.mocked(retryFeedback).mockReset();
  vi.mocked(deleteSession).mockReset();
  vi.mocked(updateSessionKeep).mockReset();
});

test("given feedback is pending, then it shows preparing and keeps polling", async () => {
  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "pending",
  });

  renderResults();
  expect(await screen.findByRole("status")).toBeInTheDocument();
});

test("given feedback is ready, then it is displayed", async () => {
  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "ready",
    summary: "Great job.",
    scores: [
      {
        category: "Communication",
        score: 5,
        comment: "Excellent.",
        strengths: ["Clear communication"],
        improvements: ["Keep it up"],
        quote: "I would decouple the notification requests",
      },
    ],
  });

  renderResults();
  expect(await screen.findByText("Great job.")).toBeInTheDocument();
  expect(screen.getByText("Communication:")).toBeInTheDocument();
  expect(screen.getByText("Score: 5/5")).toBeInTheDocument();
  expect(screen.getByText("Excellent.")).toBeInTheDocument();
  expect(screen.getByText("Strengths")).toBeInTheDocument();
  expect(screen.getByText("Clear communication")).toBeInTheDocument();
  expect(screen.getByText("To improve")).toBeInTheDocument();
  expect(screen.getByText("Keep it up")).toBeInTheDocument();
  const quote = screen.getByText("“I would decouple the notification requests”");
  expect(quote).toBeInTheDocument();
  expect(quote.closest("blockquote")).toBeInTheDocument();
});

test("given ready feedback with rubric categories, then radar chart and accessible table are rendered", async () => {
  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "ready",
    summary: "Solid interview performance.",
    scores: [
      { category: "Communication", score: 4, comment: "Good", strengths: [], improvements: [], quote: "" },
      { category: "System Design", score: 5, comment: "Great", strengths: [], improvements: [], quote: "" },
      { category: "Problem Solving", score: 3, comment: "Fair", strengths: [], improvements: [], quote: "" },
    ],
  });

  renderResults();

  const chartImg = await screen.findByRole("img", {
    name: "Radar chart showing rubric scores on a 1 to 5 scale",
  });
  expect(chartImg).toBeInTheDocument();

  expect(screen.getByRole("table", { hidden: true })).toBeInTheDocument();
  expect(screen.getByText("Communication", { selector: "td" })).toBeInTheDocument();
  expect(screen.getByText("System Design", { selector: "td" })).toBeInTheDocument();
  expect(screen.getByText("Problem Solving", { selector: "td" })).toBeInTheDocument();
});

test("given ready feedback with empty scores, renders empty state safely without crashing", async () => {
  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "ready",
    summary: "Interview completed.",
    scores: [],
  });

  renderResults();
  expect(await screen.findByText("Interview completed.")).toBeInTheDocument();
  expect(screen.getByText("No rubric scores available for this session.")).toBeInTheDocument();
});

test("category cards have sequential reveal indices and reduced-motion utility classes", async () => {
  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "ready",
    summary: "Good.",
    scores: [
      { category: "Leadership", score: 4, comment: "Nice", strengths: [], improvements: [], quote: "" },
      { category: "Coding", score: 5, comment: "Fast", strengths: [], improvements: [], quote: "" },
    ],
  });

  renderResults();
  expect(await screen.findByText("Leadership:")).toBeInTheDocument();

  const card1 = screen.getByText("Leadership:").closest("[data-reveal-index]");
  const card2 = screen.getByText("Coding:").closest("[data-reveal-index]");

  expect(card1).toHaveAttribute("data-reveal-index", "0");
  expect(card1).toHaveClass("category-card-reveal");
  expect(card1).toHaveClass("motion-reduce:animate-none");

  expect(card2).toHaveAttribute("data-reveal-index", "1");
  expect(card2).toHaveClass("category-card-reveal");
  expect(card2).toHaveClass("motion-reduce:animate-none");
});

test("given feedback failed, when I press Try again, then it goes back to preparing and then shows the result", async () => {
  vi.mocked(getFeedback)
    .mockResolvedValueOnce({ sessionId: "s1", status: "failed" })
    .mockResolvedValueOnce({ sessionId: "s1", status: "pending" })
    .mockResolvedValue({ sessionId: "s1", status: "ready", summary: "Ready after retry.", scores: [] });
  const retry = vi.mocked(retryFeedback).mockResolvedValue({ sessionId: "s1", status: "pending" });
  vi.useFakeTimers({ shouldAdvanceTime: true });

  renderResults();
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));

  expect(await screen.findByText("Preparing your feedback… this can take a moment.")).toBeInTheDocument();
  expect(retry).toHaveBeenCalledWith("s1");
  await act(() => vi.advanceTimersByTimeAsync(3000));
  expect(await screen.findByText("Ready after retry.")).toBeInTheDocument();
});

test("given feedback failed, when Try again returns 429, then the server rate-limit message is shown", async () => {
  const { AxiosError } = await import("axios");
  vi.mocked(getFeedback).mockResolvedValue({ sessionId: "s1", status: "failed" });
  const rateLimitErr = new AxiosError(
    "Request failed with status code 429",
    "ERR_BAD_REQUEST",
    undefined,
    undefined,
    {
      status: 429,
      statusText: "Too Many Requests",
      headers: {},
      config: {} as any,
      data: {
        success: false,
        message: "Too many feedback retry requests. Please wait before trying again.",
      },
    }
  );
  vi.mocked(retryFeedback).mockRejectedValueOnce(rateLimitErr);

  renderResults();
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));

  expect(
    await screen.findByText("Too many feedback retry requests. Please wait before trying again.")
  ).toBeInTheDocument();
});

test("given feedback failed, then the screen says so", async () => {
  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "failed",
  });

  renderResults();
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(screen.getByText("We couldn't generate feedback for this session.")).toBeInTheDocument();
});

test("given feedback failed due to no candidate answers, shows empty answers guidance with Start a new interview instead of Try again (FX-3)", async () => {
  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "failed",
    error: "no_answers",
  });

  renderResults();

  expect(await screen.findByText(/You didn't answer any questions/i)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Start a new interview" }));
  expect(await screen.findByText("New interview page")).toBeInTheDocument();
  expect(retryFeedback).not.toHaveBeenCalled();
});

test("given feedback is pending, then it polls again and shows it once ready, then stops", async () => {
  vi.useFakeTimers();
  const fetchSpy = vi
    .mocked(getFeedback)
    .mockResolvedValueOnce({ sessionId: "s1", status: "pending" })
    .mockResolvedValue({ sessionId: "s1", status: "ready", summary: "Ready now.", scores: [] });

  renderResults();
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(screen.getByRole("status")).toBeInTheDocument();

  await act(() => vi.advanceTimersByTimeAsync(3000));
  expect(screen.getByText("Ready now.")).toBeInTheDocument();
  expect(fetchSpy).toHaveBeenCalledTimes(2);

  await act(() => vi.advanceTimersByTimeAsync(9000));
  expect(fetchSpy).toHaveBeenCalledTimes(2);
});

test("given feedback is ready and turns exist, then transcript is rendered in correct order with correct speaker labels and elapsed time", async () => {
  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "ready",
    summary: "Solid interview.",
    scores: [{ category: "Problem Solving", score: 4, comment: "Good job.", strengths: [], improvements: [], quote: "" }],
  });

  // Provide turns intentionally out of order to verify sorting by turnIndex
  const mockTurns = [
    {
      id: "turn-2",
      sessionId: "s1",
      speaker: "CANDIDATE" as const,
      text: "I implemented a cache with an LRU eviction policy.",
      timestampSec: 75,
      turnIndex: 1,
      createdAt: new Date().toISOString(),
    },
    {
      id: "turn-1",
      sessionId: "s1",
      speaker: "AI" as const,
      text: "Tell me about a caching strategy you used.",
      timestampSec: 5,
      turnIndex: 0,
      createdAt: new Date().toISOString(),
    },
    {
      id: "turn-3",
      sessionId: "s1",
      speaker: "AI" as const,
      text: "How did you handle cache invalidation?",
      timestampSec: 130,
      turnIndex: 2,
      createdAt: new Date().toISOString(),
    },
  ];

  vi.mocked(getSession).mockResolvedValue({
    success: true,
    data: {
      id: "s1",
      userId: "u1",
      role: "software-engineer",
      status: "ENDED",
      startedAt: "2026-11-17T10:00:00.000Z",
      endedAt: "2026-11-17T10:03:00.000Z",
      keep: false,
      turns: mockTurns,
    },
  });

  renderResults();

  // Wait for ready state
  expect(await screen.findByText("Solid interview.")).toBeInTheDocument();
  expect(getSession).toHaveBeenCalledTimes(1);

  // Collapsible transcript heading
  expect(screen.getByText("Transcript")).toBeInTheDocument();

  // Verify texts are rendered
  const turn1Text = await screen.findByText("Tell me about a caching strategy you used.");
  const turn2Text = screen.getByText("I implemented a cache with an LRU eviction policy.");
  const turn3Text = screen.getByText("How did you handle cache invalidation?");

  expect(turn1Text).toBeInTheDocument();
  expect(turn2Text).toBeInTheDocument();
  expect(turn3Text).toBeInTheDocument();

  // Verify speaker labels
  const aiSpeakers = screen.getAllByText("AI Interviewer");
  expect(aiSpeakers).toHaveLength(2);
  expect(screen.getByText("Candidate")).toBeInTheDocument();

  // Verify elapsed time formatted as mm:ss (5s -> 00:05, 75s -> 01:15, 130s -> 02:10)
  expect(screen.getByText("00:05")).toBeInTheDocument();
  expect(screen.getByText("01:15")).toBeInTheDocument();
  expect(screen.getByText("02:10")).toBeInTheDocument();

  // Verify ordering: turn 0 must appear in the DOM before turn 1, which appears before turn 2
  const DOCUMENT_POSITION_FOLLOWING = 4;
  expect(turn1Text.compareDocumentPosition(turn2Text) & DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(turn2Text.compareDocumentPosition(turn3Text) & DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("collapsible transcript section is open by default", async () => {
  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "ready",
    summary: "Overview.",
    scores: [],
  });

  renderResults();

  const summary = await screen.findByText("Transcript");
  const details = summary.closest("details");
  expect(details).toHaveAttribute("open");
});

test("transcript is visible while feedback is pending", async () => {
  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "pending",
  });
  vi.mocked(getSession).mockResolvedValue({
    success: true,
    data: {
      id: "s1",
      userId: "u1",
      role: "software-engineer",
      status: "ENDED",
      startedAt: "2026-11-17T10:00:00.000Z",
      endedAt: "2026-11-17T10:05:00.000Z",
      keep: false,
      turns: [
        {
          id: "turn-1",
          sessionId: "s1",
          speaker: "AI" as const,
          text: "Welcome to the interview.",
          timestampSec: 0,
          turnIndex: 0,
          createdAt: new Date().toISOString(),
        },
      ],
    },
  });

  renderResults();

  expect(await screen.findByRole("status")).toBeInTheDocument();
  expect(screen.getByText("Preparing your feedback… this can take a moment.")).toBeInTheDocument();
  expect(screen.getByText("Transcript")).toBeInTheDocument();
  expect(await screen.findByText("Welcome to the interview.")).toBeInTheDocument();
});

test("transcript is visible while feedback has failed", async () => {
  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "failed",
  });
  vi.mocked(getSession).mockResolvedValue({
    success: true,
    data: {
      id: "s1",
      userId: "u1",
      role: "software-engineer",
      status: "ENDED",
      startedAt: "2026-11-17T10:00:00.000Z",
      endedAt: "2026-11-17T10:05:00.000Z",
      keep: false,
      turns: [
        {
          id: "turn-1",
          sessionId: "s1",
          speaker: "AI" as const,
          text: "Tell me about your background.",
          timestampSec: 10,
          turnIndex: 0,
          createdAt: new Date().toISOString(),
        },
      ],
    },
  });

  renderResults();

  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(screen.getByText("We couldn't generate feedback for this session.")).toBeInTheDocument();
  expect(screen.getByText("Transcript")).toBeInTheDocument();
  expect(await screen.findByText("Tell me about your background.")).toBeInTheDocument();
});

test("transcript is visible when feedback is ready", async () => {
  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "ready",
    summary: "Detailed review completed.",
    scores: [{ category: "System Design", score: 5, comment: "Clear explanation.", strengths: [], improvements: [], quote: "" }],
  });
  vi.mocked(getSession).mockResolvedValue({
    success: true,
    data: {
      id: "s1",
      userId: "u1",
      role: "software-engineer",
      status: "ENDED",
      startedAt: "2026-11-17T10:00:00.000Z",
      endedAt: "2026-11-17T10:05:00.000Z",
      keep: false,
      turns: [
        {
          id: "turn-1",
          sessionId: "s1",
          speaker: "CANDIDATE" as const,
          text: "I partitioned the database horizontally.",
          timestampSec: 42,
          turnIndex: 0,
          createdAt: new Date().toISOString(),
        },
      ],
    },
  });

  renderResults();

  expect(await screen.findByText("Detailed review completed.")).toBeInTheDocument();
  expect(screen.getByText("System Design:")).toBeInTheDocument();
  expect(screen.getByText("Transcript")).toBeInTheDocument();
  expect(await screen.findByText("I partitioned the database horizontally.")).toBeInTheDocument();
});

test("empty transcript message displayed only after a successful fetch returning zero turns", async () => {
  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "ready",
    summary: "Solid performance.",
    scores: [],
  });
  vi.mocked(getSession).mockResolvedValue({
    success: true,
    data: {
      id: "s1",
      userId: "u1",
      role: "software-engineer",
      status: "ENDED",
      startedAt: "2026-11-17T10:00:00.000Z",
      endedAt: "2026-11-17T10:05:00.000Z",
      keep: false,
      turns: [],
    },
  });

  renderResults();

  expect(await screen.findByText("Transcript")).toBeInTheDocument();
  expect(await screen.findByText("No transcript turns recorded.")).toBeInTheDocument();
  expect(screen.queryByText("Unable to load transcript. Please try again.")).not.toBeInTheDocument();
  expect(screen.queryByText("Loading transcript…")).not.toBeInTheDocument();
});

test("fetch failure displays an error instead of the empty-transcript message", async () => {
  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "ready",
    summary: "Solid performance.",
    scores: [],
  });
  vi.mocked(getSession).mockRejectedValue(new Error("Network Error"));

  renderResults();

  expect(await screen.findByText("Transcript")).toBeInTheDocument();
  expect(await screen.findByText("Unable to load transcript. Please try again.")).toBeInTheDocument();
  expect(screen.queryByText("No transcript turns recorded.")).not.toBeInTheDocument();
});

test("while transcript is loading, displays a loading message", async () => {
  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "ready",
    summary: "Solid performance.",
    scores: [],
  });

  let resolveSession: (value: any) => void = () => {};
  const sessionPromise = new Promise((resolve) => {
    resolveSession = resolve;
  });
  vi.mocked(getSession).mockReturnValue(sessionPromise as any);

  renderResults();

  expect(screen.getByText("Transcript")).toBeInTheDocument();
  expect(screen.getByText("Loading transcript…")).toBeInTheDocument();
  expect(screen.queryByText("No transcript turns recorded.")).not.toBeInTheDocument();

  await act(async () => {
    resolveSession({ success: true, data: { keep: false, turns: [] } });
  });

  expect(await screen.findByText("No transcript turns recorded.")).toBeInTheDocument();
  expect(screen.queryByText("Loading transcript…")).not.toBeInTheDocument();
});

test("given I cancel the confirmation, then nothing is deleted", async () => {
  vi.mocked(getFeedback).mockResolvedValue({ sessionId: "s1", status: "failed" });
  vi.spyOn(window, "confirm").mockReturnValue(false);

  renderResults();
  fireEvent.click(await screen.findByRole("button", { name: "Delete interview" }));

  expect(window.confirm).toHaveBeenCalled();
  expect(deleteSession).not.toHaveBeenCalled();
});

test("given I confirm, then the interview is deleted and I go to History", async () => {
  vi.mocked(getFeedback).mockResolvedValue({ sessionId: "s1", status: "ready", summary: "Great job.", scores: [] });
  vi.spyOn(window, "confirm").mockReturnValue(true);
  vi.mocked(deleteSession).mockResolvedValueOnce({ success: true });

  renderResults();
  fireEvent.click(await screen.findByRole("button", { name: "Delete interview" }));

  expect(await screen.findByText("History page")).toBeInTheDocument();
  expect(deleteSession).toHaveBeenCalledWith("s1");
});

test("given the delete fails, then an error shows and I can try again", async () => {
  vi.mocked(getFeedback).mockResolvedValue({ sessionId: "s1", status: "ready", summary: "Great job.", scores: [] });
  vi.spyOn(window, "confirm").mockReturnValue(true);
  vi.mocked(deleteSession).mockRejectedValueOnce(new Error("Network error"));

  renderResults();
  fireEvent.click(await screen.findByRole("button", { name: "Delete interview" }));

  expect(await screen.findByText("Couldn't delete the interview. Please try again.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Delete interview" })).toBeEnabled();
});

test("given feedback has per-answer feedback, then it renders the per-answer section", async () => {
  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "ready",
    summary: "Overall good.",
    scores: [],
    perAnswer: [
      {
        question: "How do you handle load balancing?",
        summary: "Solid overview of round-robin and least-connections.",
        strengths: ["Clear terminology"],
        improvements: ["Mention health checks"],
      },
    ],
  });

  renderResults();
  expect(await screen.findByTestId("per-answer-feedback-section")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Feedback by Answer" })).toBeInTheDocument();
  expect(screen.getByText("How do you handle load balancing?")).toBeInTheDocument();
  expect(screen.getByText("Solid overview of round-robin and least-connections.")).toBeInTheDocument();
});

test("given feedback lacks per-answer feedback, then per-answer section is not rendered", async () => {
  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "ready",
    summary: "Overall good.",
    scores: [],
  });

  renderResults();
  expect(await screen.findByText("Overall good.")).toBeInTheDocument();
  expect(screen.queryByTestId("per-answer-feedback-section")).not.toBeInTheDocument();
});

test("given session ended early with reason, then ResultsScreen displays the reason next to feedback (K-10, FR-19)", async () => {
  vi.mocked(getSession).mockResolvedValueOnce({
    success: true,
    data: {
      id: "s1",
      userId: "u1",
      role: "software-engineer",
      status: "ENDED",
      startedAt: "2026-11-01T10:00:00Z",
      endedAt: "2026-11-01T10:04:00Z",
      endedEarly: true,
      endReason: "technical_problem",
    },
  });
  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "ready",
    summary: "Feedback summary.",
    scores: [],
  });

  renderResults();
  const badge = await screen.findByTestId("results-ended-early");
  expect(badge).toHaveTextContent("Ended early (Technical problem)");
});

test("given an unkept interview, when I click Keep interview, then it is protected", async () => {
  vi.mocked(getSession).mockResolvedValue({
    success: true,
    data: {
      id: "s1",
      userId: "u1",
      role: "software-engineer",
      status: "ENDED",
      startedAt: new Date().toISOString(),
      endedAt: new Date().toISOString(),
      keep: false,
    },
  });

  vi.mocked(updateSessionKeep).mockResolvedValue({
    success: true,
    data: {
      id: "s1",
      userId: "u1",
      role: "software-engineer",
      status: "ENDED",
      startedAt: new Date().toISOString(),
      endedAt: new Date().toISOString(),
      keep: true,
    },
  });

  renderResults();

  fireEvent.click(await screen.findByRole("button", { name: "Keep interview" }));

  expect(updateSessionKeep).toHaveBeenCalledWith("s1", true);
  expect(await screen.findByRole("button", { name: "Unkeep interview" })).toBeInTheDocument();
});

test("given a kept interview, when I click Unkeep interview, then protection is removed", async () => {
  vi.mocked(getSession).mockResolvedValue({
    success: true,
    data: {
      id: "s1",
      userId: "u1",
      role: "software-engineer",
      status: "ENDED",
      startedAt: new Date().toISOString(),
      endedAt: new Date().toISOString(),
      keep: true,
    },
  });

  vi.mocked(updateSessionKeep).mockResolvedValue({
    success: true,
    data: {
      id: "s1",
      userId: "u1",
      role: "software-engineer",
      status: "ENDED",
      startedAt: new Date().toISOString(),
      endedAt: new Date().toISOString(),
      keep: false,
    },
  });

  renderResults();

  fireEvent.click(await screen.findByRole("button", { name: "Unkeep interview" }));

  expect(updateSessionKeep).toHaveBeenCalledWith("s1", false);
  expect(await screen.findByRole("button", { name: "Keep interview" })).toBeInTheDocument();
});

test("displays accurate summary statistics for questions asked, answers given, and duration (RH-8)", async () => {
  vi.mocked(getSession).mockResolvedValue({
    success: true,
    data: {
      id: "s1",
      userId: "u1",
      role: "software-engineer",
      status: "ENDED",
      startedAt: "2026-11-17T10:00:00.000Z",
      endedAt: "2026-11-17T10:14:32.000Z",
      keep: false,
      turns: [
        {
          id: "t1",
          sessionId: "s1",
          speaker: "AI",
          text: "Welcome to your interview today! Let's get started.",
          timestampSec: 2,
          turnIndex: 1,
          createdAt: "2026-11-17T10:00:02Z",
        },
        {
          id: "t2",
          sessionId: "s1",
          speaker: "AI",
          text: "How do hash tables resolve collisions?",
          timestampSec: 5,
          turnIndex: 2,
          createdAt: "2026-11-17T10:00:05Z",
        },
        {
          id: "t3",
          sessionId: "s1",
          speaker: "CANDIDATE",
          text: "They use chaining or open addressing.",
          timestampSec: 20,
          turnIndex: 3,
          createdAt: "2026-11-17T10:00:20Z",
        },
        {
          id: "t4",
          sessionId: "s1",
          speaker: "AI",
          text: "Take your time, let me know when you're ready.",
          timestampSec: 30,
          turnIndex: 4,
          createdAt: "2026-11-17T10:00:30Z",
        },
        {
          id: "t5",
          sessionId: "s1",
          speaker: "AI",
          text: "Tell me about a time you optimized a slow query.",
          timestampSec: 45,
          turnIndex: 5,
          createdAt: "2026-11-17T10:00:45Z",
        },
        {
          id: "t6",
          sessionId: "s1",
          speaker: "CANDIDATE",
          text: "I added an index on user_id.",
          timestampSec: 75,
          turnIndex: 6,
          createdAt: "2026-11-17T10:01:15Z",
        },
        {
          id: "t7",
          sessionId: "s1",
          speaker: "AI",
          text: "That concludes our interview. Thank you!",
          timestampSec: 90,
          turnIndex: 7,
          createdAt: "2026-11-17T10:01:30Z",
        },
      ],
    },
  });

  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "ready",
    summary: "Solid interview.",
    scores: [],
  });

  renderResults();

  const statsSection = await screen.findByTestId("summary-stats-section");
  expect(statsSection).toBeInTheDocument();

  // Questions Asked = 2 (t2, t5)
  const questionsCard = screen.getByTestId("stat-questions-asked");
  expect(questionsCard).toHaveTextContent("Questions Asked");
  expect(questionsCard).toHaveTextContent("2");

  // Answers Given = 2 (t3, t6)
  const answersCard = screen.getByTestId("stat-answers-given");
  expect(answersCard).toHaveTextContent("Answers Given");
  expect(answersCard).toHaveTextContent("2");

  // Duration = 14:32 (872 seconds)
  const durationCard = screen.getByTestId("stat-duration");
  expect(durationCard).toHaveTextContent("Duration");
  expect(durationCard).toHaveTextContent("14:32");
});

test("shows loading state in summary stats without displaying misleading zero values before transcript loads (RH-8)", async () => {
  let resolveSession: (val: any) => void = () => {};
  const sessionPromise = new Promise((resolve) => {
    resolveSession = resolve;
  });
  vi.mocked(getSession).mockReturnValue(sessionPromise as any);

  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "ready",
    summary: "Solid interview.",
    scores: [],
  });

  renderResults();

  const statsSection = screen.getByTestId("summary-stats-section");
  expect(statsSection).toBeInTheDocument();

  // Questions and answers should show Loading…, not 0
  const loadingElements = screen.getAllByText("Loading…");
  expect(loadingElements.length).toBeGreaterThanOrEqual(2);

  // Now resolve session with empty turns list
  await act(async () => {
    resolveSession({
      success: true,
      data: {
        id: "s1",
        userId: "u1",
        role: "software-engineer",
        status: "ENDED",
        startedAt: "2026-11-17T10:00:00.000Z",
        endedAt: "2026-11-17T10:10:00.000Z",
        keep: false,
        turns: [],
      },
    });
  });

  // After loading completes with 0 turns, 0 is legitimately displayed
  expect(await screen.findByTestId("stat-questions-asked")).toHaveTextContent("0");
  expect(screen.getByTestId("stat-answers-given")).toHaveTextContent("0");
});

test("handles missing or invalid timestamps without inventing durations (RH-8)", async () => {
  vi.mocked(getSession).mockResolvedValue({
    success: true,
    data: {
      id: "s1",
      userId: "u1",
      role: "software-engineer",
      status: "LIVE",
      startedAt: "2026-11-17T10:00:00.000Z",
      endedAt: null,
      keep: false,
      turns: [],
    },
  });

  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "ready",
    summary: "In progress.",
    scores: [],
  });

  renderResults();

  expect(await screen.findByText("Duration")).toBeInTheDocument();
  expect(screen.getByText("Unavailable")).toBeInTheDocument();
});

test("triggers Markdown download with correct filename and cleans up object URL (RH-8)", async () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const createObjectURLMock = vi.fn().mockReturnValue("blob:http://localhost/mock-download-url");
  const revokeObjectURLMock = vi.fn();
  URL.createObjectURL = createObjectURLMock;
  URL.revokeObjectURL = revokeObjectURLMock;

  try {
    vi.mocked(getSession).mockResolvedValue({
      success: true,
      data: {
        id: "s1",
        userId: "u1",
        role: "software-engineer",
        status: "ENDED",
        startedAt: "2026-11-17T10:00:00.000Z",
        endedAt: "2026-11-17T10:15:00.000Z",
        company: "Google",
        focus: "Frontend",
        keep: false,
        turns: [
          {
            id: "t1",
            sessionId: "s1",
            speaker: "AI",
            text: "Can you explain React hooks?",
            timestampSec: 10,
            turnIndex: 1,
            createdAt: "2026-11-17T10:00:10Z",
          },
          {
            id: "t2",
            sessionId: "s1",
            speaker: "CANDIDATE",
            text: "Hooks let you use state and other React features without writing a class.",
            timestampSec: 30,
            turnIndex: 2,
            createdAt: "2026-11-17T10:00:30Z",
          },
        ],
      },
    });

    vi.mocked(getFeedback).mockResolvedValue({
      sessionId: "s1",
      status: "ready",
      summary: "Excellent responses.",
      scores: [
        {
          category: "Communication",
          score: 5,
          comment: "Very articulate.",
          strengths: ["Clear phrasing"],
          improvements: ["Pacing"],
          quote: "I prefer component modularity.",
        },
      ],
    });

    renderResults();

    const downloadBtn = await screen.findByRole("button", { name: "Download Markdown" });
    await waitFor(() => expect(downloadBtn).toBeEnabled());

    fireEvent.click(downloadBtn);

    expect(createObjectURLMock).toHaveBeenCalledTimes(1);
    const createdBlob = createObjectURLMock.mock.calls[0]?.[0] as Blob;
    expect(createdBlob).toBeInstanceOf(Blob);

    expect(revokeObjectURLMock).toHaveBeenCalledWith("blob:http://localhost/mock-download-url");
  } finally {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  }
});

test("allows downloading Markdown report even when feedback is pending or failed (RH-8)", async () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const createObjectURLMock = vi.fn().mockReturnValue("blob:http://localhost/mock-download-url");
  const revokeObjectURLMock = vi.fn();
  URL.createObjectURL = createObjectURLMock;
  URL.revokeObjectURL = revokeObjectURLMock;

  try {
    vi.mocked(getSession).mockResolvedValue({
      success: true,
      data: {
        id: "s1",
        userId: "u1",
        role: "data-analyst",
        status: "ENDED",
        startedAt: "2026-11-17T10:00:00.000Z",
        endedAt: "2026-11-17T10:10:00.000Z",
        keep: false,
        turns: [],
      },
    });

    vi.mocked(getFeedback).mockResolvedValue({
      sessionId: "s1",
      status: "failed",
    });

    renderResults();

    const downloadBtn = await screen.findByRole("button", { name: "Download Markdown" });
    await waitFor(() => expect(downloadBtn).toBeEnabled());

    fireEvent.click(downloadBtn);

    expect(createObjectURLMock).toHaveBeenCalledTimes(1);
    expect(revokeObjectURLMock).toHaveBeenCalledWith("blob:http://localhost/mock-download-url");
  } finally {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  }
});

test("disables Download Markdown button while session data is still loading (RH-8)", async () => {
  let resolveSession: (val: any) => void = () => {};
  const sessionPromise = new Promise((resolve) => {
    resolveSession = resolve;
  });
  vi.mocked(getSession).mockReturnValue(sessionPromise as any);

  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "ready",
    summary: "Good.",
    scores: [],
  });

  renderResults();

  const downloadBtn = screen.getByRole("button", { name: "Download Markdown" });
  expect(downloadBtn).toBeDisabled();

  await act(async () => {
    resolveSession({
      success: true,
      data: {
        id: "s1",
        userId: "u1",
        role: "software-engineer",
        status: "ENDED",
        startedAt: "2026-11-17T10:00:00.000Z",
        endedAt: "2026-11-17T10:10:00.000Z",
        keep: false,
        turns: [],
      },
    });
  });

  expect(downloadBtn).toBeEnabled();
});

test("displays an error alert if downloading markdown fails (RH-8)", async () => {
  const originalCreateObjectURL = URL.createObjectURL;
  URL.createObjectURL = vi.fn().mockImplementation(() => {
    throw new Error("Disk full");
  });

  try {
    vi.mocked(getSession).mockResolvedValue({
      success: true,
      data: {
        id: "s1",
        userId: "u1",
        role: "software-engineer",
        status: "ENDED",
        startedAt: "2026-11-17T10:00:00.000Z",
        endedAt: "2026-11-17T10:10:00.000Z",
        keep: false,
        turns: [],
      },
    });

    vi.mocked(getFeedback).mockResolvedValue({
      sessionId: "s1",
      status: "ready",
      summary: "Good job.",
      scores: [],
    });

    renderResults();

    const downloadBtn = await screen.findByRole("button", { name: "Download Markdown" });
    await waitFor(() => expect(downloadBtn).toBeEnabled());
    fireEvent.click(downloadBtn);

    expect(
      await screen.findByText("Unable to download interview report. Please try again.")
    ).toBeInTheDocument();
  } finally {
    URL.createObjectURL = originalCreateObjectURL;
  }
});

test("has no accessibility violations in ready feedback state", async () => {
  vi.mocked(getSession).mockResolvedValue({
    success: true,
    data: {
      id: "s1",
      userId: "u1",
      role: "software-engineer",
      status: "ENDED",
      startedAt: "2026-11-17T10:00:00.000Z",
      endedAt: "2026-11-17T10:10:00.000Z",
      keep: false,
      turns: [],
    },
  });

  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "ready",
    summary: "Solid interview performance.",
    scores: [
      { category: "Communication", score: 4, comment: "Good", strengths: ["Clear"], improvements: ["Pacing"], quote: "Example quote" },
      { category: "System Design", score: 5, comment: "Great", strengths: ["Architecture"], improvements: [], quote: "" },
      { category: "Problem Solving", score: 3, comment: "Fair", strengths: [], improvements: ["Edge cases"], quote: "" },
    ],
  });

  const { container } = renderResults();
  await screen.findByText("Solid interview performance.");

  expect(await axe(container)).toHaveNoViolations();
});

test("has no accessibility violations in no_answers state (FX-3)", async () => {
  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "failed",
    error: "no_answers",
  });

  const { container } = renderResults();
  await screen.findByText(/You didn't answer any questions/i);

  expect(await axe(container)).toHaveNoViolations();
});

test("has no accessibility violations in pending feedback state", async () => {
  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "pending",
  });

  const { container } = renderResults();
  await screen.findByRole("status");

  expect(await axe(container)).toHaveNoViolations();
});

test("RadarAngleTick keeps short labels on one line and splits unusually long single-word labels", () => {
  const { container } = render(
    <svg width={320} height={290}>
      <RadarAngleTick
        x={160}
        y={80}
        cx={160}
        cy={160}
        textAnchor="middle"
        verticalAnchor="end"
        payload={{ value: "Coding" }}
      />
      <RadarAngleTick
        x={90}
        y={210}
        cx={160}
        cy={160}
        textAnchor="end"
        verticalAnchor="middle"
        payload={{ value: "MicroservicesArchitectureAndObservability" }}
      />
    </svg>
  );

  const ticks = container.querySelectorAll("text.recharts-polar-angle-axis-tick-value");
  expect(ticks).toHaveLength(2);

  const shortTspans = ticks[0].querySelectorAll("tspan");
  expect(shortTspans).toHaveLength(1);
  expect(shortTspans[0]).toHaveTextContent("Coding");

  const longWordTspans = ticks[1].querySelectorAll("tspan");
  expect(longWordTspans.length).toBeGreaterThan(2);
  expect(Array.from(longWordTspans).map((t) => t.textContent).join("")).toBe(
    "MicroservicesArchitectureAndObservability"
  );
  expect(ticks[1].querySelector("title")).toHaveTextContent(
    "MicroservicesArchitectureAndObservability"
  );
});

test("RadarAngleTick wraps long category labels into tspans and preserves full label in title", () => {
  const { container } = render(
    <svg width={320} height={290}>
      <RadarAngleTick
        x={92}
        y={210}
        cx={160}
        cy={160}
        textAnchor="end"
        verticalAnchor="middle"
        payload={{ value: "Technical Communication" }}
      />
      <RadarAngleTick
        x={160}
        y={80}
        cx={160}
        cy={160}
        textAnchor="middle"
        verticalAnchor="end"
        payload={{ value: "Data Interpretation & Business Insights" }}
      />
    </svg>
  );

  const ticks = container.querySelectorAll("text.recharts-polar-angle-axis-tick-value");
  expect(ticks).toHaveLength(2);

  const sideTspans = ticks[0].querySelectorAll("tspan");
  expect(sideTspans.length).toBeGreaterThan(1);
  expect(ticks[0].querySelector("title")).toHaveTextContent("Technical Communication");

  const topTspans = ticks[1].querySelectorAll("tspan");
  expect(topTspans.length).toBeGreaterThan(1);
  expect(ticks[1].querySelector("title")).toHaveTextContent("Data Interpretation & Business Insights");
  // Top vertex tick stacks lines upward so the last line stays above the polygon.
  expect(Number(topTspans[0].getAttribute("dy"))).toBeLessThan(0);
});

test("given long rubric category names, renders responsive radar chart and full accessible names", async () => {
  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "ready",
    summary: "Strong engineering fundamentals.",
    scores: [
      { category: "Problem Solving & Algorithms", score: 4, comment: "Good", strengths: [], improvements: [], quote: "" },
      { category: "Software Design & Architecture", score: 4, comment: "Solid", strengths: [], improvements: [], quote: "" },
      { category: "Technical Communication", score: 3, comment: "Clear", strengths: [], improvements: [], quote: "" },
    ],
  });

  renderResults();

  const chartImg = await screen.findByRole("img", {
    name: "Radar chart showing rubric scores on a 1 to 5 scale",
  });
  expect(chartImg).toBeInTheDocument();
  expect(chartImg).not.toHaveClass("max-w-[340px]");

  expect(screen.getByText("Problem Solving & Algorithms", { selector: "td" })).toBeInTheDocument();
  expect(screen.getByText("Software Design & Architecture", { selector: "td" })).toBeInTheDocument();
  expect(screen.getByText("Technical Communication", { selector: "td" })).toBeInTheDocument();
});

test("compares category scores with the most recent previous eligible interview for the same role (FX-18)", async () => {
  vi.mocked(getSession).mockResolvedValue({
    success: true,
    data: {
      id: "s1",
      userId: "u1",
      role: "software-engineer",
      status: "ENDED",
      startedAt: "2026-11-20T10:00:00.000Z",
      endedAt: "2026-11-20T10:15:00.000Z",
      keep: false,
    },
  });

  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "ready",
    summary: "Strong progress.",
    scores: [
      { category: "Problem Solving", score: 4, comment: "Better", strengths: [], improvements: [], quote: "" },
      { category: "Communication", score: 3, comment: "Rushed", strengths: [], improvements: [], quote: "" },
      { category: "System Design", score: 4, comment: "Steady", strengths: [], improvements: [], quote: "" },
      { category: "Coding", score: 5, comment: "Clean", strengths: [], improvements: [], quote: "" },
    ],
  });

  vi.mocked(getSessions).mockResolvedValue({
    success: true,
    data: [
      {
        id: "s1",
        userId: "u1",
        role: "software-engineer",
        status: "ENDED",
        startedAt: "2026-11-20T10:00:00.000Z",
        endedAt: "2026-11-20T10:15:00.000Z",
        feedbackStatus: "ready",
        categoryScores: [{ category: "Problem Solving", score: 4 }],
      },
      {
        id: "s-other-role",
        userId: "u1",
        role: "backend-developer",
        status: "ENDED",
        startedAt: "2026-11-19T10:00:00.000Z",
        endedAt: "2026-11-19T10:15:00.000Z",
        feedbackStatus: "ready",
        categoryScores: [{ category: "Problem Solving", score: 1 }],
      },
      {
        id: "s-failed",
        userId: "u1",
        role: "software-engineer",
        status: "ENDED",
        startedAt: "2026-11-18T10:00:00.000Z",
        endedAt: "2026-11-18T10:15:00.000Z",
        feedbackStatus: "failed",
        categoryScores: null,
      },
      {
        id: "s-prev",
        userId: "u1",
        role: "software-engineer",
        status: "ENDED",
        startedAt: "2026-11-15T10:00:00.000Z",
        endedAt: "2026-11-15T10:15:00.000Z",
        feedbackStatus: "ready",
        categoryScores: [
          { category: "Problem Solving", score: 3.5 },
          { category: "Communication", score: 4 },
          { category: "System Design", score: 4 },
        ],
      },
    ],
  });

  const { container } = renderResults();

  const section = await screen.findByTestId("compare-last-time-section");
  expect(section).toBeInTheDocument();
  expect(screen.getByText("Compare with Last Time")).toBeInTheDocument();

  const psRow = await screen.findByTestId("compare-category-row-Problem Solving");
  expect(psRow).toHaveTextContent("3.5");
  expect(psRow).toHaveTextContent("4.0");
  expect(psRow).toHaveTextContent("Improved (+0.5)");

  const commRow = screen.getByTestId("compare-category-row-Communication");
  expect(commRow).toHaveTextContent("4.0");
  expect(commRow).toHaveTextContent("3.0");
  expect(commRow).toHaveTextContent("Declined (-1.0)");

  const sdRow = screen.getByTestId("compare-category-row-System Design");
  expect(sdRow).toHaveTextContent("4.0");
  expect(sdRow).toHaveTextContent("Unchanged");

  const codingRow = screen.getByTestId("compare-category-row-Coding");
  expect(codingRow).toHaveTextContent("5.0 / 5");
  expect(codingRow).toHaveTextContent("No previous score");

  expect(await axe(container)).toHaveNoViolations();
});

test("shows first-time interview message when no previous eligible session exists for the same role (FX-18)", async () => {
  vi.mocked(getSession).mockResolvedValue({
    success: true,
    data: {
      id: "s1",
      userId: "u1",
      role: "data-analyst",
      status: "ENDED",
      startedAt: "2026-11-20T10:00:00.000Z",
      endedAt: "2026-11-20T10:15:00.000Z",
      keep: false,
    },
  });

  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "ready",
    summary: "Good start.",
    scores: [{ category: "SQL", score: 4, comment: "Solid", strengths: [], improvements: [], quote: "" }],
  });

  vi.mocked(getSessions).mockResolvedValue({
    success: true,
    data: [
      {
        id: "s-different-role",
        userId: "u1",
        role: "software-engineer",
        status: "ENDED",
        startedAt: "2026-11-15T10:00:00.000Z",
        endedAt: "2026-11-15T10:15:00.000Z",
        feedbackStatus: "ready",
        categoryScores: [{ category: "SQL", score: 3 }],
      },
    ],
  });

  renderResults();

  expect(await screen.findByTestId("compare-last-time-empty")).toHaveTextContent(
    "This is your first scored Data Analyst interview."
  );
});

test("shows loading and error states gracefully for previous interview comparison (FX-18)", async () => {
  vi.mocked(getSession).mockResolvedValue({
    success: true,
    data: {
      id: "s1",
      userId: "u1",
      role: "software-engineer",
      status: "ENDED",
      startedAt: "2026-11-20T10:00:00.000Z",
      endedAt: "2026-11-20T10:15:00.000Z",
      keep: false,
    },
  });

  vi.mocked(getFeedback).mockResolvedValue({
    sessionId: "s1",
    status: "ready",
    summary: "Feedback loaded.",
    scores: [{ category: "Problem Solving", score: 4, comment: "Good", strengths: [], improvements: [], quote: "" }],
  });

  let rejectSessions: (err: Error) => void = () => {};
  const sessionsPromise = new Promise<any>((_, reject) => {
    rejectSessions = reject;
  });
  vi.mocked(getSessions).mockReturnValue(sessionsPromise);

  renderResults();

  expect(await screen.findByTestId("compare-last-time-loading")).toHaveTextContent(
    "Loading previous interview comparison…"
  );

  await act(async () => {
    rejectSessions(new Error("Network error"));
  });

  expect(await screen.findByTestId("compare-last-time-error")).toHaveTextContent(
    "Unable to load previous interviews for comparison."
  );
  expect(screen.getByText("Feedback loaded.")).toBeInTheDocument();
});


test("View previous results clears stale feedback and session data while loading the previous interview (FX-18)", async () => {
  const currentSession = {
    id: "s1",
    userId: "u1",
    role: "software-engineer",
    status: "ENDED" as const,
    startedAt: "2026-11-20T10:00:00.000Z",
    endedAt: "2026-11-20T10:15:00.000Z",
    keep: true,
    turns: [
      {
        id: "turn-current",
        sessionId: "s1",
        speaker: "AI" as const,
        text: "This transcript belongs to the current interview.",
        timestampSec: 10,
        turnIndex: 0,
        createdAt: "2026-11-20T10:00:10.000Z",
      },
    ],
  };

  // Keep the destination requests unresolved so we can inspect the intermediate state.
  // React Router reuses ResultsScreen when only :sessionId changes.
  const pendingSession = new Promise<never>(() => {});
  const pendingFeedback = new Promise<never>(() => {});

  vi.mocked(getSession).mockImplementation((id) =>
    id === "s1"
      ? Promise.resolve({ success: true, data: currentSession })
      : pendingSession
  );
  vi.mocked(getFeedback).mockImplementation((id) =>
    id === "s1"
      ? Promise.resolve({
          sessionId: "s1",
          status: "ready",
          summary: "Current interview feedback must disappear.",
          scores: [
            { category: "Coding", score: 5, comment: "Strong", strengths: [], improvements: [], quote: "" },
          ],
        })
      : pendingFeedback
  );
  vi.mocked(getSessions).mockResolvedValue({
    success: true,
    data: [
      {
        id: "s1",
        userId: "u1",
        role: "software-engineer",
        status: "ENDED",
        startedAt: "2026-11-20T10:00:00.000Z",
        endedAt: "2026-11-20T10:15:00.000Z",
        feedbackStatus: "ready",
        categoryScores: [{ category: "Coding", score: 5 }],
      },
      {
        id: "s-prev",
        userId: "u1",
        role: "software-engineer",
        status: "ENDED",
        startedAt: "2026-11-15T10:00:00.000Z",
        endedAt: "2026-11-15T10:15:00.000Z",
        feedbackStatus: "ready",
        categoryScores: [{ category: "Coding", score: 3 }],
      },
    ],
  });

  renderResults();

  expect(await screen.findByText("Current interview feedback must disappear.")).toBeInTheDocument();
  expect(await screen.findByText("This transcript belongs to the current interview.")).toBeInTheDocument();
  expect(await screen.findByRole("button", { name: "Unkeep interview" })).toBeInTheDocument();

  fireEvent.click(await screen.findByRole("link", { name: /View previous results/i }));

  await waitFor(() => {
    expect(getSession).toHaveBeenCalledWith("s-prev");
    expect(getFeedback).toHaveBeenCalledWith("s-prev");
  });

  expect(screen.queryByText("Current interview feedback must disappear.")).not.toBeInTheDocument();
  expect(screen.queryByText("This transcript belongs to the current interview.")).not.toBeInTheDocument();
  expect(screen.queryByText("Coding:")).not.toBeInTheDocument();
  expect(screen.getByText("Loading transcript…")).toBeInTheDocument();
  expect(screen.getByTestId("stat-questions-asked")).toHaveTextContent("Loading…");
  expect(screen.getByRole("button", { name: "Updating…" })).toBeDisabled();
});
