
import { describe, it, expect } from 'vitest';
import {
    TARGET_PERCENT,
    REVIEW_HEADERS,
    REVIEWER_PAIRS,
    reviewerPairForSession,
    buildReviewCsv,
    parseCsv,
    summarizeReviews,
    parseArgs,
} from '../../scripts/export-review';

function makeSessions(count = 20) {
    return Array.from({ length: count }, (_, index) => ({
        role: 'Software Engineer',
        level: 'Intermediate',
        focus: 'Data Structures',
        turns: [
            { speaker: 'AI', text: `Question ${index + 1}` },
            { speaker: 'CANDIDATE', text: `Answer ${index + 1}` },
        ],
        feedback: {
            summary: `Feedback ${index + 1}`,
            scores: [{ category: 'Technical', score: 4 }],
        },
    }));
}

describe('PN-6 - export-review.ts', () => {
    describe('reviewerPairForSession', () => {
        it('assigns four sessions to each fixed reviewer pair', () => {
            for (let pairIndex = 0; pairIndex < 5; pairIndex++) {
                for (let offset = 0; offset < 4; offset++) {
                    expect(
                        reviewerPairForSession(pairIndex * 4 + offset),
                    ).toEqual(REVIEWER_PAIRS[pairIndex]);
                }
            }
        });

        it('rejects invalid session indexes', () => {
            expect(() => reviewerPairForSession(-1)).toThrow();
            expect(() => reviewerPairForSession(20)).toThrow();
            expect(() => reviewerPairForSession(1.5)).toThrow();
        });
    });

    describe('buildReviewCsv', () => {
        it('creates 20 sessions and 40 independent review rows', () => {
            const csv = buildReviewCsv(makeSessions());
            const rows = parseCsv(csv);

            expect(rows[0]).toEqual([...REVIEW_HEADERS]);
            expect(rows).toHaveLength(41);
            expect(
                rows.slice(1).filter((row) => row[0] === 'QR-001'),
            ).toHaveLength(2);
        });

        it('rejects a session count other than 20', () => {
            expect(() => buildReviewCsv(makeSessions(19))).toThrow(
                'Expected exactly 20 sessions',
            );
        });

        it('rejects sessions without feedback', () => {
            const sessions = makeSessions();
            Reflect.set(sessions[0], 'feedback', null);

            expect(() => buildReviewCsv(sessions)).toThrow('has no feedback');
        });

        it('rejects sessions without candidate responses', () => {
            const sessions = makeSessions();
            sessions[0].turns = [
                { speaker: 'AI', text: 'Question only' },
            ];

            expect(() => buildReviewCsv(sessions)).toThrow(
                'has no candidate response',
            );
        });

        it('preserves commas, quotes and newlines in CSV fields', () => {
            const sessions = makeSessions();
            sessions[0].feedback!.summary =
                'Clear, "specific" feedback\nSecond line';

            const rows = parseCsv(buildReviewCsv(sessions));

            expect(rows[1][6]).toBe(
                'Clear, "specific" feedback\nSecond line',
            );
        });

        it('neutralizes spreadsheet formula-like content', () => {
            const sessions = makeSessions();
            sessions[0].feedback!.summary = '=1+1';

            const rows = parseCsv(buildReviewCsv(sessions));

            expect(rows[1][6]).toBe("'=1+1");
        });
    });

    describe('parseCsv', () => {
        it('handles a BOM and escaped quotes', () => {
            expect(
                parseCsv('\uFEFFA,B\r\n"hello","say ""hi"""'),
            ).toEqual([
                ['A', 'B'],
                ['hello', 'say "hi"'],
            ]);
        });

        it('rejects unclosed quoted fields', () => {
            expect(() => parseCsv('A,B\n"unfinished,value')).toThrow(
                'unclosed quoted field',
            );
        });
    });

    describe('summarizeReviews', () => {
        const header = [
            'Review ID',
            'Reviewer',
            'Question relevance (Yes/No)',
            'Feedback specific and actionable (Yes/No)',
        ].join(',');

        function makeReviewSheet() {
            const rows = [header];

            for (let index = 0; index < 20; index++) {
                const reviewId = `QR-${String(index + 1).padStart(3, '0')}`;
                const [firstReviewer, secondReviewer] =
                    REVIEWER_PAIRS[Math.floor(index / 4)];

                let firstAnswers = ['', ''];
                let secondAnswers = ['', ''];

                if (index === 0) {
                    firstAnswers = ['Yes', 'Yes'];
                    secondAnswers = ['No', 'Yes'];
                }

                if (index === 1) {
                    firstAnswers = ['Yes', ''];
                    secondAnswers = ['Yes', 'No'];
                }

                rows.push(`${reviewId},${firstReviewer},${firstAnswers.join(',')}`);
                rows.push(`${reviewId},${secondReviewer},${secondAnswers.join(',')}`);
            }

            return rows.join('\n');
        }

        it('calculates percentages using completed answers only', () => {
            const result = summarizeReviews(makeReviewSheet());

            expect(result.sessions).toBe(20);
            expect(result.reviewRows).toBe(40);
            expect(result.completeReviews).toBe(3);
            expect(result.relevance).toEqual({ yes: 3, no: 1 });
            expect(result.actionability).toEqual({ yes: 2, no: 1 });
        });

        it('rejects duplicate reviewer assignments', () => {
            const csv = [
                header,
                'QR-001,Vishwa,Yes,Yes',
                'QR-001,Vishwa,No,No',
            ].join('\n');

            expect(() => summarizeReviews(csv)).toThrow(
                'Duplicate reviewer assignment',
            );
        });

        it('rejects sessions without two reviewers', () => {
            const csv = [
                header,
                'QR-001,Vishwa,Yes,Yes',
            ].join('\n');

            expect(() => summarizeReviews(csv)).toThrow(
                'QR-001 must have exactly 2 reviewers; found 1',
            );
        });

        it('rejects reviewer assignments that do not match the allocation', () => {
            const csv = [
                header,
                'QR-001,Vishwa,Yes,Yes',
                'QR-001,Prakriti,Yes,Yes',
            ].join('\n');

            expect(() => summarizeReviews(csv)).toThrow(
                'Invalid reviewer assignment',
            );
        });

        it('rejects sheets without exactly 20 sessions', () => {
            const csv = [
                header,
                'QR-001,Vishwa,Yes,Yes',
                'QR-001,Kishan,Yes,Yes',
            ].join('\n');

            expect(() => summarizeReviews(csv)).toThrow(
                'Expected exactly 20 sessions; found 1',
            );
        });

        it('rejects rows with inconsistent column counts', () => {
            const csv = [
                header,
                'QR-001,Vishwa,Yes',
                'QR-001,Kishan,Yes,Yes',
            ].join('\n');

            expect(() => summarizeReviews(csv)).toThrow(
                'incorrect number of columns',
            );
        });

        it('rejects invalid checklist values', () => {
            const csv = [
                header,
                'QR-001,Vishwa,Maybe,Yes',
            ].join('\n');

            expect(() => summarizeReviews(csv)).toThrow(
                'use Yes, No, or leave blank',
            );
        });

        it('rejects missing required columns', () => {
            expect(
                () => summarizeReviews('Review ID,Reviewer\nQR-001,Vishwa'),
            ).toThrow('Missing required CSV column');
        });
    });

    describe('parseArgs', () => {
        it('parses export and summarize commands', () => {
            expect(parseArgs(['--output', 'reviews.csv'])).toEqual({
                mode: 'export',
                filePath: 'reviews.csv',
            });

            expect(parseArgs(['--summarize', 'reviews.csv'])).toEqual({
                mode: 'summarize',
                filePath: 'reviews.csv',
            });
        });

        it('rejects invalid arguments', () => {
            expect(() => parseArgs([])).toThrow('Usage:');
            expect(() => parseArgs(['--unknown', 'file.csv'])).toThrow(
                'Usage:',
            );
        });
    });

    it('uses the 80% quality target', () => {
        expect(TARGET_PERCENT).toBe(80);
    });
});
