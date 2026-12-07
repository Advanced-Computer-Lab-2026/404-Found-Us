import { useEffect, useMemo, useState } from "react";
import {
    ActionIcon,
    Alert,
    Avatar,
    Button,
    Group,
    Modal,
    Select,
    Stack,
    Switch,
    Text,
    TextInput,
    Textarea,
    Tooltip,
} from "@mantine/core";
import { IconAlertCircle, IconPlus } from "@tabler/icons-react";
import { createSponsor, listSponsors, updateSponsor, type Sponsor } from "../../api/rewards.ts";
import { DataTable } from "../ui/DataTable.tsx";
import { FilterBar } from "../ui/FilterBar.tsx";
import { StatusBadge } from "../ui/StatusBadge.tsx";
import { Panel } from "../ui/index.tsx";
import { errorMessage } from "../../utils/errors.ts";
import { showError, showInfo, showSuccess } from "../../utils/feedback.ts";
import "./rewards.css";

function isHttpUrl(value: string): boolean {
    try {
        const url = new URL(value);
        return url.protocol === "http:" || url.protocol === "https:";
    } catch {
        return false;
    }
}

/** Create a sponsor, or edit one when `sponsor` is given. */
function SponsorFormModal({
    opened,
    sponsor,
    onClose,
    onSaved,
}: {
    opened: boolean;
    sponsor: Sponsor | null;
    onClose: () => void;
    onSaved: (sponsor: Sponsor) => void;
}) {
    // The parent gives this a new key each time it opens, so the fields start
    // from `sponsor` without an effect copying props into state.
    const [name, setName] = useState(sponsor?.name ?? "");
    const [logoUrl, setLogoUrl] = useState(sponsor?.logoUrl ?? "");
    const [description, setDescription] = useState(sponsor?.description ?? "");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const trimmedLogo = logoUrl.trim();
    const logoError = trimmedLogo && !isHttpUrl(trimmedLogo) ? "Enter a full http(s) link" : null;
    // The server cannot clear a saved logo (it only accepts a valid link), so an
    // emptied field on edit would silently keep the old one; say so instead.
    const clearingLogo = Boolean(sponsor?.logoUrl) && trimmedLogo === "";
    const canSave = name.trim() !== "" && !logoError && !clearingLogo && !saving;

    async function save() {
        setSaving(true);
        setError(null);
        const input = {
            name: name.trim(),
            description: description.trim(),
            ...(trimmedLogo ? { logoUrl: trimmedLogo } : {}),
        };
        try {
            const saved = sponsor
                ? await updateSponsor(sponsor.id, input)
                : await createSponsor(input);
            showSuccess(sponsor ? "Sponsor updated" : "Sponsor added", saved.name);
            onSaved(saved);
            onClose();
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setSaving(false);
        }
    }

    return (
        <Modal opened={opened} onClose={onClose} title={sponsor ? "Edit sponsor" : "Add sponsor"}>
            <Stack gap="md">
                <TextInput
                    label="Name"
                    required
                    maxLength={120}
                    value={name}
                    onChange={(event) => setName(event.currentTarget.value)}
                    data-autofocus
                />
                <TextInput
                    label="Logo link"
                    placeholder="https://…"
                    value={logoUrl}
                    onChange={(event) => setLogoUrl(event.currentTarget.value)}
                    error={
                        logoError ??
                        (clearingLogo ? "A saved logo can be replaced, not removed" : undefined)
                    }
                />
                <Textarea
                    label="Description"
                    autosize
                    minRows={2}
                    maxLength={2000}
                    value={description}
                    onChange={(event) => setDescription(event.currentTarget.value)}
                />
                {error && (
                    <Alert color="red" icon={<IconAlertCircle size={18} />}>
                        {error}
                    </Alert>
                )}
                <Group justify="flex-end">
                    <Button variant="default" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button loading={saving} disabled={!canSave} onClick={() => void save()}>
                        {sponsor ? "Save changes" : "Add sponsor"}
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
}

const SPONSOR_STATES = [
    { value: "active", label: "Active" },
    { value: "inactive", label: "Inactive" },
];

export function SponsorsTab() {
    const [sponsors, setSponsors] = useState<Sponsor[] | null>(null);
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [editing, setEditing] = useState<Sponsor | null>(null);
    const [formOpen, setFormOpen] = useState(false);
    const [formKey, setFormKey] = useState(0);
    const [toggling, setToggling] = useState<string | null>(null);
    // Bumped by Retry to load again.
    const [reload, setReload] = useState(0);

    useEffect(() => {
        let cancelled = false;
        listSponsors()
            .then((list) => {
                if (cancelled) return;
                setSponsors(list);
                setError(null);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, [reload]);

    // Every sponsor is loaded at once, so search and the filter run here.
    const visible = useMemo(() => {
        if (!sponsors) return null;
        const needle = search.trim().toLowerCase();
        return sponsors.filter((sponsor) => {
            if (statusFilter && (sponsor.isActive ? "active" : "inactive") !== statusFilter) {
                return false;
            }
            return !needle || sponsor.name.toLowerCase().includes(needle);
        });
    }, [sponsors, search, statusFilter]);
    const filtered = search.trim() !== "" || statusFilter !== null;

    function retry() {
        setError(null);
        setSponsors(null);
        setReload((count) => count + 1);
    }

    function openForm(sponsor: Sponsor | null) {
        setEditing(sponsor);
        setFormKey((count) => count + 1);
        setFormOpen(true);
    }

    function replace(saved: Sponsor) {
        setSponsors((current) => {
            if (!current) return [saved];
            const exists = current.some((entry) => entry.id === saved.id);
            const next = exists
                ? current.map((entry) => (entry.id === saved.id ? saved : entry))
                : [...current, saved];
            return next.sort((a, b) => a.name.localeCompare(b.name));
        });
    }

    async function toggleActive(sponsor: Sponsor) {
        setToggling(sponsor.id);
        try {
            replace(await updateSponsor(sponsor.id, { isActive: !sponsor.isActive }));
        } catch (err) {
            showError("Could not update the sponsor", errorMessage(err));
        } finally {
            setToggling(null);
        }
    }

    return (
        <Panel>
            <Stack gap="md">
                <FilterBar
                    search={search}
                    onSearch={setSearch}
                    searchPlaceholder="Search by sponsor"
                    active={filtered}
                    onClear={() => {
                        setSearch("");
                        setStatusFilter(null);
                    }}
                    actions={
                        <Tooltip label="Add sponsor">
                            <ActionIcon
                                variant="filled"
                                size="input-sm"
                                aria-label="Add sponsor"
                                onClick={() => openForm(null)}
                            >
                                <IconPlus size={18} />
                            </ActionIcon>
                        </Tooltip>
                    }
                >
                    <Select
                        label="Status"
                        placeholder="All statuses"
                        clearable
                        value={statusFilter}
                        data={SPONSOR_STATES}
                        onChange={setStatusFilter}
                    />
                </FilterBar>
                <div className="reward-table">
                    <DataTable<Sponsor>
                        rows={visible}
                        rowKey={(sponsor) => sponsor.id}
                        error={error}
                        onRetry={retry}
                        noun="sponsor"
                        pageSize={10}
                        minWidth={600}
                        // Only an active sponsor can be edited; turn it on with its switch first.
                        onRowClick={(sponsor) =>
                            sponsor.isActive
                                ? openForm(sponsor)
                                : showInfo("This sponsor is off", "Turn it on to edit it.")
                        }
                        rowLabel={(sponsor) =>
                            sponsor.isActive ? `Edit ${sponsor.name}` : `${sponsor.name} is off`
                        }
                        defaultSort={{ key: "name", direction: "asc" }}
                        empty={
                            filtered
                                ? { title: "No sponsors match", text: "Try other filters." }
                                : {
                                      title: "No sponsors yet",
                                      text: "Add a sponsor before creating its tasks and vouchers.",
                                  }
                        }
                        columns={[
                            {
                                key: "name",
                                header: "Sponsor",
                                align: "left",
                                width: "60%",
                                sort: (sponsor) => sponsor.name,
                                render: (sponsor) => (
                                    <Group gap="sm" wrap="nowrap">
                                        <Avatar src={sponsor.logoUrl} radius="md" size={36}>
                                            {sponsor.name.slice(0, 2).toUpperCase()}
                                        </Avatar>
                                        <div style={{ minWidth: 0 }}>
                                            <Text fz="sm" fw={600}>
                                                {sponsor.name}
                                            </Text>
                                        </div>
                                    </Group>
                                ),
                            },
                            {
                                key: "status",
                                header: "Status",
                                width: "20%",
                                sort: (sponsor) => (sponsor.isActive ? 0 : 1),
                                render: (sponsor) => (
                                    <StatusBadge
                                        status={sponsor.isActive ? "active" : "inactive"}
                                    />
                                ),
                            },
                            {
                                key: "active",
                                header: "Active",
                                width: "20%",
                                render: (sponsor) => (
                                    // A Switch is a block, so a Group centres it like the other cells.
                                    <Group justify="center">
                                        <Switch
                                            aria-label={`${sponsor.isActive ? "Deactivate" : "Activate"} ${sponsor.name}`}
                                            checked={sponsor.isActive}
                                            disabled={toggling === sponsor.id}
                                            onClick={(event) => event.stopPropagation()}
                                            onChange={() => void toggleActive(sponsor)}
                                        />
                                    </Group>
                                ),
                            },
                        ]}
                    />
                </div>
            </Stack>

            <SponsorFormModal
                key={formKey}
                opened={formOpen}
                sponsor={editing}
                onClose={() => setFormOpen(false)}
                onSaved={replace}
            />
        </Panel>
    );
}
