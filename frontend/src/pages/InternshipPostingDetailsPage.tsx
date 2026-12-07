import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
    Alert,
    Badge,
    Button,
    Group,
    Modal,
    Paper,
    Progress,
    SimpleGrid,
    Stack,
    Tabs,
    Text,
    Title,
    Tooltip,
} from "@mantine/core";
import { IconChevronLeft, IconPencil, IconTrash } from "@tabler/icons-react";
import { showSuccess } from "../utils/feedback.ts";
import { AppHeader } from "../components/AppHeader.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { ErrorState, LoadingState, NoAccess } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { formatDate, formatDateTime } from "../utils/format.ts";
import {
    deleteInternship,
    getInternship,
    getInternshipStudents,
    type InternshipPosting,
    type InternshipStudentRow,
} from "../api/internships.ts";

// Req 130: a Coordinator opens a posting to see its details, its capacity and
// remaining seats, and the students who signed up.
export function InternshipPostingDetailsPage() {
    const { user } = useAuth();
    return user?.role === "Coordinator" || user?.role === "Administrator" ? (
        <PostingDetails canManage={user.role === "Coordinator"} />
    ) : (
        <NoAccess text="Only coordinators and administrators can view internship posting details." />
    );
}

function PostingDetails({ canManage }: { canManage: boolean }) {
    const { id = "" } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [deleteError, setDeleteError] = useState<string | null>(null);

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
    const [posting, setPosting] = useState<InternshipPosting | null>(null);
    const [students, setStudents] = useState<InternshipStudentRow[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    // Read the clock once per mount, not on every render.
    const [now] = useState(() => Date.now());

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

    const back = (
        <Group>
            <Button
                component={Link}
                to="/internships"
                variant="subtle"
                size="xs"
                leftSection={<IconChevronLeft size={16} />}
            >
                All postings
            </Button>
        </Group>
    );

    if (error)
        return (
            <Stack gap={24}>
                <AppHeader title="Internship posting" />
                {back}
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
    const remaining = posting.remainingSeats ?? Math.max(0, posting.capacity - signedUpCount);
    const full = remaining === 0;
    const closed = new Date(posting.signUpDeadline).getTime() < now;

    return (
        <Stack gap={24}>
            <AppHeader title={posting.title} subtitle={`Supervised by ${posting.supervisorName}`} />
            <Group justify="space-between">
                {back}
                {canManage && (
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
                )}
            </Group>
            <Modal
                opened={confirmDelete}
                onClose={() => setConfirmDelete(false)}
                title="Delete this posting?"
                centered
            >
                <Stack>
                    {deleteError && <Alert color="red">{deleteError}</Alert>}
                    <Text fz="sm">
                        "{posting.title}" will be removed, and the{" "}
                        {posting.eligibleCount ?? students.length} eligible student(s) will no
                        longer see it. This cannot be undone.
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

            <SimpleGrid cols={{ base: 1, sm: 3 }}>
                <Stat label="Capacity" value={posting.capacity} />
                <Stat label="Signed up" value={signedUpCount} />
                <Stat
                    label="Remaining seats"
                    value={remaining}
                    badge={
                        full ? (
                            <Badge color="orange" variant="light">
                                Full
                            </Badge>
                        ) : null
                    }
                />
            </SimpleGrid>
            <Progress
                value={posting.capacity ? (signedUpCount / posting.capacity) * 100 : 0}
                color={full ? "orange" : "green"}
                aria-label={`${signedUpCount} of ${posting.capacity} seats taken`}
            />

            <Paper withBorder p="lg" radius="md">
                <Stack gap="md">
                    <Title order={4}>Details</Title>
                    <Text fz="sm" style={{ whiteSpace: "pre-line" }}>
                        {posting.description}
                    </Text>
                    <SimpleGrid cols={{ base: 2, sm: 3 }} spacing="md">
                        <Fact label="Supervisor" value={posting.supervisorName} />
                        <Fact label="Duration" value={`${posting.durationWeeks} weeks`} />
                        <Fact
                            label="Dates"
                            value={`${formatDate(posting.startDate)} – ${formatDate(posting.endDate)}`}
                        />
                        <Fact label="Sign-up deadline" value={formatDate(posting.signUpDeadline)} />
                        <Fact label="Eligible majors" value={posting.eligibleMajors.join(", ")} />
                        <Fact
                            label="Eligible semesters"
                            value={posting.eligibleSemesters.join(", ")}
                        />
                        <Fact label="Posted" value={formatDateTime(posting.createdAt)} />
                        <Fact
                            label="Eligible students"
                            value={String(posting.eligibleCount ?? students.length)}
                        />
                    </SimpleGrid>
                    {closed && (
                        <Text fz="xs" c="dimmed">
                            The sign-up deadline has passed.
                        </Text>
                    )}
                </Stack>
            </Paper>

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
            minWidth={640}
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
                          render: (r) => (r.signedUpAt ? formatDateTime(r.signedUpAt) : "—"),
                      }
                    : {
                          key: "status",
                          header: "Status",
                          render: (r) => (
                              <Badge
                                  variant="light"
                                  color={r.status === "Signed Up" ? "blue" : "green"}
                              >
                                  {r.status}
                              </Badge>
                          ),
                      },
            ]}
        />
    );
}

function Stat({ label, value, badge }: { label: string; value: number; badge?: ReactNode }) {
    return (
        <Paper withBorder p="md" radius="md">
            <Group justify="space-between">
                <Text fz="sm" c="dimmed">
                    {label}
                </Text>
                {badge}
            </Group>
            <Text fz={28} fw={700}>
                {value}
            </Text>
        </Paper>
    );
}

function Fact({ label, value }: { label: string; value: string }) {
    return (
        <div>
            <Text fz="xs" c="dimmed">
                {label}
            </Text>
            <Text fz="sm" fw={500}>
                {value}
            </Text>
        </div>
    );
}
