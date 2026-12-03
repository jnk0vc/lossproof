// A dump for AI agents: the person's answers written into the graph, so queries need no scenario parameters.
import { Q } from "./queries.js";
import { ITEM, WAY, META, KIND_LABELS } from "./schema.js";
import { dump } from "./store.js";
import { questionsFor, scenario } from "./whatif.js";

/** @typedef {import('./schema.js').Run} Run */
/** @typedef {import('./schema.js').Dump} Dump */

/** Stored on the Meta node, so an agent that opens the file knows how to read it. */
export const AGENT_GUIDE = `Lossproof: which accounts one person can still get into after losing things.

(:Item {id, kind, name}) is something the person holds, or an account (kind = 'account').
Every item also carries a second label that says the same as kind: ${KIND_LABELS.join(", ")}.
(:Item)-[:ENTER_BY]->(:Way {id, label, on, slow, basis, source}) is one way into that item.
(:Way)-[:NEEDS]->(:Item): the way works only when every item it needs is open.
A way counts when on = true. slow = true means a wait (days, or a visit to a shop); wait says how long when the page gives it.
basis: official = read on the service's own page (see source and evidence), session = already signed in on a device, typical = an assumption.
An account can also carry last_resort, last_resort_wait and last_resort_source: what the service offers when no way works, such as a request to its support. These are notes, not ways, and the statement below does not count them.

Things held in the hand are the items with no way in (have = false means the person does not have it):
${Q.roots}

To ask "what if I lose X", run this with read_cypher:
${Q.cascadeOneShot}
Parameters: $held = the held ids minus what is lost. $steps = the number of Item nodes. $allowSlow = false for what opens right away, true to include waits. $extra and $off = way ids to try adding or taking away ([] for none).
$fresh = false when something is lost: a session on a lost device already stops, because that way needs the device. Use true only to ask what opens from a brand-new device with nothing signed in.
An account that is not in the result is one the person cannot get into.

(:Meta).assumed lists the questions the person left unanswered, each with the answer that was assumed. The ways behind those are the most common setup, not something this person said.
(:Meta).said lists what the person said they have set up or kept.
`;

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
