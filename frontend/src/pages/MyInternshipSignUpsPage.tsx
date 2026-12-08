import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Alert, Button, Group, Modal, Stack, Text } from "@mantine/core";
import { IconArrowRight } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { StudentInternships } from "../components/StudentInternships.tsx";
import { ErrorState, LoadingState, NoAccess } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { showSuccess } from "../utils/feedback.ts";
import { daysUntil, formatDateTime } from "../utils/format.ts";
import {
    getMyInternshipSignUps,
    withdrawFromInternship,
    type InternshipPosting,
    type StudentInternship,
} from "../api/internships.ts";

// Req 135: a student views their internship sign-ups and withdraws one before
// the sign-up deadline; withdrawing frees the seat.
export function MyInternshipSignUpsPage() {
    const { user } = useAuth();
    return user?.role === "Normal Student" || user?.role === "Advising Student" ? (
        <SignUps />
    ) : (
        <NoAccess text="Only students have internship sign-ups." />
    );
}

function SignUps() {
    const [items, setItems] = useState<StudentInternship[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [withdrawing, setWithdrawing] = useState<InternshipPosting | null>(null);
    const [saving, setSaving] = useState(false);
    const [withdrawError, setWithdrawError] = useState<string | null>(null);

    useEffect(() => {
        let active = true;
        getMyInternshipSignUps()
            .then((rows) => {
                if (!active) return;
                setError(null);
                setItems(rows);
            })
            .catch((e) => {
                if (active) setError(e instanceof Error ? e.message : "Unable to load your sign-ups");
            });
        return () => {
            active = false;
        };
    }, [attempt]);

    async function withdraw() {
        if (!withdrawing) return;
        setSaving(true);
        setWithdrawError(null);
        try {
            const result = await withdrawFromInternship(withdrawing._id);
            showSuccess("Withdrawn", result.message);
            setWithdrawing(null);
            setAttempt((a) => a + 1);
        } catch (e) {
            setWithdrawError(e instanceof Error ? e.message : "Unable to withdraw");
        } finally {
            setSaving(false);
        }
    }

    return (
        <Stack gap={24}>
            <AppHeader
                title="My internship sign-ups"
                subtitle="Internships you signed up for. You can withdraw until the sign-up deadline."
            />
            {error ? (
                <ErrorState message={error} onRetry={() => setAttempt((a) => a + 1)} />
            ) : !items ? (
                <LoadingState />
            ) : (
                <StudentInternships
                    items={items}
                    emptyText="You have not signed up for any internship yet. Open one from Internships to sign up."
                    renderFooter={(posting) => {
                        const item = items.find((i) => i.posting._id === posting._id);
                        const days = daysUntil(posting.signUpDeadline);
                        // The deadline day itself still counts as open.
                        const canWithdraw = days === null || days >= 0;
                        return (
                            <>
                                <Text fz="sm" c="dimmed">
                                    {item?.signedUpAt
                                        ? `Signed up ${formatDateTime(item.signedUpAt)}`
                                        : "Signed up"}
                                    {canWithdraw ? "" : " · The deadline has passed"}
                                </Text>
                                <Group gap="xs">
                                    <Button
                                        component={Link}
                                        to={`/my-internships/${posting._id}`}
                                        variant="subtle"
                                        size="sm"
                                        rightSection={<IconArrowRight size={16} />}
                                    >
                                        Details
                                    </Button>
                                    <Button
                                        color="red"
                                        variant="light"
                                        size="sm"
                                        disabled={!canWithdraw}
                                        onClick={() => {
                                            setWithdrawError(null);
                                            setWithdrawing(posting);
                                        }}
                                    >
                                        Withdraw
                                    </Button>
                                </Group>
                            </>
                        );
                    }}
                />
            )}
            <Modal
                opened={Boolean(withdrawing)}
                onClose={() => {
                    if (!saving) setWithdrawing(null);
                }}
                title="Withdraw from this internship?"
                centered
            >
                <Stack>
                    {withdrawError && <Alert color="red">{withdrawError}</Alert>}
                    <Text fz="sm">
                        Your seat in "{withdrawing?.title}" will be freed for other students. You
                        can sign up again only while seats remain and before the deadline.
                    </Text>
                    <Group justify="flex-end">
                        <Button
                            variant="default"
                            disabled={saving}
                            onClick={() => setWithdrawing(null)}
                        >
                            Cancel
                        </Button>
                        <Button color="red" loading={saving} onClick={() => void withdraw()}>
                            Withdraw
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
