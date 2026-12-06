import { useState } from "react";
import { Checkbox, Group, MultiSelect, Radio, Stack, Text, Textarea } from "@mantine/core";
import {
    FORM_MAJORS,
    RESPONDENT_ROLES,
    audienceKindsFor,
    type AudienceKind,
    type FormAudience,
} from "@404-found-us/shared";

const KIND_LABELS: Record<AudienceKind, string> = {
    everyone: "Everyone with an account",
    roles: "Specific roles",
    students: "Students by major and semester",
    advisees: "My advisees",
    ids: "A list of student IDs",
};

const SEMESTERS = Array.from({ length: 12 }, (_, i) => String(i + 1));

function emptyAudience(kind: AudienceKind): FormAudience {
    switch (kind) {
        case "roles":
            return { kind, roles: [] };
        case "students":
            return { kind, majors: [], semesters: [] };
        case "ids":
            return { kind, studentIds: [] };
        default:
            return { kind };
    }
}

export function FormAudienceFields({
    value,
    ownerRole,
    onChange,
    error,
    disabled,
}: {
    value: FormAudience | null;
    ownerRole: string;
    onChange: (audience: FormAudience) => void;
    error?: string;
    disabled?: boolean;
}) {
    // What was typed, so separators are not rewritten while typing.
    const [idText, setIdText] = useState(value?.kind === "ids" ? value.studentIds.join("\n") : "");

    return (
        <Stack gap={12}>
            <Radio.Group
                label="Who can answer"
                value={value?.kind ?? null}
                onChange={(kind) => {
                    onChange(emptyAudience(kind as AudienceKind));
                    setIdText("");
                }}
                error={error}
            >
                <Stack gap={8} mt={8}>
                    {audienceKindsFor(ownerRole).map((kind) => (
                        <Radio
                            key={kind}
                            value={kind}
                            label={KIND_LABELS[kind]}
                            disabled={disabled}
                        />
                    ))}
                </Stack>
            </Radio.Group>

            {value?.kind === "roles" && (
                <Checkbox.Group
                    label="Roles"
                    value={value.roles}
                    onChange={(roles) =>
                        onChange({ kind: "roles", roles: roles as typeof value.roles })
                    }
                >
                    <Group gap={16} mt={8}>
                        {RESPONDENT_ROLES.map((role) => (
                            <Checkbox key={role} value={role} label={role} disabled={disabled} />
                        ))}
                    </Group>
                </Checkbox.Group>
            )}

            {value?.kind === "students" && (
                <Group grow align="flex-start">
                    <MultiSelect
                        label="Majors"
                        placeholder={value.majors.length ? undefined : "Any major"}
                        data={[...FORM_MAJORS]}
                        value={value.majors}
                        onChange={(majors) =>
                            onChange({ ...value, majors: majors as typeof value.majors })
                        }
                        disabled={disabled}
                    />
                    <MultiSelect
                        label="Semesters"
                        placeholder={value.semesters.length ? undefined : "Any semester"}
                        data={SEMESTERS}
                        value={value.semesters.map(String)}
                        onChange={(semesters) =>
                            onChange({ ...value, semesters: semesters.map(Number) })
                        }
                        disabled={disabled}
                    />
                </Group>
            )}

            {value?.kind === "ids" && (
                <Textarea
                    label="Student IDs"
                    description="Separate them with new lines, spaces or commas."
                    autosize
                    minRows={3}
                    maxRows={8}
                    value={idText}
                    onChange={(event) => {
                        const text = event.currentTarget.value;
                        setIdText(text);
                        const studentIds = [...new Set(text.split(/[\s,;]+/).filter(Boolean))];
                        onChange({ kind: "ids", studentIds });
                    }}
                    disabled={disabled}
                />
            )}
            {value?.kind === "ids" && (
                <Text size="xs" c="dimmed">
                    {value.studentIds.length} IDs
                </Text>
            )}
        </Stack>
    );
}
