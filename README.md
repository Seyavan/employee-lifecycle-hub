# Employee Lifecycle Hub

Event-driven access management service that automates employee onboarding, role changes, suspensions, and offboarding across workplace tools.

Built by Group 3 for COMP50074 (Professional Practice and Project Management) based on Scenario 04 from Surge Global.

## Overview

When HR updates an employee record in the central directory, the hub publishes a versioned JSON event. Connected adapters listen for those events to create, update, freeze, or revoke access across workplace tools, route sensitive actions for manager or IT approval, and write every change to an append-only audit log.

### Implemented modules

- **Master Employee Directory:** Manages permanent, intern, and contract profiles across lifecycle states (`Hired`, `Active`, `RoleChanged`, `TeamMoved`, `Suspended`, `Resigned`, `Exited`).
- **Event Dispatcher:** Publishes `v1` JSON payloads with idempotency keys to block duplicate account creation and a pending buffer to sequence out-of-order events.
- **Role Rules and Approval Queue:** Maps default tools and Slack channels by department and contract type, requiring manager or IT sign-off for terminations, production access, and investigation freezes.
- **SCIM 2.0 Connector Layer:** Connects live to Keycloak for user and group provisioning alongside database-backed simulators for Google Workspace, Slack (global, department, and project channels), Jira, GitHub, and client environment access lists.
- **Retry Console and Audit Log:** Stores failed deliveries in a dead-letter queue for manual replay, gives staff a read-only Employee Launchpad, and maintains a searchable compliance log.

## Tech stack

- **Runtime and Backend:** Node.js, TypeScript, Express 5
- **Frontend:** EJS, Tailwind CSS, Alpine.js
- **Database:** PostgreSQL
- **Identity and Provisioning:** Keycloak (OIDC SSO and SCIM 2.0)
- **Validation and Testing:** Zod, DOMPurify, Node.js Test Runner, Supertest

## Team members (Group 3)

- **[Seyavan Yathavan](https://github.com/Seyavan)** (CB016320)
- **[Samson Paheeradan](https://github.com/CB016145)** (CB016145)
- **[Nuhaz Noor](https://github.com/nuhaznoor2007-netizen)** (CB016194)
- **[Aaqil Salman](https://github.com/Aaqilsal)** (CB015796)

## Branch strategy

- `main`: Stable, demo-ready release branch
- `dev`: Integration branch for tested features
- `feat/SLH-1-employee-directory`: Master Employee Directory and lifecycle state machine
- `feat/SLH-2-event-dispatcher`: Event bus, SCIM 2.0 connectors, and tool simulators
- `docs/SLH-6-sprint1-artifacts`: User stories, Draw.io UML diagrams, and manual QA test logs

## Commit guidelines

Follow the [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) specification so commits link cleanly to Jira issues. Keep every line under 100 characters.

```text
<type>(<scope>): <subject>

<body>

<footer>
