// The catalog: base items and real services, with lookup.
import * as base from "./base.js";
import google from "./services/google.js";
import apple from "./services/apple.js";
import microsoft from "./services/microsoft.js";
import github from "./services/github.js";
import onePassword from "./services/1password.js";
import slack from "./services/slack.js";
import proton from "./services/proton.js";
import aws from "./services/aws.js";
import bitwarden from "./services/bitwarden.js";
import dropbox from "./services/dropbox.js";
import telegram from "./services/telegram.js";
import line from "./services/line.js";
import discord from "./services/discord.js";
import x from "./services/x.js";
import facebook from "./services/facebook.js";
import instagram from "./services/instagram.js";
import paypal from "./services/paypal.js";
import whatsapp from "./services/whatsapp.js";
import signal from "./services/signal.js";
import bank from "./services/bank.js";
import { globalQuestions } from "./questions.js";

/** @typedef {import('../core/schema.js').Item} Item */
/** @typedef {import('./base.js').CatalogWay} CatalogWay */

/**
 * @typedef {object} LastResort
 * @property {string} text
 * @property {string} text_ja
 * @property {string|null} wait   as a way's wait: a short phrase that reads after "after"; details go in text
 * @property {string} [wait_ja]  the same wait in Japanese (「〜のあと」「〜後」)
 * @property {string} source
 * @property {string} heading
 *
 * @typedef {object} Service
 * @property {string} id
 * @property {string} name
 * @property {string} name_ja
 * @property {string|null} checked   date the research was checked (null for typical-only services)
 * @property {Item[]} items          created with the service; ids are `<service>.<name>`
 * @property {CatalogWay[]} ways
 * @property {LastResort|null} lastResort
 * @property {Question[]} [questions] asked instead of showing these ways one by one; ids are `<service>.<name>`
 *
 * One question replaces a group of ways that change together (for example "two-factor on or off").
 * Its range is every way named in its answers' `on`. Picking an answer makes the range ways in that
 * answer's `on` usable and the rest of the range unusable. Ways outside every range keep their own `on`.
 * A service question's default answer uses exactly the range ways that are `on: true` in the catalog.
 *
 * @typedef {object} QuestionOption
 * @property {string} id
 * @property {string} label
 * @property {string} label_ja
 * @property {string[]} on      way ids usable with this answer
 * @property {string[]} [have]  root item ids this answer means you have
 * @property {string} if        the answer as a fact that reads after "If " ("Google checks you with a code by text")
 * @property {string} if_ja     the same, read between 「もし」 and 「なら」 (「Googleの確認がSMSのコード」)
 *
 * @typedef {object} Question
 * @property {string} id
 * @property {string} text
 * @property {string} text_ja
 * @property {string} default   id of the answer assumed when the question is not answered
 * @property {QuestionOption[]} options
 */

export const BASE = Object.freeze({ items: base.items, ways: base.ways });

/** @type {readonly Service[]} */
export const SERVICES = Object.freeze([
  google, apple, microsoft, proton, github, aws, onePassword, bitwarden, slack,
  dropbox, discord, x, facebook, instagram, paypal, telegram, line, whatsapp, signal, bank,
]);

const byId = new Map(SERVICES.map((s) => [s.id, s]));

/** @param {string} id @returns {Service} */
export function getService(id) {
  const s = byId.get(id);
  if (!s) throw new Error(`Unknown service id: ${id}`);
  return s;
}

/** @returns {string[]} */
export const serviceIds = () => SERVICES.map((s) => s.id);

export { globalQuestions };
