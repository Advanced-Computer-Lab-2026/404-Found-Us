import { apiRequest } from "./client.ts";

// Sponsor Rewards (extra feature). Students earn points from the university's
// surveys (approved on submit) and AI logs (reviewed by an Administrator), then
// spend them on sponsor vouchers. Mirrors backend/src/modules/rewards/rewards.route.ts.

export type EarnTaskType = "survey" | "ai_log";
export type SurveyQuestionKind = "rating" | "text" | "choice";
export type SubmissionStatus = "pending" | "approved" | "rejected";
export type PointsRefType = "task" | "redemption" | "adjustment";

/** Survey ratings are whole numbers in this range (RATING_MIN/MAX on the server). */
export const RATING_MIN = 1;
export const RATING_MAX = 5;

export interface Pagination {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
}

export interface SponsorSummary {
    id: string;
    name: string;
    logoUrl: string | null;
}

export interface Sponsor extends SponsorSummary {
    description: string | null;
    isActive: boolean;
}

export interface SurveyQuestion {
    id: string;
    prompt: string;
    kind: SurveyQuestionKind;
    options: string[];
}

/** A task as the admin routes return it. Tasks come from the university, not a sponsor. */
export interface RewardTask {
    form?: { id: string; publicId: string } | null;
    id: string;
    type: EarnTaskType;
    title: string;
    description: string | null;
    points: number;
    questions: SurveyQuestion[];
    startsAt: string | null;
    endsAt: string | null;
    isActive: boolean;
}

export interface MySubmission {
    id: string;
    task: string;
    status: SubmissionStatus;
    pointsAwarded: number;
    reviewNote: string | null;
    /** 1 for the first send; goes up each time a rejected AI log is sent again. */
    attempt: number;
    submittedAt: string;
}

/** A task as a student sees it: open, or closed but already submitted by them. */
export interface StudentRewardTask extends RewardTask {
    isOpen: boolean;
    mySubmission: MySubmission | null;
}

/** While a task is open it can be sent once; a rejected AI log can be sent again. */
export function canSubmit(task: StudentRewardTask): boolean {
    return task.isOpen && (task.mySubmission === null || task.mySubmission.status === "rejected");
}

/** A voucher as the admin routes return it. Codes are never sent. */
export interface Voucher {
    id: string;
    sponsor: string;
    title: string;
    description: string | null;
    costPoints: number;
    stock: number;
    expiresAt: string | null;
    isActive: boolean;
}

export interface StudentVoucher extends Omit<Voucher, "sponsor"> {
    sponsor: SponsorSummary | null;
}

export interface LedgerEntry {
    id: string;
    delta: number;
    reason: string;
    refType: PointsRefType;
    /** The task submission or redemption behind this change. */
    refId: string | null;
    date: string;
}

export interface Redemption {
    id: string;
    voucher: string;
    sponsor?: SponsorSummary | null;
    voucherTitle: string;
    code: string;
    costPoints: number;
    redeemedAt: string;
}

export interface SurveyAnswer {
    questionId: string;
    value: string | number;
}

export interface ReviewSubmission {
    id: string;
    student: { fullName: string; studentId: string | null } | null;
    task: {
        _id: string;
        title: string;
        type: EarnTaskType;
        points: number;
        formId?: string;
    } | null;
    status: SubmissionStatus;
    answers: SurveyAnswer[];
    logText: string | null;
    logUrl: string | null;
    pointsAwarded: number;
    reviewNote: string | null;
    attempt: number;
    submittedAt: string;
}

// ---------------------------------------------------------------- student

export async function getRewardTasks(): Promise<StudentRewardTask[]> {
    const data = await apiRequest<{ tasks: StudentRewardTask[] }>("/rewards/tasks");
    return data.tasks;
}

export function submitRewardTask(
    taskId: string,
    input: { answers?: SurveyAnswer[]; logText?: string; logUrl?: string },
): Promise<{ submission: MySubmission; balance: number }> {
    return apiRequest(`/rewards/tasks/${taskId}/submissions`, { method: "POST", body: input });
}

export function getPoints(
    page = 1,
    pageSize = 10,
    filters: { kind?: "earned" | "spent"; search?: string } = {},
): Promise<{ balance: number; entries: LedgerEntry[]; pagination: Pagination }> {
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (filters.kind) params.set("kind", filters.kind);
    if (filters.search?.trim()) params.set("search", filters.search.trim());
    return apiRequest(`/rewards/points?${params.toString()}`);
}

export async function getVouchers(): Promise<StudentVoucher[]> {
    const data = await apiRequest<{ vouchers: StudentVoucher[] }>("/rewards/vouchers");
    return data.vouchers;
}

export function redeemVoucher(
    voucherId: string,
): Promise<{ redemption: Redemption; balance: number }> {
    return apiRequest(`/rewards/vouchers/${voucherId}/redeem`, { method: "POST" });
}

export async function getRedemptions(): Promise<Redemption[]> {
    const data = await apiRequest<{ redemptions: Redemption[] }>("/rewards/redemptions");
    return data.redemptions;
}

// ---------------------------------------------------------------- administrator

export interface SponsorInput {
    name: string;
    logoUrl?: string;
    description?: string;
    isActive?: boolean;
}

export async function listSponsors(): Promise<Sponsor[]> {
    const data = await apiRequest<{ sponsors: Sponsor[] }>("/rewards/admin/sponsors");
    return data.sponsors;
}

export async function createSponsor(input: SponsorInput): Promise<Sponsor> {
    const data = await apiRequest<{ sponsor: Sponsor }>("/rewards/admin/sponsors", {
        method: "POST",
        body: input,
    });
    return data.sponsor;
}

export async function updateSponsor(id: string, input: Partial<SponsorInput>): Promise<Sponsor> {
    const data = await apiRequest<{ sponsor: Sponsor }>(`/rewards/admin/sponsors/${id}`, {
        method: "PATCH",
        body: input,
    });
    return data.sponsor;
}

export interface QuestionInput {
    prompt: string;
    kind: SurveyQuestionKind;
    options: string[];
}

export interface TaskInput {
    type: EarnTaskType;
    title: string;
    description?: string;
    points: number;
    questions: QuestionInput[];
    startsAt?: string;
    endsAt?: string;
    isActive?: boolean;
}

/** Type, points and questions are fixed once a task exists; `null` clears a date. */
export interface TaskPatch {
    title?: string;
    description?: string;
    startsAt?: string | null;
    endsAt?: string | null;
    isActive?: boolean;
}

export async function listRewardTasks(): Promise<RewardTask[]> {
    const data = await apiRequest<{ tasks: RewardTask[] }>("/rewards/admin/tasks");
    return data.tasks;
}

export async function createRewardTask(input: TaskInput): Promise<RewardTask> {
    const data = await apiRequest<{ task: RewardTask }>("/rewards/admin/tasks", {
        method: "POST",
        body: input,
    });
    return data.task;
}

export async function updateRewardTask(id: string, patch: TaskPatch): Promise<RewardTask> {
    const data = await apiRequest<{ task: RewardTask }>(`/rewards/admin/tasks/${id}`, {
        method: "PATCH",
        body: patch,
    });
    return data.task;
}

export interface VoucherInput {
    sponsor: string;
    title: string;
    description?: string;
    costPoints: number;
    codes: string[];
    expiresAt?: string;
    isActive?: boolean;
}

export interface VoucherPatch {
    title?: string;
    description?: string;
    costPoints?: number;
    expiresAt?: string | null;
    isActive?: boolean;
}

export async function listAdminVouchers(): Promise<Voucher[]> {
    const data = await apiRequest<{ vouchers: Voucher[] }>("/rewards/admin/vouchers");
    return data.vouchers;
}

export async function createVoucher(input: VoucherInput): Promise<Voucher> {
    const data = await apiRequest<{ voucher: Voucher }>("/rewards/admin/vouchers", {
        method: "POST",
        body: input,
    });
    return data.voucher;
}

export async function updateVoucher(id: string, patch: VoucherPatch): Promise<Voucher> {
    const data = await apiRequest<{ voucher: Voucher }>(`/rewards/admin/vouchers/${id}`, {
        method: "PATCH",
        body: patch,
    });
    return data.voucher;
}

export async function addVoucherCodes(id: string, codes: string[]): Promise<Voucher> {
    const data = await apiRequest<{ voucher: Voucher }>(`/rewards/admin/vouchers/${id}/codes`, {
        method: "POST",
        body: { codes },
    });
    return data.voucher;
}

export function getSubmissions(
    status: SubmissionStatus | "all" = "pending",
    page = 1,
    pageSize = 10,
    filters: { type?: EarnTaskType; search?: string } = {},
): Promise<{ submissions: ReviewSubmission[]; pagination: Pagination }> {
    const params = new URLSearchParams({
        status,
        page: String(page),
        pageSize: String(pageSize),
    });
    if (filters.type) params.set("type", filters.type);
    if (filters.search?.trim()) params.set("search", filters.search.trim());
    return apiRequest(`/rewards/admin/submissions?${params.toString()}`);
}

export async function reviewSubmission(
    id: string,
    decision: "approve" | "reject",
    note?: string,
): Promise<MySubmission> {
    const data = await apiRequest<{ submission: MySubmission }>(
        `/rewards/admin/submissions/${id}/review`,
        { method: "POST", body: { decision, ...(note ? { note } : {}) } },
    );
    return data.submission;
}
