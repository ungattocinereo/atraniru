// Ephemeris sun over Atrani for the scene's morning: suncalc position → local axes (+x east, +y up, +z south).
import { getPosition } from 'suncalc';
import { ORIGIN } from './frame.mjs';

// Early October, not the June solstice of the spec: on 21 June the morning sun stays north of east until ~09:30, so the
// sea-facing (south) facades of Atrani get no sun at all during the golden hour. On 10 October at 08:15 the sun is
// low (12°) in the east-south-east and rakes warm light across them. Still CEST and still beach season.
export const SCENE_DATE = '2026-10-10';
/** Hour of the day look, Europe/Rome summer time (UTC+2). */
export const DAY_HOUR = 8.25;

/** The instant `hour` (local, UTC+2) on SCENE_DATE. */
export function dateForHour(hour) {
  const ms = Math.round(hour * 3600_000);
  return new Date(Date.parse(`${SCENE_DATE}T00:00:00+02:00`) + ms);
}

/** Azimuth clockwise from north, elevation, and the unit direction towards the sun in local axes. */
export function sunAt(hour) {
  // suncalc 2.x returns degrees: azimuth clockwise from north, refraction-corrected altitude (1.x used radians from south).
  const p = getPosition(dateForHour(hour), ORIGIN.lat, ORIGIN.lon);
  const az = (p.azimuth * Math.PI) / 180, el = (p.altitude * Math.PI) / 180;
  return {
    azimuthDeg: p.azimuth,
    elevationDeg: p.altitude,
    dir: [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)],
  };
}
