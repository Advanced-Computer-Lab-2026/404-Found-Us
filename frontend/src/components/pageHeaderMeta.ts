import type { ComponentType } from "react";
import {
    IconArrowsLeftRight,
    IconBell,
    IconBook2,
    IconCalendarEvent,
    IconCertificate,
    IconClipboardCheck,
    IconLayoutDashboard,
    IconSchool,
    IconSettings,
    IconUserCircle,
    IconUserPlus,
    IconUsers,
    IconWallet,
} from "@tabler/icons-react";

export interface PageHeaderMeta {
    section: string;
    title: string;
    subtitle: string;
    icon: ComponentType<{ size?: number }>;
}

const page = (
    section: string,
    title: string,
    subtitle: string,
    icon: PageHeaderMeta["icon"],
): PageHeaderMeta => ({ section, title, subtitle, icon });

export function pageHeaderMeta(path: string, role?: string): PageHeaderMeta {
    if (path === "/profile")
        return page(
            "My workspace",
            "My profile",
            "Account, preferences and security",
            IconUserCircle,
        );
    if (path === "/notifications")
        return page("My workspace", "Notifications", "Updates that need your attention", IconBell);
    if (path === "/wallet")
        return page(
            "My workspace",
            "Wallet & payments",
            "Balance, payments and extra hours",
            IconWallet,
        );
    if (path === "/user-management")
        return page(
            "Administration",
            "User management",
            "Manage system users and roles",
            IconSettings,
        );
    if (path === "/academicterm")
        return page(
            "Academic operations",
            "Term management",
            "Configure academic terms and registration windows",
            IconCalendarEvent,
        );
    if (path === "/courses")
        return page(
            "Academic operations",
            "Course catalogue",
            "Browse and manage university courses",
            IconBook2,
        );
    if (path === "/course-offerings")
        return page(
            "Academic operations",
            "Course offerings",
            "Manage published course offerings",
            IconBook2,
        );
    if (path === "/course-offerings/new")
        return page(
            "Academic operations",
            "Create course offering",
            "Publish an offering for the term",
            IconBook2,
        );
    if (/^\/course-offerings\/[^/]+\/edit$/.test(path))
        return page(
            "Academic operations",
            "Edit course offering",
            "Update the selected offering",
            IconBook2,
        );
    if (/^\/course-offerings\/[^/]+$/.test(path))
        return page(
            "Academic operations",
            "Offering details",
            "Review and manage this course offering",
            IconBook2,
        );

    if (path === "/advising-students")
        return page(
            "Student success",
            "Advising students",
            "Students assigned to your advising portfolio",
            IconUsers,
        );
    if (path === "/students")
        return page(
            "Student success",
            "Student directory",
            "Find students and review their academic information",
            IconUsers,
        );
    if (/^\/advising-students\/[^/]+\/graduation-plan$/.test(path))
        return page(
            "Graduation planning",
            "Graduation plan",
            "Plan the student's remaining graduation requirements",
            IconCertificate,
        );
    if (/^\/advising-students\/[^/]+\/advising-schedule\/courses$/.test(path))
        return page(
            "Advising workflow",
            "Select courses",
            "Build the student's advised course selection",
            IconBook2,
        );
    if (/^\/advising-students\/[^/]+\/advising-schedule\/slots$/.test(path))
        return page(
            "Advising workflow",
            "Select schedule slots",
            "Choose a conflict-free schedule",
            IconCalendarEvent,
        );
    if (/^\/advising-students\/[^/]+\/advising-schedule\/review$/.test(path))
        return page(
            "Advising workflow",
            "Review schedule",
            "Confirm the advised schedule before submission",
            IconClipboardCheck,
        );
    if (/^\/advising-students\/[^/]+\/draft-schedule$/.test(path))
        return page(
            "Scheduling",
            "Advising draft builder",
            "Build the student's draft schedule",
            IconCalendarEvent,
        );
    if (/^\/advising-students\/[^/]+\/schedule$/.test(path))
        return page(
            "Scheduling",
            "Student schedule",
            "Review the student's weekly timetable",
            IconCalendarEvent,
        );
    if (/^\/advising-students\/[^/]+\/transcript$/.test(path))
        return page(
            "Student success",
            "Student transcript",
            "Review completed courses and grades",
            IconBook2,
        );
    if (/^\/advising-students\/[^/]+\/academic-history$/.test(path))
        return page(
            "Student success",
            "Academic history",
            "Review the student's academic record",
            IconBook2,
        );
    if (/^\/(?:advising-)?students\/[^/]+$/.test(path))
        return page(
            "Student success",
            "Student details",
            "Academic information and advising actions",
            IconUserCircle,
        );

    if (path === "/graduation-plans") {
        return role === "Coordinator"
            ? page(
                  "Graduation planning",
                  "Graduation plan reviews",
                  "Search, filter and decide submitted plans",
                  IconCertificate,
              )
            : page(
                  "Graduation planning",
                  "Graduation plans",
                  "Continue drafts and track submitted plans",
                  IconCertificate,
              );
    }
    if (/^\/graduation-plans\/[^/]+$/.test(path))
        return page(
            "Graduation planning",
            "Graduation plan review",
            "Review terms, courses and completion status",
            IconCertificate,
        );
    if (path === "/exit-exam-requests")
        return page(
            "Graduation planning",
            "Exit-exam requests",
            role === "Coordinator"
                ? "Review submitted exit-exam requests"
                : "Track exit-exam requests for your students",
            IconCertificate,
        );
    if (/^\/exit-exam-requests\/[^/]+$/.test(path))
        return page(
            "Graduation planning",
            "Exit-exam review",
            "Review eligibility, justification and decision",
            IconCertificate,
        );

    if (path === "/schedule")
        return page(
            "Scheduling",
            role === "Coordinator"
                ? "Students schedules"
                : role === "Advisor"
                  ? "Advising schedule"
                  : "My schedule",
            "Weekly timetable and course activity",
            IconCalendarEvent,
        );
    if (path === "/schedule-templates")
        return page(
            "Scheduling",
            "Schedule templates",
            "Create and manage reusable timetable structures",
            IconCalendarEvent,
        );
    if (path === "/calendar-integration")
        return page(
            "Scheduling",
            "Google Calendar",
            "Synchronize your university schedule",
            IconCalendarEvent,
        );
    if (path === "/swap-schedule")
        return page(
            "Scheduling",
            "Swap schedule",
            "Request and manage whole-schedule swaps",
            IconArrowsLeftRight,
        );
    if (path === "/available-swaps")
        return page(
            "Scheduling",
            "Available swaps",
            "Explore compatible schedule swaps",
            IconArrowsLeftRight,
        );
    if (path === "/my-swap-requests")
        return page(
            "Scheduling",
            "My swap requests",
            "Track your submitted swap requests",
            IconArrowsLeftRight,
        );
    if (path === "/swap-requests")
        return page(
            "Scheduling",
            "Swap requests",
            "Review schedule swap activity",
            IconArrowsLeftRight,
        );
    if (path === "/slot-change-requests")
        return page(
            "Scheduling",
            "Slot-change requests",
            "Track your requested slot changes",
            IconArrowsLeftRight,
        );
    if (path === "/slot-change-review")
        return page(
            "Scheduling",
            "Slot-change requests",
            "Requests submitted by your advising students",
            IconArrowsLeftRight,
        );

    if (path === "/advisors")
        return page("Student success", "Advisors", "Manage the advising team", IconUsers);
    if (path === "/advisor-assignments")
        return page(
            "Student success",
            "Assign advisors",
            "Connect students with the right advisor",
            IconUserPlus,
        );
    if (path === "/my-advisor")
        return page(
            "Student success",
            "My advisor",
            "Your assigned academic advisor",
            IconUserCircle,
        );
    if (path === "/academic-history")
        return page(
            "Student success",
            "Academic history",
            "Courses, grades and academic progress",
            IconBook2,
        );
    if (path === "/advising-history")
        return page(
            "Student success",
            "Advising history",
            "Past advising records and decisions",
            IconBook2,
        );
    if (/^\/advising-history\/[^/]+$/.test(path))
        return page(
            "Student success",
            "Advising record",
            "Review this student's advising history",
            IconBook2,
        );
    if (path === "/transcript")
        return page(
            "Student success",
            "Transcript",
            "Completed courses, grades and credit progress",
            IconBook2,
        );
    if (path === "/pending-work")
        return page(
            "Coordinator workspace",
            "Pending work",
            "Requests and decisions waiting for review",
            IconLayoutDashboard,
        );

    return page(
        "University workspace",
        "Academic portal",
        "Your university planning workspace",
        IconSchool,
    );
}
