export const REST = { pollMs: 4, longestMs: 1000, retryMs: 5000 } as const;

export type Fences = Pick<WebGL2RenderingContext, 'fenceSync' | 'flush' | 'finish' | 'getSyncParameter' | 'deleteSync' | 'isContextLost' | 'SYNC_GPU_COMMANDS_COMPLETE' | 'SYNC_STATUS' | 'SIGNALED'>;
export type Rest = () => Promise<void>;

export interface Tab {
  hidden(): boolean;
  yield(): Promise<void>;
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

const ownTab: Tab = {
  hidden: () => typeof document !== 'undefined' && document.visibilityState === 'hidden',
  yield: () => new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      port2.close();
      resolve();
    };
    port2.postMessage(null);
  }),
};

export function yieldWhileLoading(ms: number, tab: Tab = ownTab, wait: (ms: number) => Promise<void> = pause): Promise<void> {
  return ms === 0 || tab.hidden() ? tab.yield() : wait(ms);
}

export function createRest(gl: Fences, wait: (ms: number) => Promise<void> = pause, now: () => number = () => performance.now(), tab: Tab = ownTab): Rest {
  let retryAt = -Infinity;
  return async () => {
    if (gl.isContextLost()) return;
    if (tab.hidden() || now() < retryAt) {
      gl.finish();
      return tab.yield();
    }
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), from = now();
    if (!fence) return;
    gl.flush();
    try {
      await tab.yield();
      while (!gl.isContextLost() && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) {
        if (tab.hidden() || now() < retryAt || now() - from >= REST.longestMs) {
          if (!tab.hidden() && now() >= retryAt) retryAt = now() + REST.retryMs;
          gl.finish();
          break;
        }
        await wait(REST.pollMs);
      }
    } finally {
      gl.deleteSync(fence);
    }
  };
}
