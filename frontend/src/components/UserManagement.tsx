import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Box,
    Button,
    Group,
    Loader,
    Modal,
    Paper,
    Select,
    Stack,
    Table,
    Text,
    TextInput,
} from "@mantine/core";
import { IconAlertTriangle, IconSearch } from "@tabler/icons-react";
import { useAuth } from "../context/AuthContext.tsx";
import { getAllUsers, updateAccountStatus, type UserRow } from "../api/students.ts";
import { showError, showSuccess } from "../utils/feedback.ts";

export function UserManagement() {
    const { user: me } = useAuth();
    const [users, setUsers] = useState<UserRow[]>([]);
    const [search, setSearch] = useState("");
    const [roleFilter, setRoleFilter] = useState<string | null>(null);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(true);
    const [updatingId, setUpdatingId] = useState<string | null>(null);
    const [confirmTarget, setConfirmTarget] = useState<UserRow | null>(null);

    async function load() {
        try {
            setLoading(true);
            setUsers(await getAllUsers());
        } catch (e) {
            setError(e instanceof Error ? e.message : "Failed to load users");
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void load();
    }, []);

    async function performToggle(u: UserRow) {
        setError("");
        setUpdatingId(u.id);
        const nextState = !u.isActive;
        try {
            await updateAccountStatus(u.id, nextState);
            setUsers((prev) =>
                prev.map((x) => (x.id === u.id ? { ...x, isActive: nextState } : x)),
            );
            showSuccess(
                nextState ? "Account activated" : "Account deactivated",
                `${u.fullName}'s account has been ${nextState ? "activated" : "deactivated"}.`,
            );
        } catch (e) {
            const msg = e instanceof Error ? e.message : "Update failed";
            setError(msg);
            showError("Status update failed", msg);
        } finally {
            setUpdatingId(null);
            setConfirmTarget(null);
        }
    }

    const shown = users.filter(
        (u) =>
            (!roleFilter || u.role === roleFilter) &&
            `${u.fullName} ${u.email}`.toLowerCase().includes(search.toLowerCase()),
    );

    return (
        <Stack gap={20}>
            <Paper radius="lg" p={20} withBorder>
                <Group justify="space-between" align="center" wrap="wrap" gap={16}>
                    <Group gap={12} style={{ flex: 1 }} wrap="wrap">
                        <TextInput
                            placeholder="Search name or email"
                            leftSection={<IconSearch size={16} />}
                            value={search}
                            onChange={(e) => setSearch(e.currentTarget.value)}
                            style={{ minWidth: 260 }}
                        />
                        <Select
                            placeholder="All roles"
                            clearable
                            data={[
                                "Administrator",
                                "Coordinator",
                                "Advisor",
                                "Advising Student",
                                "Normal Student",
                            ]}
                            value={roleFilter}
                            onChange={setRoleFilter}
                            w={180}
                        />
                    </Group>
                    <Text fz={13} c="dimmed">
                        {shown.length} {shown.length === 1 ? "user" : "users"} found
                    </Text>
                </Group>
            </Paper>

            {error && <Alert color="red">{error}</Alert>}

            <Paper radius="lg" withBorder style={{ overflow: "hidden" }}>
                {loading ? (
                    <Box py={48} ta="center">
                        <Loader color="brand" size="md" />
                        <Text fz={13} c="dimmed" mt={8}>
                            Loading user directory...
                        </Text>
                    </Box>
                ) : (
                    <Table.ScrollContainer minWidth={640}>
                        <Table striped highlightOnHover>
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th>Name</Table.Th>
                                    <Table.Th>Email</Table.Th>
                                    <Table.Th>Role</Table.Th>
                                    <Table.Th>Status</Table.Th>
                                    <Table.Th style={{ textAlign: "right" }}>Action</Table.Th>
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {shown.map((u) => (
                                    <Table.Tr key={u.id}>
                                        <Table.Td>
                                            <Text fz={14} fw={500}>
                                                {u.fullName}
                                            </Text>
                                        </Table.Td>
                                        <Table.Td>
                                            <Text fz={13} c="dimmed">
                                                {u.email}
                                            </Text>
                                        </Table.Td>
                                        <Table.Td>
                                            <Badge variant="light" color="gray">
                                                {u.role}
                                            </Badge>
                                        </Table.Td>
                                        <Table.Td>
                                            <Badge color={u.isActive ? "green" : "red"}>
                                                {u.isActive ? "Active" : "Inactive"}
                                            </Badge>
                                        </Table.Td>
                                        <Table.Td style={{ textAlign: "right" }}>
                                            <Button
                                                size="xs"
                                                variant="light"
                                                color={u.isActive ? "red" : "green"}
                                                disabled={u.email === me?.email || updatingId === u.id}
                                                loading={updatingId === u.id}
                                                onClick={() => setConfirmTarget(u)}
                                            >
                                                {u.isActive ? "Deactivate" : "Activate"}
                                            </Button>
                                        </Table.Td>
                                    </Table.Tr>
                                ))}
                            </Table.Tbody>
                        </Table>
                    </Table.ScrollContainer>
                )}

                {!loading && shown.length === 0 && (
                    <Box py={32} ta="center">
                        <Text c="dimmed">No users match your criteria.</Text>
                    </Box>
                )}
            </Paper>

            <Modal
                opened={confirmTarget !== null}
                onClose={() => setConfirmTarget(null)}
                title={
                    <Group gap={8}>
                        <IconAlertTriangle
                            size={20}
                            color={confirmTarget?.isActive ? "var(--mantine-color-red-6)" : "var(--mantine-color-green-6)"}
                        />
                        <Text fw={600}>
                            {confirmTarget?.isActive ? "Deactivate User Account?" : "Activate User Account?"}
                        </Text>
                    </Group>
                }
                centered
                radius="lg"
            >
                <Stack gap={16}>
                    <Text fz={14}>
                        {confirmTarget?.isActive
                            ? `Are you sure you want to deactivate ${confirmTarget.fullName} (${confirmTarget.email})? They will immediately be logged out and cannot sign in until reactivated.`
                            : `Are you sure you want to activate ${confirmTarget?.fullName} (${confirmTarget?.email})? They will regain access to the portal.`}
                    </Text>
                    <Group justify="flex-end" gap={10}>
                        <Button
                            variant="default"
                            onClick={() => setConfirmTarget(null)}
                            disabled={updatingId !== null}
                        >
                            Cancel
                        </Button>
                        <Button
                            color={confirmTarget?.isActive ? "red" : "green"}
                            loading={updatingId !== null}
                            onClick={() => {
                                if (confirmTarget) void performToggle(confirmTarget);
                            }}
                        >
                            {confirmTarget?.isActive ? "Confirm Deactivation" : "Confirm Activation"}
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
