import { getSumopodSettings } from "@/app/lib/sumopod";
import { getBscSettings } from "@/app/lib/crypto-bsc";
import { getTelegramGroupUrl } from "@/app/lib/telegram";
import { getAdmin2FASettings } from "@/app/lib/admin-2fa";
import { getBlockedEmailDomains } from "@/app/lib/email-blacklist";
import { requireAdmin } from "@/app/lib/admin-guard";
import {
  getBackupRoutingMap,
  getBackupUpstreamUrl,
  getExtraUpstreams,
  toExtraUpstreamView,
  getUpstreamPriority,
} from "@/app/lib/backup-routing";
import { ALL_KNOWN_MODEL_IDS } from "@/app/lib/providers";
import { SumopodForm } from "./sumopod-form";
import { EmailBlacklistForm } from "./email-blacklist-form";
import { BscForm } from "./bsc-form";
import { TelegramForm } from "./telegram-form";
import { Admin2FAForm } from "./admin-2fa-form";
import { FaviconUploader } from "./favicon-uploader";
import { BackupRoutingForm } from "./backup-routing-form";
import { ExtraUpstreamsForm } from "./extra-upstreams-form";
import { UpstreamPriorityForm } from "./upstream-priority-form";
import { prisma } from "@/app/lib/prisma";
import { getUserConcurrencyLimit, MAX_USER_CONCURRENCY_LIMIT } from "@/app/lib/user-concurrency";
import { UserConcurrencyForm } from "./user-concurrency-form";

export default async function AdminSettingsPage() {
  await requireAdmin();
  const [settings, bscSettings, telegramUrl, admin2FA, favicon, blockedDomains, backupRouting, backupUrl, extraUpstreams, upstreamPriority, userConcurrencyLimit, paygModels] = await Promise.all([
    getSumopodSettings(),
    getBscSettings(),
    getTelegramGroupUrl(),
    getAdmin2FASettings(),
    prisma.setting.findUnique({ where: { key: "site_favicon" }, select: { value: true } }),
    getBlockedEmailDomains(),
    getBackupRoutingMap(),
    getBackupUpstreamUrl(),
    getExtraUpstreams(),
    getUpstreamPriority(),
    getUserConcurrencyLimit(),
    prisma.aIModel.findMany({ select: { modelId: true } }),
  ]);
  const knownModels = [...new Set([...ALL_KNOWN_MODEL_IDS, ...paygModels.map((m) => m.modelId)])].sort();
  const maskedApiKey = settings.apiKey
    ? `${settings.apiKey.slice(0, 4)}${"*".repeat(Math.max(0, settings.apiKey.length - 8))}${settings.apiKey.slice(-4)}`
    : "";

  return (
    <div className="space-y-4 max-w-lg">
      <div>
        <h1 className="text-xl font-bold text-neutral-100">Pengaturan</h1>
        <p className="text-xs text-neutral-500 mt-0.5">
          Konfigurasi payment gateway & integrasi
        </p>
      </div>
      <UserConcurrencyForm initialLimit={userConcurrencyLimit} max={MAX_USER_CONCURRENCY_LIMIT} />
      <FaviconUploader currentImage={favicon?.value ?? null} />
      <Admin2FAForm
        initial={{
          enabled: admin2FA.enabled,
          question: admin2FA.question,
          answerSet: !!admin2FA.answerHash,
        }}
      />
      <SumopodForm
        initial={{
          apiKeyMasked: maskedApiKey,
          apiKeySet: !!settings.apiKey,
          webhookTokenSet: !!settings.webhookToken,
          webhookSecretSet: !!settings.webhookSecret,
        }}
      />
      <BscForm
        initial={{
          walletAddress: bscSettings.walletAddress,
          rpcUrl: bscSettings.rpcUrl,
          confirmations: bscSettings.confirmations,
          isConfigured: !!bscSettings.walletAddress,
        }}
      />
      <EmailBlacklistForm initial={{ domains: blockedDomains }} />
      <TelegramForm initialUrl={telegramUrl} />
      <div id="routing-payg" className="scroll-mt-20">
        <BackupRoutingForm
          initialMap={backupRouting.map}
          initialSource={backupRouting.source}
          initialUrl={backupUrl.url}
          initialUrlSource={backupUrl.source}
          knownModels={knownModels}
        />
      </div>
      <ExtraUpstreamsForm
        initialUpstreams={extraUpstreams.map(toExtraUpstreamView)}
        knownModels={knownModels}
      />
      {/* key: remount saat daftar/nama upstream berubah (setelah router.refresh). */}
      <UpstreamPriorityForm
        key={upstreamPriority.map((u) => `${u.id}:${u.name}:${u.enabled}:${u.modelCount}`).join("|")}
        initialItems={upstreamPriority}
      />
    </div>
  );
}
