const VINTED_QUEUE_URL = "http://127.0.0.1:8765/vinted";
const DEPOP_QUEUE_URL = "http://127.0.0.1:8765/depop";
const FACEBOOK_QUEUE_URL = "http://127.0.0.1:8765/facebook";
const VINTED_CREATE_URL = "https://www.vinted.com/items/new";
const DEPOP_CREATE_URL = "https://www.depop.com/products/create";
const FACEBOOK_CREATE_URL = "https://www.facebook.com/marketplace/create/item";

let vintedProcessingPromise = null;
let depopProcessingPromise = null;
let facebookProcessingPromise = null;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchJson(baseUrl, path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    cache: "no-store",
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Queue request failed (${response.status}).`);
  }
  return data;
}

async function waitForTabComplete(tabId, timeoutMs = 20000) {
  const current = await chrome.tabs.get(tabId);
  if (current.status === "complete") {
    return current;
  }

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      reject(new Error("Timed out waiting for the sell page to load."));
    }, timeoutMs);

    function listener(updatedTabId, changeInfo, tab) {
      if (updatedTabId === tabId && changeInfo.status === "complete") {
        clearTimeout(timeout);
        chrome.tabs.onUpdated.removeListener(listener);
        resolve(tab);
      }
    }

    chrome.tabs.onUpdated.addListener(listener);
  });
}

function contentFilesForPlatform(platform) {
  if (platform === "Depop") {
    return ["depop_content.js"];
  }
  if (platform === "Facebook") {
    return ["facebook_content.js"];
  }
  return ["vinted_mens_map.js", "content.js"];
}

async function openCreatePage(tabId, createUrl) {
  const tab = await chrome.tabs.get(tabId);
  const alreadyOnCreate =
    tab.url?.startsWith(createUrl) ||
    tab.url?.includes("/products/create") ||
    tab.url?.includes("/items/new") ||
    tab.url?.includes("/marketplace/create/item");

  if (!alreadyOnCreate) {
    await chrome.tabs.update(tabId, { url: createUrl });
    await waitForTabComplete(tabId);
  } else if (tab.status !== "complete") {
    await waitForTabComplete(tabId);
  }
  await sleep(1000);

  // Wait until the create form exists (SPAs often fire "complete" early).
  if (createUrl.includes("depop.com")) {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const [{ result } = {}] = await chrome.scripting.executeScript({
        target: { tabId },
        func: () => Boolean(document.querySelector("#description")),
      });
      if (result) {
        return;
      }
      await sleep(300);
    }
    const latest = await chrome.tabs.get(tabId);
    throw new Error(
      `Depop create form did not appear. Current tab: ${latest.url}`,
    );
  }

  if (createUrl.includes("facebook.com")) {
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      const [{ result } = {}] = await chrome.scripting.executeScript({
        target: { tabId },
        func: () =>
          [...document.querySelectorAll("span")].some(
            (node) => (node.textContent || "").trim() === "Title",
          ),
      });
      if (result) {
        return;
      }
      await sleep(400);
    }
    const latest = await chrome.tabs.get(tabId);
    throw new Error(
      `Facebook create form did not appear. Current tab: ${latest.url}`,
    );
  }
}

async function ensureContentScript(tabId, platform) {
  const tab = await chrome.tabs.get(tabId);
  const files = contentFilesForPlatform(platform);

  try {
    // Always inject. After extension reload, a leftover badge can look "active"
    // while the old message listener is dead.
    await chrome.scripting.executeScript({
      target: { tabId },
      files,
    });
  } catch (error) {
    throw new Error(
      `Could not inject ${platform} script into ${tab.url}: ${error.message}`,
    );
  }

  await sleep(500);

  let lastError;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      const ping = await chrome.tabs.sendMessage(tabId, { type: "PING" });
      if (
        (platform === "Depop" || platform === "Facebook") &&
        ping &&
        ping.createPage === false
      ) {
        throw new Error(
          `${platform} helper loaded, but this tab is not the create page (${ping.href || tab.url}).`,
        );
      }
      return ping;
    } catch (error) {
      lastError = error;
      await sleep(300);
    }
  }

  throw new Error(
    `${platform} content script did not respond on ${tab.url}. ${lastError?.message || ""}`.trim(),
  );
}

async function sendListing(tabId, listing, platform) {
  await ensureContentScript(tabId, platform);

  let lastError;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      return await chrome.tabs.sendMessage(tabId, {
        type: "FILL_QUEUE_LISTING",
        listing,
      });
    } catch (error) {
      lastError = error;
      await sleep(300);
    }
  }
  throw lastError || new Error("Could not reach the listing helper content script.");
}

async function processQueue({
  tabId,
  platform,
  queueUrl,
  createUrl,
  activeKey,
  errorKey,
  completedKey,
  remainingKey,
  setProcessingPromise,
}) {
  await chrome.storage.local.set({
    [activeKey]: true,
    [errorKey]: "",
  });

  let completed = 0;
  try {
    while (true) {
      const { item, queued } = await fetchJson(queueUrl, "/next");
      await chrome.storage.local.set({ [remainingKey]: queued });

      if (!item) {
        break;
      }

      await openCreatePage(tabId, createUrl);
      const result = await sendListing(tabId, item, platform);
      if (!result?.ok) {
        throw new Error(result?.error || `${platform} could not fill the listing.`);
      }

      await fetchJson(queueUrl, "/complete", {
        method: "POST",
        body: JSON.stringify({ id: item.id }),
      });
      completed += 1;
      await chrome.storage.local.set({
        [completedKey]: completed,
        [remainingKey]: Math.max(0, queued - 1),
      });

      await sleep(1800);
      await chrome.tabs.update(tabId, { url: createUrl });
      await waitForTabComplete(tabId);
      await sleep(600);
    }

    await chrome.storage.local.set({
      [activeKey]: false,
      [remainingKey]: 0,
    });
    return { ok: true, completed };
  } catch (error) {
    console.error(`[Listing Helper ${platform} queue]`, error);
    await chrome.storage.local.set({
      [activeKey]: false,
      [errorKey]: error.message,
    });
    throw error;
  } finally {
    setProcessingPromise(null);
  }
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function formatMb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Vinted rejects uploads over ~9 MB. Re-encode as JPEG under maxBytes
 * (resize + quality steps) using OffscreenCanvas in the service worker.
 * Never returns a buffer larger than maxBytes.
 */
async function compressImageIfNeeded(
  buffer,
  mimeType,
  {
    maxBytes = 6.5 * 1024 * 1024,
    maxDimension = 2048,
  } = {},
) {
  if (!buffer || buffer.byteLength <= maxBytes) {
    return { buffer, type: mimeType, filenameSuffix: null, compressed: false };
  }

  const sourceType = mimeType || "image/jpeg";
  const blob = new Blob([buffer], { type: sourceType });
  let bitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch (error) {
    throw new Error(
      `Could not decode photo (${formatMb(buffer.byteLength)}): ${error.message}`,
    );
  }

  let width = bitmap.width;
  let height = bitmap.height;
  const scale = Math.min(1, maxDimension / Math.max(width, height, 1));
  width = Math.max(1, Math.round(width * scale));
  height = Math.max(1, Math.round(height * scale));

  let quality = 0.85;
  let best = null;

  try {
    for (let round = 0; round < 14; round += 1) {
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("OffscreenCanvas 2D context unavailable for photo compression.");
      }
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(bitmap, 0, 0, width, height);

      const outBlob = await canvas.convertToBlob({
        type: "image/jpeg",
        quality,
      });
      const outBuffer = await outBlob.arrayBuffer();
      best = outBuffer;

      if (outBuffer.byteLength <= maxBytes) {
        return {
          buffer: outBuffer,
          type: "image/jpeg",
          filenameSuffix: ".jpg",
          compressed: true,
          fromBytes: buffer.byteLength,
          toBytes: outBuffer.byteLength,
        };
      }

      if (quality > 0.5) {
        quality = Math.max(0.5, quality - 0.07);
      } else if (Math.max(width, height) > 1100) {
        width = Math.max(1, Math.round(width * 0.8));
        height = Math.max(1, Math.round(height * 0.8));
        quality = 0.8;
      } else {
        break;
      }
    }
  } finally {
    bitmap.close?.();
  }

  if (best && best.byteLength <= maxBytes) {
    return {
      buffer: best,
      type: "image/jpeg",
      filenameSuffix: ".jpg",
      compressed: true,
      fromBytes: buffer.byteLength,
      toBytes: best.byteLength,
    };
  }

  throw new Error(
    `Photo is ${formatMb(buffer.byteLength)} and could not be compressed under ${formatMb(maxBytes)} for Vinted` +
      (best ? ` (best attempt ${formatMb(best.byteLength)})` : "") +
      ".",
  );
}

function withJpegExtension(filename) {
  const base = String(filename || "photo.jpg").replace(/\.[^.]+$/, "");
  return `${base || "photo"}.jpg`;
}

async function injectPhotos({
  tabId,
  listingId,
  photoPaths,
  photoBaseUrl,
  bufferKey,
  findInputAndAssign,
  platformLabel = "Listing",
  maxBytes = null,
}) {
  const paths = photoPaths || [];
  if (!paths.length) {
    throw new Error("No photo paths were provided.");
  }

  await setPhotoProgress(
    tabId,
    `${platformLabel}: preparing ${paths.length} photo${paths.length === 1 ? "" : "s"}…`,
  );

  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      world: "MAIN",
      args: [bufferKey],
      func: (key) => {
        window[key] = [];
      },
    });

    for (let index = 0; index < paths.length; index += 1) {
      let filename =
        String(paths[index]).split(/[/\\]/).pop() || `photo-${index + 1}.jpg`;
      await setPhotoProgress(
        tabId,
        `${platformLabel}: uploading ${index + 1} / ${paths.length}\n${filename}`,
      );

      const response = await fetch(`${photoBaseUrl}/${listingId}/${index}`);
      if (!response.ok) {
        throw new Error(
          `Could not load photo ${index + 1} from the queue server (${response.status}).`,
        );
      }
      let buffer = await response.arrayBuffer();
      const lower = filename.toLowerCase();
      const headerType = response.headers.get("content-type") || "";
      let type =
        headerType && headerType !== "application/octet-stream"
          ? headerType
          : lower.endsWith(".png")
            ? "image/png"
            : lower.endsWith(".webp")
              ? "image/webp"
              : "image/jpeg";

      // Always enforce maxBytes for Vinted (server may already shrink; this is a safety net).
      if (maxBytes && buffer.byteLength > maxBytes) {
        await setPhotoProgress(
          tabId,
          `${platformLabel}: compressing ${index + 1} / ${paths.length}\n${filename} (${formatMb(buffer.byteLength)})`,
        );
        const compressed = await compressImageIfNeeded(buffer, type, { maxBytes });
        buffer = compressed.buffer;
        type = compressed.type;
        if (compressed.filenameSuffix) {
          filename = withJpegExtension(filename);
        }
        console.log(
          `[Listing Helper] Compressed ${paths[index]}: ${formatMb(compressed.fromBytes)} → ${formatMb(compressed.toBytes)}`,
        );
      }

      if (maxBytes && buffer.byteLength > maxBytes) {
        throw new Error(
          `Photo ${index + 1} is still ${formatMb(buffer.byteLength)} after compression (limit ${formatMb(maxBytes)}).`,
        );
      }

      if (type === "image/jpeg" && !/\.jpe?g$/i.test(filename)) {
        filename = withJpegExtension(filename);
      }

      await setPhotoProgress(
        tabId,
        `${platformLabel}: uploading ${index + 1} / ${paths.length}\n${filename} (${formatMb(buffer.byteLength)})`,
      );

      const base64 = arrayBufferToBase64(buffer);
      const isLast = index === paths.length - 1;

      if (isLast) {
        await setPhotoProgress(
          tabId,
          `${platformLabel}: assigning ${paths.length} photo${paths.length === 1 ? "" : "s"} to the page…`,
        );
      }

      const [{ result } = {}] = await chrome.scripting.executeScript({
        target: { tabId },
        world: "MAIN",
        args: [filename, type, base64, isLast, paths.length, bufferKey],
        func: findInputAndAssign,
      });

      if (!result?.ok) {
        throw new Error(result?.error || `Failed while injecting photo ${index + 1}.`);
      }
      if (isLast) {
        await setPhotoProgress(
          tabId,
          `${platformLabel}: photos sent — waiting for thumbnails…`,
        );
        return result;
      }
    }

    throw new Error("Photo injection finished without assigning files.");
  } catch (error) {
    await setPhotoProgress(tabId, `${platformLabel}: photo upload failed`, {
      error: true,
    });
    throw error;
  }
}

const PHOTO_PROGRESS_ID = "listing-helper-photo-progress";

async function setPhotoProgress(tabId, text, { done = false, error = false } = {}) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      world: "MAIN",
      args: [PHOTO_PROGRESS_ID, text, done, error],
      func: (id, message, isDone, isError) => {
        let el = document.getElementById(id);
        if (isDone) {
          if (el) {
            el.remove();
          }
          return;
        }
        if (!el) {
          el = document.createElement("div");
          el.id = id;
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
            fontSize: "14px",
            fontWeight: "600",
            lineHeight: "1.35",
            boxShadow: "0 6px 24px rgba(0,0,0,0.35)",
            pointerEvents: "none",
            minWidth: "260px",
            maxWidth: "min(480px, 90vw)",
            textAlign: "center",
            whiteSpace: "pre-line",
          });
          document.body.appendChild(el);
        }
        el.style.background = isError
          ? "rgba(160, 30, 30, 0.95)"
          : "rgba(20, 20, 20, 0.92)";
        el.textContent = message;
      },
    });
  } catch (_error) {
    // Page may not be ready; ignore overlay failures.
  }
}

function depopAssignFiles(name, mimeType, b64, last, total, bufferKey) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  window[bufferKey] = window[bufferKey] || [];
  window[bufferKey].push(new File([bytes], name, { type: mimeType }));

  if (!last) {
    return { ok: true, buffered: window[bufferKey].length };
  }

  const input =
    document.querySelector("#upload-input__input") ||
    document.querySelector('[data-testid="upload-input__input"]') ||
    document.querySelector('input[type="file"][accept*="image"]');
  if (!input) {
    return { ok: false, error: "Upload input not found on the page." };
  }

  const transfer = new DataTransfer();
  for (const file of window[bufferKey]) {
    transfer.items.add(file);
  }
  window[bufferKey] = [];

  input.files = transfer.files;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));

  const container =
    document.querySelector('[class*="thumbnailContainer"]') ||
    input.closest("div");
  if (container) {
    for (const eventType of ["dragenter", "dragover", "drop"]) {
      container.dispatchEvent(
        new DragEvent(eventType, {
          bubbles: true,
          cancelable: true,
          dataTransfer: transfer,
        }),
      );
    }
  }

  return {
    ok: true,
    count: input.files?.length || 0,
    expected: total,
  };
}

function facebookAssignFiles(name, mimeType, b64, last, total, bufferKey) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  window[bufferKey] = window[bufferKey] || [];
  window[bufferKey].push(new File([bytes], name, { type: mimeType }));

  if (!last) {
    return { ok: true, buffered: window[bufferKey].length };
  }

  const input = document.querySelector('input[type="file"][accept*="image"]');
  if (!input) {
    return { ok: false, error: "Facebook photo upload input not found." };
  }

  const transfer = new DataTransfer();
  for (const file of window[bufferKey]) {
    transfer.items.add(file);
  }
  window[bufferKey] = [];

  input.files = transfer.files;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));

  return {
    ok: true,
    count: input.files?.length || 0,
    expected: total,
  };
}

function vintedAssignFiles(name, mimeType, b64, last, total, bufferKey) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  window[bufferKey] = window[bufferKey] || [];
  window[bufferKey].push(new File([bytes], name, { type: mimeType }));

  if (!last) {
    return { ok: true, buffered: window[bufferKey].length };
  }

  const uploadButton = [...document.querySelectorAll("button")].find((btn) =>
    /upload photos|add photos/i.test(btn.textContent || ""),
  );
  if (uploadButton) {
    uploadButton.click();
  }

  const input =
    document.querySelector('input[data-testid="add-photos-input"]') ||
    document.querySelector("#photos input[type='file']") ||
    document.querySelector('[data-testid="media-upload"] input[type="file"]') ||
    document.querySelector('[class*="media-select"] input[type="file"]') ||
    document.querySelector('input[type="file"][accept*="image"]') ||
    document.querySelector('input[type="file"][multiple]') ||
    document.querySelector('input[type="file"]');
  if (!input) {
    return {
      ok: false,
      error:
        "Vinted photo upload input not found (expected data-testid=add-photos-input).",
    };
  }

  const transfer = new DataTransfer();
  for (const file of window[bufferKey]) {
    transfer.items.add(file);
  }
  window[bufferKey] = [];

  input.files = transfer.files;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));

  // Do NOT also fire drop events — that duplicates photos on Vinted.

  return {
    ok: true,
    count: input.files?.length || 0,
    expected: total,
  };
}

async function withDebugger(tabId, fn) {
  const target = { tabId };
  let attachedHere = false;
  try {
    await chrome.debugger.attach(target, "1.3");
    attachedHere = true;
  } catch (error) {
    if (!/already attached/i.test(String(error?.message || error))) {
      throw error;
    }
  }

  try {
    return await fn(target);
  } finally {
    if (attachedHere) {
      try {
        await chrome.debugger.detach(target);
      } catch (_error) {
        // ignore
      }
    }
  }
}

async function trustedClickAt(tabId, x, y) {
  await withDebugger(tabId, async (target) => {
    const point = {
      x: Math.round(x),
      y: Math.round(y),
      button: "left",
      clickCount: 1,
    };
    await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x: point.x,
      y: point.y,
    });
    await sleep(20);
    await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", {
      type: "mousePressed",
      ...point,
    });
    await sleep(40);
    await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", {
      type: "mouseReleased",
      ...point,
    });
  });
}

async function trustedTypeAt(tabId, text, { clear = true } = {}) {
  await withDebugger(tabId, async (target) => {
    if (clear) {
      // Ctrl+A then Backspace (Windows).
      await chrome.debugger.sendCommand(target, "Input.dispatchKeyEvent", {
        type: "keyDown",
        modifiers: 2,
        key: "a",
        code: "KeyA",
        windowsVirtualKeyCode: 65,
      });
      await chrome.debugger.sendCommand(target, "Input.dispatchKeyEvent", {
        type: "keyUp",
        modifiers: 2,
        key: "a",
        code: "KeyA",
        windowsVirtualKeyCode: 65,
      });
      await sleep(30);
      await chrome.debugger.sendCommand(target, "Input.dispatchKeyEvent", {
        type: "keyDown",
        key: "Backspace",
        code: "Backspace",
        windowsVirtualKeyCode: 8,
      });
      await chrome.debugger.sendCommand(target, "Input.dispatchKeyEvent", {
        type: "keyUp",
        key: "Backspace",
        code: "Backspace",
        windowsVirtualKeyCode: 8,
      });
      await sleep(40);
    }

    await chrome.debugger.sendCommand(target, "Input.insertText", {
      text: String(text),
    });
  });
}

function startPlatformQueue({
  message,
  processingPromise,
  setProcessingPromise,
  platform,
  queueUrl,
  createUrl,
  activeKey,
  errorKey,
  completedKey,
  remainingKey,
  sendResponse,
}) {
  if (processingPromise) {
    sendResponse({ ok: true, alreadyRunning: true });
    return false;
  }

  const tabId = message.tabId || null;
  if (!tabId) {
    sendResponse({ ok: false, error: `No ${platform} tab was provided.` });
    return false;
  }

  const promise = processQueue({
    tabId,
    platform,
    queueUrl,
    createUrl,
    activeKey,
    errorKey,
    completedKey,
    remainingKey,
    setProcessingPromise,
  });
  setProcessingPromise(promise);
  promise.catch(() => {});
  sendResponse({ ok: true, started: true });
  return false;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "TRUSTED_CLICK") {
    const tabId = message.tabId || sender.tab?.id;
    if (!tabId) {
      sendResponse({ ok: false, error: "No tab id for trusted click." });
      return false;
    }
    const x = Number(message.x);
    const y = Number(message.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      sendResponse({ ok: false, error: "Trusted click needs x/y coordinates." });
      return false;
    }
    trustedClickAt(tabId, x, y)
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "TRUSTED_TYPE") {
    const tabId = message.tabId || sender.tab?.id;
    if (!tabId) {
      sendResponse({ ok: false, error: "No tab id for trusted type." });
      return false;
    }
    trustedTypeAt(tabId, message.text ?? "", { clear: message.clear !== false })
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "UPLOAD_DEPOP_PHOTOS") {
    const tabId = message.tabId || sender.tab?.id;
    if (!tabId) {
      sendResponse({ ok: false, error: "No tab id for photo upload." });
      return false;
    }
    injectPhotos({
      tabId,
      listingId: message.listingId,
      photoPaths: message.photos || [],
      photoBaseUrl: "http://127.0.0.1:8765/depop/photo",
      bufferKey: "__listingHelperDepopFiles",
      findInputAndAssign: depopAssignFiles,
      platformLabel: "Depop",
    })
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "UPLOAD_FACEBOOK_PHOTOS") {
    const tabId = message.tabId || sender.tab?.id;
    if (!tabId) {
      sendResponse({ ok: false, error: "No tab id for photo upload." });
      return false;
    }
    injectPhotos({
      tabId,
      listingId: message.listingId,
      photoPaths: message.photos || [],
      photoBaseUrl: "http://127.0.0.1:8765/facebook/photo",
      bufferKey: "__listingHelperFacebookFiles",
      findInputAndAssign: facebookAssignFiles,
      platformLabel: "Facebook",
    })
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "UPLOAD_VINTED_PHOTOS") {
    const tabId = message.tabId || sender.tab?.id;
    if (!tabId) {
      sendResponse({ ok: false, error: "No tab id for photo upload." });
      return false;
    }
    injectPhotos({
      tabId,
      listingId: message.listingId,
      photoPaths: message.photos || [],
      photoBaseUrl: "http://127.0.0.1:8765/vinted/photo",
      bufferKey: "__listingHelperVintedFiles",
      findInputAndAssign: vintedAssignFiles,
      platformLabel: "Vinted",
      // Vinted rejects files above ~9 MB — keep a safe margin.
      maxBytes: 6.5 * 1024 * 1024,
    })
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "SET_PHOTO_PROGRESS") {
    const tabId = message.tabId || sender.tab?.id;
    if (!tabId) {
      sendResponse({ ok: false, error: "No tab id for photo progress." });
      return false;
    }
    setPhotoProgress(tabId, message.text || "", {
      done: Boolean(message.done),
      error: Boolean(message.error),
    })
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "GET_VINTED_QUEUE_STATUS") {
    Promise.all([
      fetchJson(VINTED_QUEUE_URL, "/status"),
      chrome.storage.local.get([
        "vintedQueueActive",
        "vintedQueueCompleted",
        "vintedQueueError",
      ]),
    ])
      .then(([server, stored]) =>
        sendResponse({ ok: true, queued: server.queued, ...stored }),
      )
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "GET_DEPOP_QUEUE_STATUS") {
    Promise.all([
      fetchJson(DEPOP_QUEUE_URL, "/status"),
      chrome.storage.local.get([
        "depopQueueActive",
        "depopQueueCompleted",
        "depopQueueError",
      ]),
    ])
      .then(([server, stored]) =>
        sendResponse({ ok: true, queued: server.queued, ...stored }),
      )
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "GET_FACEBOOK_QUEUE_STATUS") {
    Promise.all([
      fetchJson(FACEBOOK_QUEUE_URL, "/status"),
      chrome.storage.local.get([
        "facebookQueueActive",
        "facebookQueueCompleted",
        "facebookQueueError",
      ]),
    ])
      .then(([server, stored]) =>
        sendResponse({ ok: true, queued: server.queued, ...stored }),
      )
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "START_VINTED_QUEUE") {
    return startPlatformQueue({
      message,
      processingPromise: vintedProcessingPromise,
      setProcessingPromise: (value) => {
        vintedProcessingPromise = value;
      },
      platform: "Vinted",
      queueUrl: VINTED_QUEUE_URL,
      createUrl: VINTED_CREATE_URL,
      activeKey: "vintedQueueActive",
      errorKey: "vintedQueueError",
      completedKey: "vintedQueueCompleted",
      remainingKey: "vintedQueueRemaining",
      sendResponse,
    });
  }

  if (message?.type === "START_DEPOP_QUEUE") {
    return startPlatformQueue({
      message,
      processingPromise: depopProcessingPromise,
      setProcessingPromise: (value) => {
        depopProcessingPromise = value;
      },
      platform: "Depop",
      queueUrl: DEPOP_QUEUE_URL,
      createUrl: DEPOP_CREATE_URL,
      activeKey: "depopQueueActive",
      errorKey: "depopQueueError",
      completedKey: "depopQueueCompleted",
      remainingKey: "depopQueueRemaining",
      sendResponse,
    });
  }

  if (message?.type === "START_FACEBOOK_QUEUE") {
    return startPlatformQueue({
      message,
      processingPromise: facebookProcessingPromise,
      setProcessingPromise: (value) => {
        facebookProcessingPromise = value;
      },
      platform: "Facebook",
      queueUrl: FACEBOOK_QUEUE_URL,
      createUrl: FACEBOOK_CREATE_URL,
      activeKey: "facebookQueueActive",
      errorKey: "facebookQueueError",
      completedKey: "facebookQueueCompleted",
      remainingKey: "facebookQueueRemaining",
      sendResponse,
    });
  }

  return false;
});
