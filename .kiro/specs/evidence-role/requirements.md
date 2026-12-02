# Evidence role

The archive and revision each describe the role of a linked citation. A nonblank string records a role. Missing, null and blank values are unmarked.

| Archive | Revision | Decision when other evidence matches |
| --- | --- | --- |
| Unmarked | Unmarked or first assigned role | Unchanged |
| Recorded | Same role | Unchanged |
| Recorded | Different recorded role | Review the revised evidence role |
| Recorded | Unmarked | Hold until the role is restored |

An identical URL cannot cancel a role change. A first assignment preserves the archive's reference comparison. Missing or ambiguous evidence, an unverified source, or an unverified scope change still requires Hold. Across citations, Hold takes priority over Review.

In the revision editor, changing the role clears the human decision. Restoring the original role leaves that decision pending. The local receipt includes the archived, original revised and reviewed roles, including an unmarked revision.

## Development record

1. Kiro proposed the explicit-role comparison, acceptance cases and unit tests in the workspace response `research_notes/ghost-cut/kiro-role-review.txt`. Its first proposal treated a removed role as unchanged.
2. Kiro corrected that case to Hold in `research_notes/ghost-cut/kiro-role-redteam.txt` and specified a browser check. Codex adapted both responses to the existing engine, revision editor, receipt and test suite.
