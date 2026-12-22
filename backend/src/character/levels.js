// MASTER I 1B.12: how much character he shows. Spicy is the owner's choice for the start.
export const LEVELS = Object.freeze(['serious', 'mild', 'spicy', 'savage']);
export const DEFAULT_LEVEL = 'spicy';
export const isLevel = (level) => LEVELS.includes(level);
