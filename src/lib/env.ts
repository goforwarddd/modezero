import { env as workerEnv } from 'cloudflare:workers';

/** Reads a Cloudflare variable or secret (wrangler.jsonc vars, the dashboard, or .dev.vars locally). */
export function getEnv(name: string): string | undefined {
  const value = (workerEnv as Record<string, unknown> | undefined)?.[name];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}
