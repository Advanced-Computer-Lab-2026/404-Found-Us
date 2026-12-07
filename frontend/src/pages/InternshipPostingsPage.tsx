import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import {
    Alert,
    Badge,
    Button,
    Group,
    Modal,
    MultiSelect,
    NumberInput,
    SimpleGrid,
    Stack,
    Text,
    Textarea,
    TextInput,
} from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { ErrorState, NoAccess } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { showSuccess } from "../utils/feedback.ts";
import { formatDate } from "../utils/format.ts";
import {
    createInternship,
    getInternships,
    INTERNSHIP_MAJORS,
    type InternshipInput,
    type InternshipMajor,
    type InternshipPosting,
} from "../api/internships.ts";

const SEMESTERS = Array.from({ length: 10 }, (_, i) => String(i + 1));
const empty = (): InternshipInput => ({
    title: "",
    description: "",
    supervisorName: "",
    durationWeeks: 8,
    startDate: "",
    endDate: "",
    capacity: 1,
    signUpDeadline: "",
    eligibleMajors: [],
    eligibleSemesters: [],
});

/** Weeks between two yyyy-mm-dd dates, rounded up; null until both are set. */
function weeksBetween(start: string, end: string) {
    if (!start || !end) return null;
    const days = (new Date(end).getTime() - new Date(start).getTime()) / 86_400_000;
    return days > 0 ? Math.ceil(days / 7) : null;
}

// Req 129: a Coordinator creates internal internship postings. Each one is
// linked to every student whose major and current semester are eligible.
export function InternshipPostingsPage() {
    const { user } = useAuth();
    // Administrators view postings; only Coordinators create them.
    if (user?.role === "Coordinator") return <PostingsList canCreate />;
    if (user?.role === "Administrator") return <PostingsList canCreate={false} />;
    return <NoAccess text="Only coordinators and administrators can view internship postings." />;
}

function PostingsList({ canCreate }: { canCreate: boolean }) {
    const [postings, setPostings] = useState<InternshipPosting[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [opened, setOpened] = useState(false);
    const [draft, setDraft] = useState<InternshipInput>(empty);
    const [formError, setFormError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const navigate = useNavigate();

    useEffect(() => {
        let active = true;
        getInternships()
            .then((rows) => {
                if (!active) return;
                setError(null);
                setPostings(rows);
            })
            .catch((e) => {
                if (active)
                    setError(e instanceof Error ? e.message : "Unable to load internship postings");
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [attempt]);

    const set = <K extends keyof InternshipInput>(key: K, value: InternshipInput[K]) =>
        setDraft((d) => ({ ...d, [key]: value }));
    const span = weeksBetween(draft.startDate, draft.endDate);

    async function submit() {
        setSaving(true);
        setFormError(null);
        try {
            const created = await createInternship(draft);
            setOpened(false);
            showSuccess(
                "Internship posted",
                `${created.title} is now visible to ${created.eligibleCount ?? 0} eligible student(s).`,
            );
            setAttempt((a) => a + 1);
        } catch (e) {
            setFormError(e instanceof Error ? e.message : "Unable to create the posting");
        } finally {
            setSaving(false);
        }
    }

    return (
        <Stack gap={24}>
            <AppHeader
                title="Internship postings"
                subtitle="Internal internships, shown to every eligible student as soon as they are posted"
            />
            {error && <ErrorState message={error} onRetry={() => setAttempt((a) => a + 1)} />}
            {canCreate && (
                <Group justify="flex-end">
                    <Button
                        leftSection={<IconPlus size={16} />}
                        onClick={() => {
                            setDraft(empty());
                            setFormError(null);
                            setOpened(true);
                        }}
                    >
                        Create posting
                    </Button>
                </Group>
            )}
            <DataTable<InternshipPosting>
                rows={postings}
                loading={loading}
                rowKey={(p) => p._id}
                noun="posting"
                pageSize={10}
                minWidth={900}
                empty={{
                    title: "No internship postings yet",
                    text: canCreate
                        ? "Create a posting and it will be shown to every eligible student."
                        : "Postings appear here once a coordinator creates them.",
                }}
                columns={[
                    {
                        key: "posting",
                        header: "Posting",
                        render: (p) => (
                            <>
                                <Text fz="sm" fw={600}>
                                    {p.title}
                                </Text>
                                <Text fz="xs" c="dimmed">
                                    {p.supervisorName}
                                </Text>
                            </>
                        ),
                    },
                    {
                        key: "dates",
                        header: "Dates",
                        render: (p) => (
                            <>
                                <Text fz="sm">
                                    {formatDate(p.startDate)} – {formatDate(p.endDate)}
                                </Text>
                                <Text fz="xs" c="dimmed">
                                    {p.durationWeeks} weeks · sign up by{" "}
                                    {formatDate(p.signUpDeadline)}
                                </Text>
                            </>
                        ),
                    },
                    {
                        key: "eligibility",
                        header: "Eligibility",
                        render: (p) => (
                            <>
                                <Text fz="sm">{p.eligibleMajors.join(", ")}</Text>
                                <Text fz="xs" c="dimmed">
                                    Semester {p.eligibleSemesters.join(", ")}
                                </Text>
                            </>
                        ),
                    },
                    {
                        // Req 130: capacity and remaining seats
                        key: "seats",
                        header: "Seats",
                        sort: (p) => p.remainingSeats ?? p.capacity,
                        render: (p) => {
                            const left = p.remainingSeats ?? p.capacity;
                            return (
                                <>
                                    <Badge variant="light" color={left === 0 ? "orange" : "green"}>
                                        {left} of {p.capacity} left
                                    </Badge>
                                    <Text fz="xs" c="dimmed" mt={4}>
                                        {p.signedUpCount ?? 0} signed up
                                    </Text>
                                </>
                            );
                        },
                    },
                    {
                        key: "eligible",
                        header: "Eligible",
                        sort: (p) => p.eligibleCount ?? 0,
                        render: (p) => p.eligibleCount ?? 0,
                    },
                ]}
                onRowClick={(p) => navigate(`/internships/${p._id}`)}
                rowLabel={(p) => `Open ${p.title}`}
            />

            <Modal
                opened={opened}
                onClose={() => setOpened(false)}
                title="Create internship posting"
                size="lg"
                centered
            >
                <Stack>
                    {formError && <Alert color="red">{formError}</Alert>}
                    <TextInput
                        required
                        label="Title"
                        maxLength={160}
                        value={draft.title}
                        onChange={(e) => set("title", e.currentTarget.value)}
                    />
                    <Textarea
                        required
                        label="Description"
                        autosize
                        minRows={3}
                        maxLength={4000}
                        value={draft.description}
                        onChange={(e) => set("description", e.currentTarget.value)}
                    />
                    <TextInput
                        required
                        label="Supervisor name"
                        maxLength={120}
                        value={draft.supervisorName}
                        onChange={(e) => set("supervisorName", e.currentTarget.value)}
                    />
                    <SimpleGrid cols={{ base: 1, sm: 2 }}>
                        <TextInput
                            required
                            type="date"
                            label="Start date"
                            value={draft.startDate}
                            onChange={(e) => set("startDate", e.currentTarget.value)}
                        />
                        <TextInput
                            required
                            type="date"
                            label="End date"
                            min={draft.startDate || undefined}
                            value={draft.endDate}
                            onChange={(e) => set("endDate", e.currentTarget.value)}
                        />
                        <NumberInput
                            required
                            label="Duration (weeks)"
                            description={span ? `The dates span ${span} week(s)` : undefined}
                            min={1}
                            max={52}
                            allowDecimal={false}
                            value={draft.durationWeeks}
                            onChange={(v) => set("durationWeeks", typeof v === "number" ? v : 0)}
                        />
                        <NumberInput
                            required
                            label="Capacity"
                            min={1}
                            max={1000}
                            allowDecimal={false}
                            value={draft.capacity}
                            onChange={(v) => set("capacity", typeof v === "number" ? v : 0)}
                        />
                        <TextInput
                            required
                            type="date"
                            label="Sign-up deadline"
                            max={draft.startDate || undefined}
                            value={draft.signUpDeadline}
                            onChange={(e) => set("signUpDeadline", e.currentTarget.value)}
                        />
                    </SimpleGrid>
                    <MultiSelect
                        required
                        label="Eligible majors"
                        data={INTERNSHIP_MAJORS}
                        value={draft.eligibleMajors}
                        onChange={(v) => set("eligibleMajors", v as InternshipMajor[])}
                    />
                    <MultiSelect
                        required
                        label="Eligible semesters"
                        description="Matched against each student's current semester"
                        data={SEMESTERS}
                        value={draft.eligibleSemesters.map(String)}
                        onChange={(v) => set("eligibleSemesters", v.map(Number))}
                    />
                    <Group justify="flex-end">
                        <Button variant="default" onClick={() => setOpened(false)}>
                            Cancel
                        </Button>
                        <Button loading={saving} onClick={() => void submit()}>
                            Post internship
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
