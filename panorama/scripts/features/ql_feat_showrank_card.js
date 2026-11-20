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
    // Native cards can resolve their account binding without a second onload.
    publish();
})();
