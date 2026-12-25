"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

type Props = {
  isEn: boolean;
  modelName: string;
  /** Tarif rupiah per 1 juta token, sama dengan tabel tarif di halaman. */
  cachePrice: number;
  inputPrice: number;
  outputPrice: number;
};

const REDUCED = "(prefers-reduced-motion: reduce)";
function subscribeReduced(onChange: () => void) {
  const mq = window.matchMedia(REDUCED);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/** Perkiraan potongan token: kata dipecah per 5 huruf, angka per 3, tanda baca satu-satu. */
const split = (text: string) => text.match(/\s*[A-Za-z]{1,5}|\s*\d{1,3}|\s*[^\sA-Za-z\d]|\s+$/g) ?? [];

/**
 * Contoh jawaban AI yang muncul token demi token, dengan biaya yang ikut naik.
 * Isinya teks tetap: tidak ada panggilan API dan tidak ada query database.
 */
export function TokenStream({ isEn, modelName, cachePrice, inputPrice, outputPrice }: Props) {
  const lang = isEn ? "en-US" : "id-ID";
  const examples = useMemo(() => {
    const rp = (n: number) => "Rp" + n.toLocaleString(lang, { maximumFractionDigits: 4 });
    return [
      {
        ask: isEn ? "Write a check for Indonesian phone numbers" : "Buat fungsi cek nomor HP Indonesia",
        answer: `import re

def cek_hp(nomor):
    pola = r"^(\\+62|0)8\\d{8,11}$"
    return bool(re.fullmatch(pola, nomor))

print(cek_hp("081234567890"))  # True`,
      },
      {
        ask: isEn ? "Write SQL for this month's top 5 products" : "Tulis SQL 5 produk terlaris bulan ini",
        answer: `SELECT p.nama, SUM(i.jumlah) AS terjual
FROM pesanan_item i
JOIN produk p ON p.id = i.produk_id
WHERE i.dibuat >= date_trunc('month', now())
GROUP BY p.nama
ORDER BY terjual DESC
LIMIT 5;`,
      },
      {
        ask: isEn ? "Explain cached input in simple words" : "Jelaskan input cache dengan bahasa sederhana",
        answer: isEn
          ? `Imagine sending the same document again and again. The part the model has already read is not processed from scratch, so it can be billed at a lower rate.

With ${modelName}, 1 million cached tokens cost ${rp(cachePrice)}. Regular input costs ${rp(inputPrice)}.`
          : `Bayangkan kamu mengirim dokumen yang sama berkali-kali. Bagian yang sudah pernah dibaca model tidak diproses dari awal, jadi tarifnya bisa lebih murah.

Di ${modelName}, 1 juta token dari cache ${rp(cachePrice)}. Input biasa ${rp(inputPrice)}.`,
      },
    ].map((e) => ({ ...e, tokens: split(e.answer) }));
  }, [isEn, lang, modelName, cachePrice, inputPrice]);

  const box = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  const [{ index, count }, setStep] = useState({ index: 0, count: 0 });
  const reduced = useSyncExternalStore(subscribeReduced, () => window.matchMedia(REDUCED).matches, () => false);

  const { tokens } = examples[index];
  const shown = reduced ? tokens.length : count;
  const streaming = shown > 0 && shown < tokens.length;
  const running = visible && !paused && !reduced;

  // Berhenti saat kotak tidak terlihat supaya tidak memakai baterai.
  useEffect(() => {
    if (!box.current) return;
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    io.observe(box.current);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!running) return;
    const done = count >= tokens.length;
    const wait = done ? 3200 : count === 0 ? 600 : 45 + ((count * 37) % 50);
    const timer = setTimeout(
      () => setStep(done ? { index: (index + 1) % examples.length, count: 0 } : { index, count: count + 1 }),
      wait,
    );
    return () => clearTimeout(timer);
  }, [running, index, count, tokens.length, examples.length]);

  const cost = "Rp" + ((shown * outputPrice) / 1_000_000).toLocaleString(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <figure ref={box} aria-label={isEn ? "Example of an AI answer streaming token by token" : "Contoh jawaban AI yang muncul token demi token"}
      className="home-dark mx-auto mt-[clamp(28px,3vw,38px)] max-w-[760px] overflow-hidden rounded-[22px] bg-[#0a1845] text-left text-white">
      <div className="flex items-start gap-3 bg-[#14265f] py-2 pr-2 pl-[22px]">
        {/* Semua contoh ditumpuk di satu sel supaya tinggi kotak tidak berubah saat berganti. */}
        <div className="grid min-w-0 flex-1 py-[11px] text-base leading-[1.4] font-medium">
          {examples.map((e, i) => (
            <p key={e.ask} className={`[grid-area:1/1] ${i === index ? "" : "invisible"}`}>{e.ask}</p>
          ))}
        </div>
        {!reduced && (
          <button type="button" onClick={() => setPaused((v) => !v)}
            aria-label={paused ? (isEn ? "Play animation" : "Putar animasi") : isEn ? "Pause animation" : "Jeda animasi"}
            className="grid size-11 shrink-0 place-items-center rounded-xl text-[#c5d4f7] transition-colors hover:bg-white/10 hover:text-white">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className="size-5">
              <path d={paused ? "M8 5.5v13l10.5-6.5z" : "M7 5.5h3.5v13H7zM13.5 5.5H17v13h-3.5z"} />
            </svg>
          </button>
        )}
      </div>
      <div aria-hidden className="grid px-[22px] py-[18px] font-mono text-[clamp(12.5px,1.3vw,15px)] leading-[1.6] [overflow-wrap:anywhere] whitespace-pre-wrap">
        {examples.map((e) => <div key={e.ask} className="invisible [grid-area:1/1]">{e.answer}</div>)}
        <div className="[grid-area:1/1]">
          {tokens.slice(0, streaming ? shown - 1 : shown).join("")}
          {streaming && <span className="rounded-[3px] bg-[#2f5bff]">{tokens[shown - 1]}</span>}
          {!reduced && <span className="mr-[-0.7em] ml-0.5 inline-block h-[1.05em] w-[0.55em] bg-[#9dbcff] align-[-0.18em]" />}
        </div>
      </div>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1 px-[22px] pb-[18px]">
        <span className="text-sm text-[#c5d4f7]">
          {isEn ? `Example answer, estimated at ${modelName} rates` : `Contoh jawaban, perkiraan dengan tarif ${modelName}`}
        </span>
        <span aria-hidden className="text-[17px] font-semibold">{shown} token{isEn && shown !== 1 ? "s" : ""}, {cost}</span>
      </figcaption>
    </figure>
  );
}
