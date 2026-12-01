'use strict';
/* Lucky Hong Pao 2027 — vanilla JS. Sections: data, state, sound, fx, board, play, UI, admin */

/* ---------- Data ---------- */
const KEY = 'cny27_hongpao', ADMIN_PW = 'cny2027', MAX = 3, NUMS = [8,18,28,66,88,168,188,888];
const PRIZES = [ // w = win weight %, q = default quantity (total 20), r = rank for "highest prize"
  {id:'full',n:'Free So Natural Full Cream Milk',e:'🥛',w:25,c:'p',q:4,r:2},
  {id:'skim',n:'Free So Natural Skim Milk',e:'🥛',w:20,c:'p',q:3,r:1},
  {id:'a2',n:"Free Australia's Own A2 Protein Milk",e:'🥛',w:18,c:'p',q:3,r:3},
  {id:'gift',n:'Family Milk Gift Pack',e:'🎁',w:10,c:'p',q:2,r:5},
  {id:'tote',n:'So Natural Tote Bag',e:'👜',w:10,c:'m',q:2,r:4},
  {id:'tumbler',n:'So Natural Tumbler',e:'🥤',w:7,c:'m',q:2,r:6},
  {id:'voucher',n:'Shopping Voucher',e:'🎫',w:5,c:'m',q:1,r:7},
  {id:'mystery',n:'Mystery Gift',e:'❓',w:4,c:'m',q:2,r:8},
  {id:'golden',n:'Golden Hong Pao ($50)',e:'🧧',w:1,c:'g',q:1,r:9}];
const PRODUCTS = [
  {id:'full',n:'So Natural Full Cream',img:'img/full.png'},
  {id:'skim',n:'So Natural Skim',img:'img/skim.png'},
  {id:'a2',n:"Australia's Own A2",img:'img/a2.png'}];
const FORTUNES = ['Prosperity follows you.','Great health this year.','Wealth is coming.','Family happiness.','Success in business.','Good fortune ahead.','Peace and joy.','Endless blessings.','May your cup always be full.','A lucky door opens soon.','Happiness grows in your home.','Your hard work will shine.','Fortune smiles on you today.','A year of laughter awaits.','Good friends bring good luck.','Every day brings a new blessing.','Dragons carry your dreams.','Abundance flows your way.','Love and harmony fill your year.','Your kindness returns tenfold.','New beginnings bring new wealth.','Calm seas and bright skies ahead.','Your family will be thriving.','A sweet surprise is near.','Strength and courage guide you.','Gold blossoms in your path.','Every step leads to success.','Reunion brings joy.','Lucky stars align for you.','Health, wealth and happiness to you.','Wishing you a year of plenty.'];
const NAMES = ['S','M','K','A','L','J','W','T','R','C','H','D'];
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const pick = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => a.map(v => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map(x => x[1]);

/* ---------- Server API (Supabase RPC; see schema.sql) ---------- */
async function api(fn, body = {}) {
  const r = await fetch(`${CFG.URL}/rest/v1/rpc/${fn}`, {method:'POST', headers:{'Content-Type':'application/json', apikey:CFG.KEY, Authorization:'Bearer ' + CFG.KEY}, body:JSON.stringify(body)});
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.message || 'Request failed'); return j;
}
let SRV = {token:null, left:MAX, pool:20, enabled:true}; // server-owned numbers

/* ---------- State (persisted in localStorage) ---------- */
const fresh = () => ({plays:0, pm:0, mm:0, thanks:0, high:0, last:'—', coll:{}, badges:{}, wins:[],
  qty:Object.fromEntries(PRIZES.map(p => [p.id, p.q])), enabled:true, sound:true, anim:true});
let S = fresh();
try { S = Object.assign(fresh(), JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
const pool = () => SRV.pool;
const left = () => SRV.left;

/* ---------- Sound (WebAudio, no files needed) ---------- */
let ac;
function tone(f, t, d, type = 'sine', v = .14) {
  const o = ac.createOscillator(), g = ac.createGain(), t0 = ac.currentTime + t;
  o.type = type; o.frequency.value = f; g.gain.setValueAtTime(v, t0); g.gain.exponentialRampToValueAtTime(.001, t0 + d);
  o.connect(g).connect(ac.destination); o.start(t0); o.stop(t0 + d);
}
function snd(kind) {
  if (!S.sound) return;
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch (e) { return; }
  const pent = [523, 587, 659, 784, 880, 1047];
  if (kind === 'click') tone(660, 0, .08, 'triangle');
  if (kind === 'open') [300, 400, 520, 700, 900].forEach((f, i) => tone(f, i * .08, .15, 'triangle'));
  if (kind === 'sparkle') [1568, 2093, 2637].forEach((f, i) => tone(f, i * .09, .2, 'sine', .07));
  if (kind === 'firework') { tone(90, 0, .35, 'sawtooth', .12); tone(1800, .15, .3, 'square', .04); }
  if (kind === 'coin') for (let i = 0; i < 6; i++) { tone(1319, i * .12, .1, 'square', .05); tone(1760, i * .12 + .06, .2, 'square', .05); }
  if (kind === 'win') pent.forEach((f, i) => tone(f, i * .11, .3, 'triangle'));
  if (kind === 'jackpot') { [523,659,784,1047,784,1047,1319,1568].forEach((f, i) => tone(f, i * .14, .4, 'triangle', .16)); snd('coin'); }
}

/* ---------- Canvas effects: fireworks, confetti, coins ---------- */
const cv = $('#fx'), cx = cv.getContext('2d'); let P = [], running = false;
const fit = () => { cv.width = innerWidth; cv.height = innerHeight; }; fit(); addEventListener('resize', fit);
function add(p) { P.push(p); if (!running) { running = true; requestAnimationFrame(loop); } }
function loop() {
  cx.clearRect(0, 0, cv.width, cv.height); P = P.filter(p => p.life > 0);
  for (const p of P) {
    p.x += p.vx; p.y += p.vy; p.vy += p.g; p.vx *= p.drag; p.life--;
    cx.globalAlpha = Math.min(1, p.life / 25); cx.fillStyle = p.c;
    if (p.coin) { cx.beginPath(); cx.ellipse(p.x, p.y, p.s, p.s * Math.abs(Math.cos(p.life / 7)) + 1, 0, 0, 7); cx.fill(); }
    else cx.fillRect(p.x, p.y, p.s, p.s);
  }
  cx.globalAlpha = 1;
  P.length ? requestAnimationFrame(loop) : (running = false, cx.clearRect(0, 0, cv.width, cv.height));
}
const GOLD = ['#FFD700','#ffe45c','#fff2a0','#e0a800'];
function burst(x, y, n = 50, cols = GOLD) {
  if (!S.anim) return;
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = 1 + Math.random() * 5;
    add({x, y, vx:Math.cos(a) * s, vy:Math.sin(a) * s, g:.06, drag:.985, life:60 + Math.random() * 30, s:2 + Math.random() * 3, c:pick(cols)}); }
}
function confetti(cols = ['#FFD700','#C8102E','#8fd3ff','#2e9b4f','#fff']) {
  if (!S.anim) return;
  for (let i = 0; i < 120; i++) add({x:Math.random() * cv.width, y:-10, vx:Math.random() * 2 - 1, vy:2 + Math.random() * 3, g:.02, drag:1, life:170, s:5 + Math.random() * 5, c:pick(cols)});
}
function coins() {
  if (!S.anim) return;
  for (let i = 0; i < 40; i++) add({x:Math.random() * cv.width, y:-20 - Math.random() * 200, vx:0, vy:3 + Math.random() * 3, g:.05, drag:1, life:200, s:8 + Math.random() * 5, c:'#FFD700', coin:1});
}
const fireworks = (n = 4) => { for (let i = 0; i < n; i++) setTimeout(() => { burst(innerWidth * (.15 + Math.random() * .7), innerHeight * (.15 + Math.random() * .4), 60, [pick(GOLD), '#fff', '#ff5468']); snd('firework'); }, i * 350); };

/* ---------- Background decor ---------- */
(function decor() {
  const bg = $('#bg'), mk = (cls, css, txt) => { const d = document.createElement('div'); d.className = cls; d.style.cssText = css; if (txt) d.textContent = txt; bg.appendChild(d); };
  for (let i = 0; i < 6; i++) mk('lantern', `left:${8 + i * 17}%;animation-delay:${-i}s;scale:${.8 + (i % 3) * .2}`);
  for (let i = 0; i < 4; i++) mk('cloud', `top:${12 + i * 20}%;animation-duration:${50 + i * 15}s;animation-delay:${-i * 14}s`);
  for (let i = 0; i < 14; i++) mk('fall', `left:${Math.random() * 100}%;animation-duration:${9 + Math.random() * 8}s;animation-delay:${-Math.random() * 12}s;font-size:${14 + Math.random() * 10}px`, '🌸');
  for (let i = 0; i < 8; i++) mk('fall', `left:${Math.random() * 100}%;animation-duration:${8 + Math.random() * 6}s;animation-delay:${-Math.random() * 10}s;font-size:18px`, i % 2 ? '🪙' : '✨');
  setInterval(() => { if (S.anim && !document.hidden) burst(Math.random() * innerWidth, Math.random() * innerHeight * .45, 40); }, 3800);
})();

/* ---------- Board ---------- */
let lastSig = '', locked = false;
function renderBoard() {
  const board = $('#board'); let sig, cards;
  do { // reroll until the arrangement differs from the previous one
    const nums = shuffle(NUMS).slice(0, 6);
    cards = nums.map(n => ({n, prod:pick(PRODUCTS), rot:Math.round(Math.random() * 12 - 6)}));
    sig = cards.map(c => c.n + c.prod.id + c.rot).join();
  } while (sig === lastSig); lastSig = sig;
  board.innerHTML = '';
  const off = !S.enabled || left() === 0;
  cards.forEach((c, i) => {
    const b = document.createElement('button'); b.className = 'pao'; b.disabled = off;
    b.style.cssText = `--rot:${c.rot}deg;--d:${-Math.random() * 3}s`;
    b.setAttribute('aria-label', `Lucky Hong Pao number ${c.n} with ${c.prod.n} milk`);
    b.innerHTML = `<span class="tassel"></span><span class="env"><span class="flap"></span><span class="num">${c.n}</span></span><span class="rise"></span><img class="prod" src="${c.prod.img}" alt="${c.prod.n} milk carton">`;
    b.onclick = () => play(b, c); board.appendChild(b);
  });
}

/* ---------- Play ---------- */
async function play(btn, card) {
  if (locked || !S.enabled || left() === 0) return;
  locked = true; snd('click'); $$('.pao').forEach(p => p.disabled = true);
  btn.classList.add('bounce');
  const req = api('play', {p_token:SRV.token}).catch(e => ({error:e.message})); // the server decides the prize
  setTimeout(() => { btn.classList.add('shake', 'glow'); snd('open'); }, 400);
  setTimeout(async () => {
    const res = await req;
    if (res.error) { locked = false; btn.classList.remove('bounce', 'shake', 'glow'); $$('.pao').forEach(p => p.disabled = false); return alert(res.error); }
    const prize = res.prize ? PRIZES.find(p => p.id === res.prize) : null;
    btn.querySelector('.rise').textContent = prize ? prize.e : '😊'; btn.classList.add('open');
    const r = btn.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, prize ? 70 : 25); snd(prize ? 'win' : 'sparkle');
    setTimeout(() => {
      if (prize) { confetti(); coins(); fireworks(prize.c === 'g' ? 6 : 2); snd(prize.c === 'g' ? 'jackpot' : 'coin'); }
      settle(prize, card, res);
    }, 900);
  }, 1000);
}
function settle(prize, card, res) {
  SRV.left = res.plays_left; SRV.pool = res.pool; S.plays = MAX - SRV.left; S.coll[card.prod.id] = 1;
  if (prize) { S.last = prize.n; S.high = Math.max(S.high, prize.r); prize.c === 'm' ? S.mm++ : S.pm++; S.wins.push({prize:prize.n, code:res.code}); ticker(prize.n); }
  else { S.thanks++; S.last = 'Thank You'; }
  const b = S.badges; b.first = 1; if (S.coll.full && S.coll.skim && S.coll.a2) b.explorer = 1;
  if (S.wins.some(w => /Milk/.test(w.prize))) b.milk = 1; if (S.mm > 0) b.gift = 1;
  if (S.wins.length >= 2) b.dragon = 1; if (S.plays >= MAX) b.master = 1; if (S.wins.some(w => /Golden/.test(w.prize))) b.golden = 1;
  save(); showResult(prize, card, res.code); refresh();
}

/* ---------- Result popup ---------- */
function showResult(prize, card, code) {
  const d = $('#result'), f = pick(FORTUNES); let h;
  d.classList.toggle('golden', !!prize && prize.c === 'g');
  if (prize && prize.c === 'g') h = `<div class="big">🧧</div><h3 id="rTitle">🏆 JACKPOT!</h3><p><b>Golden Hong Pao</b></p><p>You discovered the <b>Golden Hong Pao!</b> You have won the <b>$50 Grand Prize!</b></p><p>Please redeem your prize at the event counter.</p><p>Congratulations! Happy Chinese New Year!</p>`;
  else if (prize) h = `<div class="big">${prize.e}</div><h3 id="rTitle">🎉 Congratulations!</h3><p>🥛 ${card.prod.n} Milk</p><p>You Won</p><p><b>${prize.e} ${prize.n}</b></p><p>Please redeem at the event counter. Happy Chinese New Year!</p>`;
  else h = `<div class="big">😊</div><h3 id="rTitle">Thank You!</h3><p>Better luck next time.</p><p>Wishing you prosperity and happiness this Chinese New Year!</p>`;
  $('#rBody').innerHTML = h + (prize ? `<p>Prize code: <b>${code}</b></p><p>We will contact you by phone or Facebook.</p>` : '') + `<p class="fort">🍀 ${f}</p>`;
  d.showModal(); $('#rContinue').focus();
}
function closeResult() {
  $('#result').close(); locked = false; renderBoard(); updateState();
  if (left() === 0) { $('#banner').hidden = false; $('#banner').textContent = '🧧 Thank you for playing! You have used all 3 chances. Happy Chinese New Year!'; }
}
$('#rContinue').onclick = $('#rClose').onclick = closeResult;
$('#result').addEventListener('cancel', e => { e.preventDefault(); closeResult(); });

/* ---------- Dashboard & UI ---------- */
const BADGES = [['first','🎉 First Play'],['milk','🥛 Milk Lover'],['gift','🎁 Gift Collector'],['dragon','🐉 Lucky Dragon'],['master','🏮 Festival Master'],['golden','👑 Golden Hong Pao Winner'],['explorer','🏆 Milk Explorer']];
function count(el, to) { // smooth number animation
  const from = +el.dataset.v || 0; el.dataset.v = to; if (from === to || !S.anim) return void (el.textContent = to);
  const t0 = performance.now(); (function s(t) { const k = Math.min(1, (t - t0) / 600); el.textContent = Math.round(from + (to - from) * k); if (k < 1) requestAnimationFrame(s); })(t0);
}
function refresh() {
  const v = {left:left(), pool:pool(), total:S.plays, pm:S.pm, mm:S.mm, thanks:S.thanks};
  $$('[data-k]').forEach(el => count(el, v[el.dataset.k]));
  $('#high').textContent = S.high ? PRIZES.find(p => p.r === S.high).n : '—'; $('#last').textContent = S.last;
  $('#coll').innerHTML = PRODUCTS.map(p => `<li>${S.coll[p.id] ? '✅' : '⬜'} ${p.n}</li>`).join('');
  $('#badges').innerHTML = BADGES.map(([k, t]) => `<li class="${S.badges[k] ? 'on' : ''}">${t}</li>`).join('');
  $('#soundBtn').textContent = S.sound ? '🔊 Sound ON' : '🔇 Sound OFF'; $('#soundBtn').setAttribute('aria-pressed', S.sound);
  document.body.classList.toggle('noanim', !S.anim);
}
function updateState() {
  $('#hearts').textContent = '❤️'.repeat(left()) + '🖤'.repeat(MAX - left());
  $('#hearts').setAttribute('aria-label', `${left()} of ${MAX} chances remaining`);
  $('#chances').textContent = `${left()} / ${MAX} Chances Remaining`;
  if (!S.enabled) { $('#banner').hidden = false; $('#banner').textContent = 'The game is paused. Please check with the event team.'; }
  else if (left() > 0) $('#banner').hidden = true;
}
function closeEnd() { $('#banner').hidden = false; $('#banner').textContent = '🧧 Thank you for playing! You have used all 3 chances. Happy Chinese New Year!'; }
$('#soundBtn').onclick = () => { S.sound = !S.sound; save(); refresh(); snd('click'); };

/* Winner ticker (demo names generated locally) */
function ticker(prizeName) {
  const t = $('#tick'); if (!prizeName) return;
  t.innerHTML = `<span>🎉 You won ${prizeName}</span>` + t.innerHTML;
}
(function initTicker() {
  const names = PRIZES.map(p => p.n.replace('Free ', '')), items = [];
  for (let i = 0; i < 14; i++) items.push(`<span>🎉 ${pick(NAMES)}*** won ${pick(names)}</span>`);
  $('#tick').innerHTML = items.join('') + items.join('');
})();

/* ---------- Registration & session (admin lives in admin.html) ---------- */
const TK = 'cny27_token';
async function loadState(t) {
  const r = await api('state', {p_token:t}); if (!r) throw new Error('unknown player');
  SRV = {token:t, left:r.plays_left, pool:r.pool, enabled:r.enabled}; S.enabled = r.enabled; S.plays = MAX - r.plays_left; save(); refresh();
}
function enter() { $('#welcome').hidden = true; $('#reg').hidden = true; $('#game').hidden = false; renderBoard(); updateState(); if (left() === 0) closeEnd(); }
$('#startBtn').onclick = async () => {
  snd('click'); const t = localStorage.getItem(TK);
  if (t) { try { await loadState(t); return enter(); } catch (e) { localStorage.removeItem(TK); } }
  $('#welcome').hidden = true; $('#reg').hidden = false; $('#fName').focus();
};
$('#regForm').onsubmit = async e => {
  e.preventDefault(); $('#regMsg').textContent = '';
  try { const r = await api('register', {p_name:$('#fName').value, p_phone:$('#fPhone').value, p_fb:$('#fFb').value});
    localStorage.setItem(TK, r.token); await loadState(r.token); enter(); }
  catch (err) { $('#regMsg').textContent = err.message; }
};
api('public_state').then(r => { SRV.pool = r.pool; refresh(); }).catch(() => {});
refresh();
