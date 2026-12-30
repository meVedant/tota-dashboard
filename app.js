/* Tota Bolta: shows the reel bot's numbers. Reads one private GitHub repo with a read-only key kept on this device. */
(function () {
  'use strict';
  const L = window.Logic, $ = s => document.querySelector(s), view = $('#view'), nav = $('#nav'), sheet = $('#sheet');
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n = v => v.toLocaleString('en-IN');
  const FILES = { posts: 'state/posts.csv', stats: 'state/stats_history.csv', meta: 'state/meta.json', queue: 'state/queue.json', config: 'config.yaml', report: 'state/daily_report.md', limits: 'state/ai_limits.json' };
  const VER = 1;

  // ---------- kept on this device ----------
  const get = (k, d) => { try { const v = localStorage.getItem('tota-' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
  const put = (k, v) => { try { localStorage.setItem('tota-' + k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const drop = k => { try { localStorage.removeItem('tota-' + k); } catch (e) { /* storage is off */ } };

  let key = get('key', null), saved = get('data', null), hidden = get('done', []), tab = 'today', plat = 'instagram', sort = 'new', busy = false, problem = '', install = null, badKey = false, rekey = false;
  let M = saved && saved.v === VER ? saved.m : null, loadedAt = M ? saved.at : 0;

  // ---------- GitHub, reading only ----------
  class Refused extends Error { constructor(status) { super('GitHub ' + status); this.status = status; } }
  async function api(path, raw, k) {
    let r;
    try {
      r = await fetch('https://api.github.com/repos/' + k.repo + path, { cache: 'no-store', referrerPolicy: 'no-referrer',
        headers: { Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', Authorization: 'Bearer ' + k.token, 'X-GitHub-Api-Version': '2022-11-28' } });
    } catch (e) { throw new Refused(0); }
    if (!r.ok) throw new Refused(r.status);
    return raw ? r.text() : r.json();
  }
  const why = s => (s === 0 ? 'No internet. Showing the last numbers.' : s === 401 ? 'The key is wrong or has expired. Make a new one.' : s === 404 ? 'This key cannot open that repo. Check the repo name and that the key covers it.'
    : s === 403 || s === 429 ? 'GitHub said no. Check that the key has Contents: Read-only, or try again in a while.' : 'GitHub is not answering. Try again in a while.');

  async function fetchAll(k) {
    const names = Object.keys(FILES), texts = await Promise.all(names.map(f => api('/contents/' + FILES[f], true, k).catch(e => { if (f === 'limits' && e.status === 404) return ''; throw e; }))); // no limits yet: the rest still shows
    const files = Object.fromEntries(names.map((f, i) => [f, texts[i]]));
    // followers per day come from every past version of the daily report; each version is read once and remembered
    const old = get('facts', []), known = new Map(old), fresh = [];
    for (let page = 1; page <= 5; page++) {
      const c = await api(`/commits?path=${encodeURIComponent(FILES.report)}&per_page=100&page=${page}`, false, k);
      const add = c.map(x => x.sha); fresh.push(...add); if (c.length < 100 || add.some(s => known.has(s))) break;
    }
    const facts = await Promise.all(fresh.map(async s => [s, known.has(s) ? known.get(s) : L.reportFacts(await api(`/contents/${FILES.report}?ref=${s}`, true, k).catch(e => { if (e.status === 404) return ''; throw e; }))]));
    const inNew = new Set(fresh), all = [...old.filter(([s]) => !inNew.has(s)), ...facts.reverse()]; // oldest first
    const m = L.build(files, all.map(x => x[1]), Date.now());
    return { m, all };
  }

  async function refresh(byHand) {
    if (busy || !key) return; busy = true; mark();
    try {
      const { m, all } = await fetchAll(key); M = m; loadedAt = Date.now(); problem = ''; badKey = false;
      put('facts', all); put('data', { v: VER, at: loadedAt, m }); busy = false; if (!rekey) draw();
      if (byHand) toast('Up to date');
    } catch (e) { busy = false; problem = e instanceof Refused ? why(e.status) : 'The bot changed a file this app reads, so the numbers could not be read.'; badKey = e.status === 401; if (!rekey) draw(); if (byHand) toast(problem); }
  }
  const mark = () => { const b = $('[data-do=refresh]'); if (b) b.classList.toggle('spin', busy); };

  // ---------- small pieces ----------
  const ICON = {
    today: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>', reels: '<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M10.5 9.5v5l4-2.5z"/>',
    formats: '<path d="M5 20V10M12 20V4M19 20v-7"/>', review: '<path d="M4 5h16v11H10l-5 4v-4H4z"/>', tools: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>', refresh: '<path d="M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6"/>',
    more: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>' };
  const icon = k => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
  const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const date = d => `${+d.slice(8, 10)} ${MONTH[+d.slice(5, 7) - 1]}`;
  const near = d => { const t = L.dayOf(Date.now()); return d === t ? 'today' : d === L.addDays(t, -1) ? 'yesterday' : date(d); };
  const clock = t => { const h = +t.slice(0, 2); return `${h % 12 || 12}:${t.slice(3, 5)} ${h < 12 ? 'am' : 'pm'}`; };
  const when = iso => (iso ? `Numbers from ${clock(iso.slice(11, 16))}, ${near(iso.slice(0, 10))}` : 'No numbers yet');
  let toastT; const toast = s => { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); };

  // ---------- charts ----------
  const nice = max => { if (max <= 4) return { top: Math.max(max, 1), step: 1 }; const p = 10 ** Math.floor(Math.log10(max / 2)), s = [1, 2, 5, 10].map(x => x * p).find(x => max / x <= 3) || 10 * p; return { top: Math.ceil(max / s) * s, step: s }; };
  /* pts: [{x: label, v: number|null, tip}] ; kind line or cols. at: positions 0..1 (even spacing if missing) */
  function chart(id, pts, kind, name, xs, at) {
    const { top, step } = nice(Math.max(...pts.map(p => p.v || 0))), W = 340, H = 168, l = 12 + n(top).length * 7.4, r = 22, t = 20, b = 24, iw = W - l - r, ih = H - t - b;
    const y = v => t + ih - v / top * ih, slot = iw / pts.length, x = i => (kind === 'cols' ? l + slot * (i + .5) : l + (at ? at[i] : pts.length > 1 ? i / (pts.length - 1) : .5) * iw);
    let g = ''; for (let v = 0; v <= top; v += step) g += `<line class="grid" x1="${l}" x2="${W - r}" y1="${y(v)}" y2="${y(v)}"/><text x="${l - 8}" y="${y(v) + 4}" text-anchor="end">${n(v)}</text>`;
    const live = pts.map((p, i) => ({ ...p, i })).filter(p => p.v !== null), last = live[live.length - 1]; let marks = '';
    if (kind === 'line') {
      const d = live.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)} ${y(p.v).toFixed(1)}`).join('');
      marks = `<path class="wash" d="${d}L${x(last.i).toFixed(1)} ${y(0)}L${x(live[0].i).toFixed(1)} ${y(0)}Z"/><path class="ln" d="${d}"/><line class="cur off" y1="${t}" y2="${y(0)}"/><circle class="dot" cx="${x(last.i)}" cy="${y(last.v)}" r="5"/><text class="val" x="${x(last.i)}" y="${y(last.v) - 11}" text-anchor="middle">${n(last.v)}</text>`;
    } else {
      const w = Math.min(24, slot - 2), best = live.reduce((a, p) => (p.v > a.v ? p : a), live[0]);
      marks = live.map(p => { const h = Math.max(1, y(0) - y(p.v)), c = Math.min(4, h), X = x(p.i) - w / 2, Y = y(0) - h; return `<path class="col" d="M${X} ${y(0)}V${Y + c}Q${X} ${Y} ${X + c} ${Y}H${X + w - c}Q${X + w} ${Y} ${X + w} ${Y + c}V${y(0)}Z"/>`; }).join('')
        + [best, ...(last.i !== best.i ? [last] : [])].map(p => `<text class="val" x="${x(p.i)}" y="${y(p.v) - 7}" text-anchor="middle">${n(p.v)}</text>`).join('');
    }
    const lab = xs.map(i => `<text x="${x(i)}" y="${H - 5}" text-anchor="${kind === 'line' && i === 0 && pts.length > 1 ? 'start' : kind === 'line' && i === pts.length - 1 ? 'end' : 'middle'}">${esc(pts[i].x)}</text>`).join('');
    charts[id] = { pts: live.map(p => ({ px: x(p.i), py: y(p.v), tip: p.tip })), W, kind };
    return `<div class="fig"><svg class="chart" data-chart="${id}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(name)}">${g}${marks}${lab}</svg><p class="read" data-read="${id}">Touch the chart to read a day.</p></div>`;
  }
  const charts = {};
  function point(e) {
    const s = e.target.closest && e.target.closest('.chart'); if (!s) return;
    const c = charts[s.dataset.chart], box = s.getBoundingClientRect(), px = (e.clientX - box.left) / box.width * c.W;
    const p = c.pts.reduce((a, q) => (Math.abs(q.px - px) < Math.abs(a.px - px) ? q : a)); $(`[data-read="${s.dataset.chart}"]`).textContent = p.tip;
    const cur = s.querySelector('.cur'); if (cur) { cur.setAttribute('x1', p.px); cur.setAttribute('x2', p.px); cur.classList.remove('off'); }
  }
  addEventListener('pointermove', point); addEventListener('pointerdown', point);
  const table = (head, rows) => `<details><summary>See all numbers</summary><table><thead><tr>${head.map(h => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;
  const ends = k => (k < 2 ? [0] : k < 5 ? [0, k - 1] : [0, Math.floor((k - 1) / 2), k - 1]);

  // ---------- screens ----------
  const head = t => `<header class="plain"><div class="bar"><h1>${t}</h1>${tools()}</div></header>`;
  const tools = () => `<button data-do="refresh" class="${busy ? 'spin' : ''}" aria-label="Refresh">${icon('refresh')}</button><button data-do="settings" aria-label="Settings">${icon('more')}</button>`;
  const kind = x => (x.genre ? `${x.format}, ${x.genre}` : x.format); // "Tota, mystery"
  const amount = x => (x.platform === 'instagram' ? x.reach : x.views);
  function row(x, max) {
    const v = amount(x), old = x.age > 72, ready = v !== null && (x.platform !== 'instagram' || x.counted);
    return `<li><button class="reel" data-reel="${esc(x.id)}"><span class="top"><h3>${esc(x.title)}</h3>${ready ? `<span class="n">${n(v)} <small>${x.platform === 'instagram' ? 'people' : v === 1 ? 'view' : 'views'}</small></span>` : `<span class="none">${old ? 'No numbers' : 'Too new'}</span>`}</span><span class="small mute">${esc(kind(x))}, ${near(x.day)}</span>${ready && v > 0 ? `<span class="track"><span class="fill" data-w="${(v / max * 100).toFixed(1)}"></span></span>` : ''}</button></li>`;
  }
  const list = a => { const max = Math.max(1, ...a.map(x => amount(x) || 0)); return `<ul class="reels">${a.map(x => row(x, max)).join('')}</ul>`; };

  function today() {
    const say = L.headline(M), need = M.needs.filter(x => !hidden.includes(x.id)), f = M.account.filter(d => d.followers !== null).slice(-30), p = M.account.filter(d => d.people !== null).slice(-10);
    const lastP = p[p.length - 1], ig = M.list.filter(x => x.platform === 'instagram');
    return `<header class="hero"><div class="bar"><h1>Tota Bolta</h1>${tools()}</div><div class="say"><div class="bubble">${say.map(s => `<p>${esc(s)}</p>`).join('') || '<p>No numbers yet. They show up a day after the first reel.</p>'}<p class="when">${esc(problem || when(M.savedAt))}</p></div><img src="tota.webp" alt="" width="148" height="151"></div></header>`
      + (install && !get('noinstall', false) ? `<section class="panel"><h2>Keep Tota on your home screen</h2><p class="mute">Opens like any other app.</p><div class="links"><button class="btn main" data-do="install">Install app</button><button class="btn" data-do="noinstall">Not now</button></div></section>` : '')
      + (badKey ? '<section class="panel"><h2>Your key has stopped working</h2><p class="mute">It was removed or has expired. The numbers here are the last ones loaded.</p><div class="links"><button class="btn main" data-do="rekey">Enter a new key</button></div></section>' : '')
      + (need.length ? `<section class="panel"><h2>Needs you</h2>${need.map(x => `<div class="need"><h3>${esc(x.title)}</h3><p>${esc(x.text)}</p>${x.keep ? '' : `<button class="btn" data-done="${esc(x.id)}">Done</button>`}</div>`).join('')}</section>` : '')
      + (f.length ? `<section class="panel"><h2>Followers on Instagram</h2>${chart('fol', f.map(d => ({ x: date(d.day), v: d.followers, tip: `${date(d.day)}: ${n(d.followers)} followers` })), 'line', `Followers per day, now ${f[f.length - 1].followers}`, ends(f.length))}${table(['Day', 'Followers'], [...f].reverse().map(d => [date(d.day), n(d.followers)]))}</section>` : '')
      + (p.length ? `<section class="panel"><h2>New people reached each day</h2><p class="mute small">People on Instagram who do not follow you. ${date(lastP.day)} is the latest full day.</p>${chart('ppl', p.map(d => ({ x: date(d.day), v: d.people, tip: `${date(d.day)}: ${n(d.people)} new people` })), 'cols', `New people reached per day, ${lastP.people} on ${date(lastP.day)}`, ends(p.length))}${table(['Day', 'New people'], [...p].reverse().map(d => [date(d.day), n(d.people)]))}</section>` : '')
      + (ig.length ? `<section class="panel"><h2>Latest reels on Instagram</h2>${list(ig.slice(0, 5))}</section>` : '');
  }
  function reels() {
    const a = M.list.filter(x => x.platform === plat); if (sort === 'top') a.sort((x, y) => (amount(y) || 0) - (amount(x) || 0));
    const seg = (name, o, cur) => `<div class="pick" role="group" aria-label="${name}">${o.map(([v, t]) => `<button data-${name === 'Sort' ? 'sort' : 'plat'}="${v}" aria-pressed="${v === cur}">${t}</button>`).join('')}</div>`;
    return head('Reels') + `<section class="panel">${seg('Platform', Object.entries(L.PLATFORM), plat)}${seg('Sort', [['new', 'Newest first'], ['top', plat === 'instagram' ? 'Most people first' : 'Most views first']], sort)}</section><section class="panel">${a.length ? list(a) : `<p class="mute">No reels on ${L.PLATFORM[plat]} yet.</p>`}</section>`;
  }
  function formats() {
    const F = M.formats, most = Math.max(1, ...F.tried.map(x => x.reach));
    return head('Formats')
      + (F.test ? `<section class="panel"><h2>Being tested now</h2><p class="mute small">These take turns until each has ${F.test.lanes[0].of} reels on Instagram. Each reel is judged on day ${F.test.days}.</p>${F.test.lanes.map(x => `<div class="test"><div class="top"><h3>${esc(x.format)}</h3><span>${x.done} of ${x.of}</span></div><div class="meter" aria-hidden="true">${Array.from({ length: x.of }, (_, i) => `<i${i < x.done ? ' class="on"' : ''}></i>`).join('')}</div></div>`).join('')}</section>`
        : F.now.length ? `<section class="panel"><h2>Running now</h2><p class="prose">${F.now.map(x => esc(x.format)).join(', ')}</p></section>` : '')
      + (F.tried.length ? `<section class="panel"><h2>Tried so far</h2><p class="mute small">The middle reel of each format, by people reached on Instagram.</p><ul class="reels">${F.tried.map(x => `<li><div class="reel"><span class="top"><h3>${esc(x.format)}</h3><span class="n">${n(Math.round(x.reach))} <small>people</small></span></span><span class="small mute">${x.reels} ${x.reels === 1 ? 'reel' : 'reels'}, ${x.shares} ${x.shares === 1 ? 'share' : 'shares'}. ${x.left ? `Only a hint, needs ${x.left} more.` : 'Enough reels to judge.'}</span><span class="track"><span class="fill" data-w="${(x.reach / most * 100).toFixed(1)}"></span></span></div></li>`).join('')}</ul></section>` : '')
      + (F.next.length ? `<section class="panel"><h2>Waiting for their turn</h2><ol class="next">${F.next.map(x => `<li>${esc(x.format)}</li>`).join('')}</ol></section>` : '');
  }
  function review() {
    const R = M.review;
    return head('Review') + `<section class="panel"><h2>The bot's review${R.day ? `, ${near(R.day)}` : ''}</h2><p class="prose">${esc(R.text || 'The bot has not written a review today.')}</p></section>`
      + (R.leak ? `<section class="panel"><h2>Biggest leak</h2><p class="prose">${esc(R.leak[0].toUpperCase() + R.leak.slice(1))}</p></section>` : '')
      + (R.next ? `<section class="panel"><h2>What to do next</h2><p class="prose">${esc(R.next)}</p></section>` : '')
      + (R.sure ? `<section class="panel"><h2>How sure the bot is</h2><p class="prose">${esc(R.sure[0].toUpperCase() + R.sure.slice(1))}</p></section>` : '')
      + (R.full ? `<section class="panel"><details><summary>Read the full report</summary><pre>${esc(R.full)}</pre></details></section>` : '');
  }
  const HOW = {
    cloudflare: { url: 'https://dash.cloudflare.com/profile/api-tokens', open: 'Open Cloudflare tokens', steps: ['Tap the three dots next to the token the bot uses, then Edit.', 'Add a permission: Account, Account Analytics, Read.', 'Tap Continue to summary, then Update token.'] },
    huggingface: { url: 'https://huggingface.co/settings/tokens', open: 'Open Hugging Face tokens', steps: ['Open the menu next to the token the bot uses, then Edit permissions.', 'Under Billing, tick Read billing usage and payment method status.', 'Save.'] } };
  function limits() {
    const D = M.limits, now = Date.now(); if (!D) return head('AI tools') + '<section class="panel"><p class="mute">The bot has not checked its AI tools yet. It checks once an hour.</p></section>';
    const state = { ok: 'Working', out: 'Used up', unknown: 'Not known' };
    const tool = x => {
      const how = HOW[x.needs], line = L.resetLine(x, now);
      return `<section class="panel tool"><div class="top"><h2>${esc(x.name)}</h2><span class="state${x.state === 'out' ? ' out' : ''}">${state[x.state] || state.unknown}</span></div><p class="mute small">${esc(x.job)}</p>`
        + x.bars.map(b => `<div class="limit"><div class="top"><span>${esc(b.label)}</span><span><b>${n(Math.round(b.left))}</b> of ${n(b.limit)} left</span></div><div class="gauge" role="meter" aria-label="${esc(x.name)}, ${esc(b.label)}, left" aria-valuemin="0" aria-valuemax="${b.limit}" aria-valuenow="${Math.round(b.left)}"><span data-w="${b.pct.toFixed(1)}"></span></div></div>`).join('')
        + (line ? `<p class="reset">${esc(line)}</p>` : '')
        + (how ? `<p class="reset">The exact amount needs one more permission on the bot's key.</p><details><summary>How to add it</summary><ol class="next">${how.steps.map(s => `<li>${s}</li>`).join('')}</ol><p class="mute small">The key itself stays the same. The bar shows up after the next hourly check.</p><div class="links"><a class="btn" href="${how.url}" target="_blank" rel="noopener noreferrer">${how.open}</a></div></details>` : '')
        + (x.note ? `<p class="mute small">${esc(x.note)}</p>` : '') + (x.readAt && !x.counted ? `<p class="mute small">Checked at ${L.at(x.readAt, now)}.</p>` : '') + '</section>';
    };
    return head('AI tools') + D.tools.map(tool).join('')
      + (D.free.length ? `<section class="panel"><h2>No daily limit</h2><table><tbody>${D.free.map(x => `<tr><td>${esc(x.name)}</td><td class="mute">${esc(x.job)}</td></tr>`).join('')}</tbody></table></section>` : '');
  }
  function start() {
    const host = location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] + '/' : '';
    return `<div class="hero start"><div class="bar"><h1>Tota Bolta</h1></div><div class="say"><div class="bubble"><p>${rekey ? 'Give me a new key and I can read your numbers again.' : 'Give me a key to your reel numbers. You do this once.'}</p></div><img src="tota.webp" alt="" width="148" height="151"></div>
      <div class="steps"><h2>Make a read-only key</h2><ol><li>Open <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">GitHub's new key page</a>.</li><li>Name it Tota Bolta. Pick the longest expiry you are happy with.</li><li>Under Repository access, choose Only select repositories and pick the bot's repo.</li><li>Under Permissions, add Contents and keep it Read-only.</li><li>Tap Generate token, copy it and paste it here.</li></ol>
      <form id="join"><label for="repo">The bot's repo</label><input id="repo" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="name/repo" value="${esc(key ? key.repo : host)}"><label for="tok">Read-only key</label><input id="tok" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="github_pat_..."><p class="err" id="joinErr" role="alert"></p><button class="btn main">Show my numbers</button></form><p class="small mute">The key stays on this device and is sent only to GitHub.</p></div></div>`;
  }
  const waiting = () => `<div class="hero start"><div class="bar"><h1>Tota Bolta</h1></div><div class="say"><div class="bubble"><p>${problem ? esc(problem) : 'Getting your numbers.'}</p></div><img src="tota.webp" alt="" width="148" height="151"></div>${problem ? `<div class="links"><button class="btn main" data-do="${badKey ? 'rekey">Enter a new key' : 'retry">Try again'}</button><button class="btn" data-do="settings">Settings</button></div>` : ''}</div>`;

  const TABS = { today, reels, formats, review, tools: limits }, NAME = { today: 'Today', reels: 'Reels', formats: 'Formats', review: 'Review', tools: 'AI tools' };
  function draw() {
    const ready = key && M && !rekey; nav.hidden = !ready;
    const y = scrollY; view.innerHTML = !key || rekey ? start() : !M ? waiting() : TABS[tab](); scrollTo(0, y);
    if (ready) nav.innerHTML = Object.keys(TABS).map(t => `<button data-tab="${t}"${t === tab ? ' aria-current="page"' : ''}>${icon(t)}${NAME[t]}</button>`).join('');
    widths(view);
  }
  const widths = el => el.querySelectorAll('[data-w]').forEach(b => { b.style.width = b.dataset.w + '%'; });

  // ---------- sheets ----------
  function open(title, body) { sheet.innerHTML = `<div class="in"><div class="head"><h2 id="sheetTitle">${title}</h2><button data-do="close" aria-label="Close">${icon('close')}</button></div>${body}</div>`; widths(sheet); if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; }
  function reel(id) {
    const all = M.list.filter(x => x.id === id), x = all.find(p => p.platform === 'instagram') || all[0]; if (!x) return;
    const ig = x.platform === 'instagram' && x.counted ? x : null, fact = (l, v, u) => (v === null || v === undefined ? '' : `<div><dt>${l}</dt><dd>${n(v)}${u || ''}</dd></div>`);
    const g = (M.growth[id] || []), span = h => (h < 48 ? `${Math.round(h)} hours` : `${Math.round(h / 24)} days`), far = g.length ? g[g.length - 1][0] : 0;
    const others = ['youtube', 'facebook'].map(p => all.find(o => o.platform === p)).filter(Boolean);
    open(esc(x.title), `<p class="mute">${esc(kind(x))}, ${near(x.day)} at ${clock(x.time)}${x.length ? `, ${x.length} seconds` : ''}</p>${x.note ? `<p class="prose">${esc(x.note)}</p>` : ''}`
      + (ig ? `<h3>Instagram</h3><dl class="facts">${fact('People reached', x.reach)}${fact('Views', x.views)}${fact('Likes', x.likes)}${fact('Shares', x.shares)}${fact('Saves', x.saves)}${fact('Comments', x.comments)}${fact('Stayed past 3 sec', x.hold, '%')}${fact('Watched on average', x.watched, '%')}${fact('Average watch', x.watch, ' s')}</dl>` : '')
      + (ig && g.length > 1 ? `<h3>How it grew</h3>${chart('grow', g.map(([h, v]) => ({ x: span(h), v, tip: `After ${span(h)}: ${n(v)} people` })), 'line', `People reached over time, now ${g[g.length - 1][1]}`, [0, g.length - 1], g.map(([h]) => (h - g[0][0]) / (far - g[0][0] || 1)))}${table(['After', 'People reached'], g.map(([h, v]) => [span(h), n(v)]))}` : '')
      + (others.length ? `<h3>Elsewhere</h3><table><tbody>${others.map(o => `<tr><td>${L.PLATFORM[o.platform]}</td><td>${o.views === null ? (o.age > 72 ? 'No numbers' : 'Too new') : `${n(o.views)} ${o.views === 1 ? 'view' : 'views'}`}</td></tr>`).join('')}</tbody></table><div class="links">${others.filter(o => o.link).map(o => `<a class="btn" href="${esc(o.link)}" target="_blank" rel="noopener noreferrer">Open on ${L.PLATFORM[o.platform]}</a>`).join('')}</div>` : ''));
    const rd = $('[data-read="grow"]'); if (rd) rd.textContent = 'Touch the chart to read a point.';
  }
  function settings() {
    const at = loadedAt ? new Date(loadedAt) : null;
    open('Settings', `<table><tbody><tr><td>Reading from</td><td>${esc(key ? key.repo : 'Nothing yet')}</td></tr><tr><td>Last checked</td><td>${at ? `${near(L.dayOf(loadedAt))}, ${at.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}` : 'Not yet'}</td></tr></tbody></table>
      ${install ? '<button class="btn main wide" data-do="install">Install app</button>' : ''}${hidden.length ? '<button class="btn wide" data-do="unhide">Show the items you marked done</button>' : ''}<button class="btn wide" data-do="forget">Remove the key from this device</button><p class="small mute">Removing the key also clears the saved numbers here. Nothing changes in GitHub.</p>`);
  }

  // ---------- taps ----------
  document.addEventListener('click', async e => {
    if (e.target === sheet) return sheet.close();
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.tab) { tab = d.tab; draw(); scrollTo(0, 0); $(`[data-tab=${tab}]`).focus({ preventScroll: true }); }
    else if (d.plat) { plat = d.plat; draw(); $(`[data-plat=${plat}]`).focus({ preventScroll: true }); }
    else if (d.sort) { sort = d.sort; draw(); $(`[data-sort=${sort}]`).focus({ preventScroll: true }); }
    else if (d.reel) reel(d.reel);
    else if (d.done) { hidden = [...hidden, d.done].slice(-60); put('done', hidden); draw(); toast('Marked done'); }
    else if (d.do === 'refresh') refresh(true);
    else if (d.do === 'rekey') { rekey = true; draw(); scrollTo(0, 0); }
    else if (d.do === 'retry') { problem = ''; draw(); refresh(); }
    else if (d.do === 'settings') settings();
    else if (d.do === 'close') sheet.close();
    else if (d.do === 'unhide') { hidden = []; put('done', hidden); sheet.close(); draw(); }
    else if (d.do === 'install' && install) { const p = install; install = null; if (sheet.open) sheet.close(); p.prompt(); await p.userChoice; draw(); }
    else if (d.do === 'noinstall') { put('noinstall', true); draw(); }
    else if (d.do === 'forget') { ['key', 'data', 'facts', 'done'].forEach(drop); key = M = null; hidden = []; problem = ''; badKey = rekey = false; tab = 'today'; sheet.close(); draw(); scrollTo(0, 0); }
  });
  document.addEventListener('submit', async e => {
    e.preventDefault(); const err = $('#joinErr'), btn = e.target.querySelector('button');
    const repo = $('#repo').value.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/(\.git)?\/?$/, ''), token = $('#tok').value.trim(); err.textContent = '';
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { err.textContent = 'Write the repo as name/repo.'; return $('#repo').focus(); }
    if (!/^[\w-]{20,}$/.test(token)) { err.textContent = 'Paste the whole key. It starts with github_pat_.'; return $('#tok').focus(); }
    btn.disabled = true; btn.textContent = 'Checking';
    try {
      const k = { repo, token }, { m, all } = await fetchAll(k); key = k; M = m; loadedAt = Date.now(); problem = ''; badKey = rekey = false;
      const kept = put('key', key); put('facts', all); put('data', { v: VER, at: loadedAt, m }); draw(); scrollTo(0, 0); if (!kept) toast('This browser did not save the key. Turn off private mode.');
    } catch (x) { btn.disabled = false; btn.textContent = 'Show my numbers'; err.textContent = x instanceof Refused ? (x.status ? why(x.status) : 'No internet. Try again when you are online.') : 'That repo does not have the reel bot files.'; }
  });
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); install = e; if (M && tab === 'today' && !sheet.open) draw(); });
  addEventListener('appinstalled', () => { install = null; if (M) draw(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - loadedAt > 10 * 6e4) refresh(); });

  draw(); refresh();
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
