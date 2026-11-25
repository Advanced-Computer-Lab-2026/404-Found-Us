import { useNavigate } from "react-router";
import { Button, Stack, Text } from "@mantine/core";
import { AppHeader } from "../components/AppHeader.tsx";
import { GraduationPlanTabs } from "../components/GraduationPlanTabs.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { useEffect, useState } from "react";
import {
    getGraduationPlanProgress,
    getGraduationPlanStudents,
    planStatusLabel,
    type PlanListStudent,
    type PlanProgress,
} from "../api/graduationPlans.ts";
import { DataTable } from "../components/ui/DataTable.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { NoAccess } from "../components/ui/PageStates.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";
import { formatDate } from "../utils/format.ts";

function actionLabel(student: PlanListStudent): string {
    if (!student.saved) return "Create plan";
    if (student.saved.status !== "draft") return "View plan";
    // Rejected by the Coordinator (Req 113): back with a note to act on.
    return student.saved.lastReview?.outcome === "rejected" ? "Fix and resubmit" : "Continue plan";
}

/** What is left before the plan can be submitted, so the list says where work is waiting. */
function nextStep(progress: PlanProgress | undefined): { text: string; color: string } | null {
    if (!progress) return null;
    if (progress.problems > 0) {
        return {
            text: `${progress.problems} problem${progress.problems === 1 ? "" : "s"} to fix`,
            color: "red.8",
        };
    }
    if (progress.complete) return { text: "Ready to submit", color: "green.8" };
    return {
        text: `${progress.toPlace} course${progress.toPlace === 1 ? "" : "s"} to place`,
        color: "orange.8",
    };
}

const DEFAULT_FILTERS = { search: "" };

/** The advisor's 8th-semester students, each with a shortcut to their graduation plan. */
export function GraduationPlansPage() {
    const navigate = useNavigate();
    const { user } = useAuth();
    const allowed = user?.role === "Advisor";
    const { filters, setFilters, clear, active } = useFilterParams(DEFAULT_FILTERS);
    const { data, error, reload } = useLoad(getGraduationPlanStudents, "", {
        enabled: allowed,
        fallback: "Failed to load students.",
    });
    // The hints arrive after the list; without them the list still works.
    const [progress, setProgress] = useState<Map<string, PlanProgress>>(new Map());
    useEffect(() => {
        if (!allowed) return;
        let cancelled = false;
        getGraduationPlanProgress()
            .then((items) => {
                if (!cancelled) setProgress(new Map(items.map((item) => [item.studentId, item])));
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [allowed]);

    if (!allowed) return <NoAccess text="Only advisors can create graduation plans." />;

    const query = filters.search.trim().toLowerCase();
    const shown = data?.filter((student) =>
        `${student.fullName} ${student.studentId} ${student.email}`.toLowerCase().includes(query),
    );

    function openPlan(student: PlanListStudent) {
        navigate(`/advising-students/${encodeURIComponent(student.studentId)}/graduation-plan`);
    }

    return (
        <Stack gap={24}>
            <AppHeader
                title="Graduation plans"
                subtitle="Your assigned advising students in their 8th semester"
            />
            <GraduationPlanTabs active="/graduation-plans" />
            <FilterBar
                search={filters.search}
                onSearch={(search) => setFilters({ search })}
                searchPlaceholder="Student ID, name or GUC email"
                active={active}
                onClear={clear}
            />
            <DataTable<PlanListStudent>
                rows={shown}
                rowKey={(student) => student.studentId}
                error={error}
                onRetry={reload}
                noun="student"
                pageSize={10}
                resetKey={query}
                minWidth={800}
                onRowClick={openPlan}
                rowLabel={(student) => `Open ${student.fullName}'s graduation plan`}
                defaultSort={{ key: "student", direction: "asc" }}
                empty={
                    active
                        ? { title: "No students match your search" }
                        : {
                              title: "No students to plan for",
                              text: "None of your advising students is in their 8th semester.",
                          }
                }
                columns={[
                    {
                        key: "student",
                        header: "Student",
                        sort: (student) => student.fullName,
                        render: (student) => (
                            <PersonCell name={student.fullName} detail={student.email} />
                        ),
                    },
                    {
                        key: "id",
                        header: "ID",
                        nowrap: true,
                        sort: (student) => student.studentId,
                        render: (student) => student.studentId,
                    },
                    {
                        key: "major",
                        header: "Major · Semester",
                        nowrap: true,
                        sort: (student) => `${student.major} ${student.currentSemester}`,
                        render: (student) => `${student.major} · Sem ${student.currentSemester}`,
                    },
                    {
                        key: "plan",
                        header: "Graduation plan",
                        sort: (student) =>
                            student.saved ? planStatusLabel(student.saved) : "Not started",
                        render: (student) => {
                            const when = student.saved?.submittedAt ?? student.saved?.savedAt;
                            const submitted = student.saved && student.saved.status !== "draft";
                            const next = nextStep(progress.get(student.studentId));
                            return (
                                <>
                                    <StatusBadge
                                        status={
                                            student.saved
                                                ? planStatusLabel(student.saved)
                                                : "Not started"
                                        }
                                    />
                                    {(next || when) && (
                                        <Text fz="xs" mt={4}>
                                            {next && (
                                                <Text span inherit fw={600} c={next.color}>
                                                    {next.text}
                                                </Text>
                                            )}
                                            {next && when && (
                                                <Text span inherit c="dimmed">
                                                    {" · "}
                                                </Text>
                                            )}
                                            {when && (
                                                <Text span inherit c="dimmed">
                                                    {submitted ? "Submitted" : "Saved"} {formatDate(when)}
                                                </Text>
                                            )}
                                        </Text>
                                    )}
                                </>
                            );
                        },
                    },
                    {
                        key: "actions",
                        header: "Actions",
                        render: (student) => (
                            <Button
                                size="xs"
                                variant={student.saved ? "light" : "filled"}
                                onClick={(event) => {
                                    // The row opens it too; once is enough.
                                    event.stopPropagation();
                                    openPlan(student);
                                }}
                            >
                                {actionLabel(student)}
                            </Button>
                        ),
                    },
                ]}
            />
        </Stack>
    );
}
