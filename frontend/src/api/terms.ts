// frontend/src/api/terms.ts
import { apiRequest } from "./client.ts";

export const TERM_SEASONS = ["Winter", "Spring", "Summer"] as const;
export type TermSeason = (typeof TERM_SEASONS)[number];

// What the API returns: JSON has no Date type, so dates arrive as ISO strings
export interface Term {
    _id: string;
    name: string;
    academicYear: string;
    season: TermSeason;
    termStart: string;
    termEnd: string;
    teachingStart: string;
    teachingEnd: string;
    advisingDeadline: string;
    swapDeadline: string;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
}

type DateField =
    | "termStart"
    | "termEnd"
    | "teachingStart"
    | "teachingEnd"
    | "advisingDeadline"
    | "swapDeadline";

// What the form sends: everything except the server-generated fields.
// Dates may be Date objects or strings, but send all six in the same form.
export type TermInput = Omit<Term, "_id" | "createdAt" | "updatedAt" | "isActive" | DateField> &
    Record<DateField, Date | string> & {
        isActive?: boolean;
    };

// GET /academicterm: every term, newest first
export function listTerms(): Promise<Term[]> {
    return apiRequest("/academicterm");
}

// GET /academicterm?active=true: a single term, or null if none is active
export function getActiveTerm(): Promise<Term | null> {
    return apiRequest("/academicterm?active=true");
}

// GET /academicterm/:termId
export function getTerm(id: string): Promise<Term> {
    return apiRequest(`/academicterm/${id}`);
}

// POST /academicterm (Administrator only)
export function createTerm(data: TermInput): Promise<Term> {
    return apiRequest("/academicterm", { method: "POST", body: data });
}

// PUT /academicterm/:termId (Administrator only); send only the fields that changed
export function updateTerm(id: string, data: Partial<TermInput>): Promise<Term> {
    return apiRequest(`/academicterm/${id}`, { method: "PUT", body: data });
}
