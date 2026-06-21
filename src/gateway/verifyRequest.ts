/**
 * Enforcement logic: given a token, an action, and its params, decide
 * whether the call is allowed. This is the single choke point through
 * which every invocation must pass — it ties together token-chain
 * verification (trust tier) and caveat evaluation (also trust tier) into
 * one authorization decision for the gateway to act on.
 */

import * as token from "../trust/token";
import { evaluateAllCaveats } from "../trust/caveats";
import * as auditLog from "./auditLog";
import type { AuthorizationResult, CapabilityToken } from "../types";

export interface AuthorizeRequest {
  token: CapabilityToken;
  action: string;
  params: any;
}

export function authorize(request: AuthorizeRequest): AuthorizationResult {
  const { token: capToken, action, params } = request;

  const verification = token.verify(capToken);
  if (!verification.valid) {
    return { allowed: false, reason: verification.reason };
  }

  const effectiveCapabilities = verification.effectiveCapabilities ?? [];
  if (!effectiveCapabilities.includes(action)) {
    return {
      allowed: false,
      reason: `capability '${action}' not present in token`,
      agentId: capToken.agentId,
    };
  }

  const caveatResult = evaluateAllCaveats(verification.effectiveCaveats ?? [], {
    action,
    params,
    tokenAgentId: capToken.agentId,
    auditLog: auditLog.list(),
  });

  if (!caveatResult.ok) {
    return { allowed: false, reason: caveatResult.reason, agentId: capToken.agentId };
  }

  return { allowed: true, agentId: capToken.agentId };
}
