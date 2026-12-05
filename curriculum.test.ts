import { describe, expect, it } from 'vitest';
import { GRADES, levelsOf } from './src/core/curriculum';
import { CATALOG } from './src/games';

describe('curriculum game variety', () => {
  it('offers varied catalog games for every grade without generic snake naming', () => {
    const catalogIds = new Set(CATALOG.map((game) => game.id));

    for (const grade of GRADES) {
      const gameIds = levelsOf(grade.index).map((level) => level.gameId);
      expect(gameIds.every((id) => catalogIds.has(id))).toBe(true);
      expect(gameIds).not.toContain('snake');
      expect(new Set(gameIds).size).toBeGreaterThanOrEqual(15);
    }
  });
});
