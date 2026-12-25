// Profile-card context: account binding, rank badge and Statlocker link.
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
    let badge = null, badgeAccount = "", gameBox = null;
    let retries = 0, timer = null;
    // Hovering passes over many players, so the remote image waits. Its timer is separate
    // because RefreshStatlockerProfileCard cancels the retry chain's.
    let waitAccount = "", imageTimer = null;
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
    function gameRank(account) {
        const match = /^([1-9]|1[01])\.([1-6])$/.exec(U.SafeGetAttribute(document, "qol_sr_game_rank_" + account, ""));
        return match ? { rank: Number(match[1]), subRank: Number(match[2]) } : null;
    }
    function clearImage() {
        if (!alive(badge)) return;
        if (badge.visible) badge.visible = false;
        if (badgeAccount) badge.SetImage("");
        badgeAccount = "";
    }
    function showGameBox(shown) {
        if (alive(gameBox) && gameBox.BHasClass("ShowRankVisible") !== shown) gameBox.SetHasClass("ShowRankVisible", shown);
    }
    function cancelWait() {
        if (imageTimer !== null) $.CancelScheduled(imageTimer);
        imageTimer = null; waitAccount = "";
    }
    function endWait() {
        imageTimer = null;
        // Reads the binding again, and does nothing once the context is gone.
        refresh();
    }
    function refreshBadge(next, account) {
        const image = next?.FindChild("QOLProfileCardRank"), box = next?.FindChild("QOLProfileCardRankGame");
        if (image !== badge) { clearImage(); badge = image; badgeAccount = ""; }
        if (box !== gameBox) { showGameBox(false); gameBox = box; }
        const wanted = userCard && !hasProbe() ? account : "";
        const rank = wanted ? gameRank(wanted) : null;
        const painted = !!rank && alive(gameBox) && U.PaintRankBadge(gameBox.GetChild(0), rank);
        // A reused card must drop the previous player's badge before anything else.
        showGameBox(painted);
        if (painted || wanted !== badgeAccount) clearImage();
        if (painted || wanted !== waitAccount) cancelWait();
        if (painted || !wanted || !alive(badge)) return;
        if (!waitAccount) { waitAccount = wanted; imageTimer = $.Schedule(0.3, endWait); }
        if (imageTimer !== null) return;
        if (badgeAccount !== wanted) {
            badge.SetImage("https://api.deadlock-api.com/v1/players/" + wanted + "/rank/image?format=webp");
            badgeAccount = wanted;
        }
        if (!badge.visible) badge.visible = true;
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
        refreshBadge(owner, account);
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
