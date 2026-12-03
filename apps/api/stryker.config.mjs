/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  // Resolve sibling plugin explicitly because Bun stores @stryker-mutator/core under node_modules/.bun.
  plugins: [import.meta.resolve('@stryker-mutator/vitest-runner')],
  testRunner: 'vitest',
  coverageAnalysis: 'perTest',
  ignoreStatic: true,
  cleanTempDir: 'always',
  concurrency: 8,
  vitest: { dir: 'src', pool: 'forks' },
  // security.test.ts reads ../../firebase.json relative to cwd, which resolves inside .stryker-tmp.
  testFiles: ['src/__tests__/!(security).test.ts'],
  mutate: [
    'src/services/job-queue.service.ts',
    'src/services/session.service.ts',
    'src/services/evaluator.service.ts',
    'src/services/resume-match.keywords.ts',
  ],
  reporters: ['clear-text', 'progress', 'html', 'json'],
  htmlReporter: { fileName: 'reports/mutation/mutation.html' },
  jsonReporter: { fileName: 'reports/mutation/mutation.json' },
};
