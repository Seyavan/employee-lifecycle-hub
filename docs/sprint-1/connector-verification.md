# Missing destinations in the Atlas-to-Nova move

What should E104 keep if the new team’s channel or project does not exist? The two simulator tests start from separate copies of the same employee. They give different answers because Slack also has general memberships.

| Check | Slack · SLH-27 | Jira · SLH-28 |
| --- | --- | --- |
| Test setup | Remove the simulated #nova destination. | Make NOV unavailable in the simulator. |
| After the move | #atlas is gone. #all and #engineering remain. | ATL is gone. The employee has no project role. |
| Failure detail | The reason mentions #nova and #atlas. | The reason mentions NOV and ATL. |
| After recovery | Retry Slack and #nova appears once alongside the two remaining memberships. | Retry Jira, then change the job to Reviewer. The final list contains only NOV · Reviewer. |

## Reading the two tests

[Slack · TC045–TC050](https://github.com/Seyavan/employee-lifecycle-hub/blob/294d51dc65b8a1d12befdbb50ecce10787a8ec95/test/workflows.test.ts#L168-L177) checks the exact membership list twice. That matters because adding #nova twice would still look correct in a simple check for the channel’s presence.

[Jira · TC051–TC057](https://github.com/Seyavan/employee-lifecycle-hub/blob/294d51dc65b8a1d12befdbb50ecce10787a8ec95/test/workflows.test.ts#L178-L188) checks the empty role list before retry and the final Reviewer role after the job change. It does not assert the intermediate role immediately after retry. A manual check should capture that moment separately.

## Verification scope

These checks covered the simulated Slack and Jira connectors
using the local test environment. No live Slack workspace or
Jira project was modified.

---

Sprint 1 · Local simulator checks · [Source snapshot 294d51d](https://github.com/Seyavan/employee-lifecycle-hub/commit/294d51dc65b8a1d12befdbb50ecce10787a8ec95) · [Automated run 6](https://github.com/Seyavan/employee-lifecycle-hub/actions/runs/50507554901)

The TC numbers identify related manual cases. Only recorded executions belong in the manual pass count.
