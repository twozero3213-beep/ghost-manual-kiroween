'use strict';

const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const { mkdtemp, rm } = require('node:fs/promises');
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

  test('editing the exception reference discards a human deferral', async () => {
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
});
