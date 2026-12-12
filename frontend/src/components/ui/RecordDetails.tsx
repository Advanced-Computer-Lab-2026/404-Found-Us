import type { ReactNode } from "react";
import { ActionIcon, CopyButton, Text, Tooltip } from "@mantine/core";
import { IconCheck, IconCopy, IconReceipt } from "@tabler/icons-react";
import "./recordDetails.css";

export function DetailGrid({
    children,
    cols,
}: {
    children: ReactNode;
    /** Three fields to a row, for a wide card; two when left out. */
    cols?: 3;
}) {
    return (
        <dl className="record-detail-grid" data-cols={cols}>
            {children}
        </dl>
    );
}

export function DetailField({
    label,
    children,
    full = false,
    mono = false,
    color,
}: {
    label: string;
    children: ReactNode;
    full?: boolean;
    mono?: boolean;
    color?: string;
}) {
    return (
        <div className="record-detail-field" data-full={full || undefined}>
            <Text component="dt" size="xs" c="dimmed">
                {label}
            </Text>
            <Text component="dd" size="sm" c={color} ff={mono ? "monospace" : undefined}>
                {children}
            </Text>
        </div>
    );
}

export function DetailSection({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="record-detail-section" aria-label={title}>
            <Text component="h3" size="sm" fw={600} mb={12}>
                {title}
            </Text>
            {children}
        </section>
    );
}

export function RecordSummary({
    label,
    value,
    subtitle,
    status,
}: {
    label: string;
    value: string;
    subtitle?: string;
    status: ReactNode;
}) {
    return (
        <div className="record-summary">
            <span className="record-summary-icon" aria-hidden="true">
                <IconReceipt size={24} stroke={1.5} />
            </span>
            <div className="record-summary-value">
                <Text size="xs" c="dimmed">
                    {label}
                </Text>
                <Text className="record-summary-amount" fw={700}>
                    {value}
                </Text>
                {subtitle && (
                    <Text size="xs" c="dimmed">
                        {subtitle}
                    </Text>
                )}
            </div>
            <div className="record-summary-status">{status}</div>
        </div>
    );
}

export function RecordReference({ label, value }: { label: string; value: string }) {
    return (
        <div className="record-reference">
            <Text component="dt" size="xs" c="dimmed">
                {label}
            </Text>
            <div className="record-reference-value">
                <Text component="dd" size="xs" ff="monospace">
                    {value}
                </Text>
                <CopyButton value={value}>
                    {({ copied, copy }) => (
                        <Tooltip label={copied ? "Copied" : `Copy ${label.toLowerCase()}`}>
                            <ActionIcon
                                size="sm"
                                variant="subtle"
                                color={copied ? "green" : "gray"}
                                aria-label={`Copy ${label.toLowerCase()}`}
                                onClick={copy}
                            >
                                {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
                            </ActionIcon>
                        </Tooltip>
                    )}
                </CopyButton>
            </div>
        </div>
    );
}
