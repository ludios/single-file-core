# Removing `any` types

The plan, the decisions and the status of each commit are in ai-code-reviews/any-types-handoff.md, with the consultation briefs and answers in ai-code-reviews/any-types/. Read its "Next steps", "Decisions" and "Status" before starting, and update it as work lands. Its process steps (pathspec commits, five reviews from a worktree) predate AGENTS.md's current recipe: follow AGENTS.md.

Stages 1 to 6 are done except for test/capture/frame-tree-nested.ts and test/cascade; "Next steps" item 5 says how to finish them. The `any`s left in the sources are in the categories decided to stay: native hooks, archive-pasted functions and the generated parser.

The untracked ai-code-reviews/2026-10-12-*/ directories hold that day's reviews, saved before `review-commits` existed; the handoff cites them.
