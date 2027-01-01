<h1 align="center">Employee Lifecycle Hub</h1>

<p align="center">
  HR records a hire, transfer or exit once. The hub updates access in four tools.<br>
  We simulate Google Workspace, Slack, Jira and GitHub, so no real accounts change.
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

## Run locally

Use Node.js 24.12.0 or later.

```sh
git clone https://github.com/Seyavan/employee-lifecycle-hub.git
cd employee-lifecycle-hub
npm ci
npm run preview
```

Open [127.0.0.1:4173](http://127.0.0.1:4173). The preview saves sample records in your browser.
The hosted app uses Keycloak for sign-in and PostgreSQL for storage.

## What if GitHub is offline?

In the demo, an intern's contract has ended. GitHub was offline when IT approved her exit.

Open **Local test**, choose **Change test account** and select **Ishaan Fernando** (IT administrator).

| Action | Confirmed | What happens |
| --- | :---: | --- |
| **View event** | 3 of 4 | The intern still has read access to `surge/atlas`. |
| **Restore GitHub** | 3 of 4 | GitHub is online, but the removal is still pending. |
| **Retry GitHub** | 4 of 4 | GitHub removes her access. The other tools stay at one attempt. |

<details>
<summary>Run the checks</summary>

```sh
npm run check
npm test
npx playwright-core install chromium
npm run test:browser
```

</details>

## Group 3

We built this for COMP50074 (Professional Practice and Project Management) using Surge Global's Scenario 04.

| [Seyavan Yathavan](https://github.com/Seyavan) | [Samson Paheeradan](https://github.com/CB016145) | [Nuhaz Noor](https://github.com/nuhaznoor2007-netizen) | [Aaqil Salman](https://github.com/Aaqilsal) |
| :---: | :---: | :---: | :---: |
| CB016320 | CB016145 | CB016194 | CB015796 |
