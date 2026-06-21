/**
 * Mock GitHub-style handlers. Stands in for a real GitHub REST API
 * integration — same shape, so swapping this out later (per the README's
 * "natural next increments") means changing only this file, not the
 * registry, schemas, gateway, or trust tier.
 */

import * as fs from "fs";
import * as path from "path";

interface Repo {
  name: string;
  description: string;
}

interface Issue {
  id: number;
  repo: string;
  title: string;
  body: string;
  status: "open" | "closed";
}

interface PullRequest {
  id: number;
  repo: string;
  title: string;
  branch: string;
  status: "open" | "closed";
}

interface MockDb {
  repos: Repo[];
  issues: Issue[];
  prs: PullRequest[];
}

const DB_PATH = path.join(__dirname, "..", "..", "..", "data", "mock-db.json");

// Loaded once into memory on module load. Mutations (new issues/PRs) live
// only for the lifetime of the process — there is no persistence, by design
// for this MVP (see README "out of scope").
const db: MockDb = JSON.parse(fs.readFileSync(DB_PATH, "utf-8"));

let nextIssueId = 1;
let nextPrId = 1;

export function searchRepo(params: { query: string }): { repos: Repo[] } {
  const needle = params.query.toLowerCase();
  const matches = db.repos.filter(
    (repo) =>
      repo.name.toLowerCase().includes(needle) || repo.description.toLowerCase().includes(needle)
  );
  return { repos: matches };
}

export function createIssue(params: { repo: string; title: string; body: string }): Issue {
  const repoExists = db.repos.some((repo) => repo.name === params.repo);
  if (!repoExists) {
    throw new Error(`unknown repo: '${params.repo}'`);
  }

  const issue: Issue = {
    id: nextIssueId++,
    repo: params.repo,
    title: params.title,
    body: params.body,
    status: "open",
  };
  db.issues.push(issue);
  return issue;
}

export function openPr(params: { repo: string; title: string; branch: string }): PullRequest {
  const repoExists = db.repos.some((repo) => repo.name === params.repo);
  if (!repoExists) {
    throw new Error(`unknown repo: '${params.repo}'`);
  }

  const pr: PullRequest = {
    id: nextPrId++,
    repo: params.repo,
    title: params.title,
    branch: params.branch,
    status: "open",
  };
  db.prs.push(pr);
  return pr;
}
