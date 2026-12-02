"use strict";

// Source snapshots are already linked by the reviewer. This never infers meaning.
(() => {
  const fields = ["product", "section", "text", "scope", "reference"];
  const complete = row => row && fields.every(k => typeof row[k] === "string" && row[k].trim());
  const hold = reason => ({ status: "hold", reason });
  const prose = value => value.trim().normalize("NFC").replace(/\r\n/g, "\n");
  // A new tagged edition of the same primary document is expected in this comparison.
  // Keep the repository, document path, query and fragment significant.
  const sourceLocation = row => row.sourceRole === "primary" ? prose(row.reference).replace(
    /^(https:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/)v?\d+\.\d+\.\d+(?=\/)/,
    "$1{edition}"
  ) : prose(row.reference);

  function compare(oldRows, nextRows) {
    if (!Array.isArray(oldRows) || !oldRows.length || !oldRows.every(complete)) {
      return hold("The archived evidence is missing or incomplete.");
    }
    if (!Array.isArray(nextRows)) return hold("The revised evidence is unavailable.");
    if (oldRows.length > 1) {
      const keys = oldRows.map(row => JSON.stringify([row.product, row.section]));
      if (new Set(keys).size !== keys.length) return hold("The archive contains duplicate evidence.");
      const decisions = oldRows.map(row => compare([row], nextRows));
      return decisions.find(item => item.status === "hold")
        || decisions.find(item => item.status === "review") || decisions[0];
    }
    const before = oldRows[0];
    const matches = nextRows.filter(row =>
      row && row.product === before.product && row.section === before.section
    );
    if (matches.length !== 1 || !complete(matches[0])) {
      return hold("A single complete revision is needed. Check the section, wording, scope and reference.");
    }
    const after = matches[0];
    if (after.applicable === false || after.sourceVerified === false ||
        (before.reference.includes(before.product) && !after.reference.includes(before.product))) {
      return hold("Verify that the revision applies to this card and that its source matches.");
    }
    const code = before.format === "code" || after.format === "code";
    const changed = [];
    if (code ? before.text !== after.text : prose(before.text) !== prose(after.text)) changed.push("text");
    if (prose(before.scope) !== prose(after.scope)) changed.push("scope");
    if (after.applicable !== true && changed.includes("scope")) {
      return hold("The scope changed. Verify that the revision still applies to this card.");
    }
    if (sourceLocation(before) !== sourceLocation(after)) changed.push("reference");
    if (changed.length) {
      const labels = { text: "wording", scope: "scope", reference: "exception reference" };
      return { status: "review", reason: "Check the revised " + changed.map(k => labels[k]).join(", ") + "." };
    }
    return { status: "unchanged", reason: "The linked wording, scope and reference match." };
  }

  if (typeof window !== "undefined") window.GhostManual = { compare };
  if (typeof module !== "undefined") module.exports = { compare };
})();
