import { PcmAudio } from '../core/audio/slice-pcm';
import { timeStretch } from '../core/audio/time-stretch';

export interface StretchRequest {
  audio: PcmAudio;
  rate: number;
}

export type StretchResponse = { type: 'done'; audio: PcmAudio } | { type: 'error'; message: string };

/**
 * Time-stretches audio in a Web Worker. The audio's buffers are transferred (they are unusable
 * here afterwards). Rate 1 returns the audio as it is; without Web Workers it runs here.
 */
export async function stretchAudio(audio: PcmAudio, rate: number): Promise<PcmAudio> {
  if (rate === 1) return audio;
  if (typeof Worker === 'undefined') return timeStretch(audio, rate);

  const worker = new Worker(new URL('./stretch.worker', import.meta.url), { type: 'module' });
  try {
    return await new Promise<PcmAudio>((resolve, reject) => {
      worker.addEventListener('message', (event: MessageEvent<StretchResponse>) => {
        const response = event.data;
        if (response.type === 'done') resolve(response.audio);
        else reject(new Error(response.message));
      });
      worker.addEventListener('error', (event) =>
        reject(new Error(event.message || 'The speed change failed.')),
      );
      const request: StretchRequest = { audio, rate };
      worker.postMessage(
        request,
        audio.channels.map((channel) => channel.buffer),
      );
    });
  } finally {
    worker.terminate();
  }
}
