(function () {
  const PROJECTS_KEY = "yomi_projects_v1";
  const CHARACTERS_KEY = "yomi_characters_v1";
  const page = document.body.dataset.page;
  const notice = document.getElementById("app-notice");

  function showNotice(message, isError) {
    if (!notice) return;
    notice.textContent = message;
    notice.classList.toggle("notice-error", Boolean(isError));
    notice.classList.remove("hidden");
    window.clearTimeout(showNotice.timeout);
    showNotice.timeout = window.setTimeout(() => notice.classList.add("hidden"), 4500);
  }

  function readList(key, label) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || "[]");
      if (!Array.isArray(value)) throw new Error("保存データの形式が正しくありません。");
      return value;
    } catch (error) {
      showNotice(label + "を読み込めませんでした。ブラウザーの保存データを確認してください。", true);
      return [];
    }
  }

  function writeList(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      showNotice("保存できませんでした。ブラウザーの空き容量や設定を確認してください。", true);
      return false;
    }
  }

  function makeId() {
    return window.crypto && typeof window.crypto.randomUUID === "function"
      ? window.crypto.randomUUID()
      : Date.now().toString(36) + Math.random().toString(36).slice(2);
  }

  function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "日付未設定";
    return new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "short", day: "numeric" }).format(date);
  }

  function parseCsvRows(content) {
    const text = content.replace(/^\uFEFF/, "");
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;
    let afterQuote = false;

    for (let index = 0; index < text.length; index += 1) {
      const character = text[index];
      if (inQuotes) {
        if (character === '"') {
          if (text[index + 1] === '"') {
            field += '"';
            index += 1;
          } else {
            inQuotes = false;
            afterQuote = true;
          }
        } else {
          field += character;
        }
        continue;
      }

      if (character === ",") {
        row.push(field);
        field = "";
        afterQuote = false;
      } else if (character === "\r" || character === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
        afterQuote = false;
        if (character === "\r" && text[index + 1] === "\n") index += 1;
      } else if (character === '"') {
        if (field.trim() !== "") throw new Error("CSVの引用符の位置が正しくありません。");
        field = "";
        inQuotes = true;
      } else if (afterQuote) {
        if (character !== " " && character !== "\t") throw new Error("CSVの引用符の後に不要な文字があります。");
      } else {
        field += character;
      }
    }

    if (inQuotes) throw new Error("CSVの引用符が閉じられていません。");
    row.push(field);
    rows.push(row);
    return rows;
  }

  function parseScriptCsv(content) {
    const rows = parseCsvRows(content);
    const speakerHeaders = ["話者", "話者名", "キャラクター", "キャラクター名", "キャラ", "speaker", "speakername", "character", "charactername", "talker"];
    const dialogueHeaders = ["セリフ", "台詞", "本文", "発言", "dialogue", "text", "line", "script"];
    let speakerColumn = 0;
    let dialogueColumn = 1;
    let firstDataRow = 0;

    if (rows[0] && rows[0].length === 2) {
      const headers = rows[0].map(value => value.trim().toLocaleLowerCase().replace(/[\s_-]/g, ""));
      const detectedSpeaker = headers.findIndex(value => speakerHeaders.includes(value));
      const detectedDialogue = headers.findIndex(value => dialogueHeaders.includes(value));
      if (detectedSpeaker >= 0 && detectedDialogue >= 0 && detectedSpeaker !== detectedDialogue) {
        speakerColumn = detectedSpeaker;
        dialogueColumn = detectedDialogue;
        firstDataRow = 1;
      }
    }

    const entries = [];
    for (let index = firstDataRow; index < rows.length; index += 1) {
      const values = rows[index];
      if (values.every(value => value.trim() === "")) continue;
      if (values.length !== 2) throw new Error((index + 1) + "行目は2列（話者名・セリフ）で入力してください。");
      entries.push({
        speaker: values[speakerColumn].trim(),
        text: values[dialogueColumn]
      });
    }
    if (!entries.length) throw new Error("CSVに読み込めるセリフがありません。");
    return entries;
  }

  const sidebar = document.getElementById("app-sidebar");
  const menuToggle = document.getElementById("menu-toggle");
  const backdrop = document.getElementById("sidebar-backdrop");
  const mobileViewport = window.matchMedia("(max-width: 900px)");

  function syncSidebarState() {
    const mobile = mobileViewport.matches;
    const isOpen = mobile && sidebar.classList.contains("sidebar-open");
    sidebar.inert = mobile && !isOpen;
    sidebar.setAttribute("aria-hidden", mobile && !isOpen ? "true" : "false");
    menuToggle.setAttribute("aria-expanded", isOpen ? "true" : "false");
    document.body.classList.toggle("drawer-open", isOpen);
  }

  function closeSidebar(restoreFocus) {
    const wasOpen = sidebar.classList.contains("sidebar-open");
    sidebar.classList.remove("sidebar-open");
    backdrop.classList.remove("backdrop-visible");
    syncSidebarState();
    if (restoreFocus && wasOpen && mobileViewport.matches) menuToggle.focus();
  }

  function openSidebar() {
    sidebar.classList.add("sidebar-open");
    backdrop.classList.add("backdrop-visible");
    syncSidebarState();
    const firstLink = sidebar.querySelector(".side-link");
    if (firstLink) firstLink.focus();
  }

  menuToggle.addEventListener("click", () => {
    if (sidebar.classList.contains("sidebar-open")) closeSidebar(true);
    else openSidebar();
  });
  backdrop.addEventListener("click", () => closeSidebar(true));
  document.addEventListener("keydown", event => {
    if (!sidebar.classList.contains("sidebar-open") || !mobileViewport.matches) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeSidebar(true);
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = Array.from(sidebar.querySelectorAll("a[href], button:not([disabled]), input:not([disabled])"))
      .filter(element => element.getClientRects().length > 0);
    if (!focusable.length) return;
    const currentIndex = focusable.indexOf(document.activeElement);
    if (event.shiftKey && currentIndex <= 0) {
      event.preventDefault();
      focusable[focusable.length - 1].focus();
    } else if (!event.shiftKey && (currentIndex === focusable.length - 1 || currentIndex < 0)) {
      event.preventDefault();
      focusable[0].focus();
    }
  });
  window.addEventListener("resize", () => {
    if (!mobileViewport.matches) closeSidebar(false);
    else syncSidebarState();
  });
  syncSidebarState();

  function startProjectsPage() {
    let projects = readList(PROJECTS_KEY, "プロジェクト");
    let characters = readList(CHARACTERS_KEY, "キャラクター");
    const list = document.getElementById("project-list");
    const empty = document.getElementById("project-empty");
    const search = document.getElementById("project-search");
    const modal = document.getElementById("project-modal");
    const form = document.getElementById("project-form");
    const nameField = document.getElementById("project-name");
    const descriptionField = document.getElementById("project-description");

    function render() {
      const query = search.value.trim().toLocaleLowerCase();
      const matching = projects.filter(project => (project.name + " " + (project.description || "")).toLocaleLowerCase().includes(query));
      list.replaceChildren();
      document.getElementById("project-count").textContent = projects.length;
      document.getElementById("line-count").textContent = projects.reduce((total, project) => total + (Array.isArray(project.lines) ? project.lines.length : 0), 0);
      document.getElementById("character-count").textContent = characters.length;
      if (!matching.length) {
        empty.classList.remove("hidden");
        document.getElementById("empty-title").textContent = projects.length ? "該当するプロジェクトがありません" : "最初のプロジェクトを作成しましょう";
        document.getElementById("empty-description").textContent = projects.length ? "別のキーワードで検索してみてください。" : "プロジェクトを作成すると、ここから台本の編集を始められます。";
        empty.querySelector("[data-open-project-modal]").classList.toggle("hidden", projects.length > 0);
        return;
      }
      empty.classList.add("hidden");
      matching.sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));
      matching.forEach((project, index) => {
        const card = document.createElement("article");
        card.className = "project-card";
        const top = document.createElement("div");
        top.className = "project-card-top";
        const icon = document.createElement("span");
        icon.className = "project-card-icon project-tone-" + (index % 4);
        icon.classList.add("material-icons-outlined");
        icon.textContent = "folder_open";
        const badge = document.createElement("span");
        badge.className = "project-badge";
        badge.textContent = "台本";
        top.append(icon, badge);
        const title = document.createElement("h3");
        title.textContent = project.name || "名称未設定";
        const description = document.createElement("p");
        description.className = "project-description";
        description.textContent = project.description || "台本を作成して、アイデアを形にしましょう。";
        const meta = document.createElement("div");
        meta.className = "project-meta";
        const lineCount = Array.isArray(project.lines) ? project.lines.length : 0;
        meta.innerHTML = '<span><i class="material-icons-outlined" aria-hidden="true">chat_bubble_outline</i> ' + lineCount + ' セリフ</span><span>' + formatDate(project.updatedAt || project.createdAt) + '</span>';
        const actions = document.createElement("div");
        actions.className = "project-card-actions";
        const edit = document.createElement("a");
        edit.className = "project-open";
        edit.href = "edit.html?id=" + encodeURIComponent(project.id);
        edit.innerHTML = '台本を開く <span class="material-icons-outlined" aria-hidden="true">arrow_forward</span>';
        const remove = document.createElement("button");
        remove.className = "project-remove material-icons-outlined";
        remove.type = "button";
        remove.textContent = "delete_outline";
        remove.setAttribute("aria-label", (project.name || "プロジェクト") + "を削除");
        remove.addEventListener("click", () => {
          if (!window.confirm("「" + (project.name || "名称未設定") + "」を削除しますか？この操作は取り消せません。")) return;
          projects = projects.filter(item => item.id !== project.id);
          if (writeList(PROJECTS_KEY, projects)) render();
        });
        actions.append(edit, remove);
        card.append(top, title, description, meta, actions);
        list.append(card);
      });
    }

    function openModal() {
      modal.classList.remove("hidden");
      nameField.focus();
    }
    document.querySelectorAll("[data-open-project-modal]").forEach(button => button.addEventListener("click", openModal));
    document.querySelectorAll("[data-close-project-modal]").forEach(button => button.addEventListener("click", () => modal.classList.add("hidden")));
    modal.addEventListener("click", event => {
      if (event.target === modal) modal.classList.add("hidden");
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape") modal.classList.add("hidden");
    });
    form.addEventListener("submit", event => {
      event.preventDefault();
      const now = new Date().toISOString();
      const project = {
        id: makeId(),
        name: nameField.value.trim(),
        description: descriptionField.value.trim(),
        lines: [],
        createdAt: now,
        updatedAt: now
      };
      if (!project.name) {
        nameField.focus();
        return;
      }
      projects.unshift(project);
      if (writeList(PROJECTS_KEY, projects)) window.location.href = "edit.html?id=" + encodeURIComponent(project.id);
    });
    search.addEventListener("input", render);
    window.addEventListener("storage", event => {
      if (event.key === PROJECTS_KEY || event.key === CHARACTERS_KEY) {
        projects = readList(PROJECTS_KEY, "プロジェクト");
        characters = readList(CHARACTERS_KEY, "キャラクター");
        render();
      }
    });
    render();
  }

  function startCharactersPage() {
    let characters = readList(CHARACTERS_KEY, "キャラクター");
    const list = document.getElementById("character-list");
    const empty = document.getElementById("character-empty");
    const form = document.getElementById("character-form");
    const nameField = document.getElementById("character-name");
    const voiceField = document.getElementById("character-voice");
    const colorField = document.getElementById("character-color");

    function render() {
      list.replaceChildren();
      document.getElementById("cast-count").textContent = characters.length;
      empty.classList.toggle("hidden", characters.length > 0);
      characters.forEach(character => {
        const card = document.createElement("article");
        card.className = "character-card";
        const avatar = document.createElement("span");
        avatar.className = "character-avatar";
        avatar.style.setProperty("--character-color", character.color || "#8574d6");
        avatar.textContent = (character.name || "?").slice(0, 1);
        const info = document.createElement("div");
        info.className = "character-info";
        const name = document.createElement("strong");
        name.textContent = character.name || "名称未設定";
        const voice = document.createElement("span");
        voice.textContent = character.voice || "ボイスメモなし";
        info.append(name, voice);
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "character-remove";
        remove.classList.add("material-icons-outlined");
        remove.textContent = "delete_outline";
        remove.setAttribute("aria-label", (character.name || "キャラクター") + "を削除");
        remove.addEventListener("click", () => {
          if (!window.confirm("「" + (character.name || "名称未設定") + "」をキャラクター一覧から削除しますか？")) return;
          characters = characters.filter(item => item.id !== character.id);
          if (writeList(CHARACTERS_KEY, characters)) render();
        });
        card.append(avatar, info, remove);
        list.append(card);
      });
    }

    form.addEventListener("submit", event => {
      event.preventDefault();
      const name = nameField.value.trim();
      if (!name) {
        nameField.focus();
        return;
      }
      if (characters.some(character => character.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
        showNotice("同じ名前のキャラクターがすでに登録されています。", true);
        nameField.focus();
        return;
      }
      characters.push({ id: makeId(), name, voice: voiceField.value.trim(), color: colorField.value, createdAt: new Date().toISOString() });
      if (writeList(CHARACTERS_KEY, characters)) {
        form.reset();
        colorField.value = "#8574d6";
        render();
        showNotice("キャラクターを登録しました。");
        nameField.focus();
      }
    });
    window.addEventListener("storage", event => {
      if (event.key === CHARACTERS_KEY) {
        characters = readList(CHARACTERS_KEY, "キャラクター");
        render();
      }
    });
    render();
  }

  function startEditorPage() {
    let projects = readList(PROJECTS_KEY, "プロジェクト");
    let characters = readList(CHARACTERS_KEY, "キャラクター");
    const projectId = new URLSearchParams(window.location.search).get("id");
    let project = projects.find(item => item.id === projectId);
    const linesRoot = document.getElementById("script-lines");
    const empty = document.getElementById("script-empty");
    const titleField = document.getElementById("editor-title");
    let saveTimer;

    if (!project) {
      titleField.value = "プロジェクトが見つかりません";
      titleField.disabled = true;
      document.getElementById("add-line").disabled = true;
      document.getElementById("import-csv-button").disabled = true;
      document.getElementById("export-txt").disabled = true;
      document.getElementById("export-csv").disabled = true;
      showNotice("指定されたプロジェクトがありません。プロジェクト一覧から選択してください。", true);
      return;
    }
    if (!Array.isArray(project.lines)) project.lines = [];
    titleField.value = project.name || "";
    document.getElementById("project-crumb").textContent = project.name || "名称未設定";

    function saveProject() {
      project.updatedAt = new Date().toISOString();
      const index = projects.findIndex(item => item.id === project.id);
      if (index < 0) {
        showNotice("プロジェクトが見つからないため、変更を保存できません。", true);
        return false;
      }
      projects[index] = project;
      const saved = writeList(PROJECTS_KEY, projects);
      document.getElementById("save-status").textContent = saved ? "保存済み" : "未保存";
      return saved;
    }

    function updateSummary() {
      document.getElementById("editor-line-count").textContent = project.lines.length;
      document.getElementById("editor-char-count").textContent = project.lines.reduce((sum, line) => sum + (line.text || "").length, 0);
      empty.classList.toggle("hidden", project.lines.length > 0);
      linesRoot.classList.toggle("hidden", project.lines.length === 0);
    }

    function renderLines() {
      linesRoot.replaceChildren();
      project.lines.forEach((line, index) => {
        const row = document.createElement("div");
        row.className = "script-row";
        const number = document.createElement("span");
        number.className = "line-number";
        number.textContent = String(index + 1).padStart(2, "0");
        const select = document.createElement("select");
        select.className = "speaker-select";
        select.setAttribute("aria-label", "セリフ " + (index + 1) + " の話者");
        const options = [{ id: "", name: "ナレーション" }].concat(characters);
        options.forEach(character => {
          const option = document.createElement("option");
          option.value = character.id;
          option.textContent = character.name;
          option.selected = character.id === (line.characterId || "");
          select.append(option);
        });
        if (line.characterId && !characters.some(character => character.id === line.characterId)) line.characterId = "";
        select.value = line.characterId || "";
        select.addEventListener("change", () => {
          line.characterId = select.value;
          saveProject();
        });
        const text = document.createElement("textarea");
        text.className = "line-text";
        text.rows = 2;
        text.maxLength = 2000;
        text.placeholder = "セリフを入力...";
        text.value = line.text || "";
        text.setAttribute("aria-label", "セリフ " + (index + 1) + " のテキスト");
        text.addEventListener("input", () => {
          line.text = text.value;
          updateSummary();
          document.getElementById("save-status").textContent = "保存中...";
          window.clearTimeout(saveTimer);
          saveTimer = window.setTimeout(saveProject, 250);
        });
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "line-remove";
        remove.classList.add("material-icons-outlined");
        remove.textContent = "close";
        remove.setAttribute("aria-label", "セリフ " + (index + 1) + " を削除");
        remove.addEventListener("click", () => {
          project.lines = project.lines.filter(item => item.id !== line.id);
          saveProject();
          renderLines();
        });
        row.append(number, select, text, remove);
        linesRoot.append(row);
      });
      updateSummary();
    }

    function addLine() {
      project.lines.push({ id: makeId(), characterId: "", text: "" });
      saveProject();
      renderLines();
      const fields = linesRoot.querySelectorAll(".line-text");
      fields[fields.length - 1].focus();
    }

    function appendImportedEntries(entries, charactersByName, replacements) {
      if (project.lines.length && !window.confirm("読み込んだセリフを現在の台本の末尾に追加しますか？")) return;
      const previousLines = project.lines;
      project.lines = previousLines.concat(entries.map(entry => {
        const character = entry.speaker && entry.speaker !== "ナレーション"
          ? charactersByName.get(entry.speaker.toLocaleLowerCase())
          : null;
        const replacement = replacements.has(entry.speaker)
          ? replacements.get(entry.speaker)
          : character ? character.id : "";
        return { id: makeId(), characterId: replacement, text: entry.text };
      }));
      if (!saveProject()) {
        project.lines = previousLines;
        return;
      }
      renderLines();
      showNotice(entries.length + "件のセリフを台本の末尾に追加しました。");
    }

    function download(content, extension, mimeType) {
      const safeName = (project.name || "台本").replace(/[\\/:*?"<>|]/g, "_").slice(0, 80) || "台本";
      const blob = new Blob(["\uFEFF", content], { type: mimeType + ";charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = safeName + extension;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    titleField.addEventListener("input", () => {
      project.name = titleField.value.trim();
      document.getElementById("project-crumb").textContent = project.name || "名称未設定";
      document.getElementById("save-status").textContent = "保存中...";
      window.clearTimeout(saveTimer);
      saveTimer = window.setTimeout(saveProject, 250);
    });
    document.getElementById("add-line").addEventListener("click", addLine);
    const csvInput = document.getElementById("import-csv-file");
    const importButton = document.getElementById("import-csv-button");
    const mappingModal = document.getElementById("speaker-mapping-modal");
    const mappingForm = document.getElementById("speaker-mapping-form");
    const mappingRows = document.getElementById("speaker-mapping-rows");
    let pendingSpeakerImport = null;
    importButton.addEventListener("click", () => csvInput.click());

    function closeSpeakerMapping() {
      mappingModal.classList.add("hidden");
      pendingSpeakerImport = null;
      importButton.focus();
    }

    function openSpeakerMapping(entries, unknownSpeakers, charactersByName) {
      pendingSpeakerImport = { entries, charactersByName };
      mappingRows.replaceChildren();
      unknownSpeakers.forEach(speaker => {
        const row = document.createElement("label");
        row.className = "speaker-mapping-row";
        const name = document.createElement("span");
        name.className = "speaker-mapping-name";
        name.textContent = speaker;
        const select = document.createElement("select");
        select.className = "text-field speaker-mapping-select";
        select.required = true;
        select.dataset.sourceSpeaker = speaker;
        select.setAttribute("aria-label", speaker + "の置き換え先");
        const placeholder = document.createElement("option");
        placeholder.value = "";
        placeholder.textContent = "置き換え先を選択";
        placeholder.selected = true;
        placeholder.disabled = true;
        select.append(placeholder);
        const narration = document.createElement("option");
        narration.value = "__narration__";
        narration.textContent = "ナレーション";
        select.append(narration);
        characters.forEach(character => {
          const option = document.createElement("option");
          option.value = character.id;
          option.textContent = character.name;
          select.append(option);
        });
        row.append(name, select);
        mappingRows.append(row);
      });
      mappingModal.classList.remove("hidden");
      mappingRows.querySelector(".speaker-mapping-select").focus();
    }

    document.querySelectorAll("[data-close-speaker-mapping]").forEach(button => {
      button.addEventListener("click", closeSpeakerMapping);
    });
    mappingModal.addEventListener("click", event => {
      if (event.target === mappingModal) closeSpeakerMapping();
    });
    mappingForm.addEventListener("submit", event => {
      event.preventDefault();
      if (!pendingSpeakerImport) return;
      const replacements = new Map(Array.from(mappingRows.querySelectorAll(".speaker-mapping-select")).map(select => [
        select.dataset.sourceSpeaker,
        select.value === "__narration__" ? "" : select.value
      ]));
      const pending = pendingSpeakerImport;
      closeSpeakerMapping();
      appendImportedEntries(pending.entries, pending.charactersByName, replacements);
    });
    document.addEventListener("keydown", event => {
      if (mappingModal.classList.contains("hidden")) return;
      if (event.key === "Escape") {
        event.preventDefault();
        closeSpeakerMapping();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(mappingModal.querySelectorAll("button:not([disabled]), select:not([disabled])"))
        .filter(element => element.getClientRects().length > 0);
      if (!focusable.length) return;
      const currentIndex = focusable.indexOf(document.activeElement);
      if (event.shiftKey && currentIndex <= 0) {
        event.preventDefault();
        focusable[focusable.length - 1].focus();
      } else if (!event.shiftKey && (currentIndex === focusable.length - 1 || currentIndex < 0)) {
        event.preventDefault();
        focusable[0].focus();
      }
    });

    csvInput.addEventListener("change", async () => {
      const file = csvInput.files && csvInput.files[0];
      if (!file) return;
      try {
        const entries = parseScriptCsv(await file.text());
        const charactersByName = new Map(characters.map(character => [character.name.toLocaleLowerCase(), character]));
        const unknownSpeakers = Array.from(new Set(entries
          .map(entry => entry.speaker)
          .filter(speaker => speaker && speaker !== "ナレーション" && !charactersByName.has(speaker.toLocaleLowerCase()))));
        if (unknownSpeakers.length) {
          openSpeakerMapping(entries, unknownSpeakers, charactersByName);
          return;
        }
        appendImportedEntries(entries, charactersByName, new Map());
      } catch (error) {
        showNotice(error instanceof Error ? error.message : "CSVを読み込めませんでした。", true);
      } finally {
        csvInput.value = "";
      }
    });
    document.getElementById("export-csv").addEventListener("click", () => {
      window.clearTimeout(saveTimer);
      saveProject();
      const rows = project.lines.map(line => {
        const character = characters.find(item => item.id === line.characterId);
        return [character ? character.name : "ナレーション", line.text || ""]
          .map(value => '"' + value.replace(/"/g, '""') + '"')
          .join(",");
      });
      download(rows.join("\r\n"), ".csv", "text/csv");
      showNotice("YMM4用のCSVを書き出しました。");
    });
    document.getElementById("export-txt").addEventListener("click", () => {
      window.clearTimeout(saveTimer);
      saveProject();
      const lines = project.lines.map(line => {
        const character = characters.find(item => item.id === line.characterId);
        return (character ? character.name : "ナレーション") + "： " + (line.text || "");
      });
      download(lines.join("\r\n"), ".txt", "text/plain");
      showNotice("テキスト台本を書き出しました。");
    });
    window.addEventListener("storage", event => {
      if (event.key === CHARACTERS_KEY) {
        characters = readList(CHARACTERS_KEY, "キャラクター");
        renderLines();
      }
    });
    renderLines();
  }

  if (page === "projects") startProjectsPage();
  if (page === "characters") startCharactersPage();
  if (page === "editor") startEditorPage();
})();
