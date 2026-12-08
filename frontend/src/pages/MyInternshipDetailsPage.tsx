import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import {
    Alert,
    Badge,
    Button,
    Divider,
    Group,
    List,
    Modal,
    Paper,
    SimpleGrid,
    Stack,
    Text,
    Title,
} from "@mantine/core";
import { AppHeader } from "../components/AppHeader.tsx";
import { ErrorState, LoadingState, NoAccess } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { showSuccess } from "../utils/feedback.ts";
import { daysUntil, formatDate, formatRelative } from "../utils/format.ts";
import {
    getInternshipView,
    signUpForInternship,
    withdrawFromInternship,
    type InternshipView,
} from "../api/internships.ts";

// Req 133: a student selects an internal internship and sees its full details,
// whether they are eligible, and if not, the reason (wrong major or semester).
// Req 134: sign up from here. Req 135: withdraw from here when signed up.
// One full-width card without icons: title, supervisor, eligibility,
// description, the details, then the action. Only the seats left are shown,
// never how many students signed up.
export function MyInternshipDetailsPage() {
    const { user } = useAuth();
    return user?.role === "Normal Student" || user?.role === "Advising Student" ? (
        <InternshipDetails />
    ) : (
        <NoAccess text="Only students can view internal internship details here." />
    );
}

const DAY = 86_400_000;

/** The span between the start and end dates: "8 weeks", "8 weeks, 3 days", "5 days". */
function durationLabel(start: string, end: string) {
    const days = Math.round((new Date(end).getTime() - new Date(start).getTime()) / DAY);
    if (!Number.isFinite(days) || days <= 0) return "—";
    const weeks = Math.floor(days / 7);
    const rest = days % 7;
    const weekText = `${weeks} week${weeks === 1 ? "" : "s"}`;
    const dayText = `${rest} day${rest === 1 ? "" : "s"}`;
    if (weeks === 0) return dayText;
    return rest === 0 ? weekText : `${weekText}, ${dayText}`;
}

function InternshipDetails() {
    const { id = "" } = useParams<{ id: string }>();
    const [view, setView] = useState<InternshipView | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    // Sign up and withdraw. The server checks every rule again (the last seat,
    // overlapping internships, the deadline), and its message is shown here.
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
                    setError(e instanceof Error ? e.message : "Unable to load the internal internship");
            });
        return () => {
            active = false;
        };
    }, [id, attempt]);

    async function act(kind: "signup" | "withdraw") {
        setSaving(true);
        setActionError(null);
        try {
            const result =
                kind === "signup" ? await signUpForInternship(id) : await withdrawFromInternship(id);
            showSuccess(kind === "signup" ? "Signed up" : "Withdrawn", result.message);
            setConfirmWithdraw(false);
        } catch (e) {
            setActionError(
                e instanceof Error
                    ? e.message
                    : kind === "signup"
                      ? "Unable to sign up"
                      : "Unable to withdraw",
            );
        } finally {
            setSaving(false);
            setAttempt((a) => a + 1);
        }
    }

    const back = (
        <Group>
            <Button component={Link} to="/my-internships" variant="subtle" size="xs">
                Back to internal internships
            </Button>
        </Group>
    );

    if (error)
        return (
            <Stack gap={24}>
                <AppHeader title="Internal internship" />
                {back}
                <ErrorState message={error} onRetry={() => setAttempt((a) => a + 1)} />
            </Stack>
        );
    if (!view)
        return (
            <Stack gap={24}>
                <AppHeader title="Internal internship" />
                <LoadingState />
            </Stack>
        );

    const { posting, eligible, reasons, status } = view;
    const signedUp = status === "Signed Up";
    // The deadline day itself still counts as open, as in Req 132.
    const days = daysUntil(posting.signUpDeadline);
    const closed = days !== null && days < 0;
    const seatsLeft = posting.remainingSeats ?? posting.capacity;
    const full = seatsLeft === 0;
    // Why Sign up is not allowed (eligibility is shown at the top of the card).
    const signUpBlocked = !eligible
        ? "You are not eligible for this internal internship."
        : closed
          ? "The sign-up deadline has passed."
          : full
            ? "No seats are left."
            : null;

    return (
        <Stack gap={24}>
            <AppHeader title={posting.title} subtitle={`Supervised by ${posting.supervisorName}`} />
            {back}

            {actionError && !confirmWithdraw && (
                <Alert
                    color="red"
                    title={signedUp ? "You were not withdrawn" : "You were not signed up"}
                >
                    {actionError}
                </Alert>
            )}

            {/* The post, full width */}
            <Paper component="article" withBorder radius="lg" p={0} aria-label={posting.title}>
                {/* Title first, then the supervisor */}
                <Stack gap="sm" p="lg" pb="md">
                    <Group justify="space-between" align="flex-start" wrap="nowrap">
                        <Title order={3} fz={20}>
                            {posting.title}
                        </Title>
                        {signedUp && (
                            <Badge variant="light" color="blue">
                                Signed up
                            </Badge>
                        )}
                    </Group>
                    <div>
                        <Text fw={600} fz="sm">
                            {posting.supervisorName}
                        </Text>
                        <Text fz="xs" c="dimmed">
                            Internship supervisor · Posted {formatRelative(posting.createdAt)}
                        </Text>
                    </div>

                    {/* Req 133: whether I'm eligible, and why not, as plain coloured text */}
                    {eligible ? (
                        <Text fz="sm" fw={500} c="green.7">
                            You are eligible for this internal internship.
                        </Text>
                    ) : (
                        <div>
                            <Text fz="sm" fw={500} c="red.7">
                                You are not eligible for this internal internship.
                            </Text>
                            <List size="sm" spacing={2} c="red.7" mt={4}>
                                {reasons.map((reason) => (
                                    <List.Item key={reason}>{reason}</List.Item>
                                ))}
                            </List>
                        </div>
                    )}

                    <Text fz="sm" style={{ whiteSpace: "pre-line", lineHeight: 1.6 }}>
                        {posting.description}
                    </Text>
                </Stack>

                <Divider />

                {/* Every detail */}
                <Stack gap="md" p="lg">
                    <Text fw={600} fz="sm">
                        About this internal internship
                    </Text>
                    <SimpleGrid cols={{ base: 1, xs: 2, sm: 4 }} spacing="md" verticalSpacing="md">
                        <Detail label="Duration">
                            {durationLabel(posting.startDate, posting.endDate)}
                        </Detail>
                        <Detail label="Start date">{formatDate(posting.startDate)}</Detail>
                        <Detail label="End date">{formatDate(posting.endDate)}</Detail>
                        <Detail label="Sign-up deadline">
                            {formatDate(posting.signUpDeadline)}
                        </Detail>
                        <Detail label="Seats left">{full ? "None (full)" : seatsLeft}</Detail>
                        <Detail label="Eligible majors">{posting.eligibleMajors.join(", ")}</Detail>
                        <Detail label="Eligible semesters">
                            {posting.eligibleSemesters.join(", ")}
                        </Detail>
                    </SimpleGrid>
                </Stack>

                <Divider />

                {/* Req 134 and 135: sign up, or withdraw when signed up */}
                <Group justify="space-between" px="lg" py="sm" gap="xs">
                    {signedUp ? (
                        <>
                            <Text fz="sm" c="dimmed">
                                {closed
                                    ? "You are signed up. The deadline has passed, so you can no longer withdraw."
                                    : "You are signed up. You can withdraw until the sign-up deadline."}
                            </Text>
                            <Button
                                color="red"
                                variant="light"
                                disabled={closed}
                                onClick={() => {
                                    setActionError(null);
                                    setConfirmWithdraw(true);
                                }}
                            >
                                Withdraw
                            </Button>
                        </>
                    ) : (
                        <>
                            <Text fz="sm" c="dimmed">
                                {signUpBlocked ?? ""}
                            </Text>
                            <Button
                                loading={saving}
                                disabled={signUpBlocked !== null}
                                onClick={() => void act("signup")}
                            >
                                Sign up
                            </Button>
                        </>
                    )}
                </Group>
            </Paper>

            <Modal
                opened={confirmWithdraw}
                onClose={() => {
                    if (!saving) setConfirmWithdraw(false);
                }}
                title="Withdraw from this internal internship?"
                centered
            >
                <Stack>
                    {actionError && <Alert color="red">{actionError}</Alert>}
                    <Text fz="sm">
                        Your seat in "{posting.title}" will be freed for other students. You can
                        sign up again only while seats remain and before the deadline.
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
        </Stack>
    );
}

/** One detail: a small grey label above its value, without an icon. */
function Detail({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div>
            <Text fz="xs" c="dimmed">
                {label}
            </Text>
            <Text fz="sm" fw={500}>
                {children}
            </Text>
        </div>
    );
}
