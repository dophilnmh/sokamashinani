import PlatformSetting from "@/app/models/PlatformSetting";

export const DEFAULT_HIGHLIGHT_SETTINGS = {
  defaultHighlightPriceKES: 100,
  highlightPreviewSeconds: 30,
  highlightAccessDays: 0,
};

export async function getHighlightSettings() {
  const setting = await PlatformSetting.findOne({ key: "platform" })
    .select("values")
    .lean();
  return { ...DEFAULT_HIGHLIGHT_SETTINGS, ...(setting?.values || {}) };
}
