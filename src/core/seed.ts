/** Non-deterministic seed used for each fresh match. */
export function byte(): number {
  return (Math.random() * 0xffffffff) >>> 0;
}
