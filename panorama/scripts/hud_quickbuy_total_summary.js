// Context: hud_quickbuy.xml; independent from the HUD FeatureRegistry and QOL services.
(() => {
    "use strict";
const quickbuyUpcomingPreviewSlots=[
	{
		rootId:'QuickbuyUpcomingPreview2',
		entryPanelId:'QuickbuyPreview2Entry',
		soulsLabelId:'QuickbuyUpcomingPreview2SoulsNeededLabel',
		queueIndex:1
	},
	{
		rootId:'QuickbuyUpcomingPreview3',
		entryPanelId:'QuickbuyPreview3Entry',
		soulsLabelId:'QuickbuyUpcomingPreview3SoulsNeededLabel',
		queueIndex:2
	},
	{
		rootId:'QuickbuyUpcomingPreview4',
		entryPanelId:'QuickbuyPreview4Entry',
		soulsLabelId:'QuickbuyUpcomingPreview4SoulsNeededLabel',
		queueIndex:3
	},
	{
		rootId:'QuickbuyUpcomingPreview5',
		entryPanelId:'QuickbuyPreview5Entry',
		soulsLabelId:'QuickbuyUpcomingPreview5SoulsNeededLabel',
		queueIndex:4
	}
];
const QUICKBUY_ITEM_NAME_ALIASES={
	'basic magazine':'extended magazine',
	'dispel magic':'debuff remover',
	'mystic reach':'mystic expansion',
	'mystic regen':'mystic regeneration',
	'improved cooldown':'compress cooldown',
	'sharp shooter':'sharpshooter',
	'spellslinger headshots':'spirit rend'
};
const QUICKBUY_RAW_RECIPE_COMPONENTS={
	'Aerial Supremacy':['Stamina Mastery'],
	'Apex Combat':['Ricochet'],
	'Arcane Surge':['Extra Stamina'],
	'Arctic Blast':['Cold Front'],
	'Armor Piercing Rounds':['High-Velocity Rounds'],
	'Ballistic Enchantment':['Mystic Expansion'],
	'Boundless Spirit':['Improved Spirit'],
	'Burst Fire':['Rapid Rounds'],
	'Capacitor':['Tesla Bullets'],
	'Colossus':['Extra Health'],
	'Crippling Headshot':['Weakening Headshot'],
	'Crushing Fists':['Melee Charge'],
	'Cultist Sacrifice':['Monster Rounds'],
	'Disarming Hex':['Rusted Barrel'],
	'Divine Barrier':['Guardian Ward'],
	'Enduring Speed':['Sprint Boots'],
	'Escalating Exposure':['Mystic Vulnerability'],
	'Escalating Resilience':['Extended Magazine'],
	'Express Shot':['High-Velocity Rounds'],
	'Focus Lens':['Spirit Sap'],
	'Fortitude':['Extra Health'],
	'Fury Trance':['Bullet Lifesteal'],
	'Greater Expansion':['Mystic Expansion'],
	'Guardian Ward':['Grit'],
	'Headhunter':['Headshot Booster'],
	'Healing Booster':['Extra Regen'],
	'Healing Nova':['Healing Rite'],
	'Healing Tempo':['Healing Booster'],
	'Improved Spirit':['Extra Spirit'],
	'Indomitable':['Reactive Barrier'],
	'Infuser':['Spirit Lifesteal'],
	'Juggernaut':['Enduring Speed'],
	'Kinetic Dash':['Extra Stamina'],
	'Leech':['Bullet Lifesteal','Spirit Lifesteal'],
	'Lifestrike':['Melee Lifesteal'],
	'Lightning Scroll':['Mystic Slow'],
	'Mercurial Magnum':['Quicksilver Reload'],
	'Opening Rounds':['High-Velocity Rounds'],
	'Point Blank':['Close Quarters'],
	'Radiant Regeneration':['Mystic Regeneration'],
	'Rapid Recharge':['Extra Charge'],
	'Reactive Barrier':['Grit'],
	'Rescue Beam':['Healing Rite'],
	'Sharpshooter':['Long Range','High-Velocity Rounds'],
	'Spellbreaker':['Debuff Reducer'],
	'Spirit Rend':['Spirit Shredder Bullets'],
	'Spirit Shielding':['Grit'],
	'Spirit Snatch':['Spirit Strike'],
	'Spiritual Overflow':['Spirit Lifesteal'],
	'Stamina Mastery':['Extra Stamina'],
	'Superior Cooldown':['Compress Cooldown'],
	'Superior Duration':['Duration Extender'],
	'Surge of Power':['Extra Spirit'],
	'Swift Striker':['Rapid Rounds'],
	'Tankbuster':['Mystic Burst'],
	'Timeless Emblem':['Transcendent Cooldown'],
	'Titanic Magazine':['Extended Magazine'],
	'Transcendent Cooldown':['Superior Cooldown'],
	'Trophy Collector':['Sprint Boots'],
	'Unstoppable':['Debuff Reducer'],
	'Vampiric Burst':['Bullet Lifesteal'],
	'Veil Walker':['Sprint Boots'],
	'Vortex Web':['Slowing Hex'],
	'Weapon Shielding':['Grit'],
	'Weighted Shots':['Slowing Bullets']
};
function ParseQuickbuySoulsCost(costText){
	if(!costText)return 0;
	let digits=costText.toString().match(/\d+/g);
	if(!digits||digits.length===0)return 0;
	let soulsCost=parseInt(digits.join(''),10);
	return isFinite(soulsCost)?soulsCost:0;
}

function NormalizeQuickbuyItemName(itemNameText){
	if(!itemNameText)return '';
	return itemNameText.toString().replace(/\s+/g,' ').replace(/^\s+|\s+$/g,'');
}

function CanonicalizeQuickbuyItemName(itemNameText){
	let normalizedItemName=NormalizeQuickbuyItemName(itemNameText)
		.toLowerCase()
		.replace(/[^a-z0-9]+/g,' ')
		.replace(/\s+/g,' ')
		.replace(/^\s+|\s+$/g,'');

	if (Object.prototype.hasOwnProperty.call(QUICKBUY_ITEM_NAME_ALIASES, normalizedItemName)) {
		return QUICKBUY_ITEM_NAME_ALIASES[normalizedItemName];
	}
	return normalizedItemName;
}

function InitializeQuickbuyRecipeComponents(){
	for(let upgradeName in QUICKBUY_RAW_RECIPE_COMPONENTS){
		if(!QUICKBUY_RAW_RECIPE_COMPONENTS.hasOwnProperty(upgradeName))continue;
		let canonicalUpgradeName=CanonicalizeQuickbuyItemName(upgradeName);
		QUICKBUY_RECIPE_COMPONENTS[canonicalUpgradeName]=[];
		for(let componentIndex=0;componentIndex<QUICKBUY_RAW_RECIPE_COMPONENTS[upgradeName].length;componentIndex++){
			QUICKBUY_RECIPE_COMPONENTS[canonicalUpgradeName].push(CanonicalizeQuickbuyItemName(QUICKBUY_RAW_RECIPE_COMPONENTS[upgradeName][componentIndex]));
		}
	}
}

function GetQuickbuySellQueueSoulsCredit(quickbuySellQueueEntries){
	let totalSellSoulsCredit=0;
	for(let sellIndex=0;sellIndex<quickbuySellQueueEntries.length;sellIndex++)totalSellSoulsCredit+=quickbuySellQueueEntries[sellIndex].sellSoulsCredit;
	return totalSellSoulsCredit;
}

function BuildQuickbuyQueueCostProgress(quickbuyQueueEntries,currentSoulsAmount,quickbuySellQueueEntries){
	let adjustedQuickbuyTotalSoulsCost=0;
	let runningQuickbuySoulsCost=0;
	const componentPurchasePoolByName = Object.create(null);
	let availableSoulsAmount=currentSoulsAmount+GetQuickbuySellQueueSoulsCredit(quickbuySellQueueEntries);
	let queueIndex=0,componentIndex=0;

	for(queueIndex=0;queueIndex<quickbuyQueueEntries.length;queueIndex++){
		let quickbuyQueueEntry=quickbuyQueueEntries[queueIndex];
		quickbuyQueueEntry.effectiveSoulsCost=quickbuyQueueEntry.baseSoulsCost;
		if(!quickbuyQueueEntry.itemKey)continue;
		if(!componentPurchasePoolByName[quickbuyQueueEntry.itemKey])componentPurchasePoolByName[quickbuyQueueEntry.itemKey]=[];
		componentPurchasePoolByName[quickbuyQueueEntry.itemKey].push({
			queueIndex:queueIndex,
			baseSoulsCost:quickbuyQueueEntry.baseSoulsCost,
			isConsumedByLaterUpgrade:false
		});
	}

	for(queueIndex=0;queueIndex<quickbuyQueueEntries.length;queueIndex++){
		let queuedUpgradeName=quickbuyQueueEntries[queueIndex].itemKey;
		let requiredComponentNames=QUICKBUY_RECIPE_COMPONENTS[queuedUpgradeName];
		if(!requiredComponentNames)continue;

		for(componentIndex=0;componentIndex<requiredComponentNames.length;componentIndex++){
			let requiredComponentName=requiredComponentNames[componentIndex];
			let purchasedComponentPool=componentPurchasePoolByName[requiredComponentName];
			if(!purchasedComponentPool)continue;

			for(let purchasedComponentIndex=0;purchasedComponentIndex<purchasedComponentPool.length;purchasedComponentIndex++){
				let purchasedComponent=purchasedComponentPool[purchasedComponentIndex];
				if(purchasedComponent.isConsumedByLaterUpgrade)continue;
				if(purchasedComponent.queueIndex>=queueIndex)continue;

				quickbuyQueueEntries[queueIndex].effectiveSoulsCost-=purchasedComponent.baseSoulsCost;
				purchasedComponent.isConsumedByLaterUpgrade=true;
				break;
			}
		}
	}

	for(queueIndex=0;queueIndex<quickbuyQueueEntries.length;queueIndex++){
		let queueEntry=quickbuyQueueEntries[queueIndex];
		if(queueEntry.effectiveSoulsCost<0)queueEntry.effectiveSoulsCost=0;
		runningQuickbuySoulsCost+=queueEntry.effectiveSoulsCost;
		queueEntry.cumulativeSoulsCost=runningQuickbuySoulsCost;
		queueEntry.remainingSoulsCost=runningQuickbuySoulsCost-availableSoulsAmount;
		if(queueEntry.remainingSoulsCost<0)queueEntry.remainingSoulsCost=0;
	}

	adjustedQuickbuyTotalSoulsCost=runningQuickbuySoulsCost-GetQuickbuySellQueueSoulsCredit(quickbuySellQueueEntries);
	return adjustedQuickbuyTotalSoulsCost<0?0:adjustedQuickbuyTotalSoulsCost;
}

    const POLL_SECONDS = 2.0;
    const DISABLED_POLL_SECONDS = 5.0;
    const ACTIVE_POLL_SECONDS = 0.25;
    const simulatedClock = typeof __hostNowMs !== 'undefined';
    const COMBAT_CLOSED_SHOP_POLL_SECONDS = simulatedClock ? 0.25 : 0.5;
    // The HUD Scheduler uses the same Date.now() grid, in a separate context.
    const HUD_GRID_MS = 50;
    const HUD_GRID_TOLERANCE_MS = 8;
    const EVENT_REFRESH_SECONDS = 0.05;
    const RECHECK_MS = 1000;
    const CHAT_COOLDOWN_MS = 1000;
    const CHAT_RETRY_DELAYS = [0, 0.008, 0.012, 0.016, 0.032];
    const QUICKBUY_RECIPE_COMPONENTS = Object.create(null);
    const ICON_CLASSES = ['hasAbility', 'isWeapon', 'isArmor', 'isTech', 'isTier0', 'isTier5',
        'HideModTierLabel', 'isEnhanced', 'hasUpgradeLevel', 'isCorrupted', 'isActiveItem',
        'Locked', 'unowned', 'owned', 'newSlotUnlocked', 'IsNewItem'];
    const TIER_CLASSES = ['ModTierLevel1', 'ModTierLevel2', 'ModTierLevel3', 'ModTierLevel4', 'ModTierLevel5'];
    const DRAG_CLASSES = ['DraggingOutside', 'IsBeingDragged', 'IsDragSource', 'IsDragTarget', 'Dragging'];
    const records = new Map();
    const retiring = new WeakSet();
    const bindings = new WeakMap();
    const tasks = new Map();
    let owner = null, running = true, frame = 0, generation = 0;
    let pollHandle = null, eventHandle = null, lastShopOpen = false, lastChatSubmitMs = 0, notifyEnabled = false, wasActive = false;

    function isAlive(panel) {
        try { return !!panel && typeof panel.IsValid === 'function' && panel.IsValid(); } catch (_) { return false; }
    }

    function belongsTo(panel, owner) {
        for (let depth = 0; depth < 64 && isAlive(panel); depth++) {
            if (panel === owner) return true;
            try { panel = panel.GetParent(); } catch (_) { return false; }
        }
        return false;
    }

    function child(panel, id) {
        try { const found = isAlive(panel) && panel.FindChild(id); return isAlive(found) ? found : null; }
        catch (_) { return null; }
    }

    function childClass(panel, name) {
        if (!isAlive(panel)) return null;
        const count = panel.GetChildCount();
        for (let i = 0; i < count; i++) {
            const candidate = panel.GetChild(i);
            if (isAlive(candidate) && candidate.BHasClass(name)) return candidate;
        }
        return null;
    }

    function nativeHost(context) {
        const chain = ancestors(context);
        const root = chain[chain.length - 1];
        const hud = root.id === 'Hud' ? root : child(root, 'Hud') || root;
        const core = childClass(hud, 'HudCore');
        const stats = child(core, 'StatsAndModsContainer');
        const lower = child(stats, 'LowerLeft');
        const host = child(lower, 'CitadelHudQuickbuy');
        if (!host || (host !== context && host !== chain[1])) return null;
        return { context, chain, hud, core, stats, lower, host };
    }

    function queueOwner() {
        return childClass(child(owner.context, 'QuickBuyQueueContainer'), 'QuickbuyQueueOuter');
    }

    function ancestors(panel) {
        const result = [];
        for (let depth = 0; depth < 64 && isAlive(panel); depth++) {
            result.push(panel);
            try { panel = panel.GetParent(); } catch (_) { break; }
        }
        return result;
    }

    function readModel() {
        const { chain, hud, host, stats } = owner;
        const active = name => chain.some(panel => panel.BHasClass(name));
        let count = 3;
        for (let i = 0; i < chain.length && i < 6; i++) {
            const value = chain[i].GetAttributeInt('qol_enhanced_quickbuy_count', -1);
            if (value >= 1) { count = value; break; }
        }
        return { enhanced: active('enhanced_quickbuy_active'), notify: active('shop_click_to_notify_active'),
            count: Math.max(1, Math.min(quickbuyUpcomingPreviewSlots.length + 1, Math.round(Number(count)) || 3)),
            shopOpen: !!(stats?.BHasClass('gShopOpen') || hud.BHasClass('gShopOpen') || host.BHasClass('gShopOpen')),
            hideout: active('connectedToHideout') };
    }

    function record(panel) {
        if (!records.has(panel)) records.set(panel, { styles: new Map(), classes: new Map(), text: 0, image: 0, imagePath: undefined, events: new Map() });
        return records.get(panel);
    }

    function style(panel, property, value) {
        if (!isAlive(panel)) return;
        const owned = record(panel).styles;
        let entry = owned.get(property);
        if (!entry) { entry = { value: null, seen: frame }; owned.set(property, entry); }
        entry.seen = frame;
        if (entry.value !== value) {
            panel.style[property] = value;
            entry.value = value;
        }
    }

    function cls(panel, name, active) {
        if (!isAlive(panel)) return;
        record(panel).classes.set(name, frame);
        if (panel.BHasClass(name) !== !!active) panel.SetHasClass(name, !!active);
    }

    function text(panel, value) {
        if (!isAlive(panel)) return;
        record(panel).text = frame;
        const desired = String(value);
        if (panel.text !== desired) panel.text = desired;
    }

    function image(panel, path) {
        if (!isAlive(panel)) return;
        const rec = record(panel);
        rec.image = frame;
        const desired = path || '';
        if (rec.imagePath !== desired) {
            panel.SetImage(desired);
            rec.imagePath = desired;
        }
    }

    function panelEvent(panel, name, callback, key, guard = () => true) {
        if (!isAlive(panel)) return;
        const events = record(panel).events;
        let entry = events.get(name);
        if (!entry) { entry = { active: true, seen: frame, callback: null, key: null }; events.set(name, entry); }
        entry.active = true; entry.seen = frame; entry.callback = callback; entry.guard = guard;
        if (entry.key === key) return;
        // Publish the key after the native write succeeds. A failed binding must retry.
        panel.SetPanelEvent(name, () => { if (running && entry.active && isAlive(panel) && entry.guard()) entry.callback(); });
        entry.key = key;
    }

    function releaseProperty(panel, property) {
        // This independent context owns both font components on cost labels.
        // Panorama stores them together; clearing either alias is a void no-op.
        const name = property === 'fontSize' || property === 'fontWeight' ? 'font' :
            property.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
        try { return panel.ClearPropertyFromCode(name) !== false; }
        catch (_) { return false; }
    }

    function releaseRecord(panel, all = false) {
        const owned = records.get(panel);
        if (!owned) return;
        const binding = bindings.get(panel);
        if (!isAlive(panel)) {
            if (binding) binding.active = false;
            for (const event of owned.events.values()) event.active = false;
            records.delete(panel); return;
        }
        if (binding && (all || binding.seen !== frame)) binding.active = false;
        for (const [property, entry] of owned.styles) {
            if ((all || entry.seen !== frame) && releaseProperty(panel, property)) owned.styles.delete(property);
        }
        for (const [name, seen] of owned.classes) {
            if (all || seen !== frame) {
                try {
                    if (panel.BHasClass(name)) panel.SetHasClass(name, false);
                    owned.classes.delete(name);
                } catch (e) { $.Msg('[QOLLock][QuickBuy] release class: ' + String(e)); }
            }
        }
        if (owned.text && (all || owned.text !== frame)) {
            try { if (panel.text !== '0') panel.text = '0'; owned.text = 0; }
            catch (e) { $.Msg('[QOLLock][QuickBuy] release text: ' + String(e)); }
        }
        if (owned.image && (all || owned.image !== frame)) {
            try { panel.SetImage(''); owned.image = 0; owned.imagePath = undefined; }
            catch (e) { $.Msg('[QOLLock][QuickBuy] release image: ' + String(e)); }
        }
        for (const [name, event] of owned.events) {
            if (all || event.seen !== frame) {
                event.active = false;
                try {
                    if (typeof panel.ClearPanelEvent === 'function') panel.ClearPanelEvent(name);
                    else panel.SetPanelEvent(name, () => {});
                    owned.events.delete(name);
                } catch (e) { $.Msg('[QOLLock][QuickBuy] release event: ' + String(e)); }
            }
        }
        if (owned.styles.size || owned.classes.size || owned.text || owned.image || owned.events.size || binding?.active) return;
        if (owned.created) {
            panel.visible = false;
            retiring.add(panel);
            panel.DeleteAsync(0);
        }
        records.delete(panel);
    }

    function sweep(all = false) {
        for (const panel of records.keys()) releaseRecord(panel, all);
    }

    function cancelTasks(group = null) {
        for (const [handle, task] of tasks) if (group === null || task.group === group) {
            $.CancelScheduled(handle); tasks.delete(handle);
        }
    }

    function schedule(callback, delay, group, guard = () => true) {
        const token = generation;
        const handle = $.Schedule(delay, () => {
            if (!tasks.delete(handle)) return;
            if (!running || token !== generation || !liveGeneration() || !guard()) return;
            try { callback(); } catch (e) { $.Msg('[QOLLock][QuickBuy] ' + group + ': ' + String(e)); }
        });
        tasks.set(handle, { group });
    }

    function cancelPoll() {
        if (pollHandle !== null) { $.CancelScheduled(pollHandle); pollHandle = null; }
    }

    function shutdown() {
        running = false; generation++;
        cancelPoll(); cancelTasks();
        try { sweep(true); } catch (e) { $.Msg('[QOLLock][QuickBuy] release: ' + String(e)); }
        if (eventHandle !== null && typeof $.UnregisterForUnhandledEvent === 'function') {
            $.UnregisterForUnhandledEvent('CitadelQuickbuyItemsChanged', eventHandle);
            eventHandle = null;
        }
        records.clear(); owner = null;
    }

    function sameOwner(current) {
        return current && owner && current.chain.length === owner.chain.length &&
            current.chain.every((panel, i) => panel === owner.chain[i]);
    }

    function liveGeneration() {
        try {
            return owner && isAlive(owner.context) && $.GetContextPanel() === owner.context &&
                sameOwner(nativeHost(owner.context));
        } catch (_) { return false; }
    }

    function discover(force) {
        let context;
        try { context = $.GetContextPanel(); } catch (_) { shutdown(); return false; }
        if (!isAlive(context)) { shutdown(); return false; }
        const now = Date.now();
        if (!force && owner?.context === context && now < owner.refreshAt &&
            owner.chain.every((panel, i) => isAlive(panel) && (i === owner.chain.length - 1 || panel.GetParent() === owner.chain[i + 1]))) return true;

        const current = nativeHost(context);
        if (!current) {
            // Retry an unmounted layout, but stop a previously bound orphan.
            if (owner) shutdown();
            return false;
        }
        if (!sameOwner(current)) {
            generation++; cancelTasks(); sweep(true);
            lastShopOpen = false; notifyEnabled = false;
        }
        current.refreshAt = now + RECHECK_MS;
        owner = current;
        return true;
    }

    function collect(owner) {
        const items = [];
        function visit(panel, depth) {
            if (!isAlive(panel) || depth > 64) return;
            // A row owns its controls and icons. Only wrappers can contain more rows.
            if (panel.BHasClass('QuickbuyItem')) {
                items.push(panel);
                return;
            }
            const count = panel.GetChildCount();
            for (let i = 0; i < count; i++) visit(panel.GetChild(i), depth + 1);
        }
        visit(owner, 0);
        return items;
    }

function BuildQuickbuyIconKeyMap(){
	const map=Object.create(null);
	if(typeof MOD_ICONS==='undefined'||!MOD_ICONS)return map;
	for(let name in MOD_ICONS){
		if(!Object.prototype.hasOwnProperty.call(MOD_ICONS,name))continue;
		const match=String(MOD_ICONS[name]||'').match(/([^/\\"]+?)(?:\.[a-z0-9_]+)?["')]*$/i);
		if(match&&match[1])map[match[1].toLowerCase()]=CanonicalizeQuickbuyItemName(name);
	}
	return map;
}
const QUICKBUY_ICON_TO_KEY=BuildQuickbuyIconKeyMap();

function readIconItemKey(img){
	if(!isAlive(img))return '';
	for(const attr of ['src','defaultsrc']){
		const raw=img.GetAttributeString(attr,'')||'';
		if(!raw||raw==='none')continue;
		const match=raw.match(/([^/\\]+?)(?:\.[a-z0-9_]+)?$/i);
		if(match&&match[1]){
			const key=QUICKBUY_ICON_TO_KEY[match[1].toLowerCase()];
			if(key)return key;
		}
	}
	return '';
}

    function iconParts(content) {
        const icon = child(content, 'ModIcon');
        const container = child(icon, 'modIconContainer');
        return { icon, image: child(child(container, 'mod_icon_background'), 'ModIconImage'),
            tier: child(child(container, 'TierContainer'), 'mod_tier_label') };
    }

    // Only actual purchase rows need these controls. Previews and toasts stay native.
    function extra(parent, type, id, before) {
        if (!parent) return null;
        const current = child(parent, id);
        if (current && !retiring.has(current)) return current;
        const panel = $.CreatePanel(type, parent, id);
        record(panel).created = true;
        if (type === 'Label') panel.hittest = false;
        if (before) parent.MoveChildBefore(panel, before);
        return panel;
    }

    function bindItem(itemPanel, selling) {
        const content = child(itemPanel, 'ItemContentPanel');
        const names = childClass(content, 'NamePanel');
        const costs = childClass(names, 'CostPanel');
        const controls = child(itemPanel, 'ControlIcons');
        const cost = child(costs, 'ModCost'), reorder = child(controls, 'ReorderButton');
        if (selling) return { itemPanel, cost, reorder };
        const before = child(costs, 'ExceedItemSlotLabel');
        const divider = extra(costs, 'Label', 'QueueRemainingSoulsDivider', before);
        const remaining = extra(costs, 'Label', 'QueueRemainingSoulsLabel', before);
        const notify = notifyEnabled ? extra(controls, 'Panel', 'NotifyButton', child(controls, 'DeleteButton')) : null;
        return { itemPanel, content, cost, reorder, name: child(names, 'ModName'), notify, remaining, divider,
            goldIcon: childClass(costs, 'goldIcon'), icon: iconParts(content) };
    }

    function bindPreviews(entries, count) {
        const previews = [];
        if (entries.length < 2 || count < 2) return previews;
        const container = child(owner.context, 'QuickbuyUpcomingPreviewContainer');
        for (const slot of quickbuyUpcomingPreviewSlots) {
            const entry = entries[slot.queueIndex];
            if (!entry || slot.queueIndex >= count) break;
            const panel = child(container, slot.rootId);
            const target = child(childClass(panel, 'QuickbuyUpcomingMini'), slot.entryPanelId);
            const label = child(childClass(panel, 'QuickbuyUpcomingPreviewSoulsNeeded'), slot.soulsLabelId);
            previews.push({ entry, panel, label, icon: iconParts(child(target, 'ItemContentPanel')) });
        }
        return previews;
    }

    // One snapshot for the layout, not independent, indefinitely live ID hits.
    function bindLayout(count) {
        const { context, lower } = owner;
        const outer = queueOwner();
        const queue = child(outer, 'QuickbuyQueue'), sellQueue = child(outer, 'QuickbuySellQueue');
        const entries = collect(queue).map(panel => bindItem(panel, false));
        const sales = collect(sellQueue).map(panel => bindItem(panel, true));
        const wallet = child(child(lower, 'gold_and_ap_container'), 'hudGoldContainer');
        const gold = child(child(wallet, 'CurrentGoldAmount'), 'hudCurGoldLabel');
        const summary = child(childClass(context, 'QuickbuyShopSummaryContainer'), 'QuickbuyShopTotalSummary');
        const totalRow = childClass(childClass(summary, 'Labels'), 'QuickbuyShopTotalCostRow');
        const total = child(totalRow, 'QuickbuyShopTotalCostLabel');
        const next = child(child(context, 'QuickbuyNextSoulsNeeded'), 'QuickbuyNextSoulsNeededLabel');
        return { queue, sellQueue, entries, sales, gold, total, next, count, notifyEnabled, previews: bindPreviews(entries, count) };
    }

    function lostRowInput(row) {
        return !isAlive(row.itemPanel) || (row.cost && !isAlive(row.cost)) || (row.name && !isAlive(row.name));
    }

    function needsLayout(layout, count) {
        return layout?.count !== count || layout.notifyEnabled !== notifyEnabled || (layout.gold && !isAlive(layout.gold)) ||
            layout.entries.some(lostRowInput) || layout.sales.some(lostRowInput);
    }

    function queueInputsChanged({ entries, sales, previews }) {
        return entries.some(entry => entry.name?.text !== entry.nameText || entry.cost?.text !== entry.costText ||
            (!entry.nameKey && readIconItemKey(entry.icon.image) !== entry.itemKey)) ||
            sales.some(sale => sale.cost?.text !== sale.costText) ||
            previews.some(preview => readNativeIconPath(preview.entry.icon.image) !== preview.sourcePath);
    }

    function readProgress({ entries, sales }, goldText) {
        for (const entry of entries) {
            entry.nameText = entry.name?.text;
            entry.costText = entry.cost?.text;
            entry.itemName = NormalizeQuickbuyItemName(entry.nameText);
            entry.nameKey = CanonicalizeQuickbuyItemName(entry.itemName);
            entry.itemKey = entry.nameKey || readIconItemKey(entry.icon.image);
            entry.baseSoulsCost = ParseQuickbuySoulsCost(entry.costText);
        }
        for (const sale of sales) {
            sale.costText = sale.cost?.text;
            sale.sellSoulsCredit = Math.floor(ParseQuickbuySoulsCost(sale.costText) / 2);
        }
        return BuildQuickbuyQueueCostProgress(entries, ParseQuickbuySoulsCost(goldText), sales);
    }

    function money(panel, color) {
        for (const [property, value] of Object.entries({ color, washColor: color, fontSize: '16px', fontWeight: 'bold', verticalAlign: 'center' })) style(panel, property, value);
    }

    function clearDragState(sourceHost) {
        if (!isAlive(sourceHost)) return;
        const visit = (panel, depth) => {
            if (!isAlive(panel) || depth > 64) return;
            for (const name of DRAG_CLASSES) if (panel.BHasClass(name)) panel.SetHasClass(name, false);
            for (let i = 0; i < panel.GetChildCount(); i++) visit(panel.GetChild(i), depth + 1);
        };
        const cleanup = [
            ['classes', () => visit(sourceHost, 0)],
            ['focus', () => $.DispatchEvent('DropInputFocus', sourceHost)],
            ['tooltip', () => $.DispatchEvent('CitadelUIHideTextTooltip', '')]
        ];
        for (const [part, run] of cleanup) {
            try { run(); } catch (e) { $.Msg('[QOLLock][QuickBuy] drag ' + part + ': ' + String(e)); }
        }
    }

    function bindDrag(panel, queue, item = panel) {
        if (!isAlive(panel)) return;
        const reorder = item !== panel;
        let binding = bindings.get(panel);
        if (!binding) {
            binding = { active: false, seen: 0, period: 0, queue: null, registered: new Set() };
            bindings.set(panel, binding);
            const cleanup = () => {
                const { queue: source, item: row, period } = binding;
                const guard = () => binding.active && binding.period === period && isAlive(source) &&
                    child(queueOwner(), source.id) === source && belongsTo(row, source) && row.BHasClass('QuickbuyItem') &&
                    (!reorder || child(child(row, 'ControlIcons'), 'ReorderButton') === panel);
                if (!running || !liveGeneration() || !guard()) return false;
                cancelTasks('drag');
                const ownerHost = owner.host;
                schedule(() => clearDragState(ownerHost), 0, 'drag', guard);
                schedule(() => clearDragState(ownerHost), 0.03, 'drag', guard);
                return false;
            };
            binding.cleanup = cleanup;
        }
        if (!binding.registered.has('DragEnd')) {
            $.RegisterEventHandler('DragEnd', panel, binding.cleanup);
            binding.registered.add('DragEnd');
        }
        if (!reorder && !binding.registered.has('DragDrop')) {
            $.RegisterEventHandler('DragDrop', panel, binding.cleanup);
            binding.registered.add('DragDrop');
        }
        if (!binding.active || binding.queue !== queue || binding.item !== item) binding.period++;
        binding.active = true; binding.seen = frame; binding.queue = queue; binding.item = item;
        record(panel);
        if (reorder) panelEvent(panel, 'onmouseup', binding.cleanup, 'drag-cleanup', () => binding.active && belongsTo(panel, binding.queue));
    }

    function chatSources() {
        const chat = child(owner.core, 'Chat');
        const controls = child(chat, 'ChatControls');
        const input = child(controls, 'ChatInput');
        const target = child(controls, 'ChatTargetLabel');
        return { chat, input, target };
    }

    function closeChat(input, chat) {
        if (isAlive(input)) { $.DispatchEvent('CitadelChatInputBlur', input); $.DispatchEvent('DropInputFocus', input); }
        if (isAlive(chat)) { $.DispatchEvent('CitadelChatInputBlur', chat); $.DispatchEvent('DropInputFocus', chat); }
        schedule(() => $.DispatchEvent('CitadelChatInputBlur', input), 0, 'focus', () => readModel().notify && chatSources().input === input);
    }

    function sendChat(message, entry, queue) {
        const now = Date.now();
        if (now - lastChatSubmitMs < CHAT_COOLDOWN_MS) return;
        const { itemPanel, notify, content, itemName, itemKey, baseSoulsCost } = entry;
        const activation = records.get(notify)?.events.get('onactivate');
        const allowed = () => {
            if (!activation?.active || !readModel().notify || !belongsTo(itemPanel, queue) ||
                !itemPanel.BHasClass('QuickbuyItem') || child(queueOwner(), 'QuickbuyQueue') !== queue ||
                child(itemPanel, 'ItemContentPanel') !== content || child(child(itemPanel, 'ControlIcons'), 'NotifyButton') !== notify) return false;
            // A native slot can represent a different purchase without changing any handles.
            const names = childClass(content, 'NamePanel');
            const name = NormalizeQuickbuyItemName(child(names, 'ModName')?.text);
            return name === itemName && ParseQuickbuySoulsCost(child(childClass(names, 'CostPanel'), 'ModCost')?.text) === baseSoulsCost &&
                (name || readIconItemKey(iconParts(content).image) === itemKey);
        };
        if (!liveGeneration() || !allowed()) return;
        const clean = String(message || '').replace(/["\r\n;]/g, ' ').trim();
        if (!clean) return;
        const teamKey = '#citadel_chat_placeholder_team';
        const teamText = $.Localize(teamKey).trim();
        lastChatSubmitMs = now;
        cancelTasks('chat'); cancelTasks('focus');
        $.DispatchEvent('CitadelConCommand', 'say_chat_team');
        function attempt(index, readyCount) {
            const { chat, input, target } = chatSources();
            const targetText = String(target?.text || '').trim();
            const ready = isAlive(input) && isAlive(target) &&
                (targetText === teamKey || (teamText && targetText === teamText));
            if (ready) {
                if (readyCount < 1 && index < CHAT_RETRY_DELAYS.length - 1) {
                    schedule(() => attempt(index + 1, readyCount + 1), CHAT_RETRY_DELAYS[index + 1], 'chat', allowed); return;
                }
                input.text = clean;
                try { $.DispatchEvent('CitadelChatInputSubmitted', input); }
                finally { input.text = ''; }
                closeChat(input, chat); return;
            }
            if (index < CHAT_RETRY_DELAYS.length - 1) schedule(() => attempt(index + 1, 0), CHAT_RETRY_DELAYS[index + 1], 'chat', allowed);
        }
        schedule(() => attempt(0, 0), CHAT_RETRY_DELAYS[0], 'chat', allowed);
    }

    function renderEntries(entries, queue, model) {
        for (const entry of entries) {
            const panel = entry.itemPanel, needed = entry.remainingSoulsCost;
            cls(panel, 'HasRemainingSoulsNeeded', needed > 0);
            bindDrag(panel, queue);
            bindDrag(entry.reorder, queue, panel);
            const label = entry.remaining;
            text(entry.divider, ' / ');
            text(label, needed);
            const canNotify = model.notify && needed > 0;
            cls(label, 'CanClickToNotify', canNotify);
            const notify = entry.notify;
            cls(notify, 'CanClickToNotify', canNotify);
            if (model.notify) {
                const color = canNotify ? '#d64259' : '#66ffd9';
                money(entry.cost, color);
                style(entry.goldIcon, 'washColor', color);
            }
            if (canNotify) {
                const message = 'Need ' + String(Math.max(0, Math.floor(needed))).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + ' more for ' + (entry.itemName || 'item');
                panelEvent(notify, 'onmouseover', () => $.DispatchEvent('UIShowTextTooltip', notify, 'Notify team'), 'hint');
                panelEvent(notify, 'onmouseout', () => $.DispatchEvent('UIHideTextTooltip', notify), 'hide');
                panelEvent(notify, 'onactivate', () => sendChat(message, entry, queue), 'notify');
            }
        }
    }

    function readNativeIconPath(image) {
        if (!isAlive(image)) return '';
        // Native Debugger captures use "none" for an unset image. It is not a path.
        const src = image.GetAttributeString('src', '');
        if (src && src !== 'none') return src;
        const fallback = image.GetAttributeString('defaultsrc', '');
        return fallback && fallback !== 'none' ? fallback : '';
    }

    function renderIcon(target, source, path, itemName, syncClasses) {
        if (!isAlive(target.icon)) return;
        const sourceIcon = isAlive(source.icon) ? source.icon : null;
        if (!path && itemName) {
            // Shared read-only catalog loaded in this context; display names are
            // localized and do not reliably match native resource filenames.
            path = MOD_ICONS[itemName]?.match(/^url\("([^"]+)"\)$/)?.[1] || '';
        }
        const targetImage = target.image;
        const prevPath = isAlive(targetImage) ? record(targetImage).imagePath : undefined;
        image(targetImage, path);
        // Native CSS reveals this image only with hasAbility. Our unbound preview
        // owns a manually supplied image, without changing the native source.
        if (path) style(targetImage, 'visibility', 'visible');
        const sourceTier = isAlive(source.tier) ? source.tier : null;
        const iconRec = record(target.icon);
        const tierRec = isAlive(target.tier) ? record(target.tier) : null;
        const needsClassSync = syncClasses || prevPath !== path ||
            iconRec.lastSourceIcon !== sourceIcon || (tierRec && tierRec.lastSourceTier !== sourceTier);
        if (needsClassSync) {
            iconRec.lastSourceIcon = sourceIcon;
            for (const name of ICON_CLASSES) cls(target.icon, name, !!sourceIcon?.BHasClass(name));
            if (tierRec) tierRec.lastSourceTier = sourceTier;
            for (const name of TIER_CLASSES) cls(target.tier, name, !!sourceTier?.BHasClass(name));
        } else {
            // Keep ownership timestamps fresh so sweep() does not revert cached classes.
            for (const name of iconRec.classes.keys()) iconRec.classes.set(name, frame);
            if (tierRec) for (const name of tierRec.classes.keys()) tierRec.classes.set(name, frame);
        }
    }

    function renderPreviews(previews, syncClasses) {
        for (const preview of previews) {
            const { entry, panel, label, icon } = preview;
            cls(panel, 'HasPreviewItem', true); cls(panel, 'CanAffordUpcoming', entry.remainingSoulsCost <= 0);
            text(label, entry.remainingSoulsCost);
            preview.sourcePath = readNativeIconPath(entry.icon.image);
            renderIcon(icon, entry.icon, preview.sourcePath, entry.itemName, syncClasses);
        }
    }

    function update(event = false, force = event) {
        if (!running) return;
        cancelPoll();
        let pollSeconds = POLL_SECONDS;
        try {
            if (!discover(force)) return;
            frame++;
            const model = readModel();
            const active = model.enhanced || model.notify;
            if (notifyEnabled && !model.notify) { cancelTasks('chat'); cancelTasks('focus'); }
            notifyEnabled = model.notify;
            const shopClosed = lastShopOpen && (!model.shopOpen || !active);
            lastShopOpen = active && model.shopOpen;
            if (shopClosed) { cancelTasks('drag'); clearDragState(owner.host); }
            if (!active) {
                if (wasActive || records.size > 0 || owner.layout) {
                    cancelTasks(); sweep(true); owner.layout = null;
                }
                wasActive = false;
                pollSeconds = DISABLED_POLL_SECONDS;
                return;
            }
            wasActive = true;

            const count = model.enhanced ? model.count : 0;
            if (needsLayout(owner.layout, count)) owner.layout = bindLayout(count);
            const layout = owner.layout;
            const { queue, sellQueue, entries, sales, gold, total, next, previews } = layout;
            const activeCombatQueue = model.enhanced && entries.length > 0 && !model.hideout;
            if (activeCombatQueue) {
                pollSeconds = model.shopOpen ? ACTIVE_POLL_SECONDS : COMBAT_CLOSED_SHOP_POLL_SECONDS;
            }

            const closedCombat = activeCombatQueue && !model.shopOpen;
            const syncClasses = force || model.shopOpen || frame % 4 === 0;
            const goldText = entries.length ? gold?.text : undefined;
            const applied = layout.applied;
            // Keep the existing discovery and class refresh for late native changes.
            if (closedCombat && !shopClosed && !syncClasses && applied &&
                applied.goldText === goldText && !queueInputsChanged(layout)) return;

            text(total, readProgress(layout, goldText));
            text(next, entries[0]?.remainingSoulsCost || 0);
            renderEntries(entries, queue, model);
            for (const sale of sales) {
                bindDrag(sale.itemPanel, sellQueue);
                bindDrag(sale.reorder, sellQueue, sale.itemPanel);
            }
            renderPreviews(previews, syncClasses);
            sweep();
            layout.applied = closedCombat ? { goldText } : null;
        } catch (e) {
            if (owner?.layout) owner.layout.applied = null;
            $.Msg('[QOLLock][QuickBuy] update: ' + String(e));
        } finally {
            if (running) {
                let delay = event ? EVENT_REFRESH_SECONDS : pollSeconds;
                if (!event && !simulatedClock && pollSeconds === COMBAT_CLOSED_SHOP_POLL_SECONDS) {
                    const now = Date.now();
                    const target = now + delay * 1000;
                    // Align only the incidental combat poll. The tolerance keeps a
                    // callback that lands just before its slot on the same phase.
                    const slot = Math.floor((target + HUD_GRID_TOLERANCE_MS) / HUD_GRID_MS) * HUD_GRID_MS;
                    delay = (slot - now) / 1000;
                }
                pollHandle = $.Schedule(delay, () => {
                    pollHandle = null; update(false, event);
                });
            }
        }
    }

    InitializeQuickbuyRecipeComponents();
    if (typeof $.RegisterForUnhandledEvent === 'function') {
        // Keep the immediate refresh and coalesce a follow-up in the same polling
        // slot: native queue labels/images can still be refreshing at event time.
        eventHandle = $.RegisterForUnhandledEvent('CitadelQuickbuyItemsChanged', () => update(true));
    }
    pollHandle = $.Schedule(0, () => { pollHandle = null; update(); });

})();
