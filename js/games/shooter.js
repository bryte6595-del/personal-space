// Space Shooter: drag to fly, the ship fires by itself. Shoot the waves, grab power-ups, keep your lives.
import { fitCanvas, lerp, roundRect, themeColors } from './kit.js';
import { playTone } from '../modules/sound.js';

export const W = 300, H = 420;
const PLAYER_Y = 380, MAX_LIVES = 5, POWER_SECONDS = 8;
export const POWERS = ['triple', 'shield', 'rapid', 'life'];

export function createShooter() {
  return {
    x: W / 2, target: W / 2, dir: 0, lives: 3, invuln: 0, shield: false, power: { triple: 0, rapid: 0 }, fireCd: 0,
    bullets: [], enemyBullets: [], enemies: [], drops: [], sparks: [],
    wave: 1, toSpawn: 6, spawned: 0, spawnCd: 0.6, breakT: 0, banner: 1.8,
    score: 0, alive: true, time: 0
  };
}
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const radiusOf = e => (e.kind === 'heavy' ? 18 : 13);

function burst(g, x, y, color, n = 10, rng = Math.random) {
  for (let i = 0; i < n; i++) { const a = rng() * Math.PI * 2, s = 40 + rng() * 120; g.sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.5, color }); }
}
// Advances the game by dt seconds. Returns a list of things that happened (for sounds): shoot, kill, hit, pickup, wave, over.
export function stepShooter(g, dt, rng = Math.random) {
  const events = [];
  if (!g.alive) return events;
  g.time += dt;
  g.target = Math.max(16, Math.min(W - 16, g.target + g.dir * 260 * dt));
  g.x = lerp(g.x, g.target, Math.min(1, dt * 16));
  g.invuln = Math.max(0, g.invuln - dt); g.banner = Math.max(0, g.banner - dt);
  g.power.triple = Math.max(0, g.power.triple - dt); g.power.rapid = Math.max(0, g.power.rapid - dt);

  // firing
  g.fireCd -= dt;
  if (g.fireCd <= 0) {
    g.fireCd = g.power.rapid > 0 ? 0.11 : 0.28;
    g.bullets.push({ x: g.x, y: PLAYER_Y - 16, vx: 0 });
    if (g.power.triple > 0) { g.bullets.push({ x: g.x - 8, y: PLAYER_Y - 12, vx: -70 }); g.bullets.push({ x: g.x + 8, y: PLAYER_Y - 12, vx: 70 }); }
    events.push('shoot');
  }
  g.bullets.forEach(b => { b.y -= 460 * dt; b.x += b.vx * dt; });
  g.bullets = g.bullets.filter(b => b.y > -10 && b.x > -10 && b.x < W + 10);

  // waves
  if (g.breakT > 0) {
    g.breakT -= dt;
    if (g.breakT <= 0) { g.wave += 1; g.toSpawn = 5 + g.wave * 2; g.spawned = 0; g.spawnCd = 0.4; g.banner = 1.8; }
  } else if (g.spawned >= g.toSpawn && !g.enemies.length) {
    g.breakT = 1.6; g.score += 50; events.push('wave');
  } else if (g.spawned < g.toSpawn) {
    g.spawnCd -= dt;
    if (g.spawnCd <= 0) {
      g.spawnCd = Math.max(0.35, 1.0 - g.wave * 0.06);
      const heavy = g.wave >= 2 && rng() < Math.min(0.45, 0.12 + g.wave * 0.04);
      g.enemies.push({ x: 24 + rng() * (W - 48), y: -20, kind: heavy ? 'heavy' : 'scout', hp: heavy ? 2 : 1, phase: rng() * 6, base: 0, shootCd: 1.2 + rng() * 2, flash: 0 });
      g.spawned += 1;
    }
  }
  const speed = Math.min(120, 55 + g.wave * 6);
  g.enemies.forEach(e => {
    e.y += speed * (e.kind === 'heavy' ? 0.7 : 1) * dt; e.phase += dt * 2; e.flash = Math.max(0, e.flash - dt);
    e.x += Math.sin(e.phase) * 28 * dt; e.x = Math.max(14, Math.min(W - 14, e.x));
    e.shootCd -= dt;
    if (g.wave >= 3 && e.shootCd <= 0 && e.y > 10 && e.y < H * 0.6) { e.shootCd = Math.max(1.2, 3.2 - g.wave * 0.15) + rng(); g.enemyBullets.push({ x: e.x, y: e.y + 12 }); }
  });
  g.enemies = g.enemies.filter(e => e.y < H + 30);
  g.enemyBullets.forEach(b => { b.y += 170 * dt; });
  g.enemyBullets = g.enemyBullets.filter(b => b.y < H + 10);

  // bullets hit enemies
  for (const b of g.bullets) {
    for (const e of g.enemies) {
      if (e.hp > 0 && dist2(b, e) < (radiusOf(e) + 3) ** 2) {
        b.y = -100; e.hp -= 1; e.flash = 0.08;
        if (e.hp <= 0) {
          g.score += e.kind === 'heavy' ? 25 : 10; events.push('kill'); burst(g, e.x, e.y, e.kind === 'heavy' ? '#9b6bd1' : '#e0654f', e.kind === 'heavy' ? 16 : 10, rng);
          const roll = rng();
          if (roll < 0.02) g.drops.push({ x: e.x, y: e.y, type: 'life' });
          else if (roll < 0.1) g.drops.push({ x: e.x, y: e.y, type: POWERS[Math.floor(rng() * 3)] });
        }
        break;
      }
    }
  }
  g.enemies = g.enemies.filter(e => e.hp > 0);

  // power-ups
  g.drops.forEach(d => { d.y += 70 * dt; });
  g.drops = g.drops.filter(d => {
    if (dist2(d, { x: g.x, y: PLAYER_Y }) < 22 ** 2) {
      if (d.type === 'triple' || d.type === 'rapid') g.power[d.type] = POWER_SECONDS;
      else if (d.type === 'shield') g.shield = true;
      else g.lives = Math.min(MAX_LIVES, g.lives + 1);
      events.push('pickup'); return false;
    }
    return d.y < H + 10;
  });

  // player gets hit
  if (g.invuln <= 0) {
    const me = { x: g.x, y: PLAYER_Y };
    const hitEnemy = g.enemies.find(e => dist2(e, me) < (radiusOf(e) + 11) ** 2);
    const hitBullet = g.enemyBullets.find(b => dist2(b, me) < 14 ** 2);
    if (hitEnemy || hitBullet) {
      if (hitEnemy) { hitEnemy.hp = 0; burst(g, hitEnemy.x, hitEnemy.y, '#e0654f', 10, rng); g.enemies = g.enemies.filter(e => e.hp > 0); }
      if (hitBullet) g.enemyBullets = g.enemyBullets.filter(b => b !== hitBullet);
      if (g.shield) { g.shield = false; g.invuln = 0.8; } else {
        g.lives -= 1; g.invuln = 1.6; events.push('hit'); burst(g, g.x, PLAYER_Y, '#f2c14e', 14, rng);
        if (g.lives <= 0) { g.alive = false; events.push('over'); }
      }
    }
  }
  g.sparks.forEach(s => { s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt; });
  g.sparks = g.sparks.filter(s => s.life > 0);
  return events;
}

const POWER_COLOR = { triple: '#4fa3d9', shield: '#5f9f6a', rapid: '#e0a23a', life: '#d9534f' };

export function mountShooter(board, api) {
  board.insertAdjacentHTML('afterbegin', '<canvas class="game-canvas" aria-label="Space Shooter"></canvas>');
  const canvas = board.querySelector('canvas'), ctx = canvas.getContext('2d');
  let g = createShooter(), state = 'ready', raf = 0, last = 0, colors = {}, scale = 1, shownScore = 0, overTimer = 0;
  const stars = Array.from({ length: 50 }, (_, i) => ({ x: (i * 97) % W, y: (i * 53) % H, layer: 1 + (i % 3) }));

  function resize() { const { width } = fitCanvas(canvas, ctx, board, H / W, 340); scale = width / W; draw(); }
  function ship(x, y, color, down, big) {
    const s = big ? 1.3 : 1, d = down ? -1 : 1;
    ctx.save(); ctx.translate(x, y); ctx.scale(1, d);
    ctx.fillStyle = color; ctx.beginPath();
    ctx.moveTo(0, -16 * s); ctx.lineTo(6 * s, -4 * s); ctx.lineTo(18 * s, 8 * s); ctx.lineTo(18 * s, 13 * s); ctx.lineTo(7 * s, 8 * s); ctx.lineTo(4 * s, 14 * s); ctx.lineTo(-4 * s, 14 * s); ctx.lineTo(-7 * s, 8 * s); ctx.lineTo(-18 * s, 13 * s); ctx.lineTo(-18 * s, 8 * s); ctx.lineTo(-6 * s, -4 * s); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.beginPath(); ctx.moveTo(0, -16 * s); ctx.lineTo(6 * s, -4 * s); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#cfe9f7'; ctx.beginPath(); ctx.ellipse(0, -3 * s, 3 * s, 5 * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function drop(d, plain = false) {
    const c = POWER_COLOR[d.type];
    if (!plain) { ctx.fillStyle = c; ctx.globalAlpha = 0.3; ctx.beginPath(); ctx.arc(d.x, d.y, 15, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; }
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(d.x, d.y, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    if (d.type === 'triple') [-4, 0, 4].forEach(o => ctx.fillRect(d.x + o - 1, d.y - 5, 2, 10));
    else if (d.type === 'shield') { ctx.beginPath(); ctx.arc(d.x, d.y, 5, 0, Math.PI * 2); ctx.stroke(); }
    else if (d.type === 'rapid') { ctx.beginPath(); ctx.moveTo(d.x + 2, d.y - 6); ctx.lineTo(d.x - 3, d.y + 1); ctx.lineTo(d.x, d.y + 1); ctx.lineTo(d.x - 2, d.y + 6); ctx.lineTo(d.x + 3, d.y - 1); ctx.lineTo(d.x, d.y - 1); ctx.closePath(); ctx.fill(); }
    else { ctx.beginPath(); ctx.moveTo(d.x, d.y + 5); ctx.bezierCurveTo(d.x - 8, d.y - 1, d.x - 4, d.y - 7, d.x, d.y - 3); ctx.bezierCurveTo(d.x + 4, d.y - 7, d.x + 8, d.y - 1, d.x, d.y + 5); ctx.fill(); }
  }
  function draw() {
    if (!scale) return;
    ctx.save(); ctx.scale(scale, scale);
    ctx.fillStyle = '#1b2130'; ctx.fillRect(0, 0, W, H);
    stars.forEach(s => { const y = (s.y + g.time * 25 * s.layer) % H; ctx.fillStyle = `rgba(255,255,255,${0.25 + s.layer * 0.2})`; ctx.fillRect(s.x, y, s.layer, s.layer); });
    g.drops.forEach(drop);
    g.bullets.forEach(b => { ctx.fillStyle = '#ffe9a8'; roundRect(ctx, b.x - 1.5, b.y - 6, 3, 12, 1.5); ctx.fill(); });
    g.enemyBullets.forEach(b => { ctx.fillStyle = '#ff7a6b'; ctx.beginPath(); ctx.arc(b.x, b.y, 3.5, 0, Math.PI * 2); ctx.fill(); });
    g.enemies.forEach(e => ship(e.x, e.y, e.flash > 0 ? '#fff' : e.kind === 'heavy' ? '#7f56b3' : '#c4503f', true, e.kind === 'heavy'));
    if (g.alive && !(g.invuln > 0 && Math.floor(g.time * 12) % 2)) {
      const flame = 6 + Math.random() * 6;
      ctx.fillStyle = '#ffb347'; ctx.beginPath(); ctx.moveTo(g.x - 4, PLAYER_Y + 14); ctx.lineTo(g.x, PLAYER_Y + 14 + flame); ctx.lineTo(g.x + 4, PLAYER_Y + 14); ctx.fill();
      ship(g.x, PLAYER_Y, colors.accent || '#b4552d', false, false);
      if (g.shield) { ctx.strokeStyle = 'rgba(120,220,160,.9)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(g.x, PLAYER_Y, 24, 0, Math.PI * 2); ctx.stroke(); }
    }
    g.sparks.forEach(s => { ctx.globalAlpha = Math.max(0, s.life * 2); ctx.fillStyle = s.color; ctx.fillRect(s.x - 1.5, s.y - 1.5, 3, 3); ctx.globalAlpha = 1; });
    // lives and power timers
    for (let i = 0; i < g.lives; i++) drop({ x: 14 + i * 23, y: 14, type: 'life' }, true);
    let row = 0;
    ['triple', 'rapid'].forEach(k => { if (g.power[k] > 0) { ctx.fillStyle = POWER_COLOR[k]; ctx.fillRect(W - 64, 10 + row * 10, 54 * (g.power[k] / POWER_SECONDS), 6); row++; } });
    if (g.banner > 0 && g.alive) { ctx.globalAlpha = Math.min(1, g.banner); ctx.fillStyle = '#fff'; ctx.font = '700 22px Georgia, serif'; ctx.textAlign = 'center'; ctx.fillText(`Wave ${g.wave}`, W / 2, 140); ctx.globalAlpha = 1; }
    ctx.restore();
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    if (state !== 'playing') return;
    const events = stepShooter(g, dt);
    if (events.includes('shoot')) playTone(880, 0.02, 'square', 0.015);
    if (events.includes('kill')) playTone(200, 0.08, 'sawtooth', 0.04);
    if (events.includes('pickup') || events.includes('wave')) playTone(700, 0.1, 'triangle', 0.05);
    if (events.includes('hit')) playTone(120, 0.25, 'sawtooth', 0.07);
    if (g.score !== shownScore) { shownScore = g.score; api.setScore(g.score); }
    draw();
    if (!g.alive) { state = 'over'; overTimer = setTimeout(() => api.gameOver(g.score, false), 700); }
  }
  function start() {
    clearTimeout(overTimer); colors = themeColors(); g = createShooter(); shownScore = 0; state = 'playing';
    api.setScore(0); api.hideOverlay(); last = performance.now(); draw();
  }
  function turn(dir) { if (state === 'playing' && (dir === 'left' || dir === 'right')) g.target += dir === 'left' ? -30 : 30; }
  function pause() { if (state !== 'playing') return; state = 'paused'; api.showOverlay({ title: 'Paused', text: '', buttons: [{ label: 'Resume', action: resume, primary: true }] }); }
  function resume() { if (state !== 'paused') return; api.hideOverlay(); state = 'playing'; last = performance.now(); }
  const aim = e => { if (state === 'playing') { const rect = canvas.getBoundingClientRect(); g.target = (e.clientX - rect.left) / rect.width * W; } };
  canvas.addEventListener('pointerdown', e => { aim(e); canvas.setPointerCapture?.(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'touch') aim(e); });
  const keyDown = e => {
    if (!document.body.contains(canvas)) return;
    if (e.target.closest && e.target.closest('input, textarea')) return;
    if (['ArrowLeft', 'a', 'A'].includes(e.key)) { e.preventDefault(); g.dir = -1; }
    else if (['ArrowRight', 'd', 'D'].includes(e.key)) { e.preventDefault(); g.dir = 1; }
    else if (e.key === ' ' || e.key === 'p' || e.key === 'P') { e.preventDefault(); if (state === 'playing') pause(); else if (state === 'paused') resume(); }
  };
  const keyUp = e => { if (['ArrowLeft', 'a', 'A'].includes(e.key) && g.dir < 0) g.dir = 0; if (['ArrowRight', 'd', 'D'].includes(e.key) && g.dir > 0) g.dir = 0; };
  const onHidden = () => { if (document.hidden) pause(); };
  document.addEventListener('keydown', keyDown); document.addEventListener('keyup', keyUp);
  document.addEventListener('visibilitychange', onHidden); window.addEventListener('resize', resize);
  colors = themeColors(); resize();
  raf = requestAnimationFrame(frame);
  api.showOverlay({ title: 'Space Shooter', text: 'Drag your finger (or use the arrow keys) to fly. Your ship fires by itself. Grab the glowing power-ups and survive each wave.', buttons: [{ label: 'Start', action: start, primary: true }] });
  return {
    destroy() { cancelAnimationFrame(raf); clearTimeout(overTimer); document.removeEventListener('keydown', keyDown); document.removeEventListener('keyup', keyUp); document.removeEventListener('visibilitychange', onHidden); window.removeEventListener('resize', resize); },
    restart: start, turn, pause, resume, get state() { return state; }
  };
}
