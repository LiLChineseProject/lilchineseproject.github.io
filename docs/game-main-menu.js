/* Main game covers plus distinct DLC covers registered by their Ren'Py scripts. */
const GAME_ASSET_BASE_URL = "https://lilchineseproject.github.io/lil-game-assets/";
const GAME_MENU_ASSET_DIR = GAME_ASSET_BASE_URL + "assets/game-menu/";
const GAME_PROFILE_ASSET_DIR = GAME_ASSET_BASE_URL + "assets/game-profiles/";
// Keep original asset IDs stable for saved covers, outfits, and avatars.
// The public asset repository serves their compressed AVIF counterparts.
function gameAssetUrl(source){
  return typeof source === "string" && source.startsWith(GAME_ASSET_BASE_URL + "assets/")
    ? source.replace(/\.(?:png|webp|jpe?g)(?=[?#]|$)/i, ".avif")
    : source;
}
const gameProfileOutfitSelection = Object.create(null);
const gameProfileAvatarSelection = Object.create(null);
const GAME_PROFILE_OUTFIT_STORAGE_KEY = "lil-guide-profile-outfits-v1";
const GAME_PROFILE_AVATAR_STORAGE_KEY = "lil-guide-profile-avatars-v1";
function gameSavedProfileMap(key){
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  } catch(err) { return {}; }
}
function gameProfileAvatarAssetId(source){
  if(typeof source !== "string") return "";
  const match = source.match(/(?:^|\/)(assets\/.+)$/);
  return match ? match[1] : source;
}
function gameRestoreProfileSelections(){
  if(typeof GAME_PROFILE_DATA === "undefined") return;
  const outfits = gameSavedProfileMap(GAME_PROFILE_OUTFIT_STORAGE_KEY);
  const avatars = gameSavedProfileMap(GAME_PROFILE_AVATAR_STORAGE_KEY);
  for(const [name, profile] of Object.entries(GAME_PROFILE_DATA)){
    const outfit = outfits[name];
    if(typeof outfit === "string" && profile.outfits?.some(choice => choice.file === outfit))
      gameProfileOutfitSelection[name] = outfit;
    else if(Number.isInteger(outfit) && profile.outfits?.[outfit])
      gameProfileOutfitSelection[name] = profile.outfits[outfit].file;
    const avatar = avatars[name];
    const index = typeof avatar === "string"
      ? profile.avatars?.findIndex(choice => gameProfileAvatarAssetId(choice.idle) === gameProfileAvatarAssetId(avatar))
      : Number.isInteger(avatar) ? avatar : -1;
    if(index >= 0 && profile.avatars?.[index]) gameProfileAvatarSelection[name] = index;
  }
}
function gameSaveProfileOutfits(){
  try { localStorage.setItem(GAME_PROFILE_OUTFIT_STORAGE_KEY, JSON.stringify(gameProfileOutfitSelection)); } catch(err) {}
}
function gameSaveProfileAvatars(){
  const selected = Object.create(null);
  for(const [name, index] of Object.entries(gameProfileAvatarSelection)){
    const avatar = GAME_PROFILE_DATA[name]?.avatars?.[index];
    if(avatar) selected[name] = gameProfileAvatarAssetId(avatar.idle);
  }
  try { localStorage.setItem(GAME_PROFILE_AVATAR_STORAGE_KEY, JSON.stringify(selected)); } catch(err) {}
}
gameRestoreProfileSelections();
const GAME_MENU_DEFAULT = "main_menusfw.png";
const GAME_MENU_STORAGE_KEY = "lil-guide-menu-image";
const GAME_MENU_LANGUAGE_KEY = "lil-guide-menu-language";
const GAME_MENU_COPY = {
  zh: {
    title: "Lessons in Love · 恋爱课程攻略", nav: "主界面目录",
    guide: "基础指南", finder: "事件查询", rescue: "错过补救", daily: "日常提升",
    about: "关于", other: "中枢", otherPages: "其他页面", picker: "封面", feedback: "反馈", language: "语言",
    close: "关闭", back: "返回", home: "返回主界面", tools: "功能站", music: "音乐播放器", defaultCover: "默认封面", switchTo: "切换为"
  },
  en: {
    title: "Lessons in Love · Guide", nav: "Main menu",
    guide: "Basic Guide", finder: "Event Search", rescue: "Missed Events", daily: "Daily Gains",
    about: "About", other: "Hub", otherPages: "Other Pages", picker: "Switch Cover", feedback: "Feedback", language: "Language",
    close: "Close", back: "Return", home: "Main Menu", tools: "Tools", music: "Music Player", defaultCover: "Default Cover", switchTo: "Switch to"
  }
};
let gameMenuLanguage = "zh";
let gameMenuImageSelection = null;
let gameShowMissedEvents = false;
const gameListScrollPositions = Object.create(null);
const gameLastViewedEvent = Object.create(null);
try { if(localStorage.getItem(GAME_MENU_LANGUAGE_KEY) === "en") gameMenuLanguage = "en"; } catch(err) {}
function gameMenuCopy(){ return GAME_MENU_COPY[gameMenuLanguage]; }
const GAME_MENU_IMAGES = [
  GAME_MENU_DEFAULT,
  "main_menu.png", "main_menu2.png", "main_menuold.png",
  "main_menu3.png", "main_menu4.png", "main_menuapril2023.png",
  "main_menufeb2023.png", "main_menujan2023.png", "main_menujuly2023.png",
  "main_menujune2023.png", "main_menumarch2023.png", "specialmenu.png",
  "main_menuMolly.png", "main_menu1.0.png", "main_menu0.25p1.png",
  "main_menu0.25p2.png", "main_menu0.26p1.png", "main_menu0.26p2.png",
  "main_menu0.26p3.png", "main_menu0.27.png", "main_menu0.28.png",
  "main_menu0.29.png", "main_menu0.30.png", "main_menu0.31.png",
  "main_menu0.32.png", "main_menu0.33.png", "main_menu0.34.png",
  "main_menu0.35.png", "main_menu0.36.png", "main_menu0.37.png",
  "main_menu0.38.png", "main_menu0.39.png", "main_menu0.40.png",
  "main_menu0.41.png", "main_menu0.42.png", "main_menu0.43.png",
  "dlc/main_menuextra1.png", "dlc/main_menudec2022.png",
  "dlc/main_menujan2023.png", "dlc/main_menufeb2023.png",
  "dlc/main_menujuly2023.png",
  "dlc/main_menuyumifanfest25.png", "dlc/main_menunorikofanfest25.png",
  "dlc/main_menutsukasafanfest25.png", "dlc/main_menunaofanfest25.png",
  "dlc/main_menumikufanfest25.png", "dlc/main_menuyasufanfest25.png",
  "dlc/main_menuotohafanfest26.png", "dlc/main_menuwakanafanfest26.png",
  "dlc/main_menusarafanfest26.png", "dlc/main_menuayanefanfest26.png",
  "dlc/main_menuamifanfest26.png"
];

function selectedGameMenuImage(){
  if(GAME_MENU_IMAGES.includes(gameMenuImageSelection)) return gameMenuImageSelection;
  try {
    const saved = localStorage.getItem(GAME_MENU_STORAGE_KEY);
    if(GAME_MENU_IMAGES.includes(saved)) return saved;
  } catch(err) { /* Private browsing can disable storage. */ }
  return GAME_MENU_DEFAULT;
}

function renderHome(){
  const selected = selectedGameMenuImage();
  const t = gameMenuCopy();
  return `<section class="game-main-menu" lang="${gameMenuLanguage}" aria-labelledby="gameMenuTitle">
    <h1 class="game-menu-screen-title" id="gameMenuTitle">${t.title}</h1>
    <img class="game-menu-cover" src="${gameAssetUrl(GAME_MENU_ASSET_DIR + selected)}" alt="" width="1920" height="1080" fetchpriority="high">
    <img class="game-menu-overlay" src="${gameAssetUrl(GAME_MENU_ASSET_DIR + "overlay.png?v=2")}" alt="" width="1920" height="1080">
    <nav class="game-menu-nav" aria-label="${t.nav}">
      <div class="game-menu-vbox">
        <a class="game-menu-link" href="#guide">${t.guide}</a>
        <a class="game-menu-link" href="#about">${t.about}</a>
        <a class="game-menu-link" href="#feedback">${t.feedback}</a>
        <a class="game-menu-link" href="tools/">${t.other}</a>
        <a class="game-menu-link" href="#finder">${t.finder}</a>
        <a class="game-menu-link" href="#other-pages">${t.otherPages}</a>
        <a class="game-menu-link" href="#picker">${t.picker}</a>
        <button class="game-menu-link" type="button" data-home-action="language" aria-label="${gameMenuLanguage === "zh" ? "切换为英文" : "Switch to Chinese"}">${t.language}</button>
      </div>
    </nav>
  </section>`;
}

function gameMenuImageChoices(){
  const selected = selectedGameMenuImage();
  const t = gameMenuCopy();
  return GAME_MENU_IMAGES.map((file, index) => {
    const name = file.replace(/^dlc\//, "DLC ").replace(/\.png$/i, "");
    return `<button class="game-menu-image-choice${file === selected ? " selected" : ""}" type="button" data-menu-image="${file}" aria-label="${index === 0 ? t.defaultCover : t.switchTo + " " + name}" aria-pressed="${file === selected}">
      <img src="${gameAssetUrl(GAME_MENU_ASSET_DIR + file)}" alt="" loading="lazy" decoding="async" width="1920" height="1080">
    </button>`;
  }).join("");
}

function renderGameFinderChoice(){
  const entries = [
    {href:"#finder/full/menu", image:"full.png", hover:"full-hover.png", label:gameMenuLanguage === "zh" ? "列表查询" : "Browse Lists"},
    {href:"#finder/input", image:"spoiler-safe.png", hover:"spoiler-safe-hover.png", label:gameMenuLanguage === "zh" ? "输入查询" : "Search by Name"}
  ];
  return `<div class="finder-mode-grid" aria-label="${gameMenuCopy().finder}">${entries.map(entry => `
    <a class="finder-mode-card" href="${entry.href}" data-finder-mode="${entry.image}">
      <span class="finder-mode-art">
        <img src="${gameAssetUrl(GAME_ASSET_BASE_URL + "assets/finder-modes/" + entry.image)}" alt="" width="379" height="518" decoding="async">
        <img class="finder-mode-hover" src="${gameAssetUrl(GAME_ASSET_BASE_URL + "assets/finder-modes/" + entry.hover)}" alt="" width="379" height="518" decoding="async">
      </span>
      <span class="finder-mode-label" lang="${gameMenuLanguage}">${entry.label}</span>
    </a>`).join("")}</div>`;
}

function gameInputResults(query){
  const text = String(query || "").trim();
  if(!text) return `<p class="game-input-empty">输入编号、中文名、英文名或事件代码</p>`;
  const hits = finderHits(text).map(({e}) => ({event:e, href:gameEventHrefForKey(e.no)})).filter(hit => hit.href);
  if(!hits.length) return `<p class="game-input-empty">没有匹配的事件</p>`;
  return `<div class="game-input-count" role="status">找到 ${hits.length}${hits.length === 40 ? " 条结果（最多显示 40 条）" : " 条结果"}</div>
    <ol class="game-input-results">${hits.map(({event, href}) => `<li><a href="${href}?via=input&q=${encodeURIComponent(text)}">
      <span class="game-input-result-no">${esc(event.no)}</span>
      <span class="game-input-result-arrow" aria-hidden="true">查看 →</span>
    </a></li>`).join("")}</ol>`;
}

function renderGameInputSearch(query = ""){
  const value = String(query || "");
  return `<section class="game-input-search" aria-label="输入查询">
    <div class="game-input-heading">
      <h2>事件查询器</h2>
      <p>输入事件编号、名称或事件代码，直接跳到它的触发条件。</p>
    </div>
    <label class="game-input-label" for="gameInputQuery">搜索事件</label>
    <input id="gameInputQuery" class="game-input-field" type="search" value="${escAttr(value)}" placeholder="例如：第四章主线43、Miku个人线33、yumidorm20" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">
    <div class="game-input-results-wrap" aria-live="polite">${gameInputResults(value)}</div>
  </section>`;
}

function bindGameInputSearch(){
  const input = document.querySelector("#gameInputQuery");
  if(!input) return;
  input.addEventListener("input", () => {
    const results = document.querySelector(".game-input-results-wrap");
    if(results) results.innerHTML = gameInputResults(input.value);
    const hash = input.value ? `#finder/input?q=${encodeURIComponent(input.value)}` : "#finder/input";
    history.replaceState(null, "", hash);
  });
}

function renderGameFinderFullMenu(){
  const entries = [
    {key:"main", image:"mainview", label:gameMenuLanguage === "zh" ? "主线事件" : "Main Events"},
    {key:"characters", image:"charaview", label:gameMenuLanguage === "zh" ? "角色事件" : "Character Events"},
    {key:"happy", image:"happyview", label:gameMenuLanguage === "zh" ? "快乐事件" : "Happy Scenes"}
  ];
  return `<div class="finder-full-grid" aria-label="${gameMenuLanguage === "zh" ? "列表查询事件分类" : "Event list categories"}">${entries.map(entry => `
    <a class="finder-full-button" href="#finder/full/${entry.key}" aria-label="${entry.label}">
      <img src="${gameAssetUrl(GAME_ASSET_BASE_URL + "assets/finder-full-menu/" + entry.image + "1.png")}" alt="" width="1300" height="250" decoding="async">
      <img class="finder-full-hover" src="${gameAssetUrl(GAME_ASSET_BASE_URL + "assets/finder-full-menu/" + entry.image + "2.png")}" alt="" width="1300" height="250" decoding="async">
    </a>`).join("")}</div>`;
}

function gameTrackerImageLink(href, idle, hover, label, width, height){
  const tag = href ? "a" : "span";
  const target = href ? ` href="${href}"` : ' role="img"';
  return `<${tag} class="game-tracker-image-link"${target} aria-label="${label}">
    <img src="${gameAssetUrl(GAME_ASSET_BASE_URL + "assets/finder-tracker/" + idle)}" alt="" width="${width}" height="${height}" decoding="async">
    ${hover ? `<img class="game-tracker-image-hover" src="${gameAssetUrl(GAME_ASSET_BASE_URL + "assets/finder-tracker/" + hover)}" alt="" width="${width}" height="${height}" decoding="async">` : ""}
  </${tag}>`;
}

function renderGameTrackerChapters(){
  const chapters = [1, 2, 3, 4].map(number => gameTrackerImageLink(
    `#finder/full/main/${number}`, `chap${number}idle.png`, `chap${number}hover.png`,
    gameMenuLanguage === "zh" ? `第${number}章` : `Chapter ${number}`, 330, 367
  ));
  const locked = gameTrackerImageLink("", "chaplocked.png", "", gameMenuLanguage === "zh" ? "尚未开放" : "Locked", 330, 367);
  return `<div class="game-tracker-chapter-grid" role="group" aria-label="${gameMenuLanguage === "zh" ? "选择主线章节" : "Choose a chapter"}">${chapters.join("")}${locked}${locked}</div>`;
}

function renderGameTrackerCharacters(){
  const groups = [
    {key:"main", image:"maincharaview", label:gameMenuLanguage === "zh" ? "主要女孩" : "Main Girls"},
    {key:"side", image:"sidecharaview", label:gameMenuLanguage === "zh" ? "次要女孩" : "Side Girls"}
  ];
  return `<div class="game-tracker-character-grid" role="group" aria-label="${gameMenuLanguage === "zh" ? "选择角色分类" : "Choose character group"}">${groups.map(group =>
    gameTrackerImageLink(`#finder/full/characters/${group.key}`, `${group.image}1.png`, `${group.image}2.png`, group.label, 650, 750)
  ).join("")}</div>`;
}

function renderGameTrackerPortraits(group){
  const names = GAME_TRACKER_DATA[group === "main" ? "mainCharacters" : "sideCharacters"];
  return `<div class="game-tracker-portrait-grid" role="group" aria-label="${group === "main" ? "主要女孩" : "次要女孩"}">${names.map(name => {
    const label = name.charAt(0).toUpperCase() + name.slice(1);
    const avatars = GAME_PROFILE_DATA[name]?.avatars;
    const avatar = avatars?.[gameProfileAvatarSelection[name] || 0] || avatars?.[0];
    const idle = avatar?.idle || `${GAME_ASSET_BASE_URL}assets/finder-tracker/${name}thumb1.png`;
    const hover = avatar?.hover || `${GAME_ASSET_BASE_URL}assets/finder-tracker/${name}thumb2.png`;
    return `<a class="game-tracker-image-link game-tracker-portrait" href="#finder/full/characters/${group}/${name}" aria-label="${label} 个人资料">
      <img src="${gameAssetUrl(idle)}" alt="" width="190" height="190" loading="lazy" decoding="async">
      <img class="game-tracker-image-hover" src="${gameAssetUrl(hover)}" alt="" width="190" height="190" loading="lazy" decoding="async">
    </a>`;
  }).join("")}</div>`;
}

function renderGameCharacterProfile(name){
  const profile = GAME_PROFILE_DATA[name];
  if(!profile) return "";
  const label = name.charAt(0).toUpperCase() + name.slice(1);
  const selected = gameProfileOutfitSelection[name] || profile.background;
  const current = profile.outfits.find(outfit => outfit.file === selected);
  const avatarChoices = profile.avatars || [];
  const currentAvatar = avatarChoices[gameProfileAvatarSelection[name] || 0] || avatarChoices[0];
  const matte = current?.matte ?? 229;
  const buttonLayout = GAME_PROFILE_DATA.tsubasa.outfitControl;
  const outfitX = buttonLayout.xalign * 100;
  const outfitY = buttonLayout.yalign * 100;
  const outfitFont = buttonLayout.fontSize / 19.2;
  const eventIdle = gameAssetUrl(GAME_PROFILE_ASSET_DIR + profile.events.idle);
  const eventHover = gameAssetUrl(GAME_PROFILE_ASSET_DIR + profile.events.hover);
  const genericIdle = gameAssetUrl(GAME_PROFILE_ASSET_DIR + profile.generic.idle);
  const genericHover = gameAssetUrl(GAME_PROFILE_ASSET_DIR + profile.generic.hover);
  const phone = DATA.contacts.find(contact => contact.name.toLowerCase() === name)?.cond || "暂无记录";
  const invite = DATA.invites.find(entry => entry.name.toLowerCase() === name)?.cond || "暂无记录";
  const messages = typeof GAME_PHONE_DATA !== "undefined" ? GAME_PHONE_DATA[name] || [] : [];
  return `<section class="game-character-profile" data-profile="${name}" lang="${gameMenuLanguage}" style="--profile-accent:${profile.accent};--profile-matte:rgb(${matte} ${matte} ${matte});--outfit-left:${outfitX}%;--outfit-shift:-${outfitX}%;--outfit-top:${outfitY}%;--outfit-rise:-${outfitY}%;--outfit-font:${outfitFont}cqw" aria-label="${label} 个人资料">
    <img class="game-profile-background" src="${gameAssetUrl(GAME_PROFILE_ASSET_DIR + selected)}" alt="" width="1920" height="1080" fetchpriority="high">
    <div class="game-profile-sidebar-matte" aria-hidden="true"></div>
    <div class="game-profile-replay-cutout" aria-hidden="true"></div>
    <div class="game-profile-controls">
      <button class="game-profile-outfit" type="button" data-profile-outfit="${name}" aria-label="更改个人资料服装，当前 ${escAttr(current?.label || "默认")}">更改个人资料服装</button>
      ${avatarChoices.length > 1 ? `<button class="game-profile-avatar-toggle" type="button" data-profile-avatar="${name}" aria-label="更改头像"><span>更改头像</span><img src="${gameAssetUrl(currentAvatar.idle)}" alt="" width="190" height="190" decoding="async"></button>` : ""}
    </div>
    ${gameFinderNav("characters", "game-profile-navigation")}
    <nav class="game-profile-bottom-nav" aria-label="返回与语言">
      <button class="game-profile-language game-menu-link" type="button" data-home-action="language" aria-label="${gameMenuLanguage === "zh" ? "切换为英文" : "Switch to Chinese"}">${gameMenuCopy().language}</button>
      <a class="game-profile-home game-menu-link" href="#home">${gameMenuCopy().home}</a>
      <a class="game-profile-return game-menu-link" href="#finder/full/characters/${profile.group}">${gameMenuLanguage === "zh" ? (profile.group === "main" ? "返回主要女孩" : "返回次要女孩") : (profile.group === "main" ? "Back to Main Girls" : "Back to Side Girls")}</a>
    </nav>
    <div class="game-profile-facts" aria-label="${label} 基本资料">
      <span>Height: ${esc(profile.height)}</span><span>Birthday: ${esc(profile.birthday)}</span>
      <span class="game-profile-fact-space" aria-hidden="true"></span>
      <span class="game-profile-fact-space" aria-hidden="true"></span>
      <span class="game-profile-fact-space" aria-hidden="true"></span>
      <span class="game-profile-fact-space" aria-hidden="true"></span>
      <span class="game-profile-fact-space" aria-hidden="true"></span>
    </div>
    <div class="game-profile-contact-row" aria-label="${label} 联系方式与短信">
      <div class="game-profile-contact-block"><span>电话获取</span><p>${linkifyGuide(phone)}</p></div>
      <div class="game-profile-contact-block"><span>邀请条件</span><p>${linkifyGuide(invite)}</p></div>
      ${messages.length ? `<a class="game-profile-phone-entry" href="#finder/full/characters/${profile.group}/${name}/messages" aria-label="查看 ${label} 的 ${messages.length} 条短信获取方式"><img src="${gameAssetUrl(GAME_ASSET_BASE_URL + "assets/game-phone/phonenotif.png")}" alt="" width="116" height="206"><span>${messages.length} 条短信</span></a>` : `<div class="game-profile-phone-empty" aria-label="暂无短信记录"><img src="${gameAssetUrl(GAME_ASSET_BASE_URL + "assets/game-phone/phoneblank.png")}" alt="" width="116" height="206"></div>`}
    </div>
    <a class="game-profile-entry game-profile-events" href="#finder/full/characters/${profile.group}/${name}/events" aria-label="查看 ${label} 事件列表">
      <img src="${eventIdle}" alt="" width="355" height="200" decoding="async">
      <img class="game-profile-entry-hover" src="${eventHover}" alt="" width="355" height="200" decoding="async">
    </a>
    <img class="game-profile-generic-heading" src="${gameAssetUrl(GAME_PROFILE_ASSET_DIR + profile.generic.heading)}" alt="" aria-hidden="true" width="355" height="108" decoding="async">
    <a class="game-profile-entry game-profile-generic" href="#finder/full/characters/${profile.group}/${name}/daily" aria-label="查看 ${label} 的日常提升">
      <img src="${genericIdle}" alt="" width="355" height="200" decoding="async">
      <img class="game-profile-entry-hover" src="${genericHover}" alt="" width="355" height="200" decoding="async">
    </a>
  </section>`;
}

function renderGameCharacterDaily(name){
  const label = name.charAt(0).toUpperCase() + name.slice(1);
  const daily = DATA.daily[label] || {love:[], lust:[]};
  const chapters = DATA.daily_ch?.[label] || null;
  const emo = chapters?.emo || [];
  return `<section class="game-daily-detail" aria-label="${escAttr(label)} 日常提升">
    <header class="game-daily-heading"><span>GENERIC · ${esc(label)}</span><h2>好感与欲望</h2></header>
    <div class="game-daily-columns">
      <div class="game-daily-column"><h3>好感提升</h3>${dailyChItem(chapters?.love, daily.love, chapters?.notes, null, null, true)}</div>
      <div class="game-daily-column"><h3>欲望提升</h3>${dailyChItem(chapters?.lust, daily.lust, chapters?.notes, null, null, true)}</div>
    </div>
    ${emo.length ? `<aside class="game-daily-notice"><h3>注意</h3>${emo.map(note => `<p>${linkifyGuide(note)}</p>`).join("")}</aside>` : ""}
  </section>`;
}

function gameEventListPath(context){
  if(context.section === "main") return `#finder/full/main/${context.chapter}`;
  if(context.section === "happy") return "#finder/full/happy";
  return `#finder/full/characters/${context.group}/${context.name}/events`;
}

function gameEventContext(view){
  let row;
  let key;
  if(view.section === "main"){
    row = GAME_TRACKER_DATA[`MAIN_EVENTSCH${view.chapter}`]?.find(item => item.no === view.no);
    key = `${["第一章", "第二章", "第三章", "第四章"][view.chapter - 1]}主线${view.no}`;
  } else if(view.section === "happy"){
    row = GAME_TRACKER_DATA.SECRET_EVENTS?.find(item => item.no === view.no);
    key = `快乐事件${view.no}`;
  } else {
    row = GAME_CHARACTER_EVENTS[view.name]?.find(item => item.no === view.no);
    key = `${view.name.charAt(0).toUpperCase() + view.name.slice(1)}个人线${view.no}`;
  }
  return {row, guide:EV_BY_NO[key], key, listPath:gameEventListPath(view)};
}

function gameEventRows(view){
  if(view.section === "main") return GAME_TRACKER_DATA[`MAIN_EVENTSCH${view.chapter}`] || [];
  if(view.section === "happy") return GAME_TRACKER_DATA.SECRET_EVENTS || [];
  return (GAME_CHARACTER_EVENTS[view.name] || []).filter(row => !row.divider);
}

function gameEventDetailHref(view, row){
  const kind = gameShowMissedEvents && row.missFlag && (row.missTitle || row.missEn) ? "missed" : "event";
  return `${gameEventListPath(view)}/${kind}/${row.no}${gameInputReturnSuffix(view)}`;
}

function gameInputReturnSuffix(view){
  return view.inputQuery === undefined ? "" : `?via=input&q=${encodeURIComponent(view.inputQuery)}`;
}

function gameEventPager(view){
  const rows = gameEventRows(view);
  const index = rows.findIndex(row => row.no === view.no);
  if(index < 0) return "";
  const previous = rows[index - 1];
  const next = rows[index + 1];
  const zh = gameMenuLanguage === "zh";
  const link = (row, label, side) => row
    ? `<a class="game-event-pager-${side}" href="${gameEventDetailHref(view, row)}" aria-label="${label}：${row.no}">${label}</a>`
    : `<span class="game-event-pager-disabled" aria-disabled="true">${label}</span>`;
  return `<nav class="game-event-pager" aria-label="${zh ? "相邻事件" : "Adjacent events"}">
    ${link(previous, zh ? "上个事件" : "Previous Event", "previous")}
    ${link(next, zh ? "下个事件" : "Next Event", "next")}
  </nav>`;
}

function gameEventToolbar(){
  const label = gameMenuLanguage === "zh" ? "显示可错过事件" : "Show missable events";
  return `<div class="game-tracker-toolbar"><button class="game-tracker-miss-toggle" type="button" data-game-missed-toggle aria-pressed="${gameShowMissedEvents}">${label}</button></div>`;
}

function renderGameEventRow(row, context){
  const localized = gameMenuLanguage === "zh" && row.zh;
  const title = localized ? row.zh : row.en;
  const sourceMissTitle = row.missTitle || row.missEn;
  const translatedMissTitle = gameMenuLanguage === "zh" && typeof GAME_MISSED_TITLES !== "undefined"
    ? GAME_MISSED_TITLES[row.label] : null;
  const missTitle = translatedMissTitle || sourceMissTitle;
  const missed = gameShowMissedEvents && row.missFlag && missTitle;
  const status = missed
    ? `${row.no}. ${missTitle}，查看错过补救`
    : `${row.no}. ${title}，查看触发条件`;
  const eventType = row.etype === "lust" || row.etype === "inviteover" ? row.etype : "normal";
  const href = `${gameEventListPath(context)}/${missed ? "missed" : "event"}/${row.no}`;
  const current = gameLastViewedEvent[gameEventListPath(context)] === row.no;
  return `<li class="game-tracker-event-${eventType}${missed ? " game-tracker-event-missed" : ""}${current ? " game-tracker-event-current" : ""}" lang="${missed && !translatedMissTitle || !missed && !localized ? "en" : "zh"}">
    <a class="game-tracker-event-link" href="${href}" aria-label="${escAttr(status)}">
      <span class="game-tracker-event-no" aria-hidden="true">${row.no}.</span>
      ${missed ? `<span class="game-tracker-event-missed-title" aria-hidden="true">${esc(missTitle)}</span>` : `<span class="game-tracker-event-titles" aria-hidden="true">
        <span class="game-tracker-event-idle">${esc(title)}</span>
        <span class="game-tracker-event-done">${esc(title)} <b>✓</b></span>
      </span>`}
    </a>
  </li>`;
}

function renderGameTrackerEventList(chapter){
  const key = chapter ? `MAIN_EVENTSCH${chapter}` : "SECRET_EVENTS";
  const title = chapter ? `Chapter ${chapter}` : "HAPPY SCENES";
  const rows = GAME_TRACKER_DATA[key];
  const context = chapter ? {section:"main", chapter} : {section:"happy"};
  return `<section class="game-tracker-event-list" aria-label="${chapter ? `Chapter ${chapter}` : "Happy Scenes"}">
    <div class="game-tracker-event-list-head"><h2>${title}</h2>${gameEventToolbar()}</div>
    <ol>${rows.map(row => renderGameEventRow(row, context)).join("")}</ol>
  </section>`;
}

function renderGameCharacterEventList(name){
  const rows = typeof GAME_CHARACTER_EVENTS === "undefined" ? [] : GAME_CHARACTER_EVENTS[name] || [];
  const label = name.charAt(0).toUpperCase() + name.slice(1);
  const meta = typeof GAME_CHARACTER_EVENT_META === "undefined" ? null : GAME_CHARACTER_EVENT_META[name];
  const fullName = meta?.name || CHAR_FULL[label] || CHAR_FULL[label.toUpperCase()] || label;
  const accent = meta?.color || GAME_PROFILE_DATA[name]?.accent || "#cc0066";
  const rgb = /^#([0-9a-f]{6})$/i.exec(accent);
  const lightAccent = rgb && [0, 2, 4].reduce((sum, offset, i) => sum + parseInt(rgb[1].slice(offset, offset + 2), 16) * [0.2126, 0.7152, 0.0722][i], 0) > 170;
  return `<section class="game-tracker-event-list game-character-event-list${lightAccent ? " game-character-event-light" : ""}" style="--character-accent:${accent}" aria-label="${escAttr(label)} 事件列表">
    <div class="game-tracker-event-list-head"><h2>${esc(fullName)}</h2>${gameEventToolbar()}</div>
    <ol>${rows.map(row => {
      if(row.divider) return `<li class="game-character-event-divider" aria-hidden="true">-----------------------------------------------------------</li>`;
      return renderGameEventRow(row, {section:"character", group:meta?.group || GAME_PROFILE_DATA[name]?.group, name});
    }).join("")}</ol>
  </section>`;
}

function gameEventHrefForKey(key){
  const main = String(key).match(/^第([一二三四])章主线(\d+)$/);
  if(main) return `#finder/full/main/${"一二三四".indexOf(main[1]) + 1}/event/${Number(main[2])}`;
  const happy = String(key).match(/^快乐事件(\d+)$/);
  if(happy) return `#finder/full/happy/event/${Number(happy[1])}`;
  const character = String(key).match(/^([A-Za-z]+)个人线(\d+)$/);
  if(character){
    const name = character[1].toLowerCase();
    const group = GAME_PROFILE_DATA[name]?.group;
    if(group) return `#finder/full/characters/${group}/${name}/events/event/${Number(character[2])}`;
  }
  return null;
}

function gameRewriteEventLinks(root){
  root.querySelectorAll(".ev-link[data-key]").forEach(link => {
    const href = gameEventHrefForKey(link.dataset.key);
    if(!href) return;
    link.href = href;
    link.classList.remove("ev-link");
    link.classList.add("game-event-ref-link");
    link.removeAttribute("data-key");
  });
}

function renderGameEventDetail(view){
  const {row, guide, key, listPath} = gameEventContext(view);
  if(!row || !guide) return `<article class="game-event-detail"><h2>未找到事件</h2></article>`;
  gameLastViewedEvent[listPath] = view.no;
  const img = key === "第一章主线91" ? IMG.misc.ch1_event
    : key === "快乐事件17" ? IMG.misc.happy_event : undefined;
  const template = document.createElement("template");
  template.innerHTML = evCard(guide, {forceReveal:true, img});
  gameRewriteEventLinks(template.content);
  if(row.missFlag && (row.missTitle || row.missEn)){
    const href = `${listPath}/missed/${view.no}${gameInputReturnSuffix(view)}`;
    const badge = template.content.querySelector(".chip.miss-chip, .chip.miss");
    const link = document.createElement("a");
    link.className = "chip miss-chip";
    link.href = href;
    link.innerHTML = '<i class="fic fic-triangle-exclamation"></i> 可错过';
    link.title = "查看本事件的错过补救";
    if(badge) badge.replaceWith(link);
    else template.content.querySelector(".ev-meta")?.prepend(link);
  }
  return `<div class="game-event-card-view">${gameEventPager(view)}${template.innerHTML}</div>`;
}

const GAME_SOURCE_ONLY_RESCUES = {
  "Futaba个人线14": {
    reason:"源码的错过条件是 library25=True 且 bookdate=False。正常流程会在设置 library25 前先设置 bookdate=True，因此通常不会自然进入此错过状态。",
    advice:"如果存档修改导致此状态，可先恢复 bookdate=True，再满足好感至少 25、周末晚上、事件尚未完成等条件，前往 Futaba 宿舍尝试触发。若只需恢复事件列表的完成标记，可设置 futabadorm25=True。",
    code:"bookdate=True、futabadorm25=True"
  },
  "Karin个人线17": {
    reason:"进入海滩分支时，如果 Haruka个人线26（harukaspring6）尚未完成，源码会设置 beachsevenkarin1miss=True 并跳过此事件。",
    advice:"要让事件按正常路线发生，需要在进入该分支之前完成 Haruka个人线26。若已跳过，设置下面的变量可恢复列表状态，但不会自动重演被跳过的剧情。",
    code:"beachsevenkarin1=True、beachsevenkarin1miss=False"
  }
};

function renderGameMissedDetail(view){
  const {row, guide, key, listPath} = gameEventContext(view);
  const sourceMissTitle = row?.missTitle || row?.missEn;
  const translatedMissTitle = gameMenuLanguage === "zh" && typeof GAME_MISSED_TITLES !== "undefined"
    ? GAME_MISSED_TITLES[row?.label] : null;
  const missTitle = translatedMissTitle || sourceMissTitle;
  if(!row || !guide || !missTitle) return `<article class="game-event-detail"><h2>未找到错过事件</h2></article>`;
  gameLastViewedEvent[listPath] = view.no;
  const rescue = guide.rescueNo ? DATA.rescue.find(entry => entry.no === guide.rescueNo) : null;
  const sourceOnly = GAME_SOURCE_ONLY_RESCUES[key];
  const reason = rescue?.reason || sourceOnly?.reason || "攻略书未列错过条件。";
  const code = rescue?.code || sourceOnly?.code || "";
  const label = rescue?.label || row.label;
  const template = document.createElement("template");
  template.innerHTML = `<div class="rescue-row" aria-label="${escAttr(key)} 错过补救：${escAttr(missTitle)}">
    <div class="rr-title">
      <a class="r-id game-event-ref-link" href="${listPath}/event/${view.no}${gameInputReturnSuffix(view)}" title="查看原事件">${esc(key)}</a>
      <span class="r-name" lang="en">${esc(guide.en)}</span>
      <span class="r-zh" lang="zh">${esc(guide.zh)}</span>
      ${label ? `<span class="chip label"><i class="fic fic-play"></i> ${esc(label)}</span>` : ""}
    </div>
    ${code ? `<div class="rr-code">${codeSegs(code)}</div>` : ""}
    <div class="r-reason">错过原因：${linkifyGuide(reason)}</div>
    ${sourceOnly?.advice ? `<div class="r-reason">补救说明：${linkifyGuide(sourceOnly.advice)}</div>` : ""}
  </div>`;
  gameRewriteEventLinks(template.content);
  return `<div class="game-event-card-view game-rescue-card-view">${template.innerHTML}</div>`;
}

function restoreGameListScroll(view, element){
  const isList = ["finderMainList", "finderHappyList", "finderCharacterEvents"].includes(view.type);
  if(!isList){ element.scrollTop = 0; return; }
  const saved = gameListScrollPositions[location.hash];
  if(saved !== undefined){ element.scrollTop = saved; return; }
  const current = element.querySelector(".game-tracker-event-current");
  if(!current){ element.scrollTop = 0; return; }
  const area = element.getBoundingClientRect();
  const row = current.getBoundingClientRect();
  element.scrollTop = Math.max(0, row.top - area.top + element.scrollTop - (element.clientHeight - row.height) / 2);
}

function gamePageTitle(view){
  const t = gameMenuCopy();
  if((view.type === "finderEventDetail" || view.type === "finderMissedDetail") && view.inputQuery !== undefined)
    return gameMenuLanguage === "zh" ? "输入查询" : "Search by Name";
  const titles = {
    guide: t.guide, finder: t.finder, finderChoice: t.finder,
    finderInput: gameMenuLanguage === "zh" ? "输入查询" : "Search by Name",
    finderFullMenu: gameMenuLanguage === "zh" ? "列表查询" : "Browse Events",
    finderMainHub: gameMenuLanguage === "zh" ? "主线" : "Main Story",
    finderMainList: gameMenuLanguage === "zh"
      ? ["第一章", "第二章", "第三章", "第四章"][view.chapter - 1]
      : `Chapter ${view.chapter}`,
    finderHappyList: gameMenuLanguage === "zh" ? "快乐事件" : "Happy Scenes",
    finderCharacterHub: gameMenuLanguage === "zh" ? "角色事件" : "Characters",
    finderPortraits: gameMenuLanguage === "zh" ? (view.group === "main" ? "主要女孩" : "次要女孩") : (view.group === "main" ? "Main Girls" : "Side Girls"),
    finderCharacterEvents: view.name ? `${view.name.charAt(0).toUpperCase() + view.name.slice(1)}${gameMenuLanguage === "zh" ? "事件" : " Events"}` : "",
    gamePhoneMessages: view.name ? `${view.name.charAt(0).toUpperCase() + view.name.slice(1)}${gameMenuLanguage === "zh" ? "短信" : " Messages"}` : "",
    gamePhoneMethod: gameMenuLanguage === "zh" ? "短信获取" : "Message Unlock",
    finderEventDetail: gameMenuLanguage === "zh" ? "事件详情" : "Event Details",
    finderMissedDetail: gameMenuLanguage === "zh" ? "错过补救" : "Missed Event",
    event: t.finder, rescue: t.rescue,
    daily: t.daily, gameDailyDetail: view.name ? `${view.name.charAt(0).toUpperCase() + view.name.slice(1)} 日常提升` : t.daily,
    about: t.about, other: t.other, otherPages: t.otherPages, picker: t.picker,
    feedback: t.feedback, ch1: "第一章", ch2: "第二章", ch3: "第三章",
    ch4: "第四章", happy: "快乐事件", routes: "角色路线", route: view.name,
    contacts: "联系方式", console: "控制台", easter: "彩蛋", gallery: "角色图鉴",
    updates: "版本更新", howto: "使用指南", search: "搜索结果"
  };
  return titles[view.type] || t.guide;
}

function gamePageNav(active, className = "game-page-nav", includeLanguage = false){
  const t = gameMenuCopy();
  const links = [
    ["guide", t.guide], ["about", t.about], ["feedback", t.feedback],
    ["other", t.other, "tools/"], ["finder", t.finder], ["otherPages", t.otherPages, "#other-pages"],
    ["picker", t.picker]
  ];
  return `<nav class="${className}" aria-label="${t.nav}"><div class="game-menu-vbox">
    ${links.map(([key, label, href]) => `<a class="game-menu-link${active === key ? " game-menu-current" : ""}" href="${href || `#${key}`}"${active === key ? ' aria-current="page"' : ""}>${label}</a>`).join("")}
    ${includeLanguage ? `<button class="game-menu-link" type="button" data-home-action="language" aria-label="${gameMenuLanguage === "zh" ? "切换为英文" : "Switch to Chinese"}">${t.language}</button>` : ""}
  </div></nav>`;
}

function gameFinderMenu(links, active, className, label, rosterGroup = ""){
  return `<nav class="${className}${rosterGroup ? " game-finder-roster" : ""}"${rosterGroup ? ` data-roster-group="${rosterGroup}"` : ""} aria-label="${label}"><div class="game-menu-vbox">
    ${links.map(([key, text, href]) => `<a class="game-menu-link${active === key ? " game-menu-current" : ""}" href="${href}"${active === key ? ' aria-current="page"' : ""}>${text}</a>`).join("")}
  </div></nav>`;
}

function gameFinderNav(active, className = "game-page-nav"){
  const links = gameMenuLanguage === "zh" ? [
    ["main", "主线", "#finder/full/main"],
    ["characters", "角色事件", "#finder/full/characters"],
    ["happy", "快乐事件", "#finder/full/happy"]
  ] : [
    ["main", "Main Story", "#finder/full/main"],
    ["characters", "Character Events", "#finder/full/characters"],
    ["happy", "Happy Scenes", "#finder/full/happy"]
  ];
  return gameFinderMenu(links, active, className, gameMenuLanguage === "zh" ? "列表查询目录" : "Event list menu");
}

function gameFinderActive(view){
  if(view.section === "main" || ["finderMainHub", "finderMainList"].includes(view.type)) return "main";
  if(view.section === "happy" || view.type === "finderHappyList") return "happy";
  if(view.section === "character" || ["finderCharacterHub", "finderPortraits", "finderCharacterEvents", "gameProfile", "gameDailyDetail", "gamePhoneMessages", "gamePhoneMethod"].includes(view.type)) return "characters";
  return null;
}

function gameEventReturnLabel(view){
  const zh = gameMenuLanguage === "zh";
  if(view.section === "main") return zh ? `返回第${["一", "二", "三", "四"][view.chapter - 1]}章主线` : `Back to Chapter ${view.chapter} Story`;
  if(view.section === "happy") return zh ? "返回快乐事件" : "Back to Happy Scenes";
  const name = view.name.charAt(0).toUpperCase() + view.name.slice(1);
  return zh ? `返回${name}个人线` : `Back to ${name} Route`;
}

function gameFinderSubNav(view, className = "game-page-nav"){
  const zh = gameMenuLanguage === "zh";
  let links;
  let active = null;
  let rosterGroup = "";
  if(view.type === "finderMainHub" || view.type === "finderMainList"){
    links = [1, 2, 3, 4].map(number => [
      `chapter${number}`, zh ? ["第一章", "第二章", "第三章", "第四章"][number - 1] : `Chapter ${number}`,
      `#finder/full/main/${number}`
    ]);
    if(view.type === "finderMainList") active = `chapter${view.chapter}`;
  } else if(view.type === "finderCharacterHub"){
    links = [
      ["main", zh ? "主要女孩" : "Main Girls", "#finder/full/characters/main"],
      ["side", zh ? "次要女孩" : "Side Girls", "#finder/full/characters/side"]];
  } else if(view.type === "finderPortraits"){
    links = [
      ["main", zh ? "主要女孩" : "Main Girls", "#finder/full/characters/main"],
      ["side", zh ? "次要女孩" : "Side Girls", "#finder/full/characters/side"]];
    active = view.group;
  } else if(view.type === "gameProfile"){
    rosterGroup = view.group;
    const names = GAME_TRACKER_DATA[view.group === "main" ? "mainCharacters" : "sideCharacters"];
    links = names.map(name => [
      name, name.charAt(0).toUpperCase() + name.slice(1),
      `#finder/full/characters/${view.group}/${name}`
    ]);
    active = view.name;
  } else {
    return "";
  }
  return gameFinderMenu(links, active, className, zh ? "事件分类目录" : "Event section menu", rosterGroup);
}

function gamePageBack(view){
  const zh = gameMenuLanguage === "zh";
  const back = (href, chinese, english) => ({href, label: zh ? `返回${chinese}` : `Back to ${english}`});
  const name = view.name ? view.name.charAt(0).toUpperCase() + view.name.slice(1) : "";
  const profile = `#finder/full/characters/${view.group}/${view.name}`;
  if(view.type === "finderEventDetail" || view.type === "finderMissedDetail"){
    if(view.phoneOrigin && GAME_PROFILE_DATA[view.phoneOrigin]){
      const origin = GAME_PROFILE_DATA[view.phoneOrigin];
      return back(`#finder/full/characters/${origin.group}/${view.phoneOrigin}`, "个人信息", "Profile");
    }
    if(view.inputQuery !== undefined) return back(`#finder/input?q=${encodeURIComponent(view.inputQuery)}`, "查询", "Search");
    return {href:gameEventListPath(view), label:gameEventReturnLabel(view)};
  }
  if(view.type === "gamePhoneMethod") return back(`${profile}/messages`, `${name}短信`, `${name} Messages`);
  if(view.type === "gamePhoneMessages" || view.type === "gameDailyDetail" || view.type === "finderCharacterEvents")
    return back(profile, `${name}资料`, `${name} Profile`);
  if(view.type === "finderMainList") return back("#finder/full/main", "主线", "Main Story");
  if(view.type === "finderPortraits") return back("#finder/full/characters", "角色事件", "Characters");
  if(view.type === "finderMainHub" || view.type === "finderCharacterHub" || view.type === "finderHappyList")
    return back("#finder/full/menu", "列表查询", "Browse Events");
  if(view.type === "finderFullMenu" || view.type === "finderInput" || view.type === "finder")
    return back("#finder", "事件查询", "Event Search");
  if(["rescue", "daily", "gallery", "contacts", "console", "easter", "updates"].includes(view.type))
    return back("#other-pages", "其他页面", "Other Pages");
  if(["ch1", "ch2", "ch3", "ch4", "happy", "routes", "howto"].includes(view.type))
    return back("#guide", "基础指南", "Basic Guide");
  if(view.type === "route") return back("#routes", "角色路线", "Character Routes");
  if(view.type === "event") return back("#finder", "事件查询", "Event Search");
  return back("#home", "主界面", "Main Menu");
}

function renderGamePage(content, view){
  const t = gameMenuCopy();
  const title = esc(gamePageTitle(view));
  const active = ["ch1", "ch2", "ch3", "ch4", "happy", "routes", "route", "contacts", "console", "easter", "gallery", "updates", "howto"].includes(view.type) ? "guide" : (view.type.startsWith("finder") || view.type === "event") ? "finder" : view.type;
  const utilityDetail = ["rescue", "daily", "gallery", "contacts", "console", "easter", "updates"].includes(view.type);
  const finderSubpage = location.hash.startsWith("#finder/full/") || location.hash === "#finder/full";
  const fullFinder = finderSubpage || view.type === "finderInput" || utilityDetail;
  const subNav = finderSubpage || view.type === "finderInput" || utilityDetail;
  const listQueryPage = finderSubpage && view.inputQuery === undefined && view.type !== "finder";
  const secondLevel = ["guide", "about", "feedback", "otherPages", "finderChoice", "picker", "search"].includes(view.type);
  const back = gamePageBack(view);
  return `<section class="game-secondary-menu game-view-${view.type}${fullFinder ? " game-full-finder" : ""}" lang="${gameMenuLanguage}" aria-labelledby="gamePageTitle">
    <img class="game-page-cover" src="${gameAssetUrl(GAME_MENU_ASSET_DIR + selectedGameMenuImage())}" alt="" width="1920" height="1080">
    <img class="game-page-overlay" src="${gameAssetUrl(GAME_MENU_ASSET_DIR + "game-menu-overlay.png")}" alt="" width="1920" height="1080">
    <h1 class="game-page-title" id="gamePageTitle">${title}</h1>
    ${listQueryPage ? gameFinderNav(gameFinderActive(view)) : subNav ? gameFinderSubNav(view) : gamePageNav(active, "game-page-nav", secondLevel)}
    <nav class="game-page-bottom-nav${secondLevel ? " game-page-bottom-nav-single" : ""}" aria-label="${secondLevel ? t.back : (gameMenuLanguage === "zh" ? "返回与语言" : "Return and Language")}">
      ${secondLevel ? `<a class="game-page-return game-menu-link" href="${back.href}">${t.back}</a>` : `<button class="game-page-language game-menu-link" type="button" data-home-action="language" aria-label="${gameMenuLanguage === "zh" ? "切换为英文" : "Switch to Chinese"}">${t.language}</button>
      <a class="game-page-home-return game-menu-link" href="#home">${t.home}</a>
      <a class="game-page-return game-menu-link" href="${back.href}">${esc(back.label)}</a>`}
    </nav>
    <div class="game-page-content" tabindex="0" aria-label="${title}">${content}</div>
  </section>`;
}

function renderGameUtility(type){
  const t = gameMenuCopy();
  if(type === "otherPages"){
    const pages = [
      ["#rescue", "可错过事件补救", "错过原因与补救代码"],
      ["#console", "控制台的使用", "打开控制台与输入代码"],
      ["#easter", "游戏彩蛋", "藏在游戏中的细节"],
      ["#updates", "版本更新", "各版本新增事件与更新记录"]
    ];
    return `<section class="game-other-pages" aria-label="其他页面"><header><span>EXTRA PAGES</span><h2>攻略附录</h2></header>
      <div class="game-other-grid">${pages.map(([href, title, description]) => `<a href="${href}"><strong>${title}</strong><small>${description}</small><span aria-hidden="true">→</span></a>`).join("")}</div>
    </section>`;
  }
  if(type === "picker") return `<div class="game-page-picker-grid" role="group" aria-label="${t.picker}">${gameMenuImageChoices()}</div>`;
  if(type === "other") return `<div class="game-page-utility-links">
    <a href="tools/">${t.tools} <span aria-hidden="true">↗</span></a>
    <a href="tools/music/">${t.music} <span aria-hidden="true">↗</span></a>
    <a href="https://www.lessonsinlove.wiki/index.php?title=Main_Page" target="_blank" rel="noopener noreferrer">Lessons in Love Wiki <span aria-hidden="true">↗</span></a>
  </div>`;
  if(type === "feedback") return `<div class="game-page-prose"><h2>${gameMenuLanguage === "zh" ? "反馈与建议" : "Feedback"}</h2>
    <p>${gameMenuLanguage === "zh" ? "发现事件条件、分支结果或页面显示有误，欢迎来信反馈。" : "Found an error in an event condition, branch result, or page? Send us a note."}</p>
    <p><a href="mailto:1453108836@qq.com">1453108836@qq.com</a></p>
  </div>`;
  if(type === "about") {
    const credits = gameMenuLanguage === "zh"
      ? `<p>本攻略已更新至游戏 0.61 版本，完整收录主线、快乐事件与 35 位角色的个人线，共计 1364 个事件。</p>
        <p>事件数据源自攻略书与游戏脚本的整理提取，由摸鱼侠、摸力侠以及各位热心群友合力倾情制作。对游戏感兴趣的朋友，欢迎加入 QQ 群：<a href="https://qm.qq.com/q/vYpiIZJZzG" target="_blank" rel="noopener noreferrer">695987935</a>，或者 <a href="https://pd.qq.com/s/1083u7t69" target="_blank" rel="noopener noreferrer">QQ频道</a>；B 站关注 <a href="https://www.bilibili.com/read/readlist/rl830538" target="_blank" rel="noopener noreferrer">啦啦啦1733</a> 喵。</p>`
      : `<p>This guide is updated through game version 0.61 and covers the main story, happy events, and all 35 character routes, for 1,364 events in total.</p>
        <p>The event data was compiled from the guidebook and game scripts by 摸鱼侠, 摸力侠, and community contributors. Join the <a href="https://qm.qq.com/q/vYpiIZJZzG" target="_blank" rel="noopener noreferrer">QQ group (695987935)</a> or <a href="https://pd.qq.com/s/1083u7t69" target="_blank" rel="noopener noreferrer">QQ channel</a>, and follow <a href="https://www.bilibili.com/read/readlist/rl830538" target="_blank" rel="noopener noreferrer">啦啦啦1733 on Bilibili</a>.</p>`;
    return `<div class="game-page-prose game-page-about"><h2>${gameMenuLanguage === "zh" ? "关于攻略书" : "About the Guide"}</h2>
      ${credits}
    </div>`;
  }
  return "";
}

document.addEventListener("click", event => {
  const missToggle = event.target.closest("[data-game-missed-toggle]");
  if(missToggle){
    const view = currentView();
    const scrollArea = document.querySelector(".game-page-content");
    if(scrollArea) gameListScrollPositions[location.hash] = scrollArea.scrollTop;
    gameShowMissedEvents = !gameShowMissedEvents;
    const list = document.querySelector(".game-tracker-event-list");
    if(list){
      if(view.type === "finderMainList") list.outerHTML = renderGameTrackerEventList(view.chapter);
      else if(view.type === "finderHappyList") list.outerHTML = renderGameTrackerEventList();
      else if(view.type === "finderCharacterEvents") list.outerHTML = renderGameCharacterEventList(view.name);
      if(scrollArea) scrollArea.scrollTop = gameListScrollPositions[location.hash];
      document.querySelector("[data-game-missed-toggle]")?.focus();
    }
    return;
  }
  if(event.target.closest(".game-tracker-event-link")){
    const scrollArea = document.querySelector(".game-page-content");
    if(scrollArea) gameListScrollPositions[location.hash] = scrollArea.scrollTop;
    return;
  }
  const avatar = event.target.closest("[data-profile-avatar]");
  if(avatar){
    const name = avatar.dataset.profileAvatar;
    const choices = GAME_PROFILE_DATA[name]?.avatars;
    if(!choices || choices.length < 2) return;
    const nextIndex = ((gameProfileAvatarSelection[name] || 0) + 1) % choices.length;
    gameProfileAvatarSelection[name] = nextIndex;
    gameSaveProfileAvatars();
    const preview = avatar.querySelector("img");
    if(preview) preview.src = gameAssetUrl(choices[nextIndex].idle);
    return;
  }
  const outfit = event.target.closest("[data-profile-outfit]");
  if(outfit){
    const name = outfit.dataset.profileOutfit;
    const profile = GAME_PROFILE_DATA[name];
    if(!profile) return;
    const selected = gameProfileOutfitSelection[name] || profile.background;
    const index = profile.outfits.findIndex(choice => choice.file === selected);
    const next = profile.outfits[(index + 1) % profile.outfits.length];
    gameProfileOutfitSelection[name] = next.file;
    gameSaveProfileOutfits();
    const background = outfit.closest(".game-character-profile")?.querySelector(".game-profile-background");
    if(background) background.src = gameAssetUrl(GAME_PROFILE_ASSET_DIR + next.file);
    outfit.closest(".game-character-profile")?.style.setProperty("--profile-matte", `rgb(${next.matte} ${next.matte} ${next.matte})`);
    outfit.setAttribute("aria-label", `更改个人资料服装，当前 ${next.label}`);
    return;
  }
  const action = event.target.closest("[data-home-action]");
  if(action){
    if(action.dataset.homeAction === "language") {
      gameMenuLanguage = gameMenuLanguage === "zh" ? "en" : "zh";
      try { localStorage.setItem(GAME_MENU_LANGUAGE_KEY, gameMenuLanguage); } catch(err) {}
      render();
      document.querySelector('[data-home-action="language"]')?.focus();
      return;
    }
    return;
  }
  const image = event.target.closest("[data-menu-image]");
  if(image){
    const file = image.dataset.menuImage;
    if(!GAME_MENU_IMAGES.includes(file)) return;
    gameMenuImageSelection = file;
    try { localStorage.setItem(GAME_MENU_STORAGE_KEY, file); } catch(err) { /* Session-only choice. */ }
    document.querySelectorAll(".game-menu-cover, .game-page-cover").forEach(cover => { cover.src = gameAssetUrl(GAME_MENU_ASSET_DIR + file); });
    document.querySelectorAll("[data-menu-image]").forEach(choice => {
      const selected = choice.dataset.menuImage === file;
      choice.classList.toggle("selected", selected);
      choice.setAttribute("aria-pressed", String(selected));
    });
    location.hash = "#home";
    return;
  }
});

document.addEventListener("error", event => {
  if(!event.target.classList?.contains("game-menu-cover") && !event.target.classList?.contains("game-page-cover")) return;
  if(event.target.src === gameAssetUrl(GAME_MENU_ASSET_DIR + GAME_MENU_DEFAULT)) return;
  try { localStorage.removeItem(GAME_MENU_STORAGE_KEY); } catch(err) {}
  gameMenuImageSelection = GAME_MENU_DEFAULT;
  event.target.src = gameAssetUrl(GAME_MENU_ASSET_DIR + GAME_MENU_DEFAULT);
}, true);
