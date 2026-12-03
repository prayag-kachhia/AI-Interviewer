import { describe, it, expect, vi } from 'vitest';

vi.mock('../db', () => ({ default: {} }));

import {
  buildEndpointMix,
  measureEndpointLoad,
  parsePerfArgs,
  probeEndpointColdStart,
  runLoadPool,
  summarizeFeedbackDurations,
  summarizeLoadResults,
  type RequestSample,
} from '../../scripts/performance';

describe('Performance & Latency Script (TS-9, #355)', () => {
  describe('parsePerfArgs', () => {
    it('returns sensible defaults when no arguments are passed', () => {
      const opts = parsePerfArgs([]);
      expect(opts.concurrency).toBe(25);
      expect(opts.requests).toBe(200);
      expect(opts.warmCount).toBe(3);
      expect(opts.coldStartUrl).toBeNull();
      expect(opts.dbMetrics).toBe(false);
      expect(opts.json).toBe(false);
    });

    it('parses custom CLI flags and strips trailing slashes', () => {
      const opts = parsePerfArgs([
        '--base-url=http://127.0.0.1:4000/',
        '-c',
        '50',
        '--requests=300',
        '--cold-start',
        'https://example-api.run.app/',
        '--warm-count',
        '5',
        '--db-metrics',
        '--token',
        'jwt-123',
        '--json',
      ]);

      expect(opts).toEqual({
        baseUrl: 'http://127.0.0.1:4000',
        concurrency: 50,
        requests: 300,
        coldStartUrl: 'https://example-api.run.app',
        warmCount: 5,
        dbMetrics: true,
        token: 'jwt-123',
        json: true,
      });
    });
  });

  describe('buildEndpointMix', () => {
    it('uses expected 401 checks on protected routes when no token is provided', () => {
      const mix = buildEndpointMix(null);
      expect(mix[0]).toMatchObject({ path: '/health', expectedStatuses: [200] });
      expect(mix.slice(1).every((e) => e.expectedStatuses.includes(401))).toBe(true);
    });

    it('attaches Bearer Authorization header and expects 200 on core routes when token is provided', () => {
      const mix = buildEndpointMix('secret-jwt');
      const sessions = mix.find((e) => e.path === '/api/sessions');
      expect(sessions?.headers).toEqual({ Authorization: 'Bearer secret-jwt' });
      expect(sessions?.expectedStatuses).toEqual([200]);
      const resume = mix.find((e) => e.path === '/api/resume/latest');
      expect(resume?.headers).toEqual({ Authorization: 'Bearer secret-jwt' });
    });
  });

  describe('summarizeLoadResults', () => {
    it('handles empty samples cleanly', () => {
      expect(summarizeLoadResults([], 0)).toEqual({
        totalRequests: 0,
        successCount: 0,
        errorCount: 0,
        errorRatePct: 0,
        totalDurationMs: 0,
        rps: 0,
        minMs: 0,
        meanMs: 0,
        p50Ms: 0,
        p95Ms: 0,
        maxMs: 0,
      });
    });

    it('computes p50, p95, error rate, and throughput accurately', () => {
      const samples: RequestSample[] = Array.from({ length: 20 }, (_, i) => ({
        endpoint: 'GET /health',
        status: i === 19 ? 500 : 200,
        durationMs: (i + 1) * 10,
        ok: i !== 19,
      }));

      const summary = summarizeLoadResults(samples, 500);
      expect(summary.totalRequests).toBe(20);
      expect(summary.successCount).toBe(19);
      expect(summary.errorCount).toBe(1);
      expect(summary.errorRatePct).toBe(5);
      expect(summary.minMs).toBe(10);
      expect(summary.maxMs).toBe(200);
      expect(summary.p50Ms).toBe(100);
      expect(summary.p95Ms).toBe(190);
      expect(summary.rps).toBe(40);
    });
  });

  describe('runLoadPool & measureEndpointLoad', () => {
    it('enforces max concurrency and completes every request', async () => {
      let active = 0;
      let peakActive = 0;

      const { samples } = await runLoadPool(18, 4, async (index) => {
        active += 1;
        peakActive = Math.max(peakActive, active);
        await new Promise((resolve) => setTimeout(resolve, 2));
        active -= 1;
        return { endpoint: 'test', status: 200, durationMs: index + 1, ok: true };
      });

      expect(samples).toHaveLength(18);
      expect(peakActive).toBeLessThanOrEqual(4);
      expect(peakActive).toBeGreaterThan(1);
    });

    it('records network failures and unexpected HTTP 5xx statuses as errors', async () => {
      let calls = 0;
      const mockFetch = vi.fn(async () => {
        calls += 1;
        if (calls === 2) throw new Error('ECONNREFUSED');
        if (calls === 4) return new Response('fail', { status: 503 });
        return new Response('ok', { status: 200 });
      });

      const endpoints = [{ name: 'GET /health', path: '/health', expectedStatuses: [200] }];
      const { overall } = await measureEndpointLoad('http://localhost:3000', endpoints, 5, 2, mockFetch);

      expect(overall.totalRequests).toBe(5);
      expect(overall.successCount).toBe(3);
      expect(overall.errorCount).toBe(2);
      expect(overall.errorRatePct).toBe(40);
    });
  });

  describe('probeEndpointColdStart', () => {
    it('probes /health once cold and N warm requests', async () => {
      const mockFetch = vi.fn(async (url) => {
        expect(url).toBe('https://ai-interviewer-api.run.app/health');
        return new Response('ok', { status: 200 });
      });

      const res = await probeEndpointColdStart('https://ai-interviewer-api.run.app/', 3, mockFetch);
      expect(mockFetch).toHaveBeenCalledTimes(4);
      expect(res.coldStatus).toBe(200);
      expect(res.coldOk).toBe(true);
      expect(res.warmDurationsMs).toHaveLength(3);
      expect(res.warmErrorCount).toBe(0);
    });
  });

  describe('summarizeFeedbackDurations (NFR-03)', () => {
    it('computes p50/p95 and flags meetsNfr03 when >= 95% complete within 15 s', () => {
      const base = new Date('2026-12-01T10:00:00.000Z').getTime();
      const rows = Array.from({ length: 20 }, (_, i) => ({
        createdAt: new Date(base),
        sessionEndedAt: new Date(base),
        updatedAt: new Date(base + (i + 1) * 500), // 500 ms .. 10,000 ms
      }));

      const stats = summarizeFeedbackDurations(rows, 15000);
      expect(stats).not.toBeNull();
      expect(stats?.count).toBe(20);
      expect(stats?.p50Ms).toBe(5000);
      expect(stats?.p95Ms).toBe(9500);
      expect(stats?.underTargetPct).toBe(100);
      expect(stats?.meetsNfr03).toBe(true);
    });

    it('marks meetsNfr03 false when p95 > 15 s and filters negative/implausible durations', () => {
      const base = new Date('2026-12-01T10:00:00.000Z').getTime();
      const rows = [
        { createdAt: new Date(base), sessionEndedAt: new Date(base + 1000), updatedAt: new Date(base) }, // invalid negative
        { createdAt: new Date(base), sessionEndedAt: new Date(base), updatedAt: new Date(base + 10_000) },
        { createdAt: new Date(base), sessionEndedAt: new Date(base), updatedAt: new Date(base + 22_000) },
      ];

      const stats = summarizeFeedbackDurations(rows, 15000);
      expect(stats?.count).toBe(2);
      expect(stats?.p95Ms).toBe(22000);
      expect(stats?.underTargetPct).toBe(50);
      expect(stats?.meetsNfr03).toBe(false);
    });
  });
});
