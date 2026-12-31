(function () {
  "use strict";

  const cfg = window.RECAP_CONFIG;
  if (!cfg) return;

  const screens = {
    cover: document.getElementById("screen-cover"),
    hub: document.getElementById("screen-hub"),
    memories: document.getElementById("screen-memories"),
    song: document.getElementById("screen-song"),
    letter: document.getElementById("screen-letter"),
    camera: document.getElementById("screen-camera"),
    wishes: document.getElementById("screen-wishes")
  };

  const homeBtn = document.getElementById("home-btn");
  const bgSoundBtn = document.getElementById("bg-sound-btn");
  const coverVinyl = document.getElementById("cover-vinyl");
  const startRecapBtn = document.getElementById("start-recap-btn");

  const openedGifts = new Set();
  let bgPlayer = null;
  let featuredPlayer = null;
  let bgReady = false;
  let bgUserMuted = false;
  let bgStarted = false;
  let featuredPlaying = false;
  let letterTyped = false;
  let currentCamIndex = 0;

  /* ------------------------------------------------------------------------
     HYDRATE TEXT & IMAGES FROM CONFIG
     ------------------------------------------------------------------------ */

  document.title = cfg.pageTitle;
  document.getElementById("cover-names").textContent = cfg.coupleNames;
  document.getElementById("env-initial").textContent = cfg.envelopeInitial;
  document.getElementById("letter-to").textContent = cfg.letterTo;
  document.getElementById("letter-from").textContent = cfg.letterFrom;
  document.getElementById("featured-song-title").textContent = cfg.featuredSong.title;
  document.getElementById("featured-song-artist").textContent = cfg.featuredSong.artist;
  document.getElementById("wishes-signature").textContent = cfg.coupleNames;

  // Render 3 Polaroids
  const polaroidScatter = document.getElementById("polaroid-scatter");
  const modal = document.getElementById("polaroid-modal");
  const modalImg = document.getElementById("modal-photo-img");
  const modalCaption = document.getElementById("modal-photo-caption");

  cfg.polaroids.forEach((p, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `polaroid-card polaroid-card--${idx}`;
    btn.innerHTML = `
      <span class="polaroid-heart-tag" aria-hidden="true">♡</span>
      <div class="polaroid-img-wrap"><img src="${p.src}" alt="${p.caption}" /></div>
      <p class="polaroid-caption"></p>
    `;
    btn.querySelector(".polaroid-caption").textContent = p.caption;
    btn.addEventListener("click", () => {
      modalImg.src = p.src;
      modalCaption.textContent = p.caption;
      modal.classList.remove("is-hidden");
    });
    polaroidScatter.appendChild(btn);
  });

  modal.addEventListener("click", () => modal.classList.add("is-hidden"));

  // Render 3 Wish Cards
  const wishGrid = document.getElementById("wish-cards-grid");
  cfg.wishes.forEach((wishText, i) => {
    const card = document.createElement("div");
    card.className = "wish-cloud-card";
    card.style.animationDelay = `${i * 0.14}s`;
    card.innerHTML = `<span class="wish-cloud-face" aria-hidden="true">^ ◡ ^</span><p class="wish-cloud-text"></p>`;
    card.querySelector(".wish-cloud-text").textContent = wishText;
    wishGrid.appendChild(card);
  });

  /* ------------------------------------------------------------------------
     DUAL AUDIO / VIDEO ENGINE (LOCAL MP3/MP4 FALLBACK + YOUTUBE IFRAME)
     ------------------------------------------------------------------------ */

  const originParam =
    window.location.protocol.startsWith("http") && window.location.origin
      ? window.location.origin
      : "";

  let bgAudioEl = null;

  function setupMedia() {
    // Prefer local MP3/MP4 if provided in config (zero embed restrictions)
    if (cfg.backgroundMusic.audioSrc) {
      bgAudioEl = new Audio(cfg.backgroundMusic.audioSrc);
      bgAudioEl.loop = true;
      bgAudioEl.volume = 0.75;
      bgAudioEl.addEventListener("canplay", () => {
        bgReady = true;
      });
      bgAudioEl.addEventListener("play", () => updateSoundButtonUI(true));
      bgAudioEl.addEventListener("pause", () => updateSoundButtonUI(false));
      bgAudioEl.addEventListener("error", () => {
        bgAudioEl = null;
        loadYouTubeAPI();
      });
      return;
    }
    loadYouTubeAPI();
  }

  function loadYouTubeAPI() {
    mountFeaturedIframe();
    if (window.YT && window.YT.Player) {
      initBgYouTubePlayer();
      return;
    }
    const tag = document.createElement("script");
    tag.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(tag);
  }

  window.onYouTubeIframeAPIReady = initBgYouTubePlayer;

  function updateSoundButtonUI(playing) {
    bgSoundBtn.classList.toggle("is-playing", playing && !bgUserMuted);
    bgSoundBtn.classList.toggle("is-muted", bgUserMuted);
    coverVinyl.classList.toggle("is-spinning", playing && !bgUserMuted);
  }

  function buildYouTubeIframe(id, videoId, extraParams) {
    const iframe = document.createElement("iframe");
    iframe.id = id;
    const originQuery = originParam ? `&origin=${encodeURIComponent(originParam)}` : "";
    iframe.src = `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?rel=0&enablejsapi=1&playsinline=1${extraParams || ""}${originQuery}`;
    iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    iframe.allowFullscreen = true;
    return iframe;
  }

  function mountFeaturedIframe() {
    const songDisc = document.getElementById("song-card-disc");
    const featuredWrap = document.getElementById("featured-yt-frame");
    featuredWrap.innerHTML = "";

    const renderLocalMedia = (src) => {
      featuredWrap.innerHTML = "";
      const isAudioOnly = /\.(mp3|m4a|wav|ogg)$/i.test(src);
      if (isAudioOnly) {
        const audio = new Audio(src);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "song-thumb-cover";
        btn.setAttribute("aria-label", "Play or pause " + cfg.featuredSong.title);
        btn.innerHTML = `<img src="${cfg.featuredSong.thumbnailSrc || ""}" alt="${cfg.featuredSong.title}" /><span class="song-thumb-play">▶</span>`;
        const iconSpan = btn.querySelector(".song-thumb-play");
        btn.addEventListener("click", () => {
          if (audio.paused) {
            audio.play().catch(() => {});
          } else {
            audio.pause();
          }
        });
        audio.addEventListener("play", () => {
          featuredPlaying = true;
          iconSpan.textContent = "❚❚";
          songDisc.classList.add("is-spinning");
          pauseBgMusic();
        });
        audio.addEventListener("pause", () => {
          featuredPlaying = false;
          iconSpan.textContent = "▶";
          songDisc.classList.remove("is-spinning");
          if (bgStarted && !bgUserMuted) resumeBgMusic();
        });
        audio.addEventListener("ended", () => {
          featuredPlaying = false;
          iconSpan.textContent = "▶";
          songDisc.classList.remove("is-spinning");
          if (bgStarted && !bgUserMuted) resumeBgMusic();
        });
        featuredWrap.appendChild(btn);
        btn._audioEl = audio;
        return;
      }

      const video = document.createElement("video");
      video.controls = true;
      video.playsInline = true;
      if (cfg.featuredSong.thumbnailSrc) video.poster = cfg.featuredSong.thumbnailSrc;
      video.src = src;
      video.style.objectFit = "cover";
      video.addEventListener("play", () => {
        featuredPlaying = true;
        songDisc.classList.add("is-spinning");
        pauseBgMusic();
      });
      video.addEventListener("pause", () => {
        featuredPlaying = false;
        songDisc.classList.remove("is-spinning");
        if (bgStarted && !bgUserMuted) resumeBgMusic();
      });
      video.addEventListener("ended", () => {
        featuredPlaying = false;
        songDisc.classList.remove("is-spinning");
        if (bgStarted && !bgUserMuted) resumeBgMusic();
      });
      featuredWrap.appendChild(video);
    };

    if (cfg.featuredSong.mediaSrc) {
      renderLocalMedia(cfg.featuredSong.mediaSrc);
      return;
    }

    const mountYtEmbed = (autoplay) => {
      featuredWrap.innerHTML = "";
      const iframe = buildYouTubeIframe(
        "featured-yt-iframe",
        cfg.featuredSong.youtubeId,
        autoplay ? "&autoplay=1" : ""
      );
      featuredWrap.appendChild(iframe);

      iframe.addEventListener("load", () => {
        try {
          iframe.contentWindow.postMessage(
            JSON.stringify({ event: "listening", id: "featured-yt-iframe" }),
            "https://www.youtube.com"
          );
        } catch (_) {}
      });
    };

    if (cfg.featuredSong.thumbnailSrc) {
      const thumbBtn = document.createElement("button");
      thumbBtn.type = "button";
      thumbBtn.className = "song-thumb-cover";
      thumbBtn.setAttribute("aria-label", "Play " + cfg.featuredSong.title);
      thumbBtn.innerHTML = `<img src="${cfg.featuredSong.thumbnailSrc}" alt="${cfg.featuredSong.title}" /><span class="song-thumb-play">▶</span>`;
      thumbBtn.addEventListener("click", () => {
        mountYtEmbed(true);
      });
      featuredWrap.appendChild(thumbBtn);

      // Subtle fallback link underneath card footer if YouTube restricts embedding
      const cardFooter = document.querySelector(".song-card");
      if (cardFooter && !cardFooter.querySelector(".song-yt-fallback-link")) {
        const link = document.createElement("a");
        link.className = "song-yt-fallback-link";
        link.href = `https://youtu.be/${encodeURIComponent(cfg.featuredSong.youtubeId)}`;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "Open on YouTube ↗";
        cardFooter.appendChild(link);
      }
    } else {
      mountYtEmbed(false);
    }

    window.addEventListener("message", (event) => {
      if (event.origin !== "https://www.youtube.com") return;
      let data;
      try {
        data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
      } catch (_) {
        return;
      }
      if (data && data.event === "infoDelivery" && data.info && typeof data.info.playerState === "number") {
        const state = data.info.playerState;
        if (state === 1) {
          featuredPlaying = true;
          songDisc.classList.add("is-spinning");
          pauseBgMusic();
        } else if (state === 0 || state === 2) {
          featuredPlaying = false;
          songDisc.classList.remove("is-spinning");
          if (bgStarted && !bgUserMuted) resumeBgMusic();
        }
      }
    });
  }

  function initBgYouTubePlayer() {
    if (bgPlayer) return;
    const host = document.getElementById("bg-yt-host");
    host.innerHTML = "";
    const startSec = Number(cfg.backgroundMusic.startSeconds || 0);
    const iframe = buildYouTubeIframe("bg-yt-iframe", cfg.backgroundMusic.youtubeId, `&controls=0&start=${startSec}`);
    iframe.width = "240";
    iframe.height = "135";
    host.appendChild(iframe);

    bgPlayer = new window.YT.Player("bg-yt-iframe", {
      events: {
        onReady: () => {
          bgReady = true;
          if (bgStarted && !bgUserMuted && !featuredPlaying) {
            startBackgroundMusic();
          }
        },
        onStateChange: (e) => {
          if (e.data === window.YT.PlayerState.ENDED) {
            bgPlayer.seekTo(startSec, true);
            bgPlayer.playVideo();
          }
          updateSoundButtonUI(
            e.data === window.YT.PlayerState.PLAYING || e.data === window.YT.PlayerState.BUFFERING
          );
        },
        onError: (e) => {
          console.warn("Background YouTube player error:", e.data, cfg.backgroundMusic.youtubeId);
          bgSoundBtn.title = "Background YouTube video unavailable or embed-blocked (code " + e.data + ")";
          updateSoundButtonUI(false);
        }
      }
    });
  }

  function pauseBgMusic() {
    if (bgAudioEl) {
      bgAudioEl.pause();
    } else if (bgPlayer && bgReady) {
      bgPlayer.pauseVideo();
    }
  }

  function resumeBgMusic() {
    if (bgAudioEl) {
      bgAudioEl.play().catch(() => {});
    } else if (bgPlayer && bgReady) {
      bgPlayer.playVideo();
    }
  }

  function startBackgroundMusic() {
    bgStarted = true;
    if (bgUserMuted) return;
    if (bgAudioEl) {
      const startAt = Number(cfg.backgroundMusic.startSeconds || 0);
      if (bgAudioEl.currentTime < startAt) {
        try { bgAudioEl.currentTime = startAt; } catch (_) {}
      }
      bgAudioEl.play().catch(() => {});
      updateSoundButtonUI(true);
      return;
    }
    if (!bgReady || !bgPlayer) return;
    try {
      const state = bgPlayer.getPlayerState ? bgPlayer.getPlayerState() : -1;
      if (state === 1 || state === 3) return;
      bgPlayer.unMute();
      bgPlayer.setVolume(80);
      bgPlayer.playVideo();
      updateSoundButtonUI(true);
    } catch (_) {}
  }

  // Only unmute/start if initial autoplay was blocked by browser before user gesture
  document.addEventListener("pointerdown", () => {
    if (!bgStarted || bgUserMuted || featuredPlaying || !bgReady || !bgPlayer) return;
    try {
      const state = bgPlayer.getPlayerState ? bgPlayer.getPlayerState() : -1;
      if (bgPlayer.isMuted && bgPlayer.isMuted()) {
        bgPlayer.unMute();
        bgPlayer.setVolume(80);
      }
      // Only trigger playVideo if player is unstarted (-1), paused (2), or cued (5) — never while playing (1) or buffering (3)
      if (state === -1 || state === 2 || state === 5) {
        bgPlayer.playVideo();
      }
    } catch (_) {}
  });

  bgSoundBtn.addEventListener("click", () => {
    bgUserMuted = !bgUserMuted;
    if (!bgUserMuted) {
      bgStarted = true;
      if (!featuredPlaying) {
        if (bgAudioEl) resumeBgMusic();
        else if (bgPlayer && bgReady) startBackgroundMusic();
      }
    } else {
      pauseBgMusic();
    }
    updateSoundButtonUI(!bgUserMuted);
  });

  /* ------------------------------------------------------------------------
     SCREEN NAVIGATION & GIFT PROGRESS
     ------------------------------------------------------------------------ */

  function showScreen(name) {
    Object.entries(screens).forEach(([key, el]) => {
      el.hidden = key !== name;
    });
    window.scrollTo({ top: 0, behavior: "smooth" });

    // Leaving the featured song screen pauses Gift 2 media and resumes Kho Gaye
    if (name !== "song") {
      const localVideo = document.querySelector("#featured-yt-frame video");
      const thumbCover = document.querySelector(".song-thumb-cover");
      const ytIframe = document.getElementById("featured-yt-iframe");
      if (localVideo && !localVideo.paused) {
        localVideo.pause();
      }
      if (thumbCover && thumbCover._audioEl && !thumbCover._audioEl.paused) {
        thumbCover._audioEl.pause();
      }
      if (ytIframe && featuredPlaying) {
        try {
          ytIframe.contentWindow.postMessage(
            JSON.stringify({ event: "command", func: "pauseVideo", args: [] }),
            "https://www.youtube.com"
          );
        } catch (_) {}
      }
    }
  }

  function refreshHubUI() {
    const count = openedGifts.size;
    document.getElementById("hub-progress").textContent = `${count} of 3 opened`;

    ["memories", "song", "message"].forEach((g) => {
      const badge = document.getElementById(`badge-${g}`);
      badge.textContent = openedGifts.has(g) ? "✓ opened" : "";
    });

    const heartBtn = document.getElementById("hub-pixel-heart-btn");
    const kicker = document.getElementById("hub-kicker");
    const title = document.getElementById("hub-title");

    if (count === 3) {
      kicker.textContent = "ALL THREE OPENED";
      title.innerHTML = "You opened <em>every</em> gift";
      heartBtn.classList.remove("is-hidden");
    } else {
      kicker.textContent = "THREE THINGS FROM OUR YEAR";
      title.innerHTML = "Pick a <em>surprise</em>";
      heartBtn.classList.add("is-hidden");
    }
  }

  startRecapBtn.addEventListener("click", () => {
    startBackgroundMusic();
    showScreen("hub");
  });

  homeBtn.addEventListener("click", () => showScreen("cover"));

  document.querySelectorAll(".gift-tile").forEach((tile) => {
    tile.addEventListener("click", () => {
      const gift = tile.dataset.gift;
      openedGifts.add(gift);
      refreshHubUI();

      if (gift === "memories") showScreen("memories");
      if (gift === "song") showScreen("song");
      if (gift === "message") showScreen("letter");
    });
  });

  document.querySelectorAll(".js-back-hub").forEach((btn) => {
    btn.addEventListener("click", () => {
      refreshHubUI();
      showScreen("hub");
    });
  });

  /* ------------------------------------------------------------------------
     SONG LIKE BUTTON
     ------------------------------------------------------------------------ */

  const songLikeBtn = document.getElementById("song-like-btn");
  songLikeBtn.addEventListener("click", () => {
    const liked = songLikeBtn.classList.toggle("is-liked");
    songLikeBtn.textContent = liked ? "♥" : "♡";
  });

  /* ------------------------------------------------------------------------
     ENVELOPE -> TYPEWRITER LETTER -> CAMERA ROLL
     ------------------------------------------------------------------------ */

  const envelopeBtn = document.getElementById("envelope-btn");
  const letterCard = document.getElementById("letter-card");
  const letterBody = document.getElementById("letter-body");

  envelopeBtn.addEventListener("click", () => {
    envelopeBtn.classList.add("is-hidden");
    letterCard.classList.remove("is-hidden");

    if (letterTyped) return;
    letterTyped = true;
    const text = cfg.letterText;
    let i = 0;
    const timer = setInterval(() => {
      i += 2;
      letterBody.textContent = text.slice(0, i);
      if (i >= text.length) {
        letterBody.textContent = text;
        clearInterval(timer);
      }
    }, 18);
  });

  document.getElementById("to-camera-btn").addEventListener("click", () => {
    renderCameraSlide();
    showScreen("camera");
  });

  document.getElementById("back-to-letter-btn").addEventListener("click", () => {
    showScreen("letter");
  });

  const camCounter = document.getElementById("cam-counter");
  const camPhoto = document.getElementById("cam-photo");
  const camEndCard = document.getElementById("cam-end-card");
  const camCaption = document.getElementById("cam-caption");

  function renderCameraSlide() {
    const total = cfg.cameraPhotos.length;
    if (currentCamIndex >= total) {
      camCounter.classList.add("is-hidden");
      camPhoto.classList.add("is-hidden");
      camEndCard.classList.remove("is-hidden");
      camCaption.textContent = "";
      return;
    }

    const item = cfg.cameraPhotos[currentCamIndex];
    camEndCard.classList.add("is-hidden");
    camCounter.classList.remove("is-hidden");
    camPhoto.classList.remove("is-hidden");
    camCounter.textContent = `${String(currentCamIndex + 1).padStart(3, "0")}/${String(total).padStart(3, "0")}`;
    camPhoto.src = item.src;
    camPhoto.alt = item.caption || "Memory roll photo";
    camCaption.textContent = item.caption || "";
  }

  document.getElementById("cam-next-btn").addEventListener("click", () => {
    if (currentCamIndex <= cfg.cameraPhotos.length - 1) {
      currentCamIndex += 1;
      renderCameraSlide();
    }
  });

  document.getElementById("cam-prev-btn").addEventListener("click", () => {
    if (currentCamIndex > 0) {
      currentCamIndex -= 1;
      renderCameraSlide();
    }
  });

  document.getElementById("cam-replay-btn").addEventListener("click", () => {
    currentCamIndex = 0;
    renderCameraSlide();
  });

  /* ------------------------------------------------------------------------
     FINAL PIXEL HEART -> 3 WISHES FOR 2027 -> WATCH AGAIN
     ------------------------------------------------------------------------ */

  const wishesGate = document.getElementById("wishes-gate");
  const wishesRevealed = document.getElementById("wishes-revealed");

  document.getElementById("hub-pixel-heart-btn").addEventListener("click", () => {
    wishesGate.classList.remove("is-hidden");
    wishesRevealed.classList.add("is-hidden");
    showScreen("wishes");
  });

  document.getElementById("reveal-wishes-btn").addEventListener("click", () => {
    wishesGate.classList.add("is-hidden");
    wishesRevealed.classList.remove("is-hidden");
  });

  document.getElementById("watch-again-btn").addEventListener("click", () => {
    openedGifts.clear();
    currentCamIndex = 0;
    envelopeBtn.classList.remove("is-hidden");
    letterCard.classList.add("is-hidden");
    refreshHubUI();
    showScreen("cover");
  });

  setupMedia();
})();
