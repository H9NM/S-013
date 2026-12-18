// أصوات قصيرة مولّدة بالمتصفح (بلا ملفات صوتية)
let ctx: AudioContext | null = null;
let enabled = true;

export const setSound = (on: boolean) => { enabled = on; };

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', gain = 0.12) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(gain, ctx.currentTime + start);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
  o.connect(g).connect(ctx.destination);
  o.start(ctx.currentTime + start);
  o.stop(ctx.currentTime + start + dur + 0.02);
}

export function play(kind: 'correct' | 'wrong' | 'win' | 'lose' | 'tap') {
  if (!enabled) return;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    if (kind === 'correct') { tone(660, 0, 0.12); tone(990, 0.1, 0.18); }
    else if (kind === 'wrong') { tone(220, 0, 0.22, 'square', 0.06); }
    else if (kind === 'win') { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.12, 0.2)); }
    else if (kind === 'lose') { [392, 330, 262].forEach((f, i) => tone(f, i * 0.16, 0.24, 'triangle')); }
    else tone(880, 0, 0.05, 'sine', 0.05);
  } catch { /* لا صوت */ }
}
