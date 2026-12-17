import { timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import User from "@/app/models/User";
import { apiErrorResponse, ApiError, readJson } from "@/app/lib/api";
import { writeAuditLog } from "@/app/lib/audit";
import { ensureRoleDefinitions, USER_ROLES } from "@/app/lib/roles";
import { isValidPassword } from "@/app/lib/password";
import Role from "@/app/models/Role";
import connect from "@/app/utils/db";

export async function POST(request) {
  try {
    const body = await readJson(request);
    const expectedSecret = process.env.ADMIN_CREATION_SECRET;
    const suppliedSecret =
      typeof body.secret === "string" ? body.secret : "";
    if (!expectedSecret) {
      throw new ApiError(503, "Owner bootstrap is not configured.");
    }
    const expectedBytes = Buffer.from(expectedSecret);
    const suppliedBytes = Buffer.from(suppliedSecret);
    if (
      expectedBytes.length !== suppliedBytes.length ||
      !timingSafeEqual(expectedBytes, suppliedBytes)
    ) {
      throw new ApiError(403, "The bootstrap secret is invalid.");
    }

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!name || name.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new ApiError(400, "Provide a valid name and email address.");
    }
    if (!isValidPassword(password)) {
      throw new ApiError(400, "Password must be 8–128 characters and no more than 72 UTF-8 bytes.");
    }

    await connect();
    await ensureRoleDefinitions(Role);
    if (await User.exists({ role: USER_ROLES.SYSTEM_OWNER })) {
      throw new ApiError(409, "The initial system owner has already been created.");
    }

    const owner = await User.create({
      name,
      email,
      password: await bcrypt.hash(password, 12),
      role: USER_ROLES.SYSTEM_OWNER,
      accountStatus: "active",
      emailVerifiedAt: new Date(),
    });
    await writeAuditLog({
      actorId: owner._id,
      actorRole: owner.role,
      action: "owner.bootstrap_completed",
      resourceType: "user",
      resourceId: owner._id,
    });

    return NextResponse.json(
      { message: "System owner created. Sign in to continue." },
      { status: 201 }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
