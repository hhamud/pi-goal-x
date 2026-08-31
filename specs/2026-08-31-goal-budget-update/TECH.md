# Technical design

The change stays on the existing `update_goal` core tool rather than adding a sixth core tool or a new slash command. This avoids changing the fixed goal-tool profile and command palette.

`update_goal.status` becomes optional. A call must select exactly one mutation family: a lifecycle `status`, a positive `token_budget`, or `remove_token_budget: true`. Runtime validation remains authoritative even when the JSON schema rejects most malformed inputs.

Budget mutation flow:

1. Flush any buffered goal transaction and reconcile the focused goal.
2. Reject no goal, completed goal, mixed lifecycle/budget action, unsafe budget values, and finite budgets less than or equal to already-accounted usage.
3. Persist through `GoalService.apply` with `refreshFromDisk: true`, preserving usage and objective.
4. If the prior status is `budget_limited`, persist `paused` after a valid raise/removal so the user can explicitly resume with `/goal-resume`; otherwise preserve status.
5. Clear accounting/continuation state for the resulting paused goal and refresh the UI. Active goals keep accounting active.

Tests exercise active-goal raises, exhausted-budget rejection, budget-limited recovery, budget removal, and mixed-action rejection.