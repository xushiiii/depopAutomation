/**
 * Depop sell-page filler.
 * Order: photos → description → category → (bottoms type/fit) → occasion →
 * material → condition → brand → size → SKU → color → source → age → style →
 * price → package size.
 */
(function () {
  // After an extension reload, old listeners die but the badge can remain in the
  // DOM. Always (re)register a listener on each injection.
  if (window.__listingHelperDepopFullyInitialized) {
    console.log("[Listing Helper] Depop script already initialized on", location.href);
    return;
  }

  const BADGE_ID = "listing-helper-depop-badge";

  function isCreatePage() {
    return (
      location.pathname.includes("/products/create") ||
      Boolean(document.querySelector("#description, #group-toggle-button"))
    );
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
        // Depop brand orange-red
        background: "#ff2300",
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
      ? "Listing Helper (Depop) active"
      : "Listing Helper loaded — open /products/create";
  }

  ensureBadge();
  console.log(
    "[Listing Helper] Depop content script active on",
    location.href,
    "createPage=",
    isCreatePage(),
  );

  const TEST_LISTING = {
    description:
      "Vintage Nike Polo - Test Listing\n\nTest description for Listing Helper.\n\n#nike #polo",
    gender: "Male",
    category: "Tops",
    subcategory: "Polo shirts",
    types: [],
    fits: [],
    occasions: [],
    materials: ["Cotton"],
    brand: "Nike",
    condition: "Like new",
    size: "M",
    sku: "TEST-SKU-001",
    colors: ["Black"],
    sources: ["Vintage"],
    age: "00s",
    styles: ["Y2K"],
    price: "25",
    shipping: "Depop",
    packageSize: "Small",
  };

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function getValueSetter(prototype) {
    return Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  }

  function dispatchInputEvents(element, value) {
    element.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        inputType: "insertText",
        data: value,
      }),
    );
    element.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function setNativeValue(element, value, { keepFocus = false } = {}) {
    const prototype =
      element instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const prototypeSetter = getValueSetter(prototype);
    const instanceSetter = Object.getOwnPropertyDescriptor(element, "value")?.set;
    const valueSetter =
      instanceSetter && prototypeSetter && instanceSetter !== prototypeSetter
        ? prototypeSetter
        : prototypeSetter || instanceSetter;

    if (!valueSetter) {
      throw new Error("Could not access the field value setter.");
    }

    element.focus();
    valueSetter.call(element, value);
    dispatchInputEvents(element, value);
    if (!keepFocus) {
      element.blur();
    }
    return element.value;
  }

  async function typeSlowly(element, value, delayMs = 60) {
    element.scrollIntoView({ block: "center", behavior: "instant" });
    element.focus();
    element.click();
    await sleep(50);

    setNativeValue(element, "", { keepFocus: true });
    let current = "";
    for (const char of String(value)) {
      current += char;
      setNativeValue(element, current, { keepFocus: true });
      await sleep(delayMs);
    }
  }

  function queryFirst(selectors) {
    for (const selector of selectors) {
      const node = document.querySelector(selector);
      if (node) {
        return node;
      }
    }
    return null;
  }

  async function waitFor(selectors, timeoutMs = 10000) {
    const list = Array.isArray(selectors) ? selectors : [selectors];
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const node = queryFirst(list);
      if (node) {
        return node;
      }
      await sleep(100);
    }
    throw new Error(`Timed out waiting for: ${list.join(", ")}`);
  }

  async function clickElement(element) {
    element.scrollIntoView({ block: "center", behavior: "instant" });
    await sleep(40);
    element.click();
  }

  async function pressEscape() {
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }),
    );
    document.body?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }),
    );
    await sleep(120);
  }

  function optionLabel(node) {
    const p = node.querySelector("p");
    return ((p?.textContent || node.textContent || "")).replace(/\s+/g, " ").trim();
  }

  function normalizeDepopSize(sizeLabel, category) {
    const text = String(sizeLabel || "").trim();
    if (!text) {
      return text;
    }
    if (/^[A-Za-z]+$/.test(text)) {
      return text;
    }
    const match = text.replace(/,/g, "").match(/\d+(?:\.\d+)?/);
    if (!match) {
      return text;
    }
    const number = match[0];
    if (String(category || "").trim().toLowerCase() === "bottoms") {
      return `${number}"`;
    }
    return number;
  }

  function genderLabel(gender) {
    const map = {
      Male: "Men",
      Female: "Women",
      Men: "Men",
      Women: "Women",
      Kids: "Kids",
    };
    return map[gender] || gender;
  }

  async function pointerClick(element) {
    element.scrollIntoView({ block: "center", behavior: "instant" });
    await sleep(60);
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
      element.dispatchEvent(
        new MouseEvent(type, { bubbles: true, cancelable: true, view: window }),
      );
    }
    try {
      element.click();
    } catch (_error) {
      // ignore
    }
  }

  async function trustedClick(element, { xRatio = 0.5, yRatio = 0.5 } = {}) {
    // Depop condition (and some other comboboxes) ignore synthetic clicks.
    // CDP mouse events are trusted like a real user click on the text box.
    element.scrollIntoView({ block: "center", behavior: "instant" });
    await sleep(120);
    const rect = element.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) {
      throw new Error("Trusted click target is not visible.");
    }
    const response = await chrome.runtime.sendMessage({
      type: "TRUSTED_CLICK",
      x: rect.left + rect.width * xRatio,
      y: rect.top + rect.height * yRatio,
    });
    if (!response?.ok) {
      throw new Error(response?.error || "Trusted click failed.");
    }
  }

  async function ensureDropdownOpen(baseId, { attempts = 6 } = {}) {
    // Same empty-menu bug as category: first open can show aria-expanded=true
    // with zero options until a real click on the text box hydrates options.
    await pressEscape();
    await sleep(150);
    try {
      document.activeElement?.blur?.();
    } catch (_error) {
      // ignore
    }
    await sleep(120);

    const toggle = await waitFor([`#${CSS.escape(baseId)}-toggle-button`]);
    const input = document.querySelector(`#${CSS.escape(baseId)}-input`);
    (input || toggle).scrollIntoView({ block: "center", behavior: "instant" });
    await sleep(80);

    if (toggle.getAttribute("aria-expanded") === "true") {
      await pointerClick(toggle);
      await sleep(300);
    }

    for (let attempt = 0; attempt < attempts; attempt += 1) {
      await pressEscape();
      await sleep(120);
      try {
        document.activeElement?.blur?.();
      } catch (_error) {
        // ignore
      }

      // Prefer a trusted click on the text box — that is what works manually.
      try {
        if (input) {
          await trustedClick(input);
        } else {
          await trustedClick(toggle);
        }
      } catch (error) {
        console.warn(
          `[Listing Helper] Trusted click failed for ${baseId}, falling back:`,
          error.message,
        );
        if (input) {
          await pointerClick(input);
        } else {
          await pointerClick(toggle);
        }
      }
      await sleep(400 + attempt * 150);

      const menu = document.querySelector(`#${CSS.escape(baseId)}-menu`);
      const options = menu
        ? [...menu.querySelectorAll('li[role="option"]')].filter(
            (node) => optionLabel(node).length > 0,
          )
        : [];
      if (
        toggle.getAttribute("aria-expanded") === "true" &&
        options.length > 0
      ) {
        await sleep(120);
        return menu;
      }

      console.warn(
        `[Listing Helper] ${baseId} menu empty after open (attempt ${attempt + 1}); retrying.`,
      );

      if (toggle.getAttribute("aria-expanded") === "true") {
        await pointerClick(toggle);
        await sleep(250);
      }
    }

    throw new Error(
      `Depop dropdown opened but showed no options: ${baseId}. Try again.`,
    );
  }

  async function openDropdown(baseId) {
    await ensureDropdownOpen(baseId);
  }

  async function closeDropdown(baseId) {
    const toggle = document.querySelector(`#${CSS.escape(baseId)}-toggle-button`);
    if (toggle?.getAttribute("aria-expanded") === "true") {
      await pointerClick(toggle);
      await sleep(100);
    }
    await pressEscape();
  }

  async function pickExactOptions(baseId, labels, { maxSelect = 10 } = {}) {
    const wanted = (labels || [])
      .map((label) => String(label || "").trim())
      .filter(Boolean)
      .slice(0, maxSelect);
    if (!wanted.length) {
      return false;
    }

    await ensureDropdownOpen(baseId);
    let selected = 0;

    for (const label of wanted) {
      const menu = await waitFor([`#${CSS.escape(baseId)}-menu`]);
      const option = [...menu.querySelectorAll('li[role="option"]')].find(
        (node) => optionLabel(node).toLowerCase() === label.toLowerCase(),
      );
      if (!option) {
        console.warn(`[Listing Helper] Missing Depop option ${baseId}: ${label}`);
        continue;
      }
      option.scrollIntoView({ block: "center", behavior: "instant" });
      await sleep(60);
      await pointerClick(option);
      selected += 1;
      await sleep(200);

      const stillOpen = document
        .querySelector(`#${CSS.escape(baseId)}-toggle-button`)
        ?.getAttribute("aria-expanded") === "true";
      if (!stillOpen && selected < wanted.length) {
        await ensureDropdownOpen(baseId);
      }
    }

    await closeDropdown(baseId);

    if (!selected) {
      throw new Error(
        `Could not select Depop ${baseId} option(s): ${wanted.join(", ")}`,
      );
    }
    return true;
  }

  async function selectCondition(label) {
    if (!label) {
      return false;
    }
    const wanted = String(label).trim().toLowerCase();

    // Brand often leaves Depop comboboxes in the empty-menu state — force the
    // same close/reopen loop we use for category until real options appear.
    await sleep(400);
    const menu = await ensureDropdownOpen("condition", { attempts: 8 });
    const option = [...menu.querySelectorAll('li[role="option"]')].find(
      (node) => optionLabel(node).toLowerCase() === wanted,
    );
    if (!option) {
      const available = [...menu.querySelectorAll('li[role="option"]')]
        .map((node) => optionLabel(node))
        .filter(Boolean);
      throw new Error(
        `Could not find Depop condition option: ${label}. Available: ${available.join(" | ") || "(none)"}`,
      );
    }
    await pointerClick(option);
    await sleep(250);
    await pressEscape();
    return true;
  }

  async function fillDescription(description) {
    const textarea = await waitFor(["#description", 'textarea[name="description"]']);
    setNativeValue(textarea, description);
  }

  async function waitForCategoryAiSettle(timeoutMs = 12000) {
    // After photos/description, Depop AI may rewrite category UI. Wait until the
    // toggle is stable and not busy before we force-open the menu.
    const toggle = await waitFor(["#group-toggle-button"], timeoutMs);
    const deadline = Date.now() + timeoutMs;
    let lastExpanded = toggle.getAttribute("aria-expanded");

    while (Date.now() < deadline) {
      const busy = Boolean(
        document.querySelector(
          '#group-toggle-button[aria-busy="true"], [data-testid*="category"][aria-busy="true"], [class*="Skeleton"], [class*="skeleton"]',
        ),
      );
      const disabled =
        toggle.disabled || toggle.getAttribute("aria-disabled") === "true";
      const expanded = toggle.getAttribute("aria-expanded");

      if (!busy && !disabled && expanded === lastExpanded) {
        await sleep(500);
        return toggle;
      }
      lastExpanded = expanded;
      await sleep(250);
    }
    return toggle;
  }

  function categoryMenuOptionCount(menu = document.querySelector("#group-menu")) {
    return menu ? menu.querySelectorAll('li[role="option"]').length : 0;
  }

  async function ensureCategoryDropdownOpen() {
    // If options are already in the DOM (often with --display:none while Suggested
    // pills are showing), use them. Re-opening can wipe the list to empty.
    const existing = document.querySelector("#group-menu");
    if (categoryMenuOptionCount(existing) > 0) {
      return existing;
    }

    await pressEscape();
    await sleep(150);
    try {
      document.activeElement?.blur?.();
    } catch (_error) {
      // ignore
    }
    await sleep(120);

    const toggle = await waitFor(["#group-toggle-button"]);
    const input = document.querySelector("#group-input");

    if (toggle.getAttribute("aria-expanded") === "true") {
      await pointerClick(toggle);
      await sleep(300);
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
      // If Suggested pills appeared mid-loop, stop fighting the empty menu.
      if (getSuggestedCategoryPills().length) {
        throw new Error(
          "Category menu stayed empty while Suggested pills are visible — use Suggested instead.",
        );
      }

      await pressEscape();
      await sleep(120);
      try {
        document.activeElement?.blur?.();
      } catch (_error) {
        // ignore
      }

      const target = input || toggle;
      try {
        await trustedClick(target);
      } catch (_error) {
        await pointerClick(target);
      }
      await sleep(400 + attempt * 200);

      const menu = document.querySelector("#group-menu");
      if (categoryMenuOptionCount(menu) > 0) {
        return menu;
      }

      console.warn(
        `[Listing Helper] Category menu empty after open (attempt ${attempt + 1}); retrying.`,
      );

      if (toggle.getAttribute("aria-expanded") === "true") {
        await pointerClick(toggle);
        await sleep(250);
      }
    }

    throw new Error(
      "Category dropdown opened but showed no options. Depop AI may still be suggesting a category — try again.",
    );
  }

  function suggestedPillLabel(button) {
    // SVG <title> pollutes textContent ("Apply category predictionMen / T-shirts").
    const clone = button.cloneNode(true);
    clone.querySelectorAll("svg, title").forEach((node) => node.remove());
    return (clone.textContent || "").replace(/\s+/g, " ").trim();
  }

  function getSuggestedCategoryPills() {
    // Class hashes change (styles_predictionPill__* vs styles-module__*__predictionPill).
    const byClass = [
      ...document.querySelectorAll(
        'button[class*="predictionPill"], button[title="Apply category prediction"], button[aria-label*="Apply category prediction"]',
      ),
    ];
    if (byClass.length) {
      return byClass.filter((button) => suggestedPillLabel(button).length > 0);
    }

    const suggestedCaption = [...document.querySelectorAll("p")].find(
      (node) => (node.textContent || "").trim() === "Suggested",
    );
    if (suggestedCaption) {
      const group =
        suggestedCaption.parentElement?.querySelector(
          '[class*="group"], [class*="Group"]',
        ) || suggestedCaption.parentElement;
      if (group) {
        const inRow = [...group.querySelectorAll("button")].filter((button) =>
          suggestedPillLabel(button).includes(" / "),
        );
        if (inRow.length) {
          return inRow;
        }
      }
    }

    return [...document.querySelectorAll("button")].filter((button) => {
      const label = suggestedPillLabel(button);
      if (!label || label.length > 80) {
        return false;
      }
      const hasSvgTitle = /apply category prediction/i.test(
        button.querySelector("svg title")?.textContent || "",
      );
      const looksLikeSuggestion = /^[^/]+ \/ [^/]+$/.test(label);
      return hasSvgTitle || looksLikeSuggestion;
    });
  }

  function categoryFieldValue() {
    const input = document.querySelector("#group-input");
    return (input?.value || "").replace(/\s+/g, " ").trim();
  }

  function categoryIsSelected() {
    if (categoryFieldValue()) {
      return true;
    }
    const control =
      document.querySelector("#group-input")?.closest('[class*="selectControl"]') ||
      document.querySelector("#group-input")?.parentElement;
    const visible = (control?.textContent || "").replace(/\s+/g, " ").trim();
    return Boolean(
      visible &&
        visible !== "Category" &&
        !/toggle menu/i.test(visible) &&
        visible.length > 1,
    );
  }

  function findMenuOptionForSuggestion(pillLabel) {
    // "Men / T-shirts" → first Men › … › T-shirts option in #group-menu.
    const parts = String(pillLabel || "")
      .split("/")
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length < 2) {
      return null;
    }
    const gender = parts[0];
    const leaf = parts.slice(1).join(" / ");
    const menu = document.querySelector("#group-menu");
    if (!menu || categoryMenuOptionCount(menu) === 0) {
      return null;
    }

    let currentSection = "";
    const walk = (root) => {
      for (const child of root.children) {
        if (child.matches?.('li[role="option"]')) {
          if (
            currentSection.toLowerCase().startsWith(`${gender} >`.toLowerCase()) &&
            optionLabel(child).toLowerCase() === leaf.toLowerCase()
          ) {
            return child;
          }
          continue;
        }
        if (child.tagName === "P") {
          const text = (child.textContent || "").replace(/\s+/g, " ").trim();
          if (text.includes(" > ")) {
            currentSection = text;
          }
        }
        const nested = walk(child);
        if (nested) {
          return nested;
        }
      }
      return null;
    };
    return walk(menu);
  }

  async function clickCategoryOption(option) {
    option.scrollIntoView({ block: "center", behavior: "instant" });
    await sleep(80);
    try {
      await trustedClick(option);
    } catch (_error) {
      await pointerClick(option);
    }
    await sleep(350);
    await pressEscape();
  }

  async function waitForSuggestedCategoryPills(timeoutMs = 10000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const pills = getSuggestedCategoryPills();
      if (pills.length) {
        await sleep(250);
        return getSuggestedCategoryPills();
      }
      await sleep(200);
    }
    return [];
  }

  async function selectLeftmostSuggestedCategory() {
    await waitForCategoryAiSettle(8000);
    const pills = await waitForSuggestedCategoryPills(14000);
    if (!pills.length) {
      console.warn("[Listing Helper] No Depop Suggested category pills found.");
      return null;
    }

    const pill = pills[0];
    const label = suggestedPillLabel(pill) || "Suggested category";
    const startingPillCount = pills.length;
    console.log(
      `[Listing Helper] Clicking leftmost suggested category: ${label}`,
    );

    const applied = () => {
      if (categoryIsSelected()) {
        return true;
      }
      // Applying a prediction usually removes/replaces the Suggested row.
      const remaining = getSuggestedCategoryPills().length;
      return remaining === 0 || remaining < startingPillCount;
    };

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const livePill = getSuggestedCategoryPills()[0] || pill;
      // Click the text side — center often hits the + SVG only.
      try {
        await trustedClick(livePill, { xRatio: 0.72, yRatio: 0.5 });
      } catch (error) {
        console.warn(
          `[Listing Helper] Trusted pill click failed (attempt ${attempt + 1}):`,
          error,
        );
        await pointerClick(livePill);
      }
      await sleep(500 + attempt * 150);
      if (applied()) {
        console.log(
          `[Listing Helper] Applied leftmost suggested category: ${label}`,
        );
        return label;
      }
    }

    // Fallback: options often already exist under #group-menu even while closed.
    const menuOption = findMenuOptionForSuggestion(label);
    if (menuOption) {
      console.log(
        `[Listing Helper] Suggested pill click missed; selecting ${label} from category menu.`,
      );
      await clickCategoryOption(menuOption);
      if (categoryIsSelected() || getSuggestedCategoryPills().length === 0) {
        return label;
      }
    }

    // Do NOT fall through to empty-menu reopen while pills are still visible —
    // that path clears options and loops until timeout.
    throw new Error(
      `Suggested category "${label}" is visible but could not be applied. Click the leftmost Suggested pill once, then re-run.`,
    );
  }

  async function selectCategory(gender, category, subcategory) {
    // Prefer Depop's Suggested pills when present (leftmost = first suggestion).
    const suggested = await selectLeftmostSuggestedCategory();
    if (suggested) {
      return suggested;
    }

    const section = `${genderLabel(gender)} > ${category}`;
    await waitForCategoryAiSettle();
    let menu = await ensureCategoryDropdownOpen();
    const deadline = Date.now() + 12000;
    let option = null;

    const findOption = (rootMenu) => {
      let currentSection = "";
      const walk = (root) => {
        for (const child of root.children) {
          if (child.matches?.('li[role="option"]')) {
            if (
              currentSection === section &&
              optionLabel(child).toLowerCase() === subcategory.toLowerCase()
            ) {
              return child;
            }
            continue;
          }

          if (child.tagName === "P") {
            const text = (child.textContent || "").replace(/\s+/g, " ").trim();
            if (text.includes(" > ")) {
              currentSection = text;
            }
          }

          const nested = walk(child);
          if (nested) {
            return nested;
          }
        }
        return null;
      };
      return walk(rootMenu);
    };

    while (Date.now() < deadline) {
      const liveMenu = document.querySelector("#group-menu") || menu;
      option = findOption(liveMenu);
      if (option) {
        break;
      }
      if (
        !liveMenu?.isConnected ||
        liveMenu.querySelectorAll('li[role="option"]').length === 0
      ) {
        menu = await ensureCategoryDropdownOpen();
      } else {
        liveMenu.scrollTop = Math.min(
          liveMenu.scrollTop + 240,
          liveMenu.scrollHeight,
        );
      }
      await sleep(150);
    }

    if (!option) {
      const liveMenu = document.querySelector("#group-menu") || menu;
      option = [...liveMenu.querySelectorAll('li[role="option"]')].find(
        (node) => optionLabel(node).toLowerCase() === subcategory.toLowerCase(),
      );
    }

    if (!option) {
      throw new Error(
        `Could not find Depop category ${section} → ${subcategory}.`,
      );
    }

    await clickCategoryOption(option);
    if (!categoryIsSelected()) {
      // Menu click can leave value blank briefly; accept if pills cleared.
      if (getSuggestedCategoryPills().length) {
        throw new Error(
          `Clicked Depop category ${section} → ${subcategory}, but the Category field stayed empty.`,
        );
      }
    }
    return `${section} → ${subcategory}`;
  }

  async function selectBrand(brandName) {
    if (!brandName) {
      return false;
    }

    await pressEscape();
    const input = await waitFor(["#brand-input"]);
    await typeSlowly(input, brandName, 70);

    const menu = await waitFor(["#brand-menu"], 8000).catch(() => null);
    if (menu) {
      const first = menu.querySelector('li[role="option"]');
      if (first) {
        await clickElement(first);
        await sleep(150);
        await pressEscape();
        return true;
      }
    }

    // Keyboard fallback matching Selenium: ArrowDown + Enter.
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", code: "ArrowDown", bubbles: true }),
    );
    await sleep(80);
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true }),
    );
    await sleep(150);
    await pressEscape();
    return true;
  }

  async function fillSku(sku) {
    if (!sku) {
      return false;
    }
    const input = await waitFor(
      ['input[data-testid="SKU__input"]', "#SKU__input", 'input[name="sku"]'],
      8000,
    );
    setNativeValue(input, sku);
    return true;
  }

  async function selectShippingUspsSmall() {
    await pressEscape();
    const radio = await waitFor(["#usps__shipping"]);
    radio.scrollIntoView({ block: "center", behavior: "instant" });
    if (!radio.checked) {
      const label = document.querySelector("#usps__shipping__label");
      if (label) {
        await clickElement(label);
      } else {
        await clickElement(radio);
      }
    }
    await sleep(200);

    const packageInput = await waitFor(["#shippingMethods-input"]);
    await typeSlowly(packageInput, "Small", 70);
    await sleep(250);

    const menu = document.querySelector("#shippingMethods-menu");
    if (menu) {
      const smallOption = [...menu.querySelectorAll('li[role="option"]')].find(
        (node) => /small/i.test(optionLabel(node)),
      );
      if (smallOption) {
        await clickElement(smallOption);
      } else {
        const first = menu.querySelector('li[role="option"]');
        if (first) {
          await clickElement(first);
        }
      }
    } else {
      packageInput.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowDown",
          code: "ArrowDown",
          bubbles: true,
        }),
      );
      await sleep(60);
      packageInput.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true }),
      );
    }

    await pressEscape();
  }

  async function fillPrice(price) {
    if (!price) {
      return false;
    }
    const input = await waitFor(["#priceAmount__input"]);
    setNativeValue(input, String(price).replace(/[^0-9.]/g, ""));
    return true;
  }

  async function clickSaveDraft() {
    const button = [...document.querySelectorAll('button[type="submit"]')].find(
      (node) => /save as a draft/i.test(node.textContent || ""),
    );
    if (!button) {
      throw new Error('Could not find "Save as a draft" button.');
    }
    await clickElement(button);
  }

  async function waitForBlankSellForm(timeoutMs = 15000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const description = queryFirst(["#description"]);
      const saveButton = [...document.querySelectorAll('button[type="submit"]')].find(
        (node) => /save as a draft/i.test(node.textContent || ""),
      );
      if (description && saveButton && !String(description.value || "").trim()) {
        return;
      }
      await sleep(200);
    }
    throw new Error("Timed out waiting for a blank Depop sell form.");
  }

  async function waitForPhotoThumbnails(expectedCount, timeoutMs = 45000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const images = document.querySelectorAll(
        '[class*="thumbnailContainer"] img, .styles_thumbnailContainer__AlsqX img',
      );
      if (images.length >= Math.min(expectedCount, 1)) {
        await sleep(2000);
        return images.length;
      }
      await sleep(300);
    }
    throw new Error(
      "Photos were sent to the file input, but Depop never showed thumbnails.",
    );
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
        "[Listing Helper] No Depop photos on this draft — mark photos in the form first.",
      );
      return false;
    }
    if (!listing.id) {
      throw new Error("Cannot upload photos without a queued listing id.");
    }

    await waitFor([
      "#upload-input__input",
      '[data-testid="upload-input__input"]',
      'input[type="file"][accept*="image"]',
    ]);

    await setPhotoStatus("Depop: starting photo upload…");
    const response = await chrome.runtime.sendMessage({
      type: "UPLOAD_DEPOP_PHOTOS",
      listingId: listing.id,
      photos,
    });
    if (!response?.ok) {
      await setPhotoStatus("Depop: photo upload failed", { error: true });
      throw new Error(response?.error || "Background photo upload failed.");
    }
    console.log("[Listing Helper] Injected photos into Depop:", response);

    await setPhotoStatus(
      `Depop: waiting for thumbnails (${photos.length} photo${photos.length === 1 ? "" : "s"})…`,
    );
    await waitForPhotoThumbnails(photos.length);
    await setPhotoStatus(`Depop: ${photos.length} photos ready`);
    await sleep(800);
    await setPhotoStatus("", { done: true });
    return true;
  }

  async function fillDepopListing(rawListing = {}) {
    if (!isCreatePage()) {
      throw new Error(
        `Not on the Depop create page (currently ${location.href}). Open https://www.depop.com/products/create`,
      );
    }
    ensureBadge();

    const listing = { ...TEST_LISTING, ...rawListing };
    const steps = [];

    // Photos first — Depop uses them for parcel-size suggestions.
    if (await uploadPhotos(listing)) {
      steps.push(`photos (${listing.photos.length})`);
    }

    await fillDescription(listing.description);
    steps.push("description");
    // Let Depop finish AI category guessing / Suggested pills.
    await sleep(1500);

    // Order: category → (bottoms type/fit) → occasion → material → condition →
    // brand → size → SKU → color → source → age → style → price → package.
    const categoryResult = await selectCategory(
      listing.gender,
      listing.category,
      listing.subcategory,
    );
    steps.push(
      typeof categoryResult === "string"
        ? `category (${categoryResult})`
        : "category",
    );

    if (listing.category === "Bottoms") {
      if (listing.types?.length) {
        await pickExactOptions("attributes.bottom-fit", listing.types, {
          maxSelect: 3,
        });
        steps.push("type");
      }
      if (listing.fits?.length) {
        await pickExactOptions("attributes.bottom-style", listing.fits, {
          maxSelect: 2,
        });
        steps.push("fit");
      }
    }

    if (listing.occasions?.length) {
      await pickExactOptions("attributes.occasion", listing.occasions, {
        maxSelect: 3,
      });
      steps.push("occasion");
    }

    if (listing.materials?.length) {
      await pickExactOptions("attributes.material", listing.materials, {
        maxSelect: 3,
      });
      steps.push("material");
    }

    if (listing.condition) {
      await selectCondition(listing.condition);
      steps.push("condition");
    }

    if (listing.brand) {
      await selectBrand(listing.brand);
      steps.push("brand");
    }

    if (listing.size) {
      const depopSize = normalizeDepopSize(listing.size, listing.category);
      await pickExactOptions("variants", [depopSize], { maxSelect: 1 });
      steps.push("size");
    }

    if (listing.sku) {
      await fillSku(listing.sku);
      steps.push("sku");
    }

    if (listing.colors?.length) {
      await pickExactOptions("colour", listing.colors, { maxSelect: 2 });
      steps.push("color");
    }

    if (listing.sources?.length) {
      await pickExactOptions("source", listing.sources, { maxSelect: 2 });
      steps.push("source");
    }

    if (listing.age) {
      await pickExactOptions("age", [listing.age], { maxSelect: 1 });
      steps.push("age");
    }

    if (listing.styles?.length) {
      await pickExactOptions("style", listing.styles, { maxSelect: 3 });
      steps.push("style");
    }

    if (listing.price) {
      await fillPrice(listing.price);
      steps.push("price");
    }

    await selectShippingUspsSmall();
    steps.push("package size (USPS Small)");

    await sleep(400);
    await clickSaveDraft();
    steps.push("save draft");

    return { steps, listing };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "PING") {
      sendResponse({
        ok: true,
        platform: "depop",
        createPage: isCreatePage(),
        href: location.href,
      });
      return false;
    }

    if (message?.type === "FILL_TEST_LISTING") {
      fillDepopListing()
        .then((result) => sendResponse({ ok: true, ...result }))
        .catch((error) => {
          console.error("[Listing Helper]", error);
          sendResponse({ ok: false, error: error.message });
        });
      return true;
    }

    if (message?.type === "FILL_QUEUE_LISTING") {
      waitForBlankSellForm()
        .then(() => fillDepopListing(message.listing || {}))
        .then((result) => sendResponse({ ok: true, ...result }))
        .catch((error) => {
          console.error("[Listing Helper]", error);
          sendResponse({ ok: false, error: error.message });
        });
      return true;
    }

    if (message?.type === "FILL_TEST_TITLE") {
      fillDescription(message.title || "test title")
        .then(() =>
          sendResponse({ ok: true, value: message.title || "test title" }),
        )
        .catch((error) => sendResponse({ ok: false, error: error.message }));
      return true;
    }

    return false;
  });

  window.__listingHelperDepopFullyInitialized = true;
})();
