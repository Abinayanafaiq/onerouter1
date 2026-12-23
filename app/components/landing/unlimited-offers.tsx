import { Link } from "@/i18n/navigation";
import { totalSlots, type UnlimitedOffer } from "@/app/lib/unlimited-offers";

const MAX_ROWS = 4;
const rupiah = (price: number, isEn: boolean) => "Rp" + price.toLocaleString(isEn ? "en-US" : "id-ID");
const slotLabel = (n: number, isEn: boolean) => (isEn ? `${n} ${n === 1 ? "slot" : "slots"}` : `${n} slot`);

/** Pita tipis di atas hero, menuju bagian #unlimited. */
export function UnlimitedStrip({ offers, isEn }: { offers: UnlimitedOffer[]; isEn: boolean }) {
  if (!offers.length) return null;
  const slots = slotLabel(totalSlots(offers), isEn);
  return (
    <a
      href="#unlimited"
      className="lp-invert group relative z-[1] flex min-h-11 items-center justify-center gap-3 px-4 py-2.5 text-[13px] transition-colors hover:bg-[var(--lp-green)] hover:text-black focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-[var(--lp-green)] sm:text-sm"
    >
      <span aria-hidden className="lp-live h-2 w-2 shrink-0 bg-[var(--lp-green)] group-hover:bg-black" />
      <span>
        {isEn ? `${slots} open on Unlimited plans, from ` : `${slots} Plan Unlimited tersedia, mulai `}
        {rupiah(offers[0].price, isEn)}
      </span>
      <span aria-hidden className="lp-caret" />
    </a>
  );
}

/** Daftar slot Unlimited di landing. Tidak dirender sama sekali saat habis. */
export function UnlimitedOffers({ offers, isEn }: { offers: UnlimitedOffer[]; isEn: boolean }) {
  if (!offers.length) return null;
  return (
    <section id="unlimited" className="lp-invert landing-section scroll-mt-16 px-4 py-16 sm:px-8 sm:py-24 lg:px-10">
      <div className="grid gap-10 lg:grid-cols-12 lg:gap-8">
        <div className="lg:col-span-5">
          <p className="lp-eyebrow">{isEn ? "Unlimited plans" : "Plan Unlimited"}</p>
          <h2 className="lp-display mt-5 text-[2.4rem] sm:text-[3.5rem]">
            {isEn ? "Unlimited tokens." : "Token sepuasnya."}{" "}
            <span className="block text-[var(--lp-green)]">
              {isEn ? `${slotLabel(totalSlots(offers), isEn)} open.` : `${slotLabel(totalSlots(offers), isEn)} tersedia.`}
            </span>
          </h2>
          <p className="mt-5 max-w-sm text-[15px] leading-relaxed text-muted-foreground sm:text-[17px]">
            {isEn
              ? "Pay once and use it freely until your plan ends. No token quota, no automatic renewal."
              : "Bayar sekali, pakai bebas sampai masa aktif habis. Tanpa kuota token, tanpa perpanjangan otomatis."}
          </p>
        </div>

        <div className="lg:col-span-7">
          <ul className="border-t">
            {offers.slice(0, MAX_ROWS).map((offer) => (
              <li key={offer.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-6 gap-y-5 border-b py-6 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
                <div className="min-w-0">
                  <h3 className="text-[18px] leading-snug tracking-tight [overflow-wrap:anywhere]">
                    {offer.title ?? `${offer.models.length} model${isEn ? "s" : ""}`}
                  </h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
                    {isEn
                      ? `${offer.limit} concurrent ${offer.limit === 1 ? "request" : "requests"}, ${offer.days === 1 ? "24 hours" : `${offer.days} days`}`
                      : `${offer.limit} request bersamaan, ${offer.days === 1 ? "24 jam" : `${offer.days} hari`}`}
                  </p>
                </div>
                <div className="text-right">
                  <p className="lp-display text-[2rem] tabular-nums">{rupiah(offer.price, isEn)}</p>
                  <p className="mt-1.5 text-[13px] text-[var(--lp-green)]">
                    {isEn ? `${slotLabel(offer.available, isEn)} left` : `Sisa ${slotLabel(offer.available, isEn)}`}
                  </p>
                </div>
                <Link href={`/checkout/${offer.id}`} className="lp-btn col-span-2 h-12 justify-between px-5 text-sm sm:col-span-1 sm:min-w-36">
                  {isEn ? "Buy plan" : "Beli plan"}
                  <span aria-hidden className="lp-caret" />
                </Link>
              </li>
            ))}
          </ul>
          {offers.length > MAX_ROWS && (
            <Link href="/dashboard/beli-plan" className="mt-5 inline-block text-[14px] underline underline-offset-4 hover:text-[var(--lp-green)]">
              {isEn ? "See all Unlimited plans" : "Lihat semua Plan Unlimited"}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
