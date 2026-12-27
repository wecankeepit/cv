/**
 * harness.js: hands a visitor's wish to a coding harness that works on the site's public code in the visitor's own browser.
 *
 * Which harness and which model, and where they run, is the gateway's choice; its run contract describes the messages. Its page stands in
 * a frame of the site, which must stay in sight: it says what runs there. What comes back is a git diff, made in the visitor's browser and
 * to be treated like anything they type; carry.js takes it over to the site.
 *
 *   const harness = harnessIn(frame, { address: "https://gateway.example/work-on.html", repo: "owner/name" });
 *   await harness.can()                    whether this browser can run one; nothing large is fetched for the answer
 *   await harness.work({ wish, commit, patch, ticket, say: (words) => {} })
 *   -> { id, reply, step, patch, commit, by, seconds, calls, cut }        step: this wish alone; patch: everything against the commit
 *   `ticket`, from the site's server (server/free.js, workTicket), is optional: with one, the harness may use the gateway's own free models.
 *   harness.rate(id, good)                 tells the gateway once whether the visitor got something from that work, for its ranking
 *   harness.stop()                         ends the work: work() then fails with kind "stopped"
 */
function harnessIn(frame, { address, repo, wait = 15000, limit = 15 * 60 * 1000 }) {
  const home = new URL(address).origin;
  let ready = null, current = null, count = 0;
  const tell = (m) => frame.contentWindow && frame.contentWindow.postMessage(m, home);
  const failure = (kind, words) => Object.assign(new Error(words), { kind });
  const settle = (how, value) => { const was = current; current = null; clearTimeout(was.timer); was[how](value); };

  window.addEventListener('message', (e) => {
    const m = e.data;
    if (e.origin !== home || e.source !== frame.contentWindow || !m || typeof m !== 'object') return;
    if (m.type === 'bw-ready' && ready) ready.answer(m.can === true);
    if (!current || m.id !== current.id) return;
    if (m.type === 'bw-progress' && typeof m.say === 'string') current.say(m.say.slice(0, 200));
    if (m.type === 'bw-done') settle('done', { ...m, step: String(m.step || ''), patch: String(m.patch || ''), reply: String(m.reply || '').slice(0, 4000) });
    if (m.type === 'bw-failed') settle('fail', failure(String(m.kind), String(m.say || 'It did not work.').slice(0, 300)));
  });

  function can() {
    if (ready) return ready.promise;
    ready = {};
    ready.promise = new Promise((done) => {
      const ask = setInterval(() => tell({ type: 'bw-hello' }), 300);
      const late = setTimeout(() => ready.answer(false), wait);
      ready.answer = (yes) => { clearInterval(ask); clearTimeout(late); done(yes); };
    });
    frame.src = address;
    return ready.promise;
  }

  /** The frame is emptied: whatever runs in it ends at once, and the next wish starts afresh. */
  function drop(kind, words) {
    if (!current) return;
    ready = null;
    frame.src = 'about:blank';
    settle('fail', failure(kind, words));
  }
  const stop = () => drop('stopped', 'Stopped.');

  async function work({ wish, commit, patch, ticket, say = () => {} }) {
    stop();
    if (!(await can())) throw failure('unsupported', 'This browser cannot run a coding harness.');
    return new Promise((done, fail) => {
      const id = `w${++count}`;
      current = { id, say, done, fail, timer: setTimeout(() => drop('late', 'It took too long.'), limit) };
      tell({ type: 'bw-work', id, job: 'change-repo', repo, wish, ...(commit ? { commit } : {}), ...(patch ? { patch } : {}), ...(ticket ? { ticket } : {}) });
    });
  }

  const rate = (id, good) => tell({ type: 'bw-outcome', id, good });

  return { can, work, rate, stop };
}
