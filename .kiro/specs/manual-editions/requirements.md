# Reviewing two editions of a manual

An instructor can keep a command exactly as written and still miss a new exception elsewhere in the handout. Comparing two complete Markdown texts should reveal the exception and its location so the instructor can decide which card to revisit.

Kiro CLI reviewed the proposed comparison against three counterexamples. They shaped the acceptance criteria:

- When the same heading path occurs twice, show the ambiguity and retain both occurrences for inspection.
- When numbered steps switch order, show the changed source lines even when all the words still occur. Check the relative order of whole sections as well.
- When only a Markdown link definition or a code fence's language changes, surface the source change even if the rendered prose would look identical.

Show the before and after evidence. A change found elsewhere in a manual prompts a human check and cannot confer or revoke a decision on a linked card by itself.

Testing the Node.js 20 and 22 test-runner guides surfaced a renamed section with the same code example. An editor should be able to inspect the possible counterpart when an exact multiline example is unique to each edition. Preserve the addition and removal, and withhold the suggestion when the example is reused or the pairing is ambiguous.

In a second Kiro CLI review we checked a counterexample: an author can reuse a unique snippet under a different topic. Describe only the shared example, show where it occurs, and leave the identity of the two sections to the reviewer.
