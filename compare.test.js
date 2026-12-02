'use strict';

const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, statSync } = require('node:fs');
const { mkdtemp, readFile, rm, unlink } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { compare } = require('./compare.js');

const pageURL = pathToFileURL(path.join(__dirname, 'index.html')).href;
const base = {
  product: 'Reed Ledger', section: 'Batch slips',
  text: 'Print one slip per tray.', scope: 'Amber benches',
  reference: 'Workshop handbook, slip-count paragraph',
};

function expectStatus(beforeRows, afterRows, expected) {
  assert.equal(compare(beforeRows, afterRows).status, expected);
}

test('an identical citation is unchanged; editing its instruction requests review', () => {
  expectStatus([base], [{ ...base }], 'unchanged');
  expectStatus([base], [{ ...base, text: 'Print two slips per tray.' }], 'review');
});

for (const scope of ['Violet benches', 'Calibration runs with a sealed hopper', 'Revision D carts']) {
  test('a new audience needs a fresh applicability decision: ' + scope, () => {
    const next = { ...base, scope };
    expectStatus([base], [next], 'hold');
  });
}

test('only an explicit applicability decision releases a changed scope for review', () => {
  const next = { ...base, scope: 'Tray stations with a second seal' };
  expectStatus([base], [{ ...next, applicable: false }], 'hold');
  expectStatus([base], [{ ...next, applicable: true }], 'review');
});

test('same section in a different product cannot satisfy a missing citation', () => {
  expectStatus([base], [{ ...base, product: 'Mica Ledger' }], 'hold');
});

test('missing, incomplete and ambiguous citations stay on hold', () => {
  expectStatus([base], [], 'hold');
  expectStatus([base], [{ ...base, reference: ' ' }], 'hold');
  expectStatus([base], [{ ...base }, { ...base }], 'hold');
});

test('a missing second citation takes precedence over an edit to the first', () => {
  const second = { ...base, section: 'Packing seals' };
  expectStatus([base, second], [{ ...base, text: 'Stamp each tray.' }], 'hold');
});

test('a tagged primary edition can move; a versioned exception must be reviewed', () => {
  const source = 'https://raw.githubusercontent.com/fictional-reed/workshop/v2.4.1/slips.md#counts';
  for (const [sourceRole, expected] of [['primary', 'unchanged'], ['other', 'review']]) {
    const old = { ...base, reference: source, sourceRole };
    expectStatus([old], [{ ...old, reference: source.replace('v2.4.1', 'v3.0.0') }], expected);
  }
  const old = { ...base, reference: source, sourceRole: 'primary' };
  expectStatus([old], [{ ...old, reference: source.replace('#counts', '#returns') }], 'review');
});

test('leading whitespace in a code quotation is evidence', () => {
  const old = { ...base, format: 'code', text: '    seal(tray)' };
  expectStatus([old], [{ ...old, text: 'seal(tray)' }], 'review');
});

test('role changes are independent of wording and versioned reference normalization', () => {
  const legacy = { ...base, reference: 'https://raw.githubusercontent.com/example/manual/v1.2.3/guide.md' };
  for (const role of ['primary', 'exception']) {
    const marked = { ...legacy, sourceRole: role };
    expectStatus([legacy], [legacy], 'unchanged');
    expectStatus([legacy], [marked], 'unchanged');
    expectStatus([marked], [marked], 'unchanged');
    expectStatus([legacy], [{ ...marked, reference: legacy.reference.replace('1.2.3', '2.0.0') }], 'review');
    for (const missing of [legacy, ...[null, '', '  '].map(sourceRole => ({ ...legacy, sourceRole }))]) {
      const result = compare([marked], [missing]);
      assert.equal(result.status, 'hold');
      assert.match(result.reason, /missing evidence role/i);
    }
    const flipped = { ...marked, sourceRole: role === 'primary' ? 'exception' : 'primary' };
    for (const change of [{}, { text: 'New wording' }, { scope: 'Other benches', applicable: true }]) {
      assert.deepEqual(compare([marked], [{ ...flipped, ...change }]),
        { status: 'review', reason: 'Check the revised evidence role.' });
    }
    expectStatus([marked], [{ ...flipped, sourceVerified: false }], 'hold');
    expectStatus([marked], [{ ...flipped, scope: 'Unverified benches' }], 'hold');
  }
});

test('a missing role outranks a role flip across citations in either order', () => {
  const first = { ...base, sourceRole: 'primary' };
  const second = { ...first, section: 'Tray labels' };
  const flip = { ...first, sourceRole: 'exception' };
  for (const archive of [[first, second], [second, first]]) {
    expectStatus(archive, [flip, second], 'review');
    expectStatus(archive, [flip, { ...second, sourceRole: null }], 'hold');
  }
});

test('scope comparison tolerates CRLF and NFC equivalents but keeps internal whitespace significant', () => {
  const old = { ...base, scope: 'Café booths\nLevel 2' };
  expectStatus([old], [{ ...old, scope: '  Cafe\u0301 booths\r\nLevel 2 ' }], 'unchanged');
  expectStatus([old], [{ ...old, scope: 'Café  booths\nLevel 2' }], 'hold');
});

// Use native keyboard events in an isolated Chrome profile. No npm dependencies.
describe('review desk in Chrome', { timeout: 60000 }, () => {
  let chrome, profile, closed, socket, sequence = 0;
  const pending = new Map();
  function command(method, params = {}) {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const reply = await command('Runtime.evaluate', { expression, returnByValue: true });
    assert.ok(!reply.exceptionDetails, reply.exceptionDetails?.exception?.description);
    return reply.result.value;
  }
  async function key(key, code, number) {
    const params = { key, code, windowsVirtualKeyCode: number };
    const text = key === 'Enter' ? '\r' : key === ' ' ? ' ' : '';
    await command('Input.dispatchKeyEvent', { ...params, type: text ? 'keyDown' : 'rawKeyDown', text });
    await command('Input.dispatchKeyEvent', { ...params, type: 'keyUp' });
  }
  async function tabTo(id) {
    for (let i = 0; i < 40; i++) {
      if (await evaluate('document.activeElement.id') === id) return;
      await key('Tab', 'Tab', 9);
    }
    assert.fail('Control unreachable with Tab: ' + id);
  }
  async function openDesk() {
    // A distinct document ensures neither test inherits focus or a prior decision.
    await command('Page.navigate', { url: 'about:blank' });
    await command('Page.navigate', { url: pageURL });
    for (let i = 0; i < 100; i++) {
      if (await evaluate('document.readyState === "complete" && !!document.querySelector("#result")?.dataset.state')) return;
      await delay(50);
    }
    assert.fail('Review desk did not initialize');
  }
  before(async () => {
    const windowsCandidates = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]
      .filter(Boolean).map(root => path.join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    const executable = process.env.CHROME_BIN || windowsCandidates.find(existsSync) || 'google-chrome';
    profile = await mkdtemp(path.join(tmpdir(), 'manual-review-test-'));
    chrome = spawn(executable, ['--headless=new', '--remote-debugging-port=0',
      '--disable-background-networking', '--no-first-run', '--no-default-browser-check',
      '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    closed = once(chrome, 'close').catch(() => {});
    const endpoint = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Chrome startup timed out')), 15000);
      let buffer = '';
      chrome.stderr.on('data', chunk => {
        buffer = (buffer + chunk).slice(-8192);
        const match = buffer.match(/DevTools listening on ws:\/\/(127\.0\.0\.1:\d+)\//);
        if (match) { clearTimeout(timeout); resolve(match[1]); }
      });
      chrome.once('error', error => { clearTimeout(timeout); reject(error); });
      chrome.once('close', () => { clearTimeout(timeout); reject(new Error('Chrome exited')); });
    });
    const targets = await (await fetch('http://' + endpoint + '/json/list')).json();
    socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
    await once(socket, 'open');
    socket.addEventListener('message', event => {
      const { id, error, result } = JSON.parse(event.data);
      const request = pending.get(id);
      if (!request) return;
      pending.delete(id);
      if (error) request.reject(new Error(error.message));
      else request.resolve(result);
    });
    await command('Network.enable');
    await command('Network.setBlockedURLs', { urls: ['http://*', 'https://*'] });
  });
  after(async () => {
    socket?.close();
    if (chrome && chrome.exitCode === null) chrome.kill();
    if (closed) await closed;
    if (profile) {
      assert.equal(path.dirname(path.resolve(profile)), path.resolve(tmpdir()));
      assert.ok(path.basename(profile).startsWith('manual-review-test-'));
      await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 });
    }
  });

  test('changing the audience revokes approval, including after applicability is reconfirmed', async () => {
    await openDesk();
    const pendingText = await evaluate('document.querySelector("#human").textContent');
    await tabTo('confirm');
    await key('Enter', 'Enter', 13);
    assert.notEqual(await evaluate('document.querySelector("#human").textContent'), pendingText);
    await tabTo('scope');
    await command('Input.insertText', { text: ' for ceramic trays' });
    assert.equal(await evaluate('document.querySelector("#result").dataset.state'), 'hold');
    assert.equal(await evaluate('document.querySelector("#confirm").disabled'), true);
    assert.equal(await evaluate('document.querySelector("#human").textContent'), pendingText);
    await tabTo('applicability');
    await key('Home', 'Home', 36);
    assert.equal(await evaluate('document.querySelector("#applicability").value'), 'yes');
    assert.equal(await evaluate('document.querySelector("#result").dataset.state'), 'review');
    assert.equal(await evaluate('document.querySelector("#confirm").disabled'), false);
    assert.equal(await evaluate('document.querySelector("#human").textContent'), pendingText);
  });

  test('editing the evidence reference discards a human deferral', async () => {
    await openDesk();
    const initial = await evaluate('document.querySelector("#human").textContent');
    await tabTo('defer');
    await key('Enter', 'Enter', 13);
    assert.notEqual(await evaluate('document.querySelector("#human").textContent'), initial);
    await tabTo('reference');
    await command('Input.insertText', { text: ' (revised inspection note)' });
    assert.equal(await evaluate('document.querySelector("#result").dataset.state'), 'hold');
    assert.equal(await evaluate('document.querySelector("#human").textContent'), initial);
    assert.equal(await evaluate('document.querySelector("#confirm").disabled'), true);
  });

  test('Tab and Enter replay the old evidence; Tab and Space return to the current draft', async () => {
    await openDesk();
    await tabTo('wording');
    await command('Input.insertText', { text: 'Workshop draft: ' });
    const previous = await evaluate('document.querySelector("#wording").value');
    assert.ok(previous.includes('Workshop draft: '));
    const oldEvidence = await evaluate('document.querySelector("#oldEvidence").textContent.trim()');
    assert.ok(oldEvidence);
    await tabTo('replay');
    await key('Enter', 'Enter', 13);
    assert.equal(await evaluate('document.querySelector("#replay").getAttribute("aria-pressed")'), 'true');
    assert.equal(await evaluate('document.querySelector("#oldEvidence").checkVisibility() && document.querySelector("#oldEvidence").textContent.trim()'), oldEvidence);
    assert.equal(await evaluate('document.querySelector("#oldReason").checkVisibility() && !!document.querySelector("#oldReason").textContent.trim()'), true);
    assert.equal(await evaluate('document.querySelector("#newEvidence").checkVisibility() || document.querySelector("#wording").checkVisibility()'), false);
    await tabTo('present');
    await key(' ', 'Space', 32);
    assert.equal(await evaluate('document.querySelector("#present").getAttribute("aria-pressed")'), 'true');
    assert.equal(await evaluate('document.querySelector("#newEvidence").checkVisibility() && document.querySelector("#wording").checkVisibility()'), true);
    assert.equal(await evaluate('document.querySelector("#wording").value'), previous);
  });

  test('a keyboard download captures the active revision and human decision on a narrow screen', async () => {
    const folder = await mkdtemp(path.join(profile, 'receipts-'));
    const file = path.join(folder, 'ghost-manual-review.txt');
    await command('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: folder });
    await command('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 1, mobile: true });
    await openDesk();
    async function download() {
      await tabTo('saveReceipt');
      assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
      await key('Enter', 'Enter', 13);
      // Chrome can reserve the final name with an empty file before the download completes.
      for (let i = 0; i < 100; i++) {
        if (statSync(file, { throwIfNoEntry: false })?.size > 0) break;
        await delay(50);
      }
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await readFile(file));
      await unlink(file);
      return text;
    }
    try {
      const source = await evaluate(`({
        title: document.querySelector('#title').textContent,
        archive: document.querySelector('#oldEvidence').textContent,
        revision: document.querySelector('#wording').value,
        scope: document.querySelector('#scope').value,
        reference: document.querySelector('#reference').value,
        oldURL: document.querySelector('#oldLink').href,
        newURL: document.querySelector('#newLink').href
      })`);
      const edit = '수업용 café — revised\n    keep indentation';
      await tabTo('wording');
      await command('Input.insertText', { text: edit });
      const reviewed = await evaluate('document.querySelector("#wording").value');
      assert.ok(reviewed.includes(edit));
      await tabTo('defer');
      await key('Enter', 'Enter', 13);
      assert.equal(existsSync(file), false);
      const deferred = await download();
      for (const field of [
        'Card: ' + source.title, 'Archive — Python 3.11', 'Revision — Python 3.12',
        'Source: ' + source.oldURL, 'Source: ' + source.newURL,
        'Archived wording:\n' + source.archive, 'Original revised wording:\n' + source.revision,
        'Original revised scope: ' + source.scope, 'Original revised reference: ' + source.reference,
        'Reviewed wording:\n' + reviewed, 'Automatic status: review', 'Human decision: Reviewer decision: hold',
        'Snapshot only, recheck if evidence changes.'
      ]) assert.ok(deferred.includes(field), field);

      await evaluate("document.querySelector('[data-card=command]').click()");
      await tabTo('confirm');
      await key('Enter', 'Enter', 13);
      await tabTo('scope');
      const originalScope = await evaluate('document.querySelector("#scope").value');
      await key('End', 'End', 35);
      await command('Input.insertText', { text: ' ' });
      assert.equal(await evaluate('document.querySelector("#scope").value'), originalScope + ' ');
      assert.equal(await evaluate('document.querySelector("#applicability").value'), 'yes');
      const confirmed = await download();
      assert.ok(confirmed.includes('Card: Environment creation'));
      assert.ok(confirmed.includes('Automatic status: unchanged'));
      assert.ok(confirmed.includes('Human decision: Reviewer confirmed'));
      assert.ok(confirmed.includes('Reviewed scope: ' + originalScope + ' \n'));
      assert.ok(!confirmed.includes(edit));

      await tabTo('sourceRole');
      await key('ArrowDown', 'ArrowDown', 40);
      const flipped = await download();
      for (const field of ['Archived evidence role: primary', 'Original revised evidence role: primary',
        'Reviewed evidence role: exception', 'Automatic status: review', 'Human decision: Reviewer decision pending']) {
        assert.ok(flipped.includes(field), field);
      }
      await tabTo('sourceRole');
      await key('End', 'End', 35);
      const unmarked = await download();
      assert.ok(unmarked.includes('Reviewed evidence role: unmarked'));
      assert.ok(unmarked.includes('Automatic status: hold'));
      assert.match(await evaluate('document.querySelector("#reason").textContent'), /role/i);
      assert.equal(await evaluate('document.querySelector("#confirm").disabled'), true);
      await tabTo('sourceRole');
      await key('Home', 'Home', 36);
      assert.equal(await evaluate('document.querySelector("#result").dataset.state'), 'unchanged');
      assert.match(await evaluate('document.querySelector("#human").textContent'), /pending/);

      for (const [id, addition] of [['scope', ' — 실습'], ['reference', ' §4']]) {
        await tabTo(id);
        await command('Input.insertText', { text: addition });
      }
      const scope = await evaluate('document.querySelector("#scope").value');
      const reference = await evaluate('document.querySelector("#reference").value');
      const pendingReceipt = await download();
      for (const field of ['Reviewed scope: ' + scope, 'Reviewed reference: ' + reference,
        'Applicability: Excluded or not yet verified', 'Automatic status: hold',
        'Human decision: Reviewer decision pending']) assert.ok(pendingReceipt.includes(field), field + '\n' + pendingReceipt);
      assert.ok(!pendingReceipt.includes('Reviewer confirmed'));

      await tabTo('replay');
      await key('Enter', 'Enter', 13);
      assert.equal(await evaluate('document.querySelector("#saveReceipt").matches(":disabled")'), true);
      assert.equal(await evaluate('document.querySelector("#saveReceipt").checkVisibility()'), false);
      assert.equal(existsSync(file), false);
    } finally {
      await command('Emulation.clearDeviceMetricsOverride');
      await command('Browser.setDownloadBehavior', { behavior: 'default' });
    }
  });

  test('equivalent scope preserves the latest decision; reverting a real change cannot restore it', async () => {
    await openDesk();
    const setScope = async text => {
      await evaluate('document.querySelector("#scope").select()');
      await command('Input.insertText', { text });
    };
    await setScope('Café workstations');
    await tabTo('applicability');
    await key('Home', 'Home', 36);
    await tabTo('confirm');
    await key('Enter', 'Enter', 13);
    const human = () => evaluate('document.querySelector("#human").textContent');
    const applies = () => evaluate('document.querySelector("#applicability").value');
    assert.match(await human(), /confirmed/);
    await setScope('  Cafe\u0301 workstations ');
    assert.equal(await applies(), 'yes');
    assert.match(await human(), /confirmed/);
    await setScope('Gallery workstations');
    await setScope('Café workstations');
    assert.equal(await applies(), 'no');
    assert.match(await human(), /pending/);
    assert.equal(await evaluate('document.querySelector("#result").dataset.state'), 'hold');
  });
});
