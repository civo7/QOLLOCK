// OWNS: Minimap hero-health rings: one QOL ring panel inside each paired native
//       player marker, its radial clip and its health band class.
// DOES NOT OWN: Native marker creation, positions, colors or top-bar health bars.
// Native paths: hud.xml minimap_persp > minimap_container > HudMinimapContainer >
// hud_minimap > .map_button.player > #HoverPanel; top-bar TeamsContainer > Team* >
// PlayerContents > PlayersContainer > CitadelHudTopBarPlayer > ... > #HeroContents.
(() => {
    "use strict";
    const Q = QOL, P = Q.core.panel, U = Q.utils, H = Q.core.topbarHealth;
    const FEATURE_ID = "ql_minimap_hero_health";
    const RING_ID = "QOLMinimapHeroHealthRing";
    const BAND_CLASSES = ["QOLHealthHigh", "QOLHealthMid", "QOLHealthLow"];
    // Coarse steps keep clip writes rare while health ticks during fights.
    const STEP_PERCENT = 5;
    const RESCAN_MS = 1200;
    const TEAM_IDS = ["TeamFriendly", "TeamEnemy"];

    // The marker's HoverPanel and the card's HeroContents carry the same entity
    // index (GameBanana 725445 pairs them this way; the December 7 manifest
    // probes showed image src, order and classes cannot identify a marker).
    const entityOf = panel => {
        if (!P.isAlive(panel)) return -1;
        try {
            const id = panel.GetAttributeInt("PingableEntity", -1);
            return Number.isInteger(id) && id >= 0 ? id : -1;
        } catch (_) { return -1; }
    };

    // Entities seen twice are ambiguous and get no ring rather than a guess.
    function indexByEntity(entries) {
        const byEntity = new Map();
        for (const entry of entries) {
            if (entry.entity < 0) continue;
            byEntity.set(entry.entity, byEntity.has(entry.entity) ? null : entry);
        }
        return byEntity;
    }

    function resolveRenderer(core) {
        const gameplay = P.findChild(core, "gameplay_hud");
        const clamp = P.findChildByClass(gameplay, "clamp_width");
        const host = P.findChild(clamp, "minimap_persp");
        const container = P.findChild(host, "minimap_container");
        return P.findChild(P.findChild(container, "HudMinimapContainer"), "hud_minimap");
    }

    function readCards(topBar) {
        const cards = [];
        const teams = P.findChild(topBar, "TeamsContainer");
        for (const teamId of TEAM_IDS) {
            const roster = P.findChild(P.findChild(P.findChild(teams, teamId), "PlayerContents"), "PlayersContainer");
            if (!P.isAlive(roster)) continue;
            for (const slot of roster.Children()) {
                if (!P.isAlive(slot) || slot.paneltype !== "CitadelHudTopBarPlayer" || slot.BHasClass("LocalPlayer")) continue;
                const hero = P.findChild(P.findChild(slot, "PlayerDetailsContainer"), "HeroContents");
                const entity = entityOf(hero);
                const fill = H.resolveFill(slot, hero);
                if (fill) cards.push({ slot, roster, hero, fill, entity, clip: undefined, percent: NaN });
            }
        }
        return cards;
    }

    // The local marker carries no PingableEntity and keeps its native look.
    function readMarkers(renderer) {
        const markers = [];
        for (const marker of renderer.Children()) {
            if (!P.isAlive(marker) || !marker.BHasClass("player") || !marker.BHasClass("map_button") || marker.BHasClass("localplayer")) continue;
            const hover = P.findChild(marker, "HoverPanel");
            markers.push({ marker, hover, entity: entityOf(hover) });
        }
        return markers;
    }

    function cardPercent(card) {
        const clip = H.readClipText(card.fill);
        if (card.clip !== clip) {
            card.clip = clip;
            card.percent = H.percentFromClip(clip);
        }
        return card.percent;
    }

    // Remaining health in 5% steps, or 0 when the native bar is hidden, stale or dead.
    function remainingPercent(card, marker) {
        if (!P.isAlive(card.slot) || !P.isAlive(card.fill) || !P.isAlive(marker)) return 0;
        if (!card.slot.BHasClass("HealthVisible") || card.slot.BHasClass("Dead") || marker.BHasClass("PlayerDead")) return 0;
        const percent = cardPercent(card);
        if (!Number.isFinite(percent)) return 0;
        return Math.min(100, Math.max(0, Math.round(percent / STEP_PERCENT) * STEP_PERCENT));
    }

    const bandOf = remaining => remaining < 25 ? "QOLHealthLow" : remaining < 50 ? "QOLHealthMid" : "QOLHealthHigh";

    Q.core.FeatureRegistry.register({
        id: FEATURE_ID,
        enableKey: "ENABLE_MINIMAP_HERO_HEALTH",
        enabledByDefault: false,
        settings: [{ key: "ENABLE_MINIMAP_HERO_HEALTH", type: "toggle" }],
        create(ctx) {
            const tree = P.createOwnedTree();
            // marker panel -> { ring, remaining }
            const rings = new Map();
            let loop = null, renderer = null, topBar = null, nextScan = 0;
            let pairs = [];

            function dropRing(marker) {
                const record = rings.get(marker);
                if (record) tree.remove(record.ring);
                rings.delete(marker);
            }

            function release() {
                tree.clear();
                rings.clear();
                renderer = topBar = null;
                pairs = [];
                nextScan = 0;
            }

            function bound() {
                return pairs.every(({ card, marker, hover }) =>
                    P.isAlive(card.slot) && card.slot.GetParent() === card.roster && P.isAlive(card.fill) &&
                    P.isAlive(marker) && marker.GetParent() === renderer && !marker.BHasClass("localplayer") &&
                    !card.slot.BHasClass("LocalPlayer") && entityOf(card.hero) === card.entity &&
                    entityOf(hover) === card.entity && hover.GetParent() === marker);
            }

            function rescan() {
                const cards = indexByEntity(readCards(topBar));
                const markers = indexByEntity(readMarkers(renderer));
                pairs = [];
                for (const [entity, card] of cards) {
                    const entry = markers.get(entity);
                    if (card && entry) pairs.push({ card, marker: entry.marker, hover: entry.hover });
                }
                const current = new Set(pairs.map(pair => pair.marker));
                for (const marker of rings.keys()) if (!current.has(marker)) dropRing(marker);
            }

            function ringFor(marker) {
                const record = rings.get(marker);
                if (record && P.isAlive(record.ring) && record.ring.GetParent() === marker) return record;
                if (record) dropRing(marker);
                const ring = tree.create("Panel", marker, RING_ID, { hittest: "false" });
                if (!P.isAlive(ring)) return null;
                const created = { ring, remaining: -1 };
                rings.set(marker, created);
                return created;
            }

            function paint(record, remaining) {
                if (record.remaining === remaining) return;
                if (remaining <= 0) {
                    P.setVisible(record.ring, false);
                    record.remaining = 0;
                    return;
                }
                const band = bandOf(remaining);
                if (record.band !== band) {
                    for (const name of BAND_CLASSES) P.setClass(record.ring, name, name === band);
                    record.band = band;
                }
                record.ring.style.clip = `radial(50% 50%, 0deg, ${(remaining * 3.6).toFixed(1)}deg)`;
                if (record.remaining <= 0) P.setVisible(record.ring, true);
                record.remaining = remaining;
            }

            function update(force) {
                const hud = P.findHud($.GetContextPanel());
                const core = P.isAlive(hud) ? P.findChildByClass(hud, "HudCore") : null;
                const nextRenderer = core ? resolveRenderer(core) : null;
                const nextTop = P.findChild(core, "TopBar");
                if (nextRenderer !== renderer || nextTop !== topBar) {
                    release();
                    renderer = nextRenderer; topBar = nextTop;
                    force = true;
                }
                if (!P.isAlive(renderer) || !P.isAlive(topBar)) return;
                const now = U.PerfNowMs();
                if (force || now >= nextScan || !bound()) {
                    rescan();
                    nextScan = now + RESCAN_MS;
                }
                for (const { card, marker } of pairs) {
                    const remaining = remainingPercent(card, marker);
                    const record = remaining > 0 ? ringFor(marker) : rings.get(marker);
                    if (record) paint(record, remaining);
                }
            }

            return {
                onEnable() {
                    update(true);
                    loop = Q.core.Scheduler.createPollLoop(() => update(false), 0.25, ctx.id);
                },
                onSettingsChanged() { if (loop) update(true); },
                onDisable() {
                    if (loop) loop.stop();
                    loop = null;
                    release();
                }
            };
        },
        // Reports pairing counts so an in-game Copy Logs shows why a ring is missing.
        test() {
            const hud = P.findHud($.GetContextPanel());
            const core = P.findChildByClass(hud, "HudCore");
            const minimap = resolveRenderer(core);
            const topBar = P.findChild(core, "TopBar");
            const assertions = [
                { passed: Boolean(minimap), name: "hud_minimap found" },
                { passed: Boolean(topBar), name: "TopBar found under HudCore" }
            ];
            if (minimap && topBar) {
                const cards = readCards(topBar), markers = readMarkers(minimap);
                const markerIndex = indexByEntity(markers);
                const paired = [...indexByEntity(cards)].filter(([entity, card]) => card && markerIndex.get(entity)).length;
                assertions.push({ passed: null, name: "Pairing",
                    message: `cards=${cards.length} (entity ${cards.filter(card => card.entity >= 0).length}) ` +
                        `markers=${markers.length} (entity ${markers.filter(marker => marker.entity >= 0).length}) paired=${paired}` });
            }
            return { passed: Boolean(minimap), name: "Minimap hero health renderer exists", message: minimap ? "" : "hud_minimap not found in HUD tree", assertions };
        }
    });
})();
