import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router";
import {
    Alert,
    Badge,
    Button,
    Group,
    List,
    Modal,
    Paper,
    SegmentedControl,
    Stack,
    Text,
    TextInput,
    Title,
    UnstyledButton,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { IconBriefcase, IconChevronLeft, IconSearch } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { PostingFacts, SeatsMeter } from "../components/InternshipParts.tsx";
import { InternshipWeeksCard } from "../components/InternshipWeeksCard.tsx";
import { closingSoon, deadlineText, signUpOpen } from "../utils/internships.ts";
import { DetailSection } from "../components/ui/RecordDetails.tsx";
import { EmptyState, ErrorState, LoadingState, NoAccess } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { showSuccess } from "../utils/feedback.ts";
import { formatDate, formatDateTime, formatRelative } from "../utils/format.ts";
import {
    getInternshipView,
    getMyInternships,
    getMyInternshipApplications,
    applyForInternship,
    withdrawFromInternship,
    type InternshipView,
    type StudentInternship,
} from "../api/internships.ts";

// Req 132-135 and 138: a student's internal internships as a list beside the
// chosen posting. The list has the postings still open to them (Req 132) and
// the ones they applied for (Req 135, 138); the posting on the right shows its
// details, their eligibility (Req 133), and applying or withdrawing
// (Req 135, 138). On a phone the list and the posting take turns.
export function MyInternshipsPage() {
    const { user } = useAuth();
    return user?.role === "Normal Student" || user?.role === "Advising Student" ? (
        <StudentInternshipsView />
    ) : (
        <NoAccess text="Only students have internal internships here." />
    );
}

type Tab = "open" | "applied";

function StudentInternshipsView() {
    const { user } = useAuth();
    const { id } = useParams<{ id: string }>();
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const narrow = useMediaQuery("(max-width: 62em)");
    // My applications is the default tab; Open is chosen with ?show=open.
    const tab: Tab = params.get("show") === "open" ? "open" : "applied";
    // Advising students have internship weeks to complete; their progress
    // fills the right side on My applications until an internship is chosen.
    const tracksWeeks = user?.role === "Advising Student";
    const [open, setOpen] = useState<StudentInternship[] | null>(null);
    const [applied, setApplied] = useState<StudentInternship[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [reload, setReload] = useState(0);
    const [search, setSearch] = useState("");

    useEffect(() => {
        let active = true;
        Promise.all([getMyInternships(), getMyInternshipApplications()])
            .then(([o, a]) => {
                if (!active) return;
                setError(null);
                setOpen(o);
                setApplied(a);
            })
            .catch((e) => {
                if (active) setError(e instanceof Error ? e.message : "Unable to load internships");
            });
        return () => {
            active = false;
        };
    }, [reload]);

    const items = tab === "open" ? open : applied;
    const shown = useMemo(() => {
        const q = search.trim().toLowerCase();
        return (items ?? []).filter(
            ({ posting }) =>
                !q ||
                posting.title.toLowerCase().includes(q) ||
                posting.supervisorName.toLowerCase().includes(q),
        );
    }, [items, search]);

    // A notification links to ?posting=<id>; open that posting.
    const linked = params.get("posting");
    if (linked) return <Navigate to={`/my-internships/${linked}`} replace />;

    const suffix = tab === "open" ? "?show=open" : "";
    // On a wide screen the first posting is open until another is chosen,
    // except on My applications for an advising student, who sees their progress.
    const showProgress = tab === "applied" && tracksWeeks;
    const selectedId = id ?? (narrow || showProgress ? undefined : shown[0]?.posting._id);
    const refresh = () => setReload((r) => r + 1);

    // On a wide screen the list card keeps its column's height and only the
    // internships inside it scroll; the search and the switch stay in place.
    const scrollList = !narrow;
    const list = (
        <Paper
            withBorder
            p="md"
            radius="lg"
            h={scrollList ? "100%" : undefined}
            style={scrollList ? { display: "flex", flexDirection: "column" } : undefined}
        >
            <Stack gap="sm" style={scrollList ? { flex: 1, minHeight: 0 } : undefined}>
                <TextInput
                    placeholder="Search by title or supervisor"
                    leftSection={<IconSearch size={16} />}
                    value={search}
                    onChange={(e) => setSearch(e.currentTarget.value)}
                    aria-label="Search internships"
                />
                <SegmentedControl
                    fullWidth
                    value={tab}
                    onChange={(v) =>
                        navigate(v === "open" ? "/my-internships?show=open" : "/my-internships")
                    }
                    data={[
                        {
                            value: "applied",
                            label: `My applications${applied ? ` (${applied.length})` : ""}`,
                        },
                        { value: "open", label: `Open${open ? ` (${open.length})` : ""}` },
                    ]}
                />
                {/* The scrolling area. Its content is placed absolutely, so however many
                    internships there are, they never make the card taller. */}
                <div style={scrollList ? { position: "relative", flex: 1, minHeight: 240 } : undefined}>
                <div
                    style={
                        scrollList
                            ? { position: "absolute", inset: 0, overflowY: "auto", paddingRight: 4 }
                            : undefined
                    }
                >
                {error ? (
                    <ErrorState message={error} onRetry={refresh} />
                ) : !items ? (
                    <LoadingState />
                ) : shown.length === 0 ? (
                    <EmptyState
                        title={
                            search
                                ? "No internship matches"
                                : tab === "open"
                                  ? "No internships open to you"
                                  : "No applications yet"
                        }
                        text={
                            search
                                ? "Try another title or supervisor."
                                : tab === "open"
                                  ? "When a coordinator posts an internal internship for your major and semester, it appears here until its application deadline."
                                  : "Internships you apply for appear here."
                        }
                    />
                ) : (
                    <Stack gap={8} role="list">
                        {shown.map((item) => (
                            <ListItem
                                key={item.posting._id}
                                item={item}
                                selected={item.posting._id === selectedId}
                                to={`/my-internships/${item.posting._id}${suffix}`}
                            />
                        ))}
                    </Stack>
                )}
                </div>
                </div>
            </Stack>
        </Paper>
    );

    // The progress card: the weeks and their history; an entry opens its internship.
    const progress = applied ? (
        <InternshipWeeksCard applications={applied} />
    ) : (
        <Paper withBorder p="lg" radius="lg" h="100%">
            {error ? <ErrorState message={error} onRetry={refresh} /> : <LoadingState />}
        </Paper>
    );

    const details = selectedId ? (
        <InternshipPane
            id={selectedId}
            onChanged={refresh}
            appliedAt={applied?.find((a) => a.posting._id === selectedId)?.appliedAt}
        />
    ) : null;

    const pane = details && showProgress && !narrow ? (
        // An internship chosen on My applications takes the progress card's place.
        <Stack gap="sm" h="100%">
            <Group>
                <Button
                    component={Link}
                    to="/my-internships"
                    variant="subtle"
                    size="xs"
                    leftSection={<IconChevronLeft size={16} />}
                >
                    Back to my progress
                </Button>
            </Group>
            {/* The card takes the height left under the Back button. */}
            <div style={{ flex: 1, minHeight: 0 }}>{details}</div>
        </Stack>
    ) : details ? (
        details
    ) : showProgress ? (
        progress
    ) : (
        <Paper withBorder p="xl" radius="lg" h="100%">
            <EmptyState
                icon={<IconBriefcase size={28} />}
                title="Choose an internship"
                text="Its details, your eligibility and the Apply button appear here."
            />
        </Paper>
    );

    return (
        // The page fills the screen's height, so the two cards below always reach
        // the bottom (as the Wallet page does).
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Internal internships"
                subtitle="Internships for your major and semester, and the ones you applied for"
            />
            {narrow ? (
                id ? (
                    <Stack gap="sm">
                        <Group>
                            <Button
                                component={Link}
                                to={`/my-internships${suffix}`}
                                variant="subtle"
                                size="xs"
                                leftSection={<IconChevronLeft size={16} />}
                            >
                                {showProgress ? "Back to my progress" : "All internships"}
                            </Button>
                        </Group>
                        {pane}
                    </Stack>
                ) : (
                    // A narrow screen has no room beside the list: progress goes above it.
                    <Stack gap="md">
                        {showProgress && progress}
                        {list}
                    </Stack>
                )
            ) : (
                <div
                    style={{
                        display: "grid",
                        // Takes the height left under the header, so both cards
                        // reach the bottom even when their content is short.
                        flex: 1,
                        gridTemplateColumns: "minmax(280px, 2fr) minmax(0, 3fr)",
                        gap: 16,
                        // Both columns end at the same line: the card on the right
                        // is as tall as the list card on the left, and vice versa.
                        alignItems: "stretch",
                    }}
                >
                    {list}
                    {pane}
                </div>
            )}
        </Stack>
    );
}

function ListItem({
    item,
    selected,
    to,
}: {
    item: StudentInternship;
    selected: boolean;
    to: string;
}) {
    const { posting, status } = item;
    // Req 138: application slots left, not seats (those are for accepted students).
    const left = posting.remainingApplications ?? posting.applicationLimit ?? posting.capacity;
    const days = deadlineText(posting.signUpDeadline);
    const soon = closingSoon(posting.signUpDeadline);
    return (
        <UnstyledButton
            component={Link}
            to={to}
            role="listitem"
            aria-current={selected ? "true" : undefined}
            style={{
                display: "block",
                padding: "10px 12px",
                borderRadius: "var(--mantine-radius-md)",
                border: `1px solid ${selected ? "var(--mantine-primary-color-filled)" : "var(--mantine-color-gray-3)"}`,
                background: selected ? "var(--mantine-primary-color-light)" : undefined,
            }}
        >
            <Group justify="space-between" wrap="nowrap" gap="xs">
                <Text fw={600} fz="sm" lineClamp={1}>
                    {posting.title}
                </Text>
                {/* Req 143: the application's status (a withdrawn one is just open again) */}
                {status !== "Eligible" && status !== "Withdrawn" && (
                    <Badge size="sm" color={STATUS_COLORS[status]}>
                        {status}
                    </Badge>
                )}
            </Group>
            <Text fz="xs" c="dimmed" lineClamp={1}>
                {posting.supervisorName} · {posting.durationWeeks} week
                {posting.durationWeeks === 1 ? "" : "s"}
            </Text>
            <Group justify="space-between" mt={4} gap="xs">
                <Text fz="xs" fw={500} c={left === 0 ? "red.7" : "green.8"}>
                    {left === 0
                        ? "Applications full"
                        : `${left} application slot${left === 1 ? "" : "s"} left`}
                </Text>
                <Text fz="xs" c={soon ? "orange.8" : "dimmed"}>
                    {signUpOpen(posting.signUpDeadline)
                        ? days
                        : `Closed ${formatDate(posting.signUpDeadline)}`}
                </Text>
            </Group>
        </UnstyledButton>
    );
}

/** Req 143: a colour for each application status. */
const STATUS_COLORS: Record<StudentInternship["status"], string> = {
    Eligible: "gray",
    Applied: "blue",
    Accepted: "green",
    Rejected: "red",
    Withdrawn: "gray",
};

/** The chosen posting: details, eligibility, and applying or withdrawing. */
function InternshipPane({
    id,
    onChanged,
    appliedAt,
}: {
    id: string;
    onChanged: () => void;
    /** When the student applied, if they did. */
    appliedAt?: string;
}) {
    const [view, setView] = useState<InternshipView | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [saving, setSaving] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [confirmWithdraw, setConfirmWithdraw] = useState(false);

    useEffect(() => {
        let active = true;
        getInternshipView(id)
            .then((v) => {
                if (!active) return;
                setError(null);
                setView(v);
            })
            .catch((e) => {
                if (active)
                    setError(e instanceof Error ? e.message : "Unable to load the internship");
            });
        return () => {
            active = false;
        };
    }, [id, attempt]);

    // The server checks every rule again (the last application slot, the
    // deadline), and its message is shown here.
    async function act(kind: "apply" | "withdraw") {
        setSaving(true);
        setActionError(null);
        try {
            const result =
                kind === "apply" ? await applyForInternship(id) : await withdrawFromInternship(id);
            showSuccess(kind === "apply" ? "Application submitted" : "Withdrawn", result.message);
            setConfirmWithdraw(false);
            onChanged();
        } catch (e) {
            setActionError(
                e instanceof Error
                    ? e.message
                    : kind === "apply"
                      ? "Unable to apply"
                      : "Unable to withdraw",
            );
        } finally {
            setSaving(false);
            setAttempt((a) => a + 1);
        }
    }

    if (error)
        return (
            <Paper withBorder p="lg" radius="lg">
                <ErrorState message={error} onRetry={() => setAttempt((a) => a + 1)} />
            </Paper>
        );
    if (!view || view.posting._id !== id)
        return (
            <Paper withBorder p="lg" radius="lg">
                <LoadingState />
            </Paper>
        );

    const { posting, eligible, reasons, status, decisionNote } = view;
    const hasApplied = status === "Applied";
    const accepted = status === "Accepted";
    const rejected = status === "Rejected";
    // Req 143: only a pending application can be withdrawn; accepted and
    // rejected are final. A withdrawn one shows as open again, with Apply.
    const canWithdraw = hasApplied;
    const open = signUpOpen(posting.signUpDeadline);
    const full =
        (posting.remainingApplications ?? posting.applicationLimit ?? posting.capacity) === 0;
    const blocked = !eligible
        ? "You aren't eligible for this internship."
        : !open
          ? "The application deadline has passed."
          : full
            ? "No application slots are left."
            : null;

    return (
        <Paper
            withBorder
            p="lg"
            radius="lg"
            component="article"
            aria-label={posting.title}
            h="100%"
        >
            {/* The sections spread evenly down the card, so a card stretched to the
                list's height has no empty block under the Apply button. */}
            <Stack gap="md" h="100%" justify="space-between">
                <Group justify="space-between" align="flex-start" gap="xs">
                    <div style={{ minWidth: 0, flex: "1 1 240px" }}>
                        <Title order={3} fz={20}>
                            {posting.title}
                        </Title>
                        <Text fz="sm" c="dimmed">
                            Supervised by {posting.supervisorName} · posted{" "}
                            {formatRelative(posting.createdAt)}
                        </Text>
                    </div>
                    {status && status !== "Eligible" && status !== "Withdrawn" ? (
                        <Badge color={STATUS_COLORS[status]}>{status}</Badge>
                    ) : (
                        <Badge color={eligible ? "green" : "red"}>
                            {eligible ? "Eligible" : "Not eligible"}
                        </Badge>
                    )}
                </Group>

                {/* Req 133: whether I'm eligible, and why not */}
                {!eligible && (
                    <Alert color="red" title="You aren't eligible for this internship">
                        <List size="sm" spacing={2}>
                            {reasons.map((reason) => (
                                <List.Item key={reason}>{reason}</List.Item>
                            ))}
                        </List>
                    </Alert>
                )}
                {actionError && !confirmWithdraw && (
                    <Alert
                        color="red"
                        title={
                            canWithdraw ? "You weren't withdrawn" : "Your application wasn't sent"
                        }
                    >
                        {actionError}
                    </Alert>
                )}

                <Text fz="sm" style={{ whiteSpace: "pre-line", lineHeight: 1.6 }}>
                    {posting.description}
                </Text>

                <DetailSection title="Details">
                    <PostingFacts posting={posting} />
                </DetailSection>

                <DetailSection title="Application slots and deadline">
                    <Group justify="space-between" align="flex-end" gap="md">
                        <SeatsMeter posting={posting} forStudent />
                        <Text fz="sm" c={open ? "dimmed" : "red.7"}>
                            {open
                                ? `${deadlineText(posting.signUpDeadline)} to apply`
                                : "Applications closed"}
                        </Text>
                    </Group>
                </DetailSection>

                {/* Req 135, 138, 141 and 143: apply, withdraw, or the decision */}
                <Group
                    justify="space-between"
                    gap="xs"
                    pt="md"
                    style={{ borderTop: "1px solid var(--mantine-color-gray-3)" }}
                >
                    {rejected ? (
                        <Stack gap={4}>
                            <Text fz="sm" fw={500} c="red.7">
                                The supervisor rejected your application.
                            </Text>
                            {decisionNote && (
                                <Text fz="sm" c="dimmed" style={{ whiteSpace: "pre-line" }}>
                                    Note: {decisionNote}
                                </Text>
                            )}
                        </Stack>
                    ) : accepted ? (
                        <Stack gap={4}>
                            <Text fz="sm" fw={500} c="green.8">
                                The supervisor accepted your application.
                            </Text>
                            {decisionNote && (
                                <Text fz="sm" c="dimmed" style={{ whiteSpace: "pre-line" }}>
                                    Note: {decisionNote}
                                </Text>
                            )}
                        </Stack>
                    ) : hasApplied ? (
                        // When they applied (left), then Withdraw under it (right).
                        <Stack gap="xs" w="100%">
                            {appliedAt && (
                                <Text fz="xs" c="dimmed">
                                    Applied {formatDateTime(appliedAt)}
                                </Text>
                            )}
                            <Button
                                style={{ alignSelf: "flex-end" }}
                                color="red"
                                variant="light"
                                disabled={!open}
                                onClick={() => {
                                    setActionError(null);
                                    setConfirmWithdraw(true);
                                }}
                            >
                                Withdraw
                            </Button>
                        </Stack>
                    ) : (
                        <>
                            
                            <Button
                                // On the right of the card.
                                ml="auto"
                                loading={saving}
                                disabled={blocked !== null}
                                onClick={() => void act("apply")}
                            >
                                Apply
                            </Button>
                        </>
                    )}
                </Group>
            </Stack>

            <Modal
                opened={confirmWithdraw}
                onClose={() => {
                    if (!saving) setConfirmWithdraw(false);
                }}
                title="Withdraw your application?"
                centered
            >
                <Stack>
                    {actionError && <Alert color="red">{actionError}</Alert>}
                    <Text fz="sm">
                        Your application for "{posting.title}" will be withdrawn and its slot freed
                        for other students. You can apply again only while application slots remain
                        and before the deadline.
                    </Text>
                    <Group justify="flex-end">
                        <Button
                            variant="default"
                            disabled={saving}
                            onClick={() => setConfirmWithdraw(false)}
                        >
                            Cancel
                        </Button>
                        <Button color="red" loading={saving} onClick={() => void act("withdraw")}>
                            Withdraw
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Paper>
    );
}
