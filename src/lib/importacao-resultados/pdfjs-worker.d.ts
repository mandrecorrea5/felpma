/**
 * Tipagem do worker do pdf.js.
 *
 * O pacote publica tipos para `pdf.mjs`, mas não para `pdf.worker.mjs`. O que
 * usamos é só o `WorkerMessageHandler`, registrado em `globalThis.pdfjsWorker`
 * para o pdf.js rodar na própria thread do servidor (sem Web Worker).
 */
declare module 'pdfjs-dist/legacy/build/pdf.worker.mjs' {
  export const WorkerMessageHandler: unknown
}
