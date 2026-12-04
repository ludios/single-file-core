# Taking upstream commits

`origin` is upstream (gildas-lormeau/single-file-core). Upstream commits are picked with `git cherry-pick -x` in a worktree such as /tmp/sf-merge-1122, and prime is then fast-forwarded. Companion commits from upstream SingleFile go to ../SingleFile's prime the same day. Keep behavior the user decided on: see "Decisions on saved-page behavior.md".

The last merge, on 2026-11-22, took upstream 79ecf4dce4ac..08ab8d8cd255 (prime 4f16b2c59736..8563c5f1c501). Next time, start from `git log 08ab8d8cd255..origin/main`, and check upstream SingleFile's main after 8f06fe415969 for companions. Earlier merges: on 2026-11-07 up to 79ecf4dce4ac (PR #11 folded, its eslint parts skipped), on 2026-11-01 up to 1c607a58011e.

- Skipped on purpose: every "bump up version"; 752272be64eb (REVIEW.md, whose eslint, npm, dom.js and no-comments rules are upstream's; the user chose to skip it); ef5ccf6ab0ff (the fork's e5ab2c237cac already writes adopted sheets after the shadow root content).
- Folded into one commit each: PR #12 (six commits and the merge 03a01f5fe755), 68b1a88ee71c with its fix b7f2c3b15bdb, 168c9e654b38 with 82304cae0ead.
- Adapted to the fork: PR #12's caches sit on the fork's FontSource objects; 31a17ed7549d's closeStylesheetContent runs before the fork's parseStylesheet, not on css-tree's output; acd5e4523853 uses namespaceContext.
- The fixes from that merge's reviews are f408d760d078..00f33366a08d. The findings left open are in ai-code-reviews/global-todo.md under "From the upstream merge of 22 November 2026".
- SingleFile took dad7650a2095, 5eef762e52a8, 88125607299b, 448ba4fe6866 (without the vi locale, which the fork lacks), 8df6afc446c5, the preview half of b2fcf1137e2a, and 27c0d7a5ab81, which fixed two filename-replacement tests left red by the 11-07 merge. Still not picked from earlier merges: 95fae52c7cf3 (the hidden embeddedScript option), 0c6216a3d160 with d95e97c01512, and 223e4548b013.
