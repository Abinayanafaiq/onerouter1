"use client";

import { useEffect, useRef } from "react";

// Warna senja yang sama dengan package-sunset.webp.
const SUNSET = [[255, 222, 173], [255, 179, 128], [240, 120, 80], [200, 66, 84], [136, 54, 116]];
const INK = "#2b1230";
const MAX_LANES = 24;
const FRAME_MS = 33;

function laneColor(position: number) {
  const at = position * (SUNSET.length - 1);
  const from = Math.min(Math.floor(at), SUNSET.length - 2);
  return `rgb(${SUNSET[from].map((c, i) => Math.round(c + (SUNSET[from + 1][i] - c) * (at - from))).join(" ")})`;
}

function drawLanes(ctx: CanvasRenderingContext2D, width: number, height: number, start: number, count: number, seconds: number) {
  const lanes = Math.min(count, MAX_LANES);
  const pitch = Math.min(height * 0.2, (height * 0.8) / lanes);
  const band = pitch * lanes;
  const from = Math.min(height - band / 2 - 2, height * 0.66);
  const to = Math.max(band / 2 + 2, height * 0.26);
  const span = width - start;
  const heightAt = (x: number) => {
    const t = Math.min(1, Math.max(0, (x - start) / span));
    return from + (to - from) * t * t * (3 - 2 * t);
  };
  ctx.clearRect(0, 0, width, height);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const thickness = pitch * 0.8;
  const size = Math.max(1.5, thickness * 0.4);
  for (let lane = 0; lane < lanes; lane++) {
    const offset = (lane + 0.5) * pitch - band / 2;
    ctx.beginPath();
    for (let x = start + thickness / 2; x <= width + thickness; x += 4) ctx.lineTo(x, heightAt(x) + offset);
    ctx.strokeStyle = laneColor((lane + 0.5) / lanes);
    ctx.lineWidth = thickness;
    ctx.stroke();

    // Token berjalan dengan jarak dan kecepatan sedikit berbeda di tiap jalur.
    const gap = size * 2.6 + ((lane * 7) % 5) * 3 + 10;
    const speed = 13 + ((lane * 5) % 7) * 2;
    ctx.fillStyle = INK;
    for (let x = start + thickness + ((seconds * speed + lane * 11) % gap); x < width + size; x += gap) {
      ctx.save();
      ctx.translate(x, heightAt(x) + offset);
      ctx.rotate(Math.atan2(heightAt(x + 1) - heightAt(x - 1), 2));
      ctx.fillRect(-size / 2, -size / 2, size, size);
      ctx.restore();
    }
  }
}

/**
 * Batas request bersamaan sebagai gambar: satu jalur token untuk setiap request
 * yang boleh berjalan bersamaan, keluar dari angkanya. Angka dan label tetap
 * teks HTML supaya terbaca pembaca layar dan tetap ada tanpa JavaScript.
 */
export function PassArt({ count, label, className = "h-28", inset = "px-5" }: {
  count: number; label: string; className?: string; inset?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const number = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = canvas.current, ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0, last = 0, visible = false;
    const draw = (now: number) => {
      const width = el.clientWidth, height = el.clientHeight;
      if (!width || !height) return;
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(width * scale), h = Math.round(height * scale);
      if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      const digits = number.current;
      drawLanes(ctx, width, height, digits ? digits.offsetLeft + digits.offsetWidth + 14 : 0, count, now / 1000);
    };
    const loop = (now: number) => {
      if (now - last >= FRAME_MS) { last = now; draw(now); }
      frame = requestAnimationFrame(loop);
    };
    // Hanya bergerak saat terlihat, dan diam jika pengguna meminta gerakan dikurangi.
    const update = () => {
      cancelAnimationFrame(frame);
      draw(last);
      if (visible && !still.matches) frame = requestAnimationFrame(loop);
    };
    const seen = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); });
    const resized = new ResizeObserver(() => draw(last));
    seen.observe(el);
    resized.observe(el);
    still.addEventListener("change", update);
    return () => {
      cancelAnimationFrame(frame);
      seen.disconnect();
      resized.disconnect();
      still.removeEventListener("change", update);
    };
  }, [count]);

  return (
    <div>
      <div className={`relative flex items-end ${inset} ${className}`}>
        <canvas ref={canvas} aria-hidden className="absolute inset-0 size-full" />
        <span ref={number} className="relative -ml-[5px] text-[84px] leading-[0.8] font-semibold tracking-[-0.07em] text-[#ffe9d2]">
          {count}
        </span>
      </div>
      <p className={`mt-3 text-[15px] font-medium text-[#ffe9d2] ${inset}`}>{label}</p>
    </div>
  );
}
