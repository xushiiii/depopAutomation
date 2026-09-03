/**
 * Runs only on Vinted's create-listing page.
 */
(function () {
  // After extension reload / reinjection, avoid stacking duplicate listeners
  // (that was duplicating photo uploads).
  if (window.__listingHelperVintedFullyInitialized) {
    console.log("[Listing Helper] Vinted script already initialized on", location.href);
    return;
  }

  const BADGE_ID = "listing-helper-badge";

  const TEST_LISTING = {
    title: "Vintage Nike Polo - Test Listing",
    description:
      "Test description for Listing Helper.\n\nMeasurements (may differ from tagged size):\nChest: 20\"\nLength: 28\"",
    price: "25",
    category: "Tops",
    subcategory: "Polo Shirts",
    brand: "Nike",
    size: "M",
    measurements: { shoulderWidth: "20", length: "28" },
    condition: "condition-2",
    colors: ["color-7", "color-1"], // Red, Black
    materials: ["material-44", "material-45", "material-53"], // Cotton, Polyester, Elastane
    packageSize: "1-package-size--cell",
  };

  const VintedMap = window.VintedMensMap;

  if (!location.pathname.startsWith("/items/new")) {
    return;
  }

  console.log("[Listing Helper] Content script active on", location.href);

  if (!document.getElementById(BADGE_ID)) {
    const badge = document.createElement("div");
    badge.id = BADGE_ID;
    badge.textContent = "Listing Helper active";
    Object.assign(badge.style, {
      position: "fixed",
      bottom: "16px",
      right: "16px",
      zIndex: "2147483647",
      padding: "8px 12px",
      borderRadius: "8px",
      background: "#1a1a1a",
      color: "#fff",
      fontFamily: "system-ui, sans-serif",
      fontSize: "13px",
      fontWeight: "600",
      boxShadow: "0 2px 8px rgba(0,0,0,0.25)",
      pointerEvents: "none",
    });

    document.body.appendChild(badge);
  }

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
    // Prefer the prototype setter when React has overridden the instance setter.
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

  function dispatchKey(element, type, key) {
    element.dispatchEvent(
      new KeyboardEvent(type, {
        key,
        code: key === "." ? "Period" : `Digit${key}`,
        keyCode: key.charCodeAt(0),
        which: key.charCodeAt(0),
        bubbles: true,
        cancelable: true,
      }),
    );
  }

  // Closest to real typing in Chrome: select-all + insertText creates trusted
  // input events that currency masks / React usually accept.
  async function typeLikeUser(element, value) {
    element.scrollIntoView({ block: "center", behavior: "instant" });
    element.focus();
    element.click();
    await sleep(80);

    // Clear existing value.
    element.select();
    const clearedWithExec =
      typeof document.execCommand === "function" &&
      document.execCommand("delete", false);

    if (!clearedWithExec) {
      setNativeValue(element, "", { keepFocus: true });
    }
    await sleep(40);

    let inserted = false;
    if (typeof document.execCommand === "function") {
      inserted = document.execCommand("insertText", false, String(value));
    }

    if (!inserted) {
      // Fallback: per-character beforeinput/input + native setter.
      let current = "";
      for (const char of String(value)) {
        dispatchKey(element, "keydown", char);
        element.dispatchEvent(
          new InputEvent("beforeinput", {
            bubbles: true,
            cancelable: true,
            inputType: "insertText",
            data: char,
          }),
        );
        current += char;
        setNativeValue(element, current, { keepFocus: true });
        dispatchKey(element, "keyup", char);
        await sleep(30);
      }
    }

    element.dispatchEvent(new Event("change", { bubbles: true }));
    await sleep(50);
    return element.value;
  }

  // Vinted only commits the price after a real click-away (cursor leaves the
  // field). Programmatic blur() alone is not enough before Save draft.
  async function commitPriceByClickingAway(priceInput) {
    priceInput.dispatchEvent(
      new FocusEvent("blur", { bubbles: true, cancelable: true }),
    );

    const awayTargets = [
      'textarea[data-testid="description--input"]',
      "textarea#description",
      'input[data-testid="title--input"]',
      "input#title",
      '[data-testid="2-package-size--cell"]',
      "#package-size-2",
      "h1",
      "body",
    ];

    for (const selector of awayTargets) {
      const target = document.querySelector(selector);
      if (!target || target === priceInput) {
        continue;
      }

      target.scrollIntoView({ block: "center", behavior: "instant" });
      await sleep(50);
      target.dispatchEvent(
        new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
      );
      target.click();
      if (typeof target.focus === "function") {
        target.focus();
      }
      target.dispatchEvent(
        new MouseEvent("mouseup", { bubbles: true, cancelable: true }),
      );
      await sleep(300);

      if (document.activeElement !== priceInput) {
        return;
      }
    }

    priceInput.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Tab",
        code: "Tab",
        keyCode: 9,
        which: 9,
        bubbles: true,
      }),
    );
    priceInput.blur();
    await sleep(300);
  }

  function queryFirst(selectors) {
    for (const selector of selectors) {
      const element = document.querySelector(selector);
      if (element) {
        return element;
      }
    }
    return null;
  }

  function isVisible(element) {
    if (!element || !element.isConnected) {
      return false;
    }
    const style = window.getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden") {
      return false;
    }
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function queryFirstVisible(selectors) {
    for (const selector of selectors) {
      for (const element of document.querySelectorAll(selector)) {
        if (isVisible(element)) {
          return element;
        }
      }
    }
    return null;
  }

  async function waitFor(selectors, timeoutMs = 8000) {
    const selectorList = Array.isArray(selectors) ? selectors : [selectors];
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
      const element = queryFirst(selectorList);
      if (element) {
        return element;
      }
      await sleep(100);
    }

    throw new Error(`Timed out waiting for: ${selectorList.join(", ")}`);
  }

  async function clickElement(element) {
    if (!element) {
      throw new Error("Element to click was not found.");
    }

    element.scrollIntoView({ block: "center", behavior: "instant" });
    await sleep(80);
    element.click();
    await sleep(250);
  }

  async function trustedClick(element) {
    if (!element) {
      throw new Error("Trusted click target was not found.");
    }
    element.scrollIntoView({ block: "center", behavior: "instant" });
    await sleep(100);
    const rect = element.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) {
      throw new Error("Trusted click target is not visible.");
    }
    const response = await chrome.runtime.sendMessage({
      type: "TRUSTED_CLICK",
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    });
    if (!response?.ok) {
      throw new Error(response?.error || "Trusted click failed.");
    }
    await sleep(150);
  }

  async function trustedType(text, { clear = true } = {}) {
    const response = await chrome.runtime.sendMessage({
      type: "TRUSTED_TYPE",
      text: String(text),
      clear,
    });
    if (!response?.ok) {
      throw new Error(response?.error || "Trusted type failed.");
    }
    await sleep(100);
  }

  async function trustedClickPoint(x, y) {
    const response = await chrome.runtime.sendMessage({
      type: "TRUSTED_CLICK",
      x,
      y,
    });
    if (!response?.ok) {
      throw new Error(response?.error || "Trusted click failed.");
    }
    await sleep(150);
  }

  async function clickSelector(selectors) {
    const element = await waitFor(selectors, 5000);
    await clickElement(element);
    return element;
  }

  async function clickTestId(testId, root = document) {
    const element = root.querySelector(`[data-testid="${testId}"]`);
    if (!element) {
      throw new Error(`Could not find [data-testid="${testId}"].`);
    }
    try {
      await trustedClick(element);
    } catch (_error) {
      await clickElement(element);
    }
    return element;
  }

  function isOptionSelected(element) {
    if (!element) {
      return false;
    }
    const nodes = [
      element,
      element.closest('[role="checkbox"]'),
      element.closest("[aria-checked]"),
      element.querySelector('[role="checkbox"]'),
      element.querySelector("input[type='checkbox']"),
    ].filter(Boolean);

    for (const node of nodes) {
      if (node.getAttribute?.("aria-checked") === "true") {
        return true;
      }
      if (node.getAttribute?.("aria-selected") === "true") {
        return true;
      }
      if (node.getAttribute?.("aria-pressed") === "true") {
        return true;
      }
      if (node.checked === true) {
        return true;
      }
    }
    return false;
  }

  async function ensureOptionSelected(testId) {
    const element = document.querySelector(`[data-testid="${testId}"]`);
    if (!element) {
      throw new Error(`Could not find [data-testid="${testId}"].`);
    }
    if (isOptionSelected(element)) {
      console.log(`[Listing Helper] Already selected ${testId}`);
      return element;
    }
    await trustedClick(element).catch(() => clickElement(element));
    await sleep(220);
    if (!isOptionSelected(element)) {
      // One more try only if still unselected (avoid toggle-off).
      await trustedClick(element).catch(() => clickElement(element));
      await sleep(220);
    }
    if (isOptionSelected(element)) {
      console.log(`[Listing Helper] Selected ${testId}`);
    } else {
      console.warn(`[Listing Helper] Could not confirm selection for ${testId}`);
    }
    return element;
  }

  async function openDropdownInput(selectors, openContentSelectors) {
    const input = await waitFor(selectors, 8000);
    try {
      await trustedClick(input);
    } catch (_error) {
      await clickElement(input);
    }
    await waitFor(openContentSelectors, 8000);
    await sleep(250);
  }

  const CATEGORY_INPUT_SELECTORS = [
    'input[data-testid="catalog-select-dropdown-input"]',
    '[data-testid="catalog-select-dropdown-input"] input',
    '[data-testid*="catalog-select"] input[readonly]',
    '[data-testid*="catalog-select"] input',
    "input#category",
    'input[name="category"]',
    'input[placeholder*="Category"]',
    'input[placeholder*="category"]',
  ];

  const CATEGORY_PANEL_SELECTORS = [
    "#catalog-search-input",
    '[data-testid="catalog-search--input"]',
    '[data-testid="catalog-select-dropdown-content"]',
    '[class*="dropdown__content"] #catalog-search-input',
  ];

  function categoryPanelIsOpen() {
    return Boolean(queryFirstVisible(CATEGORY_PANEL_SELECTORS));
  }

  function findCategoryTrigger() {
    const byTestId = queryFirstVisible(CATEGORY_INPUT_SELECTORS);
    if (byTestId) {
      return byTestId;
    }

    const title = findFieldTitle("Category");
    if (title) {
      const container = title.closest(
        '.web_ui__Cell__cell, .c-input, label, [class*="Input"], li',
      );
      const input = container?.querySelector(
        'input[readonly], input.c-input__value, .web_ui__Input__value, input',
      );
      if (input && isVisible(input)) {
        return input;
      }
      if (container && isVisible(container)) {
        return container;
      }
    }

    const labeledCell = [...document.querySelectorAll(".web_ui__Cell__title, .c-input__title")]
      .find((node) => (node.textContent || "").trim() === "Category")
      ?.closest(".web_ui__Cell__cell, .web_ui__Cell__clickable");
    if (labeledCell && isVisible(labeledCell)) {
      return labeledCell;
    }

    return null;
  }

  const CATALOG_STEP_LABELS = {
    "catalog-5": ["Men", "Men's"],
    "catalog-2050": ["Clothing"],
    "catalog-1231": ["Shoes"],
    "catalog-76": ["Tops & T-shirts", "Tops and T-shirts", "Tops"],
    "catalog-77": ["T-shirts"],
    "catalog-1807": ["Print T-shirts", "Printed T-shirts"],
    "catalog-267": ["Hoodies & sweatshirts", "Hoodies and sweatshirts", "Hoodies"],
    "catalog-79": ["Jumpers & cardigans", "Sweaters", "Jumpers"],
    "catalog-1813": ["Jumpers", "Sweaters"],
    "catalog-266": ["Cardigans"],
    "catalog-536": ["Shirts"],
    "catalog-5492": ["Polo shirts", "Polos"],
    "catalog-268": ["Other"],
    "catalog-257": ["Jeans"],
    "catalog-1819": ["Straight", "Straight fit jeans"],
    "catalog-1816": ["Ripped", "Distressed"],
    "catalog-34": ["Trousers", "Pants"],
    "catalog-1821": ["Joggers", "Sweatpants"],
    "catalog-261": ["Trousers"],
    "catalog-80": ["Shorts"],
    "catalog-272": ["Shorts"],
    "catalog-259": ["Leggings"],
    "catalog-1242": ["Sneakers", "Trainers"],
    "catalog-1233": ["Boots"],
    "catalog-2661": ["Chelsea"],
    "catalog-2656": ["Loafers"],
  };

  function findCatalogStep(stepId) {
    const selectors = [
      `#${stepId}`,
      `[id="${stepId}"]`,
      `[data-testid="${stepId}"]`,
      `[data-testid="catalog-option-${stepId}"]`,
    ];
    const bySelector = queryFirstVisible(selectors);
    if (bySelector) {
      return bySelector;
    }

    const labels = CATALOG_STEP_LABELS[stepId] || [];
    const panelRoot =
      queryFirstVisible(CATEGORY_PANEL_SELECTORS)?.closest(
        '[class*="dropdown__content"], [data-testid*="catalog-select-dropdown"]',
      ) || document;
    const candidates = [
      ...panelRoot.querySelectorAll(
        '[role="button"], [role="option"], [role="radio"], .web_ui__Cell__clickable, [class*="Cell__clickable"], [id^="catalog-"]',
      ),
    ].filter(isVisible);

    for (const label of labels) {
      const wanted = label.toLowerCase();
      const match = candidates.find((node) => {
        const title = (
          node.querySelector(".web_ui__Cell__title, [class*='Cell__title']")
            ?.textContent || node.textContent || ""
        )
          .replace(/\s+/g, " ")
          .trim()
          .toLowerCase();
        const aria = (node.getAttribute("aria-label") || "").trim().toLowerCase();
        return title === wanted || aria === wanted || title.startsWith(`${wanted} `);
      });
      if (match) {
        return match;
      }
    }
    return null;
  }

  async function clickCatalogStep(step) {
    const deadline = Date.now() + 12000;
    let element = null;
    while (Date.now() < deadline) {
      element = findCatalogStep(step.id);
      if (element) {
        break;
      }
      await sleep(150);
    }
    if (!element) {
      throw new Error(
        `Timed out waiting for catalog step ${step.id}` +
          (CATALOG_STEP_LABELS[step.id]
            ? ` (${CATALOG_STEP_LABELS[step.id].join(" / ")})`
            : ""),
      );
    }
    element.scrollIntoView({ block: "center", behavior: "instant" });
    await sleep(80);
    try {
      await trustedClick(element);
    } catch (_error) {
      await clickElement(element);
    }
    await sleep(step.leaf ? 800 : 400);
  }

  function getSuggestedCatalogCells() {
    const panelRoot =
      queryFirstVisible(CATEGORY_PANEL_SELECTORS)?.closest(
        '[class*="dropdown__content"], [data-testid*="catalog-select-dropdown"]',
      ) || document;
    const suggestionGroup = panelRoot.querySelector(
      '[aria-labelledby="catalog-suggestions-label"]',
    );
    if (suggestionGroup) {
      const grouped = [
        ...suggestionGroup.querySelectorAll(
          '[id^="catalog-suggestion-"]:not(#catalog-suggestions-label)',
        ),
      ].filter((node) => isSuggestedCatalogCell(node) && isVisible(node));
      if (grouped.length) {
        return grouped;
      }
    }

    return [...panelRoot.querySelectorAll('[id^="catalog-suggestion-"]')].filter(
      (node) =>
        node.id !== "catalog-suggestions-label" &&
        isSuggestedCatalogCell(node) &&
        isVisible(node),
    );
  }

  function isSuggestedCatalogCell(node) {
    if (!node || node.getAttribute("aria-disabled") === "true") {
      return false;
    }
    const text = (node.textContent || "").replace(/\s+/g, " ").trim();
    if (!text || text === "Suggested") {
      return false;
    }
    return (
      node.getAttribute("role") === "radio" ||
      node.getAttribute("role") === "button" ||
      node.matches(
        'button, [role="option"], .web_ui__Cell__clickable, [class*="Cell__clickable"]',
      )
    );
  }

  async function waitForSuggestedCatalogCells(timeoutMs = 10000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const cells = getSuggestedCatalogCells();
      if (cells.length) {
        await sleep(200);
        return getSuggestedCatalogCells();
      }
      await sleep(200);
    }
    return [];
  }

  async function openCategoryDropdown() {
    const trigger = findCategoryTrigger();
    if (!trigger) {
      throw new Error(
        "Could not find the Vinted Category field. Open /items/new and try again.",
      );
    }

    trigger.scrollIntoView({ block: "center", behavior: "instant" });
    await sleep(120);

    if (categoryPanelIsOpen()) {
      return document.querySelector("#catalog-search-input") || trigger;
    }

    const clickTargets = [
      trigger,
      trigger.closest(
        '.web_ui__Cell__clickable, .web_ui__Cell__cell, [class*="Cell__cell"], label, button',
      ),
      document.querySelector('[data-testid*="catalog-select"]'),
      document.querySelector('[aria-controls*="catalog"]'),
    ].filter((node) => node && isVisible(node));

    for (let attempt = 0; attempt < 8; attempt += 1) {
      const target = clickTargets[attempt % clickTargets.length] || trigger;
      try {
        await trustedClick(target);
      } catch (_error) {
        await clickElement(target);
      }
      await sleep(350 + attempt * 200);

      if (categoryPanelIsOpen()) {
        await sleep(300);
        return document.querySelector("#catalog-search-input") || trigger;
      }

      try {
        trigger.focus?.();
        trigger.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Enter",
            code: "Enter",
            bubbles: true,
          }),
        );
        trigger.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: " ",
            code: "Space",
            bubbles: true,
          }),
        );
        trigger.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "ArrowDown",
            code: "ArrowDown",
            bubbles: true,
          }),
        );
      } catch (_error) {
        // ignore
      }
      await sleep(250);
      if (categoryPanelIsOpen()) {
        return document.querySelector("#catalog-search-input") || trigger;
      }
    }

    throw new Error(
      "Timed out opening Vinted Category panel (category dropdown never became visible).",
    );
  }

  async function selectFirstSuggestedCategory(timeoutMs = 10000) {
    const cells = await waitForSuggestedCatalogCells(timeoutMs);
    if (!cells.length) {
      return null;
    }

    const cell = cells[0];
    const title = (
      cell.querySelector(".web_ui__Cell__title, [class*='Cell__title']")
        ?.textContent ||
      cell.textContent ||
      ""
    )
      .replace(/\s+/g, " ")
      .trim();
    cell.scrollIntoView({ block: "center", behavior: "instant" });
    await sleep(80);
    try {
      await trustedClick(cell);
    } catch (_error) {
      await clickElement(cell);
    }
    await sleep(700);
    console.log(`[Listing Helper] Applied first Vinted suggested category: ${title}`);
    return title;
  }

  async function selectCategory(path, { preferMapped = false } = {}) {
    // Suggested categories live inside the category dropdown — open it first.
    let suggested = null;
    if (!preferMapped) {
      if (!categoryPanelIsOpen()) {
        await openCategoryDropdown();
      }
      suggested = await selectFirstSuggestedCategory(8000);
      if (!suggested) {
        await openCategoryDropdown();
        suggested = await selectFirstSuggestedCategory(10000);
      }
    }

    if (!suggested) {
      console.warn(
        preferMapped
          ? "[Listing Helper] Skipping Vinted suggestions (photos not ready) — walking mapped catalog path."
          : "[Listing Helper] No Vinted category suggestions — walking mapped catalog path.",
      );
      if (!categoryPanelIsOpen()) {
        await openCategoryDropdown();
      }
      for (const step of path) {
        await clickCatalogStep(step);
      }
    }

    // Brand / size / condition / color / material appear only after the leaf
    // category is selected — wait until Brand is in the DOM before continuing.
    await waitForFieldInput(
      "Brand",
      ['input[data-testid="brand-select-dropdown-input"]', "input#brand"],
      20000,
    );
    await sleep(400);
    return suggested || "mapped path";
  }

  function findFieldTitle(labelText) {
    return [...document.querySelectorAll(".c-input__title, .web_ui__Input__title")].find(
      (node) => node.textContent.trim() === labelText,
    );
  }

  function findFieldInput(labelText, inputSelectors) {
    const directInput = queryFirst(inputSelectors);
    if (directInput) {
      return directInput;
    }

    const title = findFieldTitle(labelText);
    if (!title) {
      return null;
    }

    return (
      title
        .closest("label, .c-input, li")
        ?.querySelector("input[readonly], input.c-input__value, .web_ui__Input__value") || null
    );
  }

  async function waitForFieldInput(labelText, inputSelectors, timeoutMs = 15000) {
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
      const input = findFieldInput(labelText, inputSelectors);
      if (input) {
        return input;
      }
      await sleep(150);
    }

    throw new Error(
      `Timed out waiting for the ${labelText} field after category selection.`,
    );
  }

  async function openFieldByLabel(labelText, inputSelectors, openContentSelectors) {
    // Item specifics (brand, size, etc.) only mount after category is chosen.
    const input = await waitForFieldInput(labelText, inputSelectors);
    await clickElement(input);
    await waitFor(openContentSelectors, 8000);
  }

  function fillTitle(title) {
    const input = queryFirst([
      'input[data-testid="title--input"]',
      "input#title",
      'input[name="title"]',
    ]);

    if (!input) {
      throw new Error("Vinted title input was not found.");
    }

    return setNativeValue(input, title);
  }

  function fillDescription(description) {
    const textarea = queryFirst([
      'textarea[data-testid="description--input"]',
      "textarea#description",
      'textarea[name="description"]',
    ]);

    if (!textarea) {
      throw new Error("Vinted description field was not found.");
    }

    return setNativeValue(textarea, description);
  }

  async function fillPrice(price) {
    const input = queryFirst([
      'input[data-testid="price-input--input"]',
      "input#price",
      'input[name="price"]',
    ]);

    if (!input) {
      throw new Error("Vinted price input was not found.");
    }

    // Whole dollars only — decimals confuse Vinted's currency mask.
    const digits = String(price ?? "")
      .replace(/[^0-9.]/g, "")
      .split(".")[0]
      .replace(/^0+(?=\d)/, "");
    if (!digits) {
      throw new Error(`Vinted price is empty/invalid: ${JSON.stringify(price)}`);
    }

    const priceLooksValid = (value) => {
      const text = String(value || "");
      if (!text.trim() || /nan/i.test(text)) {
        return false;
      }
      return /\d/.test(text);
    };

    console.log("[Listing Helper] Vinted price target:", digits);

    // Trusted click + CDP insertText (synthetic typing often never sticks).
    await trustedClick(input).catch(() => clickElement(input));
    await sleep(150);
    await trustedType(digits, { clear: true });
    await sleep(250);
    console.log("[Listing Helper] Price after trusted type:", input.value);

    const away = queryFirst([
      'input[data-testid="title--input"]',
      "input#title",
      'textarea[data-testid="description--input"]',
      "textarea#description",
    ]);
    if (away) {
      await trustedClick(away).catch(() => clickElement(away));
    } else {
      await commitPriceByClickingAway(input);
    }
    await sleep(400);
    console.log("[Listing Helper] Price after click-away:", input.value);

    if (!priceLooksValid(input.value)) {
      await trustedClick(input).catch(() => clickElement(input));
      await sleep(120);
      await trustedType(digits, { clear: true });
      if (away) {
        await trustedClick(away).catch(() => clickElement(away));
      }
      await sleep(400);
      console.log("[Listing Helper] Price after retry:", input.value);
    }

    if (!priceLooksValid(input.value)) {
      throw new Error(
        `Price did not stick (got ${JSON.stringify(input.value)}). Expected ~${digits}.`,
      );
    }

    return input.value;
  }

  function getBrandCells() {
    return [...document.querySelectorAll('div[id^="brand-"][role="button"]')];
  }

  function getBrandLabel(node) {
    const ariaLabel = (node.getAttribute("aria-label") || "").trim();
    if (ariaLabel) {
      return ariaLabel;
    }
    return (node.querySelector(".web_ui__Cell__title")?.textContent || "").trim();
  }

  function findExactBrandMatch(cells, brandName) {
    const wanted = brandName.trim().toLowerCase();
    return (
      cells.find((node) => getBrandLabel(node).toLowerCase() === wanted) || null
    );
  }

  function findCustomBrandOption(brandName) {
    const quoted = brandName.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`^use\\s+"${quoted}"\\s+as\\s+brand$`, "i");

    for (const node of document.querySelectorAll(
      '[role="button"], .web_ui__Cell__clickable',
    )) {
      const text = (node.textContent || "").replace(/\s+/g, " ").trim();
      if (pattern.test(text)) {
        return node;
      }

      const title = (node.querySelector(".web_ui__Cell__title")?.textContent || "")
        .replace(/\s+/g, " ")
        .trim();
      if (title && pattern.test(title)) {
        return node;
      }
    }

    return null;
  }

  async function waitForBrandResults(brandName, timeoutMs = 8000) {
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
      const cells = getBrandCells();
      const custom = findCustomBrandOption(brandName);
      if (cells.length > 0 || custom) {
        // Let async search results settle before choosing the top option.
        await sleep(200);
        return {
          cells: getBrandCells(),
          custom: findCustomBrandOption(brandName),
        };
      }
      await sleep(150);
    }

    return {
      cells: getBrandCells(),
      custom: findCustomBrandOption(brandName),
    };
  }

  function resolveBrandSelection(cells, custom, brandName) {
    const exact = findExactBrandMatch(cells, brandName);
    if (exact) {
      return exact;
    }
    if (cells.length > 0) {
      return cells[0];
    }
    if (custom) {
      return custom;
    }
    return null;
  }

  async function selectBrand(brandName) {
    await openFieldByLabel(
      "Brand",
      ['input[data-testid="brand-select-dropdown-input"]', "input#brand"],
      [
        '[data-testid="brand-select-dropdown-content"]',
        "#brand-search-input",
        '[data-testid="brand-search--input"]',
      ],
    );

    const searchInput = await waitFor([
      "#brand-search-input",
      '[data-testid="brand-search--input"]',
    ]);

    setNativeValue(searchInput, brandName, { keepFocus: true });

    const { cells, custom } = await waitForBrandResults(brandName);
    const brandCell = resolveBrandSelection(cells, custom, brandName);

    if (!brandCell) {
      throw new Error(`Brand "${brandName}" was not found in the dropdown.`);
    }

    await clickElement(brandCell);
  }

  async function selectSize(sizeLabel, sizeKind = "tops") {
    const normalizedSize =
      VintedMap?.normalizeSizeLabel(sizeLabel, sizeKind) || sizeLabel;

    await openFieldByLabel(
      "Size",
      ['input[data-testid="size-select-dropdown-input"]', "input#size"],
      ['[data-testid="category-size-single-grid-content"]'],
    );

    const sizeOption = await waitForSizeOption(normalizedSize, sizeKind);
    await clickElement(sizeOption);
  }

  async function waitForSizeOption(sizeLabel, sizeKind, timeoutMs = 8000) {
    const sectionLabel = VintedMap?.getSizeSectionLabel(sizeKind) || "Men's sizes";
    const deadline = Date.now() + timeoutMs;
    const labelsToTry = [sizeLabel];

    if (sizeKind === "pants" && /^W\d/.test(sizeLabel)) {
      labelsToTry.push(sizeLabel.slice(1));
    }

    while (Date.now() < deadline) {
      for (const label of labelsToTry) {
        const option = findSizeOptionInSection(label, sectionLabel);
        if (option) {
          return option;
        }
      }

      const fallback = findSizeOptionInSection(sizeLabel);
      if (fallback) {
        return fallback;
      }

      await sleep(100);
    }

    throw new Error(
      `Size "${sizeLabel}" was not found in the ${sectionLabel} grid.`,
    );
  }

  function findSizeOptionInSection(sizeLabel, sectionLabel = null) {
    const container = document.querySelector(
      '[data-testid="category-size-single-grid-content"]',
    );
    if (!container) {
      return null;
    }

    const sections = [...container.querySelectorAll(".web_ui__Label__label")];
    const scopedRoots = sectionLabel
      ? sections
          .filter((section) =>
            section.textContent.includes(sectionLabel),
          )
          .map((section) => section.parentElement)
      : [container];

    for (const root of scopedRoots.length ? scopedRoots : [container]) {
      const option = root.querySelector(
        `[role="checkbox"][aria-label="${sizeLabel}"]`,
      );
      if (option) {
        return option;
      }
    }

    return null;
  }

  function resolveListingCategory(listing) {
    if (listing.categoryPath?.length) {
      return listing.categoryPath;
    }

    if (!VintedMap || !listing.category || !listing.subcategory) {
      throw new Error("Listing is missing categoryPath or category/subcategory.");
    }

    const categoryPath = VintedMap.getCategoryPath(
      listing.category,
      listing.subcategory,
      listing.types,
      listing.fits,
    );
    if (!categoryPath) {
      throw new Error(
        `No Vinted category map for ${listing.category} / ${listing.subcategory}.`,
      );
    }
    return categoryPath;
  }

  async function selectCondition(conditionTestId) {
    await openFieldByLabel(
      "Condition",
      ['input[data-testid="condition-select-dropdown-input"]', "input#condition"],
      ['[data-testid="condition-select-dropdown-content"]', `[data-testid="${conditionTestId}"]`],
    );

    await clickTestId(conditionTestId);
  }

  async function selectCheckboxOptions(fieldLabel, inputSelectors, contentSelectors, testIds) {
    const contentSelectorList = Array.isArray(contentSelectors)
      ? contentSelectors
      : [contentSelectors];

    const fieldInput = await waitForFieldInput(fieldLabel, inputSelectors);
    try {
      await trustedClick(fieldInput);
    } catch (_error) {
      await clickElement(fieldInput);
    }
    await waitFor(contentSelectorList, 8000);
    await sleep(250);

    for (const testId of testIds) {
      try {
        await ensureOptionSelected(testId);
      } catch (error) {
        console.warn(`[Listing Helper] Skipping missing option ${testId}:`, error.message);
      }
      await sleep(200);
    }

    // Verify selections while panel is still open before closing.
    for (const testId of testIds) {
      const el = document.querySelector(`[data-testid="${testId}"]`);
      if (el && !isOptionSelected(el)) {
        console.warn(`[Listing Helper] ${testId} not selected before close — retrying once`);
        try {
          await ensureOptionSelected(testId);
        } catch (_error) {
          // ignore
        }
      }
    }

    await closeMultiSelectDropdown(fieldInput, contentSelectorList, fieldLabel);

    if (!fieldShowsSelection(fieldInput, fieldLabel)) {
      console.warn(
        `[Listing Helper] ${fieldLabel} may not have committed after closing the dropdown.`,
      );
    }
  }

  function fieldShowsSelection(fieldInput, fieldLabel) {
    const direct = String(fieldInput?.value || fieldInput?.getAttribute("value") || "").trim();
    if (direct && !/^select/i.test(direct)) {
      return true;
    }

    const title = findFieldTitle(fieldLabel);
    const container =
      title?.closest("label, .c-input, li, section, div") ||
      fieldInput?.closest("label, .c-input, li, section, div");
    if (!container) {
      return false;
    }

    const chips = container.querySelectorAll(
      '[class*="Chip"], [class*="chip"], [class*="tag"], [class*="Tag"], [class*="selected"], [aria-label]',
    );
    return [...chips].some((node) => {
      const text = (node.textContent || node.getAttribute("aria-label") || "").trim();
      return text.length > 0 && text.length < 40;
    });
  }

  async function closeMultiSelectDropdown(fieldInput, contentSelectors, fieldLabel = "") {
    const isOpen = () => Boolean(queryFirst(contentSelectors));

    // Only exact Done/Apply in the open panel — never match "Save draft".
    const openPanel = queryFirst(contentSelectors);
    const doneButton = [...(openPanel || document).querySelectorAll("button")].find(
      (button) => {
        const label = (button.textContent || "").trim().toLowerCase();
        return label === "done" || label === "apply" || label === "ok";
      },
    );
    if (doneButton && isOpen()) {
      try {
        await trustedClick(doneButton);
      } catch (_error) {
        await clickElement(doneButton);
      }
      await sleep(300);
      if (!isOpen()) {
        return;
      }
    }

    // Click outside via coordinates above the panel (do not re-click the field —
    // that toggles options off on some Vinted builds).
    if (openPanel && isOpen()) {
      const rect = openPanel.getBoundingClientRect();
      try {
        await trustedClickPoint(
          Math.max(24, rect.left + 24),
          Math.max(24, rect.top - 32),
        );
        await sleep(350);
      } catch (error) {
        console.warn("[Listing Helper] Outside trusted click failed:", error.message);
      }
    }

    // Last resort: Title field (still not the multi-select input).
    if (isOpen()) {
      const away = queryFirst([
        'input[data-testid="title--input"]',
        "input#title",
      ]);
      if (away) {
        try {
          await trustedClick(away);
        } catch (_error) {
          await clickElement(away);
        }
        await sleep(300);
      }
    }

    if (isOpen()) {
      console.warn(
        `[Listing Helper] ${fieldLabel || "Multi-select"} dropdown may still be open; continuing anyway.`,
      );
    }
  }

  async function selectColors(colorTestIds) {
    await selectCheckboxOptions(
      "Color",
      ['input[data-testid="color-select-dropdown-input"]', "input#color"],
      [
        '[data-testid="color-select-dropdown-content"]',
        '[data-testid="category-color-multi-list-content"]',
      ],
      colorTestIds,
    );
  }

  async function selectMaterials(materialTestIds) {
    await selectCheckboxOptions(
      "Material",
      ['input[data-testid="material-select-dropdown-input"]', "input#material"],
      [
        // Actual open panel from your HTML (not material-select-dropdown-content).
        '[data-testid="category-material-multi-list-content"]',
        '[data-testid="material-select-dropdown-content"]',
      ],
      materialTestIds,
    );
  }

  async function selectPackageSize(packageCellTestId) {
    const packageNumber = String(packageCellTestId).match(/^(\d+)-/)?.[1] || "1";
    const packageCell = await waitFor([
      `[data-testid="${packageCellTestId}"]`,
      `#package-size-${packageNumber}`,
    ]);
    await clickElement(packageCell);
  }

  // Only rendered for tops (t-shirts, hoodies, sweatshirts, etc.), so it's
  // skipped rather than failing when the fields aren't present.
  function normalizeMeasurementValue(value) {
    // Form often has 24" / 24 in — Vinted wants a bare number.
    const match = String(value || "")
      .trim()
      .replace(/,/g, "")
      .match(/\d+(?:\.\d+)?/);
    return match ? match[0] : "";
  }

  async function fillMeasurements(measurements, timeoutMs = 8000) {
    const shoulderWidth = normalizeMeasurementValue(measurements?.shoulderWidth);
    const length = normalizeMeasurementValue(measurements?.length);
    if (!shoulderWidth && !length) {
      return false;
    }

    const widthSelectors = [
      'input[data-testid="measurement-width--input"]',
      "input#shoulder_width",
      'input[name="shoulder_width"]',
    ];
    const lengthSelectors = [
      'input[data-testid="measurement-length--input"]',
      "input#height",
      'input[name="height"]',
    ];

    const deadline = Date.now() + timeoutMs;
    let widthInput = null;
    let lengthInput = null;
    while (Date.now() < deadline) {
      widthInput = queryFirst(widthSelectors);
      lengthInput = queryFirst(lengthSelectors);
      if (widthInput || lengthInput) {
        break;
      }
      await sleep(150);
    }

    if (!widthInput && !lengthInput) {
      console.warn("[Listing Helper] Measurement inputs never appeared.");
      return false;
    }

    if (widthInput && shoulderWidth) {
      setNativeValue(widthInput, shoulderWidth);
    }
    if (lengthInput && length) {
      setNativeValue(lengthInput, length);
    }
    return true;
  }

  async function clickSaveDraft() {
    const saveButton = await waitFor(
      ['[data-testid="upload-form-save-draft-button"]'],
      5000,
    );
    saveButton.scrollIntoView({ block: "center", behavior: "instant" });
    await sleep(80);
    saveButton.click();
  }

  async function waitForBlankSellForm(timeoutMs = 15000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const titleInput = queryFirst([
        'input[data-testid="title--input"]',
        "input#title",
      ]);
      const saveButton = queryFirst([
        '[data-testid="upload-form-save-draft-button"]',
      ]);
      if (titleInput && saveButton && !String(titleInput.value || "").trim()) {
        return;
      }
      await sleep(200);
    }
    throw new Error("Timed out waiting for a blank Vinted sell form.");
  }

  function countUploadedPhotoThumbnails() {
    const selectors = [
      '#photos img[src], #photos img[srcset]',
      '[data-testid="media-upload"] img[src], [data-testid="media-upload"] img[srcset]',
      '[class*="media-select"] img[src], [class*="media-select"] img[srcset]',
    ];
    let max = 0;
    for (const selector of selectors) {
      max = Math.max(max, document.querySelectorAll(selector).length);
    }
    return max;
  }

  async function ensurePhotoFileInput(timeoutMs = 25000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const input =
        document.querySelector('input[data-testid="add-photos-input"]') ||
        document.querySelector("#photos input[type='file']") ||
        document.querySelector('[data-testid="media-upload"] input[type="file"]') ||
        document.querySelector('[class*="media-select"] input[type="file"]') ||
        document.querySelector('input[type="file"][accept*="image"]') ||
        document.querySelector('input[type="file"][multiple]') ||
        document.querySelector('input[type="file"]');
      if (input) {
        return input;
      }

      const uploadButton = [...document.querySelectorAll("button")].find((btn) =>
        /upload photos|add photos/i.test(btn.textContent || ""),
      );
      if (uploadButton) {
        uploadButton.click();
      }
      await sleep(400);
    }
    return null;
  }

  async function waitForPhotoThumbnails(
    expectedCount,
    baselineCount = 0,
    timeoutMs = 90000,
  ) {
    const targetCount = baselineCount + expectedCount;
    const deadline = Date.now() + timeoutMs;
    let stableReads = 0;

    while (Date.now() < deadline) {
      const visible = countUploadedPhotoThumbnails();
      if (visible >= targetCount) {
        stableReads += 1;
        // Require two consecutive reads so we don't race Vinted's UI.
        if (stableReads >= 2) {
          await sleep(1200);
          return visible;
        }
      } else {
        stableReads = 0;
      }
      await sleep(400);
    }

    const visible = countUploadedPhotoThumbnails();
    throw new Error(
      `Photos were sent to the file input, but Vinted only showed ${visible}/${targetCount} thumbnail(s) in the upload area.`,
    );
  }

  let photoUploadPromise = null;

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

  function vintedPhotoSizeErrorVisible() {
    const text = (document.body?.innerText || "").slice(0, 20000);
    return /9\s*MB|larger than|too large|file size|maximum size/i.test(text);
  }

  async function uploadPhotos(listing) {
    const photos = listing.photos || [];
    if (!photos.length) {
      console.warn(
        "[Listing Helper] No Vinted photos on this draft — add photos in the Python app before submitting.",
      );
      return { ok: false, reason: "no-photos" };
    }
    if (!listing.id) {
      throw new Error("Cannot upload photos without a queued listing id.");
    }

    // Prevent double upload if two listeners somehow fire.
    if (photoUploadPromise) {
      return photoUploadPromise;
    }

    photoUploadPromise = (async () => {
      const baselineCount = countUploadedPhotoThumbnails();
      if (baselineCount >= photos.length) {
        console.log(
          `[Listing Helper] Photos already present in upload area (${baselineCount}); skipping upload.`,
        );
        await setPhotoStatus("", { done: true });
        return { ok: true, skipped: true, count: baselineCount };
      }

      await setPhotoStatus("Vinted: preparing photo upload…");
      const input = await ensurePhotoFileInput();
      if (!input) {
        await setPhotoStatus("Vinted: photo upload input not found", { error: true });
        return { ok: false, reason: "no-input" };
      }

      await setPhotoStatus(`Vinted: uploading ${photos.length} photo${photos.length === 1 ? "" : "s"}…`);
      const response = await chrome.runtime.sendMessage({
        type: "UPLOAD_VINTED_PHOTOS",
        listingId: listing.id,
        photos,
      });
      if (!response?.ok) {
        await setPhotoStatus("Vinted: photo upload failed", { error: true });
        throw new Error(response?.error || "Background photo upload failed.");
      }
      console.log("[Listing Helper] Injected photos into Vinted:", response);
      await setPhotoStatus(
        `Vinted: waiting for thumbnails (${photos.length} photo${photos.length === 1 ? "" : "s"})…`,
      );
      try {
        const count = await waitForPhotoThumbnails(photos.length, baselineCount);
        console.log(`[Listing Helper] Vinted photo thumbnails ready: ${count}`);
      } catch (error) {
        if (vintedPhotoSizeErrorVisible()) {
          await setPhotoStatus("Vinted: photo too large (compression failed)", {
            error: true,
          });
          return { ok: false, reason: "size-limit" };
        }
        throw error;
      }

      if (vintedPhotoSizeErrorVisible()) {
        await setPhotoStatus("Vinted: rejected oversized photo", { error: true });
        return { ok: false, reason: "size-limit" };
      }

      await setPhotoStatus(`Vinted: ${photos.length} photos ready`);
      await sleep(800);
      await setPhotoStatus("", { done: true });
      return { ok: true, count: countUploadedPhotoThumbnails() };
    })().finally(() => {
      photoUploadPromise = null;
    });

    return photoUploadPromise;
  }

  function normalizeListing(rawListing = {}) {
    const listing = { ...TEST_LISTING, ...rawListing };
    const conditionKey = String(listing.condition || "").trim().toLowerCase();
    const mapOptions = (values, map, prefix) =>
      (values || [])
        .map((value) => {
          const text = String(value || "").trim();
          if (text.startsWith(prefix)) {
            return text;
          }
          return map?.[text.toLowerCase()] || null;
        })
        .filter(Boolean);

    listing.condition =
      conditionKey.startsWith("condition-")
        ? listing.condition
        : VintedMap?.FORM_CONDITION_TO_VINTED?.[conditionKey] || "";
    listing.colors = mapOptions(
      listing.colors,
      VintedMap?.FORM_COLOR_TO_VINTED,
      "color-",
    );
    listing.materials = mapOptions(
      listing.materials,
      VintedMap?.FORM_MATERIAL_TO_VINTED,
      "material-",
    );
    listing.packageSize ||= "1-package-size--cell";
    return listing;
  }

  async function fillTestListing(overrides = {}) {
    const listing = normalizeListing(overrides);
    const steps = [];

    const photoResult = await uploadPhotos(listing);
    const photosOk = Boolean(photoResult?.ok);
    if (photosOk) {
      steps.push(`photos (${listing.photos.length})`);
    } else if (photoResult?.reason) {
      steps.push(`photos (failed: ${photoResult.reason})`);
      if (listing.photos.length) {
        throw new Error(
          `Vinted photo upload failed (${photoResult.reason}). ` +
            "Title and category are skipped until photos upload successfully.",
        );
      }
      console.warn(
        "[Listing Helper] Vinted photos not ready — category will use mapped path, not AI suggestions.",
      );
    }

    fillTitle(listing.title);
    steps.push("title");

    fillDescription(listing.description);
    steps.push("description");

    // Suggestions need successful photos; don't wait long if uploads failed.
    await sleep(photosOk ? 1800 : 400);

    const categoryResult = await selectCategory(resolveListingCategory(listing), {
      preferMapped: !photosOk,
    });
    steps.push(
      typeof categoryResult === "string"
        ? `category (${categoryResult})`
        : "category",
    );

    // Brand is skipped for now — selection was unreliable, set it manually.
    steps.push("brand (skipped)");

    const sizeKind = VintedMap?.getSizeKind(listing.category) || "tops";
    await selectSize(listing.size, sizeKind);
    steps.push("size");

    if (listing.measurements && (await fillMeasurements(listing.measurements))) {
      steps.push("measurements");
    }

    if (listing.condition) {
      await selectCondition(listing.condition);
      steps.push("condition");
    }

    if (listing.colors.length) {
      await selectColors(listing.colors);
      steps.push("color");
    }

    if (listing.materials.length) {
      await selectMaterials(listing.materials);
      steps.push("material");
    }

    await selectPackageSize(listing.packageSize);
    steps.push("package size");

    // Price last among form fields — currency inputs only commit after a
    // real click-away (same as typing then clicking off before Save draft).
    if (listing.price) {
      const priceValue = await fillPrice(listing.price);
      steps.push(`price (${priceValue})`);
    }

    await sleep(400);
    await clickSaveDraft();
    steps.push("save draft");

    return { steps, listing };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "PING") {
      sendResponse({ ok: true, platform: "vinted" });
      return false;
    }

    if (message?.type === "FILL_TEST_TITLE") {
      try {
        const value = fillTitle(message.title || TEST_LISTING.title);
        sendResponse({ ok: true, value });
      } catch (error) {
        sendResponse({ ok: false, error: error.message });
      }
      return false;
    }

    if (message?.type === "FILL_TEST_LISTING") {
      fillTestListing(message.listing)
        .then((result) => sendResponse({ ok: true, ...result }))
        .catch((error) => {
          console.error("[Listing Helper]", error);
          sendResponse({ ok: false, error: error.message });
        });
      return true;
    }

    if (message?.type === "FILL_QUEUE_LISTING") {
      waitForBlankSellForm()
        .then(() => fillTestListing(message.listing))
        .then((result) => sendResponse({ ok: true, ...result }))
        .catch((error) => {
          console.error("[Listing Helper]", error);
          sendResponse({ ok: false, error: error.message });
        });
      return true;
    }

    return false;
  });

  window.__listingHelperVintedFullyInitialized = true;
})();
