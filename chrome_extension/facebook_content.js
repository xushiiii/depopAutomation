/**
 * Facebook Marketplace create-item filler (extension queue).
 */
(function () {
  if (window.__listingHelperFacebookFullyInitialized) {
    console.log(
      "[Listing Helper] Facebook script already initialized on",
      location.href,
    );
    return;
  }

  const BADGE_ID = "listing-helper-facebook-badge";
  const CREATE_PATH = "/marketplace/create/item";

  function isCreatePage() {
    return location.pathname.includes(CREATE_PATH);
  }

  function ensureBadge() {
    let badge = document.getElementById(BADGE_ID);
    if (!badge) {
      badge = document.createElement("div");
      badge.id = BADGE_ID;
      Object.assign(badge.style, {
        position: "fixed",
        bottom: "16px",
        right: "16px",
        zIndex: "2147483647",
        padding: "8px 12px",
        borderRadius: "8px",
        background: "#1877f2",
        color: "#fff",
        fontFamily: "system-ui, sans-serif",
        fontSize: "13px",
        fontWeight: "600",
        boxShadow: "0 2px 8px rgba(0,0,0,0.25)",
        pointerEvents: "none",
      });
      document.body.appendChild(badge);
    }
    badge.textContent = isCreatePage()
      ? "Listing Helper (Facebook) active"
      : "Listing Helper loaded — open Marketplace create item";
  }

  ensureBadge();
  console.log(
    "[Listing Helper] Facebook content script active on",
    location.href,
    "createPage=",
    isCreatePage(),
  );

  const TEST_LISTING = {
    title: "Nike T-Shirt - Test Listing",
    price: "50",
    description: "Test description. All orders shipped next day.",
    sku: "TEST-SKU-001",
    condition: "Used - Like New",
    color: "Black",
    material: "Cotton",
    photos: [],
  };

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function normalizeText(value) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  async function waitFor(predicate, timeoutMs = 15000, label = "condition") {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const result = predicate();
      if (result) {
        return result;
      }
      await sleep(150);
    }
    throw new Error(`Timed out waiting for ${label}.`);
  }

  async function clickElement(element) {
    element.scrollIntoView({ block: "center", behavior: "instant" });
    await sleep(80);
    try {
      element.click();
    } catch (_error) {
      element.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true, view: window }),
      );
    }
  }

  async function pressEscape() {
    document.body?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }),
    );
    await sleep(250);
  }

  function findLabelSpan(label) {
    return [...document.querySelectorAll("span")].find(
      (node) => normalizeText(node.textContent) === label,
    );
  }

  function inputAfterLabel(label) {
    const span = findLabelSpan(label);
    if (!span) {
      return null;
    }
    const root = span.closest("label") || span.parentElement;
    const scope = root?.parentElement || document;
    return (
      scope.querySelector('input[type="text"]') ||
      span.parentElement?.querySelector('input[type="text"]') ||
      null
    );
  }

  function textareaAfterLabel(label) {
    const span = findLabelSpan(label);
    if (!span) {
      return null;
    }
    const root = span.closest("label") || span.parentElement;
    const scope = root?.parentElement || document;
    return scope.querySelector("textarea") || null;
  }

  function setReactInputValue(element, value) {
    const prototype =
      element instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
    element.focus();
    if (setter) {
      setter.call(element, value);
    } else {
      element.value = value;
    }
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
  }

  async function fillTextAfterLabel(label, value) {
    if (!value) {
      return false;
    }
    const input = await waitFor(
      () => inputAfterLabel(label),
      12000,
      `${label} input`,
    );
    setReactInputValue(input, value);
    console.log(`[Listing Helper] Facebook ${label}: ${value}`);
    return true;
  }

  async function fillTextareaAfterLabel(label, value) {
    if (!value) {
      return false;
    }
    const textarea = await waitFor(
      () => textareaAfterLabel(label),
      12000,
      `${label} textarea`,
    );
    setReactInputValue(textarea, value);
    console.log(`[Listing Helper] Facebook ${label}: filled`);
    return true;
  }

  function findCombobox(label) {
    const span = findLabelSpan(label);
    if (!span) {
      return null;
    }
    return (
      span.closest('label[role="combobox"]') ||
      span.closest('[role="combobox"]') ||
      null
    );
  }

  async function openCombobox(label) {
    await pressEscape();
    const combo = await waitFor(() => findCombobox(label), 12000, `${label} combobox`);
    await clickElement(combo);
    await sleep(500);
  }

  function findMenuOption(text) {
    const wanted = normalizeText(text).toLowerCase();
    const candidates = [
      ...document.querySelectorAll(
        '[role="option"], [role="menuitem"], [role="button"]',
      ),
    ];
    return (
      candidates.find((node) => normalizeText(node.textContent).toLowerCase() === wanted) ||
      candidates.find((node) =>
        normalizeText(node.textContent).toLowerCase().includes(wanted),
      ) ||
      null
    );
  }

  async function clickMenuOption(text, timeoutMs = 12000) {
    const option = await waitFor(
      () => findMenuOption(text),
      timeoutMs,
      `menu option ${text}`,
    );
    option.scrollIntoView({ block: "center", behavior: "instant" });
    await sleep(200);
    await clickElement(option);
    await sleep(400);
  }

  function getSuggestedCategoryButtons() {
    // Title suggestions appear as role=button chips; prefer clothing-like labels.
    return [...document.querySelectorAll('div[role="button"]')].filter((button) => {
      const text = normalizeText(button.textContent);
      if (!text || text.length > 60 || text.length < 3) {
        return false;
      }
      if (/save draft|next|publish|add photos|hide from friends|more details/i.test(text)) {
        return false;
      }
      return /clothing|shoes|apparel|men|women|kids|accessories/i.test(text);
    });
  }

  async function selectLeftmostSuggestedCategory() {
    const pills = await waitFor(
      () => {
        const found = getSuggestedCategoryButtons();
        return found.length ? found : null;
      },
      10000,
      "suggested category chips",
    ).catch(() => null);

    if (!pills?.length) {
      return null;
    }

    const pill = pills[0];
    const label = normalizeText(pill.textContent);
    await clickElement(pill);
    console.log(`[Listing Helper] Facebook leftmost suggested category: ${label}`);
    await sleep(500);
    return label;
  }

  async function selectCategoryFallback() {
    await openCombobox("Category");
    await clickMenuOption("Clothing & shoes");
    await sleep(500);
    await clickMenuOption("Men's clothing & shoes", 20000);
  }

  async function selectCondition(condition) {
    if (!condition) {
      return false;
    }
    await openCombobox("Condition");
    await clickMenuOption(condition);
    await pressEscape();
    return true;
  }

  function findDetailsFieldLabel(...names) {
    const wanted = names.map((name) => name.toLowerCase());
    return [...document.querySelectorAll("span, label, div")].find((node) => {
      const text = normalizeText(node.textContent);
      if (!text || text.length > 40) {
        return false;
      }
      return wanted.some((name) => text.toLowerCase() === name);
    });
  }

  function moreDetailsAlreadyOpen() {
    return Boolean(
      findDetailsFieldLabel("sku", "color", "material") ||
        document.querySelector('input[aria-label*="SKU" i], input[placeholder*="SKU" i]'),
    );
  }

  function findMoreDetailsButton() {
    const patterns = [
      /^more details$/i,
      /^optional details$/i,
      /^additional details$/i,
      /^add more details$/i,
      /more details/i,
    ];
    for (const pattern of patterns) {
      const span = [...document.querySelectorAll("span")].find((node) =>
        pattern.test(normalizeText(node.textContent)),
      );
      if (span) {
        return (
          span.closest('[role="button"]') ||
          span.closest("div[tabindex]") ||
          span.parentElement
        );
      }
      const button = [...document.querySelectorAll('div[role="button"], button')].find(
        (node) => pattern.test(normalizeText(node.textContent)),
      );
      if (button) {
        return button;
      }
    }
    return null;
  }

  async function openMoreDetails() {
    if (moreDetailsAlreadyOpen()) {
      console.log("[Listing Helper] Facebook more-details fields already visible");
      return true;
    }

    const button = await waitFor(
      () => findMoreDetailsButton(),
      12000,
      "More details",
    );
    button.scrollIntoView({ block: "center", behavior: "instant" });
    await sleep(200);
    await clickElement(button);
    await sleep(600);

    // Clicking an already-open section can collapse it — reopen once.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (moreDetailsAlreadyOpen()) {
        await sleep(300);
        return true;
      }
      await clickElement(button);
      await sleep(700);
    }

    // Last chance: scroll and search again (SPA sometimes mounts late).
    window.scrollBy(0, 400);
    await sleep(500);
    if (moreDetailsAlreadyOpen()) {
      return true;
    }

    throw new Error("Timed out waiting for SKU / more-details fields.");
  }

  async function fillMoreDetails({ sku, color, material }) {
    try {
      await openMoreDetails();
    } catch (error) {
      console.warn("[Listing Helper] Could not open More details:", error.message);
      // Continue — Hide from friends / Save draft can still succeed.
      return false;
    }

    if (sku) {
      const skuInput = await waitFor(() => {
        const span = findDetailsFieldLabel("sku");
        if (span) {
          const fromLabel =
            span.closest("label")?.querySelector("input") ||
            span.parentElement?.querySelector("input");
          if (fromLabel) {
            return fromLabel;
          }
        }
        return (
          document.querySelector('input[aria-label*="SKU" i]') ||
          document.querySelector('input[placeholder*="SKU" i]') ||
          null
        );
      }, 10000, "SKU input").catch(() => null);

      if (skuInput) {
        setReactInputValue(skuInput, sku);
        console.log(`[Listing Helper] Facebook SKU: ${sku}`);
        await sleep(250);
      } else {
        console.warn("[Listing Helper] Facebook SKU input not found after expand");
      }
    }

    if (color) {
      try {
        await openCombobox("Color");
        await clickMenuOption(color, 12000);
        await pressEscape();
        await sleep(250);
      } catch (error) {
        console.warn(`[Listing Helper] Facebook Color failed: ${error.message}`);
      }
    }

    if (material) {
      const materialInput = await waitFor(() => {
        const span = findDetailsFieldLabel("material");
        if (!span) {
          return null;
        }
        return (
          span.closest("label")?.querySelector('input[type="text"]') ||
          span.parentElement?.querySelector('input[type="text"]') ||
          null
        );
      }, 10000, "Material input").catch(() => null);
      if (materialInput) {
        setReactInputValue(materialInput, material);
        console.log(`[Listing Helper] Facebook Material: ${material}`);
        await sleep(250);
      }
    }
    return true;
  }

  async function toggleHideFromFriends(enable = true) {
    const switchEl = document.querySelector(
      'input[role="switch"][aria-label="Hide from friends"]',
    );
    if (!switchEl) {
      console.warn("[Listing Helper] Hide from friends switch not found.");
      return false;
    }
    const isOn = switchEl.getAttribute("aria-checked") === "true";
    if (isOn !== enable) {
      await clickElement(switchEl);
    }
    return true;
  }

  async function clickSaveDraft() {
    const button = await waitFor(() => {
      return (
        document.querySelector('div[aria-label="Save draft"][role="button"]') ||
        [...document.querySelectorAll('div[role="button"]')].find((node) =>
          /^save draft$/i.test(normalizeText(node.textContent)),
        ) ||
        null
      );
    }, 12000, "Save draft");
    await clickElement(button);
    await sleep(1000);
  }

  async function setPhotoStatus(text, { done = false, error = false } = {}) {
    try {
      await chrome.runtime.sendMessage({
        type: "SET_PHOTO_PROGRESS",
        text,
        done,
        error,
      });
    } catch (_error) {
      // ignore
    }
  }

  async function uploadPhotos(listing) {
    const photos = listing.photos || [];
    if (!photos.length) {
      console.warn(
        "[Listing Helper] No Facebook photos on this draft — mark Depop photos in the form.",
      );
      return false;
    }
    if (!listing.id) {
      throw new Error("Cannot upload photos without a queued listing id.");
    }

    await waitFor(
      () => document.querySelector('input[type="file"][accept*="image"]'),
      15000,
      "photo file input",
    );

    await setPhotoStatus("Facebook: starting photo upload…");
    const response = await chrome.runtime.sendMessage({
      type: "UPLOAD_FACEBOOK_PHOTOS",
      listingId: listing.id,
      photos,
    });
    if (!response?.ok) {
      await setPhotoStatus("Facebook: photo upload failed", { error: true });
      throw new Error(response?.error || "Background photo upload failed.");
    }
    console.log("[Listing Helper] Injected photos into Facebook:", response);
    await setPhotoStatus(
      `Facebook: ${photos.length} photo${photos.length === 1 ? "" : "s"} sent`,
    );
    await sleep(2000);
    await setPhotoStatus("", { done: true });
    return true;
  }

  async function waitForCreateForm(timeoutMs = 20000) {
    await waitFor(
      () => findLabelSpan("Title") && inputAfterLabel("Title"),
      timeoutMs,
      "Facebook create form Title field",
    );
  }

  async function fillFacebookListing(rawListing = {}) {
    if (!isCreatePage()) {
      throw new Error(
        `Not on the Facebook Marketplace create page (currently ${location.href}).`,
      );
    }
    ensureBadge();

    const listing = { ...TEST_LISTING, ...rawListing };
    const steps = [];

    if (await uploadPhotos(listing)) {
      steps.push(`photos (${listing.photos.length})`);
    }

    await fillTextAfterLabel("Title", listing.title);
    steps.push("title");
    await sleep(1200);

    const suggested = await selectLeftmostSuggestedCategory();
    if (suggested) {
      steps.push(`category (${suggested})`);
    } else {
      await selectCategoryFallback();
      steps.push("category (dropdown)");
    }

    await fillTextAfterLabel("Price", listing.price);
    steps.push("price");

    await selectCondition(listing.condition);
    steps.push("condition");

    await fillTextareaAfterLabel("Description", listing.description);
    steps.push("description");

    await fillMoreDetails({
      sku: listing.sku,
      color: listing.color,
      material: listing.material,
    });
    steps.push("more details");

    await toggleHideFromFriends(true);
    steps.push("hide from friends");

    await clickSaveDraft();
    steps.push("save draft");

    return { steps, listing };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "PING") {
      sendResponse({
        ok: true,
        platform: "facebook",
        createPage: isCreatePage(),
        href: location.href,
      });
      return false;
    }

    if (message?.type === "FILL_TEST_LISTING") {
      waitForCreateForm()
        .then(() => fillFacebookListing())
        .then((result) => sendResponse({ ok: true, ...result }))
        .catch((error) => {
          console.error("[Listing Helper]", error);
          sendResponse({ ok: false, error: error.message });
        });
      return true;
    }

    if (message?.type === "FILL_QUEUE_LISTING") {
      waitForCreateForm()
        .then(() => fillFacebookListing(message.listing || {}))
        .then((result) => sendResponse({ ok: true, ...result }))
        .catch((error) => {
          console.error("[Listing Helper]", error);
          sendResponse({ ok: false, error: error.message });
        });
      return true;
    }

    return false;
  });

  window.__listingHelperFacebookFullyInitialized = true;
})();
