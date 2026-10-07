export const API_BASE_URL = import.meta.env.VITE_API_URL ?? "http://localhost:5000/api";

interface ApiIssue {
    path: string;
    message: string;
}

export class ApiError extends Error {
    status: number;
    issues?: ApiIssue[];

    constructor(status: number, message: string, issues?: ApiIssue[]) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.issues = issues;
    }
}

interface RequestOptions {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const res = await fetch(`${API_BASE_URL}${path}`, {
        method: options.method ?? "GET",
        credentials: "include",
        headers: options.body !== undefined ? { "Content-Type": "application/json" } : undefined,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    const data: unknown = res.status === 204 ? null : await res.json().catch(() => null);

    if (!res.ok) {
        const message =
            isRecord(data) && typeof data.error === "string"
                ? data.error
                : `Request failed with status ${res.status}`;
        const issues = isRecord(data) && Array.isArray(data.issues) ? (data.issues as ApiIssue[]) : undefined;
        throw new ApiError(res.status, message, issues);
    }

    return data as T;
}
