import { useState } from "react";
import { Button, Group, Stack, Text } from "@mantine/core";
import { IconCalendarOff } from "@tabler/icons-react";
import { Link, useNavigate } from "react-router";
import { getAdvisingStudents } from "../../api/advisors.ts";
import { listAdvisingScheduleStudents } from "../../api/advisingSchedules.ts";
import { getGraduationPlanStudents } from "../../api/graduationPlans.ts";
import { getSlotChangeRequests } from "../../api/slotChanges.ts";
import { getActiveTerm } from "../../api/terms.ts";
import { DeadlineCallout } from "../components/home/HomeParts.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import { useLoad } from "../../hooks/useLoad.ts";
import { formatRelative } from "../../utils/format.ts";
import { AppHeader } from "../AppHeader.tsx";
import { DataTable } from "../ui/DataTable.tsx";
import { ErrorState, EmptyState } from "../ui/PageStates.tsx";
import { PersonCell } from "../ui/PersonCell.tsx";
import { WorkflowStatus } from "../ui/WorkflowStatus.tsx";
import { studentSteps, type Step, type StudentStep } from "./advisorSteps.ts";
import { HomeGreeting, HomeStatStrip, type HomeStat } from "./HomeParts.tsx";

/** The steps an advisor's students can be waiting on, most pressing first. */
const STEP_STATS: { step: Step; label: string }[] = [
    { step: "slot-change", label: "Slot changes to decide" },
    { step: "draft", label: "Drafts to finish" },
    { step: "start", label: "Schedules to start" },
    { step: "process", label: "Schedules to process" },
];

/** Without an active term there are no schedules to list, so nothing else is asked for. */
async function loadWork(advisorId: string) {
    const term = await getActiveTerm();
    if (!term) return { term, assigned: 0, steps: [] };

    const [assigned, schedules, slotChanges] = await Promise.all([
        getAdvisingStudents({ advisor: advisorId }),
        listAdvisingScheduleStudents("", term._id),
        getSlotChangeRequests({ status: "pending" }),
    ]);
    return {
        term,
        assigned: assigned.length,
        steps: studentSteps(assigned, schedules.students, slotChanges.requests, term._id),
    };
}

/** An advisor's start page: what is waiting for them, and a way straight into each item. */
export function AdvisorHome() {
    const navigate = useNavigate();
    const { user } = useAuth();
    const { data, error, reload } = useLoad(() => loadWork(user!.id), user?.id);
    // Apart from the rest, so the page still works without it.
    const { data: planStudents, error: plansError } = useLoad(getGraduationPlanStudents);
    const [step, setStep] = useState<Step | null>(null);

    const noTerm = data !== null && !data.term;
    const steps = data?.steps ?? null;
    const shown = step ? steps?.filter((row) => row.step === step) : steps;
    const plansToFinish =
        planStudents?.filter((student) => !student.saved || student.saved.status === "draft")
            .length ?? null;

    // Graduation plans open their own page; the step figures filter the table below.
    const plansStat: HomeStat = {
        key: "plans",
        label: "Graduation plans to finish",
        value: plansToFinish,
        onClick: () => navigate("/graduation-plans"),
    };
    const stepStats: HomeStat[] = STEP_STATS.map((stat) => ({
        key: stat.step,
        label: stat.label,
        value: steps ? steps.filter((row) => row.step === stat.step).length : null,
        selected: step === stat.step,
        onClick: () => setStep(step === stat.step ? null : stat.step),
    }));

    return (
        <Stack gap={28}>
            <AppHeader title="Home" />

            <HomeGreeting
                name={user?.fullName}
                deadline={
                    data?.term
                        ? { label: "Advising deadline", date: data.term.advisingDeadline }
                        : null
                }
            />

            {error ? (
                <ErrorState message={error} onRetry={reload} />
            ) : noTerm ? (
                <>
                    <EmptyState
                        framed
                        icon={<IconCalendarOff size={24} />}
                        title="No active term"
                        text="Scheduling starts once an administrator sets the active term. You can still look up your students."
                        action={
                            <Button component={Link} to="/advising-students?scope=mine" mt={8}>
                                View my students
                            </Button>
                        }
                    />
                    {!plansError && (
                        <HomeStatStrip stats={[plansStat]} loading={planStudents === null} />
                    )}
                </>
            ) : (
                <>
                    {/* One strip of figures instead of five cards; a step figure filters
                        the table below, and clicking it again shows everyone. */}
                    <HomeStatStrip
                        stats={plansError ? stepStats : [...stepStats, plansStat]}
                        loading={!data}
                    />

                    <Stack gap={12}>
                        <Group justify="space-between">
                            <Text component="h3" fz="lg" fw={700}>
                                {step
                                    ? STEP_STATS.find((stat) => stat.step === step)?.label
                                    : "Your students' next steps"}
                            </Text>
                            <Group gap={8}>
                                {step && (
                                    <Button
                                        size="xs"
                                        variant="subtle"
                                        color="gray"
                                        onClick={() => setStep(null)}
                                    >
                                        Show all
                                    </Button>
                                )}
                                <Button
                                    size="xs"
                                    variant="default"
                                    component={Link}
                                    to="/advising-students?scope=mine"
                                >
                                    All my students
                                </Button>
                            </Group>
                        </Group>
                        <DataTable<StudentStep>
                            rows={shown}
                            rowKey={(row) => row.studentId}
                            noun="student"
                            pageSize={10}
                            resetKey={step ?? ""}
                            minWidth={680}
                            empty={
                                data?.assigned === 0
                                    ? {
                                          title: "No students assigned to you yet",
                                          text: "They appear here when a coordinator assigns them.",
                                      }
                                    : step
                                      ? { title: "Nothing waiting here" }
                                      : {
                                            title: "You're all caught up",
                                            text: "Every schedule of your students is processed.",
                                        }
                            }
                            columns={[
                                {
                                    key: "student",
                                    header: "Student",
                                    render: (row) => (
                                        <PersonCell name={row.fullName} detail={row.studentId} />
                                    ),
                                },
                                {
                                    key: "status",
                                    header: "Schedule",
                                    align: "left",
                                    render: (row) => (
                                        <WorkflowStatus
                                            status={row.status}
                                            blockingStep={row.blockingStep}
                                        />
                                    ),
                                },
                                {
                                    key: "updated",
                                    header: "Updated",
                                    nowrap: true,
                                    render: (row) => formatRelative(row.updatedAt),
                                },
                                {
                                    key: "action",
                                    header: "Next step",
                                    render: (row) => (
                                        <Button
                                            size="xs"
                                            variant="light"
                                            component={Link}
                                            to={row.to}
                                            aria-label={`${row.action} for ${row.fullName}`}
                                        >
                                            {row.action}
                                        </Button>
                                    ),
                                },
                            ]}
                        />
                    </Stack>
                </>
            )}
        </Stack>
    );
}
