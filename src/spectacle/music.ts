import { audioContext, holdAudio, unlockAudio } from "../audio";
import type { World } from "./worlds";

const BPM = 104;
const STEP = 60 / BPM / 4; // a sixteenth note
const LOOKAHEAD = 0.12;
const midi = (note: number) => 440 * 2 ** ((note - 69) / 12);

/**
 * Generated music. Layers join in as energy rises, and every effect lands on
 * the next sixteenth note so that playing chess plays along.
 */
export class Music {
  private context = audioContext();
  private release = holdAudio();
  private master = this.context.createGain();
  private mix = this.context.createGain();
  private muffle = this.context.createBiquadFilter();
  private echo = this.context.createGain();
  private noise: AudioBuffer;
  private timer: ReturnType<typeof setInterval>;
  private step = 0;
  private nextStep = this.context.currentTime + 0.1;
  private started = this.nextStep;
  private energy = 0;

  constructor(
    private world: World,
    on: boolean,
  ) {
    const { context } = this;
    this.noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

    const reverb = context.createConvolver();
    const tail = context.createBuffer(2, context.sampleRate * 3.2, context.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = tail.getChannelData(ch);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
    }
    reverb.buffer = tail;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 6;
    this.muffle.type = "lowpass";
    this.muffle.frequency.value = 16_000;
    this.echo.gain.value = 0.4;
    this.mix.connect(this.muffle);
    this.muffle.connect(limiter);
    this.muffle.connect(this.echo).connect(reverb).connect(limiter);
    limiter.connect(this.master).connect(context.destination);
    this.master.gain.value = on ? 0.85 : 0;

    this.timer = setInterval(this.schedule, 30);
    document.addEventListener("visibilitychange", this.onVisibility);
    unlockAudio();
  }

  private onVisibility = () => void (document.hidden ? this.context.suspend() : unlockAudio());

  setOn(on: boolean) {
    this.master.gain.setTargetAtTime(on ? 0.85 : 0, this.context.currentTime, 0.05);
    if (on) unlockAudio();
  }
  setWorld(world: World) {
    this.world = world;
  }
  setEnergy(energy: number) {
    this.energy = energy;
  }

  /** 1 on the beat, falling to 0 before the next. */
  beat() {
    const beats = (this.context.currentTime - this.started) / (STEP * 4);
    return beats < 0 ? 0 : (1 - (beats % 1)) ** 2.5;
  }

  dispose() {
    clearInterval(this.timer);
    document.removeEventListener("visibilitychange", this.onVisibility);
    // Let the last notes go quietly rather than clicking off.
    this.master.gain.setTargetAtTime(0, this.context.currentTime, 0.03);
    setTimeout(() => this.master.disconnect(), 300);
    this.release();
  }

  private schedule = () => {
    // After a pause, pick up from now rather than catching up all at once.
    if (this.nextStep < this.context.currentTime - 0.5) this.nextStep = this.context.currentTime;
    while (this.nextStep < this.context.currentTime + LOOKAHEAD) {
      this.playStep(this.step, this.nextStep);
      this.step++;
      this.nextStep += STEP;
    }
  };

  private chord() {
    return this.world.chords[Math.floor(this.step / 32) % this.world.chords.length]!;
  }

  private playStep(step: number, at: number) {
    const { root } = this.world;
    const chord = this.chord();
    const e = this.energy;
    if (step % 32 === 0) {
      for (const note of chord) this.tone(midi(root + 12 + note), at, STEP * 34, 0.035, "sawtooth", { attack: 1.1, cutoff: 500 + e * 1400, spread: 7 });
      this.tone(midi(root - 12 + chord[0]!), at, STEP * 31, 0.16, "sine", { attack: 0.08 });
    }
    if (step % 8 === 0) this.kick(at, 0.28 + e * 0.35);
    if (e > 0.2 && step % 8 === 4) this.kick(at, 0.2 + e * 0.35);
    if (e > 0.12 && step % 4 === 2) this.hiss(at, 0.05, 0.03 + e * 0.05, 8000);
    if (e > 0.6 && step % 2 === 1) this.hiss(at, 0.03, 0.025, 10_000);
    if (e > 0.35 && step % 16 === 8) this.hiss(at, 0.22, 0.12, 1900);
    if (e > 0.25 && step % 4 !== 0) {
      this.tone(midi(root - 12 + chord[0]!), at, STEP * 0.9, 0.07 * e, "sawtooth", { cutoff: 300 + e * 900 });
    }
    // The arpeggio thins out when little is going on.
    const density = e > 0.7 ? 1 : e > 0.3 ? 2 : 4;
    if (step % density === 0) {
      const note = chord[(step / density) % chord.length]! + ((step >> 3) % 2 ? 24 : 12);
      this.tone(midi(root + 12 + note), at, 0.3, 0.018 + e * 0.022, "triangle", { attack: 0.004 });
    }
  }

  private get soon() {
    return this.nextStep;
  }

  private note(degree: number) {
    const { scale, root } = this.world;
    const octave = Math.floor(degree / scale.length);
    return midi(root + 24 + octave * 12 + scale[degree - octave * scale.length]!);
  }

  /** Files climb the scale and ranks lift the whole phrase. */
  move(file: number, rank: number, mine: boolean) {
    const first = file + Math.floor(rank / 2);
    (mine ? [0, 2, 4] : [2, 0]).forEach((n, i) => this.bell(this.note(first + n), this.soon + i * STEP, mine ? 0.12 : 0.07));
  }
  hover(file: number, rank: number) {
    this.tone(this.note(file + Math.floor(rank / 2)), this.context.currentTime, 0.12, 0.018, "sine", { attack: 0.004 });
  }
  lift(file: number, rank: number) {
    this.bell(this.note(file + Math.floor(rank / 2)), this.context.currentTime, 0.05);
  }
  right(streak: number) {
    const top = Math.min(12, streak);
    for (let i = 0; i < 4; i++) this.bell(this.note(top + i * 2), this.soon + (i + 2) * STEP, 0.07);
  }
  capture() {
    this.kick(this.soon, 0.8);
    this.hiss(this.soon, 0.7, 0.28, 900);
    for (let i = 0; i < 7; i++) this.bell(this.note(14 - i + Math.floor(Math.random() * 3)), this.soon + i * STEP * 0.5, 0.045);
  }
  wrong() {
    const now = this.context.currentTime;
    const { frequency } = this.muffle;
    frequency.cancelScheduledValues(now);
    frequency.setValueAtTime(260, now);
    frequency.exponentialRampToValueAtTime(16_000, now + 3.2);
    this.kick(now, 1);
    for (const n of [0, 1, 6]) this.tone(midi(this.world.root - 12 + n), now, 1.5, 0.2, "sawtooth", { cutoff: 700, spread: 18 });
  }
  /** A new opening: a rising sweep into a big chord. */
  arrive(grand: boolean) {
    const at = this.soon;
    this.kick(at, 0.9);
    this.hiss(at, 1.6, 0.1, 4500);
    for (let i = 0; i < (grand ? 16 : 8); i++) this.bell(this.note(i), at + i * STEP * 0.5, 0.06);
    for (const n of this.chord()) {
      this.tone(midi(this.world.root + 12 + n), at, grand ? 4.5 : 2.6, 0.075, "sawtooth", { attack: 0.02, cutoff: 3200, spread: 9 });
    }
  }
  boom() {
    this.kick(this.context.currentTime, 0.6);
    this.hiss(this.context.currentTime, 0.9, 0.12, 1300);
  }

  private bell(frequency: number, at: number, gain: number) {
    this.tone(frequency, at, 1.3, gain, "sine", { attack: 0.003 });
    this.tone(frequency * 2.01, at, 0.6, gain * 0.35, "sine", { attack: 0.002 });
    this.tone(frequency * 3.98, at, 0.2, gain * 0.14, "sine", { attack: 0.001 });
  }

  private tone(
    frequency: number,
    at: number,
    seconds: number,
    gain: number,
    type: OscillatorType,
    { attack = 0.01, cutoff = 0, spread = 0 } = {},
  ) {
    const envelope = this.context.createGain();
    envelope.gain.setValueAtTime(0.0001, at);
    envelope.gain.linearRampToValueAtTime(gain, at + attack);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(seconds, attack + 0.05));
    let output: AudioNode = envelope;
    if (cutoff) {
      const filter = this.context.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = cutoff;
      filter.connect(envelope);
      output = filter;
    }
    envelope.connect(this.mix);
    for (const cents of spread ? [-spread, spread] : [0]) {
      const oscillator = this.context.createOscillator();
      oscillator.type = type;
      oscillator.frequency.value = frequency;
      oscillator.detune.value = cents;
      oscillator.connect(output);
      oscillator.start(at);
      oscillator.stop(at + seconds + attack + 0.1);
    }
  }

  private kick(at: number, gain: number) {
    const oscillator = this.context.createOscillator();
    const envelope = this.context.createGain();
    oscillator.frequency.setValueAtTime(140, at);
    oscillator.frequency.exponentialRampToValueAtTime(38, at + 0.16);
    envelope.gain.setValueAtTime(gain, at);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + 0.38);
    oscillator.connect(envelope).connect(this.mix);
    oscillator.start(at);
    oscillator.stop(at + 0.4);
  }

  private hiss(at: number, seconds: number, gain: number, frequency: number) {
    const source = this.context.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = this.context.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = frequency;
    filter.Q.value = 0.7;
    const envelope = this.context.createGain();
    envelope.gain.setValueAtTime(gain, at);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    source.connect(filter).connect(envelope).connect(this.mix);
    source.start(at, Math.random() * 0.5);
    source.stop(at + seconds + 0.05);
  }
}
