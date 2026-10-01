import mongoose from "mongoose";
import { env } from "./env.js";

export async function connectDB() {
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

    return mongoose.connection;
}

export async function disconnectDB() {
    await mongoose.disconnect();
}
