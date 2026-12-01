// All Cypher lives here. Read-only queries take the scene as parameters and never write.

// A way is usable when it is set up (or assumed via $extra), not turned off via $off
// ($off wins over $extra), fast unless $allowSlow, and not a signed-in session when $fresh.
const USABLE = (w) =>
  `(${w}.on = true OR ${w}.id IN $extra) AND NOT ${w}.id IN $off` +
  ` AND (${w}.slow = false OR $allowSlow) AND (NOT $fresh OR coalesce(${w}.basis, '') <> 'session')`;

/** Max hops for path searches (Item -> Way -> Item counts as 2). */
export const MAX_HOPS = 16;

export const Q = Object.freeze({
  meta: `MERGE (m:Meta {id: 'meta'}) SET m.app = $app, m.schema = $schema RETURN m.id AS id`,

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
  cascadeOneShot: `WITH reduce(open = $held, k IN range(1, $steps) |
  open + [(i:Item)-[:ENTER_BY]->(w:Way)
          WHERE NOT i.id IN open
            AND ${USABLE("w")}
            AND all(n IN [(w)-[:NEEDS]->(x:Item) | x.id] WHERE n IN open) | i.id]) AS opened
UNWIND opened AS id
RETURN collect(DISTINCT id) AS open`,

  // Why is $id closed: paths through closed items and usable ways,
  // ending at a closed item that has no usable way at all.
  why: `MATCH p = (a:Item {id: $id})-[:ENTER_BY|NEEDS*0..${MAX_HOPS}]->(end:Item)
WHERE NOT end.id IN $open
  AND all(n IN nodes(p) WHERE (n:Way AND ${USABLE("n")}) OR (n:Item AND NOT n.id IN $open))
  AND size([(end)-[:ENTER_BY]->(u:Way) WHERE ${USABLE("u")} | u]) = 0
RETURN [n IN nodes(p) | {id: n.id, text: coalesce(n.name, n.label), text_ja: coalesce(n.name_ja, n.label_ja), way: n:Way}] AS chain,
  length(p) AS len
ORDER BY len
LIMIT $limit`,

  // Closed items that need each other through usable ways.
  rings: `MATCH p = (a:Item)-[:ENTER_BY|NEEDS*2..12]->(a)
WHERE NOT a.id IN $open
  AND all(n IN nodes(p) WHERE (n:Way AND ${USABLE("n")}) OR (n:Item AND NOT n.id IN $open))
RETURN [n IN nodes(p) WHERE n:Item | n.id] AS ring, length(p) AS len
ORDER BY len
LIMIT 500`,
});
