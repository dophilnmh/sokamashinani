import test from "node:test";
import assert from "node:assert/strict";
import { getLoginErrorCode, getLoginErrorMessage } from "../src/app/lib/login-errors.mjs";

const activeUser = {
  role: "public_visitor",
  accountStatus: "active",
  emailVerifiedAt: new Date("2026-01-01T00:00:00Z"),
};

test("login keeps invalid credentials generic before reporting account status", () => {
  assert.equal(getLoginErrorCode(null, false), "credentials");
  assert.equal(getLoginErrorCode({ ...activeUser, accountStatus: "suspended" }, false), "credentials");
  assert.equal(getLoginErrorCode({ ...activeUser, role: "invalid" }, true), "credentials");
  assert.equal(getLoginErrorCode(activeUser, true), null);
});

test("login reports suspended, unverified, and inactive accounts after password verification", () => {
  assert.equal(getLoginErrorCode({ ...activeUser, accountStatus: "suspended" }, true), "account_suspended");
  assert.equal(getLoginErrorCode({ ...activeUser, emailVerifiedAt: null }, true), "email_unverified");
  assert.equal(getLoginErrorCode({ ...activeUser, accountStatus: "pending_verification" }, true), "account_inactive");
});

test("backend login codes map to specific messages and unexpected failures stay generic", () => {
  assert.match(getLoginErrorMessage({ error: "CredentialsSignin", code: "credentials" }), /Invalid email or password/);
  assert.match(getLoginErrorMessage({ error: "CredentialsSignin", code: "account_suspended" }), /suspended/);
  assert.match(getLoginErrorMessage({ error: "CredentialsSignin", code: "email_unverified" }), /Verify your email/);
  assert.match(getLoginErrorMessage({ error: "CredentialsSignin", code: "account_inactive" }), /not active/);
  assert.match(getLoginErrorMessage({ error: "Configuration" }), /server or connection error/);
  assert.match(getLoginErrorMessage(), /server or connection error/);
});
