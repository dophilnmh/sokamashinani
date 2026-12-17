import { NextResponse } from "next/server";
import PlatformSetting from "@/app/models/PlatformSetting";
import connect from "@/app/utils/db";
import { apiErrorResponse, ApiError, readJson } from "@/app/lib/api";
import { requirePermission } from "@/app/lib/authz";
import { writeAuditLog } from "@/app/lib/audit";
import { DEFAULT_HIGHLIGHT_SETTINGS } from "@/app/lib/highlight-settings";
import { DEFAULT_LIVE_STREAM_SETTINGS } from "@/app/lib/live-broadcast";
import { parsePurchaseTypeEntries } from "@/app/lib/purchase-types.mjs";

const defaultSettings = {
  platformName: "Sokamashinani",
  tagline: "Local football, closer to the action.",
  supportEmail: "",
  currency: "KES",
  timezone: "Africa/Nairobi",
  customPurchaseTypeLabels: "",
  ...DEFAULT_HIGHLIGHT_SETTINGS,
  ...DEFAULT_LIVE_STREAM_SETTINGS,
};

const stringFields = [
  "platformName",
  "tagline",
  "supportEmail",
  "currency",
  "timezone",
  "defaultLiveStreamAccessPolicy",
  "customPurchaseTypeLabels",
];
const numericFields = {
  defaultHighlightPriceKES: { min: 0, max: 100000 },
  highlightPreviewSeconds: { min: 0, max: 3600 },
  highlightAccessDays: { min: 0, max: 3650 },
  defaultLiveStreamPreviewMinutes: { min: 2, max: 10 },
  defaultLiveStreamPriceKES: { min: 0, max: 100000 },
};
const allowedFields = [...stringFields, ...Object.keys(numericFields)];

export async function GET() {
  try {
    await requirePermission("settings:manage");
    await connect();
    const setting = await PlatformSetting.findOne({ key: "platform" }).lean();
    return NextResponse.json({
      settings: { ...defaultSettings, ...(setting?.values || {}) },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(request) {
  try {
    const actor = await requirePermission("settings:manage");
    const body = await readJson(request);
    if (!body.settings || typeof body.settings !== "object" || Array.isArray(body.settings)) {
      throw new ApiError(400, "Settings must be an object.");
    }

    const updates = {};
    for (const [key, value] of Object.entries(body.settings)) {
      if (!allowedFields.includes(key)) {
        throw new ApiError(400, `Invalid platform setting: ${key}.`);
      }
      if (stringFields.includes(key)) {
        const maximumLength = key === "customPurchaseTypeLabels" ? 2000 : 200;
        if (typeof value !== "string" || value.length > maximumLength) {
          throw new ApiError(400, `Invalid platform setting: ${key}.`);
        }
        if (key === "customPurchaseTypeLabels") {
          try {
            parsePurchaseTypeEntries(value, { requirePrice: true });
          } catch (error) {
            throw new ApiError(
              400,
              error.message
            );
          }
        }
        if (
          key === "defaultLiveStreamAccessPolicy" &&
          value !== "rest_of_broadcast"
        ) {
          throw new ApiError(400, "Live stream access lasts for the rest of the broadcast.");
        }
        updates[key] = value.trim();
      } else {
        const { min, max } = numericFields[key];
        if (!Number.isInteger(value) || value < min || value > max) {
          throw new ApiError(400, `${key} must be a whole number from ${min} to ${max}.`);
        }
        if (
          key === "defaultLiveStreamPreviewMinutes" &&
          ![2, 5, 10].includes(value)
        ) {
          throw new ApiError(400, "Live stream preview must be 2, 5 or 10 minutes.");
        }
        updates[key] = value;
      }
    }
    if (!Object.keys(updates).length) {
      throw new ApiError(400, "Provide at least one supported setting.");
    }

    await connect();
    const existing = await PlatformSetting.findOne({ key: "platform" }).lean();
    const values = { ...defaultSettings, ...(existing?.values || {}), ...updates };
    await PlatformSetting.findOneAndUpdate(
      { key: "platform" },
      { $set: { values, updatedBy: actor._id } },
      { upsert: true, new: true, runValidators: true }
    );
    await writeAuditLog({
      actorId: actor._id,
      actorRole: actor.role,
      action: "platform.settings_updated",
      resourceType: "platform_settings",
      resourceId: "platform",
      metadata: updates,
    });

    return NextResponse.json({ settings: values });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
