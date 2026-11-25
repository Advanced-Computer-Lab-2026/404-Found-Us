import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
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
    Stepper,
    Text,
    TextInput,
    Textarea,
    ThemeIcon,
    Tooltip,
} from "@mantine/core";
import {
    IconAlertTriangle,
    IconArrowBackUp,
    IconArrowLeft,
    IconArrowRight,
    IconArrowsExchange,
    IconCertificate,
    IconCheck,
    IconDotsVertical,
    IconChevronDown,
    IconChevronUp,
    IconLock,
    IconMessage,
    IconPlus,
    IconRefresh,
    IconSend,
    IconTrash,
    IconWand,
} from "@tabler/icons-react";
import { useMediaQuery } from "@mantine/hooks";
import { AppHeader } from "../components/AppHeader.tsx";
import { statusColor } from "../utils/status.ts";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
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
    type GraduationPlan,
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

// The app's card: a plain white surface on the page's tinted background, with
// the theme's card corners and no border, like the lists and tables.
const CARD = { p: { base: 16, sm: 24 } } as const;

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

/** A term's load, spelled out: "16 / 24 credit hours", red when over the limit. */
function CreditLoad({ term }: { term: PlanTerm }) {
    const over = loadColor(term) === "red";
    return (
        <Text fz="sm" ta="right" c={over ? "red" : undefined}>
            <Text span inherit fw={700}>
                {term.totalCredits} / {term.creditLimit}
            </Text>{" "}
            <Text span inherit c={over ? "red" : "dimmed"}>
                credit hours
            </Text>
        </Text>
    );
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
                                <Text span fz="xs" c="dimmed">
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

/** Something about one course worth saying where the course is, such as its exit exam. */
interface CourseNote {
    label: string;
    /** For the badge colour: pending, approved, rejected or eligible. */
    status: string;
    detail?: string;
    action?: { label: string; onClick: () => void };
}

const CourseNotes = createContext<Map<string, CourseNote>>(new Map());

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
    const note = useContext(CourseNotes).get(course.courseCode);
    return (
        <Group
            justify="space-between"
            // On a narrow screen the action drops below the course instead of
            // squeezing its name.
            wrap="wrap"
            gap={10}
            py={fixedHeight && !note ? 0 : 10}
            // A note needs more room than a fixed row gives.
            h={note ? undefined : fixedHeight}
        >
            <Box style={{ minWidth: 0, flex: "1 1 180px" }}>
                <Group gap={8} wrap="wrap" style={{ rowGap: 4 }}>
                    <Text fz="md" fw={600}>
                        {course.courseCode}
                    </Text>
                    <Text fz="xs" c="dimmed" style={{ whiteSpace: "nowrap" }}>
                        {course.creditHours} h
                    </Text>
                    {course.fixed || course.regularSemester ? (
                        <Badge color="gray">Regular</Badge>
                    ) : course.failed ? (
                        <StatusBadge status="failed" />
                    ) : (
                        <Badge color="brand">Prerequisite</Badge>
                    )}
                    {note && (
                        <Badge color={note.status === "eligible" ? "brand" : statusColor(note.status)}>
                            {note.label}
                        </Badge>
                    )}
                </Group>
                <Text fz="xs" c="dimmed" truncate>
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
                    <Text fz="xs" c="orange.8" mt={2}>
                        {reason}
                    </Text>
                )}
                {note?.detail && (
                    <Text fz="xs" c="dimmed" mt={2} style={{ whiteSpace: "normal" }}>
                        {note.detail}
                    </Text>
                )}
                {note?.action && (
                    <Button variant="subtle" size="compact-sm" px={0} mt={2} onClick={note.action.onClick}>
                        {note.action.label}
                    </Button>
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
                        <Text fz="lg" fw={600}>
                            {termTitle(term)}
                        </Text>
                        <CreditLoad term={term} />
                    </Group>
                    <Text fz="xs" c="dimmed">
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
                    <Text fz="xs" c="dimmed" ta="center" py={16} mih={listRows * COURSE_ROW}>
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
                                        <Text fz="md" fw={600}>
                                            {regular.length} regular course{regular.length === 1 ? "" : "s"}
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
                    <Text fz="lg" fw={600}>
                        Not assigned ({courses.length})
                    </Text>
                    <Text fz="xs" c="dimmed">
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
                            border: "1px solid var(--mantine-color-gray-2)",
                            borderRadius: "var(--mantine-radius-md)",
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

/**
 * Whether a course still to place can go in this term, checked the way the
 * server checks it so the Add button is only offered when it will work. The
 * server stays the authority: its rule problems still show if anything slips.
 */
function canAddTo(
    course: PlannedCourse,
    term: PlanTerm,
    plan: GraduationPlan,
): { offered: boolean; reason: string | null } {
    if (!course.offeredIn.includes(term.key)) {
        return { offered: false, reason: `Not offered in ${term.season}` };
    }
    const termIndex = plan.terms.findIndex((t) => t.key === term.key);
    const placedAt = new Map<string, number>();
    plan.terms.forEach((t, index) => t.courses.forEach((c) => placedAt.set(c.courseCode, index)));
    // Prerequisites the student still has to take; completed ones are not in the plan.
    const stillToTake = new Set([...placedAt.keys(), ...plan.unassigned.map((c) => c.courseCode)]);
    const waitingFor = course.prerequisites.filter(
        (code) => stillToTake.has(code) && !((placedAt.get(code) ?? Infinity) < termIndex),
    );
    if (waitingFor.length > 0) {
        return { offered: true, reason: `Needs ${waitingFor.join(", ")} in an earlier term first` };
    }
    if (term.totalCredits + course.creditHours > term.creditLimit) {
        return {
            offered: true,
            reason: `Would go over the ${term.creditLimit} credit-hour limit`,
        };
    }
    return { offered: true, reason: null };
}

/**
 * One step of the Advisor's flow: a single term, with what is in it on the
 * left and what can still be added to it on the right.
 */
function TermStep({
    term,
    plan,
    busy,
    onMove,
}: {
    term: PlanTerm;
    plan: GraduationPlan;
    busy: boolean;
    onMove: (courseCode: string, termKey: string | null) => void;
}) {
    const [showRegular, setShowRegular] = useState(false);
    const placed = term.courses.filter((course) => !course.fixed);
    const regular = term.courses.filter((course) => course.fixed);
    const percent = Math.min(100, (term.totalCredits / term.creditLimit) * 100);
    const problems = plan.violations.filter((violation) => violation.termKey === term.key);

    const options = plan.unassigned.map((course) => ({ course, ...canAddTo(course, term, plan) }));
    const offered = options.filter((option) => option.offered);
    const notOffered = options.filter((option) => !option.offered);

    return (
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing={16}>
            <Paper {...CARD}>
                <Stack gap={12}>
                    <Box>
                        <Group justify="space-between" align="baseline">
                            <Text fz="lg" fw={600}>
                                {termTitle(term)}
                            </Text>
                            <CreditLoad term={term} />
                        </Group>
                        <Text fz="xs" c="dimmed">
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
                    {problems.map((problem) => (
                        <Text key={problem.message} fz="sm" c="red.8">
                            {problem.message}
                        </Text>
                    ))}

                    {placed.length === 0 ? (
                        <Text fz="xs" c="dimmed" py={8}>
                            No failed courses in this term yet.
                        </Text>
                    ) : (
                        <Stack gap={0}>
                            {placed.map((course) => (
                                <CourseLine key={course.courseCode} course={course}>
                                    <MoveMenu
                                        course={course}
                                        currentTerm={term.key}
                                        terms={plan.terms}
                                        disabled={busy}
                                        label="Move"
                                        onMove={(key) => onMove(course.courseCode, key)}
                                    />
                                </CourseLine>
                            ))}
                        </Stack>
                    )}

                    {regular.length > 0 && (
                        <Box style={{ borderTop: "1px solid var(--mantine-color-gray-2)" }} pt={8}>
                            <Group justify="space-between" wrap="wrap" gap={10}>
                                <Box style={{ minWidth: 0 }}>
                                    <Text fz="sm" fw={600}>
                                        {regular.length} regular course{regular.length === 1 ? "" : "s"}
                                    </Text>
                                </Box>
                                <Button
                                    variant="subtle"
                                    color="gray"
                                    size="compact-md"
                                    rightSection={
                                        showRegular ? <IconChevronUp size={16} /> : <IconChevronDown size={16} />
                                    }
                                    onClick={() => setShowRegular((open) => !open)}
                                    aria-expanded={showRegular}
                                >
                                    {showRegular ? "Hide" : "Show"}
                                </Button>
                            </Group>
                            {showRegular &&
                                regular.map((course) => (
                                    <CourseLine key={course.courseCode} course={course} />
                                ))}
                        </Box>
                    )}
                </Stack>
            </Paper>

            <Paper {...CARD}>
                <Stack gap={12}>
                    <Box>
                        <Text fz="lg" fw={600}>
                            Add to {term.season}
                        </Text>
                        <Text fz="xs" c="dimmed">
                            Courses still to place that run this term
                        </Text>
                    </Box>
                    {offered.length === 0 ? (
                        <Text fz="xs" c="dimmed" py={8}>
                            {plan.unassigned.length === 0
                                ? "Every failed course is placed."
                                : `Nothing left can go in ${term.season}: ${notOffered
                                      .map((option) => option.course.courseCode)
                                      .join(", ")} ${notOffered.length === 1 ? "isn't" : "aren't"} offered this term.`}
                        </Text>
                    ) : (
                        <Stack gap={0}>
                            {offered.map(({ course, reason }) => (
                                <CourseLine
                                    key={course.courseCode}
                                    course={course}
                                    reason={reason ?? undefined}
                                >
                                    <Button
                                        variant="light"
                                        size="compact-md"
                                        leftSection={<IconPlus size={16} />}
                                        disabled={busy || reason !== null}
                                        onClick={() => onMove(course.courseCode, term.key)}
                                        aria-label={`Add ${course.courseCode} to ${term.season}`}
                                    >
                                        Add
                                    </Button>
                                </CourseLine>
                            ))}
                        </Stack>
                    )}
                    {offered.length > 0 && notOffered.length > 0 && (
                        <Text fz="xs" c="dimmed">
                            Not offered in {term.season}:{" "}
                            {notOffered.map((option) => option.course.courseCode).join(", ")}
                        </Text>
                    )}
                </Stack>
            </Paper>
        </SimpleGrid>
    );
}

/** The last step: whether the plan can go to the Coordinator, and the button that sends it. */
function SubmitCard({
    plan,
    busy,
    onBack,
    onSubmit,
}: {
    plan: GraduationPlan;
    busy: boolean;
    onBack: () => void;
    onSubmit: () => void;
}) {
    const ready = plan.complete && plan.violations.length === 0;
    const left = plan.unassigned.length;
    return (
        <Paper {...CARD} py="md">
            <Group justify="space-between" gap={16} wrap="wrap">
                <Group gap={12} wrap="nowrap">
                    <ThemeIcon color={ready ? "green" : "orange"} variant="light" radius="xl" size={36}>
                        {ready ? <IconCheck size={20} /> : <IconAlertTriangle size={20} />}
                    </ThemeIcon>
                    <Box>
                        <Text fz="md" fw={600}>
                            {ready ? "Ready to submit" : "Not ready yet"}
                        </Text>
                        <Text fz="xs" c="dimmed">
                            {ready
                                ? "Every failed course is placed and no rule is broken."
                                : [
                                      left > 0 && `${left} course${left === 1 ? "" : "s"} still to place`,
                                      plan.violations.length > 0 &&
                                          `${plan.violations.length} problem${plan.violations.length === 1 ? "" : "s"} to fix`,
                                  ]
                                      .filter(Boolean)
                                      .join(" · ")}
                        </Text>
                    </Box>
                </Group>
                <Group gap={10}>
                    <Button variant="default" leftSection={<IconArrowLeft size={16} />} onClick={onBack}>
                        Back
                    </Button>
                    <Button
                        leftSection={<IconSend size={18} />}
                        disabled={busy || !ready}
                        onClick={onSubmit}
                    >
                        Submit plan
                    </Button>
                </Group>
            </Group>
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
        <Box mt={12} pt={4} style={{ borderTop: "1px solid var(--mantine-color-gray-2)" }}>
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
                            <Text fz="sm" fw={600}>
                                {item.title}
                            </Text>
                            {item.body && (
                                <Box fz="xs" c="dimmed">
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

    // Leaving with unsaved edits saves them first (see the effect further
    // down); only a plan with problems, which cannot be saved, asks. Reloading
    // or closing the tab cannot wait for a save, so the browser asks then.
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
    // The term being planned: 0 is Semester 9 · Winter, then Spring, the
    // Summer, and finally Review & submit.
    const [step, setStep] = useState(0);
    // Below tablet width the steps are named by season only; on a phone the
    // step details are left out too, so the stepper stays on one line.
    const narrow = useMediaQuery("(max-width: 62em)");
    const phone = useMediaQuery("(max-width: 36em)");
    // The draft saves itself when the Advisor changes step or leaves the page.
    const [autoSaving, setAutoSaving] = useState(false);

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
    // graduation). It moves to the Review step, which saves it like any step change.
    function handleAutoArrange() {
        void run(async () => {
            const response = await previewGraduationPlan(studentId);
            apply(response);
            setDirty(true);
            // Every term changed at once, so show them all together.
            setStep(response.plan.terms.length);
            const ok = response.plan.violations.length === 0 && (await saveNow(response.plan));
            setNotice({
                color: "brand",
                message: ok
                    ? "Courses arranged in prerequisite order and saved. Review them before submitting."
                    : "Courses arranged in prerequisite order. Review them before submitting.",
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

    // Saves the draft as it is on screen, without a message when it works:
    // the header's "Saved" time says so. A plan with problems cannot be saved.
    async function saveNow(current: GraduationPlan): Promise<boolean> {
        setAutoSaving(true);
        try {
            const response = await saveGraduationPlan(studentId, placementsOf(current));
            apply(response);
            setSaved(response.saved ?? null);
            setDirty(false);
            return true;
        } catch (err) {
            setNotice({ color: "red", message: `The draft could not be saved. ${errorMessage(err)}` });
            return false;
        } finally {
            setAutoSaving(false);
        }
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

    // Takes back a pending exit-exam request that is no longer needed. The
    // plan is checked again with the placements on screen, so unsaved edits stay.
    function handleWithdrawExitExam(requestId: string) {
        if (!data) return;
        const placements = placementsOf(data.plan);
        void run(async () => {
            await withdrawExitExamRequest(requestId);
            apply(await previewGraduationPlan(studentId, placements));
            setNotice({
                color: "green",
                message: "Exit-exam request withdrawn. Place the course in a term instead.",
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
                            <Text key={violation.message} fz="sm" c="red.8">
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
                        <Text fz="sm" c="dark.6" style={{ whiteSpace: "pre-wrap" }}>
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
        }
    }

    // Req 108-109: an exit-exam request, or the chance to make one, shows on
    // the course it is about rather than in the header, on every step.
    const courseNotes = new Map<string, CourseNote>();
    // A pending request made when the course could not be placed, though now it can.
    const requestNoLongerNeeded =
        !!exitExamRequest &&
        exitExamRequest.status === "pending" &&
        !readOnly &&
        exitExam?.eligibility.course?.courseCode === exitExamRequest.courseCode &&
        !exitExam.eligibility.eligible;
    if (current && !current.exitExam && exitExamRequest && requestNoLongerNeeded) {
        courseNotes.set(exitExamRequest.courseCode, {
            label: "Exit exam requested",
            status: "pending",
            detail: `${exitExamRequest.courseCode} can now be placed in a term, so the exit exam may not be needed.`,
            action: {
                label: "Withdraw request",
                onClick: () => handleWithdrawExitExam(exitExamRequest.id),
            },
        });
    } else if (current && !current.exitExam && exitExamRequest) {
        const { status, courseCode } = exitExamRequest;
        courseNotes.set(courseCode, {
            label:
                status === "pending"
                    ? "Exit exam requested"
                    : status === "rejected"
                      ? "Exit exam rejected"
                      : "Exit exam approved",
            status,
            detail: [
                exitExamRequest.responseNote
                    ? `Coordinator: ${exitExamRequest.responseNote}`
                    : status === "pending"
                      ? "Waiting for the coordinator's decision."
                      : null,
                status === "rejected" && !readOnly ? "Place the course in a term before submitting." : null,
            ]
                .filter(Boolean)
                .join(" "),
        });
    } else if (current && !current.exitExam && !readOnly && canRequestExitExam && exitExam?.eligibility.course) {
        courseNotes.set(exitExam.eligibility.course.courseCode, {
            label: "Exit exam possible",
            status: "eligible",
            detail: `${exitExam.eligibility.reason} As the student's only failed course, it can be covered by an exit exam.`,
            action: { label: "Request exit exam", onClick: () => setExitExamOpened(true) },
        });
    }

    const plan = data?.plan;
    const student = data?.student;
    // The Advisor edits a draft one term at a time; the last step reviews and submits.
    const reviewStep = plan?.terms.length ?? 0;
    // A plan with rule problems cannot be saved, so it stays unsaved until fixed.
    const hasProblems = (plan?.violations.length ?? 0) > 0;
    const canAutoSave = !readOnly && dirty && !!plan && !hasProblems;
    function goToStep(next: number) {
        if (canAutoSave && plan) void saveNow(plan);
        setStep(next);
        window.scrollTo({ top: 0, behavior: "smooth" });
    }
    // Leaving the page saves the draft and then goes on; only a plan with
    // problems stops to ask (the dialog at the bottom).
    useEffect(() => {
        if (blocker.state !== "blocked" || !canAutoSave || !plan) return;
        void saveNow(plan).then((ok) => (ok ? blocker.proceed?.() : blocker.reset?.()));
        // Runs once each time the blocker stops a navigation.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [blocker.state]);
    const savedLabel = planStatusLabel(saved ?? { status: "submitted" });
    const status = !plan
        ? null
        : readOnly
          ? { label: savedLabel, color: statusColor(savedLabel) }
          : plan.violations.length > 0
          ? { label: "Has problems", color: "red" }
          : plan.complete
            ? { label: "Complete", color: "green" }
            : { label: "Incomplete", color: "orange" };

    return (
        <Stack gap={20} ref={pageRef}>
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
                <CourseNotes.Provider value={courseNotes}>
                    {/* One header: what is placed, the status, what needs attention, and the actions. */}
                    <Paper {...CARD} py="md">
                        <Group justify="space-between" align="center" gap={16} wrap="wrap">
                            <Group gap={phone ? 16 : 28} wrap="wrap" align="center">
                                <Box>
                                    <Text fz="xs" c="dimmed">
                                        Courses placed
                                    </Text>
                                    <Text fz="xl" fw={700} lh={1.2}>
                                        {plan.summary.assignedCourses + coveredCourses} /{" "}
                                        {plan.summary.remainingCourses}
                                    </Text>
                                    {plan.exitExam && (
                                        <Text fz="xs" c="dimmed">
                                            incl. {plan.exitExam.course.courseCode} by exit exam
                                        </Text>
                                    )}
                                </Box>
                                <Box>
                                    <Text fz="xs" c="dimmed">
                                        Hours placed
                                    </Text>
                                    <Text fz="xl" fw={700} lh={1.2}>
                                        {plan.summary.assignedCredits + coveredHours} /{" "}
                                        {plan.summary.remainingCredits}
                                    </Text>
                                </Box>
                                <StatusBadge status={status.label} size="lg" />
                            </Group>

                            {readOnly ? (
                                <Group gap={10}>
                                    <IconLock size={18} color="var(--mantine-color-gray-6)" />
                                    <Text fz="xs" c="dimmed">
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
                                // The draft saves itself, so the header only says how it stands.
                                // Submit lives on the Review step, at the end of the flow.
                                <Group gap={10}>
                                    <Text fz="xs" c={dirty && hasProblems ? "red.8" : "dimmed"}>
                                        {autoSaving
                                            ? "Saving…"
                                            : dirty
                                              ? hasProblems
                                                  ? "Not saved: fix the problem first"
                                                  : "Saves when you change step"
                                              : saved
                                                ? `Saved ${formatDateTime(saved.savedAt)}`
                                                : "Saves when you change step"}
                                    </Text>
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
                                            {/* Arrange automatically has its own card on the Winter step. */}
                                            {showExitExamButton && (
                                                <Menu.Item
                                                    leftSection={<IconCertificate size={16} />}
                                                    disabled={!canRequestExitExam}
                                                    onClick={() => setExitExamOpened(true)}
                                                >
                                                    Request exit exam
                                                    {!canRequestExitExam && (
                                                        <Text fz="xs" c="dimmed">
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

                    {!readOnly && (
                        <Stepper
                            active={step}
                            onStepClick={goToStep}
                            allowNextStepsSelect
                            size={phone ? "xs" : "sm"}
                            aria-label="Plan the terms in order"
                        >
                            {plan.terms.map((term, index) => {
                                const placed = term.courses.filter((course) => !course.fixed).length;
                                return (
                                    <Stepper.Step
                                        key={term.key}
                                        // On a phone only the current step is named, so the
                                        // stepper fits on one line.
                                        label={
                                            phone && index !== step
                                                ? undefined
                                                : narrow
                                                  ? term.season
                                                  : termTitle(term)
                                        }
                                        aria-label={termTitle(term)}
                                        description={
                                            phone
                                                ? undefined
                                                : `${placed} placed · ${term.totalCredits}/${term.creditLimit} credit hrs`
                                        }
                                        color={term.totalCredits > term.creditLimit ? "red" : undefined}
                                    />
                                );
                            })}
                            <Stepper.Step
                                label={
                                    phone && step !== reviewStep
                                        ? undefined
                                        : narrow
                                          ? "Review"
                                          : "Review & submit"
                                }
                                aria-label="Review & submit"
                                description={
                                    phone
                                        ? undefined
                                        : plan.complete && plan.violations.length === 0
                                          ? "Ready to submit"
                                          : `${plan.unassigned.length} still to place`
                                }
                                icon={<IconSend size={16} />}
                            />
                        </Stepper>
                    )}

                    {/* The quickest start: let the planner place everything, then review it. */}
                    {!readOnly && step === 0 && plan.unassigned.length > 0 && (
                        <Paper {...CARD} py="md">
                            <Group justify="space-between" gap={16} wrap="wrap">
                                <Group gap={12} wrap="nowrap">
                                    {!phone && (
                                        <ThemeIcon variant="light" radius="xl" size={36}>
                                            <IconWand size={20} />
                                        </ThemeIcon>
                                    )}
                                    <Box>
                                        <Text fz="md" fw={600}>
                                            Let the planner arrange it
                                        </Text>
                                        <Text fz="xs" c="dimmed">
                                            Places missing prerequisites first, then each failed
                                            course after them. You can still change anything.
                                        </Text>
                                    </Box>
                                </Group>
                                <Button
                                    variant="light"
                                    leftSection={<IconWand size={16} />}
                                    loading={busy}
                                    onClick={handleAutoArrange}
                                >
                                    {phone ? "Arrange" : "Arrange automatically"}
                                </Button>
                            </Group>
                        </Paper>
                    )}

                    {!readOnly && step < reviewStep && plan.terms[step] && (
                        <>
                            <TermStep
                                key={plan.terms[step].key}
                                term={plan.terms[step]}
                                plan={plan}
                                busy={busy || autoSaving}
                                onMove={handleMove}
                            />
                            <Group justify="space-between">
                                <Button
                                    variant="default"
                                    leftSection={<IconArrowLeft size={16} />}
                                    disabled={step === 0}
                                    onClick={() => goToStep(step - 1)}
                                >
                                    Back
                                </Button>
                                <Button
                                    rightSection={<IconArrowRight size={16} />}
                                    onClick={() => goToStep(step + 1)}
                                >
                                    Next:{" "}
                                    {step + 1 < reviewStep
                                        ? termTitle(plan.terms[step + 1])
                                        : "Review & submit"}
                                </Button>
                            </Group>
                        </>
                    )}

                    {!readOnly && step >= reviewStep && (
                        <SubmitCard
                            plan={plan}
                            busy={busy || autoSaving}
                            onBack={() => goToStep(reviewStep - 1)}
                            onSubmit={() => setConfirming("submit")}
                        />
                    )}

                    {(readOnly || step >= reviewStep) && (
                        <SimpleGrid ref={termsRef} cols={{ base: 1, md: 3 }} spacing={16}>
                            {plan.terms.map((term) => (
                                <TermColumn
                                    key={term.key}
                                    term={term}
                                    terms={plan.terms}
                                    busy={busy || autoSaving}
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
                    )}

                    {(readOnly || step >= reviewStep) && plan.unassigned.length > 0 && (
                        <Box ref={unassignedRef}>
                            <UnassignedPanel
                                courses={plan.unassigned}
                                terms={plan.terms}
                                busy={busy || autoSaving}
                                readOnly={readOnly}
                                onMove={handleMove}
                            />
                        </Box>
                    )}
                </CourseNotes.Provider>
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
                title={deciding === "accept" ? "Accept this graduation plan?" : "Reject this graduation plan?"}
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
                opened={blocker.state === "blocked" && hasProblems}
                onClose={() => blocker.reset?.()}
                title="Leave without saving?"
                size="sm"
            >
                <Stack gap={20}>
                    <Text fz="sm">
                        This plan breaks a rule, so your latest changes cannot be saved. If you
                        leave now they are lost.
                    </Text>
                    <Group justify="flex-end" gap={10}>
                        <Button variant="default" onClick={() => blocker.reset?.()}>
                            Stay and fix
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
                    {exitExam?.eligibility.course && (
                        <TextInput
                            label="Course"
                            description={exitExam.eligibility.reason}
                            value={`${exitExam.eligibility.course.courseCode} · ${exitExam.eligibility.course.courseName} · ${exitExam.eligibility.course.creditHours} credit hours`}
                            readOnly
                            variant="filled"
                        />
                    )}
                    <Textarea
                        label="Justification"
                        description="Why the course can't be placed. At least 10 characters."
                        placeholder="e.g. Not offered in any remaining term"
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
