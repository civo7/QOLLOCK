// OWNS: The hidden native ranked summary, its bounded renewal schedule, and match accounts/ranks read from it.
// DOES NOT OWN: Timers, profile-card probes, badge presentation, remote rank images or rank publication.
// CitadelHudRankedPlayerSummary is a native panel Deadlock populates ~0.1 s after creation with #Team1Players/#Team2Players.
(() => {
    "use strict";
    const Q = QOL, P = Q.core.panel, alive = Q.utils.IsPanelValid, now = Q.utils.PerfNowMs;
    const parseAccount = Q.utils.ParseAccountId;
    const FIRST_WAIT_MS = 400;
    const EARLY_WAIT_CAP_MS = 3000;
    const LATE_WAIT_CAP_MS = 16000;
    const EARLY_SEARCH_MS = 120000;
    const SEARCH_LIMIT_MS = 600000;
    const SETTLE_MS = 2000;
    const MAX_REBUILDS = 6;

    const trimmed = value => String(value || "").trim();

    function readName(user) {
        const label = alive(user) && user.GetChildCount() ? user.GetChild(0) : null;
        const name = trimmed(P.readText(label));
        // Deadlock shows "#" or "..." for a name Steam has not loaded.
        return name === "#" || name === "..." ? "" : name;
    }

    function readRank(badge) {
        if (!alive(badge)) return null;
        const rank = Number(badge.rank), subRank = Number(badge.subRank);
        // An unranked badge reads 0.
        return rank >= 1 && rank <= 11 && subRank >= 1 && subRank <= 6 ? { rank, subRank } : null;
    }

    function readTeam(summary, team) {
        const list = P.findTraverse(summary, `Team${team}Players`);
        const players = [];
        if (!list) return players;
        for (let index = 0; index < list.GetChildCount(); index++) {
            const entry = list.GetChild(index);
            const user = P.findTraverse(entry, "UserName");
            const parsed = user ? parseAccount(user.accountid) : "";
            const account = Number(parsed) ? parsed : "";
            const name = readName(user);
            if (account || name) {
                players.push({ account, name, rank: readRank(P.findTraverse(entry, "RankedBadge")) });
            }
        }
        return players;
    }

    function createMatchRanks() {
        const ranks = new Map();
        let summary = null, players = [], requested = new Set();
        let startedAt = null, wait = FIRST_WAIT_MS, nextLookAt = 0;
        let failed = false, named = false, rebuilds = 0;

        function dropSummary() {
            P.deletePanel(summary);
            summary = null;
        }

        function makeSummary(parent, time) {
            summary = P.createPanel("CitadelHudRankedPlayerSummary", parent, "QOLShowRankMatchSummary");
            if (!summary) {
                failed = true;
                return;
            }
            summary.visible = false;
            summary.hittest = false;
            // The native layout carries a 3D hero backdrop that must not stay loaded.
            P.deletePanel(P.findTraverse(summary, "HeroScenePanelBacker"));
            nextLookAt = time + wait;
        }

        function look(parent, time) {
            const found = readTeam(summary, 1).concat(readTeam(summary, 2));
            if (found.length) {
                players = found;
                for (const player of found) {
                    if (player.account && player.rank) ranks.set(player.account, player.rank);
                }
            }
            wait = Math.min(wait * 2, time - startedAt < EARLY_SEARCH_MS ? EARLY_WAIT_CAP_MS : LATE_WAIT_CAP_MS);
            if (found.some(player => !player.name)) {
                // A summary never updates a name it showed as "...", so rebuild up to MAX_REBUILDS times.
                if (rebuilds < MAX_REBUILDS) {
                    rebuilds++;
                    dropSummary();
                    makeSummary(parent, time);
                    return;
                }
                // Stop rebuilding on permanent placeholders / bots so we do not churn 3D backdrops.
                dropSummary();
                named = true;
                return;
            }
            if (found.length) named = true;
            nextLookAt = time + wait;
        }

        function refresh(parent, names) {
            const asked = new Set((names || []).map(trimmed).filter(Boolean));
            if (!asked.size) {
                dropSummary();
                requested = asked;
                return;
            }
            const time = now();
            const restart = [...asked].some(name => !requested.has(name));
            requested = asked;
            if (restart) {
                dropSummary();
                startedAt = time;
                wait = FIRST_WAIT_MS;
                rebuilds = 0;
                failed = named = false;
            }
            if (time - startedAt > SEARCH_LIMIT_MS) {
                dropSummary();
                return;
            }
            if (failed || !alive(parent)) return;
            if (!alive(summary)) {
                if (!named) makeSummary(parent, time);
            } else if (time >= nextLookAt) {
                look(parent, time);
            }
        }

        // Only a name that is unique both in the match and on the caller's surface identifies a player.
        function accountFor(name, seatNames) {
            const wanted = trimmed(name);
            if (!wanted || (seatNames || []).filter(seat => trimmed(seat) === wanted).length !== 1) return "";
            const matches = players.filter(player => player.name === wanted);
            return matches.length === 1 ? matches[0].account : "";
        }

        const rankOf = account => ranks.get(account) || null;
        const settled = () => failed || named || (startedAt !== null && now() - startedAt >= SETTLE_MS);

        function averageOf(accounts) {
            if (!accounts || !accounts.length) return null;
            let sum = 0;
            for (const account of accounts) {
                const rank = rankOf(account);
                if (!rank) return null;
                sum += rank.rank * 6 + rank.subRank - 1;
            }
            const mean = Math.round(sum / accounts.length);
            return { rank: Math.floor(mean / 6), subRank: mean % 6 + 1 };
        }

        function reset() {
            dropSummary();
            ranks.clear();
            players = [];
            requested = new Set();
            startedAt = null;
            rebuilds = 0;
            failed = named = false;
        }

        return { refresh, accountFor, rankOf, settled, averageOf, reset };
    }

    QOL.features = QOL.features || {};
    QOL.features.showRank = { createMatchRanks };
})();
