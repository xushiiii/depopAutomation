const fillListingButton = document.getElementById("fill-listing");
const fillTitleButton = document.getElementById("fill-title");
const processDepopButton = document.getElementById("process-depop-queue");
const processFacebookButton = document.getElementById("process-facebook-queue");
const processVintedButton = document.getElementById("process-vinted-queue");
const status = document.getElementById("status");

async function sendToActiveTab(message) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    throw new Error("No active tab found.");
  }
  return chrome.tabs.sendMessage(tab.id, message);
}

function setBusy(isBusy, label) {
  fillListingButton.disabled = isBusy;
  fillTitleButton.disabled = isBusy;
  processDepopButton.disabled = isBusy;
  processFacebookButton.disabled = isBusy;
  processVintedButton.disabled = isBusy;
  if (label) {
    status.textContent = label;
  }
}

function formatPlatformStatus(name, data, activeKey, errorKey) {
  if (!data?.ok) {
    return `${name}: queue server unavailable`;
  }
  if (data[activeKey]) {
    return `${name}: processing… ${data.queued} remaining`;
  }
  if (data[errorKey]) {
    return `${name} stopped: ${data[errorKey]}`;
  }
  return `${name}: ${data.queued} queued`;
}

async function refreshQueueStatus() {
  try {
    const [depop, facebook, vinted] = await Promise.all([
      chrome.runtime.sendMessage({ type: "GET_DEPOP_QUEUE_STATUS" }),
      chrome.runtime.sendMessage({ type: "GET_FACEBOOK_QUEUE_STATUS" }),
      chrome.runtime.sendMessage({ type: "GET_VINTED_QUEUE_STATUS" }),
    ]);

    status.textContent = [
      formatPlatformStatus("Depop", depop, "depopQueueActive", "depopQueueError"),
      formatPlatformStatus(
        "Facebook",
        facebook,
        "facebookQueueActive",
        "facebookQueueError",
      ),
      formatPlatformStatus(
        "Vinted",
        vinted,
        "vintedQueueActive",
        "vintedQueueError",
      ),
    ].join("\n");

    const busy = Boolean(
      depop?.depopQueueActive ||
        facebook?.facebookQueueActive ||
        vinted?.vintedQueueActive,
    );
    setBusy(busy);
  } catch (_error) {
    status.textContent = "Start the Python app to use the listing queues.";
  }
}

async function startQueue(messageType, label) {
  setBusy(true, `Starting ${label}…`);

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) {
      throw new Error("No active tab found.");
    }

    const response = await chrome.runtime.sendMessage({
      type: messageType,
      tabId: tab.id,
    });
    if (!response?.ok) {
      throw new Error(response?.error || `Could not start the ${label}.`);
    }

    status.textContent = response.alreadyRunning
      ? `The ${label} is already running.`
      : `${label} started. You can close this popup.`;
  } catch (error) {
    status.textContent = error.message;
    setBusy(false);
  }
}

processDepopButton.addEventListener("click", () =>
  startQueue("START_DEPOP_QUEUE", "Depop queue"),
);

processFacebookButton.addEventListener("click", () =>
  startQueue("START_FACEBOOK_QUEUE", "Facebook queue"),
);

processVintedButton.addEventListener("click", () =>
  startQueue("START_VINTED_QUEUE", "Vinted queue"),
);

fillListingButton.addEventListener("click", async () => {
  setBusy(true, "Filling test listing...");

  try {
    const response = await sendToActiveTab({ type: "FILL_TEST_LISTING" });

    if (!response?.ok) {
      throw new Error(response?.error || "Could not fill the listing.");
    }

    status.textContent = `Filled: ${response.steps.join(", ")}`;
  } catch (error) {
    status.textContent =
      "Open or reload a Depop / Facebook / Vinted sell page, then try again.";
    console.error("[Listing Helper]", error);
  } finally {
    setBusy(false);
  }
});

fillTitleButton.addEventListener("click", async () => {
  setBusy(true, "Filling title/description...");

  try {
    const response = await sendToActiveTab({
      type: "FILL_TEST_TITLE",
      title: "test title",
    });

    if (!response?.ok) {
      throw new Error(response?.error || "Could not fill the field.");
    }

    status.textContent = `Filled: ${response.value}`;
  } catch (error) {
    status.textContent =
      "Open or reload a Depop/Vinted sell page, then try again.";
    console.error("[Listing Helper]", error);
  } finally {
    setBusy(false);
  }
});

refreshQueueStatus();
