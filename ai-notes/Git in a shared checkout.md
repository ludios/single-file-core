# Git in a shared checkout

AGENTS.md's "Using git safely" is the rule. These incidents, from 2026-10-12 when three or four sessions committed here at once, explain it and add to it.

- A plain `git commit` by any session takes everything staged: files one session had staged landed in another's 146e0871b967.
- `git commit -- PATH` takes the whole file, so another session's uncommitted hunks went into 57548fcf0924 and left the suite red at that commit. That is why the patch recipe cuts out hunks that aren't yours.
- A commit built in a private index (`GIT_INDEX_FILE`, `commit-tree`, `update-ref`) moved prime without updating the shared index, so the next ordinary commit (93131d8e3989) put its files back and undid 874032944e5b. After moving the checked-out branch with plumbing, run `git reset -q -- CHANGED_PATHS`, which sets just those index entries to HEAD's, additions, deletions and modes included.
- Another session's commit can reshape a function between your read and a scripted edit (c0449587b07f did). Re-read right before, and make the script assert its exact matches.
- Never `git stash`, not even in a worktree: every worktree shares one stash list, and two agents once popped each other's entries.
- Rewrite history only as AGENTS.md allows (the user asks and other sessions are idle; `git-reword` for a message). Otherwise make a follow-up commit, even for your own mistake. Moving a branch that is checked out in another worktree leaves that worktree's index and files on the old tree, so its next commit can revert the rewrite.
- After another session rewrites prime, your branch may or may not have moved with it: `git rebase --update-refs` moves the branches that point into the range unless they are checked out in a worktree. Check `git merge-base HEAD prime`. If it is on prime, `git rebase prime` replays your commits alone; if it is a pre-rewrite commit, use `git rebase --onto prime OLD_BASE`, with OLD_BASE the commit your work starts after.
- Put the session id in the names of your patch and message files in /tmp: sessions in other repositories write and delete the same generic names (on 2026-12-04, /tmp/ai-notes-fix.patch vanished between its creation and its `git apply`).
- When fast-forwarding prime is refused because another session has uncommitted edits to a file the new commits touch, wait for their commit, or ask the user.
- When a rename comes with large edits, as in the .js to .ts conversion, commit the renames alone first and the edits next, so that `git log --follow` and blame follow them; say in the first message that the tree doesn't run at that commit. The user asked for this.
- Astra (codex) reads AGENTS.md and will commit and start reviews on its own; a comment-rewording task once did both. Tell it not to run git, commit or start reviews, and to edit only the listed files.
- For the `Session-file:` trailer: the output path of any `run_in_background` Bash call is /tmp/claude-1000/PROJECT/SESSION_ID/tasks/..., and the session's file is ~/.claude/projects/PROJECT/SESSION_ID.jsonl.
