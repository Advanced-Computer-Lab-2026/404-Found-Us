import { connectDB, disconnectDB } from "../config/db.js";
import { User, type IUser, type UserRole, type UserDocument } from "../models/User.js";
import { Notification } from "../models/Notification.js";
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
    [unreadMessage, readMessage]: [string, string],
) {
    const existing = await Notification.countDocuments({ user: user._id });
    if (existing > 0) return;

    await Notification.create([
        { user: user._id, message: unreadMessage, isRead: false },
        { user: user._id, message: readMessage, isRead: true, readAt: new Date() },
    ]);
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
    });

    const advising1 = await upsertUser({
        email: "advising1@student.guc.edu.eg",
        fullName: "Advising Student One",
        role: "Advising Student",
        studentId: "64-00001",
        major: "CS",
        currentSemester: 5,
        assignedAdvisor: advisor1._id,
    });

    const normal1 = await upsertUser({
        email: "normal1@student.guc.edu.eg",
        fullName: "Normal Student One",
        role: "Normal Student",
        studentId: "64-00002",
        major: "CS",
        currentSemester: 3,
    });

    const inactive1 = await upsertUser({
        email: "inactive1@student.guc.edu.eg",
        fullName: "Inactive Student One",
        role: "Normal Student",
        studentId: "64-00003",
        major: "CS",
        currentSemester: 1,
        isActive: false,
    });

    await seedNotificationsIfNone(advising1, [
        "Your advisor has created a draft schedule for you.",
        "Welcome to the University Schedule Management System.",
    ]);
    await seedNotificationsIfNone(normal1, [
        "A whole-schedule swap request is open for your group.",
        "Welcome to the University Schedule Management System.",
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
