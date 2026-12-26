import type { Part } from "./types";

/**
 * Als shrink.ts, maar voor de browser. Een iPhonefoto van 24 of 48 megapixel past in Safari niet op een
 * canvas en wordt dan leeg; daarom tekenen we hem meteen op het kleine formaat.
 */
export async function shrink(uri: string, maxWidth: number, part: Part = [0, 0, 1, 1]): Promise<ArrayBuffer | undefined> {
  const photo = new window.Image();
  photo.src = uri;
  await photo.decode();
  const [x, y, w, h] = part, wide = photo.naturalWidth * w, high = photo.naturalHeight * h, scale = Math.min(1, maxWidth / wide);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(wide * scale));
  canvas.height = Math.max(1, Math.round(high * scale));
  const draw = canvas.getContext("2d");
  if (!draw) return undefined;
  draw.fillStyle = "#FFFFFF"; // een productfoto kan doorzichtig zijn
  draw.fillRect(0, 0, canvas.width, canvas.height);
  draw.imageSmoothingQuality = "high";
  draw.drawImage(photo, photo.naturalWidth * x, photo.naturalHeight * y, wide, high, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.8));
  canvas.width = 0; // Safari houdt het geheugen anders vast
  return blob?.arrayBuffer();
}
