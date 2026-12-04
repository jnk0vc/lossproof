// A dump for AI agents: the person's answers written into the graph, so queries need no scenario parameters.
import { Q } from "./queries.js";
import { ITEM, WAY, META, KIND_LABELS } from "./schema.js";
import { dump } from "./store.js";
import { questionsFor, scenario } from "./whatif.js";
import { syncCatalog, applyChoices } from "./setup.js";
import { demo } from "../data/demo.js";

/** @typedef {import('./schema.js').Run} Run */
/** @typedef {import('./schema.js').Dump} Dump */

/** Stored on the Meta node, so an agent that opens the file knows how to read it. */
export const AGENT_GUIDE = `Lossproof: which accounts one person can still get into after losing things.

Answer from the rows the statements below return, and show the path in the graph as the reason.
When the graph does not say something (a service, a way, a wait time), say so instead of guessing.

(:Item {id, kind, name}) is something the person holds, or an account (kind = 'account').
Every item also carries a second label that says the same as kind: ${KIND_LABELS.join(", ")}.
(:Item)-[:ENTER_BY]->(:Way {id, label, on, slow, basis, source}) is one way into that item.
(:Way)-[:NEEDS]->(:Item): the way works only when every item it needs is open.
An item opens when one of its ways counts and every item that way needs is open.
A way counts when on = true. slow = true means a wait (days, or a visit to a shop); wait says how long when the page gives it.
basis: official = read on the service's own page (see source and evidence), session = already signed in on a device, typical = an assumption.
An account can also carry last_resort, last_resort_wait and last_resort_source: what the service offers when no way works, such as a request to its support. These are notes, not ways, and the statements below do not count them.
To read them: MATCH (a:Item {id: $id}) RETURN a.last_resort AS last_resort, a.last_resort_wait AS wait, a.last_resort_source AS source
A null last_resort means the graph has no such note for that account.

The accounts (the statements also return ids that are not accounts, such as a phone number or an inbox):
MATCH (a:Item) WHERE a.kind = 'account' RETURN a.id AS id, a.name AS name ORDER BY id

Things held in the hand are the items with no way in (have = false means the person does not have it):
${Q.roots}

Each question below is one read-only statement: run it with read_cypher, with the parameters listed.
Parameters every statement takes:
$held = ids of the things at hand: the ids from the query above, minus what is lost. Something out of reach (a computer left at home) counts as lost. Only ids of items.
$steps = the number of Item nodes (MATCH (i:Item) RETURN count(i) AS n).
$extra = way ids to try as if turned on, $off = way ids to try as if turned off ([] for none; $off wins).
$fresh = false when something is lost: a session on a lost device already stops, because that way needs the device. Use true only to ask what opens from a brand-new device with nothing signed in.

1. What do I lose?
${Q.cascadeOneShot}
More parameters: $allowSlow = false for what opens right away, true to include waits.
One row: open = the ids that open, held ids included. An account that is not in the list is one the person cannot get into.
Run it with $allowSlow false and true: in both = open now, only in the second = back after a wait, in neither = lost.

2. Why can I not get into this account?
${Q.whyOneShot}
More parameters: $id = the item to explain. $allowSlow = false to ask why it does not open right away, true to ask why it does not open even with waits. $limit = the number of paths (5 is enough).
Rows, shortest first: chain = a path from $id, alternating item, way, item, way, ... ({id, text, way}; way = true for a way). Each way in it counts but needs the next item, which is closed too. The last item is closed and has no way that counts: that is the cause, often a lost thing or something never set up. len = the path length.
Each row is one path; the item stays closed because every way into it is blocked, so read all rows before you answer.
No rows: $id is open in this scene.
To ask whether something can be set up again (an app on a new phone), run this on that item with $allowSlow = true: setting up again is a slow way. A path that returns to an item already on it is a loop: say so.

3. What comes back if I wait, and in what order?
${Q.recovery}
No $allowSlow. Rows, one per item that opens only with waits, in order: id, name, step, way, label, wait.
step 1 = opens through a slow way from what is open right away, step 2 = opens thanks to something from step 1, and so on: a step can only start when the step before it is done.
way and label = the way it opens through at that step (the first by rank), wait = that way's wait text, null when the page gives no time (it is still a wait).
An item that is not open right away and is not in the rows does not come back, even with waits.

4. What one thing should I set up today?
${Q.suggestOneShot}
No $allowSlow. $held = the scene to prepare for, such as the held ids minus the phone. Rows, best first: one per thing to add that opens more accounts, right away or after a wait.
type = 'way': turn on one way that is off and can be added (id = the way id). type = 'item': prepare one thing the person does not have (id = the item id, such as backup codes) and set up the ways listed in ways, which need it.
text = what it is. now_before / now_after = accounts open right away without and with it. later_before / later_after = accounts open with waits included, without and with it.
opens_now = the accounts open right away with it, opens_later = the accounts open only after a wait with it.
No rows: no single thing opens more accounts in this scene.
To answer "what if I had already prepared X?", read the row whose id is X: opens_now and opens_later are the answer. Adding X to $held alone changes nothing, because the ways that need X are off until they are set up. To ask statement 1 instead, add the row's add to $held and the row's ways to $extra.

(:Meta).assumed lists the questions the person left unanswered, each with the answer that was assumed. The ways behind those are the most common setup, not something this person said.
(:Meta).said lists what the person said they have set up or kept.
Both can be missing (the bundled demo has neither). Then every way with basis = typical is an assumption: say so when an answer rests on one.
`;

/**
 * Write the guide and the time onto the Meta node of a graph built in place (the demo .rl).
 * @param {Run} run
 * @param {{ now?: Date }} [args]
 */
export function writeGuide(run, { now = new Date() } = {}) {
  const n = run(Q.metaGuide, { guide: AGENT_GUIDE, exported: now.toISOString() }).rows[0]?.n ?? 0;
  if (!n) throw new Error("No Meta node: the database was not set up with init()");
}

/**
 * The fictional demo person, built into an empty database, with the guide on Meta.
 * @param {Run} run
 * @param {{ now?: Date }} [args]
 */
export function buildDemo(run, { now = new Date() } = {}) {
  syncCatalog(run, { services: demo.services });
  applyChoices(run, { on: demo.on });
  writeGuide(run, { now });
}

/**
 * One unanswered question as an agent can repeat it: the question and the answer that was assumed.
 * @param {import('../catalog/index.js').Question} q
 */
export function assumedLine(q) {
  const label = q.options.find((o) => o.id === q.default)?.label ?? q.default;
  return `${q.text} Assumed: ${label}`;
}

/**
 * The graph as a dump, with the answers written in: ways turned on or off and items the person has.
 * Unanswered or skipped questions use their default answer and are listed in Meta.assumed.
 * `have` is what the person said they have: its items are held and its ways on (over what the answers say),
 * and each one's `said` (in English) is listed in Meta.said.
 * The database is not changed.
 * @param {Run} run
 * @param {{ services: string[], answers?: Record<string, string>, skipped?: string[], have?: { add: string[], ways: string[], said: string }[], now?: Date }} args
 * @returns {Dump}
 */
export function exportDump(run, { services, answers = {}, skipped = [], have: said = [], now = new Date() }) {
  const questions = questionsFor(services);
  const skip = new Set(skipped);
  /** @type {Record<string, string>} */
  const given = {};
  for (const q of questions) if (answers[q.id] !== undefined && !skip.has(q.id)) given[q.id] = answers[q.id];
  const sc = scenario({ questions, answers: given });
  const turnedOn = new Set(said.flatMap((h) => h.ways));
  const off = new Set(sc.off.filter((w) => !turnedOn.has(w)));
  const extra = new Set([...sc.extra, ...turnedOn]);
  const have = new Set([...sc.have, ...said.flatMap((h) => h.add)]);

  const d = structuredClone(dump(run));
  const meta = d.nodes.find((n) => n.labels.includes(META));
  if (!meta) throw new Error("No Meta node: the database was not set up with init()");
  for (const n of d.nodes) {
    const id = /** @type {string} */ (n.props.id);
    // $off wins over $extra, as in the queries.
    if (n.labels.includes(WAY)) {
      if (off.has(id)) n.props.on = false;
      else if (extra.has(id)) n.props.on = true;
    } else if (n.labels.includes(ITEM) && have.has(id)) {
      n.props.have = true;
    }
  }
  meta.props.exported = now.toISOString();
  meta.props.assumed = questions.filter((q) => given[q.id] === undefined).map(assumedLine).sort();
  meta.props.said = said.map((h) => h.said);
  meta.props.guide = AGENT_GUIDE;
  return d;
}
