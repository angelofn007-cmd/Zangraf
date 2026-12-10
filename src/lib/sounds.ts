/**
 * Efeitos sonoros do estúdio com gravações reais (CC0, do Freesound; créditos em public/sounds/CREDITOS.txt).
 * - `playDoneSound`: tela "PRONTO!" da montagem automática.
 * - `playIntroSounds`: abertura da prévia (impressora, caixa, fita, caminhão, buzina, freio, campainha e surpresa),
 *   sincronizada com a animação de 8 s de `diagrammer-intro`.
 */
const SOUND_NAMES = ['impressora', 'whoosh', 'aba', 'caixa', 'fita', 'caminhao', 'freio', 'buzina', 'campainha', 'confete', 'tcharam', 'oba', 'pronto', 'tesoura'] as const;
type SoundName = typeof SOUND_NAMES[number];

let context: AudioContext | undefined;
const buffers = new Map<SoundName, Promise<AudioBuffer | null>>();

function createContext(): AudioContext | undefined {
 if (typeof window === 'undefined') return undefined;
 const Ctor = window.AudioContext || (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
 if (!Ctor) return undefined;
 try {
  // No iPhone/iPad, "playback" faz o som tocar mesmo com a chave de silencioso (Safari 17+).
  const session = (navigator as unknown as {audioSession?: {type: string}}).audioSession;
  if (session) session.type = 'playback';
  context ||= new Ctor();
  return context;
 } catch {
  return undefined;
 }
}

function audio(): AudioContext | undefined {
 const ctx = createContext();
 if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => undefined);
 return ctx;
}

/** Baixa e decodifica um arquivo; `null` se não existir ou se o navegador não souber decodificar. */
function decode(ctx: AudioContext, url: string) {
 return fetch(url)
  .then(r => r.ok ? r.arrayBuffer() : null)
  .then(data => data ? new Promise<AudioBuffer | null>(resolve => ctx.decodeAudioData(data, resolve, () => resolve(null))) : null)
  .catch(() => null);
}

/** Baixa e decodifica um som (uma vez só), em AAC (.m4a). */
function load(ctx: AudioContext, name: SoundName) {
 let buffer = buffers.get(name);
 if (!buffer) {
  buffer = decode(ctx, `/sounds/${name}.m4a`);
  buffers.set(name, buffer);
 }
 return buffer;
}

/**
 * Deixa os sons prontos antes de precisar deles. Chamado quando a prévia (abertura) ou a montagem
 * automática começa — não em todo primeiro clique do site.
 */
export function preloadSounds(names: readonly SoundName[] = SOUND_NAMES) {
 const ctx = createContext();
 if (ctx) for (const name of names) void load(ctx, name);
}

const UNLOCK_EVENTS = ['pointerdown', 'touchend', 'keydown', 'click'] as const;
function stopUnlocking() {
 for (const type of UNLOCK_EVENTS) window.removeEventListener(type, unlockAudio, {capture: true});
}

/**
 * Destrava o áudio no primeiro toque, clique ou tecla da pessoa.
 * Os navegadores (o Safari principalmente) só deixam o som sair se o áudio for ligado dentro de uma
 * interação; a abertura e o "PRONTO!" começam depois, fora do clique, e sem isso ficariam mudos.
 * Quando o áudio já está liberado, os ouvintes saem.
 */
function unlockAudio() {
 const ctx = createContext();
 if (!ctx) { stopUnlocking(); return; }
 if (ctx.state === 'running') { stopUnlocking(); return; }
 void ctx.resume().then(() => { if (ctx.state === 'running') stopUnlocking(); }).catch(() => undefined);
 // Um instante de silêncio tocado dentro do gesto termina de liberar o áudio no Safari.
 try {
  const source = ctx.createBufferSource();
  source.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
  source.connect(ctx.destination);
  source.start(0);
 } catch {}
}
if (typeof window !== 'undefined') {
 for (const type of UNLOCK_EVENTS)
  window.addEventListener(type, unlockAudio, {capture: true, passive: true});
}

type ClipOptions = {
 /** Volume (1 = como está no arquivo, já normalizado). */
 volume?: number;
 /** Quanto tempo tocar (s); sem isso, até o fim do arquivo. */
 duration?: number;
 /** Fade no fim (s). */
 fadeOut?: number;
 /** Velocidade/altura (1 = normal). */
 rate?: number;
 /** Curva de velocidade [segundos depois do início, velocidade], para acelerar ou frear (motor). */
 rateCurve?: [number, number][];
 /** De onde começar no arquivo (s), para tocar só um trecho. */
 offset?: number;
};

/** Toca um som no instante `at` (tempo do áudio). Se esse instante já passou, começa do ponto certo; se já acabou, não toca. */
function playClip(ctx: AudioContext, out: AudioNode, buffer: AudioBuffer | null, at: number, opts: ClipOptions = {}) {
 if (!buffer) return;
 const rate = opts.rate ?? 1;
 const offset = Math.min(Math.max(0, opts.offset ?? 0), buffer.duration);
 const length = Math.min(opts.duration ?? (buffer.duration - offset) / rate, (buffer.duration - offset) / rate);
 const now = ctx.currentTime, late = Math.max(0, now - at);
 if (late >= length - .02) return;
 const start = at + late;
 const src = ctx.createBufferSource(), gain = ctx.createGain();
 src.buffer = buffer;
 src.playbackRate.setValueAtTime(rate, start);
 for (const [t, value] of opts.rateCurve || []) if (at + t > start) src.playbackRate.linearRampToValueAtTime(value, at + t);
 const volume = opts.volume ?? 1, fade = Math.min(opts.fadeOut ?? .04, length / 2), end = at + length;
 gain.gain.setValueAtTime(late > 0 ? 0 : volume, start);
 if (late > 0) gain.gain.linearRampToValueAtTime(volume, start + .03);
 gain.gain.setValueAtTime(volume, Math.max(start + .03, end - fade));
 gain.gain.linearRampToValueAtTime(0, end);
 src.connect(gain).connect(out);
 src.start(start, offset + late * rate);
 src.stop(end + .02);
}

/** Som da tela "PRONTO!" da montagem automática. */
export function playDoneSound() {
 const ctx = audio();
 if (!ctx) return;
 void load(ctx, 'pronto').then(buffer => playClip(ctx, ctx.destination, buffer, ctx.currentTime + .02, {volume: .7}));
}

/** Controle dos sons da abertura. */
export type IntroSounds = {
 /** Silencia tudo e libera (botão "Pular" ou abertura sumindo). */
 stop: () => void;
 /** Liga/desliga o som sem parar a trilha. */
 setMuted: (muted: boolean) => void;
 /** O navegador está deixando o som sair? (false = bloqueado até a pessoa tocar na tela) */
 playing: () => boolean;
 /** Volume da abertura, de 0 a 1 (o controle deslizante). */
 setVolume: (volume: number) => void;
};

const VOLUME_KEY = 'zangraf-intro-volume-v2';
/** Volume máximo da trilha; o controle vai de 0 até aqui. */
const MAX_LEVEL = .3;
/** Volume escolhido pela pessoa (fica salvo neste navegador). Começa no máximo, que já é um volume baixo e agradável. */
export function introVolume() {
 try {
  const saved = Number.parseFloat(localStorage.getItem(VOLUME_KEY) || '');
  if (Number.isFinite(saved)) return Math.min(1, Math.max(0, saved));
 } catch {}
 return 1;
}
function saveIntroVolume(volume: number) {
 try { localStorage.setItem(VOLUME_KEY, String(volume)); } catch {}
}

/** Religa o áudio dentro de um clique (para o botão "Ativar som"). */
export function resumeAudio() {
 unlockAudio();
 preloadSounds();
 return context ? context.resume().then(() => context!.state === 'running').catch(() => false) : Promise.resolve(false);
}

/** A trilha da abertura: [segundo da animação, som, opções]. Os tempos seguem as keyframes de 8 s. */
const INTRO_TRACK: [number, SoundName, ClipOptions][] = [
 // Indigo imprimindo (0–1,4 s): "Impressora HP.wav", com duas batidas de folha.
 [0, 'impressora', {volume: 1, duration: 1.4, fadeOut: .2}],
 // O álbum sai voando e cai na caixa; as abas fecham e a fita passa.
 [1.1, 'whoosh', {volume: .9}],
 [1.98, 'aba', {volume: .45, rate: 1.3}],
 [2.1, 'aba', {volume: .55}],
 [2.22, 'aba', {volume: .55, rate: 1.12}],
 [2.28, 'fita', {volume: .5, duration: .5, fadeOut: .08}],
 // A caixa é jogada no baú do caminhão.
 [2.62, 'whoosh', {volume: .9, rate: .8}],
 [3.36, 'caixa', {volume: .6}],
 // Caminhão: dá a partida, o diesel pega (~3,75 s), acelera na estrada, freia na casa e acelera para ir embora.
 [3.3, 'caminhao', {volume: .75, duration: 3.5, fadeOut: .4, rateCurve: [[.9, 1], [1.6, 1.25], [2.2, 1.2], [2.5, .85], [2.75, .85], [3.4, 1.35]]}],
 // Na frente da casa: buzina "bi-bi" e o freio a ar.
 [5.25, 'buzina', {volume: .75}],
 [5.72, 'freio', {volume: .45, duration: 1, fadeOut: .3}],
 // A caixa fica na porta e a campainha toca.
 [6.04, 'aba', {volume: .45, rate: .85}],
 [6.1, 'campainha', {volume: .8, duration: 1, fadeOut: .25}],
 // A caixa grande cai, abre com estouro de confete, "tcharam!" e a criançada comemorando.
 [6.47, 'caixa', {volume: .7}],
 [6.86, 'aba', {volume: .65, rate: .9}],
 [6.9, 'confete', {volume: .75}],
 [7.0, 'tcharam', {volume: .75}],
 [7.2, 'oba', {volume: .5, duration: .95, fadeOut: .35}],
];

/**
 * Sons da abertura da prévia, nos mesmos tempos da animação (8 s).
 * `elapsed` (segundos) começa a trilha do meio, para religar o som em sincronia com a animação.
 */
export function playIntroSounds(elapsed = 0): IntroSounds {
 const ctx = audio();
 if (!ctx) return {stop: () => undefined, setMuted: () => undefined, playing: () => false, setVolume: saveIntroVolume};
 const t0 = ctx.currentTime + .03 - elapsed;
 // Compressor na saída: quando vários sons coincidem (caixa + campainha + confete), nada estoura.
 const out = ctx.createGain(), compressor = ctx.createDynamicsCompressor(), level = ctx.createGain();
 compressor.threshold.value = -14; compressor.knee.value = 8; compressor.ratio.value = 6;
 compressor.attack.value = .004; compressor.release.value = .2;
 level.gain.value = MAX_LEVEL * introVolume();
 out.connect(compressor).connect(level).connect(ctx.destination);
 let stopped = false;
 // Cada som entra assim que o arquivo estiver pronto (normalmente já foi baixado ao abrir a prévia).
 for (const [time, name, opts] of INTRO_TRACK)
  void load(ctx, name).then(buffer => {if (!stopped) playClip(ctx, out, buffer, t0 + time, opts);});
 return {
  stop: () => {
   stopped = true;
   const now = ctx.currentTime;
   out.gain.cancelScheduledValues(now);
   out.gain.setValueAtTime(out.gain.value, now);
   out.gain.linearRampToValueAtTime(0, now + .15);
   window.setTimeout(() => level.disconnect(), 300);
  },
  setMuted: muted => {
   const now = ctx.currentTime;
   out.gain.cancelScheduledValues(now);
   out.gain.setValueAtTime(out.gain.value, now);
   out.gain.linearRampToValueAtTime(muted ? 0 : 1, now + .08);
  },
  playing: () => ctx.state === 'running',
  setVolume: volume => {
   const value = Math.min(1, Math.max(0, volume));
   saveIntroVolume(value);
   const now = ctx.currentTime;
   level.gain.cancelScheduledValues(now);
   level.gain.setValueAtTime(level.gain.value, now);
   level.gain.linearRampToValueAtTime(MAX_LEVEL * value, now + .05);
  },
 };
}

/* ===== Sons da montagem automática =====
 * A impressora é a gravação da Zangraf; tesoura, obturador, bip do rosto, papel e as notas dos quadros são
 * sintetizados aqui (Web Audio), sem arquivo. Tudo passa por um compressor e um volume próprios, e pode ser
 * desligado pelo botão de som da montagem (fica salvo neste navegador). */
const BUILD_SOUND_KEY = 'zangraf-montagem-som';
const BUILD_LEVEL = .55;
/** O som da montagem está ligado? (padrão: sim) */
export function buildSoundOn() {
 try { return localStorage.getItem(BUILD_SOUND_KEY) !== 'nao'; } catch { return true; }
}
let buildBus: {ctx: AudioContext; out: GainNode} | undefined;
let noiseBuffer: AudioBuffer | undefined;
export function setBuildSoundOn(on: boolean) {
 try { localStorage.setItem(BUILD_SOUND_KEY, on ? 'sim' : 'nao'); } catch {}
 if (buildBus) {
  const {ctx, out} = buildBus, now = ctx.currentTime;
  out.gain.cancelScheduledValues(now);
  out.gain.setValueAtTime(out.gain.value, now);
  out.gain.linearRampToValueAtTime(on ? BUILD_LEVEL : 0, now + .06);
 }
}
function bus() {
 const ctx = audio();
 if (!ctx) return undefined;
 if (!buildBus || buildBus.ctx !== ctx) {
  const out = ctx.createGain(), compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -16; compressor.knee.value = 8; compressor.ratio.value = 5;
  compressor.attack.value = .003; compressor.release.value = .15;
  out.gain.value = buildSoundOn() ? BUILD_LEVEL : 0;
  out.connect(compressor).connect(ctx.destination);
  buildBus = {ctx, out};
 }
 return buildSoundOn() ? buildBus : undefined;
}
function noise(ctx: AudioContext) {
 if (!noiseBuffer || noiseBuffer.sampleRate !== ctx.sampleRate) {
  noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
 }
 return noiseBuffer;
}
/** Envelope curto: sobe em `attack` e cai até sumir em `decay` (s). */
function envelope(ctx: AudioContext, at: number, peak: number, attack: number, decay: number) {
 const gain = ctx.createGain();
 gain.gain.setValueAtTime(0, at);
 gain.gain.linearRampToValueAtTime(peak, at + attack);
 gain.gain.exponentialRampToValueAtTime(.0001, at + attack + decay);
 return gain;
}
/** Rajada de ruído filtrado (papel, lâmina, clique). `sweep` leva o filtro de uma frequência a outra. */
function burst(ctx: AudioContext, out: AudioNode, at: number, o: {type: BiquadFilterType; freq: number; to?: number; q?: number; peak: number; attack?: number; decay: number}) {
 const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), length = (o.attack ?? .002) + o.decay;
 src.buffer = noise(ctx);
 filter.type = o.type; filter.Q.value = o.q ?? 1;
 filter.frequency.setValueAtTime(o.freq, at);
 if (o.to) filter.frequency.exponentialRampToValueAtTime(o.to, at + length);
 src.connect(filter).connect(envelope(ctx, at, o.peak, o.attack ?? .002, o.decay)).connect(out);
 src.start(at, Math.random() * .5); src.stop(at + length + .02);
}
/** Tom curto (bip, brilho metálico, nota). */
function tone(ctx: AudioContext, out: AudioNode, at: number, o: {freq: number; to?: number; type?: OscillatorType; peak: number; attack?: number; decay: number}) {
 const osc = ctx.createOscillator(), length = (o.attack ?? .004) + o.decay;
 osc.type = o.type ?? 'sine';
 osc.frequency.setValueAtTime(o.freq, at);
 if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, at + length);
 osc.connect(envelope(ctx, at, o.peak, o.attack ?? .004, o.decay)).connect(out);
 osc.start(at); osc.stop(at + length + .02);
}
const lastPlayed = new Map<string, number>();
/** Evita amontoar o mesmo som: ignora se tocou há menos de `gap` segundos. */
function throttle(name: string, ctx: AudioContext, gap: number) {
 const now = ctx.currentTime, last = lastPlayed.get(name) ?? -1;
 if (now - last < gap) return false;
 lastPlayed.set(name, now);
 return true;
}
/** Início de cada um dos 6 cortes (abre e fecha) da gravação tesoura.m4a, em segundos; cada corte dura ~0,33 s. */
const SCISSOR_CUTS = [.057, .567, 1.237, 2.042, 2.852, 3.412];
let scissorTurn = 0;
/** Notas dos quadros encaixando (pentatônica de dó, sobe a cada quadro). */
const PLINK = [1046.5, 1174.7, 1318.5, 1568, 1760, 2093, 2349.3, 2637];

export const buildSounds = {
 /** Deixa a impressora e o "pronto" baixados antes de precisar. */
 preload() { preloadSounds(['impressora', 'pronto', 'tesoura']); },
 /** Foto caindo na mesa: papel batendo. */
 toss() {
  const b = bus(); if (!b || !throttle('toss', b.ctx, .06)) return;
  const at = b.ctx.currentTime + .01;
  burst(b.ctx, b.out, at, {type: 'bandpass', freq: 1400, to: 500, q: .8, peak: .35, attack: .006, decay: .09});
  tone(b.ctx, b.out, at + .004, {freq: 160, to: 90, peak: .12, decay: .05});
 },
 /** Obturador de câmera (a foto entra no scanner de rostos): dois cliques, cortina abrindo e fechando. */
 shutter() {
  const b = bus(); if (!b || !throttle('shutter', b.ctx, .12)) return;
  const at = b.ctx.currentTime + .01;
  burst(b.ctx, b.out, at, {type: 'highpass', freq: 2200, peak: .5, decay: .018});
  tone(b.ctx, b.out, at, {freq: 220, to: 110, type: 'triangle', peak: .18, decay: .03});
  burst(b.ctx, b.out, at + .06, {type: 'bandpass', freq: 3000, q: 1.4, peak: .4, decay: .025});
  tone(b.ctx, b.out, at + .06, {freq: 180, to: 90, type: 'triangle', peak: .14, decay: .03});
 },
 /** Rosto reconhecido: bip-bip de foco travando. */
 lock(delay = 0) {
  const b = bus(); if (!b) return;
  const at = b.ctx.currentTime + .01 + delay;
  tone(b.ctx, b.out, at, {freq: 1568, type: 'triangle', peak: .16, decay: .06});
  tone(b.ctx, b.out, at + .085, {freq: 2093, type: 'triangle', peak: .18, decay: .1});
 },
 /** Tesoura: um dos 6 cortes da gravação da Zangraf (tesoura.m4a), um diferente a cada vez. */
 snip() {
  const b = bus(); if (!b || !throttle('snip', b.ctx, .2)) return;
  const {ctx, out} = b, at = ctx.currentTime + .01, cut = SCISSOR_CUTS[scissorTurn++ % SCISSOR_CUTS.length];
  // A gravação chega a 0 dBFS: volume menor para ficar no nível dos outros sons. Sem o arquivo, a tesoura sintetizada.
  void load(ctx, 'tesoura').then(buffer => buffer
   ? playClip(ctx, out, buffer, at, {offset: cut, duration: .36, volume: .7, fadeOut: .05})
   : buildSounds.snipSynth());
 },
 /** Tesoura sintetizada (reserva, se a gravação não carregar): lâminas abrindo e fechando duas vezes. */
 snipSynth() {
  const b = bus(); if (!b) return;
  const at = b.ctx.currentTime + .01;
  for (const [t, f] of [[0, 3200], [.11, 4200], [.26, 3000], [.37, 4000]] as const) {
   const closing = f > 3500;
   burst(b.ctx, b.out, at + t, {type: 'bandpass', freq: f * .7, to: f * 1.5, q: 2.2, peak: closing ? .5 : .25, attack: .004, decay: closing ? .055 : .07});
   if (closing) {
    // O metal das lâminas se encontrando: um brilho agudo e um "tec" grave.
    tone(b.ctx, b.out, at + t + .045, {freq: 6200, type: 'sine', peak: .05, decay: .09});
    tone(b.ctx, b.out, at + t + .045, {freq: 8300, type: 'sine', peak: .03, decay: .06});
    burst(b.ctx, b.out, at + t + .045, {type: 'highpass', freq: 3500, peak: .35, decay: .012});
   }
  }
 },
 /** Fotos encaixando nos quadros da lâmina: uma nota por quadro, no mesmo ritmo da animação (90 ms). */
 frames(count: number) {
  const b = bus(); if (!b) return;
  const at = b.ctx.currentTime + .32;
  for (let i = 0; i < Math.min(count, PLINK.length); i++) {
   tone(b.ctx, b.out, at + i * .09, {freq: PLINK[i], type: 'sine', peak: .09, attack: .003, decay: .18});
   tone(b.ctx, b.out, at + i * .09, {freq: PLINK[i] * 2, type: 'sine', peak: .02, attack: .003, decay: .08});
  }
 },
 /** Impressora: um trecho da gravação a cada folha e o papel deslizando para fora. */
 print() {
  const b = bus(); if (!b) return;
  const {ctx, out} = b, at = ctx.currentTime + .01;
  void load(ctx, 'impressora').then(buffer => playClip(ctx, out, buffer, at, {volume: .8, duration: .62, fadeOut: .12}));
  burst(ctx, out, at + .34, {type: 'bandpass', freq: 2400, to: 700, q: .7, peak: .16, attack: .03, decay: .22});
 },
 /** Fim: o mesmo "pronto" da tela final, pelo volume da montagem. */
 done() {
  const b = bus(); if (!b) return;
  const {ctx, out} = b;
  void load(ctx, 'pronto').then(buffer => playClip(ctx, out, buffer, ctx.currentTime + .02, {volume: 1.2}));
 },
 /** Para o que estiver tocando (cancelar). */
 stop() {
  if (!buildBus) return;
  const {ctx, out} = buildBus, now = ctx.currentTime;
  out.gain.cancelScheduledValues(now);
  out.gain.setValueAtTime(out.gain.value, now);
  out.gain.linearRampToValueAtTime(0, now + .08);
  // Um bus novo na próxima montagem (o antigo some com o que estava agendado).
  const old = out; buildBus = undefined; window.setTimeout(() => old.disconnect(), 200);
 },
};
