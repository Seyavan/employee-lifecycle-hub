<h1 align="center">Employee Lifecycle Hub</h1>

<p align="center">
  The hub updates access to workplace tools when employees join, change roles or leave.
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/tandpfun/skill-icons/7f7e691e71aec64e8354bf697835e009d1ad80f8/icons/TypeScript.svg"
       alt="TypeScript" title="TypeScript" width="38" height="38">
  <img src="https://raw.githubusercontent.com/tandpfun/skill-icons/7f7e691e71aec64e8354bf697835e009d1ad80f8/icons/JavaScript.svg"
       alt="JavaScript" title="JavaScript" width="38" height="38">
  <img src="https://raw.githubusercontent.com/tandpfun/skill-icons/7f7e691e71aec64e8354bf697835e009d1ad80f8/icons/CSS.svg"
       alt="CSS" title="CSS" width="38" height="38">
  <img src="https://raw.githubusercontent.com/tandpfun/skill-icons/7f7e691e71aec64e8354bf697835e009d1ad80f8/icons/NodeJS-Dark.svg"
       alt="Node.js" title="Node.js" width="38" height="38">
  <img src="https://raw.githubusercontent.com/tandpfun/skill-icons/7f7e691e71aec64e8354bf697835e009d1ad80f8/icons/ExpressJS-Dark.svg"
       alt="Express" title="Express" width="38" height="38">
  <img src="https://raw.githubusercontent.com/tandpfun/skill-icons/7f7e691e71aec64e8354bf697835e009d1ad80f8/icons/PostgreSQL-Dark.svg"
       alt="PostgreSQL" title="PostgreSQL" width="38" height="38">
  <img src="https://raw.githubusercontent.com/tandpfun/skill-icons/7f7e691e71aec64e8354bf697835e009d1ad80f8/icons/Docker.svg"
       alt="Docker" title="Docker" width="38" height="38">
</p>

## Architecture

The [hosted app](compose.yaml) uses Keycloak for sign-in and PostgreSQL for storage.
The hub simulates Google Workspace, Slack, Jira and GitHub.

| Module | Responsibility |
| --- | --- |
| [Access rules](src/model.ts) | Set permissions by department, contract type, role and project. |
| [Approvals](src/engine.ts) | Require IT approval for terminations, account freezes and production access. |
| [Event delivery](src/delivery.ts) | Record each tool's response and retry failed updates individually. |
| [Access history](src/history.ts) | Reconstruct an employee's permissions at a given time. |

## Development

Requires Node.js 24.12.0 or later.

```sh
git clone https://github.com/Seyavan/employee-lifecycle-hub.git
cd employee-lifecycle-hub
npm ci
npm run preview
```

Open the URL printed in the terminal. The preview stores sample data in your browser.

<details>
<summary>Type checking and tests</summary>

```sh
npm run check
npm test
npx playwright-core install chromium
npm run test:browser
```

</details>

## Group 3

COMP50074, Professional Practice and Project Management<br>
Surge Global, Scenario 04

| [Seyavan Yathavan](https://github.com/Seyavan) | [Samson Paheeradan](https://github.com/CB016145) | [Nuhaz Noor](https://github.com/nuhaznoor2007-netizen) | [Aaqil Salman](https://github.com/Aaqilsal) |
| :---: | :---: | :---: | :---: |
| CB016320 | CB016145 | CB016194 | CB015796 |
