// A short, soft "pop" for new messages and notifications (made in the browser, no sound file needed).
// Browsers only allow sound after you have tapped the page once, so it switches on after your first tap.
let ctx = null;
export function soundOn() { try { return localStorage.getItem('ps_sound') !== 'off'; } catch { return true; } }
export function setSound(on) { try { localStorage.setItem('ps_sound', on ? 'on' : 'off'); } catch { /* ignore */ } }
export function unlockSound() {
  try {
    if (!ctx) { const Ctx = window.AudioContext || window.webkitAudioContext; if (Ctx) ctx = new Ctx(); }
    if (ctx && ctx.state === 'suspended') ctx.resume();
  } catch { /* sound is optional */ }
}
export function playSound() {
  if (!ctx || !soundOn()) return;
  try {
    if (ctx.state === 'suspended') ctx.resume();
    const now = ctx.currentTime;
    [[880, 0], [1175, 0.11]].forEach(([freq, delay]) => {
      const osc = ctx.createOscillator(); const gain = ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(0.18, now + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.22);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(now + delay); osc.stop(now + delay + 0.25);
    });
  } catch { /* ignore */ }
}
