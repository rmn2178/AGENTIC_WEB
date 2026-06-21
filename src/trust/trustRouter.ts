/**
 * Thin HTTP wrapper around the trust tier's mint/attenuate functions.
 *
 * This exists because signing keys must live in exactly one process: the
 * Ed25519 root private key in `trust/keys.ts` is generated once per
 * process and held only in memory (see that file's module comment). If
 * the demo client (a separate `node`/`ts-node` process from the server)
 * called `mintRoot()` directly, it would sign with its *own* in-memory
 * key — not the server's — and the server would then fail to verify it.
 *
 * Routing minting and attenuation through the server keeps all signing
 * key material in the one process that's supposed to hold it, which is
 * also the architecturally correct place for it: in a real deployment,
 * only the issuer (and whichever orchestrator it trusts to attenuate on
 * its behalf) should ever be able to produce a validly-signed block —
 * never an arbitrary client.
 */

import { Router } from "express";
import { mintRoot, attenuate } from "./token";
import type { CapabilityToken, Caveat } from "../types";

interface MintRootRequestBody {
  agentId: string;
  capabilities: string[];
  caveats: Caveat[];
  ttlSeconds: number;
}

interface AttenuateRequestBody {
  parentToken: CapabilityToken;
  agentId: string;
  capabilities: string[];
  caveats: Caveat[];
}

export function trustRouter(): Router {
  const router = Router();

  router.post("/mint-root", (req, res) => {
    const { agentId, capabilities, caveats, ttlSeconds } = req.body as MintRootRequestBody;

    if (!agentId || !Array.isArray(capabilities)) {
      res.status(400).json({
        error: "invalid_request",
        reason: "missing or invalid 'agentId' / 'capabilities'",
      });
      return;
    }

    try {
      const token = mintRoot({
        agentId,
        capabilities,
        caveats: caveats ?? [],
        ttlSeconds: ttlSeconds ?? 3600,
      });
      res.status(200).json({ token });
    } catch (err) {
      res.status(400).json({
        error: "mint_failed",
        reason: err instanceof Error ? err.message : "unknown error",
      });
    }
  });

  router.post("/attenuate", (req, res) => {
    const { parentToken, agentId, capabilities, caveats } = req.body as AttenuateRequestBody;

    if (!parentToken || !agentId || !Array.isArray(capabilities)) {
      res.status(400).json({
        error: "invalid_request",
        reason: "missing or invalid 'parentToken' / 'agentId' / 'capabilities'",
      });
      return;
    }

    try {
      const token = attenuate(parentToken, {
        agentId,
        capabilities,
        caveats: caveats ?? [],
      });
      res.status(200).json({ token });
    } catch (err) {
      // attenuate() throws if the caller tries to widen capabilities —
      // surface that as a client error, not a server crash.
      res.status(400).json({
        error: "attenuation_failed",
        reason: err instanceof Error ? err.message : "unknown error",
      });
    }
  });

  return router;
}
