import { Link } from "react-router";
import {
    IconArrowRight,
    IconChevronDown,
    IconStar,
    IconUpload,
    IconUsers,
} from "@tabler/icons-react";
import type { FormQuestion } from "@404-found-us/shared";
import type { Form } from "../../api/forms.ts";
import gucLogo from "../../assets/guc-logo.png";
import { formatDateTime } from "../../utils/format.ts";
import { Paged } from "../ui/Paged.tsx";
import { StatusBadge } from "../ui/StatusBadge.tsx";

/** A small, non-interactive rendering of the actual question, without responses. */
function QuestionPreview({ question }: { question: FormQuestion }) {
    if (question.type === "single_choice" || question.type === "multiple_choice") {
        return (
            <div className="form-preview-options">
                {question.options.slice(0, 2).map((option, index) => (
                    <div key={index}>
                        <span
                            className={question.type === "multiple_choice" ? "is-checkbox" : ""}
                        />
                        <span>{option}</span>
                    </div>
                ))}
            </div>
        );
    }
    if (question.type === "rating") {
        return (
            <div className="form-preview-rating">
                {Array.from({ length: 5 }, (_, i) => (
                    <IconStar key={i} size={12} />
                ))}
            </div>
        );
    }
    return (
        <div className={`form-preview-answer${question.type === "long_text" ? " is-long" : ""}`}>
            {question.type === "dropdown" && (
                <>
                    Select an option
                    <IconChevronDown size={10} />
                </>
            )}
            {question.type === "file" && (
                <>
                    <IconUpload size={10} /> File upload
                </>
            )}
            {question.type === "team" && (
                <>
                    <IconUsers size={10} /> Team members
                </>
            )}
            {question.type === "date" && "Date"}
            {question.type === "number" && "Number"}
        </div>
    );
}

export function FormPreviewGrid({ forms }: { forms: Form[] }) {
    return (
        <Paged items={forms} noun="form">
            {(shown) => (
                <ul
                    className={`forms-preview-grid${shown.length === 1 ? " forms-preview-grid--single" : ""}`}
                    aria-label="Forms"
                >
                    {shown.map((form) => (
                        <li key={form.id}>
                            <Link
                                className="form-preview-card"
                                to={`/forms/${form.id}/${form.status === "Draft" ? "edit" : "results"}`}
                                aria-label={`Open ${form.title}, ${form.status.toLowerCase()} form`}
                            >
                                <div className="form-card-thumbnail" aria-hidden="true">
                                    <div className="form-card-paper">
                                        <div className="form-preview-brand">
                                            <img src={gucLogo} alt="" />
                                            <span>Forms</span>
                                        </div>
                                        <div className="form-preview-title">{form.title}</div>
                                        {form.description && (
                                            <div className="form-preview-description">
                                                {form.description}
                                            </div>
                                        )}
                                        {form.questions.length === 0 ? (
                                            <div className="form-preview-blank">
                                                No questions yet
                                            </div>
                                        ) : (
                                            form.questions.slice(0, 3).map((question) => (
                                                <div
                                                    key={question.id}
                                                    className="form-preview-question"
                                                >
                                                    <div className="form-preview-label">
                                                        {question.label || "Untitled question"}
                                                        {question.required && (
                                                            <span className="form-preview-required">
                                                                {" "}
                                                                *
                                                            </span>
                                                        )}
                                                    </div>
                                                    <QuestionPreview question={question} />
                                                </div>
                                            ))
                                        )}
                                    </div>
                                </div>
                                <div className="form-card-details">
                                    <h2 className="form-card-title" title={form.title}>
                                        {form.title}
                                    </h2>
                                    <div className="form-card-meta">
                                        <StatusBadge status={form.status} size="sm" />
                                        <span>
                                            {form.questions.length}{" "}
                                            {form.questions.length === 1 ? "question" : "questions"}
                                        </span>
                                    </div>
                                    <div className="form-card-saved">
                                        Saved {formatDateTime(form.updatedAt)}
                                    </div>
                                    {shown.length === 1 && (
                                        <span className="form-card-open" aria-hidden="true">
                                            {form.status === "Draft"
                                                ? "Continue editing"
                                                : "View results"}
                                            <IconArrowRight size={16} />
                                        </span>
                                    )}
                                </div>
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
        </Paged>
    );
}
