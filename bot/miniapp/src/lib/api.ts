const API = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export type SessionResponse = {
  ok: boolean;
  tg_id: number;
  start_param?: string | null;
  username?: string | null;
  registered: boolean;
  phone_masked?: string | null;
  is_admin?: boolean;
};

export type ClaimItem = {
  ticket: string;
  reward_points: number;
  status: string;
  created_at?: string | null;
};

export type ActivateResponse = {
  ok: boolean;
  code: string;
  message: string;
  ticket?: string | null;
  reward_points?: number | null;
  status?: string | null;
};

export type AdminClaim = {
  ticket: string;
  phone: string;
  tg_id: number;
  reward_points: number;
  code: string;
  status: string;
};

export type AdminPromo = {
  code: string;
  reward_points: number;
  used_count: number;
  max_uses: number;
  active: boolean;
};

export type AdminSearch = {
  ok: boolean;
  found: boolean;
  tg_id?: number | null;
  phone?: string | null;
  phone_masked?: string | null;
  username?: string | null;
  banned: boolean;
  claims: { ticket: string; reward_points: number; status: string }[];
};

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const detail = err.detail;
    throw new Error(typeof detail === "string" ? detail : `HTTP ${res.status}`);
  }
  return res.json();
}

export function loadSession(initData: string): Promise<SessionResponse> {
  return postJson("/api/session", { initData });
}

export type GuardChallenge = {
  ok: boolean;
  token: string;
  svg: string;
  ttl: number;
};

export type GuardPayload = {
  guardToken: string;
  guardAnswer: string;
  honeypot: string;
};

export function loadGuard(initData: string): Promise<GuardChallenge> {
  return postJson("/api/guard", { initData });
}

export function registerPhone(
  initData: string,
  phone: string,
  acceptedRules: boolean,
  deviceHash: string,
  guard: GuardPayload,
): Promise<SessionResponse> {
  return postJson("/api/register", { initData, phone, acceptedRules, deviceHash, ...guard });
}

export function loadOffer(initData: string, code: string): Promise<{
  ok: boolean;
  reward_points?: number | null;
  available: boolean;
  message?: string | null;
}> {
  return postJson("/api/offer", { initData, code });
}

export function loadClaims(initData: string): Promise<{ ok: boolean; items: ClaimItem[] }> {
  return postJson("/api/claims", { initData });
}

export function requestRecovery(initData: string, guard: GuardPayload): Promise<{ ok: boolean; message: string }> {
  return postJson("/api/recover", { initData, ...guard });
}

export function activatePromo(payload: {
  initData: string;
  code: string;
  device_hash?: string;
  guardToken: string;
  guardAnswer: string;
  honeypot: string;
}): Promise<ActivateResponse> {
  return postJson("/api/activate", payload);
}

export function adminClaims(initData: string): Promise<{ ok: boolean; items: AdminClaim[] }> {
  return postJson("/api/admin/claims", { initData });
}

export function adminCredit(initData: string, ticket: string): Promise<{ ok: boolean }> {
  return postJson("/api/admin/claims/credit", { initData, ticket });
}

export function adminReject(initData: string, ticket: string): Promise<{ ok: boolean }> {
  return postJson("/api/admin/claims/reject", { initData, ticket });
}

export function adminSearch(initData: string, query: string): Promise<AdminSearch> {
  return postJson("/api/admin/search", { initData, query });
}

export function adminBans(initData: string): Promise<{ ok: boolean; items: { phone: string; reason?: string | null }[] }> {
  return postJson("/api/admin/bans", { initData });
}

export function adminBanAdd(initData: string, phone: string, reason?: string): Promise<{ ok: boolean }> {
  return postJson("/api/admin/bans/add", { initData, phone, reason });
}

export function adminBanRemove(initData: string, phone: string): Promise<{ ok: boolean }> {
  return postJson("/api/admin/bans/remove", { initData, phone });
}

export function adminPromos(initData: string): Promise<{ ok: boolean; items: AdminPromo[] }> {
  return postJson("/api/admin/promos", { initData });
}

export function adminPromoToggle(initData: string, code: string, active: boolean): Promise<{ ok: boolean }> {
  return postJson("/api/admin/promos/toggle", { initData, code, active });
}

export function adminPromoCreate(
  initData: string,
  payload: {
    code?: string;
    max_uses: number;
    reward_points: number;
    ttl_hours?: number | null;
    require_channel: boolean;
    only_new: boolean;
    strict_accounts: boolean;
  },
): Promise<{ ok: boolean; code: string }> {
  return postJson("/api/admin/promos/create", { initData, ...payload });
}

export function adminPromoPost(initData: string, code: string): Promise<{ ok: boolean }> {
  return postJson("/api/admin/promos/post", { initData, code });
}

export type AdminRecovery = {
  id: number;
  tg_id: number;
  phone?: string | null;
  username?: string | null;
};

export function adminRecoveries(initData: string): Promise<{ ok: boolean; items: AdminRecovery[] }> {
  return postJson("/api/admin/recoveries", { initData });
}

export function adminRecoveryResolve(
  initData: string,
  request_id: number,
  approve: boolean,
): Promise<{ ok: boolean }> {
  return postJson("/api/admin/recoveries/resolve", { initData, request_id, approve });
}
