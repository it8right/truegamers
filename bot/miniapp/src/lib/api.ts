const API = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export type ActivateResponse = {
  ok: boolean;
  code: string;
  message: string;
  ticket?: string | null;
  reward_points?: number | null;
  status?: string | null;
};

export async function activatePromo(payload: {
  initData: string;
  code: string;
  phone_number: string;
  contact_user_id: number;
  contact_hash: string;
  device_hash?: string;
}): Promise<ActivateResponse> {
  const res = await fetch(`${API}/api/activate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `HTTP ${res.status}`);
  }
  return res.json();
}