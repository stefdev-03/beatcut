import { PcmAudio } from '../core/audio/slice-pcm';
import { timeStretch } from '../core/audio/time-stretch';
import type { StretchRequest, StretchResponse } from './stretch.client';

/* Changes the speed of a preview clip off the main thread. */

addEventListener('message', (event: MessageEvent<StretchRequest>) => {
  let response: StretchResponse;
  let transfer: Transferable[] = [];
  try {
    const audio: PcmAudio = timeStretch(event.data.audio, event.data.rate);
    response = { type: 'done', audio };
    transfer = audio.channels.map((channel) => channel.buffer);
  } catch (error) {
    response = { type: 'error', message: error instanceof Error ? error.message : String(error) };
  }
  postMessage(response, { transfer });
});
