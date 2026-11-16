import { useEffect, useState } from "react";
import { Badge, Select, SimpleGrid, Table, TextInput, VisuallyHidden } from "@mantine/core";
import { IconSearch } from "@tabler/icons-react";
import { useAuth } from "../context/AuthContext.tsx";
import { getAllUsers, updateAccountStatus, type UserRow } from "../api/students.ts";
import {
    EmptyState,
    ErrorState,
    FilterPanel,
    LoadingState,
    PageStack,
    Panel,
    RowAction,
    TableFrame,
} from "./ui/index.tsx";
import { statusColor } from "./ui/status.ts";
import { ListPagination, useListPagination } from "./ui/ListPagination.tsx";

export function UserManagement() {
    const { user: me } = useAuth();
    const [users, setUsers] = useState<UserRow[]>([]);
    const [search, setSearch] = useState("");
    const [roleFilter, setRoleFilter] = useState<string | null>(null);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(true);
    async function load() {
        await Promise.resolve();
        try {
            const loadedUsers = await getAllUsers();
            setUsers(loadedUsers);
        } catch (e) {
            setError(e instanceof Error ? e.message : "Failed to load users");
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        const timer = window.setTimeout(() => void load(), 0);
        return () => window.clearTimeout(timer);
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
    const pagination = useListPagination(shown, `${search}:${roleFilter ?? ""}`);

    return (
        <PageStack>
            <FilterPanel
                active={search !== "" || roleFilter !== null}
                onClear={() => {
                    setSearch("");
                    setRoleFilter(null);
                }}
            >
                <TextInput
                    aria-label="Search users"
                    placeholder="Search name or email"
                    leftSection={<IconSearch size={16} />}
                    value={search}
                    onChange={(e) => setSearch(e.currentTarget.value)}
                />
                <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing={12}>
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
                    />
                </SimpleGrid>
            </FilterPanel>

            {error && <ErrorState message={error} />}

            <Panel
                flush
                title="Users"
                description={
                    loading ? undefined : `${shown.length} ${shown.length === 1 ? "user" : "users"}`
                }
            >
                {loading ? (
                    <LoadingState label="Loading users…" />
                ) : shown.length === 0 ? (
                    <EmptyState
                        title="No users found"
                        description="Try a different search or role."
                    />
                ) : (
                    <>
                    <TableFrame>
                        <Table className="ui-table" verticalSpacing="sm" highlightOnHover miw={640}>
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th pl={20}>Name</Table.Th>
                                    <Table.Th>Email</Table.Th>
                                    <Table.Th>Role</Table.Th>
                                    <Table.Th>Status</Table.Th>
                                    <Table.Th className="ui-actions-cell" pr={20}>
                                        <VisuallyHidden>Actions</VisuallyHidden>
                                    </Table.Th>
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {pagination.items.map((u) => (
                                    <Table.Tr key={u.id}>
                                        <Table.Td pl={20} fw={500}>
                                            {u.fullName}
                                        </Table.Td>
                                        <Table.Td c="dimmed">{u.email}</Table.Td>
                                        <Table.Td className="ui-nowrap">{u.role}</Table.Td>
                                        <Table.Td>
                                            <Badge
                                                variant="light"
                                                color={statusColor(
                                                    u.isActive ? "Active" : "Inactive",
                                                )}
                                            >
                                                {u.isActive ? "Active" : "Inactive"}
                                            </Badge>
                                        </Table.Td>
                                        <Table.Td className="ui-actions-cell" pr={20}>
                                            <RowAction
                                                tone={u.isActive ? "danger" : "default"}
                                                disabled={u.email === me?.email}
                                                onClick={() => void toggle(u)}
                                            >
                                                {u.isActive ? "Deactivate" : "Activate"}
                                            </RowAction>
                                        </Table.Td>
                                    </Table.Tr>
                                ))}
                            </Table.Tbody>
                        </Table>
                    </TableFrame>
                    <ListPagination {...pagination} onChange={pagination.setPage} />
                    </>
                )}
            </Panel>
        </PageStack>
    );
}
