import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Button,
    Group,
    Select,
    Stack,
    Table,
    Text,
    TextInput,
    Title,
    Paper,
    Loader,
    Center,
} from "@mantine/core";
import { useAuth } from "../context/AuthContext.tsx";
import { getAllUsers, updateAccountStatus, type UserRow } from "../api/students.ts";

export function UserManagement() {
    const { user: me } = useAuth();
    const [users, setUsers] = useState<UserRow[]>([]);
    const [search, setSearch] = useState("");
    const [roleFilter, setRoleFilter] = useState<string | null>(null);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(true);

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
        void load();
    }, []);

    async function toggle(u: UserRow) {
        setError("");
        try {
            await updateAccountStatus(u.id, !u.isActive);
            setUsers((prev) =>
                prev.map((x) => (x.id === u.id ? { ...x, isActive: !u.isActive } : x)),
            );
        } catch (e) {
            setError(e instanceof Error ? e.message : "Update failed");
        }
    }

    const shown = users.filter(
        (u) =>
            (!roleFilter || u.role === roleFilter) &&
            `${u.fullName} ${u.email}`.toLowerCase().includes(search.toLowerCase()),
    );

    return (
        <Stack>
            <Title order={2}>User Management</Title>

            <Group>
                <TextInput
                    placeholder="Search name or email"
                    value={search}
                    onChange={(e) => setSearch(e.currentTarget.value)}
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
                />
            </Group>

            {error && <Alert color="red">{error}</Alert>}

            <Table striped highlightOnHover>
                <Table.Thead>
                    <Table.Tr>
                        <Table.Th>Name</Table.Th>
                        <Table.Th>Email</Table.Th>
                        <Table.Th>Role</Table.Th>
                        <Table.Th>Status</Table.Th>
                        <Table.Th />
                    </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                    {shown.map((u) => (
                        <Table.Tr key={u.id}>
                            <Table.Td>{u.fullName}</Table.Td>
                            <Table.Td>{u.email}</Table.Td>
                            <Table.Td>{u.role}</Table.Td>
                            <Table.Td>
                                <Badge color={u.isActive ? "green" : "red"}>
                                    {u.isActive ? "Active" : "Inactive"}
                                </Badge>
                            </Table.Td>
                            <Table.Td>
                                <Button
                                    size="xs"
                                    variant="light"
                                    color={u.isActive ? "red" : "green"}
                                    disabled={u.email === me?.email}
                                    onClick={() => void toggle(u)}
                                >
                                    {u.isActive ? "Deactivate" : "Activate"}
                                </Button>
                            </Table.Td>
                        </Table.Tr>
                    ))}
                </Table.Tbody>
            </Table>

            {shown.length === 0 && <Text c="dimmed">No users found.</Text>}
        </Stack>
    );
}
