import dns from "node:dns";
import mongoose from "mongoose";
import { env } from "./env.js";

export async function connectDB() {
    // Some ISPs/networks don't resolve the mongodb+srv:// DNS records Atlas
    // relies on correctly, causing the connection to hang or fail — force
    // public resolvers.
    dns.setServers(["8.8.8.8", "1.1.1.1"]);

    mongoose.connection.on("connected", () => {
        console.log("MongoDB connected");
    });
    mongoose.connection.on("error", (err: Error) => {
        console.error("MongoDB connection error:", err);
    });
    mongoose.connection.on("disconnected", () => {
        console.warn("MongoDB disconnected");
    });

    await mongoose.connect(env.MONGODB_URI);

    console.log("DATABASE:", mongoose.connection.name);

    return mongoose.connection;
}

export async function disconnectDB() {
    await mongoose.disconnect();
}
