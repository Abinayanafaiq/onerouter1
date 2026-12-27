import type { Package } from "@prisma/client";

type Plan = Pick<Package, "id" | "name" | "description" | "allowedModels" | "durationDays" | "price" | "toksPrice">;
export type PlanOption = Pick<Plan, "id" | "price" | "toksPrice"> & {
  name: string;
  description: string;
  limit: number | null;
  available: number;
  ready: boolean;
};

type PlanGroup = {
  key: string;
  models: string[];
  days: number;
  options: PlanOption[];
};

export function groupPlans(
  plans: Plan[],
  enabled: ReadonlySet<string>,
  limits: ReadonlyMap<string, number>,
  slots: ReadonlyMap<string, { available: number }>,
) {
  const groups = new Map<string, PlanGroup>();
  for (const plan of plans) {
    const models = plan.allowedModels;
    const key = JSON.stringify([[...models].sort(), plan.durationDays]);
    const group: PlanGroup = groups.get(key) ?? { key, models, days: plan.durationDays, options: [] };
    const limit = limits.get(plan.id) ?? null;
    group.options.push({
      id: plan.id,
      name: plan.name.trim(),
      description: plan.description?.trim() ?? "",
      price: plan.price,
      toksPrice: plan.toksPrice,
      limit,
      available: slots.get(plan.id)?.available ?? 0,
      ready: !!limit && models.length > 0 && models.every(id => enabled.has(id)),
    });
    groups.set(key, group);
  }
  return [...groups.values()];
}

export type PlanModel = Pick<PlanGroup, "key" | "models"> & { durations: Pick<PlanGroup, "days" | "options">[] };

export const canBuyPlan = (option: PlanOption) => option.ready && option.available > 0;

/** Gabungkan masa aktif milik model yang sama. Model yang masih bisa dibeli tampil lebih dulu. */
export function planModels(groups: PlanGroup[]): PlanModel[] {
  const models = new Map<string, PlanModel>();
  for (const { models: ids, days, options } of groups) {
    const key = JSON.stringify([...ids].sort());
    const model = models.get(key) ?? { key, models: ids, durations: [] };
    model.durations.push({ days, options });
    models.set(key, model);
  }
  const open = (model: PlanModel) => model.durations.some(({ options }) => options.some(canBuyPlan));
  return [...models.values()]
    .map(model => ({ ...model, durations: model.durations.sort((a, b) => a.days - b.days) }))
    .sort((a, b) => Number(open(b)) - Number(open(a)));
}

export function selectedPlan(options: PlanOption[], id?: string) {
  return options.find(option => option.id === id)
    ?? options.find(option => option.ready && option.available > 0)
    ?? options.find(option => option.ready)
    ?? options[0];
}

/** Plan yang benar-benar bisa dibeli sekarang, dari yang termurah. */
export function availableOffers(groups: PlanGroup[]) {
  return groups
    .flatMap(({ models, days, options }) => options.map(option => ({ ...option, models, days })))
    .filter(offer => offer.ready && offer.available > 0 && offer.price > 0)
    .sort((a, b) => a.price - b.price);
}
