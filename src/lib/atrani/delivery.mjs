// Delivery table of the Atrani hero picture: where the baked files live and how heavy an AVIF may be.
export const IMAGE_DIR = 'public/images/atrani-real';
export const IMAGE_BASE = '/images/atrani-real/';
/** AVIF size limits in bytes, per layout variant. */
export const LIMITS = Object.freeze({
  wide: Object.freeze({ poster: 250_000, frame: 90_000 }),
  narrow: Object.freeze({ poster: 150_000, frame: 60_000 }),
});
