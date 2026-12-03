// All Cypher lives here. Read-only queries take the scene as parameters and never write.

// A way is usable when it is set up (or assumed via $extra), not turned off via $off
// ($off wins over $extra), fast unless $allowSlow, and not a signed-in session when $fresh.
// The one-statement queries pass their own lists or a fixed slow in place of the parameters.
const USABLE = (w, { slow = "$allowSlow", extra = "$extra", off = "$off" } = {}) =>
  `(${w}.on = true OR ${w}.id IN ${extra}) AND NOT ${w}.id IN ${off}` +
  ` AND (${w}.slow = false OR ${slow}) AND (NOT $fresh OR coalesce(${w}.basis, '') <> 'session')`;

// Everything that opens from `start`, one wave per step, as a list of ids (an id can repeat).
// $steps should be the number of items.
const OPEN_FROM = (start, opts) => `reduce(open = ${start}, k IN range(1, $steps) |
  open + [(i:Item)-[:ENTER_BY]->(w:Way)
          WHERE NOT i.id IN open
            AND ${USABLE("w", opts)}
            AND all(n IN [(w)-[:NEEDS]->(x:Item) | x.id] WHERE n IN open) | i.id])`;

/** Max hops for path searches (Item -> Way -> Item counts as 2). */
export const MAX_HOPS = 16;

// Paths through closed items and usable ways, ending at a closed item with no usable way.
// `open` is the list of open ids, given or worked out in the statement.
const WHY_PATHS = (open) => `MATCH p = (a:Item {id: $id})-[:ENTER_BY|NEEDS*0..${MAX_HOPS}]->(end:Item)
WHERE NOT end.id IN ${open}
  AND all(n IN nodes(p) WHERE (n:Way AND ${USABLE("n")}) OR (n:Item AND NOT n.id IN ${open}))
  AND size([(end)-[:ENTER_BY]->(u:Way) WHERE ${USABLE("u")} | u]) = 0
RETURN [n IN nodes(p) | {id: n.id, text: coalesce(n.name, n.label), text_ja: coalesce(n.name_ja, n.label_ja), way: n:Way}] AS chain,
  length(p) AS len
ORDER BY len
LIMIT $limit`;

export const Q = Object.freeze({
  meta: `MERGE (m:Meta {id: 'meta'}) SET m.app = $app, m.schema = $schema RETURN m.id AS id`,
  metaGuide: `MATCH (m:Meta {id: 'meta'}) SET m.guide = $guide, m.exported = $exported RETURN count(m) AS n`,

  // --- write: bulk load ---
  loadItems: `UNWIND $items AS it
CREATE (x:$(it.labels)) SET x = it.props`,
  loadWays: `UNWIND $ways AS w
MATCH (i:Item {id: w.of})
CREATE (i)-[:ENTER_BY]->(x:Way) SET x = w.props
WITH x, w UNWIND w.needs AS nid
MATCH (n:Item {id: nid})
CREATE (x)-[:NEEDS]->(n)`,

  // --- write: single facts ---
  putItem: `MERGE (i:Item {id: $props.id})
REMOVE i:Device:Object:Secret:Factor:Account:Person
SET i = $props, i:$($label)
RETURN i.id AS id`,
  putWayNode: `MATCH (of:Item {id: $of})
MERGE (w:Way {id: $props.id})
SET w = $props
WITH of, w
OPTIONAL MATCH (w)-[r:NEEDS]->()
DELETE r
WITH DISTINCT of, w
OPTIONAL MATCH ()-[e:ENTER_BY]->(w)
DELETE e
WITH DISTINCT of, w
CREATE (of)-[:ENTER_BY]->(w)
RETURN w.id AS id`,
  putWayNeeds: `MATCH (w:Way {id: $id})
UNWIND $needs AS nid
MATCH (n:Item {id: nid})
CREATE (w)-[:NEEDS]->(n)
RETURN count(n) AS n`,
  clearSource: `MATCH (w:Way {id: $id}) REMOVE w.source RETURN w.id AS id`,
  setWayOn: `MATCH (w:Way {id: $id}) SET w.on = $on RETURN count(w) AS n`,
  removeWay: `MATCH (w:Way {id: $id}) DETACH DELETE w RETURN count(*) AS n`,
  // Ways into the item and ways that need it can no longer work, so they go too.
  removeItemWays: `MATCH (i:Item {id: $id})
OPTIONAL MATCH (i)-[:ENTER_BY]->(a:Way)
OPTIONAL MATCH (b:Way)-[:NEEDS]->(i)
WITH collect(DISTINCT a) + collect(DISTINCT b) AS ws
UNWIND ws AS w
WITH DISTINCT w
DETACH DELETE w
RETURN count(*) AS n`,
  removeItemNode: `MATCH (i:Item {id: $id}) DETACH DELETE i RETURN count(*) AS n`,

  // --- read: facts ---
  // MATCH (n) RETURN count(n), count {...} returns no row on an empty graph in Relate 1.1.0.
  counts: `RETURN count { (n) } AS nodes, count { ()-[]->() } AS rels`,
  itemIds: `MATCH (i:Item) RETURN collect(i.id) AS ids`,
  items: `MATCH (i:Item)
RETURN i.id AS id, i.kind AS kind, i.name AS name, i.name_ja AS name_ja,
  i.service AS service, i.checked AS checked, i.catalog AS catalog, i.have AS have,
  i.last_resort AS last_resort, i.last_resort_ja AS last_resort_ja, i.last_resort_wait AS last_resort_wait,
  i.last_resort_wait_ja AS last_resort_wait_ja, i.last_resort_source AS last_resort_source, i.last_resort_heading AS last_resort_heading
ORDER BY i.id`,
  services: `MATCH (i:Item) WHERE i.service IS NOT NULL RETURN i.service AS id ORDER BY id`,
  ways: `MATCH (i:Item)-[:ENTER_BY]->(w:Way)
RETURN w.id AS id, i.id AS of, w.label AS label, w.label_ja AS label_ja, w.on AS on, w.slow AS slow,
  w.rank AS rank, w.source AS source, w.basis AS basis, w.source_heading AS source_heading,
  w.evidence AS evidence, w.wait AS wait, w.wait_ja AS wait_ja, w.catalog AS catalog, w.addable AS addable, [(w)-[:NEEDS]->(n:Item) | n.id] AS needs
ORDER BY of, rank, id`,
  // Roots the person has (have is absent or true).
  roots: `MATCH (i:Item) WHERE NOT (i)-[:ENTER_BY]->() AND coalesce(i.have, true) = true RETURN i.id AS id ORDER BY id`,
  allRoots: `MATCH (i:Item) WHERE NOT (i)-[:ENTER_BY]->()
RETURN i.id AS id, coalesce(i.have, true) AS have ORDER BY id`,
  setHave: `MATCH (i:Item {id: $id}) SET i.have = $have RETURN count(i) AS n`,
  dumpNodes: `MATCH (n) RETURN elementId(n) AS eid, labels(n) AS labels, properties(n) AS props ORDER BY eid`,
  dumpRels: `MATCH (a)-[r]->(b)
RETURN elementId(a) AS s, type(r) AS type, properties(r) AS props, elementId(b) AS t
ORDER BY s, type, t`,

  // --- write: restore a dump into an empty database ---
  restoreNodes: `UNWIND $nodes AS n CREATE (x:$(n.labels) {_eid: n.eid}) SET x += n.props`,
  restoreRels: `UNWIND $rels AS r
MATCH (a {_eid: r.s}), (b {_eid: r.t})
CREATE (a)-[x:$(r.type)]->(b) SET x += r.props`,
  restoreClean: `MATCH (n) WHERE n._eid IS NOT NULL REMOVE n._eid RETURN count(n) AS n`,

  // --- read: cascade ---
  // One wave: closed items with a usable way whose needs are all open.
  wave: `MATCH (i:Item)-[:ENTER_BY]->(w:Way)
WHERE NOT i.id IN $open
  AND ${USABLE("w")}
  AND all(n IN [(w)-[:NEEDS]->(x:Item) | x.id] WHERE n IN $open)
WITH i, w ORDER BY w.rank, w.id
RETURN i.id AS id, collect(w.id) AS ways
ORDER BY id`,

  // Whole cascade in one statement (for agents). $steps should be the number of items.
  cascadeOneShot: `WITH ${OPEN_FROM("$held")} AS opened
UNWIND opened AS id
RETURN collect(DISTINCT id) AS open`,

  // Why is $id closed: paths through closed items and usable ways,
  // ending at a closed item that has no usable way at all.
  why: WHY_PATHS("$open"),

  // The same, with the open set worked out from $held in the statement (for agents).
  whyOneShot: `WITH ${OPEN_FROM("$held")} AS open
${WHY_PATHS("open")}`,

  // What opens only with waits, and in what order (for agents). Step 1 opens through a slow way
  // from what is open right away, step 2 thanks to step 1, and so on. One row per item:
  // the first way at its step by rank and id, and that way's wait.
  recovery: `WITH ${OPEN_FROM("$held", { slow: "false" })} AS fast
WITH fast, reduce(got = [], k IN range(1, $steps) |
  got + [(i:Item)-[:ENTER_BY]->(w:Way)
         WHERE NOT i.id IN (fast + [g IN got | g.id])
           AND ${USABLE("w", { slow: "true" })}
           AND all(n IN [(w)-[:NEEDS]->(x:Item) | x.id] WHERE n IN (fast + [g IN got | g.id]))
         | {id: i.id, name: i.name, step: k, way: w.id, label: w.label, wait: w.wait, rank: w.rank}]) AS got
UNWIND got AS g
WITH g ORDER BY g.step, g.id, g.rank, g.way
WITH g.id AS id, collect(g)[0] AS first
RETURN id, first.name AS name, first.step AS step, first.way AS way, first.label AS label, first.wait AS wait
ORDER BY step, id`,

  // "If you add one thing", as suggest() in cascade.js (for agents). Candidates:
  // each off, addable way that needs no missing root, and each missing root (not a factor)
  // with the off, addable ways that need it and no other missing root.
  // Counts are accounts open right away (now) and open at all, waits included (later).
  suggestOneShot: `MATCH (a:Item) WHERE a.kind = 'account'
WITH a ORDER BY a.id
WITH collect(a.id) AS accounts
OPTIONAL MATCH (r:Item) WHERE NOT (r)-[:ENTER_BY]->() AND coalesce(r.have, true) = false
WITH accounts, collect(r) AS roots
WITH accounts, roots, [r IN roots | r.id] AS missing,
  [(i:Item)-[:ENTER_BY]->(w:Way)
   WHERE NOT ((coalesce(w.on, false) OR w.id IN $extra) AND NOT w.id IN $off) AND w.addable = true
   | {id: w.id, text: coalesce(i.name, i.id) + ': ' + coalesce(w.label, w.id), needs: [(w)-[:NEEDS]->(x:Item) | x.id]}] AS addable
WITH accounts,
  [c IN addable WHERE none(n IN c.needs WHERE n IN missing) | {type: 'way', id: c.id, text: c.text, add: [], ways: [c.id]}] +
  [r IN roots WHERE coalesce(r.kind, '') <> 'factor' | {type: 'item', id: r.id, text: coalesce(r.name, r.id), add: [r.id],
    ways: [c IN addable WHERE r.id IN c.needs AND none(n IN c.needs WHERE n <> r.id AND n IN missing) | c.id]}] AS candidates
WITH accounts, candidates, ${OPEN_FROM("$held", { slow: "false" })} AS fast0
WITH accounts, candidates, fast0, ${OPEN_FROM("fast0", { slow: "true" })} AS slow0
UNWIND candidates AS c
WITH accounts, c, size([a IN accounts WHERE a IN fast0]) AS now_before, size([a IN accounts WHERE a IN slow0]) AS later_before,
  $extra + c.ways AS extra, [o IN $off WHERE NOT o IN c.ways] AS off
WITH accounts, c, now_before, later_before, extra, off,
  ${OPEN_FROM("$held + c.add", { slow: "false", extra: "extra", off: "off" })} AS fast
WITH accounts, c, now_before, later_before, fast,
  ${OPEN_FROM("fast", { slow: "true", extra: "extra", off: "off" })} AS slow
WITH c, now_before, later_before,
  [a IN accounts WHERE a IN fast] AS opens_now, [a IN accounts WHERE a IN slow AND NOT a IN fast] AS opens_later
WITH c, now_before, later_before, opens_now, opens_later,
  size(opens_now) AS now_after, size(opens_now) + size(opens_later) AS later_after
WHERE now_after > now_before OR later_after > later_before
RETURN c.type AS type, c.id AS id, c.text AS text, c.add AS add, c.ways AS ways,
  now_before, now_after, later_before, later_after, opens_now, opens_later
ORDER BY now_after DESC, later_after DESC, size(ways), id`,

  // Closed items that need each other through usable ways.
  rings: `MATCH p = (a:Item)-[:ENTER_BY|NEEDS*2..12]->(a)
WHERE NOT a.id IN $open
  AND all(n IN nodes(p) WHERE (n:Way AND ${USABLE("n")}) OR (n:Item AND NOT n.id IN $open))
RETURN [n IN nodes(p) WHERE n:Item | n.id] AS ring, length(p) AS len
ORDER BY len
LIMIT 500`,
});
