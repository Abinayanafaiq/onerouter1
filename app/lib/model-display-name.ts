const WORDS: Record<string, string> = {
  deepseek: "DeepSeek", minimax: "MiniMax", glm: "GLM", gpt: "GPT", oss: "OSS",
};

/**
 * Nama model untuk ditampilkan. Nama dari admin selalu dipakai apa adanya;
 * hanya nama yang masih sama dengan model ID yang dirapikan.
 * "qwen/qwen4-35b-abliterated" menjadi "Qwen4 35B Abliterated".
 */
export function modelDisplayName(model: { name: string; modelId: string }): string {
  const name = model.name.trim();
  if (name && name !== model.modelId) return name;
  return model.modelId
    .slice(model.modelId.lastIndexOf("/") + 1)
    .split(/[-:_\s]+/)
    .filter(Boolean)
    .map((word) => WORDS[word.toLowerCase()]
      ?? (/^\d+[a-z]$/i.test(word) ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ");
}
