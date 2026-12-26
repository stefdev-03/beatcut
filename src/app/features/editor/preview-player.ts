import { computed, Injectable, OnDestroy, signal } from '@angular/core';
import { PreviewHit } from '../../core/beatmap/preview-hits';
import { PreviewClip } from '../../core/audio/preview-clip';
import { PcmAudio } from '../../core/audio/slice-pcm';
import { Hitsounds, loadHitsounds } from './hitsounds';

/** Half volume for music and hitsounds, so the first play is never a loud surprise. */
export const DEFAULT_VOLUME = 0.5;
/** Short fade when playback starts mid-song, to avoid a click. */
const FADE_IN_S = 0.01;

export type PreviewStatus = 'paused' | 'loading' | 'playing' | 'error';

/**
 * Plays one preview clip with the Web Audio API. Positions are in ms from the start of the
 * lead-in, as heard. Only the clip's own samples are kept, never the whole decoded song.
 */
@Injectable()
export class PreviewPlayer implements OnDestroy {
  readonly status = signal<PreviewStatus>('paused');
  readonly errorMessage = signal('');
  readonly positionMs = signal(0);
  readonly volume = signal(DEFAULT_VOLUME);
  readonly hitsoundVolume = signal(DEFAULT_VOLUME);
  readonly includeLeadIn = signal(true);
  readonly clip = signal<PreviewClip | null>(null);

  /** Where playback begins: the lead-in, or the section itself when the lead-in is left out. */
  readonly startMs = computed(() => (this.includeLeadIn() ? 0 : (this.clip()?.leadInMs ?? 0)));
  readonly inLeadIn = computed(() => this.positionMs() < (this.clip()?.leadInMs ?? 0));

  private context: AudioContext | null = null;
  private volumeNode: GainNode | null = null;
  private hitsoundVolumeNode: GainNode | null = null;
  private hits: readonly PreviewHit[] = [];
  private hitsounds: Hitsounds | null = null;
  /** Hitsounds lined up to play with `source`. */
  private scheduled: AudioBufferSourceNode[] = [];
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  /** Context time (s) and position (ms) at which `source` started. */
  private startedAt = 0;
  private startedFrom = 0;
  private frame = 0;
  /** Changes whenever a load in progress is no longer wanted. */
  private token = 0;

  /** Stops and goes back to the start with another clip (or none). */
  setClip(clip: PreviewClip | null): void {
    this.pause();
    this.buffer = null;
    this.clip.set(clip);
    this.status.set('paused');
    this.positionMs.set(this.startMs());
  }

  /** The hitsounds of the clip, used from the next time playback starts. */
  setHits(hits: readonly PreviewHit[]): void {
    this.hits = hits;
  }

  /** Plays from the current position; `load` gives the clip's audio when it isn't ready yet. */
  async play(load: (clip: PreviewClip) => Promise<PcmAudio>): Promise<void> {
    const clip = this.clip();
    if (!clip || this.status() === 'playing' || this.status() === 'loading') return;
    const token = ++this.token;
    try {
      const context = this.openContext();
      if (!this.buffer) {
        this.status.set('loading');
        const [audio, hitsounds] = await Promise.all([
          load(clip),
          this.hitsounds ?? loadHitsounds(context),
        ]);
        if (token !== this.token) return;
        this.hitsounds = hitsounds;
        this.buffer = toAudioBuffer(context, audio);
      }
      this.status.set('playing');
      this.startSource();
    } catch (error) {
      if (token !== this.token) return;
      this.errorMessage.set(error instanceof Error ? error.message : String(error));
      this.status.set('error');
    }
  }

  /** Pauses playback, or cancels loading. */
  pause(): void {
    this.token++;
    this.stopSource();
    if (this.status() !== 'error') this.status.set('paused');
  }

  /** Moves the position while the slider is dragged; silent until `endScrub`. */
  scrub(positionMs: number): void {
    this.stopSource();
    const end = this.clip()?.durationMs ?? 0;
    this.positionMs.set(Math.max(this.startMs(), Math.min(end, positionMs)));
  }

  /** Continues from the new position if it was playing. Safe to call more than once. */
  endScrub(): void {
    if (this.status() === 'playing' && !this.source) this.startSource();
  }

  setIncludeLeadIn(include: boolean): void {
    const wasAtStart = this.positionMs() <= this.startMs();
    this.includeLeadIn.set(include);
    const start = this.startMs();
    if (this.positionMs() < start || (wasAtStart && this.status() !== 'playing')) {
      this.scrub(start);
      this.endScrub();
    }
  }

  setVolume(volume: number): void {
    this.volume.set(Math.max(0, Math.min(1, volume)));
    this.applyVolume(this.volumeNode, this.volume());
  }

  setHitsoundVolume(volume: number): void {
    this.hitsoundVolume.set(Math.max(0, Math.min(1, volume)));
    this.applyVolume(this.hitsoundVolumeNode, this.hitsoundVolume());
  }

  ngOnDestroy(): void {
    this.pause();
    this.buffer = null;
    void this.context?.close();
    this.context = null;
  }

  private applyVolume(node: GainNode | null, volume: number): void {
    if (this.context) node?.gain.setTargetAtTime(volume, this.context.currentTime, 0.01);
  }

  /** Must first run inside a click, or browsers keep the context silent. */
  private openContext(): AudioContext {
    if (!this.context) {
      if (typeof AudioContext === 'undefined') {
        throw new Error('This browser cannot play audio.');
      }
      this.context = new AudioContext();
      this.volumeNode = this.context.createGain();
      this.volumeNode.gain.value = this.volume();
      this.volumeNode.connect(this.context.destination);
      this.hitsoundVolumeNode = this.context.createGain();
      this.hitsoundVolumeNode.gain.value = this.hitsoundVolume();
      this.hitsoundVolumeNode.connect(this.context.destination);
    }
    if (this.context.state !== 'running') void this.context.resume();
    return this.context;
  }

  private startSource(): void {
    const { context, buffer, volumeNode } = this;
    const clip = this.clip();
    if (!context || !buffer || !volumeNode || !clip) return;
    // Pressing play at the very end starts over.
    if (this.positionMs() >= clip.durationMs) this.positionMs.set(this.startMs());

    const source = context.createBufferSource();
    source.buffer = buffer;
    const fade = context.createGain();
    fade.gain.setValueAtTime(0, context.currentTime);
    fade.gain.linearRampToValueAtTime(1, context.currentTime + FADE_IN_S);
    source.connect(fade).connect(volumeNode);
    source.onended = () => {
      // Let the last note, which is right at the end, ring out.
      this.scheduled = [];
      this.stopSource();
      this.positionMs.set(this.startMs());
      this.status.set('paused');
    };
    this.source = source;
    this.startedAt = context.currentTime;
    this.startedFrom = this.positionMs();
    source.start(0, this.startedFrom / 1000);
    this.scheduleHits(context);
    this.follow();
  }

  /** Lines up every hitsound from here on with the audio clock, so they are exactly on time. */
  private scheduleHits(context: AudioContext): void {
    const { hitsounds, hitsoundVolumeNode } = this;
    if (!hitsounds || !hitsoundVolumeNode) return;
    for (const hit of this.hits) {
      if (hit.timeMs < this.startedFrom) continue;
      const gain = context.createGain();
      gain.gain.value = hit.volume;
      gain.connect(hitsoundVolumeNode);
      for (const name of hit.sounds) {
        const buffer = hitsounds[name];
        if (!buffer) continue;
        const sound = context.createBufferSource();
        sound.buffer = buffer;
        sound.connect(gain);
        sound.start(this.startedAt + (hit.timeMs - this.startedFrom) / 1000);
        this.scheduled.push(sound);
      }
    }
  }

  /** Stops the sound and keeps the position it had reached. */
  private stopSource(): void {
    cancelAnimationFrame(this.frame);
    for (const sound of this.scheduled) {
      sound.stop();
      sound.disconnect();
    }
    this.scheduled = [];
    const source = this.source;
    if (!source) return;
    this.updatePosition();
    this.source = null;
    source.onended = null;
    source.stop();
    source.disconnect();
  }

  private follow(): void {
    this.frame = requestAnimationFrame(() => {
      this.updatePosition();
      this.follow();
    });
  }

  private updatePosition(): void {
    if (!this.context) return;
    // What is heard now left the context a moment ago (much longer ago with wireless headphones),
    // so the objects drawn at this position match the sound.
    const latency = this.context.outputLatency || 0;
    const played = Math.max(0, this.context.currentTime - this.startedAt - latency) * 1000;
    this.positionMs.set(Math.min(this.clip()?.durationMs ?? 0, this.startedFrom + played));
  }
}

function toAudioBuffer(context: AudioContext, audio: PcmAudio): AudioBuffer {
  const length = audio.channels[0]?.length ?? 0;
  const buffer = context.createBuffer(audio.channels.length, length, audio.sampleRate);
  audio.channels.forEach((channel, i) => buffer.copyToChannel(channel as Float32Array<ArrayBuffer>, i));
  return buffer;
}
