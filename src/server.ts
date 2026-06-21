/**
 * Server entrypoint. Wires together the Discovery tier (manifest router,
 * mounted at root so it serves /.well-known/agent-policy.json) and the
 * Gateway tier (mounted at /gateway).
 */

import express from "express";
import { manifestRouter } from "./manifest/agentPolicy";
import { gatewayRouter } from "./gateway/index";
import { trustRouter } from "./trust/trustRouter";

const app = express();
const PORT = 4000;

app.use(express.json());

app.use(manifestRouter());
app.use("/gateway", gatewayRouter());
app.use("/trust", trustRouter());

app.get("/", (_req, res) => {
  res.json({
    name: "agentic-web-mvp",
    description: "Minimal end-to-end demo of the four-tier agentic web compatibility layer.",
    endpoints: {
      manifest: "/.well-known/agent-policy.json",
      mint_root: "POST /trust/mint-root",
      attenuate: "POST /trust/attenuate",
      invoke: "POST /gateway/invoke",
      audit: "GET /gateway/audit",
    },
  });
});

app.listen(PORT, () => {
  console.log(`agentic-web-mvp server listening on http://localhost:${PORT}`);
  console.log(`  manifest: http://localhost:${PORT}/.well-known/agent-policy.json`);
  console.log(`  gateway:  http://localhost:${PORT}/gateway/invoke`);
  console.log(`  audit:    http://localhost:${PORT}/gateway/audit`);
});
