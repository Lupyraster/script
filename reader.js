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

let source = null;
let selectedCharacter = null;
let highlightTargets = new Map();
let characterButtons = new Map();
let request = null;
let noticeTimer;
let dragDepth = 0;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setHighlight(character) {
  for (const row of highlightTargets.get(selectedCharacter) ?? []) {
    row.classList.remove("is-highlighted");
  }
  characterButtons.get(selectedCharacter)?.setAttribute("aria-pressed", "false");
  selectedCharacter = character;
  characterButtons.get(character)?.setAttribute("aria-pressed", "true");
  for (const row of highlightTargets.get(character) ?? []) {
    row.classList.add("is-highlighted");
  }
}

function updateStickyOffsets() {
  const headerHeight = siteHeader.offsetHeight;
  const controlsHeight = controls.offsetHeight;
  const style = document.documentElement.style;
  style.setProperty("--header-height", `${headerHeight}px`);
  style.setProperty("--controls-height", `${controlsHeight}px`);
}

function renderScript(text) {
  const { title, characters, sections } = window.scriptFormat.parse(text);
  scriptTitle.textContent = title;
  scriptTitle.title = title;
  document.title = `${title} — ${siteName}`;
  scriptContent.replaceChildren();
  characterOptions.replaceChildren();
  sceneOptions.replaceChildren();
  highlightTargets = new Map();
  characterButtons = new Map();

  function addCharacter(character, label) {
    const button = element("button", "control-option", label);
    button.type = "button";
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => {
      setHighlight(selectedCharacter === character ? null : character);
    });
    characterOptions.append(button);
    characterButtons.set(character, button);
  }

  if (characters.size) {
    addCharacter(null, "All");
    for (const [character, label] of characters) {
      addCharacter(character, label);
    }
  }
  characterOptions.hidden = !characters.size;
  setHighlight(null);

  for (const section of sections) {
    const isOpening = section.id === "begin";
    if (isOpening && !section.blocks.length && sections.length > 1) continue;

    const scene = element("section", "scene");
    if (!isOpening) {
      const heading = element("h2", "scene-title", section.heading);
      heading.id = section.id;
      heading.tabIndex = -1;
      scene.append(heading);
    }

    const link = element("a", "control-option", section.heading);
    link.href = `#${section.id}`;
    link.addEventListener("click", () => {
      byId(section.id).focus({ preventScroll: true });
    });
    sceneOptions.append(link);

    for (const { character, lines } of section.blocks) {
      const passage = lines.join("\n");
      if (character === null) {
        scene.append(element("p", "direction", passage));
        continue;
      }

      const row = element("div", "speech");
      row.append(element("p", "speaker", characters.get(character)));
      if (passage) row.append(element("p", "dialogue", passage));
      scene.append(row);
      if (!highlightTargets.has(character)) highlightTargets.set(character, []);
      highlightTargets.get(character).push(row);
    }
    scriptContent.append(scene);
  }
  sceneOptions.hidden = !sceneOptions.childElementCount;
  characterOptions.scrollLeft = 0;
  sceneOptions.scrollLeft = 0;
  updateSceneSelection();
}

function updateSceneSelection() {
  for (const option of sceneOptions.children) {
    if (option.hash === location.hash) {
      option.setAttribute("aria-current", "location");
    } else {
      option.removeAttribute("aria-current");
    }
  }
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
  readLink.textContent = "Load Script";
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
  const target = byId(location.hash.slice(1));
  if (target && byId("begin").contains(target)) {
    target.scrollIntoView();
  } else {
    window.scrollTo(0, 0);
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
window.addEventListener("hashchange", updateSceneSelection);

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
