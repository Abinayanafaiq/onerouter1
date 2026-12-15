function isPrice(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) &&
    value >= 0 && value < 100_000_000 && Number(value.toFixed(4)) === value;
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export function parsePaygModel(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { error: "Data model tidak valid." };
  }

  const body = input as Record<string, unknown>;
  const modelId = text(body.modelId);
  const name = text(body.name);
  const provider = text(body.provider);
  if (!modelId || !name || !provider) {
    return { error: "Isi ID publik, nama model, dan penyedia." };
  }
  for (const field of ["masterId", "description", "contextWindow"]) {
    if (body[field] != null && typeof body[field] !== "string") {
      return { error: "ID master, deskripsi, dan jendela konteks harus berupa teks." };
    }
  }
  const masterId = text(body.masterId) || modelId;
  if (/\s/.test(modelId) || /\s/.test(masterId)) {
    return { error: "ID publik dan ID master tidak boleh mengandung spasi." };
  }
  if (modelId in Object.prototype || modelId === "." || modelId === ".." || modelId.includes("%")) {
    return { error: "ID publik tidak dapat digunakan untuk routing model." };
  }

  const { inputPricePerMillion, outputPricePerMillion } = body;
  const cachedInputPricePerMillion = body.cachedInputPricePerMillion ?? null;
  if (!isPrice(inputPricePerMillion) || !isPrice(outputPricePerMillion) ||
      (cachedInputPricePerMillion !== null && !isPrice(cachedInputPricePerMillion))) {
    return { error: "Isi harga antara Rp0 dan Rp99.999.999,9999 dengan maksimal 4 angka desimal." };
  }

  const { sort = 0, enabled = false, supportsText = true, supportsImages = false,
    supportsStreaming = true, maintenanceMode = false } = body;
  if (typeof sort !== "number" || !Number.isInteger(sort) || sort < -2147483648 || sort > 2147483647) {
    return { error: "Urutan harus berupa bilangan bulat yang valid." };
  }
  if (typeof enabled !== "boolean" || typeof maintenanceMode !== "boolean" ||
      typeof supportsText !== "boolean" || typeof supportsImages !== "boolean" ||
      typeof supportsStreaming !== "boolean") {
    return { error: "Pilihan status atau kemampuan model tidak valid." };
  }
  return {
    data: {
      name, provider, modelId, masterId, sort, enabled, maintenanceMode,
      description: text(body.description) || null,
      contextWindow: text(body.contextWindow) || null,
      supportsText, supportsImages, supportsStreaming,
      inputPricePerMillion, cachedInputPricePerMillion, outputPricePerMillion,
    },
  };
}
