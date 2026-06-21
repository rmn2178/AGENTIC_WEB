/**
 * Central registry of every action exposed through the gateway.
 * This is the "Agent Adapter / Translation" tier: a fixed set of
 * structured, schema-validated actions instead of HTML forms.
 */

import type { ActionDefinition } from "../types";
import {
  searchRepoParams,
  searchRepoOutput,
  createIssueParams,
  createIssueOutput,
  openPrParams,
  openPrOutput,
  transferFundsParams,
  transferFundsOutput,
} from "./schemas";
import { searchRepo, createIssue, openPr } from "./handlers/github";
import { transferFunds } from "./handlers/treasury";

export const ACTIONS: Record<string, ActionDefinition> = {
  search_repo: {
    name: "search_repo",
    resourceType: "github_repo",
    paramsSchema: searchRepoParams,
    outputSchema: searchRepoOutput,
    requiredCapability: "search_repo",
    handler: searchRepo,
  },
  create_issue: {
    name: "create_issue",
    resourceType: "github_repo",
    paramsSchema: createIssueParams,
    outputSchema: createIssueOutput,
    requiredCapability: "create_issue",
    handler: createIssue,
  },
  open_pr: {
    name: "open_pr",
    resourceType: "github_repo",
    paramsSchema: openPrParams,
    outputSchema: openPrOutput,
    requiredCapability: "open_pr",
    handler: openPr,
  },
  transfer_funds: {
    name: "transfer_funds",
    resourceType: "treasury_account",
    paramsSchema: transferFundsParams,
    outputSchema: transferFundsOutput,
    requiredCapability: "transfer_funds",
    handler: transferFunds,
  },
};

export function getAction(name: string): ActionDefinition | undefined {
  return ACTIONS[name];
}

export function listActions(): ActionDefinition[] {
  return Object.values(ACTIONS);
}
