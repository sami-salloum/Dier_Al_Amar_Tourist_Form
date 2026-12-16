const LANDMARKS = [
  { id: "olive", name: "كرم الزيتون", x: 14, y: 17, category: "landscape" },
  { id: "oumara", name: "دير الأمرا", x: 29, y: 25, category: "historic" },
  { id: "souk", name: "السوق القديم", x: 45, y: 26, category: "streets" },
  { id: "silk", name: "سوق الحرير", x: 67, y: 24, category: "streets" },
  { id: "hill", name: "التلّة فوق الضيعة", x: 82, y: 15, category: "landscape" },
  { id: "oak", name: "السنديانة", x: 19, y: 43, category: "landscape" },
  { id: "wax", name: "قصر فخر الدين (متحف الشمع)", x: 35, y: 37, category: "historic" },
  { id: "midan", name: "ساحة الميدان", x: 47, y: 48.5, category: "streets" },
  { id: "mosque", name: "جامع الأمير فخر الدين", x: 61, y: 40, category: "faith" },
  { id: "house", name: "بيت ستّي", x: 77, y: 37, category: "historic" },
  { id: "alley", name: "الدرج والزواريب", x: 31, y: 50, category: "streets" },
  { id: "synagogue", name: "الكنيس القديم (المركز الثقافي)", x: 72, y: 55, category: "faith" },
  { id: "church", name: "كنيسة سيدة التلّة", x: 30, y: 62, category: "faith" },
  { id: "serail", name: "السراي (البلدية)", x: 56, y: 64, category: "historic" },
  { id: "spring", name: "العين والمغسل", x: 50, y: 81, category: "landscape" },
  { id: "valley", name: "مطلّ الوادي", x: 17, y: 78, category: "landscape" },
  { id: "path", name: "طريق الجبل", x: 86, y: 84, category: "landscape" }
];

const EMOTIONS = {"love":"حب","joy":"فرح","nostalgia":"حنين","calm":"راحة","belonging":"انتماء","pride":"فخر","sadness":"حزن","fear":"خوف","loneliness":"وحدة"};
const EXIT_RELATIONS = new Set(['visitor','never_lived']);
const PREVIEW_KEY = "deir-al-qamar-map-memories-v1";
const byId = id => document.getElementById(id);
const arabicNumber = new Intl.NumberFormat("ar-LB-u-nu-arab");
const sections = Array.from(document.querySelectorAll("main > section")).filter(section => section.id !== "gallery");
const placeStatus = byId("place-status");
const selectionNotes = byId("selection-notes");
const selectionPhoto = byId("selection-photo");
const surveyForm = byId("survey-form");
const surveyPages = Array.from(document.querySelectorAll("[data-survey-page]"));
const submitButton = byId("submit-survey");
const impressionForm = byId("impression-form");
const impressionPanel = byId("impression-panel");
const landmarkControls = new Map();
const mapFilters = Array.from(document.querySelectorAll("[data-map-filter]"));
const archiveTabs = Array.from(document.querySelectorAll("[data-archive-kind]"));
const curatedPhotos = Array.from(document.querySelectorAll("[data-curated-archive]"));
const sharedMap = Boolean(window.google?.script?.run);

let relationship = null;
let landmark = null;
let surveyPage = 0;
let lastPlace = null;
let activeEmotion = "all";
let previewPersistent = true;
let memories = sharedMap ? [] : readPreviewMemories();
let overview = [];
let archivePlace = null;
let archiveKind = "memory";
let archivePage = 0;
let archiveVersion = 0;
let lastArchiveKey = "";
let retryRequest;
let impressionRetry;
let impressionPlace;
let refreshVersion = 0;

function showStep(id) {
  for (const section of sections) section.hidden = section.id !== id;
  byId(id + "-title").focus({ preventScroll: true });
  byId("survey").scrollIntoView({ block: "start" });
  if (id === "place") refreshMemoryMap();
}

byId("open-memory-map").addEventListener("click", () => showStep("place"));
function focusGallery() {
  byId("gallery-title").focus({ preventScroll: true });
  byId("gallery").scrollIntoView({ block: "start" });
}

byId("open-gallery").addEventListener("click", focusGallery);
byId("thanks-gallery").addEventListener("click", focusGallery);
byId("selection-guide").addEventListener("click", () => {
  const guide = landmark && byId("guide-" + landmark.id);
  if (!guide) return;
  const group = guide.closest("details");
  if (group) group.open = true;
  byId("guide-title-" + landmark.id).focus({ preventScroll: true });
  guide.scrollIntoView({ block: "start" });
});
byId("open-survey").addEventListener("click", event => {
  event.preventDefault();
  showStep("relationship");
});

for (const button of document.querySelectorAll("[data-relation]")) {
  button.addEventListener("click", () => {
    relationship = button.dataset.relation;
    if (EXIT_RELATIONS.has(relationship)) {
      surveyForm.reset();
      lastPlace = null;
      showThanks("visitor");
    } else {
      showSurveyPage(0);
    }
  });
}

for (const button of document.querySelectorAll("[data-gallery-place]")) {
  const place = LANDMARKS.find(item => item.id === button.dataset.galleryPlace);
  button.setAttribute("aria-label", "شوف " + place.name + " عالخريطة");
  button.addEventListener("click", () => {
    filterMap("all");
    chooseLandmark(place);
    showStep("place");
  });
}

byId("gallery-map").addEventListener("click", () => {
  filterMap("all");
  showStep("place");
});

for (const button of mapFilters) {
  button.addEventListener("click", () => filterMap(button.dataset.mapFilter));
}

for (const button of archiveTabs) {
  button.addEventListener("click", () => {
    archiveKind = button.dataset.archiveKind;
    archivePage = 0;
    refreshArchive();
  });
}

byId("archive-previous").addEventListener("click", () => {
  if (archivePage === 0) return;
  archivePage -= 1;
  refreshArchive();
});
byId("archive-next").addEventListener("click", () => {
  archivePage += 1;
  refreshArchive();
});
byId("browse-other-places").addEventListener("click", () => {
  archivePlace = "custom";
  archivePage = 0;
  landmark = null;
  placeStatus.textContent = "شوارع وأماكن تانية";
  placeStatus.classList.remove("selected");
  updateLandmark();
  byId("place-archive").scrollIntoView({ block: "nearest" });
});

for (const button of document.querySelectorAll("[data-back]")) {
  button.addEventListener("click", () => showStep(button.dataset.back));
}

byId("add-memory").addEventListener("click", () => showStep("relationship"));
byId("place-back").addEventListener("click", () => showStep("relationship"));

LANDMARKS.forEach((place, index) => {
  const number = arabicNumber.format(index + 1);
  const option = document.createElement("option");
  option.value = place.name;
  byId("suggested-places").append(option);
  const marker = document.createElement("button");
  marker.type = "button";
  marker.className = "marker";
  marker.dataset.place = place.id;
  marker.style.setProperty("--x", place.x + "%");
  marker.style.setProperty("--y", place.y + "%");
  marker.setAttribute("aria-label", place.name);
  marker.setAttribute("aria-pressed", "false");

  const name = document.createElement("span");
  name.className = "pin-label";
  name.textContent = place.name;
  name.setAttribute("aria-hidden", "true");

  const badge = document.createElement("span");
  badge.className = "pin-number";
  badge.textContent = number;
  badge.setAttribute("aria-hidden", "true");
  marker.append(name, badge);

  const item = document.createElement("button");
  item.type = "button";
  item.setAttribute("aria-pressed", "false");
  const labelNumber = document.createElement("b");
  labelNumber.textContent = number;
  labelNumber.setAttribute("aria-hidden", "true");
  item.append(labelNumber, place.name);

  for (const control of [marker, item]) {
    control.addEventListener("click", () => chooseLandmark(place));
  }
  landmarkControls.set(place.id, [marker, item]);
  byId("map").append(marker);
  byId("place-list").append(item);
});

byId("place-index").open = matchMedia("(max-width: 640px)").matches;

function updateLandmark() {
  byId("open-impression").hidden = !landmark;
  if (landmark !== impressionPlace) impressionPanel.hidden = true;
  for (const [id, controls] of landmarkControls) {
    for (const button of controls) {
      button.setAttribute("aria-pressed", String(landmark?.id === id));
    }
  }
  const photo = landmark && byId("gallery-photo-" + landmark.id)?.querySelector("img");
  selectionNotes.hidden = !photo;
  if (photo) {
    selectionPhoto.src = photo.src;
    selectionPhoto.alt = photo.alt;
    byId("selection-description").textContent = byId("gallery-note-" + landmark.id).textContent;
    byId("selection-credit").replaceChildren(copyGalleryCredit(landmark.id));
  } else {
    selectionPhoto.removeAttribute("src");
    byId("selection-credit").replaceChildren();
  }
  renderMemoryMap();
}

function copyGalleryCredit(placeId) {
  const credit = byId("gallery-credit-" + placeId).cloneNode(true);
  credit.removeAttribute("id");
  return credit;
}

function filterMap(emotion) {
  activeEmotion = emotion;
  archivePage = 0;
  for (const button of mapFilters) {
    button.setAttribute("aria-pressed", String(button.dataset.mapFilter === emotion));
  }
  renderMemoryMap();
}

function recordEmotions(memory) {
  return (Array.isArray(memory.emotions) ? memory.emotions : [memory.emotion]).filter(emotion => Object.hasOwn(EMOTIONS, emotion));
}

function renderMemoryMap() {
  const totals = sharedMap ? overview : memories.filter(memory => memory.status !== "pending")
    .map(memory => ({ ...memory, kind: memory.kind ?? "memory", count: 1, strength: memory.intensity }));
  const visible = activeEmotion === "all" ? totals : totals.filter(memory => recordEmotions(memory).includes(activeEmotion));
  const countFor = (entries, kind) => entries.reduce((sum, item) => sum + (item.kind === kind ? item.count : 0), 0);
  byId("total-memories").textContent = arabicNumber.format(countFor(visible, "memory"));
  byId("total-impressions").textContent = arabicNumber.format(countFor(visible, "impression"));
  byId("total-places").textContent = arabicNumber.format(new Set(visible.filter(memory => memory.placeId !== "custom").map(memory => memory.placeId)).size);

  for (const place of LANDMARKS) {
    const atPlace = visible.filter(memory => memory.placeId === place.id);
    const [marker] = landmarkControls.get(place.id);
    marker.classList.toggle("is-dimmed", activeEmotion !== "all" && atPlace.length === 0);
    marker.setAttribute("aria-label", place.name + "، " + arabicNumber.format(countFor(atPlace, "memory") + countFor(atPlace, "impression")) + " مشاركات");
    if (!atPlace.length) {
      marker.removeAttribute("data-emotion");
      continue;
    }
    const strengths = new Map();
    for (const memory of atPlace) {
      for (const emotion of recordEmotions(memory)) {
        if (activeEmotion === "all" || emotion === activeEmotion) strengths.set(emotion, (strengths.get(emotion) ?? 0) + memory.strength);
      }
    }
    const [dominant] = [...strengths].sort((a, b) => b[1] - a[1])[0] ?? [];
    if (!dominant) continue;
    marker.dataset.emotion = dominant;
    marker.style.setProperty("--halo", Math.min(44, 16 + atPlace.reduce((sum, memory) => sum + memory.strength * 2, 0)) + "px");
  }

  const atSelection = landmark ? visible.filter(memory => memory.placeId === landmark.id) : [];
  const count = byId("memory-count");
  count.hidden = !landmark;
  count.textContent = arabicNumber.format(countFor(atSelection, "memory")) + " ذكرى · " +
    arabicNumber.format(countFor(atSelection, "impression")) + " انطباع";
  const emotionBar = byId("emotion-bar");
  emotionBar.hidden = !atSelection.length;
  emotionBar.replaceChildren(...Object.keys(EMOTIONS).flatMap(emotion => {
    const weight = atSelection.reduce((sum, memory) => sum + (recordEmotions(memory).includes(emotion) && (activeEmotion === "all" || activeEmotion === emotion) ? memory.strength : 0), 0);
    if (!weight) return [];
    const segment = document.createElement("span");
    segment.dataset.emotion = emotion;
    segment.style.flex = String(weight);
    return [segment];
  }));
  refreshArchive();
}

async function refreshArchive() {
  const version = ++archiveVersion;
  byId("place-archive").hidden = !archivePlace;
  if (!archivePlace) return;
  for (const tab of archiveTabs) {
    tab.setAttribute("aria-pressed", String(tab.dataset.archiveKind === archiveKind));
  }
  const status = byId("archive-status");
  const list = byId("place-memories");
  const pagination = byId("archive-pages");
  const curated = byId("curated-archive");
  const curatedPlace = archiveKind === "photo" ? archivePlace : "";
  if (curated.dataset.place !== curatedPlace) {
    const photos = curatedPhotos.filter(photo => photo.dataset.curatedArchive === curatedPlace);
    curated.replaceChildren(...photos.map(copyArchivePhoto));
    curated.hidden = photos.length === 0;
    curated.dataset.place = curatedPlace;
  }
  const start = archivePage * 3;
  const key = [archivePlace, archiveKind, activeEmotion, archivePage].join("|");
  if (sharedMap && key !== lastArchiveKey) {
    pagination.hidden = true;
    list.replaceChildren();
    status.hidden = !curated.hidden;
    status.textContent = "عم نحمّل الأرشيف…";
  }
  lastArchiveKey = key;
  try {
    let data;
    if (sharedMap) {
      data = await callMemoryService("getPlaceArchive", archivePlace, archiveKind, activeEmotion, archivePage);
    } else {
      const matching = archiveKind === "photo" ? [] : memories.filter(memory =>
        memory.status !== "pending" && memory.placeId === archivePlace &&
        (memory.kind ?? "memory") === archiveKind && (activeEmotion === "all" || recordEmotions(memory).includes(activeEmotion)));
      data = { items: matching.slice(start, start + 3), total: matching.length };
    }
    if (version !== archiveVersion) return;
    if (archivePage && start >= data.total) {
      archivePage = Math.max(0, Math.ceil(data.total / 3) - 1);
      refreshArchive();
      return;
    }
    status.hidden = (data.total > 0 || !curated.hidden) && archivePlace !== "custom";
    status.textContent = data.total ? "شوارع وأماكن تانية" :
      archiveKind === "photo" ? "ما في صور أرشيفية منشورة لهالمكان بعد." :
      archiveKind === "memory" ? "ما في ذكريات منشورة بهالقسم بعد." : "ما في انطباعات منشورة بهالقسم بعد.";
    list.replaceChildren(...data.items.map(item => archiveKind === "photo" ? photoCard(item) : memoryCard(item, archivePlace === "custom")));
    pagination.hidden = data.total <= 3;
    byId("archive-previous").disabled = archivePage === 0;
    byId("archive-next").disabled = start + data.items.length >= data.total;
    byId("archive-range").textContent = arabicNumber.format(start + 1) + "–" +
      arabicNumber.format(start + data.items.length) + " من " + arabicNumber.format(data.total);
  } catch {
    if (version !== archiveVersion) return;
    list.replaceChildren();
    pagination.hidden = true;
    status.hidden = !curated.hidden;
    status.textContent = "ما قدرنا نحمّل الأرشيف هلّق.";
  }
}

function copyArchivePhoto(photo) {
  const copy = photo.cloneNode(true);
  copy.removeAttribute("data-curated-archive");
  if (photo.tagName === "FIGURE") return copy;
  const figure = document.createElement("figure");
  figure.className = "guide-photo";
  const caption = document.createElement("figcaption");
  const description = document.createElement("span");
  description.textContent = photo.alt;
  caption.append(description, copyGalleryCredit(photo.dataset.curatedArchive));
  figure.append(copy, caption);
  return figure;
}

function photoCard(photo) {
  const item = document.createElement("li");
  const figure = document.createElement("figure");
  figure.className = "archive-photo";
  const image = document.createElement("img");
  image.src = photo.url;
  image.alt = photo.caption || "صورة من أرشيف دير القمر";
  image.loading = "lazy";
  image.referrerPolicy = "no-referrer";
  const caption = document.createElement("figcaption");
  caption.textContent = [photo.caption, photo.year, photo.credit].filter(Boolean).join(" · ");
  figure.append(image, caption);
  item.append(figure);
  return item;
}

function memoryCard(memory, showPlace) {
  const item = document.createElement("li");
  if (showPlace) {
    const name = document.createElement("strong");
    name.textContent = memory.placeLabel;
    item.append(name);
  }
  const story = document.createElement("p");
  story.dir = "auto";
  story.textContent = memory.story;
  if (memory.story) item.append(story);
  for (const id of recordEmotions(memory)) {
    const emotion = document.createElement("span");
    emotion.className = "memory-emotion";
    emotion.dataset.emotion = id;
    emotion.textContent = EMOTIONS[id];
    item.append(emotion);
  }
  const intensity = document.createElement("span");
  intensity.className = "memory-strength";
  intensity.textContent = "القوّة " + arabicNumber.format(memory.intensity) + " من ٥";
  item.append(intensity);
  return item;
}

function readPreviewMemories() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(PREVIEW_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter(memory =>
      memory && recordEmotions(memory).length && Number.isInteger(memory.intensity)) : [];
  } catch {
    previewPersistent = false;
    return [];
  }
}

function callMemoryService(method, ...args) {
  return new Promise((resolve, reject) => {
    window.google.script.run.withSuccessHandler(resolve).withFailureHandler(reject)[method](...args);
  });
}

async function refreshMemoryMap() {
  if (!sharedMap) {
    renderMemoryMap();
    return;
  }
  const version = ++refreshVersion;
  try {
    const saved = await callMemoryService("getMapMemories");
    if (version !== refreshVersion) return;
    overview = saved;
    byId("map-status").hidden = true;
    renderMemoryMap();
  } catch {
    if (version === refreshVersion) byId("map-status").hidden = false;
  }
}

function chooseLandmark(place) {
  landmark = place;
  archivePlace = place.id;
  archivePage = 0;
  placeStatus.textContent = place.name;
  placeStatus.classList.add("selected");
  updateLandmark();
}

for (const [id, title] of Object.entries(EMOTIONS)) {
  const label = document.createElement("label");
  label.className = "answer-option";
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.name = "emotions";
  checkbox.value = id;
  const text = document.createElement("span");
  text.dataset.emotion = id;
  text.textContent = title;
  label.append(checkbox, text);
  byId("impression-options").append(label);
}

byId("open-impression").addEventListener("click", () => {
  if (!landmark) return;
  if (impressionPlace !== landmark) impressionForm.reset();
  impressionPlace = landmark;
  byId("impression-place").textContent = landmark.name;
  byId("impression-status").hidden = true;
  byId("impression-error").hidden = true;
  impressionPanel.hidden = false;
  byId("impression-title").focus();
  impressionPanel.scrollIntoView({ block: "start" });
});

byId("impression-close").addEventListener("click", () => {
  impressionPanel.hidden = true;
  byId("open-impression").focus();
});

impressionForm.addEventListener("submit", async event => {
  event.preventDefault();
  const button = byId("impression-submit");
  if (button.disabled || !impressionPlace || impressionPanel.hidden) return;
  const fields = new FormData(impressionForm);
  const place = impressionPlace;
  const emotions = fields.getAll("emotions");
  const intensity = Number(fields.get("intensity"));
  const story = fields.get("story")?.trim() ?? "";
  const error = byId("impression-error");
  if (!emotions.length || !Number.isInteger(intensity) || intensity < 1 || intensity > 5) {
    error.textContent = "اختَر شعوراً واحداً على الأقل وحدّد قوّته.";
    error.hidden = false;
    return;
  }

  const memory = { placeId: place.id, placeLabel: place.name, kind: "impression", emotions, intensity, story };
  const signature = JSON.stringify(memory);
  if (impressionRetry?.signature !== signature) impressionRetry = { id: contributionId(), signature };
  button.disabled = true;
  error.hidden = true;
  try {
    const id = impressionRetry.id;
    if (sharedMap) await callMemoryService("addMapImpression", { ...memory, id, consent: true });
    else persistPreview([{ ...memory, id, status: "published" }, ...memories.filter(item => item.id !== id)]);
    impressionRetry = undefined;
    if (impressionPlace === place) {
      impressionForm.reset();
      impressionPanel.hidden = true;
    }
    if (landmark === place) {
      archivePlace = place.id;
      archiveKind = "impression";
      filterMap("all");
    }
    const status = byId("impression-status");
    status.textContent = sharedMap ? "شكراً! انضاف شعورك على الخريطة." :
      "شكراً! انضاف شعورك على الخريطة بهالمعاينة وبيظهر بهالمتصفّح.";
    status.hidden = false;
    if (landmark === place && !byId("place").hidden) byId("place-status").scrollIntoView({ block: "nearest" });
    refreshMemoryMap();
  } catch {
    error.textContent = "ما قدرنا نضيف الشعور هلّق. فيك تجرّب مرة تانية.";
    error.hidden = false;
  } finally {
    button.disabled = false;
  }
});

function showSurveyPage(index) {
  surveyPage = index;
  surveyPages.forEach((page, position) => { page.hidden = position !== index; });
  byId("survey-progress").textContent = "القسم " + arabicNumber.format(index + 1) + " من " + arabicNumber.format(surveyPages.length);
  byId("survey-next").hidden = index === surveyPages.length - 1;
  submitButton.hidden = index !== surveyPages.length - 1;
  byId("survey-error").hidden = true;
  showStep("questionnaire");
  surveyPages[index].querySelector("h2").focus({ preventScroll: true });
}

function showThanks(mode) {
  const saved = mode === "saved" || mode === "preview";
  byId("thanks-title").textContent = mode === "saved" ? "تم إرسال مشاركتك بنجاح!" :
    mode === "preview" ? "تمت إضافة مشاركتك بالمعاينة" : "شكراً لاهتمامك بدير القمر";
  const messages = {
    saved: "شكراً لأنك شاركتنا جزءاً من ذاكرتك. بمشاركتك، تساهم في توثيق هوية دير القمر والمحافظة على ذاكرتها الإنسانية والثقافية للأجيال القادمة.",
    preview: "شكراً لمشاركتك. هيدي نسخة معاينة، ومشاركتك بتظهر بالخريطة بهالمتصفّح فقط.",
    visitor: "شكراً لاهتمامك بدير القمر. فيك تكتشف خريطتها الشعورية من خلال حكايات أهلها.",
    declined: "شكراً لوقتك. احترمنا اختيارك وما حفظنا إجاباتك.",
  };
  byId("thanks-message").textContent = messages[mode];
  byId("thanks-english").hidden = !saved;
  byId("thanks-tagline").hidden = !saved;
  showStep("thanks");
}

function validateSurveyPage(page, data) {
  const requirements = {
    1: [["placeLabel", "اكتب اسم المكان أو وصف موقعه."]],
    2: [["story", "اكتب حكايتك مع المكان."]],
    3: [["emotions", "اختَر شعوراً واحداً على الأقل."], ["intensity", "حدّد مدى ارتباطك العاطفي من ١ إلى ٥."]],
    6: [["consent", "اختَر إذا كنت بتوافق على استخدام مشاركتك."]],
  };
  const missing = (requirements[page] ?? []).find(([name]) => !data.get(name)?.trim());
  if (!missing) return true;
  if (page !== surveyPage) showSurveyPage(page);
  const [name, message] = missing;
  const error = byId("survey-error");
  error.textContent = message;
  error.hidden = false;
  surveyForm.querySelector('[name="' + name + '"]').focus();
  return false;
}

byId("survey-prev").addEventListener("click", () => {
  if (surveyPage === 0) showStep("relationship");
  else showSurveyPage(surveyPage - 1);
});
byId("survey-next").addEventListener("click", () => {
  if (validateSurveyPage(surveyPage, new FormData(surveyForm))) showSurveyPage(surveyPage + 1);
});
byId("thanks-map").addEventListener("click", () => {
  filterMap("all");
  if (lastPlace === "custom") {
    archivePlace = "custom";
    archiveKind = "memory";
    landmark = null;
    placeStatus.textContent = "شوارع وأماكن تانية";
    placeStatus.classList.remove("selected");
    updateLandmark();
  } else if (lastPlace) {
    chooseLandmark(LANDMARKS.find(place => place.id === lastPlace));
  }
  showStep("place");
});

function normalizePlace(name) {
  return name.normalize("NFKC").replace(/\s*\(.*?\)\s*$/, "").replace(/[\u0610-\u061a\u064b-\u065f\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا").replace(/[\s،.]+$/g, "").trim();
}

function contributionId() {
  return window.crypto?.randomUUID?.() ?? Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
}

surveyForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (submitButton.disabled || !relationship || EXIT_RELATIONS.has(relationship)) return;
  const fields = new FormData(surveyForm);
  if (surveyPage < surveyPages.length - 1) {
    if (validateSurveyPage(surveyPage, fields)) showSurveyPage(surveyPage + 1);
    return;
  }
  if (fields.get("consent") === "no") {
    surveyForm.reset();
    lastPlace = null;
    showThanks("declined");
    return;
  }
  if (!surveyPages.every((_, page) => validateSurveyPage(page, fields))) return;
  const placeLabel = fields.get("placeLabel").trim();
  const match = LANDMARKS.find(place => normalizePlace(place.name) === normalizePlace(placeLabel));
  const memory = {
    placeId: match?.id ?? "custom", placeLabel: match?.name ?? placeLabel, kind: "memory",
    emotions: fields.getAll("emotions"), intensity: Number(fields.get("intensity")), story: fields.get("story").trim(),
  };
  const answers = {
    age: fields.get("age") ?? "", years: fields.get("years") ?? "", placeType: fields.get("placeType") ?? "",
    reasons: fields.getAll("reasons"), frequency: fields.get("frequency") ?? "", present: fields.getAll("present"),
    future: fields.getAll("future"), decision: fields.get("decision")?.trim() ?? "",
  };
  const payload = { ...memory, relationship, consent: true, answers };
  const signature = JSON.stringify(payload);
  if (retryRequest?.signature !== signature) {
    retryRequest = { id: contributionId(), signature };
  }

  submitButton.disabled = true;
  byId("survey-prev").disabled = true;
  byId("survey-error").hidden = true;
  try {
    if (sharedMap) {
      await callMemoryService("addMapMemory", { ...payload, id: retryRequest.id });
    } else {
      const saved = { ...memory, id: retryRequest.id, status: "published" };
      persistPreview([saved, ...memories.filter(record => record.id !== saved.id)]);
    }
    retryRequest = undefined;
    lastPlace = memory.placeId;
    surveyForm.reset();
    showThanks(sharedMap ? "saved" : "preview");
  } catch {
    const error = byId("survey-error");
    error.textContent = "ما قدرنا نرسل المشاركة. إجاباتك بعدها موجودة، فيك تجرّب مرّة تانية.";
    error.hidden = false;
  } finally {
    submitButton.disabled = false;
    byId("survey-prev").disabled = false;
  }
});

function persistPreview(records) {
  memories = records;
  if (!previewPersistent) return;
  try {
    window.localStorage.setItem(PREVIEW_KEY, JSON.stringify(records));
  } catch {
    previewPersistent = false;
  }
}

if (sharedMap) {
  window.setInterval(() => {
    if (!document.hidden && !byId("place").hidden && !submitButton.disabled) refreshMemoryMap();
  }, 30000);
} else {
  window.addEventListener("storage", event => {
    if (event.key !== PREVIEW_KEY) return;
    memories = readPreviewMemories();
    renderMemoryMap();
  });
}
