import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Button,
    Center,
    Group,
    Loader,
    Paper,
    Select,
    Stack,
    Table,
    Text,
    TextInput,
    ThemeIcon,
} from "@mantine/core";
import { IconLock, IconSearch, IconUsers } from "@tabler/icons-react";
import { useAuth } from "../context/AuthContext.tsx";
import { getAllUsers, updateAccountStatus, type UserRow } from "../api/students.ts";

export function UserManagement() {
    const { user: me } = useAuth();
    const [users, setUsers] = useState<UserRow[] | null>(null);
    const [search, setSearch] = useState("");
    const [roleFilter, setRoleFilter] = useState<string | null>(null);
    const [error, setError] = useState("");
    async function load() {
        await Promise.resolve();
        setError("");
        try {
            const loadedUsers = await getAllUsers();
            setUsers(loadedUsers);
        } catch (e) {
            setError(e instanceof Error ? e.message : "Failed to load users");
        }
    }

    useEffect(() => {
        if (me?.role !== "Administrator") return;
        const timer = window.setTimeout(() => void load(), 0);
        return () => window.clearTimeout(timer);
    }, [me?.role]);

    async function toggle(u: UserRow) {
        setError("");
        try {
            await updateAccountStatus(u.id, !u.isActive);
            setUsers((prev) =>
                prev?.map((x) => (x.id === u.id ? { ...x, isActive: !u.isActive } : x)) ?? null,
            );
        } catch (e) {
            setError(e instanceof Error ? e.message : "Update failed");
        }
    }

    const shown = (users ?? []).filter(
        (u) =>
            (!roleFilter || u.role === roleFilter) &&
            `${u.fullName} ${u.email}`.toLowerCase().includes(search.toLowerCase()),
    );

    if (me?.role !== "Administrator") {
        return (
            <Alert color="orange" title="Administrator access required" icon={<IconLock size={18} />}>
                User accounts can only be managed by a university administrator.
            </Alert>
        );
    }

    return (
        <Stack gap="lg">
            <Paper withBorder p="md">
                <Group align="flex-end" gap="md">
                <TextInput
                    label="Search users"
                    placeholder="Name or university email"
                    leftSection={<IconSearch size={17} />}
                    value={search}
                    onChange={(e) => setSearch(e.currentTarget.value)}
                    style={{ flex: "1 1 280px" }}
                />
                <Select
                    label="Role"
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
                    style={{ flex: "0 1 260px" }}
                />
                </Group>
            </Paper>

            {error && (
                <Alert color="red" title="Unable to load users">
                    <Group justify="space-between" align="center" gap="md">
                        <Text size="sm">{error}</Text>
                        <Button variant="light" color="red" size="xs" onClick={() => void load()}>
                            Retry
                        </Button>
                    </Group>
                </Alert>
            )}

            {!(users === null && error) && (
            <Paper withBorder className="data-table-surface">
                {users === null ? (
                    <Center py={72}>
                        <Stack align="center" gap="sm">
                            <Loader size="sm" />
                            <Text size="sm" c="dimmed">Loading university users…</Text>
                        </Stack>
                    </Center>
                ) : shown.length === 0 ? (
                    <Center py={72} px="md">
                        <Stack align="center" gap="sm">
                            <ThemeIcon variant="light" color="gray" size={46}>
                                <IconUsers size={23} />
                            </ThemeIcon>
                            <Text fw={700}>No matching users</Text>
                            <Text size="sm" c="dimmed" ta="center">
                                Try another name, email, or role filter.
                            </Text>
                        </Stack>
                    </Center>
                ) : (
                    <Table.ScrollContainer minWidth={760}>
                        <Table highlightOnHover verticalSpacing="sm">
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th>Name</Table.Th>
                                    <Table.Th>Email</Table.Th>
                                    <Table.Th>Role</Table.Th>
                                    <Table.Th>Status</Table.Th>
                                    <Table.Th ta="right">Account action</Table.Th>
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {shown.map((u) => (
                                    <Table.Tr key={u.id}>
                                        <Table.Td fw={650}>{u.fullName}</Table.Td>
                                        <Table.Td>{u.email}</Table.Td>
                                        <Table.Td>{u.role}</Table.Td>
                                        <Table.Td>
                                            <Badge variant="light" color={u.isActive ? "green" : "red"}>
                                                {u.isActive ? "Active" : "Inactive"}
                                            </Badge>
                                        </Table.Td>
                                        <Table.Td ta="right">
                                            <Button
                                                size="xs"
                                                variant="light"
                                                color={u.isActive ? "red" : "green"}
                                                disabled={u.email === me?.email}
                                                onClick={() => void toggle(u)}
                                            >
                                                {u.email === me?.email
                                                    ? "Current account"
                                                    : u.isActive
                                                      ? "Deactivate"
                                                      : "Activate"}
                                            </Button>
                                        </Table.Td>
                                    </Table.Tr>
                                ))}
                            </Table.Tbody>
                        </Table>
                    </Table.ScrollContainer>
                )}
            </Paper>
            )}
        </Stack>
    );
}
