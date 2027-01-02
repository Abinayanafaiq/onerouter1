/** Teks yang tampil di kartu. Tidak pernah berisi email, API key, atau isi chat. */
export type UsageCardText = {
  count: string;
  period: string;
  price: string;
  rate: string | null;
  model: string;
};

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;

const TOKENS_PER_MILLION = 1_000_000;
const MIN_TOKENS = 15 * TOKENS_PER_MILLION;
const MAX_RATE = 1_000;

/**
 * Jumlah token yang membuka kartu: minimal 15 juta, dan cukup banyak sehingga
 * jatuhnya tidak lebih mahal dari Rp1.000 per 1 juta token.
 */
export function usageTarget(price: number) {
  return Math.max(MIN_TOKENS, (price / MAX_RATE) * TOKENS_PER_MILLION);
}

/** Lama pemakaian dalam jam, dibulatkan ke atas dengan toleransi 6 menit. */
export function usageHours(start: Date, end: Date) {
  return Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 3_600_000 - 0.1));
}

const BACKGROUND = "#08090d";
const CENTER_X = CARD_WIDTH / 2;
const HORIZON_Y = 930;
const RADIUS = 1000;

// ctx.filter dan ctx.letterSpacing belum ada di semua Safari, jadi cahaya
// memakai gradien biasa dan jarak huruf dihitung per karakter.
function drawSky(ctx: CanvasRenderingContext2D) {
  const cy = HORIZON_Y + RADIUS;
  ctx.fillStyle = BACKGROUND;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  const halo = ctx.createRadialGradient(CENTER_X, cy, RADIUS - 10, CENTER_X, cy, RADIUS + 210);
  halo.addColorStop(0, "rgba(72, 104, 226, 0.95)");
  halo.addColorStop(0.2, "rgba(62, 92, 208, 0.62)");
  halo.addColorStop(0.5, "rgba(48, 72, 170, 0.22)");
  halo.addColorStop(1, "rgba(29, 63, 196, 0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  ctx.save();
  ctx.translate(CENTER_X, HORIZON_Y + 14);
  ctx.scale(2, 1);
  const dawn = ctx.createRadialGradient(0, 0, 0, 0, 0, 205);
  dawn.addColorStop(0, "rgba(250, 216, 192, 0.86)");
  dawn.addColorStop(0.35, "rgba(214, 190, 200, 0.46)");
  dawn.addColorStop(0.7, "rgba(140, 150, 214, 0.13)");
  dawn.addColorStop(1, "rgba(127, 157, 240, 0)");
  ctx.fillStyle = dawn;
  ctx.fillRect(-CENTER_X, -260, CARD_WIDTH, 520);
  ctx.restore();

  ctx.beginPath();
  ctx.arc(CENTER_X, cy, RADIUS, 0, Math.PI * 2);
  ctx.fillStyle = BACKGROUND;
  ctx.fill();
  const inner = ctx.createRadialGradient(CENTER_X, cy, RADIUS - 110, CENTER_X, cy, RADIUS);
  inner.addColorStop(0, "rgba(127, 157, 240, 0)");
  inner.addColorStop(0.6, "rgba(127, 157, 240, 0.08)");
  inner.addColorStop(1, "rgba(127, 157, 240, 0.34)");
  ctx.fillStyle = inner;
  ctx.fill();
  const edge = ctx.createLinearGradient(0, 0, CARD_WIDTH, 0);
  edge.addColorStop(0, "rgba(176, 194, 255, 0.85)");
  edge.addColorStop(0.5, "rgba(255, 242, 230, 1)");
  edge.addColorStop(1, "rgba(176, 194, 255, 0.85)");
  ctx.strokeStyle = edge;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Butiran halus supaya gradien gelap tidak bergaris setelah dikompres.
  const tile = document.createElement("canvas");
  tile.width = tile.height = 160;
  const grain = tile.getContext("2d");
  if (!grain) return;
  const pixels = grain.createImageData(160, 160);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const light = Math.random() < 0.5 ? 0 : 255;
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = light;
    pixels.data[i + 3] = Math.random() * 9;
  }
  grain.putImageData(pixels, 0, 0);
  const pattern = ctx.createPattern(tile, "repeat");
  if (!pattern) return;
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
}

export async function drawUsageCard(canvas: HTMLCanvasElement, text: UsageCardText, family: string) {
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas tidak tersedia");

  const all = Object.values(text).join("") + "9inference.cloud";
  // Hanya font utama yang dimuat. Daftar lengkapnya berisi "Inter Fallback" yang
  // bersumber dari local(Arial); Android tidak punya Arial, sehingga memuat
  // seluruh daftar selalu gagal di sana. Kalau font utama pun gagal diunduh,
  // kartu tetap digambar dengan font sistem.
  const [primary] = family.split(",");
  try {
    await Promise.all([400, 500, 600].map((weight) => document.fonts.load(`${weight} 40px ${primary}`, all)));
  } catch (e) {
    console.warn("[drawUsageCard] font gagal dimuat", e);
  }
  drawSky(ctx);

  const write = (value: string, x: number, y: number, o: {
    size: number; weight?: number; color?: string; spacing?: number;
    align?: "left" | "center" | "right"; maxWidth?: number;
  }) => {
    const chars = [...value];
    const measure = (size: number) => {
      ctx.font = `${o.weight ?? 400} ${size}px ${family}`;
      const gap = (o.spacing ?? 0) * size;
      return { gap, width: chars.reduce((sum, c) => sum + ctx.measureText(c).width + gap, -gap) };
    };
    let size = o.size;
    let { gap, width } = measure(size);
    if (o.maxWidth && width > o.maxWidth) {
      size = Math.floor((size * o.maxWidth) / width);
      ({ gap, width } = measure(size));
    }
    ctx.fillStyle = o.color ?? "#ffffff";
    ctx.textBaseline = "alphabetic";
    if (!gap) {
      ctx.textAlign = o.align ?? "left";
      ctx.fillText(value, x, y);
      return;
    }
    ctx.textAlign = "left";
    let left = o.align === "center" ? x - width / 2 : o.align === "right" ? x - width : x;
    for (const c of chars) {
      ctx.fillText(c, left, y);
      left += ctx.measureText(c).width + gap;
    }
  };

  write("9inference.cloud", 72, 108, { size: 34, weight: 600, spacing: -0.035 });
  write(text.model, CARD_WIDTH - 72, 108, { size: 30, color: "#a7adbd", align: "right", maxWidth: 560 });
  write(text.count, CENTER_X, 580, { size: 184, weight: 500, spacing: -0.062, align: "center", maxWidth: 936 });
  write(text.period, CENTER_X, 664, { size: 38, color: "#c3c8d6", align: "center" });
  write(text.price, CENTER_X, 1178, { size: 76, weight: 500, spacing: -0.05, align: "center", maxWidth: 800 });
  if (text.rate) write(text.rate, CENTER_X, 1240, { size: 32, color: "#c3c8d6", align: "center" });
}
