import { homePath } from "./homePath.ts";

interface Parent {
    path: string;
    name: string;
}

/**
 * The page an inner page belongs under, for when there is no previous page to go
 * back to (a link opened directly). Pages in the sidebar have none, and so no Back.
 */
export function parentPage(
    pathname: string,
    search: string,
    role: string | undefined,
): Parent | null {
    const coordinator = role === "Coordinator";
    const list: Parent =
        role === "Advisor"
            ? { path: "/advising-students", name: "Advising students" }
            : { path: "/students", name: "Student directory" };
    const params = new URLSearchParams(search);

    const student = /^\/advising-students\/([^/]+)(\/.+)?$/.exec(pathname);
    if (student) {
        const [, id, rest] = student;
        const details: Parent = {
            path: coordinator ? `/students/${id}` : `/advising-students/${id}`,
            name: "Student details",
        };
        const termId = params.get("termId");
        const courses: Parent = {
            path: `/advising-students/${id}/advising-schedule/courses${termId ? `?termId=${encodeURIComponent(termId)}` : ""}`,
            name: "Course selection",
        };
        switch (rest) {
            case undefined:
                return list;
            case "/graduation-plan":
                return { path: "/graduation-plans", name: "Graduation plans" };
            case "/advising-schedule/slots":
            case "/extra-hours":
                return courses;
            default:
                return details;
        }
    }

    // Opened from an advisor's card to reassign their students: back to that card.
    if (pathname === "/advisor-assignments" && params.has("advisor")) {
        return {
            path: `/advisors?advisor=${encodeURIComponent(params.get("advisor") ?? "")}`,
            name: "Advisors",
        };
    }
    if (/^\/students\/[^/]+$/.test(pathname)) return list;
    if (/^\/rewards\/tasks\/[^/]+$/.test(pathname)) return { path: "/rewards", name: "Rewards" };
    const rewardsNew = /^\/rewards-admin\/(tasks|vouchers)\/new$/.exec(pathname);
    if (rewardsNew) return { path: `/rewards-admin/${rewardsNew[1]}`, name: "Sponsor rewards" };
    if (pathname === "/schedule" && params.has("student")) {
        return role === "Administrator"
            ? { path: "/students", name: "Student directory" }
            : { path: "/schedule", name: "Schedules" };
    }
    if (pathname === "/calendar-integration") return { path: "/schedule", name: "My schedule" };
    if (pathname === "/notifications") return { path: homePath(role), name: "Home" };

    if (/^\/forms\/[^/]+(\/(edit|results))?$/.test(pathname))
        return { path: "/forms", name: "Forms" };

    const edit = /^(\/course-offerings\/[^/]+)\/edit$/.exec(pathname);
    if (edit) return { path: edit[1], name: "Course offering" };

    const sections: Parent[] = [
        { path: "/course-offerings", name: "Course offerings" },
        { path: "/advising-history", name: "Advising history" },
        { path: "/graduation-plans/submitted", name: "Submitted plans" },
        { path: "/exit-exam-requests", name: "Exit-exam requests" },
        { path: "/extra-hours-requests", name: "Extra-hours requests" },
        { path: "/schedule-history", name: "Schedule history" },
        { path: "/schedule-templates", name: "Schedule templates" },
        { path: "/slot-change-review", name: "Slot changes" },
        { path: "/swap-schedule", name: "Schedule swaps" },
        { path: "/available-swaps", name: "Available peer swaps" },
        { path: "/electives", name: "Electives" },
    ];
    return sections.find(({ path }) => pathname.startsWith(`${path}/`)) ?? null;
}
