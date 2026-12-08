import { env } from "@/lib/env";
import { MockThreadsClient } from "./mock-client";
import { RealThreadsClient } from "./real-client";
import type { ThreadsClient } from "./types";

let client: ThreadsClient | null = null;

export function threadsClient(): ThreadsClient {
  if (!client) {
    client = env().THREADS_API_MODE === "real" ? new RealThreadsClient() : new MockThreadsClient();
  }
  return client;
}

/** テスト用に差し替える */
export function setThreadsClient(c: ThreadsClient | null) {
  client = c;
}

export * from "./types";
export * from "./errors";
