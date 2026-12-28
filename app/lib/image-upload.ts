import sharp from "sharp";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 25_000_000;
const MAX_IMAGE_DIMENSION = 3000;
const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp"]);
const FORMAT_ERROR = "Format gambar harus PNG, JPEG, atau WebP";

export class InvalidImageError extends Error {}

// sharp mengenali format dari isi file dan ikut membuka SVG, AVIF, dan lainnya.
// Tanda awal file diperiksa dulu supaya format lain tidak pernah dibuka.
function looksAllowed(input: Buffer) {
  const startsWith = (bytes: number[], at = 0) => bytes.every((byte, i) => input[at + i] === byte);
  return (
    startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) || // PNG
    startsWith([0xff, 0xd8, 0xff]) || // JPEG
    (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) // RIFF....WEBP
  );
}

export async function normalizeUploadedImage(
  file: File,
  maxDimension = MAX_IMAGE_DIMENSION,
): Promise<string> {
  if (file.size === 0) {
    throw new InvalidImageError("File gambar kosong");
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new InvalidImageError("File terlalu besar (maksimal 5 MB)");
  }

  const input = Buffer.from(await file.arrayBuffer());
  if (!looksAllowed(input)) throw new InvalidImageError(FORMAT_ERROR);

  try {
    const image = sharp(input, {
      animated: false,
      failOn: "warning",
      limitInputPixels: MAX_IMAGE_PIXELS,
    });
    const metadata = await image.metadata();

    if (!metadata.format || !ALLOWED_FORMATS.has(metadata.format)) {
      throw new InvalidImageError(FORMAT_ERROR);
    }
    if (!metadata.width || !metadata.height) {
      throw new InvalidImageError("Dimensi gambar tidak valid");
    }

    const normalized = await image
      .rotate()
      .resize({
        width: maxDimension,
        height: maxDimension,
        fit: "inside",
        withoutEnlargement: true,
      })
      .png({ compressionLevel: 9 })
      .toBuffer();

    return `data:image/png;base64,${normalized.toString("base64")}`;
  } catch (error) {
    if (error instanceof InvalidImageError) throw error;
    throw new InvalidImageError("File bukan gambar yang valid atau rusak");
  }
}
