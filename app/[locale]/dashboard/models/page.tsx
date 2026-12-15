import { getAvailableModels } from "@/app/lib/models";
import { toModelCardData } from "@/app/lib/model-card-data";
import { ModelsMarketplace } from "./models-marketplace";

export const dynamic = "force-dynamic";

export default async function ModelsPage() {
  const availableModels = await getAvailableModels();
  const models = availableModels.map(toModelCardData);
  const providers = Array.from(new Set(models.map((m) => m.provider))).sort();

  return <ModelsMarketplace models={models} providers={providers} />;
}
