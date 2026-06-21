/**
 * In-memory, append-only audit log. Every gateway decision — allow or
 * deny — is recorded here, which is what makes denials traceable after
 * the fact (the core "fails traceably" property of the system).
 *
 * In-memory only, by design for this MVP: it resets on restart. A
 * production version would persist this to durable, queryable storage.
 */

import type { AuditEntry } from "../types";

const log: AuditEntry[] = [];

export function record(entry: Omit<AuditEntry, "timestamp">): void {
  log.push({ ...entry, timestamp: Date.now() });
}

export function list(): AuditEntry[] {
  return [...log];
}
