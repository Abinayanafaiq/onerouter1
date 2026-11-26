/**
 * Model uncensored dikenali dari model ID atau nama paket. Dipakai untuk
 * pengelompokan katalog paket dan untuk menampilkan peringatan kebijakan
 * model uncensored sebelum pembelian.
 */
export const UNCENSORED_PATTERN = /uncensor|abliterat/i;

export function isUncensoredPackage(pkg: { name: string; allowedModels?: string[] | null }): boolean {
  return (pkg.allowedModels ?? []).some((model) => UNCENSORED_PATTERN.test(model)) || UNCENSORED_PATTERN.test(pkg.name);
}
