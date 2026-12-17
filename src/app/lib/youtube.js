const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;
const ALLOWED_HOSTS = new Set([
  "youtu.be",
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);

export class YouTubeMetadataError extends Error {
  constructor(message, status = 422) {
    super(message);
    this.name = "YouTubeMetadataError";
    this.status = status;
  }
}

export function parseYouTubeVideoId(value) {
  if (typeof value !== "string" || value.length > 2000) return null;
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !ALLOWED_HOSTS.has(url.hostname.toLowerCase())) {
    return null;
  }

  let videoId = "";
  if (url.hostname.toLowerCase() === "youtu.be") {
    videoId = url.pathname.split("/").filter(Boolean)[0] || "";
  } else if (url.pathname === "/watch") {
    videoId = url.searchParams.get("v") || "";
  } else {
    const segments = url.pathname.split("/").filter(Boolean);
    if (["embed", "shorts", "live"].includes(segments[0])) {
      videoId = segments[1] || "";
    }
  }
  return VIDEO_ID_PATTERN.test(videoId) ? videoId : null;
}

export function parseYouTubeDuration(value) {
  if (typeof value !== "string") return null;
  const match = value.match(
    /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/
  );
  if (!match) return null;
  const seconds =
    Number(match[1] || 0) * 3600 +
    Number(match[2] || 0) * 60 +
    Number(match[3] || 0);
  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : null;
}

export async function fetchYouTubeMetadata(videoId) {
  if (!VIDEO_ID_PATTERN.test(String(videoId))) {
    throw new YouTubeMetadataError("Enter a valid YouTube video link.");
  }
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    throw new YouTubeMetadataError(
      "YouTube metadata is not configured. Contact the platform owner.",
      503
    );
  }

  const url = new URL("https://www.googleapis.com/youtube/v3/videos");
  url.searchParams.set("part", "snippet,contentDetails,status");
  url.searchParams.set("id", videoId);
  url.searchParams.set("key", apiKey);

  let response;
  try {
    response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new YouTubeMetadataError(
      "YouTube could not be reached. Try again shortly.",
      502
    );
  }
  if (!response.ok) {
    throw new YouTubeMetadataError(
      "YouTube could not verify this video. Check the link and try again.",
      502
    );
  }

  const payload = await response.json();
  const video = payload?.items?.[0];
  if (!video) {
    throw new YouTubeMetadataError(
      "This YouTube video is deleted, private, or unavailable."
    );
  }
  if (video.status?.privacyStatus === "private") {
    throw new YouTubeMetadataError("Private YouTube videos cannot be published.");
  }
  if (video.status?.embeddable !== true) {
    throw new YouTubeMetadataError(
      "This YouTube video does not allow embedded playback."
    );
  }
  const durationSeconds = parseYouTubeDuration(video.contentDetails?.duration);
  const thumbnail =
    video.snippet?.thumbnails?.maxres ||
    video.snippet?.thumbnails?.high ||
    video.snippet?.thumbnails?.medium ||
    video.snippet?.thumbnails?.default;
  if (!durationSeconds || !video.snippet?.title || !thumbnail?.url) {
    throw new YouTubeMetadataError(
      "YouTube returned incomplete metadata for this video.",
      502
    );
  }

  return {
    youtubeVideoId: videoId,
    youtubeTitle: String(video.snippet.title).slice(0, 200),
    thumbnailUrl: String(thumbnail.url).slice(0, 1000),
    durationSeconds,
    availabilityStatus: "available",
    availabilityMessage: "",
    checkedAt: new Date(),
  };
}
