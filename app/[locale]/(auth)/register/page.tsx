"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import {
  registerAction,
  requestRegisterCodeAction,
  verifyRegisterCodeAction,
} from "@/app/actions/auth";
import { Link } from "@/i18n/navigation";
import { TurnstileWidget } from "@/app/components/turnstile-widget";
import {
  AuthShell,
  StepIndicator,
  AuthInput,
  PasswordInput,
  AuthError,
  AuthSubmit,
  AuthNotice,
  authCodeClass,
  authLabelClass,
} from "@/app/components/auth-shell";

export default function RegisterPage() {
  const t = useTranslations("Auth");
  const tc = useTranslations("Common");
  const tt = useTranslations("Terms");

  // Step 1 (email) → step 2 (kode) → step 3 (password).
  // `proof` dan `verifiedToken` adalah token HMAC stateless dari server —
  // bukti bahwa kode sudah dikirim / email sudah terverifikasi.
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [email, setEmail] = useState("");
  const [proof, setProof] = useState("");
  const [verifiedToken, setVerifiedToken] = useState("");

  const [codeState, codeAction, codePending] = useActionState(
    async (_p: unknown, fd: FormData) => {
      const res = await requestRegisterCodeAction(fd);
      if ("ok" in res) {
        setEmail((fd.get("email") as string).toLowerCase().trim());
        setProof(res.proof);
        setStep(2);
        return null;
      }
      return res;
    },
    null as { error?: string } | null,
  );

  const [verifyState, verifyAction, verifyPending] = useActionState(
    async (_p: unknown, fd: FormData) => {
      const res = await verifyRegisterCodeAction(fd);
      if ("ok" in res) {
        setVerifiedToken(res.verifiedToken);
        setStep(3);
        return null;
      }
      return res;
    },
    null as { error?: string } | null,
  );

  const [registerState, registerFormAction, registerPending] = useActionState(
    async (_p: unknown, fd: FormData) => registerAction(fd),
    null as { error?: string } | null,
  );

  return (
    <AuthShell
      title={step === 1 ? t("registerTitle") : step === 2 ? t("codeTitle") : t("profileTitle")}
      subtitle={
        step === 1
          ? t("registerSubtitle")
          : step === 2
            ? t("codeSentNotice", { email })
            : t("verifiedNotice", { email })
      }
      footer={
        <>
          {t("hasAccount")}{" "}
          <Link href="/login">
            {t("loginLink")}
          </Link>
        </>
      }
    >
      <StepIndicator
        steps={[t("stepEmail"), t("stepCode"), t("stepPassword")]}
        current={step}
      />

      {step === 1 && (
        <form action={codeAction} className="space-y-5">
          <div>
            <label htmlFor="email" className={authLabelClass}>
              {tc("email")}
            </label>
            <AuthInput
              icon="mail"
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              placeholder={t("emailPlaceholder")}
            />
          </div>
          <TurnstileWidget className="flex flex-col items-center" />
          <AuthError message={codeState?.error} />
          <AuthSubmit pending={codePending} pendingLabel={tc("loading")} label={t("sendCodeButton")} />
        </form>
      )}

      {step === 2 && (
        <form action={verifyAction} className="space-y-5">
          <input type="hidden" name="email" value={email} />
          <input type="hidden" name="proof" value={proof} />
          <div>
            <label htmlFor="code" className={authLabelClass}>
              {t("codeLabel")}
            </label>
            <input
              id="code"
              name="code"
              type="text"
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder={t("codePlaceholder")}
              className={authCodeClass}
            />
          </div>

          {/* Spam notice — banyak email verifikasi nyasar ke Spam/Junk,
              terutama dari domain baru. */}
          <AuthNotice>
            {t.rich("spamNotice", {
              b: (chunks) => <strong>{chunks}</strong>,
            })}
          </AuthNotice>

          <AuthError message={verifyState?.error} />
          <AuthSubmit pending={verifyPending} pendingLabel={tc("loading")} label={t("verifyCodeButton")} />
          <button
            type="button"
            onClick={() => setStep(1)}
            className="w-full py-1.5 text-sm text-[#2045dc] hover:underline"
          >
            {t("changeEmail")}
          </button>
        </form>
      )}

      {step === 3 && (
        <form action={registerFormAction} className="space-y-5">
          <input type="hidden" name="email" value={email} />
          <input type="hidden" name="verifiedToken" value={verifiedToken} />
          <div>
            <label htmlFor="name" className={authLabelClass}>
              {tc("nameOptional")}
            </label>
            <AuthInput icon="user" id="name" name="name" type="text" autoComplete="name" />
          </div>
          <div>
            <label htmlFor="password" className={authLabelClass}>
              {t("stepPassword")}
            </label>
            <PasswordInput
              id="password"
              name="password"
              required
              minLength={6}
              autoComplete="new-password"
            />
          </div>
          <div>
            <label htmlFor="confirm" className={authLabelClass}>
              {t("confirmPassword")}
            </label>
            <PasswordInput
              id="confirm"
              name="confirm"
              required
              minLength={6}
              autoComplete="new-password"
            />
          </div>
          <AuthError message={registerState?.error} />
          <AuthSubmit pending={registerPending} pendingLabel={tc("loading")} label={t("registerButton")} />
        </form>
      )}

      <p className="mt-4 text-center text-xs leading-relaxed text-[#606574]">
        {tt.rich("agreeRegister", {
          link: (chunks) => (
            <Link href="/terms">
              {chunks}
            </Link>
          ),
        })}
      </p>
    </AuthShell>
  );
}
