import { NextResponse } from "next/server";
import MediaApplication from "@/app/models/MediaApplication";
import connect from "@/app/utils/db";
import { apiErrorResponse, ApiError, readJson } from "@/app/lib/api";
import { requirePermission } from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";

export async function GET() {
  try {
    const user = await requirePermission("media:read");
    await connect();
    const filter =
      user.role === USER_ROLES.SYSTEM_OWNER
        ? {}
        : { userId: user._id };
    const applications = await MediaApplication.find(filter)
      .sort({ createdAt: -1 })
      .populate("userId", "name email role")
      .lean();
    return NextResponse.json({ applications });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request) {
  try {
    const user = await requirePermission("media:apply");
    if (user.role !== USER_ROLES.PUBLIC_VISITOR) {
      throw new ApiError(403, "Only public visitor accounts can apply for broadcaster access.");
    }
    const body = await readJson(request);
    const stringFields = [
      "broadcasterName",
      "organizationName",
      "contactPerson",
      "phone",
      "email",
      "profileImageUrl",
      "description",
      "location",
    ];
    const details = Object.fromEntries(
      stringFields.map((field) => [
        field,
        typeof body[field] === "string" ? body[field].trim() : "",
      ])
    );
    if (
      body.portfolioLinks !== undefined &&
      !Array.isArray(body.portfolioLinks)
    ) {
      throw new ApiError(400, "Portfolio links must be provided as a list.");
    }
    const portfolioLinks = Array.isArray(body.portfolioLinks)
      ? body.portfolioLinks.map((link) => (typeof link === "string" ? link.trim() : ""))
      : [];
    if (
      !details.broadcasterName ||
      details.broadcasterName.length > 120 ||
      !details.organizationName ||
      details.organizationName.length > 120 ||
      !details.contactPerson ||
      details.contactPerson.length > 120 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email) ||
      details.email.length > 254 ||
      !/^\+?[\d\s()-]{7,30}$/.test(details.phone) ||
      details.profileImageUrl.length > 1000 ||
      (details.profileImageUrl && !/^https:\/\/\S+$/i.test(details.profileImageUrl)) ||
      !details.description ||
      details.description.length > 3000 ||
      !details.location ||
      details.location.length > 200 ||
      portfolioLinks.length > 10 ||
      portfolioLinks.some((link) => link.length > 500 || !/^https:\/\/\S+$/i.test(link))
    ) {
      throw new ApiError(400, "Provide valid broadcaster application details.");
    }

    await connect();
    const pending = await MediaApplication.exists({
      userId: user._id,
      status: "pending",
    });
    if (pending) throw new ApiError(409, "You already have an application under review.");
    const approved = await MediaApplication.exists({
      userId: user._id,
      status: { $in: ["approved", "suspended"] },
    });
    if (approved) throw new ApiError(409, "Your broadcaster access cannot be reapplied for while approved or suspended.");

    const application = await MediaApplication.create({
      userId: user._id,
      ...details,
      portfolioLinks,
    });
    return NextResponse.json({ application }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
