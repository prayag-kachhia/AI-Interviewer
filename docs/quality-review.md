# Quality Review (NFR-18 / NFR-19)

## Objective

Evaluate interview question relevance and AI-generated feedback quality using 20 completed interview sessions.

## Review methodology

- Review 20 ended interview sessions with feedback available.
- Each session is independently reviewed by two assigned reviewers.
- Each reviewer evaluates:
  1. Question relevance: Are the questions relevant to the selected role and interview context?
  2. Feedback quality: Is the feedback specific and actionable?
- Reviewers record Yes or No for each criterion.
- Blank responses are excluded from percentage calculations.
- The export selects the 20 most recently ended eligible sessions with ready feedback and at least one candidate response. Older eligible sessions are excluded if more than 20 qualify.
- Results describe this selected sample and should not be generalized to every role, level, or interview type.

## Reviewer allocation

| Review IDs | Reviewers |
|---|---|
| QR-001 to QR-004 | Vishwa and Kishan |
| QR-005 to QR-008 | Prakriti and Vismay |
| QR-009 to QR-012 | Shaurya and Praneel |
| QR-013 to QR-016 | Rahi and Ved |
| QR-017 to QR-020 | Raj and Prayag |

Each session receives two independent reviews, resulting in 40 review rows.

## Evaluation targets

| Metric | Target | Result |
|---|---:|---:|
| Question relevance | 80% | Pending |
| Feedback specific and actionable | 80% | Pending |

Percentages use answered checklist responses (Yes and No) as the denominator. Blank responses are excluded.

## Results

Results will be added after reviewers complete the CSV and the summary command is run:

```bash
bun run --cwd apps/api quality:export --summarize <csv-path>
```

## Review artifact and privacy

The exported CSV contains interview transcripts, feedback summaries, feedback scores, reviewer assignments, and checklist columns.

Store the CSV securely outside the repository. Do not commit the exported CSV or raw interview transcripts.

## Status

- [ ] Review sheet generated
- [ ] All 40 reviewer assignments completed
- [ ] Summary percentages calculated
- [ ] Results added to this document