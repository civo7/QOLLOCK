// OWNS: Minimap hero-health indicators: one QOL bar or ring inside each paired
//       native player marker, its fill, its health band class and the marker class
//       that keeps those markers out of the circular marker clip.
// DOES NOT OWN: Native marker creation, positions, colors, roster discovery or minimap lookup.
// Native paths: shared Q.core.hud.getMinimapPanels().renderer > .map_button.player > #HoverPanel;
// shared Q.core.hud.getTopBarRosters() > PlayerDetailsContainer > #HeroContents.
(() => {
    "use strict";
    const Q = QOL, P = Q.core.panel, U = Q.utils, H = Q.core.topbarHealth;
    const FEATURE_ID = "ql_minimap_hero_health";
    const STYLE_KEY = "MINIMAP_HERO_HEALTH_STYLE";
    const STYLE_BAR = 0, STYLE_RING = 1, STYLE_COLORED_BAR = 2;
    const COLORED_CLASS = "QOLHealthColored";
    const RING_ID = "QOLMinimapHeroHealthRing";
    const BAR_ID = "QOLMinimapHeroHealthBar";
    const TRACK_ID = "QOLMinimapHeroHealthBarTrack";
    const FILL_ID = "QOLMinimapHeroHealthBarFill";
    // Enemy markers, and every marker under the scoreboard, otherwise clip to a
    // circle that hides anything drawn past the icon.
    const HOST_CLASS = "QOLMinimapHeroHealthHost";
    const BAND_CLASSES = ["QOLHealthHigh", "QOLHealthMid", "QOLHealthLow"];
    // Coarse steps keep style writes rare while health ticks during fights.
    const STEP_PERCENT = 5;
    const POLL_SECONDS = 0.5;
    // Retry backoff only while pairing is still incomplete (e.g. players loading in).
    const INCOMPLETE_RESCAN_MS = 1200;

    // The marker's HoverPanel and the card's HeroContents carry the same entity index.
    const entityOf = panel => {
        if (!P.isAlive(panel)) return -1;
        try {
            const id = panel.GetAttributeInt("PingableEntity", -1);
            return Number.isInteger(id) && id >= 0 ? id : -1;
        } catch (_) { return -1; }
    };

    // Entities seen twice are ambiguous and get no indicator rather than a guess.
    function indexByEntity(entries) {
        const byEntity = new Map();
        for (const entry of entries) {
            if (entry.entity < 0) continue;
            byEntity.set(entry.entity, byEntity.has(entry.entity) ? null : entry);
        }
        return byEntity;
    }

    function readCards(rosters) {
        const cards = [];
        for (const { players } of rosters.teams) {
            for (const row of players) {
                const slot = row.player;
                if (!P.isAlive(slot) || slot.BHasClass("LocalPlayer")) continue;
                const hero = P.findChild(row.details, "HeroContents");
                const entity = entityOf(hero);
                const fill = H.resolveFill(slot, hero);
                cards.push({
                    slot, hero, fill, entity,
                    hasStyleClip: false, rawClip: undefined, rawAttr: undefined,
                    clip: undefined, percent: NaN
                });
            }
        }
        return cards;
    }

    // The local marker carries no PingableEntity and keeps its native look.
    function readMarkers(renderer) {
        const markers = [];
        const count = renderer.GetChildCount ? renderer.GetChildCount() : 0;
        for (let i = 0; i < count; i++) {
            const marker = renderer.GetChild(i);
            if (!P.isAlive(marker) || !marker.BHasClass("player") || !marker.BHasClass("map_button") || marker.BHasClass("localplayer")) continue;
            const hover = P.findChild(marker, "HoverPanel");
            markers.push({ marker, hover, entity: entityOf(hover) });
        }
        return markers;
    }

    // Verified stable HUD hierarchy: check liveness, local-player flags and PingableEntity
    // reuse without per-tick GetParent() walks.
    function pairIsCurrent({ card, marker, hover }) {
        return P.isAlive(card.slot) && !card.slot.BHasClass("LocalPlayer") &&
            P.isAlive(card.hero) && P.isAlive(card.fill) &&
            P.isAlive(marker) && marker.BHasClass("player") && marker.BHasClass("map_button") &&
            !marker.BHasClass("localplayer") && P.isAlive(hover) &&
            entityOf(card.hero) === card.entity && entityOf(hover) === card.entity;
    }

    // Remaining health in 5% steps, or 0 when the native bar is hidden, stale or dead.
    function remainingPercent(card, marker) {
        if (!card.slot.BHasClass("HealthVisible") || card.slot.BHasClass("Dead") || marker.BHasClass("PlayerDead")) return 0;
        const percent = H.readCachedPercent(card);
        if (!Number.isFinite(percent)) return 0;
        return Math.min(100, Math.max(0, Math.round(percent / STEP_PERCENT) * STEP_PERCENT));
    }

    const bandOf = remaining => remaining < 25 ? "QOLHealthLow" : remaining < 50 ? "QOLHealthMid" : "QOLHealthHigh";

    const describePanel = (name, panel) => P.isAlive(panel)
        ? `${name} ${Math.round(panel.actuallayoutwidth)}x${Math.round(panel.actuallayoutheight)}${panel.visible ? "" : " hidden"}` : `${name} none`;

    function describeDrawing(markers) {
        const drawn = markers.filter(({ marker }) => P.findChild(marker, BAR_ID) || P.findChild(marker, RING_ID));
        return [`drawn=${drawn.length}`, ...drawn.slice(0, 3).map(({ marker }) => {
            const bar = P.findChild(marker, BAR_ID), track = P.findChild(bar, TRACK_ID);
            return [describePanel(marker.BHasClass("enemy") ? "enemy" : "ally", marker), ...(bar
                ? [describePanel("bar", bar), describePanel("track", track), describePanel("fill", P.findChild(track, FILL_ID))]
                : [describePanel("ring", P.findChild(marker, RING_ID))])].join(", ");
        })].join(" | ");
    }

    Q.core.FeatureRegistry.register({
        id: FEATURE_ID,
        enableKey: "ENABLE_MINIMAP_HERO_HEALTH",
        enabledByDefault: false,
        settings: [
            { key: "ENABLE_MINIMAP_HERO_HEALTH", type: "toggle" },
            { key: STYLE_KEY, type: "dropdown", options: Q.settings.get(STYLE_KEY).options.map(([value]) => value) }
        ],
        create(ctx) {
            const tree = P.createOwnedTree();
            // marker panel -> { panel, track, fill (bars only), remaining, banded, band }
            const indicators = new Map();
            let loop = null, renderer = null, lastRosters = null, lastMarkerCount = -1;
            let pairs = [], style = STYLE_BAR, complete = false, nextScan = 0;

            function dropIndicator(marker) {
                const record = indicators.get(marker);
                if (record) tree.remove(record.panel);
                if (P.isAlive(marker)) P.setClass(marker, HOST_CLASS, false);
                indicators.delete(marker);
            }

            function release() {
                for (const marker of indicators.keys()) dropIndicator(marker);
                tree.clear();
                renderer = null;
                lastRosters = null;
                lastMarkerCount = -1;
                pairs = [];
                complete = false;
                nextScan = 0;
            }

            function indicatorIsCurrent(record) {
                return P.isAlive(record.panel) && (style === STYLE_RING ||
                    (P.isAlive(record.track) && P.isAlive(record.fill)));
            }

            function createIndicator(marker) {
                const ringStyle = style === STYLE_RING;
                const panel = tree.create("Panel", marker, ringStyle ? RING_ID : BAR_ID, { hittest: "false" });
                if (!P.isAlive(panel)) return null;
                const track = ringStyle ? null : tree.create("Panel", panel, TRACK_ID, { hittest: "false" });
                const fill = P.isAlive(track) ? tree.create("Panel", track, FILL_ID, { hittest: "false" }) : null;
                if (!ringStyle && !P.isAlive(fill)) { tree.remove(panel); return null; }
                P.setClass(marker, HOST_CLASS, true);
                P.setClass(panel, COLORED_CLASS, style === STYLE_COLORED_BAR);
                const created = { panel, track, fill, remaining: -1, banded: style !== STYLE_BAR, band: "" };
                indicators.set(marker, created);
                return created;
            }

            function paint(record, remaining) {
                if (remaining <= 0) {
                    P.setVisible(record.panel, false);
                    record.remaining = 0;
                    return;
                }
                const band = record.banded ? bandOf(remaining) : "";
                if (record.band !== band) {
                    for (const name of BAND_CLASSES) P.setClass(record.panel, name, name === band);
                    record.band = band;
                }
                // Clipping, unlike a width change, needs no new layout.
                if (record.fill) record.fill.style.clip = `rect(0%, ${remaining}%, 100%, 0%)`;
                else record.panel.style.clip = `radial(50% 50%, 0deg, ${(remaining * 3.6).toFixed(1)}deg)`;
                if (record.remaining <= 0) P.setVisible(record.panel, true);
                record.remaining = remaining;
            }

            function applyStyle() {
                const nextStyle = Number(ctx.config.view()[STYLE_KEY]) || STYLE_BAR;
                if (nextStyle === style) return false;
                for (const marker of indicators.keys()) dropIndicator(marker);
                style = nextStyle;
                return true;
            }

            function rescan(rosters) {
                const rosterCards = readCards(rosters);
                const cards = indexByEntity(rosterCards);
                const markers = indexByEntity(readMarkers(renderer));
                pairs = [];
                for (const [entity, card] of cards) {
                    const entry = markers.get(entity);
                    if (card && entry && P.isAlive(card.fill)) {
                        pairs.push({ card, marker: entry.marker, hover: entry.hover });
                    }
                }
                const current = new Set(pairs.map(pair => pair.marker));
                for (const [marker, record] of indicators) {
                    if (!current.has(marker) || !P.isAlive(record.panel)) dropIndicator(marker);
                }
                lastRosters = rosters;
                lastMarkerCount = renderer.GetChildCount ? renderer.GetChildCount() : -1;
                complete = rosterCards.length > 0 && pairs.length === rosterCards.length;
                nextScan = complete ? Infinity : U.PerfNowMs() + INCOMPLETE_RESCAN_MS;
            }

            function update(force) {
                const hud = P.findHud($.GetContextPanel());
                if (!P.isAlive(hud)) {
                    if (renderer || pairs.length) release();
                    return;
                }
                const nextRenderer = Q.core.hud.getMinimapPanels(hud, force).renderer;
                const rosters = Q.core.hud.getTopBarRosters(hud, force);
                if (!P.isAlive(nextRenderer) || !P.isAlive(rosters.topBar)) {
                    if (renderer || pairs.length) release();
                    return;
                }
                if (nextRenderer !== renderer) {
                    release();
                    renderer = nextRenderer;
                }
                const markerCount = renderer.GetChildCount ? renderer.GetChildCount() : -1;
                const needsRescan = force ||
                    rosters !== lastRosters ||
                    markerCount !== lastMarkerCount ||
                    (!complete && U.PerfNowMs() >= nextScan) ||
                    !pairs.every(pairIsCurrent);
                if (needsRescan) rescan(rosters);

                for (const { card, marker } of pairs) {
                    const remaining = remainingPercent(card, marker);
                    let record = indicators.get(marker);
                    if (record && !indicatorIsCurrent(record)) {
                        dropIndicator(marker);
                        record = null;
                    }
                    if (remaining === (record ? record.remaining : 0)) continue;
                    if (!record && remaining > 0) record = createIndicator(marker);
                    if (record) paint(record, remaining);
                }
            }

            function onGameStateChanged() {
                if (loop) update(true);
            }

            return {
                onEnable() {
                    applyStyle();
                    ctx.events.on("engine:game_state_changed", onGameStateChanged);
                    update(true);
                    loop = Q.core.Scheduler.createPollLoop(() => update(false), POLL_SECONDS, ctx.id);
                },
                onSettingsChanged() { if (loop && applyStyle()) update(false); },
                onDisable() {
                    ctx.events.off("engine:game_state_changed", onGameStateChanged);
                    if (loop) loop.stop();
                    loop = null;
                    release();
                }
            };
        },
        test() {
            const hud = P.findHud($.GetContextPanel());
            const minimap = P.isAlive(hud) ? Q.core.hud.getMinimapPanels(hud, true).renderer : null;
            const rosters = P.isAlive(hud) ? Q.core.hud.getTopBarRosters(hud, true) : null;
            const topBar = rosters ? rosters.topBar : null;
            const assertions = [
                { passed: Boolean(minimap), name: "hud_minimap found" },
                { passed: Boolean(topBar), name: "TopBar found under HudCore" }
            ];
            if (minimap && topBar) {
                const cards = readCards(rosters), markers = readMarkers(minimap);
                const markerIndex = indexByEntity(markers);
                const paired = [...indexByEntity(cards)].filter(([entity, card]) => card && P.isAlive(card.fill) && markerIndex.get(entity)).length;
                assertions.push({
                    passed: null, name: "Pairing",
                    message: `cards=${cards.length} (entity ${cards.filter(card => card.entity >= 0).length}) ` +
                        `markers=${markers.length} (entity ${markers.filter(marker => marker.entity >= 0).length}) paired=${paired}`
                }, { passed: null, name: "Drawing", message: describeDrawing(markers) });
            }
            return { passed: Boolean(minimap), name: "Minimap hero health renderer exists", message: minimap ? "" : "hud_minimap not found in HUD tree", assertions };
        }
    });
})();
