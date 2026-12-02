'use strict';

(() => {
  const inNode = typeof module === 'object' && !!module.exports;
  const markdownit = inNode ? require('./vendor/markdown-it/markdown-it.min.js') : window.markdownit;
  const diff = inNode ? require('./vendor/jsdiff/diff.min.js') : window.Diff;
  const parser = markdownit && markdownit('commonmark');
  const archivedExample = [
    '# Python workshop handout', '', '## Create an environment',
    '```sh', 'python -m venv .venv', '```', '',
    '## Materials', 'Bring a USB drive with the practice files.', '',
    '## After class', 'Return the printed worksheet.'
  ].join('\n');
  const revisedExample = archivedExample.replace('Bring a USB drive with the practice files.',
    'Download the practice files before class.').replace('## After class\nReturn the printed worksheet.',
    '## Loan laptops\nUse the prepared lab environment. Do not create a local environment on a loan laptop.');

  function readEdition(text, edition) {
    if (typeof text !== 'string' || !text.trim()) throw new Error('Paste the ' + edition + ' edition to compare.');
    if (text.length > 100000) throw new Error('The ' + edition + ' edition exceeds 100,000 UTF-16 code units.');
    const normalized = text.replace(/\r\n?/g, '\n');
    const lines = normalized.split('\n');
    if (lines.length > 5000) throw new Error('The ' + edition + ' edition exceeds 5,000 lines.');
    const tokens = parser.parse(normalized, {});
    const starts = [{ line: 0, path: [], key: '[]', ancestors: [] }];
    const uniqueFences = new Map();
    const stack = [];
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (token.type === 'fence') {
        const body = token.content.replace(/\n$/, '');
        if (body.includes('\n') && [...body].length >= 80) {
          // Count every occurrence, including fences in unchanged sections and opening text.
          uniqueFences.set(body, uniqueFences.has(body) ? null : { key: starts.at(-1).key, line: token.map[0] + 1 });
        }
      }
      if (token.type !== 'heading_open' || token.level !== 0) continue;
      if (starts.length > 250) throw new Error('The ' + edition + ' edition exceeds 250 headings.');
      const depth = Number(token.tag.slice(1));
      while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop();
      const title = tokens[i + 1].content;
      const path = [...stack.map(parent => parent.title), title];
      const key = JSON.stringify(path);
      starts.push({ line: token.map[0], path, key, ancestors: stack.map(parent => parent.key) });
      stack.push({ depth, title, key });
    }
    const groups = new Map();
    for (let i = 0; i < starts.length; i++) {
      const start = starts[i];
      let end = starts[i + 1]?.line ?? lines.length;
      while (end > start.line && lines[end - 1] === '') end--;
      if (!start.path.length && !lines.slice(start.line, end).some(line => line.trim())) continue;
      // Keep source lines, including reference definitions that have no rendered token.
      const section = { ...start, startLine: start.line + 1, endLine: end,
        text: lines.slice(start.line, end).join('\n') };
      if (!groups.has(start.key)) groups.set(start.key, []);
      groups.get(start.key).push(section);
    }
    return { groups, uniqueFences };
  }

  function addCodeHints(rows, oldFences, newFences) {
    const candidates = new Map();
    function record(row, other, line) {
      if (!candidates.has(row)) candidates.set(row, new Map());
      const peers = candidates.get(row);
      if (!peers.has(other)) peers.set(other, line);
    }
    for (const [body, oldFence] of oldFences) {
      const newFence = newFences.get(body);
      if (!oldFence || !newFence) continue;
      const old = rows.get(oldFence.key);
      const next = rows.get(newFence.key);
      if (old.status !== 'deleted' || next.status !== 'added' || !old.path.length || !next.path.length) continue;
      if (old.before[0].ancestors.at(-1) !== next.after[0].ancestors.at(-1)) continue;
      record(old, next, newFence.line);
      record(next, old, oldFence.line);
    }
    for (const [row, peers] of candidates) {
      if (peers.size !== 1) continue;
      const [[other, fenceLine]] = peers;
      if (candidates.get(other).size !== 1) continue;
      const target = other.after[0] || other.before[0];
      row.codeHint = { title: target.path.at(-1), line: target.startLine, fenceLine };
    }
  }

  function compareEditions(archived, revised) {
    if (!parser || !diff?.diffLines) throw new Error('Comparison unavailable. Check the local vendor files.');
    const { groups: before, uniqueFences: oldFences } = readEdition(archived, 'archived');
    const { groups: after, uniqueFences: newFences } = readEdition(revised, 'revised');
    const duplicates = new Set();
    for (const groups of [before, after]) {
      for (const [key, matches] of groups) if (matches.length > 1) duplicates.add(key);
    }
    const byPath = new Map();
    // Revised reading order, followed by sections that disappeared.
    for (const key of new Set([...after.keys(), ...before.keys()])) {
      const old = before.get(key) || [];
      const next = after.get(key) || [];
      const section = next[0] || old[0];
      let status = 'unchanged';
      if (duplicates.has(key) || section.ancestors.some(k => duplicates.has(k))) status = 'ambiguous';
      else if (!old.length) status = 'added';
      else if (!next.length) status = 'deleted';
      else if (old[0].text !== next[0].text) status = 'changed';
      byPath.set(key, { path: section.path, before: old, after: next, status, moved: false });
    }
    addCodeHints(byPath, oldFences, newFences);
    const rows = [...byPath.values()];
    // Mark both ends of each inversion. Insertions and deletions have no vote.
    const paired = rows.filter(row => row.status === 'unchanged' || row.status === 'changed');
    for (let i = 0; i < paired.length; i++) {
      for (let j = 0; j < i; j++) {
        if (paired[j].before[0].startLine > paired[i].before[0].startLine) {
          paired[i].moved = paired[j].moved = true;
        }
      }
    }
    for (const row of paired) if (row.moved && row.status === 'unchanged') row.status = 'moved';
    return rows;
  }

  function lineChanges(row) {
    if (row.status !== 'changed') return undefined;
    return diff.diffLines(row.before[0].text + '\n', row.after[0].text + '\n',
      { maxEditLength: 160, timeout: 25 });
  }

  if (inNode) {
    module.exports = { compareEditions, lineChanges, archivedExample, revisedExample };
    return;
  }
  const byId = id => document.getElementById(id);
  function element(tag, text) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function display(row) {
    const details = element('details');
    const labels = { changed: 'Changed', added: 'Added', deleted: 'Deleted',
      ambiguous: 'Ambiguous match', unchanged: 'Unchanged', moved: 'Order changed' };
    const label = labels[row.status] + (row.status === 'changed' && row.moved ? ' + order changed' : '');
    const title = row.path.length ? row.path.map(s => s || '(untitled)').join(' › ') : 'Opening text';
    const locations = [];
    if (row.before.length) locations.push('old L' + row.before[0].startLine);
    if (row.after.length) locations.push('new L' + row.after[0].startLine);
    const summary = element('summary', label + ' — ' + title + ' (' + locations.join(' / ') + ')');
    details.append(summary);
    if (row.codeHint) {
      summary.append(' · Same code example');
      const added = row.status === 'added';
      const hint = row.codeHint;
      const edition = added ? 'archived' : 'revised';
      summary.id = (added ? 'revised-' : 'archived-') + (row.after[0] || row.before[0]).startLine;
      const targetId = edition + '-' + hint.line;
      const link = element('a', 'Same code example in ' + edition + ' “' + (hint.title || '(untitled)') +
        '” (heading L' + hint.line + ', code L' + hint.fenceLine + ')');
      link.href = '#' + targetId;
      link.addEventListener('click', () => { byId(targetId).parentElement.open = true; });
      const note = element('p');
      note.append(link, '. Check the instructions in both sections before deciding whether they apply.');
      details.append(note);
    }
    if (row.status === 'ambiguous') details.append(element('p', 'Repeated heading path. Check all occurrences and their parent sections before pairing them.'));
    if (row.moved) details.append(element('p', 'The sequence of shared sections changed. Check whether the order of these instructions matters.'));
    const pair = element('div');
    pair.className = 'pair';
    const parts = lineChanges(row);
    for (const [side, sections] of [['Archived', row.before], ['Revised', row.after]]) {
      const column = element('div');
      column.append(element('h3', side));
      if (!sections.length) column.append(element('p', 'No section at this path.'));
      for (const section of sections) {
        column.append(element('small', 'Lines ' + section.startLine + '–' + section.endLine));
        const pre = element('pre');
        if (!parts) pre.textContent = section.text;
        else for (const part of parts) {
          if (side === 'Archived' && part.added || side === 'Revised' && part.removed) continue;
          if (part.added || part.removed) pre.append(element(part.added ? 'ins' : 'del', part.value));
          else pre.append(document.createTextNode(part.value));
        }
        column.append(pre);
      }
      pair.append(column);
    }
    details.append(pair);
    return details;
  }

  function refresh() {
    const output = byId('sections');
    output.replaceChildren();
    let rows;
    try {
      rows = compareEditions(byId('archived').value, byId('revised').value);
    } catch (error) {
      byId('summary').textContent = error.message;
      return;
    }
    const flagged = rows.filter(row => row.status !== 'unchanged');
    const stable = rows.filter(row => row.status === 'unchanged');
    const noun = flagged.length === 1 ? 'section path' : 'section paths';
    byId('summary').textContent = flagged.length + ' ' + noun + ' to check · ' + stable.length + ' unchanged.';
    for (const row of [...flagged, ...stable]) {
      const details = display(row);
      details.open = flagged.length <= 6 && row.status !== 'unchanged';
      output.append(details);
    }
  }
  byId('archived').value = archivedExample;
  byId('revised').value = revisedExample;
  byId('compare').addEventListener('click', refresh);
  for (const id of ['archived', 'revised']) byId(id).addEventListener('input', () => {
    byId('sections').replaceChildren();
    byId('summary').textContent = 'Editions edited. Choose Compare editions to review the current text.';
  });
  refresh();
})();
