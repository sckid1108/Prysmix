import * as THREE from 'three';

/** Frees the geometry, materials and textures of everything under `root`, and any skeleton's bone texture. */
export function disposeObject(root: THREE.Object3D): void {
  root.traverse((node) => {
    if (node instanceof THREE.SkinnedMesh) node.skeleton.dispose();
    if (!(node instanceof THREE.Mesh || node instanceof THREE.Line || node instanceof THREE.Points)) return;
    (node.geometry as THREE.BufferGeometry).dispose();
    const materials = (Array.isArray(node.material) ? node.material : [node.material]) as THREE.Material[];
    for (const material of materials) {
      for (const value of Object.values(material) as unknown[]) {
        if (value instanceof THREE.Texture) value.dispose();
      }
      material.dispose();
    }
  });
}
