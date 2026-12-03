import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import express from 'express';

// db.ts builds the Prisma client at import time. Both the pg adapter and the generated
// client are replaced with recording fakes, so no connection is ever opened.
const { PrismaPgMock, PrismaClientMock, runWorkerMock } = vi.hoisted(() => ({
  PrismaPgMock: vi.fn(
    class {
      constructor(public options: unknown) {}
    }
  ),
  PrismaClientMock: vi.fn(
    class {
      constructor(public options: unknown) {}
    }
  ),
  runWorkerMock: vi.fn(),
}));

vi.mock('@prisma/adapter-pg', () => ({ PrismaPg: PrismaPgMock }));
vi.mock('../generated/prisma/client', () => ({ PrismaClient: PrismaClientMock }));
vi.mock('../worker', () => ({ runWorker: runWorkerMock }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({ auth: { getUser: vi.fn() } })),
}));

describe('db.ts: Prisma client construction', () => {
  beforeEach(() => {
    vi.resetModules();
    PrismaPgMock.mockClear();
    PrismaClientMock.mockClear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('builds one Prisma client on a pg adapter capped at 5 connections', async () => {
    vi.stubEnv('DATABASE_URL', 'postgresql://app:secret@localhost:5432/interview');

    const { default: prisma } = await import('../db');

    expect(PrismaPgMock).toHaveBeenCalledTimes(1);
    expect(PrismaPgMock).toHaveBeenCalledWith({
      connectionString: 'postgresql://app:secret@localhost:5432/interview',
      max: 5,
    });
    const adapter = PrismaPgMock.mock.instances[0];
    expect(PrismaClientMock).toHaveBeenCalledWith({ adapter });
    expect(prisma).toBe(PrismaClientMock.mock.instances[0]);
  });

  it.each([
    ['unset', undefined],
    ['empty', ''],
    ['whitespace only', '   '],
  ])('refuses to start when DATABASE_URL is %s', async (_label, value) => {
    vi.stubEnv('DATABASE_URL', value);

    await expect(import('../db')).rejects.toThrow('DATABASE_URL environment variable is required');
    expect(PrismaPgMock).not.toHaveBeenCalled();
    expect(PrismaClientMock).not.toHaveBeenCalled();
  });
});

describe('server.ts: process startup outside tests', () => {
  let listenSpy: ReturnType<typeof vi.spyOn>;
  let logSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.resetModules();
    runWorkerMock.mockClear();
    vi.stubEnv('DATABASE_URL', 'postgresql://app:secret@localhost:5432/interview');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('PORT', '4321');
    // express() copies `listen` from express.application when the app is created, so the
    // stub is in place before server.ts is imported. It never opens a socket.
    listenSpy = vi
      .spyOn(express.application, 'listen')
      .mockImplementation(function (this: unknown, ...args: unknown[]) {
        const callback = args.find((arg) => typeof arg === 'function') as (() => void) | undefined;
        callback?.();
        return { close: vi.fn() } as never;
      });
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    listenSpy.mockRestore();
    logSpy.mockRestore();
    vi.unstubAllEnvs();
  });

  it('listens on 0.0.0.0:PORT and starts the in-process job worker', async () => {
    vi.stubEnv('WORKER', '');

    const { default: app } = await import('../server');

    expect(listenSpy).toHaveBeenCalledTimes(1);
    expect(listenSpy).toHaveBeenCalledWith(4321, '0.0.0.0', expect.any(Function));
    expect(listenSpy.mock.contexts[0]).toBe(app);
    expect(logSpy).toHaveBeenCalledWith('Server is running on http://localhost:4321');
    expect(runWorkerMock).toHaveBeenCalledTimes(1);
    expect(runWorkerMock).toHaveBeenCalledWith(`api-${process.pid}`);
  });

  it('does not start the in-process worker when WORKER=off', async () => {
    vi.stubEnv('WORKER', 'off');

    await import('../server');

    expect(listenSpy).toHaveBeenCalledTimes(1);
    expect(runWorkerMock).not.toHaveBeenCalled();
  });

  it('neither listens nor starts a worker under NODE_ENV=test', async () => {
    vi.stubEnv('NODE_ENV', 'test');

    await import('../server');

    expect(listenSpy).not.toHaveBeenCalled();
    expect(runWorkerMock).not.toHaveBeenCalled();
  });
});
