/* The game's phone menu layout, with guide-only acquisition notes. */
function gamePhoneCharacterLabel(name){
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function gamePhoneEventHref(key, originName){
  const href = gameEventHrefForKey(key);
  return href && originName ? `${href}?via=phone&from=${encodeURIComponent(originName)}` : href;
}

function gamePhoneConditionParts(message, originName){
  const code = String(message.condition || "").trim();
  const eventKey = message.unlockEventKey;
  const eventHref = eventKey && gamePhoneEventHref(eventKey, originName);
  const event = eventHref ? `<a href="${eventHref}">${esc(eventKey)}</a>` : "";
  const link = key => `<a href="${gamePhoneEventHref(key, originName)}">${esc(key)}</a>`;
  if(/^ayane_lust\s*>=\s*20$/.test(code)) return {text:"Ayane 欲望达到 20。", event};
  if(/^sara_lust\s*>=\s*20$/.test(code)) return {text:"Sara 欲望达到 20。", event};
  if(code === "nikinudetrade") return {text:`在 ${event || "Otoha个人线14"} 中选择「Sending it now」。`, event};
  const extras = [];
  if(code.includes("harukasex")) extras.push(`在 ${link("Haruka个人线2")} 或 ${link("Haruka个人线8")} 的对应分支解锁 Haruka 亲密路线`);
  if(code.includes("amifingered")) extras.push(`在 ${link("Ami个人线8")} 选择「Yes」（非 bonus 文案为「Hugging you, I guess」）`);
  const text = event ? `完成 ${event}${extras.length ? `，并且${extras.join("、")}` : ""}。` : `满足游戏条件 ${esc(code)}。`;
  return {text, event};
}

function gamePhoneCard(message, name, index){
  const count = String(index + 1).padStart(2, "0");
  const profile = GAME_PROFILE_DATA[name];
  const href = `#finder/full/characters/${profile.group}/${name}/messages/${index + 1}`;
  const method = gamePhoneConditionParts(message, name);
  const artwork = message.idleArt ? `<img class="game-phone-card-art game-phone-card-art-idle" src="${escAttr(gameAssetUrl(message.idleArt))}" alt="" width="400" height="612" loading="lazy" decoding="async">
    <img class="game-phone-card-art game-phone-card-art-hover" src="${escAttr(gameAssetUrl(message.hoverArt))}" alt="" width="400" height="612" loading="lazy" decoding="async">` : "";
  return `<a class="game-phone-message-card${artwork ? " game-phone-message-card--art" : ""}" href="${href}" aria-label="查看 ${gamePhoneCharacterLabel(name)} 第 ${index + 1} 条短信的获取方法" style="--phone-card-index:${index % 3}">
    ${artwork || `<span class="game-phone-card-mark" aria-hidden="true">✦</span>
    <span class="game-phone-card-number">${count}</span>
    <span class="game-phone-card-caption">${gamePhoneCharacterLabel(name)} · 短信 ${count}</span>
    <span class="game-phone-card-method">${method.event ? "查看获取方式" : "查看条件"}</span>`}
  </a>`;
}

function renderGamePhoneMessages(name){
  const messages = GAME_PHONE_DATA[name] || [];
  const label = gamePhoneCharacterLabel(name);
  if(!messages.length) return `<div class="game-phone-empty">${esc(label)} 暂无短信记录。</div>`;
  return `<section class="game-phone-messages" aria-label="${escAttr(label)} 短信">
    <div class="game-phone-message-grid">${messages.map((message, index) => gamePhoneCard(message, name, index)).join("")}</div>
  </section>`;
}

function renderGamePhoneMethod(name, number){
  const messages = GAME_PHONE_DATA[name] || [];
  const message = messages[number - 1];
  if(!message) return `<div class="game-phone-empty">未找到这条短信。</div>`;
  const label = gamePhoneCharacterLabel(name);
  const condition = gamePhoneConditionParts(message, name);
  return `<article class="game-phone-method" aria-label="${escAttr(label)} 第 ${number} 条短信获取方式">
    <span class="game-phone-method-kicker">${esc(label)} · 短信 ${String(number).padStart(2,"0")}</span>
    <h2>获取方式</h2>
    <p>${condition.text}</p>
    ${condition.event ? `<p class="game-phone-method-hint">点击事件编号可查看完整触发条件。</p>` : ""}
  </article>`;
}
