'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { compareEditions, lineChanges, archivedExample, revisedExample } = require('./manual.js');

const example = 'const station = workshop.openStation("east bench");\nstation.recordReading("temperature");';
const fence = body => ['~~~js', body, '~~~'].join('\n');
const section = (name, body) => '## ' + name + '\n' + fence(body);
const hints = (old, next) => compareEditions(old, next).filter(row => row.codeHint);

test('unique sibling examples give reciprocal source locations while preserving both statuses', () => {
  const second = fence(example.replace('temperature', 'humidity'));
  const old = '# Lab\n## Collect\nOriginal instructions.\n' + fence(example) + '\n' + second;
  const next = '# Lab\n' + section('Archive', example) + '\nNew instructions.\n' + second;
  const rows = hints(old, next);
  assert.deepEqual(rows.map(row => [row.status, row.codeHint]), [
    ['added', { title: 'Collect', line: 2, fenceLine: 4 }],
    ['deleted', { title: 'Archive', line: 2, fenceLine: 3 }]
  ]);
  assert.equal(hints(old, next.replace('# Lab', '# Field')).length, 0);
});

test('only complete multiline examples qualify at the 80-character boundary', () => {
  const exact = 'x'.repeat(39) + '\n' + 'y'.repeat(40);
  const count = (a, b) => hints(section('One', a), section('Two', b)).length;
  assert.equal(count(exact, exact), 2);
  for (const body of [exact.slice(1), exact.replace('\n', ' '), '🧭'.repeat(40) + '\nx']) {
    assert.equal(count(body, body), 0);
  }
  assert.equal(count(exact, exact + ' '), 0);
});

test('a fence repeated anywhere in either edition excludes that example', () => {
  const old = section('Before', example);
  const next = section('After', example);
  for (const repeated of [old + '\n' + fence(example), fence(example) + '\n' + old,
    old + '\n' + section('Shared', example)]) {
    const single = next + '\n## Shared\nRead the exercise.';
    assert.equal(hints(repeated, single).length, 0);
    assert.equal(hints(single, repeated).length, 0);
  }
});

test('one section pointing to multiple sibling sections suppresses hints in both directions', () => {
  const other = example.replace('east bench', 'west bench');
  const combined = section('Session', example) + '\n' + fence(other);
  const split = section('Setup', example) + '\n' + section('Record', other);
  assert.equal(hints(combined, split).length, 0);
  assert.equal(hints(split, combined).length, 0);
});

test('initial handouts keep the command and flag a separate exception, edit and deletion', () => {
  const rows = compareEditions(archivedExample, revisedExample);
  assert.deepEqual(rows.map(r => [r.path.at(-1), r.status]), [
    ['Python workshop handout', 'unchanged'], ['Create an environment', 'unchanged'],
    ['Materials', 'changed'], ['Loan laptops', 'added'], ['After class', 'deleted']
  ]);
  assert.match(rows[3].after[0].text, /Do not create a local environment/);
});

test('reversing entire sections flags both; a pure insertion or deletion moves neither', () => {
  const a = '## Isolate\nDisconnect the supply.';
  const b = '## Energize\nStart the pump.';
  const c = '## Log\nRecord the reading.';
  const src = (...items) => items.join('\n\n');
  const swapped = compareEditions(src(a, b, c), src(b, a, c));
  assert.deepEqual(swapped.map(r => [r.path[0], r.status]), [
    ['Energize', 'moved'], ['Isolate', 'moved'], ['Log', 'unchanged']
  ]);
  const edited = compareEditions(src(a, b), src(b.replace('pump', 'fan'), a));
  assert.equal(edited[0].status, 'changed');
  assert.equal(edited[0].moved, true);
  for (const [from, to] of [[src(a, b), src(c, a, b)], [src(c, a, b), src(a, b)]]) {
    assert.equal(compareEditions(from, to).some(r => r.moved), false);
  }
});

test('reference destinations, fence languages and step order survive raw-line comparison', () => {
  const old = ['[desk]: guide-v1.md', '## Run', '```', '# looks like a heading', '```',
    '## Steps', '1. Isolate', '2. Energize'].join('\n');
  const next = old.replace('v1', 'v2').replace('```\n', '```sh\n')
    .replace('1. Isolate\n2. Energize', '1. Energize\n2. Isolate');
  const rows = compareEditions(old, next);
  assert.deepEqual(rows.map(r => r.path), [[], ['Run'], ['Steps']]);
  for (const row of rows) {
    assert.equal(row.status, 'changed');
    const changes = lineChanges(row);
    assert.equal(changes.filter(p => !p.added).map(p => p.value).join(''), row.before[0].text + '\n');
    assert.equal(changes.filter(p => !p.removed).map(p => p.value).join(''), row.after[0].text + '\n');
  }
});

test('duplicates and descendants of ambiguous parents retain every occurrence and its location', () => {
  const old = '# Class\n## Bench\nFirst.\n### Heat\nDry only.\n## Bench\nSecond.';
  const next = '# Class\n## Bench\nRevised.\n### Heat\nWet only.';
  const rows = compareEditions(old, next);
  assert.equal(rows[0].status, 'unchanged');
  assert.equal(rows[1].status, 'ambiguous');
  assert.deepEqual(rows[1].before.map(s => [s.startLine, s.endLine, s.text]), [
    [2, 3, '## Bench\nFirst.'], [6, 7, '## Bench\nSecond.']
  ]);
  assert.equal(rows[1].after.length, 1);
  assert.equal(rows[2].status, 'ambiguous');
  assert.equal(compareEditions(next, old)[1].after.length, 2);
});

test('nested and setext headings use full paths; quoted and list headings stay in the excerpt', () => {
  const old = 'Before class.\n\nTools\n=====\n## Check\n> # Quote\n\n- # List\n\n# Return\n## Check\nStamp.';
  const rows = compareEditions(old, old.replace('Stamp.', 'Sign.'));
  assert.deepEqual(rows.map(r => r.path), [[], ['Tools'], ['Tools', 'Check'], ['Return'], ['Return', 'Check']]);
  assert.deepEqual(rows.filter(r => r.status !== 'unchanged').map(r => r.path), [['Return', 'Check']]);
  assert.match(rows[2].before[0].text, /# Quote[\s\S]+# List/);
  assert.equal(compareEditions('a\r\nb', 'a\nb')[0].status, 'unchanged');
});

test('empty and oversized inputs are refused, and large edits still retain both full excerpts', () => {
  assert.throws(() => compareEditions(' ', 'ok'), /archived/);
  assert.throws(() => compareEditions('ok', 'x'.repeat(100001)), /100,000/);
  for (const count of [3184, 5000]) {
    const source = Array(count).fill('s').join('\n');
    assert.equal(compareEditions(source, source)[0].status, 'unchanged');
  }
  assert.throws(() => compareEditions('ok', 's\n'.repeat(5000)), /5,000/);
  assert.throws(() => compareEditions('ok', '# s\n'.repeat(251)), /250/);
  const many = prefix => Array.from({ length: 250 }, (_, i) => prefix + i).join('\n');
  const row = compareEditions(many('old'), many('new'))[0];
  assert.equal(row.status, 'changed');
  assert.equal(lineChanges(row), undefined);
  assert.equal(row.before[0].text, many('old'));
  assert.equal(row.after[0].text, many('new'));
});
