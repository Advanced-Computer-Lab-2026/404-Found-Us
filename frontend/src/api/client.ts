// In local development, Vite proxies this path to the backend. Keeping requests
// same-origin avoids browser CORS preflight failures while VITE_API_URL still
// supports a separately hosted API in deployed environments.
export const API_BASE_URL = import.meta.env.VITE_API_URL ?? "/api";

interface ApiIssue {
    path: string;
    message: string;
}

export class ApiError extends Error {
    status: number;
    issues?: ApiIssue[];
    code?: string;

    constructor(status: number, message: string, issues?: ApiIssue[], code?: string) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.issues = issues;
        this.code = code;
    }
}

interface RequestOptions {
    method?: "GET" | "POST" | "PATCH" | "DELETE" | "PUT";
    body?: unknown;
    timeoutMs?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const controller = new AbortController();
    const timeout = options.timeoutMs
        ? window.setTimeout(() => controller.abort(), options.timeoutMs)
        : undefined;

    let res: Response;
    try {
        res = await fetch(`${API_BASE_URL}${path}`, {
            method: options.method ?? "GET",
            credentials: "include",
            headers:
                options.body !== undefined ? { "Content-Type": "application/json" } : undefined,
            body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
            signal: controller.signal,
        });
    } catch (error) {
        if (controller.signal.aborted) {
            throw new ApiError(408, "The request timed out. Please try again.");
        }
        throw error;
    } finally {
        if (timeout !== undefined) window.clearTimeout(timeout);
    }

    const data: unknown = res.status === 204 ? null : await res.json().catch(() => null);

    if (!res.ok) {
        if (res.status === 401) {
            window.dispatchEvent(new Event("auth:unauthenticated"));
        }
        const message =
            isRecord(data) && typeof data.error === "string"
                ? data.error
                : `Request failed with status ${res.status}`;
        const issues =
            isRecord(data) && Array.isArray(data.issues) ? (data.issues as ApiIssue[]) : undefined;
        const code = isRecord(data) && typeof data.code === "string" ? data.code : undefined;
        throw new ApiError(res.status, message, issues, code);
    }

    return data as T;
}
