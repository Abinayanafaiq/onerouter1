type OwnerPatch = {
  expiresAt?: Date | null;
  rateLimit?: number | null;
  allowedModels?: string[];
};

/**
 * Apa yang boleh diubah pemilik key lewat API dashboard. Key paket dibeli
 * dengan model, masa aktif, dan batas request tertentu, jadi ketiganya hanya
 * boleh diubah admin. Return pesan error, atau null kalau boleh.
 */
export function ownerPatchError(
  key: { billingMode: string; isActive: boolean },
  patch: OwnerPatch,
): string | null {
  if (!key.isActive) return "API key ini dinonaktifkan admin. Hubungi admin untuk mengaktifkannya lagi.";
  if (
    key.billingMode !== "PAYG" &&
    (patch.allowedModels !== undefined || patch.expiresAt !== undefined || patch.rateLimit !== undefined)
  ) {
    return "Model, masa aktif, dan batas request mengikuti paket yang dibeli dan tidak bisa diubah.";
  }
  return null;
}

/**
 * Apakah key paket boleh memakai model ini. Daftar kosong = semua model paket.
 * Plan Unlimited wajib cocok dengan ID publiknya.
 */
export function packageModelAllowed(
  allowedModels: string[] | null | undefined,
  model: { modelId: string; upstreamId: string },
  plan: boolean,
): boolean {
  const allowed = allowedModels ?? [];
  if (allowed.length === 0) return !plan;
  return allowed.includes(model.modelId) || (!plan && allowed.includes(model.upstreamId));
}
