import { apiRequest } from "./client.ts";

// One answer from POST /api/analytics/ask.
export type AnalyticsReply = {
    title: string;
    term?: string;
    summary: string;
    columns?: string[];
    rows?: (string | number)[][];
    topics?: string[]; // only when the question can't be answered (AD-2)
    metric?: string; // sent back as "previous" for a follow-up (AD-4)
    values?: Record<string, unknown>;
    queryId?: string; // the saved question, used to report the answer
};

export type PreviousQuestion = { question: string; metric: string; values: Record<string, unknown> };

export function askAnalyticsQuestion(question: string, previous?: PreviousQuestion) {
    return apiRequest<AnalyticsReply>("/analytics/ask", {
        method: "POST",
        body: { question, ...(previous ? { previous } : {}) },
        timeoutMs: 45_000, // the server waits up to 20 s per Groq attempt, 2 attempts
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
