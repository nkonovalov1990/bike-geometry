import { assemble, buffers, type Job } from './assemble';

addEventListener('message', ({ data }: MessageEvent<Job>) => {
  const piece = assemble(data);
  postMessage(piece, { transfer: [...buffers(piece)] });
});
