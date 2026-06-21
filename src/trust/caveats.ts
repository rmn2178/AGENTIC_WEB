/**
 * Evaluates the fine-grained constraints ("caveats") attached to a
 * capability token's effective block. Caveats are the mechanism by which
 * a broad capability (e.g. "create_issue") gets narrowed to something safe
 * to delegate (e.g. "create_issue, but only on repos under openai/*").
 */

import type { Caveat, AuditEntry } from "../types";

export interface CaveatContext {
  action: string;
  params: any;
  tokenAgentId: string;
  auditLog: AuditEntry[];
}

export interface CaveatEvaluation {
  ok: boolean;
  reason?: string;
}

/**
 * Convert a simple glob pattern (only "*" is supported as a wildcard,
 * matching any sequence of characters) into a RegExp anchored at both ends.
 */
function globToRegExp(glob: string): RegExp {
  const escaped = glob
    .replace(/[.+^${}()|[\]\\]/g, "\\$&") // escape regex special chars except *
    .replace(/\*/g, ".*");
  return new RegExp(`^${escaped}$`);
}

/**
 * Evaluate a single caveat against the current invocation context.
 */
export function evaluateCaveat(caveat: Caveat, ctx: CaveatContext): CaveatEvaluation {
  switch (caveat.type) {
    case "path": {
      const repoParam = ctx.params?.repo;
      // This caveat only constrains actions that operate on a 'repo' param.
      // An action with no 'repo' param at all (e.g. transfer_funds) is
      // simply not something this caveat has an opinion about — it's the
      // capability check, not this caveat, that's responsible for
      // deciding which actions are reachable at all.
      if (repoParam === undefined) {
        return { ok: true };
      }
      if (typeof repoParam !== "string") {
        return {
          ok: false,
          reason: `caveat 'path' requires a string 'repo' param, got: ${JSON.stringify(repoParam)}`,
        };
      }
      const pattern = globToRegExp(String(caveat.value));
      if (!pattern.test(repoParam)) {
        return {
          ok: false,
          reason: `caveat 'path' violated: repo '${repoParam}' does not match allowed pattern '${caveat.value}'`,
        };
      }
      return { ok: true };
    }

    case "max_amount": {
      const amount = ctx.params?.amount;
      // Same reasoning as 'path' above: this caveat only has something to
      // say about actions that take an 'amount' param (e.g. transfer_funds).
      // It should not block actions it has no bearing on.
      if (amount === undefined) {
        return { ok: true };
      }
      if (typeof amount !== "number") {
        return {
          ok: false,
          reason: `caveat 'max_amount' requires a numeric 'amount' param, got: ${JSON.stringify(amount)}`,
        };
      }
      if (amount > Number(caveat.value)) {
        return {
          ok: false,
          reason: `caveat 'max_amount' violated: amount ${amount} exceeds limit ${caveat.value}`,
        };
      }
      return { ok: true };
    }

    case "max_calls": {
      const priorAllowCount = ctx.auditLog.filter(
        (entry) =>
          entry.agentId === ctx.tokenAgentId &&
          entry.action === ctx.action &&
          entry.decision === "allow"
      ).length;
      if (priorAllowCount >= Number(caveat.value)) {
        return {
          ok: false,
          reason: `caveat 'max_calls' violated: action '${ctx.action}' already invoked ${priorAllowCount} time(s), limit is ${caveat.value}`,
        };
      }
      return { ok: true };
    }

    case "expires_at": {
      const expiry = Number(caveat.value);
      if (Date.now() >= expiry) {
        return {
          ok: false,
          reason: `caveat 'expires_at' violated: token expired at ${new Date(expiry).toISOString()}`,
        };
      }
      return { ok: true };
    }

    default:
      // Exhaustiveness guard — if a new Caveat type is added without updating
      // this function, fail closed rather than silently allowing it through.
      return { ok: false, reason: `unknown caveat type: ${(caveat as Caveat).type}` };
  }
}

/**
 * Run every caveat in order, short-circuiting on the first failure.
 * Order matters only for which reason is reported first; all caveats are
 * still individually required to pass.
 */
export function evaluateAllCaveats(caveats: Caveat[], ctx: CaveatContext): CaveatEvaluation {
  for (const caveat of caveats) {
    const result = evaluateCaveat(caveat, ctx);
    if (!result.ok) {
      return result;
    }
  }
  return { ok: true };
}
