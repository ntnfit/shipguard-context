# Codegeist 2026 — Devpost Submission Copy (ShipGuard Context)

## Project Name
**ShipGuard Context**

## Links (Ready to Paste)
- **Public GitHub Repo:** https://github.com/ntnfit/shipguard-context
- **Atlassian Distribution Console (enable Sharing -> copy Installation Link):** https://developer.atlassian.com/console/myapps/479ce18c-b3b3-4661-97cb-2f9ae6d48b4b/manage/distribution

## Tagline (max 200 chars)
Decision-aware Release Readiness Engine for Jira — combining live Ship Confidence scoring, Rovo Release Advisor, Atlassian MCP tools, and Teamwork Graph deployment signals.

## Category & Bonus Prizes to Select on Devpost
- **Main Category**: Apps for Software Teams
- **Bonus Prizes**:
  - Best Agents - Rovo/Assignable agents
  - Best app with Atlassian MCP
  - Best apps with Teamwork Graph integration

---

## Inspiration
Every engineering team has experienced a Friday afternoon deploy that broke production—not because the code failed a unit test, but because critical **organizational context** was scattered: a linked Jira blocker was still open, an engineer had verbally called a HOLD, or a staging canary was already degraded.

AI coding agents and engineering teams both suffer from the same blind spot: they can reason about code, but they lack live organizational release context. We built **ShipGuard Context** to turn Atlassian's Teamwork Graph, Jira, Rovo, and MCP into an always-on pre-flight safety system so teams truly **build with context and ship with confidence**.

## What it does
1. **Live Ship Confidence Score (0–100) in Jira Issue Panel (`jira:issuePanel`)**:
   - Automatically evaluates every Jira issue across 6 dimensions: unresolved blocking dependencies, open sub-tasks, synced CI/CD & incident signals, release ownership, context completeness/staleness, and explicit GO/CAUTION/HOLD governance decisions.
   - Displays a transparent **GO / CAUTION / HOLD** verdict, 5-point Pre-Flight Checklist, exact score breakdown, and remediation steps.
   - Lets engineers record a structured Release Decision (`GO`, `CAUTION`, `HOLD`) with rationale in one click—persisted in Forge KVS and automatically posted as an ADF audit comment on the Jira issue.
2. **Project-Wide ShipGuard Release Hub (`jira:projectPage`)**:
   - Ranks all open project issues by highest release risk, shows aggregate GO/CAUTION/HOLD KPIs, and lets teams publish or seed live deployment/incident signals synced into Teamwork Graph.
3. **ShipGuard Release Advisor (`rovo:agent`)**:
   - Embedded Rovo Agent that engineers can ask in Jira or Rovo Chat: *"Is PROJ-42 safe to ship?"*, *"Show all blockers for PROJ"*, or *"Record a HOLD decision for PROJ-42 because staging latency spiked."*
4. **ShipGuard Context MCP Server (`rovo:mcp`)**:
   - Exposes all 4 Forge actions (`analyze-ship-readiness`, `find-context-blockers`, `log-release-decision`, `sync-external-signal`) as reusable MCP tools for Rovo Studio custom agents and MCP-compatible AI coding clients.
5. **Teamwork Graph Release Signals Connector (`graph:connector`)**:
   - Uses `@forge/teamwork-graph` (`graph.setObjects`) to ingest external CI/CD deployment and incident status signals as `atlassian:document` objects, making operational health searchable across Atlassian Search and Rovo.

## How we built it
- **Platform**: Atlassian Forge (`nodejs22.x`, native Forge UI Kit via `@forge/react`, `@forge/api`, `@forge/kvs`, `@forge/resolver`).
- **Rovo & MCP**: `rovo:agent`, `rovo:mcp`, and 4 typed `action` modules in `manifest.yml`.
- **Teamwork Graph**: `graph:connector` with `validateConnection`, `onConnectionChange`, and `@forge/teamwork-graph` document ingestion.
- **Quality**: Strict TypeScript (`tsc --noEmit`), full offline Forge manifest schema validation, and Vitest unit test suite covering scoring rules, Jira ADF normalization, and Teamwork Graph object generation.

## Challenges we ran into
- Designing a scoring model that is **transparent and non-noisy**: instead of a black-box LLM score, we built a deterministic multi-factor scoring engine with explicit point impacts and hard safety overrides (e.g., an active production incident or explicit HOLD decision always overrides the verdict to HOLD), while Rovo handles natural-language synthesis and workflow actions.
- Supporting zero-friction judge testing: we added a 1-click **"Load Demo Signals"** action in the Release Hub so judges can see Teamwork Graph signals immediately impact Jira issue confidence scores without configuring external CI/CD webhooks.

## 3-Minute Demo Video Script (YouTube, < 5 min)
- **0:00–0:30 — The Problem & Hook**: Show a Jira issue that looks "In Review" and ready to ship, but actually has an open blocker + degraded production signal. Introduce **ShipGuard Context**.
- **0:30–1:15 — Jira Issue Panel Live Demo**: Open the issue, expand ShipGuard Context panel, show the live Ship Confidence Score (e.g., 52/100 CAUTION), Pre-Flight Checklist, and exact risk factors + remediation steps. Record a `HOLD` decision with rationale -> show the score immediately drop to HOLD and the audit comment appear on Jira.
- **1:15–2:00 — ShipGuard Release Hub + Teamwork Graph**: Open the Jira Project Page -> click **Load Demo Signals** -> show the project-wide risk table and publish a new `incident` signal for `checkout-api` synced to Teamwork Graph.
- **2:00–2:45 — Rovo Agent & Atlassian MCP (`rovo:mcp`)**: Open Rovo Chat -> invoke **ShipGuard Release Advisor** -> ask *"Is PROJ-1 safe to ship?"* and *"Find all release blockers in PROJ"*. Briefly show `manifest.yml` (`rovo:mcp` + `graph:connector`) and how custom Rovo Studio / MCP agents can invoke the exact same 4 tools before merging.
- **2:45–3:00 — Wrap-up**: Recap how ShipGuard Context connects Jira, Rovo, MCP, and Teamwork Graph so teams ship with confidence.
