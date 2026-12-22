import test from "node:test";
import assert from "node:assert/strict";
import {
  accountCanSignIn,
  canAccessOrganization,
  roleHasPermission,
} from "../src/app/lib/access-policy.mjs";
import { USER_ROLES } from "../src/app/lib/roles.js";
import { isValidPassword } from "../src/app/lib/password.js";

test("system owners bypass role permission lists", () => {
  assert.equal(roleHasPermission(USER_ROLES.SYSTEM_OWNER, "users:manage"), true);
});

test("suspended and unverified accounts cannot sign in", () => {
  assert.equal(
    accountCanSignIn({ accountStatus: "active", emailVerifiedAt: new Date() }),
    true
  );
  assert.equal(
    accountCanSignIn({ accountStatus: "suspended", emailVerifiedAt: new Date() }),
    false
  );
  assert.equal(accountCanSignIn({ accountStatus: "active", emailVerifiedAt: null }), false);
});

test("password policy prevents bcrypt truncation collisions", () => {
  assert.equal(isValidPassword("correct-horse-42"), true);
  assert.equal(isValidPassword("12345678"), true);
  assert.equal(isValidPassword("1234567"), false);
  assert.equal(isValidPassword("short"), false);
  assert.equal(isValidPassword("a".repeat(73)), false);
  assert.equal(isValidPassword("🙂".repeat(19) + "a"), false);
});

test("non-owner permissions must be explicitly granted", () => {
  assert.equal(
    roleHasPermission(USER_ROLES.TEAM_MANAGER, "organizations:read", ["organizations:read"]),
    true
  );
  assert.equal(
    roleHasPermission(USER_ROLES.TEAM_MANAGER, "users:manage", ["organizations:read"]),
    false
  );
});

test("user permission overrides replace role defaults while system owners stay unrestricted", () => {
  assert.equal(
    roleHasPermission(
      USER_ROLES.TEAM_MANAGER,
      "users:manage",
      ["organizations:read"],
      ["users:manage"]
    ),
    true
  );
  assert.equal(
    roleHasPermission(
      USER_ROLES.TEAM_MANAGER,
      "organizations:read",
      ["organizations:read"],
      ["users:manage"]
    ),
    false
  );
  assert.equal(
    roleHasPermission(USER_ROLES.SYSTEM_OWNER, "users:manage", [], []),
    true
  );
});

test("organization access is limited to the owner or an assigned member", () => {
  assert.equal(
    canAccessOrganization({
      userId: "organizer-a",
      ownerId: "organizer-a",
      userRole: USER_ROLES.TOURNAMENT_ORGANIZER,
    }),
    true
  );
  assert.equal(
    canAccessOrganization({
      userId: "organizer-b",
      ownerId: "organizer-a",
      userRole: USER_ROLES.TOURNAMENT_ORGANIZER,
    }),
    false
  );
  assert.equal(
    canAccessOrganization({
      userId: "member-1",
      ownerId: "organizer-a",
      userRole: USER_ROLES.TEAM_MANAGER,
      membershipRole: USER_ROLES.TEAM_MANAGER,
    }),
    true
  );
});

test("only organization managers can change organization data", () => {
  assert.equal(
    canAccessOrganization({
      userId: "manager-1",
      ownerId: "organizer-a",
      userRole: USER_ROLES.TEAM_MANAGER,
      membershipRole: "organization_manager",
      manage: true,
    }),
    true
  );
  assert.equal(
    canAccessOrganization({
      userId: "team-manager-1",
      ownerId: "organizer-a",
      userRole: USER_ROLES.TEAM_MANAGER,
      membershipRole: USER_ROLES.TEAM_MANAGER,
      manage: true,
    }),
    false
  );
});
