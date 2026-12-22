/**
 * The light column over the current target (Phase 8): one additive open cylinder, one draw. It ignores the fog so
 * it stays readable far off, but keeps the depth test, so buildings in front of it still hide it. The caller fades
 * it out near the player (game/targetGuide.js).
 */
import * as THREE from "three";

export const TARGET_COLUMN = Object.freeze({ radius: 1.5, height: 22, color: "#ffe14d" });

const VERTEX = /* glsl */ `
    varying vec2 vUv;
    void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
`;

const FRAGMENT = /* glsl */ `
    uniform vec3 uColor;
    uniform float uAlpha;
    uniform float uScroll;
    varying vec2 vUv;
    void main() {
        // Soft foot, fading towards the top, with bands running upwards.
        float shape = smoothstep(0.0, 0.04, vUv.y) * (1.0 - vUv.y) * (1.0 - vUv.y);
        float band = fract(vUv.y * 7.0 - uScroll);
        float bands = 0.65 + 0.35 * smoothstep(0.0, 0.5, band) * (1.0 - smoothstep(0.5, 1.0, band));
        gl_FragColor = vec4(uColor * (shape * bands * uAlpha), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

/** `mesh` is hidden until show(x, z, alpha, scroll); `scroll` is the band phase 0..1 (0 with reduced motion). */
export function createTargetColumn(scene) {
    const { radius, height, color } = TARGET_COLUMN;
    const geometry = new THREE.CylinderGeometry(radius, radius, height, 24, 1, true).translate(0, height / 2, 0);
    const material = new THREE.ShaderMaterial({
        name: "StreetHeatTargetColumn",
        // The fog uniforms carry the shared viewport of the direct-output look (render/mobileLook.js).
        uniforms: {
            ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
            uColor: { value: new THREE.Color(color) },
            uAlpha: { value: 0 },
            uScroll: { value: 0 },
        },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        // One draw for both sides (additive light needs no back-to-front pass).
        forceSinglePass: true,
        blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = "targetColumn";
    mesh.visible = false;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = 5;
    scene.add(mesh);

    function show(x, z, alpha, scroll) {
        mesh.visible = alpha > 0.01;
        material.uniforms.uAlpha.value = alpha;
        material.uniforms.uScroll.value = scroll;
        if (mesh.position.x === x && mesh.position.z === z) return;
        mesh.position.set(x, 0, z);
        mesh.updateMatrix();
    }

    function hide() {
        mesh.visible = false;
    }

    return { mesh, show, hide };
}
