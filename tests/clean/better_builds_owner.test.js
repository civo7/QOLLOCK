"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { bootHud, sim } = require("./_harness");

const popupLayout = path.resolve(__dirname, "../../panorama/layout/popups/citadel_popup_build_browser.xml");
const prefix = "QolBetterBuilds";

function loadPopupScripts(context) {
    const xml = fs.readFileSync(popupLayout, "utf8");
    const rootDir = path.resolve(__dirname, "../..");
    for (const match of xml.matchAll(/<include\s+src="s2r:\/\/([^"]+)"\s*\/>/g)) {
        const rel = match[1].replace(/\.vjs_c$/, ".js");
        if (!rel.endsWith(".js")) continue;
        context.load(path.join(rootDir, rel));
    }
    assert.deepEqual(context.loadErrors, []);
}

function setupPopup() {
    const hud = bootHud();
    const { clock, doc } = hud;
    const context = new sim.Sandbox({ clock, doc, name: "better builds popup" });
    const $ = context.global.$;
    const add = (parent, id, type = "Panel", classes = "") => {
        const p = $.CreatePanel(type, parent, id || "");
        for (const cls of classes.split(/\s+/).filter(Boolean)) p.AddClass(cls);
        return p;
    };

    const manager = add(doc.root, "PopupManager");
    const popup = add(manager, "BuildPopup", "PopupBuildBrowser");
    const snippets = new Map(Array.from(fs.readFileSync(popupLayout, "utf8")
        .matchAll(/<snippet name="([^"]+)">([\s\S]+?)<\/snippet>/g), m => [m[1], m[2]]));
    const requests = [];
    const tooltips = new Map();

    const origCreate = $.CreatePanel;
    $.GetContextPanel = () => popup;
    $.CreatePanelWithCurrentContext = parent => $.CreatePanel("Panel", parent, "");
    $.CreatePanel = (type, parent, id, props) => {
        const p = origCreate(type, parent, id, props);
        if (props?.class) for (const cls of props.class.split(" ")) p.AddClass(cls);
        if (type === "CitadelAvatarImage") p.SetAccountID = () => {};
        if (type === "Image") p.SetImage = src => { p._imageSrc = src; };
        if (type === "CitadelHTMLPanel") {
            p.SetURL = url => {
                assert.match(url, /^https:\/\/relay\.blackmore\.academy\/#bg=/);
                const command = JSON.parse(decodeURIComponent(url.split("#bg=")[1]));
                requests.push({ panel: p, url, command });
            };
        }
        p.BLoadLayoutSnippet = name => {
            const stack = [];
            for (const [, close, tag, attrs, end] of snippets.get(name).matchAll(/<(\/?)(\w+)([^>]*?)(\/?)>/g)) {
                if (close) { stack.pop(); continue; }
                const attr = Object.fromEntries(Array.from(attrs.matchAll(/([\w-]+)="([^"]*)"/g), m => [m[1], m[2]]));
                const item = stack.length ? add(stack.at(-1), attr.id, tag, attr.class) : p;
                if (item === p && attr.class) for (const cls of attr.class.split(" ")) p.AddClass(cls);
                if (attr.text) item.text = attr.text;
                if (!end) stack.push(item);
            }
            return true;
        };
        return p;
    };

    const origLocalize = $.Localize;
    $.Localize = (key, source) => {
        if (key === "#hero_inferno") return "Infernus";
        if (key === "#Citadel_HeroBuilds_DefaultHeroBuild") return "Default " + source.GetDialogVariable("hero_name") + " Build";
        if (key.startsWith("{")) return source.GetAttributeString(key, key);
        return origLocalize(key, source);
    };

    const origDispatch = $.DispatchEvent;
    $.DispatchEvent = (ev, target, arg) => {
        if (ev === "UIShowTextTooltip") tooltips.set(target, arg);
        return origDispatch(ev, target, arg);
    };

    const content = add(popup, "BuildsContent");
    const selector = add(content, "HeroBuildSelector", "CitadelHeroBuildsSelector", "ShowMyBuilds");
    const header = add(selector, "", "Panel", "HeroSelectorHeader");
    const tabs = add(header, "", "Panel", "HeroSelectorTabContainer");
    const my = add(tabs, "", "Panel", "HeroSelectorTab MyBuilds");
    const publicTab = add(tabs, "", "Panel", "HeroSelectorTab PublicBuilds");
    add(my, "", "Label", "TabLabel").text = "My Builds";
    add(publicTab, "", "Label", "TabLabel").text = "Public Builds";
    const search = add(header, "", "Panel", "SearchContainer");
    const box = add(search, "SearchBox");
    add(box, "SearchTextEntry", "TextEntry");
    const main = add(selector, "", "Panel", "MainContainer");
    const list = add(main, "HeroBuildList");
    add(main, "BuildDetails");

    // Stock default row so Better Builds identifies Infernus.
    const defaultRow = add(list, "", "Panel", "HeroBuildListItem");
    defaultRow.SetAttributeString("{d:build_creator}", "0");
    defaultRow.SetAttributeString("{s:selected_hero_build_name}", "Default Infernus Build");

    // Enable Better Builds on HUD root so popup mounts.
    hud.sandbox.global.QOL.core.ConfigStore.loadFromFlat({ ENABLE_BETTER_BUILDS: 1, LANGUAGE: 0 });
    hud.sandbox.global.QOL.core.FeatureRegistry.enable("ql_better_builds");

    loadPopupScripts(context);

    const reply = (req, payload) => {
        const json = JSON.stringify(payload);
        $.DispatchEvent("HTMLTitle", req.panel, `BG1|${req.command.id}|0/1|${json}`);
    };

    return { hud, clock, context, popup, selector, list, requests, tooltips, reply };
}

test("Better Builds uses relay.blackmore.academy with 5 regions, hero.notes patch lines, and DLNS v2 titles/events", () => {
    const { clock, popup, requests, tooltips, reply } = setupPopup();

    clock.advance(300);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].command.cmd, "registry");
    assert.deepEqual(requests[0].command.regions, ["NA", "EU", "ASIA", "SA", "OCE"]);

    const hero = { id: 1, name: "Infernus", cls: "hero_inferno" };
    const groups = ["NA", "EU", "ASIA", "SA", "OCE"].map(label => ({ label }));
    const circles = { top: { position: 100 }, dlns: { events: 69, titles: 1, regularEvents: 1 } };

    // Author 101: EU #37, 53 DLNS events, 14 titles (qualifies for DLNS filter)
    // Author 102: ASIA #12, 26 DLNS events, 0 titles (dimmed DLNS ×26, does NOT qualify for DLNS filter)
    const authors = {
        "101": ["Champion", 115, 1, 37, "", 53, 1, 53, 38, 14, 69, "Champion"],
        "102": ["Contender", 114, 2, 12, "", 0, 1, 26, 11, 0, 51, "Contender"]
    };

    reply(requests[0], {
        authors,
        heroes: [hero],
        groups,
        circles,
        ranks: ["", "", "", "", "", "", "", "", "", "", "Ascendant", "Eternus"]
    });

    // Advance so hero identification triggers the hero request.
    clock.advance(900);
    assert.equal(requests.length, 2);
    assert.equal(requests[1].command.cmd, "hero");
    assert.deepEqual(requests[1].command.regions, ["NA", "EU", "ASIA", "SA", "OCE"]);

    reply(requests[1], {
        hero: {
            id: 1,
            name: "Infernus",
            cls: "hero_inferno",
            notes: {
                h: [
                    [2000, "Napalm - Initial radius increased from 0.5m to 0.75m"],
                    [1500, "Old note before build update"]
                ]
            },
            builds: [
                {
                    id: 796204,
                    n: "Burn Build",
                    a: 101,
                    u: 1800,
                    f: 42,
                    s: 25,
                    c: [2, 1, [], [[0, 1, 2100]], []],
                    w: [[101, 2200, 14, 76, 1, 80]]
                },
                {
                    id: 796205,
                    n: "Asia Build",
                    a: 102,
                    u: 1800,
                    f: 15,
                    s: 20,
                    w: [[102, 2200, 10, 50, 1, 70]]
                }
            ]
        },
        items: ["Escalating Exposure"],
        authors,
        groups,
        circles
    });

    // Activate High Elo tab.
    const tab = popup.FindChildTraverse(prefix + "TabLabel").GetParent();
    tab.activate();

    // Verify all 5 region chips exist (All regions + 5 regions = 6 chips).
    const groupRow = popup.FindChildTraverse(prefix + "Groups");
    assert.equal(groupRow.GetChildCount(), 6);
    assert.deepEqual(
        Array.from({ length: 6 }, (_, i) => groupRow.GetChild(i).FindChildTraverse(prefix + "ChipLabel").text),
        ["All regions", "NA", "EU", "ASIA", "SA", "OCE"]
    );

    // Verify both rows rendered with accurate DLNS pills and hero.notes patch tooltip.
    const listPanel = popup.FindChildTraverse(prefix + "List");
    assert.equal(listPanel.GetChildCount(), 2);

    const row0 = listPanel.GetChild(0);
    assert.equal(row0.FindChildTraverse(prefix + "Dlns").text, "DLNS 14W");
    assert.equal(row0.FindChildTraverse(prefix + "Dlns").BHasClass(prefix + "PillDlnsFew"), false);

    const patchPill = row0.FindChildTraverse(prefix + "Patch");
    patchPill._fire("onmouseover");
    const patchTip = tooltips.get(patchPill) || "";
    assert.match(patchTip, /Napalm - Initial radius increased from 0\.5m to 0\.75m/);
    assert.doesNotMatch(patchTip, /Old note before build update/);

    const row1 = listPanel.GetChild(1);
    assert.equal(row1.FindChildTraverse(prefix + "Board").text, "ASIA #12");
    assert.equal(row1.FindChildTraverse(prefix + "Dlns").text, "DLNS ×26");
    assert.equal(row1.FindChildTraverse(prefix + "Dlns").BHasClass(prefix + "PillDlnsFew"), true);

    // Verify DLNS tier chip tooltip reflects titles criterion and filters to title winners only.
    const tierRow = popup.FindChildTraverse(prefix + "Tiers");
    const dlnsChip = tierRow.GetChild(2);
    dlnsChip._fire("onmouseover");
    assert.match(tooltips.get(dlnsChip) || "", /1\+ Deadlock Night Shift titles/);
    dlnsChip.activate();
    assert.equal(listPanel.GetChildCount(), 1);
    assert.equal(listPanel.GetChild(0).FindChildTraverse(prefix + "Name").text, "Burn Build");

    // Verify ASIA region filter shows Contender when switching back to Trusted tier.
    tierRow.GetChild(0).activate();
    groupRow.GetChild(3).activate(); // ASIA
    assert.equal(listPanel.GetChildCount(), 1);
    assert.equal(listPanel.GetChild(0).FindChildTraverse(prefix + "Name").text, "Asia Build");

    // Verify freshness credit tooltip points to builds.blackmore.academy.
    const freshness = popup.FindChildTraverse(prefix + "Freshness");
    freshness._fire("onmouseover");
    assert.match(tooltips.get(freshness) || "", /builds\.blackmore\.academy/);
    assert.deepEqual(clock.errors, []);
});
