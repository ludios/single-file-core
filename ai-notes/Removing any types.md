# Removing `any` types

The plan, the decisions and the status of each commit are in ai-code-reviews/any-types-handoff.md. Read its "Next steps", "Decisions" and "Status" before starting, and update it as work lands. Its process steps (pathspec commits, five reviews from a worktree) predate AGENTS.md's current recipe: follow AGENTS.md.

Stages 1 to 6 are done except for test/capture/frame-tree-nested.ts and the suites in test/cascade; "Next steps" item 5 says how to finish them. The `any`s left in the sources are in the categories decided to stay (native hooks and archive-pasted functions; the generated parser has had no type since 2026-12-05), except two in modules/template-formatter.ts, left alone as the handoff's category G.

The consultation briefs and answers (ai-code-reviews/any-types/) and that day's reviews (ai-code-reviews/2026-10-12-*/), which the handoff cites, are untracked and exist only in the main checkout, /home/at/code/chrome/single-file-core.
