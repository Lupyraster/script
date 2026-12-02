(function () {
  "use strict";

  function parse(text) {
    const lines = text.replace(/^\uFEFF/u, "").replace(/\r\n?/gu, "\n").split("\n");
    const firstContent = lines.findIndex((line) => line.trim());
    const heading = /^(#+)(.*)$/u;
    const speaker = /^(@+)(.*)$/u;
    const markerLabel = (line, pattern) => pattern.exec(line)?.[2].trim() || "";

    const title = firstContent === -1 ? "" : markerLabel(lines[firstContent], heading);
    const characters = new Map();
    const sections = [{ id: "begin", heading: title || "Begin", blocks: [] }];
    let section = sections[0];
    let block = null;

    for (let index = firstContent + Number(Boolean(title)); index >= 0 && index < lines.length; index++) {
      const line = lines[index];

      if (!line.trim()) {
        block = null;
        continue;
      }

      const scene = markerLabel(line, heading);
      if (scene) {
        section = { id: `scene-${sections.length}`, heading: scene, blocks: [] };
        sections.push(section);
        block = null;
        continue;
      }

      const name = markerLabel(line, speaker);
      if (name) {
        const character = name.normalize("NFC");
        if (!characters.has(character)) {
          characters.set(character, name);
        }
        block = { character, lines: [] };
        section.blocks.push(block);
        continue;
      }

      if (!block) {
        block = { character: null, lines: [] };
        section.blocks.push(block);
      }

      block.lines.push(line);
    }

    return { title: title || "Begin", characters, sections };
  }

  if (typeof module === "object" && module.exports) {
    module.exports = { parse };
  } else {
    window.scriptFormat = { parse };
  }
})();
