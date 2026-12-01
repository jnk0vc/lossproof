// The order web/worker.js works requests in, kept apart from the worker so it can be checked under Node.
// Requests are worked one at a time. Before each one the turn ends, so requests sent meanwhile have arrived;
// of the 'result' requests waiting then, only the last is worked out and the older ones are answered as replaced.

/**
 * @template {{ type: string }} R
 * @param {(request: R) => Promise<void>} work   works a request out and replies
 * @param {(request: R) => void} replace         replies that a newer request replaced this one
 * @param {() => Promise<void>} [nextTurn]       resolves once the messages sent meanwhile have arrived
 * @returns {(request: R) => void} receive
 */
export function latestResultOnly(work, replace, nextTurn = () => new Promise((resolve) => setTimeout(resolve, 0))) {
  let waiting = [];
  let running = false;
  return (request) => {
    waiting.push(request);
    if (running) return;
    running = true;
    (async () => {
      while (waiting.length) {
        await nextTurn();
        const last = waiting.findLast((r) => r.type === 'result');
        const replaced = waiting.filter((r) => r.type === 'result' && r !== last);
        waiting = waiting.filter((r) => !replaced.includes(r));
        for (const r of replaced) replace(r);
        await work(waiting.shift());
      }
      running = false;
    })();
  };
}
