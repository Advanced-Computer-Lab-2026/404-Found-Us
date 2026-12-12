import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
    Alert,
    Badge,
    Button,
    Group,
    Modal,
    Paper,
    Stack,
    Tabs,
    Text,
    Textarea,
    Tooltip,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { IconChevronLeft, IconPencil, IconTrash } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { PostingStatusBadge, SeatsMeter } from "../components/InternshipParts.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { DetailField, DetailGrid, DetailSection } from "../components/ui/RecordDetails.tsx";
import { ErrorState, LoadingState, NoAccess } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { showSuccess } from "../utils/feedback.ts";
import { formatDate, formatDateTime } from "../utils/format.ts";
import {
    REQUIRED_INTERNSHIP_WEEKS,
    dateRange,
    deadlineText,
    semesterText,
    signUpOpen,
} from "../utils/internships.ts";
import {
    acceptApplicant,
    deleteInternship,
    getInternship,
    getInternshipStudents,
    rejectApplicant,
    type InternshipPosting,
    type InternshipStudentRow,
} from "../api/internships.ts";

// Req 130-131: a posting's details for staff, in two columns: the posting and
// its students on the left, its seats, deadline and reach on the right.
// Coordinators edit and delete; Administrators and the posting's supervisor
// (an Advisor or Instructor) see the same, read-only. The server answers 404
// for a posting a supervisor doesn't supervise.
export function InternshipPostingDetailsPage() {
    const { user } = useAuth();
    const staff =
        user?.role === "Coordinator" ||
        user?.role === "Administrator" ||
        user?.role === "Advisor" ||
        user?.role === "Instructor";
    return staff ? (
        <PostingDetails canManage={user.role === "Coordinator"} />
    ) : (
        <NoAccess text="Only staff can view internship posting details." />
    );
}

function PostingDetails({ canManage }: { canManage: boolean }) {
    const { id = "" } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const wide = useMediaQuery("(min-width: 62em)");
    const [posting, setPosting] = useState<InternshipPosting | null>(null);
    const [students, setStudents] = useState<InternshipStudentRow[]>([]);
    // Req 140: the applicants, in the server's priority order.
    const [applicants, setApplicants] = useState<InternshipStudentRow[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [deleteError, setDeleteError] = useState<string | null>(null);
    // Req 141: the supervisor's accept / reject.
    const { user } = useAuth();
    const [deciding, setDeciding] = useState<string | null>(null);
    const [decisionError, setDecisionError] = useState<string | null>(null);
    const [rejecting, setRejecting] = useState<InternshipStudentRow | null>(null);
    const [rejectNote, setRejectNote] = useState("");
    // The student whose profile replaces the posting card on the right.
    const [selected, setSelected] = useState<InternshipStudentRow | null>(null);

    async function decide(row: InternshipStudentRow, decision: "accept" | "reject", note?: string) {
        setDeciding(row._id);
        setDecisionError(null);
        try {
            const result =
                decision === "accept"
                    ? await acceptApplicant(id, row._id)
                    : await rejectApplicant(id, row._id, note);
            showSuccess(
                decision === "accept" ? "Applicant accepted" : "Applicant rejected",
                result.message,
            );
            setRejecting(null);
            // Back to the posting card; the student moves to Accepted or Rejected.
            setSelected(null);
            setAttempt((a) => a + 1);
        } catch (e) {
            setDecisionError(e instanceof Error ? e.message : "Unable to save the decision");
        } finally {
            setDeciding(null);
        }
    }

    useEffect(() => {
        let active = true;
        Promise.all([
            getInternship(id),
            getInternshipStudents(id),
            getInternshipStudents(id, "Applied"),
        ])
            .then(([p, rows, applied]) => {
                if (!active) return;
                setError(null);
                setPosting(p);
                setStudents(rows);
                setApplicants(applied);
            })
            .catch((e) => {
                if (active) setError(e instanceof Error ? e.message : "Unable to load the posting");
            });
        return () => {
            active = false;
        };
    }, [id, attempt]);

    // Req 131: a posting with applicants cannot be deleted.
    async function remove() {
        setDeleting(true);
        setDeleteError(null);
        try {
            await deleteInternship(id);
            showSuccess("Posting deleted");
            navigate("/internships");
        } catch (e) {
            setDeleteError(e instanceof Error ? e.message : "Unable to delete the posting");
        } finally {
            setDeleting(false);
        }
    }

    const back = (
        <Button
            component={Link}
            to="/internships"
            variant="subtle"
            size="xs"
            leftSection={<IconChevronLeft size={16} />}
        >
            All postings
        </Button>
    );

    if (error)
        return (
            <Stack gap={24}>
                <AppHeader title="Internship posting" />
                <Group>{back}</Group>
                <ErrorState message={error} onRetry={() => setAttempt((a) => a + 1)} />
            </Stack>
        );
    if (!posting)
        return (
            <Stack gap={24}>
                <AppHeader title="Internship posting" />
                <LoadingState />
            </Stack>
        );

    // Req 138: the students who applied (loaded above, in priority order).
    const appliedCount = posting.appliedCount ?? applicants.length;
    // Req 141: the decided applicants, and whether this viewer supervises the posting.
    const accepted = students.filter((s) => s.status === "Accepted");
    const rejected = students.filter((s) => s.status === "Rejected");
    const acceptedCount = posting.acceptedCount ?? accepted.length;
    const canDecide =
        (user?.role === "Advisor" || user?.role === "Instructor") &&
        Boolean(posting.supervisor) &&
        posting.supervisor === user?.id;
    const eligibleCount = posting.eligibleCount ?? students.length;
    const open = signUpOpen(posting.signUpDeadline);

    // The students: the only card on the left (the posting's description and
    // details are in the card on the right).
    const main = (
        <Stack gap="md" h={wide ? "100%" : undefined}>
            <Paper withBorder radius="lg" p="md" style={wide ? { flex: 1 } : undefined}>
                {/* Req 140-141: the applicants and the decisions. A student opens
                    their profile in place of the posting card on the right. */}
                <Tabs defaultValue="applied" keepMounted={false}>
                    <Tabs.List>
                        <Tabs.Tab value="applied">Applied ({applicants.length})</Tabs.Tab>
                        <Tabs.Tab value="accepted">Accepted ({accepted.length})</Tabs.Tab>
                        <Tabs.Tab value="rejected">Rejected ({rejected.length})</Tabs.Tab>
                    </Tabs.List>
                    {/* No gap: each table sits right under the tabs. */}
                    <Tabs.Panel value="applied" pt={0}>
                        {/* Req 140: applicants come in priority order (advising first,
                            then the higher semester); a row opens the student's profile. */}
                        <StudentTable
                            rows={applicants}
                            ranked
                            onSelect={setSelected}
                            empty="No student has applied for this internship yet."
                        />
                    </Tabs.Panel>
                    <Tabs.Panel value="accepted" pt={0}>
                        <StudentTable
                            rows={accepted}
                            onSelect={setSelected}
                            empty="No applicant has been accepted yet."
                        />
                    </Tabs.Panel>
                    <Tabs.Panel value="rejected" pt={0}>
                        <StudentTable
                            rows={rejected}
                            onSelect={setSelected}
                            empty="No applicant has been rejected."
                        />
                    </Tabs.Panel>
                </Tabs>
            </Paper>
        </Stack>
    );

    // The whole posting in one card: seats, description, details and
    // applications. On a wide screen it fills the page's height and, when its
    // content is longer (a long description), scrolls inside itself; the
    // content is placed absolutely, so it never makes the page taller.
    const postingContent = (
        <Stack gap="lg">
            <Stack gap="sm">
                {/* The status on the left, when it was posted in the top right corner. */}
                <Group justify="space-between" align="center" gap="xs">
                    <PostingStatusBadge posting={posting} />
                    <Text fz="xs" c="dimmed">
                        Posted {formatDateTime(posting.createdAt)}
                    </Text>
                </Group>
                <SeatsMeter posting={posting} />
            </Stack>
            <DetailSection title="About">
                <Text fz="sm" style={{ whiteSpace: "pre-line", lineHeight: 1.6 }}>
                    {posting.description}
                </Text>
            </DetailSection>
            {/* The application deadline is under Applications, so it isn't repeated here. */}
            <DetailSection title="Details">
                <DetailGrid cols={3}>
                    <DetailField label="Supervisor">{posting.supervisorName}</DetailField>
                    <DetailField label="Duration">
                        {posting.durationWeeks} week{posting.durationWeeks === 1 ? "" : "s"}
                    </DetailField>
                    <DetailField label="Dates">
                        {dateRange(posting.startDate, posting.endDate)}
                    </DetailField>
                    <DetailField label="Eligible majors">
                        {posting.eligibleMajors.join(", ")}
                    </DetailField>
                    <DetailField label="Eligible semesters">
                        {semesterText(posting.eligibleSemesters)}
                    </DetailField>
                </DetailGrid>
            </DetailSection>
            <DetailSection title="Applications">
                    <DetailGrid cols={3}>
                        <DetailField label="Deadline">
                            {formatDate(posting.signUpDeadline)}
                        </DetailField>
                        <DetailField label="Time left" color={open ? undefined : "red.7"}>
                            {deadlineText(posting.signUpDeadline)}
                        </DetailField>
                        <DetailField label="Applied">{appliedCount}</DetailField>
                        {/* Req 141: accepted out of the acceptance limit */}
                        <DetailField label="Accepted">
                            {acceptedCount} of {posting.capacity}
                        </DetailField>
                        {/* Req 137: the application limit (older postings: the capacity) */}
                        <DetailField label="Application limit">
                            {posting.applicationLimit ?? posting.capacity}
                        </DetailField>
                        <DetailField label="Application slots left">
                            {posting.remainingApplications ??
                                Math.max(
                                    0,
                                    (posting.applicationLimit ?? posting.capacity) - appliedCount,
                                )}
                        </DetailField>
                    </DetailGrid>
                </DetailSection>
        </Stack>
    );
    const postingCard = wide ? (
        <Paper withBorder p="lg" radius="lg" h="100%" style={{ position: "relative" }}>
            <div
                style={{
                    position: "absolute",
                    inset: 0,
                    overflowY: "auto",
                    padding: "var(--mantine-spacing-lg)",
                }}
            >
                {postingContent}
            </div>
        </Paper>
    ) : (
        <Paper withBorder p="lg" radius="lg">
            {postingContent}
        </Paper>
    );

    // Req 141: a chosen student's profile takes the posting card's place, with
    // Reject and Accept at the end for the posting's supervisor.
    const side = selected ? (
        <ApplicantProfile
            row={selected}
            sticky={Boolean(wide)}
            canDecide={canDecide}
            deciding={deciding === selected._id}
            error={rejecting ? null : decisionError}
            onBack={() => {
                setDecisionError(null);
                setSelected(null);
            }}
            onAccept={() => void decide(selected, "accept")}
            onReject={() => {
                setDecisionError(null);
                setRejectNote("");
                setRejecting(selected);
            }}
        />
    ) : (
        postingCard
    );

    return (
        // The page fills the screen's height, so the two cards below reach the
        // bottom (as the Wallet and Internal internships pages do).
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader title={posting.title} subtitle={`Supervised by ${posting.supervisorName}`} />
            <Group justify="space-between">
                {back}
                {canManage ? (
                    <Group gap="xs">
                        <Button
                            component={Link}
                            to={`/internships/${posting._id}/edit`}
                            variant="light"
                            leftSection={<IconPencil size={16} />}
                        >
                            Edit
                        </Button>
                        <Tooltip
                            label="Students have applied, so this posting cannot be deleted"
                            disabled={appliedCount === 0}
                        >
                            {/* A disabled button gets no hover events; the span shows the tooltip. */}
                            <span>
                                <Button
                                    color="red"
                                    variant="light"
                                    leftSection={<IconTrash size={16} />}
                                    disabled={appliedCount > 0}
                                    onClick={() => {
                                        setDeleteError(null);
                                        setConfirmDelete(true);
                                    }}
                                >
                                    Delete
                                </Button>
                            </span>
                        </Tooltip>
                    </Group>
                ) : (
                    <Badge color="gray">View only</Badge>
                )}
            </Group>

            {wide ? (
                <div
                    style={{
                        display: "grid",
                        // The height left under the header; both cards fill it.
                        flex: 1,
                        // Half and half: the posting card is wide enough for three
                        // fields to a row, so it is shorter.
                        gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)",
                        gap: 16,
                        alignItems: "stretch",
                    }}
                >
                    {main}
                    {side}
                </div>
            ) : (
                <Stack gap="md">
                    {side}
                    {main}
                </Stack>
            )}

            <Modal
                opened={confirmDelete}
                onClose={() => setConfirmDelete(false)}
                title="Delete this posting?"
                centered
            >
                <Stack>
                    {deleteError && <Alert color="red">{deleteError}</Alert>}
                    <Text fz="sm">
                        "{posting.title}" will be removed, and the {eligibleCount} eligible
                        student(s) will no longer see it. This can't be undone.
                    </Text>
                    <Group justify="flex-end">
                        <Button variant="default" onClick={() => setConfirmDelete(false)}>
                            Cancel
                        </Button>
                        <Button color="red" loading={deleting} onClick={() => void remove()}>
                            Delete posting
                        </Button>
                    </Group>
                </Stack>
            </Modal>

            {/* Req 141: reject an applicant, with an optional note for them */}
            <Modal
                opened={Boolean(rejecting)}
                onClose={() => {
                    if (!deciding) setRejecting(null);
                }}
                title="Reject this applicant?"
                centered
            >
                {rejecting && (
                    <Stack>
                        {decisionError && <Alert color="red">{decisionError}</Alert>}
                        <Text fz="sm">
                            {rejecting.student?.fullName ?? "This student"} will be rejected for "
                            {posting.title}". This decision is final.
                        </Text>
                        <Textarea
                            label="Note to the student (optional)"
                            autosize
                            minRows={2}
                            maxLength={1000}
                            value={rejectNote}
                            onChange={(e) => setRejectNote(e.currentTarget.value)}
                        />
                        <Group justify="flex-end">
                            <Button
                                variant="default"
                                disabled={Boolean(deciding)}
                                onClick={() => setRejecting(null)}
                            >
                                Cancel
                            </Button>
                            <Button
                                color="red"
                                loading={deciding === rejecting._id}
                                onClick={() => void decide(rejecting, "reject", rejectNote)}
                            >
                                Reject
                            </Button>
                        </Group>
                    </Stack>
                )}
            </Modal>
        </Stack>
    );
}

/** Req 141: a colour for each link status. */
const STATUS_COLORS: Record<InternshipStudentRow["status"], string> = {
    Eligible: "gray",
    Applied: "blue",
    Accepted: "green",
    Rejected: "red",
    Withdrawn: "gray",
};

/** Req 140: Advising or Normal, so advising students stand out. */
function TypeBadge({ type }: { type?: "Advising" | "Normal" }) {
    if (type === "Advising")
        return (
            <Badge color="orange" variant="filled">
                Advising
            </Badge>
        );
    if (type === "Normal")
        return (
            <Badge color="gray" variant="light">
                Normal
            </Badge>
        );
    return null;
}

/**
 * Req 140-141: a short list of students: the priority rank (for applicants),
 * the name, the Advising / Normal tag and the semester. A row opens the
 * student's profile.
 */
function StudentTable({
    rows,
    ranked = false,
    onSelect,
    empty,
}: {
    rows: InternshipStudentRow[];
    /** Applicants: show each one's priority rank (the rows come in priority order). */
    ranked?: boolean;
    onSelect: (row: InternshipStudentRow) => void;
    empty: string;
}) {
    return (
        // Square corners: the table sits right under the tabs (see index.css).
        <div className="square-table">
        <DataTable<InternshipStudentRow>
            rows={rows}
            rowKey={(r) => r._id}
            noun="student"
            pageSize={10}
            minWidth={440}
            onRowClick={onSelect}
            rowLabel={(r) => `Open ${r.student?.fullName ?? "the student"}'s profile`}
            empty={{ title: "No students", text: empty }}
            columns={[
                ...(ranked
                    ? [
                          {
                              key: "rank",
                              header: "#",
                              width: 48,
                              render: (r: InternshipStudentRow) => (
                                  <Text fz="sm" fw={600} c="dimmed">
                                      {rows.indexOf(r) + 1}
                                  </Text>
                              ),
                          },
                      ]
                    : []),
                {
                    key: "student",
                    header: "Student",
                    render: (r: InternshipStudentRow) => (
                        <Text fz="sm" fw={600}>
                            {r.student?.fullName ?? "Unavailable student"}
                        </Text>
                    ),
                },
                {
                    key: "studentId",
                    header: "Student ID",
                    nowrap: true,
                    render: (r: InternshipStudentRow) => r.student?.student.studentId ?? "—",
                },
                {
                    key: "type",
                    header: "Type",
                    render: (r: InternshipStudentRow) => (
                        <TypeBadge type={r.student?.student.studentType} />
                    ),
                },
                {
                    key: "semester",
                    header: "Semester",
                    render: (r: InternshipStudentRow) => r.student?.student.currentSemester ?? "—",
                },
            ]}
        />
        </div>
    );
}

/**
 * Req 141: one student's profile, shown in place of the posting card: who they
 * are, their record, and their application. The posting's supervisor decides
 * a pending application with Reject or Accept at the end.
 */
function ApplicantProfile({
    row,
    sticky,
    canDecide,
    deciding,
    error,
    onBack,
    onAccept,
    onReject,
}: {
    row: InternshipStudentRow;
    sticky: boolean;
    canDecide: boolean;
    deciding: boolean;
    error: string | null;
    onBack: () => void;
    onAccept: () => void;
    onReject: () => void;
}) {
    const person = row.student;
    const record = person?.student;
    return (
        <Paper
            withBorder
            p="lg"
            radius="lg"
            style={sticky ? { position: "sticky", top: 16 } : undefined}
        >
            <Stack gap="md">
                <Group>
                    <Button
                        variant="subtle"
                        size="xs"
                        leftSection={<IconChevronLeft size={16} />}
                        onClick={onBack}
                    >
                        Back to the posting
                    </Button>
                </Group>
                <Group justify="space-between" align="flex-start" wrap="nowrap">
                    <div style={{ minWidth: 0 }}>
                        <Text fw={700} fz="lg">
                            {person?.fullName ?? "Unavailable student"}
                        </Text>
                        <Text fz="sm" c="dimmed">
                            {person?.email}
                        </Text>
                    </div>
                    <TypeBadge type={record?.studentType} />
                </Group>
                <DetailSection title="Student">
                    <DetailGrid>
                        <DetailField label="Student ID">{record?.studentId ?? "—"}</DetailField>
                        <DetailField label="Major">{record?.major ?? "—"}</DetailField>
                        <DetailField label="Semester">{record?.currentSemester ?? "—"}</DetailField>
                        <DetailField label="GPA">
                            {typeof record?.gpa === "number" ? record.gpa.toFixed(2) : "—"}
                        </DetailField>
                        <DetailField
                            label="Standing"
                            color={record?.academicStanding === "Probation" ? "red.7" : undefined}
                        >
                            {record?.academicStanding ?? "—"}
                        </DetailField>
                        <DetailField label="Completed hours">
                            {record?.completedHours ?? "—"}
                        </DetailField>
                        <DetailField label="Internship weeks done">
                            <InternshipWeeksText
                                weeks={row.internshipWeeks}
                                advising={record?.studentType === "Advising"}
                            />
                        </DetailField>
                    </DetailGrid>
                </DetailSection>
                <DetailSection title="Application">
                    <DetailGrid>
                        <DetailField label="Status">
                            <Badge color={STATUS_COLORS[row.status]}>{row.status}</Badge>
                        </DetailField>
                        <DetailField label="Applied">
                            {row.appliedAt ? formatDateTime(row.appliedAt) : "—"}
                        </DetailField>
                        {row.decisionNote && (
                            <DetailField label="Note">{row.decisionNote}</DetailField>
                        )}
                    </DetailGrid>
                </DetailSection>
                {error && (
                    <Alert color="red" title="The decision was not saved">
                        {error}
                    </Alert>
                )}
                {canDecide && row.status === "Applied" && (
                    <Group
                        grow
                        pt="md"
                        style={{ borderTop: "1px solid var(--mantine-color-gray-3)" }}
                    >
                        <Button color="red" variant="light" disabled={deciding} onClick={onReject}>
                            Reject
                        </Button>
                        <Button color="green" loading={deciding} onClick={onAccept}>
                            Accept
                        </Button>
                    </Group>
                )}
            </Stack>
        </Paper>
    );
}

/**
 * Weeks of internships the student completed so far. Advising students must
 * complete REQUIRED_INTERNSHIP_WEEKS, so theirs are shown out of that.
 */
function InternshipWeeksText({
    weeks,
    advising,
}: {
    weeks?: { completed: number; inProgress: number };
    advising: boolean;
}) {
    if (!weeks) return <>—</>;
    const { completed, inProgress } = weeks;
    const unit = (n: number) => `week${n === 1 ? "" : "s"}`;
    return (
        <>
            {advising
                ? `${completed} of ${REQUIRED_INTERNSHIP_WEEKS} ${unit(REQUIRED_INTERNSHIP_WEEKS)}`
                : `${completed} ${unit(completed)}`}
            {inProgress > 0 && (
                <Text span fz="xs" c="dimmed">
                    {" "}
                    · {inProgress} in progress
                </Text>
            )}
        </>
    );
}
