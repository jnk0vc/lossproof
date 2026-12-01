// A dump for AI agents: the person's answers written into the graph, so queries need no scenario parameters.
import { Q } from "./queries.js";
import { ITEM, WAY, META } from "./schema.js";
import { dump } from "./store.js";
import { questionsFor, scenario } from "./whatif.js";

/** @typedef {import('./schema.js').Run} Run */
/** @typedef {import('./schema.js').Dump} Dump */

/** Stored on the Meta node, so an agent that opens the file knows how to read it. */
export const AGENT_GUIDE = `Lossproof: which accounts one person can still get into after losing things.

(:Item {id, kind, name}) is something the person holds, or an account (kind = 'account').
(:Item)-[:ENTER_BY]->(:Way {id, label, on, slow, basis, source}) is one way into that item.
(:Way)-[:NEEDS]->(:Item): the way works only when every item it needs is open.
A way counts when on = true. slow = true means a wait (days, or a visit to a shop).
basis: official = read on the service's own page (see source), session = already signed in on a device, typical = an assumption.

Things held in the hand are the items with no way in (have = false means the person does not have it):
${Q.roots}

To ask "what if I lose X", run this with read_cypher:
${Q.cascadeOneShot}
Parameters: $held = the held ids minus what is lost. $steps = the number of Item nodes. $allowSlow = false for what opens right away, true to include waits. $extra and $off = way ids to try adding or taking away ([] for none). $fresh = true to leave out signed-in sessions.
An account that is not in the result is one the person cannot get into.

(:Meta).assumed lists the questions the person left unanswered. The ways behind those are the most common setup, not something this person said.
`;

/**
 * The graph as a dump, with the answers written in: ways turned on or off and items the person has.
 * Unanswered or skipped questions use their default answer and are listed in Meta.assumed.
 * The database is not changed.
 * @param {Run} run
 * @param {{ services: string[], answers?: Record<string, string>, skipped?: string[], now?: Date }} args
 * @returns {Dump}
 */
export function exportDump(run, { services, answers = {}, skipped = [], now = new Date() }) {
  const questions = questionsFor(services);
  const skip = new Set(skipped);
  /** @type {Record<string, string>} */
  const given = {};
  for (const q of questions) if (answers[q.id] !== undefined && !skip.has(q.id)) given[q.id] = answers[q.id];
  const sc = scenario({ questions, answers: given });
  const off = new Set(sc.off);
  const extra = new Set(sc.extra);
  const have = new Set(sc.have);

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
  meta.props.assumed = questions.filter((q) => given[q.id] === undefined).map((q) => q.id).sort();
  meta.props.guide = AGENT_GUIDE;
  return d;
}
