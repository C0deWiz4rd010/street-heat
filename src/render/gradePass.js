/**
 * The output pass of the composer chain: the only pass after RenderPass and bloom.
 */
import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { LENS_DIRT_SIZE, LUT_SIZE, buildLensDirt, buildLookLut } from "./look.js";

function createLutTexture() {
    const texture = new THREE.Data3DTexture(buildLookLut(LUT_SIZE), LUT_SIZE, LUT_SIZE, LUT_SIZE);
    texture.name = "StreetHeat.lut";
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.unpackAlignment = 1;
    texture.needsUpdate = true;
    return texture;
}

function createDirtTexture() {
    const texture = new THREE.DataTexture(buildLensDirt(LENS_DIRT_SIZE), LENS_DIRT_SIZE, LENS_DIRT_SIZE);
    texture.name = "StreetHeat.lensDirt";
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
}

const GRADE_FXAA = /* glsl */ `
    // Compact FXAA (Lottes' console variant), luma taken from a cheap tone curve so it works on HDR input.
    float fxaaLuma(vec3 c) { return dot(c / (1.0 + c), vec3(0.299, 0.587, 0.114)); }
    vec3 fxaaSample(vec2 uv) {
        vec3 rgbNW = texture2D(tDiffuse, uv + vec2(-1.0, -1.0) * uTexel).rgb;
        vec3 rgbNE = texture2D(tDiffuse, uv + vec2(1.0, -1.0) * uTexel).rgb;
        vec3 rgbSW = texture2D(tDiffuse, uv + vec2(-1.0, 1.0) * uTexel).rgb;
        vec3 rgbSE = texture2D(tDiffuse, uv + vec2(1.0, 1.0) * uTexel).rgb;
        vec3 rgbM = texture2D(tDiffuse, uv).rgb;
        float lumaNW = fxaaLuma(rgbNW);
        float lumaNE = fxaaLuma(rgbNE);
        float lumaSW = fxaaLuma(rgbSW);
        float lumaSE = fxaaLuma(rgbSE);
        float lumaM = fxaaLuma(rgbM);
        float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
        float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));
        if (lumaMax - lumaMin < max(0.0312, lumaMax * 0.125)) return rgbM;
        vec2 dir = vec2(-((lumaNW + lumaNE) - (lumaSW + lumaSE)), (lumaNW + lumaSW) - (lumaNE + lumaSE));
        float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * (0.25 / 8.0), 1.0 / 128.0);
        float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
        dir = clamp(dir * rcpDirMin, vec2(-8.0), vec2(8.0)) * uTexel;
        vec3 rgbA = 0.5 * (texture2D(tDiffuse, uv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tDiffuse, uv + dir * (2.0 / 3.0 - 0.5)).rgb);
        vec3 rgbB = rgbA * 0.5 + 0.25 * (texture2D(tDiffuse, uv - dir * 0.5).rgb + texture2D(tDiffuse, uv + dir * 0.5).rgb);
        float lumaB = fxaaLuma(rgbB);
        return (lumaB < lumaMin || lumaB > lumaMax) ? rgbA : rgbB;
    }
`;

const GRADE_OUTPUT_SHADER = {
    vertexShader: /* glsl */ `
        precision highp float;
        uniform mat4 modelViewMatrix;
        uniform mat4 projectionMatrix;
        in vec3 position;
        in vec2 uv;
        out vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `,
    fragmentShader: /* glsl */ `
        precision highp float;
        precision highp sampler3D;
        // GLSL 3 (sampler3D); RawShaderMaterial gets no conversion from three.
        #define texture2D texture
        uniform sampler2D tDiffuse;
        uniform sampler3D tLut;
        uniform float uGrain;
        uniform float uBlur;
        #ifdef LENS_DIRT
        uniform sampler2D tBloom;
        uniform sampler2D tDirt;
        uniform float uDirt;
        #endif
        out vec4 outColor;
        uniform vec2 uTexel;
        uniform float uVignette;
        uniform float uAberration;
        uniform float uSpeed;
        uniform float uTime;
        uniform float uSaturation;
        uniform vec3 uLift;
        uniform vec3 uGain;
        #include <tonemapping_pars_fragment>
        #include <colorspace_pars_fragment>
        in vec2 vUv;
        #ifdef FXAA
        ${GRADE_FXAA}
        #endif
        void main() {
            vec2 fromCenter = vUv - 0.5;
            float dist = length(fromCenter);
            #ifdef FXAA
            vec3 col = fxaaSample(vUv);
            #else
            vec3 col = texture2D(tDiffuse, vUv).rgb;
            #endif
            // The two extra aberration taps only while nitro is on.
            if (uAberration > 0.0001) {
                vec2 shift = fromCenter * uAberration * dist;
                col.r = texture2D(tDiffuse, vUv + shift).r;
                col.b = texture2D(tDiffuse, vUv - shift).b;
            }
            #ifdef RADIAL_BLUR_TAPS
            // Nitro on high: towards the centre, the player's car stays sharp.
            if (uBlur > 0.0001) {
                vec3 sum = vec3(0.0);
                for (int i = 1; i <= RADIAL_BLUR_TAPS; i++) {
                    sum += texture2D(tDiffuse, vUv - fromCenter * uBlur * float(i) / float(RADIAL_BLUR_TAPS)).rgb;
                }
                col = mix(col, sum / float(RADIAL_BLUR_TAPS), smoothstep(0.12, 0.5, dist));
            }
            #endif
            #ifdef LENS_DIRT
            // Only adds light, more towards the edges.
            col += texture2D(tBloom, vUv).rgb * texture2D(tDirt, vUv).r * uDirt * (0.4 + dist);
            #endif
            col = col * uGain + uLift;
            float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
            col = mix(vec3(luma), col, uSaturation);
            float vig = smoothstep(0.82, 0.18, dist * (1.0 + uVignette));
            col *= mix(1.0 - uVignette, 1.0, vig);
            if (uSpeed > 0.01) {
                float angle = atan(fromCenter.y, fromCenter.x);
                float cell = floor(angle * 70.0);
                float h = fract(sin(cell * 91.7 + floor(uTime * 14.0) * 17.3) * 43758.5453);
                float streak = step(0.86, h) * smoothstep(0.28, 0.62, dist) * uSpeed;
                col += vec3(0.55, 0.7, 1.0) * streak * 0.35;
            }
            outColor = vec4(max(col, 0.0), 1.0);
            #ifdef ACES_FILMIC_TONE_MAPPING
            outColor.rgb = ACESFilmicToneMapping(outColor.rgb);
            #elif defined(AGX_TONE_MAPPING)
            outColor.rgb = AgXToneMapping(outColor.rgb);
            #elif defined(NEUTRAL_TONE_MAPPING)
            outColor.rgb = NeutralToneMapping(outColor.rgb);
            #elif defined(REINHARD_TONE_MAPPING)
            outColor.rgb = ReinhardToneMapping(outColor.rgb);
            #elif defined(LINEAR_TONE_MAPPING)
            outColor.rgb = LinearToneMapping(outColor.rgb);
            #endif
            #ifdef SRGB_TRANSFER
            outColor = sRGBTransferOETF(outColor);
            #endif
            // The look, in display space; texel centres of the 3D LUT.
            vec3 graded = texture(tLut, clamp(outColor.rgb, 0.0, 1.0) * ((LUT_SIZE - 1.0) / LUT_SIZE) + 0.5 / LUT_SIZE).rgb;
            if (uGrain > 0.0) {
                // Zero-mean film grain, changing 24 times a second.
                float frame = mod(floor(uTime * 24.0), 64.0);
                float noise = fract(sin(dot(gl_FragCoord.xy + frame * 7.31, vec2(12.9898, 78.233))) * 43758.5453);
                graded += (noise - 0.5) * uGrain;
            }
            outColor = vec4(clamp(graded, 0.0, 1.0), 1.0);
        }
    `,
};

const TONE_MAPPING_DEFINES = {
    [THREE.ACESFilmicToneMapping]: "ACES_FILMIC_TONE_MAPPING",
    [THREE.AgXToneMapping]: "AGX_TONE_MAPPING",
    [THREE.NeutralToneMapping]: "NEUTRAL_TONE_MAPPING",
    [THREE.ReinhardToneMapping]: "REINHARD_TONE_MAPPING",
    [THREE.LinearToneMapping]: "LINEAR_TONE_MAPPING",
};

/**
 * Grade, vignette, speed streaks, tone mapping, sRGB, the 3D LUT look, film grain and optional FXAA, lens
 * dirt and nitro blur in one full-screen pass (GPU-R6, Phase 8). Defines follow renderer.toneMapping,
 * outputColorSpace and the tier's chain plan.
 */
export class GradeOutputPass extends Pass {
    constructor() {
        super();
        this.uniforms = {
            tDiffuse: { value: null },
            toneMappingExposure: { value: 1 },
            uTexel: { value: new THREE.Vector2(1, 1) },
            uVignette: { value: 0.32 },
            uAberration: { value: 0 },
            uSpeed: { value: 0 },
            uTime: { value: 0 },
            uSaturation: { value: 1.08 },
            uLift: { value: new THREE.Color(0, 0, 0) },
            uGain: { value: new THREE.Color(1, 1, 1) },
            tLut: { value: createLutTexture() },
            uGrain: { value: 0 },
            uBlur: { value: 0 },
            tBloom: { value: null },
            tDirt: { value: createDirtTexture() },
            uDirt: { value: 0 },
        };
        this.material = new THREE.RawShaderMaterial({
            name: "StreetHeatGradeOutput",
            glslVersion: THREE.GLSL3,
            uniforms: this.uniforms,
            vertexShader: GRADE_OUTPUT_SHADER.vertexShader,
            fragmentShader: GRADE_OUTPUT_SHADER.fragmentShader,
        });
        this.fsQuad = new FullScreenQuad(this.material);
        this.fxaa = false;
        this.lensDirt = false;
        this.radialBlurTaps = 0;
        this.bloomTexture = null;
        this._lensDirt = null;
        this._radialBlurTaps = null;
        this._colorSpace = null;
        this._toneMapping = null;
        this._fxaa = null;
    }

    setSize(width, height) {
        this.uniforms.uTexel.value.set(1 / Math.max(1, width), 1 / Math.max(1, height));
    }

    render(renderer, writeBuffer, readBuffer) {
        this.uniforms.tDiffuse.value = readBuffer.texture;
        this.uniforms.tBloom.value = this.bloomTexture;
        this.uniforms.toneMappingExposure.value = renderer.toneMappingExposure;
        if (this._colorSpace !== renderer.outputColorSpace || this._toneMapping !== renderer.toneMapping || this._fxaa !== this.fxaa
            || this._lensDirt !== this.lensDirt || this._radialBlurTaps !== this.radialBlurTaps) {
            this._colorSpace = renderer.outputColorSpace;
            this._toneMapping = renderer.toneMapping;
            this._fxaa = this.fxaa;
            this._lensDirt = this.lensDirt;
            this._radialBlurTaps = this.radialBlurTaps;
            const defines = { LUT_SIZE: `${LUT_SIZE}.0` };
            if (this.lensDirt) defines.LENS_DIRT = "";
            if (this.radialBlurTaps > 0) defines.RADIAL_BLUR_TAPS = this.radialBlurTaps;
            if (THREE.ColorManagement.getTransfer(this._colorSpace) === THREE.SRGBTransfer) defines.SRGB_TRANSFER = "";
            const toneDefine = TONE_MAPPING_DEFINES[this._toneMapping];
            if (toneDefine) defines[toneDefine] = "";
            if (this.fxaa) defines.FXAA = "";
            this.material.defines = defines;
            this.material.needsUpdate = true;
        }
        if (this.renderToScreen) {
            renderer.setRenderTarget(null);
        } else {
            renderer.setRenderTarget(writeBuffer);
            if (this.clear) renderer.clear(renderer.autoClearColor, renderer.autoClearDepth, renderer.autoClearStencil);
        }
        this.fsQuad.render(renderer);
    }

    dispose() {
        this.uniforms.tLut.value.dispose();
        this.uniforms.tDirt.value.dispose();
        this.material.dispose();
        this.fsQuad.dispose();
    }
}
