import { auth } from "@/app/auth";
import AuthSession from "@/app/models/AuthSession";
import Organization from "@/app/models/Organization";
import OrganizationMembership from "@/app/models/OrganizationMembership";
import Role from "@/app/models/Role";
import User from "@/app/models/User";
import connect from "@/app/utils/db";
import { ensureRoleDefinitions, USER_ROLES } from "@/app/lib/roles";
import { ApiError } from "@/app/lib/api";
import {
  accountCanSignIn,
  canAccessOrganization,
  roleHasPermission,
} from "@/app/lib/access-policy.mjs";

export async function requireCurrentUser() {
  const session = await auth();
  if (!session?.user?.id || !session.user.sessionId) {
    throw new ApiError(401, "Authentication is required.");
  }

  await connect();
  const user = await User.findById(session.user.id).select(
    "name email role permissionOverrides accountStatus emailVerifiedAt requestedRole"
  );

  if (!user) throw new ApiError(401, "Authentication is required.");
  if (user.accountStatus === "suspended") {
    throw new ApiError(403, "This account has been suspended.");
  }
  if (!accountCanSignIn(user)) {
    throw new ApiError(403, "Verify your email address to continue.");
  }

  const activeSession = await AuthSession.exists({
    tokenId: session.user.sessionId,
    userId: user._id,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  });
  if (!activeSession) throw new ApiError(401, "Your session has expired.");

  return { ...user.toObject(), sessionId: session.user.sessionId };
}

export async function requireRole(...allowedRoles) {
  const user = await requireCurrentUser();
  if (!allowedRoles.includes(user.role)) {
    throw new ApiError(403, "You do not have permission to access this resource.");
  }
  return user;
}

export async function requirePermission(permission) {
  const user = await requireCurrentUser();
  if (user.role === USER_ROLES.SYSTEM_OWNER) return user;

  await ensureRoleDefinitions(Role);
  const role = await Role.findOne({ key: user.role }).select("permissions");
  if (!roleHasPermission(
    user.role,
    permission,
    role?.permissions,
    user.permissionOverrides
  )) {
    throw new ApiError(403, "You do not have permission to perform this action.");
  }
  return user;
}

export async function requireOrganizationAccess(user, organizationId, manage = false) {
  const organization = await Organization.findById(organizationId);
  if (!organization) throw new ApiError(404, "Organization not found.");
  if (
    organization.status !== "active" &&
    user.role !== USER_ROLES.SYSTEM_OWNER
  ) {
    throw new ApiError(404, "Organization not found.");
  }

  const membership = await OrganizationMembership.findOne({
    organizationId: organization._id,
    userId: user._id,
  });
  if (
    !canAccessOrganization({
      userId: user._id,
      userRole: user.role,
      ownerId: organization.ownerId,
      membershipRole: membership?.role,
      manage,
    })
  ) {
    throw new ApiError(404, "Organization not found.");
  }

  return organization;
}

export function isValidObjectId(value) {
  return /^[a-f\d]{24}$/i.test(String(value));
}
