import {
    Anchor,
    Button,
    Checkbox,
    FileInput,
    Group,
    Input,
    Loader,
    NumberInput,
    Radio,
    Rating,
    Select,
    Stack,
    TagsInput,
    Text,
    TextInput,
    Textarea,
} from "@mantine/core";
import { IconFile, IconUpload, IconX } from "@tabler/icons-react";
import { FILE_EXTENSIONS, type AnswerValue, type FormQuestion } from "@404-found-us/shared";
import { fileUrl } from "../../api/forms.ts";

export function QuestionField({
    question,
    index,
    value,
    error,
    onChange,
    publicId,
    fileNames,
    uploading,
    onUpload,
    readOnlyPreview,
}: {
    question: FormQuestion;
    index: number;
    value: AnswerValue | undefined;
    error?: string;
    onChange: (value: AnswerValue) => void;
    publicId?: string;
    fileNames: Record<string, string>;
    uploading: boolean;
    onUpload: (file: File) => void;
    readOnlyPreview?: boolean;
}) {
    const labelText = question.label.trim() || "Untitled question";
    const common = {
        label: (
            <span className="form-question-label">
                <span className="form-question-number">{index + 1}.</span> {labelText}
            </span>
        ),
        withAsterisk: question.required,
        error,
    };
    const text = typeof value === "string" ? value : "";

    switch (question.type) {
        case "short_text":
        case "date":
            return (
                <TextInput
                    {...common}
                    type={question.type === "date" ? "date" : "text"}
                    placeholder={question.type === "short_text" ? "Your answer" : undefined}
                    value={text}
                    onChange={(event) => onChange(event.currentTarget.value)}
                />
            );
        case "long_text":
            return (
                <Textarea
                    {...common}
                    placeholder="Write your answer…"
                    autosize
                    minRows={3}
                    value={text}
                    onChange={(event) => onChange(event.currentTarget.value)}
                />
            );
        case "number":
            return (
                <NumberInput
                    {...common}
                    placeholder="Enter a number"
                    value={typeof value === "number" ? value : ""}
                    onChange={(next) => onChange(next)}
                />
            );
        case "dropdown":
            return (
                <Select
                    {...common}
                    placeholder="Select an option"
                    data={question.options.filter(Boolean)}
                    value={text || null}
                    onChange={(next) => onChange(next ?? "")}
                    clearable={!question.required}
                />
            );
        case "single_choice":
            return (
                <Radio.Group {...common} value={text} onChange={onChange}>
                    <Stack gap={8} mt={8}>
                        {question.options.map((option, optionIndex) => {
                            const optionLabel = option || `Option ${optionIndex + 1}`;
                            const selected = text === option && option !== "";
                            return (
                                <label
                                    key={`${optionIndex}-${option}`}
                                    className={`form-choice-row${selected ? " is-selected" : ""}`}
                                >
                                    <Radio value={option} label={optionLabel} />
                                </label>
                            );
                        })}
                    </Stack>
                </Radio.Group>
            );
        case "multiple_choice": {
            const selectedValues = Array.isArray(value) ? value : [];
            return (
                <Checkbox.Group {...common} value={selectedValues} onChange={onChange}>
                    <Stack gap={8} mt={8}>
                        {question.options.map((option, optionIndex) => {
                            const optionLabel = option || `Option ${optionIndex + 1}`;
                            const selected = selectedValues.includes(option) && option !== "";
                            return (
                                <label
                                    key={`${optionIndex}-${option}`}
                                    className={`form-choice-row${selected ? " is-selected" : ""}`}
                                >
                                    <Checkbox value={option} label={optionLabel} />
                                </label>
                            );
                        })}
                    </Stack>
                </Checkbox.Group>
            );
        }
        case "file":
            return (
                <Stack gap={8}>
                    <FileInput
                        {...common}
                        leftSection={uploading ? <Loader size={14} /> : <IconUpload size={15} />}
                        placeholder={
                            uploading
                                ? "Uploading file…"
                                : text
                                  ? "Choose a different file"
                                  : "Choose a file to upload"
                        }
                        description="Up to 5 MB · documents, images, text or zip"
                        accept={FILE_EXTENSIONS.map((extension) => `.${extension}`).join(",")}
                        value={null}
                        disabled={uploading || readOnlyPreview}
                        onChange={(file) => file && onUpload(file)}
                    />
                    {text && (
                        <Group gap={8} className="form-uploaded-chip">
                            <IconFile size={15} />
                            {publicId ? (
                                <Anchor
                                    size="sm"
                                    href={fileUrl(publicId, text)}
                                    style={{ flex: 1 }}
                                >
                                    {fileNames[text] ?? "Uploaded file"}
                                </Anchor>
                            ) : (
                                <Text size="sm" style={{ flex: 1 }}>
                                    {fileNames[text] ?? "Uploaded file"}
                                </Text>
                            )}
                            <Button
                                size="compact-xs"
                                variant="subtle"
                                color="gray"
                                leftSection={<IconX size={13} />}
                                onClick={() => onChange("")}
                            >
                                Remove
                            </Button>
                        </Group>
                    )}
                </Stack>
            );
        case "team": {
            const teammates = Array.isArray(value) ? value : [];
            const min = question.teamSize?.min ?? 2;
            const max = question.teamSize?.max ?? 4;
            const totalSize = teammates.length + 1;
            const inRange = totalSize >= min && totalSize <= max;
            return (
                <Stack gap={6}>
                    <TagsInput
                        {...common}
                        description={`Type each teammate's student ID and press Enter. A team has ${min} to ${max} people, including you. Each one has to accept.`}
                        placeholder="e.g. 64-12345"
                        splitChars={[",", " "]}
                        acceptValueOnBlur
                        value={teammates}
                        onChange={onChange}
                    />
                    <Text size="xs" c={inRange ? "teal.7" : "dimmed"}>
                        Team size: {totalSize} of {min}–{max} (including you)
                    </Text>
                </Stack>
            );
        }
        case "rating": {
            const ratingValue = typeof value === "number" ? value : 0;
            return (
                <Input.Wrapper {...common}>
                    <Group gap={12} mt={8} align="center">
                        <Rating size="lg" value={ratingValue} onChange={(next) => onChange(next)} />
                        {ratingValue > 0 && (
                            <>
                                <Text size="sm" fw={600} c="dimmed">
                                    {ratingValue} / 5
                                </Text>
                                {!question.required && (
                                    <Button
                                        size="compact-xs"
                                        variant="subtle"
                                        color="gray"
                                        onClick={() => onChange("")}
                                    >
                                        Clear
                                    </Button>
                                )}
                            </>
                        )}
                    </Group>
                </Input.Wrapper>
            );
        }
    }
}
