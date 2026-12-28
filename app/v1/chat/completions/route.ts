import { mergeUsage, type UpstreamUsage } from "@/app/lib/payg";
import {
  authenticateRequest,
  resolveMasterModel,
  settleReservation,
  ensureWallet,
  estimateMinimumCost,
  planCreditReservation,
  logNonBilledUsage,
  reserveCredits,
  releaseReservation,
  isModelAllowed,
  getClientIp,
  errorResponse,
  sanitizeUpstreamError,
  sanitizeStreamErrorLine,
  describeRequestShape,
  normalizeReasoningEffort,
  dedupeReasoningFields,
  repairToolCallArguments,
  reconcileToolMessages,
  normalizeUserMessageContent,
  stripUnsupportedFields,
  fetchUpstream,
  aggregateUpstreamStream,
  withNonStreamKeepAlive,
  computeSessionHash,
  UPSTREAM_RETRY_BACKOFF_MS,
  sleep,
  type BillingInfo,
  type RequestMeta,
} from "@/app/lib/proxy-utils";
import { checkKeyAndUserRateLimit } from "@/app/lib/rate-limit";
import { trackLiveRequest, type LiveRequestContext } from "@/app/lib/live-metrics";
import { acquireUserConcurrencySlot } from "@/app/lib/user-concurrency";
import {
  MASTER_API_URL,
  MASTER_API_KEY,
} from "@/app/lib/constants";
import { applyOutputCap, billableUsage, estimateRequestTokens, outputLength } from "@/app/lib/usage-estimate";
import { resolveBackupUpstreams, isBackupFailoverStatus } from "@/app/lib/backup-routing";
import { applySafetyIdentifier } from "@/app/lib/safety-identifier";
import { logFailover } from "@/app/lib/failover-log";
import {
  getActiveMasterKeyForRequest,
  markKeyError,
  markKeySuccess,
  countEnabledMasterKeys,
  maskForKeyLog,
} from "@/app/lib/master-api-keys";
import { DsmlStreamFixer, fixDsmlInCompletion, requestHasTools } from "@/app/lib/dsml-tool-calls";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ENDPOINT = "/v1/chat/completions";

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export function POST(request: Request) {
  // Concurrent/RPM live untuk dashboard admin (in-memory, tanpa DB).
  return trackLiveRequest((live) => handlePost(request, live));
}

async function handlePost(request: Request, live: LiveRequestContext) {
  // Peek at the body only to learn whether the client wants SSE; handleChat
  // parses it again. Slow non-stream requests get keep-alive newlines so
  // reverse proxies (nginx/Cloudflare) don't time them out.
  const wantsStream = await request
    .clone()
    .json()
    .then((b: unknown) => (b as { stream?: unknown } | null)?.stream === true)
    .catch(() => false);
  const work = handleChat(request, live);
  if (wantsStream) return work;
  return withNonStreamKeepAlive(work, corsHeaders(), "[v1/chat]");
}

async function handleChat(request: Request, live: LiveRequestContext) {
  const startedAt = Date.now();
  const clientIp = getClientIp(request.headers);
  const userAgent = request.headers.get("user-agent");

  const buildMeta = (statusCode: number): RequestMeta => ({
    endpoint: ENDPOINT,
    method: "POST",
    responseTime: Date.now() - startedAt,
    statusCode,
    clientIp,
    userAgent,
  });

  console.log("[v1/chat] request received");

  // 1. Authenticate API Key
  const apiKey = await authenticateRequest(request.headers.get("authorization"), { clientIp });
  if (!apiKey) {
    console.log("[v1/chat] auth failed - invalid key");
    return errorResponse("Invalid API key or key expired", 401, "authentication_error");
  }
  console.log("[v1/chat] auth ok, keyId:", apiKey.id);
  if (apiKey.billingMode === "TOKEN_PACKAGE" || apiKey.billingMode === "UNLIMITED") {
    return errorResponse(
      "API key paket hanya dapat digunakan melalui /v1/package/chat/completions.",
      403,
      "invalid_api_key_mode",
      "package_endpoint_required",
    );
  }

  // 1b. Batas request berjalan bersamaan per user (diatur di /admin/settings).
  // Dicek sebelum rate limit supaya request yang ditolak di sini tidak
  // memakan kuota RPM. Slot dilepas otomatis saat respons selesai.
  const slot = await acquireUserConcurrencySlot(apiKey.userId, live);
  if (!slot.ok) {
    console.log(`[v1/chat] concurrency limited user=${apiKey.userId} active=${slot.active} limit=${slot.limit}`);
    return Response.json(
      {
        error: {
          message: `Too many concurrent requests. Max ${slot.limit} requests can run at the same time per account; wait for one to finish and retry.`,
          type: "rate_limit_error",
          param: null,
          code: "concurrency_limit_exceeded",
        },
      },
      { status: 429, headers: { "Retry-After": "1", ...corsHeaders() } },
    );
  }

  // 2. Rate limit (per API key + per user, checked atomically) — one generic
  // 429 shape with only Retry-After, so it does not leak which limit was hit.
  const rateLimit = checkKeyAndUserRateLimit(apiKey.id, apiKey.rateLimit, apiKey.userId, apiKey.user.rateLimit);
  if (!rateLimit.allowed) {
    console.log("[v1/chat] rate limited");
    return Response.json(
      { error: { message: "Rate limit exceeded. Too many requests.", type: "rate_limit_error", param: null, code: "rate_limit_exceeded" } },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateLimit.retryAfter),
          ...corsHeaders(),
        },
      },
    );
  }

  // 3. Parse body
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    console.log("[v1/chat] invalid JSON body");
    return errorResponse("Invalid JSON body", 400);
  }

  const model = typeof body.model === "string" ? body.model : "";
  if (!model) {
    console.log("[v1/chat] no model specified");
    return errorResponse("Model is required", 400);
  }
  console.log("[v1/chat] model:", model);

  // 4. Resolve & validate model
  const resolvedModel = await resolveMasterModel(model);
  if (!resolvedModel) {
    console.log("[v1/chat] model not supported:", model);
    return errorResponse(`Model '${model}' not supported`, 400, "invalid_request_error");
  }
  console.log("[v1/chat] resolved master model:", resolvedModel.masterId);

  if (!resolvedModel.enabled) {
    console.log("[v1/chat] model disabled:", model);
    return errorResponse(`Model '${model}' is currently disabled`, 403, "model_disabled");
  }

  if (resolvedModel.maintenanceMode) {
    console.log("[v1/chat] model in maintenance:", model);
    return errorResponse(
      `Model '${model}' is temporarily in maintenance mode. Please try again later.`,
      503,
      "model_maintenance",
    );
  }

  // 5. Enforce per-key allowed-models restriction
  if (!isModelAllowed(apiKey, resolvedModel)) {
    console.log("[v1/chat] model not allowed for key:", model);
    await logNonBilledUsage({
      userId: apiKey.userId,
      apiKeyId: apiKey.id,
      aiModelId: resolvedModel.id,
      modelLabel: resolvedModel.modelId,
      provider: resolvedModel.provider,
      status: "rejected",
      requestMeta: buildMeta(403),
    });
    return errorResponse(`Model '${model}' is not allowed for this API key`, 403, "model_not_allowed");
  }

  // 5c. Backup upstream routing: some public model IDs are served by a
  // secondary upstream with its own endpoint, key, and upstream model IDs.
  // Upstream #1 needs BACKUP_API_KEY; additional upstreams configured in
  // /admin/settings carry their own key. Unrouted models use the master upstream.
  // When several upstreams serve the same model they are tried in the admin's
  // priority order, failing over to the next one on key/quota/server errors.
  const backupUpstreams = await resolveBackupUpstreams(resolvedModel.modelId);
  const useBackupUpstream = backupUpstreams.length > 0;
  if (useBackupUpstream) {
    console.log(
      `[v1/chat] routing ${resolvedModel.modelId} -> ${backupUpstreams.map((b) => `${b.label} as ${b.upstreamModelId}`).join(" > ")}`,
    );
  }

  // 5b. Resolve master key from DB (with env fallback when zero DB keys).
  // Backup-routed models authenticate with their upstream's own key, so they
  // don't need a master key at all.
  const enabledKeyCount = await countEnabledMasterKeys();
  const usingEnvFallback = enabledKeyCount === 0 && !!MASTER_API_KEY;
  if (usingEnvFallback && !useBackupUpstream) {
    console.warn("[v1/chat] WARNING: using MASTER_API_KEY env fallback (no DB master keys configured)");
  }
  if (!useBackupUpstream && enabledKeyCount === 0 && !MASTER_API_KEY) {
    console.log("[v1/chat] no master key available (DB empty, env unset)");
    return errorResponse("API key not fully activated (no master key available)", 403, "configuration_error");
  }

  // 6. Load wallet
  const wallet = await ensureWallet(apiKey.userId);
  const balance = Number(wallet.balance);
  console.log(`[v1/chat] wallet loaded, balance: ${balance} IDR`);

  if (balance <= 0) {
    console.log("[v1/chat] insufficient balance (zero):", balance);
    await logNonBilledUsage({
      userId: apiKey.userId,
      apiKeyId: apiKey.id,
      aiModelId: resolvedModel.id,
      modelLabel: resolvedModel.modelId,
      provider: resolvedModel.provider,
      status: "rejected",
      requestMeta: buildMeta(402),
    });
    return errorResponse(
      "Insufficient credit balance.",
      402,
      "billing_error",
      "insufficient_balance",
    );
  }

  // 7. Estimate costs
  const promptTokens = estimateRequestTokens(body);
  const maxOutputTokens =
    typeof body.max_tokens === "number"
      ? body.max_tokens
      : typeof body.max_completion_tokens === "number"
        ? (body.max_completion_tokens as number)
        : 256;

  // Quick reject if balance can't even cover the minimum estimate
  const minCost = estimateMinimumCost({ resolvedModel, promptTokens, maxOutputTokens });
  if (balance < minCost) {
    console.log(`[v1/chat] insufficient balance for minimum estimate: bal=${balance} min=${minCost}`);
    await logNonBilledUsage({
      userId: apiKey.userId,
      apiKeyId: apiKey.id,
      aiModelId: resolvedModel.id,
      modelLabel: resolvedModel.modelId,
      provider: resolvedModel.provider,
      status: "rejected",
      requestMeta: buildMeta(402),
    });
    return errorResponse(
      "Insufficient credit balance.",
      402,
      "billing_error",
      "insufficient_balance",
    );
  }

  // 8. Reserve credits (atomic deduction before contacting provider)
  const { amount: maxCost, outputCap } = planCreditReservation({ resolvedModel, body, balance, promptTokens });
  console.log(`[v1/chat] estimated required balance: ${maxCost} IDR (current: ${balance} IDR)`);

  const reservation = await reserveCredits({
    userId: apiKey.userId,
    amount: maxCost,
    description: `Reservation: ${resolvedModel.modelId}`,
  });

  if (!reservation.ok) {
    console.log(`[v1/chat] reservation failed: ${reservation.error}, current balance: ${reservation.currentBalance} IDR`);
    console.log("[v1/chat] provider request BLOCKED — insufficient balance for reservation");
    await logNonBilledUsage({
      userId: apiKey.userId,
      apiKeyId: apiKey.id,
      aiModelId: resolvedModel.id,
      modelLabel: resolvedModel.modelId,
      provider: resolvedModel.provider,
      status: "rejected",
      requestMeta: buildMeta(402),
    });
    return errorResponse(
      "Insufficient credit balance.",
      402,
      "billing_error",
      "insufficient_balance",
    );
  }

  console.log(`[v1/chat] reservation successful: reserved ${reservation.reservedAmount} IDR, new balance: ${reservation.newBalance} IDR`);
  console.log("[v1/chat] provider request ALLOWED");

  // 9. Forward to upstream provider with failover
  // For backup routing, model + URL are re-set per attempt (one per upstream).
  body.model = useBackupUpstream ? backupUpstreams[0].upstreamModelId : resolvedModel.masterId;
  // Saldo tipis: batasi panjang jawaban supaya biayanya tidak melebihi saldo.
  if (outputCap !== null) {
    applyOutputCap(body, outputCap);
    console.log(`[v1/chat] output capped at ${outputCap} tokens by balance`);
  }
  const clientWantsStream = body.stream === true;
  let upstreamUrl = useBackupUpstream
    ? `${backupUpstreams[0].url}/chat/completions`
    : `${MASTER_API_URL}/chat/completions`;
  console.log("[v1/chat] forwarding to:", upstreamUrl, "client stream:", clientWantsStream);

  // WORKAROUND: the upstream origin crashes (Cloudflare 520) on NON-streaming
  // chat completions — verified across all models — while streaming works
  // fine. Always request a stream upstream; for clients that asked for a
  // regular JSON response, the SSE chunks are aggregated back into a
  // chat.completion object below (transparent to the client).
  body.stream = true;
  // Inject stream_options.include_usage so the upstream sends a usage chunk
  // at the end of the SSE stream. Without this, most OpenAI-compatible
  // providers (incl. limitrouter) never emit a `usage` field in streaming
  // mode, leaving prompt/completion tokens at 0 and triggering a full
  // refund to the user — while the operator is still charged upstream.
  // Client-sent stream_options are dropped: an unknown field in there makes
  // the upstream answer 400, and the retry below then runs without usage.
  body.stream_options = { include_usage: true };
  let streamOptionsInjected = true;
  console.log("[v1/chat] forced stream=true upstream, injected stream_options.include_usage=true");

  // Kimi K3 is a reasoning model that rejects `temperature` with HTTP 400.
  // Strip it before forwarding so clients (e.g. opencode) that always send
  // temperature don't get a generic "Permintaan tidak valid" error. Other
  // sampling params (top_p, presence/frequency_penalty) are accepted by the
  // upstream and left untouched.
  if (resolvedModel.masterId === "kimi-k3" && "temperature" in body) {
    delete body.temperature;
    console.log("[v1/chat] stripped temperature for kimi-k3 (reasoning model)");
  }

  // Same idea for reasoning_effort values the model rejects (e.g. "medium"
  // on DeepSeek V4.1): map to the nearest accepted value instead of a 400.
  const effortMapped = normalizeReasoningEffort(body, [resolvedModel.modelId, resolvedModel.masterId]);
  if (effortMapped) {
    console.log(`[v1/chat] mapped reasoning_effort ${effortMapped.from} -> ${effortMapped.to} for ${resolvedModel.modelId}`);
  }

  // History messages carrying both `reasoning` and `reasoning_content` are
  // rejected upstream as a duplicate field; keep only reasoning_content.
  const reasoningDeduped = dedupeReasoningFields(body);
  if (reasoningDeduped > 0) {
    console.log(`[v1/chat] deduped reasoning/reasoning_content on ${reasoningDeduped} message(s)`);
  }
  const toolArgsRepaired = repairToolCallArguments(body);
  if (toolArgsRepaired > 0) {
    console.log(`[v1/chat] repaired invalid tool_calls arguments on ${toolArgsRepaired} tool call(s)`);
  }
  // Unmatched tool calls / orphan tool results (interrupted calls, trimmed
  // history) are rejected upstream with 400 "tool calls and tool results do
  // not match".
  const toolPairing = reconcileToolMessages(body);
  if (toolPairing.inserted || toolPairing.dropped || toolPairing.moved) {
    console.log(
      `[v1/chat] reconciled tool messages: inserted=${toolPairing.inserted} dropped=${toolPairing.dropped} moved=${toolPairing.moved}`,
    );
  }

  // Non-OpenAI user content parts (Anthropic `image`, `input_text`, string
  // image_url, null content) are rejected upstream as an untagged-enum 400.
  const userContentFixed = normalizeUserMessageContent(body);
  if (userContentFixed > 0) {
    console.log(`[v1/chat] normalized user content on ${userContentFixed} message(s)`);
  }

  // Client extras (promptCacheKey, setCacheKey, session_id, ...) are
  // rejected upstream with 400 "Extra inputs are not permitted".
  const strippedFields = stripUnsupportedFields(body);
  if (strippedFields.length > 0) {
    console.log(`[v1/chat] stripped unsupported fields: ${strippedFields.join(", ")}`);
  }
  // Reseller attribution: models enabled by the admin carry a per-customer
  // hash as safety_identifier (must run after stripUnsupportedFields).
  if (await applySafetyIdentifier(body, apiKey.userId, [resolvedModel.modelId, resolvedModel.masterId])) {
    console.log(`[v1/chat] safety_identifier set for ${resolvedModel.modelId}`);
  }

  // Each backup upstream uses a single dedicated key (no DB rotation), so
  // there is one attempt per backup upstream, in priority order. The env
  // fallback likewise gets only one attempt.
  const MAX_ATTEMPTS = useBackupUpstream ? backupUpstreams.length : usingEnvFallback ? 1 : 3;
  let lastUpstreamStatus = 502;
  let lastUpstreamText = "";

  // Pseudonymous per-user identifier so the upstream can correlate requests
  // from the same end user (see computeSessionHash in proxy-utils).
  const sessionHash = computeSessionHash(apiKey.userId);

  try {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      let currentKey: { id: string; plaintext: string };
      const backup = useBackupUpstream ? backupUpstreams[attempt] : null;
      if (backup) {
        currentKey = { id: "backup-upstream", plaintext: backup.apiKey };
        body.model = backup.upstreamModelId;
        upstreamUrl = `${backup.url}/chat/completions`;
      } else if (usingEnvFallback) {
        currentKey = { id: "env-fallback", plaintext: MASTER_API_KEY };
      } else {
        const next = await getActiveMasterKeyForRequest();
        if (!next) {
          console.log("[v1/chat] no more usable master keys");
          break;
        }
        currentKey = next;
      }

      const maskedLog = backup
        ? backup.label
        : usingEnvFallback
          ? "env-fallback"
          : maskForKeyLog(currentKey.plaintext);
      console.log(`[v1/chat] attempt ${attempt + 1}/${MAX_ATTEMPTS} with key ${maskedLog}`);

      // A backup upstream that isn't the last candidate fails over to the
      // next one on errors (network/timeout included) instead of returning.
      const canFailover = backup !== null && attempt + 1 < MAX_ATTEMPTS;

      let upstream: Response;
      try {
        upstream = await fetchUpstream(upstreamUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${currentKey.plaintext}`,
            "x-session-hash": sessionHash,
          },
          body: JSON.stringify(body),
        });
      } catch (e) {
        if (!canFailover) throw e;
        logFailover(`[v1/chat] ${maskedLog} unreachable, failing over to next upstream: ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`);
        lastUpstreamStatus = 502;
        lastUpstreamText = e instanceof Error ? e.message : String(e);
        continue;
      }

      console.log("[v1/chat] upstream status:", upstream.status);

      // Fallback: if the upstream rejects the injected stream_options
      // (e.g. provider doesn't support include_usage and returns 400),
      // strip it and retry once on the SAME key. This is a request-shape
      // issue, not a key issue — don't burn a failover attempt for it.
      // Only trigger when the 400 is specifically about stream_options;
      // unrelated 400s (e.g. unsupported_content) must not waste a retry.
      if (upstream.status === 400 && streamOptionsInjected) {
        const probe = await upstream.text().catch(() => "");
        const probeLower = probe.toLowerCase();
        const isStreamOptionsError =
          probeLower.includes("stream_options") ||
          probeLower.includes("include_usage") ||
          probeLower.includes("stream_option");
        if (isStreamOptionsError) {
          console.warn(
            `[v1/chat] 400 stream_options rejected (key ${maskedLog}); stripping & retrying on same key. probe=${probe.slice(0, 200)}`,
          );
          delete body.stream_options;
          streamOptionsInjected = false;
          upstream = await fetchUpstream(upstreamUrl, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${currentKey.plaintext}`,
              "x-session-hash": sessionHash,
            },
            body: JSON.stringify(body),
          });
          console.log("[v1/chat] retry without stream_options, status:", upstream.status);
        } else {
          // Unrelated 400 — re-wrap so the non-retryable handler below can
          // still read the body (we already consumed it via .text() above).
          console.log(
            `[v1/chat] 400 unrelated to stream_options (probe=${probe.slice(0, 200)}); skipping fallback`,
          );
          upstream = new Response(probe, {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }
      }

      // 401/403/429 = credential/quota problem on THIS key: mark it errored so
      // the cooldown skips it and the next attempt rotates to another key.
      // 5xx = origin SERVER problem, not the key's fault: do NOT cooldown the
      // key — otherwise a single upstream blip (e.g. Cloudflare 502/520 from
      // the origin) marks every key errored and turns into a full 60s outage
      // where requests fail instantly without even trying upstream.
      const isKeyError =
        upstream.status === 401 ||
        upstream.status === 403 ||
        upstream.status === 429;
      // Backup-routed requests use a non-DB dedicated key — never mark it
      // errored; retry only by failing over to the next backup upstream.
      const isRetryable = backup
        ? canFailover && isBackupFailoverStatus(upstream.status)
        : !usingEnvFallback && (isKeyError || upstream.status >= 500);

      if (isRetryable) {
        const text = await upstream.text().catch(() => "");
        if (backup) {
          logFailover(`[v1/chat] ${maskedLog} error ${upstream.status}, failing over to next upstream: ${text.slice(0, 200)}`);
        } else if (isKeyError) {
          console.error(`[v1/chat] upstream key error: ${upstream.status}, marking key ${maskedLog} errored`);
          await markKeyError(currentKey.id, upstream.status, text.slice(0, 500));
        } else {
          console.error(`[v1/chat] upstream server error (retryable): ${upstream.status}, key ${maskedLog} kept active (origin issue, no cooldown)`);
        }
        lastUpstreamStatus = upstream.status;
        lastUpstreamText = text;
        // Brief backoff before the next attempt so we don't hammer an
        // already-struggling origin with back-to-back retries. Backup
        // failover hits a different upstream, so it goes immediately.
        if (!backup && attempt + 1 < MAX_ATTEMPTS) {
          await sleep(
            UPSTREAM_RETRY_BACKOFF_MS[
              Math.min(attempt, UPSTREAM_RETRY_BACKOFF_MS.length - 1)
            ],
          );
        }
        continue;
      }

      if (!upstream.ok) {
        const text = await upstream.text().catch(() => "");
        console.error("[v1/chat] upstream error (non-retryable):", upstream.status, text.slice(0, 500));

        await releaseReservation({
          walletId: reservation.walletId,
          reservedAmount: reservation.reservedAmount,
          description: resolvedModel.modelId,
        });
        console.log("[v1/chat] reservation released (upstream error)");

        await logNonBilledUsage({
          userId: apiKey.userId,
          apiKeyId: apiKey.id,
          aiModelId: resolvedModel.id,
          modelLabel: resolvedModel.modelId,
          provider: resolvedModel.provider,
          status: "error",
          requestMeta: buildMeta(upstream.status),
        });
        // Sanitize: never forward the upstream body to the client — it may
        // name the real provider or leak upstream billing/quota state.
        const safe = sanitizeUpstreamError(upstream.status, text);
        return errorResponse(safe.message, safe.status, safe.type, safe.code, safe.param);
      }

      if (!usingEnvFallback && !useBackupUpstream) {
        await markKeySuccess(currentKey.id);
      }

      // --- Streaming response (client asked for SSE: pass through) ---
      if (clientWantsStream && upstream.body) {
        const encoder = new TextEncoder();
        const decoder = new TextDecoder();
        const reader = upstream.body.getReader();
        let streamUsage: UpstreamUsage = {};
        let buffer = "";
        // DeepSeek can leak raw DSML tool-call markup into content; turn it
        // back into native tool_calls deltas when the client offered tools.
        const dsmlFixer = requestHasTools(body) ? new DsmlStreamFixer() : null;
        let streamedLength = 0;
        let cancelled = false;
        let failed = false;

        const stream = new ReadableStream({
          async start(controller) {
            const forward = (line: string) => {
              if (cancelled) return;
              for (const out of dsmlFixer ? dsmlFixer.transformLine(line) : [line]) {
                controller.enqueue(encoder.encode(out + "\n"));
              }
            };
            try {
              while (true) {
                const { done, value } = await reader.read();
                buffer += decoder.decode(value, { stream: !done });
                if (done && buffer) buffer += "\n";

                const lines = buffer.split("\n");
                buffer = lines.pop() || "";

                for (const line of lines) {
                  if (line.startsWith("data:")) {
                    const data = line.slice(5).trim();
                    if (data === "[DONE]") continue;
                    try {
                      const parsed = JSON.parse(data) as { usage?: UpstreamUsage; choices?: unknown; error?: unknown };
                      if (parsed.usage) streamUsage = mergeUsage(streamUsage, parsed.usage);
                      if (parsed.error) failed = true;
                      streamedLength += outputLength(parsed.choices);
                    } catch (e) {
                      // skip non-JSON chunks, but log so malformed SSE is visible
                      console.warn(
                        "[v1/chat] malformed SSE chunk skipped:",
                        data.slice(0, 200),
                        e instanceof Error ? e.message : e,
                      );
                    }
                  }
                  forward(sanitizeStreamErrorLine(line, "[v1/chat]", () => describeRequestShape(body)));
                }
                if (done) break;
              }
            } catch (e) {
              if (cancelled) return;
              failed = true;
              throw e;
            } finally {
              if (dsmlFixer && !cancelled) {
                for (const out of dsmlFixer.flush()) controller.enqueue(encoder.encode(out + "\n"));
                if (dsmlFixer.recovered > 0) {
                  console.log(`[v1/chat] converted ${dsmlFixer.recovered} leaked DSML tool call(s) to tool_calls (stream)`);
                }
              }
              // Settle the reservation against actual usage
              const billable = billableUsage({
                usage: streamUsage,
                requestTokens: promptTokens,
                outputLength: streamedLength,
                cancelled,
                failed,
              });
              if (billable.estimated) {
                console.log(`[v1/chat] no usage from upstream (client disconnected: ${cancelled}); billing estimate in=${billable.inputTokens} out=${billable.outputTokens}`);
              } else if (billable.inputTokens === 0 && billable.outputTokens === 0) {
                console.warn(
                  `[v1/chat LEAK SUSPECT] settle 0/0 tokens after ${Date.now() - startedAt}ms — operator may be charged by upstream without user billing`,
                );
              }
              const settleResult = await settleReservation({
                userId: apiKey.userId,
                apiKeyId: apiKey.id,
                walletId: reservation.walletId,
                reservedAmount: reservation.reservedAmount,
                resolvedModel,
                inputTokens: billable.inputTokens,
                cachedInputTokens: billable.cachedInputTokens,
                outputTokens: billable.outputTokens,
                requestMeta: buildMeta(200),
              });

              if (settleResult.ok) {
                console.log(`[v1/chat] final billing: cost=${settleResult.billing.totalCost} IDR, refund=${settleResult.refunded ?? 0} IDR, balance=${settleResult.billing.remainingBalance} IDR`);
                const billingComment = `: x_billing ${JSON.stringify(settleResult.billing)}\n`;
                if (!cancelled) controller.enqueue(encoder.encode(billingComment));
              } else {
                console.error("[v1/chat] settlement failed:", settleResult.error);
              }

              try {
                controller.enqueue(encoder.encode("data: [DONE]\n\n"));
                controller.close();
              } catch {
                // Controller may already be closed or errored.
              }
            }
          },
          // Client disconnected: stop the upstream generation. The pump above
          // then ends and settles what was already used.
          async cancel() {
            cancelled = true;
            await reader.cancel().catch(() => {});
          },
        });

        return new Response(stream, {
          headers: {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache",
            Connection: "keep-alive",
            ...corsHeaders(),
          },
        });
      }

      // --- Non-streaming client: aggregate upstream SSE back into JSON ---
      // (The upstream was forced to stream=true above because its origin
      // crashes with 520 on non-streaming requests.)
      const data = await aggregateUpstreamStream(upstream);
      if (!data) {
        console.error("[v1/chat] failed to aggregate upstream stream");

        // Release reservation — no valid response to bill
        await releaseReservation({
          walletId: reservation.walletId,
          reservedAmount: reservation.reservedAmount,
          description: resolvedModel.modelId,
        });
        console.log("[v1/chat] reservation released (invalid upstream stream)");

        await logNonBilledUsage({
          userId: apiKey.userId,
          apiKeyId: apiKey.id,
          aiModelId: resolvedModel.id,
          modelLabel: resolvedModel.modelId,
          provider: resolvedModel.provider,
          status: "error",
          requestMeta: buildMeta(502),
        });
        return errorResponse("Upstream returned an invalid response", 502, "api_error");
      }

      if (requestHasTools(body)) {
        const recovered = fixDsmlInCompletion(data);
        if (recovered > 0) {
          console.log(`[v1/chat] converted ${recovered} leaked DSML tool call(s) to tool_calls`);
        }
      }

      const billable = billableUsage({
        usage: data.usage ?? {},
        requestTokens: promptTokens,
        outputLength: outputLength(data.choices),
      });

      // Settle the reservation against actual usage
      if (billable.inputTokens === 0 && billable.outputTokens === 0) {
        console.warn(
          `[v1/chat LEAK SUSPECT] non-stream settle 0/0 tokens after ${Date.now() - startedAt}ms — operator may be charged by upstream without user billing`,
        );
      }
      const settleResult = await settleReservation({
        userId: apiKey.userId,
        apiKeyId: apiKey.id,
        walletId: reservation.walletId,
        reservedAmount: reservation.reservedAmount,
        resolvedModel,
        inputTokens: billable.inputTokens,
        cachedInputTokens: billable.cachedInputTokens,
        outputTokens: billable.outputTokens,
        requestMeta: buildMeta(200),
      });

      if (!settleResult.ok) {
        console.error("[v1/chat] settlement failed:", settleResult.error);
        await logNonBilledUsage({
          userId: apiKey.userId,
          apiKeyId: apiKey.id,
          aiModelId: resolvedModel.id,
          modelLabel: resolvedModel.modelId,
          provider: resolvedModel.provider,
          status: "error",
          requestMeta: buildMeta(200),
        });
      } else {
        console.log(`[v1/chat] final billing: cost=${settleResult.billing.totalCost} IDR, refund=${settleResult.refunded ?? 0} IDR, balance=${settleResult.billing.remainingBalance} IDR`);
      }

      // Attach billing info to response (custom field, OpenAI SDK ignores unknown fields)
      if (settleResult.ok) {
        (data as Record<string, unknown>).x_billing = settleResult.billing;
      }

      return Response.json(data, { headers: corsHeaders() });
    }

    // All attempts exhausted
    console.error(`[v1/chat] all ${MAX_ATTEMPTS} attempts failed, last status: ${lastUpstreamStatus}, last body: ${lastUpstreamText.slice(0, 500)}`);
    await releaseReservation({
      walletId: reservation.walletId,
      reservedAmount: reservation.reservedAmount,
      description: resolvedModel.modelId,
    });
    console.log("[v1/chat] reservation released (all attempts failed)");

    await logNonBilledUsage({
      userId: apiKey.userId,
      apiKeyId: apiKey.id,
      aiModelId: resolvedModel.id,
      modelLabel: resolvedModel.modelId,
      provider: resolvedModel.provider,
      status: "error",
      requestMeta: buildMeta(lastUpstreamStatus),
    });
    // Sanitize: never forward upstream body to the client.
    const safe = sanitizeUpstreamError(lastUpstreamStatus);
    return errorResponse(safe.message, safe.status, "api_error");
  } catch (e) {
    console.error("[v1/chat/completions] proxy error:", e);

    // Release reservation on network/transport error
    await releaseReservation({
      walletId: reservation.walletId,
      reservedAmount: reservation.reservedAmount,
      description: resolvedModel.modelId,
    });
    console.log("[v1/chat] reservation released (proxy error)");

    await logNonBilledUsage({
      userId: apiKey.userId,
      apiKeyId: apiKey.id,
      aiModelId: resolvedModel.id,
      modelLabel: resolvedModel.modelId,
      provider: resolvedModel.provider,
      status: "error",
      requestMeta: buildMeta(502),
    });
    return errorResponse("Failed to reach upstream API", 502, "api_error");
  }
}

export type { BillingInfo };
