import { YouTubeMetadataError } from "./youtube.js";

export function youtubeLiveStatus(video) {
  if (!video || !["public", "unlisted"].includes(video.status?.privacyStatus) || video.status?.embeddable !== true) {
    return "unavailable";
  }
  if (video.snippet?.liveBroadcastContent === "live") return "live";
  if (video.snippet?.liveBroadcastContent === "upcoming") return "upcoming";
  if (video.liveStreamingDetails?.actualEndTime && (!video.status.uploadStatus || video.status.uploadStatus === "processed")) return "ended";
  return "unavailable";
}

export async function fetchYouTubeLiveStatus(videoId, { fetchVideo = fetch, apiKey = process.env.YOUTUBE_API_KEY } = {}) {
  if (!/^[A-Za-z0-9_-]{11}$/.test(String(videoId))) {
    throw new YouTubeMetadataError("Enter a valid YouTube video link.", 400);
  }
  if (!apiKey) throw new YouTubeMetadataError("YouTube status verification is not configured.", 503);
  const url = new URL("https://www.googleapis.com/youtube/v3/videos");
  url.searchParams.set("part", "snippet,status,liveStreamingDetails");
  url.searchParams.set("id", videoId);
  url.searchParams.set("key", apiKey);
  let response;
  try {
    response = await fetchVideo(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  } catch {
    throw new YouTubeMetadataError("YouTube could not be reached. Try again shortly.", 502);
  }
  if (!response.ok) throw new YouTubeMetadataError("YouTube could not verify this broadcast.", 502);
  const payload = await response.json();
  return youtubeLiveStatus(payload?.items?.[0]);
}
