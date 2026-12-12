import mongoose from "mongoose";
import type { AnswerValue, FormAudience, FormQuestion } from "@404-found-us/shared";
import { Form, type FormStatus } from "../../modules/forms/Form.js";
import { FormResponse } from "../../modules/forms/FormResponse.js";
import { awardFormReward, syncFormRewardTask } from "../../modules/forms/formRewards.js";
import { User } from "../../modules/users/User.js";

const DAY_MS = 86_400_000;
const STUDENT = (name: string) => `${name}@student.guc.edu.eg`;
const STAFF = (name: string) => `${name}@guc.edu.eg`;

const q = (
    id: string,
    type: FormQuestion["type"],
    label: string,
    required: boolean,
    options: string[] = [],
): FormQuestion => ({ id, type, label, required, options });

interface FormSeed {
    title: string;
    description: string;
    owner: string;
    status: FormStatus;
    audience: FormAudience | null;
    rewardPoints?: number;
    /** Negative: closed that many days ago. */
    closesInDays?: number;
    questions: FormQuestion[];
    /** [email, days ago, answers by question id] */
    answers?: [string, number, Record<string, AnswerValue>][];
}

const FORMS: FormSeed[] = [
    {
        title: "Lab feedback · CSEN 401",
        description: "Tell us how this term's labs went. It takes about two minutes.",
        owner: STAFF("admin"),
        status: "Published",
        rewardPoints: 30,
        audience: {
            kind: "students",
            filters: [
                { field: "semester", values: [5] },
                { field: "major", values: ["CS"] },
            ],
        },
        questions: [
            q("q1", "rating", "How clear were the lab tasks?", true),
            q("q2", "single_choice", "Which lab helped you most?", true, [
                "Lab 1 · Recursion",
                "Lab 2 · Linked lists",
                "Lab 3 · Trees",
                "Lab 4 · Graphs",
            ]),
            q("q3", "long_text", "Anything we should change?", false),
        ],
        // advising1 is left out: the live demo answers it.
        answers: [
            [
                STUDENT("advising2"),
                2,
                { q1: 4, q2: "Lab 3 · Trees", q3: "Lab 4 needs more time; the graph tests ran out in the session." },
            ],
            [STUDENT("salma.mahran"), 1, { q1: 5, q2: "Lab 2 · Linked lists" }],
        ],
    },
    {
        title: "Advising experience · Winter 2026",
        description: "How did advising go for you this term? Your answers go to the coordinator.",
        owner: STAFF("coordinator"),
        status: "Published",
        rewardPoints: 20,
        closesInDays: 10,
        audience: { kind: "roles", roles: ["Advising Student"] },
        questions: [
            q("q1", "rating", "How easy was building your draft schedule?", true),
            q("q2", "single_choice", "How did you mostly reach your advisor?", true, [
                "In the app",
                "Email",
                "Office hours",
                "I didn't need to",
            ]),
            q("q3", "multiple_choice", "What took the longest?", false, [
                "Finding open tutorials",
                "Extra-hours request",
                "Waiting for review",
                "Payment",
            ]),
            q("q4", "long_text", "One thing we should fix", false),
        ],
        answers: [
            [
                STUDENT("advising3"),
                4,
                { q1: 3, q2: "In the app", q3: ["Extra-hours request", "Payment"], q4: "Paying for extra hours took two tries." },
            ],
            [STUDENT("advising5"), 3, { q1: 4, q2: "Office hours", q3: ["Finding open tutorials"] }],
            [STUDENT("advising7"), 2, { q1: 5, q2: "In the app", q3: [] }],
            [
                STUDENT("advising8"),
                1,
                { q1: 2, q2: "Email", q3: ["Waiting for review"], q4: "My schedule was reopened and I was not told why." },
            ],
        ],
    },
    {
        title: "Advisor workshop availability",
        description: "Pick the slots that work for the advising-tools workshop.",
        owner: STAFF("admin"),
        status: "Published",
        audience: { kind: "roles", roles: ["Advisor"] },
        questions: [
            q("q1", "multiple_choice", "Which slots work for you?", true, [
                "Sun 10 Jan · 10:00",
                "Mon 11 Jan · 13:00",
                "Wed 13 Jan · 11:30",
            ]),
            q("q2", "dropdown", "Preferred format", true, ["On campus", "Online", "Either"]),
            q("q3", "short_text", "A topic you want covered", false),
        ],
        answers: [
            [
                STAFF("advisor1"),
                3,
                { q1: ["Sun 10 Jan · 10:00", "Wed 13 Jan · 11:30"], q2: "On campus", q3: "Reviewing extra-hours requests" },
            ],
            [STAFF("advisor2"), 2, { q1: ["Mon 11 Jan · 13:00"], q2: "Online" }],
            [STAFF("advisor3"), 1, { q1: ["Sun 10 Jan · 10:00"], q2: "Either", q3: "Slot changes" }],
        ],
    },
    {
        title: "Spring 2027 TA applications",
        description: "Apply to be a teaching assistant next term.",
        owner: STAFF("admin"),
        status: "Draft",
        audience: {
            kind: "students",
            filters: [
                { field: "semester", values: [7, 8, 9, 10] },
                { field: "standing", values: ["Good Academic Standing"] },
            ],
        },
        questions: [
            q("q1", "short_text", "Course you want to TA", true),
            q("q2", "number", "Hours per week you can give", true),
            q("q3", "date", "Earliest start date", false),
            q("q4", "file", "Upload your CV", true),
            q("q5", "long_text", "Why this course?", false),
        ],
    },
    {
        title: "Career fair feedback · Fall 2026",
        description: "Thanks for coming to the career fair. Tell us how it went.",
        owner: STAFF("admin"),
        status: "Closed",
        closesInDays: -20,
        audience: { kind: "everyone" },
        questions: [
            q("q1", "rating", "Overall, how useful was the fair?", true),
            q("q2", "single_choice", "Did you get an interview?", true, ["Yes", "No", "Not yet"]),
            q("q3", "long_text", "What should we change next time?", false),
        ],
        answers: [
            [STUDENT("normal1"), 26, { q1: 4, q2: "Not yet" }],
            [STUDENT("advising6"), 25, { q1: 5, q2: "Yes", q3: "More DMET companies." }],
            [STUDENT("advising9"), 24, { q1: 3, q2: "No", q3: "The CV review queue was too long." }],
            [STUDENT("advising10"), 23, { q1: 2, q2: "No" }],
        ],
    },
];

/** Forms (admin/coordinator): one form per status and audience kind, with answers for the results pages. */
export async function seedEvalForms(): Promise<void> {
    const now = Date.now();
    for (const seed of FORMS) {
        if (await Form.exists({ title: seed.title })) continue;
        const owner = await User.findOne({ email: seed.owner });
        if (!owner) continue;
        const form = await Form.create({
            ownerId: owner._id,
            title: seed.title,
            description: seed.description,
            questions: seed.questions,
            status: seed.status,
            audience: seed.audience,
            rewardPoints: seed.rewardPoints ?? 0,
            allowEdit: true,
            allowMultiple: false,
            ...(seed.closesInDays !== undefined
                ? { closesAt: new Date(now + seed.closesInDays * DAY_MS) }
                : {}),
        });

        // Reward task and points as the respond route does, so balances match the ledger.
        const answered: [mongoose.Types.ObjectId, number][] = [];
        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                answered.length = 0;
                await syncFormRewardTask(form, session);
                for (const [email, daysAgo, answers] of seed.answers ?? []) {
                    const user = await User.findOne({ email }).session(session);
                    if (!user) continue;
                    const [response] = await FormResponse.create(
                        [
                            {
                                formId: form._id,
                                userId: user._id,
                                single: true,
                                answers,
                                respondent: {
                                    fullName: user.fullName,
                                    email: user.email,
                                    role: user.role,
                                    studentId: user.student?.studentId,
                                    major: user.student?.major,
                                    semester: user.student?.currentSemester,
                                },
                            },
                        ],
                        { session },
                    );
                    // Closed forms have no points, so their task is never asked for.
                    if (seed.status === "Published") await awardFormReward(form, user, session);
                    answered.push([response!._id, daysAgo]);
                }
            });
        } finally {
            await session.endSession();
        }
        for (const [id, daysAgo] of answered) {
            const at = new Date(now - daysAgo * DAY_MS);
            await FormResponse.collection.updateOne({ _id: id }, { $set: { createdAt: at, updatedAt: at } });
        }
    }
}
