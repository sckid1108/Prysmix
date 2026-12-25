/** What is sent to a worker for one file: its bytes, whatever says how to read them, and the job's number. */
export interface JobRequest {
  id: number;
  bytes: Uint8Array;
}

/** What a worker's answer means: the result, or why there is none and whether the worker should be replaced. */
export type JobOutcome<T> = { value: T } | { error: Error; restart: boolean };

/** A job waiting for the worker, or on it, and who waits for its result. */
interface Job<Request, T> {
  request: Request;
  resolve(value: T): void;
  reject(err: Error): void;
}

/**
 * Reads files on one background worker, which `makeWorker` starts when the first file is
 * read and which is then kept, with its WASM engine in it, for every file after. The worker reads
 * one file at a time; the others wait here, their bytes still on this side. A file overtaken
 * while the worker reads it stops the worker, so a newer file never waits behind work nobody
 * wants and a late answer for it can't be taken for another file's; the next file starts a
 * fresh worker. A worker that fails is let go the same way.
 */
export class WorkerJobs<Request extends JobRequest, Reply extends { id: number }, T> {
  private worker: Worker | null = null;
  /** The file the worker is reading, if any. */
  private current: Job<Request, T> | null = null;
  /** Files waiting for the worker, oldest first. */
  private queue: Job<Request, T>[] = [];
  private nextId = 1;

  constructor(
    private readonly makeWorker: () => Worker,
    /** What the worker's answer means. */
    private readonly outcomeOf: (reply: Reply) => JobOutcome<T>,
    /** What a file rejects with when the worker itself fails. */
    private readonly crashed: () => Error,
  ) {}

  /** Reads a file. `makeRequest` is given the job's number. Rejects with the outcome's error, or with `signal`'s reason. */
  run(makeRequest: (id: number) => Request, signal: AbortSignal): Promise<T> {
    if (signal.aborted) return Promise.reject(signal.reason as Error);
    const request = makeRequest(this.nextId);
    this.nextId += 1;
    return new Promise<T>((resolve, reject) => {
      const job: Job<Request, T> = {
        request,
        resolve: (value) => { settle(); resolve(value); },
        reject: (err) => { settle(); reject(err); },
      };
      const onAbort = (): void => {
        if (this.current === job) {
          // The worker is busy with a file nobody wants: stop it rather than wait for it.
          this.current = null;
          this.stopWorker();
        } else {
          this.queue = this.queue.filter((queued) => queued !== job);
        }
        reject(signal.reason as Error);
        this.next();
      };
      signal.addEventListener('abort', onAbort, { once: true });
      const settle = (): void => { signal.removeEventListener('abort', onAbort); };
      this.queue.push(job);
      this.next();
    });
  }

  /**
   * Sends the oldest waiting file to the worker, if it's free. A worker that can't be started, or sent the
   * file, fails that file alone: the next gets a fresh worker.
   */
  private next(): void {
    while (!this.current) {
      const job = this.queue.shift();
      if (!job) return;
      const { bytes } = job.request;
      // The file's buffer moves to the worker rather than being copied, if the bytes are all of it.
      const whole = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength;
      try {
        const worker = this.start();
        this.current = job;
        worker.postMessage(job.request, whole ? [bytes.buffer] : []);
      } catch {
        this.current = null;
        this.stopWorker();
        job.reject(this.crashed());
      }
    }
  }

  private start(): Worker {
    if (this.worker) return this.worker;
    const worker = this.makeWorker();
    worker.addEventListener('message', (event: MessageEvent<Reply>) => {
      // An answer from a worker that was let go, or for a file no longer read, is stale.
      const job = this.current;
      if (this.worker !== worker || job?.request.id !== event.data.id) return;
      this.current = null;
      const outcome = this.outcomeOf(event.data);
      if ('value' in outcome) {
        job.resolve(outcome.value);
      } else {
        job.reject(outcome.error);
        if (outcome.restart) this.stopWorker();
      }
      this.next();
    });
    worker.addEventListener('error', () => {
      if (this.worker !== worker) return;
      const job = this.current;
      this.current = null;
      this.stopWorker();
      job?.reject(this.crashed());
      this.next();
    });
    this.worker = worker;
    return worker;
  }

  /** Lets the worker go; the next file starts a fresh one. */
  private stopWorker(): void {
    this.worker?.terminate();
    this.worker = null;
  }
}
