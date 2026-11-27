// Thin fetch wrapper that normalises every failure into an ApiError.

export class ApiError extends Error {
  constructor(message, { status = 0, code = "network_error", fields = null } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export async function request(path, { method = "GET", body, signal, timeout = 15000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort("timeout"), timeout);
  const onAbort = () => controller.abort("cancelled");
  signal?.addEventListener("abort", onAbort);
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: body ? { "Content-Type": "application/json", Accept: "application/json" } : { Accept: "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
      credentials: "same-origin",
    });
  } catch (err) {
    if (signal?.aborted) throw new ApiError("Request cancelled.", { code: "cancelled" });
    if (controller.signal.aborted) throw new ApiError("The server took too long to respond. Please try again.", { code: "timeout" });
    throw new ApiError("We couldn't reach the server. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }

  let payload = null;
  try { payload = await res.json(); } catch { /* non-JSON error page */ }
  if (!res.ok || !payload?.ok) {
    const err = payload?.error || {};
    throw new ApiError(err.message || `Unexpected server response (${res.status}).`, {
      status: res.status, code: err.code || "http_error", fields: err.fields || null,
    });
  }
  return payload.data;
}

export const predict = (vitals, signal) => request("/api/predict", { method: "POST", body: vitals, signal });
