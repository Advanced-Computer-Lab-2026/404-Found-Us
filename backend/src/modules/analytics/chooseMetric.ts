import type { UserRole } from "../users/User.js";
import type { Metric } from "./metrics.js";

// The only file that talks to the AI (Groq). It sends the question and the
// metrics the asker may use, and returns the metric the AI picked and its values.
// The AI never sees any data and never writes a number.

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const TIMEOUT_MS = 20_000;

// The previous question in the conversation, for follow-ups like "now only DMET".
export interface PreviousTurn {
    question: string;
    metric: string;
    values: unknown;
}

// What the AI picked: a metric's name and the values to run it with.
export interface Choice {
    metric: string;
    values: unknown;
}

// The AI could not be used; the message is safe to show to the user.
export class AiUnavailableError extends Error {}

// The parts of Groq's reply that are read here.
interface GroqResponse {
    choices?: {
        message?: { tool_calls?: { function?: { name: string; arguments: string } }[] };
    }[];
    // error?: { code?: string };
    error?: { code?: string; message?: string };
}

export async function chooseMetric(
    question: string,
    metrics: Metric[],
    // Extra facts for the instructions; the route fills these in.
    context: {
        role: UserRole;
        termNames: string[];
        activeTerm?: string;
        previous?: PreviousTurn;
    },
): Promise<Choice | null> {
    const key = process.env.GROQ_API_KEY;
    // const model = process.env.GROQ_MODEL ?? "openai/gpt-oss-120b";
    // The main model, then the fallback; Groq gives each model its own daily allowance.
    const models = [process.env.GROQ_MODEL ?? "openai/gpt-oss-120b", process.env.GROQ_FALLBACK_MODEL]
        .filter((name): name is string => Boolean(name));
    if (!key) {
        throw new AiUnavailableError("The AI is not set up yet. Please contact the administrator.");
    }

    // The instructions sent before the question; empty lines are dropped.
    const system = [
        "You help staff of a university advising system answer questions about its data.",
        "Answer by calling the one tool that fits the question. If no tool fits, reply briefly without calling a tool. Never state numbers yourself.",
        "If a value in the question is outside a tool's allowed range, still call the tool with that value.",
        `The person asking has the role: ${context.role}.`,
        context.role === "Advisor"
            ? ""
            : 'This role has no assigned students of its own: "my students" means all students.',
        `Terms, newest first: ${context.termNames.join(", ")}.`,
        context.activeTerm
            ? `The active term is ${context.activeTerm}. "Last" or "previous" means the most recent matching term before it.`
            : "",
        context.previous
            ? `The previous question was "${context.previous.question}", answered with ${context.previous.metric} and the values ${JSON.stringify(context.previous.values)}. If the new question is a follow-up, keep the same tool and values and change only what it mentions. A short follow-up like "what about X" usually changes one value (whose, major, semester or student type); switch tools only if it clearly asks about a different topic.`
            : "",
    ]
        .filter(Boolean)
        .join("\n");

    const bodyFor = (model: string) => ({
        model,
        max_tokens: 1024,
        parallel_tool_calls: false, // one metric per question for now
        ...(model.startsWith("openai/gpt-oss") ? { reasoning_effort: "low" } : {}),
        messages: [
            { role: "system", content: system },
            { role: "user", content: question },
        ],
        tools: metrics.map((metric) => ({
            type: "function",
            function: {
                name: metric.name,
                description: metric.description,
                parameters: metric.parameters,
            },
        })),
    });

    models: for (const model of models) {
        // Two attempts: Groq rejects a reply whose values break a metric's schema
        // (e.g. a major outside the allowed list), and a second try usually works.
        for (let attempt = 1; attempt <= 2; attempt++) {
            let response: Response;
            try {
                response = await fetch(GROQ_URL, {
                    method: "POST",
                    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
                    body: JSON.stringify(bodyFor(model)),
                    signal: AbortSignal.timeout(TIMEOUT_MS),
                });
            } catch (error) {
                throw new AiUnavailableError(
                    error instanceof Error && error.name === "TimeoutError"
                        ? "The AI took too long to answer. Please try again."
                        : "The AI could not be reached. Please try again.",
                );
            }

            const data = (await response.json().catch(() => null)) as GroqResponse | null;
            if (response.status === 429) {
                // Daily limit used up: try the next model. Per-minute limit: ask to wait.
                if (/per day/i.test(data?.error?.message ?? "")) continue models;
                throw new AiUnavailableError("Too many questions at once. Please try again in a minute.");
            }
            if (data?.error?.code === "tool_use_failed") {
                if (attempt === 1) continue;
                return null;
            }
            if (!response.ok) throw new Error(`Groq request failed with status ${response.status}`);

            // Groq's reply holds the call several layers deep; keep only its name and values.
            const call = data?.choices?.[0]?.message?.tool_calls?.[0]?.function;
            if (!call) return null; // no tool fits the question
            try {
                return { metric: call.name, values: JSON.parse(call.arguments) };
            } catch {
                return null;
            }
        }
    }
    // Every model has used up its daily allowance.
    throw new AiUnavailableError("The AI has reached its daily limit. Please try again tomorrow.");
}
