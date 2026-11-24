import * as T from 'three';

/** Only clicks on visible town or beach geometry launch the display. */
export function cityPicker(canvas: HTMLCanvasElement, camera: T.PerspectiveCamera, surfaces: T.Object3D[], sea: T.Mesh) {
  const ray = new T.Raycaster();
  const pointer = new T.Vector2();
  return (clientX: number, clientY: number) => {
    const bounds = canvas.getBoundingClientRect();
    pointer.set((clientX - bounds.left) / bounds.width * 2 - 1, 1 - (clientY - bounds.top) / bounds.height * 2);
    if (Math.abs(pointer.x) > 1 || Math.abs(pointer.y) > 1) return false;
    ray.setFromCamera(pointer, camera);
    const [hit] = ray.intersectObjects(surfaces, false);
    return Boolean(hit && hit.object !== sea);
  };
}
