"use strict";

const byId = (id) => document.getElementById(id);
const scriptTitle = byId("script-title");
const scriptContent = byId("script-content");
const characterOptions = byId("characters");
const sceneOptions = byId("scenes");
const siteHeader = document.querySelector(".site-header");
const controls = document.querySelector(".controls");
const importDialog = byId("import-dialog");
const importTabs = [...importDialog.querySelectorAll("[data-pane]")];
const fileInput = byId("file-input");
const urlInput = byId("script-url");
const readLink = byId("read-link");
const copyLink = byId("copy-link");
const download = byId("download");
const dropOverlay = byId("drop-overlay");
const notice = byId("notice");
const siteName = document.title;
const sampleURL = new URL("sample.txt", location.href);
const highlightColors = [
  { tint: "var(--red-soft)", stroke: "var(--red)" },
  { tint: "#dfe9f4", stroke: "#486c94" },
  { tint: "#f3edcb", stroke: "#856824" },
  { tint: "#dfece0", stroke: "#4a7658" },
  { tint: "#ebe3f1", stroke: "#775786" },
  { tint: "#f4e3d5", stroke: "#96592f" },
  { tint: "#e3e4e5", stroke: "#495057" },
];
const highlightSlots = new Map();

let source = null;
let highlightTargets = new Map();
let sceneEntries = [];
let currentScene = null;
let sceneJump = null;
let sceneFrame = 0;
let request = null;
let noticeTimer;
let dragDepth = 0;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function toggleHighlight(character, button) {
  const enabling = !highlightSlots.delete(character);
  let color;
  let strength = "";
  if (enabling) {
    const occupied = new Set(highlightSlots.values());
    let slot = 0;
    while (occupied.has(slot)) slot++;
    highlightSlots.set(character, slot);

    color = highlightColors[slot % highlightColors.length];
    const cycle = Math.floor(slot / highlightColors.length);
    strength = `${22 + 78 * 0.65 ** cycle}%`;
  }

  const rows = highlightTargets.get(character) ?? [];
  for (const target of [button, ...rows]) {
    target.style.setProperty("--highlight-tint", color?.tint ?? "");
    target.style.setProperty("--highlight-stroke", color?.stroke ?? "");
    target.style.setProperty("--highlight-strength", strength);
  }
  button.setAttribute("aria-pressed", String(enabling));
  for (const row of rows) {
    row.classList.toggle("is-highlighted", enabling);
  }
}

function updateStickyOffsets() {
  const headerHeight = siteHeader.offsetHeight;
  const controlsHeight = controls.offsetHeight;
  const style = document.documentElement.style;
  style.setProperty("--header-height", `${headerHeight}px`);
  style.setProperty("--controls-height", `${controlsHeight}px`);
  scheduleSceneSelection();
}

function renderScript(text) {
  const { parse, speechParts } = window.scriptFormat;
  const { title, characters, sections } = parse(text);
  scriptTitle.textContent = title;
  scriptTitle.title = title;
  document.title = `${title} — ${siteName}`;
  scriptContent.replaceChildren();
  characterOptions.replaceChildren();
  sceneOptions.replaceChildren();
  highlightTargets = new Map();
  highlightSlots.clear();
  sceneEntries = [];
  currentScene = null;
  sceneJump = null;

  for (const [character, label] of characters) {
    const button = element("button", "control-option", label);
    button.type = "button";
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => toggleHighlight(character, button));
    characterOptions.append(button);
  }

  characterOptions.hidden = !characters.size;

  for (const section of sections) {
    const isOpening = section.id === "begin";
    if (isOpening && !section.blocks.length && sections.length > 1) continue;

    const scene = element("section", "scene");
    let anchor = byId("begin");
    if (!isOpening) {
      anchor = element("h2", "scene-title", section.heading);
      anchor.id = section.id;
      anchor.tabIndex = -1;
      scene.append(anchor);
    }

    const link = element("a", "control-option", section.heading);
    link.href = `#${section.id}`;
    const entry = { anchor, link };
    link.addEventListener("click", (event) => {
      if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      if (location.hash !== link.hash) history.pushState(null, "", link.hash);
      anchor.focus({ preventScroll: true });
      jumpToScene(entry);
    });
    sceneEntries.push(entry);
    sceneOptions.append(link);

    for (const { character, lines } of section.blocks) {
      if (character === null) {
        scene.append(element("p", "direction scene-direction", lines.join("\n")));
        continue;
      }

      const row = element("div", "speech");
      row.append(element("p", "speaker", characters.get(character)));
      for (const part of speechParts(lines)) {
        row.append(element("p", part.kind, part.lines.join("\n")));
      }
      scene.append(row);
      if (!highlightTargets.has(character)) highlightTargets.set(character, []);
      highlightTargets.get(character).push(row);
    }
    scriptContent.append(scene);
  }
  sceneOptions.hidden = !sceneOptions.childElementCount;
  characterOptions.scrollLeft = 0;
  sceneOptions.scrollLeft = 0;
}

function setCurrentScene(entry) {
  if (currentScene === entry) return;
  currentScene?.link.removeAttribute("aria-current");
  currentScene = entry;
  currentScene?.link.setAttribute("aria-current", "location");
}

function jumpToScene(entry) {
  entry.anchor.scrollIntoView({ block: "start" });
  // Near the end, several headings may scroll to the same position.
  sceneJump = { entry, scrollTop: document.scrollingElement.scrollTop };
  setCurrentScene(entry);
}

function updateSceneSelection() {
  if (!sceneEntries.length) return;

  const page = document.scrollingElement;
  const position = page.scrollTop;
  if (sceneJump && Math.abs(position - sceneJump.scrollTop) < 1) {
    setCurrentScene(sceneJump.entry);
    return;
  }
  sceneJump = null;

  if (position > 0 && position + page.clientHeight >= page.scrollHeight - 1) {
    setCurrentScene(sceneEntries.at(-1));
    return;
  }

  let entry = sceneEntries[0];
  const readingTop = parseFloat(getComputedStyle(entry.anchor).scrollMarginBlockStart) + 1;
  for (const candidate of sceneEntries) {
    if (candidate.anchor.getBoundingClientRect().top > readingTop) break;
    entry = candidate;
  }
  setCurrentScene(entry);
}

function scheduleSceneSelection() {
  if (sceneFrame) return;
  sceneFrame = requestAnimationFrame(() => {
    sceneFrame = 0;
    updateSceneSelection();
  });
}

function sceneFromHash() {
  return sceneEntries.find((entry) => entry.link.hash === location.hash);
}

function showNotice(message) {
  clearTimeout(noticeTimer);
  notice.hidden = false;
  notice.textContent = message;
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 4200);
}

function showError(message, url = null) {
  byId("error-text").textContent = message;
  const link = byId("open-source");
  link.hidden = !url;
  if (url) link.href = url;
  byId("import-error").hidden = false;
}

function cancelRequest() {
  request?.abort();
  request = null;
  readLink.disabled = false;
  readLink.textContent = "Load script";
}

function beginRequest() {
  cancelRequest();
  request = new AbortController();
  return request;
}

function showPane(pane) {
  for (const tab of importTabs) {
    const active = tab.dataset.pane === pane;
    tab.setAttribute("aria-pressed", String(active));
    byId(`pane-${tab.dataset.pane}`).hidden = !active;
  }
  byId("import-error").hidden = true;
}

function showImport(pane) {
  showPane(pane);
  if (!importDialog.open) importDialog.showModal();
}

function displaySource(text, { fileName = null, hostedURL = null, updateAddress = true } = {}) {
  if (!text.trim()) throw new Error("The script is empty.");
  source = { text, fileName, hostedURL };

  if (updateAddress) {
    const address = new URL(location.href);
    if (hostedURL) {
      address.searchParams.set("script", hostedURL);
    } else {
      address.searchParams.delete("script");
    }
    address.hash = "";
    history.replaceState(null, "", address);
  }

  renderScript(text);
  copyLink.hidden = !hostedURL;
  download.disabled = false;
  updateStickyOffsets();
  if (importDialog.open) importDialog.close();
  const entry = sceneFromHash();
  if (entry) {
    jumpToScene(entry);
  } else {
    window.scrollTo(0, 0);
    updateSceneSelection();
  }
}

function normalizeURL(input) {
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error("Enter a full link to the script.");
  }

  const isLocalHTTP = url.protocol === "http:" && url.origin === location.origin;
  if ((url.protocol !== "https:" && !isLocalHTTP) || url.username || url.password) {
    throw new Error("Use an HTTPS link to the script.");
  }

  if (["pastebin.com", "www.pastebin.com"].includes(url.hostname)) {
    const pasteId = url.pathname.match(/^\/(?:raw\/)?([a-z\d]{8})\/?$/iu)?.[1];
    if (pasteId) return new URL(`https://pastebin.com/raw/${pasteId}`);
  }

  url.hash = "";
  return url;
}

async function readHostedScript(input, { fromAddress = false } = {}) {
  const operation = beginRequest();
  let url;
  try {
    url = normalizeURL(input);
    readLink.disabled = true;
    readLink.textContent = "Opening…";
    const signal = AbortSignal.any([operation.signal, AbortSignal.timeout(10000)]);
    const response = await fetch(url, {
      signal,
      credentials: url.origin === location.origin ? "same-origin" : "omit",
      referrerPolicy: "no-referrer",
    });

    if (!response.ok) throw new Error(`The source returned HTTP ${response.status}.`);
    if (response.headers.get("content-type")?.match(/(?:\bhtml\b)/iu)) {
      throw new Error("This link opens a web page. Use the source’s raw file link, or copy its text into Paste.");
    }

    const text = await response.text();
    if (operation.signal.aborted) return;
    const fileName = url.pathname.split("/").pop();
    displaySource(text, { fileName, hostedURL: url.href, updateAddress: !fromAddress });
  } catch (error) {
    if (operation.signal.aborted) return;
    const message = error instanceof TypeError || error.name === "TimeoutError"
      ? "The reader couldn’t load this link. Open the source and copy the script into Paste, or download it and open the file."
      : error.message;
    showImport("link");
    urlInput.value = input;
    showError(message, url?.href);
  } finally {
    if (request === operation) cancelRequest();
  }
}

async function readLocalFile(file) {
  if (!file) return;
  const operation = beginRequest();
  try {
    if (!/\.(txt|md|markdown)$/iu.test(file.name) && !/^text\/(plain|markdown)$/iu.test(file.type)) {
      throw new Error("Choose a plain-text or Markdown file.");
    }
    const text = await file.text();
    if (operation.signal.aborted) return;
    displaySource(text, { fileName: file.name });
  } catch (error) {
    if (operation.signal.aborted) return;
    showImport("file");
    showError(error.message);
  } finally {
    if (request === operation) cancelRequest();
  }
}

async function showSample() {
  const operation = beginRequest();
  try {
    const response = await fetch(sampleURL, { signal: operation.signal });
    if (!response.ok) throw new Error("The sample could not be loaded.");
    const text = await response.text();
    if (operation.signal.aborted) return;
    displaySource(text, { fileName: "nothing-much.txt", updateAddress: false });
  } catch {
    if (!operation.signal.aborted) showNotice("The sample could not be loaded. You can still open a script.");
  } finally {
    if (request === operation) cancelRequest();
  }
}

byId("site-name").textContent = siteName;
byId("open-script").addEventListener("click", () => showImport("file"));
byId("close-dialog").addEventListener("click", () => importDialog.close());
importDialog.addEventListener("cancel", cancelRequest);
importDialog.addEventListener("close", () => {
  if (!importDialog.open) cancelRequest();
});
for (const tab of importTabs) {
  tab.addEventListener("click", () => {
    cancelRequest();
    showPane(tab.dataset.pane);
  });
}
byId("pick-file").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => {
  readLocalFile(fileInput.files[0]);
  fileInput.value = "";
});
byId("pane-paste").addEventListener("submit", (event) => {
  event.preventDefault();
  cancelRequest();
  try {
    displaySource(byId("pasted-script").value);
    byId("pasted-script").value = "";
  } catch (error) {
    showError(error.message);
  }
});
byId("pane-link").addEventListener("submit", (event) => {
  event.preventDefault();
  byId("import-error").hidden = true;
  readHostedScript(urlInput.value.trim());
});
download.addEventListener("click", () => {
  if (!source) return;
  const fallback = scriptTitle.textContent.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/gu, "") || "script";
  const name = /\.(txt|md|markdown)$/iu.test(source.fileName ?? "")
    ? source.fileName.replace(/\.(md|markdown)$/iu, ".txt")
    : `${fallback}.txt`;
  const url = URL.createObjectURL(new Blob([source.text], { type: "text/plain;charset=utf-8" }));
  const link = element("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
});

copyLink.addEventListener("click", async () => {
  if (!source?.hostedURL) return;
  try {
    await navigator.clipboard.writeText(location.href);
    showNotice("Script link copied.");
  } catch {
    showNotice("Copy the script link from your browser’s address bar.");
  }
});

const stickySizes = new ResizeObserver(updateStickyOffsets);
stickySizes.observe(siteHeader);
stickySizes.observe(controls);
window.addEventListener("scroll", scheduleSceneSelection, { passive: true });
window.addEventListener("resize", scheduleSceneSelection);
window.addEventListener("hashchange", () => {
  const entry = sceneFromHash();
  if (entry) {
    jumpToScene(entry);
  } else {
    sceneJump = null;
    scheduleSceneSelection();
  }
});

function isFileDrag(event) {
  return Array.from(event.dataTransfer?.types ?? []).includes("Files");
}

window.addEventListener("dragenter", (event) => {
  if (!isFileDrag(event)) return;
  event.preventDefault();
  dragDepth++;
  dropOverlay.hidden = false;
});
window.addEventListener("dragover", (event) => {
  if (!isFileDrag(event)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "copy";
});
window.addEventListener("dragleave", () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropOverlay.hidden = true;
});
window.addEventListener("drop", (event) => {
  if (!isFileDrag(event)) return;
  event.preventDefault();
  dragDepth = 0;
  dropOverlay.hidden = true;
  readLocalFile(event.dataTransfer.files[0]);
});

async function start() {
  const hostedURL = new URL(location.href).searchParams.get("script");
  await showSample();
  if (hostedURL && !request && new URL(location.href).searchParams.get("script") === hostedURL) {
    readHostedScript(hostedURL, { fromAddress: true });
  }
}

start();
