// Quality tiers and GPU detection.
// The tier is the single source for resolution capping, MSAA, bloom and effect density; the
// settings object only chooses a tier id ('auto' resolves through detectGpu()).

/** @typedef {'ultra'|'high'|'medium'|'low'} TierId */

export const TIERS = {
  ultra: {
    id: 'ultra', label: 'Ultra',
    maxPixels: 3840 * 2160, maxDpr: 2, msaa: 4,
    bloom: true, bloomScale: 0.5, shadows: false, fxDensity: 1, parallax: 1, anisotropy: 8,
  },
  high: {
    id: 'high', label: 'High',
    maxPixels: 1920 * 1080, maxDpr: 2, msaa: 4,
    bloom: true, bloomScale: 0.5, shadows: false, fxDensity: 1, parallax: 1, anisotropy: 4,
  },
  medium: {
    id: 'medium', label: 'Medium',
    maxPixels: 1600 * 900, maxDpr: 1.5, msaa: 2,
    bloom: true, bloomScale: 0.35, shadows: false, fxDensity: 0.8, parallax: 1, anisotropy: 2,
  },
  // Named integrated-GPU tier: Intel UHD 620 / Iris Xe class (and anything the detector calls
  // integrated). No MSAA, no bloom pass, 720p drawing buffer, half effect density.
  low: {
    id: 'low', label: 'Low (integrated GPU: Intel UHD 620 / Iris Xe class)',
    maxPixels: 1280 * 720, maxDpr: 1, msaa: 0,
    bloom: false, bloomScale: 0, shadows: false, fxDensity: 0.5, parallax: 0.6, anisotropy: 1,
  },
};

export const TIER_IDS = Object.keys(TIERS);

const INTEGRATED = /intel.*(uhd|iris|hd graphics|hd graphics \d)|mali|adreno|powervr|videocore|swiftshader|llvmpipe|software|microsoft basic render/i;
const DISCRETE = /nvidia|geforce|rtx|gtx|radeon rx|radeon pro|apple m\d|arc\(tm\) a\d/i;

/**
 * Read the unmasked renderer string from a WebGL2 context.
 * @param {WebGL2RenderingContext} gl
 */
export function detectGpu(gl) {
  let vendor = '';
  let renderer = '';
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      vendor = String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || '');
      renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    } else {
      vendor = String(gl.getParameter(gl.VENDOR) || '');
      renderer = String(gl.getParameter(gl.RENDERER) || '');
    }
  } catch { /* keep the empty strings */ }
  const integrated = INTEGRATED.test(renderer) || INTEGRATED.test(vendor);
  const discrete = DISCRETE.test(renderer);
  return {
    vendor, renderer, integrated, discrete,
    software: /swiftshader|llvmpipe|software|basic render/i.test(renderer),
  };
}

/** Resolve 'auto' (or an unknown id) to a concrete tier. */
export function resolveTier(settings, gpu) {
  const g = (settings && settings.graphics) || {};
  const wanted = typeof g.tier === 'string' ? g.tier : 'auto';
  let id = wanted;
  if (!TIERS[id]) {
    if (gpu && gpu.software) id = 'low';
    else if (gpu && gpu.integrated) id = 'low';
    else if (gpu && gpu.discrete) id = 'high';
    else id = 'medium';
  }
  const base = TIERS[id];
  const tier = { ...base };
  // Per-setting overrides on top of the tier.
  if (typeof g.pixelRatioCap === 'number' && g.pixelRatioCap > 0) tier.maxDpr = Math.min(tier.maxDpr, g.pixelRatioCap);
  if (typeof g.bloom === 'boolean') tier.bloom = tier.bloom && g.bloom;
  if (typeof g.shadows === 'boolean') tier.shadows = g.shadows;
  tier.requested = wanted;
  tier.gpu = gpu || null;
  return tier;
}

/**
 * Drawing-buffer size for a CSS size, capped by the tier's pixel budget and DPR cap.
 * Returns the pixel ratio to hand to renderer.setPixelRatio (the drawing buffer is
 * cssW*ratio x cssH*ratio, never above maxPixels).
 */
export function pixelRatioFor(tier, cssW, cssH, deviceDpr) {
  const dpr = Math.max(0.5, Math.min(deviceDpr || 1, tier.maxDpr));
  const pixels = Math.max(1, cssW * cssH);
  const ratio = Math.sqrt(tier.maxPixels / pixels);
  return Math.max(0.35, Math.min(dpr, ratio));
}

/** Human-readable drawing-buffer size, for the settings screen and perf logs. */
export function describeBuffer(tier, cssW, cssH, deviceDpr) {
  const r = pixelRatioFor(tier, cssW, cssH, deviceDpr);
  return {
    ratio: r,
    width: Math.max(1, Math.round(cssW * r)),
    height: Math.max(1, Math.round(cssH * r)),
    pixels: Math.round(cssW * r) * Math.round(cssH * r),
    cap: tier.maxPixels,
  };
}
