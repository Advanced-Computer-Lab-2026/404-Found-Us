import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import type { Express } from "express";
import { createApp } from "../app.js";

export interface TestServer {
    app: Express;
    replSet: MongoMemoryReplSet;
}

/**
 * Spins up an ephemeral single-node Mongo replica set (mongodb-memory-server)
 * so transaction-dependent code paths are testable, and wires it into a fresh
 * createApp() instance exactly like index.ts does against the real database.
 */
export async function startTestServer(): Promise<TestServer> {
    const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(replSet.getUri());

    const app = createApp(mongoose.connection);
    return { app, replSet };
}

export async function stopTestServer(replSet: MongoMemoryReplSet): Promise<void> {
    await mongoose.connection.close();
    await mongoose.disconnect();
    await replSet.stop();
}
