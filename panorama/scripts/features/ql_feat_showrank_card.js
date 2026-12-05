// Loaded only by profile_card.xml. Captures the HUD probe at card creation and
// publishes the canonical account binding only while that exact request is active.
(() => {
    "use strict";
    const U = QOL_UTILS, alive = U.IsPanelValid;
    const card = $.GetContextPanel();
    let doc = card;
    for (let depth = 0; depth < 80 && alive(doc); depth++) {
        let next = null;
        try { next = doc.GetParent(); } catch (_) { break; }
        if (!alive(next) || next === doc) break;
        doc = next;
    }
    const attr = (panel, key) => U.SafeGetAttribute(panel, key, "");
    const request = { token: attr(doc, "qol_sr_probe_token"), name: attr(doc, "qol_sr_probe_name"),
        hero: attr(doc, "qol_sr_probe_hero"), generation: attr(doc, "qol_sr_generation") };
    let timer = null, attempts = 0, canonicalObserved = false;
    function currentRequest() {
        return alive(card) && alive(doc) && !!request.token && !!request.name &&
            attr(doc, "qol_sr_probe_token") === request.token && attr(doc, "qol_sr_fill_token") === request.token &&
            attr(doc, "qol_sr_probe_name") === request.name && attr(doc, "qol_sr_probe_hero") === request.hero &&
            attr(doc, "qol_sr_generation") === request.generation;
    }
    function contents() {
        return card.FindChild("MiniProfileContainer")?.FindChild("ContentsMain")?.FindChild("ContentsMainForeground");
    }
    function accountId() {
        const foreground = contents();
        const heroLabel = foreground?.FindChild("HeroInfo")?.Children().find(panel => panel.BHasClass("HeroName"));
        const hero = String(heroLabel?.text || "").trim();
        if (hero && request.hero && hero.toLowerCase() !== request.hero.toLowerCase()) return "";
        const owner = foreground?.FindChild("AccountID");
        const canonical = owner?.FindChild("QOLProfileCardAccountID");
        const read = panel => alive(panel) ? U.ParseAccountId(panel.text || "") || U.ParseAccountId(panel.accountid) ||
            U.ParseAccountId(attr(panel, "accountid")) || U.ParseAccountId(attr(panel, "account_id")) : "";
        if (alive(canonical)) { canonicalObserved = true; return read(canonical); }
        if (canonicalObserved) return "";
        for (const panel of owner?.Children() || []) if (panel.BHasClass("AccountID")) {
            const account = read(panel);
            if (account) return account;
        }
        return "";
    }
    function publish() {
        timer = null;
        if (!currentRequest()) return;
        if (attr(doc, "qol_sr_probe_result_token") === request.token) return;
        try {
            const account = accountId();
            if (account) {
                doc.SetAttributeString("qol_sr_probe_account", account);
                doc.SetAttributeString("qol_sr_probe_result_token", request.token);
                return;
            }
        } catch (error) { $.Msg("[QOLLock][ShowRankCard] " + (error.message || String(error))); }
        if (++attempts <= 20) timer = $.Schedule(0.1, publish);
    }
    $.ShowRankCardLoaded = () => {
        if ($.RefreshStatlockerProfileCard) $.RefreshStatlockerProfileCard();
        if (timer !== null) { $.CancelScheduled(timer); timer = null; }
        attempts = 0; publish();
    };
    // A probe card must never be seen. The card context starts before the menu's
    // first paint, so its top-level menu (the direct child of hud.xml's
    // ContextMenuManager; its pointer arrow sits outside the card) is made
    // transparent and click-through here, then deleted once the HUD request ends.
    // DismissAllContextMenus did not close probe menus reliably in the client.
    // Hover tooltips also use this card and are left alone. A card that shows
    // another player than the requested row was opened by the user during the
    // probe and is shown again; bot rows (named after their hero) open the last
    // viewed player's card, so they are never treated as the user's.
    function findProbeMenu() {
        let panel = card;
        for (let depth = 0; depth < 24 && alive(panel); depth++) {
            let parent = null;
            try { parent = panel.GetParent(); } catch (_) { return null; }
            if (!alive(parent)) return null;
            if (/tooltip/i.test(String(parent.paneltype || "") + String(parent.id || ""))) return null;
            if (parent.id === "ContextMenuManager") return panel;
            panel = parent;
        }
        return null;
    }
    const probeMenu = request.token ? findProbeMenu() : null;
    let menuDeadline = 0;
    function setMenuHidden(hidden) {
        probeMenu.style.opacity = hidden ? "0" : "1";
        probeMenu.hittest = !hidden;
        probeMenu.hittestchildren = !hidden;
    }
    const looseName = value => String(value || "").replace(/(\.\.\.|…)$/, "").trim().toLowerCase();
    function shownName() {
        const owner = contents()?.FindChild("CardHeader")?.FindChild("AccountArea")?.FindChildTraverse("UserName");
        if (!alive(owner)) return "";
        if (owner.text) return looseName(owner.text);
        const label = owner.Children().find(panel => !!panel.text);
        return label ? looseName(label.text) : "";
    }
    function isOtherPlayersCard() {
        const shown = shownName(), wanted = looseName(request.name);
        if (!shown || !wanted || wanted === looseName(request.hero)) return false;
        return shown !== wanted && !shown.startsWith(wanted) && !wanted.startsWith(shown);
    }
    function watchProbeMenu() {
        if (!alive(probeMenu)) return;
        if (isOtherPlayersCard()) {
            setMenuHidden(false);
            if (attr(doc, "qol_sr_probe_hidden") === request.token) doc.SetAttributeString("qol_sr_probe_hidden", "");
            return;
        }
        if (attr(doc, "qol_sr_probe_token") !== request.token || U.PerfNowMs() >= menuDeadline) {
            probeMenu.DeleteAsync(0);
            return;
        }
        $.Schedule(0.1, watchProbeMenu);
    }
    if (probeMenu) {
        try {
            setMenuHidden(true);
            doc.SetAttributeString("qol_sr_probe_hidden", request.token);
            menuDeadline = U.PerfNowMs() + 3000;
            $.Schedule(0.1, watchProbeMenu);
        } catch (error) { $.Msg("[QOLLock][ShowRankCard] " + (error.message || String(error))); }
    }
    // Native cards can resolve their account binding without a second onload.
    publish();
})();
