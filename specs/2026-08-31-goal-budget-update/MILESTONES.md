# Milestones

- 2026-08-31: Confirmed existing support for persisted `tokenBudget`, creation-time budgets, threshold enforcement, and the `budget_limited` transition.
- 2026-08-31: Identified the missing mutation path: runtime guidance says a user can raise/remove a reached budget, while `update_goal` only exposed complete/blocked/paused outcomes.
- 2026-08-31: Extended `update_goal` with explicit-user-only `token_budget` and `remove_token_budget` actions, mutually exclusive with lifecycle updates.
- 2026-08-31: Preserved cumulative usage, rejected already-exhausted finite caps, and converted successful `budget_limited` recovery to paused so `/goal-resume` remains user-owned.
- 2026-08-31: Added focused tests for active raises, recovery, removal, exhausted-cap rejection, and mixed-action rejection.
- Validation note: repository execution is not available in the connector environment, so local test execution was not performed here; CI status should be used as the executable validation signal.