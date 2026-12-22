/**
 * Replaces renderer.compileAsync with a version that survives materials disposed while they compile. Three.js r170
 * reads `currentProgram.isReady()` of every pending material from a timer: a restart, car change or tier switch
 * during the prewarm throws there, and the promise stays open for ever.
 */
export function installSafeCompile(renderer, wait = (callback) => setTimeout(callback, 10)) {
    renderer.compileAsync = (scene, camera, targetScene = null) => new Promise((resolve, reject) => {
        const pending = renderer.compile(scene, camera, targetScene);
        const check = () => {
            try {
                for (const material of pending) {
                    // No program any more: disposed meanwhile, nothing left to wait for.
                    const program = renderer.properties.get(material).currentProgram;
                    if (!program || program.isReady()) pending.delete(material);
                }
            } catch (error) {
                reject(error);
                return;
            }
            if (pending.size === 0) resolve(scene);
            else wait(check);
        };
        wait(check);
    });
    return renderer;
}
