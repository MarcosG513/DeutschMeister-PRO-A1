/**
 * decisionClient.js - Cliente stateless de Gemini Decision 1 (POST /v1beta/decisions)
 * DeutschMeister PRO A1-B1 (Node 22 ESM, 100 % Paid Tier, 0 PII en logs)
 *
 * Reutiliza el pool Paid Tier y el Circuit Breaker de ./geminiClient.js sin modificarlo.
 * - Solo llaves Paid (PAID_1, PAID_2) — 0 uso de Free Tier por RGPD.
 * - Timeout estricto via AbortController (default 3500 ms).
 * - HTTP 400 (filtro de seguridad / content blocked): JAMAS abre el Circuit Breaker; fail-open limpio.
 * - HTTP 429/503/401/402/403: registra cooldown en Circuit Breaker y rota a la siguiente llave Paid.
 * - Apagable instantaneamente mediante ENABLE_DECISION_ROUTER=false.
 */

import {
  buildKeyPool,
  filterAvailablePoolKeys,
  isQuotaOrBillingError,
  recordPoolKeyFailure
} from "./geminiClient.js";

export const DECISIONS_API_URL = "https://generativelanguage.googleapis.com/v1beta/decisions";
export const DECISION_MODEL = "gemini-decision-1";
export const DEFAULT_DECISION_TIMEOUT_MS = 3500;

let paidDecisionKeyCursor = 0;

/**
 * Determina si el router de decisiones esta habilitado (activo por defecto salvo "false").
 */
export function isDecisionRouterEnabled(env = process.env) {
  const raw = env?.ENABLE_DECISION_ROUTER;
  if (raw === undefined || raw === null || raw === "") return true;
  return String(raw).trim().toLowerCase() !== "false";
}

/**
 * Construye y rota (round-robin) exclusivamente llaves Paid Tier (isPaid === true).
 */
export function getRotatedPaidKeys(keysConfig = {}, explicitPaidKeys = null) {
  const sourcePool = Array.isArray(explicitPaidKeys)
    ? explicitPaidKeys.filter(
        (item) =>
          item &&
          item.isPaid === true &&
          typeof item.key === "string" &&
          item.key.trim().length > 10
      )
    : buildKeyPool(keysConfig).filter((item) => item && item.isPaid === true);

  if (sourcePool.length <= 1) return sourcePool;
  const startIdx = paidDecisionKeyCursor % sourcePool.length;
  paidDecisionKeyCursor = (paidDecisionKeyCursor + 1) % sourcePool.length;
  return [...sourcePool.slice(startIdx), ...sourcePool.slice(0, startIdx)];
}

/**
 * Ejecuta una consulta batch sobre POST /v1beta/decisions (0 tokens de salida).
 * Nunca registra contenido del estudiante ni PII en logs; siempre retorna un objeto fail-open seguro.
 */
export async function callGeminiDecisions({
  input,
  questions,
  module = "unknown",
  keys = {},
  paidKeys = null,
  timeoutMs = DEFAULT_DECISION_TIMEOUT_MS,
  env = process.env,
  fetchImpl = globalThis.fetch,
  filterKeysImpl = filterAvailablePoolKeys,
  recordFailureImpl = recordPoolKeyFailure,
  logger = console
} = {}) {
  if (!isDecisionRouterEnabled(env)) {
    return {
      ok: false,
      reason: "disabled",
      decisions: null,
      status: null,
      latencyMs: 0
    };
  }

  const hasValidInput =
    (typeof input === "string" && input.trim().length > 0) ||
    (Array.isArray(input) && input.length > 0);
  const hasValidQuestions =
    questions && typeof questions === "object" && Object.keys(questions).length > 0;

  if (!hasValidInput || !hasValidQuestions || typeof fetchImpl !== "function") {
    return {
      ok: false,
      reason: "invalid_request",
      decisions: null,
      status: null,
      latencyMs: 0
    };
  }

  const rotatedKeys = getRotatedPaidKeys(keys, paidKeys);
  const availableKeys = filterKeysImpl(rotatedKeys);

  if (availableKeys.length === 0) {
    logger?.warn?.(
      "[DecisionRouter]",
      JSON.stringify({ module, status: null, latencyMs: 0, reason: "no_available_paid_keys" })
    );
    return {
      ok: false,
      reason: "no_available_paid_keys",
      decisions: null,
      status: null,
      latencyMs: 0
    };
  }

  let lastStatus = null;
  let lastLatencyMs = 0;

  for (const keyItem of availableKeys) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const t0 = Date.now();

    try {
      const response = await fetchImpl(DECISIONS_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": keyItem.key
        },
        body: JSON.stringify({
          model: DECISION_MODEL,
          input,
          questions
        }),
        signal: controller.signal
      });

      const latencyMs = Date.now() - t0;
      lastStatus = response.status;
      lastLatencyMs = latencyMs;

      if (response.status === 200) {
        const parsed = await response.json();
        if (parsed && typeof parsed.answers === "object" && parsed.answers !== null) {
          logger?.log?.(
            "[DecisionRouter]",
            JSON.stringify({ module, status: 200, latencyMs, reason: "ok" })
          );
          return {
            ok: true,
            reason: "ok",
            decisions: parsed.answers,
            status: 200,
            latencyMs,
            usedKeyId: keyItem.id
          };
        }
        logger?.warn?.(
          "[DecisionRouter]",
          JSON.stringify({ module, status: 200, latencyMs, reason: "malformed_response" })
        );
        return {
          ok: false,
          reason: "malformed_response",
          decisions: null,
          status: 200,
          latencyMs
        };
      }

      // HTTP 400 (safety / content blocked): 0 tokens facturados, JAMAS abrir Circuit Breaker
      if (response.status === 400) {
        logger?.warn?.(
          "[DecisionRouter]",
          JSON.stringify({ module, status: 400, latencyMs, reason: "safety_400" })
        );
        return {
          ok: false,
          reason: "safety_400",
          decisions: null,
          status: 400,
          latencyMs
        };
      }

      const httpError = new Error(`Decisions API HTTP ${response.status}`);
      httpError.status = response.status;

      if (isQuotaOrBillingError(httpError)) {
        recordFailureImpl(keyItem.id, httpError);
        logger?.warn?.(
          "[DecisionRouter]",
          JSON.stringify({ module, status: response.status, latencyMs, reason: "key_failover" })
        );
        continue;
      }

      logger?.warn?.(
        "[DecisionRouter]",
        JSON.stringify({ module, status: response.status, latencyMs, reason: "http_error" })
      );
      return {
        ok: false,
        reason: "http_error",
        decisions: null,
        status: response.status,
        latencyMs
      };
    } catch {
      const latencyMs = Date.now() - t0;
      logger?.warn?.(
        "[DecisionRouter]",
        JSON.stringify({
          module,
          status: null,
          latencyMs,
          reason: "timeout_or_network"
        })
      );
      return {
        ok: false,
        reason: "timeout_or_network",
        decisions: null,
        status: null,
        latencyMs
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    ok: false,
    reason: "pool_exhausted",
    decisions: null,
    status: lastStatus,
    latencyMs: lastLatencyMs
  };
}
