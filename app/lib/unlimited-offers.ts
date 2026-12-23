import { cache } from "react";
import { availableOffers, groupPlans } from "@/app/[locale]/dashboard/beli-plan/plan-options";
import { packageModelTitle } from "@/app/[locale]/dashboard/beli-paket/package-options";
import { hasCurrentPlan } from "./package-orders";
import { planLimits } from "./plan-settings";
import { planSlots } from "./plan-stock";
import { prisma } from "./prisma";
import { UNLIMITED } from "./unlimited";

export type UnlimitedOffer = {
  id: string;
  /** Nama model, atau null jika plan berisi beberapa model. */
  title: string | null;
  models: string[];
  days: number;
  limit: number;
  price: number;
  available: number;
};

// Promo ini tampil di landing dan setiap halaman dashboard, sedangkan pool
// database sangat kecil. Hasil dipakai bersama selama beberapa detik. Stok
// sebenarnya tetap dihitung ulang dan dikunci saat checkout.
const TTL_MS = 15_000;
let cached: { at: number; offers: UnlimitedOffer[] } | null = null;
let loading: Promise<UnlimitedOffer[]> | null = null;

// Hanya SELECT. Tidak ada penulisan ke database di file ini.
async function loadOffers(): Promise<UnlimitedOffer[]> {
  const plans = await prisma.package.findMany({
    where: { isActive: true, productType: UNLIMITED },
    orderBy: [{ sort: "asc" }, { price: "asc" }],
  });
  if (!plans.length) return [];
  const ids = plans.map(p => p.id);
  const [models, limits, slots] = await Promise.all([
    prisma.packageModel.findMany({ where: { enabled: true }, select: { modelId: true, name: true } }),
    planLimits(ids),
    planSlots(prisma, ids),
  ]);
  const names = new Map(models.map(m => [m.modelId, m.name.trim()]));
  return availableOffers(groupPlans(plans, new Set(names.keys()), limits, slots)).map(offer => {
    const [first] = offer.models;
    const name = names.get(first);
    return {
      id: offer.id,
      title: offer.models.length > 1 ? null
        : name && name !== first ? name : packageModelTitle(first.replace(/:unli$/i, "")),
      models: offer.models,
      days: offer.days,
      limit: offer.limit ?? 1,
      price: offer.price,
      available: offer.available,
    };
  });
}

/** Slot Unlimited yang bisa dibeli. Kosong jika habis atau gagal dibaca. */
export async function getUnlimitedOffers(): Promise<UnlimitedOffer[]> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.offers;
  loading ??= loadOffers()
    .then(offers => {
      cached = { at: Date.now(), offers };
      return offers;
    })
    .catch(e => {
      console.warn("[unlimited-offers] gagal membaca slot:", e instanceof Error ? e.message : e);
      return [];
    })
    .finally(() => { loading = null; });
  return loading;
}

/**
 * Sama seperti di atas, tetapi kosong untuk akun yang belum boleh membeli:
 * satu akun hanya boleh punya satu plan aktif atau pesanan yang menunggu.
 */
export const getUnlimitedOffersFor = cache(async (userId: string | undefined): Promise<UnlimitedOffer[]> => {
  const offers = await getUnlimitedOffers();
  if (!offers.length || !userId) return offers;
  try {
    return (await hasCurrentPlan(prisma, userId)) ? [] : offers;
  } catch (e) {
    console.warn("[unlimited-offers] gagal memeriksa plan:", e instanceof Error ? e.message : e);
    return [];
  }
});

export const totalSlots = (offers: UnlimitedOffer[]) => offers.reduce((sum, o) => sum + o.available, 0);
