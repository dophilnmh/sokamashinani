"use client";

import { useEffect, useRef, useState } from "react";

let playerApiPromise;

function loadYouTubePlayerApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!playerApiPromise) {
    playerApiPromise = new Promise((resolve, reject) => {
      window.onYouTubeIframeAPIReady = () => resolve(window.YT);
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => reject(new Error("YouTube playback could not be loaded."));
      document.head.appendChild(script);
    });
  }
  return playerApiPromise;
}

function playerErrorMessage(code) {
  if (code === 2) return "YouTube rejected the video identifier.";
  if (code === 5) return "YouTube could not play this video in the embedded player.";
  if (code === 100) return "This YouTube video was deleted, made private, or is unavailable.";
  if (code === 101 || code === 150) return "The video owner does not allow embedded playback.";
  if (code === 153) return "YouTube could not verify this playback request.";
  return "YouTube could not play this video. It may be unavailable or embedding-restricted.";
}

export default function YouTubePlayer({ videoId, access, expiresAt, onExpire, onUnavailable }) {
  const containerRef = useRef(null);
  const playerRef = useRef(null);
  const [playerError, setPlayerError] = useState("");

  useEffect(() => {
    let active = true;
    loadYouTubePlayerApi()
      .then((youtube) => {
        if (!active || !containerRef.current) return;
        playerRef.current = new youtube.Player(containerRef.current, {
          videoId,
          playerVars: {
            controls: 1,
            playsinline: 1,
            rel: 0,
            origin: window.location.origin,
          },
          events: {
            onError: (event) => {
              const message = playerErrorMessage(event.data);
              setPlayerError(message);
              onUnavailable(message);
            },
          },
        });
      })
      .catch((error) => {
        if (active) {
          setPlayerError(error.message);
          onUnavailable(error.message);
        }
      });
    return () => {
      active = false;
      playerRef.current?.destroy();
      playerRef.current = null;
    };
  }, [videoId, onUnavailable]);

  useEffect(() => {
    if (access !== "preview" || !expiresAt) return undefined;
    const timer = window.setInterval(() => {
      if (Date.now() >= new Date(expiresAt).getTime()) {
        playerRef.current?.pauseVideo();
        onExpire();
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [access, expiresAt, onExpire]);

  return (
    <div className="space-y-2">
      <div className="aspect-video overflow-hidden rounded-xl bg-black">
        <div ref={containerRef} className="h-full w-full" />
      </div>
      {playerError && <p role="alert" className="text-sm text-destructive">{playerError}</p>}
    </div>
  );
}
