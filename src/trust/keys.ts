/**
 * Root cryptographic identity for the token-issuing authority.
 *
 * NOTE ON PRODUCTION USE: this module generates a fresh Ed25519 keypair
 * every time the process starts, and holds it only in memory. That is fine
 * for a learning MVP where a single demo run mints and verifies tokens
 * within one process lifetime, but it means:
 *   - restarting the server invalidates every previously issued root token
 *   - there is no key rotation, revocation, or multi-issuer support
 * A production version would load the private key from a persisted,
 * access-controlled key store (or HSM/KMS) instead of regenerating it here,
 * and would publish the public key under a stable identifier so verifiers
 * don't need to trust "whatever key happens to be in memory right now".
 */

import { generateKeyPairSync, sign, verify, KeyObject } from "crypto";

interface Ed25519KeyPair {
  publicKey: KeyObject;
  privateKey: KeyObject;
}

const { publicKey, privateKey }: Ed25519KeyPair = generateKeyPairSync("ed25519");

/**
 * Sign a canonicalized payload with the root Ed25519 private key.
 * Returns the signature as a base64 string.
 */
export function signRoot(payloadBytes: Buffer): string {
  const signature = sign(null, payloadBytes, privateKey);
  return signature.toString("base64");
}

/**
 * Verify a payload against a base64-encoded Ed25519 signature using the
 * root public key. Returns false on any malformed input rather than
 * throwing, so callers can treat verification failures uniformly.
 */
export function verifyRoot(payloadBytes: Buffer, sigBase64: string): boolean {
  try {
    const signatureBytes = Buffer.from(sigBase64, "base64");
    return verify(null, payloadBytes, publicKey, signatureBytes);
  } catch {
    return false;
  }
}

/**
 * Export the root public key as a base64 DER (SPKI) string so it can be
 * published in the discovery manifest for offline verification by any
 * third party that trusts this issuer.
 */
export function getPublicKeyBase64(): string {
  return publicKey.export({ type: "spki", format: "der" }).toString("base64");
}
