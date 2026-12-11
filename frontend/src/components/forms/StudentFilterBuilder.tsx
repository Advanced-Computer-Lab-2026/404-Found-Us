import {
    ActionIcon,
    Button,
    Group,
    Menu,
    MultiSelect,
    NumberInput,
    Select,
    Stack,
    Text,
} from "@mantine/core";
import { IconPlus, IconX } from "@tabler/icons-react";
import {
    ACADEMIC_STANDINGS,
    FORM_MAJORS,
    STUDENT_TYPES,
    type StudentFilter,
    type StudentFilterField,
} from "@404-found-us/shared";
import { listCourses } from "../../api/courses.ts";
import { useLoad } from "../../hooks/useLoad.ts";

const FIELD_LABELS: Record<StudentFilterField, string> = {
    course: "Course",
    major: "Major",
    studentType: "Advising or not",
    semester: "Semester",
    gpa: "GPA",
    standing: "Academic standing",
    myAdvisees: "My advisees",
};

const SEMESTERS = Array.from({ length: 12 }, (_, i) => String(i + 1));
const TYPE_NAMES = { Normal: "Normal students", Advising: "Advising students" };

function emptyFilter(field: StudentFilterField): StudentFilter {
    switch (field) {
        case "course":
            return { field, status: "taking", courseIds: [] };
        case "gpa":
        case "myAdvisees":
            return { field };
        default:
            return { field, values: [] };
    }
}

export function StudentFilterBuilder({
    filters,
    isAdvisor,
    onChange,
    errors,
    disabled,
}: {
    filters: StudentFilter[];
    isAdvisor: boolean;
    onChange: (filters: StudentFilter[]) => void;
    errors: Record<string, string>;
    disabled?: boolean;
}) {
    const courses = useLoad(() => listCourses(), "", { fallback: "Failed to load courses." });
    const courseOptions = (courses.data ?? []).map((course) => ({
        value: course._id,
        label: `${course.courseCode} ${course.courseName}`,
    }));
    const fields = (Object.keys(FIELD_LABELS) as StudentFilterField[]).filter(
        (field) => field !== "myAdvisees" || isAdvisor,
    );

    const change = (index: number, filter: StudentFilter) =>
        onChange(filters.map((current, i) => (i === index ? filter : current)));

    function controls(filter: StudentFilter, index: number) {
        const error = (key: string) => errors[`audience.filters.${index}.${key}`];
        const shared = { disabled, error: error("values"), style: { flex: 1 } };
        switch (filter.field) {
            case "course":
                return (
                    <>
                        <Select
                            aria-label="Course condition"
                            w={150}
                            data={[
                                { value: "taking", label: "Taking now" },
                                { value: "completed", label: "Completed" },
                                { value: "failed", label: "Failed" },
                            ]}
                            value={filter.status}
                            allowDeselect={false}
                            disabled={disabled}
                            onChange={(status) =>
                                change(index, {
                                    ...filter,
                                    status: status as typeof filter.status,
                                })
                            }
                        />
                        <MultiSelect
                            aria-label="Courses"
                            placeholder={
                                filter.courseIds.length ? undefined : "Any of these courses"
                            }
                            searchable
                            data={courseOptions}
                            value={filter.courseIds}
                            onChange={(courseIds) => change(index, { ...filter, courseIds })}
                            disabled={disabled}
                            error={error("courseIds") ?? courses.error}
                            style={{ flex: 1 }}
                        />
                    </>
                );
            case "major":
                return (
                    <MultiSelect
                        {...shared}
                        aria-label="Majors"
                        data={[...FORM_MAJORS]}
                        value={filter.values}
                        onChange={(values) =>
                            change(index, { ...filter, values: values as typeof filter.values })
                        }
                    />
                );
            case "studentType":
                return (
                    <MultiSelect
                        {...shared}
                        aria-label="Student types"
                        data={STUDENT_TYPES.map((type) => ({
                            value: type,
                            label: TYPE_NAMES[type],
                        }))}
                        value={filter.values}
                        onChange={(values) =>
                            change(index, { ...filter, values: values as typeof filter.values })
                        }
                    />
                );
            case "semester":
                return (
                    <MultiSelect
                        {...shared}
                        aria-label="Semesters"
                        data={SEMESTERS}
                        value={filter.values.map(String)}
                        onChange={(values) =>
                            change(index, { ...filter, values: values.map(Number) })
                        }
                    />
                );
            case "standing":
                return (
                    <MultiSelect
                        {...shared}
                        aria-label="Standings"
                        data={[...ACADEMIC_STANDINGS]}
                        value={filter.values}
                        onChange={(values) =>
                            change(index, { ...filter, values: values as typeof filter.values })
                        }
                    />
                );
            case "gpa":
                return (
                    <Group grow align="flex-start" style={{ flex: 1 }}>
                        {(["min", "max"] as const).map((bound) => (
                            <NumberInput
                                key={bound}
                                aria-label={bound === "min" ? "GPA from" : "GPA to"}
                                placeholder={bound === "min" ? "From (0.7 is best)" : "To (5)"}
                                min={0.7}
                                max={5}
                                step={0.1}
                                decimalScale={2}
                                value={filter[bound] ?? ""}
                                onChange={(value) =>
                                    change(index, {
                                        ...filter,
                                        [bound]: value === "" ? undefined : Number(value),
                                    })
                                }
                                error={error(bound)}
                                disabled={disabled}
                            />
                        ))}
                    </Group>
                );
            case "myAdvisees":
                return (
                    <Text size="sm" c="dimmed" style={{ flex: 1 }}>
                        Only students you advise
                    </Text>
                );
        }
    }

    return (
        <Stack gap={10}>
            {filters.length === 0 && (
                <Text size="sm" c="dimmed">
                    All students. Add a filter to narrow it down.
                </Text>
            )}
            {filters.map((filter, index) => (
                <Group key={index} align="flex-start" wrap="nowrap">
                    <Text size="sm" fw={500} w={130} mt={8}>
                        {FIELD_LABELS[filter.field]}
                    </Text>
                    {controls(filter, index)}
                    <ActionIcon
                        variant="subtle"
                        color="gray"
                        mt={6}
                        aria-label={`Remove ${FIELD_LABELS[filter.field]} filter`}
                        disabled={disabled}
                        onClick={() => onChange(filters.filter((_, i) => i !== index))}
                    >
                        <IconX size={16} />
                    </ActionIcon>
                </Group>
            ))}
            {filters.length > 1 && (
                <Text size="xs" c="dimmed">
                    Students must match all filters.
                </Text>
            )}
            <Menu position="bottom-start">
                <Menu.Target>
                    <Button
                        variant="light"
                        size="compact-sm"
                        w="fit-content"
                        leftSection={<IconPlus size={14} />}
                        disabled={disabled || filters.length >= 20}
                    >
                        Add filter
                    </Button>
                </Menu.Target>
                <Menu.Dropdown>
                    {fields.map((field) => (
                        <Menu.Item
                            key={field}
                            onClick={() => onChange([...filters, emptyFilter(field)])}
                        >
                            {FIELD_LABELS[field]}
                        </Menu.Item>
                    ))}
                </Menu.Dropdown>
            </Menu>
        </Stack>
    );
}
