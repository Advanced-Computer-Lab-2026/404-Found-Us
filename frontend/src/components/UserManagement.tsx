import { useEffect, useState } from "react";
import { Button, Group, Modal, Select, Stack, Switch, Text, Tooltip } from "@mantine/core";
import { IconAlertTriangle } from "@tabler/icons-react";
import { useAuth } from "../context/AuthContext.tsx";
import { getAllUsers, updateAccountStatus, type UserRow } from "../api/students.ts";
import { showError, showSuccess } from "../utils/feedback.ts";
import { DataTable } from "./ui/DataTable.tsx";
import { FilterBar } from "./ui/FilterBar.tsx";
import { PersonCell } from "./ui/PersonCell.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import "./userManagement.css";

const DEFAULT_FILTERS = { search: "", role: "", status: "" };

/**
 * Req 10: the Administrator activates or deactivates accounts. Deactivating only blocks
 * sign-in; the user's academic, scheduling and audit history is kept.
 */
export function UserManagement() {
    const { user: me } = useAuth();
    const [users, setUsers] = useState<UserRow[]>([]);
    const { filters, appliedKey, setFilters, clear, active, filterCount } =
        useFilterParams(DEFAULT_FILTERS);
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

    // Name, GUC email or student ID; every word typed has to match.
    const words = filters.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const shown = users.filter((u) => {
        if (filters.role && u.role !== filters.role) return false;
        if (filters.status === "active" && !u.isActive) return false;
        if (filters.status === "inactive" && u.isActive) return false;
        const text = `${u.fullName} ${u.email} ${u.studentId ?? ""}`.toLowerCase();
        return words.every((word) => text.includes(word));
    });

    return (
        <Stack gap={24}>
            <FilterBar
                search={filters.search}
                onSearch={(search) => setFilters({ search })}
                searchPlaceholder="Name, GUC email or student ID"
                filterCount={filterCount}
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
                <Select
                    label="Account status"
                    placeholder="All accounts"
                    clearable
                    data={[
                        { value: "active", label: "Active" },
                        { value: "inactive", label: "Inactive" },
                    ]}
                    value={filters.status || null}
                    onChange={(status) => setFilters({ status })}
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
                minWidth={860}
                verticalSpacing="xs"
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
                        render: (u) => (
                            // An inactive account is faded, so it stands out when scanning.
                            <div className="um-user" data-inactive={!u.isActive || undefined}>
                                <PersonCell name={u.fullName} />
                            </div>
                        ),
                    },
                    {
                        key: "email",
                        header: "GUC email",
                        render: (u) => (
                            <Text fz="sm" c={u.isActive ? undefined : "dimmed"}>
                                {u.email}
                            </Text>
                        ),
                    },
                    {
                        key: "studentId",
                        header: "Student ID",
                        width: 120,
                        nowrap: true,
                        render: (u) =>
                            u.studentId ? (
                                <Text fz="sm" ff="monospace" c={u.isActive ? undefined : "dimmed"}>
                                    {u.studentId}
                                </Text>
                            ) : (
                                <Text fz="sm" c="dimmed">
                                    —
                                </Text>
                            ),
                    },
                    {
                        key: "role",
                        header: "Role",
                        width: 170,
                        render: (u) => (
                            <Text fz="sm" c={u.isActive ? undefined : "dimmed"}>
                                {u.role}
                            </Text>
                        ),
                    },
                    // Req 10: the status is also the control; the dialog confirms each change.
                    {
                        key: "status",
                        header: "Account",
                        width: 150,
                        render: (u) => {
                            const self = u.email === me?.email;
                            const toggle = (
                                <Switch
                                    size="sm"
                                    color="green"
                                    checked={u.isActive}
                                    label={u.isActive ? "Active" : "Inactive"}
                                    disabled={self || updatingId === u.id}
                                    aria-label={`${u.isActive ? "Deactivate" : "Activate"} ${u.fullName}'s account`}
                                    onChange={() => setConfirmTarget(u)}
                                />
                            );
                            return (
                                <Group justify="center">
                                    {self ? (
                                        <Tooltip label="You can't change your own account">
                                            <span>{toggle}</span>
                                        </Tooltip>
                                    ) : (
                                        toggle
                                    )}
                                </Group>
                            );
                        },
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
                            ? `${confirmTarget.fullName} will be signed out. Their academic, scheduling and audit history is kept.`
                            : `${confirmTarget?.fullName} will be able to sign in again.`}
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
