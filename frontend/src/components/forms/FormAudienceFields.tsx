import { useState } from "react";
import { Checkbox, Group, Radio, Stack, Text, Textarea } from "@mantine/core";
import {
    RESPONDENT_ROLES,
    audienceKindsFor,
    type AudienceKind,
    type FormAudience,
} from "@404-found-us/shared";
import { StudentFilterBuilder } from "./StudentFilterBuilder.tsx";

const KIND_LABELS: Record<AudienceKind, string> = {
    everyone: "Everyone with an account",
    roles: "Specific roles",
    students: "Students, with filters",
    ids: "A list of student IDs",
};

function emptyAudience(kind: AudienceKind): FormAudience {
    switch (kind) {
        case "roles":
            return { kind, roles: [] };
        case "students":
            return { kind, filters: [] };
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
    errors,
    disabled,
}: {
    value: FormAudience | null;
    ownerRole: string;
    onChange: (audience: FormAudience) => void;
    /** Keyed by the schema's issue path. */
    errors: Record<string, string>;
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
                error={errors.audience ?? errors["audience.roles"] ?? errors["audience.studentIds"]}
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
                <StudentFilterBuilder
                    filters={value.filters}
                    isAdvisor={ownerRole === "Advisor"}
                    onChange={(filters) => onChange({ kind: "students", filters })}
                    errors={errors}
                    disabled={disabled}
                />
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
