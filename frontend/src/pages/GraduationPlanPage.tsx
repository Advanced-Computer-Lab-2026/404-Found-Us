import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router";
import {
    Alert,
    Badge,
    Box,
    Button,
    Group,
    Menu,
    Modal,
    Notification,
    Progress,
    SimpleGrid,
    Stack,
    Text,
    Textarea,
} from "@mantine/core";
import {
    IconAlertTriangle,
    IconArrowsExchange,
    IconLock,
    IconCertificate,
    IconRefresh,
    IconSend,
    IconTrash,
} from "@tabler/icons-react";
import {
    ErrorState,
    LoadingState,
    PageBack,
    PageStack,
    Panel,
    RecordRow,
    StatStrip,
    type StatTone,
} from "../components/ui";
import { ApiError } from "../api/client.ts";
import { useAuth } from "../context/AuthContext.tsx";
import {
    deleteGraduationPlan,
    getGraduationPlan,
    placementsOf,
    previewGraduationPlan,
    saveGraduationPlan,
    submitGraduationPlan,
    type GraduationPlan,
    type GraduationPlanResponse,
    type SavedPlan,
    type PlanTerm,
    type PlannedCourse,
    type UnassignedCourse,
} from "../api/graduationPlans.ts";
import { requestExitExam } from "../api/exitExams.ts";

// Long enough to read a few warnings; each one can still be closed sooner.
const TOAST_MS = 15000;
const SEASON_ORDER = { Winter: 0, Spring: 1, Summer: 2 } as const;

interface Toast {
    id: number;
    message: string;
}

function errorMessage(err: unknown): string {
    return err instanceof ApiError ? err.message : "Something went wrong";
}

function formatDateTime(value: string): string {
    return new Date(value).toLocaleString(undefined, {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
    });
}

/** "Semester 9 · Winter", "Semester 11 · Summer", or just the season if unknown. */
function termTitle(term: PlanTerm): string {
    if (typeof term.semester !== "number") return term.season;
    const semester = term.season === "Summer" ? 11 : term.semester;
    return `Semester ${semester} · ${term.season}`;
}

function loadColor(term: PlanTerm): string {
    if (term.totalCredits > term.creditLimit) return "red";
    if (term.totalCredits >= term.creditLimit * 0.9) return "orange";
    return "brand";
}

/** "Move to" menu: every plan term (greyed out where it is not offered) plus Unassign. */
function MoveMenu({
    course,
    currentTerm,
    terms,
    disabled,
    label,
    onMove,
}: {
    course: PlannedCourse;
    currentTerm: string | null;
    terms: PlanTerm[];
    disabled: boolean;
    label: string;
    onMove: (termKey: string | null) => void;
}) {
    return (
        <Menu position="bottom-end" withinPortal shadow="md">
            <Menu.Target>
                <Button
                    variant="subtle"
                    color="gray"
                    size="compact-md"
                    leftSection={<IconArrowsExchange size={16} />}
                    disabled={disabled}
                    aria-label={`${label} ${course.courseCode}`}
                >
                    {label}
                </Button>
            </Menu.Target>
            <Menu.Dropdown>
                {terms.map((term) => {
                    const offered = course.offeredIn.includes(term.key);
                    return (
                        <Menu.Item
                            key={term.key}
                            disabled={term.key === currentTerm || !offered}
                            onClick={() => onMove(term.key)}
                        >
                            {term.key}
                            {!offered && (
                                <Text span fz={13} c="dimmed">
                                    {" "}
                                    (not offered)
                                </Text>
                            )}
                        </Menu.Item>
                    );
                })}
                {currentTerm !== null && (
                    <>
                        <Menu.Divider />
                        <Menu.Item color="red" onClick={() => onMove(null)}>
                            Unassign
                        </Menu.Item>
                    </>
                )}
            </Menu.Dropdown>
        </Menu>
    );
}

function CourseLine({
    course,
    children,
    reason,
}: {
    course: PlannedCourse;
    children?: React.ReactNode;
    reason?: string;
}) {
    return (
        <RecordRow>
            <Group justify="space-between" wrap="nowrap" gap={10}>
                <Box miw={0}>
                    <Group gap={8} wrap="nowrap">
                        <Text fz={14} fw={650}>
                            {course.courseCode}
                        </Text>
                        <Text fz={13} c="dimmed" style={{ whiteSpace: "nowrap" }}>
                            {course.creditHours} h
                        </Text>
                        {course.fixed ? (
                            <Badge color="gray" variant="light" size="sm">
                                Regular
                            </Badge>
                        ) : (
                            <Badge color="red" variant="light" size="sm">
                                Failed
                            </Badge>
                        )}
                    </Group>
                    <Text fz={13} c="dimmed" truncate>
                        {course.courseName}
                    </Text>
                    {reason && (
                        <Text fz={13} c="orange" mt={2}>
                            {reason}
                        </Text>
                    )}
                </Box>
                {children}
            </Group>
        </RecordRow>
    );
}

function TermColumn({
    term,
    terms,
    busy,
    readOnly,
    onMove,
}: {
    term: PlanTerm;
    terms: PlanTerm[];
    busy: boolean;
    readOnly: boolean;
    onMove: (courseCode: string, termKey: string | null) => void;
}) {
    const percent = Math.min(100, (term.totalCredits / term.creditLimit) * 100);

    return (
        <Panel
            title={termTitle(term)}
            description={
                <>
                    {term.academicYear}
                    {term.offeringsSource === "catalogue" && " · catalogue season"}
                </>
            }
            actions={
                <Text fz={14} fw={600} c={loadColor(term) === "red" ? "red" : undefined}>
                    {term.totalCredits} / {term.creditLimit} h
                </Text>
            }
        >
            <Stack gap={12}>
                <Progress
                    value={percent}
                    color={loadColor(term)}
                    size="md"
                    radius="xl"
                    aria-label={`${term.key} credit load`}
                />

                {term.courses.length === 0 ? (
                    <Text fz={14} c="dimmed" ta="center" py={16}>
                        No courses
                    </Text>
                ) : (
                    <Stack gap={8}>
                        {term.courses.map((course) => (
                            <CourseLine key={course.courseCode} course={course}>
                                {/* Regular semester courses stay where they are. */}
                                {!course.fixed && !readOnly && (
                                    <MoveMenu
                                        course={course}
                                        currentTerm={term.key}
                                        terms={terms}
                                        disabled={busy}
                                        label="Move"
                                        onMove={(key) => onMove(course.courseCode, key)}
                                    />
                                )}
                            </CourseLine>
                        ))}
                    </Stack>
                )}
            </Stack>
        </Panel>
    );
}

function UnassignedPanel({
    courses,
    terms,
    busy,
    readOnly,
    onMove,
}: {
    courses: UnassignedCourse[];
    terms: PlanTerm[];
    busy: boolean;
    readOnly: boolean;
    onMove: (courseCode: string, termKey: string | null) => void;
}) {
    return (
        <Panel title={`Not assigned (${courses.length})`}>
            <SimpleGrid cols={{ base: 1, md: 2 }} spacing={8} verticalSpacing={8}>
                {courses.map((course) => (
                    <CourseLine key={course.courseCode} course={course} reason={course.reason}>
                        {!readOnly && (
                            <MoveMenu
                                course={course}
                                currentTerm={null}
                                terms={terms}
                                disabled={busy}
                                label="Assign"
                                onMove={(key) => onMove(course.courseCode, key)}
                            />
                        )}
                    </CourseLine>
                ))}
            </SimpleGrid>
        </Panel>
    );
}

/** Req 103: an advisor places every remaining course in the next three terms. */
export function GraduationPlanPage() {
    const { studentId = "" } = useParams();
    const { user } = useAuth();
    const allowed = user?.role === "Advisor";

    const [data, setData] = useState<GraduationPlanResponse | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<{ color: string; message: string } | null>(null);
    const [busy, setBusy] = useState(false);
    const [dirty, setDirty] = useState(false);
    const [saved, setSaved] = useState<SavedPlan | null>(null);
    const [confirming, setConfirming] = useState<"delete" | "submit" | null>(null);
    const [exitExamOpened, setExitExamOpened] = useState(false);
    const [justification, setJustification] = useState("");
    const [toasts, setToasts] = useState<Toast[]>([]);

    // Warnings already shown, so an edit only toasts what is new.
    const shownWarnings = useRef(new Set<string>());
    const nextToastId = useRef(0);

    function showWarnings(plan: GraduationPlan) {
        const fresh = plan.ux_warnings.filter((w) => !shownWarnings.current.has(w));
        shownWarnings.current = new Set(plan.ux_warnings);
        if (fresh.length === 0) return;

        const added = fresh.map((message) => ({ id: nextToastId.current++, message }));
        setToasts((current) => [...current, ...added]);
        for (const toast of added) {
            window.setTimeout(
                () => setToasts((current) => current.filter((t) => t.id !== toast.id)),
                TOAST_MS,
            );
        }
    }

    function apply(response: GraduationPlanResponse) {
        setData(response);
        showWarnings(response.plan);
    }

    useEffect(() => {
        if (!allowed) return;
        let cancelled = false;
        getGraduationPlan(studentId)
            .then((response) => {
                if (cancelled) return;
                setSaved(response.saved ?? null);
                apply(response);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
        // apply only touches state setters and refs.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [allowed, studentId]);

    async function run(action: () => Promise<void>) {
        setBusy(true);
        setNotice(null);
        try {
            await action();
        } catch (err) {
            setNotice({ color: "red", message: errorMessage(err) });
        } finally {
            setBusy(false);
        }
    }

    function handleMove(courseCode: string, termKey: string | null) {
        if (!data) return;
        const placements = placementsOf(data.plan).map((p) =>
            p.courseCode === courseCode ? { ...p, termKey } : p,
        );
        void run(async () => {
            apply(await previewGraduationPlan(studentId, placements));
            setDirty(true);
        });
    }

    // Takes every failed course back out of the terms, for the advisor to assign again.
    function handleClearAll() {
        if (!data) return;
        const placements = placementsOf(data.plan).map((p) => ({ ...p, termKey: null }));
        void run(async () => {
            apply(await previewGraduationPlan(studentId, placements));
            setDirty(true);
        });
    }

    function handleSave() {
        if (!data) return;
        void run(async () => {
            try {
                const response = await saveGraduationPlan(studentId, placementsOf(data.plan));
                apply(response);
                setSaved(response.saved ?? null);
                setDirty(false);
                setNotice({ color: "green", message: "Draft saved." });
            } catch (err) {
                // 422 carries the plan with its problems highlighted.
                if (err instanceof ApiError && err.status === 422) {
                    setNotice({ color: "red", message: err.message });
                    return;
                }
                throw err;
            }
        });
    }

    // Req 105: deletes the saved draft and starts again from a fresh plan.
    function handleDelete() {
        setConfirming(null);
        void run(async () => {
            await deleteGraduationPlan(studentId);
            apply(await getGraduationPlan(studentId));
            setSaved(null);
            setDirty(false);
            setNotice({ color: "green", message: "Draft deleted." });
        });
    }

    // Req 107: submits the plan as it is on screen, which saves it too.
    function handleSubmit() {
        if (!data) return;
        setConfirming(null);
        void run(async () => {
            try {
                const response = await submitGraduationPlan(studentId, placementsOf(data.plan));
                apply(response);
                setSaved(response.saved ?? null);
                setDirty(false);
                setNotice({
                    color: "green",
                    message: "Plan submitted. It now awaits the coordinator's decision.",
                });
            } catch (err) {
                if (err instanceof ApiError && err.status === 422) {
                    setNotice({ color: "red", message: err.message });
                    return;
                }
                throw err;
            }
        });
    }

    function handleExitExamRequest() {
        void run(async () => {
            await requestExitExam(studentId, justification);
            const response = await getGraduationPlan(studentId);
            apply(response);
            setSaved(response.saved ?? null);
            setDirty(false);
            setExitExamOpened(false);
            setJustification("");
            setNotice({
                color: "green",
                message: "Exit-exam request submitted for coordinator review.",
            });
        });
    }

    const readOnly = saved?.status === "submitted" || saved?.status === "accepted";
    const plan = data?.plan;
    const orderedTerms = plan
        ? [...plan.terms].sort((a, b) => SEASON_ORDER[a.season] - SEASON_ORDER[b.season])
        : [];
    const status: { label: string; color: StatTone } | null = !plan
        ? null
        : saved?.status === "accepted"
          ? { label: "Accepted", color: "green" }
          : saved?.status === "submitted"
            ? { label: "Submitted", color: "brand" }
            : plan.violations.length > 0
              ? { label: "Has problems", color: "red" }
              : plan.complete
                ? { label: "Complete", color: "green" }
                : { label: "Incomplete", color: "orange" };

    const draftState = dirty
        ? "Unsaved changes"
        : saved
          ? `Draft saved ${formatDateTime(saved.savedAt)}`
          : "Not saved";

    return (
        <PageStack>
            <PageBack to={`/advising-students/${encodeURIComponent(studentId)}`} label="Back" />

            {!allowed && <ErrorState message="Only advisors can create graduation plans." />}
            {error && <ErrorState message={error} />}
            {notice && (
                <Alert
                    color={notice.color}
                    withCloseButton
                    closeButtonLabel="Dismiss"
                    onClose={() => setNotice(null)}
                >
                    {notice.message}
                </Alert>
            )}

            {allowed && !data && !error && <LoadingState label="Loading graduation plan…" />}

            {data && plan && status && (
                <>
                    <StatStrip
                        items={[
                            {
                                label: "Failed courses placed",
                                value: `${plan.summary.assignedCourses} / ${plan.summary.remainingCourses}`,
                                tone: "brand",
                            },
                            {
                                label: "Credit hours placed",
                                value: `${plan.summary.assignedCredits} / ${plan.summary.remainingCredits}`,
                                tone: "brand",
                            },
                            {
                                label: "Not assigned",
                                value: plan.unassigned.length,
                                tone: plan.unassigned.length > 0 ? "orange" : "green",
                            },
                            { label: "Plan status", value: status.label, tone: status.color },
                        ]}
                    />

                    <Panel
                        title={data.student.fullName}
                        description={`${data.student.studentId} · ${data.student.major} semester ${data.student.currentSemester} · ${
                            readOnly
                                ? `${saved?.status === "accepted" ? "Accepted plan" : "Submitted"} ${
                                      saved?.submittedAt ? formatDateTime(saved.submittedAt) : ""
                                  }`.trim()
                                : draftState
                        }`}
                        actions={
                            readOnly ? (
                                <Group gap={8}>
                                    <IconLock size={18} color="var(--app-text-muted)" />
                                    <Text fz={14} c="dimmed">
                                        Read-only
                                    </Text>
                                </Group>
                            ) : (
                                <>
                                    <Button
                                        variant="subtle"
                                        color="gray"
                                        leftSection={<IconRefresh size={16} />}
                                        disabled={busy || plan.summary.assignedCourses === 0}
                                        onClick={handleClearAll}
                                    >
                                        Clear all
                                    </Button>
                                    {saved && (
                                        <Button
                                            variant="light"
                                            color="red"
                                            leftSection={<IconTrash size={16} />}
                                            disabled={busy}
                                            onClick={() => setConfirming("delete")}
                                        >
                                            Delete draft
                                        </Button>
                                    )}
                                    {data.exitExam.eligibility.eligible &&
                                        data.exitExam.request?.status !== "pending" &&
                                        data.exitExam.request?.status !== "approved" && (
                                            <Button
                                                variant="light"
                                                color="orange"
                                                leftSection={<IconCertificate size={16} />}
                                                disabled={busy}
                                                onClick={() => setExitExamOpened(true)}
                                            >
                                                Request exit exam
                                            </Button>
                                        )}
                                    <Button
                                        variant="default"
                                        loading={busy}
                                        disabled={plan.violations.length > 0}
                                        onClick={handleSave}
                                    >
                                        Save draft
                                    </Button>
                                    <Button
                                        variant="filled"
                                        color="brand"
                                        leftSection={<IconSend size={16} />}
                                        disabled={busy || !plan.complete}
                                        title={
                                            plan.complete
                                                ? undefined
                                                : "Assign every failed course to a valid term first"
                                        }
                                        onClick={() => setConfirming("submit")}
                                    >
                                        Submit plan
                                    </Button>
                                </>
                            )
                        }
                    >
                        <Stack gap={12}>
                            {readOnly && (
                                <Alert color="brand" icon={<IconLock size={20} />}>
                                    {saved?.status === "accepted"
                                        ? "This plan was accepted by the coordinator and is permanently read-only."
                                        : "This plan was submitted and is read-only while it awaits the coordinator's decision."}
                                </Alert>
                            )}

                            {!readOnly && saved?.lastReview?.decision === "rejected" && (
                                <Alert color="red" title="Coordinator requested changes">
                                    {saved.lastReview.responseNote}
                                </Alert>
                            )}

                            {!readOnly && !data.exitExam.request && (
                                <Alert
                                    color={data.exitExam.eligibility.eligible ? "orange" : "gray"}
                                    title={
                                        data.exitExam.eligibility.eligible
                                            ? "Eligible for an exit-exam request"
                                            : "Exit-exam request not available"
                                    }
                                    icon={<IconCertificate size={20} />}
                                >
                                    {data.exitExam.eligibility.reason}
                                </Alert>
                            )}

                            {data.exitExam.request && (
                                <Alert
                                    color={
                                        data.exitExam.request.status === "approved"
                                            ? "green"
                                            : data.exitExam.request.status === "rejected"
                                              ? "red"
                                              : "orange"
                                    }
                                    title={`Exit exam · ${data.exitExam.request.courseCode} · ${data.exitExam.request.status}`}
                                    icon={<IconCertificate size={20} />}
                                >
                                    <Text fz={14}>{data.exitExam.request.justification}</Text>
                                    {data.exitExam.request.responseNote && (
                                        <Text fz={14} fw={600} mt={6}>
                                            Coordinator response:{" "}
                                            {data.exitExam.request.responseNote}
                                        </Text>
                                    )}
                                </Alert>
                            )}

                            {!readOnly && plan.violations.length > 0 && (
                                <Alert
                                    color="red"
                                    icon={<IconAlertTriangle size={20} />}
                                    title="Fix before saving"
                                >
                                    <Stack gap={4}>
                                        {plan.violations.map((violation) => (
                                            <Text key={violation.message} fz={14}>
                                                {violation.message}
                                            </Text>
                                        ))}
                                    </Stack>
                                </Alert>
                            )}

                            {plan.exitExam && (
                                <RecordRow>
                                    <Group justify="space-between" align="flex-start" wrap="wrap">
                                        <Box>
                                            <Text fz={12} c="dimmed">
                                                Approved exit-exam representation
                                            </Text>
                                            <Text fz={14} fw={650}>
                                                {plan.exitExam.course.courseCode} ·{" "}
                                                {plan.exitExam.course.courseName}
                                            </Text>
                                            <Text fz={13} c="dimmed" mt={2}>
                                                This course is covered by the approved exit exam and
                                                does not need a term assignment.
                                            </Text>
                                        </Box>
                                        <Badge color="green" variant="light" size="md">
                                            Approved exception
                                        </Badge>
                                    </Group>
                                </RecordRow>
                            )}
                        </Stack>
                    </Panel>

                    <SimpleGrid cols={{ base: 1, md: 3 }} spacing={16}>
                        {orderedTerms.map((term) => (
                            <TermColumn
                                key={term.key}
                                term={term}
                                terms={orderedTerms}
                                busy={busy}
                                readOnly={readOnly}
                                onMove={handleMove}
                            />
                        ))}
                    </SimpleGrid>

                    {plan.unassigned.length > 0 && (
                        <UnassignedPanel
                            courses={plan.unassigned}
                            terms={orderedTerms}
                            busy={busy}
                            readOnly={readOnly}
                            onMove={handleMove}
                        />
                    )}
                </>
            )}

            <Modal
                opened={confirming === "delete"}
                onClose={() => setConfirming(null)}
                title="Delete this draft?"
                size="sm"
            >
                <Stack gap={20}>
                    <Text fz={15}>
                        The saved draft is removed, and the plan starts again with every failed
                        course unassigned.
                    </Text>
                    <Group justify="flex-end" gap={10}>
                        <Button variant="default" onClick={() => setConfirming(null)}>
                            Cancel
                        </Button>
                        <Button color="red" onClick={handleDelete}>
                            Delete draft
                        </Button>
                    </Group>
                </Stack>
            </Modal>

            <Modal
                opened={exitExamOpened}
                onClose={() => setExitExamOpened(false)}
                title="Request an exit exam"
                size="md"
            >
                <Stack gap={16}>
                    <Alert color="orange" variant="light">
                        {data?.exitExam.eligibility.course?.courseCode} is the student's only
                        remaining failed course. {data?.exitExam.eligibility.reason}
                    </Alert>
                    <Box>
                        <Text fz={14} fw={600} mb={6}>
                            Why can this course not be placed?{" "}
                            <Text span c="red">
                                *
                            </Text>
                        </Text>
                        <Textarea
                            value={justification}
                            onChange={(event) => setJustification(event.currentTarget.value)}
                            minRows={4}
                            maxLength={2000}
                            placeholder="Explain the offering, prerequisite, or credit-limit constraint."
                            aria-label="Exit exam justification"
                        />
                        <Text fz={12} c="dimmed" mt={4}>
                            At least 10 characters · {justification.trim().length}/2000
                        </Text>
                    </Box>
                    <Group justify="flex-end">
                        <Button variant="default" onClick={() => setExitExamOpened(false)}>
                            Cancel
                        </Button>
                        <Button
                            color="orange"
                            loading={busy}
                            disabled={justification.trim().length < 10}
                            onClick={handleExitExamRequest}
                        >
                            Submit request
                        </Button>
                    </Group>
                </Stack>
            </Modal>

            <Modal
                opened={confirming === "submit"}
                onClose={() => setConfirming(null)}
                title="Submit this graduation plan?"
                size="sm"
            >
                <Stack gap={20}>
                    <Text fz={15}>
                        The coordinator will review it. Once submitted it can no longer be changed
                        or deleted.
                    </Text>
                    <Group justify="flex-end" gap={10}>
                        <Button variant="default" onClick={() => setConfirming(null)}>
                            Cancel
                        </Button>
                        <Button color="brand" onClick={handleSubmit}>
                            Submit plan
                        </Button>
                    </Group>
                </Stack>
            </Modal>

            <Stack
                gap={10}
                pos="fixed"
                bottom={20}
                right={20}
                w={380}
                maw="calc(100vw - 40px)"
                style={{ zIndex: 400 }}
                role="status"
                aria-live="polite"
            >
                {toasts.map((toast) => (
                    <Notification
                        key={toast.id}
                        color="orange"
                        radius="lg"
                        withBorder
                        closeButtonProps={{ "aria-label": "Dismiss" }}
                        onClose={() =>
                            setToasts((current) => current.filter((t) => t.id !== toast.id))
                        }
                    >
                        <Text fz={15}>{toast.message}</Text>
                    </Notification>
                ))}
            </Stack>
        </PageStack>
    );
}
