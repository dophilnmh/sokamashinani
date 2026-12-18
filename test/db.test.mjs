import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import connect from "../src/app/utils/db.js";

test("logs a successful MongoDB connection only after it is established", async (t) => {
  t.mock.property(process, "env", {
    ...process.env,
    LOCALSCORE_MONGODB_URI: "mongodb://localhost/test",
  });
  let resolveConnection;
  t.mock.method(mongoose, "connect", () => new Promise((resolve) => {
    resolveConnection = resolve;
  }));
  const log = t.mock.method(console, "log", () => {});

  const connecting = connect();
  assert.equal(log.mock.callCount(), 0);
  resolveConnection();
  await connecting;
  assert.equal(log.mock.callCount(), 1);
  assert.deepEqual(log.mock.calls[0].arguments, ["MongoDB connection established."]);
});

test("does not log success when a MongoDB connection fails", async (t) => {
  t.mock.property(process, "env", {
    ...process.env,
    LOCALSCORE_MONGODB_URI: "mongodb://localhost/test",
  });
  t.mock.method(mongoose, "connect", async () => {
    throw new Error("Connection failed");
  });
  const log = t.mock.method(console, "log", () => {});
  t.mock.method(console, "error", () => {});

  await assert.rejects(connect(), /Unable to connect to the Sokamashinani database/);
  assert.equal(log.mock.callCount(), 0);
});
