import { formLink } from "./formLinks.ts";

export interface NotificationLink {
    kind: string;
    id: string;
}

const isStudent = (role: string) => role === "Normal Student" || role === "Advising Student";
const isStaff = (role: string) => role === "Advisor" || role === "Coordinator";
const isCoordinatorLike = (role: string) => role === "Coordinator" || role === "Administrator";

/**
 * The page a notification opens, or null when there is nowhere useful to go.
 * The same event goes to different pages by role (a student's slot-change
 * request is in their own list, an Advisor's is in the review queue). Only a
 * few kinds have a page for one record; the rest open their list.
 */
export function notificationPath(
    link: NotificationLink | undefined,
    role: string | undefined,
): string | null {
    if (!link || !role) return null;
    const id = encodeURIComponent(link.id);

    switch (link.kind) {
        case "advising-student":
            return role === "Advisor" ? `/advising-students/${id}` : null;
        case "slot-change-request":
            if (role === "Advising Student") return "/slot-change-requests";
            return isStaff(role) ? "/slot-change-review" : null;
        case "schedule":
        case "advising-deadline":
            return isStudent(role) ? "/schedule" : null;
        case "swap-request":
            // A Normal Student is only told about a swap that has opened for them.
            if (role === "Normal Student") return "/available-swaps";
            return isStaff(role) ? "/swap-requests" : null;
        case "extra-hours-request":
            if (isStudent(role)) return "/wallet";
            return isCoordinatorLike(role) ? "/extra-hours-requests" : null;
        case "payment":
            if (isStudent(role)) return "/wallet";
            return isCoordinatorLike(role) ? "/financial-records" : null;
        case "graduation-plan":
            if (role === "Advising Student") return "/my-graduation-plan";
            if (role === "Advisor") return "/graduation-plans";
            return role === "Coordinator" ? `/graduation-plans/submitted/${id}` : null;
        case "exit-exam-request":
            if (role === "Advising Student") return "/my-exit-exam-requests";
            return isStaff(role) ? `/exit-exam-requests/${id}` : null;
        case "removal-request":
            return role === "Coordinator" ? "/removal-requests" : null;
        case "internship":
            if (isStudent(role)) return `/my-internships?posting=${id}`;
            // Req 144: the supervising Advisor is told of applications and withdrawals.
            if (role === "Advisor") return `/internships/${id}`;
            return role === "Coordinator" ? `/internships/${id}` : null;
        // Req 136-139: elective choices; the id is the selection's, not the student's.
        case "elective-selection":
            if (isStudent(role)) return "/electives";
            if (role === "Advisor") return "/advising-students";
            return role === "Coordinator" ? "/elective-selection?status=Submitted" : null;
        // A full URL: forms may be on their own hostname.
        case "form":
            return formLink(link.id);
        default:
            return null;
    }
}
