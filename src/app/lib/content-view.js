import ContentView from "@/app/models/ContentView";

export async function recordContentView(resourceType, resourceId, viewerHash) {
  try {
    await ContentView.updateOne(
      { resourceType, resourceId, viewerHash },
      { $setOnInsert: { resourceType, resourceId, viewerHash } },
      { upsert: true }
    );
  } catch (error) {
    if (error?.code !== 11000) throw error;
  }
}
