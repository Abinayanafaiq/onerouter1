import { prisma } from "./prisma";
import { Prisma } from "@prisma/client";
import { generateApiKey } from "./apikey";
import { WALLET_TX_TYPES } from "./wallet";
import { lockPlanOwner } from "./plan-stock";
import { extendedExpiry, PLAN_EXTENSION, UNLIMITED } from "./unlimited";

export const WALLET_TOPUP_PACKAGE_ID = "wallet-topup";

export type ApproveResult =
  | { ok: true; alreadyProcessed: boolean; newBalance: number | null }
  | { ok: false; error: string };

/**
 * Atomically & idempotently approve a paid order.
 *
 * This is the single source of truth for crediting a wallet after payment.
 * Both the payment-gateway webhooks (Sumopod, Pakasir legacy) and the
 * status-polling routes call this, so the wallet is credited regardless of
 * whether the webhook is reachable.
 *
 * Idempotency: the very first statement inside the transaction is a conditional
 * `updateMany` that flips PENDING -> APPROVED and only matches once. If the
 * order was already approved (duplicate webhook, or webhook + poll racing),
 * `count` is 0 and we bail out without double-crediting.
 */
export async function approvePaidOrder(
  orderId: string,
  paymentMethodLabel: string,
): Promise<ApproveResult> {
  try {
    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order) {
      console.error(`[approvePaidOrder] order not found: ${orderId}`);
      return { ok: false, error: "Order not found" };
    }

    console.log(
      `[approvePaidOrder] processing order=${orderId} user=${order.userId} amount=${order.amount} pkg=${order.packageId} status=${order.status}`,
    );

    if (order.status === "APPROVED") {
      console.log(`[approvePaidOrder] order already approved (idempotent skip): ${orderId}`);
      return { ok: true, alreadyProcessed: true, newBalance: null };
    }
    if (order.status !== "PENDING") {
      console.error(`[approvePaidOrder] order in non-pending state ${order.status}: ${orderId}`);
      return { ok: false, error: `Order status is ${order.status}` };
    }

    const pkg = await prisma.package.findUnique({ where: { id: order.packageId } });
    if (!pkg) {
      console.error(`[approvePaidOrder] package not found: ${order.packageId}`);
      return { ok: false, error: "Package not found" };
    }

    const now = new Date();
    const isWalletTopUp = order.packageId === WALLET_TOPUP_PACKAGE_ID;
    const isPlan = pkg.productType === "UNLIMITED";
    const isExtension = order.productTypeSnapshot === PLAN_EXTENSION;
    if (isExtension
      ? !isPlan || !order.apiKeyId
      : (order.productTypeSnapshot === UNLIMITED) !== isPlan ||
        (isPlan && (order.apiKeyId || !pkg.allowedModels.length || isWalletTopUp))) {
      return { ok: false, error: "Konfigurasi plan tidak valid" };
    }
    const isTokenPackage = pkg.productType === "TOKEN_PACKAGE";
    // Renew: order yang apiKeyId-nya sudah terisi sejak dibuat adalah
    // perpanjangan key paket lama — masa aktif ditambahkan ke key yang sama
    // dan kuota DIRESET penuh (sisa kuota lama hangus), TIDAK menerbitkan
    // key baru.
    const isRenewal = !isWalletTopUp && isTokenPackage && order.apiKeyId != null;
    if (isRenewal && pkg.isPromo) {
      return { ok: false, error: "Paket promo tidak bisa diperpanjang" };
    }

    // Pre-generate API key material for package orders (outside the tx is fine;
    // it's only persisted if the tx commits). Renewal orders skip this entirely.
    const quota = order.tokenQuotaSnapshot ?? pkg.tokenQuota;
    const durationHours = order.durationHoursSnapshot ?? pkg.durationDays * 24;
    const expiresAt = new Date(now.getTime() + durationHours * 60 * 60 * 1000);
    const generated = isWalletTopUp || isRenewal || isExtension ? null : generateApiKey();

    const result = await prisma.$transaction(async (tx) => {
      // Kunci pemilik lebih dulu, sama seperti perpanjangan dan penghapusan oleh
      // admin, supaya keduanya antre dan masa aktif tidak saling menimpa.
      if (isExtension) await lockPlanOwner(tx, order.userId);

      // 1. Idempotency guard: claim the order. Only one caller can flip
      //    PENDING -> APPROVED; concurrent/duplicate calls get count === 0.
      const claim = await tx.order.updateMany({
        where: { id: order.id, status: "PENDING" },
        data: {
          status: "APPROVED",
          activatedAt: now,
          fulfilledAt: now,
          productTypeSnapshot: order.productTypeSnapshot ?? pkg.productType,
          tokenQuotaSnapshot: order.tokenQuotaSnapshot ?? pkg.tokenQuota,
          durationHoursSnapshot: order.durationHoursSnapshot ?? pkg.durationDays * 24,
        },
      });
      if (claim.count === 0) {
        console.log(`[approvePaidOrder] lost idempotency race, already claimed: ${orderId}`);
        return { alreadyProcessed: true as const, newBalance: null };
      }

      // PERPANJANG PLAN: tambah waktu di key yang sama, dihitung dari akhir masa
      // aktif. Kalau plan keburu habis sebelum dibayar, dihitung dari sekarang.
      if (isExtension && order.apiKeyId) {
        const existing = await tx.apiKey.findUnique({ where: { id: order.apiKeyId } });
        if (!existing || existing.userId !== order.userId || existing.billingMode !== UNLIMITED) {
          throw new Error("Extension target key is invalid");
        }
        const extendedTo = extendedExpiry(existing.expiresAt ?? now, durationHours, now);
        await tx.apiKey.update({
          where: { id: existing.id },
          data: {
            expiresAt: extendedTo,
            // Key plan yang sudah habis bisa dihapus pemiliknya selagi order ini
            // menunggu dibayar. Order sudah dibayar, jadi pulihkan key-nya.
            ...(existing.deletedAt ? { deletedAt: null, enabled: true, isActive: true } : {}),
          },
        });
        await tx.order.update({
          where: { id: order.id },
          data: { expiresAt: extendedTo, adminNote: `Plan diperpanjang ${durationHours} jam via ${paymentMethodLabel}` },
        });
        await tx.order.updateMany({
          where: { apiKeyId: existing.id, status: "APPROVED", productTypeSnapshot: UNLIMITED },
          data: { expiresAt: extendedTo },
        });
        return { alreadyProcessed: false as const, newBalance: null };
      }

      // Token packages grant quota only. They must never credit the PAYG wallet.
      if (isTokenPackage || isPlan) {
        // RENEW: perpanjang key lama. Lempar error di sini me-rollback
        // transaksi — order tetap PENDING dan bisa dicoba ulang.
        if (isRenewal && order.apiKeyId) {
          const existing = await tx.apiKey.findUnique({ where: { id: order.apiKeyId } });
          if (
            !existing ||
            existing.userId !== order.userId ||
            existing.billingMode !== "TOKEN_PACKAGE"
          ) {
            throw new Error("Renewal target key is invalid");
          }
          // Masa aktif ditumpuk: paket yang masih aktif diperpanjang dari
          // tanggal berakhirnya; yang sudah kedaluwarsa mulai dari sekarang.
          const base = Math.max(now.getTime(), existing.expiresAt?.getTime() ?? 0);
          const renewedExpiresAt = new Date(base + durationHours * 60 * 60 * 1000);
          // Sisa kuota lama HANGUS (tidak ditumpuk): kuota direset penuh
          // sesuai paket dan pemakaian di-nol-kan — persis seperti membeli
          // paket baru, tapi API key tetap sama.
          await tx.apiKey.update({
            where: { id: existing.id },
            data: {
              tokenQuota: quota,
              tokenUsed: 0,
              expiresAt: renewedExpiresAt,
              // Key sempat dihapus user saat order renew masih PENDING:
              // order sudah dibayar, jadi pulihkan key-nya.
              ...(existing.deletedAt
                ? { deletedAt: null, enabled: true, isActive: true }
                : {}),
            },
          });
          await tx.order.update({
            where: { id: order.id },
            data: {
              expiresAt: renewedExpiresAt,
              adminNote: `Renew paket diaktifkan via ${paymentMethodLabel} (kuota direset)`,
            },
          });
          console.log(
            `[approvePaidOrder] RENEWED key=${existing.id} order=${orderId} quota-reset=${quota.toString()} expiresAt=${renewedExpiresAt.toISOString()}`,
          );
          return { alreadyProcessed: false as const, newBalance: null };
        }

        if (generated) {
          const apiKey = await tx.apiKey.create({
            data: {
              userId: order.userId,
              key: generated.key,
              keyHash: generated.keyHash,
              prefix: generated.prefix,
              last4: generated.last4,
              masterApiKey: null,
              name: pkg.name,
              label: `${pkg.name} - ${paymentMethodLabel}`,
              enabled: true,
              tokenQuota: isPlan ? 0n : quota,
              tokenUsed: 0,
              billingMode: isPlan ? "UNLIMITED" : "TOKEN_PACKAGE",
              // Paket khusus: batasi key hanya ke model yang diizinkan paketnya.
              // Array kosong = tanpa batasan (semua model paket).
              allowedModels: pkg.allowedModels ?? [],
              expiresAt,
              isActive: true,
              lastResetDay: now,
            },
          });
          await tx.order.update({
            where: { id: order.id },
            data: {
              expiresAt,
              apiKeyId: apiKey.id,
              adminNote: `${isPlan ? "Plan Unlimited" : "Paket token"} diaktifkan via ${paymentMethodLabel}`,
            },
          });
          return { alreadyProcessed: false as const, newBalance: null };
        }
      }

      // Legacy packages retain their historical wallet-credit behavior.
      const wallet = await tx.wallet.upsert({
        where: { userId: order.userId },
        update: {},
        create: { userId: order.userId, balance: 0 },
      });
      console.log(
        `[approvePaidOrder] wallet found id=${wallet.id} currentBalance=${wallet.balance.toString()}`,
      );

      // 3. Create the WalletTransaction record (audit trail).
      const amountDecimal = new Prisma.Decimal(order.amount);
      await tx.walletTransaction.create({
        data: {
          walletId: wallet.id,
          type: WALLET_TX_TYPES.TOPUP,
          amount: amountDecimal,
          description: isWalletTopUp
            ? `Top up wallet Rp${order.amount.toLocaleString("id-ID")} via ${paymentMethodLabel}`
            : `Top up from order ${order.id} (${pkg.name}) via ${paymentMethodLabel}`,
        },
      });
      console.log(`[approvePaidOrder] amount to add=${order.amount}`);

      // 4. Increment the balance atomically.
      const updatedWallet = await tx.wallet.update({
        where: { id: wallet.id },
        data: { balance: { increment: amountDecimal } },
      });
      console.log(
        `[approvePaidOrder] updated balance=${updatedWallet.balance.toString()} (was ${wallet.balance.toString()})`,
      );

      // 5. For package orders, create the API key and attach it to the order.
      if (!isWalletTopUp && generated) {
        const apiKey = await tx.apiKey.create({
          data: {
            userId: order.userId,
            key: generated.key,
            keyHash: generated.keyHash,
            prefix: generated.prefix,
            last4: generated.last4,
            masterApiKey: null,
            name: `${pkg.name}`,
            label: `${pkg.name} - ${paymentMethodLabel}`,
            enabled: true,
             tokenQuota: quota,
             billingMode: "LEGACY",
            expiresAt,
            isActive: true,
            lastResetDay: now,
          },
        });
        await tx.order.update({
          where: { id: order.id },
          data: {
            expiresAt,
            apiKeyId: apiKey.id,
            adminNote: `Auto-approved via ${paymentMethodLabel}`,
          },
        });
      } else {
        await tx.order.update({
          where: { id: order.id },
          data: { adminNote: `Wallet top up via ${paymentMethodLabel}` },
        });
      }

      return {
        alreadyProcessed: false as const,
        newBalance: Number(updatedWallet.balance),
      };
    });

    // 6. Transaction committed.
    console.log(
      `[approvePaidOrder] transaction committed order=${orderId} alreadyProcessed=${result.alreadyProcessed} newBalance=${result.newBalance}`,
    );
    return { ok: true, ...result };
  } catch (e) {
    // Rollback is automatic on throw inside $transaction.
    console.error(`[approvePaidOrder] FAILED order=${orderId}:`, e);
    return { ok: false, error: (e as Error).message };
  }
}
