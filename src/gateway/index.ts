/**
 * The Agent Gateway: a single HTTP endpoint that verifies a capability
 * token, checks caveats, validates action parameters, executes the
 * action, and logs every decision for traceability — whether allowed
 * or denied.
 */

import { Router } from "express";
import { getAction } from "../actions/registry";
import { authorize } from "./verifyRequest";
import * as auditLog from "./auditLog";
import type { CapabilityToken } from "../types";

interface InvokeRequestBody {
  action: string;
  params: any;
  token: CapabilityToken;
}

export function gatewayRouter(): Router {
  const router = Router();

  router.post("/invoke", (req, res) => {
    const { action, params, token: capToken } = req.body as InvokeRequestBody;

    if (!action || typeof action !== "string") {
      res.status(400).json({ error: "invalid_request", reason: "missing or invalid 'action'" });
      return;
    }
    if (!capToken) {
      res.status(400).json({ error: "invalid_request", reason: "missing 'token'" });
      return;
    }

    const actionDef = getAction(action);
    if (!actionDef) {
      res.status(404).json({ error: "unknown_action" });
      return;
    }

    const decision = authorize({ token: capToken, action, params });

    // Record the decision BEFORE responding, so even denials that never
    // reach the handler are part of the traceable audit trail.
    auditLog.record({
      agentId: decision.agentId ?? capToken.agentId,
      action,
      decision: decision.allowed ? "allow" : "deny",
      reason: decision.reason,
    });

    if (!decision.allowed) {
      res.status(403).json({ error: "forbidden", reason: decision.reason });
      return;
    }

    const parsed = actionDef.paramsSchema.safeParse(params);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_params", issues: parsed.error.issues });
      return;
    }

    try {
      const result = actionDef.handler(parsed.data);
      res.status(200).json({
        result,
        meta: {
          action,
          agent: decision.agentId,
          resource_type: actionDef.resourceType,
        },
      });
    } catch (err) {
      res.status(500).json({
        error: "handler_error",
        reason: err instanceof Error ? err.message : "unknown error",
      });
    }
  });

  // Transparency endpoint: lets any client reconstruct the full
  // allow/deny decision trail after the fact.
  router.get("/audit", (_req, res) => {
    res.status(200).json(auditLog.list());
  });

  return router;
}
