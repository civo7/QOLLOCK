// Profile-card context: account binding, rank image and Statlocker link.
// Bounded late-binding work; retained/reused cards refresh on native hover/click/onload.
(() => {
    "use strict";
    const U = QOL_UTILS, alive = U.IsPanelValid;
    const context = $.GetContextPanel();
    let document = context;
    for (let depth = 0; depth < 80 && alive(document); depth++) {
        const parent = document.GetParent();
        if (!alive(parent) || parent === document) break;
        document = parent;
    }
    const hasProbe = () => !!U.SafeGetAttribute(document, "qol_sr_probe_token", "");
    let userCard = !hasProbe();
    let binding = null, link = null, label = null, boundLink = null, displayText = null;
    let badge = null, badgeAccount = "";
    let retries = 0, timer = null;
    function accountOwner() {
        return alive(context) ? context.FindChild("MiniProfileContainer")?.FindChild("ContentsMain")?.FindChild("ContentsMainForeground")?.FindChild("AccountID") : null;
    }
    function retireLink(panel) {
        if (!alive(panel)) return;
        try { panel.SetPanelEvent("onactivate", () => {}); panel.SetPanelEvent("onmouseover", () => {}); } catch (_) {}
    }
    function resolve(owner) {
        const nextLink = owner?.FindChild("QOLStatlockerProfileCardLink"), nextLabel = nextLink?.FindChild("QOLStatlockerProfileCardLabel");
        if (nextLink !== link) { retireLink(link); boundLink = null; }
        if (nextLabel !== label) displayText = null;
        binding = owner?.FindChild("QOLProfileCardAccountID"); link = nextLink; label = nextLabel;
    }
    function readAccount() {
        if (!alive(binding)) return "";
        return U.ParseAccountId(binding.text || "") || U.ParseAccountId(binding.accountid) ||
            U.ParseAccountId(U.SafeGetAttribute(binding, "accountid", "")) || U.ParseAccountId(U.SafeGetAttribute(binding, "account_id", ""));
    }
    function refreshBadge(next, account) {
        if (next !== badge) {
            if (alive(badge)) { badge.visible = false; if (badgeAccount) badge.SetImage(""); }
            badge = next; badgeAccount = "";
        }
        if (!alive(badge)) return;
        const wanted = userCard && !hasProbe() ? account : "";
        if (wanted !== badgeAccount) {
            badge.visible = false;
            badge.SetImage(wanted ? "https://api.deadlock-api.com/v1/players/" + wanted + "/rank/image?format=webp" : "");
            badgeAccount = wanted;
        }
        if (badge.visible !== !!wanted) badge.visible = !!wanted;
    }
    function refresh() {
        if (!alive(context)) return "";
        const owner = accountOwner();
        resolve(owner);
        const account = readAccount(), nextText = account ? "Friend ID: " + account : "Friend ID:";
        if (alive(label) && displayText !== nextText) { label.text = nextText; displayText = nextText; }
        if (alive(link) && boundLink !== link) {
            const owner = link;
            owner.SetPanelEvent("onactivate", () => {
                if (!alive(context) || accountOwner()?.FindChild("QOLStatlockerProfileCardLink") !== owner) return;
                const currentAccount = refresh();
                if (currentAccount) $.DispatchEvent("ExternalBrowserGoToURL", "https://statlocker.gg/profile/" + currentAccount);
            });
            owner.SetPanelEvent("onmouseover", refresh);
            boundLink = owner;
        }
        refreshBadge(owner?.FindChild("QOLProfileCardRank"), account);
        return account;
    }
    function update() {
        timer = null;
        if (!alive(context)) { retireLink(link); link = null; binding = null; label = null; return; }
        let settled = false;
        try { settled = !!refresh() && alive(label) && alive(link) && boundLink === link; }
        catch (error) { $.Msg("[QOLLock][ProfileCardStatlocker] " + (error.message || String(error))); }
        if (settled || retries >= 28) return;
        const delay = retries++ < 20 ? 0.1 : 1.0;
        timer = $.Schedule(delay, update);
    }
    // Same-context hook used by the existing CitadelProfileCard onload callback.
    // It restarts one bounded retry chain rather than adding a second timer.
    $.RefreshStatlockerProfileCard = () => {
        if (timer !== null) { $.CancelScheduled(timer); timer = null; }
        retries = 0; update();
    };
    $.ShowRankCardHovered = () => {
        if (hasProbe()) return;
        userCard = true;
        refresh();
    };
    update();
})();
