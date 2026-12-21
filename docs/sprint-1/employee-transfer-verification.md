# What happens when a transfer arrives before the hire?

In the E104 test, GitHub receives revision 2 first. It records the missing revision and makes zero attempts to grant the new access. Meanwhile E105 gets a repository permission and E104 reaches the new Slack channel. A delay in one queue does not stop the whole transfer.

## Following the event

1. **SLH-31 · TC071–TC075.** [Replay the hire](https://github.com/Seyavan/employee-lifecycle-hub/blob/294d51dc65b8a1d12befdbb50ecce10787a8ec95/test/workflows.test.ts#L223-L232). Each tool returns its recorded result. Changing either the employee or the requested target creates a conflict. The original request still has one attempt per tool.
2. **SLH-32 · TC076–TC083.** [Release revision 1](https://github.com/Seyavan/employee-lifecycle-hub/blob/294d51dc65b8a1d12befdbb50ecce10787a8ec95/test/workflows.test.ts#L233-L259). GitHub finishes the waiting transfer and E104 ends up with Nova read access. In the freeze and termination cases, the later decision supersedes the waiting transfer. A late hire cannot restore access.
3. **SLH-36 · TC104–TC112.** [Move from Engineering to Design](https://github.com/Seyavan/employee-lifecycle-hub/blob/294d51dc65b8a1d12befdbb50ecce10787a8ec95/test/workflows.test.ts#L293-L306). The result contains Design and Nova Slack memberships, NOV Viewer and no GitHub grant. The previous production exception ends. This test covers a successful move.

The [embedded PostgreSQL test](https://github.com/Seyavan/employee-lifecycle-hub/blob/294d51dc65b8a1d12befdbb50ecce10787a8ec95/test/server.test.ts#L209-L259) reopens the store after Slack confirms delivery. A later copy uses the saved result. That covers store reinitialisation in a test process. A restart of the hosted worker still needs its own evidence.

## Related checks

| Jira and manual cases | What the automated check establishes |
| --- | --- |
| SLH-43 · TC162–TC169 | [Delayed exit](https://github.com/Seyavan/employee-lifecycle-hub/blob/294d51dc65b8a1d12befdbb50ecce10787a8ec95/test/workflows.test.ts#L384-L393) retains both the planned time and the processing time eight minutes later. |
| SLH-44 · TC170–TC181 | [Project scope](https://github.com/Seyavan/employee-lifecycle-hub/blob/294d51dc65b8a1d12befdbb50ecce10787a8ec95/test/workflows.test.ts#L531-L547) rejects a manager’s production request for another project and creates no request. |
| SLH-46 · TC190–TC195 | [Change of manager](https://github.com/Seyavan/employee-lifecycle-hub/blob/294d51dc65b8a1d12befdbb50ecce10787a8ec95/test/workflows.test.ts#L432-L443) removes E104 from M1’s view. M2 can see the outstanding GitHub removal. M4 has an empty team. |




