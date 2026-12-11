// Where each step of the paths under a pressed tile goes in the drawing: columns left to right, lanes top to
// bottom. No DOM here, so it can be tested in Node; web/main.js turns the columns and lanes into pixels.

/**
 * @typedef {{ id: string, kind: 'root'|'way'|'item', name: string, account: boolean, art: string|null,
 *   end: string|null, later: boolean, wait: string|null, col: number, lane: number, rows: number[] }} Node
 * @typedef {{ from: string, to: string, rows: number[] }} Link
 */

/**
 * Lay out the rows of reasonFor (web/model.js) as one graph from the pressed account.
 * A step met by several rows is one node; ways sit in odd columns and items in even ones, and every chain's
 * end stands in the last column, so what was lost lines up on the right.
 * @param {{ id: string, name: string }} root the pressed account
 * @param {{ way: string, state: 'blocked'|'later', wait: string|null,
 *   chain: { id: string, name: string, kind: 'way'|'item', account: boolean, art?: string|null, end: string|null }[] }[]} rows
 * @returns {{ cols: number, lanes: number, nodes: Node[], links: Link[] }}
 */
export function layoutPaths(root, rows) {
  /** @type {Map<string, Node>} first seen first, so the order is the same every time */
  const nodes = new Map();
  nodes.set(root.id, {
    id: root.id, kind: 'root', name: root.name, account: true, art: null,
    end: null, later: false, wait: null, col: 0, lane: 0, rows: []
  });
  /** @type {Map<string, Link>} */
  const links = new Map();
  const addRow = (list, k) => {
    if (!list.includes(k)) list.push(k);
  };

  rows.forEach((row, k) => {
    addRow(nodes.get(root.id).rows, k);
    let prev = root.id;
    row.chain.forEach((t, i) => {
      let n = nodes.get(t.id);
      if (!n) {
        n = {
          id: t.id, kind: t.kind, name: t.name, account: !!t.account, art: t.art ?? null,
          end: null, later: false, wait: null, col: 0, lane: 0, rows: []
        };
        nodes.set(t.id, n);
      }
      n.col = Math.max(n.col, i + 1);
      if (t.end) n.end = t.end;
      // only the slow way a waiting row ends at is drawn as the clock
      if (row.state === 'later' && t.kind === 'way' && i === row.chain.length - 1) {
        n.later = true;
        n.wait = row.wait ?? null;
      }
      addRow(n.rows, k);
      const key = prev + '\n' + t.id;
      if (!links.has(key)) links.set(key, { from: prev, to: t.id, rows: [] });
      addRow(links.get(key).rows, k);
      prev = t.id;
    });
  });

  // A step met deeper in one row than the next step is in another would draw a line going back left: push
  // each step right of the one before it. Ways and items alternate, so +1 keeps the parity. The bound stops a
  // loop in the data from running forever.
  for (let pass = 0; pass < nodes.size; pass += 1) {
    let moved = false;
    for (const l of links.values()) {
      const from = nodes.get(l.from);
      const to = nodes.get(l.to);
      if (to.col < from.col + 1) {
        to.col = from.col + 1;
        moved = true;
      }
    }
    if (!moved) break;
  }

  const all = [...nodes.values()];
  const widest = Math.max(0, ...all.map((n) => n.col));
  const cols = Math.max(2, widest + (widest % 2));
  for (const n of all) if (n.end) n.col = cols;

  // a row's lane is its number; a node sits at the mean of its rows, then is pushed down off the one above
  for (const n of all) n.lane = n.kind === 'root' ? (rows.length - 1) / 2 : n.rows.reduce((s, k) => s + k, 0) / n.rows.length;
  const byCol = new Map();
  for (const n of all) byCol.set(n.col, [...(byCol.get(n.col) ?? []), n]);
  for (const list of byCol.values()) {
    list.sort((a, b) => a.lane - b.lane); // stable: ties keep the order first seen
    for (let i = 1; i < list.length; i += 1) {
      if (list[i].lane - list[i - 1].lane < 1) list[i].lane = list[i - 1].lane + 1;
    }
  }
  const lanes = Math.max(0, ...all.map((n) => n.lane)) + 1;

  return { cols, lanes, nodes: all, links: [...links.values()] };
}
