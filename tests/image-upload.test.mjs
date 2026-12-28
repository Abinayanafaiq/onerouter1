import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { InvalidImageError, normalizeUploadedImage } from "../app/lib/image-upload.ts";

const picture = sharp({ create: { width: 40, height: 20, channels: 3, background: "#a33" } });
const upload = (bytes, name = "bukti.png") => normalizeUploadedImage(new File([bytes], name));

test("PNG, JPEG, dan WebP diterima lalu disimpan sebagai PNG", async () => {
  for (const format of ["png", "jpeg", "webp"]) {
    assert.match(await upload(await picture.clone().toFormat(format).toBuffer()), /^data:image\/png;base64,/);
  }
});

test("format lain ditolak dari tanda awal file, apa pun nama filenya", async () => {
  const files = [
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'),
    await picture.clone().avif().toBuffer(),
    await picture.clone().gif().toBuffer(),
    await picture.clone().tiff().toBuffer(),
    Buffer.from([0xff]),
    Buffer.from("RIFF1234WAVE"),
  ];
  for (const file of files) {
    await assert.rejects(upload(file), (e) => e instanceof InvalidImageError && /PNG, JPEG, atau WebP/.test(e.message));
  }
});
