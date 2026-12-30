/* Turns the bot's own files into what the app shows. No network, no storage, no page access. */
(function (root) {
  'use strict';
  const LABEL = { kyun: 'Kyun mystery', scenario: 'Scenario', cards: 'Myth ya Sach', kahani: 'Kahani', versus: 'Versus', freealt: 'Free alternative',
    howmade: "How it's made", trend: 'Trend', top3: 'Top 3', comedy: 'Comedy', pov: 'POV', character: 'Tota', skit: 'Family skit', explain: 'Explainer', illusion: 'Eye illusion',
    animal: 'Cartoon animal', attitude: 'Things with attitude', react: 'Reaction', process: 'Rangoli' };
  const GENRE = { scifi: 'sci-fi', emotion: 'emotional' }; // the others read well as they are
  const genre = g => GENRE[g] || String(g || '').toLowerCase();
  const label = l => LABEL[l] || (l ? l[0].toUpperCase() + l.slice(1).replace(/_/g, ' ') : 'Other');
  const PLATFORM = { instagram: 'Instagram', youtube: 'YouTube', facebook: 'Facebook' };
  const JUDGE = 5; // reels per format before it can be judged (min_posts_to_judge in the bot)

  const num = v => { if (v === null || v === undefined || String(v).trim() === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
  const int = v => (v === null ? null : Math.round(v));
  const fix = (v, d) => (v === null ? null : Number(v.toFixed(d)));
  const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const DAY = 864e5;
  const dayOf = ms => new Date(ms + 5.5 * 36e5).toISOString().slice(0, 10); // the calendar day in India
  const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);

  function csv(text) {
    const out = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); out.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); out.push(row); }
    const head = out.shift() || [];
    return out.filter(r => r.length > 1).map(r => Object.fromEntries(head.map((h, i) => [h, r[i] === undefined ? '' : r[i]])));
  }

  function posts(rows) {
    const saved = rows.map(p => Date.parse(p.stats_at)).filter(Number.isFinite), now = saved.length ? Math.max(...saved) : Date.now();
    const list = rows.filter(p => p.status === 'posted').map(p => {
      const age = (now - Date.parse(p.posted_at)) / 36e5, reach = num(p.reach), seen = reach || 0, len = num(p.length_s), watch = num(p.avg_watch_s), skip = num(p.skip_rate);
      const per = k => (seen && num(p[k]) !== null ? fix(num(p[k]) / seen * 1000, 1) : null);
      return { key: p.id + ':' + p.platform, id: p.id, platform: p.platform, title: p.topic, lane: p.lane, format: label(p.lane), at: p.posted_at, day: p.posted_at.slice(0, 10), time: p.posted_at.slice(11, 16),
        length: int(len), age: Math.max(0, Math.round(age)), saved: !!p.stats_at, views: int(num(p.views)), reach: int(reach), likes: int(num(p.likes)), comments: int(num(p.comments)),
        shares: int(num(p.shares)), saves: int(num(p.saves)), watch: seen ? fix(watch, 1) : null, hold: skip !== null && seen ? Math.round(100 - skip) : null,
        watched: seen && watch && len ? Math.round(Math.min(watch / len, 1.5) * 100) : null, likes1k: per('likes'), counted: p.platform === 'instagram' && seen > 0 && age >= 20,
        link: !p.platform_id ? '' : p.platform === 'facebook' ? 'https://www.facebook.com/reel/' + encodeURIComponent(p.platform_id) : p.platform === 'youtube' ? 'https://www.youtube.com/shorts/' + encodeURIComponent(p.platform_id) : '' };
    });
    const ig = list.filter(x => x.counted);
    const join = a => (a.length === 1 ? a[0] : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
    for (const x of list) {
      if (x.platform !== 'instagram') { x.note = ''; continue; }
      if (!x.counted) { x.note = 'Too new. Numbers show up after about a day.'; continue; }
      const good = [], weak = [];
      for (const [k, w] of [['reach', 'reach'], ['hold', 'opening'], ['watched', 'watch time'], ['likes1k', 'likes']]) {
        const o = ig.filter(y => y !== x && y[k] !== null).map(y => y[k]); if (o.length < 3 || x[k] === null) continue;
        const m = median(o), q = m ? x[k] / m : 1; if (q >= 1.25) good.push(w); else if (q <= 0.75) weak.push(w);
      }
      if (x.shares) good.push(`shares (${x.shares})`);
      x.note = [good.length && `Better than usual: ${join(good)}.`, weak.length && `Weaker than usual: ${join(weak)}.`, !x.shares && 'Nobody shared it.', !good.length && !weak.length && 'Nothing else stood out.'].filter(Boolean).join(' ');
      const o = ig.filter(y => y !== x).map(y => y.reach); x.times = o.length >= 3 && median(o) ? x.reach / median(o) : null;
    }
    list.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
    return { list, savedAt: saved.length ? rows.find(p => Date.parse(p.stats_at) === now).stats_at : '' };
  }

  function growth(rows) {
    const out = {}, seen = new Set();
    for (const h of rows) {
      const v = num(h.reach), a = num(h.age_h); if (h.platform !== 'instagram' || !v || a === null || seen.has(h.id + a)) continue;
      seen.add(h.id + a); (out[h.id] = out[h.id] || []).push([a, Math.round(v)]);
    }
    for (const k in out) out[k].sort((x, y) => x[0] - y[0]);
    return out;
  }

  /* One past version of the daily report: the followers that day, and the new people reached the day before. */
  function reportFacts(t) {
    const d = /insights, (\d{4}-\d\d-\d\d)/.exec(t), f = /- instagram: (\d+)/.exec(t), n = /\((\d+) new people, (\d+) followers\)/.exec(t);
    return d ? { day: d[1], followers: f ? +f[1] : null, people: n ? +n[1] : null } : null;
  }
  function account(facts) { // oldest version first
    const days = {}, at = d => (days[d] = days[d] || { day: d, followers: null, people: null });
    for (const f of facts) { if (!f) continue; if (f.followers !== null) at(f.day).followers = f.followers; if (f.people !== null) at(addDays(f.day, -1)).people = f.people; }
    return Object.values(days).sort((a, b) => (a.day < b.day ? -1 : 1));
  }

  function review(t) {
    const pick = re => { const m = re.exec(t); return m ? m[1].trim() : ''; }, d = /insights, (\d{4}-\d\d-\d\d)/.exec(t);
    return { day: d ? d[1] : '', text: pick(/\nReview\n([\s\S]+)$/), leak: pick(/Biggest leak right now: (.+)/), next: pick(/Next step: (.+)/), sure: pick(/Overall confidence: (.+)/), full: t.trim() };
  }

  function config(t) {
    const list = s => (s ? s.split(',').map(x => x.trim()).filter(Boolean) : []), get = (re, s = t) => { const m = re.exec(s); return m ? m[1] : ''; };
    const lanes = get(/^lanes:\n([\s\S]*?)(?=^\S)/m), test = get(/^format_test:\n([\s\S]*?)(?=^\S|$(?![\s\S]))/m), on = {};
    for (const m of lanes.matchAll(/^  (\w+):\n    enabled: (true|false)/gm)) on[m[1]] = m[2] === 'true';
    return { on, next: list(get(/^try_next: \[(.*?)\]/m)), judge: +get(/^min_posts_to_judge: (\d+)/m) || JUDGE,
      test: { on: /^  enabled: true/m.test(test), name: get(/^  name: "?(.*?)"?\s*$/m, test), lanes: list(get(/^  lanes: \[(.*?)\]/m, test)), each: +get(/^  per_lane: (\d+)/m, test) || 0, days: +get(/^  judge_days: (\d+)/m, test) || 7 } };
  }

  function formats(cfg, meta, list) {
    const ig = list.filter(x => x.platform === 'instagram'), by = {};
    for (const x of ig) (by[x.lane] = by[x.lane] || []).push(x);
    const mt = meta.format_test || {}, same = mt.name === cfg.test.name, live = new Set(ig.map(x => x.id));
    const testing = cfg.test.on && cfg.test.lanes.length > 0 && !(same && mt.result);
    const test = testing ? { lanes: cfg.test.lanes.map(l => ({ lane: l, format: label(l), done: same ? (mt.reels || []).filter(r => r.lane === l && live.has(r.id)).length : 0, of: cfg.test.each })), days: cfg.test.days } : null;
    const now = testing ? cfg.test.lanes : meta.block ? [meta.block.lane] : [];
    const tried = Object.entries(by).map(([l, a]) => {
      const c = a.filter(x => x.counted);
      return { lane: l, format: label(l), reels: c.length, reach: median(c.map(x => x.reach)), shares: c.reduce((s, x) => s + (x.shares || 0), 0), now: now.includes(l), left: Math.max(0, cfg.judge - c.length) };
    }).filter(x => x.reels).sort((a, b) => b.reach - a.reach);
    const next = cfg.next.filter(l => cfg.on[l] && !by[l] && !now.includes(l)).map(l => ({ lane: l, format: label(l) }));
    return { test, now: now.map(l => ({ lane: l, format: label(l) })), tried, next, judge: cfg.judge };
  }

  /* Things only Vedant can do. Each has a stable id, so "Done" hides that one for good. */
  function needs({ queue, meta, savedAt }, nowMs) {
    const out = [], fresh = iso => nowMs - Date.parse(iso) < 7 * DAY;
    if (savedAt && nowMs - Date.parse(savedAt) > 30 * 36e5) out.push({ id: 'late-' + savedAt, title: 'No new numbers today', text: "The bot's morning run may have failed. Check the last runs on GitHub." });
    if (meta.paused) out.push({ id: 'paused', title: 'The bot is paused', text: 'Send /resume to the bot in Telegram when you want new posts.', keep: true });
    for (const q of queue) {
      if (!fresh(q.created) || !['posted', 'failed'].includes(q.status)) continue;
      const bad = Object.entries(q.results || {}).filter(([, v]) => String(v).startsWith('error:'));
      for (const [p, v] of bad) out.push({ id: q.id + ':' + p, title: `Not on ${PLATFORM[p] || p}: ${q.title}`, text: `${String(v).slice(6).trim().replace(/^./, c => c.toUpperCase()).replace(/;/g, '.').replace(/\. (\w)/g, (m, c) => '. ' + c.toUpperCase()).slice(0, 220)}. Save the video from Telegram and upload it by hand.` });
      if (q.status === 'failed' && !bad.length) out.push({ id: q.id, title: `Not posted: ${q.title}`, text: String(q.error || 'The bot could not post this reel.').slice(0, 220) });
    }
    // Only what YouTube itself told the bot. A Short with no numbers is often public and simply not watched yet.
    const dark = queue.filter(q => q.status === 'posted' && q.yt_privacy && q.yt_privacy !== 'public');
    if (dark.length) out.push({ id: 'yt-' + dark.length + '-' + dark[dark.length - 1].id, title: `${dark.length} ${dark.length === 1 ? 'Short is' : 'Shorts are'} not public`, text: `Open YouTube Studio, Content, Visibility and make ${dark.length === 1 ? 'it' : 'them'} Public: ${dark.map(q => q.title).join(', ')}.` });
    return out;
  }

  /* What the bot last read about each AI tool's free limit (state/ai_limits.json). Missing or broken: null, the rest still shows. */
  function limits(t) {
    let d; try { d = JSON.parse(t); } catch (e) { return null; }
    if (!d || !Array.isArray(d.tools)) return null;
    const time = v => { const ms = Date.parse(v); return Number.isFinite(ms) ? ms : null; };
    return { free: Array.isArray(d.free) ? d.free : [], tools: d.tools.map(x => ({ id: x.id, name: x.name, job: x.job, state: x.state, counted: x.how === 'counted', reset: x.reset, needs: x.needs || '', note: x.note || '', back: time(x.resets_at), readAt: time(x.read_at),
      bars: (x.bars || []).filter(b => num(b.limit) > 0).map(b => { const left = Math.max(0, b.limit - b.used); return { label: b.label, unit: b.unit, limit: b.limit, left, pct: Math.min(100, left / b.limit * 100), back: time(b.resets_at) }; }) })) };
  }
  const span = ms => { const m = Math.max(1, Math.round(ms / 6e4)), h = Math.floor(m / 60); return h >= 10 ? `${Math.round(m / 60)} hours` : h ? `${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`; };
  const at = (ms, now) => { // "1:30 pm tomorrow", in India time
    const d = new Date(ms + 5.5 * 36e5), h = d.getUTCHours(), day = dayOf(ms), t = `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
    return t + (day === dayOf(now) ? ' today' : day === addDays(dayOf(now), 1) ? ' tomorrow' : day === addDays(dayOf(now), -1) ? ' yesterday' : ` on ${day.slice(8)}/${day.slice(5, 7)}`);
  };
  function resetLine(x, now) {
    if (x.back === null) return x.bars.length && x.bars.every(b => b.left === b.limit) ? 'Nothing used, so there is nothing to reset.' : '';
    if (x.back <= now) return x.state === 'out' ? `Was due back at ${at(x.back, now)}. The next hourly check will confirm it.` : `Should be full again since ${at(x.back, now)}.`;
    const t = `${at(x.back, now)}, in ${span(x.back - now)}`;
    if (x.state === 'out') return x.reset === 'fixed' ? `Resets at ${t}.` : `Back around ${t}.`;
    return x.reset === 'rolling' ? `All of it is back by ${t}, if nothing more is used.` : `Resets at ${t}.`;
  }

  /* files: {posts, stats, meta, queue, config, report} as text; facts: reportFacts of every past report, oldest first */
  function build(files, facts, nowMs) {
    const { list, savedAt } = posts(csv(files.posts)), meta = JSON.parse(files.meta), queue = JSON.parse(files.queue), acc = account(facts), cfg = config(files.config);
    const kind = Object.fromEntries(queue.map(q => [q.id, genre(q.genre)])); for (const x of list) x.genre = kind[x.id] || ''; // horror, comedy...
    const f = acc.filter(d => d.followers !== null), last = f[f.length - 1], prev = f[f.length - 2];
    return { savedAt, list, growth: growth(csv(files.stats)), account: acc, followers: last ? last.followers : null, change: last && prev ? last.followers - prev.followers : null,
      formats: formats(cfg, meta, list), review: review(files.report), needs: needs({ queue, meta, savedAt }, nowMs), limits: limits(files.limits) };
  }

  /* What Tota says at the top: followers first, then the one reel worth knowing about. */
  function headline(m) {
    const out = [];
    if (m.followers !== null) out.push(`${m.followers.toLocaleString('en-IN')} ${m.followers === 1 ? 'follower' : 'followers'}` + (m.change === null ? '.' : m.change ? `, ${Math.abs(m.change)} ${m.change > 0 ? 'more' : 'fewer'} than the day before.` : ', same as the day before.'));
    const ig = m.list.filter(x => x.counted), hit = ig.find(x => x.times >= 3 && x.age < 96), fresh = ig[0];
    if (hit) out.push(`"${hit.title}" reached ${hit.reach.toLocaleString('en-IN')} people, ${Math.floor(hit.times)} times the usual.`);
    else if (fresh) out.push(`The latest reel with numbers, "${fresh.title}", reached ${fresh.reach.toLocaleString('en-IN')} people.`);
    return out;
  }

  const api = { csv, posts, growth, reportFacts, account, review, config, formats, needs, limits, resetLine, at, build, headline, label, genre, median, dayOf, addDays, PLATFORM };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Logic = api;
})(this);
