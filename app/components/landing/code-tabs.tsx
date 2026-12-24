"use client";

import { useState } from "react";

/** Baris yang perlu diganti saat pindah dari OpenAI diberi tanda "> ". */
const samples = (model: string) => [
  { label: "Python", code: `from openai import OpenAI

client = OpenAI(
>     base_url="https://9inference.cloud/v1",
>     api_key="API_KEY",
)

res = client.chat.completions.create(
    model="${model}",
    messages=[{"role": "user", "content": "Halo!"}],
)
print(res.choices[0].message.content)` },
  { label: "Node.js", code: `import OpenAI from "openai";

const client = new OpenAI({
>   baseURL: "https://9inference.cloud/v1",
>   apiKey: "API_KEY",
});

const res = await client.chat.completions.create({
  model: "${model}",
  messages: [{ role: "user", content: "Halo!" }],
});
console.log(res.choices[0].message.content);` },
  { label: "cURL", code: `> curl https://9inference.cloud/v1/chat/completions \\
>   -H "Authorization: Bearer API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "${model}",
    "messages": [{ "role": "user", "content": "Halo!" }]
  }'` },
];

export function CodeTabs({ model, isEn }: { model: string; isEn: boolean }) {
  const [active, setActive] = useState(0);
  const [copied, setCopied] = useState(false);
  const tabs = samples(model);
  const lines = tabs[active].code.split("\n").map((line) => ({
    marked: line.startsWith("> "),
    text: line.startsWith("> ") ? line.slice(2) : line,
  }));

  async function copy() {
    try {
      await navigator.clipboard.writeText(lines.map((l) => l.text).join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard diblokir browser */
    }
  }

  return (
    <div className="home-dark min-w-0 overflow-hidden rounded-3xl bg-[#0a1845] text-white">
      <div className="flex items-center gap-1 border-b border-white/15! p-2.5">
        {tabs.map((tab, i) => (
          <button key={tab.label} type="button" aria-pressed={active === i} onClick={() => setActive(i)}
            className="min-h-11 rounded-xl px-3.5 text-[15px] font-medium text-[#c5d4f7] max-[399px]:px-2 max-[399px]:text-sm hover:text-white aria-pressed:bg-white/15 aria-pressed:text-white">
            {tab.label}
          </button>
        ))}
        <button type="button" onClick={copy} aria-live="polite"
          className="ml-auto min-h-11 rounded-xl bg-white px-4 text-[15px] font-semibold text-[#0a1845] max-[399px]:px-2.5 max-[399px]:text-sm hover:bg-[#dbe8ff]">
          {copied ? (isEn ? "Copied" : "Tersalin") : isEn ? "Copy" : "Salin"}
        </button>
      </div>
      <pre className="overflow-x-auto py-5 font-mono text-[13px] leading-[1.75] sm:text-sm" tabIndex={0}>
        <code className="block w-max min-w-full">
          {lines.map((l, i) => (
            <span key={i} className={`block px-5 ${l.marked ? "bg-[#2a4fd6]" : ""}`}>{l.text || " "}</span>
          ))}
        </code>
      </pre>
    </div>
  );
}
