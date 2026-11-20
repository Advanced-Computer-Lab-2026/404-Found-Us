import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Button,
    Checkbox,
    Group,
    Loader,
    Paper,
    Select,
    Stack,
    Text,
    Title,
} from "@mantine/core";
import { apiRequest } from "../api/client.ts";
interface Option {
    id: string;
    label: string;
    reason: string | null;
    project?: string;
    accompanying?: string[];
    totalHours?: number;
    totalCost?: number;
}
interface Data {
    eligibility: { eligible: boolean; reason: string };
    term: string | null;
    options: Option[];
    request: { status: string; settlementStatus?: string; activatedAt?: string } | null;
}
export function NormalBachelorAssignment({ studentId }: { studentId: string }) {
    const [data, setData] = useState<Data | null>(null),
        [selected, setSelected] = useState<string | null>(null),
        [confirmed, setConfirmed] = useState(false),
        [saving, setSaving] = useState(false),
        [error, setError] = useState<string | null>(null),
        [message, setMessage] = useState<string | null>(null),
        [reload, setReload] = useState(0);
    useEffect(() => {
        let active = true;
        apiRequest<Data>(`/schedule-templates/bachelor-options/${encodeURIComponent(studentId)}`)
            .then((result) => {
                if (active) {
                    setData(result);
                    setError(null);
                }
            })
            .catch((err) => {
                if (active) setError(err.message);
            });
        return () => {
            active = false;
        };
    }, [studentId, reload]);
    const option = data?.options.find((o) => o.id === selected);
    async function assign() {
        if (!selected || !confirmed) return;
        setSaving(true);
        setError(null);
        try {
            const result = await apiRequest<{ message: string }>("/schedule-templates/assign", {
                method: "PATCH",
                body: { studentId, scheduleId: selected },
            });
            setMessage(result.message);
            setConfirmed(false);
            setReload((value) => value + 1);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Unable to assign bachelor schedule");
        } finally {
            setSaving(false);
        }
    }
    return (
        <Paper withBorder radius="xl" p="xl" mb="lg">
            <Stack gap="md">
                <Group justify="space-between">
                    <Title order={4}>Bachelor-project semester</Title>
                    {data && (
                        <Badge color={data.eligibility.eligible ? "green" : "gray"}>
                            {data.eligibility.eligible ? "Eligible" : "Not eligible"}
                        </Badge>
                    )}
                </Group>
                <Text size="sm" c="dimmed">
                    Assign a published standard schedule containing the project. The student remains
                    a Normal Student.
                </Text>
                {error && <Alert color="red">{error}</Alert>}
                {message && <Alert color="green">{message}</Alert>}
                {!data && !error && <Loader size="sm" />}
                {data && (
                    <>
                        <Text size="sm">{data.eligibility.reason}</Text>
                        {data.request ? (
                            <Alert
                                color="blue"
                                title={
                                    data.request.activatedAt
                                        ? "Bachelor schedule assigned"
                                        : data.request.status === "Pending"
                                          ? "Awaiting coordinator approval"
                                          : "Awaiting settlement"
                                }
                            >
                                {data.request.activatedAt
                                    ? "The settled bachelor schedule is assigned to this student."
                                    : "Open Extra Hours Requests to review the accompanying-course request. After approval, the student settles it in Wallet & payments; only then is the standard schedule assigned."}
                            </Alert>
                        ) : (
                            data.eligibility.eligible && (
                                <>
                                    <Select
                                        label={`Bachelor standard schedule · ${data.term ?? "No active term"}`}
                                        placeholder={
                                            data.options.length
                                                ? "Select a published template"
                                                : "No matching bachelor template is published"
                                        }
                                        value={selected}
                                        onChange={(value) => {
                                            setSelected(value);
                                            setConfirmed(false);
                                        }}
                                        data={data.options.map((o) => ({
                                            value: o.id,
                                            label: o.label,
                                            disabled: Boolean(o.reason),
                                        }))}
                                        disabled={saving}
                                    />
                                    {data.options
                                        .filter((o) => o.reason)
                                        .map((o) => (
                                            <Text key={o.id} size="xs" c="dimmed">
                                                {o.label}: {o.reason}
                                            </Text>
                                        ))}
                                    {option && !option.reason && (
                                        <Paper bg="brand.0" p="md" radius="md">
                                            <Stack gap="xs">
                                                <Text fw={600}>{option.project}</Text>
                                                <Text size="sm">
                                                    {option.accompanying?.length
                                                        ? `Accompanying courses: ${option.accompanying.join(", ")}`
                                                        : "Project only"}
                                                </Text>
                                                <Text size="sm">
                                                    {option.totalHours} total hours · EGP{" "}
                                                    {(option.totalCost ?? 0).toLocaleString()}{" "}
                                                    accompanying-course charges
                                                </Text>
                                            </Stack>
                                        </Paper>
                                    )}
                                    {option && !option.reason && (
                                        <>
                                            <Checkbox
                                                checked={confirmed}
                                                onChange={(e) =>
                                                    setConfirmed(e.currentTarget.checked)
                                                }
                                                disabled={saving}
                                                label={
                                                    option.totalCost
                                                        ? "Submit these accompanying courses for approval. The current standard schedule stays unchanged until payment or confirmed deferral."
                                                        : "Replace the student's current standard schedule with this bachelor-project schedule."
                                                }
                                            />
                                            <Button
                                                loading={saving}
                                                disabled={!confirmed}
                                                onClick={() => void assign()}
                                                w="fit-content"
                                            >
                                                {option.totalCost
                                                    ? "Request bachelor schedule assignment"
                                                    : "Assign bachelor project"}
                                            </Button>
                                        </>
                                    )}
                                </>
                            )
                        )}
                    </>
                )}
            </Stack>
        </Paper>
    );
}
