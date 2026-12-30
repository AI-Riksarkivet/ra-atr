/** Whoever has asked their computer for less motion gets none. */
export const isLessMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
