import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { getEnabledModels } from "@/app/lib/models";
import { toModelCardData } from "@/app/lib/model-card-data";

export const alt = "Harga token AI 9inference per 1 juta token";
export const size = { width: 1200, height: 630 };
export const contentType = "image/jpeg";
export const dynamic = "force-dynamic";

const asset = (name: string) => readFile(join(process.cwd(), "assets/social", name));
const files = Promise.all([
  asset("pricing-background.jpg"),
  asset("inter-latin-500-normal.woff"),
  asset("inter-latin-600-normal.woff"),
]);

const TEXT = {
  id: { lead: "Token AI mulai", unit: "per 1 juta token input", note: "Bayar pakai QRIS, tanpa langganan", fallback: "Harga token AI murah" },
  en: { lead: "AI tokens from", unit: "per 1 million input tokens", note: "No subscription, OpenAI compatible", fallback: "Affordable AI token pricing" },
};

/** Tarif input terendah dari model yang aktif. Null bila tidak ada, supaya kartu tetap bisa dibuat. */
async function lowestInputPrice() {
  try {
    const prices = (await getEnabledModels()).map(toModelCardData)
      .filter((m) => !m.maintenanceMode && m.inputPricePerMillion > 0)
      .map((m) => m.inputPricePerMillion);
    return prices.length ? Math.min(...prices) : null;
  } catch (e) {
    console.error("[pricing/opengraph-image]", e);
    return null;
  }
}

/** Kartu pratinjau tautan /pricing untuk Threads, X, WhatsApp, dan lainnya. Hanya READ (SELECT). */
export default async function Image({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = locale === "en" ? TEXT.en : TEXT.id;
  const [[background, medium, semibold], price] = await Promise.all([files, lowestInputPrice()]);
  const amount = price === null ? null
    : "Rp" + price.toLocaleString(locale === "en" ? "en-US" : "id-ID", { maximumFractionDigits: 2 });

  const card = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", color: "#0a1845", fontFamily: "Inter", fontWeight: 600 }}>
        <img src={`data:image/jpeg;base64,${background.toString("base64")}`} alt="" width={1200} height={630} style={{ position: "absolute", top: 0, left: 0 }} />
        <div style={{ display: "flex", flexDirection: "column", padding: "52px 64px" }}>
          <div style={{ display: "flex", alignItems: "center", fontSize: 46, letterSpacing: "-0.05em" }}>
            <svg viewBox="0 0 22 20" width="46" height="42" style={{ marginRight: 16 }}>
              <rect width="22" height="4" fill="#0a1845" />
              <rect y="8" width="13" height="4" fill="#0a1845" />
              <rect x="16" y="8" width="6" height="4" fill="#2f5bff" />
              <rect y="16" width="22" height="4" fill="#0a1845" />
            </svg>
            9inference
          </div>
          {amount ? (
            <div style={{ display: "flex", flexDirection: "column", marginTop: 34 }}>
              <div style={{ fontSize: 68, lineHeight: 1.1, letterSpacing: "-0.05em" }}>{t.lead}</div>
              <div style={{ fontSize: 212, lineHeight: 0.98, letterSpacing: "-0.07em", marginLeft: -10 }}>{amount}</div>
              <div style={{ fontSize: 54, lineHeight: 1.2, letterSpacing: "-0.04em", marginTop: 14 }}>{t.unit}</div>
            </div>
          ) : (
            <div style={{ fontSize: 132, lineHeight: 1, letterSpacing: "-0.06em", marginTop: 50, maxWidth: 900 }}>{t.fallback}</div>
          )}
        </div>
        <div style={{ position: "absolute", left: 64, bottom: 40, display: "flex", fontSize: 40, fontWeight: 500, letterSpacing: "-0.025em" }}>{t.note}</div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Inter", data: medium, weight: 500, style: "normal" },
        { name: "Inter", data: semibold, weight: 600, style: "normal" },
      ],
    },
  );

  // PNG-nya hampir 1 MB karena tekstur latar; WhatsApp melewatkan gambar sebesar itu.
  const jpeg = await sharp(await card.arrayBuffer()).jpeg({ quality: 86, chromaSubsampling: "4:4:4" }).toBuffer();
  return new Response(new Uint8Array(jpeg), {
    // Harga bisa berubah dari admin, jadi cukup disimpan satu jam.
    headers: { "Content-Type": contentType, "Cache-Control": "public, max-age=3600" },
  });
}
