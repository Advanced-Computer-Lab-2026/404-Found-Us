import { connectDB, disconnectDB } from "../config/db.js";
import { User, type IUser, type UserRole, type UserDocument } from "../modules/users/User.js";
import { Notification } from "../modules/notifications/Notification.js";
import { hashSecret } from "../utils/hash.js";

const SEED_PASSWORD = "Password123!";

type SeedUserInput = Partial<Omit<IUser, "password">> & {
    email: string;
    fullName: string;
    role: UserRole;
};

async function upsertUser(data: SeedUserInput): Promise<UserDocument> {
    const password = await hashSecret(SEED_PASSWORD);
    let user = await User.findOne({ email: data.email });

    if (user) {
        Object.assign(user, data, { password });
    } else {
        user = new User({ ...data, password });
    }

    await user.save();
    return user;
}

async function seedNotificationsIfNone(
    user: UserDocument,
    items: Array<{ type: string; title: string; body: string; isRead: boolean; readAt?: Date }>,
) {
    const existing = await Notification.countDocuments({ userId: user._id });
    if (existing > 0) return;

    await Notification.create(
        items.map((item) => ({
            userId: user._id,
            type: item.type,
            title: item.title,
            body: item.body,
            isRead: item.isRead,
            readAt: item.readAt,
        })),
    );
}

async function main() {
    await connectDB();

    const admin = await upsertUser({
        email: "admin@guc.edu.eg",
        fullName: "System Administrator",
        role: "Administrator",
    });

    const coordinator = await upsertUser({
        email: "coordinator@guc.edu.eg",
        fullName: "Coordinator One",
        role: "Coordinator",
    });

    const advisor1 = await upsertUser({
        email: "advisor1@guc.edu.eg",
        fullName: "Advisor One",
        role: "Advisor",
        advisor: {
            inAdvisingSystem: true,
            membership: [{ addedAt: new Date(), addedBy: coordinator._id }],
        },
    });

    const advising1 = await upsertUser({
        email: "advising1@student.guc.edu.eg",
        fullName: "Advising Student One",
        role: "Advising Student",
        student: {
            studentId: "64-00001",
            studentType: "Advising",
            major: "CS",
            currentSemester: 5,
            academicStanding: "Good Academic Standing",
            assignedAdvisorId: advisor1._id,
            workflow: { status: "Not Started" },
        },
    });

    const normal1 = await upsertUser({
        email: "normal1@student.guc.edu.eg",
        fullName: "Normal Student One",
        role: "Normal Student",
        student: {
            studentId: "64-00002",
            studentType: "Normal",
            major: "CS",
            currentSemester: 3,
            academicStanding: "Good Academic Standing",
            workflow: { status: "Schedule Assigned" },
        },
    });

    const inactive1 = await upsertUser({
        email: "inactive1@student.guc.edu.eg",
        fullName: "Inactive Student One",
        role: "Normal Student",
        student: {
            studentId: "64-00003",
            studentType: "Normal",
            major: "CS",
            currentSemester: 1,
            academicStanding: "Good Academic Standing",
            workflow: { status: "Schedule Assigned" },
        },
        isActive: false,
    });

    await seedNotificationsIfNone(advising1, [
        {
            type: "ADVISING",
            title: "Draft Schedule Available",
            body: "Your advisor has created a draft schedule for you.",
            isRead: false,
        },
        {
            type: "SYSTEM",
            title: "Welcome",
            body: "Welcome to the University Schedule Management System.",
            isRead: true,
            readAt: new Date(),
        },
    ]);
    await seedNotificationsIfNone(normal1, [
        {
            type: "SWAP",
            title: "Group Swap Opened",
            body: "A whole-schedule swap request is open for your group.",
            isRead: false,
        },
        {
            type: "SYSTEM",
            title: "Welcome",
            body: "Welcome to the University Schedule Management System.",
            isRead: true,
            readAt: new Date(),
        },
    ]);

    console.log(`Seeded users (password for all: ${SEED_PASSWORD}):`);
    for (const u of [admin, coordinator, advisor1, advising1, normal1, inactive1]) {
        console.log(`  ${u.role.padEnd(17)} ${u.email}${u.isActive ? "" : "  (inactive)"}`);
    }

    await disconnectDB();
    process.exit(0);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
