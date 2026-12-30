"use strict";

// Better Build Browser 2.0.0 by paul lock. The relay and snippets use IDs,
// QOLLOCK translates the English message before formatting its plural/select cases.
(() => {
    const feature = QOL.features.betterBuilds;
    const messages = {
        "browser.notice.mirror": "Couldn't connect to {host}. The build list is loading from an in-game mirror instead.",
        "browser.veil.gone": "Build no longer exists",
        "browser.veil.failed": "Failed to load build",
        "browser.status.gone": "build {build} no longer exists",
        "browser.status.loadFailed": "failed to load build {build}",
        "browser.status.useFailed": "failed to use build {build}",
        "browser.status.addFailed": "failed to add {build} to [[My Builds]]",
        "browser.status.removeFailed": "failed to remove {build} from [[My Builds]]",
        "browser.status.added": "successfully added {build} to [[My Builds]]",
        "browser.status.removed": "successfully removed {build} from [[My Builds]]",
        "browser.wait.in": "{unit, select, min {in {n} min} other {in {n}s}}",
        "browser.row.valve": "Valve",
        "card.age.minutes": "{n}m ago",
        "card.age.hours": "{n}h ago",
        "card.age.days": "{n}d ago",
        "card.age.weeks": "{n}w ago",
        "card.age.months": "{n}mo ago",
        "card.age.years": "{n}y ago",
        "card.age.today": "today",
        "card.head.unknownPlayer": "<unknown player>",
        "card.head.aka": "aka {steamName}",
        "card.rank.none": "Obscurus",
        "card.failed.rank": "Failed to load rank\nretrying in {seconds}s",
        "card.failed.player": "Failed to load player data, retrying in {seconds}s",
        "card.failed.playerNoPage": "Failed to load player data",
        "card.runs.build": "{kind, select, usual {usually runs [[slot:build]]} other {sometimes runs [[slot:build]]}}",
        "card.runs.thisBuild": "{kind, select, usual {usually runs this build} other {sometimes runs this build}}",
        "card.runs.privateBuild": "usually runs a private build",
        "card.runs.matches": "{count, plural, one {# match} other {# matches}} with it in the last {days} days",
        "card.runs.idle": "hasn't played {hero} in the last {days} days",
        "card.row.ranked": "Ranked",
        "card.row.dlns": "DLNS",
        "card.row.alts": "Alts",
        "card.row.days": "{days} days",
        "card.row.allTime": "All time",
        "card.ranked.regionRank": "region rank",
        "card.ranked.globalRank": "global rank",
        "card.ranked.mmr": "MMR",
        "card.ranked.unranked": "unranked",
        "card.ranked.lastPlayed": "last played",
        "card.ranked.never": "never",
        "card.ranked.unknown": "unknown",
        "card.pill.all": "ALL",
        "card.pill.dlns": "DLNS",
        "card.pill.wins": "{titles}W",
        "card.pill.noRegion": "???",
        "card.alts.mmr": "MMR",
        "card.dlns.titlesWon": "{titles, plural, one {title won} other {titles won}}",
        "card.dlns.editions":
            "{role, select, coach {{editions, plural, one {edition coached} other {editions coached}}} analyst {{editions, plural, one {edition analyzed} other {editions analyzed}}} other {{editions, plural, one {edition played} other {editions played}}}}",
        "card.dlns.lastAt":
            "{role, select, coach {last coached (#{edition})} analyst {last analyzed (#{edition})} other {last played (#{edition})}}",
        "card.dlns.last": "{role, select, coach {last coached} analyst {last analyzed} other {last played}}",
        "card.dlns.lastWonAt": "last won (#{edition})",
        "card.dlns.lastWon": "last won",
        "card.place": "#{place}",
        "card.hero.recent": "matches, {days} days",
        "card.hero.dlnsRecent": "DLNS, {days} days",
        "card.hero.allTime": "matches, all time",
        "card.stat.private": "This player's stats are private on deadlock-api",
        "card.stat.matches": "matches",
        "list.author.unknown": "<unknown author>",
        "list.author.blankName": "<blank name>",
        "list.author.ai": "BOT",
        "list.author.staff": "{role, select, coach {COACH} analyst {ANALYST} other {{role}}}",
        "list.row.noAbilityOrder": "This build has no ability point order",
        "list.row.noMaxed": "This build doesn't max any ability",
        "list.row.notesShare": "{n}%",
        "list.row.notes": "{total, plural, one {{n} of # item has a note} other {{n} of # items have a note}}",
        "list.row.notesUnknown": "Better Build Browser hasn't scanned this build's contents yet",
        "list.row.starTip": "Toggle Favorite Build",
        "list.state.failedHeroes":
            "{wait, select, s {Failed to load heroes, retrying in {n}s} min {Failed to load heroes, retrying in {n} min} other {Failed to load heroes}}",
        "list.state.failedBuilds":
            "{wait, select, s {Failed to load builds, retrying in {n}s} min {Failed to load builds, retrying in {n} min} other {Failed to load builds}}",
        "list.state.failedHero":
            "{wait, select, s {Failed to identify selected hero, retrying in {n}s} min {Failed to identify selected hero, retrying in {n} min} other {Failed to identify selected hero}}",
        "list.state.noRegion": "No region selected",
        "list.state.noPool": "No player pool selected",
        "list.state.noRegionOrPool": "No region or player pool selected",
        "list.state.noBuilds": "No builds found",
        "list.state.pickRegions": "Pick one or more of [[pill:regions]]",
        "list.state.pickPlayers": "Pick [[pill:dlns]] or one of [[pill:tops]], or both",
        "list.state.nobody": "No one in the player pool has updated or played a build for this hero lately",
        "list.state.tryPills": "{count, plural, =1 {Try [[pill:last]]} other {Try [[pill:rest]] or [[pill:last]]}}",
        "list.state.tryTogether": "Try adjusting your filters",
        "card.season.frozen":
            "{started, select, yes {New season} other {Season ended}}, this player's MMR is frozen {until, select, date {until {end}} late {a little longer} other {until two weeks into the next season}}.",
        "format.numberGroup": ",",
        "format.decimal": ".",
        "format.minGroup": "1",
        "format.monthShort.1": "Jan",
        "format.monthShort.2": "Feb",
        "format.monthShort.3": "Mar",
        "format.monthShort.4": "Apr",
        "format.monthShort.5": "May",
        "format.monthShort.6": "Jun",
        "format.monthShort.7": "Jul",
        "format.monthShort.8": "Aug",
        "format.monthShort.9": "Sep",
        "format.monthShort.10": "Oct",
        "format.monthShort.11": "Nov",
        "format.monthShort.12": "Dec",
        "format.age.now": "now",
        "format.age.minutes": "{n}m",
        "format.age.hours": "{n}h",
        "format.age.days": "{n}d",
        "format.age.months": "{n}mo",
        "format.age.years": "{n}y",
        "format.ago.justNow": "just now",
        "format.ago.minutes": "{n} min ago",
        "format.ago.hours": "{n} hr ago",
        "format.date.day": "{day} {month} {year}",
        "format.date.stamp": "{date}, {hours}:{minutes}",
        "format.date.dayMonth": "{day} {month}",
        "format.date.monthYear": "{month} ’{year}",
        "format.dlns": "DLNS",
        "format.valve": "Valve",
        "format.rankSub": "{rank} {sub}",
        "format.region.NA": "NA",
        "format.region.EU": "EU",
        "format.region.ASIA": "ASIA",
        "format.region.SA": "SA",
        "format.region.OCE": "OCE",
        "list.chip.top": "Top {n}",
        "list.chip.either": "[[pill:dlns]] or [[pill:tops]]",
        "list.updated.ok": "ok",
        "list.host.tryingOther": "Loading from an in-game mirror...",
        "list.notice.version": "{required, select, yes {v{version} required} other {v{version} available}}",
        "list.footer.moreSettings": "more settings",
        "list.footer.reconnecting": "reconnecting to {host}",
        "list.footer.refreshing": "refreshing",
        "list.footer.refreshed": "refreshed {when}",
        "list.footer.refreshFailed": "failed to refresh {failed}, showing list from {when}",
        "list.footer.loadFailed":
            "{what, select, heroes {failed to load heroes, retrying {retry}} other {failed to load builds, retrying {retry}}}",
        "list.footer.heroLost": "failed to identify selected hero, retrying {retry}",
        "list.footer.findingHero": "identifying selected hero",
        "list.footer.waiting": "{mirror, select, yes {waiting for an in-game mirror} other {waiting for {host}}}",
        "list.footer.loading": "{what, select, heroes {loading heroes} playerData {loading player data} other {loading builds}}",
        "list.footer.loadingPart":
            "{what, select, heroes {loading heroes, part {part} of {parts}} playerData {loading player data, part {part} of {parts}} other {loading builds, part {part} of {parts}}}",
        "list.footer.starting": "starting",
        "list.footer.step.download":
            "{what, select, registry {loading player data, {got} of {total} KB} other {loading builds, {got} of {total} KB}}",
        "list.footer.step.downloadSoFar": "{what, select, registry {loading player data, {got} KB} other {loading builds, {got} KB}}",
        "list.footer.step.missing": "{n, plural, one {loading # missing part} other {loading # missing parts}}",
        "list.footTip.refreshed": "refreshed {date}",
        "list.footTip.via": "{mirror, select, yes {via an in-game mirror} other {via {host}}}",
        "list.footTip.tryingNow": "trying {host} again now",
        "list.footTip.onItsWay": "loading a more up-to-date list",
        "list.footTip.retrying": "retrying {retry}",
        "list.footer.showNewer": "refresh list",
        "list.footTip.newerCame": "a more up-to-date list is ready, press refresh list",
        "list.footTip.tryingAgain": "trying {host} again {retry}",
        "list.row.use": "Use",
        "list.season.notice":
            "{started, select, yes {{next} started on {start}.} other {{season} has ended.}} To preserve build list quality, high MMR players from {season} will have their MMR frozen {until, select, date {until {end}} late {a little longer} other {until two weeks into the next season}}.",
        "settings.brand": "Better Build Browser",
        "settings.nav.appearance": "Appearance",
        "settings.nav.sync": "Sync",
        "settings.nav.about": "About",
        "settings.title.sync": "Sync with builds.blackmore.academy",
        "settings.tab.highMmr": "High MMR",
        "settings.tab.myBuilds": "My Builds",
        "settings.tab.public": "Public",
        "settings.grid.names": "Author names",
        "settings.grid.ranks": "Author rank badges",
        "settings.grid.card": "Author card on hover",
        "settings.grid.bots": "Show [[pill:bot]] builds",
        "settings.grid.botsTip":
            "When enabled, builds from accounts that mostly publish builds from build or stats sites are shown. Always on for [[tab:my]].",
        "settings.grid.namesTip":
            "When enabled, the build's author will be shown under the build's name in the build list. Always on for [[tab:mmr]].",
        "settings.grid.ranksTip":
            "When enabled, the author's rank badge is shown before their name. This won't do anything unless [[Author names]] is also enabled.",
        "settings.grid.cardTip":
            "When enabled, hovering an author on their build's row opens a card with their rank, activity, most played heroes, DLNS results, and more. Always on for [[tab:mmr]].",
        "settings.split.name": "Split [[tab:my]]",
        "settings.split.off": "Don't split",
        "settings.split.on": "Split",
        "settings.split.tip":
            "When enabled, your [[tab:my]] tab will be separated into two categories, [[{favorites}]] and [[{myBuilds}]].",
        "settings.split.favorites": "your active build, favorited builds, and Valve's default builds.",
        "settings.split.mine": "any private or public build you are the author of.",
        "settings.count.name": "Hero match count",
        "settings.count.tip":
            "Whether to use the recent match count or the all\ntime match count for these [[slot:arrow]] [[pill:example]]",
        "settings.night.name": "DLNS match count",
        "settings.night.tip":
            "Whether to use the recent match count or the all\ntime match count for these [[slot:arrow]] [[pill:example]]\nTitle win counts (e.g. the 14W above) always use the all time count.",
        "settings.count.recent": "Last 14 days",
        "settings.count.all": "All time",
        "settings.annotations.name": "Item notes bug",
        "settings.annotations.tip":
            "In the unmodified build browser, the items on any build you browse will display the item notes belonging to your active build, instead of the build you're looking at.\nBetter Build Browser can fix this by silently using the game's [[Copy to Clipboard]] button, which DOES have the correct notes.",
        "settings.choice.dontShow": "Don't show",
        "settings.choice.show": "Show",
        "settings.choice.dontFix": "Don't fix",
        "settings.choice.fix": "Fix",
        "settings.ability.name": "Maxed first column",
        "settings.ability.tip": "When set to [[Show]], the [[tab:mmr]] list shows which ability each build maxes first.",
        "settings.notes.name": "Notes coverage column",
        "settings.notes.tip": "When set to [[Show]], the [[tab:mmr]] list shows each build's percentage of annotated items.",
        "settings.whole.name": "Category overflow bug",
        "settings.whole.tip":
            "In the unmodified build browser and item shop, a category's items can appear cut off or hidden if you are using a different screen resolution to the build's author.\nBetter Build Browser can fix this by letting each category grow to fit all of its items.",
        "settings.auto.name": "Build updates",
        "settings.auto.off": "Manual",
        "settings.auto.on": "Auto",
        "settings.auto.tip":
            "Better Build Browser appends a row to the bottom of the item shop containing build version information.\nWhen set to [[Manual]], you can manually check for build updates by pressing the [[button:check]] button in that row.\nWhen set to [[Auto]], Better Build Browser will automatically check for and apply build updates to your active build whenever you:\n- start Deadlock,\n- change heroes, or\n- change active build.",
        "settings.queue.name": "Requeue quickbuy",
        "settings.queue.off": "Never",
        "settings.queue.on": "On update",
        "settings.queue.change": "On change",
        "settings.queue.tip":
            "If [[Auto-queue build]] is enabled in Deadlock's settings, Deadlock will automatically add your active build's items to the quickbuy queue at the start of a match. It also regenerates your quickbuy queue if you change your build within the first 20 seconds of a match.\nWhen [[Requeue quickbuy]] is set to [[On update]] or [[On change]], Better Build Browser will extend this behavior to continue for the entire match.\n- [[On update]] replaces the queue only when your active build is updated via [[Build updates]].\n- [[On change]] replaces the queue when you change your active build, including whenever [[On update]] would have replaced it.\nIf [[Auto-queue build]] is disabled in Deadlock's settings, [[Requeue quickbuy]] will do nothing.",
        "settings.clip.lead": "Uses your clipboard",
        "settings.clip.annIntro": "If you set this to [[Fix]], the contents of your clipboard will be cleared every time you:",
        "settings.clip.annFirstView": "view any non-active build in the build browser (once per build per session).",
        "settings.about.nameVersion": "Better Build Browser v{version}",
        "settings.about.by": "by paul lock",
        "settings.about.report": "Report a bug",
        "settings.about.email": "Contact me",
        "settings.about.copied": "copied",
        "settings.about.site": "Website",
        "settings.about.sites": "[[slot:builds]] and [[slot:home]]",
        "settings.about.credit":
            "Better Build Browser uses data from [[slot:blackmore]], [[slot:deadlockApi]], [[slot:edl]] and [[slot:liquipedia]]",
        "settings.nav.language": "Language",
        "settings.language.note":
            "Languages marked [[slot:machine]] are machine translated. This is not ideal, and I apologise if some things are mistranslated or unnatural. If you would like to contribute to translations, please contact me via the [[slot:about]] page.",
        "shop.bar.unnamed": "build {id}",
        "shop.bar.version": "v{version}",
        "shop.bar.checking": "checking for updates",
        "shop.bar.upToDate": "up to date",
        "shop.bar.failed": "failed to check for updates",
        "shop.bar.applied": "now using v{version}",
        "shop.bar.stuck": "v{version} couldn't be applied",
        "shop.bar.check": "check for updates",
        "shop.tip.checkedNow": "checked just now",
        "shop.tip.checkedMinutes": "{minutes, plural, one {checked # min ago} other {checked # min ago}}",
        "shop.tip.checkedHours": "{hours, plural, one {checked # hr ago} other {checked # hr ago}}",
        "shop.tip.versionAge": "v{version}, {age}",
        "shop.tip.age": "{days, plural, =0 {today} =1 {yesterday} other {{days}d ago}}",
        "split.bar.favorites": "Favorites",
        "split.bar.myBuilds": "My Builds",
        "split.empty.none": "You haven't created any {hero} builds",
        "split.foot.loading": "loading your published builds",
        "split.foot.loadingCount": "loading your published builds, {have} of {total}",
        "split.foot.failed": "failed to load your published builds, retrying {retryIn}",
        "syncbuild.key.description":
            "Your builds.blackmore.academy sync key is stored at the bottom of this private build.\n\nDO NOT SHARE THIS KEY WITH ANYONE.\n\nIf somebody other than you sees your sync key, turn Sync off immediately.\nTurning Sync back on will generate a new sync key.\n\nDeleting this build will turn Better Build Browser's sync off.",
        "syncbuild.check.description":
            "Better Build Browser is using this build to confirm the identity of your account. It will be deleted in a few seconds. If you can still see it after that, you can delete it.",
        "syncnote.applied.already": "Done, nothing to change",
        "syncnote.checked.setRight": "Done, corrected",
        "syncnote.skipped.changedInGame": "Skipped because your active build was changed",
        "syncnote.skipped.privateChanged": "Skipped because the private build was edited",
        "syncnote.waiting.anyHero": "Waiting for the game client to finish loading",
        "syncnote.waiting.buildInUse": "Waiting for the game client to report which build is active",
        "syncnote.waiting.editing": "Waiting for you to finish editing the build",
        "syncnote.waiting.busy": "Waiting for Better Build Browser to finish a sync task",
        "syncnote.waiting.listLoading": "Waiting for the build browser to finish loading",
        "syncnote.waiting.again": "{why}, retrying in {wait}",
        "syncnote.why.networkBusy": "The game's build servers were busy",
        "syncnote.why.notGot": "The game client didn't get the build",
        "syncnote.why.notCome": "The build didn't arrive",
        "syncnote.wait.seconds": "{seconds}s",
        "syncnote.wait.minutes": "{minutes} min",
        "syncnote.failed.unknownKind": "The installed version of Better Build Browser needs to be updated before it can make this change",
        "syncnote.failed.notFetched": "The game client couldn't get the build",
        "syncnote.failed.notTaken": "The game client couldn't apply the build",
        "syncnote.failed.notHeld": "The game client couldn't find the build",
        "syncpage.row.sync": "Sync [[tab:my]]",
        "syncpage.choice.off": "Off",
        "syncpage.choice.on": "On",
        "syncpage.choice.namesOnly": "Names only",
        "syncpage.choice.fullContents": "Full contents",
        "syncpage.priv.name": "Private builds",
        "syncpage.scan.button": "force resync",
        "syncpage.scan.line": "If the game client and the site ever fall out of sync, use this [[slot:button]]",
        "syncpage.leaveParty": "leave party",
        "syncpage.tip.sync":
            "When enabled, Better Build Browser will replicate your [[tab:my]] on [[builds.blackmore.academy]] and allow you to modify your in-game active and favorited builds via the site, even if Deadlock isn't open.\nIt does not send the contents of your private builds by default.",
        "syncpage.tip.priv":
            "When set to [[Full contents]], [[Sync ]][[tab:my]] will also replicate the contents of your private builds on [[builds.blackmore.academy]] by silently using the game's [[Copy to Clipboard]] button.\nThis does not allow other players to see the contents of your private builds.",
        "syncpage.tip.scan":
            "Reruns the initial sync process.\nNot needed unless your in-game [[tab:my]] and the site's [[tab:my]] are out of sync.",
        "syncpage.clip.privIntro": "If you set this to [[Full contents]], your clipboard will be cleared every time you:",
        "syncpage.clip.privSwitchOn": "switch this setting to [[Full contents]],",
        "syncpage.clip.privSave": "save a build in the build editor, or",
        "syncpage.clip.privClose": "close the build browser, but only if one of your private builds changed.",
        "syncpage.passage.what":
            "This feature allows you to change which builds appear in your [[tab:my]] tab remotely by accessing builds.blackmore.academy from any phone or web browser. It works even if Deadlock isn't open.",
        "syncpage.passage.shares":
            "When enabled, Better Build Browser will share the following data with the site:\n1. your Steam ID,\n2. your active and favorited builds,\n3. your private builds' names, IDs, and last-updated times, and\n4. if [[Private builds]] is set to [[Full contents]], the contents of your private builds.",
        "syncpage.passage.notStats":
            "The shared data is NOT used for build usage statistics and NOT shared with third parties. The [[Run by]] usage data used to rank the [[tab:mmr]] build lists is sourced from the data Valve provides when spectating a match or watching a replay, NEVER from data you share with the mod.",
        "syncpage.passage.delete":
            "To delete all the data Better Build Browser has shared with the site, set [[Sync ]][[tab:my]] to [[Off]] or head to [[builds.blackmore.academy/account]] and press [[Delete my data]].",
        "syncpage.passage.policy": "The full privacy policy is at [[builds.blackmore.academy/privacy]].",
        "syncpage.band.again": "Your sync key is no longer valid, turn sync on again",
        "syncpage.band.turningOn": "Turning sync on…",
        "syncpage.band.turningOff": "Turning sync off…",
        "syncpage.band.resyncing": "Resyncing…",
        "syncpage.band.cleaning": "Cleaning up…",
        "syncpage.band.confirming": "Waiting for your answer in the popup…",
        "syncpage.band.busy": "Working…",
        "syncpage.band.switchingFull": "Switching [[Private builds]] to [[Full contents]]…",
        "syncpage.band.switchingNames": "Switching [[Private builds]] to [[Names only]]…",
        "syncpage.band.looking": "Looking for your sync key…",
        "syncpage.band.connecting": "Checking connection…",
        "syncpage.band.noServer":
            "{wait, select, s {Can't connect to {host}, retrying in {n}s} min {Can't connect to {host}, retrying in {n} min} other {Can't connect to {host}}}",
        "syncpage.band.inMatch": "Can't be changed during a match",
        "syncpage.band.hideout": "Can't be changed outside of the Hideout",
        "syncpage.band.queued": "Can't be changed while in queue",
        "syncpage.band.party": "Can't be changed while in a party",
        "syncpage.band.noProof": "Can't be changed right now due to a server-side issue, try again later",
        "syncpage.band.privUnavailable": "Can't be changed right now due to a server-side issue, try again later",
        "syncpage.band.privNeedSync": "Can't be changed while sync is off",
        "syncpop.time.seconds": "{seconds, plural, one {# second} other {# seconds}}",
        "syncpop.time.minutes": "{minutes, plural, one {# minute} other {# minutes}}",
        "syncpop.time.hours": "{hours, plural, one {# hour} other {# hours}}",
        "syncpop.title.on": "Turning sync on",
        "syncpop.title.off": "Turning sync off",
        "syncpop.title.scan": "Forcing a resync",
        "syncpop.title.clean": "Cleaning up",
        "syncpop.title.privOn": "Switching to Full contents",
        "syncpop.title.privOff": "Switching to Names only",
        "syncpop.ask.on": "Turn sync on?",
        "syncpop.ask.off": "Turn sync off?",
        "syncpop.ask.scan": "Force resync?",
        "syncpop.ask.privOn": "Switch to Full contents?",
        "syncpop.ask.privOff": "Switch to Names only?",
        "syncpop.confirm.time": "This will take about [[{about}]].",
        "syncpop.confirm.busy":
            "{busy, select, little {The servers are a little busy} other {The servers are very busy}}, so this will take about [[{about}]].",
        "syncpop.confirm.back": "Your network has been deprioritized due to unusual activity, so this will take about [[{about}]].",
        "syncpop.confirm.on":
            "During this time, Better Build Browser will:\n1. wait for the servers to become available\n2. create and publish a verification build to confirm your account's identity\n3. delete the verification build and save your sync key\n4. check which builds are active and favorited on each hero\nOnce the process starts, try not to touch your mouse or keyboard.",
        "syncpop.confirm.off":
            "During this time, Better Build Browser will:\n1. delete your sync key\n2. tell builds.blackmore.academy to delete your data\n3. make sure your active build hasn't changed\nOnce the process starts, try not to touch your mouse or keyboard.",
        "syncpop.confirm.scan":
            "During this time, Better Build Browser will:\n1. check which builds are active and favorited on each hero\n2. update builds.blackmore.academy to match\n3. switch back to the hero you started on\nOnce the process starts, try not to touch your mouse or keyboard.",
        "syncpop.confirm.privOn":
            "During this time, Better Build Browser will:\n1. replace your sync key with one set to [[Full contents]]\n2. make sure your active build hasn't changed\n3. start sharing the contents of your private builds with builds.blackmore.academy\nOnce the process starts, try not to touch your mouse or keyboard.",
        "syncpop.confirm.privOff":
            "During this time, Better Build Browser will:\n1. replace your sync key with one set to [[Names only]]\n2. make sure your active build hasn't changed\n3. stop sharing the contents of your private builds, and tell builds.blackmore.academy to delete its copies\nOnce the process starts, try not to touch your mouse or keyboard.",
        "syncpop.button.turnOn": "Turn on",
        "syncpop.button.turnOff": "Turn off",
        "syncpop.button.forceResync": "Force resync",
        "syncpop.button.switch": "Switch",
        "syncpop.button.cancel": "Cancel",
        "syncpop.button.close": "Close",
        "syncpop.run.dontTouch": "Try not to touch your mouse or keyboard",
        "syncpop.run.left": "{seconds}s left",
        "syncpop.run.leftMinutes": "{minutes}m {seconds}s left",
        "syncpop.run.leftHours": "{hours}h {minutes}m left",
        "syncpop.run.cancel": "cancel",
        "syncpop.step.waiting": "Waiting for the servers to become available",
        "syncpop.step.challenge": "Asking builds.blackmore.academy for a verification code",
        "syncpop.step.copy": "Creating a verification build",
        "syncpop.step.publish": "Publishing the verification build",
        "syncpop.step.publicId": "Waiting for Valve to list the verification build",
        "syncpop.step.verify": "Verifying with Valve",
        "syncpop.step.key": "Saving your sync key",
        "syncpop.step.heroes": "Checking heroes: {done} of {total}",
        "syncpop.step.deleteKey": "Deleting your sync key",
        "syncpop.step.putBack": "Making sure your active build hasn't changed",
        "syncpop.step.deleteCheck": "Deleting leftover builds",
        "syncpop.step.privKey": "Saving your new sync key",
        "syncpop.step.deleteOldKey": "Deleting your old sync key",
        "syncpop.step.privSite": "Telling builds.blackmore.academy about your choice",
        "syncpop.done.on": "Sync is now on",
        "syncpop.done.off": "Sync is now off",
        "syncpop.done.scan": "Sync is up to date",
        "syncpop.done.clean": "Cleaned up",
        "syncpop.done.privOn": "Private builds sync is now set to Full contents",
        "syncpop.done.privOff": "Private builds sync is now set to Names only",
        "syncpop.done.partialOn": "Sync is on, but...",
        "syncpop.done.keyLeft": "The verification build couldn't be deleted. It will be cleaned up automatically when it is safe to do so.",
        "syncpop.failedTitle.on": "Sync didn't turn on",
        "syncpop.failedTitle.off": "Sync didn't turn off",
        "syncpop.failedTitle.scan": "Resync didn't finish",
        "syncpop.failedTitle.clean": "Couldn't clean up",
        "syncpop.failedTitle.privOn": "Private builds didn't switch to Full contents",
        "syncpop.failedTitle.privOff": "Private builds didn't switch to Names only",
        "syncpop.failed.generic": "Something went wrong, try again later",
        "syncpop.failed.lost": "The process stopped responding",
        "syncpop.failed.cleanLeft":
            "{count, plural, one {The game client couldn't delete the build} other {The game client couldn't delete the builds}}",
        "syncpop.failed.withNote": "{ended, select, yes {{reason}\n{note}} other {{reason}.\n{note}}}",
        "syncpop.left.none": "Nothing is left to clean up.",
        "syncpop.left.later":
            "{count, plural, one {A leftover build will be cleaned up automatically when it is safe to do so.} other {# leftover builds will be cleaned up automatically when it is safe to do so.}}",
        "syncpop.refuse.match": "Can't be changed during a match",
        "syncpop.refuse.hideout": "Can't be changed outside of the Hideout",
        "syncpop.refuse.queued": "Can't be changed while in queue",
        "syncpop.refuse.party": "Can't be changed while in a party",
        "syncpop.refuse.busy": "Can't be changed while another sync task is running",
        "syncpop.refuse.looking": "Still looking for your sync key, try again in a moment",
        "syncpop.refuse.alreadyOn": "Sync is on already",
        "syncpop.refuse.alreadyOff": "Sync is off already",
        "syncpop.refuse.site": "Can't connect to builds.blackmore.academy, try again later",
        "syncpop.refuse.proof": "Can't be changed right now due to a server-side issue, try again later",
        "syncpop.refuse.daily": "Can't be turned on more than 3 times a day, try again tomorrow",
        "syncpop.heroCheck.onStopped":
            "The hero check was canceled because {reason, select, left {you left the Hideout} queue {you joined a queue} party {you joined a party} start {it didn't start in time} slow {it took too long} pickerClose {the hero picker didn't close} pickerOpen {the hero picker didn't open} pickerEmpty {the hero picker didn't show any heroes} notInPicker {{hero} wasn't in the hero picker} noSwitch {Better Build Browser couldn't switch to {hero}} unknownHero {Better Build Browser doesn't know {hero} yet} favNotOpened {one of {hero}'s favorited builds didn't open} listSlow {{hero}'s builds didn't load in time} other {something went wrong}}.\nUse [[button:resync]] to finish setting up [[Sync]].",
        "syncpop.heroCheck.scanStopped":
            "Resync was canceled because {reason, select, left {you left the Hideout} queue {you joined a queue} party {you joined a party} start {it didn't start in time} slow {it took too long} pickerClose {the hero picker didn't close} pickerOpen {the hero picker didn't open} pickerEmpty {the hero picker didn't show any heroes} notInPicker {{hero} wasn't in the hero picker} noSwitch {Better Build Browser couldn't switch to {hero}} unknownHero {Better Build Browser doesn't know {hero} yet} favNotOpened {one of {hero}'s favorited builds didn't open} listSlow {{hero}'s builds didn't load in time} other {something went wrong}}",
        "syncpop.setup.account": "The game client didn't say which Steam account is in use",
        "syncpop.setup.publish": "Couldn't create the verification build, try again",
        "syncpop.setup.keySave": "Couldn't save your sync key, try again",
        "syncpop.setup.reach": "builds.blackmore.academy didn't respond in time, try again later",
        "syncpop.setup.failed": "Couldn't confirm your account's identity, try again",
        "syncpop.setup.queued": "Sync setup was canceled because a queue started",
        "syncpop.setup.party": "Sync setup was canceled because you joined a party",
        "syncpop.setup.left": "Sync setup was canceled because you left the Hideout",
        "syncpop.setup.hero": "Sync setup was canceled because your hero changed",
        "syncpop.setup.privSave": "Couldn't save your new sync key, try again",
        "tips.region.name.NA": "North America",
        "tips.region.name.EU": "Europe",
        "tips.region.name.ASIA": "Asia",
        "tips.region.name.SA": "South America",
        "tips.region.name.OCE": "Oceania",
        "tips.top.mmr": "{points}+ MMR",
        "tips.top.who": "Players in the top {n} of a major region ([[pill:first]], [[pill:second]]).",
        "tips.top.minor": "In other regions, players need the MMR of a major region's top {n}.",
        "tips.top.points": "{points}+",
        "tips.dlns.name": "Deadlock Night Shift",
        "tips.dlns.who":
            "{n, plural, one {Players and staff with at least # Deadlock Night Shift title.} other {Players and staff with at least # Deadlock Night Shift titles.}}",
        "tips.who.both": "[[pill:top]] or [[pill:dlns]]",
        "tips.scoreHead.title": "Score",
        "tips.scoreHead.intro": "How likely a build is to be trustworthy, based on:",
        "tips.scoreHead.mmr": "the author's MMR and Night Shift titles",
        "tips.scoreHead.hero": "how often the author has played the hero recently",
        "tips.scoreHead.games":
            "the number of recent matches [[pill:who]] players\nhave run this build, weighted by each player's MMR, titles, and familiarity with the hero",
        "tips.scoreHead.listMore": "{item},",
        "tips.scoreHead.listAnd": "{item}, and",
        "tips.scoreHead.listEnd": "{item}.",
        "tips.scoreHead.outdated": "how outdated the build is, unless it's still widely used",
        "tips.updatedHead.title": "Updated",
        "tips.updatedHead.intro": "When the author last updated the build",
        "tips.updatedHead.ok":
            "No changes to the hero or the build's items since the build was last updated, all items in the build are still in the game",
        "tips.updatedHead.changes":
            "{n, plural, one {# change to the hero or the build's items since the build was last updated} other {# changes to the hero or the build's items since the build was last updated}}",
        "tips.updatedHead.gone":
            "{n, plural, one {# item in the build is no longer in the game} other {# items in the build are no longer in the game}}",
        "tips.abilityHead.title": "Maxed first",
        "tips.abilityHead.intro": "The ability the build maxes first",
        "tips.abilityHead.note": "May be inaccurate if the build was updated very recently",
        "tips.notesHead.title": "Notes coverage",
        "tips.notesHead.intro": "How many of the build's items have a note",
        "tips.score.title": "Score",
        "tips.score.notCounted": "The author isn't a [[pill:who]] player",
        "tips.score.criteria": "Author matches your filters",
        "tips.score.mmr": "{points} MMR",
        "tips.score.place": "#{place} by MMR",
        "tips.score.titles": "{n, plural, one {# Night Shift title} other {# Night Shift titles}}",
        "tips.score.heroGames.recent": "{games, plural, one {# match} other {# matches}} in {days, plural, one {# day} other {# days}}",
        "tips.score.heroGames.both":
            "{games, plural, one {# match} other {# matches}} in {days, plural, one {# day} other {# days}}, {night} in DLNS",
        "tips.score.heroGames.night": "{night, plural, one {# match} other {# matches}} in DLNS",
        "tips.score.heroOne": "{hero} is one of their heroes",
        "tips.score.playedUnrun": "Last played by the author {n, plural, one {# day} other {# days}} ago,\nnot run by other players",
        "tips.score.playedRun":
            "Last played by the author {n, plural, one {# day} other {# days}} ago,\nonly run by {players, plural, one {# other player} other {# other players}}",
        "tips.score.updatedUnrun": "Last updated {n, plural, one {# day} other {# days}} ago,\nnot run by other players",
        "tips.score.updatedRun":
            "Last updated {n, plural, one {# day} other {# days}} ago,\nonly run by {players, plural, one {# other player} other {# other players}}",
        "tips.score.runBy":
            "Run by {players, plural, one {# player} other {# players}} in {games, plural, one {# match} other {# matches}}",
        "tips.score.notRun": "Not run by [[pill:who]] players in the last {days, plural, one {# day} other {# days}}",
        "tips.updated.date": "Build last updated {date}",
        "tips.updated.upToDate": "Up to date",
        "tips.updated.gone": "{n, plural, one {# item no longer in the game} other {# items no longer in the game}}",
        "tips.updated.changes": "{notes, plural, one {# change} other {# changes}} in {patches, plural, one {# patch} other {# patches}}",
        "tips.updated.groupCount": "{n, plural, one {# change} other {# changes}}",
        "tips.cover.title": "Run by",
        "tips.cover.what": "Which players ran which builds in the last {days, plural, one {# day} other {# days}}",
        "tips.cover.faded": "A [[faded row]] is a player who usually runs a different build, but is relevant enough to be shown anyway",
        "tips.cover.gamesWord": "{n, plural, one {match} other {matches}}",
        "tips.cover.analysed": "{n, plural, other {analyzed}}",
        "tips.cover.notAnalysed": "{n, plural, other {not analyzed}}",
        "tips.cover.axis": "Coverage",
        "tips.runBy.title":
            "Run by {players, plural, one {# player} other {# players}}[[slot:sum]] in {games, plural, one {# match} other {# matches}} in the last {days, plural, one {# day} other {# days}}",
        "tips.runBy.colGames": "matches\n({days}d)",
        "tips.runBy.colLast": "last\nplayed",
        "tips.runBy.count": "+{n}",
        "tips.runBy.more": "{n, plural, one {more player} other {more players}}",
        "toast.change.useMade": "Set as active build",
        "toast.change.useFailed": "Couldn't set as active build",
        "toast.change.favMade": "Added to Favorites",
        "toast.change.favFailed": "Couldn't add to Favorites",
        "toast.change.unfavMade": "Removed from Favorites",
        "toast.change.unfavFailed": "Couldn't remove from Favorites",
        "toast.change.whyNotFetched": "The game client couldn't get the build",
        "toast.change.whyNotTaken": "The game client couldn't apply the build",
        "toast.change.whyNotHeld": "The game client couldn't find the build",
        "toast.build.anyFallback": "<unknown build name>",
        "toast.author.by": "by",
        "toast.author.unknown": "<unknown author>",
        "toast.pill.noRegion": "???",
        "toast.pill.place": "#{place}",
        "toast.pill.games": "×{games}",
        "toast.pill.wins": "{wins}W",
        "toast.check.updated": "Build updated",
        "toast.check.failed": "Couldn't check for updates",
        "toast.check.latest": "Build up to date",
        "toast.check.versions": "version {from} » {to}",
        "toast.check.version": "version {version}",
        "toast.check.whyBusy": "The game's build servers are busy, try again in a moment",
        "toast.check.whyGone": "The build wasn't found, it may have been deleted or made private",
        "toast.check.whySilent": "The game's build servers didn't answer",
        "toast.check.whyChanged": "Your active build changed before the check finished",
        "toast.check.whySearch": "The check couldn't be started",
        "toast.check.whyApply": "Version {version} was found but couldn't be applied",
        "toast.requeue.title": "Quickbuy queue updated",
        "toast.plain.line": "{what}: {name}"
    };
    const protocol = new Set([
        "syncbuild.key.description",
        "syncbuild.check.description",
        "syncnote.applied.already",
        "syncnote.checked.setRight",
        "syncnote.skipped.changedInGame",
        "syncnote.skipped.privateChanged",
        "syncnote.waiting.anyHero",
        "syncnote.waiting.buildInUse",
        "syncnote.waiting.editing",
        "syncnote.waiting.busy",
        "syncnote.waiting.listLoading",
        "syncnote.waiting.again",
        "syncnote.why.networkBusy",
        "syncnote.why.notGot",
        "syncnote.why.notCome",
        "syncnote.wait.seconds",
        "syncnote.wait.minutes",
        "syncnote.failed.unknownKind",
        "syncnote.failed.notFetched",
        "syncnote.failed.notTaken",
        "syncnote.failed.notHeld"
    ]);
    const parsed = new Map();
    let root = QOL.core.panel.findRoot();
    let forwarded = "";
    function bind(panel) {
        root = QOL.core.panel.findRoot(panel);
    }
    function store(panel, language) {
        if (panel.paneltype === "CitadelOverlay") forwarded = language;
    }
    function language() {
        return Number(feature.readLanguage(root) || forwarded || 0);
    }

    function operands(n) {
        n = Math.abs(Number(n) || 0);
        const s = String(n);
        const dot = s.indexOf(".");
        const i = Math.floor(n);
        const v = dot < 0 ? 0 : s.length - dot - 1;
        return { n, i, v };
    }
    function between(x, a, b) {
        return x >= a && x <= b && x === Math.floor(x);
    }
    const PLURAL = {
        one: function (o) {
            return o.i === 1 && o.v === 0 ? "one" : "other";
        },
        french: function (o) {
            return o.i <= 1 ? "one" : "other";
        },
        east_slavic: function (o) {
            if (o.v !== 0) return "other";
            const m10 = o.i % 10;
            const m100 = o.i % 100;
            if (m10 === 1 && m100 !== 11) return "one";
            if (between(m10, 2, 4) && !between(m100, 12, 14)) return "few";
            return "many";
        },
        polish: function (o) {
            if (o.i === 1 && o.v === 0) return "one";
            if (o.v !== 0) return "other";
            const m10 = o.i % 10;
            const m100 = o.i % 100;
            if (between(m10, 2, 4) && !between(m100, 12, 14)) return "few";
            return "many";
        },
        none: function () {
            return "other";
        }
    };
    function pluralCategory(lang, n) {
        const family = {
            ru: "east_slavic",
            uk: "east_slavic",
            by: "east_slavic",
            pl: "polish",
            ja: "none",
            zh: "none",
            ko: "none",
            fr: "french"
        }[QOL.ui.theme.GetSettingsLanguageKey(lang)];
        return (PLURAL[family] || PLURAL.one)(operands(n));
    }
    function parse(text) {
        let pos = 0;
        function parts(inPlural, depth) {
            const out = [];
            let buf = "";
            while (pos < text.length) {
                const c = text.charAt(pos);
                if (c === "'") {
                    const next = text.charAt(pos + 1);
                    if (next === "'") {
                        buf += "'";
                        pos += 2;
                        continue;
                    }
                    if (next === "{" || next === "}" || (next === "#" && inPlural)) {
                        let end = text.indexOf("'", pos + 1);
                        if (end < 0) end = text.length;
                        buf += text.slice(pos + 1, end);
                        pos = end + 1;
                        continue;
                    }
                    buf += c;
                    pos++;
                    continue;
                }
                if (c === "{") {
                    if (buf) {
                        out.push(buf);
                        buf = "";
                    }
                    pos++;
                    out.push(argument(depth));
                    continue;
                }
                if (c === "}") {
                    if (depth > 0) break;
                    buf += c;
                    pos++;
                    continue;
                }
                if (c === "#" && inPlural) {
                    if (buf) {
                        out.push(buf);
                        buf = "";
                    }
                    out.push({ hash: true });
                    pos++;
                    continue;
                }
                buf += c;
                pos++;
            }
            if (buf) out.push(buf);
            return out;
        }
        function word() {
            const m = /^\s*([^\s,{}]+)\s*/.exec(text.slice(pos));
            if (!m) throw new Error("expected a name at " + pos + " in: " + text);
            pos += m[0].length;
            return m[1];
        }
        function argument(depth) {
            const name = word();
            if (text.charAt(pos) === "}") {
                pos++;
                return { arg: name };
            }
            if (text.charAt(pos) !== ",") throw new Error("expected , or } at " + pos + " in: " + text);
            pos++;
            const type = word();
            if (type !== "plural" && type !== "select" && type !== "selectordinal")
                throw new Error("unknown type " + type + " in: " + text);
            if (text.charAt(pos) !== ",") throw new Error("expected , at " + pos + " in: " + text);
            pos++;
            const node = { arg: name, type: type === "select" ? "select" : "plural", offset: 0, cases: {} };
            if (type === "selectordinal") node.ordinal = true;
            const m = /^\s*offset:(\d+)\s*/.exec(text.slice(pos));
            if (m) {
                node.offset = Number(m[1]);
                pos += m[0].length;
            }
            while (pos < text.length && text.charAt(pos) !== "}") {
                const key = word();
                if (text.charAt(pos) !== "{") throw new Error("expected { after " + key + " in: " + text);
                pos++;
                node.cases[key] = parts(node.type === "plural", depth + 1);
                if (text.charAt(pos) !== "}") throw new Error("unclosed case " + key + " in: " + text);
                pos++;
                const ws = /^\s*/.exec(text.slice(pos));
                pos += ws[0].length;
            }
            if (text.charAt(pos) !== "}") throw new Error("unclosed {" + name + " in: " + text);
            pos++;
            if (!node.cases.other) throw new Error("{" + name + ", " + node.type + "} has no other case in: " + text);
            return node;
        }
        const result = parts(false, 0);
        if (pos < text.length) throw new Error("stray } at " + pos + " in: " + text);
        return result;
    }
    function render(list, values, lang, hashValue, mark) {
        let s = "";
        for (let k = 0; k < list.length; k++) {
            const p = list[k];
            if (typeof p === "string") {
                s += mark ? mark(p) : p;
                continue;
            }
            if (p.hash) {
                s += number(hashValue, lang);
                continue;
            }
            const v = values ? values[p.arg] : undefined;
            if (!p.type) {
                s += v === undefined || v === null ? "{" + p.arg + "}" : typeof v === "number" ? number(v, lang) : String(v);
                continue;
            }
            if (p.type === "select") {
                s += render(p.cases[String(v)] || p.cases.other, values, lang, hashValue, mark);
                continue;
            }
            const x = Number(v) - p.offset;
            const exact = p.cases["=" + Number(v)];
            s += render(exact || p.cases[pluralCategory(lang, x)] || p.cases.other, values, lang, x, mark);
        }
        return s;
    }

    const TIME_KEY =
        /^(browser\.wait\.in|card\.runs\.(matches|idle)|card\.row\.days|card\.hero\.(recent|dlnsRecent)|list\.state\.failed(Heroes|Builds|Hero)|format\.(ago\.(minutes|hours)|in\.minutes)|shop\.tip\.checked(Minutes|Hours)|syncpage\.band\.noServer|syncpop\.time\.(seconds|minutes|hours)|syncpop\.run\.left(Minutes|Hours)|tips\.score\.(heroGames\.(recent|both)|(played|updated)(Run|Unrun)|notRun)|tips\.cover\.what|tips\.runBy\.title)$/;
    function whole(s) {
        return s.replace(/(\d) (?=[^\s\d])/g, "$1 ").replace(/(\d[^\s\d]+) (?=\d)/g, "$1 ");
    }

    function t(key, values) {
        if (!has(key)) return key;
        const source = messages[key];
        const lang = protocol.has(key) ? 0 : language();
        const text = QOL.ui.theme.LocalizeSettingsText(source, true, lang);
        let tree = parsed.get(text);
        if (!tree) {
            try {
                tree = parse(text);
            } catch (error) {
                $.Msg("[BetterBuildBrowser] Invalid translation for " + key + ": " + error);
                tree = parse(source);
            }
            parsed.set(text, tree);
        }
        const out = render(tree, values, lang, 0);
        return TIME_KEY.test(key) ? whole(out) : out;
    }
    function has(key) {
        return Object.prototype.hasOwnProperty.call(messages, key);
    }

    function number(n, lang) {
        n = Number(n);
        if (!isFinite(n)) return String(n);
        const group = msgIn(lang, "format.numberGroup", ",");
        const dec = msgIn(lang, "format.decimal", ".");
        const minGroup = Number(msgIn(lang, "format.minGroup", "1")) || 1;
        const neg = n < 0;
        const s = String(Math.abs(n));
        const dot = s.indexOf(".");
        const int = dot < 0 ? s : s.slice(0, dot);
        const frac = dot < 0 ? "" : s.slice(dot + 1);
        const grouped = int.length >= 4 + minGroup - 1 ? int.replace(/\B(?=(\d{3})+(?!\d))/g, group) : int;
        return (neg ? "-" : "") + grouped + (frac ? dec + frac : "");
    }
    function msgIn(lang, key, fallback) {
        return QOL.ui.theme.LocalizeSettingsText(messages[key] || fallback, true, lang);
    }
    function num(n) {
        return number(n, language());
    }
    function month(m) {
        return t("format.monthShort." + m);
    }

    function fill(panel) {
        const walk = function (p) {
            if (!p) return;
            try {
                if (p.paneltype === "Label") {
                    let key = p.GetAttributeString("build_gem_key", "");
                    if (!key && typeof p.text === "string" && p.text.charAt(0) === "@" && has(p.text.slice(1))) {
                        key = p.text.slice(1);
                        p.SetAttributeString("build_gem_key", key);
                    }
                    if (key) p.text = t(key);
                }
                for (let k = 0; k < p.GetChildCount(); k++) walk(p.GetChild(k));
            } catch (e) {}
        };
        walk(panel);
    }

    function parts(key, values) {
        const s = t(key, values);
        const out = [];
        const re = /\[\[((?:pill|slot):[^\]]+)\]\]/g;
        let last = 0;
        let m;
        while ((m = re.exec(s))) {
            if (m.index > last) out.push(s.slice(last, m.index));
            out.push({ token: m[1] });
            last = re.lastIndex;
        }
        if (last < s.length) out.push(s.slice(last));
        return out;
    }

    feature.BuildGemI18n = { t, parts, has, language, bind, store, fill, number: num, month, languages: () => [] };
})();
