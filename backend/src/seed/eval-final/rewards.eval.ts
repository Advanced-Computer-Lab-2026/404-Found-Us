import type { Types } from "mongoose";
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
 *   normal1    25 points: did a survey; their AI log was rejected with a note,
 *              so the demo can show "Send again".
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

    const [skillsSurvey, cafeSurvey, aiLogTask] = await EarnTask.create([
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
            // Not open yet: shows as "Scheduled" for the admin, hidden from students.
            sponsor: nileTech!._id,
            type: "survey",
            title: "Spring course wishlist",
            points: 30,
            startsAt: new Date(now + 30 * day),
            questions: [{ prompt: "Which course would you take in Spring?", kind: "text" }],
        },
    ]);

    // ------------------------------------------------------------ vouchers

    const code = (prefix: string, count: number) =>
        Array.from({ length: count }, (_, index) => `${prefix}-${String(1001 + index)}`);

    // The first coffee code goes to advising1 below, so it is left out here.
    const coffeeCodes = code("BEAN", 11);
    const [, coffee] = await Voucher.create([
        {
            sponsor: nileTech!._id,
            title: "30% off any online course",
            description: "Use the code at checkout on Nile Tech Academy's site.",
            costPoints: 60,
            codes: code("NILE30", 5),
            stock: 5,
            expiresAt: new Date(now + 60 * day),
        },
        {
            sponsor: campusCafe!._id,
            title: "Free coffee",
            description: "Show the code at the kiosk by Building C.",
            costPoints: 20,
            codes: coffeeCodes.slice(1),
            stock: coffeeCodes.length - 1,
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

    async function approvedSurvey(
        student: UserDocument,
        task: EarnTaskDocument,
        values: (string | number)[],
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
        });
        await ledger(student._id, task.points, `Survey: ${task.title}`, "task", submission._id);
    }

    async function ledger(
        student: Types.ObjectId,
        delta: number,
        reason: string,
        refType: "task" | "redemption",
        refId: Types.ObjectId,
    ) {
        await PointsLedger.create({ student, delta, reason, refType, refId });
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

    // normal1: 25 points from the café survey; AI log rejected, can be sent again.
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
