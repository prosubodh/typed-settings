import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { settings, ConfigError } from '../src/index.js';
import { watchSettings } from '../src/node.js';
import { hashicorpProvider } from '../src/vault/hashicorp.js';

describe('hardening4: security & observability', () => {
  it('hashicorpProvider rejects traversal, query, fragment, and backslash in path/mount', () => {
    for (const badPath of ['../sys/health', 'data/./app', 'data/app?token=1', 'data/app#frag', 'data\\app']) {
      expect(() => hashicorpProvider({ url: 'https://v.test', path: badPath })).toThrow(ConfigError);
    }
    expect(() => hashicorpProvider({ url: 'https://v.test', mount: '../sys', path: 'app' })).toThrow(ConfigError);
  });

  it('maskIfSecret scrubs URL-encoded secret values from validation errors', () => {
    const secret = 'p@ss:word/123';
    const encoded = encodeURIComponent(secret);
    const schema = z.object({
      apiPassword: z.string().refine(() => false, { message: `bad url https://u:${encoded}@db` }),
    });
    try {
      settings({ schema, sources: [{ map: { APIPASSWORD: secret } }], env: {}, expand: false, coerce: false } as never);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      const msg = (e as Error).message;
      expect(msg).not.toContain(secret);
      expect(msg).not.toContain(encoded);
      expect(msg).toContain('(redacted');
    }
  });

  it('watchSettings exposes lastError and lastReloadAt on WatchHandle', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ts-watch-obs-'));
    const envPath = join(dir, '.env');
    writeFileSync(envPath, 'PORT=3000\n');
    const schema = z.object({ port: z.coerce.number().int().positive() });
    const handle = watchSettings({ schema, sources: [envPath], env: {} });
    try {
      expect(handle.lastError).toBeNull();
      expect(typeof handle.lastReloadAt).toBe('number');
      const t0 = handle.lastReloadAt;
      writeFileSync(envPath, 'PORT=not-a-number\n');
      await handle.reload();
      expect(handle.lastError).toBeInstanceOf(ConfigError);
      expect(handle.lastReloadAt).toBeGreaterThanOrEqual(t0);
    } finally {
      await handle.dispose();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('ignores nullish entries in sources cleanly', () => {
    const schema = z.object({ port: z.coerce.number().default(3000) });
    const cfg = settings({ schema, sources: [null as never, { map: { PORT: '4000' } }], env: {} });
    expect(cfg.port).toBe(4000);
  });
});
