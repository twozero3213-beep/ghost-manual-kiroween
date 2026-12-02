# Ghost Manual

Ghost Manual helps a training editor decide whether a guidance card still fits a revised manual. Open [index.html](index.html) in a browser with the repository files together. The review desk runs as a static page and the two example cards are available offline.

[Try the live review desk](https://twozero3213-beep.github.io/ghost-manual-kiroween/) · [Watch the instructor’s walkthrough and read the transcript](https://twozero3213-beep.github.io/ghost-manual-kiroween/watch.html) · [Public YouTube demo](https://youtu.be/g9I2Ck71MZs) · [English captions](media/english.srt)

## Try a review

[Compare two complete Markdown editions](https://twozero3213-beep.github.io/ghost-manual-kiroween/manual.html) when a card's quotation still matches but the instructions elsewhere may have changed. In the sample, the environment command is identical. Open the added **Loan laptops** section to find out who should use a prepared environment. You can replace both texts with your own and compare them in the browser, offline. [Watch the 28-second example](https://twozero3213-beep.github.io/ghost-manual-kiroween/watch.html#edition-review)

Start with the `setuptools` card. Read the archived rationale, compare the revised wording, and follow the edition links to check the source. Then try the environment-creation card, where the command stays the same. Edit its audience after confirming it and watch the human decision return to pending.

Leading or trailing spaces and equivalent Unicode spellings in the scope preserve the decision. Changing the audience and then undoing that change still requires a fresh review.

On the environment-creation card, change **Revised evidence role** from Primary to Exception to request review, or choose Unmarked to hold the card. Changing it back to Primary restores the comparison result and leaves the human decision pending. The downloaded receipt records the archived, original revised and reviewed roles.

Before closing the tab, choose **Save review receipt** in the revision view to download `ghost-manual-review.txt`. This UTF-8 snapshot records the selected card, both editions and their source links, the original and edited evidence, and the current automatic and human decisions. You can save a pending or deferred review too. The receipt stays on your device. Recheck the evidence before relying on an earlier decision.

| Result | What it means for the editor |
| --- | --- |
| Unchanged | The rule found matching evidence for the linked product and section. The result covers only those supplied fields. |
| Review | The linked wording, applicable scope, reference or recorded evidence role changed. Read the revision before confirming or deferring the card. |
| Hold | The comparison lacks a unique, complete match, lost a recorded role, or needs an applicability or source check. Resolve the evidence before confirming. |

## Run the tests

From the repository root, run the following with Node.js 22 or later and a local Chrome installation. Set `CHROME_BIN` to the Chrome executable if the runner cannot locate it.

```sh
node --test compare.test.js manual.test.js
```

The suite exercises the comparison rules and starts headless Chrome to check decision resets, keyboard navigation, and downloaded receipt text. It uses Node's built-in test runner. Playwright and FFmpeg are external tools for browser checks and demo recording. Neither is bundled or required by this command.

The recording uses Playwright for live browser actions, [Anime.js 3.2.2](https://github.com/juliangarnier/anime/tree/v3.2.2) for camera movement and FFmpeg for editing. Accessibility checks use [axe-core 4.10.3](https://github.com/dequelabs/axe-core/tree/v4.10.3). These production tools run outside the app.

## Offline Markdown comparison

The vendored parser is **markdown-it 15.0.3**. Its UMD build exposes `window.markdownit` from a local script. Calling `markdownit({ html: false }).parse(source, {})` yields heading levels, inline children and zero-based, end-exclusive source line ranges. An editor can use the ranges to locate the original evidence, including a two-line Setext heading. Heading identity across revisions is an application decision, especially when titles repeat. [Tagged parser](https://github.com/markdown-it/markdown-it/tree/15.0.3) · [Token fields](https://github.com/markdown-it/markdown-it/blob/15.0.3/src/token.ts)

| Parser | Fit for this review desk |
| --- | --- |
| markdown-it | A local UMD script provides `heading_open`, `inline` and `heading_close` tokens. The opening token's `map` locates the heading in its source. Fenced examples remain code tokens. [ATX rule](https://github.com/markdown-it/markdown-it/blob/15.0.3/src/rules_block/heading.ts) · [Setext rule](https://github.com/markdown-it/markdown-it/blob/15.0.3/src/rules_block/lheading.ts) |
| Marked | Also offers a browser UMD and a lexer. Its heading token carries `depth`, `raw`, `text` and inline tokens. A caller needing original line ranges must track them separately. [Browser build](https://marked.js.org/using_advanced) · [Lexer](https://marked.js.org/using_pro#lexer) · [Heading type](https://github.com/markedjs/marked/blob/master/src/Tokens.ts) |
| remark | Parses headings into mdast nodes with depth, children and source positions. Useful for tree transforms or column offsets. Its documented browser setup uses ES modules, so offline delivery would require local modules or a prebuilt bundle. [remark](https://github.com/remarkjs/remark#install) · [mdast heading](https://github.com/syntax-tree/mdast#heading) · [Source positions](https://github.com/syntax-tree/unist#position) |

### Distribution verification

On 2026-12-02, npm's stable `latest` was 15.0.3. The upstream tag points to commit `a8c00d474ec9b304fad9b71c16d6fa8b4909279e`, matching npm's `gitHead`. The tagged tree contains source and a build script. The distributed UMD came from the npm archive, verified against its SHA-512 integrity and SHA-1 shasum. All 54 markdown-it source entries embedded in its source map matched the tag, and all 13 dependency entries matched the five archives pinned by its lockfile. [Release metadata](https://registry.npmjs.org/markdown-it/15.0.3) · [Tag reference](https://api.github.com/repos/markdown-it/markdown-it/git/ref/tags/15.0.3) · [Build script](https://github.com/markdown-it/markdown-it/blob/15.0.3/support/build-dist.mjs) · [Lockfile](https://github.com/markdown-it/markdown-it/blob/15.0.3/package-lock.json)

| Verified bytes | Digest |
| --- | --- |
| [npm tarball](https://registry.npmjs.org/markdown-it/-/markdown-it-15.0.3.tgz), registry SHA-512 integrity | `sha512-+Az7Ojz3iRGu8KYMvJ6xVhvrxP3eE+vEtJX75Ow88XBpcQNV/0lGX5ZynIIBftREo4DC2jsveAMDaeltmm8QvQ==` |
| Same tarball, SHA-256 | `98a7453983ab0e268c17dbd5260bf7190ba46b4cca912327fc1c1a2578e4b56d` |
| Archive member `dist/browser/markdown-it.umd.min.js`, copied byte-for-byte to [markdown-it.min.js](vendor/markdown-it/markdown-it.min.js), SHA-256 | `391f2aa638e75e6c7859d0a5c5650ef0956722a45998f17e05b83bc655778e1e` |

Upstream identifies 15.0.3 as the fix on the 15.x line for excessive processing of multiline reference definitions and certain unfinished inline HTML constructs. This release also includes the 15.0.2 smartquotes and 15.0.1 linkify fixes. [Reference definitions advisory](https://github.com/markdown-it/markdown-it/security/advisories/GHSA-gfr2-rv44-r23c) · [Inline HTML advisory](https://github.com/markdown-it/markdown-it/security/advisories/GHSA-vfgh-jcmw-g37q) · [Tagged changelog](https://github.com/markdown-it/markdown-it/blob/15.0.3/CHANGELOG.md)

The [distribution LICENSE](vendor/markdown-it/LICENSE) includes markdown-it's MIT text, the five bundled libraries' license texts, and credits for Node/Joyent, code adapted from `he`, and Unicode character data. A local Chrome smoke test with networking disabled compared two revisions containing ATX and Setext headings, inline emphasis and a fenced heading example. The UMD needs no network connection to parse.

## Sources and attribution

- **Kiro's contribution.** In `research_notes/ghost-cut/kiro-role-review.txt` in the development workspace, Kiro proposed the role comparison, acceptance cases and unit tests. In `research_notes/ghost-cut/kiro-role-redteam.txt`, Kiro corrected the removed-role decision to Hold and proposed testing it in the browser. Codex implemented the rules, native selector, receipt and regression tests. The [evidence-role requirements](.kiro/specs/evidence-role/requirements.md) record the two rounds and final behavior.

- **Project code.** This English review desk builds on an earlier Ghost Manual prototype built with Codex. Ghost Manual supplies the product-and-section matching, evidence checks, three review states, and human decision handling. The tests exercise specific cases and do not estimate accuracy on unseen manuals.
- **Word highlighting.** The bundled jsdiff browser build supplies word-level differences for display. The status decision is computed separately in [compare.js](compare.js). The bundle and its license match the published npm package `diff@8.0.3` byte for byte. Its BSD-3-Clause notice accompanies redistributions in [vendor/jsdiff/LICENSE](vendor/jsdiff/LICENSE). [Upstream source](https://github.com/kpdecker/jsdiff) · [Pinned npm release](https://www.npmjs.com/package/diff/v/8.0.3)
- **Manual evidence.** The training cards paraphrase the Python documentation. The Python 3.11 guide lists pip and setuptools as core dependencies for the upgrade operation. The 3.12 guide records the removal of setuptools from that group. Both editions describe creating a virtual environment at a destination directory. The linked manuals retain their own license terms. [Python 3.11 venv](https://docs.python.org/3.11/library/venv.html) · [Python 3.12 venv](https://docs.python.org/3.12/library/venv.html) · [Python documentation license](https://docs.python.org/3.12/license.html)

The project's original code is distributed under the [MIT License](LICENSE).
