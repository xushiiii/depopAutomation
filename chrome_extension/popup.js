const processDepopButton = document.getElementById("process-depop-queue");
const processFacebookButton = document.getElementById("process-facebook-queue");
const processVintedButton = document.getElementById("process-vinted-queue");
const pauseQueuesButton = document.getElementById("pause-queues");
const skipDepopButton = document.getElementById("skip-depop");
const skipVintedButton = document.getElementById("skip-vinted");
const clearQueuesButton = document.getElementById("clear-queues");
const status = document.getElementById("status");

function setBusy(isBusy, label) {
  processDepopButton.disabled = isBusy;
  processFacebookButton.disabled = isBusy;
  processVintedButton.disabled = isBusy;
  // Pause / clear stay available while a queue is running.
  if (label) {
    status.textContent = label;
  }
}

function updatePauseButton(paused) {
  pauseQueuesButton.textContent = paused ? "Resume automation" : "Pause automation";
  pauseQueuesButton.classList.toggle("resuming", Boolean(paused));
}

function formatPlatformStatus(name, data, activeKey, errorKey, paused) {
  if (!data?.ok) {
    return `${name}: queue server unavailable`;
  }
  if (data[activeKey] && paused) {
    return `${name}: paused… ${data.queued} remaining`;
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
    const [depop, facebook, vinted, pauseState] = await Promise.all([
      chrome.runtime.sendMessage({ type: "GET_DEPOP_QUEUE_STATUS" }),
      chrome.runtime.sendMessage({ type: "GET_FACEBOOK_QUEUE_STATUS" }),
      chrome.runtime.sendMessage({ type: "GET_VINTED_QUEUE_STATUS" }),
      chrome.runtime.sendMessage({ type: "GET_PAUSE_STATE" }),
    ]);

    const paused = Boolean(pauseState?.paused);
    updatePauseButton(paused);

    status.textContent = [
      formatPlatformStatus(
        "Depop",
        depop,
        "depopQueueActive",
        "depopQueueError",
        paused,
      ),
      formatPlatformStatus(
        "Facebook",
        facebook,
        "facebookQueueActive",
        "facebookQueueError",
        paused,
      ),
      formatPlatformStatus(
        "Vinted",
        vinted,
        "vintedQueueActive",
        "vintedQueueError",
        paused,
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
    updatePauseButton(false);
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

pauseQueuesButton.addEventListener("click", async () => {
  try {
    const response = await chrome.runtime.sendMessage({ type: "TOGGLE_PAUSE" });
    if (!response?.ok) {
      throw new Error(response?.error || "Could not toggle pause.");
    }
    updatePauseButton(response.paused);
    status.textContent = response.paused
      ? "Paused — click Resume to continue from here."
      : "Resumed — continuing automation.";
  } catch (error) {
    status.textContent = error.message;
  }
  await refreshQueueStatus();
});

async function skipCurrentDraft(messageType, label) {
  status.textContent = `Skipping the current ${label} draft…`;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const response = await chrome.runtime.sendMessage({
      type: messageType,
      tabId: tab?.id,
    });
    if (!response?.ok) {
      throw new Error(response?.error || `Could not skip the ${label} draft.`);
    }
    status.textContent = response.message || `Skipped the current ${label} draft.`;
  } catch (error) {
    status.textContent = error.message;
  }
  await refreshQueueStatus();
}

skipDepopButton.addEventListener("click", () =>
  skipCurrentDraft("SKIP_CURRENT_DEPOP", "Depop"),
);

skipVintedButton.addEventListener("click", () =>
  skipCurrentDraft("SKIP_CURRENT_VINTED", "Vinted"),
);

clearQueuesButton.addEventListener("click", async () => {
  status.textContent = "Clearing queues…";
  try {
    const response = await chrome.runtime.sendMessage({ type: "CLEAR_QUEUES" });
    if (!response?.ok) {
      throw new Error(response?.error || "Could not clear queues.");
    }
    const cleared = response.cleared || {};
    status.textContent =
      `Queues cleared.\n` +
      `Depop ${cleared.depop || 0}, Facebook ${cleared.facebook || 0}, Vinted ${cleared.vinted || 0}.`;
    updatePauseButton(false);
    setBusy(false);
  } catch (error) {
    status.textContent = error.message;
  }
  await refreshQueueStatus();
});

refreshQueueStatus();
