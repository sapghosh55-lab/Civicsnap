const MAX_IMAGE_WIDTH = 1024;
const OUTPUT_MIME_TYPE = "image/jpeg";
const JPEG_QUALITY = 0.7;
const LIVE_CAPTURE_WINDOW_MS = 120_000;

export interface CompressedHashedImage {
  base64: string;
  mimeType: string;
  dataUrl: string;
  dHash: string;
  captureSource: "live" | "gallery";
}

function loadImageElement(src: string, errorLabel: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(errorLabel));
    img.src = src;
  });
}

async function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  const objectUrl = URL.createObjectURL(file);
  try {
    return await loadImageElement(
      objectUrl,
      `Failed to decode image file "${file.name}".`
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Computes a 64-bit hexadecimal difference hash (dHash) from a 9x8 grayscale canvas.
 */
function computeDHashFromImage(img: HTMLImageElement): string {
  const width = 9;
  const height = 8;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to acquire 2D context for perceptual hashing.");
  }

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const { data } = ctx.getImageData(0, 0, width, height);
  let bits = "";

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width - 1; x++) {
      const idxLeft = (y * width + x) * 4;
      const idxRight = (y * width + (x + 1)) * 4;

      const lumLeft =
        0.299 * data[idxLeft] +
        0.587 * data[idxLeft + 1] +
        0.114 * data[idxLeft + 2];
      const lumRight =
        0.299 * data[idxRight] +
        0.587 * data[idxRight + 1] +
        0.114 * data[idxRight + 2];

      bits += lumLeft > lumRight ? "1" : "0";
    }
  }

  let hex = "";
  for (let i = 0; i < bits.length; i += 4) {
    const nibble = Number.parseInt(bits.slice(i, i + 4), 2);
    hex += nibble.toString(16);
  }
  return hex.padStart(16, "0");
}

/**
 * Compresses and proportionally resizes an image File to max 1024px wide (JPEG 0.7)
 * while computing its 64-bit perceptual dHash and inferring live vs gallery capture.
 */
export async function compressAndHashImage(
  file: File
): Promise<CompressedHashedImage> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new Error(
      "compressAndHashImage must be called in a browser environment."
    );
  }

  if (!file) {
    throw new Error("A valid image File is required.");
  }

  const img = await loadImageFromFile(file);
  const sourceWidth = img.naturalWidth || img.width;
  const sourceHeight = img.naturalHeight || img.height;

  if (sourceWidth <= 0 || sourceHeight <= 0) {
    throw new Error("Decoded image has invalid dimensions.");
  }

  const scale =
    sourceWidth > MAX_IMAGE_WIDTH ? MAX_IMAGE_WIDTH / sourceWidth : 1;
  const targetWidth = Math.max(1, Math.round(sourceWidth * scale));
  const targetHeight = Math.max(1, Math.round(sourceHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to acquire 2D rendering context from canvas.");
  }

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const dataUrl = canvas.toDataURL(OUTPUT_MIME_TYPE, JPEG_QUALITY);
  const expectedPrefix = `data:${OUTPUT_MIME_TYPE};base64,`;
  const base64 = dataUrl.startsWith(expectedPrefix)
    ? dataUrl.slice(expectedPrefix.length)
    : (dataUrl.split(",")[1] ?? "");

  if (!base64) {
    throw new Error("Failed to encode compressed JPEG image to base64.");
  }

  const dHash = computeDHashFromImage(img);
  const ageMs = Date.now() - file.lastModified;
  const captureSource: "live" | "gallery" =
    file.lastModified > 0 && ageMs >= 0 && ageMs < LIVE_CAPTURE_WINDOW_MS
      ? "live"
      : "gallery";

  return {
    base64,
    mimeType: OUTPUT_MIME_TYPE,
    dataUrl,
    dHash,
    captureSource,
  };
}

/**
 * Computes Hamming distance between two equal-length hexadecimal perceptual hashes.
 */
export function hammingDistanceHex(hashA: string, hashB: string): number {
  if (!hashA || !hashB || hashA.length !== hashB.length) {
    return Number.POSITIVE_INFINITY;
  }

  let distance = 0;
  for (let i = 0; i < hashA.length; i++) {
    const valA = Number.parseInt(hashA[i], 16);
    const valB = Number.parseInt(hashB[i], 16);
    if (Number.isNaN(valA) || Number.isNaN(valB)) {
      return Number.POSITIVE_INFINITY;
    }
    let xor = valA ^ valB;
    while (xor > 0) {
      distance += xor & 1;
      xor >>= 1;
    }
  }
  return distance;
}

/**
 * Applies a lightweight privacy blur overlay across the central subject band
 * so faces or license plates can be redacted prior to public sharing.
 */
export async function applyPrivacyBlurToDataUrl(
  dataUrl: string
): Promise<string> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return dataUrl;
  }

  const img = await loadImageElement(
    dataUrl,
    "Failed to decode preview image for privacy blur."
  );
  const width = img.naturalWidth || img.width || 800;
  const height = img.naturalHeight || img.height || 500;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to acquire 2D canvas context for privacy blur.");
  }

  ctx.drawImage(img, 0, 0, width, height);

  // Create pixelated/blurred privacy pass on a tiny offscreen canvas for cross-browser reliability
  const tinyCanvas = document.createElement("canvas");
  tinyCanvas.width = Math.max(12, Math.round(width / 24));
  tinyCanvas.height = Math.max(8, Math.round(height / 24));
  const tinyCtx = tinyCanvas.getContext("2d");

  const bandX = Math.round(width * 0.16);
  const bandY = Math.round(height * 0.18);
  const bandW = Math.round(width * 0.68);
  const bandH = Math.round(height * 0.42);

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(bandX, bandY, bandW, bandH, 16);
  ctx.clip();

  if (tinyCtx) {
    tinyCtx.drawImage(img, 0, 0, tinyCanvas.width, tinyCanvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.filter = "blur(14px)";
    ctx.drawImage(tinyCanvas, 0, 0, width, height);
    ctx.filter = "none";
  } else {
    ctx.filter = "blur(16px)";
    ctx.drawImage(img, 0, 0, width, height);
    ctx.filter = "none";
  }

  ctx.fillStyle = "rgba(15, 23, 42, 0.35)";
  ctx.fillRect(bandX, bandY, bandW, bandH);
  ctx.restore();

  // Privacy redaction stamp
  ctx.save();
  ctx.strokeStyle = "rgba(34, 211, 238, 0.7)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(bandX, bandY, bandW, bandH, 16);
  ctx.stroke();

  const badgeW = 156;
  const badgeH = 26;
  const badgeX = Math.round(width / 2 - badgeW / 2);
  const badgeY = Math.round(bandY + bandH / 2 - badgeH / 2);
  ctx.fillStyle = "rgba(15, 23, 42, 0.86)";
  ctx.beginPath();
  ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 8);
  ctx.fill();

  ctx.fillStyle = "#67e8f9";
  ctx.font = "bold 12px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("PII PRIVACY BLURRED", width / 2, badgeY + badgeH / 2);
  ctx.restore();

  return canvas.toDataURL(OUTPUT_MIME_TYPE, 0.82);
}
