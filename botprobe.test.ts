import { beforeAll, describe, it } from 'vitest';
import type { Assets } from './src/core/assets';
import type { Sfx } from './src/core/audio';
import { Fx } from './src/core/fx';
import { Input } from './src/core/input';
import { MatchScene } from './src/core/match';
import { setView } from './src/core/viewport';
import { BOT_GAMES, findGame } from './src/games';
import type { PlayerSlot, RoundOutcome } from './src/core/types';

beforeAll(() => {
  setView(1280, 720);
});

const COLORS = ['#e84c4c', '#3d7dff', '#36c46a', '#ffc02e'];

function makeCtx(): CanvasRenderingContext2D {
  return new Proxy({} as CanvasRenderingContext2D, {
    get(_t, prop) {
      if (prop === 'canvas') return { width: 1280, height: 720 };
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
        return () => ({ addColorStop() {} });
      }
      if (prop === 'measureText') return () => ({ width: 42 });
      if (prop === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
      if (prop === 'globalAlpha' || prop === 'lineWidth') return 1;
      if (prop === 'textAlign' || prop === 'textBaseline') return 'center';
      return () => {};
    },
    set() {
      return true;
    },
  });
}

function stubAssets(): Assets {
  return {
    draw: () => true,
    get: () => undefined,
    has: () => false,
    frame: () => null,
    drawSprite: () => true,
    drawNine: () => false,
    failures: [],
  } as unknown as Assets;
}

function seats(n: number): PlayerSlot[] {
  return Array.from({ length: n }, (_, i) => ({
    index: i,
    name: i === 0 ? 'You' : `CPU ${i + 1}`,
    label: i === 0 ? 'YOU' : 'CPU',
    color: COLORS[i] ?? '#fff',
    deep: '#000',
    team: i,
  }));
}

describe('bot probe', () => {
  it('reports what each CPU managed', () => {
    const rows: string[] = [];
    for (const id of BOT_GAMES) {
      const def = findGame(id);
      if (!def) continue;
      const input = new Input();
      const done: RoundOutcome[] = [];
      const scene = new MatchScene(
        {
          def: { ...def, duration: 20 },
          players: seats(3),
          seed: 21,
          mode: 'bot',
          onDone: (o) => done.push(o),
          onQuit: () => {},
        },
        input,
        new Proxy({}, { get: () => () => {} }) as unknown as Sfx,
        stubAssets(),
        new Fx(),
      );
      scene.enter();
      const g = makeCtx();
      let cpuSteer = 0;
      for (let f = 0; f < 2400; f++) {
        scene.update(1 / 60);
        scene.draw(g);
        if (Math.abs(input.stick(1).x) + Math.abs(input.stick(1).y) > 0.05) cpuSteer++;
      }
      const inner = scene as unknown as {
        game: { scores: number[] };
        phase: string;
        outcome: RoundOutcome | null;
      };
      const live = inner.game.scores.map((s) => Math.round(s)).join('/');
      const o = done[0] ?? inner.outcome ?? undefined;
      const extra = id.startsWith('tank')
        ? (() => {
            const t = inner.game as unknown as {
              tanks: { x: number; y: number; angle: number; hp: number; alive: boolean; kills: number }[];
              shells: unknown[];
            };
            return (
              ' tanks=' +
              t.tanks
                .map(
                  (k, i) =>
                    `${i}:${k.alive ? 'alive' : 'dead'}hp${k.hp}k${k.kills}@${Math.round(Math.hypot(k.x - t.tanks[0]!.x, k.y - t.tanks[0]!.y))}px`,
                )
                .join(' ') +
              ` shells=${t.shells.length}`
            );
          })()
        : '';
      rows.push(
        `${id.padEnd(12)} live=${live.padEnd(14)} phase=${inner.phase.padEnd(7)} ` +
          `winner=${o?.ranking[0] ?? '-'} steered=${cpuSteer}/2400${extra}`,
      );
    }
    console.log('\n' + rows.join('\n') + '\n');
  }, 300_000);
});
