import type { ReactNode } from "react";
import {
    Box,
    Group,
    SimpleGrid,
    Skeleton,
    Stack,
    Text,
    ThemeIcon,
    UnstyledButton,
} from "@mantine/core";
import { IconCalendarDue } from "@tabler/icons-react";
import { daysUntil, formatDate } from "../../utils/format.ts";

/** Titles kept in front of the first name: "Dr. Mervat", not just "Dr.". */
const TITLES = /^(dr|prof|eng|mr|mrs|ms)\.?$/i;

/** The name a greeting uses: the first name, with a title such as "Dr." kept in front. */
function greetingName(fullName: string | undefined): string | undefined {
    const words = fullName?.trim().split(/\s+/).filter(Boolean) ?? [];
    if (words.length === 0) return undefined;
    if (TITLES.test(words[0]!) && words[1]) return `${words[0]} ${words[1]}`;
    return words[0];
}

/**
 * The top of a staff home page: "Hello, {name}", and, when one is given, a
 * deadline on the same line, set apart so it is seen first.
 */
export function HomeGreeting({
    name,
    deadline,
}: {
    name: string | undefined;
    deadline?: { label: string; date: string } | null;
}) {
    const firstName = greetingName(name);
    return (
        <Group justify="space-between" align="center" gap={16} wrap="wrap">
            <Text component="h2" fz={26} fw={700} lh={1.25}>
                Hello{firstName ? `, ${firstName}` : ""} !
            </Text>
            {deadline && <DeadlineCallout {...deadline} />}
        </Group>
    );
}

/**
 * A deadline as one framed line, no taller than the greeting: what it is, the
 * date, and how many days are left. Orange when three days or fewer remain, red once it has passed.
 */
export function DeadlineCallout({ label, date }: { label: string; date: string }) {
    const days = daysUntil(date);
    const tone =
        days === null ? "gray" : days < 0 ? "red" : days <= 3 ? "orange" : "brand";
    const left =
        days === null
            ? null
            : days < 0
              ? "Passed"
              : days === 0
                ? "Today"
                : `${days} day${days === 1 ? "" : "s"} left`;
    return (
        <Group
            gap={10}
            wrap="nowrap"
            px={14}
            py={5}
            style={{
                border: `1px solid var(--mantine-color-${tone}-3)`,
                borderRadius: "var(--mantine-radius-lg)",
                background: `var(--mantine-color-${tone}-0)`,
            }}
        >
            <ThemeIcon size={24} radius="sm" variant="light" color={tone} aria-hidden>
                <IconCalendarDue size={15} />
            </ThemeIcon>
            <Text fz="sm" c="dimmed" fw={600}>
                {label}
            </Text>
            <Text fz="sm" fw={700}>
                {formatDate(date)}
                {left && (
                    <Text span inherit c={`${tone}.8`}>
                        {" "}
                        · {left}
                    </Text>
                )}
            </Text>
        </Group>
    );
}

export interface HomeStat {
    key: string;
    label: string;
    value: number | null | undefined;
    /** When set, the figure is a button (for example a filter, or a link). */
    onClick?: () => void;
    selected?: boolean;
}

/**
 * A few figures in one card with thin dividers: the number large, its label
 * under it. The card is drawn by its border on the page's own background, not
 * filled white, so it frames the figures without competing with the white
 * table or list below it.
 */
export function HomeStatStrip({ stats, loading }: { stats: HomeStat[]; loading: boolean }) {
    return (
        <SimpleGrid
            cols={stats.length}
            spacing={0}
            px={24}
            py={18}
            style={{
                border: "1px solid var(--mantine-color-gray-3)",
                borderRadius: "var(--mantine-radius-lg)",
                background: "transparent",
            }}
        >
            {stats.map((stat, index) => {
                const content = (
                    <Stack gap={2}>
                        {loading ? (
                            <Skeleton h={28} w={56} radius="sm" />
                        ) : (
                            <Text
                                fz={24}
                                fw={700}
                                lh={1.2}
                                c={stat.selected ? "brand.7" : undefined}
                                style={{ fontVariantNumeric: "tabular-nums" }}
                            >
                                {stat.value == null ? "—" : stat.value.toLocaleString("en-US")}
                            </Text>
                        )}
                        <Text
                            fz="sm"
                            c={stat.selected ? "brand.7" : "dimmed"}
                            fw={stat.selected ? 600 : undefined}
                        >
                            {stat.label}
                        </Text>
                    </Stack>
                );
                return (
                    <Box
                        key={stat.key}
                        pl={index === 0 ? 0 : 24}
                        pr={24}
                        style={
                            index === 0
                                ? undefined
                                : { borderLeft: "1px solid var(--mantine-color-gray-3)" }
                        }
                    >
                        {stat.onClick ? (
                            <UnstyledButton
                                onClick={stat.onClick}
                                aria-pressed={stat.selected}
                                className="home-stat-button"
                            >
                                {content}
                            </UnstyledButton>
                        ) : (
                            content
                        )}
                    </Box>
                );
            })}
        </SimpleGrid>
    );
}

/** A section heading with an optional link at its end, and an optional line under it. */
export function HomeSectionTitle({
    children,
    link,
    note,
}: {
    children: ReactNode;
    link?: ReactNode;
    note?: string;
}) {
    return (
        <Box mb={12}>
            <Group justify="space-between" align="baseline">
                <Text component="h3" fz="lg" fw={700}>
                    {children}
                </Text>
                {link}
            </Group>
            {note && (
                <Text fz="sm" c="dimmed">
                    {note}
                </Text>
            )}
        </Box>
    );
}
