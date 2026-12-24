"use client";

import { useEffect, useState } from "react";

/**
 * Tombol lengket di bawah layar HP. Hanya muncul setelah pengunjung
 * menggulir melewati pilihan cara bayar, supaya ada jalan cepat kembali.
 */
export function MobilePackageCta({ label }: { label: string }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const target = document.getElementById("cara-bayar");
    if (!target || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => setShow(!entry.isIntersecting && entry.boundingClientRect.top < 0),
      { threshold: 0 },
    );
    io.observe(target);
    return () => io.disconnect();
  }, []);

  return (
    <div aria-hidden={!show}
      className={`fixed inset-x-0 bottom-0 z-40 border-t bg-white px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] transition-transform duration-300 sm:hidden ${
        show ? "translate-y-0" : "pointer-events-none translate-y-full"
      }`}>
      <a href="#cara-bayar" tabIndex={show ? 0 : -1}
        className="flex min-h-12 w-full items-center justify-center rounded-xl bg-accent px-5 text-base font-semibold text-white">
        {label}
      </a>
    </div>
  );
}
