import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const API_DIR = path.resolve(SCRIPT_DIR, '..');
const REPO_ROOT = path.resolve(API_DIR, '../..');
dotenv.config({ path: path.join(API_DIR, '.env') });

export const TARGET_PERCENT = 80;

export const REVIEW_HEADERS = [
  'Review ID',
  'Reviewer',
  'Role',
  'Level',
  'Focus',
  'Transcript',
  'Feedback summary',
  'Feedback scores JSON',
  'Question relevance (Yes/No)',
  'Feedback specific and actionable (Yes/No)',
] as const;

export const REVIEWER_PAIRS = [
  ['Vishwa', 'Kishan'],
  ['Prakriti', 'Vismay'],
  ['Shaurya', 'Praneel'],
  ['Rahi', 'Ved'],
  ['Raj', 'Prayag'],
] as const;

type ReviewSession = {
  role: string;
  level: string | null;
  focus: string | null;
  turns: Array<{ speaker: string; text: string }>;
  feedback: { summary: string | null; scores: unknown } | null;
};

type Metric = { yes: number; no: number };

export function reviewerPairForSession(index: number): readonly [string, string] {
  if (!Number.isInteger(index) || index < 0 || index >= 20) {
    throw new Error('Session index must be between 0 and 19');
  }

  return REVIEWER_PAIRS[Math.floor(index / 4)];
}

function csvCell(value: string): string {
  // Neutralize spreadsheet formulas in user-generated transcript/feedback fields.
  const safeValue = /^[\t\r ]*[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safeValue.replace(/"/g, '""')}"`;
}

export function buildReviewCsv(sessions: ReviewSession[]): string {
  if (sessions.length !== 20) {
    throw new Error(`Expected exactly 20 sessions; received ${sessions.length}`);
  }

  const rows: string[][] = [];

  sessions.forEach((session, index) => {
    if (!session.feedback) {
      throw new Error(`Session ${index + 1} has no feedback`);
    }
    if (!session.turns.some((turn) => turn.speaker === 'CANDIDATE')) {
      throw new Error(`Session ${index + 1} has no candidate response`);
    }

    const reviewId = `QR-${String(index + 1).padStart(3, '0')}`;
    const transcript = session.turns
      .map((turn) => `${turn.speaker}: ${turn.text}`)
      .join('\n\n');
    const feedbackScores = JSON.stringify(session.feedback.scores ?? null, null, 2) ?? 'null';

    for (const reviewer of reviewerPairForSession(index)) {
      rows.push([
        reviewId,
        reviewer,
        session.role,
        session.level ?? '',
        session.focus ?? '',
        transcript,
        session.feedback.summary ?? '',
        feedbackScores,
        '',
        '',
      ]);
    }
  });

  return [REVIEW_HEADERS, ...rows]
    .map((row) => row.map((value) => csvCell(String(value))).join(','))
    .join('\r\n') + '\r\n';
}

export function parseCsv(input: string): string[][] {
  const source = input.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < source.length; i++) {
    const char = source[i];

    if (inQuotes) {
      if (char === '"' && source[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        cell += char;
      }
    } else if (char === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || (char === '\r' && source[i + 1] === '\n')) {
      if (char === '\r') i++;
      row.push(cell);
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }

  if (inQuotes) throw new Error('Malformed CSV: unclosed quoted field');

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((value) => value.length > 0)) rows.push(row);
  }

  return rows;
}

function checklistValue(
  value: string,
  rowNumber: number,
  columnName: string,
): 'yes' | 'no' | '' {
  const normalized = value.trim().toLowerCase();
  if (normalized === '' || normalized === 'yes' || normalized === 'no') return normalized;
  throw new Error(`Invalid value in row ${rowNumber}, "${columnName}": use Yes, No, or leave blank`);
}

export function summarizeReviews(csv: string) {
  const rows = parseCsv(csv);
  if (rows.length < 2) throw new Error('The review sheet has no review rows');

  const header = rows[0];
  const indexOf = (name: string) => {
    const index = header.indexOf(name);
    if (index === -1) throw new Error(`Missing required CSV column: "${name}"`);
    return index;
  };

  const reviewIdIndex = indexOf('Review ID');
  const reviewerIndex = indexOf('Reviewer');
  const relevanceIndex = indexOf('Question relevance (Yes/No)');
  const actionabilityIndex = indexOf('Feedback specific and actionable (Yes/No)');

  const relevance: Metric = { yes: 0, no: 0 };
  const actionability: Metric = { yes: 0, no: 0 };
  const uniqueReviews = new Set<string>();
  const uniqueAssignments = new Set<string>();
  const reviewerCounts = new Map<string, number>();
  let completeReviews = 0;

  for (let i = 1; i < rows.length; i++) {
    const current = rows[i];

    if (current.length !== header.length) {
      throw new Error(
        `CSV row ${i + 1} has an incorrect number of columns`,
      );
    }

    const reviewId = current[reviewIdIndex]?.trim() ?? '';
    const reviewer = current[reviewerIndex]?.trim() ?? '';

    if (!reviewId || !reviewer) {
      throw new Error(`Missing Review ID or Reviewer in CSV row ${i + 1}`);
    }

    const idMatch = /^QR-(\d{3})$/.exec(reviewId);
    const sessionNumber = idMatch ? Number(idMatch[1]) : 0;

    if (sessionNumber < 1 || sessionNumber > 20) {
      throw new Error(`Invalid Review ID: ${reviewId}`);
    }

    const expectedReviewers = reviewerPairForSession(sessionNumber - 1);

    if (!expectedReviewers.includes(reviewer)) {
      throw new Error(
        `Invalid reviewer assignment for ${reviewId}: ${reviewer}`,
      );
    }

    const assignmentKey = `${reviewId}\0${reviewer}`;

    if (uniqueAssignments.has(assignmentKey)) {
      throw new Error(`Duplicate reviewer assignment for ${reviewId}: ${reviewer}`);
    }

    uniqueAssignments.add(assignmentKey);
    uniqueReviews.add(reviewId);

    reviewerCounts.set(
      reviewId,
      (reviewerCounts.get(reviewId) ?? 0) + 1,
    );

    const relevanceValue = checklistValue(
      current[relevanceIndex] ?? '',
      i + 1,
      'Question relevance (Yes/No)',
    );

    const actionabilityValue = checklistValue(
      current[actionabilityIndex] ?? '',
      i + 1,
      'Feedback specific and actionable (Yes/No)',
    );

    if (relevanceValue) relevance[relevanceValue]++;
    if (actionabilityValue) actionability[actionabilityValue]++;

    if (relevanceValue && actionabilityValue) {
      completeReviews++;
    }
  }

  for (const [reviewId, count] of reviewerCounts) {
    if (count !== 2) {
      throw new Error(
        `${reviewId} must have exactly 2 reviewers; found ${count}`,
      );
    }
  }

  if (uniqueReviews.size !== 20) {
    throw new Error(
      `Expected exactly 20 sessions; found ${uniqueReviews.size}`,
    );
  }

  return {
    sessions: uniqueReviews.size,
    reviewRows: rows.length - 1,
    completeReviews,
    relevance,
    actionability,
  };
}

function printMetric(label: string, metric: Metric): void {
  const total = metric.yes + metric.no;
  if (total === 0) {
    console.log(`${label}: N/A (no completed ratings; target ${TARGET_PERCENT}%)`);
    return;
  }

  const percentage = (metric.yes / total) * 100;
  const status = percentage >= TARGET_PERCENT ? 'MEETS TARGET' : 'BELOW TARGET';
  console.log(
    `${label}: ${percentage.toFixed(1)}% (${metric.yes}/${total} Yes) | ` +
    `Target: ${TARGET_PERCENT}% | ${status}`,
  );
}

export function parseArgs(argv: string[]) {
  if (argv.length === 2 && argv[0] === '--output' && argv[1]) {
    return { mode: 'export' as const, filePath: argv[1] };
  }
  if (argv.length === 2 && argv[0] === '--summarize' && argv[1]) {
    return { mode: 'summarize' as const, filePath: argv[1] };
  }
  throw new Error(
    'Usage:\n' +
    '  bun scripts/export-review.ts --output <csv-path>\n' +
    '  bun scripts/export-review.ts --summarize <csv-path>',
  );
}

function assertOutputIsOutsideRepository(filePath: string): void {
  const relative = path.relative(REPO_ROOT, filePath);
  const insideRepository = relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
  if (insideRepository) {
    throw new Error('Review exports contain real interview data; choose a location outside the repository.');
  }
}

export async function runCLI(argv: string[] = process.argv.slice(2)): Promise<void> {
  try {
    const args = parseArgs(argv);
    const filePath = path.resolve(process.cwd(), args.filePath);

    if (args.mode === 'summarize') {
      const result = summarizeReviews(readFileSync(filePath, 'utf-8'));
      console.log(`Sessions in sheet: ${result.sessions}`);
      console.log(`Assigned review rows: ${result.reviewRows}`);
      console.log(`Reviews with both answers completed: ${result.completeReviews}`);
      printMetric('Question relevance', result.relevance);
      printMetric('Feedback specificity and actionability', result.actionability);
      return;
    }

    assertOutputIsOutsideRepository(filePath);
    const { default: prisma } = await import('../src/db');

    try {
      const sessions = await prisma.session.findMany({
        where: {
          status: 'ENDED',
          feedback: { is: { status: 'ready' } },
          turns: { some: { speaker: 'CANDIDATE' } },
        },
        orderBy: [{ endedAt: 'desc' }, { id: 'asc' }],
        take: 20,
        select: {
          role: true,
          level: true,
          focus: true,
          turns: {
            orderBy: { turnIndex: 'asc' },
            select: { speaker: true, text: true },
          },
          feedback: { select: { summary: true, scores: true } },
        },
      });

      if (sessions.length < 20) {
        throw new Error(`Only ${sessions.length} eligible sessions found; 20 are required`);
      }

      const csv = buildReviewCsv(sessions);
      mkdirSync(path.dirname(filePath), { recursive: true });
      writeFileSync(filePath, `\uFEFF${csv}`, { encoding: 'utf-8', flag: 'wx' });
      console.log(`Exported 20 sessions to: ${filePath}`);
      console.log('Created 40 independent review rows using the five assigned review pairs.');
    } finally {
      await prisma.$disconnect();
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Error: ${message}`);
    process.exitCode = 1;
  }
}

if (import.meta.main) runCLI();
