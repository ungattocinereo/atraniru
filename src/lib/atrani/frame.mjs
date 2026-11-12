// Local metric frame for the Atrani figure: origin 40.636 N, 14.6085 E; +x east, +z south, 1 unit = 1 m.
export const ORIGIN = Object.freeze({ lat: 40.636, lon: 14.6085 });

const M_PER_DEG_LON = Math.cos(ORIGIN.lat * Math.PI / 180) * 111320;
const M_PER_DEG_LAT = 110574;

/** @returns {[number, number]} [x, z] in metres */
export function toLocal(lat, lon) {
  return [(lon - ORIGIN.lon) * M_PER_DEG_LON + 0, -(lat - ORIGIN.lat) * M_PER_DEG_LAT + 0];
}

/** @returns {[number, number]} [lat, lon] */
export function toGeo(x, z) {
  return [ORIGIN.lat - z / M_PER_DEG_LAT, ORIGIN.lon + x / M_PER_DEG_LON];
}
