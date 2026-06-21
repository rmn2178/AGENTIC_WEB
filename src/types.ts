/**
 * Shared types for the Agentic Web Compatibility Layer MVP.
 * No logic lives here — interfaces and type aliases only.
 */

import type { ZodSchema } from "zod";

/**
 * A single fine-grained constraint attached to a token block.
 *
 * - "path": glob-style restriction on a resource identifier param (e.g. params.repo)
 * - "max_amount": numeric ceiling on a params.amount field
 * - "max_calls": cap on how many times an action may be invoked under this token
 * - "expires_at": unix-ms timestamp after which the token (or this block) is invalid
 */
export interface Caveat {
  type: "path" | "max_calls" | "max_amount" | "expires_at";
  value: string | number;
}

/**
 * One link in the capability-token chain.
 *
 * blocks[0] is the root block, signed with the issuer's Ed25519 private key.
 * Every subsequent block is signed with HMAC-SHA256, keyed off the *signature*
 * of the previous block — this is what cryptographically chains the
 * delegations together (Macaroon/Biscuit-style caveat chaining).
 */
export interface TokenBlock {
  capabilities: string[];
  caveats: Caveat[];
  signature: string;
}

/**
 * The full token handed to / presented by an agent.
 *
 * agentId identifies whoever holds the *last* block in the chain (the most
 * attenuated identity). issuer identifies whoever minted the root block.
 */
export interface CapabilityToken {
  agentId: string;
  issuer: string;
  blocks: TokenBlock[];
}

/**
 * Result of verifying a token's signature chain and caveat structure.
 */
export interface TokenVerificationResult {
  valid: boolean;
  reason?: string;
  effectiveCapabilities?: string[];
  effectiveCaveats?: Caveat[];
}

/**
 * Result of an authorization decision for one specific action invocation.
 */
export interface AuthorizationResult {
  allowed: boolean;
  reason?: string;
  agentId?: string;
}

/**
 * Definition of one callable action exposed through the gateway.
 *
 * requiredCapability is the string that must appear in a token's effective
 * capability set for the action to be invocable. For this MVP it's always
 * the same as `name`, but they're kept distinct in the type because in a
 * real system one capability could gate several actions (or vice versa).
 */
export interface ActionDefinition {
  name: string;
  resourceType: string;
  paramsSchema: ZodSchema;
  outputSchema: ZodSchema;
  requiredCapability: string;
  handler: (params: any) => any;
}

/**
 * One row in the gateway's audit log. Every decision — allow or deny — is
 * recorded, which is what makes denials traceable after the fact.
 */
export interface AuditEntry {
  timestamp: number;
  agentId: string;
  action: string;
  decision: "allow" | "deny";
  reason?: string;
}
