import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import {
    ActionIcon,
    Alert,
    Anchor,
    Avatar,
    Badge,
    Box,
    Button,
    Divider,
    Group,
    Loader,
    Modal,
    Pagination,
    Paper,
    Progress,
    Stack,
    Text,
    Textarea,
    Tabs,
    Tooltip,
} from "@mantine/core";
import {
    IconAlertTriangle,
    IconArrowBackUp,
    IconCertificate,
    IconCheck,
    IconGripVertical,
    IconLock,
    IconMessage,
    IconSend,
    IconTrash,
} from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { requestExitExam, withdrawExitExamRequest } from "../api/exitExams.ts";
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
import { formatDateTime, initials } from "../utils/format.ts";
import { UnsavedChangesGuard } from "../components/ui/UnsavedChangesGuard.tsx";
import { LoadingState, ErrorState, NoAccess, EmptyState } from "../components/ui/PageStates.tsx";

/*
 * Term columns page their courses so the whole plan fits the window, like
 * the students list. Course rows have a fixed height, so the number that fit
 * is known before they render.
 */
const COURSE_ROW = 38;
// A column's padding, title, year, credit bar and pager around its course rows.
const COLUMN_CHROME = 156;
// Space kept under the plan for the page margin.
const PAGE_BOTTOM = 16;
const MIN_ROWS = 3;

// The card style used across the app (Student details, Academic History, ...).
const CARD = {
    bg: "white",
    radius: 24,
    p: "lg",
    withBorder: true,
    style: { borderColor: "var(--mantine-color-gray-1)" },
} as const;

/** Plan terms are identified by season; the academic year is shown beneath the heading. */
function termTitle(term: PlanTerm): string {
    return term.season;
}

const SEASON_ORDER: Record<PlanTerm["season"], number> = { Winter: 0, Spring: 1, Summer: 2 };

/** Terms in display order: Winter, Spring, then Summer. Returns a copy; plan state is not mutated. */
function bySeason(terms: PlanTerm[]): PlanTerm[] {
    return [...terms].sort((a, b) => SEASON_ORDER[a.season] - SEASON_ORDER[b.season]);
}

function loadColor(term: PlanTerm): string {
    if (term.totalCredits > term.creditLimit) return "red";
    if (term.totalCredits >= term.creditLimit * 0.9) return "orange";
    return "brand";
}

/** The failed course being dragged, and the term it came from (null: the "To place" panel). */
interface DragState {
    course: PlannedCourse;
    from: string | null;
}

/**
 * Whether a course fits a term: the term offers it and has the credit hours
 * left for it. Prerequisites are checked by the server when the plan is previewed.
 */
/** A regular semester course (even one moved to another term), as opposed to a course to repeat or catch up on. */
function isRegular(course: PlannedCourse): boolean {
    return course.fixed || course.regularSemester !== undefined;
}

function fitsTerm(course: PlannedCourse, term: PlanTerm): boolean {
    // Offered there with its prerequisites earlier (the server's placeableIn),
    // and room left within the credit-hour limit.
    return (
        (course.placeableIn ?? course.offeredIn).includes(term.key) &&
        term.totalCredits + course.creditHours <= term.creditLimit
    );
}

// While a course is dragged: the places it can go are highlighted, the rest greyed out.
const DROP_OK = {
    background: "var(--mantine-color-brand-0)",
    boxShadow: "0 0 0 8px var(--mantine-color-brand-0)",
    borderRadius: 8,
} as const;
const DROP_BLOCKED = { opacity: 0.35 } as const;

function CourseLine({
    course,
    note,
    placed = false,
    showReason = true,
    fixedHeight,
    onDragStart,
    onDragEnd,
    children,
}: {
    course: PlannedCourse;
    /** Term columns use one row height so their pages can be worked out. */
    fixedHeight?: number;
    /** Given only for courses that can be dragged (failed courses in an editable plan). */
    onDragStart?: (event: React.DragEvent) => void;
    onDragEnd?: () => void;
    children?: React.ReactNode;
    /** A line about this course's state, such as its exit-exam request. */
    note?: React.ReactNode;
    /** A failed course the advisor placed in a term: tinted so it stands out from the regular load. */
    placed?: boolean;
    showReason?: boolean;
}) {
    const draggable = onDragStart !== undefined;
    // Hovering a draggable row tints it and shows a grip, so it reads as something to pick up.
    const [hovered, setHovered] = useState(false);
    const active = draggable && hovered;
    return (
        <Group
            justify="space-between"
            wrap="nowrap"
            gap={10}
            py={fixedHeight ? 0 : 10}
            // The tint gets breathing room without moving the text or changing the row height.
            px={10}
            mx={-10}
            h={fixedHeight}
            draggable={draggable}
            onDragStart={onDragStart}
            onDragEnd={() => {
                setHovered(false);
                onDragEnd?.();
            }}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            style={{
                borderRadius: 10,
                cursor: draggable ? "grab" : undefined,
                background: placed
                    ? active
                        ? "var(--mantine-color-orange-1)"
                        : "var(--mantine-color-orange-0)"
                    : active
                      ? "var(--mantine-color-brand-0)"
                      : "transparent",
                // A full ring, drawn inside, so the fixed row height stays the same.
                boxShadow: placed ? "inset 0 0 0 1px var(--mantine-color-orange-2)" : undefined,
                transition: "background-color 160ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
        >
                        <Box style={{ minWidth: 0 }}>
                <Group gap={6} wrap="nowrap">
                    <Text fz="md" fw={600} style={{ whiteSpace: "nowrap" }}>
                        {course.courseCode}
                    </Text>
                    {/* Name next to the code; it shortens with "…" if the column is too narrow */}
                    <Text fz="sm" c="dimmed" truncate style={{ minWidth: 0 }}>
                        {course.courseName}
                    </Text>
                    <Text fz="sm" c="dimmed" style={{ whiteSpace: "nowrap", flexShrink: 0 }}>
                        ({course.creditHours} h)
                    </Text>
                    {/* Why the course is being repeated; regular semester courses need no tag. */}
                    {showReason && !isRegular(course) && (
                        <Text fz="sm" c="orange.8" style={{ whiteSpace: "nowrap", flexShrink: 0 }}>
                            ({course.failed ? "Failed" : "Prerequisite"})
                        </Text>
                    )}
                </Group>
                {note}
            </Box>
            {children}
            {draggable && (
                <IconGripVertical
                    size={18}
                    aria-hidden
                    color={
                        placed ? "var(--mantine-color-orange-7)" : "var(--mantine-color-brand-6)"
                    }
                    style={{
                        flexShrink: 0,
                        opacity: active ? 1 : 0,
                        transition: "opacity 160ms cubic-bezier(0.22, 1, 0.36, 1)",
                    }}
                />
            )}
        </Group>
    );
}

function TermColumn({
    term,
    busy,
    readOnly,
    rowsPerPage,
    listRows,
    dragging,
    onCourseDragStart,
    onDragEnd,
    onMove,
}: {
    term: PlanTerm;
    busy: boolean;
    readOnly: boolean;
    /** How many course rows fit on screen. */
    rowsPerPage: number;
    /** Rows of space every column keeps, so the columns and their pagers line up. */
    listRows: number;
    dragging: DragState | null;
    onCourseDragStart: (course: PlannedCourse, from: string | null, event: React.DragEvent) => void;
    onDragEnd: () => void;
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

    // A drop is accepted only where the dragged course fits and is not already placed.
    const canDrop =
        dragging !== null && dragging.from !== term.key && fitsTerm(dragging.course, term);
    // While a course is dragged over a term it cannot go in, the term says why
    // (and fades, except that line, so it stays readable).
    const blocked = dragging !== null && dragging.from !== term.key && !canDrop;
    const blockedReason = !blocked
        ? null
        : !dragging.course.offeredIn.includes(term.key) &&
            term.key !== dragging.course.defaultTermKey
          ? "Not offered in this term"
          : !(dragging.course.placeableIn ?? dragging.course.offeredIn).includes(term.key)
            ? "Prerequisites not met before this term"
            : "Not enough credit hours left";
    const dropStyle = canDrop ? DROP_OK : undefined;
    const fade = blocked ? DROP_BLOCKED : undefined;

    // No card of its own: all terms share one card on the page.
    return (
        <Box
            style={dropStyle}
            onDragOver={(event) => {
                // Allowing the drop only here leaves greyed-out terms ignoring it.
                if (canDrop) event.preventDefault();
            }}
            onDrop={(event) => {
                event.preventDefault();
                if (canDrop) onMove(dragging.course.courseCode, term.key);
                onDragEnd();
            }}
        >
            <Stack gap={8}>
                <Box style={fade}>
                    <Group justify="space-between" align="baseline">
                        <Text fz="lg" fw={600}>
                            {termTitle(term)}
                        </Text>
                        <Text fz="sm" fw={600} c={loadColor(term) === "red" ? "red" : undefined}>
                            {term.totalCredits} / {term.creditLimit} h
                        </Text>
                    </Group>
                    <Text fz="sm" c="dimmed">
                        {term.academicYear}
                    </Text>
                </Box>
                {blockedReason && (
                    <Text fz="sm" fw={600} c="red.7">
                        {blockedReason}
                    </Text>
                )}
                <Stack gap={8} style={fade}>
                    <Progress
                        value={percent}
                        color={loadColor(term)}
                        size="sm"
                        radius="xl"
                        aria-label={`${term.key} credit load`}
                    />

                    {term.courses.length === 0 ? (
                        <Text fz="sm" c="dimmed" ta="center" py={10} mih={listRows * COURSE_ROW}>
                            No courses
                        </Text>
                    ) : (
                        <Stack gap={0} mih={listRows * COURSE_ROW}>
                            {pageCourses.map((course) => (
                                <CourseLine
                                    key={course.courseCode}
                                    course={course}
                                    fixedHeight={COURSE_ROW}
                                    placed={!readOnly && !isRegular(course)}
                                     showReason={!readOnly}
                                    // Every course can move between terms (Req 103); the drop targets enforce the rules.
                                    onDragStart={
                                        !readOnly && !busy
                                            ? (event) => onCourseDragStart(course, term.key, event)
                                            : undefined
                                    }
                                    onDragEnd={onDragEnd}
                                />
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
            </Stack>
        </Box>
    );
}

/** Req 107-108: what the panel needs to show a course's exit-exam state. */
interface ExitExamRow {
    /** The course an exit exam can be requested for now, or null. */
    offerFor: string | null;
    request: {
        courseCode: string;
        status: "pending" | "approved" | "rejected";
        responseNote: string | null;
    } | null;
}

function exitExamNote(course: UnassignedCourse, exitExam: ExitExamRow, onRequest: () => void) {
    const request = exitExam.request?.courseCode === course.courseCode ? exitExam.request : null;
    if (request?.status === "pending") {
        return (
            <Text fz="sm" c="orange.8" mt={2}>
                Exit exam requested · awaiting coordinator
            </Text>
        );
    }
    const offer = exitExam.offerFor === course.courseCode;
    return (
        <>
            {request?.status === "rejected" && (
                <Text fz="sm" c="red.7" mt={2}>
                    Exit exam rejected{request.responseNote ? `: ${request.responseNote}` : ""}
                </Text>
            )}
            {offer && (
                <Group gap={6} mt={2} wrap="wrap">
                    <Text fz="sm" c="orange.8">
                        Fits no term ·
                    </Text>
                    <Anchor
                        component="button"
                        type="button"
                        fz="sm"
                        fw={600}
                        c="orange.8"
                        underline="always"
                        // A click here must not start a drag of the row.
                        draggable={false}
                        onMouseDown={(event) => event.stopPropagation()}
                        onClick={onRequest}
                    >
                        Request exit exam
                    </Anchor>
                </Group>
            )}
        </>
    );
}

function UnassignedPanel({
    courses,
    busy,
    dragging,
    exitExam,
    onRequestExitExam,
    onCourseDragStart,
    onDragEnd,
    onMove,
}: {
    exitExam: ExitExamRow;
    onRequestExitExam: () => void;
    courses: UnassignedCourse[];
    busy: boolean;
    dragging: DragState | null;
    onCourseDragStart: (course: PlannedCourse, from: string | null, event: React.DragEvent) => void;
    onDragEnd: () => void;
    onMove: (courseCode: string, termKey: string | null) => void;
}) {
    const allPlaced = courses.length === 0;
    // Dropping a course from a term back here unassigns it.
    // Regular courses move between terms but are never taken out of the plan (Req 103).
    const canDrop = dragging !== null && dragging.from !== null && !dragging.course.fixed;

    return (
        <Paper
            {...CARD}
            h="100%"
            p={allPlaced ? "sm" : "lg"}
            bg={allPlaced ? "green.0" : undefined}
            style={{
                ...(allPlaced ? { borderColor: "var(--mantine-color-green-2)" } : CARD.style),
                ...(canDrop ? { outline: "2px dashed var(--mantine-color-brand-4)" } : {}),
            }}
            onDragOver={(event) => {
                if (canDrop) event.preventDefault();
            }}
            onDrop={(event) => {
                event.preventDefault();
                if (canDrop) onMove(dragging.course.courseCode, null);
                onDragEnd();
            }}
        >
            <Text fz="lg" fw={600}>
                Place Courses
            </Text>
            <Text fz="sm" c="dimmed" mb={8}>
                Drag and drop a course in a term
            </Text>
            <Tabs defaultValue="failed" color="brand" keepMounted={false}>
                <Tabs.List mb={14}>
                    <Tabs.Tab value="failed">Failed</Tabs.Tab>
                    <Tabs.Tab value="unattended">Unattended</Tabs.Tab>
                </Tabs.List>

                <Tabs.Panel value="failed">
                    {allPlaced ? (
                        <Text fz="sm" fw={600} c="green.8" ta="center">
                            All courses placed ✓
                        </Text>
                    ) : (
                        <Stack gap={0}>
                            {courses.map((course) => (
                                <CourseLine
                                    key={course.courseCode}
                                    course={course}
                                    note={exitExamNote(course, exitExam, onRequestExitExam)}
                                    onDragStart={
                                        !busy
                                            ? (event) => onCourseDragStart(course, null, event)
                                            : undefined
                                    }
                                    onDragEnd={onDragEnd}
                                />
                            ))}
                        </Stack>
                    )}
                </Tabs.Panel>

                <Tabs.Panel value="unattended">
                    <Text fz="md" fw={500} c="dimmed" ta="center" py={24}>
                        This student has no unattended courses to place.
                    </Text>
                </Tabs.Panel>
            </Tabs>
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
    const isAdvisor = user?.role === "Advisor";
    const allowed = own
        ? user?.role === "Advising Student"
        : viewingSubmitted
          ? isAdvisor || user?.role === "Coordinator"
          : isAdvisor;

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
    // The course being dragged, and a picked-up course that fits no term (shown in a pop-up).
    const [dragging, setDragging] = useState<DragState | null>(null);
    // Req 108: the request form, and a placed course whose pending request may be withdrawn.
    const [exitExamOpened, setExitExamOpened] = useState(false);
    const [justification, setJustification] = useState("");
    const [withdrawAsk, setWithdrawAsk] = useState<string | null>(null);
    // The first click in the reason box after opening selects the whole pre-filled text.
    const selectReasonOnClick = useRef(false);
    const reasonRef = useRef<HTMLTextAreaElement>(null);

    // Once the request form is open (after the modal's own focus handling),
    // the caret waits after the pre-filled reason.
    useEffect(() => {
        if (!exitExamOpened) return;
        const timer = window.setTimeout(() => {
            const box = reasonRef.current;
            if (!box) return;
            box.focus();
            box.setSelectionRange(box.value.length, box.value.length);
        }, 250);
        return () => window.clearTimeout(timer);
    }, [exitExamOpened]);
    const [unplaceable, setUnplaceable] = useState<PlannedCourse | null>(null);

    // The term card uses the available viewport height; its course list pages
    // instead of becoming an internally scrollable region.
    const pageRef = useRef<HTMLDivElement>(null);
    const termsLayoutRef = useRef<HTMLDivElement>(null);
    const [rowsPerPage, setRowsPerPage] = useState(5);
    const [termCardHeight, setTermCardHeight] = useState<number | undefined>();
    const hasPlan = data !== null;

    useLayoutEffect(() => {
        function measure() {
            const layout = termsLayoutRef.current;
            if (!layout) return;
            const availableHeight = Math.max(
                0,
                Math.floor(window.innerHeight - layout.getBoundingClientRect().top - PAGE_BOTTOM),
            );
            setTermCardHeight(availableHeight);
            setRowsPerPage(
                Math.max(MIN_ROWS, Math.floor((availableHeight - COLUMN_CHROME) / COURSE_ROW)),
            );
        }

        measure();
        // Alerts and the toolbar wrapping can change where the terms begin.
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
        load.then((response) => {
            if (cancelled) return;
            setSaved(response.saved ?? null);
            apply(response);
        }).catch((err: unknown) => {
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

    async function previewAndSave(placements: ReturnType<typeof placementsOf>) {
        const preview = await previewGraduationPlan(studentId, placements);
        apply(preview);
        setDirty(true);
        try {
            const response = await saveGraduationPlan(studentId, placements);
            apply(response);
            setSaved(response.saved ?? null);
            setDirty(false);
        } catch (err) {
            // The preview keeps the invalid placement visible while the advisor fixes it.
            if (err instanceof ApiError && err.status === 422) {
                setNotice({ color: "red", message: err.message });
                return;
            }
            throw err;
        }
    }

    // Req 108: opens the request with a precise, editable reason already written,
    // taken from the server's own finding for this course (offering,
    // prerequisite or credit-hour limit), unless the advisor already wrote one.
    function openExitExamRequest() {
        const eligibility = data?.exitExam?.eligibility;
        const course = eligibility?.course;
        if (course && justification.trim() === "") {
            const reason = eligibility.reason.trim().replace(/\.$/, "");
            setJustification(
                `${course.courseCode} (${course.courseName}, ${course.creditHours} h) is the student's only remaining failed course and cannot be placed in any of the next three terms: ${reason.charAt(0).toLowerCase()}${reason.slice(1)}. An exit exam is the only way for the student to complete it before graduation.`,
            );
        }
        selectReasonOnClick.current = true;
        setExitExamOpened(true);
    }

    // Req 108: sends the exit-exam request, then reloads so the row shows it as pending.
    function handleExitExamRequest() {
        const text = justification.trim();
        setExitExamOpened(false);
        void run(async () => {
            await requestExitExam(studentId, text);
            setJustification("");
            showSuccess("Exit exam requested", "The coordinator will review it.");
            setAttempt((value) => value + 1);
        });
    }

    // Placing a course whose exit exam is still pending: it is placed (and
    // saved) first, then the advisor chooses to withdraw the request or undo.
    function handlePlace(courseCode: string, termKey: string | null) {
        const pending =
            termKey !== null &&
            exitExamRequest?.status === "pending" &&
            exitExamRequest.courseCode === courseCode;
        handleMove(courseCode, termKey);
        if (pending) setWithdrawAsk(courseCode);
    }

    function handleWithdrawDecision(withdraw: boolean) {
        const courseCode = withdrawAsk;
        setWithdrawAsk(null);
        if (!courseCode || !exitExamRequest) return;
        if (!withdraw) {
            // Keeping the request: the course goes back out of the term.
            handleMove(courseCode, null);
            return;
        }
        void run(async () => {
            await withdrawExitExamRequest(exitExamRequest.id);
            showSuccess("Exit-exam request withdrawn", `${courseCode} stays in its term.`);
            setAttempt((value) => value + 1);
        });
    }

    function handleMove(courseCode: string, termKey: string | null) {
        if (!data) return;
        const placements = placementsOf(data.plan).map((p) =>
            p.courseCode === courseCode ? { ...p, termKey } : p,
        );
        void run(async () => {
            await previewAndSave(placements);
        });
    }

    // Picking up a course: if no term fits it, the drag is cancelled and the
    // pop-up explains why.
    function handleCourseDragStart(
        course: PlannedCourse,
        from: string | null,
        event: React.DragEvent,
    ) {
        const fitsSomewhere = (data?.plan.terms ?? []).some(
            (term) => term.key !== from && fitsTerm(course, term),
        );
        if (!fitsSomewhere && from === null) {
            event.preventDefault();
            setUnplaceable(course);
            return;
        }
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", course.courseCode);
        setDragging({ course, from });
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
    const exitExamRequest = data?.exitExam?.request ?? null;
    // Req 108: a request can be made when the server finds the student eligible
    // and no request for it is pending or approved (a rejected one can be retried).
    // Req 107-108: when one course blocks submitting, the Submit hint says how to clear it.
    const stuckOnly =
        data?.plan.unassigned.length === 1 ? data.plan.unassigned[0]?.courseCode : undefined;
    const submitHint =
        stuckOnly &&
        exitExamRequest?.status === "pending" &&
        exitExamRequest.courseCode === stuckOnly
            ? `Waiting for the coordinator to decide the exit exam for ${stuckOnly}`
            : stuckOnly &&
                data?.exitExam?.eligibility.eligible &&
                data.exitExam.eligibility.course?.courseCode === stuckOnly &&
                exitExamRequest?.status !== "approved"
              ? `Request an exit exam for ${stuckOnly} to submit`
              : "Submit plan: assign every failed course to a valid term first";
    const canRequestExitExam =
        !!data?.exitExam?.eligibility.eligible &&
        exitExamRequest?.status !== "pending" &&
        exitExamRequest?.status !== "approved";
    const review = saved?.lastReview ?? null;

    // Anything past a draft (submitted, and later decided) is read-only.
    const readOnly = own || viewingSubmitted || (saved !== null && saved.status !== "draft");
    const showPlacementPanel = isAdvisor && !readOnly;
    const plan = data?.plan;
    const student = data?.student;
    const status = !plan
        ? null
        : readOnly
          ? planStatusLabel(saved ?? { status: "submitted" })
          : plan.violations.length > 0
            ? "Has problems"
            : plan.complete
              ? "Complete"
              : "Incomplete";

    const statusBadge =
        saved?.status === "accepted" && review ? (
            // Req 113: who accepted it, when, and their note, on hover.
            <Tooltip
                multiline
                w={300}
                withArrow
                position="bottom-end"
                label={
                    <>
                        <Text fz="sm" fw={600}>
                            Accepted by {review.reviewerName} · {formatDateTime(review.reviewedAt)}
                        </Text>
                        <Text fz="sm" style={{ whiteSpace: "pre-wrap" }}>
                            {review.note}
                        </Text>
                    </>
                }
            >
                <span>
                    <StatusBadge status={status} size="md" />
                </span>
            </Tooltip>
        ) : (
            <StatusBadge status={status} size="md" />
        );

    return (
        <Stack gap={own ? 32 : 24} ref={pageRef}>
            <AppHeader
                title="Graduation plan"
                subtitle={
                    student
                        ? undefined
                        : own
                          ? "Your accepted plan for completing your remaining courses"
                          : "Failed courses in the upcoming terms"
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
                    {!own && (
                        <Paper {...CARD}>
                            <Group justify="space-between" gap={16} wrap="wrap">
                                <Group gap={28} wrap="wrap">
                                    {/* Same student strip as the advising schedule header. */}
                                    {student && (
                                        <Group gap={12} wrap="nowrap" miw={0}>
                                            <Avatar color="brand" radius="xl" size={48} aria-hidden>
                                                {initials(student.fullName)}
                                            </Avatar>
                                            <Box miw={0}>
                                                <Text fz="lg" fw={700} lh={1.3}>
                                                    {student.fullName}
                                                </Text>
                                                <Text fz="sm" c="dimmed">
                                                    {[
                                                        student.studentId,
                                                        student.major,
                                                        `Semester ${student.currentSemester}`,
                                                        data?.advisor
                                                            ? `Advisor: ${data.advisor.fullName}`
                                                            : null,
                                                    ]
                                                        .filter(Boolean)
                                                        .join(" · ")}
                                                </Text>
                                            </Box>
                                        </Group>
                                    )}
                                </Group>

                                {/* The plan's status sits above the actions it governs. */}
                                <Stack gap={8} align="flex-end">
                                    {statusBadge}
                                    {readOnly ? (
                                        <Group gap={10}>
                                            <IconLock
                                                size={18}
                                                color="var(--mantine-color-gray-6)"
                                            />
                                            <Text fz="sm" c="dimmed">
                                                Submitted{" "}
                                                {saved?.submittedAt
                                                    ? formatDateTime(saved.submittedAt)
                                                    : ""}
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
                                            {busy ? (
                                                <Group gap={8}>
                                                    <Loader size="sm" color="brand" />
                                                    <Text fz="sm" c="dimmed">
                                                        Saving changes…
                                                    </Text>
                                                </Group>
                                            ) : (
                                                // Only a failed autosave is shown; a successful one needs no text.
                                                dirty && (
                                                    <Text fz="sm" c="red">
                                                        Could not save automatically
                                                    </Text>
                                                )
                                            )}
                                            {saved && (
                                                <Tooltip label="Delete draft" withArrow>
                                                    <ActionIcon
                                                        variant="light"
                                                        color="red"
                                                        size={36}
                                                        radius="md"
                                                        disabled={busy}
                                                        onClick={() => setConfirming("delete")}
                                                        aria-label="Delete draft"
                                                    >
                                                        <IconTrash size={18} />
                                                    </ActionIcon>
                                                </Tooltip>
                                            )}
                                            <Tooltip
                                                label={plan.complete ? "Submit plan" : submitHint}
                                                withArrow
                                            >
                                                {/* A disabled button gets no hover events, so the span carries the tooltip. */}
                                                <span>
                                                    <ActionIcon
                                                        variant="filled"
                                                        color="brand"
                                                        size={36}
                                                        radius="md"
                                                        disabled={busy || !plan.complete}
                                                        onClick={() => setConfirming("submit")}
                                                        aria-label="Submit plan"
                                                    >
                                                        <IconSend size={18} />
                                                    </ActionIcon>
                                                </span>
                                            </Tooltip>
                                        </Group>
                                    )}
                                </Stack>
                            </Group>
                        </Paper>
                    )}

                    {/* For the Advisor who submitted it; the Coordinator has Accept and Reject instead. */}
                    {readOnly && saved?.status === "submitted" && user?.role === "Advisor" && (
                        <Alert color="brand" radius="lg" icon={<IconLock size={20} />}>
                            This plan was submitted and is read-only while it awaits the
                            coordinator's decision.
                        </Alert>
                    )}

                    {/* Req 113: the Coordinator's response note. An accepted plan's note
                        is on the "Accepted" badge's hover instead. */}
                    {review && saved?.status !== "accepted" && (
                        <Alert
                            radius="lg"
                            icon={<IconMessage size={20} />}
                            color={saved?.status === "draft" ? "red" : "gray"}
                            title={
                                saved?.status === "draft"
                                    ? `Returned by ${review.reviewerName} · ${formatDateTime(review.reviewedAt)}`
                                    : `Previously returned by ${review.reviewerName} · ${formatDateTime(review.reviewedAt)}`
                            }
                        >
                            <Text fz="sm" style={{ whiteSpace: "pre-wrap" }}>
                                {review.note}
                            </Text>
                            {saved?.status === "draft" && (
                                <Text fz="sm" c="dimmed" mt={4}>
                                    Correct the plan and submit it again.
                                </Text>
                            )}
                        </Alert>
                    )}

                    {/* Req 109: the request and the Coordinator's response. */}
                    {exitExamRequest &&
                        !plan.exitExam &&
                        // In the panel the course row shows the request itself.
                        !plan.unassigned.some(
                            (c) => c.courseCode === exitExamRequest.courseCode,
                        ) && (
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
                                    <Text fz="sm">Coordinator: {exitExamRequest.responseNote}</Text>
                                ) : (
                                    <Text fz="sm">{exitExamRequest.justification}</Text>
                                )}
                                {exitExamRequest.status === "rejected" && !readOnly && (
                                    <Text fz="sm" c="dimmed" mt={4}>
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
                                        <Text fz="md" fw={600}>
                                            {plan.exitExam.course.courseCode}
                                        </Text>
                                        <Text fz="sm" c="dimmed">
                                            {plan.exitExam.course.creditHours} h ·{" "}
                                            {plan.exitExam.course.courseName}
                                        </Text>
                                    </Group>
                                    <Text fz="sm" c="dimmed">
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
                        <Alert
                            color="red"
                            radius="lg"
                            icon={<IconAlertTriangle size={20} />}
                            title="Resolve before submitting"
                        >
                            <Stack gap={4}>
                                {plan.violations.map((violation) => (
                                    <Text key={violation.message} fz="sm">
                                        {violation.message}
                                    </Text>
                                ))}
                            </Stack>
                        </Alert>
                    )}

                    {/* The term plan is first on mobile and sits beside the course tabs on md+. */}
                    <Box
                        ref={termsLayoutRef}
                        display={{ base: "block", md: "flex" }}
                        style={{ gap: 16, alignItems: "stretch" }}
                    >
                        {/* All terms in one card, Winter → Spring → Summer, separated by lines
                            (vertical on md+, horizontal when stacked on mobile). */}
                        <Paper
                            {...CARD}
                            style={{
                                ...CARD.style,
                                display: "flex",
                                flex: 1,
                                minWidth: 0,
                                minHeight:  termCardHeight ,
                            }}
                        >
                            {/* minWidth 0: without it this box is as wide as its longest
                                nowrap course rows and the Summer column slides under the panel. */}
                            <Box display={{ base: "block", md: "flex" }} style={{ flex: 1, minWidth: 0 }}>
                                {bySeason(plan.terms).map((term, index) => (
                                    <Fragment key={term.key}>
                                        {index > 0 && (
                                            <>
                                                <Divider
                                                    orientation="vertical"
                                                    color="gray.2"
                                                    mx="lg"
                                                    visibleFrom="md"
                                                    style={{ alignSelf: "stretch" }}
                                                />
                                                <Divider color="gray.2" my="lg" hiddenFrom="md" />
                                            </>
                                        )}
                                        <Box style={{ flex: 1, minWidth: 0 }}>
                                            <TermColumn
                                                term={term}
                                                busy={busy}
                                                readOnly={readOnly}
                                                rowsPerPage={rowsPerPage}
                                                listRows={Math.min(
                                                    rowsPerPage,
                                                    Math.max(
                                                        1,
                                                        ...plan.terms.map((t) => t.courses.length),
                                                    ),
                                                )}
                                                dragging={dragging}
                                                onCourseDragStart={handleCourseDragStart}
                                                onDragEnd={() => setDragging(null)}
                                                onMove={handlePlace}
                                            />
                                        </Box>
                                    </Fragment>
                                ))}
                            </Box>
                        </Paper>

                        {showPlacementPanel && (
                            <Box
                                w={{ base: "100%", md: 280 }}
                                mt={{ base: 16, md: 0 }}
                                style={{ flexShrink: 0 }}
                            >
                                <UnassignedPanel
                                    courses={plan.unassigned}
                                    busy={busy}
                                    dragging={dragging}
                                    exitExam={{
                                        offerFor: canRequestExitExam
                                            ? (data.exitExam?.eligibility.course?.courseCode ??
                                              null)
                                            : null,
                                        request: exitExamRequest,
                                    }}
                                    onRequestExitExam={openExitExamRequest}
                                    onCourseDragStart={handleCourseDragStart}
                                    onDragEnd={() => setDragging(null)}
                                    onMove={handleMove}
                                />
                            </Box>
                        )}
                    </Box>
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
                    <Text fz="sm">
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
                    <Text fz="sm">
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
                title={
                    deciding === "accept"
                        ? "Accept this graduation plan?"
                        : "Reject this graduation plan?"
                }
                centered
                radius="lg"
                styles={{ title: { fontWeight: 600 } }}
            >
                <Stack gap={16}>
                    <Text fz="sm">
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
                opened={unplaceable !== null}
                onClose={() => setUnplaceable(null)}
                title={`${unplaceable?.courseCode ?? "This course"} can't be placed`}
                centered
                radius="lg"
                styles={{ title: { fontWeight: 600 } }}
            >
                <Stack gap={16}>
                    {unplaceable &&
                        (() => {
                            // One reason only, the one that applies: prerequisites first
                            // (the advisor can fix them), else no offering, else no room.
                            const terms = plan?.terms ?? [];
                            const offered = terms.filter((term) =>
                                unplaceable.offeredIn.includes(term.key),
                            );
                            const placeable = unplaceable.placeableIn ?? unplaceable.offeredIn;
                            const waitingTerm = offered.find((term) => !placeable.includes(term.key));
                            if (waitingTerm) {
                                // The prerequisites still to schedule before that term.
                                const waitingIndex = terms.indexOf(waitingTerm);
                                const missing = unplaceable.prerequisites.filter(
                                    (code) =>
                                        plan?.unassigned.some((c) => c.courseCode === code) ||
                                        terms.some(
                                            (term, index) =>
                                                index >= waitingIndex &&
                                                term.courses.some((c) => c.courseCode === code),
                                        ),
                                );
                                const needed = missing.length > 0 ? missing : unplaceable.prerequisites;
                                return (
                                    <Text fz="md">
                                        Prerequisite{needed.length === 1 ? "" : "s"} needed first:{" "}
                                        <strong>{needed.join(", ")}</strong>. Place{" "}
                                        {needed.length === 1 ? "it" : "them"} in an earlier term, then{" "}
                                        {unplaceable.courseCode} can follow.
                                    </Text>
                                );
                            }
                            if (offered.length === 0) {
                                return (
                                    <Text fz="md">
                                        {unplaceable.courseName} is not offered in any of the next
                                        three terms.
                                    </Text>
                                );
                            }
                            return (
                                <Text fz="md">
                                    No credit hours left for {unplaceable.courseName} (
                                    {unplaceable.creditHours} h) in{" "}
                                    {bySeason(offered)
                                        .map(
                                            (term) =>
                                                `${term.season} (${Math.max(0, term.creditLimit - term.totalCredits)} of ${term.creditLimit} h left)`,
                                        )
                                        .join(" or ")}
                                    .
                                </Text>
                            );
                        })()}
                    <Group justify="flex-end" gap={10}>
                        <Button variant="default" onClick={() => setUnplaceable(null)}>
                            Close
                        </Button>
                    </Group>
                </Stack>
            </Modal>
            <Modal
                opened={exitExamOpened}
                onClose={() => setExitExamOpened(false)}
                title={`Request an exit exam for ${data?.exitExam?.eligibility.course?.courseCode ?? "this course"}`}
                centered
                radius="lg"
                styles={{ title: { fontWeight: 600 } }}
            >
                <Stack gap={16}>
                    <Textarea
                        label="Reason for request"
                        // The minimum sits under the box, counting as the advisor types.
                        description={
                            justification.trim().length < 10
                                ? `${justification.trim().length} / 10 characters minimum`
                                : `${justification.trim().length} characters`
                        }
                        inputWrapperOrder={["label", "input", "description", "error"]}
                        size="md"
                        // The theme keeps form labels extra-small; this one is the form's only question.
                        styles={{
                            label: { fontSize: "var(--mantine-font-size-lg)", marginBottom: 8 },
                            description: { fontSize: "var(--mantine-font-size-sm)", marginTop: 6 },
                        }}
                        value={justification}
                        onChange={(event) => setJustification(event.currentTarget.value)}
                        ref={reasonRef}
                        // One click then selects all of it, ready to replace; later clicks place the caret.
                        onClick={(event) => {
                            if (!selectReasonOnClick.current) return;
                            selectReasonOnClick.current = false;
                            event.currentTarget.select();
                        }}
                        autosize
                        minRows={3}
                        maxRows={8}
                        maxLength={2000}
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

            <Modal
                opened={withdrawAsk !== null}
                onClose={() => handleWithdrawDecision(false)}
                title="Withdraw the exit-exam request?"
                centered
                radius="lg"
                styles={{ title: { fontWeight: 600 } }}
            >
                <Stack gap={16}>
                    <Text fz="md">
                        {withdrawAsk} has a pending exit-exam request. Placing it in a term means
                        the student repeats the course instead.
                    </Text>
                    <Group justify="flex-end" gap={10}>
                        <Button variant="default" onClick={() => handleWithdrawDecision(false)}>
                            Keep request
                        </Button>
                        <Button color="orange" onClick={() => handleWithdrawDecision(true)}>
                            Withdraw and keep placement
                        </Button>
                    </Group>
                </Stack>
            </Modal>
            <UnsavedChangesGuard when={dirty} what="graduation plan changes" />
        </Stack>
    );
}
