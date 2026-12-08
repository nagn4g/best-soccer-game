// All sound is synthesized from oscillators and a little noise: no audio files,
// no network. One AudioContext is created lazily on the first user gesture (the
// browser's autoplay rule). Kicks click, the whistle trills, a goal brings a
// swelling crowd roar, and the crowd murmurs quietly under play.

export function createAudio() {
  let ctx = null;
  let master = null;
  let crowdGain = null;
  let enabled = true;

  function ensure() {
    if (ctx) return ctx;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    ctx = new Ctx();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    startCrowdBed();
    return ctx;
  }

  function noiseBuffer(seconds) {
    const frames = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < frames; i += 1) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    return buffer;
  }

  // A low murmur of the stands: filtered noise under a slow wobble.
  function startCrowdBed() {
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer(4);
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 460;
    filter.Q.value = 0.7;
    crowdGain = ctx.createGain();
    crowdGain.gain.value = 0.05;
    source.connect(filter).connect(crowdGain).connect(master);
    source.start();
  }

  function blip(freq, duration, type, volume, slideTo) {
    if (!ctx || !enabled) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain).connect(master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function thump(freq, duration, volume) {
    if (!ctx || !enabled) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.4, now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain).connect(master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function whistle(style) {
    if (!ctx || !enabled) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const base = style === 'fulltime' ? 2050 : 2350;
    osc.frequency.setValueAtTime(base, now);
    if (style === 'fulltime') {
      osc.frequency.setValueAtTime(base, now + 0.22);
      osc.frequency.setValueAtTime(base * 0.94, now + 0.24);
      osc.frequency.setValueAtTime(base, now + 0.34);
    }
    const trill = ctx.createOscillator();
    const trillGain = ctx.createGain();
    trill.frequency.value = 26;
    trillGain.gain.value = 90;
    trill.connect(trillGain).connect(osc.frequency);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.02);
    gain.gain.setValueAtTime(0.16, now + (style === 'fulltime' ? 0.5 : 0.26));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (style === 'fulltime' ? 0.75 : 0.4));
    osc.connect(gain).connect(master);
    osc.start(now);
    trill.start(now);
    osc.stop(now + (style === 'fulltime' ? 0.8 : 0.45));
    trill.stop(now + (style === 'fulltime' ? 0.8 : 0.45));
  }

  function crowdRoar(strength) {
    if (!ctx || !enabled || !crowdGain) return;
    const now = ctx.currentTime;
    crowdGain.gain.cancelScheduledValues(now);
    crowdGain.gain.setValueAtTime(crowdGain.gain.value, now);
    crowdGain.gain.linearRampToValueAtTime(0.05 + 0.32 * strength, now + 0.12);
    crowdGain.gain.linearRampToValueAtTime(0.05, now + 2.6);
  }

  return {
    /** Call on the first click or keypress: the context may only start after a gesture. */
    unlock() {
      const c = ensure();
      if (c && c.state === 'suspended') c.resume();
    },
    enabled: () => enabled,
    toggle() { enabled = !enabled; if (master) master.gain.value = enabled ? 0.5 : 0; return enabled; },
    kick(power, kind) {
      if (kind === 'shot') thump(150 + power * 90, 0.16, 0.35 * (0.6 + power));
      else blip(320 + power * 140, 0.08, 'square', 0.09);
    },
    tackle() { thump(110, 0.12, 0.24); blip(240, 0.06, 'sawtooth', 0.05); },
    post() { blip(1200, 0.18, 'square', 0.14, 700); },
    whistle(style) { whistle(style); },
    goal() {
      crowdRoar(1);
      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => blip(f, 0.22, 'triangle', 0.14), i * 110));
    },
    kickoff() { whistle('kickoff'); },
    fulltime() { whistle('fulltime'); crowdRoar(0.5); },
    click() { blip(660, 0.05, 'triangle', 0.08); },
    cheer(amount) { crowdRoar(amount); },
  };
}
