import { apiRequest } from "./client.ts";

export type AnalyticsReply = {
    title: string;
    term?: string;
    summary: string;
    columns?: string[];
    rows?: (string | number)[][];
    topics?: string[];
    metric?: string;
    values?: Record<string, unknown>;
    queryId?: string; // the saved question, used to report the answer
    submissionId?: string;
    canShare?: boolean;
};

export type PreviousQuestion = { question: string; metric: string; values: Record<string, unknown> };

export function askAnalyticsQuestion(question: string, previous?: PreviousQuestion) {
    return apiRequest<AnalyticsReply>("/analytics/ask", {
        method: "POST",
        body: { question, ...(previous ? { previous } : {}) },
        timeoutMs: 45_000,
    });
}

export type ReportReason = "irrelevant" | "no-metric" | "other";

// Reports an answer as not helpful; the admin sees it in the question log.
export function reportAnalyticsAnswer(queryId: string, reason: ReportReason, comment?: string) {
    return apiRequest<{ reported: true }>(`/analytics/queries/${queryId}/report`, {
        method: "POST",
        body: { reason, ...(comment ? { comment } : {}) },
    });
}

export type AnalyticsShareRecipient = {
    id: string;
    name: string;
    email: string;
    role: string;
};

export function findAnalyticsShareRecipients(submissionId: string, search: string) {
    const params = new URLSearchParams({ submissionId, ...(search ? { search } : {}) });
    return apiRequest<{ recipients: AnalyticsShareRecipient[] }>(`/analytics/shares/recipients?${params}`);
}

export function createAnalyticsShare(submissionId: string, recipientId: string) {
    return apiRequest<{ id: string }>("/analytics/shares", {
        method: "POST",
        body: { submissionId, recipientId },
    });
}

export type SharedAnalyticsAnswer = Pick<AnalyticsReply, "title" | "term" | "summary"> & {
    question: string;
    createdAt: string;
    columns: string[];
    rows: (string | number)[][];
};

export function getAnalyticsShare(id: string) {
    return apiRequest<SharedAnalyticsAnswer>(`/analytics/shares/${encodeURIComponent(id)}`);
}
