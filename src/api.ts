export class ApiError extends Error {
  constructor(readonly status: number, readonly code?: string) {
    super("API request failed: " + status);
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const { body } = await requestWithStatus<T>(path, init);
  return body;
}

export async function requestWithStatus<T>(path: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  const response = await fetch(path, init);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const code = body && typeof body === "object" && "error" in body && typeof body.error === "string"
      ? body.error : undefined;
    throw new ApiError(response.status, code);
  }
  const body: T = await response.json();
  return { status: response.status, body };
}

export function json(method: "POST" | "PATCH", data: object): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) };
}
