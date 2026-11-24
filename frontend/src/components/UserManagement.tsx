import { useEffect, useState } from "react";
import { Button, Group, Modal, Select, Stack, Text } from "@mantine/core";
import { IconAlertTriangle } from "@tabler/icons-react";
import { useAuth } from "../context/AuthContext.tsx";
import { getAllUsers, updateAccountStatus, type UserRow } from "../api/students.ts";
import { showError, showSuccess } from "../utils/feedback.ts";
import { DataTable } from "./ui/DataTable.tsx";
import { StatusBadge } from "./ui/StatusBadge.tsx";
import { FilterBar } from "./ui/FilterBar.tsx";
import { PersonCell } from "./ui/PersonCell.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";

const DEFAULT_FILTERS = { search: "", role: "" };

export function UserManagement() {
    const { user: me } = useAuth();
    const [users, setUsers] = useState<UserRow[]>([]);
    const { filters, appliedKey, setFilters, clear, active } = useFilterParams(DEFAULT_FILTERS);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(true);
    const [updatingId, setUpdatingId] = useState<string | null>(null);
    const [confirmTarget, setConfirmTarget] = useState<UserRow | null>(null);

    async function load() {
        try {
            setLoading(true);
            setError("");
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
            showError("Status update failed", msg);
        } finally {
            setUpdatingId(null);
            setConfirmTarget(null);
        }
    }

    const query = filters.search.trim().toLowerCase();
    const shown = users.filter(
        (u) =>
            (!filters.role || u.role === filters.role) &&
            `${u.fullName} ${u.email}`.toLowerCase().includes(query),
    );

    return (
        <Stack gap={24}>
            <FilterBar
                search={filters.search}
                onSearch={(search) => setFilters({ search })}
                searchPlaceholder="Name or GUC email"
                active={active}
                onClear={clear}
            >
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
                    value={filters.role || null}
                    onChange={(role) => setFilters({ role })}
                />
            </FilterBar>

            <DataTable<UserRow>
                rows={shown}
                loading={loading}
                rowKey={(u) => u.id}
                error={error}
                onRetry={() => void load()}
                noun="user"
                pageSize={10}
                resetKey={appliedKey}
                minWidth={640}
                empty={
                    active
                        ? {
                              title: "No users match these filters",
                              text: "Clear a filter to see more.",
                          }
                        : { title: "No users" }
                }
                columns={[
                    {
                        key: "name",
                        header: "User",
                        render: (u) => <PersonCell name={u.fullName} detail={u.email} />,
                    },
                    { key: "role", header: "Role", render: (u) => u.role },
                    {
                        key: "status",
                        header: "Status",
                        render: (u) => <StatusBadge status={u.isActive ? "Active" : "Inactive"} />,
                    },
                    {
                        key: "actions",
                        header: "Actions",
                        render: (u) => (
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
                        ),
                    },
                ]}
            />

            <Modal
                opened={confirmTarget !== null}
                onClose={() => setConfirmTarget(null)}
                title={
                    <Group gap={8}>
                        <IconAlertTriangle
                            size={20}
                            color={
                                confirmTarget?.isActive
                                    ? "var(--mantine-color-red-6)"
                                    : "var(--mantine-color-green-6)"
                            }
                        />
                        <Text fw={600}>
                            {confirmTarget?.isActive
                                ? "Deactivate this account?"
                                : "Activate this account?"}
                        </Text>
                    </Group>
                }
                centered
                radius="lg"
            >
                <Stack gap={16}>
                    <Text fz="sm">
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
                            {confirmTarget?.isActive ? "Deactivate" : "Activate"}
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
