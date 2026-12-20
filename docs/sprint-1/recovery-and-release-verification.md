# A healthy connector can still have a pending removal

The quickest way to spot this is to watch the count after GitHub comes back. It still reads **3 of 4**. The fourth confirmation arrives when IT retries the outstanding removal.

## SLH-34 · Retry only the failed tool

| Point in the E114 test | What changed |
| --- | --- |
| Initial exit | Three tools confirmed. HR cannot perform the IT retry. |
| Retry during the outage | GitHub still owes a confirmation. |
| Connection restored | The count remains at three. |
| IT retries again | All four confirm. The attempts across the four tools are 1, 1, 1 and 3. |
| Someone tries the completed action | The engine rejects it. |

See the [retry assertions](https://github.com/Seyavan/employee-lifecycle-hub/blob/294d51dc65b8a1d12befdbb50ecce10787a8ec95/test/logic.test.ts#L39-L59) and the [local browser sequence](https://github.com/Seyavan/employee-lifecycle-hub/blob/294d51dc65b8a1d12befdbb50ecce10787a8ec95/scripts/browser-check.mjs#L86-L97). TC089–TC095 include follow-up work. The E114 example alone does not establish the E104 restart and second-session behaviour.

## What an employee sees while IT waits

In [SLH-47](https://github.com/Seyavan/employee-lifecycle-hub/blob/294d51dc65b8a1d12befdbb50ecce10787a8ec95/test/workflows.test.ts#L444-L455), a move to Design on Nova leaves GitHub pending. E104 sees an empty GitHub access list. The old Atlas link cannot be used through that list. The browser check also [opens a mailbox](https://github.com/Seyavan/employee-lifecycle-hub/blob/294d51dc65b8a1d12befdbb50ecce10787a8ec95/scripts/browser-check.mjs#L98-L102). Checking all four hosted destinations and the frozen session remains part of TC196–TC205.

## Where to look if the result seems wrong

- **SLH-41 · TC142–TC149.** [Freeze and restore](https://github.com/Seyavan/employee-lifecycle-hub/blob/294d51dc65b8a1d12befdbb50ecce10787a8ec95/test/workflows.test.ts#L361-L371) shows that a rejected restoration keeps access blocked. After approval the employee has ordinary Atlas read access.
- **SLH-45 · TC182–TC189.** [History](https://github.com/Seyavan/employee-lifecycle-hub/blob/294d51dc65b8a1d12befdbb50ecce10787a8ec95/test/workflows.test.ts#L406-L420) keeps the previous confirmed grant visible to an auditor while removal is pending. That explains why the audit record and the employee link can differ. Once the receipt arrives, history shows no grant.
- **SLH-48 · TC206–TC212.** The [Slack discrepancy test](https://github.com/Seyavan/employee-lifecycle-hub/blob/294d51dc65b8a1d12befdbb50ecce10787a8ec95/test/workflows.test.ts#L456-L473) leaves an unknown employee unmatched. The correction stays pending through the outage, then closes after retry. Replaying the report adds no further event.

---

Sprint 1 · Local simulator checks · [Source snapshot 294d51d](https://github.com/Seyavan/employee-lifecycle-hub/commit/294d51dc65b8a1d12befdbb50ecce10787a8ec95) · [Automated run 6](https://github.com/Seyavan/employee-lifecycle-hub/actions/runs/50507554901)

The TC numbers identify related manual cases. Only recorded executions belong in the manual pass count.
