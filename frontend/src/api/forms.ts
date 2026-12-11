import type { AnswerValue, FormInput, FormQuestion, PublishOptions } from "@404-found-us/shared";
import { API_BASE_URL, ApiError, apiRequest } from "./client.ts";

export type FormStatus = "Draft" | "Published" | "Closed";

export interface Form extends FormInput {
    id: string;
    publicId: string;
    status: FormStatus;
    updatedAt: string;
    /** Sent when one form is opened. */
    ownerRole?: string;
    /** Included in the editor and after saving. */
    responseCount?: number;
}

export function listForms(): Promise<{ forms: Form[] }> {
    return apiRequest("/forms");
}

export function getForm(id: string): Promise<{ form: Form }> {
    return apiRequest(`/forms/${encodeURIComponent(id)}`);
}

export function createForm(input: FormInput): Promise<{ form: Form }> {
    return apiRequest("/forms", { method: "POST", body: input });
}

export function updateForm(id: string, input: FormInput): Promise<{ form: Form }> {
    return apiRequest(`/forms/${encodeURIComponent(id)}`, { method: "PUT", body: input });
}

export function deleteForm(id: string): Promise<void> {
    return apiRequest(`/forms/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export function getAudienceSummary(id: string): Promise<{ count: number; problem: string | null }> {
    return apiRequest(`/forms/${encodeURIComponent(id)}/audience`);
}

export function publishForm(id: string, options: PublishOptions): Promise<{ form: Form }> {
    return apiRequest(`/forms/${encodeURIComponent(id)}/publish`, {
        method: "POST",
        body: options,
    });
}

export function closeForm(id: string): Promise<{ form: Form }> {
    return apiRequest(`/forms/${encodeURIComponent(id)}/close`, { method: "POST" });
}

/** A shared form as the person answering it sees it. */
export interface RespondForm {
    form: {
        title: string;
        description: string;
        questions: FormQuestion[];
        closesAt: string | null;
        closed: boolean;
        allowEdit: boolean;
        allowMultiple: boolean;
        structureVersion: number;
        rewardPoints?: number;
    };
    respondent: {
        fullName: string;
        email: string;
        role: string;
        studentId?: string;
        major?: string;
        semester?: number;
    };
    response: { id: string; answers: Record<string, AnswerValue> } | null;
    /** Names of the files this person has uploaded to the form, by file id. */
    files: Record<string, string>;
    team: {
        /** Set when this person is in a team someone else submits for. */
        joined: { id: string; leaderName: string } | null;
        invitations: { id: string; leaderName: string }[];
        /** The people this person invited. */
        members: { studentId: string; fullName: string; status: string }[];
    };
    /** A creator looking at a form they are not part of the audience of. */
    preview: boolean;
    rewards?: { eligible: boolean; awardedPoints: number };
}

export function getRespondForm(publicId: string): Promise<RespondForm> {
    return apiRequest(`/respond/${encodeURIComponent(publicId)}`);
}

/** Sends a new response, or replaces `responseId` when editing one. */
export function submitResponse(
    publicId: string,
    answers: Record<string, AnswerValue>,
    responseId?: string,
    structureVersion?: number,
): Promise<{ response: { id: string } }> {
    const base = `/respond/${encodeURIComponent(publicId)}`;
    return apiRequest(responseId ? `${base}/responses/${encodeURIComponent(responseId)}` : base, {
        method: responseId ? "PUT" : "POST",
        body: { answers, structureVersion },
    });
}

export function replyToInvitation(publicId: string, id: string, accept: boolean): Promise<void> {
    return apiRequest(
        `/respond/${encodeURIComponent(publicId)}/invitations/${encodeURIComponent(id)}`,
        { method: "POST", body: { accept } },
    );
}

export function fileUrl(publicId: string, fileId: string): string {
    return `${API_BASE_URL}/respond/${encodeURIComponent(publicId)}/files/${encodeURIComponent(fileId)}`;
}

// A file goes as multipart, which apiRequest (JSON only) does not send.
export async function uploadFile(
    publicId: string,
    questionId: string,
    file: File,
): Promise<{ id: string; name: string }> {
    const body = new FormData();
    body.append("file", file);
    const res = await fetch(
        `${API_BASE_URL}/respond/${encodeURIComponent(publicId)}/files/${encodeURIComponent(questionId)}`,
        { method: "POST", credentials: "include", body },
    );
    const data = (await res.json().catch(() => null)) as {
        file?: { id: string; name: string };
        error?: string;
    } | null;
    if (!res.ok || !data?.file) {
        if (res.status === 401) window.dispatchEvent(new Event("auth:unauthenticated"));
        throw new ApiError(res.status, data?.error ?? "The file could not be uploaded");
    }
    return data.file;
}

export interface FormTemplate {
    id: string;
    title: string;
    description: string;
    questions: FormQuestion[];
    allowEdit: boolean;
    allowMultiple: boolean;
}

export function listTemplates(): Promise<{ templates: FormTemplate[] }> {
    return apiRequest("/form-templates");
}

export function saveTemplate(input: FormInput): Promise<{ template: FormTemplate }> {
    return apiRequest("/form-templates", { method: "POST", body: input });
}

export function deleteTemplate(id: string): Promise<void> {
    return apiRequest(`/form-templates/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export interface FormResultResponse {
    id: string;
    respondent: RespondForm["respondent"];
    answers: Record<string, AnswerValue>;
    submittedAt: string;
    updatedAt: string;
    team: RespondForm["team"]["members"];
}

export interface FormResults {
    form: { title: string; publicId: string; status: FormStatus; questions: FormQuestion[] };
    audienceCount: number;
    responses: FormResultResponse[];
    files: Record<string, string>;
    /** People in the audience who have not answered. */
    waiting: { id: string; fullName: string; email: string; studentId?: string }[];
}

export function getResults(id: string): Promise<FormResults> {
    return apiRequest(`/forms/${encodeURIComponent(id)}/results`);
}

export function exportUrl(id: string): string {
    return `${API_BASE_URL}/forms/${encodeURIComponent(id)}/export.csv`;
}
