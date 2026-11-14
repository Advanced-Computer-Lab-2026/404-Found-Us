import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import {
    Alert,
    Badge,
    Box,
    Button,
    Center,
    Group,
    Loader,
    Paper,
    SegmentedControl,
    Stack,
    Text,
    UnstyledButton,
} from "@mantine/core";
import { IconArrowLeft, IconCalendarDollar, IconCreditCard } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { ApiError } from "../api/client.ts";
import { payWithWallet, startCheckout } from "../api/payments.ts";
import { getWallet } from "../api/wallet.ts";
import {
    deferMyExtraHours,
    extraHoursStatusColor,
    formatDate,
    formatMoney,
    getMyExtraHours,
    type MyExtraHoursRequest,
} from "../api/myExtraHours.ts";

const COLUMNS = "minmax(180px, 2fr) 110px 100px 130px 130px";

function HeaderCell({ label }: { label: string }) {
    return (
        <Text fz={11} fw={500} c="dimmed" tt="uppercase" lts={0.6}>
            {label}
        </Text>
    );
}

// Req 88: the approved request with its courses, credit hours, price per hour,
// subtotals and total cost.
export function ExtraHoursDetailPage() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const { id } = useParams<{ id: string }>();
    const allowed = user?.role === "Advising Student";
    const [searchParams, setSearchParams] = useSearchParams();
    const returned = searchParams.get("payment");
    const [request, setRequest] = useState<MyExtraHoursRequest | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [choice, setChoice] = useState<"now" | "defer" | null>(null);
    const [busy, setBusy] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [deferred, setDeferred] = useState(false);
    const [method, setMethod] = useState<"wallet" | "card">("card");
    const [balance, setBalance] = useState<number | null>(null);
    const [walletPaid, setWalletPaid] = useState(false);
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        if (!allowed || !id) return;
        let cancelled = false;
        getMyExtraHours(id)
            .then((result) => {
                if (cancelled) return;
                setRequest(result);
                // Stripe confirms through a webhook, so right after paying the status can
                // lag a moment behind the redirect; check a few more times.
                if (returned === "success" && result.payable && reloadKey < 5) {
                    setTimeout(() => setReloadKey((k) => k + 1), 2000);
                }
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    setError(err instanceof ApiError ? err.message : "Something went wrong");
                }
            });
        return () => {
            cancelled = true;
        };
    }, [allowed, id, reloadKey, returned]);

    useEffect(() => {
        if (!allowed || choice !== "now") return;
        let cancelled = false;
        getWallet(1, 1)
            .then((wallet) => {
                if (!cancelled) setBalance(wallet.balance);
            })
            .catch(() => {
                if (!cancelled) setBalance(null);
            });
        return () => {
            cancelled = true;
        };
    }, [allowed, choice, reloadKey]);

    async function payFromWallet() {
        if (!request) return;
        setBusy(true);
        setActionError(null);
        try {
            await payWithWallet(request.id);
            setWalletPaid(true);
            setChoice(null);
            setReloadKey((k) => k + 1);
        } catch (err) {
            setActionError(err instanceof ApiError ? err.message : "Could not pay from your wallet");
        } finally {
            setBusy(false);
        }
    }

    async function payNow() {
        if (!request) return;
        setBusy(true);
        setActionError(null);
        try {
            const started = await startCheckout(request.id);
            if (!started.checkoutUrl) throw new Error("No checkout link was returned");
            window.location.assign(started.checkoutUrl);
        } catch (err) {
            setActionError(err instanceof ApiError ? err.message : "Could not start the payment");
            setBusy(false);
        }
    }

    async function confirmDeferral() {
        if (!request) return;
        setBusy(true);
        setActionError(null);
        try {
            await deferMyExtraHours(request.id);
            setDeferred(true);
            setChoice(null);
            setReloadKey((k) => k + 1);
        } catch (err) {
            setActionError(err instanceof ApiError ? err.message : "Could not confirm the deferral");
        } finally {
            setBusy(false);
        }
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader title="Extra hours request" subtitle="Courses, hours and the cost to settle" />

            <Group>
                <Button
                    variant="subtle"
                    color="gray"
                    leftSection={<IconArrowLeft size={16} />}
                    onClick={() => navigate("/extra-hours")}
                >
                    Back to extra hours
                </Button>
            </Group>

            {error && <Alert color="red">{error}</Alert>}

            {!allowed && (
                <Paper radius="xl" p={32}>
                    <Text fw={600}>Extra hours are for advising students</Text>
                </Paper>
            )}

            {allowed && !error && !request && (
                <Center py={40}>
                    <Loader color="brand" />
                </Center>
            )}

            {allowed && request && (
                <Stack gap={24}>
                    <Paper radius="xl" p={24}>
                        <Group justify="space-between" align="flex-start" wrap="wrap" gap={16}>
                            <Box>
                                <Group gap={10} mb={6}>
                                    <Text fz={18} fw={600}>
                                        Request summary
                                    </Text>
                                    <Badge color={extraHoursStatusColor(request.status)} variant="light">
                                        {request.status}
                                    </Badge>
                                </Group>
                                <Text fz={13} c="dimmed">
                                    Submitted {formatDate(request.submittedAt)}
                                    {request.advisorName ? ` by ${request.advisorName}` : ""}
                                </Text>
                                {request.decidedAt && (
                                    <Text fz={13} c="dimmed">
                                        Decided {formatDate(request.decidedAt)}
                                    </Text>
                                )}
                            </Box>
                            <Box ta="right">
                                <Text fz={13} c="dimmed">
                                    Total cost
                                </Text>
                                <Text fz={28} fw={700} lh={1.2}>
                                    {formatMoney(request.totalCost, request.currency)}
                                </Text>
                                <Text fz={13} c="dimmed">
                                    {request.totalHours} {request.totalHours === 1 ? "hour" : "hours"}
                                </Text>
                            </Box>
                        </Group>
                        {request.responseNote && (
                            <Alert mt={16} color="gray" variant="light" title="Coordinator response">
                                {request.responseNote}
                            </Alert>
                        )}
                    </Paper>


                    {returned === "success" && (
                        <Alert color={request.payable ? "yellow" : "green"} title="Payment received">
                            {request.payable
                                ? "Waiting for the payment to be confirmed. This page updates on its own."
                                : "Your payment was confirmed."}
                        </Alert>
                    )}
                    {returned === "cancelled" && (
                        <Alert
                            color="yellow"
                            title="Payment cancelled"
                            withCloseButton
                            onClose={() => setSearchParams({})}
                        >
                            You were not charged. You can choose how to settle this request again below.
                        </Alert>
                    )}
                    {walletPaid && !request.payable && (
                        <Alert color="green" title="Paid from your wallet">
                            The amount was taken from your wallet and the approved hours are now activated.
                        </Alert>
                    )}
                    {deferred && !request.payable && (
                        <Alert color="teal" title="Added to your next installment">
                            The amount was added to your next university installment and the approved
                            hours are now activated.
                        </Alert>
                    )}

                    {request.payable && (
                        <Paper radius="xl" p={24}>
                            <Stack gap={16}>
                                <Box>
                                    <Text fz={16} fw={600}>
                                        How would you like to settle this?
                                    </Text>
                                    <Text fz={13} c="dimmed">
                                        The request stays in Awaiting Payment Choice until you confirm
                                        one option.
                                    </Text>
                                </Box>

                                <Group grow align="stretch">
                                    {(
                                        [
                                            {
                                                key: "now",
                                                title: "Pay now",
                                                text: "Pay the full amount today by card.",
                                                icon: <IconCreditCard size={22} />,
                                            },
                                            {
                                                key: "defer",
                                                title: "Add to next installment",
                                                text: "Pay it with your next university installment.",
                                                icon: <IconCalendarDollar size={22} />,
                                            },
                                        ] as const
                                    ).map((option) => (
                                        <UnstyledButton
                                            key={option.key}
                                            onClick={() => {
                                                setChoice(option.key);
                                                setActionError(null);
                                            }}
                                        >
                                            <Paper
                                                radius="lg"
                                                p={18}
                                                withBorder
                                                style={{
                                                    height: "100%",
                                                    borderWidth: 2,
                                                    borderColor:
                                                        choice === option.key
                                                            ? "var(--mantine-color-brand-6)"
                                                            : undefined,
                                                }}
                                            >
                                                <Group gap={12} wrap="nowrap" align="flex-start">
                                                    {option.icon}
                                                    <Box>
                                                        <Text fz={15} fw={600}>
                                                            {option.title}
                                                        </Text>
                                                        <Text fz={13} c="dimmed">
                                                            {option.text}
                                                        </Text>
                                                    </Box>
                                                </Group>
                                            </Paper>
                                        </UnstyledButton>
                                    ))}
                                </Group>

                                {actionError && <Alert color="red">{actionError}</Alert>}

                                {choice === "now" && (
                                    <Stack gap={12}>
                                        <SegmentedControl
                                            value={method}
                                            onChange={(value) => {
                                                setMethod(value as "wallet" | "card");
                                                setActionError(null);
                                            }}
                                            data={[
                                                { value: "card", label: "Card (Stripe sandbox)" },
                                                { value: "wallet", label: "Wallet" },
                                            ]}
                                            w="fit-content"
                                        />

                                        {method === "card" && (
                                            <>
                                                <Text fz={14}>
                                                    You will pay{" "}
                                                    {formatMoney(request.totalCost, request.currency)} on
                                                    Stripe's secure page in sandbox mode. No card details are
                                                    stored here, and the approved hours activate only after
                                                    the payment succeeds.
                                                </Text>
                                                <Group>
                                                    <Button onClick={() => void payNow()} loading={busy}>
                                                        Pay {formatMoney(request.totalCost, request.currency)} by card
                                                    </Button>
                                                </Group>
                                            </>
                                        )}

                                        {method === "wallet" && (
                                            <>
                                                <Text fz={14}>
                                                    Wallet balance:{" "}
                                                    <b>
                                                        {balance === null
                                                            ? "…"
                                                            : formatMoney(balance, request.currency)}
                                                    </b>
                                                    . The full {formatMoney(request.totalCost, request.currency)}{" "}
                                                    is taken from your wallet; split payments are not
                                                    supported.
                                                </Text>
                                                {balance !== null && balance < request.totalCost && (
                                                    <Alert color="orange" variant="light">
                                                        Your balance is{" "}
                                                        {formatMoney(request.totalCost - balance, request.currency)}{" "}
                                                        short. Pay by card or add this to your next installment
                                                        instead.
                                                    </Alert>
                                                )}
                                                <Group>
                                                    <Button
                                                        onClick={() => void payFromWallet()}
                                                        loading={busy}
                                                        disabled={balance === null || balance < request.totalCost}
                                                    >
                                                        Pay {formatMoney(request.totalCost, request.currency)} from wallet
                                                    </Button>
                                                </Group>
                                            </>
                                        )}
                                    </Stack>
                                )}

                                {choice === "defer" && (
                                    <Stack gap={10}>
                                        <Text fz={14}>
                                            {formatMoney(request.totalCost, request.currency)} will be added
                                            to your next university installment as an outstanding charge and
                                            the approved hours and courses activate immediately. It will not
                                            also be charged to your wallet or card.
                                        </Text>
                                        <Group>
                                            <Button onClick={() => void confirmDeferral()} loading={busy}>
                                                Confirm and add to next installment
                                            </Button>
                                        </Group>
                                    </Stack>
                                )}
                            </Stack>
                        </Paper>
                    )}

                    <Paper radius="xl" p={24}>
                        <Stack gap={16}>
                            <Text fz={16} fw={600}>
                                Itemized cost
                            </Text>
                            <Box
                                style={{
                                    border: "1px solid var(--mantine-color-gray-2)",
                                    borderRadius: 18,
                                    overflow: "hidden",
                                }}
                            >
                                <Box
                                    px="lg"
                                    py={14}
                                    bg="gray.0"
                                    style={{
                                        borderBottom: "1px solid var(--mantine-color-gray-2)",
                                        display: "grid",
                                        gridTemplateColumns: COLUMNS,
                                        columnGap: 12,
                                    }}
                                >
                                    <HeaderCell label="Course" />
                                    <HeaderCell label="Type" />
                                    <HeaderCell label="Credit hours" />
                                    <HeaderCell label="Price per hour" />
                                    <HeaderCell label="Subtotal" />
                                </Box>
                                {request.courses.map((line, index) => (
                                    <Box
                                        key={`${line.courseCode}-${index}`}
                                        px="lg"
                                        py={16}
                                        style={{
                                            display: "grid",
                                            gridTemplateColumns: COLUMNS,
                                            alignItems: "center",
                                            columnGap: 12,
                                            borderBottom:
                                                index === request.courses.length - 1
                                                    ? undefined
                                                    : "1px solid var(--mantine-color-gray-2)",
                                        }}
                                    >
                                        <Box>
                                            <Text fz={14} fw={500}>
                                                {line.courseCode}
                                            </Text>
                                            <Text fz={12} c="dimmed">
                                                {line.courseName}
                                            </Text>
                                        </Box>
                                        <Text fz={14}>{line.isRepeated ? "Repeated" : "New"}</Text>
                                        <Text fz={14}>{line.hours}</Text>
                                        <Text fz={14}>{formatMoney(line.pricePerHour, request.currency)}</Text>
                                        <Text fz={14} fw={600}>
                                            {formatMoney(line.subtotal, request.currency)}
                                        </Text>
                                    </Box>
                                ))}
                                <Box
                                    px="lg"
                                    py={16}
                                    bg="gray.0"
                                    style={{
                                        display: "grid",
                                        gridTemplateColumns: COLUMNS,
                                        alignItems: "center",
                                        columnGap: 12,
                                        borderTop: "1px solid var(--mantine-color-gray-2)",
                                    }}
                                >
                                    <Text fz={14} fw={600}>
                                        Total
                                    </Text>
                                    <Box />
                                    <Text fz={14} fw={600}>
                                        {request.totalHours}
                                    </Text>
                                    <Box />
                                    <Text fz={14} fw={700}>
                                        {formatMoney(request.totalCost, request.currency)}
                                    </Text>
                                </Box>
                            </Box>
                        </Stack>
                    </Paper>
                </Stack>
            )}
        </Stack>
    );
}
