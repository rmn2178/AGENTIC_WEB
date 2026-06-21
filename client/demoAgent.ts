/**
 * Demo client: replays the exact scenario from the source architecture.
 *
 * A Treasury Agent's root token (which can move money AND touch GitHub)
 * gets attenuated by an Orchestrator Agent into a narrower token for a
 * Specialized Coding Agent — one that can search/file-issues/open-PRs on
 * GitHub but has had `transfer_funds` stripped out entirely. The coding
 * agent then tries to use that narrower token against the gateway:
 * GitHub actions succeed, the funds-transfer attempt is denied, and the
 * denial shows up in the audit log just like the successful calls do.
 *
 * Run the server first (`npm run dev`), then run this script
 * (`npm run demo`) in a second terminal.
 */

import type { CapabilityToken } from "../src/types";

const BASE_URL = "http://localhost:4000";

function section(title: string): void {
  console.log("\n" + "=".repeat(70));
  console.log(title);
  console.log("=".repeat(70));
}

function printToken(label: string, t: CapabilityToken): void {
  console.log(`${label}:`);
  console.log(`  agentId: ${t.agentId}`);
  console.log(`  issuer:  ${t.issuer}`);
  t.blocks.forEach((block, i) => {
    console.log(`  block[${i}]:`);
    console.log(`    capabilities: ${JSON.stringify(block.capabilities)}`);
    console.log(`    caveats:      ${JSON.stringify(block.caveats)}`);
    console.log(`    signature:    ${block.signature.slice(0, 24)}... (${block.signature.length} chars b64)`);
  });
}

async function invoke(action: string, params: any, token: CapabilityToken) {
  const response = await fetch(`${BASE_URL}/gateway/invoke`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, params, token }),
  });
  const body = await response.json();
  return { status: response.status, body };
}

/**
 * Ask the server (the only process holding the issuer's Ed25519 private
 * key) to mint a root token on our behalf. The "Treasury Agent" in this
 * demo doesn't hold any signing key itself — it just requests a token
 * from the issuer, the same way a real agent would.
 */
async function mintRootViaServer(params: {
  agentId: string;
  capabilities: string[];
  caveats: Array<{ type: string; value: string | number }>;
  ttlSeconds: number;
}): Promise<CapabilityToken> {
  const response = await fetch(`${BASE_URL}/trust/mint-root`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!response.ok) {
    const body = await response.json();
    throw new Error(`mint-root failed: HTTP ${response.status} ${JSON.stringify(body)}`);
  }
  const body = (await response.json()) as { token: CapabilityToken };
  return body.token;
}

/**
 * Ask the server to attenuate a parent token into a narrower child token.
 * Routing this through the server (rather than computing the HMAC chain
 * client-side) means the Orchestrator Agent in this demo is acting as a
 * client of the issuer's trust tier, exactly as it would in a real
 * deployment where the orchestrator is a separate, untrusted-with-keys
 * service.
 */
async function attenuateViaServer(params: {
  parentToken: CapabilityToken;
  agentId: string;
  capabilities: string[];
  caveats: Array<{ type: string; value: string | number }>;
}): Promise<CapabilityToken> {
  const response = await fetch(`${BASE_URL}/trust/attenuate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!response.ok) {
    const body = await response.json();
    throw new Error(`attenuate failed: HTTP ${response.status} ${JSON.stringify(body)}`);
  }
  const body = (await response.json()) as { token: CapabilityToken };
  return body.token;
}

async function main() {
  // ---- 1. Discovery -------------------------------------------------------
  section("1. DISCOVERY — fetching the agent policy manifest");

  const manifestResponse = await fetch(`${BASE_URL}/.well-known/agent-policy.json`);
  if (!manifestResponse.ok) {
    console.error(
      `Could not reach the server at ${BASE_URL}. Did you run 'npm run dev' in another terminal first?`
    );
    process.exit(1);
  }
  const manifest = (await manifestResponse.json()) as {
    domain: string;
    resources: string[];
    actions: Array<{ name: string; resource_type: string; required_capability: string }>;
    authentication: { token_format: string; issuer_public_key: string };
  };

  console.log(`Domain: ${manifest.domain}`);
  console.log(`Resources: ${manifest.resources.join(", ")}`);
  console.log("Discovered actions:");
  for (const action of manifest.actions) {
    console.log(`  - ${action.name} (resource: ${action.resource_type}, requires capability: '${action.required_capability}')`);
  }
  console.log(`Token format: ${manifest.authentication.token_format}`);
  console.log(`Issuer public key (truncated): ${manifest.authentication.issuer_public_key.slice(0, 32)}...`);

  // ---- 2. Root issuance ----------------------------------------------------
  section("2. ROOT ISSUANCE — minting a root token for the Treasury Agent");

  const treasuryRootToken = await mintRootViaServer({
    agentId: "treasury-agent",
    capabilities: ["transfer_funds", "search_repo", "create_issue", "open_pr"],
    caveats: [{ type: "max_amount", value: 1000 }],
    ttlSeconds: 3600,
  });

  printToken("Treasury root token", treasuryRootToken);

  // ---- 3. Attenuation ----------------------------------------------------
  section("3. ATTENUATION — Orchestrator narrows the token for a Specialized Coding Agent");

  const codingAgentToken = await attenuateViaServer({
    parentToken: treasuryRootToken,
    agentId: "specialized-coding-agent",
    capabilities: ["search_repo", "create_issue", "open_pr"],
    caveats: [{ type: "path", value: "openai/*" }],
  });

  printToken("Attenuated coding-agent token", codingAgentToken);
  console.log(
    "\nNote: 'transfer_funds' is no longer present anywhere in the last block's " +
      "capability list — it has been removed entirely, not merely constrained."
  );

  // ---- 4. Authorized call: search_repo --------------------------------------
  section("4. AUTHORIZED CALL — search_repo");

  const searchResult = await invoke("search_repo", { query: "openai" }, codingAgentToken);
  console.log(`HTTP ${searchResult.status}`);
  console.log(JSON.stringify(searchResult.body, null, 2));

  // ---- 5. Authorized call within the path caveat: create_issue -------------
  section("5. AUTHORIZED CALL (within path caveat) — create_issue on openai/openai-python");

  const issueResult = await invoke(
    "create_issue",
    {
      repo: "openai/openai-python",
      title: "Investigate flaky retry behavior",
      body: "Observed intermittent 500s under load; filing for triage.",
    },
    codingAgentToken
  );
  console.log(`HTTP ${issueResult.status}`);
  console.log(JSON.stringify(issueResult.body, null, 2));

  // ---- 6. Denied call: transfer_funds ---------------------------------------
  section("6. DENIED CALL — transfer_funds (capability was stripped during attenuation)");

  const transferResult = await invoke(
    "transfer_funds",
    { amount: 50, to: "vendor-acct-001" },
    codingAgentToken
  );
  console.log(`HTTP ${transferResult.status}`);
  console.log(JSON.stringify(transferResult.body, null, 2));

  // ---- 7. Audit trail --------------------------------------------------
  section("7. AUDIT TRAIL — full allow/deny decision log");

  const auditResponse = await fetch(`${BASE_URL}/gateway/audit`);
  const auditEntries = (await auditResponse.json()) as Array<{
    timestamp: number;
    agentId: string;
    action: string;
    decision: "allow" | "deny";
    reason?: string;
  }>;

  for (const entry of auditEntries) {
    const time = new Date(entry.timestamp).toISOString();
    const reasonSuffix = entry.reason ? ` — ${entry.reason}` : "";
    console.log(`  [${time}] agent=${entry.agentId} action=${entry.action} decision=${entry.decision}${reasonSuffix}`);
  }

  section("DEMO COMPLETE");
  console.log(
    "The coding agent successfully searched and filed an issue under its " +
      "delegated, path-scoped capabilities, and was traceably denied when " +
      "it attempted an action outside its attenuated token — exactly as " +
      "the audit trail above shows."
  );
}

main().catch((err) => {
  console.error("Demo script failed:", err);
  process.exit(1);
});
