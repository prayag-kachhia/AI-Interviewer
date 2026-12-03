import { calculateLatencyStats, calculatePercentile } from './latency';

export interface EndpointSpec {
  name: string;
  path: string;
  method?: 'GET' | 'POST';
  expectedStatuses: number[];
  headers?: Record<string, string>;
}

export interface RequestSample {
  endpoint: string;
  status: number | null;
  durationMs: number;
  ok: boolean;
  error?: string;
}

export interface LoadSummary {
  totalRequests: number;
  successCount: number;
  errorCount: number;
  errorRatePct: number;
  totalDurationMs: number;
  rps: number;
  minMs: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
}

export interface ColdStartResult {
  url: string;
  coldMs: number;
  coldStatus: number | null;
  coldOk: boolean;
  warmDurationsMs: number[];
  warmP50Ms: number;
  warmP95Ms: number;
  warmErrorCount: number;
}

export interface FeedbackTimingStats {
  count: number;
  minMs: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
  targetMs: number;
  underTargetCount: number;
  underTargetPct: number;
  meetsNfr03: boolean;
}

export interface PerfCliOptions {
  baseUrl: string;
  concurrency: number;
  requests: number;
  coldStartUrl: string | null;
  warmCount: number;
  dbMetrics: boolean;
  token: string | null;
  json: boolean;
}

const MAX_PLAUSIBLE_FEEDBACK_MS = 600_000;

export function parsePerfArgs(argv: string[]): PerfCliOptions {
  let baseUrl = process.env.PERF_BASE_URL || 'http://localhost:3000';
  let concurrency = 25;
  let requests = 200;
  let coldStartUrl: string | null = null;
  let warmCount = 3;
  let dbMetrics = false;
  let token: string | null = process.env.PERF_AUTH_TOKEN || null;
  let json = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--base-url') {
      baseUrl = argv[++i] || baseUrl;
    } else if (arg.startsWith('--base-url=')) {
      baseUrl = arg.slice('--base-url='.length) || baseUrl;
    } else if (arg === '--concurrency' || arg === '-c') {
      const val = parseInt(argv[++i], 10);
      if (!Number.isNaN(val) && val > 0) concurrency = val;
    } else if (arg.startsWith('--concurrency=')) {
      const val = parseInt(arg.slice('--concurrency='.length), 10);
      if (!Number.isNaN(val) && val > 0) concurrency = val;
    } else if (arg === '--requests' || arg === '-n') {
      const val = parseInt(argv[++i], 10);
      if (!Number.isNaN(val) && val > 0) requests = val;
    } else if (arg.startsWith('--requests=')) {
      const val = parseInt(arg.slice('--requests='.length), 10);
      if (!Number.isNaN(val) && val > 0) requests = val;
    } else if (arg === '--cold-start') {
      coldStartUrl = argv[++i] || null;
    } else if (arg.startsWith('--cold-start=')) {
      coldStartUrl = arg.slice('--cold-start='.length) || null;
    } else if (arg === '--warm-count') {
      const val = parseInt(argv[++i], 10);
      if (!Number.isNaN(val) && val > 0) warmCount = val;
    } else if (arg.startsWith('--warm-count=')) {
      const val = parseInt(arg.slice('--warm-count='.length), 10);
      if (!Number.isNaN(val) && val > 0) warmCount = val;
    } else if (arg === '--db-metrics') {
      dbMetrics = true;
    } else if (arg === '--token') {
      token = argv[++i] || null;
    } else if (arg.startsWith('--token=')) {
      token = arg.slice('--token='.length) || null;
    } else if (arg === '--json') {
      json = true;
    }
  }

  return {
    baseUrl: baseUrl.replace(/\/+$/, ''),
    concurrency,
    requests,
    coldStartUrl: coldStartUrl ? coldStartUrl.replace(/\/+$/, '') : null,
    warmCount,
    dbMetrics,
    token,
    json,
  };
}

export function buildEndpointMix(token: string | null): EndpointSpec[] {
  if (token) {
    const headers = { Authorization: `Bearer ${token}` };
    return [
      { name: 'GET /health', path: '/health', expectedStatuses: [200] },
      { name: 'GET /api/auth/me', path: '/api/auth/me', expectedStatuses: [200], headers },
      { name: 'GET /api/sessions/roles', path: '/api/sessions/roles', expectedStatuses: [200], headers },
      { name: 'GET /api/sessions', path: '/api/sessions', expectedStatuses: [200], headers },
      { name: 'GET /api/resume/latest', path: '/api/resume/latest', expectedStatuses: [200, 404], headers },
      { name: 'GET /api/insights', path: '/api/insights', expectedStatuses: [200], headers },
    ];
  }

  return [
    { name: 'GET /health', path: '/health', expectedStatuses: [200] },
    { name: 'GET /api/auth/me (auth check)', path: '/api/auth/me', expectedStatuses: [401] },
    { name: 'GET /api/sessions (auth check)', path: '/api/sessions', expectedStatuses: [401] },
    { name: 'GET /api/resume/latest (auth check)', path: '/api/resume/latest', expectedStatuses: [401] },
    { name: 'GET /api/insights (auth check)', path: '/api/insights', expectedStatuses: [401] },
  ];
}

export function summarizeLoadResults(samples: RequestSample[], totalDurationMs: number): LoadSummary {
  const totalRequests = samples.length;
  if (totalRequests === 0) {
    return {
      totalRequests: 0,
      successCount: 0,
      errorCount: 0,
      errorRatePct: 0,
      totalDurationMs: Math.round(totalDurationMs),
      rps: 0,
      minMs: 0,
      meanMs: 0,
      p50Ms: 0,
      p95Ms: 0,
      maxMs: 0,
    };
  }

  const durations = samples.map((s) => s.durationMs).sort((a, b) => a - b);
  const successCount = samples.filter((s) => s.ok).length;
  const errorCount = totalRequests - successCount;
  const errorRatePct = Number(((errorCount / totalRequests) * 100).toFixed(2));
  const sum = durations.reduce((acc, d) => acc + d, 0);
  const safeTotalMs = Math.max(1, totalDurationMs);

  return {
    totalRequests,
    successCount,
    errorCount,
    errorRatePct,
    totalDurationMs: Math.round(totalDurationMs),
    rps: Number(((totalRequests / safeTotalMs) * 1000).toFixed(1)),
    minMs: Math.round(durations[0]),
    meanMs: Math.round(sum / totalRequests),
    p50Ms: Math.round(calculatePercentile(durations, 50)),
    p95Ms: Math.round(calculatePercentile(durations, 95)),
    maxMs: Math.round(durations[totalRequests - 1]),
  };
}

export async function runLoadPool(
  totalRequests: number,
  concurrency: number,
  worker: (index: number) => Promise<RequestSample>
): Promise<{ samples: RequestSample[]; totalDurationMs: number }> {
  const samples: RequestSample[] = new Array(totalRequests);
  let nextIndex = 0;
  const start = performance.now();

  const workerCount = Math.max(1, Math.min(concurrency, totalRequests));
  const runners = Array.from({ length: workerCount }, async () => {
    while (true) {
      const idx = nextIndex++;
      if (idx >= totalRequests) break;
      samples[idx] = await worker(idx);
    }
  });

  await Promise.all(runners);
  return {
    samples,
    totalDurationMs: performance.now() - start,
  };
}

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export async function measureEndpointLoad(
  baseUrl: string,
  endpoints: EndpointSpec[],
  totalRequests: number,
  concurrency: number,
  fetcher: FetchLike = fetch
): Promise<{ overall: LoadSummary; byEndpoint: Record<string, LoadSummary> }> {
  const { samples, totalDurationMs } = await runLoadPool(totalRequests, concurrency, async (index) => {
    const spec = endpoints[index % endpoints.length];
    const url = `${baseUrl}${spec.path}`;
    const start = performance.now();
    try {
      const res = await fetcher(url, {
        method: spec.method ?? 'GET',
        headers: spec.headers,
      });
      const durationMs = performance.now() - start;
      const ok = spec.expectedStatuses.includes(res.status);
      return {
        endpoint: spec.name,
        status: res.status,
        durationMs,
        ok,
        ...(ok ? {} : { error: `Unexpected HTTP ${res.status}` }),
      };
    } catch (err: unknown) {
      const durationMs = performance.now() - start;
      return {
        endpoint: spec.name,
        status: null,
        durationMs,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  });

  const byEndpoint: Record<string, LoadSummary> = {};
  for (const spec of endpoints) {
    const subset = samples.filter((s) => s.endpoint === spec.name);
    byEndpoint[spec.name] = summarizeLoadResults(subset, totalDurationMs);
  }

  return {
    overall: summarizeLoadResults(samples, totalDurationMs),
    byEndpoint,
  };
}

export async function probeEndpointColdStart(
  baseUrl: string,
  warmCount = 3,
  fetcher: FetchLike = fetch
): Promise<ColdStartResult> {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const targetUrl = normalizedBase.endsWith('/health') ? normalizedBase : `${normalizedBase}/health`;

  const coldStart = performance.now();
  let coldStatus: number | null = null;
  let coldOk = false;
  try {
    const res = await fetcher(targetUrl);
    coldStatus = res.status;
    coldOk = res.ok;
  } catch {
    coldStatus = null;
    coldOk = false;
  }
  const coldMs = Math.round(performance.now() - coldStart);

  const warmDurationsMs: number[] = [];
  let warmErrorCount = 0;

  for (let i = 0; i < warmCount; i++) {
    const t0 = performance.now();
    try {
      const res = await fetcher(targetUrl);
      if (!res.ok) warmErrorCount += 1;
    } catch {
      warmErrorCount += 1;
    }
    warmDurationsMs.push(Math.round(performance.now() - t0));
  }

  const sortedWarm = [...warmDurationsMs].sort((a, b) => a - b);

  return {
    url: targetUrl,
    coldMs,
    coldStatus,
    coldOk,
    warmDurationsMs,
    warmP50Ms: calculatePercentile(sortedWarm, 50),
    warmP95Ms: calculatePercentile(sortedWarm, 95),
    warmErrorCount,
  };
}

export function summarizeFeedbackDurations(
  rows: Array<{ createdAt: Date; updatedAt: Date; sessionEndedAt?: Date | null }>,
  targetMs = 15000
): FeedbackTimingStats | null {
  const durations = rows
    .map((r) => {
      const startRef = r.sessionEndedAt ?? r.createdAt;
      return Math.round(r.updatedAt.getTime() - startRef.getTime());
    })
    .filter((ms) => Number.isFinite(ms) && ms >= 0 && ms <= MAX_PLAUSIBLE_FEEDBACK_MS);

  if (durations.length === 0) return null;

  const sorted = [...durations].sort((a, b) => a - b);
  const count = sorted.length;
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const p50Ms = calculatePercentile(sorted, 50);
  const p95Ms = calculatePercentile(sorted, 95);
  const underTargetCount = sorted.filter((v) => v <= targetMs).length;
  const underTargetPct = Number(((underTargetCount / count) * 100).toFixed(1));

  return {
    count,
    minMs: sorted[0],
    meanMs: Math.round(sum / count),
    p50Ms,
    p95Ms,
    maxMs: sorted[count - 1],
    targetMs,
    underTargetCount,
    underTargetPct,
    meetsNfr03: p95Ms <= targetMs && underTargetPct >= 95,
  };
}

export async function run() {
  const options = parsePerfArgs(process.argv.slice(2));
  const report: Record<string, unknown> = {
    generatedAt: new Date().toISOString(),
    options: {
      baseUrl: options.baseUrl,
      concurrency: options.concurrency,
      requests: options.requests,
      authenticated: Boolean(options.token),
    },
  };

  if (options.coldStartUrl) {
    const cold = await probeEndpointColdStart(options.coldStartUrl, options.warmCount);
    report.coldStart = cold;
  } else {
    const endpoints = buildEndpointMix(options.token);
    const load = await measureEndpointLoad(
      options.baseUrl,
      endpoints,
      options.requests,
      options.concurrency
    );
    report.apiLoad = load;
  }

  if (options.dbMetrics) {
    let prismaClient: any = null;
    try {
      const dbModule = await import('../src/db');
      prismaClient = dbModule.default;

      const [turns, readyFeedback] = await Promise.all([
        prismaClient.turn.findMany({
          where: { speaker: 'AI', latencyMs: { not: null } },
          orderBy: { createdAt: 'desc' },
          take: 100,
          select: { latencyMs: true },
        }),
        prismaClient.feedback.findMany({
          where: { status: 'ready' },
          orderBy: { updatedAt: 'desc' },
          take: 100,
          select: {
            createdAt: true,
            updatedAt: true,
            session: { select: { endedAt: true } },
          },
        }),
      ]);

      const latencies = (turns as Array<{ latencyMs: number | null }>)
        .map((t) => t.latencyMs)
        .filter((l): l is number => typeof l === 'number');

      report.voiceLatencyNfr01 = calculateLatencyStats(latencies, 5000);
      report.feedbackTimingNfr03 = summarizeFeedbackDurations(
        (readyFeedback as Array<{ createdAt: Date; updatedAt: Date; session: { endedAt: Date | null } }>).map(
          (f) => ({
            createdAt: f.createdAt,
            updatedAt: f.updatedAt,
            sessionEndedAt: f.session?.endedAt ?? null,
          })
        ),
        15000
      );
    } finally {
      if (prismaClient) {
        await prismaClient.$disconnect();
      }
    }
  }

  if (options.json) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log('\n======================================================');
  console.log('        AI INTERVIEWER PERFORMANCE & LATENCY (TS-9)   ');
  console.log('======================================================\n');

  if (report.coldStart) {
    const cold = report.coldStart as ColdStartResult;
    console.log(`Cold Start Probe (${cold.url}):`);
    console.log(`  Cold request : ${cold.coldMs} ms (HTTP ${cold.coldStatus ?? 'ERR'})`);
    console.log(
      `  Warm requests: [${cold.warmDurationsMs.join(', ')}] ms | p50 = ${cold.warmP50Ms} ms | p95 = ${cold.warmP95Ms} ms | errors = ${cold.warmErrorCount}\n`
    );
  }

  if (report.apiLoad) {
    const { overall, byEndpoint } = report.apiLoad as {
      overall: LoadSummary;
      byEndpoint: Record<string, LoadSummary>;
    };
    console.log(
      `API Concurrent Load (${options.concurrency} concurrent workers, ${overall.totalRequests} requests -> ${options.baseUrl}):`
    );
    console.log(
      `  Overall : p50 = ${overall.p50Ms} ms | p95 = ${overall.p95Ms} ms | max = ${overall.maxMs} ms | error rate = ${overall.errorRatePct}% (${overall.errorCount}/${overall.totalRequests}) | ${overall.rps} req/s`
    );
    for (const [name, s] of Object.entries(byEndpoint)) {
      console.log(
        `  - ${name.padEnd(32)}: p50 = ${String(s.p50Ms).padStart(4)} ms | p95 = ${String(s.p95Ms).padStart(4)} ms | err = ${s.errorRatePct}%`
      );
    }
    console.log('');
  }

  if (options.dbMetrics) {
    const nfr01 = report.voiceLatencyNfr01 as ReturnType<typeof calculateLatencyStats>;
    const nfr03 = report.feedbackTimingNfr03 as FeedbackTimingStats | null;
    console.log('Database Metrics:');
    if (nfr01) {
      console.log(
        `  Voice Latency (NFR-01, n=${nfr01.count}): p50 = ${nfr01.p50} ms | p95 = ${nfr01.p95} ms | <=5s: ${nfr01.underTargetPct}% | ${nfr01.meetsNfr01 ? 'PASS' : 'FAIL'}`
      );
    } else {
      console.log('  Voice Latency (NFR-01): no AI turns with latencyMs recorded');
    }
    if (nfr03) {
      console.log(
        `  Feedback Time (NFR-03, n=${nfr03.count}): p50 = ${nfr03.p50Ms} ms | p95 = ${nfr03.p95Ms} ms | <=15s: ${nfr03.underTargetPct}% | ${nfr03.meetsNfr03 ? 'PASS' : 'PARTIAL'}`
      );
    } else {
      console.log('  Feedback Time (NFR-03): no ready feedback rows recorded');
    }
    console.log('');
  }
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  (process.argv[1].endsWith('performance.ts') || process.argv[1].endsWith('performance.js'));

if (isDirectExecution) {
  run().catch((err) => {
    console.error('Performance test failed:', err);
    process.exit(1);
  });
}
