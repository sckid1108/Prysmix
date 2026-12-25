import { describe, expect, it, vi } from 'vitest';
import { type JobRequest, WorkerJobs } from '../../src/frontend/worker-jobs';

/** A worker that answers each job with its number of bytes, unless `send` throws. */
class EchoWorker extends EventTarget {
  readonly terminate = vi.fn();
  constructor(private readonly send: () => void = () => undefined) { super(); }
  postMessage(request: JobRequest): void {
    this.send();
    queueMicrotask(() => { this.dispatchEvent(new MessageEvent('message', { data: { id: request.id, size: request.bytes.length } })); });
  }
}

const never = new AbortController().signal;
const boom = (): never => { throw new Error('no worker'); };

/** Jobs whose workers are made by each of `makers` in turn, the last again and again. */
function jobsOf(...makers: (() => EchoWorker)[]) {
  let made = 0;
  const jobs = new WorkerJobs<JobRequest, { id: number; size: number }, number>(
    () => (makers[Math.min(made++, makers.length - 1)] ?? boom)() as unknown as Worker,
    ({ size }) => ({ value: size }),
    () => new Error('crashed'),
  );
  return (size: number): Promise<number> => jobs.run((id) => ({ id, bytes: new Uint8Array(size) }), never);
}
const good = (): EchoWorker => new EchoWorker();

describe('WorkerJobs', () => {
  it.each([
    ["can't be started", boom],
    ["can't be sent the file", () => new EchoWorker(boom)],
  ])('fails the file whose worker %s, and reads the next on a fresh one', async (_what, bad) => {
    const run = jobsOf(bad, good);
    const [first, second] = [run(1), run(2)];
    await expect(first).rejects.toThrow('crashed');
    expect(await second).toBe(2);
  });

  it('does the same for a file that was waiting when the worker before it was let go', async () => {
    let sends = 0;
    // Its second file can't be sent.
    const worker = new EchoWorker(() => { if (++sends === 2) boom(); });
    const run = jobsOf(() => worker, boom, good);
    const results = await Promise.allSettled([run(1), run(2), run(3), run(4)]);
    expect(results.map((result) => (result.status === 'fulfilled' ? result.value : (result.reason as Error).message))).toEqual([1, 'crashed', 'crashed', 4]);
    expect(worker.terminate).toHaveBeenCalled();
  });
});
