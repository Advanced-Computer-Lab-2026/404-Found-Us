import type { Collection, Types } from "mongoose";
import type { UserDocument } from "../../modules/users/User.js";
import {
    EarnTask,
    PointsLedger,
    PointsLock,
    Redemption,
    Sponsor,
    TaskSubmission,
    Voucher,
    type EarnTaskDocument,
} from "../../modules/rewards/rewards.models.js";

/**
 * Sponsor Rewards (Sprint 3 extra feature) demo data. GUC has signed deals
 * with three (made-up) partner sponsors; each offers tasks and vouchers.
 *
 *   advising1  80 points: did a survey and an approved AI log, redeemed a coffee.
 *   advising2  0 points: an AI log waiting in the admin review queue.
 *   normal1    45 points after weeks of history (surveys, an approved log, a
 *              course voucher and two coffees); their latest AI log was
 *              rejected with a note, so the demo can show "Send again".
 *
 * Replaces any rewards data already there; touches nothing else.
 */
export async function seedEvalRewards(students: {
    advising1: UserDocument;
    advising2: UserDocument;
    normal1: UserDocument;
}): Promise<void> {
    await Promise.all(
        [Sponsor, EarnTask, TaskSubmission, Voucher, Redemption, PointsLedger, PointsLock].map(
            (model) => (model as typeof Sponsor).deleteMany({}),
        ),
    );

    const day = 24 * 60 * 60 * 1000;
    const now = Date.now();

    // ------------------------------------------------------------ sponsors

    const [nileTech, campusCafe, codeCraft] = await Sponsor.create([
        {
            name: "Nile Tech Academy",
            description: "Online courses in software, data and cloud. GUC partner since 2026.",
        },
        {
            name: "Campus Bean Café",
            description: "The coffee kiosk by Building C. Feedback shapes next term's menu.",
        },
        {
            name: "CodeCraft Bootcamps",
            description: "Weekend coding bootcamps. Studies how students learn with AI tools.",
        },
    ]);

    // ------------------------------------------------------------ tasks

    const [skillsSurvey, cafeSurvey, aiLogTask, , , fallFeedback, appIdeas, studyLog] =
        await EarnTask.create([
            {
                sponsor: nileTech!._id,
                type: "survey",
                title: "Which tech skills do you want next?",
                description: "Help Nile Tech Academy decide which courses to offer GUC students.",
                points: 40,
                endsAt: new Date(now + 21 * day),
                questions: [
                    { prompt: "How confident are you with cloud tools?", kind: "rating" },
                    {
                        prompt: "Which area would you study first?",
                        kind: "choice",
                        options: ["Web development", "Data science", "Cloud", "Cybersecurity"],
                    },
                    { prompt: "Anything else you'd like a course on?", kind: "text" },
                ],
            },
            {
                sponsor: campusCafe!._id,
                type: "survey",
                title: "Rate the campus café",
                description: "Two quick questions about the coffee kiosk by Building C.",
                points: 25,
                questions: [
                    { prompt: "How would you rate the coffee?", kind: "rating" },
                    {
                        prompt: "When do you usually buy coffee?",
                        kind: "choice",
                        options: ["Before 10am", "Around lunch", "Afternoon"],
                    },
                ],
            },
            {
                sponsor: codeCraft!._id,
                type: "ai_log",
                title: "Share how you used AI on a project",
                description:
                    "Paste a conversation where an AI tool helped you on a coding task. An administrator reviews it before points are added.",
                points: 60,
                endsAt: new Date(now + 3 * day),
            },
            {
                // Nobody has sent this one yet, so every student sees "Send log".
                sponsor: nileTech!._id,
                type: "ai_log",
                title: "Show how AI helped you debug",
                description:
                    "Share a conversation where an AI tool helped you find and fix a bug. An administrator reviews it before points are added.",
                points: 50,
                endsAt: new Date(now + 14 * day),
            },
            {
                // Not open yet: shows as "Scheduled" for the admin, hidden from students.
                sponsor: nileTech!._id,
                type: "survey",
                title: "Spring course wishlist",
                points: 30,
                startsAt: new Date(now + 30 * day),
                questions: [{ prompt: "Which course would you take in Spring?", kind: "text" }],
            },
            // Three tasks that have already closed. Students no longer see them, but
            // normal1 did them, so their history has more than one line to show.
            {
                sponsor: nileTech!._id,
                type: "survey",
                title: "Fall term course feedback",
                points: 30,
                startsAt: new Date(now - 60 * day),
                endsAt: new Date(now - 30 * day),
                questions: [{ prompt: "How useful were this term's courses?", kind: "rating" }],
            },
            {
                sponsor: campusCafe!._id,
                type: "survey",
                title: "Ideas for the campus café",
                points: 20,
                startsAt: new Date(now - 35 * day),
                endsAt: new Date(now - 18 * day),
                questions: [{ prompt: "What should the café add to its menu?", kind: "text" }],
            },
            {
                sponsor: codeCraft!._id,
                type: "ai_log",
                title: "How you study with AI",
                points: 70,
                startsAt: new Date(now - 25 * day),
                endsAt: new Date(now - 8 * day),
            },
        ]);

    // ------------------------------------------------------------ vouchers

    const code = (prefix: string, count: number) =>
        Array.from({ length: count }, (_, index) => `${prefix}-${String(1001 + index)}`);

    // Codes already redeemed below are left out of the stock: the first coffee
    // goes to advising1, the next two and the first course code to normal1.
    const coffeeCodes = code("BEAN", 12);
    const courseCodes = code("NILE30", 5);
    const [courseDeal, coffee] = await Voucher.create([
        {
            sponsor: nileTech!._id,
            title: "30% off any online course",
            description: "Use the code at checkout on Nile Tech Academy's site.",
            costPoints: 60,
            codes: courseCodes.slice(1),
            stock: courseCodes.length - 1,
            expiresAt: new Date(now + 60 * day),
        },
        {
            sponsor: campusCafe!._id,
            title: "Free coffee",
            description: "Show the code at the kiosk by Building C.",
            costPoints: 20,
            codes: coffeeCodes.slice(3),
            stock: coffeeCodes.length - 3,
        },
        {
            sponsor: codeCraft!._id,
            title: "Free seat at a weekend workshop",
            description: "Any CodeCraft weekend workshop this term. Two seats only.",
            costPoints: 150,
            codes: code("CRAFT", 2),
            stock: 2,
            expiresAt: new Date(now + 30 * day),
        },
        {
            // Sold out: shows "Sold out" to students and in the admin list.
            sponsor: campusCafe!._id,
            title: "Free lunch combo",
            costPoints: 50,
            codes: [],
            stock: 0,
        },
    ]);

    // ------------------------------------------------------------ student history

    /** Moves a record back in time, so the history reads like weeks of use. */
    async function backdate(collection: Collection, id: Types.ObjectId, at: Date) {
        await collection.updateOne({ _id: id }, { $set: { createdAt: at, updatedAt: at } });
    }

    async function approvedSurvey(
        student: UserDocument,
        task: EarnTaskDocument,
        values: (string | number)[],
        at?: Date,
    ) {
        const submission = await TaskSubmission.create({
            task: task._id,
            student: student._id,
            answers: task.questions.map((question, index) => ({
                questionId: question._id,
                value: values[index]!,
            })),
            status: "approved",
            pointsAwarded: task.points,
            ...(at ? { submittedAt: at } : {}),
        });
        await ledger(student._id, task.points, `Survey: ${task.title}`, "task", submission._id, at);
        if (at) await backdate(TaskSubmission.collection, submission._id, at);
    }

    async function ledger(
        student: Types.ObjectId,
        delta: number,
        reason: string,
        refType: "task" | "redemption",
        refId: Types.ObjectId,
        at?: Date,
    ) {
        const entry = await PointsLedger.create({ student, delta, reason, refType, refId });
        if (at) await backdate(PointsLedger.collection, entry._id, at);
    }

    /** A voucher the student bought: the code handed out and the points taken. */
    async function redeemed(
        student: UserDocument,
        voucher: NonNullable<typeof coffee>,
        sponsor: Types.ObjectId,
        voucherCode: string,
        at: Date,
    ) {
        const redemption = await Redemption.create({
            student: student._id,
            voucher: voucher._id,
            sponsor,
            voucherTitle: voucher.title,
            code: voucherCode,
            costPoints: voucher.costPoints,
        });
        await backdate(Redemption.collection, redemption._id, at);
        await ledger(
            student._id,
            -voucher.costPoints,
            `Redeemed: ${voucher.title}`,
            "redemption",
            redemption._id,
            at,
        );
    }

    const { advising1, advising2, normal1 } = students;

    // advising1: 40 + 60 - 20 = 80 points.
    await approvedSurvey(advising1, skillsSurvey!, [3, "Cloud", "Kubernetes basics"]);
    const approvedLog = await TaskSubmission.create({
        task: aiLogTask!._id,
        student: advising1._id,
        logText:
            "Me: My Express route returns 500 when the body is empty. Why?\n" +
            "AI: req.body is undefined because express.json() is not registered before the router...\n" +
            "Me: That fixed it. How do I validate the body?\n" +
            "AI: Use a zod schema and a small validate() middleware...",
        status: "approved",
        pointsAwarded: aiLogTask!.points,
        reviewNote: "Clear and useful, thanks!",
        submittedAt: new Date(now - 2 * day),
    });
    await ledger(
        advising1._id,
        aiLogTask!.points,
        `AI log: ${aiLogTask!.title}`,
        "task",
        approvedLog._id,
    );
    const redemption = await Redemption.create({
        student: advising1._id,
        voucher: coffee!._id,
        sponsor: campusCafe!._id,
        voucherTitle: coffee!.title,
        code: coffeeCodes[0]!,
        costPoints: coffee!.costPoints,
    });
    await ledger(
        advising1._id,
        -coffee!.costPoints,
        `Redeemed: ${coffee!.title}`,
        "redemption",
        redemption._id,
    );

    // advising2: an AI log waiting for the administrator.
    await TaskSubmission.create({
        task: aiLogTask!._id,
        student: advising2._id,
        logText:
            "Me: Explain the difference between useEffect and useLayoutEffect.\n" +
            "AI: Both run after render; useLayoutEffect runs before the browser paints...\n" +
            "Me: So for measuring a DOM node I should use useLayoutEffect?\n" +
            "AI: Yes, when you need the size before the user sees the frame...",
        logUrl: "https://example.com/shared/ai-log-demo",
        status: "pending",
        submittedAt: new Date(now - 3 * 60 * 60 * 1000),
    });

    // normal1: weeks of history, oldest first. Running balance in brackets:
    // +30 (30), −20 coffee (10), +20 (30), +70 log (100), −60 course (40),
    // −20 coffee (20), +25 today (45). Their latest AI log was rejected, so the
    // demo can show "Send again", and "Show how AI helped you debug" is new.
    const ago = (days: number) => new Date(now - days * day);
    await approvedSurvey(normal1, fallFeedback!, [5], ago(40));
    await redeemed(normal1, coffee!, campusCafe!._id, coffeeCodes[1]!, ago(32));
    await approvedSurvey(normal1, appIdeas!, ["Oat milk and a cheaper lunch deal"], ago(22));
    const studyLogApproved = await TaskSubmission.create({
        task: studyLog!._id,
        student: normal1._id,
        logText: "Me: Quiz me on SQL joins...\nAI: Sure. What does a LEFT JOIN return when...",
        status: "approved",
        pointsAwarded: studyLog!.points,
        reviewNote: "Nice use of AI as a study partner.",
        submittedAt: ago(13),
    });
    await backdate(TaskSubmission.collection, studyLogApproved._id, ago(13));
    await ledger(
        normal1._id,
        studyLog!.points,
        `AI log: ${studyLog!.title}`,
        "task",
        studyLogApproved._id,
        ago(12),
    );
    await redeemed(normal1, courseDeal!, nileTech!._id, courseCodes[0]!, ago(9));
    await redeemed(normal1, coffee!, campusCafe!._id, coffeeCodes[2]!, ago(5));
    await approvedSurvey(normal1, cafeSurvey!, [4, "Before 10am"]);
    await TaskSubmission.create({
        task: aiLogTask!._id,
        student: normal1._id,
        logText: "I asked ChatGPT to fix my code and it did.",
        status: "rejected",
        reviewNote: "Please paste the whole conversation, not a summary.",
        submittedAt: new Date(now - 1 * day),
    });
}
