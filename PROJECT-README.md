# Surge Lifecycle Hub

Group 3 · COMP50074 · Surge Global scenario 04

HR records a hire, transfer or exit once. The directory shows the employee's current status alongside the permissions each tool has confirmed. For example, an employee can be marked Exited while GitHub still reports a repository grant. IT retries that removal under the original event ID.

## Sprint 1

| Area | How it works |
| --- | --- |
| Sign-in | Keycloak authenticates test users through OpenID Connect. The server maps each subject to its Hub permissions. |
| Directory | Each confirmed change creates a numbered revision. HR can compare permissions before committing a move. |
| Delivery | PostgreSQL holds the employee, event, per-tool delivery records and audit history. Each simulator stores its own result for the event. |
| Decisions | A separate IT reviewer approves or rejects a freeze, restoration, termination or time-limited production request. |
| Monitoring | IT can inspect failures and retry a single tool. The background check handles overdue exits, production expiry and inactivity during notice. |
| Access | Managers see current direct reports. Employees can open their own confirmed resources. Auditors can reconstruct past permissions using tool receipts. |

The four workplace services are simulations. The prototype uses fictional records. It does not provision real company accounts or use SCIM.

## Implementation

The server uses Node.js 24, TypeScript, Express 5, PostgreSQL 16 and Keycloak. The browser uses ES modules, Material Web controls and CSS. Caddy handles HTTPS. The deployment has a single web process with in-memory sessions. Restarting it requires users to sign in again. The database persists in a separate volume.

The audit log links each entry to the previous entry and checks the saved length and final hash. It can detect accidental changes. A database owner could replace both the data and its checks, so it is unsuitable for regulated evidence storage.

The automated tests cover PB01 to PB28. The local preview is an isolated test client. Only the release bundle is served by the hosted application.

## Credits

The [Surge wordmark](https://surge.global/wp-content/uploads/2024/10/logo.svg) belongs to Surge Global. This is a university prototype. The build includes the licences for Inter Tight, Instrument Sans, Lucide, Material Web and Lit.

