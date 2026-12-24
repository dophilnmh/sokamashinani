const HOSTS = new Set(["facebook.com", "www.facebook.com", "m.facebook.com", "web.facebook.com"]);

export function parseFacebookVideoUrl(value) {
  if (typeof value !== "string" || value.length > 2000) return null;
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !HOSTS.has(url.hostname.toLowerCase()) || url.username || url.password || url.port) return null;
  const parts = url.pathname.split("/").filter(Boolean);
  let id;
  if (parts[0] === "watch" && (parts.length === 1 || (parts.length === 2 && parts[1] === "live"))) {
    id = url.searchParams.get("v");
    return /^\d+$/.test(id || "") ? `https://www.facebook.com/watch/?v=${id}` : null;
  }
  if (parts[0] === "video.php" && parts.length === 1) {
    id = url.searchParams.get("v");
    return /^\d+$/.test(id || "") ? `https://www.facebook.com/watch/?v=${id}` : null;
  }
  if (parts[0] === "reel" && parts.length === 2 && /^\d+$/.test(parts[1])) {
    return `https://www.facebook.com/reel/${parts[1]}/`;
  }
  if (parts.length === 3 && /^[A-Za-z0-9._-]+$/.test(parts[0]) && parts[1] === "videos" && /^\d+$/.test(parts[2])) {
    return `https://www.facebook.com/${parts[0]}/videos/${parts[2]}/`;
  }
  return null;
}

export function facebookEmbedUrl(videoUrl) {
  const normalized = parseFacebookVideoUrl(videoUrl);
  if (!normalized) return null;
  const embed = new URL("https://www.facebook.com/plugins/video.php");
  embed.searchParams.set("href", normalized);
  embed.searchParams.set("show_text", "false");
  return embed.toString();
}
