import { test } from "node:test";
import assert from "node:assert/strict";
import { layoutPaths } from "../web/graph.js";

// Rows written by hand in the shape reasonFor (web/model.js) gives them.
const way = (id) => ({ id, name: id, kind: "way", account: false, art: null, end: null });
const item = (id, extra = {}) => ({ id, name: id, kind: "item", account: false, art: null, end: null, ...extra });

// Slack with the phone and the computer lost: the computer is met in two rows.
const slack = {
  root: { id: "slack", name: "Slack" },
  rows: [
    { way: "slack/phone-session", state: "blocked", wait: null, chain: [way("slack/phone-session"), item("phone", { art: "phone", end: "lost" })] },
    { way: "slack/computer-session", state: "blocked", wait: null, chain: [way("slack/computer-session"), item("computer", { art: "laptop", end: "lost" })] },
    {
      way: "slack/email-code", state: "blocked", wait: null,
      chain: [
        way("slack/email-code"), item("inbox", { art: "envelope" }), way("inbox/gmail"),
        item("google", { account: true }), way("google/computer-session"), item("computer", { art: "laptop", end: "lost" })
      ]
    }
  ]
};

// Apple: the last two rows share their start, and one ends at a slow way.
const apple = {
  root: { id: "apple", name: "Apple" },
  rows: [
    { way: "apple/phone-session", state: "blocked", wait: null, chain: [way("apple/phone-session"), item("phone", { art: "phone", end: "lost" })] },
    {
      way: "apple/password-sms", state: "blocked", wait: null,
      chain: [way("apple/password-sms"), item("number", { art: "sim" }), way("number/sim"), item("phone", { art: "phone", end: "lost" })]
    },
    {
      way: "apple/password-sms", state: "later", wait: "a visit to a carrier shop",
      chain: [way("apple/password-sms"), item("number", { art: "sim" }), way("number/reissue")]
    }
  ]
};

const cases = { slack, apple };

test("a step met by several rows is one node", () => {
  for (const [name, { root, rows }] of Object.entries(cases)) {
    const g = layoutPaths(root, rows);
    const ids = g.nodes.map((n) => n.id);
    assert.equal(new Set(ids).size, ids.length, name);
    const want = new Set([root.id, ...rows.flatMap((r) => r.chain.map((t) => t.id))]);
    assert.deepEqual(new Set(ids), want, name);
  }
  const computer = layoutPaths(slack.root, slack.rows).nodes.find((n) => n.id === "computer");
  assert.deepEqual(computer.rows, [1, 2]);
  assert.equal(computer.art, "laptop");
});

test("every end stands in the last column, and the last column is even", () => {
  for (const [name, { root, rows }] of Object.entries(cases)) {
    const g = layoutPaths(root, rows);
    assert.equal(g.cols % 2, 0, name);
    assert.ok(g.cols >= 2, name);
    assert.ok(g.nodes.every((n) => n.col <= g.cols), name);
    const ends = g.nodes.filter((n) => n.end);
    assert.ok(ends.length > 0, name);
    for (const n of ends) assert.equal(n.col, g.cols, `${name} ${n.id}`);
  }
  assert.equal(layoutPaths(slack.root, slack.rows).cols, 6);
  assert.equal(layoutPaths(apple.root, apple.rows).cols, 4);
});

test("items stand in even columns, ways in odd ones, the account in column 0", () => {
  for (const [name, { root, rows }] of Object.entries(cases)) {
    const g = layoutPaths(root, rows);
    for (const n of g.nodes) {
      if (n.kind === "root") assert.equal(n.col, 0, name);
      else assert.equal(n.col % 2, n.kind === "item" ? 0 : 1, `${name} ${n.id}`);
    }
  }
});

test("two nodes in one column are at least a lane apart", () => {
  for (const [name, { root, rows }] of Object.entries(cases)) {
    const g = layoutPaths(root, rows);
    const byCol = new Map();
    for (const n of g.nodes) byCol.set(n.col, [...(byCol.get(n.col) ?? []), n.lane]);
    for (const [col, lanes] of byCol) {
      lanes.sort((a, b) => a - b);
      for (let i = 1; i < lanes.length; i += 1) assert.ok(lanes[i] - lanes[i - 1] >= 1, `${name} column ${col}`);
    }
    assert.ok(g.nodes.every((n) => n.lane < g.lanes), name);
  }
  // the pressed account sits in the middle of its rows
  assert.equal(layoutPaths(slack.root, slack.rows).nodes[0].lane, 1);
});

test("the shared number branches into two links, and only the slow way at the end is the clock", () => {
  const g = layoutPaths(apple.root, apple.rows);
  const out = g.links.filter((l) => l.from === "number");
  assert.deepEqual(out.map((l) => l.to), ["number/sim", "number/reissue"]);
  assert.deepEqual(g.links.find((l) => l.from === "apple" && l.to === "apple/password-sms").rows, [1, 2]);
  const later = g.nodes.filter((n) => n.later);
  assert.deepEqual(later.map((n) => [n.id, n.wait]), [["number/reissue", "a visit to a carrier shop"]]);
});

test("each row can be followed by its number from the account to its last step", () => {
  for (const [name, { root, rows }] of Object.entries(cases)) {
    const g = layoutPaths(root, rows);
    rows.forEach((row, k) => {
      const seen = [];
      let at = root.id;
      for (;;) {
        const next = g.links.filter((l) => l.from === at && l.rows.includes(k));
        if (!next.length) break;
        assert.equal(next.length, 1, `${name} row ${k} at ${at}`);
        at = next[0].to;
        seen.push(at);
        assert.ok(g.nodes.find((n) => n.id === at).rows.includes(k), `${name} row ${k} node ${at}`);
      }
      assert.deepEqual(seen, row.chain.map((t) => t.id), `${name} row ${k}`);
    });
  }
});

test("the same rows give the same layout", () => {
  assert.deepEqual(layoutPaths(slack.root, slack.rows), layoutPaths(slack.root, slack.rows));
});
