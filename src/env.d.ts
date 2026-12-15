/// <reference types="astro/client" />

declare module 'cloudflare:workers' {
  export const env: Record<string, unknown>;
  /** Keeps the Worker going for this work after the answer has left. */
  export function waitUntil(promise: Promise<unknown>): void;
}
