// Ephemeris sun over Atrani for the picture's morning: suncalc position → local axes (+x east, +y up, +z south).
import { getPosition } from 'suncalc';
import { ORIGIN } from './frame.mjs';

// Early October, 08:30. The camera looks in from the south-east (compass 140°), so the sun has to stand well to one
// side of it for the houses to model: on 10 October at 08:30 it is at azimuth 112°, 14° high — about 28° to the right
// of the camera. East-facing walls take the full warm light, the sea fronts (163–193°) about half of it, west walls are
// in shadow, and the shadows are long. (21 June: the sun stays north of east all morning and the sea fronts are dark.
// Mid-November 08:20, azimuth 130°: almost behind this camera, the light goes flat.)
export const SCENE_DATE = '2026-10-10';
/** Rome summer time (UTC+2) on that date. */
export const UTC_OFFSET = '+02:00';
/** Hour of the day picture, local time. */
export const DAY_HOUR = 8.5;

/** The instant `hour` (local) on SCENE_DATE. */
export function dateForHour(hour) {
  const ms = Math.round(hour * 3600_000);
  return new Date(Date.parse(`${SCENE_DATE}T00:00:00${UTC_OFFSET}`) + ms);
}

/** Azimuth clockwise from north, elevation, and the unit direction towards the sun in local axes. */
export function sunAt(hour = DAY_HOUR) {
  // suncalc 2.x returns degrees: azimuth clockwise from north, refraction-corrected altitude (1.x used radians from south).
  const p = getPosition(dateForHour(hour), ORIGIN.lat, ORIGIN.lon);
  const az = (p.azimuth * Math.PI) / 180, el = (p.altitude * Math.PI) / 180;
  return {
    azimuthDeg: p.azimuth,
    elevationDeg: p.altitude,
    dir: [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)],
  };
}
