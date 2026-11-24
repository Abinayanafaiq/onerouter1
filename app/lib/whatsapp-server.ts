import { prisma } from "@/app/lib/prisma";
import { normalizeWhatsApp } from "@/app/lib/whatsapp";

/**
 * Nomor WhatsApp yang sudah pernah diisi user: dari User.whatsapp, atau
 * fallback ke order terakhir yang punya nomor (data lama sebelum disimpan
 * di User). Read-only — tidak menulis apa pun ke DB.
 */
export async function getSavedWhatsApp(userId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { whatsapp: true },
  });
  const fromUser = normalizeWhatsApp(user?.whatsapp ?? null);
  if (fromUser) return fromUser;

  const lastOrder = await prisma.order.findFirst({
    where: { userId, whatsapp: { not: null } },
    orderBy: { createdAt: "desc" },
    select: { whatsapp: true },
  });
  return normalizeWhatsApp(lastOrder?.whatsapp ?? null);
}

/**
 * Tentukan nomor WhatsApp untuk order baru.
 * - Input diisi  → dinormalisasi (null bila invalid).
 * - Input kosong → pakai nomor tersimpan (null bila belum pernah ada).
 * `shouldSave` true hanya bila user mengirim nomor yang berbeda dari yang
 * tersimpan, supaya User.whatsapp tidak ditulis ulang di setiap order.
 */
export async function resolveWhatsApp(
  userId: string,
  input: unknown,
): Promise<{ whatsapp: string | null; provided: boolean; shouldSave: boolean }> {
  const saved = await getSavedWhatsApp(userId);
  if (typeof input === "string" && input.trim()) {
    const whatsapp = normalizeWhatsApp(input);
    return { whatsapp, provided: true, shouldSave: !!whatsapp && whatsapp !== saved };
  }
  return { whatsapp: saved, provided: false, shouldSave: false };
}
