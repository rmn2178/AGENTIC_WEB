/**
 * Core trust mechanism: minting root capability tokens, attenuating them
 * into narrower delegated tokens, and verifying the full signature chain.
 *
 * Design (Macaroon/Biscuit-style chained caveats):
 *   - blocks[0] is signed with the issuer's Ed25519 private key.
 *   - blocks[i] (i > 0) is signed with HMAC-SHA256, keyed off the raw bytes
 *     of blocks[i-1].signature. This chains each delegation cryptographically
 *     to its parent: you cannot forge or splice a block without knowing the
 *     exact signature bytes of the block before it.
 *   - Attenuation can only ever narrow the capability set, never widen it.
 *     This is enforced both at mint time (attenuate() throws) and again at
 *     verify time (defense in depth, in case some code path ever
 *     constructs a token chain without going through attenuate()).
 */

import { createHmac, timingSafeEqual } from "crypto";
import { signRoot, verifyRoot } from "./keys";
import type { Caveat, CapabilityToken, TokenBlock, TokenVerificationResult } from "../types";

const ROOT_ISSUER = "root-issuer";

/**
 * Deterministically serialize an object to JSON with all object keys
 * sorted recursively, so the same logical content always produces the
 * same byte sequence to sign/verify — independent of key insertion order.
 */
export function canonicalize(obj: unknown): Buffer {
  return Buffer.from(JSON.stringify(sortKeysDeep(obj)));
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (value !== null && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = sortKeysDeep((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

interface MintRootOptions {
  agentId: string;
  capabilities: string[];
  caveats: Caveat[];
  ttlSeconds: number;
}

/**
 * Mint a brand-new root capability token, signed with the issuer's
 * Ed25519 key. An `expires_at` caveat is always injected based on
 * ttlSeconds, so every root token has a hard lifetime even if the caller
 * forgets to specify one explicitly.
 */
export function mintRoot(options: MintRootOptions): CapabilityToken {
  const { agentId, capabilities, caveats, ttlSeconds } = options;

  const expiresAt = Date.now() + ttlSeconds * 1000;
  const allCaveats: Caveat[] = [...caveats, { type: "expires_at", value: expiresAt }];

  const blockWithoutSignature = {
    capabilities,
    caveats: allCaveats,
  };

  const signature = signRoot(canonicalize(blockWithoutSignature));

  const rootBlock: TokenBlock = {
    capabilities,
    caveats: allCaveats,
    signature,
  };

  return {
    agentId,
    issuer: ROOT_ISSUER,
    blocks: [rootBlock],
  };
}

interface AttenuateOptions {
  agentId: string;
  capabilities: string[];
  caveats: Caveat[];
}

/**
 * Produce a new, more restricted token derived from a parent token.
 *
 * The new block's capability set MUST be a subset of the parent's last
 * block's capability set — this function throws if the caller tries to
 * add anything new. Caveats are purely additive (the new block's caveats
 * are layered on top of, not instead of, the parent's — the union is
 * computed at verify time), so a delegatee can only ever end up more
 * constrained than its delegator, never less.
 */
export function attenuate(parentToken: CapabilityToken, options: AttenuateOptions): CapabilityToken {
  const { agentId, capabilities, caveats } = options;

  const parentBlock = parentToken.blocks.at(-1);
  if (!parentBlock) {
    throw new Error("cannot attenuate a token with no blocks");
  }

  const parentCapabilitySet = new Set(parentBlock.capabilities);
  const widened = capabilities.filter((cap) => !parentCapabilitySet.has(cap));
  if (widened.length > 0) {
    throw new Error(
      `attenuation may only narrow capabilities, never widen them. ` +
        `Attempted to add capabilities not present in parent token: ${widened.join(", ")}`
    );
  }

  const newBlockWithoutSignature = {
    capabilities,
    caveats,
  };

  const parentSignatureKey = Buffer.from(parentBlock.signature, "base64");
  const signature = createHmac("sha256", parentSignatureKey)
    .update(canonicalize(newBlockWithoutSignature))
    .digest("base64");

  const newBlock: TokenBlock = {
    capabilities,
    caveats,
    signature,
  };

  return {
    agentId,
    issuer: parentToken.issuer,
    blocks: [...parentToken.blocks, newBlock],
  };
}

/**
 * Verify the full signature chain of a token and compute its effective
 * capabilities (the last block's capability set — since each step can
 * only shrink, the last block is authoritative) and effective caveats
 * (the union of every caveat across every block in the chain, since all
 * of them must hold simultaneously).
 */
export function verify(token: CapabilityToken): TokenVerificationResult {
  if (!token.blocks || token.blocks.length === 0) {
    return { valid: false, reason: "token has no blocks" };
  }

  const rootBlock = token.blocks[0];
  const rootPayload = canonicalize({
    capabilities: rootBlock.capabilities,
    caveats: rootBlock.caveats,
  });

  if (!verifyRoot(rootPayload, rootBlock.signature)) {
    return { valid: false, reason: "root block signature is invalid" };
  }

  // Walk the chain, recomputing each HMAC link and re-checking the
  // monotonic-narrowing property block by block (defense in depth).
  for (let i = 1; i < token.blocks.length; i++) {
    const prevBlock = token.blocks[i - 1];
    const currentBlock = token.blocks[i];

    const expectedSignature = createHmac("sha256", Buffer.from(prevBlock.signature, "base64"))
      .update(
        canonicalize({
          capabilities: currentBlock.capabilities,
          caveats: currentBlock.caveats,
        })
      )
      .digest("base64");

    const actualBuf = Buffer.from(currentBlock.signature, "base64");
    const expectedBuf = Buffer.from(expectedSignature, "base64");

    const signaturesMatch =
      actualBuf.length === expectedBuf.length && timingSafeEqual(actualBuf, expectedBuf);

    if (!signaturesMatch) {
      return { valid: false, reason: `block ${i} signature does not chain from block ${i - 1}` };
    }

    const prevCapabilitySet = new Set(prevBlock.capabilities);
    const widened = currentBlock.capabilities.filter((cap) => !prevCapabilitySet.has(cap));
    if (widened.length > 0) {
      return {
        valid: false,
        reason: `block ${i} illegally widens capabilities beyond block ${i - 1}: ${widened.join(", ")}`,
      };
    }
  }

  const lastBlock = token.blocks.at(-1)!;
  const effectiveCapabilities = lastBlock.capabilities;
  const effectiveCaveats = token.blocks.flatMap((block) => block.caveats);

  return {
    valid: true,
    effectiveCapabilities,
    effectiveCaveats,
  };
}
