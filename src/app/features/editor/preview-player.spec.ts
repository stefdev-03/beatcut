import { PreviewPlayer } from './preview-player';

class FakeNode {
  gain = { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} };
  buffer: unknown = null;
  onended: (() => void) | null = null;
  starts: number[] = [];
  startedAt = 0;
  stopped = false;
  connect(node: unknown) { return node; }
  disconnect() {}
  start(when: number, offset = 0) { this.startedAt = when; this.starts.push(offset); }
  stop() { this.stopped = true; }
}

class FakeContext {
  static last: FakeContext;
  currentTime = 0;
  state = 'running';
  destination = {};
  gains: FakeNode[] = [];
  sources: FakeNode[] = [];
  constructor() { FakeContext.last = this; }
  createGain() { const node = new FakeNode(); this.gains.push(node); return node; }
  createBufferSource() { const node = new FakeNode(); this.sources.push(node); return node; }
  createBuffer() { return { copyToChannel() {} }; }
  decodeAudioData() { return Promise.resolve({ hitsound: true }); }
  close() { return Promise.resolve(); }
}

const CLIP = { startMs: 3000, endMs: 9000, rate: 1, leadInMs: 2000, durationMs: 6000 };
const AUDIO = { sampleRate: 1000, channels: [new Float32Array(6000)] };

describe('PreviewPlayer', () => {
  let player: PreviewPlayer;
  const load = vi.fn(async () => AUDIO);

  beforeEach(() => {
    vi.stubGlobal('AudioContext', FakeContext);
    vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }));
    load.mockClear();
    player = new PreviewPlayer();
    player.setClip(CLIP);
  });
  afterEach(() => {
    player.ngOnDestroy();
    vi.unstubAllGlobals();
  });

  it('plays at 50% volume from the lead-in, and resumes where it was paused', async () => {
    await player.play(load);
    const context = FakeContext.last;
    expect(context.gains[0].gain.value).toBe(0.5);
    expect(context.sources[0].starts).toEqual([0]);
    expect(player.inLeadIn()).toBe(true);

    context.currentTime = 2.5;
    player.pause();
    expect(context.sources[0].stopped).toBe(true);
    expect(player.positionMs()).toBe(2500);
    expect(player.inLeadIn()).toBe(false);

    await player.play(load);
    expect(context.sources[1].starts).toEqual([2.5]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('leaves the lead-in out when asked, also while it is playing', async () => {
    await player.play(load);
    player.setIncludeLeadIn(false);
    expect(FakeContext.last.sources[1].starts).toEqual([2]);
    expect(player.status()).toBe('playing');
    expect(player.inLeadIn()).toBe(false);

    // Back at the start when it ends, ready to play again.
    FakeContext.last.sources[1].onended?.();
    expect(player.status()).toBe('paused');
    expect(player.positionMs()).toBe(2000);
    player.setIncludeLeadIn(true);
    expect(player.positionMs()).toBe(0);
  });

  it('is silent while scrubbing, then continues once', async () => {
    await player.play(load);
    player.scrub(4000);
    expect(FakeContext.last.sources[0].stopped).toBe(true);
    player.scrub(99_000);
    expect(player.positionMs()).toBe(6000);
    player.scrub(3000);
    player.endScrub();
    player.endScrub();
    expect(FakeContext.last.sources).toHaveLength(2);
    expect(FakeContext.last.sources[1].starts).toEqual([3]);
  });

  it('plays the hitsounds still to come in time with the music, and stops them on pause', async () => {
    player.setHits([
      { timeMs: 2000, sounds: ['normal'], volume: 1 },
      { timeMs: 3500, sounds: ['normal', 'clap'], volume: 0.6 },
    ]);
    player.scrub(3000);
    await player.play(load);
    const context = FakeContext.last;
    expect(player.hitsoundVolume()).toBe(0.5);
    expect(context.gains[1].gain.value).toBe(0.5);
    const [music, ...hits] = context.sources;
    expect(music.starts).toEqual([3]);
    expect(hits.map((hit) => hit.startedAt)).toEqual([0.5, 0.5]);

    player.pause();
    expect(hits.every((hit) => hit.stopped)).toBe(true);
  });

  it('still plays the music when the hitsounds cannot be loaded', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    player.setHits([{ timeMs: 2000, sounds: ['normal'], volume: 1 }]);
    await player.play(load);
    expect(player.status()).toBe('playing');
    expect(FakeContext.last.sources).toHaveLength(1);
  });

  it('ignores a load that was cancelled or belongs to another clip', async () => {
    const playing = player.play(load);
    expect(player.status()).toBe('loading');
    player.setClip({ ...CLIP, startMs: 4000 });
    await playing;
    expect(player.status()).toBe('paused');
    expect(FakeContext.last.sources).toHaveLength(0);
  });

  it('shows why a load failed, and can be tried again', async () => {
    await player.play(() => Promise.reject(new Error('No song')));
    expect(player.status()).toBe('error');
    expect(player.errorMessage()).toBe('No song');
    await player.play(load);
    expect(player.status()).toBe('playing');
  });
});
