import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useBlocker, useNavigate, useParams } from "react-router";
import {
    ActionIcon,
    Alert,
    Badge,
    Box,
    Button,
    Center,
    Flex,
    Group,
    Loader,
    Menu,
    Modal,
    Pagination,
    Paper,
    Progress,
    SimpleGrid,
    Stack,
    Text,
    Textarea,
    ThemeIcon,
    Tooltip,
} from "@mantine/core";
import {
    IconAlertTriangle,
    IconArrowBackUp,
    IconArrowsExchange,
    IconCertificate,
    IconCheck,
    IconDotsVertical,
    IconChevronDown,
    IconChevronLeft,
    IconChevronUp,
    IconLock,
    IconMessage,
    IconRefresh,
    IconSend,
    IconTrash,
    IconWand,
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
    planStatusBadge,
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
const SECTION_GAP = 20;
const MIN_ROWS = 3;

// The card style used across the app (Student details, Academic History, ...).
// The page's cards take the page's own background and are set apart by a
// thin border and a faint shadow, instead of solid white blocks.
const CARD = {
    bg: "transparent",
    radius: 24,
    p: "lg",
    withBorder: true,
    style: {
        borderColor: "var(--mantine-color-gray-3)",
        boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)",
    },
} as const;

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

/** "Semester 9 · Winter", "Summer · after semester 8", or just the season if unknown. */
function termTitle(term: PlanTerm): string {
    if (typeof term.semester !== "number") return term.season;
    // The TA's sequence: semesters 9 and 10, then the Summer right before
    // graduation in October.
    return term.season === "Summer"
        ? "Summer · before graduation"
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
                    {course.fixed || course.regularSemester ? (
                        <Badge color="gray" variant="light" size="md">
                            Regular
                        </Badge>
                    ) : course.failed ? (
                        <Badge color="red" variant="light" size="md">
                            Failed
                        </Badge>
                    ) : (
                        <Badge color="brand" variant="light" size="md">
                            Prerequisite
                        </Badge>
                    )}
                </Group>
                <Text fz={14} c="dimmed" truncate>
                    {course.courseName}
                    {/* TA's rule: say which failed course it has to come before. */}
                    {course.prerequisiteFor?.length
                        ? ` · needed before ${course.prerequisiteFor.join(", ")}`
                        : ""}
                    {/* A regular course freed so it can follow a failed one (no dead end). */}
                    {course.regularSemester
                        ? ` · semester ${course.regularSemester} course, after ${course.waitsFor?.join(", ")}`
                        : ""}
                </Text>
                {reason && (
                    <Text fz={14} c="orange.8" mt={2}>
                        {reason}
                    </Text>
                )}
            </Box>
            {/* The action keeps its full width; long text wraps instead. */}
            {children && <Box style={{ flexShrink: 0 }}>{children}</Box>}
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

    // The failed courses are what the advisor works with, so they come first
    // and always show. The semester's regular courses cannot be moved, so
    // they fold into one line ("5 regular courses · 20 h") that opens on demand.
    const failed = term.courses.filter((course) => !course.fixed);
    const regular = term.courses.filter((course) => course.fixed);
    const regularHours = regular.reduce((sum, course) => sum + course.creditHours, 0);
    const [showRegular, setShowRegular] = useState(false);
    type Row = { kind: "course"; course: PlannedCourse } | { kind: "regular-summary" };
    const rows: Row[] = [
        ...failed.map((course) => ({ kind: "course" as const, course })),
        ...(regular.length > 0 ? [{ kind: "regular-summary" as const }] : []),
        ...(showRegular ? regular.map((course) => ({ kind: "course" as const, course })) : []),
    ];
    const [page, setPage] = useState(1);
    const totalPages = Math.max(1, Math.ceil(rows.length / rowsPerPage));
    const currentPage = Math.min(page, totalPages);
    const pageRows = rows.slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage);

    return (
        <Paper {...CARD}>
            <Stack gap={12}>
                <Box>
                    <Group justify="space-between" align="baseline">
                        <Text fz={18} fw={600}>
                            {termTitle(term)}
                        </Text>
                        <Text fz={15} fw={600} c={loadColor(term) === "red" ? "red" : undefined}>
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
                    <Text fz={15} c="dimmed" ta="center" py={16} mih={listRows * COURSE_ROW}>
                        No courses
                    </Text>
                ) : (
                    <Stack gap={0} mih={listRows * COURSE_ROW}>
                        {pageRows.map((row) =>
                            row.kind === "regular-summary" ? (
                                <Group
                                    key="regular-summary"
                                    justify="space-between"
                                    wrap="nowrap"
                                    gap={10}
                                    h={COURSE_ROW}
                                >
                                    <Box style={{ minWidth: 0 }}>
                                        <Text fz={16} fw={600}>
                                            {regular.length} regular course{regular.length === 1 ? "" : "s"}
                                        </Text>
                                        <Text fz={14} c="dimmed" truncate>
                                            {regularHours} h · set by the curriculum
                                        </Text>
                                    </Box>
                                    <Button
                                        variant="subtle"
                                        color="gray"
                                        size="compact-md"
                                        rightSection={
                                            showRegular ? (
                                                <IconChevronUp size={16} />
                                            ) : (
                                                <IconChevronDown size={16} />
                                            )
                                        }
                                        onClick={() => setShowRegular((open) => !open)}
                                        aria-expanded={showRegular}
                                    >
                                        {showRegular ? "Hide" : "Show"}
                                    </Button>
                                </Group>
                            ) : (
                                <CourseLine
                                    key={row.course.courseCode}
                                    course={row.course}
                                    fixedHeight={COURSE_ROW}
                                >
                                    {/* Regular semester courses stay where they are. */}
                                    {!row.course.fixed && !readOnly && (
                                        <MoveMenu
                                            course={row.course}
                                            currentTerm={term.key}
                                            terms={terms}
                                            disabled={busy}
                                            label="Move"
                                            onMove={(key) => onMove(row.course.courseCode, key)}
                                        />
                                    )}
                                </CourseLine>
                            ),
                        )}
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
    // Each course is its own small card, so its Assign button sits right
    // beside it instead of across a wide panel.
    // A compact strip: the title sits beside the courses instead of above them,
    // and each course card is only as wide as it needs to be.
    return (
        <Paper {...CARD} py="md">
            <Flex gap={16} align="center" wrap="wrap">
                <Box style={{ flexShrink: 0 }}>
                    <Text fz={18} fw={600}>
                        Not assigned ({courses.length})
                    </Text>
                    <Text fz={13} c="dimmed">
                        Assign each to a term
                    </Text>
                </Box>
                {courses.map((course) => (
                    <Box
                        key={course.courseCode}
                        px={14}
                        maw={460}
                        style={{
                            flex: "1 1 320px",
                            border: "1px solid var(--mantine-color-gray-3)",
                            borderRadius: 14,
                            background: "var(--mantine-color-white)",
                        }}
                    >
                        <CourseLine course={course} reason={course.reason}>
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
                    </Box>
                ))}
            </Flex>
        </Paper>
    );
}

interface StatusItem {
    key: string;
    color: string;
    icon: React.ReactNode;
    title: string;
    body?: React.ReactNode;
}

/**
 * One card for everything worth knowing about the plan (decision notes, the
 * exit exam, rule problems), instead of a stack of banners that pushes the
 * terms down the page.
 */
function PlanStatusPanel({ items }: { items: StatusItem[] }) {
    if (items.length === 0) return null;
    // Sits inside the header card, under a thin divider.
    return (
        <Box mt={12} pt={4} style={{ borderTop: "1px solid var(--mantine-color-gray-3)" }}>
            <Stack gap={0}>
                {items.map((item, index) => (
                    <Group
                        key={item.key}
                        align="flex-start"
                        wrap="nowrap"
                        gap={12}
                        py={8}
                        style={{
                            borderTop: index === 0 ? undefined : "1px solid var(--mantine-color-gray-2)",
                        }}
                    >
                        <ThemeIcon color={item.color} variant="light" radius="xl" size={32}>
                            {item.icon}
                        </ThemeIcon>
                        <Box style={{ minWidth: 0 }}>
                            <Text fz={15} fw={600}>
                                {item.title}
                            </Text>
                            {item.body && (
                                <Box fz={14} c="dimmed">
                                    {item.body}
                                </Box>
                            )}
                        </Box>
                    </Group>
                ))}
            </Stack>
        </Box>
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
    const [notice, setNotice] = useState<{ color: string; message: string } | null>(null);
    const [busy, setBusy] = useState(false);
    const [dirty, setDirty] = useState(false);

    // Leaving with unsaved edits asks first: inside the app (sidebar, back
    // link, browser back) and on reload or closing the tab.
    const blocker = useBlocker(
        ({ currentLocation, nextLocation }) =>
            dirty && currentLocation.pathname !== nextLocation.pathname,
    );
    useEffect(() => {
        if (!dirty) return;
        const warn = (event: BeforeUnloadEvent) => event.preventDefault();
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty]);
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
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
        // apply only touches state setters and refs.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [allowed, own, studentId, planId]);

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

    // TA's rule, applied for the advisor: missing prerequisites in Winter or
    // Spring, then the failed course after them (often the Summer before
    // graduation). It only fills the page; nothing is saved until Save draft.
    function handleAutoArrange() {
        void run(async () => {
            apply(await previewGraduationPlan(studentId));
            setDirty(true);
            setNotice({
                color: "brand",
                message: "Courses arranged in prerequisite order. Review them, then save the draft.",
            });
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
            setNotice({
                color: "green",
                message: "Exit-exam request sent to the coordinator.",
            });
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
                setNotice({ color: "green", message: "Plan accepted." });
            } else {
                await rejectGraduationPlan(planId, text);
                navigate("/graduation-plans/submitted", {
                    state: { notice: "Plan rejected and returned to its advisor as a draft." },
                });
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

    // A course covered by an approved exit exam counts as placed (Req 107).
    const coveredCourses = data?.plan.exitExam ? 1 : 0;
    const coveredHours = data?.plan.exitExam?.course.creditHours ?? 0;

    // What the status card shows, most important first.
    const statusItems: StatusItem[] = [];
    const current = data?.plan;
    if (current) {
        if (!readOnly && current.violations.length > 0) {
            statusItems.push({
                key: "violations",
                color: "red",
                icon: <IconAlertTriangle size={18} />,
                title: "Fix before saving",
                body: (
                    <Stack gap={2}>
                        {current.violations.map((violation) => (
                            <Text key={violation.message} fz={14} c="red.8">
                                {violation.message}
                            </Text>
                        ))}
                    </Stack>
                ),
            });
        }
        // For the Advisor who submitted it; the Coordinator has Accept and Reject instead.
        if (readOnly && saved?.status === "submitted" && user?.role === "Advisor") {
            statusItems.push({
                key: "awaiting",
                color: "brand",
                icon: <IconLock size={18} />,
                title: "Awaiting the coordinator's decision",
                body: "The plan is read-only until then.",
            });
        }
        // Req 113: the Coordinator's response note.
        if (review) {
            const when = `${review.reviewerName} · ${formatDateTime(review.reviewedAt)}`;
            statusItems.push({
                key: "review",
                color: saved?.status === "accepted" ? "green" : saved?.status === "draft" ? "red" : "gray",
                icon: <IconMessage size={18} />,
                title:
                    saved?.status === "accepted"
                        ? `Accepted by ${when}`
                        : saved?.status === "draft"
                          ? `Returned by ${when}`
                          : `Previously returned by ${when}`,
                body: (
                    <>
                        <Text fz={14} c="dark.6" style={{ whiteSpace: "pre-wrap" }}>
                            {review.note}
                        </Text>
                        {saved?.status === "accepted" &&
                            "The student can complete the remaining graduation requirements within one year."}
                        {saved?.status === "draft" && "Correct the plan and submit it again."}
                    </>
                ),
            });
        }
        // Req 107/109: the approved exit exam stands in for the course.
        if (current.exitExam) {
            statusItems.push({
                key: "exit-exam-covered",
                color: "green",
                icon: <IconCertificate size={18} />,
                title: `${current.exitExam.course.courseCode} is covered by an approved exit exam`,
                body: `${current.exitExam.course.courseName} · ${current.exitExam.course.creditHours} h needs no term.${
                    current.exitExam.responseNote ? ` Coordinator: ${current.exitExam.responseNote}` : ""
                }`,
            });
        } else if (exitExamRequest) {
            // Req 109: the request and the Coordinator's response.
            const { status, courseCode } = exitExamRequest;
            statusItems.push({
                key: "exit-exam-request",
                color: status === "approved" ? "green" : status === "rejected" ? "red" : "brand",
                icon: <IconCertificate size={18} />,
                title:
                    status === "pending"
                        ? `Exit exam for ${courseCode} awaits the coordinator`
                        : status === "rejected"
                          ? `Exit exam for ${courseCode} rejected`
                          : `Exit exam for ${courseCode} approved`,
                body: (
                    <>
                        {exitExamRequest.responseNote
                            ? `Coordinator: ${exitExamRequest.responseNote}`
                            : exitExamRequest.justification}
                        {status === "rejected" && !readOnly && " Place the course in a valid term before submitting."}
                    </>
                ),
            });
        } else if (!readOnly && canRequestExitExam && exitExam) {
            // Req 108: only when the student qualifies, to keep the page quiet.
            statusItems.push({
                key: "exit-exam-eligible",
                color: "brand",
                icon: <IconCertificate size={18} />,
                title: `${exitExam.eligibility.course?.courseCode ?? "This course"} can be covered by an exit exam`,
                body: `${exitExam.eligibility.reason} It is the student's only failed course, so you can request one.`,
            });
        }
    }

    // Why Submit is disabled, in words next to it rather than a hover hint.
    // Shown as the first row of the status list; the rule problems and the exit
    // exam have rows of their own, so this only counts what is left to place.
    const submitBlocker = (() => {
        const current = data?.plan;
        if (!current || readOnly || current.complete || current.violations.length > 0) return null;
        const n = current.unassigned.length;
        return `${n} course${n === 1 ? " is" : "s are"} still unassigned.`;
    })();
    if (submitBlocker) {
        statusItems.unshift({
            key: "not-ready",
            color: "orange",
            icon: <IconSend size={18} />,
            title: "Not ready to submit",
            body: submitBlocker,
        });
    }
    const plan = data?.plan;
    const student = data?.student;
    const backTo = viewingSubmitted
        ? { path: "/graduation-plans/submitted", label: "Submitted plans" }
        : { path: "/graduation-plans", label: "Graduation plans" };
    const status = !plan
        ? null
        : readOnly
          ? planStatusBadge(saved ?? { status: "submitted" })
          : plan.violations.length > 0
          ? { label: "Has problems", color: "red" }
          : plan.complete
            ? { label: "Complete", color: "green" }
            : { label: "Incomplete", color: "orange" };

    return (
        <Stack gap={20} ref={pageRef}>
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
                        : "Failed courses in the Summer after semester 8 and semesters 9 and 10"
                }
            />

            {!allowed && (
                <Alert color="red">
                    {own
                        ? "Only advising students can view their graduation plan."
                        : viewingSubmitted
                          ? "Only advisors and coordinators can view submitted graduation plans."
                          : "Only advisors can create graduation plans."}
                </Alert>
            )}
            {error && <Alert color="red">{error}</Alert>}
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

            {allowed && !data && !error && (
                <Center py={60}>
                    <Loader color="brand" />
                </Center>
            )}

            {data && plan && status && (
                <>
                    {/* One header: what is placed, the status, what needs attention, and the actions. */}
                    <Paper {...CARD} py="md">
                        <Group justify="space-between" align="center" gap={16} wrap="wrap">
                            <Group gap={28} wrap="wrap" align="center">
                                <Box>
                                    <Text fz={13} c="dimmed">
                                        Courses placed
                                    </Text>
                                    <Text fz={20} fw={700} lh={1.2}>
                                        {plan.summary.assignedCourses + coveredCourses} /{" "}
                                        {plan.summary.remainingCourses}
                                    </Text>
                                    {plan.exitExam && (
                                        <Text fz={13} c="dimmed">
                                            incl. {plan.exitExam.course.courseCode} by exit exam
                                        </Text>
                                    )}
                                </Box>
                                <Box>
                                    <Text fz={13} c="dimmed">
                                        Hours placed
                                    </Text>
                                    <Text fz={20} fw={700} lh={1.2}>
                                        {plan.summary.assignedCredits + coveredHours} /{" "}
                                        {plan.summary.remainingCredits}
                                    </Text>
                                </Box>
                                <Badge color={status.color} variant="light" size="xl">
                                    {status.label}
                                </Badge>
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
                                // The two everyday actions stay visible; the rest is one menu away.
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
                                        onClick={() => setConfirming("submit")}
                                    >
                                        Submit plan
                                    </Button>
                                    <Menu position="bottom-end" withinPortal shadow="md" width={280}>
                                        <Menu.Target>
                                            <Tooltip label="More actions" withArrow>
                                                <ActionIcon
                                                    variant="default"
                                                    size={36}
                                                    radius="md"
                                                    aria-label="More actions"
                                                    disabled={busy}
                                                >
                                                    <IconDotsVertical size={18} />
                                                </ActionIcon>
                                            </Tooltip>
                                        </Menu.Target>
                                        <Menu.Dropdown>
                                            <Menu.Item
                                                leftSection={<IconWand size={16} />}
                                                onClick={handleAutoArrange}
                                            >
                                                Arrange automatically
                                                <Text fz={12} c="dimmed">
                                                    Prerequisites first, then the failed course
                                                </Text>
                                            </Menu.Item>
                                            {showExitExamButton && (
                                                <Menu.Item
                                                    leftSection={<IconCertificate size={16} />}
                                                    disabled={!canRequestExitExam}
                                                    onClick={() => setExitExamOpened(true)}
                                                >
                                                    Request exit exam
                                                    {!canRequestExitExam && (
                                                        <Text fz={12} c="dimmed">
                                                            {exitExam?.eligibility.reason}
                                                        </Text>
                                                    )}
                                                </Menu.Item>
                                            )}
                                            <Menu.Item
                                                leftSection={<IconRefresh size={16} />}
                                                disabled={plan.summary.assignedCourses === 0}
                                                onClick={handleClearAll}
                                            >
                                                Clear all placements
                                            </Menu.Item>
                                            {saved && (
                                                <>
                                                    <Menu.Divider />
                                                    <Menu.Item
                                                        color="red"
                                                        leftSection={<IconTrash size={16} />}
                                                        onClick={() => setConfirming("delete")}
                                                    >
                                                        Delete draft
                                                    </Menu.Item>
                                                </>
                                            )}
                                        </Menu.Dropdown>
                                    </Menu>
                                </Group>
                            )}
                        </Group>

                        {/* What needs attention, inside the same card instead of a card of its own. */}
                        <PlanStatusPanel items={statusItems} />
                    </Paper>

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
                                    // Failed courses plus the one folded regular-courses line.
                                    Math.max(
                                        1,
                                        ...plan.terms.map(
                                            (t) =>
                                                t.courses.filter((c) => !c.fixed).length +
                                                (t.courses.some((c) => c.fixed) ? 1 : 0),
                                        ),
                                    ),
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
                opened={confirming === "submit"}
                onClose={() => setConfirming(null)}
                title="Submit this graduation plan?"
                centered
                radius="lg"
                size="sm"
                styles={{ title: { fontWeight: 600 } }}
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

            <Modal
                opened={deciding !== null}
                onClose={() => setDeciding(null)}
                title={deciding === "accept" ? "Accept this graduation plan?" : "Reject this graduation plan?"}
                centered
                radius="lg"
                styles={{ title: { fontWeight: 600 } }}
            >
                <Stack gap={16}>
                    <Text fz={15}>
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
                opened={blocker.state === "blocked"}
                onClose={() => blocker.reset?.()}
                title="Leave without saving?"
                centered
                radius="lg"
                size="sm"
                styles={{ title: { fontWeight: 600 } }}
            >
                <Stack gap={20}>
                    <Text fz={15}>
                        Your changes to this plan are not saved. If you leave now they are lost.
                    </Text>
                    <Group justify="flex-end" gap={10}>
                        <Button variant="default" onClick={() => blocker.reset?.()}>
                            Stay
                        </Button>
                        <Button color="red" onClick={() => blocker.proceed?.()}>
                            Leave without saving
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
                    <Text fz={15}>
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
                            color="brand"
                            loading={busy}
                            disabled={justification.trim().length < 10}
                            onClick={handleExitExamRequest}
                        >
                            Send request
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
