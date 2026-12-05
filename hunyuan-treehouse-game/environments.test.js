import { describe, expect, it } from 'vitest';
import { environmentForLevel } from './environments.js';

const gradeBands = [
  ['TK A', new Set(['TK A', 'TK B'])],
  ['SD 1', new Set(['SD 1', 'SD 2', 'SD 3', 'SD 4', 'SD 5', 'SD 6'])],
  ['SMP 7', new Set(['SMP 7', 'SMP 8', 'SMP 9'])],
  ['SMA 10', new Set(['SMA 10', 'SMA 11', 'SMA 12'])],
];

describe('3D level environments', () => {
  it('uses stable, hand-authored layouts within the learner age band', () => {
    for (const [grade, allowedWorlds] of gradeBands) {
      const level = { id: `${grade}-001`, grade, level: 1, subject: 'Matematika', topic: 'Mengenal pola' };
      const first = environmentForLevel(level);
      expect(environmentForLevel(level)).toEqual(first);
      expect(allowedWorlds.has(first.worldKey)).toBe(true);
    }
  });

  it('changes the scene, palette, and learning station throughout a subject level set', () => {
    for (const [grade] of gradeBands) {
      const signatures = Array.from({ length: 10 }, (_, index) => {
        const scene = environmentForLevel({
          id: `${grade}-${index + 1}`,
          grade,
          level: index + 1,
          subject: 'Matematika',
          topic: `Topik ${index + 1}`,
        });
        return `${scene.worldKey}|${scene.palette.id}|${scene.stationLabels[0]}`;
      });
      expect(new Set(signatures).size).toBe(10);
    }
  });

  it('matches scene stations to the learning domain', () => {
    const scene = environmentForLevel({
      id: 'SD1-011',
      grade: 'SD 1',
      level: 11,
      subject: 'Bahasa Indonesia',
      topic: 'Mengenal kata',
    });
    expect(scene.theme).toBe('bahasa');
    expect(scene.stationLabels).toContain('Perpustakaan Mini');
  });
});
