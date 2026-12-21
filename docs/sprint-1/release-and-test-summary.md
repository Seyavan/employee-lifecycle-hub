# Sprint 1 release evidence

**20 December 2026** · [Revision 294d51d](https://github.com/Seyavan/employee-lifecycle-hub/commit/294d51dc65b8a1d12befdbb50ecce10787a8ec95) · [Hub checks 6](https://github.com/Seyavan/employee-lifecycle-hub/actions/runs/50507554901)

The automated checks passed. The release decision still depends on the manual results and the version running on the host. 

## Which build was checked?

The local bundle label was `6c99db500f5e92da`. The [build script](https://github.com/Seyavan/employee-lifecycle-hub/blob/294d51dc65b8a1d12befdbb50ecce10787a8ec95/scripts/build.mjs#L34-L47) derives it from the package files, build script, source and UI. A workflow-only change may leave that label unchanged. Compare the deployment revision separately.

| Evidence | Scope |
| --- | --- |
| GitHub Actions | The type check, Node tests, Chromium installation, browser checks, Compose configuration and Docker web build succeeded. The job does not start the full hosted stack. |
| Isolated local run | Node 24.24.0 ran 52 tests with zero failures or skips. Chromium 141 completed 12 preview checks. The preview uses local sample data. |
| SLH-60 | TC001–TC222 are the planned manual cases. The automated totals above do not supply the manual outcomes. |
| SLH-61 | A live revision, service restart, persistent change and access from another network |

## SLH-40 · Sensitive decisions

The [freeze request test](https://github.com/Seyavan/employee-lifecycle-hub/blob/294d51dc65b8a1d12befdbb50ecce10787a8ec95/test/workflows.test.ts#L349-L360) rejects a duplicate request, a blank reason and an approval by the requester. IT rejects the request and the employee remains active. A second decision fails. In a [separate assignment change](https://github.com/Seyavan/employee-lifecycle-hub/blob/294d51dc65b8a1d12befdbb50ecce10787a8ec95/test/logic.test.ts#L60-L67), the pending request expires. Keep the actual results of TC133–TC141 with the manual register.

## Account scope in the local fixture

A separate local check reused the [server test setup](https://github.com/Seyavan/employee-lifecycle-hub/blob/294d51dc65b8a1d12befdbb50ecce10787a8ec95/test/server.test.ts#L20-L92) with a fresh sample for each identity and a simulated identity provider. The counts refer to the API response before pagination. They can change with the dataset. This check was run separately from the 52 repository tests.

| Identity | Local observation |
| --- | --- |
| HR and IT | Both received 12 directory entries. Only IT received simulator state. |
| Security and audit | Security entries omitted email and access lists. Audit had a log and the E104 directory entry contained only ID and name. |
| M1, M2 and M4 | M1 and M2 each saw six direct reports. M4 saw none. |
| E104 and E105 | Each response contained only that employee’s record. |
| Unmapped | The simulated callback returned HTTP 403. |

---

Evidence scope · Sprint 1 · [Source snapshot 294d51d](https://github.com/Seyavan/employee-lifecycle-hub/commit/294d51dc65b8a1d12befdbb50ecce10787a8ec95) · [Automated run 6](https://github.com/Seyavan/employee-lifecycle-hub/actions/runs/50507554901)
