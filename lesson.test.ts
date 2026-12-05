import { describe, expect, it } from 'vitest';
import { lessonGameTitle } from './src/core/lesson';

describe('lesson game titles', () => {
  it('uses the curriculum topic instead of the arcade game name', () => {
    expect(lessonGameTitle({ topic: 'Mengenal banyak dan sedikit' }, 'Number Trail')).toBe('Mengenal banyak dan sedikit');
  });

  it('keeps the normal game name outside a lesson', () => {
    expect(lessonGameTitle(null, 'Number Trail')).toBe('Number Trail');
  });
});
