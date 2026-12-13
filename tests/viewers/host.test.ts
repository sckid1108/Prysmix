import { describe, expect, it } from 'vitest';
import { ViewerHost } from '../../src/frontend/viewers/host';
import { type LoadProgress, ViewerError, type Viewer, type ViewerFactory } from '../../src/frontend/viewers/types';

/** Just enough of an element for ViewerHost: children that can be appended and removed. */
class FakeElement {
  children: FakeElement[] = [];
  parent: FakeElement | null = null;
  className = '';
  readonly ownerDocument = { createElement: (): FakeElement => new FakeElement() };
  append(child: FakeElement): void {
    child.parent = this;
    this.children.push(child);
  }
  remove(): void {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
}

/** A viewer whose load waits until `finish` is called, logging what happens to it. */
function slowViewer(name: string, events: string[]) {
  let resolve: () => void = () => undefined;
  let reject: (err: Error) => void = () => undefined;
  const done = new Promise<void>((res, rej) => { resolve = res; reject = rej; });
  let host: FakeElement | null = null;
  let progress: LoadProgress | undefined;
  const factory: ViewerFactory = (element) => {
    host = element as unknown as FakeElement;
    const viewer: Viewer = {
      load: (_file, signal, report) => {
        progress = report;
        events.push(`load ${name}`);
        signal.addEventListener('abort', () => events.push(`abort ${name}`));
        return done;
      },
      dispose: () => events.push(`dispose ${name}`),
      snapshot: () => Promise.resolve(null),
    };
    return viewer;
  };
  return {
    factory,
    finish: (err?: Error) => { if (err) reject(err); else resolve(); },
    /** Reports `percent` through the progress the host gave this viewer's load. */
    report: (percent: number) => { progress?.(percent); },
    /** The container this viewer was given to draw in. */
    host: () => host,
  };
}

function newHost(): { host: ViewerHost; stage: FakeElement } {
  const stage = new FakeElement();
  return { host: new ViewerHost(stage as unknown as HTMLElement), stage };
}

const tick = (): Promise<void> => new Promise((r) => { setTimeout(r); });
const file = (path: string) => ({ path, kind: 'native-image' as const });

describe('ViewerHost', () => {
  it('disposes the old viewer before the new one loads, and never aborts a finished load', async () => {
    const events: string[] = [];
    const { host, stage } = newHost();
    const a = slowViewer('a', events);
    const b = slowViewer('b', events);
    const first = host.load(file('a'), a.factory);
    a.finish();
    expect((await first).status).toBe('shown');
    const second = host.load(file('b'), b.factory);
    b.finish();
    await second;
    expect(events).toEqual(['load a', 'dispose a', 'load b']);
    expect(host.viewer).not.toBeNull();
    // Each load draws in its own container, and only the shown one's is on the stage.
    expect(stage.children).toEqual([b.host()]);
    expect(a.host()).not.toBe(b.host());
    expect(b.host()?.className).toBe('viewer');
  });

  it('aborts an overtaken load, drops its result and frees it', async () => {
    const events: string[] = [];
    const { host, stage } = newHost();
    const a = slowViewer('a', events);
    const b = slowViewer('b', events);
    const first = host.load(file('a'), a.factory);
    await tick();
    const second = host.load(file('b'), b.factory);
    // The overtaken viewer's container left the stage at once, before it finished.
    expect(a.host()?.parent).toBeNull();
    b.finish();
    expect((await second).status).toBe('shown');
    const shown = host.viewer;
    a.finish(); // The slow load finishes last...
    expect((await first).status).toBe('overtaken'); // ...and never replaces the newer file.
    expect(host.viewer).toBe(shown);
    expect(stage.children).toEqual([b.host()]);
    expect(events).toEqual(['load a', 'abort a', 'load b', 'dispose a']);
  });

  it('drops an overtaken failure too', async () => {
    const events: string[] = [];
    const { host } = newHost();
    const a = slowViewer('a', events);
    const b = slowViewer('b', events);
    const first = host.load(file('a'), a.factory);
    await tick();
    void host.load(file('b'), b.factory);
    a.finish(new ViewerError('damaged'));
    expect((await first).status).toBe('overtaken');
  });

  it('takes a failed load\'s container off the stage', async () => {
    const events: string[] = [];
    const { host, stage } = newHost();
    const a = slowViewer('a', events);
    const failed = host.load(file('a'), a.factory);
    a.finish(new ViewerError('damaged'));
    expect(await failed).toMatchObject({ status: 'failed', error: { reason: 'damaged' } });
    expect(stage.children).toEqual([]);
    expect(events).toEqual(['load a', 'dispose a']);
  });

  it('passes on the loading viewer\'s progress, but none from a load overtaken or finished', async () => {
    const events: string[] = [];
    const heard: string[] = [];
    const { host } = newHost();
    const a = slowViewer('a', events);
    const b = slowViewer('b', events);
    void host.load(file('a'), a.factory, undefined, (p) => heard.push(`a ${String(p)}`));
    await tick();
    a.report(10);
    const second = host.load(file('b'), b.factory, undefined, (p) => heard.push(`b ${String(p)}`));
    await tick();
    a.report(20); // Overtaken: dropped.
    b.report(30);
    b.finish();
    await second;
    b.report(40); // Finished: dropped.
    expect(heard).toEqual(['a 10', 'b 30']);
  });

  it('reports a failed prepare step, and an overtaken one never makes a viewer', async () => {
    const events: string[] = [];
    const { host } = newHost();
    const a = slowViewer('a', events);
    const failed = host.load(file('a'), a.factory, () => Promise.reject(new ViewerError('not-found')));
    expect(await failed).toMatchObject({ status: 'failed', error: { reason: 'not-found' } });

    let release: () => void = () => undefined;
    const held = host.load(file('a'), a.factory, () => new Promise<void>((r) => { release = r; }));
    host.clear();
    release();
    expect((await held).status).toBe('overtaken');
    expect(events).toEqual([]);
  });
});
