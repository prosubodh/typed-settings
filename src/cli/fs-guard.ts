import { writeFileSync, mkdirSync, chmodSync, lstatSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * True when `p` exists and is a symlink (via lstat, so a dangling link counts).
 * ENOENT reads as false — nothing to refuse.
 */
export function isSymlink(p: string): boolean {
  try {
    return lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}

/**
 * Writes `content` to `p` with `0o600` permissions (creating parent dirs).
 * Calls `chmodSync` after writing so overwrites also enforce `0o600`.
 */
export function writeGuardedFile(p: string, content: string): void {
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, content, { mode: 0o600 });
  try {
    // mode is ignored on Windows and on overwrites — repair best-effort.
    chmodSync(p, 0o600);
    /* v8 ignore next 3 -- chmod failure is best-effort (Windows/no-permission) */
  } catch {
    // Windows/no-permission: best effort
  }
}
