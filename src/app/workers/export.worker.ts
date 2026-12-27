import { buildPracticeOsz, ExportJob } from '../core/osz/write-osz';
import type { ExportWorkerResponse } from './export.client';

/*
 * Export worker: WAV encoding and zipping, off the main thread.
 * Receives one ExportJob (audio channels transferred), answers with progress messages and
 * then the .osz bytes (transferred back) or an error message.
 */

function send(message: ExportWorkerResponse, transfer: Transferable[] = []): void {
  postMessage(message, { transfer });
}

addEventListener('message', (event: MessageEvent<ExportJob>) => {
  try {
    const bytes = buildPracticeOsz(event.data, (progress) =>
      send({ type: 'progress', ...progress }),
    );
    send({ type: 'done', bytes }, [bytes.buffer]);
  } catch (error) {
    send({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
});
