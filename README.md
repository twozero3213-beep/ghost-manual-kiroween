# Ghost Manual

Ghost Manual helps a training editor decide whether a guidance card still fits a revised manual. Open [index.html](index.html) in a browser with the repository files together. The review desk runs as a static page and the two example cards are available offline.

[Try the live review desk](https://twozero3213-beep.github.io/ghost-manual-kiroween/) · [Watch the narrated walkthrough](https://twozero3213-beep.github.io/ghost-manual-kiroween/media/ghost-manual.mp4) · [English captions](media/english.srt)

## Try a review

Start with the `setuptools` card. Read the archived rationale, compare the revised wording, and follow the edition links to check the source. Then try the environment-creation card, where the command stays the same. Edit its audience after confirming it and watch the human decision return to pending.

| Result | What it means for the editor |
| --- | --- |
| Unchanged | The rule found matching evidence for the linked product and section. The result covers only those supplied fields. |
| Review | The linked wording, applicable scope, or reference changed. Read the revision before confirming or deferring the card. |
| Hold | The comparison lacks a unique, complete match or needs an applicability or source check. Resolve the evidence before confirming. |

## Run the tests

From the repository root, run the following with Node.js 22 or later and a local Chrome installation. Set `CHROME_BIN` to the Chrome executable if the runner cannot locate it.

```sh
node --test compare.test.js
```

The suite exercises the comparison rules and starts headless Chrome to check decision resets and keyboard navigation. It uses Node's built-in test runner. Playwright and FFmpeg are external tools for browser checks and demo recording. Neither is bundled or required by this command.

## Sources and attribution

- **Project code.** This English review desk builds on an earlier Ghost Manual prototype built with Codex. Ghost Manual supplies the product-and-section matching, evidence checks, three review states, and human decision handling. The tests exercise specific cases and do not estimate accuracy on unseen manuals.
- **Word highlighting.** The bundled jsdiff browser build supplies word-level differences for display. The status decision is computed separately in [compare.js](compare.js). The bundle and its license match the published npm package `diff@8.0.3` byte for byte. Its BSD-3-Clause notice accompanies redistributions in [vendor/jsdiff/LICENSE](vendor/jsdiff/LICENSE). [Upstream source](https://github.com/kpdecker/jsdiff) · [Pinned npm release](https://www.npmjs.com/package/diff/v/8.0.3)
- **Manual evidence.** The training cards paraphrase the Python documentation. The Python 3.11 guide lists pip and setuptools as core dependencies for the upgrade operation. The 3.12 guide records the removal of setuptools from that group. Both editions describe creating a virtual environment at a destination directory. The linked manuals retain their own license terms. [Python 3.11 venv](https://docs.python.org/3.11/library/venv.html) · [Python 3.12 venv](https://docs.python.org/3.12/library/venv.html) · [Python documentation license](https://docs.python.org/3.12/license.html)

The project's original code is distributed under the [MIT License](LICENSE).
