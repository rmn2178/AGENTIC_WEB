/**
 * Structured params/output schemas for every action exposed through the
 * gateway. These replace the "HTML form" surface a human-facing site would
 * use — an agent calling these actions gets a typed, validated contract
 * instead of having to parse a web page.
 */

import { z } from "zod";

// ---- search_repo ----------------------------------------------------------

export const searchRepoParams = z.object({
  query: z.string().min(1, "query must not be empty"),
});

export const searchRepoOutput = z.object({
  repos: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
    })
  ),
});

// ---- create_issue ----------------------------------------------------------

export const createIssueParams = z.object({
  repo: z.string().min(1),
  title: z.string().min(1),
  body: z.string(),
});

export const createIssueOutput = z.object({
  id: z.number(),
  repo: z.string(),
  title: z.string(),
  status: z.literal("open"),
});

// ---- open_pr ----------------------------------------------------------

export const openPrParams = z.object({
  repo: z.string().min(1),
  title: z.string().min(1),
  branch: z.string().min(1),
});

export const openPrOutput = z.object({
  id: z.number(),
  repo: z.string(),
  status: z.literal("open"),
});

// ---- transfer_funds ----------------------------------------------------------

export const transferFundsParams = z.object({
  amount: z.number().positive(),
  to: z.string().min(1),
});

export const transferFundsOutput = z.object({
  confirmationId: z.string(),
  amount: z.number(),
  to: z.string(),
  status: z.literal("completed"),
});
