import * as T from 'three';
import type { Buf } from './build';

/** Sample the solid model once. The sea extends past the town and fades into the page. */
export function townSilhouette(surfaces: Buf[]) {
  const points: T.Vector3[] = [];
  const cells = new Set<number>();
  for (const { p, len } of surfaces) {
    for (let i = 0; i < len; i += 3) {
      const x = p[i], y = p[i + 1], z = p[i + 2];
      const key = Math.round(x / 2) + 256 * Math.round(y / 2) + 65536 * Math.round(z / 2);
      if (cells.has(key)) continue;
      cells.add(key);
      points.push(new T.Vector3(x, y, z));
    }
  }
  return points;
}

/** Fit the coastline with a small margin at every aspect ratio and permitted viewing angle. */
export function fitBay(camera: T.PerspectiveCamera, target: T.Vector3, points: T.Vector3[], yaw: number, elevation: number, fill = 0.91) {
  const across = new T.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const toward = new T.Vector3(Math.sin(yaw) * Math.cos(elevation), Math.sin(elevation), Math.cos(yaw) * Math.cos(elevation));
  const up = new T.Vector3().crossVectors(toward, across);
  const slopeY = Math.tan(T.MathUtils.degToRad(camera.fov * 0.5)) * fill;
  const slopeX = slopeY * camera.aspect;
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
  for (const point of points) {
    const x = point.dot(across), y = point.dot(up), depth = point.dot(toward);
    // A point closer to the lens needs more room inside the perspective frustum.
    left = Math.min(left, x - depth * slopeX);
    right = Math.max(right, x + depth * slopeX);
    bottom = Math.min(bottom, y - depth * slopeY);
    top = Math.max(top, y + depth * slopeY);
  }
  const distance = Math.max((right - left) / (2 * slopeX), (top - bottom) / (2 * slopeY));
  target.copy(across).multiplyScalar((left + right) / 2).addScaledVector(up, (bottom + top) / 2);
  camera.position.copy(target).addScaledVector(toward, distance);
  camera.near = Math.max(1, distance - 90);
  camera.far = distance + 130;
  camera.lookAt(target);
  camera.updateProjectionMatrix();
}
