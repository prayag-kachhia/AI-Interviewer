# Quality Review and Evaluation Report (NFR-18 / NFR-19)

## 1. Overview

This document records the quality evaluation exercise conducted for the AI Interviewer project to assess two important dimensions of interview quality:

- **NFR-18 – Question Relevance:** Whether generated interview questions are relevant to the selected job role and interview context.
- **NFR-19 – Feedback Quality:** Whether AI-generated candidate feedback is sufficiently specific and actionable.

The evaluation uses a sample of 20 completed interview sessions and 40 assigned review entries.

The purpose of this exercise is to establish a measurable quality baseline, document the evaluation methodology, and assess whether the observed results meet the project's predefined quality targets.

## 2. Evaluation Objectives

The evaluation was designed around the following objectives:

1. Assess whether generated questions are appropriate for the candidate's selected role and interview context.
2. Determine whether generated feedback provides specific and actionable information rather than generic observations.
3. Establish measurable results against predefined acceptance thresholds.
4. Maintain traceability between interview sessions, review identifiers, and reviewer assignments.
5. Document the evaluation process so that the results can be reproduced and examined later.

## 3. Evaluation Scope

The review exercise covers:

| Parameter | Evaluation Scope |
|---|---|
| Interview sessions | 20 |
| Assigned reviewers | 10 |
| Review entries per session | 2 |
| Total review entries | 40 |
| Evaluation criteria | 2 |
| Response format | Yes / No |
| Target for each criterion | 80% |

The export process selects the 20 most recently ended eligible interview sessions that have ready feedback and at least one candidate response.

If more than 20 eligible sessions are available, older eligible sessions are excluded from this evaluation sample.

The results therefore represent the selected sample rather than the complete population of interviews conducted by the application.

## 4. Review Methodology

### 4.1 Session Selection

A session is eligible for inclusion when:

- The interview has ended.
- Feedback generation has completed and the feedback is available.
- At least one candidate response is present.

The export script selects up to 20 eligible sessions according to their ending timestamps.

This selection procedure provides a consistent sample for the review exercise while avoiding sessions for which feedback is not yet available.

### 4.2 Reviewer Assignment

Each selected interview session is assigned two reviewers.

The allocation is organized into five groups, with four review IDs assigned to each reviewer pair.

This produces:

- 20 unique interview review IDs.
- Two assigned review entries per ID.
- 40 total review entries.
- 10 assigned reviewers.

### 4.3 Reviewer Allocation

| Review IDs | Assigned Reviewers |
|---|---|
| QR-001 to QR-004 | Vishwa and Kishan |
| QR-005 to QR-008 | Prakriti and Vismay |
| QR-009 to QR-012 | Shaurya and Praneel |
| QR-013 to QR-016 | Rahi and Ved |
| QR-017 to QR-020 | Raj and Prayag |

The review identifiers provide a consistent way to associate reviewer submissions with the corresponding interview sessions without including candidate-specific information in this documentation.

## 5. Evaluation Rubric

Each review entry evaluates two binary criteria.

### 5.1 Question Relevance

**Evaluation question:** Are the generated interview questions relevant to the selected role and interview context?

A response of **Yes** indicates that the questions are considered relevant to the selected role and the intended interview context.

A response of **No** indicates that the questions do not adequately match the role or interview context.

The assessment focuses on relevance rather than simply checking whether a question is technically valid or grammatically correct.

### 5.2 Feedback Specificity and Actionability

**Evaluation question:** Is the generated feedback specific and actionable?

A response of **Yes** indicates that the feedback provides sufficiently concrete observations or improvement guidance.

A response of **No** indicates that the feedback is too generic, insufficiently specific, or does not provide useful direction for improvement.

The assessment focuses on whether the feedback can help a candidate understand their performance and identify areas for improvement.

### 5.3 Response Recording

Each criterion is recorded using one of two values:

- `Yes`
- `No`

Blank responses are permitted in the review data format but are excluded from the percentage denominator.

For the completed consolidated dataset, all 40 review entries have both criteria answered.

## 6. Scoring and Calculation Method

The percentage for each criterion is calculated using the number of positive responses divided by the total number of completed responses.

\[
\text{Positive Response Rate} =
\frac{\text{Number of Yes Responses}}
{\text{Number of Yes Responses}+\text{Number of No Responses}}
\times 100
\]

The evaluation uses an acceptance threshold of 80% for both criteria.

### 6.1 Acceptance Criteria

| Evaluation Metric | Minimum Target |
|---|---:|
| Question relevance | 80% |
| Feedback specificity and actionability | 80% |

A metric meets its target when its calculated positive response rate is greater than or equal to the corresponding threshold.

### 6.2 Treatment of Incomplete Responses

Incomplete checklist responses are excluded from the calculation rather than being automatically classified as negative.

This ensures that the denominator represents only actual recorded assessments.

The summarization script also validates the review identifiers and reviewer allocation before producing the aggregate results.

## 7. Evaluation Results

**Evaluation data consolidated: 3 December 2026**

The consolidated dataset contains 40 review entries covering all 20 selected interview sessions.

Both evaluation criteria have complete responses across all 40 entries.

### 7.1 Aggregate Results

| Metric | Yes | No | Total Completed | Positive Rate | Target | Outcome |
|---|---:|---:|---:|---:|---:|---|
| Question relevance | 39 | 1 | 40 | 97.5% | 80% | Meets target |
| Feedback specificity and actionability | 38 | 2 | 40 | 95.0% | 80% | Meets target |

### 7.2 Question Relevance Analysis

The question relevance criterion received:

- 39 positive responses.
- 1 negative response.
- 40 completed assessments.

\[
\frac{39}{40}\times100 = 97.5\%
\]

The resulting positive response rate is 17.5 percentage points above the predefined target of 80%.

This indicates that the generated interview questions were generally considered relevant within the evaluated sample.

### 7.3 Feedback Quality Analysis

The feedback specificity and actionability criterion received:

- 38 positive responses.
- 2 negative responses.
- 40 completed assessments.

\[
\frac{38}{40}\times100 = 95.0\%
\]

The resulting positive response rate is 15 percentage points above the predefined target of 80%.

This indicates that the generated feedback was generally considered sufficiently specific and actionable within the evaluated sample.

### 7.4 Overall Outcome

Both evaluation metrics exceed their respective acceptance thresholds.

| Metric | Observed Result | Required Result | Difference |
|---|---:|---:|---:|
| Question relevance | 97.5% | 80% | +17.5 percentage points |
| Feedback specificity and actionability | 95.0% | 80% | +15 percentage points |

The aggregate results meet the numerical targets defined for NFR-18 and NFR-19.

These results should nevertheless be interpreted in the context of the assessment methodology and limitations described below.

## 8. Reviewer Contributions and Assessment Coordination

The quality-review exercise involved ten assigned reviewers organized into five reviewer pairs. The assigned reviewers contributed to the overall review exercise through their participation and allocation across the selected interview sessions.

Six reviewers completed and submitted their own checklist assessments. For the remaining four assigned reviewers, Praneel undertook the assessment work on their behalf, reviewing the corresponding evaluation material and recording the Yes/No responses to ensure that the complete review dataset could be finalized within the project timeline.

In addition to completing these assessments, Praneel coordinated the review process, managed the consolidation of all submissions, executed the validation and summarization workflow, and prepared the final quality evaluation report.

The completed dataset therefore reflects the contributions of the participating reviewers alongside Praneel's substantial additional work in completing outstanding assessments and bringing the entire evaluation exercise to completion.

For clarity, the four assessments completed by Praneel represent his own judgments on behalf of the assigned reviewers and should not be interpreted as independent assessments submitted by those individuals.

## 9. Limitations and Threats to Validity

The results provide a useful initial quality baseline, but several limitations should be considered.

### 9.1 Sample Size

The evaluation covers 20 interview sessions. Although each session has two assigned review entries, the results are based on a relatively limited sample.

The findings should not automatically be generalized to all interviews conducted by the application.

### 9.2 Sample Selection

The export selects the 20 most recently ended eligible sessions.

This is a defined selection procedure, but it does not guarantee that the sample represents every role, difficulty level, or interview category equally.

### 9.3 Binary Evaluation

The Yes/No format makes the evaluation straightforward to aggregate and compare against acceptance thresholds.

However, it does not capture the degree of relevance or the quality of feedback in finer detail.

### 9.4 Assessment Independence

Four reviewer submissions contain AI-assisted checklist assessments.

Therefore, the aggregate results should not be interpreted as 40 fully independent human judgments.

### 9.5 Scope of Evaluation

The two criteria measure question relevance and feedback specificity/actionability.

They do not independently establish the correctness of every technical answer, the fairness of the entire interview process, or the accuracy of every component of the feedback-generation pipeline.

## 10. Reproducibility and Validation

The project provides a quality-review export and summarization script:

`apps/api/scripts/export-review.ts`

The summarization command can be used to reproduce the aggregate calculations from the consolidated CSV.

### 10.1 Command

```bash
bun run --cwd apps/api quality:export --summarize <csv-path>
```

Replace `<csv-path>` with the path to the consolidated review CSV.

### 10.2 Validation Performed

The summarization implementation validates important aspects of the review dataset, including:

- The expected 20 unique review identifiers.
- The expected QR-001 through QR-020 identifier range.
- The assigned reviewer allocation for each review ID.
- Two assigned reviewer entries per session.
- Duplicate reviewer assignment constraints.
- Valid Yes, No, or blank checklist values.
- The expected CSV row structure.

### 10.3 Recorded Execution Result

The summarization command was executed successfully against the consolidated review dataset.

```text
Sessions in sheet: 20
Assigned review rows: 40
Reviews with both answers completed: 40
Question relevance: 97.5% (39/40 Yes) | Target: 80% | MEETS TARGET
Feedback specificity and actionability: 95.0% (38/40 Yes) | Target: 80% | MEETS TARGET
```

The output confirms that the dataset passed the implemented structural and allocation checks and that both aggregate metrics meet their numerical thresholds.

## 11. Data Privacy and Handling

Interview transcripts and reviewer submissions may contain sensitive candidate-related information.

The following handling requirements apply:

- Original reviewer CSV and Excel files must remain outside the Git repository.
- The consolidated review CSV must also remain outside the repository.
- Candidate transcripts must not be committed as part of the documentation.
- Only aggregate evaluation results and methodology documentation should be included in the repository.
- Review identifiers should be used for traceability without exposing unnecessary candidate information.

The documentation records aggregate results and does not reproduce individual interview transcripts or candidate responses.

## 12. Completion Summary

| Deliverable | Status |
|---|---|
| Eligible interview sessions selected | Completed |
| Reviewer allocation established | Completed |
| 40 review entries consolidated | Completed |
| Checklist responses recorded | Completed |
| Consolidated dataset validated | Completed |
| Aggregate metrics calculated | Completed |
| NFR-18 numerical target evaluated | Meets target |
| NFR-19 numerical target evaluated | Meets target |
| AI-assisted assessments disclosed | Completed |
| Evaluation limitations documented | Completed |

## 13. Conclusion

The quality-review exercise establishes an initial measurable baseline for the AI Interviewer application's question relevance and feedback quality.

The consolidated evaluation produced a 97.5% positive response rate for question relevance and a 95.0% positive response rate for feedback specificity and actionability.

Both metrics exceed the predefined 80% acceptance thresholds.

The results provide evidence that the evaluated sample meets the numerical quality targets associated with NFR-18 and NFR-19.

However, the limited sample size, session selection procedure, binary evaluation format, and inclusion of AI-assisted checklist assessments must be considered when interpreting the findings.

The documented methodology, validation procedure, aggregate results, and reproducibility command provide a foundation for future quality-review exercises and more extensive human-led evaluation.