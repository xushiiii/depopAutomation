/**
 * Shared photo-upload banner. Loaded before each site content script.
 * Drawn from the content-script world (more reliable than background
 * executeScript alone across machines/profiles).
 */
(function () {
  const PHOTO_PROGRESS_ID = "listing-helper-photo-progress";

  function showPhotoProgress(text, { done = false, error = false } = {}) {
    let el = document.getElementById(PHOTO_PROGRESS_ID);
    if (done) {
      if (el) {
        el.remove();
      }
      return true;
    }

    const root = document.body || document.documentElement;
    if (!root) {
      return false;
    }

    if (!el) {
      el = document.createElement("div");
      el.id = PHOTO_PROGRESS_ID;
      Object.assign(el.style, {
        position: "fixed",
        top: "20px",
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: "2147483647",
        padding: "12px 20px",
        borderRadius: "10px",
        color: "#fff",
        fontFamily: "system-ui, sans-serif",
        fontSize: "15px",
        fontWeight: "700",
        lineHeight: "1.35",
        boxShadow: "0 6px 24px rgba(0,0,0,0.35)",
        pointerEvents: "none",
        minWidth: "280px",
        maxWidth: "min(520px, 92vw)",
        textAlign: "center",
        whiteSpace: "pre-line",
      });
      root.appendChild(el);
    }

    el.style.background = error
      ? "rgba(160, 30, 30, 0.95)"
      : "rgba(20, 20, 20, 0.92)";
    el.textContent = text || "Uploading photos…";
    return true;
  }

  window.__listingHelperShowPhotoProgress = showPhotoProgress;

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== "SHOW_PHOTO_PROGRESS") {
      return false;
    }
    try {
      const shown = showPhotoProgress(message.text || "", {
        done: Boolean(message.done),
        error: Boolean(message.error),
      });
      sendResponse({ ok: true, shown: Boolean(shown) });
    } catch (error) {
      sendResponse({ ok: false, shown: false, error: error?.message || String(error) });
    }
    return false;
  });
})();
