import { buildPracticeOsz } from '../core/osz/write-osz';
import type { ExportWorkerRequest, ExportWorkerResponse } from './export.client';

/*
 * Export worker: WAV encoding and zipping, off the main thread.
 * Receives one ExportJob (audio channels transferred), answers with progress messages and
 * then the .osz bytes (transferred back) or an error message.
 */

function send(message: ExportWorkerResponse, transfer: Transferable[] = []): void {
  postMessage(message, { transfer });
}

addEventListener('message', (event: MessageEvent<ExportWorkerRequest>) => {
  const { id, job } = event.data;
  try {
    const bytes = buildPracticeOsz(job, (stage) => send({ id, type: 'progress', stage }));
    send({ id, type: 'done', bytes }, [bytes.buffer]);
  } catch (error) {
    send({ id, type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
});
