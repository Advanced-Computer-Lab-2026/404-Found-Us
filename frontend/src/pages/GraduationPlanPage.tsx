import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import {
    Alert,
    Badge,
    Box,
    Button,
    Group,
    Menu,
    Modal,
    Pagination,
    Paper,
    Progress,
    SimpleGrid,
    Stack,
    Text,
    Textarea,
    Tooltip,
} from "@mantine/core";
import {
    IconAlertTriangle,
    IconArrowBackUp,
    IconArrowsExchange,
    IconCertificate,
    IconCheck,
    IconChevronLeft,
    IconLock,
    IconMessage,
    IconRefresh,
    IconSend,
    IconTrash,
} from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { requestExitExam } from "../api/exitExams.ts";
import { ApiError } from "../api/client.ts";
import { useAuth } from "../context/AuthContext.tsx";
import {
    deleteGraduationPlan,
    acceptGraduationPlan,
    getGraduationPlan,
    getMyGraduationPlan,
    getSubmittedGraduationPlan,
    rejectGraduationPlan,
    placementsOf,
    planStatusLabel,
    previewGraduationPlan,
    saveGraduationPlan,
    submitGraduationPlan,
    type GraduationPlanResponse,
    type PlanPerson,
    type PlanStudent,
    type SavedPlan,
    type PlanTerm,
    type PlannedCourse,
    type UnassignedCourse,
} from "../api/graduationPlans.ts";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { showSuccess } from "../utils/feedback.ts";
import { errorMessage } from "../utils/errors.ts";
import { formatDateTime } from "../utils/format.ts";
import { UnsavedChangesGuard } from "../components/ui/UnsavedChangesGuard.tsx";
import { LoadingState, ErrorState, NoAccess, EmptyState } from "../components/ui/PageStates.tsx";

/*
 * Term columns page their courses so the whole plan fits the window, like
 * the students list. Course rows have a fixed height, so the number that fit
 * is known before they render.
 */
const COURSE_ROW = 64;
// A column's padding, title, year, credit bar and pager around its course rows.
const COLUMN_CHROME = 178;
// Space kept under the plan for the page margin.
const PAGE_BOTTOM = 24;
// Gap between the term columns and the "Not assigned" panel (the Stack's gap).
const SECTION_GAP = 24;
const MIN_ROWS = 3;

// The card style used across the app (Student details, Academic History, ...).
const CARD = {
    bg: "white",
    radius: 24,
    p: "lg",
    withBorder: true,
    style: { borderColor: "var(--mantine-color-gray-1)" },
} as const;

/** "Semester 9 · Winter", "Summer · after semester 8", or just the season if unknown. */
function termTitle(term: PlanTerm): string {
    if (typeof term.semester !== "number") return term.season;
    return term.season === "Summer"
        ? `Summer · after semester ${term.semester}`
        : `Semester ${term.semester} · ${term.season}`;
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
    fixedHeight,
}: {
    course: PlannedCourse;
    children?: React.ReactNode;
    reason?: string;
    /** Term columns use one row height so their pages can be worked out. */
    fixedHeight?: number;
}) {
    return (
        <Group
            justify="space-between"
            wrap="nowrap"
            gap={10}
            py={fixedHeight ? 0 : 10}
            h={fixedHeight}
        >
            <Box style={{ minWidth: 0 }}>
                <Group gap={8} wrap="nowrap">
                    <Text fz={16} fw={600}>
                        {course.courseCode}
                    </Text>
                    <Text fz={14} c="dimmed" style={{ whiteSpace: "nowrap" }}>
                        {course.creditHours} h
                    </Text>
                    {course.fixed ? (
                        <Badge color="gray" variant="light" size="md">
                            Regular
                        </Badge>
                    ) : (
                        <Badge color="red" variant="light" size="md">
                            Failed
                        </Badge>
                    )}
                </Group>
                <Text fz={14} c="dimmed" truncate>
                    {course.courseName}
                </Text>
                {reason && (
                    <Text fz={14} c="orange.8" mt={2}>
                        {reason}
                    </Text>
                )}
            </Box>
            {children}
        </Group>
    );
}

function TermColumn({
    term,
    terms,
    busy,
    readOnly,
    rowsPerPage,
    listRows,
    onMove,
}: {
    term: PlanTerm;
    terms: PlanTerm[];
    busy: boolean;
    readOnly: boolean;
    /** How many course rows fit on screen. */
    rowsPerPage: number;
    /** Rows of space every column keeps, so the columns and their pagers line up. */
    listRows: number;
    onMove: (courseCode: string, termKey: string | null) => void;
}) {
    const percent = Math.min(100, (term.totalCredits / term.creditLimit) * 100);

    // Failed courses first: they are the ones the advisor works with, so a
    // course moved here shows on the first page.
    const ordered = [
        ...term.courses.filter((course) => !course.fixed),
        ...term.courses.filter((course) => course.fixed),
    ];
    const [page, setPage] = useState(1);
    const totalPages = Math.max(1, Math.ceil(ordered.length / rowsPerPage));
    const currentPage = Math.min(page, totalPages);
    const pageCourses = ordered.slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage);

    return (
        <Paper {...CARD}>
            <Stack gap={12}>
                <Box>
                    <Group justify="space-between" align="baseline">
                        <Text fz={18} fw={600}>
                            {termTitle(term)}
                        </Text>
                        <Text fz={14} fw={600} c={loadColor(term) === "red" ? "red" : undefined}>
                            {term.totalCredits} / {term.creditLimit} h
                        </Text>
                    </Group>
                    <Text fz={14} c="dimmed">
                        {term.academicYear}
                        {term.offeringsSource === "catalogue" && " · catalogue season"}
                    </Text>
                </Box>
                <Progress
                    value={percent}
                    color={loadColor(term)}
                    size="md"
                    radius="xl"
                    aria-label={`${term.key} credit load`}
                />

                {term.courses.length === 0 ? (
                    <Text fz={14} c="dimmed" ta="center" py={16} mih={listRows * COURSE_ROW}>
                        No courses
                    </Text>
                ) : (
                    <Stack gap={0} mih={listRows * COURSE_ROW}>
                        {pageCourses.map((course) => (
                            <CourseLine
                                key={course.courseCode}
                                course={course}
                                fixedHeight={COURSE_ROW}
                            >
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

                {totalPages > 1 && (
                    <Group justify="center">
                        <Pagination
                            value={currentPage}
                            onChange={setPage}
                            total={totalPages}
                            siblings={1}
                            boundaries={1}
                            size="md"
                            radius="md"
                            color="brand"
                            aria-label={`${term.key} course pages`}
                        />
                    </Group>
                )}
            </Stack>
        </Paper>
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
        <Paper {...CARD}>
            <Text fz={18} fw={600} mb={4}>
                Not assigned ({courses.length})
            </Text>
            <SimpleGrid cols={{ base: 1, md: 2 }} spacing={24} verticalSpacing={0}>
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
        </Paper>
    );
}

/** The page's data: an advisor's own plan, or a submitted plan opened by id (Req 110). */
type PlanView = Omit<GraduationPlanResponse, "student"> & {
    student: PlanStudent | null;
    advisor?: PlanPerson | null;
};

/**
 * Req 103-107: an advisor places every failed course in the next three terms.
 * Opened as /graduation-plans/submitted/:planId it is a read-only view of a
 * submitted plan, for its Advisor or any Coordinator (Req 110). With `own`
 * (/my-graduation-plan) it is the signed-in Advising Student's accepted plan
 * (Req 114), read-only.
 */
export function GraduationPlanPage({ own = false }: { own?: boolean }) {
    const { studentId = "", planId } = useParams();
    const viewingSubmitted = planId !== undefined;
    const navigate = useNavigate();
    const { user } = useAuth();
    const allowed = own
        ? user?.role === "Advising Student"
        : viewingSubmitted
          ? user?.role === "Advisor" || user?.role === "Coordinator"
          : user?.role === "Advisor";

    const [data, setData] = useState<PlanView | null>(null);
    const [error, setError] = useState<string | null>(null);
    // Req 114: the student has no accepted plan yet, which is not an error.
    const [noPlanYet, setNoPlanYet] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [notice, setNotice] = useState<{ color: string; message: string } | null>(null);
    const [busy, setBusy] = useState(false);
    const [dirty, setDirty] = useState(false);
    const [saved, setSaved] = useState<SavedPlan | null>(null);
    const [confirming, setConfirming] = useState<"delete" | "submit" | null>(null);
    // Req 113: the Coordinator's decision being written, and its response note.
    const [deciding, setDeciding] = useState<"accept" | "reject" | null>(null);
    const [note, setNote] = useState("");
    // Req 108: the Advisor's exit-exam request being written.
    const [exitExamOpened, setExitExamOpened] = useState(false);
    const [justification, setJustification] = useState("");

    // How many course rows fit between the top of the term columns and the
    // bottom of the window, leaving room for the "Not assigned" panel.
    const pageRef = useRef<HTMLDivElement>(null);
    const termsRef = useRef<HTMLDivElement>(null);
    const unassignedRef = useRef<HTMLDivElement>(null);
    const [rowsPerPage, setRowsPerPage] = useState(5);
    const hasPlan = data !== null;

    useLayoutEffect(() => {
        function measure() {
            const grid = termsRef.current;
            if (!grid) return;
            const top = grid.getBoundingClientRect().top + window.scrollY;
            const below = unassignedRef.current
                ? unassignedRef.current.offsetHeight + SECTION_GAP
                : 0;
            const available = window.innerHeight - top - COLUMN_CHROME - below - PAGE_BOTTOM;
            setRowsPerPage(Math.max(MIN_ROWS, Math.floor(available / COURSE_ROW)));
        }

        measure();
        // Alerts, the toolbar wrapping and the "Not assigned" panel coming and
        // going all change the page's own height (the body keeps the window's).
        const observer = new ResizeObserver(measure);
        if (pageRef.current) observer.observe(pageRef.current);
        window.addEventListener("resize", measure);
        return () => {
            observer.disconnect();
            window.removeEventListener("resize", measure);
        };
    }, [hasPlan]);

    // No pop-ups: credit loads, unassigned reasons and rule problems are all
    // shown on the page itself, so the plan's ux_warnings are not displayed.
    function apply(response: PlanView) {
        setData(response);
    }

    useEffect(() => {
        if (!allowed) return;
        let cancelled = false;
        const load: Promise<PlanView> = own
            ? getMyGraduationPlan()
            : viewingSubmitted
              ? getSubmittedGraduationPlan(planId)
              : getGraduationPlan(studentId);
        load
            .then((response) => {
                if (cancelled) return;
                setSaved(response.saved ?? null);
                apply(response);
            })
            .catch((err: unknown) => {
                if (cancelled) return;
                if (own && err instanceof ApiError && err.status === 404) setNoPlanYet(true);
                else setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
        // apply only touches state setters and refs.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [allowed, own, studentId, planId, attempt]);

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
                showSuccess("Draft saved");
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
            showSuccess("Draft deleted");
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
                showSuccess("Plan submitted", "It now awaits the coordinator's decision.");
            } catch (err) {
                if (err instanceof ApiError && err.status === 422) {
                    setNotice({ color: "red", message: err.message });
                    return;
                }
                throw err;
            }
        });
    }

    // Req 108: asks the Coordinator for an exit exam for the one failed course
    // that cannot be placed. The server checks eligibility itself.
    function handleExitExamRequest() {
        setExitExamOpened(false);
        void run(async () => {
            await requestExitExam(studentId, justification.trim());
            const response = await getGraduationPlan(studentId);
            apply(response);
            setSaved(response.saved ?? null);
            setDirty(false);
            setJustification("");
            showSuccess("Exit-exam request sent", "The coordinator will review it.");
        });
    }

    // Req 113: accepting keeps the plan here as accepted; rejecting sends it
    // back to its Advisor as a private draft, so the Coordinator returns to
    // the list, where it no longer appears.
    function handleDecide() {
        if (!deciding || !planId) return;
        const outcome = deciding;
        const text = note.trim();
        // Closed first so an error shows on the page; the note is kept for a retry.
        setDeciding(null);
        void run(async () => {
            if (outcome === "accept") {
                const response = await acceptGraduationPlan(planId, text);
                setSaved(response.saved);
                showSuccess("Plan accepted");
            } else {
                await rejectGraduationPlan(planId, text);
                showSuccess("Plan rejected", "It was returned to its advisor as a draft.");
                navigate("/graduation-plans/submitted");
            }
            setNote("");
        });
    }

    const canDecide =
        viewingSubmitted && user?.role === "Coordinator" && saved?.status === "submitted";
    const exitExam = data?.exitExam;
    const exitExamRequest = exitExam?.request ?? null;
    // Req 108: the button shows whenever the student has exactly one failed
    // course (the only case an exit exam is for) and no request is waiting or
    // approved. It works only when that course cannot be placed; otherwise it
    // is disabled and says why.
    const showExitExamButton =
        !!exitExam?.eligibility.course &&
        exitExamRequest?.status !== "pending" &&
        exitExamRequest?.status !== "approved";
    const canRequestExitExam = showExitExamButton && !!exitExam?.eligibility.eligible;
    const review = saved?.lastReview ?? null;

    // Anything past a draft (submitted, and later decided) is read-only.
    const readOnly = own || viewingSubmitted || (saved !== null && saved.status !== "draft");
    const plan = data?.plan;
    const student = data?.student;
    const backTo = viewingSubmitted
        ? { path: "/graduation-plans/submitted", label: "Submitted plans" }
        : { path: "/graduation-plans", label: "Graduation plans" };
    const status = !plan
        ? null
        : readOnly
          ? planStatusLabel(saved ?? { status: "submitted" })
          : plan.violations.length > 0
            ? "Has problems"
            : plan.complete
              ? "Complete"
              : "Incomplete";

    return (
        <Stack gap={24} ref={pageRef}>
            {!own && (
                <Box>
                    <Button
                        variant="subtle"
                        color="brand"
                        size="compact-md"
                        leftSection={<IconChevronLeft size={18} />}
                        onClick={() => navigate(backTo.path)}
                        styles={{ root: { paddingLeft: 0 } }}
                    >
                        {backTo.label}
                    </Button>
                </Box>
            )}

            <AppHeader
                title="Graduation plan"
                subtitle={
                    student
                        ? [
                              student.fullName,
                              student.studentId,
                              `${student.major} semester ${student.currentSemester}`,
                              data?.advisor ? `Advisor: ${data.advisor.fullName}` : null,
                          ]
                              .filter(Boolean)
                              .join(" · ")
                        : own
                          ? "Your accepted plan for completing your remaining courses"
                          : "Failed courses in the Summer after semester 8 and semesters 9 and 10"
                }
            />

            {!allowed && (
                <NoAccess
                    text={
                        own
                            ? "Only advising students can view their graduation plan."
                            : viewingSubmitted
                              ? "Only advisors and coordinators can view submitted graduation plans."
                              : "Only advisors can create graduation plans."
                    }
                />
            )}
            {error && (
                <ErrorState
                    message={error}
                    onRetry={() => {
                        setError(null);
                        setAttempt((value) => value + 1);
                    }}
                />
            )}
            {noPlanYet && (
                <EmptyState
                    framed
                    icon={<IconCertificate size={24} />}
                    title="No graduation plan yet"
                    text="Your plan appears here once your advisor submits it and the coordinator accepts it."
                />
            )}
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

            {allowed && !data && !error && !noPlanYet && <LoadingState />}

            {data && plan && status && (
                <>
                    <Paper {...CARD}>
                        <Group justify="space-between" gap={16} wrap="wrap">
                            <Group gap={28} wrap="wrap">
                                <Box>
                                    <Text fz={14} c="dimmed">
                                        Failed courses placed
                                    </Text>
                                    <Text fz={18} fw={700}>
                                        {plan.summary.assignedCourses} / {plan.summary.remainingCourses}
                                    </Text>
                                </Box>
                                <Box>
                                    <Text fz={14} c="dimmed">
                                        Credit hours
                                    </Text>
                                    <Text fz={18} fw={700}>
                                        {plan.summary.assignedCredits} / {plan.summary.remainingCredits}
                                    </Text>
                                </Box>
                                <Box>
                                    <Text fz={14} c="dimmed">
                                        Status
                                    </Text>
                                    <StatusBadge status={status} size="xl" mt={4} />
                                </Box>
                            </Group>

                            {readOnly ? (
                                <Group gap={10}>
                                    <IconLock size={18} color="var(--mantine-color-gray-6)" />
                                    <Text fz={14} c="dimmed">
                                        Submitted {saved?.submittedAt ? formatDateTime(saved.submittedAt) : ""}
                                    </Text>
                                    {canDecide && (
                                        <>
                                            <Button
                                                variant="light"
                                                color="red"
                                                leftSection={<IconArrowBackUp size={18} />}
                                                disabled={busy}
                                                onClick={() => setDeciding("reject")}
                                            >
                                                Reject
                                            </Button>
                                            <Button
                                                color="green"
                                                leftSection={<IconCheck size={18} />}
                                                disabled={busy}
                                                onClick={() => setDeciding("accept")}
                                            >
                                                Accept
                                            </Button>
                                        </>
                                    )}
                                </Group>
                            ) : (
                                <Group gap={10}>
                                    <Text fz={14} c="dimmed">
                                        {dirty
                                            ? "Unsaved changes"
                                            : saved
                                              ? `Draft saved ${formatDateTime(saved.savedAt)}`
                                              : "Not saved"}
                                    </Text>
                                    <Button
                                        variant="light"
                                        leftSection={<IconRefresh size={18} />}
                                        disabled={busy || plan.summary.assignedCourses === 0}
                                        onClick={handleClearAll}
                                    >
                                        Clear all
                                    </Button>
                                    {saved && (
                                        <Button
                                            variant="light"
                                            color="red"
                                            leftSection={<IconTrash size={18} />}
                                            disabled={busy}
                                            onClick={() => setConfirming("delete")}
                                        >
                                            Delete draft
                                        </Button>
                                    )}
                                    <Button
                                        variant="light"
                                        loading={busy}
                                        disabled={plan.violations.length > 0}
                                        onClick={handleSave}
                                    >
                                        Save draft
                                    </Button>
                                    <Button
                                        color="brand"
                                        leftSection={<IconSend size={18} />}
                                        disabled={busy || !plan.complete}
                                        title={
                                            plan.complete
                                                ? undefined
                                                : "Assign every failed course to a valid term (or get an approved exit exam) first"
                                        }
                                        onClick={() => setConfirming("submit")}
                                    >
                                        Submit plan
                                    </Button>
                                    {showExitExamButton && (
                                        <Tooltip
                                            label={`Not available: ${exitExam?.eligibility.reason ?? ""}`}
                                            disabled={canRequestExitExam}
                                            multiline
                                            w={320}
                                            withArrow
                                        >
                                            {/* A span, so the tooltip still shows on a disabled button. */}
                                            <span>
                                                <Button
                                                    variant="light"
                                                    color="orange"
                                                    leftSection={<IconCertificate size={18} />}
                                                    disabled={busy || !canRequestExitExam}
                                                    onClick={() => setExitExamOpened(true)}
                                                >
                                                    Request exit exam
                                                </Button>
                                            </span>
                                        </Tooltip>
                                    )}
                                </Group>
                            )}
                        </Group>
                    </Paper>

                    {/* For the Advisor who submitted it; the Coordinator has Accept and Reject instead. */}
                    {readOnly && saved?.status === "submitted" && user?.role === "Advisor" && (
                        <Alert color="brand" radius="lg" icon={<IconLock size={20} />}>
                            This plan was submitted and is read-only while it awaits the
                            coordinator's decision.
                        </Alert>
                    )}

                    {/* Req 113: the Coordinator's response note. */}
                    {review && (
                        <Alert
                            radius="lg"
                            icon={<IconMessage size={20} />}
                            color={
                                saved?.status === "accepted"
                                    ? "green"
                                    : saved?.status === "draft"
                                      ? "red"
                                      : "gray"
                            }
                            title={
                                saved?.status === "accepted"
                                    ? `Accepted by ${review.reviewerName} · ${formatDateTime(review.reviewedAt)}`
                                    : saved?.status === "draft"
                                      ? `Returned by ${review.reviewerName} · ${formatDateTime(review.reviewedAt)}`
                                      : `Previously returned by ${review.reviewerName} · ${formatDateTime(review.reviewedAt)}`
                            }
                        >
                            <Text fz={14} style={{ whiteSpace: "pre-wrap" }}>
                                {review.note}
                            </Text>
                            {saved?.status === "accepted" && (
                                <Text fz={14} c="dimmed" mt={4}>
                                    The student can complete the remaining graduation requirements
                                    within one year.
                                </Text>
                            )}
                            {saved?.status === "draft" && (
                                <Text fz={14} c="dimmed" mt={4}>
                                    Correct the plan and submit it again.
                                </Text>
                            )}
                        </Alert>
                    )}

                    {/* Req 108: only shown when the student qualifies, to keep the page quiet. */}
                    {!readOnly && canRequestExitExam && !exitExamRequest && exitExam && (
                        <Alert
                            color="orange"
                            radius="lg"
                            icon={<IconCertificate size={20} />}
                            title={`${exitExam.eligibility.course?.courseCode ?? "This course"} can be covered by an exit exam`}
                        >
                            {exitExam.eligibility.reason} It is the student's only failed course, so
                            you can request an exit exam for it.
                        </Alert>
                    )}

                    {/* Req 109: the request and the Coordinator's response. */}
                    {exitExamRequest && !plan.exitExam && (
                        <Alert
                            radius="lg"
                            icon={<IconCertificate size={20} />}
                            color={
                                exitExamRequest.status === "approved"
                                    ? "green"
                                    : exitExamRequest.status === "rejected"
                                      ? "red"
                                      : "orange"
                            }
                            title={
                                exitExamRequest.status === "pending"
                                    ? `Exit exam for ${exitExamRequest.courseCode} awaits the coordinator`
                                    : exitExamRequest.status === "rejected"
                                      ? `Exit exam for ${exitExamRequest.courseCode} rejected`
                                      : `Exit exam for ${exitExamRequest.courseCode} approved`
                            }
                        >
                            {exitExamRequest.responseNote ? (
                                <Text fz={14}>Coordinator: {exitExamRequest.responseNote}</Text>
                            ) : (
                                <Text fz={14}>{exitExamRequest.justification}</Text>
                            )}
                            {exitExamRequest.status === "rejected" && !readOnly && (
                                <Text fz={14} c="dimmed" mt={4}>
                                    Place the course in a valid term before submitting the plan.
                                </Text>
                            )}
                        </Alert>
                    )}

                    {/* Req 107/109: the approved exit exam stands in for the course. */}
                    {plan.exitExam && (
                        <Paper {...CARD}>
                            <Group justify="space-between" align="center" wrap="wrap" gap={12}>
                                <Box>
                                    <Group gap={8}>
                                        <Text fz={16} fw={600}>
                                            {plan.exitExam.course.courseCode}
                                        </Text>
                                        <Text fz={14} c="dimmed">
                                            {plan.exitExam.course.creditHours} h ·{" "}
                                            {plan.exitExam.course.courseName}
                                        </Text>
                                    </Group>
                                    <Text fz={14} c="dimmed">
                                        Covered by an approved exit exam, so it needs no term.
                                        {plan.exitExam.responseNote
                                            ? ` Coordinator: ${plan.exitExam.responseNote}`
                                            : ""}
                                    </Text>
                                </Box>
                                <Badge color="green" variant="light" size="lg" tt="none">
                                    Exit exam approved
                                </Badge>
                            </Group>
                        </Paper>
                    )}

                    {!readOnly && plan.violations.length > 0 && (
                        <Alert color="red" radius="lg" icon={<IconAlertTriangle size={20} />} title="Fix before saving">
                            <Stack gap={4}>
                                {plan.violations.map((violation) => (
                                    <Text key={violation.message} fz={14}>
                                        {violation.message}
                                    </Text>
                                ))}
                            </Stack>
                        </Alert>
                    )}

                    <SimpleGrid ref={termsRef} cols={{ base: 1, md: 3 }} spacing={16}>
                        {plan.terms.map((term) => (
                            <TermColumn
                                key={term.key}
                                term={term}
                                terms={plan.terms}
                                busy={busy}
                                readOnly={readOnly}
                                rowsPerPage={rowsPerPage}
                                listRows={Math.min(
                                    rowsPerPage,
                                    Math.max(1, ...plan.terms.map((t) => t.courses.length)),
                                )}
                                onMove={handleMove}
                            />
                        ))}
                    </SimpleGrid>

                    {plan.unassigned.length > 0 && (
                        <Box ref={unassignedRef}>
                            <UnassignedPanel
                                courses={plan.unassigned}
                                terms={plan.terms}
                                busy={busy}
                                readOnly={readOnly}
                                onMove={handleMove}
                            />
                        </Box>
                    )}
                </>
            )}

            <Modal
                opened={confirming === "delete"}
                onClose={() => setConfirming(null)}
                title="Delete this draft?"
                centered
                radius="lg"
                size="sm"
                styles={{ title: { fontWeight: 600 } }}
            >
                <Stack gap={20}>
                    <Text fz={14}>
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
                opened={confirming === "submit"}
                onClose={() => setConfirming(null)}
                title="Submit this graduation plan?"
                centered
                radius="lg"
                size="sm"
                styles={{ title: { fontWeight: 600 } }}
            >
                <Stack gap={20}>
                    <Text fz={14}>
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

            <Modal
                opened={deciding !== null}
                onClose={() => setDeciding(null)}
                title={deciding === "accept" ? "Accept this graduation plan?" : "Reject this graduation plan?"}
                centered
                radius="lg"
                styles={{ title: { fontWeight: 600 } }}
            >
                <Stack gap={16}>
                    <Text fz={14}>
                        {deciding === "accept"
                            ? "Accepting confirms that the student can complete the remaining graduation requirements within one year."
                            : `The plan goes back to ${data?.advisor?.fullName ?? "its advisor"} as a private draft to correct and resubmit. It leaves your list until then.`}
                    </Text>
                    <Textarea
                        label="Response note"
                        description={
                            deciding === "accept"
                                ? "Shown to the advisor with the decision."
                                : "Tell the advisor what to change."
                        }
                        placeholder="Write your note"
                        value={note}
                        onChange={(event) => setNote(event.currentTarget.value)}
                        autosize
                        minRows={3}
                        maxRows={8}
                        maxLength={1000}
                        required
                        data-autofocus
                    />
                    <Group justify="flex-end" gap={10}>
                        <Button variant="default" onClick={() => setDeciding(null)}>
                            Cancel
                        </Button>
                        <Button
                            color={deciding === "accept" ? "green" : "red"}
                            loading={busy}
                            disabled={note.trim() === ""}
                            onClick={handleDecide}
                        >
                            {deciding === "accept" ? "Accept plan" : "Reject plan"}
                        </Button>
                    </Group>
                </Stack>
            </Modal>

            <Modal
                opened={exitExamOpened}
                onClose={() => setExitExamOpened(false)}
                title="Request an exit exam"
                centered
                radius="lg"
                styles={{ title: { fontWeight: 600 } }}
            >
                <Stack gap={16}>
                    <Text fz={14}>
                        {exitExam?.eligibility.course?.courseCode} is the student's only remaining
                        failed course and cannot be repeated before graduation:{" "}
                        {exitExam?.eligibility.reason}
                    </Text>
                    <Textarea
                        label="Why can this course not be placed?"
                        description="Explain the offering, prerequisite or credit-limit problem. At least 10 characters."
                        placeholder="Write your justification"
                        value={justification}
                        onChange={(event) => setJustification(event.currentTarget.value)}
                        autosize
                        minRows={3}
                        maxRows={8}
                        maxLength={2000}
                        required
                        data-autofocus
                    />
                    <Group justify="flex-end" gap={10}>
                        <Button variant="default" onClick={() => setExitExamOpened(false)}>
                            Cancel
                        </Button>
                        <Button
                            color="orange"
                            loading={busy}
                            disabled={justification.trim().length < 10}
                            onClick={handleExitExamRequest}
                        >
                            Send request
                        </Button>
                    </Group>
                </Stack>
            </Modal>
            <UnsavedChangesGuard when={dirty} what="graduation plan changes" />
        </Stack>
    );
}
