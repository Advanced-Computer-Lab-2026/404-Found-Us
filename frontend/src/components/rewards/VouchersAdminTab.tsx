import { useEffect, useMemo, useState } from "react";
import {
    ActionIcon,
    Alert,
    Button,
    Group,
    Modal,
    NumberInput,
    Select,
    Stack,
    Switch,
    Text,
    TextInput,
    Textarea,
    Tooltip,
} from "@mantine/core";
import { IconAlertCircle, IconPlus } from "@tabler/icons-react";
import { useNavigate } from "react-router";
import { DateTimeField } from "./DateTimeField.tsx";
import "./rewards.css";
import {
    addVoucherCodes,
    createVoucher,
    listAdminVouchers,
    listSponsors,
    updateVoucher,
    type Sponsor,
    type Voucher,
} from "../../api/rewards.ts";
import { DataTable } from "../ui/DataTable.tsx";
import { FilterBar } from "../ui/FilterBar.tsx";
import { StatusBadge } from "../ui/StatusBadge.tsx";
import { Panel } from "../ui/index.tsx";
import { errorMessage } from "../../utils/errors.ts";
import { showError, showInfo, showSuccess } from "../../utils/feedback.ts";
import { formatDate } from "../../utils/format.ts";
import { fromLocalInput, toLocalInput } from "./dates.ts";

// Limits from the backend's zod schema.
const MAX_CODES = 1000;
const MAX_CODE_CHARS = 200;

/** One code per line; blank lines ignored. */
function parseCodes(text: string): string[] {
    return text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
}

/** The first thing wrong with a list of codes, matching the server's rules. */
function codesProblem(codes: string[]): string | null {
    if (codes.length === 0) return "Add at least one code";
    if (codes.length > MAX_CODES) return `At most ${MAX_CODES} codes at a time`;
    const long = codes.find((code) => code.length > MAX_CODE_CHARS);
    if (long) return `"${long.slice(0, 20)}…" is longer than ${MAX_CODE_CHARS} characters`;
    const seen = new Set<string>();
    for (const code of codes) {
        if (seen.has(code)) return `"${code}" is listed twice`;
        seen.add(code);
    }
    return null;
}

const VOUCHER_STATES = [
    { value: "active", label: "Available" },
    { value: "rejected", label: "Sold out" },
    { value: "expired", label: "Expired" },
    { value: "inactive", label: "Inactive" },
];

/** Where a voucher stands for students right now. */
function voucherState(voucher: Voucher, now = Date.now()) {
    if (!voucher.isActive) return { status: "inactive", label: "Inactive" };
    if (voucher.expiresAt && new Date(voucher.expiresAt).getTime() <= now) {
        return { status: "expired", label: "Expired" };
    }
    if (voucher.stock === 0) return { status: "rejected", label: "Sold out" };
    return { status: "active", label: "Available" };
}

/** The codes box. `fill` makes it take the whole right column of the New voucher page. */
function CodesField({
    value,
    onChange,
    fill = false,
}: {
    value: string;
    onChange: (value: string) => void;
    fill?: boolean;
}) {
    const codes = parseCodes(value);
    const problem = value.trim() ? codesProblem(codes) : null;
    return (
        <Textarea
            label={`Codes (${codes.length})`}
            required
            description="One code per line"
            placeholder={"ACME-7K2Q\nACME-9PL4\n…"}
            autosize={!fill}
            minRows={4}
            maxRows={fill ? undefined : 10}
            value={value}
            onChange={(event) => onChange(event.currentTarget.value)}
            error={problem}
            classNames={
                fill
                    ? {
                          root: "reward-fill-root",
                          wrapper: "reward-fill-wrapper",
                          input: "reward-fill-input",
                      }
                    : undefined
            }
            styles={{ input: { fontFamily: "var(--mantine-font-family-monospace)" } }}
        />
    );
}

/**
 * The voucher form. Creating (`voucher` null) happens on its own page,
 * RewardsNewVoucherPage, with the codes on the right; editing in a modal.
 * Codes are added to an existing voucher from its row, not here.
 */
export function VoucherForm({
    voucher,
    sponsors,
    onCancel,
    onSaved,
    onAddCodes,
}: {
    voucher: Voucher | null;
    sponsors: Sponsor[];
    onCancel: () => void;
    onSaved: (voucher: Voucher) => void;
    /** Editing only: opens Add codes for this voucher. */
    onAddCodes?: () => void;
}) {
    const editing = voucher !== null;
    // The parent mounts this with a new key each time it opens.
    const [sponsor, setSponsor] = useState<string | null>(voucher?.sponsor ?? null);
    const [title, setTitle] = useState(voucher?.title ?? "");
    const [description, setDescription] = useState(voucher?.description ?? "");
    const [costPoints, setCostPoints] = useState<number | string>(voucher?.costPoints ?? 100);
    const [expiresAt, setExpiresAt] = useState(toLocalInput(voucher?.expiresAt ?? null));
    const [codesText, setCodesText] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Save stays disabled while anything is missing; the asterisks show what.
    const blocker = (() => {
        if (!editing && !sponsor) return "Choose a sponsor";
        if (!title.trim()) return "Give the voucher a title";
        if (typeof costPoints !== "number" || !Number.isInteger(costPoints) || costPoints < 1) {
            return "The cost must be a whole number of at least 1 point";
        }
        if (!editing) return codesProblem(parseCodes(codesText));
        return null;
    })();

    async function save() {
        setSaving(true);
        setError(null);
        try {
            const saved = voucher
                ? await updateVoucher(voucher.id, {
                      title: title.trim(),
                      description: description.trim(),
                      costPoints: costPoints as number,
                      expiresAt: fromLocalInput(expiresAt),
                  })
                : await createVoucher({
                      sponsor: sponsor!,
                      title: title.trim(),
                      ...(description.trim() ? { description: description.trim() } : {}),
                      costPoints: costPoints as number,
                      codes: parseCodes(codesText),
                      ...(expiresAt ? { expiresAt: fromLocalInput(expiresAt)! } : {}),
                  });
            showSuccess(editing ? "Voucher updated" : "Voucher created", saved.title);
            onSaved(saved);
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setSaving(false);
        }
    }

    const titleField = (
        <TextInput
            label="Title"
            required
            maxLength={200}
            placeholder="e.g. 20% off any course"
            value={title}
            onChange={(event) => setTitle(event.currentTarget.value)}
        />
    );
    const descriptionField = (
        <Textarea
            label="Description"
            autosize
            minRows={2}
            maxLength={2000}
            value={description}
            onChange={(event) => setDescription(event.currentTarget.value)}
        />
    );
    const costField = (
        <NumberInput
            label="Cost in points"
            required
            min={1}
            allowDecimal={false}
            allowNegative={false}
            value={costPoints}
            onChange={setCostPoints}
        />
    );
    const expiresField = (
        <DateTimeField
            label="Expires"
            value={expiresAt}
            onChange={setExpiresAt}
            defaultTime="23:59"
        />
    );
    const footer = (
        <>
            {error && (
                <Alert color="red" icon={<IconAlertCircle size={18} />}>
                    {error}
                </Alert>
            )}
            <Group justify="flex-end" gap="sm">
                <Button variant="default" onClick={onCancel}>
                    Cancel
                </Button>
                <Button
                    loading={saving}
                    disabled={Boolean(blocker) || saving}
                    onClick={() => void save()}
                >
                    {editing ? "Save changes" : "Create voucher"}
                </Button>
            </Group>
        </>
    );

    if (editing) {
        // The sponsor is fixed once a voucher exists; codes are added from the row.
        return (
            <Stack gap="md">
                <dl className="reward-facts">
                    <div>
                        <dt>Sponsor</dt>
                        <dd>
                            {sponsors.find((entry) => entry.id === voucher.sponsor)?.name ??
                                "Unknown"}
                        </dd>
                    </div>
                    <div>
                        <dt>Codes left</dt>
                        <dd>
                            {voucher.stock}
                            {onAddCodes && (
                                <Button
                                    variant="subtle"
                                    size="compact-xs"
                                    ml={8}
                                    leftSection={<IconPlus size={12} />}
                                    onClick={onAddCodes}
                                >
                                    Add codes
                                </Button>
                            )}
                        </dd>
                    </div>
                </dl>
                {titleField}
                {descriptionField}
                {costField}
                {expiresField}
                {footer}
            </Stack>
        );
    }

    // On the New voucher page: details on the left, the codes on the right.
    return (
        <Stack gap="md">
            <div className="reward-form-columns">
                <Stack gap="sm">
                    <Select
                        label="Sponsor"
                        required
                        searchable
                        data={sponsors.map((entry) => ({
                            value: entry.id,
                            label: entry.isActive ? entry.name : `${entry.name} (inactive)`,
                        }))}
                        value={sponsor}
                        onChange={setSponsor}
                        nothingFoundMessage="No sponsor with that name"
                        placeholder={sponsors.length ? "Choose a sponsor" : "Add a sponsor first"}
                    />
                    {titleField}
                    {descriptionField}
                    {costField}
                    {expiresField}
                </Stack>
                <div className="reward-form-side">
                    <CodesField value={codesText} onChange={setCodesText} fill />
                </div>
            </div>
            <div className="reward-form-footer">{footer}</div>
        </Stack>
    );
}

function AddCodesModal({
    voucher,
    onClose,
    onSaved,
}: {
    voucher: Voucher;
    onClose: () => void;
    onSaved: (voucher: Voucher) => void;
}) {
    const [codesText, setCodesText] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const codes = parseCodes(codesText);
    const problem = codesProblem(codes);

    async function save() {
        setSaving(true);
        setError(null);
        try {
            const saved = await addVoucherCodes(voucher.id, codes);
            showSuccess(
                `${codes.length} code${codes.length === 1 ? "" : "s"} added`,
                `${saved.title} now has ${saved.stock} left.`,
            );
            onSaved(saved);
            onClose();
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setSaving(false);
        }
    }

    return (
        <Modal opened onClose={onClose} title={`Add codes · ${voucher.title}`}>
            <Stack gap="md">
                <dl className="reward-facts">
                    <div>
                        <dt>Codes left now</dt>
                        <dd>{voucher.stock}</dd>
                    </div>
                </dl>
                <CodesField value={codesText} onChange={setCodesText} />
                {error && (
                    <Alert color="red" icon={<IconAlertCircle size={18} />}>
                        {error}
                    </Alert>
                )}
                <Group justify="flex-end">
                    <Button variant="default" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button
                        loading={saving}
                        disabled={Boolean(problem)}
                        onClick={() => void save()}
                    >
                        Add {codes.length || ""} code{codes.length === 1 ? "" : "s"}
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
}

export function VouchersAdminTab() {
    const navigate = useNavigate();
    const [vouchers, setVouchers] = useState<Voucher[] | null>(null);
    const [sponsors, setSponsors] = useState<Sponsor[]>([]);
    const [error, setError] = useState<string | null>(null);
    // Which modal is open; a new key per opening so its fields start fresh.
    const [modal, setModal] = useState<
        { kind: "form"; voucher: Voucher } | { kind: "codes"; voucher: Voucher } | null
    >(null);
    const [modalKey, setModalKey] = useState(0);
    const [toggling, setToggling] = useState<string | null>(null);
    const [reload, setReload] = useState(0);
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState<string | null>(null);
    const [sponsorFilter, setSponsorFilter] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        Promise.all([listAdminVouchers(), listSponsors()])
            .then(([voucherList, sponsorList]) => {
                if (cancelled) return;
                setVouchers(voucherList);
                setSponsors(sponsorList);
                setError(null);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, [reload]);

    const sponsorById = useMemo(
        () => new Map(sponsors.map((sponsor) => [sponsor.id, sponsor])),
        [sponsors],
    );

    // Every voucher is loaded at once, so search and filters run here.
    const visible = useMemo(() => {
        if (!vouchers) return null;
        const needle = search.trim().toLowerCase();
        return vouchers.filter((voucher) => {
            if (statusFilter && voucherState(voucher).status !== statusFilter) return false;
            if (sponsorFilter && voucher.sponsor !== sponsorFilter) return false;
            if (!needle) return true;
            const sponsorName = sponsorById.get(voucher.sponsor)?.name ?? "";
            return `${voucher.title} ${sponsorName}`.toLowerCase().includes(needle);
        });
    }, [vouchers, search, statusFilter, sponsorFilter, sponsorById]);
    const filtered = search.trim() !== "" || statusFilter !== null || sponsorFilter !== null;

    function open(next: NonNullable<typeof modal>) {
        setModalKey((count) => count + 1);
        setModal(next);
    }

    function replace(saved: Voucher) {
        setVouchers((current) => {
            if (!current) return [saved];
            return current.some((entry) => entry.id === saved.id)
                ? current.map((entry) => (entry.id === saved.id ? saved : entry))
                : [saved, ...current];
        });
    }

    async function toggleActive(voucher: Voucher) {
        setToggling(voucher.id);
        try {
            replace(await updateVoucher(voucher.id, { isActive: !voucher.isActive }));
        } catch (err) {
            showError("Could not update the voucher", errorMessage(err));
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
                    searchPlaceholder="Search by voucher or sponsor"
                    active={filtered}
                    onClear={() => {
                        setSearch("");
                        setStatusFilter(null);
                        setSponsorFilter(null);
                    }}
                    actions={
                        <Tooltip label="New voucher">
                            <ActionIcon
                                variant="filled"
                                size="input-sm"
                                aria-label="New voucher"
                                disabled={vouchers !== null && sponsors.length === 0}
                                onClick={() => navigate("/rewards-admin/vouchers/new")}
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
                        data={VOUCHER_STATES}
                        onChange={setStatusFilter}
                    />
                    <Select
                        label="Sponsor"
                        placeholder="All sponsors"
                        clearable
                        searchable
                        value={sponsorFilter}
                        data={sponsors.map((sponsor) => ({
                            value: sponsor.id,
                            label: sponsor.name,
                        }))}
                        onChange={setSponsorFilter}
                    />
                </FilterBar>
                <div className="reward-table">
                    <DataTable<Voucher>
                        rows={visible}
                        rowKey={(voucher) => voucher.id}
                        error={error}
                        onRetry={() => {
                            setError(null);
                            setVouchers(null);
                            setReload((count) => count + 1);
                        }}
                        noun="voucher"
                        pageSize={10}
                        minWidth={820}
                        // Only an active voucher can be edited; turn it on with its switch first.
                        onRowClick={(voucher) =>
                            voucher.isActive
                                ? open({ kind: "form", voucher })
                                : showInfo("This voucher is off", "Turn it on to edit it.")
                        }
                        rowLabel={(voucher) =>
                            voucher.isActive ? `Edit ${voucher.title}` : `${voucher.title} is off`
                        }
                        empty={
                            filtered
                                ? { title: "No vouchers match", text: "Try other filters." }
                                : {
                                      title: "No vouchers yet",
                                      text:
                                          sponsors.length === 0
                                              ? "Add a sponsor in the Sponsors tab, then create its vouchers here."
                                              : "Create a voucher with the codes a sponsor gave you.",
                                  }
                        }
                        columns={[
                            {
                                key: "title",
                                header: "Voucher",
                                align: "left",
                                width: "26%",
                                sort: (voucher) => voucher.title,
                                render: (voucher) => (
                                    <Text fz="sm" fw={600}>
                                        {voucher.title}
                                    </Text>
                                ),
                            },
                            {
                                key: "sponsor",
                                header: "Sponsor",
                                width: "18%",
                                sort: (voucher) => sponsorById.get(voucher.sponsor)?.name ?? "",
                                render: (voucher) => (
                                    <Text fz="sm">
                                        {sponsorById.get(voucher.sponsor)?.name ??
                                            "Unknown sponsor"}
                                    </Text>
                                ),
                            },
                            {
                                key: "cost",
                                header: "Cost",
                                width: "10%",
                                nowrap: true,
                                sort: (voucher) => voucher.costPoints,
                                render: (voucher) => (
                                    <Text fz="sm" fw={600}>
                                        {voucher.costPoints} pts
                                    </Text>
                                ),
                            },
                            {
                                key: "stock",
                                header: "Codes left",
                                width: "11%",
                                nowrap: true,
                                sort: (voucher) => voucher.stock,
                                render: (voucher) => (
                                    <Text fz="sm" c={voucher.stock === 0 ? "red.7" : undefined}>
                                        {voucher.stock}
                                    </Text>
                                ),
                            },
                            {
                                key: "expires",
                                header: "Expires",
                                width: "13%",
                                nowrap: true,
                                sort: (voucher) => voucher.expiresAt ?? "",
                                render: (voucher) => (
                                    <Text fz="sm" c="dimmed">
                                        {voucher.expiresAt
                                            ? formatDate(voucher.expiresAt)
                                            : "No expiry"}
                                    </Text>
                                ),
                            },
                            {
                                key: "status",
                                header: "Status",
                                width: "12%",
                                sort: (voucher) => voucherState(voucher).label,
                                render: (voucher) => {
                                    const state = voucherState(voucher);
                                    return (
                                        <StatusBadge status={state.status} label={state.label} />
                                    );
                                },
                            },
                            {
                                key: "active",
                                header: "Active",
                                width: "10%",
                                render: (voucher) => (
                                    // A Switch is a block, so a Group centres it like the other cells.
                                    <Group justify="center">
                                        <Switch
                                            aria-label={`${voucher.isActive ? "Deactivate" : "Activate"} ${voucher.title}`}
                                            checked={voucher.isActive}
                                            disabled={toggling === voucher.id}
                                            onClick={(event) => event.stopPropagation()}
                                            onChange={() => void toggleActive(voucher)}
                                        />
                                    </Group>
                                ),
                            },
                        ]}
                    />
                </div>
            </Stack>

            {modal?.kind === "form" && (
                <Modal opened onClose={() => setModal(null)} title="Edit voucher" size="md">
                    <VoucherForm
                        key={modalKey}
                        voucher={modal.voucher}
                        sponsors={sponsors}
                        onCancel={() => setModal(null)}
                        // Codes are added in their own window, opened from here.
                        onAddCodes={() => open({ kind: "codes", voucher: modal.voucher })}
                        onSaved={(saved) => {
                            replace(saved);
                            setModal(null);
                        }}
                    />
                </Modal>
            )}
            {modal?.kind === "codes" && (
                <AddCodesModal
                    key={modalKey}
                    voucher={modal.voucher}
                    onClose={() => setModal(null)}
                    onSaved={replace}
                />
            )}
        </Panel>
    );
}
