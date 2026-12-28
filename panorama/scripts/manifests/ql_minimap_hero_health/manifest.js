// OWNS: Minimap hero-health indicators: one QOL bar or ring inside each paired
//       native player marker, its fill, its health band class and the marker class
//       that keeps those markers out of the circular marker clip.
// DOES NOT OWN: Native marker creation, positions, colors or top-bar health bars.
// Native paths: hud.xml minimap_persp > minimap_container > HudMinimapContainer >
// hud_minimap > .map_button.player > #HoverPanel; top-bar TeamsContainer > Team* >
// PlayerContents > PlayersContainer > CitadelHudTopBarPlayer > ... > #HeroContents.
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
    // Validate cached native ownership each poll. Only rescan the roster and
    // markers periodically or when a cached binding is no longer current.
    const RESCAN_MS = 1200, PAIRED_RESCAN_MS = 5000;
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

    // Entities seen twice are ambiguous and get no indicator rather than a guess.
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
                const details = P.findChild(slot, "PlayerDetailsContainer");
                const hero = P.findChild(details, "HeroContents");
                const entity = entityOf(hero);
                const fill = H.resolveFill(slot, hero);
                const fillParent = fill ? fill.GetParent() : null;
                const healthBar = fillParent ? fillParent.GetParent() : null;
                const inner = healthBar ? healthBar.GetParent() : null;
                // A card without a fill is incomplete, not a fully paired roster.
                cards.push({ slot, roster, details, hero, inner, healthBar, fillParent, fill, entity,
                    clip: undefined, percent: NaN });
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

    // Cached parent checks avoid native searches while rejecting still-live panels
    // moved out of the verified owner chain.
    const isChildOf = (panel, parent) => P.isAlive(panel) && panel.GetParent() === parent;

    function pairIsCurrent({ card, marker, hover }, renderer) {
        return isChildOf(card.slot, card.roster) && !card.slot.BHasClass("LocalPlayer") &&
            isChildOf(card.details, card.slot) && isChildOf(card.hero, card.details) &&
            isChildOf(card.inner, card.hero) && isChildOf(card.healthBar, card.inner) &&
            isChildOf(card.fillParent, card.healthBar) && isChildOf(card.fill, card.fillParent) &&
            isChildOf(marker, renderer) && marker.BHasClass("player") && marker.BHasClass("map_button") &&
            !marker.BHasClass("localplayer") && isChildOf(hover, marker) &&
            entityOf(card.hero) === card.entity && entityOf(hover) === card.entity;
    }

    // Remaining health in 5% steps, or 0 when the native bar is hidden, stale or dead.
    // The caller verifies the native binding before reading it.
    function remainingPercent(card, marker) {
        if (!card.slot.BHasClass("HealthVisible") || card.slot.BHasClass("Dead") || marker.BHasClass("PlayerDead")) return 0;
        const percent = cardPercent(card);
        if (!Number.isFinite(percent)) return 0;
        return Math.min(100, Math.max(0, Math.round(percent / STEP_PERCENT) * STEP_PERCENT));
    }

    const bandOf = remaining => remaining < 25 ? "QOLHealthLow" : remaining < 50 ? "QOLHealthMid" : "QOLHealthHigh";

    const describePanel = (name, panel) => P.isAlive(panel)
        ? `${name} ${Math.round(panel.actuallayoutwidth)}x${Math.round(panel.actuallayoutheight)}${panel.visible ? "" : " hidden"}` : `${name} none`;

    // Laid-out sizes tell an indicator that never drew from one drawn out of sight.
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
            let loop = null, renderer = null, topBar = null, nextScan = 0;
            let pairs = [], style = STYLE_BAR;

            function dropIndicator(marker) {
                const record = indicators.get(marker);
                if (record) tree.remove(record.panel);
                if (P.isAlive(marker)) P.setClass(marker, HOST_CLASS, false);
                indicators.delete(marker);
            }

            function release() {
                for (const marker of indicators.keys()) dropIndicator(marker);
                tree.clear();
                renderer = topBar = null;
                pairs = [];
                nextScan = 0;
            }

            function bound() {
                return pairs.every(pair => pairIsCurrent(pair, renderer));
            }

            function rescan() {
                const roster = readCards(topBar);
                const cards = indexByEntity(roster);
                const markers = indexByEntity(readMarkers(renderer));
                pairs = [];
                for (const [entity, card] of cards) {
                    const entry = markers.get(entity);
                    if (card && entry && P.isAlive(card.fill)) pairs.push({ card, marker: entry.marker, hover: entry.hover });
                }
                const current = new Set(pairs.map(pair => pair.marker));
                for (const [marker, record] of indicators) {
                    if (!current.has(marker) || !P.isAlive(record.panel)) dropIndicator(marker);
                }
                const complete = roster.length > 0 && pairs.length === roster.length;
                nextScan = U.PerfNowMs() + (complete ? PAIRED_RESCAN_MS : RESCAN_MS);
            }

            function indicatorIsCurrent(record, marker) {
                return isChildOf(record.panel, marker) && (style === STYLE_RING ||
                    (isChildOf(record.track, record.panel) && isChildOf(record.fill, record.track)));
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

            // Settings-only state changes through the owning lifecycle hook.
            function applyStyle() {
                const nextStyle = Number(ctx.config.view()[STYLE_KEY]) || STYLE_BAR;
                if (nextStyle === style) return false;
                for (const marker of indicators.keys()) dropIndicator(marker);
                style = nextStyle;
                return true;
            }

            // Finds the native roots and pairs heroes again.
            function refresh() {
                const hud = P.findHud($.GetContextPanel());
                const core = P.isAlive(hud) ? P.findChildByClass(hud, "HudCore") : null;
                const nextRenderer = core ? resolveRenderer(core) : null;
                const nextTop = P.findChild(core, "TopBar");
                if (nextRenderer !== renderer || nextTop !== topBar) {
                    release();
                    renderer = nextRenderer; topBar = nextTop;
                }
                if (!P.isAlive(renderer) || !P.isAlive(topBar)) return false;
                rescan();
                return true;
            }

            function update(force) {
                const current = !force && U.PerfNowMs() < nextScan && P.isAlive(renderer) && P.isAlive(topBar) && bound();
                if (!current && !refresh()) return;
                for (const { card, marker } of pairs) {
                    const remaining = remainingPercent(card, marker);
                    let record = indicators.get(marker);
                    if (record && !indicatorIsCurrent(record, marker)) {
                        dropIndicator(marker);
                        record = null;
                    }
                    if (remaining === (record ? record.remaining : 0)) continue;
                    if (!record && remaining > 0) record = createIndicator(marker);
                    if (record) paint(record, remaining);
                }
            }

            return {
                onEnable() {
                    applyStyle();
                    update(true);
                    loop = Q.core.Scheduler.createPollLoop(() => update(false), POLL_SECONDS, ctx.id);
                },
                onSettingsChanged() { if (loop && applyStyle()) update(false); },
                onDisable() {
                    if (loop) loop.stop();
                    loop = null;
                    release();
                }
            };
        },
        // Reports pairing counts so an in-game Copy Logs shows why an indicator is missing.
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
                const paired = [...indexByEntity(cards)].filter(([entity, card]) => card && P.isAlive(card.fill) && markerIndex.get(entity)).length;
                assertions.push({ passed: null, name: "Pairing",
                    message: `cards=${cards.length} (entity ${cards.filter(card => card.entity >= 0).length}) ` +
                        `markers=${markers.length} (entity ${markers.filter(marker => marker.entity >= 0).length}) paired=${paired}` },
                    { passed: null, name: "Drawing", message: describeDrawing(markers) });
            }
            return { passed: Boolean(minimap), name: "Minimap hero health renderer exists", message: minimap ? "" : "hud_minimap not found in HUD tree", assertions };
        }
    });
})();
