import { disposeObject } from "../effects.js";
import { markSmallCaster } from "../render/quality.js";

/** Scene meshes of the game's entities: removal (roadblocks go back to their pool) and shadow tagging. */
export function createMeshes(ctx) {
    const { scene, post, systems } = ctx;

    function removeMesh(mesh) {
        if (mesh.userData?.roadblock) return systems.roadblocks.releaseRoadblockMesh(mesh);
        scene.remove(mesh);
        disposeObject(mesh);
    }

    function clearEntities(array) {
        for (let index = array.length - 1; index >= 0; index -= 1) {
            removeMesh(array[index].mesh);
        }
        array.length = 0;
    }

    /**
     * Pickups, roadblock parts, event meshes and barrier hazards are small shadow casters: tagged for
     * applyTierToScene (tier changes) and switched for the active tier right away, since they spawn later.
     */
    function tierCaster(mesh) {
        return markSmallCaster(mesh, post.getQualityConfig());
    }

    return { removeMesh, clearEntities, tierCaster };
}
