# ShipGuard Context

> **Build with context. Ship with confidence.** — Decision-aware Release Readiness Engine for Jira, Rovo Agents, Atlassian MCP, and Teamwork Graph (Codegeist 2026).

## What ShipGuard Context Solves
Engineering teams rarely ship bugs because of a single line of code—they ship blindly because organizational context is fragmented across Jira blockers, incomplete sub-tasks, unwritten release decisions, and external CI/CD or incident signals.

**ShipGuard Context** unifies those signals directly inside Jira and exposes them to Rovo Agents, Atlassian MCP (`rovo:mcp`), and Atlassian's Teamwork Graph (`graph:connector`).

## Codegeist 2026 Categories & Bonus Tracks
- **Main Category**: Apps for Software Teams
- **Bonus — Best Agents (Rovo)**: `rovo:agent` (`shipguard-release-advisor`) + 4 `action` modules
- **Bonus — Best App with Atlassian MCP**: `rovo:mcp` (`shipguard-mcp`) exposing all 4 release-readiness tools to Rovo Studio & MCP clients
- **Bonus — Best Teamwork Graph Integration**: `graph:connector` (`shipguard-signals-connector`) ingesting external CI/CD & incident signals as `atlassian:document` objects via `@forge/teamwork-graph`

## Architecture
```
┌──────────────────────────────────────────────────────────────────────────┐
│                        Atlassian Cloud (Jira)                            │
│  ┌──────────────────────┐         ┌───────────────────────────────────┐  │
│  │ Jira Issue Panel     │         │ Jira Project Page                 │  │
│  │ (UI Kit @forge/react)│         │ ShipGuard Release Hub             │  │
│  └──────────┬───────────┘         └─────────────────┬─────────────────┘  │
│             └───────────────────┬───────────────────┘                    │
│                                 ▼                                        │
│  ┌────────────────────────────────────────────────────────────────────┐  │
│  │              Forge Backend (nodejs22.x + TypeScript)               │  │
│  │  • Ship Confidence Scoring Engine (0-100, GO / CAUTION / HOLD)     │  │
│  │  • Jira REST API v3 Client (issues, links, subtasks, ADF comments) │  │
│  │  • Forge KVS Storage (Release Decisions & Signal Cache)            │  │
│  └──────┬───────────────────────┬──────────────────────────┬──────────┘  │
│         │                       │                          │             │
│         ▼                       ▼                          ▼             │
│  ┌─────────────┐        ┌───────────────┐        ┌────────────────────┐  │
│  │ rovo:agent  │        │   rovo:mcp    │        │  graph:connector   │  │
│  │ ShipGuard   │        │ ShipGuard MCP │        │ Teamwork Graph SDK │  │
│  │ Advisor     │        │ (4 MCP tools) │        │ (atlassian:document│  │
│  └─────────────┘        └───────────────┘        └────────────────────┘  │
└──────────────────────────────────────────────────────────────────────────┘
```

## Quick Start & Deployment
```bash
npm install
npm run typecheck
npm test

# 1. Authenticate with Atlassian Forge
forge login

# 2. Register your unique Forge app ID (updates manifest.yml app.id)
forge register

# 3. Deploy & install to your Jira Cloud developer site
forge deploy
forge install --product jira

# 4. Generate shareable installation link for judges
forge settings set distribution enabled
```
