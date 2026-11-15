import { apiRequest, ApiError, API_BASE_URL } from "./client.ts";

export type CourseType = "core" | "elective" | "huma" | "project";
export type OfferingSeason = "Winter" | "Spring" | "Summer";

export interface Course {
    _id: string;
    courseCode: string;
    courseName: string;
    creditHours: number;
    courseType: CourseType;
    faculty: string;
    recommendedSemester: number;
    offeringSeason: OfferingSeason;
    prerequisites: string[];
    createdAt: string;
    updatedAt: string;
    lectureHours: number;
    tutorialHours: number;
    labHours: number;
}

export type CourseInput = Omit<Course, "_id" | "createdAt" | "updatedAt">;

export interface CourseFilterParams {
    search?: string;
    faculty?: string;
    courseType?: string;
    offeringSeason?: string;
    recommendedSemester?: number | string;
}

export interface ImportResponse {
    message: string;
    summary: {
        processed: number;
        created: number;
        updated: number;
        unchanged: number;
    };
}

export interface ImportError {
    row: number;
    field: string;
    message: string;
}

// GET /courses - list all courses with optional filters
export function listCourses(filters?: CourseFilterParams): Promise<Course[]> {
    const params = new URLSearchParams();
    if (filters?.search) params.set("search", filters.search);
    if (filters?.faculty) params.set("faculty", filters.faculty);
    if (filters?.courseType) params.set("courseType", filters.courseType);
    if (filters?.offeringSeason) params.set("offeringSeason", filters.offeringSeason);
    if (filters?.recommendedSemester)
        params.set("recommendedSemester", String(filters.recommendedSemester));

    const qs = params.toString();
    return apiRequest(qs ? `/courses?${qs}` : "/courses");
}

// GET /courses/:id - get course by ID or courseCode
export function getCourse(id: string): Promise<Course> {
    return apiRequest(`/courses/${encodeURIComponent(id)}`);
}

// POST /courses - create a course (Administrator only)
export function createCourse(data: CourseInput): Promise<Course> {
    return apiRequest("/courses", { method: "POST", body: data });
}

// PUT /courses/:id - update a course (Administrator only)
export function updateCourse(id: string, data: Partial<CourseInput>): Promise<Course> {
    return apiRequest(`/courses/${encodeURIComponent(id)}`, { method: "PUT", body: data });
}

// DELETE /courses/:id - delete a course (Administrator only)
export function deleteCourse(id: string): Promise<{ message: string; course: Course }> {
    return apiRequest(`/courses/${encodeURIComponent(id)}`, { method: "DELETE" });
}
// Carries the backend's row-level import errors, which ApiError has no field for.
export class ImportApiError extends ApiError {
    details?: unknown;

    constructor(status: number, message: string, details?: unknown) {
        super(status, message);
        this.name = "ImportApiError";
        this.details = details;
    }
}

// POST /courses/import - Bulk import from CSV (Administrator only)
export async function importCourses(file: File): Promise<ImportResponse> {
    const formData = new FormData();
    formData.append("file", file);

    const response = await fetch(`${API_BASE_URL}/courses/import`, {
        method: "POST",
        credentials: "include",
        // Do NOT set Content-Type: the browser adds it with the multipart boundary.
        body: formData,
    });

    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new ImportApiError(
            response.status,
            typeof errorData.error === "string" ? errorData.error : "Failed to import courses",
            errorData.details,
        );
    }

    return response.json();
}
