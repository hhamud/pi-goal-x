# Goal budget updates

## Problem

A goal can be created with a token budget and automatically transitions to `budget_limited` when accounted usage reaches that cap. The budget-limited runtime prompt tells the user to raise or remove the budget before resuming, but there is no supported model-facing mutation for changing an existing goal's budget.

## Behavior

Extend the existing `update_goal` tool so an explicit user request can change the focused goal's token budget without changing the objective or resetting usage.

- `token_budget` sets a new positive whole-token cap.
- `remove_token_budget: true` removes the cap.
- Budget changes are mutually exclusive with lifecycle `status` updates in the same call.
- A finite budget must be strictly greater than the goal's already-accounted `usage.tokensUsed`; lowering the cap to an already exhausted value is rejected without mutation.
- Usage remains cumulative and is never reset by a budget change.
- For an `active`, `paused`, or `blocked` goal, changing the budget preserves lifecycle status.
- For a `budget_limited` goal, a successful raise or removal moves the goal to `paused`, leaving resumption user-owned through `/goal-resume`.
- Completed goals cannot have their budget changed.

## Model policy

The model may only change the budget when the user explicitly asks to raise, lower, set, or remove it. It must not invent a budget or silently increase one to continue working.