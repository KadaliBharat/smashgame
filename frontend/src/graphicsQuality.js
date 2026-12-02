/**
 * Graphics quality presets, realistic Time-of-Day atmospheric lighting palettes,
 * hardware auto-detection, and adaptive dynamic resolution scaling targeting 60 FPS.
 */

export const GRAPHICS_QUALITY_TIERS = Object.freeze(['low', 'medium', 'high', 'ultra']);

export const QUALITY_PRESETS = Object.freeze({
  low: {
    id: 'low',
    label: 'Low (Max FPS / Mobile)',
    pixelRatioCap: 1.0,
    minDynamicScale: 0.75,
    shadowMode: 'off',
    shadowMapSize: 512,
    postProcessing: false,
    bloom: false,
    aaMode: 'none',
    aoEnabled: false,
    outlines: false,
    rimLighting: false,
    puddles: false,
    turfTufts: 0.25,
    crowdStep: 3,
    particleBudgetScale: 0.45,
    maxSkidMarks: 40,
    dynamicResolution: true,
  },
  medium: {
    id: 'medium',
    label: 'Medium (Balanced PBR)',
    pixelRatioCap: 1.5,
    minDynamicScale: 0.8,
    shadowMode: 'pcf',
    shadowMapSize: 1024,
    postProcessing: true,
    bloom: true,
    aaMode: 'fxaa',
    aoEnabled: false,
    outlines: false,
    rimLighting: false,
    puddles: false,
    turfTufts: 0.55,
    crowdStep: 2,
    particleBudgetScale: 0.75,
    maxSkidMarks: 90,
    dynamicResolution: true,
  },
  high: {
    id: 'high',
    label: 'High (Sharp PBR + Reflections)',
    pixelRatioCap: 1.75,
    minDynamicScale: 0.82,
    shadowMode: 'pcf',
    shadowMapSize: 2048,
    postProcessing: true,
    bloom: true,
    aaMode: 'fxaa',
    aoEnabled: true,
    outlines: false,
    rimLighting: false,
    puddles: true,
    turfTufts: 0.85,
    crowdStep: 1,
    particleBudgetScale: 1.0,
    maxSkidMarks: 140,
    dynamicResolution: true,
  },
  ultra: {
    id: 'ultra',
    label: 'Ultra (Full Cinematic PBR)',
    pixelRatioCap: 2.0,
    minDynamicScale: 0.85,
    shadowMode: 'vsm',
    shadowMapSize: 2048,
    postProcessing: true,
    bloom: true,
    aaMode: 'smaa',
    aoEnabled: true,
    outlines: false,
    rimLighting: false,
    puddles: true,
    turfTufts: 1.0,
    crowdStep: 1,
    particleBudgetScale: 1.25,
    maxSkidMarks: 200,
    dynamicResolution: false,
  },
});

export const TIME_OF_DAY_PRESETS = Object.freeze({
  day: {
    id: 'day',
    label: 'Clear Daylight',
    skyTop: 0x205493,
    skyHorizon: 0xb7d4ea,
    skyBottom: 0x3a472d,
    sunColor: 0xfff0d4,
    sunDiscColor: 0xfffaf0,
    sunDir: [0.48, 0.58, 0.36],
    sunLightColor: 0xfff3de,
    sunIntensity: 2.45,
    hemiSkyColor: 0x8db8e2,
    hemiGroundColor: 0x2e3b23,
    hemiIntensity: 0.74,
    fogColor: 0xa9c3d8,
    fogDensity: 0.0036,
    envIntensity: 0.92,
    exposure: 1.04,
    floodLightIntensity: 0.35,
    neonIntensity: 0.3,
    headlightIntensity: 0.85,
    starOpacity: 0.0,
    warmGrade: 0.03,
    saturation: 1.04,
  },
  sunset: {
    id: 'sunset',
    label: 'Golden Hour',
    skyTop: 0x232d52,
    skyHorizon: 0xe38b52,
    skyBottom: 0x3b2a22,
    sunColor: 0xffa65c,
    sunDiscColor: 0xffe4b3,
    sunDir: [-0.75, 0.21, -0.56],
    sunLightColor: 0xff9f52,
    sunIntensity: 2.55,
    hemiSkyColor: 0xd9936a,
    hemiGroundColor: 0x292f21,
    hemiIntensity: 0.62,
    fogColor: 0xc9825a,
    fogDensity: 0.0044,
    envIntensity: 0.85,
    exposure: 1.0,
    floodLightIntensity: 1.4,
    neonIntensity: 0.75,
    headlightIntensity: 1.85,
    starOpacity: 0.16,
    warmGrade: 0.14,
    saturation: 1.08,
  },
  night: {
    id: 'night',
    label: 'Night Floodlit',
    skyTop: 0x060a14,
    skyHorizon: 0x162238,
    skyBottom: 0x0a0e16,
    sunColor: 0x9fb8db,
    sunDiscColor: 0xdce6f5,
    sunDir: [-0.36, 0.64, 0.42],
    sunLightColor: 0xaec4e8,
    sunIntensity: 1.05,
    hemiSkyColor: 0x45608a,
    hemiGroundColor: 0x121820,
    hemiIntensity: 0.48,
    fogColor: 0x0e1524,
    fogDensity: 0.0052,
    envIntensity: 0.62,
    exposure: 1.02,
    floodLightIntensity: 2.8,
    neonIntensity: 1.35,
    headlightIntensity: 3.1,
    starOpacity: 0.88,
    warmGrade: -0.04,
    saturation: 1.06,
  },
});

const STORAGE_SETTINGS_KEY = 'smash_cars_visual_settings_v2';

export function getQualityPreset(tier) {
  return QUALITY_PRESETS[tier] || QUALITY_PRESETS.high;
}

export function getTimeOfDayPreset(tod) {
  if (tod === 'night') return TIME_OF_DAY_PRESETS.night;
  if (tod === 'sunset') return TIME_OF_DAY_PRESETS.sunset;
  return TIME_OF_DAY_PRESETS.day;
}

export function detectRecommendedQuality() {
  if (typeof navigator === 'undefined') return 'high';
  const ua = navigator.userAgent || '';
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const cores = Number(navigator.hardwareConcurrency || 4);
  const mem = Number(navigator.deviceMemory || 8);

  if (isMobile) {
    return cores >= 6 && mem >= 4 ? 'medium' : 'low';
  }
  if (cores <= 2 || mem <= 2) return 'low';
  if (cores <= 4 || mem <= 4) return 'medium';
  return 'high';
}

export function loadSavedVisualSettings() {
  const recommended = detectRecommendedQuality();
  const defaults = {
    quality: recommended,
    aoEnabled: getQualityPreset(recommended).aoEnabled,
    timeOfDay: 'day',
    showFps: false,
  };
  try {
    if (typeof localStorage === 'undefined') return defaults;
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    const quality = QUALITY_PRESETS[parsed.quality] ? parsed.quality : defaults.quality;
    const preset = getQualityPreset(quality);
    return {
      quality,
      aoEnabled:
        quality === 'low'
          ? false
          : typeof parsed.aoEnabled === 'boolean'
            ? parsed.aoEnabled
            : preset.aoEnabled,
      timeOfDay: TIME_OF_DAY_PRESETS[parsed.timeOfDay] ? parsed.timeOfDay : 'day',
      showFps: Boolean(parsed.showFps),
    };
  } catch {
    return defaults;
  }
}

export function saveVisualSettings(settings) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Monitors frame times and steps render DPR scale smoothly to maintain smooth FPS.
 */
export class DynamicResolutionController {
  constructor() {
    this.scale = 1.0;
    this.fps = 60;
    this._accumTime = 0;
    this._frames = 0;
    this._evalCooldown = 0;
  }

  recordFrame(rawDt, preset) {
    const safeDt = Math.max(0.001, Math.min(0.2, rawDt));
    this._accumTime += safeDt;
    this._frames += 1;

    if (this._accumTime >= 0.45) {
      this.fps = Math.round(this._frames / this._accumTime);
      this._accumTime = 0;
      this._frames = 0;
    }

    if (!preset.dynamicResolution) {
      const changed = Math.abs(this.scale - 1.0) > 0.01;
      this.scale = 1.0;
      return { fps: this.fps, scale: this.scale, changed };
    }

    if (this._evalCooldown > 0) {
      this._evalCooldown = Math.max(0, this._evalCooldown - safeDt);
      return { fps: this.fps, scale: this.scale, changed: false };
    }

    let nextScale = this.scale;
    if (this.fps < 44 && this.scale > preset.minDynamicScale) {
      nextScale = Math.max(preset.minDynamicScale, this.scale - 0.1);
    } else if (this.fps >= 57 && this.scale < 1.0) {
      nextScale = Math.min(1.0, this.scale + 0.05);
    }

    const changed = Math.abs(nextScale - this.scale) > 0.01;
    if (changed) {
      this.scale = nextScale;
      this._evalCooldown = 1.8;
    }
    return { fps: this.fps, scale: this.scale, changed };
  }

  reset() {
    this.scale = 1.0;
    this._evalCooldown = 0;
  }
}
