import { YouTubeMetadataError } from "./youtube.js";

export function youtubeLiveStatus(video, { allowReplay = false } = {}) {
  if (!video || !["public", "unlisted"].includes(video.status?.privacyStatus) || video.status?.embeddable !== true) {
    return "unavailable";
  }
  if (video.snippet?.liveBroadcastContent === "live") return allowReplay ? "unavailable" : "live";
  if (video.snippet?.liveBroadcastContent === "upcoming") return allowReplay ? "unavailable" : "upcoming";
  if ((video.liveStreamingDetails?.actualEndTime || allowReplay) && video.status.uploadStatus === "uploaded") return "processing";
  if (video.status.uploadStatus === "processed" && (video.liveStreamingDetails?.actualEndTime || (allowReplay && video.snippet?.liveBroadcastContent === "none"))) return "ended";
  if (video.liveStreamingDetails?.actualEndTime && !video.status.uploadStatus) return "ended";
  return "unavailable";
}

export async function fetchYouTubeLiveStatus(videoId, { fetchVideo = fetch, apiKey = process.env.YOUTUBE_API_KEY, allowReplay = false } = {}) {
  if (!/^[A-Za-z0-9_-]{11}$/.test(String(videoId))) {
    throw new YouTubeMetadataError("Enter a valid YouTube video link.", 400);
  }
  if (!apiKey) throw new YouTubeMetadataError("YouTube status verification is not configured. The system owner must set YOUTUBE_API_KEY on the server and restart the app.", 503);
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
  return youtubeLiveStatus(payload?.items?.[0], { allowReplay });
}
