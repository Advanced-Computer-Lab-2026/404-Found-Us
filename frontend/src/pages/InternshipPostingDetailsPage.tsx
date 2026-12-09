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
    Tooltip,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { IconChevronLeft, IconPencil, IconTrash } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { PostingFacts, PostingStatusBadge, SeatsMeter } from "../components/InternshipParts.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { DetailField, DetailGrid, DetailSection } from "../components/ui/RecordDetails.tsx";
import { ErrorState, LoadingState, NoAccess } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { showSuccess } from "../utils/feedback.ts";
import { formatDate, formatDateTime } from "../utils/format.ts";
import { deadlineText, signUpOpen } from "../utils/internships.ts";
import {
    deleteInternship,
    getInternship,
    getInternshipStudents,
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
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [deleteError, setDeleteError] = useState<string | null>(null);

    useEffect(() => {
        let active = true;
        Promise.all([getInternship(id), getInternshipStudents(id)])
            .then(([p, rows]) => {
                if (!active) return;
                setError(null);
                setPosting(p);
                setStudents(rows);
            })
            .catch((e) => {
                if (active) setError(e instanceof Error ? e.message : "Unable to load the posting");
            });
        return () => {
            active = false;
        };
    }, [id, attempt]);

    // Req 131: a posting with signed-up students cannot be deleted.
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

    const signedUp = students.filter((s) => s.status === "Signed Up");
    const signedUpCount = posting.signedUpCount ?? signedUp.length;
    const eligibleCount = posting.eligibleCount ?? students.length;
    const open = signUpOpen(posting.signUpDeadline);

    const main = (
        <Stack gap="md">
            <Paper withBorder p="lg" radius="lg">
                <Stack gap="md">
                    <Text fz="sm" style={{ whiteSpace: "pre-line", lineHeight: 1.6 }}>
                        {posting.description}
                    </Text>
                    <DetailSection title="Details">
                        <PostingFacts posting={posting} />
                    </DetailSection>
                </Stack>
            </Paper>
            <Paper withBorder radius="lg" p="md">
                <Tabs defaultValue="signed-up" keepMounted={false}>
                    <Tabs.List>
                        <Tabs.Tab value="signed-up">Signed up ({signedUp.length})</Tabs.Tab>
                        <Tabs.Tab value="eligible">All eligible ({students.length})</Tabs.Tab>
                    </Tabs.List>
                    <Tabs.Panel value="signed-up" pt="md">
                        <StudentTable
                            rows={signedUp}
                            signedUp
                            empty="No student has signed up for this internship yet."
                        />
                    </Tabs.Panel>
                    <Tabs.Panel value="eligible" pt="md">
                        <StudentTable
                            rows={students}
                            empty="No students matched this posting's majors and semesters."
                        />
                    </Tabs.Panel>
                </Tabs>
            </Paper>
        </Stack>
    );

    // Seats, deadline and reach: what staff check most, always in view.
    const side = (
        <Paper
            withBorder
            p="lg"
            radius="lg"
            style={wide ? { position: "sticky", top: 16 } : undefined}
        >
            <Stack gap="md">
                <Group>
                    <PostingStatusBadge posting={posting} />
                </Group>
                <SeatsMeter posting={posting} />
                <DetailSection title="Sign-up">
                    <DetailGrid>
                        <DetailField label="Deadline">
                            {formatDate(posting.signUpDeadline)}
                        </DetailField>
                        <DetailField label="Time left" color={open ? undefined : "red.7"}>
                            {deadlineText(posting.signUpDeadline)}
                        </DetailField>
                        <DetailField label="Signed up">{signedUpCount}</DetailField>
                        {/* Req 137: the application limit (older postings: the capacity) */}
                        <DetailField label="Application limit">
                            {posting.applicationLimit ?? posting.capacity}
                        </DetailField>
                        <DetailField label="Application slots left">
                            {posting.remainingApplications ??
                                Math.max(
                                    0,
                                    (posting.applicationLimit ?? posting.capacity) - signedUpCount,
                                )}
                        </DetailField>
                        <DetailField label="Shown to">
                            {eligibleCount} student{eligibleCount === 1 ? "" : "s"}
                        </DetailField>
                    </DetailGrid>
                </DetailSection>
                <Text fz="xs" c="dimmed">
                    Posted {formatDateTime(posting.createdAt)}
                </Text>
            </Stack>
        </Paper>
    );

    return (
        <Stack gap={24}>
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
                            label="Students have signed up, so this posting cannot be deleted"
                            disabled={signedUpCount === 0}
                        >
                            {/* A disabled button gets no hover events; the span shows the tooltip. */}
                            <span>
                                <Button
                                    color="red"
                                    variant="light"
                                    leftSection={<IconTrash size={16} />}
                                    disabled={signedUpCount > 0}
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
                        gridTemplateColumns: "minmax(0, 2fr) minmax(260px, 1fr)",
                        gap: 16,
                        alignItems: "start",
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
        </Stack>
    );
}

function StudentTable({
    rows,
    signedUp = false,
    empty,
}: {
    rows: InternshipStudentRow[];
    signedUp?: boolean;
    empty: string;
}) {
    return (
        <DataTable<InternshipStudentRow>
            rows={rows}
            rowKey={(r) => r._id}
            noun="student"
            pageSize={10}
            minWidth={560}
            empty={{ title: "No students", text: empty }}
            columns={[
                {
                    key: "student",
                    header: "Student",
                    render: (r) => (
                        <>
                            <Text fz="sm" fw={600}>
                                {r.student?.fullName ?? "Unavailable student"}
                            </Text>
                            <Text fz="xs" c="dimmed">
                                {r.student?.email}
                            </Text>
                        </>
                    ),
                },
                { key: "id", header: "Student ID", render: (r) => r.student?.student.studentId },
                {
                    key: "program",
                    header: "Major · semester",
                    render: (r) =>
                        r.student
                            ? `${r.student.student.major} · ${r.student.student.currentSemester}`
                            : "",
                },
                signedUp
                    ? {
                          key: "when",
                          header: "Signed up",
                          nowrap: true,
                          render: (r) => (r.signedUpAt ? formatDateTime(r.signedUpAt) : "—"),
                      }
                    : {
                          key: "status",
                          header: "Status",
                          render: (r) => (
                              <Badge color={r.status === "Signed Up" ? "blue" : "green"}>
                                  {r.status}
                              </Badge>
                          ),
                      },
            ]}
        />
    );
}
