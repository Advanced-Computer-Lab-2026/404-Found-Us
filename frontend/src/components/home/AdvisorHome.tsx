import { useState, type ReactNode } from "react";
import { Button, Group, SimpleGrid, Stack, Text } from "@mantine/core";
import {
    IconArrowsLeftRight,
    IconCalendarCheck,
    IconCalendarPlus,
    IconCertificate,
    IconPencil,
    IconCalendarOff,
} from "@tabler/icons-react";
import { Link, useNavigate } from "react-router";
import { getAdvisingStudents } from "../../api/advisors.ts";
import { listAdvisingScheduleStudents } from "../../api/advisingSchedules.ts";
import { getGraduationPlanStudents } from "../../api/graduationPlans.ts";
import { getSlotChangeRequests } from "../../api/slotChanges.ts";
import { getActiveTerm } from "../../api/terms.ts";
import { useAuth } from "../../context/AuthContext.tsx";
import { useLoad } from "../../hooks/useLoad.ts";
import { formatRelative } from "../../utils/format.ts";
import { AppHeader } from "../AppHeader.tsx";
import { ActionCard } from "../ui/ActionCard.tsx";
import { DataTable } from "../ui/DataTable.tsx";
import { ErrorState, EmptyState } from "../ui/PageStates.tsx";
import { PersonCell } from "../ui/PersonCell.tsx";
import { WorkflowStatus } from "../ui/WorkflowStatus.tsx";
import { studentSteps, type Step, type StudentStep } from "./advisorSteps.ts";
import { TermDeadlines } from "./TermDeadlines.tsx";

const STEP_CARDS: { step: Step; title: string; detail: string; icon: ReactNode }[] = [
    {
        step: "slot-change",
        title: "Slot changes",
        detail: "Waiting for your decision",
        icon: <IconArrowsLeftRight size={20} />,
    },
    {
        step: "draft",
        title: "Drafts to finish",
        detail: "Not sent to the student yet",
        icon: <IconPencil size={20} />,
    },
    {
        step: "start",
        title: "Schedules to start",
        detail: "No draft this term",
        icon: <IconCalendarPlus size={20} />,
    },
    {
        step: "process",
        title: "To process",
        detail: "With the student for review",
        icon: <IconCalendarCheck size={20} />,
    },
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

    const plansCard = (
        <ActionCard
            icon={<IconCertificate size={20} />}
            title="Graduation plans"
            detail="To make or finish"
            count={plansToFinish}
            onClick={() => navigate("/graduation-plans")}
        />
    );

    return (
        <Stack gap={24}>
            <AppHeader
                title="Home"
                subtitle="What your students need from you this term, most pressing first"
            />

            {data?.term && <TermDeadlines term={data.term} />}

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
                        <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing={12}>
                            {plansCard}
                        </SimpleGrid>
                    )}
                </>
            ) : (
                <>
                    <SimpleGrid cols={{ base: 1, sm: 2, lg: plansError ? 4 : 5 }} spacing={12}>
                        {STEP_CARDS.map((card) => (
                            <ActionCard
                                key={card.step}
                                icon={card.icon}
                                title={card.title}
                                detail={card.detail}
                                count={
                                    steps
                                        ? steps.filter((row) => row.step === card.step).length
                                        : null
                                }
                                selected={step === card.step}
                                onClick={() => setStep(step === card.step ? null : card.step)}
                            />
                        ))}
                        {!plansError && plansCard}
                    </SimpleGrid>

                    <Stack gap={12}>
                        <Group justify="space-between">
                            <Text component="h2" fz="md" fw={600}>
                                {step
                                    ? STEP_CARDS.find((card) => card.step === step)?.title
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
