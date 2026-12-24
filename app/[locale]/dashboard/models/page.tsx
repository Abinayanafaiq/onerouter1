import { auth } from "@/app/lib/auth";
import { getAvailableModels } from "@/app/lib/models";
import { toModelCardData } from "@/app/lib/model-card-data";
import { getRequestBalance } from "@/app/lib/wallet-balance";
import { ModelsMarketplace } from "./models-marketplace";

export const dynamic = "force-dynamic";

export default async function ModelsPage() {
  const session = await auth();
  const userId = session?.user?.id;
  const [availableModels, balance] = await Promise.all([
    getAvailableModels(),
    // Hanya contoh angka di slider, jadi halaman tetap tampil jika gagal dibaca.
    userId ? getRequestBalance(userId).catch(() => 0) : 0,
  ]);
  const models = availableModels.map(toModelCardData);
  const providers = Array.from(new Set(models.map((m) => m.provider))).sort();

  return <ModelsMarketplace models={models} providers={providers} balance={balance} />;
}
