// Ten questions about the demo person. Each answer is worked out here by the core (no model involved),
// so a model's answer can be marked right or wrong by comparing ids.
import { defaultHeld, listWays } from "../src/core/store.js";
import { assess, suggest } from "../src/core/cascade.js";

/** @typedef {import('../src/core/schema.js').Run} Run */

const without = (/** @type {Run} */ run, /** @type {string[]} */ lost) => defaultHeld(run).filter((id) => !lost.includes(id));
const accounts = (/** @type {Run} */ run, /** @type {string[]} */ lost, /** @type {string[]} */ status) =>
  assess(run, { held: without(run, lost) }).items.filter((i) => i.kind === "account" && status.includes(i.status)).map((i) => i.id);

/** The accounts open right away once one thing has been prepared (suggest's candidate). */
function withPrepared(/** @type {Run} */ run, /** @type {string[]} */ lost, /** @type {string} */ id) {
  const c = suggest(run, { held: without(run, lost) }).find((x) => x.id === id);
  if (!c) throw new Error(`${id} is not something to prepare in this scene`);
  return c.opens.now;
}

/** @type {{ id: string, ask: string, expect: (run: Run) => string[] | "unknown" }[]} */
export const QUESTIONS = [
  {
    id: "q1",
    ask: "I lose my phone. Which of my accounts can I not get into right away?",
    expect: (run) => accounts(run, ["phone"], ["later", "never"]),
  },
  {
    id: "q2",
    ask: "I lose my phone and my computer. Which accounts can I get back into after a wait, but not right away?",
    expect: (run) => accounts(run, ["phone", "computer"], ["later"]),
  },
  {
    id: "q3",
    ask: "I lose my phone and my computer. Which accounts can I not get back into at all, even after waiting?",
    expect: (run) => accounts(run, ["phone", "computer"], ["never"]),
  },
  {
    id: "q4",
    ask: "I lose my phone, my computer and my ID card. Which accounts can I get back into after a wait?",
    expect: (run) => accounts(run, ["phone", "computer", "idcard"], ["later"]),
  },
  {
    id: "q5",
    ask: "I lose my phone and my computer. Apple comes back only after a wait. Which item has to come back first for Apple to open?",
    expect: (run) => {
      const a = assess(run, { held: without(run, ["phone", "computer"]) });
      const hit = a.slow.open.get("apple");
      if (!hit || a.fast.open.has("apple")) throw new Error("apple is not a later account in this scene");
      const ways = new Map(listWays(run).map((w) => [w.id, w]));
      return [...new Set(hit.ways.flatMap((id) => ways.get(id)?.needs ?? []).filter((n) => !a.fast.open.has(n)))];
    },
  },
  {
    id: "q6",
    ask: "Before I lose my phone and my computer, I get a security key and set it up everywhere it can be added. Which accounts can I then get into right away?",
    expect: (run) => withPrepared(run, ["phone", "computer"], "seckey"),
  },
  {
    id: "q7",
    ask: "I lose my phone and my computer. Which one thing, prepared beforehand, opens the most accounts right away? Give the id of the item or the way.",
    expect: (run) => {
      const list = suggest(run, { held: without(run, ["phone", "computer"]) });
      const best = Math.max(...list.map((c) => c.now.after));
      return list.filter((c) => c.now.after === best).map((c) => c.id);
    },
  },
  {
    id: "q8",
    ask: "Slack can send me a sign-in code by email. Which account do I have to be in to read that email?",
    expect: (run) => listWays(run).filter((w) => w.of === "inbox" && w.on).flatMap((w) => w.needs),
  },
  {
    id: "q9",
    ask: "Before I lose my phone and my computer, I print Google's backup codes and keep them at home. Which accounts can I then get into right away?",
    expect: (run) => withPrepared(run, ["phone", "computer"], "google.codes"),
  },
  {
    id: "q10",
    ask: "I lose my phone. Can I still get into my Netflix account?",
    expect: () => "unknown",
  },
];
