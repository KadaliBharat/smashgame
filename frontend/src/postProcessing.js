import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';

/**
 * Custom full-screen shader performing:
 * - Cartoon vibrancy color grading (saturation boost + warm highlight / cool shadow tint)
 * - Subtle edge vignette
 * - Nitro boost radial speed lines, mild chromatic aberration, and subtle radial motion blur
 * - Low-health / damage screen-edge red flash
 */
const CartoonGradeAndSpeedShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uBoostAmount: { value: 0 },
    uDamageFlash: { value: 0 },
    uLowHealthPulse: { value: 0 },
    uSaturation: { value: 1.16 },
    uWarmth: { value: 0.06 },
    uVignette: { value: 0.28 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uBoostAmount;
    uniform float uDamageFlash;
    uniform float uLowHealthPulse;
    uniform float uSaturation;
    uniform float uWarmth;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      vec2 dir = vUv - vec2(0.5);
      float dist = length(dir);
      vec2 normDir = dist > 0.0001 ? dir / dist : vec2(0.0);

      vec3 col;
      if (uBoostAmount > 0.02) {
        // Cinematic radial optical speed blur & subtle peripheral chromatic aberration
        float ca = uBoostAmount * smoothstep(0.24, 0.75, dist) * 0.0042;
        vec2 blurStep = -normDir * uBoostAmount * smoothstep(0.18, 0.76, dist) * 0.0085;

        vec3 sum = vec3(0.0);
        for (int i = 0; i < 5; i++) {
          float fi = float(i) * 0.28;
          vec2 sampleUv = clamp(vUv + blurStep * fi, vec2(0.001), vec2(0.999));
          float r = texture2D(tDiffuse, clamp(sampleUv + normDir * ca, vec2(0.001), vec2(0.999))).r;
          float g = texture2D(tDiffuse, sampleUv).g;
          float b = texture2D(tDiffuse, clamp(sampleUv - normDir * ca, vec2(0.001), vec2(0.999))).b;
          sum += vec3(r, g, b);
        }
        col = sum * 0.2;
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
      }

      // Filmic saturation + subtle warm highlight / cool shadow split grading
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      vec3 warmHighlight = vec3(1.0 + uWarmth * 0.45, 1.0 + uWarmth * 0.15, 1.0 - uWarmth * 0.25);
      vec3 coolShadow = vec3(0.96, 0.99, 1.03);
      col *= mix(coolShadow, warmHighlight, smoothstep(0.12, 0.85, luma));

      // Optical lens edge vignette
      float vig = smoothstep(0.42, 0.94, dist);
      col *= 1.0 - vig * uVignette;

      // Red damage / low-health peripheral warning pulse
      float redOverlay = max(uDamageFlash, uLowHealthPulse) * smoothstep(0.28, 0.78, dist);
      col = mix(col, vec3(0.95, 0.12, 0.10), clamp(redOverlay * 0.56, 0.0, 0.58));

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};

/**
 * Manages the Three.js EffectComposer chain with quality-driven passes:
 * Render -> GTAO (Medium+ opt) -> UnrealBloom -> CartoonGrade/Speed -> FXAA/SMAA -> OutputPass.
 */
export class PostProcessPipeline {
  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.Scene} scene
   * @param {THREE.Camera} camera
   */
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.enabled = false;
    this.composer = null;
    this.renderPass = null;
    this.gtaoPass = null;
    this.bloomPass = null;
    this.gradePass = null;
    this.fxaaPass = null;
    this.smaaPass = null;
    this.outputPass = null;
    this._currentPreset = null;
    this._currentAoEnabled = false;
    this._pixelRatio = 1;
    this._width = typeof window !== 'undefined' ? window.innerWidth || 1280 : 1280;
    this._height = typeof window !== 'undefined' ? window.innerHeight || 720 : 720;

    this._initComposer();
  }

  _initComposer() {
    try {
      const rt = new THREE.WebGLRenderTarget(this._width, this._height, {
        type: THREE.HalfFloatType,
        samples: 0,
      });
      this.composer = new EffectComposer(this.renderer, rt);
      this.renderPass = new RenderPass(this.scene, this.camera);
      this.composer.addPass(this.renderPass);

      try {
        this.gtaoPass = new GTAOPass(this.scene, this.camera, this._width, this._height);
        this.gtaoPass.output = GTAOPass.OUTPUT.Default;
        this.gtaoPass.blendIntensity = 0.42;
        this.gtaoPass.updateGtaoMaterial({
          radius: 0.45,
          distanceExponent: 1.5,
          thickness: 1.1,
          scale: 1.0,
          samples: 8,
        });
        this.gtaoPass.enabled = false;
        this.composer.addPass(this.gtaoPass);
      } catch {
        this.gtaoPass = null;
      }

      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(this._width, this._height),
        0.26,
        0.42,
        0.92
      );
      this.composer.addPass(this.bloomPass);

      this.gradePass = new ShaderPass(CartoonGradeAndSpeedShader);
      this.composer.addPass(this.gradePass);

      this.fxaaPass = new ShaderPass(FXAAShader);
      this.composer.addPass(this.fxaaPass);

      try {
        this.smaaPass = new SMAAPass(this._width, this._height);
        this.smaaPass.enabled = false;
        this.composer.addPass(this.smaaPass);
      } catch {
        this.smaaPass = null;
      }

      this.outputPass = new OutputPass();
      this.composer.addPass(this.outputPass);
      this.enabled = true;
    } catch (err) {
      console.warn('Post-processing composer disabled; falling back to direct render:', err);
      this.composer = null;
      this.enabled = false;
    }
  }

  applyQuality(preset, aoEnabled) {
    this._currentPreset = preset;
    this._currentAoEnabled = Boolean(aoEnabled);
    if (!this.composer) {
      this.enabled = false;
      return;
    }

    this.enabled = Boolean(preset.postProcessing);
    if (this.bloomPass) {
      this.bloomPass.enabled = Boolean(preset.bloom);
      this.bloomPass.strength = preset.id === 'ultra' ? 0.3 : 0.24;
    }
    if (this.gtaoPass) {
      this.gtaoPass.enabled = preset.id !== 'low' && Boolean(aoEnabled);
    }
    if (this.fxaaPass) {
      this.fxaaPass.enabled = preset.aaMode === 'fxaa' || (preset.aaMode === 'smaa' && !this.smaaPass);
    }
    if (this.smaaPass) {
      this.smaaPass.enabled = preset.aaMode === 'smaa';
    }
  }

  applyTimeOfDay(todPreset) {
    if (!this.gradePass) return;
    this.gradePass.uniforms.uSaturation.value = todPreset.saturation ?? 1.16;
    this.gradePass.uniforms.uWarmth.value = todPreset.warmGrade ?? 0.06;
  }

  setFrameEffects({ time, boostAmount, damageFlash, lowHealthPulse }) {
    if (!this.gradePass) return;
    const u = this.gradePass.uniforms;
    u.uTime.value = time;
    u.uBoostAmount.value = boostAmount;
    u.uDamageFlash.value = damageFlash;
    u.uLowHealthPulse.value = lowHealthPulse;
  }

  resize(width, height, pixelRatio = 1) {
    this._width = Math.max(1, width);
    this._height = Math.max(1, height);
    this._pixelRatio = Math.max(0.5, pixelRatio);

    if (!this.composer) return;
    this.composer.setPixelRatio(this._pixelRatio);
    this.composer.setSize(this._width, this._height);

    if (this.bloomPass) {
      this.bloomPass.resolution.set(this._width, this._height);
    }
    if (this.fxaaPass?.material?.uniforms?.resolution) {
      this.fxaaPass.material.uniforms.resolution.value.set(
        1 / (this._width * this._pixelRatio),
        1 / (this._height * this._pixelRatio)
      );
    }
    if (this.smaaPass) {
      this.smaaPass.setSize(
        Math.round(this._width * this._pixelRatio),
        Math.round(this._height * this._pixelRatio)
      );
    }
  }

  render() {
    if (this.enabled && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose() {
    this.composer?.dispose();
  }
}
