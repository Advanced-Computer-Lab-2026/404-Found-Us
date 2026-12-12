import { useState } from "react";
import {
    ActionIcon,
    CopyButton,
    Group,
    Input,
    NumberInput,
    SegmentedControl,
    Textarea,
    Tooltip,
} from "@mantine/core";
import { IconCheck, IconCopy } from "@tabler/icons-react";
import { MAX_CODES, codesProblem, parseCodes, resizeCodes } from "./voucherCodes.ts";
import "./rewards.css";

type Source = "generate" | "paste";

/**
 * A voucher's codes, one per student: generated from a number, or pasted when the
 * sponsor's own website has to accept them. `fill` makes the list take the whole
 * right column of the New voucher page.
 */
export function CodesField({
    onChange,
    fill = false,
}: {
    /** The codes of the option that is showing. */
    onChange: (codes: string[]) => void;
    fill?: boolean;
}) {
    const [source, setSource] = useState<Source>("generate");
    const [generated, setGenerated] = useState<string[]>([]);
    const [pasted, setPasted] = useState("");
    const generating = source === "generate";

    function changeSource(next: Source) {
        setSource(next);
        onChange(next === "generate" ? generated : parseCodes(pasted));
    }

    function changeCount(value: number | string) {
        const count = Math.min(Math.max(Math.floor(Number(value) || 0), 0), MAX_CODES);
        const next = resizeCodes(generated, count);
        setGenerated(next);
        onChange(next);
    }

    const box = {
        autosize: !fill,
        minRows: 4,
        maxRows: fill ? undefined : 10,
        classNames: fill
            ? {
                  root: "reward-fill-root",
                  wrapper: "reward-fill-wrapper",
                  input: "reward-fill-input",
              }
            : undefined,
        styles: { input: { fontFamily: "var(--mantine-font-family-monospace)" } },
    };

    return (
        <div className={fill ? "reward-codes reward-codes-fill" : "reward-codes"}>
            <Group grow align="flex-start">
                <Input.Wrapper label="Codes" required>
                    <SegmentedControl
                        fullWidth
                        value={source}
                        onChange={(value) => changeSource(value as Source)}
                        data={[
                            { value: "generate", label: "Generate" },
                            { value: "paste", label: "Paste" },
                        ]}
                    />
                </Input.Wrapper>
                {generating ? (
                    <NumberInput
                        label="How many"
                        required
                        min={1}
                        max={MAX_CODES}
                        clampBehavior="strict"
                        allowDecimal={false}
                        allowNegative={false}
                        value={generated.length || ""}
                        onChange={changeCount}
                    />
                ) : (
                    // Keeps the switch the same width in both options.
                    <div />
                )}
            </Group>
            {generating && generated.length > 0 && (
                <div className="reward-codes-list">
                    <Textarea
                        {...box}
                        readOnly
                        aria-label="Generated codes"
                        description="Copy these for the sponsor. They aren't shown again."
                        value={generated.join("\n")}
                    />
                    <CopyButton value={generated.join("\n")}>
                        {({ copied, copy }) => (
                            <Tooltip label={copied ? "Copied" : "Copy all"}>
                                <ActionIcon
                                    className="reward-codes-copy"
                                    variant="light"
                                    size="lg"
                                    color={copied ? "green" : undefined}
                                    aria-label="Copy all codes"
                                    onClick={copy}
                                >
                                    {copied ? <IconCheck size={18} /> : <IconCopy size={18} />}
                                </ActionIcon>
                            </Tooltip>
                        )}
                    </CopyButton>
                </div>
            )}
            {!generating && (
                <Textarea
                    {...box}
                    aria-label="The sponsor's codes"
                    description="One code per line"
                    placeholder={"ACME-7K2Q\nACME-9PL4\n…"}
                    value={pasted}
                    onChange={(event) => {
                        setPasted(event.currentTarget.value);
                        onChange(parseCodes(event.currentTarget.value));
                    }}
                    error={pasted.trim() ? codesProblem(parseCodes(pasted)) : null}
                />
            )}
        </div>
    );
}
