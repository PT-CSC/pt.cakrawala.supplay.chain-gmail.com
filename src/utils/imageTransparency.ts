/**
 * Image helpers for Company Settings & Document Assets:
 * - Resizes and compresses oversized uploads so base64 payloads stay compact and
 *   strictly below Firestore's per-document limit (650 KB cap for asset docs).
 * - Optionally converts near-white backgrounds in signature/stamp images into clean
 *   transparent PNGs (or alpha WebP fallback) so layers render without white boxes.
 */

export const CLOUD_ASSET_MAX_CHARS = 580_000;

export interface ProcessImageOptions {
  maxDimension?: number;
  removeWhiteBg?: boolean;
  threshold?: number;
  outputFormat?: 'image/png' | 'image/jpeg' | 'image/webp';
  quality?: number;
}

export function normalizeDataUrlMimeAndPayload(dataUrl: string): string {
  const trimmed = String(dataUrl || '').trim();
  if (!trimmed) return '';
  const match = trimmed.match(/^data:image\/(png|jpeg|jpg|webp);base64,([\s\S]+)$/i);
  if (!match) return '';
  const ext = match[1].toLowerCase() === 'jpg' ? 'jpeg' : match[1].toLowerCase();
  const payload = match[2].replace(/\s+/g, '');
  return `data:image/${ext};base64,${payload}`;
}

export function getMimeTypeFromDataUrl(
  dataUrl: string
): '' | 'image/png' | 'image/jpeg' | 'image/webp' {
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,/i);
  if (!match) return '';
  const mime = match[1].toLowerCase();
  if (mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/webp') {
    return mime;
  }
  return '';
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function renderToDataUrl(
  img: HTMLImageElement,
  options: Required<Pick<ProcessImageOptions, 'maxDimension' | 'removeWhiteBg' | 'threshold' | 'outputFormat' | 'quality'>>
): string {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) return '';

  const scale = Math.min(1, options.maxDimension / Math.max(srcW, srcH));
  const dstW = Math.max(1, Math.round(srcW * scale));
  const dstH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = dstW;
  canvas.height = dstH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  if (options.outputFormat === 'image/jpeg') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, dstW, dstH);
  } else {
    ctx.clearRect(0, 0, dstW, dstH);
  }
  ctx.drawImage(img, 0, 0, dstW, dstH);

  if (options.removeWhiteBg) {
    const imageData = ctx.getImageData(0, 0, dstW, dstH);
    const d = imageData.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const a = d[i + 3];
      if (a === 0) continue;
      const brightness = (r + g + b) / 3;
      const maxDiff = Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));
      if (brightness >= options.threshold && maxDiff < 28) {
        d[i + 3] = 0;
      } else if (brightness >= options.threshold - 30 && maxDiff < 28) {
        const factor = (options.threshold - brightness) / 30;
        d[i + 3] = Math.round(a * Math.max(0, Math.min(1, factor)));
      }
    }
    ctx.putImageData(imageData, 0, 0);
  }

  const out =
    options.outputFormat === 'image/png'
      ? canvas.toDataURL('image/png')
      : canvas.toDataURL(options.outputFormat, options.quality);
  return normalizeDataUrlMimeAndPayload(out);
}

export async function processImageDataUrl(
  dataUrl: string,
  options: ProcessImageOptions = {}
): Promise<string> {
  const normalized = normalizeDataUrlMimeAndPayload(dataUrl);
  if (!normalized) return '';

  const {
    maxDimension = 760,
    removeWhiteBg = false,
    threshold = 228,
    outputFormat = 'image/png',
    quality = 0.86,
  } = options;

  const img = await loadImage(normalized);
  if (!img) return normalized;

  try {
    const result = renderToDataUrl(img, {
      maxDimension,
      removeWhiteBg,
      threshold,
      outputFormat,
      quality,
    });
    if (!result) return normalized;
    if (removeWhiteBg || result.length < normalized.length || normalized.length > CLOUD_ASSET_MAX_CHARS) {
      return result;
    }
    return normalized;
  } catch {
    return normalized;
  }
}

export async function removeWhiteBackground(dataUrl: string, threshold = 228): Promise<string> {
  return compressImageForCloud(dataUrl, {
    keepAlpha: true,
    removeWhiteBg: true,
    threshold,
    maxDimension: 720,
  });
}

export async function compressImageForCloud(
  dataUrl: string,
  options: {
    keepAlpha?: boolean;
    removeWhiteBg?: boolean;
    threshold?: number;
    maxDimension?: number;
    maxChars?: number;
  } = {}
): Promise<string> {
  const normalized = normalizeDataUrlMimeAndPayload(dataUrl);
  if (!normalized) return '';

  const {
    keepAlpha = false,
    removeWhiteBg = false,
    threshold = 228,
    maxDimension = 720,
    maxChars = CLOUD_ASSET_MAX_CHARS,
  } = options;

  if (!removeWhiteBg && normalized.length <= maxChars) {
    return normalized;
  }

  const img = await loadImage(normalized);
  if (!img) return normalized;

  const dimensions = Array.from(
    new Set([maxDimension, 640, 520, 420, 340, 260].filter((n) => n <= Math.max(maxDimension, 640)))
  );

  // Pass 1: preserve PNG transparency (preferred for stamps & signatures)
  // Run expensive pixel-level white-background removal ONLY ONCE at maxDimension,
  // then simply downscale the transparent canvas if needed.
  if (keepAlpha || removeWhiteBg) {
    let transparentSource: HTMLImageElement = img;
    if (removeWhiteBg) {
      const baseTransparentUrl = renderToDataUrl(img, {
        maxDimension,
        removeWhiteBg: true,
        threshold,
        outputFormat: 'image/png',
        quality: 0.9,
      });
      if (baseTransparentUrl && baseTransparentUrl.length <= maxChars) {
        return baseTransparentUrl;
      }
      if (baseTransparentUrl) {
        const reloaded = await loadImage(baseTransparentUrl);
        if (reloaded) transparentSource = reloaded;
      }
    }

    for (const dim of dimensions) {
      if (removeWhiteBg && dim === maxDimension) continue;
      const candidate = renderToDataUrl(transparentSource, {
        maxDimension: dim,
        removeWhiteBg: false,
        threshold,
        outputFormat: 'image/png',
        quality: 0.9,
      });
      if (candidate && candidate.length <= maxChars) {
        return candidate;
      }
    }
    // Pass 2: alpha WebP fallback if PNG is still oversized
    for (const dim of [640, 520, 420, 340]) {
      for (const q of [0.86, 0.76, 0.65]) {
        const candidate = renderToDataUrl(transparentSource, {
          maxDimension: dim,
          removeWhiteBg: false,
          threshold,
          outputFormat: 'image/webp',
          quality: q,
        });
        if (candidate && candidate.length <= maxChars) {
          return candidate;
        }
      }
    }
  } else {
    // Opaque assets (logo / materai photos): try PNG first, then WebP/JPEG for crisp compact size
    const pngCandidate = renderToDataUrl(img, {
      maxDimension,
      removeWhiteBg: false,
      threshold,
      outputFormat: 'image/png',
      quality: 0.9,
    });
    if (pngCandidate && pngCandidate.length <= maxChars) {
      return pngCandidate;
    }

    for (const dim of dimensions) {
      for (const q of [0.86, 0.78, 0.7]) {
        const webpCandidate = renderToDataUrl(img, {
          maxDimension: dim,
          removeWhiteBg: false,
          threshold,
          outputFormat: 'image/webp',
          quality: q,
        });
        if (webpCandidate && webpCandidate.length <= maxChars) {
          return webpCandidate;
        }
      }
    }

    for (const dim of [640, 520, 420, 320]) {
      for (const q of [0.84, 0.74, 0.62]) {
        const jpgCandidate = renderToDataUrl(img, {
          maxDimension: dim,
          removeWhiteBg: false,
          threshold,
          outputFormat: 'image/jpeg',
          quality: q,
        });
        if (jpgCandidate && jpgCandidate.length <= maxChars) {
          return jpgCandidate;
        }
      }
    }
  }

  return renderToDataUrl(img, {
    maxDimension: 260,
    removeWhiteBg,
    threshold,
    outputFormat: keepAlpha || removeWhiteBg ? 'image/webp' : 'image/jpeg',
    quality: 0.65,
  }) || normalized;
}
