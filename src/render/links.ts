export const LINKS = { pollMs: 8, longestMs: 3000 } as const;

interface Linked {
  isReady(): boolean;
  getUniforms(): unknown;
}

export interface Links {
  linked(progress?: (share: number) => void): Promise<void>;
  read(): void;
}

const isLinked = (program: object): program is Linked => 'isReady' in program && 'getUniforms' in program;
const pause = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

export function createLinks(programs: () => readonly object[] | null, wait: (ms: number) => Promise<void> = pause, now: () => number = () => performance.now()): Links {
  const known = new WeakSet<object>(), overdue = new WeakSet<Linked>(), made = (): Linked[] => (programs() ?? []).filter(isLinked);
  return {
    async linked(progress) {
      const asked = made().filter((each) => !overdue.has(each)), from = now();
      let linked = 0;
      while (linked < asked.length) {
        const before = linked;
        while (asked[linked]?.isReady()) linked++;
        if (linked > before) progress?.(linked / asked.length);
        if (linked === asked.length) break;
        if (now() - from >= LINKS.longestMs) {
          for (const program of asked.slice(linked)) if (!program.isReady()) overdue.add(program);
          break;
        }
        await wait(LINKS.pollMs);
      }
    },
    read() {
      for (const program of made()) {
        if (known.has(program) || !program.isReady()) continue;
        known.add(program);
        program.getUniforms();
      }
    },
  };
}
