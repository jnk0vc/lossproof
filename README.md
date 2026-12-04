# Lossproof

Lose your phone. Which of your accounts can you still get into, and why not the others?

Lossproof keeps the answer as a graph on [Relate](https://github.com/relatedb/relate): every account, every way into it, and what each way needs. A web page and an AI agent ask that graph in Cypher, so every answer comes with the path that explains it and can be run again by anyone.

Try the page: https://lossproof.jank0vic.com

Lossproof is a tool for getting ready before something is lost. It stores which ways into an account exist, never a password, a code or a key.

![Pressing Slack shows the path that closes it and the statement behind the answer](docs/path-slack.png)

## Use case

Accounts lean on each other. A chat app sends its sign-in code to an email inbox, the inbox asks for a code from an authenticator app, and the app lives on a phone. Each service documents its own sign-in and recovery, but nothing shows how they chain together for one person. The relationships that matter are "this account can be entered this way" and "this way needs that thing".

## How it uses Relate

- Mode: single file. The store is [`demo/demo.rl`](demo/demo.rl), and an agent reads it through `relate serve --database demo/demo.rl --mcp stdio --read-only` (configured in [`.mcp.json`](.mcp.json)). The web page runs the same model in memory, on Relate WASM in the browser.
- Why this mode: one person's accounts are a small graph, so a single file is the natural unit. It can be handed to an agent and opened read-only as it is. The page needs no server, so what you enter stays on your device.
- What the graph models: every account, every way into it, and what each way needs, as `(:Item)-[:ENTER_BY]->(:Way)-[:NEEDS]->(:Item)`. Losing a phone is a question to this graph, not a write.

## Where the data lives

[`demo/demo.rl`](demo/demo.rl): one file with 86 nodes and 146 relationships, a fictional person with seven services. `npm run demo:build` rebuilds it, and [Your own graph](#your-own-graph) builds one from your own choices.

## Setup and run

### With an agent

You need Node 22 or later and the `relate` CLI (1.1.0) on your `PATH`.

```bash
git clone https://github.com/jnk0vc/lossproof
cd lossproof
npm install
```

Open the folder in an MCP client that reads `.mcp.json` (Claude Code does). The server is read-only. Start with:

```text
Read the guide on the Meta node of the lossproof database
(MATCH (m:Meta) RETURN m.guide AS guide), and answer my questions the way it says.
```

Then ask in your own words. These are the questions the store is built for:

1. I'm abroad. My phone was stolen and my computer is at home. Which of my accounts can I still get into?
2. Why can't I get into Slack?
3. What comes back if I wait, and in what order?
4. What one thing should I set up today so this hurts less next time?

The store explains itself: the guide on the `Meta` node describes the model and gives one statement for each question.

### In the browser

Open the page, pick the services you use, and choose what is lost. Press an account to see the path that closes it, then "Show the query behind this" for the statement and its parameters.

To run it locally:

```bash
npm install
python3 -m http.server 8861 --directory dist
```

Then open http://localhost:8861/.

## The graph

```text
(:Item)-[:ENTER_BY]->(:Way)-[:NEEDS]->(:Item)
```

- An `Item` is something a person holds (a phone, a password, an ID card) or an account.
- A `Way` is one way into an item, such as "password + authenticator app code". It works only when every item it needs is open.
- An item opens when one of its ways works. Things in the hand have no way in: they are simply held or lost.

Each way says where it comes from: `basis` is `official` (read on the service's own help page, with `source` and `evidence`), `session` (already signed in on a device) or `typical` (an assumption, and labelled as one). `slow` marks a wait, such as some days or a visit to a shop.

Losing something is not a write. The scene is passed as parameters (`$held` is what is still at hand), so the same read-only store answers any "what if".

## Four questions, one statement each

| Question | What comes back | What the statement uses |
|---|---|---|
| What do I lose? | the ids that still open | `reduce` over a pattern comprehension: each step opens what the step before made reachable |
| Why can I not get into this account? | paths from the account down to the thing that is lost or was never set up | a variable-length path over `ENTER_BY` and `NEEDS` |
| What comes back if I wait, and in what order? | one row per item, with the step it opens at and the way it opens through | two `reduce` passes, the second one keeping the step |
| What one thing should I set up today? | candidates ranked by how many accounts they open | the same cascade, run once per candidate inside one statement |

The second one is the reason this is a graph. Its core is:

```cypher
MATCH p = (a:Item {id: $id})-[:ENTER_BY|NEEDS*0..16]->(end:Item)
WHERE NOT end.id IN open
  AND all(n IN nodes(p) WHERE ...)   // every way on the path counts, every item on it is closed
  AND size([(end)-[:ENTER_BY]->(u:Way) WHERE ... | u]) = 0   // and the last item has no way left
```

For the demo person without phone and computer, asking about Slack returns, among others:

```text
Slack
 -> [Code sent to your email (2FA off)]
 -> Your main email inbox
 -> [Gmail is your main email (assumed)]
 -> Google Account
 -> [Password + authenticator app code]
 -> Authenticator app
 -> [App on your phone (assumed)]
 -> Phone
```

Nobody wrote "Slack depends on your phone" anywhere. It follows from four facts that were entered separately.

All statements are in [`src/core/queries.js`](src/core/queries.js). The page runs its queries on Relate WASM in a worker; `relate serve` runs the agent's statements natively over MCP. [`scripts/mcp-check.js`](scripts/mcp-check.js) checks that both give the same answers.

## What we measured, and what we did not find

We asked whether the graph makes an agent's answers more accurate. Ten questions, with answer keys computed by the code in `src/core`, were given to two models in two ways: with the graph over MCP, and with the same facts written out as plain text and no tools.

| Size | Model | Graph over MCP | Same facts as text |
|---|---|---|---|
| 7 services (28 items, 57 ways) | Sonnet | 10 / 10 | 10 / 10 |
| 7 services | Haiku | 10 / 10 | 9 / 10 |
| 20 services (52 items, 147 ways) | Sonnet | 10 / 10 | 10 / 10 |
| 20 services | Haiku | 9 / 10 | 8 / 10 |

At this size the graph did not make the answers more accurate. A capable model gets every question right from the text alone, and a one-question difference in a single run is noise. The agent with the graph also read more, not less: 29,000 to 73,000 characters of tool replies per run, against 13,000 and 29,000 characters of text.

Read these numbers as a first look. Each cell is one run, made through sub-agents whose tools were not fully locked down. One cell was repeated: Haiku with the graph scored 9 on the small set, the miss showed a gap in the guide, and the 10 above is the run after the guide was fixed (both answer files are in `eval/results`). In one run Sonnet ignored the guide's statements, read the whole graph with two queries and worked the answers out by itself. The guide has had a few notes added since these runs.

What the graph gives instead is that an answer can be checked:

- Each answer is one statement with its parameters. Run it again and you get the same rows.
- The reason is a path returned by the database, not a paragraph a model composed.
- The page and the agent ask the same graph with the same path query (the agent's copy also works out what is open, so it is a single call). `npm run mcp:check` checks that the statements return the same rows over MCP as in the engine the page runs on.

The questions, the answer keys and the scoring are in [`eval/`](eval/):

```bash
npm run eval:make
npm run eval:score -- small eval/results/small-sonnet-graph.json
```

## Check it yourself

```bash
npm test             # 230 tests on the model, the statements and the page logic
npm run demo:build   # rebuild demo/demo.rl from the catalog and the fictional person
npm run demo:verify  # the file carries the guide, and one statement matches the step-by-step cascade
npm run mcp:check    # 19 checks: answers over MCP equal the answers of the local engine
```

`mcp:check` needs the `relate` CLI; set `RELATE_BIN` when it is not at `~/.local/bin/relate`.

## Your own graph

The browser build of Relate cannot write a `.rl` file, so the page saves a JSON export ("Save for your AI agent"). Build a store from it and point your agent at that file:

```bash
npm run rl -- lossproof.json my.rl
relate serve --database my.rl --mcp stdio --read-only
```

The export holds your choices (which services, which ways are set up) and the guide. It holds no secrets.

## Where the facts come from

The catalog covers 20 services: Google, Apple, Microsoft, Proton, GitHub, AWS (root user), 1Password, Bitwarden, Slack, Dropbox, Discord, X, Facebook, Instagram, PayPal, Telegram, LINE, WhatsApp, Signal, and a bank with a typical setup.

Sign-in and recovery ways were read from each service's own help pages. The notes are in [`research/`](research/), one file per service, each claim with its URL and heading, and each file with the date it was checked. A way read from a page carries that source in the graph. Anything else is marked as an assumption, and the agent is told to say so.

## Limits

- For questions you have not answered, the page shows the worst case. The demo store fixes the most common setup instead and marks it as assumed, so the two can show different counts until the questions are answered.
- The graph models what the help pages say, not what a support desk may do for you. Last-resort requests to support are kept as notes on the account and are not counted as ways.
- Carrier rules for getting a phone number back were read for Japan (NTT Docomo, au, SoftBank).
- The bank is a typical setup, not a real bank.
- Services change their rules, so a way in the catalog can be out of date.

## Built with

- Relate 1.1.0: `@relate/relate-wasm` in a browser worker, `@relate/relate` to build the `.rl` file, and the `relate` CLI as a read-only MCP server
- [BudouX](https://github.com/google/budoux) for Japanese line breaks, [Simple Icons](https://simpleicons.org/) for service logos
- Written with Claude Code

## License

[MIT](LICENSE). Relate and BudouX keep their own licenses (listed in `vendor/NOTICE.txt` after `npm install`), and the logo shapes come from Simple Icons (CC0). The names and logos of the services belong to their owners.
