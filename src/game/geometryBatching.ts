import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const KEEP_ATTRIBUTES = new Set(['position', 'normal', 'uv']);

/**
 * Batches direct static mesh children that share a material. Meshes in
 * `excluded` (and nested groups) stay independent so animated parts keep
 * their existing references. Geometry is transformed into the parent's
 * local space before merging.
 */
export function batchStaticMeshes(
  parent: THREE.Object3D,
  excluded: ReadonlySet<THREE.Object3D> = new Set(),
): void {
  const batches = new Map<THREE.Material, THREE.Mesh[]>();

  for (const child of [...parent.children]) {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || excluded.has(child) || !mesh.visible) continue;
    if (Array.isArray(mesh.material)) continue;
    const material = mesh.material as THREE.Material;
    const list = batches.get(material) ?? [];
    list.push(mesh);
    batches.set(material, list);
  }

  for (const [material, meshes] of batches) {
    if (meshes.length < 2) continue;

    const geometries: THREE.BufferGeometry[] = [];
    for (const mesh of meshes) {
      mesh.updateMatrix();
      let geometry = mesh.geometry.clone();
      geometry.applyMatrix4(mesh.matrix);
      if (geometry.index) {
        const nonIndexed = geometry.toNonIndexed();
        geometry.dispose();
        geometry = nonIndexed;
      }

      // Standard Three geometries can mix indexed/non-indexed and extra
      // attributes. Normalize them so mergeGeometries accepts every part.
      for (const name of Object.keys(geometry.attributes)) {
        if (!KEEP_ATTRIBUTES.has(name)) geometry.deleteAttribute(name);
      }
      geometry.morphAttributes = {};
      geometry.morphTargetsRelative = false;

      const position = geometry.getAttribute('position');
      if (!position) {
        geometry.dispose();
        continue;
      }
      if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
      if (!geometry.getAttribute('uv')) {
        geometry.setAttribute(
          'uv',
          new THREE.BufferAttribute(new Float32Array(position.count * 2), 2),
        );
      }
      geometries.push(geometry);
    }

    if (geometries.length !== meshes.length) {
      for (const geometry of geometries) geometry.dispose();
      continue;
    }

    const merged = mergeGeometries(geometries, false);
    for (const geometry of geometries) geometry.dispose();
    if (!merged) continue;

    const batch = new THREE.Mesh(merged, material);
    batch.castShadow = meshes.some((mesh) => mesh.castShadow);
    batch.receiveShadow = meshes.some((mesh) => mesh.receiveShadow);
    for (const mesh of meshes) parent.remove(mesh);
    parent.add(batch);
  }
}
