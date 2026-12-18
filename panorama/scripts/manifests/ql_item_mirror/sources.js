// OWNS: Native inventory discovery, matching, source reconciliation and numeric-text observation.
(() => {
    "use strict";
    const N = QOL.features.itemMirror;
    const { INLINE_STYLE_PATTERNS, ITEM_MIRROR_TARGETS } = N.data;
    const _isAlive = QOL.utils.IsPanelValid;
    const MASK_RETRY_MS = 250;
    const cooldownLabels = ["Countdown", "cooldown_text", "CooldownText", "CooldownLabel"];

    // Pre-partition targets once at load by kind+tier so inventory scans test ~5
    // candidates per item instead of all 70+ targets.
    const PRE_GROUPED_EXCEPTIONS = [];
    const PRE_EXCEPTIONS = [];
    const PRE_NORMAL_BY_BUCKET = Object.create(null);
    const PRE_NORMAL_FALLBACK = [];
    const _normKind = kind => {
        const k = String(kind || "").toLowerCase();
        if (k === "weapon") return "weapon";
        if (k === "armor" || k === "vitality") return "armor";
        if (k === "tech" || k === "spirit") return "tech";
        return "";
    };
    for (let i = 0; i < ITEM_MIRROR_TARGETS.length; i++) {
        const t = ITEM_MIRROR_TARGETS[i];
        const meta = { target: t, targetIndex: i };
        if (t && t.skipClassMatch && t.exceptionGroup) {
            PRE_GROUPED_EXCEPTIONS.push(meta);
        } else if (t && t.skipClassMatch) {
            PRE_EXCEPTIONS.push(meta);
        } else {
            const k = _normKind(t?.itemKind);
            const tierNum = parseInt(t?.tier, 10);
            if (k && tierNum >= 1 && tierNum <= 4) {
                const bkey = `${k}|${tierNum}`;
                if (!PRE_NORMAL_BY_BUCKET[bkey]) PRE_NORMAL_BY_BUCKET[bkey] = [];
                PRE_NORMAL_BY_BUCKET[bkey].push(meta);
            } else {
                PRE_NORMAL_FALLBACK.push(meta);
            }
        }
    }
    N.createSources = readState => {
        // A retired inventory can stay alive with all its item handles intact.
        const inventory = QOL.panelCache.createIdResolver("ModsContainer", {
            ownerPath: [{ className: "HudCore" }, "StatsAndModsContainer", "LowerLeft"],
            refreshMs: 250, retryMs: 1000
        });
        const cooldownLabelCache = new WeakMap();
        const cooldownMissCache = new WeakMap();
        const COOLDOWN_MISS_TTL_MS = 250;
        function parentOf(panel) {
            try { return _isAlive(panel) ? panel.GetParent() : null; }
            catch (_) { return null; }
        }
        function sourceIsCurrent(source) {
            return Boolean(source && _isAlive(source.ownerIcon) && parentOf(source.iconContainer) === source.ownerIcon);
        }
        function findCooldownMask(container) {
            const mask = QOL.core.panel.findChild(container, "CooldownMask");
            return _isAlive(mask) ? mask : null;
        }
        function nativeChild(owner, id, previous) {
            if (_isAlive(previous)) return previous;
            const panel = _isAlive(owner) ? owner.FindChildTraverse(id) : null;
            return _isAlive(panel) ? panel : null;
        }
        function refreshNativeChildren(source) {
            if (!_isAlive(source.sourceImage)) source.sourceImage = nativeChild(source.ownerIcon, "ModIconImage", null);
            if (parentOf(source.cooldownMask) === source.iconContainer) return;
            const now = Date.now();
            if (now < source.nextMaskProbeMs) return;
            source.cooldownMask = findCooldownMask(source.iconContainer);
            source.nextMaskProbeMs = source.cooldownMask ? 0 : now + MASK_RETRY_MS;
        }
        function _findFirstExcludedModClassHit(iconContainer, ownerIcon, excludedModClasses) {
            if (!excludedModClasses || !excludedModClasses.length) return "";
            for (let i = 0; i < excludedModClasses.length; i++) {
                const cls = excludedModClasses[i];
                if (iconContainer && iconContainer.BHasClass && iconContainer.BHasClass(cls)) return cls;
                if (ownerIcon && ownerIcon.BHasClass && ownerIcon.BHasClass(cls)) return cls;
            }
            return "";
        }

        function _getInlineStyleProperty(panel, propName) {
            if (!panel || !panel.GetAttributeString || !propName) return "";
            const styleText = panel.GetAttributeString("style", "");
            if (!styleText || styleText.length === 0) return "";
            const pattern = INLINE_STYLE_PATTERNS[propName];
            const match = pattern ? pattern.exec(styleText) : null;
            return match && match[1] ? match[1].trim() : "";
        }

        function _normalizeCooldownNumberText(text) {
            if (!text || typeof text !== "string") return "";
            const trimmed = text.trim();
            if (trimmed.length === 0) return "";
            const exact = /^(\d+(?:\.\d+)?)(?:s)?$/i.exec(trimmed);
            if (exact && exact[1]) return exact[1];
            const contains = /(\d+(?:\.\d+)?)/.exec(trimmed);
            if (contains && contains[1]) return contains[1];
            return "";
        }

        function _isItemMirrorCooldownProbeExcludedPanel(panel) {
            if (!panel) return false;
            let panelId = "";
            try { panelId = String(panel.id || ""); } catch(e0) { QOL.core.Logger.logWarn("core", "op failed: " + (e0 && e0.message ? e0.message : String(e0 || ""))); }
            if (
                panelId === "UpgradeLevelContainer" ||
            panelId === "UpgradeLevel" ||
            panelId === "TierContainer" ||
            panelId === "mod_tier_label" ||
            panelId === "ItemHidden" ||
            panelId === "embedded_active_tag" ||
            panelId === "ActiveTagContainer"
            ) {
                return true;
            }
            if (panel.BHasClass) {
                try {
                    if (
                        panel.BHasClass("tier_bg") ||
                    panel.BHasClass("mod_icon_background_container")
                    ) {
                        return true;
                    }
                } catch(e1) { QOL.core.Logger.logWarn("core", "op failed: " + (e1 && e1.message ? e1.message : String(e1 || ""))); }
            }
            return false;
        }

        function _findNumericLabelTextInTree(panel) {
            if (!panel || !panel.GetChildCount) return "";
            const queue = [panel];
            let best = "";
            for (let cursor = 0; cursor < queue.length; cursor++) {
                const current = queue[cursor];
                if (!current) continue;

                if (_isItemMirrorCooldownProbeExcludedPanel(current)) continue;

                if (typeof current.text === "string") {
                    const t = current.text.trim();
                    const norm = _normalizeCooldownNumberText(t);
                    if (norm && norm.length > 0) {
                        if (!best || norm.length <= best.length) {
                            best = norm;
                            if (t.length <= 2) return best;
                        }
                    }
                }

                const count = current.GetChildCount ? current.GetChildCount() : 0;
                for (let i = 0; i < count; i++) queue.push(current.GetChild(i));
            }
            return best;
        }

        function readCooldownText(sourceIcon) {
            if (!sourceIcon) return "";
            const childCount = sourceIcon.GetChildCount ? sourceIcon.GetChildCount() : -1;
            const cachedEntry = cooldownLabelCache.get(sourceIcon);
            if (cachedEntry) {
                if (QOL.core.panel.isWithin(cachedEntry.label, sourceIcon)) {
                    const text = _normalizeCooldownNumberText(cachedEntry.label.text);
                    if (text) return text;
                    // Known cooldown label is alive and empty; skip tree walk unless structure changed.
                    if (cachedEntry.known && cachedEntry.childCount === childCount) return "";
                } else {
                    cooldownLabelCache.delete(sourceIcon);
                    cooldownMissCache.delete(sourceIcon);
                }
            } else {
                const miss = cooldownMissCache.get(sourceIcon);
                if (miss && childCount === miss.childCount && Date.now() < miss.untilMs) return "";
            }

            let emptyKnownLabel = null;
            for (const cls of cooldownLabels) {
                const labels = sourceIcon.FindChildrenWithClassTraverse?.(cls);
                if (!labels) continue;
                for (let i = 0; i < labels.length; i++) {
                    const candidate = labels[i];
                    if (!candidate) continue;
                    if (!emptyKnownLabel) emptyKnownLabel = candidate;
                    const text = _normalizeCooldownNumberText(candidate.text);
                    if (text) {
                        cooldownLabelCache.set(sourceIcon, { label: candidate, known: true, childCount });
                        cooldownMissCache.delete(sourceIcon);
                        return text;
                    }
                }
            }

            for (const id of cooldownLabels) {
                const label = sourceIcon.FindChildTraverse?.(id);
                if (!label) continue;
                if (!emptyKnownLabel) emptyKnownLabel = label;
                const text = _normalizeCooldownNumberText(label.text);
                if (text) {
                    cooldownLabelCache.set(sourceIcon, { label, known: true, childCount });
                    cooldownMissCache.delete(sourceIcon);
                    return text;
                }
            }
            const fallback = _findNumericLabelTextInTree(sourceIcon);
            if (!fallback) {
                if (emptyKnownLabel) {
                    cooldownLabelCache.set(sourceIcon, { label: emptyKnownLabel, known: true, childCount });
                    cooldownMissCache.delete(sourceIcon);
                } else {
                    cooldownMissCache.set(sourceIcon, { childCount, untilMs: Date.now() + COOLDOWN_MISS_TTL_MS });
                }
            } else {
                cooldownMissCache.delete(sourceIcon);
            }
            return fallback;
        }

        function _findFirstImageSrcInTree(panel) {
            if (!panel || !panel.Children) return "";
            const queue = [panel];
            while (queue.length > 0) {
                const current = queue.shift();
                if (!current) continue;
                if (current.GetAttributeString) {
                    const src = current.GetAttributeString("src", "");
                    if (src && src !== "none") return src;
                    const def = current.GetAttributeString("defaultsrc", "");
                    if (def && def !== "none") return def;
                }
                let bg = "";
                try {
                    bg = (current.style && current.style.backgroundImage) ? String(current.style.backgroundImage) : "";
                } catch (e) {
                    bg = "";
                }
                const fromBg = _extractUrlFromBackgroundImage(bg);
                if (fromBg && fromBg !== "none") return fromBg;
                const kids = current.Children ? current.Children() : [];
                for (let i = 0; i < kids.length; i++) queue.push(kids[i]);
            }
            return "";
        }

        function _extractUrlFromBackgroundImage(styleValue) {
            if (!styleValue) return "";
            const s = String(styleValue).trim();
            if (!s || s === "none") return "";
            // Panorama commonly stores image styles as: url("file://{images}/...")
            const match = s.match(/url\((['"]?)(.*?)\1\)/i);
            if (match && match[2]) {
                return String(match[2]).trim();
            }
            return "";
        }

        function _getImageSrc(panel) {
            if (!panel || !panel.GetAttributeString) return "";
            const src = panel.GetAttributeString("src", "");
            if (src && src !== "none") return src;
            const def = panel.GetAttributeString("defaultsrc", "");
            if (def && def !== "none") return def;
            let bg = "";
            try {
                bg = (panel.style && panel.style.backgroundImage) ? String(panel.style.backgroundImage) : "";
            } catch (e) {
                bg = "";
            }
            const fromBg = _extractUrlFromBackgroundImage(bg);
            if (fromBg && fromBg !== "none") return fromBg;
            return "";
        }

        function _normalizeIconPath(path) {
            if (!path) return "";
            let s = String(path).trim().toLowerCase();
            if (s.indexOf("panorama:") === 0) s = s.substring(9);
            s = s.replace(/\\/g, "/");
            s = s.replace(/\s+/g, "");
            return s;
        }

        function _extractImagePathTail(path) {
            const s = _normalizeIconPath(path);
            if (!s) return "";
            let idx = s.indexOf("{images}/");
            if (idx >= 0) return s.substring(idx);
            idx = s.indexOf("images/");
            if (idx >= 0) return s.substring(idx);
            return s;
        }

        function _stripKnownImageExt(path) {
            if (!path) return "";
            return path.replace(/\.(psd|vtex|vsvg|png|jpg|jpeg)$/, "");
        }

        function _iconSourceMatchesTarget(foundSrc, expectedSrc) {
            if (!expectedSrc || expectedSrc.length === 0) return true;
            const foundNorm = _normalizeIconPath(foundSrc);
            const expectedNorm = _normalizeIconPath(expectedSrc);
            if (!foundNorm || !expectedNorm) return false;
            if (foundNorm === expectedNorm) return true;

            const foundTail = _extractImagePathTail(foundNorm);
            const expectedTail = _extractImagePathTail(expectedNorm);
            if (!foundTail || !expectedTail) return false;
            if (foundTail === expectedTail) return true;
            if (foundTail.indexOf(expectedTail) !== -1 || expectedTail.indexOf(foundTail) !== -1) return true;

            const foundNoExt = _stripKnownImageExt(foundTail);
            const expectedNoExt = _stripKnownImageExt(expectedTail);
            if (foundNoExt === expectedNoExt) return true;
            return (foundNoExt.indexOf(expectedNoExt) !== -1 || expectedNoExt.indexOf(foundNoExt) !== -1);
        }

        function _ownerMatchesItemKind(ownerIcon, itemKind) {
            if (!itemKind || itemKind.length === 0) return true;
            if (!ownerIcon || !ownerIcon.BHasClass) return false;
            const kind = String(itemKind).toLowerCase();
            if (kind === "weapon") return ownerIcon.BHasClass("isWeapon");
            if (kind === "armor" || kind === "vitality") return ownerIcon.BHasClass("isArmor");
            if (kind === "tech" || kind === "spirit") return ownerIcon.BHasClass("isTech");
            return true;
        }

        function _detectOwnerTier(ownerIcon) {
            if (!ownerIcon || !ownerIcon.BHasClass) return null;

            // Prefer the highest tier class present on owner icon.
            for (let t = 4; t >= 1; t--) {
                if (ownerIcon.BHasClass("isTier" + String(t))) return t;
            }

            // Fallback: read explicit tier label classes if owner tier class is missing.
            const tierLabel = ownerIcon.FindChildTraverse ? ownerIcon.FindChildTraverse("mod_tier_label") : null;
            if (tierLabel && tierLabel.BHasClass) {
                for (let lt = 4; lt >= 1; lt--) {
                    if (tierLabel.BHasClass("ModTierLevel" + String(lt))) return lt;
                }
            }

            return null;
        }

        function _ownerMatchesTier(ownerIcon, tier) {
            if (tier === undefined || tier === null || tier === "") return true;
            if (!ownerIcon || !ownerIcon.BHasClass) return false;
            const tierNum = parseInt(tier, 10);
            if (!isFinite(tierNum)) return true;
            if (tierNum < 1 || tierNum > 4) return true;
            const detected = _detectOwnerTier(ownerIcon);
            if (detected !== null) return detected === tierNum;
            return ownerIcon.BHasClass("isTier" + String(tierNum));
        }

        function _ownerMatchesExtraClass(ownerIcon, ownerClassName) {
            if (!ownerClassName || ownerClassName.length === 0) return true;
            if (!ownerIcon || !ownerIcon.BHasClass) return false;
            return ownerIcon.BHasClass(ownerClassName);
        }

        function _ownerMatchesCooldownState(ownerIcon, requireCooldownState) {
            if (!requireCooldownState) return true;
            if (!ownerIcon || !ownerIcon.BHasClass) return false;
            return ownerIcon.BHasClass("OnCooldown") || ownerIcon.BHasClass("OffCooldown");
        }

        function _ownerMatchesUseType(ownerIcon, requirePassiveItem, requireActiveItem) {
            if (!ownerIcon || !ownerIcon.BHasClass) return false;
            const isActiveItem = ownerIcon.BHasClass("isActiveItem");
            if (requirePassiveItem && isActiveItem) return false;
            if (requireActiveItem && !isActiveItem) return false;
            return true;
        }

        function _entryHasClass(entry, className) {
            if (!entry || !className) return false;
            const iconContainer = entry.iconContainer;
            const ownerIcon = entry.ownerIcon;
            if (iconContainer && iconContainer.BHasClass && iconContainer.BHasClass(className)) return true;
            return !!(ownerIcon && ownerIcon.BHasClass && ownerIcon.BHasClass(className));
        }

        function _entryMatchesExcludedModClasses(entry, excludedModClasses) {
            return _findFirstExcludedModClassHit(entry && entry.iconContainer, entry && entry.ownerIcon, excludedModClasses).length === 0;
        }

        function _resolveTargetStyle(target) {
            if (target && target.style) {
                const explicitStyle = String(target.style).toLowerCase();
                if (explicitStyle === "offensive" || explicitStyle === "defensive") {
                    return explicitStyle;
                }
            }
            const kind = target && target.itemKind ? String(target.itemKind).toLowerCase() : "";
            if (kind === "weapon" || kind === "tech" || kind === "spirit") {
                return "offensive";
            }
            return "defensive";
        }

        function _isOwnerActiveUse(ownerIcon) {
            if (!ownerIcon || !ownerIcon.BHasClass) return false;
            if (ownerIcon.BHasClass("isActiveItem")) return true;
            if (ownerIcon.BHasClass("isPassiveItem")) return false;
            return false;
        }

        function _ownerMatchesMirrorCategory(ownerIcon, target, cfg) {
            if (!cfg) return true;
            const style = _resolveTargetStyle(target);
            const isActiveUse = _isOwnerActiveUse(ownerIcon);
            let key = "";
            if (style === "offensive") {
                key = isActiveUse ? "ITEM_FILTER_OFF_ACTIVE" : "ITEM_FILTER_OFF_PASSIVE";
            } else {
                key = isActiveUse ? "ITEM_FILTER_DEF_ACTIVE" : "ITEM_FILTER_DEF_PASSIVE";
            }
            if (!cfg.hasOwnProperty(key)) return true;
            return Number(cfg[key]) === 1;
        }

        function _buildItemMirrorSourceIndex(inventory) {
            // Both purchase lists are children of the same native inventory.
            const icons = QOL.utils.FindPanelsByClass(inventory, "mod_icon_single_container");
            const entries = [];
            const seenOwnerIcons = new Set();
            for (const nested of icons) {
                if (!nested || nested.id !== "modIconContainer") continue;

                const ownerIcon = parentOf(nested);
                if (!ownerIcon?.BHasClass("hasAbility") || seenOwnerIcons.has(ownerIcon)) continue;
                // IDs such as ModIcon0 are local to each list.
                seenOwnerIcons.add(ownerIcon);
                const ownerId = ownerIcon.id || "unknown";
                const sourceImage = nested.FindChildTraverse?.("ModIconImage") || ownerIcon.FindChildTraverse?.("ModIconImage");
                const cooldownMask = findCooldownMask(nested);
                const iconSrc = _getImageSrc(sourceImage) || _findFirstImageSrcInTree(nested) || _findFirstImageSrcInTree(ownerIcon);
                entries.push({ ownerIcon, iconContainer: nested, ownerId, iconSrc, sourceImage, cooldownMask });
            }
            return entries;
        }

        function _sourceEntryMatchesTarget(entry, target, cfg) {
            if (!entry || !target) return false;
            const itemClassName = target.className || "";
            const modClassName = target.modClassName || itemClassName;
            const skipClassMatch = !!target.skipClassMatch;
            const skipIconMatch = !!target.skipIconMatch;
            if (!skipClassMatch && (!itemClassName || !modClassName)) return false;

            const ownerIcon = entry.ownerIcon;
            const iconContainer = entry.iconContainer;
            const ownerClassName = target.ownerClassName ? target.ownerClassName : ((!skipClassMatch && target.modClassName) ? itemClassName : "");
            const requireModClass = target.requireModClass ? String(target.requireModClass) : "";
            if (!iconContainer?.BHasClass) return false;
            if (requireModClass && !_entryHasClass(entry, requireModClass)) return false;
            if (skipClassMatch) {
                if (!skipIconMatch && !_iconSourceMatchesTarget(entry.iconSrc, target.iconSrc)) return false;
            } else if (!_entryHasClass(entry, modClassName)) {
                return false;
            }
            if (!_entryMatchesExcludedModClasses(entry, target.excludedModClasses)) return false;
            if (!ownerIcon?.BHasClass || !ownerIcon.BHasClass("hasAbility")) return false;
            if (!_ownerMatchesExtraClass(ownerIcon, ownerClassName)) return false;
            if (target.requireCooldownCarrier && !entry.cooldownMask) return false;
            if (!_ownerMatchesCooldownState(ownerIcon, target.requireCooldownState || target.requireCooldownCarrier)) return false;
            if (!_ownerMatchesUseType(ownerIcon, target.requirePassiveItem, target.requireActiveItem)) return false;
            if (!_ownerMatchesItemKind(ownerIcon, target.itemKind)) return false;
            if (entry.detectedTier !== undefined) {
                if (target.tier !== undefined && target.tier !== null && target.tier !== "") {
                    const tierNum = parseInt(target.tier, 10);
                    if (isFinite(tierNum) && tierNum >= 1 && tierNum <= 4) {
                        const matchedTier = entry.detectedTier !== null ? entry.detectedTier === tierNum : ownerIcon.BHasClass("isTier" + String(tierNum));
                        if (!matchedTier) return false;
                    }
                }
            } else if (!_ownerMatchesTier(ownerIcon, target.tier)) {
                return false;
            }
            return _ownerMatchesMirrorCategory(ownerIcon, target, cfg);
        }

        function _getStableRuntimePanelId(panel) {
            const _mirror = readState();
            if (!panel) return 0;
            const found = _mirror.runtimePanelIds.get(panel);
            if (found) return found;
            const nextId = Number(_mirror.nextRuntimePanelId) || 1;
            _mirror.runtimePanelIds.set(panel, nextId);
            _mirror.nextRuntimePanelId = nextId + 1;
            return nextId;
        }

        function _getExceptionEntryKey(entry) {
            if (!entry) return "p0";
            const pid = _getStableRuntimePanelId(entry.iconContainer || entry.ownerIcon);
            return "p" + String(pid);
        }

        function _buildGroupedExceptionMatches(entries, usedEntryIndices, groupedExceptionTargets, cfg) {
            const _mirror = readState();
            const out = [];
            if (!entries || !entries.length || !groupedExceptionTargets || !groupedExceptionTargets.length) return out;

            const grouped = {};
            for (let g = 0; g < groupedExceptionTargets.length; g++) {
                const gm = groupedExceptionTargets[g];
                if (!gm || !gm.target) continue;
                const groupName = gm.target.exceptionGroup ? String(gm.target.exceptionGroup) : "__default__";
                if (!grouped[groupName]) grouped[groupName] = [];
                grouped[groupName].push(gm);
            }

            const groupNames = Object.keys(grouped);
            const assignments = _mirror.exceptionGroupAssignments || {};

            for (let gn = 0; gn < groupNames.length; gn++) {
                const group = groupNames[gn];
                const metas = grouped[group];
                const candidates = [];
                const targetUsed = {};
                const candidateAssigned = {};

                for (let ei = 0; ei < entries.length; ei++) {
                    if (usedEntryIndices[ei]) continue;
                    const entry = entries[ei];
                    const matchedTargets = [];
                    for (let mt = 0; mt < metas.length; mt++) {
                        const meta = metas[mt];
                        if (!_sourceEntryMatchesTarget(entry, meta.target, cfg)) continue;
                        matchedTargets.push(meta);
                    }
                    if (matchedTargets.length > 0) {
                        candidates.push({ entryIndex: ei, entry: entry, matchedTargets: matchedTargets });
                    }
                }

                function assignCandidate(candidateIndex, targetMeta) {
                    if (candidateAssigned[candidateIndex]) return;
                    if (!targetMeta || targetUsed[targetMeta.targetIndex]) return;
                    const c = candidates[candidateIndex];
                    if (!c) return;
                    candidateAssigned[candidateIndex] = true;
                    targetUsed[targetMeta.targetIndex] = true;
                    usedEntryIndices[c.entryIndex] = true;

                    const assignKey = group + "|" + _getExceptionEntryKey(c.entry);
                    assignments[assignKey] = targetMeta.targetIndex;

                    out.push({
                        ownerIcon: c.entry.ownerIcon,
                        iconContainer: c.entry.iconContainer,
                        ownerId: c.entry.ownerId,
                        iconSrc: c.entry.iconSrc,
                        sourceImage: c.entry.sourceImage,
                        cooldownMask: c.entry.cooldownMask,
                        itemClassName: targetMeta.target.className,
                        targetIconSrc: targetMeta.target.iconSrc,
                        targetIndex: targetMeta.targetIndex
                    });
                }

                // Pass A: candidates that map to exactly one target.
                for (let ca = 0; ca < candidates.length; ca++) {
                    if (candidateAssigned[ca]) continue;
                    const candA = candidates[ca];
                    if (!candA || candA.matchedTargets.length !== 1) continue;
                    assignCandidate(ca, candA.matchedTargets[0]);
                }

                // Pass B: icon-src tie-break when available.
                for (let cb = 0; cb < candidates.length; cb++) {
                    if (candidateAssigned[cb]) continue;
                    const candB = candidates[cb];
                    if (!candB || candB.matchedTargets.length <= 1) continue;
                    const src = String(candB.entry.iconSrc || "");
                    if (!src) continue;
                    const iconHits = [];
                    for (let ih = 0; ih < candB.matchedTargets.length; ih++) {
                        const metaHit = candB.matchedTargets[ih];
                        if (_iconSourceMatchesTarget(src, metaHit.target.iconSrc)) iconHits.push(metaHit);
                    }
                    if (iconHits.length === 1 && !targetUsed[iconHits[0].targetIndex]) {
                        assignCandidate(cb, iconHits[0]);
                    }
                }

                // Pass C: sticky assignment by panel identity.
                for (let cc = 0; cc < candidates.length; cc++) {
                    if (candidateAssigned[cc]) continue;
                    const candC = candidates[cc];
                    if (!candC) continue;
                    const stickyKey = group + "|" + _getExceptionEntryKey(candC.entry);
                    const preferredTargetIndex = assignments.hasOwnProperty(stickyKey) ? Number(assignments[stickyKey]) : -1;
                    if (preferredTargetIndex < 0) continue;
                    let stickyMeta = null;
                    for (let sm = 0; sm < candC.matchedTargets.length; sm++) {
                        const metaSticky = candC.matchedTargets[sm];
                        if (metaSticky.targetIndex === preferredTargetIndex) {
                            stickyMeta = metaSticky;
                            break;
                        }
                    }
                    if (stickyMeta && !targetUsed[stickyMeta.targetIndex]) {
                        assignCandidate(cc, stickyMeta);
                    }
                }

                // Pass D: deterministic fallback by declaration order.
                const availableTargets = [];
                for (let at = 0; at < metas.length; at++) {
                    if (!targetUsed[metas[at].targetIndex]) availableTargets.push(metas[at]);
                }
                availableTargets.sort(function(a, b) { return a.targetIndex - b.targetIndex; });

                for (let cd = 0; cd < candidates.length; cd++) {
                    if (candidateAssigned[cd]) continue;
                    const candD = candidates[cd];
                    if (!candD) continue;
                    let chosen = null;
                    for (let ad = 0; ad < availableTargets.length; ad++) {
                        const possible = availableTargets[ad];
                        if (targetUsed[possible.targetIndex]) continue;
                        for (let md = 0; md < candD.matchedTargets.length; md++) {
                            if (candD.matchedTargets[md].targetIndex === possible.targetIndex) {
                                chosen = possible;
                                break;
                            }
                        }
                        if (chosen) break;
                    }
                    if (chosen) assignCandidate(cd, chosen);
                }
            }

            _mirror.exceptionGroupAssignments = assignments;
            return out;
        }

        function _buildItemMirrorSourcesMulti(inventory, cfg) {
            const outMatches = [];
            const entries = _buildItemMirrorSourceIndex(inventory);
            const usedEntryIndices = {};

            // Pass 1: strict class-based targets take priority, bucketed by kind+tier.
            for (let mi = 0; mi < entries.length; mi++) {
                const entry = entries[mi];
                const ownerIcon = entry.ownerIcon;
                const kind = ownerIcon?.BHasClass("isWeapon") ? "weapon"
                    : (ownerIcon?.BHasClass("isArmor") ? "armor"
                        : (ownerIcon?.BHasClass("isTech") ? "tech" : ""));
                const tier = _detectOwnerTier(ownerIcon);
                entry.detectedTier = tier;
                const bucket = (kind && tier) ? (PRE_NORMAL_BY_BUCKET[`${kind}|${tier}`] || null) : null;
                let matched = false;
                if (bucket) {
                    for (let nt = 0; nt < bucket.length; nt++) {
                        const normal = bucket[nt];
                        const normalTarget = normal.target;
                        if (!_sourceEntryMatchesTarget(entry, normalTarget, cfg)) continue;
                        outMatches.push({
                            ownerIcon: entry.ownerIcon,
                            iconContainer: entry.iconContainer,
                            ownerId: entry.ownerId,
                            iconSrc: entry.iconSrc,
                            sourceImage: entry.sourceImage,
                            cooldownMask: entry.cooldownMask,
                            itemClassName: normalTarget.className,
                            targetIconSrc: normalTarget.iconSrc,
                            targetIndex: normal.targetIndex
                        });
                        usedEntryIndices[mi] = true;
                        matched = true;
                        break;
                    }
                }
                if (!matched && PRE_NORMAL_FALLBACK.length > 0) {
                    for (let nt = 0; nt < PRE_NORMAL_FALLBACK.length; nt++) {
                        const normal = PRE_NORMAL_FALLBACK[nt];
                        const normalTarget = normal.target;
                        if (!_sourceEntryMatchesTarget(entry, normalTarget, cfg)) continue;
                        outMatches.push({
                            ownerIcon: entry.ownerIcon,
                            iconContainer: entry.iconContainer,
                            ownerId: entry.ownerId,
                            iconSrc: entry.iconSrc,
                            sourceImage: entry.sourceImage,
                            cooldownMask: entry.cooldownMask,
                            itemClassName: normalTarget.className,
                            targetIconSrc: normalTarget.iconSrc,
                            targetIndex: normal.targetIndex
                        });
                        usedEntryIndices[mi] = true;
                        break;
                    }
                }
            }

            // Pass 2: grouped classless exceptions (structural twins).
            const groupedMatches = _buildGroupedExceptionMatches(entries, usedEntryIndices, PRE_GROUPED_EXCEPTIONS, cfg);
            for (let gmIdx = 0; gmIdx < groupedMatches.length; gmIdx++) {
                outMatches.push(groupedMatches[gmIdx]);
            }

            // Pass 3: remaining classless exceptions.
            for (let miEx = 0; miEx < entries.length; miEx++) {
                if (usedEntryIndices[miEx]) continue;
                const exceptionEntry = entries[miEx];
                let exceptionMatchCount = 0;
                let exceptionChosen = null;
                for (let et = 0; et < PRE_EXCEPTIONS.length; et++) {
                    const exceptionMeta = PRE_EXCEPTIONS[et];
                    if (!_sourceEntryMatchesTarget(exceptionEntry, exceptionMeta.target, cfg)) continue;
                    exceptionMatchCount++;
                    exceptionChosen = exceptionMeta;
                }
                if (exceptionMatchCount === 1 && exceptionChosen) {
                    outMatches.push({
                        ownerIcon: exceptionEntry.ownerIcon,
                        iconContainer: exceptionEntry.iconContainer,
                        ownerId: exceptionEntry.ownerId,
                        iconSrc: exceptionEntry.iconSrc,
                        sourceImage: exceptionEntry.sourceImage,
                        cooldownMask: exceptionEntry.cooldownMask,
                        itemClassName: exceptionChosen.target.className,
                        targetIconSrc: exceptionChosen.target.iconSrc,
                        targetIndex: exceptionChosen.targetIndex
                    });
                    usedEntryIndices[miEx] = true;
                }
            }

            return { matches: outMatches };
        }

        function _getItemMirrorSemanticKey(sourceLike) {
            if (!sourceLike) return "||";
            const cls = sourceLike.itemClassName ? String(sourceLike.itemClassName) : "";
            const icon = sourceLike.iconSrc ? String(sourceLike.iconSrc) : "";
            const targetIcon = sourceLike.targetIconSrc ? String(sourceLike.targetIconSrc) : "";
            return cls + "|" + icon + "|" + targetIcon;
        }

        function _getItemMirrorClassKey(sourceLike) {
            if (!sourceLike) return "";
            return sourceLike.itemClassName ? String(sourceLike.itemClassName) : "";
        }

        function _reconcileItemMirrorSourcesMulti(scannedMatches) {
            const _mirror = readState();
            const previous = _mirror.sources || [];
            const usedPrev = {};
            const next = [];
            const semanticBuckets = Object.create(null);
            const classBuckets = Object.create(null);

            for (let pb = 0; pb < previous.length; pb++) {
                const prevSource = previous[pb];
                if (!prevSource) continue;
                const semanticKey = _getItemMirrorSemanticKey(prevSource);
                if (!semanticBuckets[semanticKey]) semanticBuckets[semanticKey] = [];
                semanticBuckets[semanticKey].push({ idx: pb, src: prevSource });

                const classKey = _getItemMirrorClassKey(prevSource);
                if (classKey.length > 0) {
                    if (!classBuckets[classKey]) classBuckets[classKey] = [];
                    classBuckets[classKey].push({ idx: pb, src: prevSource });
                }
            }

            for (const buckets of [semanticBuckets, classBuckets]) {
                for (const bucket of Object.values(buckets)) {
                    bucket.sort((a, b) => Number(a.src.acquisitionOrder ?? 999999) - Number(b.src.acquisitionOrder ?? 999999));
                }
            }
            function takePrevious(bucket, accepts = () => true) {
                while (bucket?.length) {
                    const candidate = bucket.shift();
                    if (!candidate || usedPrev[candidate.idx] || !accepts(candidate.src)) continue;
                    usedPrev[candidate.idx] = true;
                    return candidate.src;
                }
                return null;
            }

            for (let i = 0; i < scannedMatches.length; i++) {
                const match = scannedMatches[i];
                let existing = null;

                // 1) Strongest match: same panel objects.
                for (let p = 0; p < previous.length; p++) {
                    if (usedPrev[p]) continue;
                    const prev = previous[p];
                    if (!prev) continue;
                    if (prev.ownerIcon === match.ownerIcon &&
                    prev.iconContainer === match.iconContainer &&
                    prev.itemClassName === match.itemClassName &&
                    prev.targetIconSrc === match.targetIconSrc) {
                        existing = prev;
                        usedPrev[p] = true;
                        break;
                    }
                }

                // 2) Fallback: same semantic identity (class + icon srcs), for rebuilt/reordered trees.
                if (!existing) {
                    const semKey = _getItemMirrorSemanticKey(match);
                    existing = takePrevious(semanticBuckets[semKey]);
                }

                // 3) Last fallback: same class when icon src is unstable/late-loaded.
                if (!existing) {
                    const clsKey = _getItemMirrorClassKey(match);
                    const clsBucket = clsKey.length > 0 ? (classBuckets[clsKey] || null) : null;
                    existing = takePrevious(clsBucket, source => source.targetIconSrc === match.targetIconSrc);
                }

                const key = existing && existing.key ? existing.key : ("item_src_" + String(_mirror.nextSourceId++));
                const acquisitionOrder = (existing && isFinite(Number(existing.acquisitionOrder)))
                    ? Number(existing.acquisitionOrder)
                    : Number(_mirror.nextAcquireOrder++);
                next.push({
                    key: key,
                    acquisitionOrder: acquisitionOrder,
                    ownerIcon: match.ownerIcon,
                    iconContainer: match.iconContainer,
                    itemClassName: match.itemClassName,
                    targetIconSrc: match.targetIconSrc,
                    targetIndex: match.targetIndex,
                    ownerId: match.ownerId,
                    iconSrc: match.iconSrc,
                    sourceImage: match.sourceImage,
                    cooldownMask: match.cooldownMask,
                    nextMaskProbeMs: match.cooldownMask ? 0 : Date.now() + MASK_RETRY_MS
                });
            }

            next.sort(function(a, b) {
                const ao = (a.acquisitionOrder === undefined || a.acquisitionOrder === null) ? 999999 : Number(a.acquisitionOrder);
                const bo = (b.acquisitionOrder === undefined || b.acquisitionOrder === null) ? 999999 : Number(b.acquisitionOrder);
                if (ao !== bo) return ao - bo;
                const ai = (a.targetIndex === undefined || a.targetIndex === null) ? 9999 : Number(a.targetIndex);
                const bi = (b.targetIndex === undefined || b.targetIndex === null) ? 9999 : Number(b.targetIndex);
                if (ai !== bi) return ai - bi;
                const av = String(a.ownerId || "") + "|" + String(a.iconSrc || "");
                const bv = String(b.ownerId || "") + "|" + String(b.iconSrc || "");
                if (av < bv) return -1;
                if (av > bv) return 1;
                return 0;
            });

            _mirror.sources = next;
            const activePanels = new Set(next.flatMap(source => [source.ownerIcon, source.iconContainer]));
            const activeIds = new Set([...activePanels].map(panel => String(_mirror.runtimePanelIds.get(panel) || 0)));
            for (const key of Object.keys(_mirror.exceptionGroupAssignments || {})) {
                if (!activeIds.has(key.slice(key.lastIndexOf("|p") + 2))) delete _mirror.exceptionGroupAssignments[key];
            }
            return next;
        }

        return { _buildItemMirrorSourcesMulti, _reconcileItemMirrorSourcesMulti, _ownerMatchesMirrorCategory,
            _getStableRuntimePanelId, _getInlineStyleProperty, readCooldownText,
            inventoryOwner: inventory.resolve, sourceIsCurrent, refreshNativeChildren, reset: inventory.reset };
    };
})();
