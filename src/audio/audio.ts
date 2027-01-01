import * as THREE from 'three';
import { soundAsked, soundLocked } from './silent.ts';
import { localAssets } from '../local-assets.ts';
import { syncPlayer, type RadioTrack } from './radio.ts';
import { buildTunnelRoom, type TunnelRoom } from './tunnel.ts';
import { createFarVoices, FAR, type FarVoice, type FarVoices } from './far-voices.ts';
import { buildRoadside, type RoadsideRig } from './roadside-rig.ts';
import { createRoadEvents, engineInAir, heardAt, NO_SURROUND, SURROUND, surroundMix, type CourseSound } from './surroundings.ts';
import { CRAFT_LOOPS, createCraftEvents, createCraftMix, createWaveFront, MACHINE_LOOPS, mixCraft } from './craft-mix.ts';
import { createTripEvents, createTripMix, mixTrip, VOYAGE_LOOPS, type TripMix } from './voyage-mix.ts';
import { voyageAsked } from '../road-route.ts';
import { between } from '../world/random.ts';
import { START_SOUNDS, engineMix, LOOP_SOUNDS, soundUrls, type LoopSound, type ShotSound, type SoundName, TRIP_MARK, TRIP_SOUNDS } from './sounds.ts';

export const MIX = {
  master: 0.85,
  music: 0,
  engine: 0.5,
  skid: 0.55,
  rain: 0.3,
  wind: 0.5,
  road: 0.42,
  gravel: 0.6,
  scrape: 0.32,
  nitro: 0.6,
  siren: 0.42,
  impact: 0.3,
  uiClick: 0.35,
  uiHover: 0.25,
  uiStart: 0.28,
  engineStart: 0.26,
  countdownBeep: 0.07,
  countdownGo: 0.09,
  lobbyEngine: 0.22,
  tunnelRadioHz: 2600,
  openRadioHz: 18000,
  tunnelResonanceHz: 260,
  tunnelResonanceDb: 5.5,
  engineHighpassHz: 75,
  engineHighpassQ: 0.707,
  engineBaseShare: 0.42,
  engineThrottleShare: 0.34,
  engineRpmShare: 0.24,
  nitroPresenceDb: 3.2,
  throttleGrowlDb: 0.9,
  nitroMusicDuck: 0.18,
  pursuitMusicDuck: 0.14,
  minMusicShare: 0.65,
  nitroBaseRate: 0.9,
  nitroSpeedRate: 0.35,
  heavyRainStart: 0.55,
  heavyRainShare: 0.55,
  tunnelWindKeep: 0.45,
  speedRef: 70,
  skidSpeedRef: 14,
  gravelSpeedRef: 20,
  scrapeSpeedRef: 15,
  shotMinGap: 0.08,
  filterSmoothing: 0.18,
  smoothing: 0.06,
  landingChirp: 0.5,
  landingChirpRate: 0.82,
  tripWait: 6,
} as const;


export interface AudioFrame {
  readonly racing: boolean;
  readonly rpm: number;
  readonly throttle: number;
  readonly speed: number;
  readonly slip: number;
  readonly drifting: boolean;
  readonly handbrake: boolean;
  readonly onRoad: boolean;
  readonly wallContact: boolean;
  readonly boosting: boolean;
  readonly rain: number;
  readonly shelter?: number;
  readonly pursuit?: number;
  readonly course?: CourseSound | undefined;
  readonly voices?: readonly FarVoice[] | undefined;
  readonly eye?: THREE.Object3D | undefined;
}

export interface GameAudio {
  unlock(): void;
  film(search: string): void;
  frame(frame: AudioFrame): void;
  play(name: ShotSound, volume?: number, rate?: number, pan?: number): void;
  weapon(kind: 'gun' | 'missile' | 'switch' | 'mine' | 'explosion'): void;
  setRadioTrack(track: RadioTrack | null, onEnded: () => void): void;
  setVolume(volume: number, muted: boolean): void;
  hold(held: boolean): void;
}

interface LoopVoice {
  readonly source: AudioBufferSourceNode;
  readonly gain: GainNode;
}

interface Rig {
  readonly context: AudioContext;
  readonly sfx: GainNode;
  readonly engine: GainNode;
  readonly engineTone: BiquadFilterNode;
  readonly ambience: GainNode;
  readonly music: GainNode;
  readonly player: HTMLAudioElement;
  readonly radioFilter: BiquadFilterNode;
  readonly master: GainNode;
  readonly tunnel: TunnelRoom;
  readonly panel: GainNode;
  readonly roadside: RoadsideRig;
  readonly far: FarVoices;
}

interface RadioRequest {
  readonly track: RadioTrack;
  readonly onEnded: () => void;
}

const SILENCE: readonly FarVoice[] = [];
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const OPEN_AIR: ReadonlySet<ShotSound> = new Set<ShotSound>(['thunder-1', 'thunder-2', 'coastal-gulls']);
const PANEL_SOUNDS: ReadonlySet<ShotSound> = new Set<ShotSound>(['ui-hover', 'ui-click', 'ui-start', 'countdown-beep', 'countdown-go', 'lap-complete', 'best-lap', 'score-bank', 'combo-up', 'drift-fail', 'radio-static-1', 'radio-static-2']);
const FLYING_LOOPS: ReadonlySet<LoopSound> = new Set<LoopSound>(['craft-jet-loop', 'craft-air-loop']), SAILING_LOOPS: ReadonlySet<LoopSound> = new Set<LoopSound>(['craft-boat-loop', 'craft-water-loop', 'craft-spray-loop']);
const ENGINE_LAYERS: readonly LoopSound[] = LOOP_SOUNDS.filter((name) => name.startsWith('engine'));

const heardCraft = (name: LoopSound, { air, boat }: TripMix): number => (FLYING_LOOPS.has(name) ? air : SAILING_LOOPS.has(name) ? boat : 1);

export function musicDuckGain(boosting: boolean, pursuit: number): number {
  const duck = (boosting ? MIX.nitroMusicDuck : 0) + clamp01(pursuit) * MIX.pursuitMusicDuck;
  return MIX.music * Math.max(MIX.minMusicShare, 1 - duck);
}

export function engineToneGain(shelter: number, boosting: boolean, racing: boolean, throttle: number): number {
  return MIX.tunnelResonanceDb * clamp01(shelter)
    + (boosting ? MIX.nitroPresenceDb : 0)
    + (racing ? clamp01(throttle) * MIX.throttleGrowlDb : 0);
}

export function createAudio(): GameAudio {
  const buffers = new Map<SoundName, AudioBuffer>();
  const loops = new Map<LoopSound, LoopVoice>();
  const availableLoops: LoopSound[] = [];
  const lastPlayed = new Map<ShotSound, number>();
  let rig: Rig | null = null;
  let loaded = false;
  let volume = 1;
  const silent = soundLocked(window.location.search);
  let muted = silent;
  let held = false;
  let radioWanted: RadioRequest | null = null;
  const travels = voyageAsked(window.location.search), tripMix = createTripMix(), tripEvents = createTripEvents();
  let tripDue: number | null = null;
  const events = createRoadEvents(), craftEvents = createCraftEvents(), craft = createCraftMix(), frontOf = createWaveFront(), earPlace = new THREE.Vector3(), earRight = new THREE.Vector3();
  let gullAt = 0;

  async function decodeUrls(context: AudioContext, urls: readonly string[]): Promise<AudioBuffer | null> {
    for (const url of urls) {
      try {
        const response = await fetch(url);
        if (!response.ok || (response.headers.get('content-type') ?? '').includes('text/html')) continue;
        return await context.decodeAudioData(await response.arrayBuffer());
      } catch {
        continue;
      }
    }
    return null;
  }

  async function load(context: AudioContext, name: SoundName, local: readonly string[]): Promise<void> {
    const decoded = await decodeUrls(context, soundUrls(name, local));
    if (decoded) buffers.set(name, decoded);
  }

  function startBuffer(active: Rig, buffer: AudioBuffer, bus: GainNode, loop: boolean): LoopVoice {
    const source = active.context.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    const gain = active.context.createGain();
    gain.gain.value = 0;
    source.connect(gain).connect(bus);
    source.start();
    return { source, gain };
  }

  function startLoop(active: Rig, name: LoopSound, bus: GainNode): LoopVoice | null {
    const buffer = buffers.get(name);
    if (!buffer) return null;
    return startBuffer(active, buffer, bus, true);
  }

  function setLoop(name: LoopSound, nextVolume: number, rate = 1): void {
    const voice = loops.get(name);
    if (!voice || !rig) return;
    const now = rig.context.currentTime;
    voice.gain.gain.setTargetAtTime(nextVolume, now, MIX.smoothing);
    voice.source.playbackRate.setTargetAtTime(rate, now, MIX.smoothing);
  }

  function settle(context: AudioContext): void {
    const paused = document.hidden || held;
    void (paused ? context.suspend() : context.resume());
    if (rig) syncPlayer(rig.player, radioWanted?.track ?? null, paused);
  }

  async function bootTrip(active: Rig): Promise<void> {
    const localSounds = (await localAssets()).sounds;
    await Promise.all(TRIP_SOUNDS.map((name) => load(active.context, name, localSounds)));
    for (const name of VOYAGE_LOOPS) {
      const voice = startLoop(active, name, active.ambience);
      if (voice) loops.set(name, voice);
    }
  }

  function awaitTrip(active: Rig, racing: boolean): void {
    if (!travels || !racing || tripDue === Number.POSITIVE_INFINITY) return;
    const now = active.context.currentTime;
    tripDue ??= now + MIX.tripWait;
    if (now < tripDue) return;
    tripDue = Number.POSITIVE_INFINITY;
    void bootTrip(active);
  }

  async function boot(active: Rig): Promise<void> {
    const localSounds = (await localAssets()).sounds;
    await Promise.all(START_SOUNDS.map((name) => load(active.context, name, localSounds)));
    availableLoops.length = 0;
    for (const name of LOOP_SOUNDS) {
      if (name.startsWith(FAR.mark) || name.startsWith(TRIP_MARK)) continue;
      const machine = name.startsWith('engine') || MACHINE_LOOPS.has(name), outside = name === 'rain-loop' || name === 'rain-heavy-loop' || name === 'wind-loop' || name.startsWith('craft');
      const bus = machine ? active.engine : outside ? active.ambience : active.sfx;
      const voice = startLoop(active, name, bus);
      if (voice) {
        loops.set(name, voice);
        availableLoops.push(name);
      }
    }
    loaded = true;
  }

  function play(name: ShotSound, shotVolume = 1, rate = 1, pan = 0): void {
    const buffer = buffers.get(name);
    if (!rig || !buffer) return;
    const now = rig.context.currentTime;
    if (now - (lastPlayed.get(name) ?? -1) < MIX.shotMinGap) return;
    lastPlayed.set(name, now);
    const source = rig.context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = rig.context.createGain();
    gain.gain.value = shotVolume;
    const bus = OPEN_AIR.has(name) ? rig.ambience : PANEL_SOUNDS.has(name) ? rig.panel : rig.sfx;
    source.connect(gain);
    if (pan === 0) gain.connect(bus);
    else {
      const panner = rig.context.createStereoPanner();
      panner.pan.value = pan;
      gain.connect(panner).connect(bus);
      source.onended = () => { gain.disconnect(); panner.disconnect(); };
    }
    source.start();
  }

  function weapon(kind: 'gun' | 'missile' | 'switch' | 'mine' | 'explosion'): void {
    if (!rig || muted || held) return;
    const context = rig.context, now = context.currentTime;
    const master = context.createGain();
    master.gain.setValueAtTime(kind === 'missile' ? 0.72 : kind === 'explosion' ? 0.82 : kind === 'gun' ? 0.52 : kind === 'mine' ? 0.34 : 0.24, now);
    master.connect(rig.sfx);

    const makeNoise = (duration: number, highpass: number, lowpass: number, peak: number, delay = 0): void => {
      const at = now + delay;
      const length = Math.max(1, Math.floor(context.sampleRate * duration));
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        const fade = Math.pow(1 - i / length, kind === 'missile' || kind === 'explosion' ? 1.1 : 2.8);
        data[i] = (Math.random() * 2 - 1) * fade;
      }
      const source = context.createBufferSource();
      source.buffer = buffer;
      const high = context.createBiquadFilter();
      high.type = 'highpass';
      high.frequency.setValueAtTime(highpass, at);
      const low = context.createBiquadFilter();
      low.type = 'lowpass';
      low.frequency.setValueAtTime(lowpass, at);
      const gain = context.createGain();
      gain.gain.setValueAtTime(peak, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + duration);
      source.connect(high).connect(low).connect(gain).connect(master);
      source.start(at);
      source.stop(at + duration + 0.02);
    };

    const makeThump = (startHz: number, endHz: number, duration: number, peak: number, delay = 0): void => {
      const at = now + delay;
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(startHz, at);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endHz), at + duration);
      gain.gain.setValueAtTime(peak, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + duration);
      osc.connect(gain).connect(master);
      osc.start(at);
      osc.stop(at + duration + 0.02);
    };

    if (kind === 'gun') {
      // Layered short report: low receiver impulse, dense powder crack and a restrained tail.
      for (const delay of [0, 0.055, 0.11]) {
        makeThump(118, 42, 0.085, 0.72, delay);
        makeNoise(0.14, 420, 5200, 0.76, delay);
        makeNoise(0.055, 2100, 9200, 0.26, delay);
      }
      makeNoise(0.11, 1200, 6400, 0.18, 0.19);
    } else if (kind === 'missile') {
      // Heavy launcher kick followed by a sustained, filtered motor ignition.
      makeThump(82, 29, 0.28, 1.0);
      makeNoise(0.72, 95, 2100, 0.82);
      makeNoise(0.42, 680, 3900, 0.28);
    } else if (kind === 'switch') {
      // Dry metal selector and latch movement; deliberately no synthetic UI chime.
      makeThump(420, 145, 0.045, 0.22);
      makeNoise(0.065, 1800, 7200, 0.22);
    } else if (kind === 'mine') {
      // Heavy mine casing set down with a restrained metal latch rattle.
      makeThump(96, 48, 0.14, 0.52);
      makeNoise(0.16, 260, 3200, 0.42);
      makeNoise(0.045, 1800, 6800, 0.18);
    } else {
      // Deep pressure impulse, dense debris crack and a low, filtered decay.
      makeThump(68, 24, 0.48, 1.0);
      makeNoise(0.58, 70, 1850, 0.92);
      makeNoise(0.92, 48, 760, 0.42);
      makeNoise(0.22, 900, 5200, 0.28, 0.035);
    }
    window.setTimeout(() => {
      try { master.disconnect(); } catch { /* already disconnected */ }
    }, kind === 'missile' || kind === 'explosion' ? 1200 : kind === 'mine' ? 420 : 320);
  }

  function surround(active: Rig, frame: AudioFrame, front: number): void {
    const { course } = frame, away = typeof course?.trip === 'number';
    active.roadside.set(course && !away ? surroundMix(course, frame.speed, frame.rain, frame.onRoad) : NO_SURROUND);
    tripEvents.step(course?.trip, frame.speed, play);
    if (!course) {
      events.forget();
      craftEvents.forget();
      return;
    }
    if (course.craft) events.forget();
    else events.step(course, frame.speed, (shot) => active.roadside.shoot(shot));
    craftEvents.step(course, play, (gain, rate, pan) => active.roadside.shoot({ shot: 'whoosh', wait: 0, gain, rate, pan }), front);
    if (away) return;
    if (course.air.landed > 0) play('tyre-chirp', MIX.landingChirp * course.air.landed, MIX.landingChirpRate);
    const now = active.context.currentTime, { every, volume: loud, rate, pan, from } = SURROUND.gulls, near = heardAt(course).sea;
    if (now < gullAt) return;
    if (gullAt > 0 && near > from) play('coastal-gulls', loud * near, between(Math.random, ...rate), between(Math.random, ...pan));
    gullAt = now + between(Math.random, ...every);
  }

  function unlock(): void {
    if (silent) return;
    if (rig) {
      settle(rig.context);
      return;
    }
    const context = new AudioContext();
    const master = context.createGain();
    master.gain.value = muted ? 0 : MIX.master * volume;
    const compressor = context.createDynamicsCompressor();
    master.connect(compressor).connect(context.destination);
    const tunnel = buildTunnelRoom(context, master), sfx = tunnel.input, panel = context.createGain();
    panel.connect(master);

    const engine = context.createGain();
    const engineHighpass = context.createBiquadFilter();
    engineHighpass.type = 'highpass';
    engineHighpass.frequency.value = MIX.engineHighpassHz;
    engineHighpass.Q.value = MIX.engineHighpassQ;
    const engineTone = context.createBiquadFilter();
    engineTone.type = 'peaking';
    engineTone.frequency.value = MIX.tunnelResonanceHz;
    engineTone.Q.value = 1.1;
    engineTone.gain.value = 0;
    const roadside = buildRoadside(context, { car: sfx, open: master });
    engine.connect(engineHighpass).connect(engineTone).connect(roadside.cabinEngine).connect(sfx);

    const ambience = context.createGain();
    ambience.connect(roadside.cabinWeather).connect(master);

    const music = context.createGain();
    music.gain.value = MIX.music;
    music.connect(master);

    const player = new Audio();
    player.preload = 'none';
    player.onended = () => {
      if (player.ended) radioWanted?.onEnded();
    };
    const radioFilter = context.createBiquadFilter();
    radioFilter.type = 'lowpass';
    radioFilter.frequency.value = MIX.openRadioHz;
    context.createMediaElementSource(player).connect(radioFilter).connect(music);

    rig = { context, sfx, engine, engineTone, ambience, music, player, radioFilter, master, tunnel, panel, roadside, far: createFarVoices(context, master, (name) => buffers.get(name)) };
    document.addEventListener('visibilitychange', () => settle(context));
    settle(context);
    void boot(rig);
  }

  return {
    unlock,
    film(search) {
      if (soundAsked(search)) unlock();
    },
    frame(frame) {
      if (!rig || !loaded) return;
      const speed01 = clamp01(frame.speed / MIX.speedRef);
      const shelter = clamp01(frame.shelter ?? 0);
      const lifted = engineInAir(frame.course?.air.seconds ?? 0, frame.throttle, frame.course?.pace ?? 1);
      const front = frontOf(frame.course);
      mixCraft(frame.racing ? frame.course : undefined, frame.speed, craft, front);
      awaitTrip(rig, frame.racing);
      const trip = mixTrip(frame.racing ? frame.course?.trip : null, frame.course?.craft, frame.speed, frame.course?.pace ?? 1, tripMix), away = typeof frame.course?.trip === 'number';
      for (const name of CRAFT_LOOPS) setLoop(name, craft.voices[name].volume * heardCraft(name, trip), craft.voices[name].rate);
      if (travels) for (const name of VOYAGE_LOOPS) setLoop(name, trip.voices[name].volume, trip.voices[name].rate);
      const engineVolume = frame.racing
        ? craft.own * lifted.loud * MIX.engine * (MIX.engineBaseShare + MIX.engineThrottleShare * frame.throttle + MIX.engineRpmShare * frame.rpm)
        : MIX.engine * MIX.lobbyEngine;
      const mix = engineMix(frame.racing ? Math.min(1, frame.rpm + lifted.revs) : 0.2, availableLoops);
      for (const layer of ENGINE_LAYERS) {
        const part = mix.find((entry) => entry.name === layer);
        setLoop(layer, part ? part.volume * engineVolume : 0, part ? part.rate * lifted.pitch : 1);
      }
      const sliding = frame.racing && frame.drifting && frame.onRoad ? craft.own * clamp01((Math.abs(frame.slip) - 0.1) * 2.2) * clamp01(frame.speed / MIX.skidSpeedRef) : 0;
      const deep = clamp01((Math.abs(frame.slip) - 0.45) * 3) * (loops.has('skid-loop-2') ? 1 : 0);
      setLoop('skid-loop', MIX.skid * sliding * (1 - deep * 0.7), 0.9 + speed01 * 0.3);
      setLoop('skid-loop-2', MIX.skid * sliding * deep, 0.9 + speed01 * 0.25);
      const heavyRain = clamp01((frame.rain - MIX.heavyRainStart) / (1 - MIX.heavyRainStart));
      setLoop('rain-loop', away ? 0 : MIX.rain * frame.rain);
      setLoop('rain-heavy-loop', away ? 0 : MIX.rain * MIX.heavyRainShare * heavyRain);
      const windShelter = 1 - shelter * (1 - MIX.tunnelWindKeep);
      setLoop('wind-loop', MIX.wind * speed01 * speed01 * windShelter * trip.air, 0.8 + speed01 * 0.5);
      surround(rig, frame, front);
      if (frame.eye) {
        frame.eye.getWorldPosition(earPlace);
        earRight.setFromMatrixColumn(frame.eye.matrixWorld, 0);
      }
      rig.far.frame(frame.eye && frame.voices && !away ? frame.voices : SILENCE, { place: earPlace, right: earRight, cabin: frame.course?.cabin ?? false, shelter });
      setLoop('road-wet-loop', frame.onRoad && !(frame.course && frame.course.air.seconds > 0) ? craft.own * MIX.road * speed01 * frame.rain : 0, 0.8 + speed01 * 0.5);
      setLoop('gravel-loop', !frame.onRoad ? craft.own * MIX.gravel * clamp01(frame.speed / MIX.gravelSpeedRef) : 0, 0.8 + speed01 * 0.6);
      setLoop('scrape-loop', frame.wallContact ? craft.own * MIX.scrape * clamp01(frame.speed / MIX.scrapeSpeedRef) : 0, 0.8 + speed01 * 0.5);
      setLoop('nitro-loop', frame.boosting ? MIX.nitro * trip.nitro : 0, MIX.nitroBaseRate + speed01 * MIX.nitroSpeedRate);
      const pursuit = clamp01(frame.pursuit ?? 0);
      setLoop('police-siren-loop', pursuit > 0.01 ? MIX.siren * pursuit : 0, 0.94 + pursuit * 0.14);
      rig.tunnel.set(shelter);
      const now = rig.context.currentTime;
      const targetRadioHz = Math.min(trip.radioHz, MIX.openRadioHz + (MIX.tunnelRadioHz - MIX.openRadioHz) * shelter);
      const targetEngineDb = engineToneGain(shelter, frame.boosting, frame.racing, frame.throttle);
      const targetMusicGain = musicDuckGain(frame.boosting, pursuit) * trip.radio;
      rig.radioFilter.frequency.setTargetAtTime(targetRadioHz, now, MIX.filterSmoothing);
      rig.engineTone.gain.setTargetAtTime(targetEngineDb, now, MIX.filterSmoothing);
      rig.music.gain.setTargetAtTime(targetMusicGain, now, MIX.filterSmoothing);
    },
    play,
    weapon,
    setRadioTrack(track, onEnded) {
      radioWanted = track ? { track, onEnded } : null;
      if (rig) syncPlayer(rig.player, track, document.hidden || held);
    },
    setVolume(nextVolume, nextMuted) {
      volume = clamp01(nextVolume);
      muted = silent || nextMuted;
      if (rig) rig.master.gain.setTargetAtTime(muted ? 0 : MIX.master * volume, rig.context.currentTime, MIX.smoothing);
    },
    hold(next) {
      if (next === held) return;
      held = next;
      if (rig) settle(rig.context);
    },
  };
}
