/**
 * Discovery tier: publishes a machine-readable manifest describing every
 * action an agent can call, its schema, and the trust mechanism required
 * to call it — at a well-known URL, the agentic-web analogue of
 * robots.txt / OpenAPI / .well-known discovery documents.
 */

import { Router } from "express";
import { zodToJsonSchema } from "zod-to-json-schema";
import { listActions } from "../actions/registry";
import { getPublicKeyBase64 } from "../trust/keys";

/**
 * Thin wrapper around zodToJsonSchema with an explicit `any` boundary.
 * ActionDefinition.paramsSchema is typed as the general `ZodSchema`
 * (rather than a specific concrete schema), and passing that generic type
 * straight into zodToJsonSchema's own generics causes TypeScript's type
 * instantiation to blow past its depth limit. Funneling the call through
 * an `any`-typed parameter sidesteps that without losing any real type
 * safety at the call site (the output is JSON Schema, used only for
 * serialization).
 */
function toJsonSchema(schema: any, name: string): Record<string, unknown> {
  return zodToJsonSchema(schema, name) as Record<string, unknown>;
}

export interface AgentManifest {
  version: string;
  domain: string;
  resources: string[];
  actions: Array<{
    name: string;
    resource_type: string;
    parameters: Record<string, unknown>;
    required_capability: string;
  }>;
  authentication: {
    type: "capability-token";
    issuer_public_key: string;
    token_format: "macaroon-chain-v1";
  };
  rate_limits: {
    default_max_calls_per_capability: number;
  };
}

export function buildManifest(): AgentManifest {
  const actions = listActions();

  const resources = Array.from(new Set(actions.map((action) => action.resourceType)));

  return {
    version: "0.1",
    domain: "demo.agentic-web.local",
    resources,
    actions: actions.map((action) => ({
      name: action.name,
      resource_type: action.resourceType,
      parameters: toJsonSchema(action.paramsSchema, action.name + "Params"),
      required_capability: action.requiredCapability,
    })),
    authentication: {
      type: "capability-token",
      issuer_public_key: getPublicKeyBase64(),
      token_format: "macaroon-chain-v1",
    },
    rate_limits: {
      default_max_calls_per_capability: 5,
    },
  };
}

export function manifestRouter(): Router {
  const router = Router();

  router.get("/.well-known/agent-policy.json", (_req, res) => {
    res.json(buildManifest());
  });

  return router;
}
