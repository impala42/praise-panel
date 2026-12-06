/* ==========================================================================
   Régie Chants — fenêtre « Ajouter un chant » (index.html)
   Deux sources : une page web (extraction par IA) ou un passage biblique.
   ========================================================================== */

(function () {
  "use strict";

  const els = {
    openBtn:      document.getElementById("addSongBtn"),
    overlay:      document.getElementById("addSongOverlay"),
    closeBtn:     document.getElementById("addSongClose"),
    tabs:         document.querySelectorAll(".modal__tab"),
    panels:       document.querySelectorAll(".modal__panel"),

    urlForm:      document.getElementById("urlForm"),
    urlTitle:     document.getElementById("urlTitleInput"),
    urlLink:      document.getElementById("urlLinkInput"),
    urlStatus:    document.getElementById("urlStatus"),
    urlSubmitBtn: document.getElementById("urlSubmitBtn"),

    jemafSearch:  document.getElementById("jemafSearchInput"),
    jemafStatus:  document.getElementById("jemafStatus"),
    jemafResults: document.getElementById("jemafResults"),

    bibleForm:        document.getElementById("bibleForm"),
    bibleBookSelect:  document.getElementById("bibleBookSelect"),
    bibleChapter:     document.getElementById("bibleChapterInput"),
    bibleVerseStart:  document.getElementById("bibleVerseStartInput"),
    bibleVerseEnd:    document.getElementById("bibleVerseEndInput"),
    bibleTranslation: document.getElementById("bibleTranslationSelect"),
    bibleStatus:      document.getElementById("bibleStatus"),
    bibleSubmitBtn:   document.getElementById("bibleSubmitBtn"),
  };

  /* ---------------------------------------------------------------------- */
  /* Ouverture / fermeture de la fenêtre                                    */
  /* ---------------------------------------------------------------------- */

  function openModal() {
    els.overlay.hidden = false;
    els.urlTitle.focus();
  }

  function closeModal() {
    els.overlay.hidden = true;
    resetStatus(els.urlStatus);
    resetStatus(els.bibleStatus);
    resetStatus(els.jemafStatus);
    els.jemafSearch.value = "";
    els.jemafResults.innerHTML = "";
  }

  els.openBtn.addEventListener("click", openModal);
  els.closeBtn.addEventListener("click", closeModal);
  els.overlay.addEventListener("click", (e) => {
    if (e.target === els.overlay) closeModal();
  });

  // Capturée avant l'écouteur clavier global de control.js (raccourci Échap),
  // pour que fermer la fenêtre ne coupe pas la projection en cours.
  document.addEventListener(
    "keydown",
    (e) => {
      if (!els.overlay.hidden && e.key === "Escape") {
        closeModal();
        e.stopPropagation();
      }
    },
    true
  );

  const tabFocusTargets = { url: els.urlTitle, jemaf: els.jemafSearch, bible: els.bibleBookSelect };
  els.tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      els.tabs.forEach((t) => t.classList.toggle("is-active", t === tab));
      els.panels.forEach((p) => (p.hidden = p.dataset.panel !== tab.dataset.tab));
      const target = tabFocusTargets[tab.dataset.tab];
      if (target) target.focus();
    });
  });

  /* ---------------------------------------------------------------------- */
  /* Statut (chargement / erreur / succès)                                  */
  /* ---------------------------------------------------------------------- */

  function setStatus(el, text, kind) {
    if (!el) return;
    el.textContent = text;
    el.className = "modal__status" + (kind ? " modal__status--" + kind : "");
  }
  function resetStatus(el) { setStatus(el, "", null); }

  function htmlToPlainText(html) {
    const div = document.createElement("div");
    div.innerHTML = html;
    return div.textContent.replace(/\s+/g, " ").trim();
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  /* ---------------------------------------------------------------------- */
  /* Onglet « passage biblique » — API bolls.life (sans clé)                */
  /* ---------------------------------------------------------------------- */

  BIBLE_BOOKS.forEach((book) => {
    const opt = document.createElement("option");
    opt.value = String(book.id);
    opt.textContent = book.name;
    els.bibleBookSelect.appendChild(opt);
  });

  els.bibleBookSelect.addEventListener("change", () => {
    const book = BIBLE_BOOKS.find((b) => b.id === Number(els.bibleBookSelect.value));
    if (book) els.bibleChapter.max = String(book.chapters);
  });
  els.bibleBookSelect.dispatchEvent(new Event("change"));

  els.bibleForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const book = BIBLE_BOOKS.find((b) => b.id === Number(els.bibleBookSelect.value));
    const chapter = Number(els.bibleChapter.value);
    const verseStart = Number(els.bibleVerseStart.value);
    const verseEnd = Number(els.bibleVerseEnd.value);
    const translation = els.bibleTranslation.value;

    if (!book || !chapter || !verseStart || !verseEnd) {
      setStatus(els.bibleStatus, "Merci de remplir tous les champs.", "error");
      return;
    }
    if (verseEnd < verseStart) {
      setStatus(els.bibleStatus, "Le verset de fin doit suivre le verset de début.", "error");
      return;
    }

    els.bibleSubmitBtn.disabled = true;
    setStatus(els.bibleStatus, "Récupération du passage…", "loading");

    try {
      const url = `https://bolls.life/get-text/${translation}/${book.id}/${chapter}/`;
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const verses = await response.json();
      if (!Array.isArray(verses) || verses.length === 0) {
        throw new Error("Chapitre introuvable pour cette traduction.");
      }

      const selected = verses.filter((v) => v.verse >= verseStart && v.verse <= verseEnd);
      if (selected.length === 0) {
        throw new Error(`Aucun verset entre ${verseStart} et ${verseEnd} dans ce chapitre.`);
      }

      const text = selected.map((v) => htmlToPlainText(v.text)).join("\n");
      const lastVerse = selected[selected.length - 1].verse;
      const reference = verseStart === lastVerse
        ? `${book.name} ${chapter}:${verseStart}`
        : `${book.name} ${chapter}:${verseStart}-${lastVerse}`;
      const textWithReference = text + "\n" + reference;

      window.RegieChantsControl.addSong({ titre: reference, paroles: [textWithReference] });
      setStatus(els.bibleStatus, "Passage ajouté.", "success");
      closeModal();
      els.bibleForm.reset();
      els.bibleBookSelect.dispatchEvent(new Event("change"));
    } catch (err) {
      console.error(err);
      setStatus(els.bibleStatus, "Impossible de récupérer ce passage. " + err.message, "error");
    } finally {
      els.bibleSubmitBtn.disabled = false;
    }
  });

  /* ---------------------------------------------------------------------- */
  /* Découpage des strophes trop longues (import URL uniquement)            */
  /* ---------------------------------------------------------------------- */

  const MAX_WORDS_PER_SLIDE = 20;

  function wordCount(str) {
    return (str.match(/\S+/g) || []).length;
  }

  /** Découpe un bloc de texte trop long en diapositives, en priorité sur
   *  les retours à la ligne, puis sur la ponctuation de fin de phrase,
   *  et en dernier recours par nombre de mots. */
  function splitStropheIntoSlides(text, maxWords) {
    const trimmed = text.trim();
    if (wordCount(trimmed) <= maxWords) return [trimmed];

    const lines = trimmed.split("\n").map((s) => s.trim()).filter(Boolean);
    if (lines.length > 1) return groupIntoChunks(lines, "\n", maxWords);

    const sentences = trimmed
      .split(/(?<=[.!?;])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (sentences.length > 1) return groupIntoChunks(sentences, " ", maxWords);

    const clauses = trimmed
      .split(/(?<=,)\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (clauses.length > 1) return groupIntoChunks(clauses, " ", maxWords);

    // Dernier recours : aucune ligne ni ponctuation exploitable, on tranche
    // simplement par paquets de mots.
    const words = trimmed.match(/\S+/g) || [];
    const out = [];
    for (let i = 0; i < words.length; i += maxWords) {
      out.push(words.slice(i, i + maxWords).join(" "));
    }
    return out;
  }

  /** Regroupe des fragments (lignes ou phrases) en diapositives d'au plus
   *  `maxWords` mots, sans jamais couper un fragment qui tient seul ;
   *  un fragment lui-même trop long est redécoupé récursivement. */
  function groupIntoChunks(pieces, joiner, maxWords) {
    const slides = [];
    let current = [];
    let currentWords = 0;

    function flush() {
      if (current.length) {
        slides.push(current.join(joiner));
        current = [];
        currentWords = 0;
      }
    }

    pieces.forEach((piece) => {
      const pieceWords = wordCount(piece);

      if (pieceWords > maxWords) {
        flush();
        slides.push(...splitStropheIntoSlides(piece, maxWords));
        return;
      }

      if (current.length > 0 && currentWords + pieceWords > maxWords) flush();
      current.push(piece);
      currentWords += pieceWords;
    });
    flush();

    return slides;
  }

  /* ---------------------------------------------------------------------- */
  /* Onglet « URL » — lecture de page (Jina Reader) + extraction par IA     */
  /* ---------------------------------------------------------------------- */

  async function getPageContent(url) {
    const response = await fetch("https://r.jina.ai/" + url, {
      headers: { "X-Respond-With": "text" },
    });
    if (!response.ok) throw new Error(`Lecteur de page : HTTP ${response.status}`);
    return await response.text();
  }

  /* ---------------------------------------------------------------------- */
  /* Extraction par IA (appel direct depuis la page, sans clé, sans compte) */
  /* ---------------------------------------------------------------------- */

  /* Services gratuits essayés dans l'ordre. Ils doivent accepter les appels
   * anonymes ET autoriser le CORS, faute de quoi la tentative échoue en
   * silence et on passe à la suivante (puis à l'extraction par règles).
   * OVHcloud : palier gratuit anonyme, environ 2 requêtes par minute et par IP. */
  const LLM_ATTEMPTS = [
    { url: "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions", model: "Meta-Llama-3_3-70B-Instruct" },
    { url: "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions", model: "Mistral-Small-3.2-24B-Instruct-2506" },
    { url: "https://text.pollinations.ai/openai", model: "openai" },
  ];
  const LLM_TIMEOUT_MS = 25000;
  const LLM_MAX_PAGE_CHARS = 20000;

  async function askLLM(prompt, parse) {
    const failures = [];

    for (const attempt of LLM_ATTEMPTS) {
      try {
        const response = await fetch(attempt.url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: attempt.model,
            temperature: 0,
            messages: [{ role: "user", content: prompt }],
          }),
          signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
        });
        if (!response.ok) throw new Error("HTTP " + response.status);

        const data = await response.json();
        const content = data && data.choices && data.choices[0] && data.choices[0].message
          ? data.choices[0].message.content
          : null;
        if (!content) throw new Error("réponse vide");
        return parse(content); // une réponse inutilisable fait passer au service suivant
      } catch (err) {
        const msg = (attempt.url.split("/")[2]) + " / " + attempt.model + " : " + (err && err.message ? err.message : err);
        failures.push(msg);
        console.warn("Assistant IA — échec (" + msg + ")");
      }
    }
    throw new Error("Aucun service d'IA joignable (" + failures.length + " tentatives).");
  }

  /** Transforme la réponse brute de l'IA en tableau de strophes. */
  function parseStrophesAnswer(answer) {
    // Les modèles ajoutent parfois du texte ou des balises ``` autour du JSON :
    // on isole le premier "{" jusqu'au dernier "}".
    const first = answer.indexOf("{");
    const last = answer.lastIndexOf("}");
    const json = first !== -1 && last > first ? answer.slice(first, last + 1) : answer.trim();

    let parsed;
    try {
      parsed = JSON.parse(json);
    } catch (e) {
      throw new Error("réponse non JSON");
    }
    const strophes = parsed && Array.isArray(parsed.strophes)
      ? parsed.strophes.map((s) => String(s).trim()).filter(Boolean)
      : [];
    if (strophes.length === 0) throw new Error("aucune strophe dans la réponse");
    return strophes;
  }

  /** Demande à l'IA de découper la page en strophes. Renvoie un tableau de
   *  chaînes, ou lève une erreur si aucun service n'a donné de réponse valable. */
  async function extractStrophesWithAI(pageText) {
    const prompt =
      'Renvoie un json et seulement un json, sans aucun commentaire. ' +
      'Il contiendra la clé "strophes" associée à une liste où chaque élément ' +
      'est une chaine de caractère qui correspond à une strophe/refrain/pont ' +
      'du chant présent dans le texte suivant : \n\n' + pageText.slice(0, LLM_MAX_PAGE_CHARS);
    return askLLM(prompt, parseStrophesAnswer);
  }

  /* ---------------------------------------------------------------------- */
  /* Extraction de repli par règles (si l'IA est injoignable)               */
  /* ---------------------------------------------------------------------- */

  // Nettoie une ligne de ses restes de markdown (liens, images, titres, gras).
  function stripMarkdown(line) {
    return line
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]*)\]\((?:<[^>]*>|[^)])*\)/g, "$1")
      .replace(/^#{1,6}\s*/, "")
      .replace(/^[-*+]\s+/, "")
      .replace(/[*_]{1,3}([^*_]+)[*_]{1,3}/g, "$1")
      .replace(/\u00a0/g, " ")
      .trim();
  }

  // Étiquettes qui introduisent un bloc de paroles sur JEMAF ("Strophe", "Refrain"…).
  const LYRIC_LABEL_RE = /^(strophe|couplet|refrain|pont|pr[ée]-?refrain|final|intro|coda|tag|interlude|conclusion|verse|chorus|bridge)\s*\d*\s*:?$/i;
  // Lignes qui terminent un bloc : crédits, droits, options d'affichage…
  const LYRIC_END_RE = /^(texte de|texte et musique|paroles et musique|paroles de|musique de|traduction|©|issu du recueil|affichage|multi-colonnes|ajouter à une liste)/i;

  /** Repère les blocs étiquetés (Strophe, Refrain, Pont…) et renvoie leur
   *  texte, dans l'ordre de la page. Si aucune étiquette n'est trouvée
   *  (page d'un autre site), retombe sur un découpage par paragraphes. */
  function parseLyricsFromText(rawText) {
    const lines = rawText.split(/\r?\n/).map(stripMarkdown);
    const blocks = [];
    let current = null; // null = hors d'un bloc de paroles

    for (const line of lines) {
      if (LYRIC_LABEL_RE.test(line)) {
        if (current && current.length) blocks.push(current.join("\n"));
        current = [];
        continue;
      }
      if (current === null) continue;
      if (LYRIC_END_RE.test(line)) {
        if (current.length) blocks.push(current.join("\n"));
        current = null;
        continue;
      }
      if (line) current.push(line);
    }
    if (current && current.length) blocks.push(current.join("\n"));

    return blocks.length ? blocks : parseLyricsFallback(lines);
  }

  /** Solution de repli pour une page sans étiquettes : paragraphes séparés
   *  par une ligne vide, en écartant ceux qui ressemblent à du menu ou à des
   *  mentions légales. Résultat approximatif, corrigeable via « Modifier ». */
  function parseLyricsFallback(lines) {
    const blocks = [];
    let cur = [];
    const flush = () => { if (cur.length) blocks.push(cur.join("\n")); cur = []; };
    lines.forEach((line) => (line ? cur.push(line) : flush()));
    flush();

    return blocks.filter((b) => {
      const words = wordCount(b);
      return words >= 3 && words <= 80 && !/https?:|©|cookie/i.test(b);
    });
  }

  /** Récupère une page (via Jina Reader), en extrait les strophes puis les
   *  découpe si besoin. L'IA est essayée en premier ; si aucun service n'est
   *  joignable, on bascule en silence sur l'extraction par règles. Met à jour
   *  `statusEl` (optionnel). Lève une erreur en cas d'échec complet. */
  async function fetchParolesFromUrl(lien, statusEl) {
    setStatus(statusEl, "Lecture de la page…", "loading");
    const texte = await getPageContent(lien);

    setStatus(statusEl, "Extraction des paroles…", "loading");
    let strophes = null;
    try {
      strophes = await extractStrophesWithAI(texte);
    } catch (err) {
      console.warn("IA indisponible, extraction par règles à la place :", err);
    }
    if (!strophes || strophes.length === 0) strophes = parseLyricsFromText(texte);
    if (strophes.length === 0) throw new Error("Aucune parole détectée sur cette page.");

    // Les strophes de plus de 20 mots sont réparties sur plusieurs diapositives :
    // en priorité sur les retours à la ligne, puis sur la ponctuation, puis par mots.
    return strophes.flatMap((s) => splitStropheIntoSlides(String(s), MAX_WORDS_PER_SLIDE));
  }

  /** Récupère les paroles d'une page et ajoute le chant correspondant. */
  async function importSongFromUrl(titre, lien, statusEl) {
    const paroles = await fetchParolesFromUrl(lien, statusEl);
    window.RegieChantsControl.addSong({ titre, paroles });
    setStatus(statusEl, "Chant ajouté.", "success");
  }

  els.urlForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const titre = els.urlTitle.value.trim();
    const lien = els.urlLink.value.trim();
    if (!titre || !lien) {
      setStatus(els.urlStatus, "Merci de remplir le titre et l'URL.", "error");
      return;
    }

    els.urlSubmitBtn.disabled = true;
    try {
      await importSongFromUrl(titre, lien, els.urlStatus);
      closeModal();
      els.urlForm.reset();
    } catch (err) {
      console.error(err);
      setStatus(els.urlStatus, "Échec de la récupération. " + err.message, "error");
    } finally {
      els.urlSubmitBtn.disabled = false;
    }
  });

  /* ---------------------------------------------------------------------- */
  /* Onglet « Depuis JEMAF » — recherche dans l'index JEMAF / ATG           */
  /* ---------------------------------------------------------------------- */

  const JEMAF_RESULTS_LIMIT = 50;
  let jemafBusy = false;
  let jemafSearchTimer = null;

  function normalizeSearch(str) {
    return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  }

  function renderJemafResults() {
    const query = normalizeSearch(els.jemafSearch.value.trim());

    if (!query) {
      els.jemafResults.innerHTML = "";
      setStatus(els.jemafStatus, `${JEMAF_INDEX.length} chants disponibles — tapez pour rechercher.`, null);
      return;
    }

    const matches = [];
    for (let i = 0; i < JEMAF_INDEX.length && matches.length < 500; i++) {
      if (normalizeSearch(JEMAF_INDEX[i].titre).includes(query)) matches.push(i);
    }

    if (matches.length === 0) {
      els.jemafResults.innerHTML = "";
      setStatus(els.jemafStatus, "Aucun chant trouvé.", null);
      return;
    }

    setStatus(
      els.jemafStatus,
      matches.length > JEMAF_RESULTS_LIMIT
        ? `${matches.length} résultats — affinez la recherche pour voir les autres.`
        : `${matches.length} résultat${matches.length > 1 ? "s" : ""}.`,
      null
    );

    els.jemafResults.innerHTML = matches
      .slice(0, JEMAF_RESULTS_LIMIT)
      .map((idx) => `<button class="jemaf-result" type="button" data-index="${idx}">${escapeHtml(JEMAF_INDEX[idx].titre)}</button>`)
      .join("");

    els.jemafResults.querySelectorAll(".jemaf-result").forEach((btn) => {
      btn.addEventListener("click", () => selectJemafSong(Number(btn.dataset.index)));
    });
  }

  els.jemafSearch.addEventListener("input", () => {
    window.clearTimeout(jemafSearchTimer);
    jemafSearchTimer = window.setTimeout(renderJemafResults, 120);
  });
  renderJemafResults();

  /** Retire le préfixe de référence ("JEM324 - ", "ATG020 - ", …) du titre
   *  affiché dans l'index, pour ne garder que le nom du chant. */
  function stripJemafReference(titre) {
    const withoutRef = titre.replace(/^\S+\s*-\s*/, "").trim();
    return withoutRef || titre;
  }

  async function selectJemafSong(index) {
    if (jemafBusy) return;
    const entry = JEMAF_INDEX[index];
    if (!entry) return;

    jemafBusy = true;
    els.jemafResults.classList.add("jemaf-results--busy");
    try {
      await importSongFromUrl(stripJemafReference(entry.titre), entry.lien, els.jemafStatus);
      closeModal();
    } catch (err) {
      console.error(err);
      setStatus(els.jemafStatus, "Échec de la récupération. " + err.message, "error");
    } finally {
      jemafBusy = false;
      els.jemafResults.classList.remove("jemaf-results--busy");
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Complétion automatique du chant JEMAF par défaut, au premier lancement */
  /* ---------------------------------------------------------------------- */

  const AUTO_IMPORT_FLAG_KEY = "regieChants.jemafDefaultImported.v1";

  async function bootstrapDefaultJemafSong() {
    if (localStorage.getItem(AUTO_IMPORT_FLAG_KEY)) return;

    const current = loadSongs().find((s) => s.titre === JEMAF_DEFAULT_SONG_TITLE);
    const isPlaceholder = current && current.paroles.length === 1 && current.paroles[0] === JEMAF_PLACEHOLDER_TEXT;
    if (!isPlaceholder) return; // déjà rempli, ou supprimé par l'utilisateur

    const entry = JEMAF_INDEX.find((e) => stripJemafReference(e.titre) === JEMAF_DEFAULT_SONG_TITLE);
    if (!entry) return;

    try {
      const paroles = await fetchParolesFromUrl(entry.lien, null);
      const updated = window.RegieChantsControl.updateSongParoles(JEMAF_DEFAULT_SONG_TITLE, paroles);
      if (updated) localStorage.setItem(AUTO_IMPORT_FLAG_KEY, "1");
    } catch (err) {
      // Silencieux : le chant garde son texte d'attente et pourra être
      // réessayé au prochain chargement, ou importé à la main depuis l'onglet JEMAF.
      console.error("Import automatique du chant par défaut impossible :", err);
    }
  }

  bootstrapDefaultJemafSong();
})();
