// FG owns its portrait; native gold/level panels keep their original bindings (cached).
(() => {
    "use strict";
    const U = QOL.utils;
    const P = QOL.core.panel;
    const heroIcons = {
        hero_inferno: "inferno_sm_psd", hero_gigawatt: "gigawatt_sm_psd", hero_hornet: "hornet_sm_png",
        hero_ghost: "spectre_sm_psd", hero_atlas: "bull_sm_psd", hero_wraith: "wraith_sm_psd",
        hero_forge: "engineer_sm_psd", hero_chrono: "chrono_sm_psd", hero_dynamo: "sumo_sm_psd",
        hero_kelvin: "kelvin_sm_psd", hero_haze: "haze_sm_psd", hero_astro: "astro_sm_psd",
        hero_bebop: "bebop_sm_psd", hero_nano: "nano_sm_psd", hero_orion: "archer_sm_psd",
        hero_krill: "digger_sm_psd", hero_shiv: "shiv_sm_psd", hero_tengu: "tengu_sm_psd",
        hero_kali: "kali_sm_psd", hero_warden: "warden_sm_psd", hero_yamato: "yamato_sm_psd",
        hero_lash: "lash_sm_psd", hero_viscous: "viscous_sm_psd", hero_gunslinger: "gunslinger_sm_psd",
        hero_yakuza: "yakuza_sm_psd", hero_genericperson: "genericperson_sm_psd", hero_tokamak: "tokamak_sm_psd",
        hero_wrecker: "wrecker_sm_psd", hero_rutger: "rutger_sm_psd", hero_synth: "synth_sm_psd",
        hero_thumper: "thumper_sm_psd", hero_mirage: "mirage_sm_psd", hero_slork: "slork_sm_psd",
        hero_cadence: "cadence_sm_psd", hero_targetdummy: "targetdummy_sm_psd", hero_viper: "kali_sm_psd",
        hero_vandal: "vandal_sm_psd", hero_magician: "magician_sm_psd", hero_trapper: "trapper_sm_psd",
        hero_operative: "operative_sm_psd", hero_vampirebat: "vampirebat_sm_psd", hero_drifter: "drifter_sm_psd",
        hero_priest: "priest_sm_psd", hero_frank: "frank_sm_psd", hero_bookworm: "bookworm_sm_psd",
        hero_boho: "hornet_sm_png", hero_doorman: "doorman_sm_psd", hero_skyrunner: "skyrunner_sm_psd",
        hero_swan: "swan_sm_psd", hero_punkgoat: "punkgoat_sm_psd", hero_graf: "graf_sm_psd",
        hero_fortuna: "fortuna_sm_psd", hero_necro: "necro_sm_psd", hero_fencer: "fencer_sm_psd",
        hero_familiar: "familiar_sm_psd", hero_werewolf: "werewolf_sm_psd", hero_unicorn: "unicorn_sm_psd"
    };
    const portraitStyles = {
        visibility: "visible", opacity: "1", ignoreParentFlow: "true",
        horizontalAlign: "center", verticalAlign: "center",
        x: "0px", y: "161px", margin: "0px", width: "48px", height: "48px",
        uiScale: "100%", transform: "rotateZ(-90deg)", borderRadius: "50%",
        overflow: "clip", zIndex: "105"
    };

    QOL.healthbar.registerVariant("fg", function() {
        const probe = QOL.core.heroProbe.createReader();
        const barsSource = QOL.panelCache.createIdResolver("hud_health_bars", {
            retryMs: 400,
            validateOwnerPath: true,
            refreshMs: 1000,
            ownerPath: [
                { id: "Hud", optional: true }, { className: "HudCore" }, "gameplay_hud",
                "health_and_abilities_container", { id: "QOLHealthbarGeometry", optional: true }, "HealthBarContent"
            ]
        });
        let portrait = null, anchorCache = null, hero = "", styleSig = null;
        let portraitVisible = null, nextHeroCheckMs = 0;

        function releasePortrait() {
            if (U.IsPanelValid(portrait) && portraitVisible !== false) portrait.visible = false;
            P.delete(portrait);
            portrait = null;
            anchorCache = null;
            hero = "";
            styleSig = null;
            portraitVisible = null;
            nextHeroCheckMs = 0;
            probe.reset();
        }

        function reset() {
            releasePortrait();
            barsSource.reset();
        }

        function setPortraitVisible(visible) {
            if (!U.IsPanelValid(portrait) || portraitVisible === visible) return;
            portrait.visible = visible;
            portraitVisible = visible;
        }

        function update(root, cfg) {
            if (Number(cfg && cfg.HEALTHBAR_TYPE) !== 2 || !U.IsPanelValid(root)) { reset(); return; }
            const now = U.PerfNowMs();
            const bars = barsSource.resolve(root);
            let anchor = anchorCache;
            if (!anchor || !P.isAlive(anchor) || !P.isAlive(portrait) || portrait.GetParent() !== anchor ||
                !P.isWithin(anchor, bars)) {
                const line = P.findChildByClass(bars, "health_bar_line");
                anchor = P.findChildByClass(line, "health_bar_border");
                anchorCache = anchor;
            }
            if (portrait && (!anchor || !P.isAlive(portrait) || portrait.GetParent() !== anchor)) releasePortrait();
            if (!anchor) return;
            if (!portrait) {
                portrait = P.create("Image", anchor, "QOLFGPortrait");
                if (!portrait) return;
                portrait.AddClass("qol_fg_portrait");
                portrait.hittest = false;
                setPortraitVisible(false);
            }
            if (styleSig === null) styleSig = P.syncStyles(portrait, portraitStyles, styleSig).sig;
            if (now < nextHeroCheckMs) {
                setPortraitVisible(!!hero);
                return;
            }
            const nextHero = probe.readHeroFromPregame(root) || probe.readHeroFromCrosshair(root) || probe.readHeroFromTopBar(root);
            if (!nextHero || !Object.prototype.hasOwnProperty.call(heroIcons, nextHero)) {
                setPortraitVisible(false);
                hero = "";
                nextHeroCheckMs = now + 1500;
                return;
            }
            if (nextHero !== hero) {
                portrait.SetImage("s2r://panorama/images/heroes/" + heroIcons[nextHero] + ".vtex");
                hero = nextHero;
            }
            nextHeroCheckMs = now + 5000;
            setPortraitVisible(true);
        }

        return { update, release: reset, isActive: () => U.IsPanelValid(portrait), hasHero: () => !!hero && U.IsPanelValid(portrait) };
    });
})();
