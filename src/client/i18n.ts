import { useEffect, useReducer } from "react";

export type Locale = "en" | "zh";

const STORAGE_KEY = "puca:locale";

function detectInitial(): Locale {
	try {
		const v = localStorage.getItem(STORAGE_KEY);
		if (v === "en" || v === "zh") return v;
	} catch {}
	if (typeof navigator !== "undefined") {
		const lang = (navigator.language || "").toLowerCase();
		if (lang.startsWith("zh")) return "zh";
	}
	return "en";
}

let currentLocale: Locale = detectInitial();
const subscribers = new Set<() => void>();

function applyHtmlLang(l: Locale): void {
	if (typeof document !== "undefined") {
		document.documentElement.lang = l === "zh" ? "zh-CN" : "en";
	}
}

applyHtmlLang(currentLocale);

export function getLocale(): Locale {
	return currentLocale;
}

export function setLocale(l: Locale): void {
	if (l === currentLocale) return;
	currentLocale = l;
	try {
		localStorage.setItem(STORAGE_KEY, l);
	} catch {}
	applyHtmlLang(l);
	subscribers.forEach((fn) => {
		fn();
	});
}

// Sync locale across tabs: the `storage` event only fires in *other* tabs,
// so writing localStorage above won't loop back here.
if (typeof window !== "undefined") {
	window.addEventListener("storage", (e) => {
		if (e.key === STORAGE_KEY && (e.newValue === "en" || e.newValue === "zh")) {
			setLocale(e.newValue);
		}
	});
}

const EN = {
	"halloween.archive.cutTicket": "Cut the ticket",
	"halloween.archive.playSound": "Play {character} sound",
	"halloween.archive.tapSound": "Tap to hear",
	"halloween.archive.label": "Past events",
	"halloween.archive.title": "Púca is out to play",
	"halloween.archive.ended": "Ended",
	"halloween.archive.intro":
		"The event has ended. Keep the little characters and your ticket here — swipe to revisit them.",
	"halloween.archive.cards": "Halloween keepsakes",
	"halloween.archive.ticket": "The Halloween ticket",
	"halloween.archive.ticketAlt":
		"Original Halloween ticket for 26–31 October 2026. Pumpkin buses, bats and witches joined the map, with character sounds and a train whistle. This event has ended; Activate the ticket button to replay the original scissors animation.",
	"halloween.archive.pumpkin": "Pumpkin bus",
	"halloween.archive.bat": "Little bat",
	"halloween.archive.witch": "The witch",
	"halloween.archive.train": "Little train",
	"halloween.archive.puca": "Púca in costume",
	"halloween.archive.sleeping": "Sleepy Púca",
	"halloween.archive.previous": "Previous card",
	"halloween.archive.next": "Next card",

	// AboutModal — chrome
	"about.dialog.aria": "About Púca",
	"christmas.title": "Púca takes over Christmas",
	"christmas.ticket": "The Christmas ticket",
	"christmas.cards": "Christmas keepsakes",
	"christmas.ticketAlt":
		"Púca and a reindeer fly over a snowy Dublin street. Help Púca deliver the presents!",
	"christmas.cutTicket": "Cut the ticket",
	"christmas.gift-bus": "Gift bus",
	"christmas.reindeer": "Reindeer",
	"christmas.sleigh": "Púca’s sleigh",
	"christmas.gingerbread": "Gingerbread runner",
	"christmas.snowman": "Skating snowman",
	"christmas.train": "Christmas train",
	"christmas.sleeping": "Sleepy Christmas Púca",
	"about.close": "Close",
	"about.info.btn.aria": "About {label}",

	// AboutModal — hero
	"about.hero.subline": "Irish folklore",
	"about.hero.tag":
		"A shapeshifting spirit said to haunt Ireland's roads after dark — sometimes guiding weary travellers home, sometimes leading them astray for its own amusement. This map watches its modern cousins — trains and buses — as they flit across the island in real time.",

	// AboutModal — tour button
	"about.tour.btn": "Take the tour",

	"about.share.btn": "Share Púca",
	"about.share.copied": "Copied",
	"about.donate.btn": "Buy Púca a treat",
	"about.source.btn": "View source",

	// AboutModal — Language setting
	"about.lang.label": "Language",

	// AboutModal — Compass setting
	"about.compass.label": "Compass",
	"about.compass.info":
		"Shows which way you're facing on the map. Off by default; if your device asks for permission every time, keeping it off is recommended.",
	"about.compass.off": "Off",
	"about.compass.on": "On",

	// AboutModal — Install card
	"about.install.heading": "Install as an app",
	"about.install.btn": "Install Púca",
	"about.install.iphone.platform": "iPhone · Safari",
	"about.install.iphone.s1": "Tap the Share button.",
	"about.install.iphone.s2": "Scroll to <strong>Add to Home Screen</strong>.",
	"about.install.iphone.s3": "Tap <strong>Add</strong>.",
	"about.install.android.platform": "Android · Chrome",
	"about.install.android.s1": "Tap the menu (⋮).",
	"about.install.android.s2":
		"Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.",
	"about.install.note": "For a better experience, install to your home screen.",

	"about.feedback.btn": "Send feedback",

	// AboutModal — footer
	"about.footer.line1":
		"Data from Irish Rail and the National Transport Authority.",
	"about.footer.line2": "Not affiliated with either.",

	// Error boundary
	"error.title": "Oops, Púca broke something",
	"error.body": "A little gremlin snuck into the code. Give it another go?",
	"error.btn": "Try again",

	// OnboardingTour
	"tour.aria": "Guided tour",
	"tour.skip": "Skip",
	"tour.back": "Back",
	"tour.next": "Next",
	"tour.gotit": "Got it",
	"tour.welcome.title": "Welcome to Púca",
	"tour.welcome.body":
		"A live map for Ireland's trains and buses, with routes, stops, arrivals, and favourites. Quick tour — takes 20 seconds.",
	"tour.mode.title": "Switch mode",
	"tour.mode.body": "Switch between Train, Bus, and Luas.",
	"tour.search.title": "Search",
	"tour.search.body":
		"Search trains between stations, or find buses by route, stop number, or stop name.",
	"tour.tap.title": "Tap a vehicle",
	"tour.tap.body":
		"Tap any vehicle for live details, delays, stops, and route context.",
	"tour.settings.title": "Settings & help",
	"tour.settings.body":
		"Change language, toggle compass, get install tips, or revisit this tour.",
	"tour.favs.title": "Save favourites",
	"tour.favs.body":
		"Star bus routes, bus stops, or train searches, then open them from here.",
	"tour.locate.title": "Locate me",
	"tour.locate.body":
		"Centre the map on your location to see nearby vehicles and stops. You're all set!",

	// InfoPanel
	"info.mode.train": "Train",
	"info.mode.bus": "Bus",
	"info.mode.luas": "Luas",
	"info.running.bus": "{n} buses running",
	"info.kip": "Púca's having a kip",
	"info.offhours.status": "Out of service",
	"info.updated": "Updated: {time}",
	"info.updated.justnow": "just now",
	"info.updated.seconds": "{n}s ago",
	"info.updated.empty": "Updated: —",
	"info.updated.timetable": "Timetable",
	"info.stop.noarrivals": "No upcoming buses",
	"luas.line.green": "Green Line",
	"luas.line.red": "Red Line",
	"luas.line.both": "Luas",

	// Map overlays
	"map.empty.trains.title": "No live train positions",
	"map.empty.trains.body":
		"Train position data is temporarily unavailable. Try again later.",

	// SearchPanel (train)
	"train.search.placeholder.from": "From station...",
	"train.search.placeholder.to": "To station...",
	"train.search.swap.title": "Swap stations",
	"train.search.btn.search": "Search",
	"train.search.btn.searching": "Searching...",
	"train.search.btn.clear": "Clear",
	"train.search.fab.aria": "Search",
	"train.search.results.found.one": "Found 1 train",
	"train.search.results.found.many": "Found {n} trains",
	"train.search.results.empty": "No active trains on this route",
	"train.search.station.empty": "No matching stations",
	"train.focus.direction": "To {station}",
	"train.focus.departsIn": "Departs in {n} min",
	"train.focus.departing": "Departing now",
	"train.status.running": "Running",
	"train.status.ready": "Ready",
	"train.status.unmapped": "No position",
	"train.status.scheduled": "Scheduled",
	"train.status.unconfirmed": "Departure unconfirmed",
	"train.search.departure.unconfirmed":
		"Departure time has passed. Check station announcements.",
	"train.toast.noLocation.title": "Live location unavailable",
	"train.toast.scheduled.body": "See the search result for the departure time.",
	"train.toast.unmapped.body": "This train is running.",

	// App — back-to-all-buses button
	"bus.back.all": "All buses",
	"bus.back.stops": "All stops",
	"train.back.all": "All trains",
	"luas.back.all": "All stops",
	"bus.map.view.live": "Buses",
	"bus.map.view.stops": "Stops",
	"bus.map.view.close": "Close map focus",
	"bus.map.view.focus": "Map focus",
	"bus.map.view.liveStatus": "Live",
	"bus.map.view.layers": "Map layers",
	"bus.map.stops.error": "Could not load bus stops",

	// BusSearchPanel
	"bus.search.placeholder.any": "Route or stop...",
	"bus.search.group.routes": "Routes",
	"bus.search.group.stops": "Stops",
	"bus.search.empty.any": "No matching routes or stops",
	"bus.search.fab.aria": "Search",
	"bus.search.going": "To {dest}",
	"bus.search.btn.change": "Change",
	"bus.search.loading.stop": "Loading stop…",
	"bus.search.arrivals.loading": "Loading…",
	"bus.search.arrivals.error": "Could not load arrivals",
	"bus.search.arrivals.empty": "No upcoming buses.",
	"bus.search.arrivals.unavailable":
		"Live arrival data is temporarily unavailable. Please check again shortly.",
	"bus.search.arrivals.checking": "Checking location…",
	"bus.search.arrivals.maybePassed": "May have passed",
	"bus.search.eta.due": "Due",
	"bus.search.eta.min": "{n} min",
	"bus.search.stops.away": "{n} stops away",
	"bus.search.toast.notonmap.title": "Not mapped yet",

	// LuasSearchPanel
	"luas.search.placeholder": "Luas stop...",
	"luas.search.empty": "No matching Luas stops",
	"luas.search.fab.aria": "Search Luas stops",
	"luas.search.btn.change": "Change",
	"luas.search.arrivals.loading": "Loading…",
	"luas.search.arrivals.error": "Could not load Luas arrivals",
	"luas.search.arrivals.empty": "No upcoming Luas trams.",
	"luas.search.eta.due": "Due",
	"luas.search.eta.min": "{n} min",

	// FavoritesModal
	"favs.dialog.aria": "Favorites",
	"favs.title": "Favorites",
	"favs.empty":
		"No favorites yet. Tap the star next to a bus direction, train search, bus stop, or Luas stop to save it.",
	"favs.section.buses": "Buses",
	"favs.section.stops": "Bus stops",
	"favs.section.luasStops": "Luas stops",
	"favs.section.trains": "Trains",
	"favs.section.moveUp.title": "Move up",
	"favs.section.moveDown.title": "Move down",
	"favs.section.moveUp.aria": "Move {name} section up",
	"favs.section.moveDown.aria": "Move {name} section down",
	"favs.section.edit": "Edit",
	"favs.section.edit.done": "Done",
	"favs.remove.title": "Remove",
	"favs.remove.confirm": "Remove",
	"favs.remove.cancel": "Cancel",
	"favs.remove.bus.aria": "Remove {name} from favorites",
	"favs.remove.bus.confirm.aria": "Confirm removing {name} from favorites",
	"favs.remove.stop.aria": "Remove {name} from favorites",
	"favs.remove.stop.confirm.aria": "Confirm removing {name} from favorites",
	"favs.remove.luasStop.aria": "Remove {name} from favorites",
	"favs.remove.luasStop.confirm.aria": "Confirm removing {name} from favorites",
	"favs.remove.train.aria": "Remove {from} to {to} from favorites",
	"favs.remove.train.confirm.aria":
		"Confirm removing {from} to {to} from favorites",

	// App-level toasts
	"toast.location.off.title": "Location is off",
	"toast.location.off.body": "Enable it in your device settings",
	"toast.location.unavailable.title": "Location unavailable",
	"toast.location.unavailable.body": "Try again in a moment",
	"toast.location.timeout.title": "Timed out",
	"toast.location.timeout.body": "Try again",
	"toast.location.unknown.title": "Couldn't get your location",
	"toast.location.lowAccuracy.title": "Location accuracy is low",
	"toast.location.lowAccuracy.body":
		"Wait a moment or enable precise location.",
	"toast.fav.full": "Favorites full ({max} max). Remove one first.",

	// FAB buttons
	"fab.locate.aria": "Locate me",
	"fab.favs.aria": "Favorites",
	"fab.about.aria": "About Púca",
	"alerts.title": "Service alerts",
	"alerts.updated": "Last updated",
	"alerts.unread": "Service alerts, unread notices",
	"alerts.empty": "No service alerts.",
	"alerts.loading": "Loading service alerts…",
	"alerts.error": "Service alerts are temporarily unavailable.",
	"alerts.filter.all": "All",
	"alerts.filter.general": "General",
	"alerts.filter.mode": "Transport mode",
	"alerts.filter.empty": "No alerts match these filters.",
	"alerts.relevant": "Matches your selection",
	"alerts.period": "Notice period · {date}",
	"alerts.details.source": "Open official notice",
	"alerts.region.dublin": "Dublin area",
	"alerts.region.cork": "Cork area",
	"alerts.region.galway": "Galway area",
	"alerts.region.limerick": "Limerick area",
	"alerts.region.waterford": "Waterford area",
	"alerts.region.kilkenny": "Kilkenny area",
	"alerts.region.ennis": "Ennis area",
	"alerts.region.drogheda": "Drogheda area",
	"alerts.region.sligo": "Sligo area",
	"alerts.region.athlone": "Athlone area",

	// Popup — shared status (train + bus)
	"popup.status.ontime": "On time",
	"popup.status.early.one": "On time (1 min early)",
	"popup.status.early.many": "On time ({n} mins early)",
	"popup.status.late.one": "1 min late",
	"popup.status.late.many": "{n} mins late",

	// Popup — train
	"popup.train.status.notrunning": "Not yet running",
	"popup.train.status.terminated": "Terminated",
	"popup.train.status.running": "Running",
	"popup.train.loading": "Loading stops…",
	"popup.train.error": "Could not load movement data.",
	"popup.train.col.station": "Station",
	"popup.train.col.type": "Note",
	"popup.train.col.arr": "Arr",
	"popup.train.col.dep": "Dep",
	"popup.train.stoptype.O": "Origin",
	"popup.train.stoptype.T": "Terminus",
	"popup.train.stoptype.C": "Current",
	"popup.train.stoptype.N": "Next",
	"popup.train.stoptype.S": "Stop",
	"popup.train.stoptype.D": "Destination",
	"popup.train.stoptype.P": "Passes",
	"popup.train.stoptype.PC": "Passing",

	// Popup — bus
	"popup.bus.loading": "Loading stops…",
	"popup.bus.empty": "No upcoming stop data available.",
	"popup.bus.showall": "Show all {route}",
	"popup.bus.vehicle": "Vehicle {label}",
	"popup.bus.stale.title": "Púca ran off with this bus",
	"popup.bus.stale.body": "Heh heh, times below may be off.",
	"popup.bus.col.num": "#",
	"popup.bus.col.stop": "Stop",
	"popup.bus.col.sched": "Sched",
	"popup.bus.col.exp": "Exp",
	"popup.bus.skipped": "Skipped",
	"release.title": "What’s new",
	"release.history": "Earlier updates",
	"release.dismiss": "Got it",
	"release.feature": "NEW ON YOUR MAP",
	"release.preview": "A peek at your stop list · example",
	"release.stop.skipped": "Skipped stop",
	"release.stop.next": "Next served stop",

	// Offline
	"offline.banner": "Offline — showing cached data",
	"bus.realtime.unavailable":
		"Live bus data is temporarily unavailable. Please check again shortly.",
	"bus.realtime.routeMismatch":
		"Some live bus locations may be missing. Please check again shortly.",
} as const;

type Key = keyof typeof EN;

const ZH: Record<Key, string> = {
	"halloween.archive.cutTicket": "开始捉鬼，剪开车票",
	"halloween.archive.playSound": "播放{character}的声音",
	"halloween.archive.tapSound": "点我听声音",
	"halloween.archive.label": "往期活动",
	"halloween.archive.title": "Púca 出来捣蛋啦",
	"halloween.archive.ended": "已结束",
	"halloween.archive.intro":
		"活动已经结束，小伙伴和车票都留在这里。左右滑动，重温这段旅程。",
	"halloween.archive.cards": "万圣节纪念卡片",
	"halloween.archive.ticket": "万圣节纪念车票",
	"halloween.archive.ticketAlt":
		"2026 年 10 月 26 日至 31 日万圣节活动原版车票。南瓜巴士、蝙蝠和女巫曾来到地图，并带来角色音效和火车汽笛。活动已结束，点击车票按钮可重播原来的剪票动画。",
	"halloween.archive.pumpkin": "南瓜巴士",
	"halloween.archive.bat": "小蝙蝠",
	"halloween.archive.witch": "女巫",
	"halloween.archive.train": "小火车",
	"halloween.archive.puca": "变装的 Púca",
	"halloween.archive.sleeping": "睡着的 Púca",
	"halloween.archive.previous": "上一张卡片",
	"halloween.archive.next": "下一张卡片",

	// AboutModal — chrome
	"about.dialog.aria": "关于 Púca",
	"christmas.title": "Púca 接管圣诞节啦！",
	"christmas.ticket": "圣诞纪念车票",
	"christmas.cards": "圣诞纪念卡片",
	"christmas.ticketAlt":
		"Púca 和驯鹿飞过飘雪的都柏林街道。快来帮 Púca 送礼物吧！",
	"christmas.cutTicket": "剪开车票",
	"christmas.gift-bus": "礼物巴士",
	"christmas.reindeer": "小驯鹿",
	"christmas.sleigh": "Púca 的雪橇",
	"christmas.gingerbread": "奔跑的姜饼人",
	"christmas.snowman": "滑冰雪人",
	"christmas.train": "圣诞小火车",
	"christmas.sleeping": "睡着的圣诞 Púca",
	"about.close": "关闭",
	"about.info.btn.aria": "关于 {label}",

	// AboutModal — hero
	"about.hero.subline": "爱尔兰民间传说",
	"about.hero.tag":
		"Púca 是爱尔兰民间传说中的变形精灵，常在夜色降临后游荡于爱尔兰的道路 —— 有时为疲惫的旅人指路回家，有时却为消遣引人误入歧途。这张地图实时追踪它的现代亲戚 —— 在岛上来回穿梭的列车与公交。",

	// AboutModal — tour button
	"about.tour.btn": "查看引导",

	"about.share.btn": "分享 Púca",
	"about.share.copied": "已复制",
	"about.donate.btn": "请 Púca 吃颗糖",
	"about.source.btn": "查看源码",

	// AboutModal — Language setting
	"about.lang.label": "语言",

	// AboutModal — Compass setting
	"about.compass.label": "指南针",
	"about.compass.info":
		"在地图上显示你面朝的方向。默认关闭；如果设备每次都弹权限提醒，建议保持关闭。",
	"about.compass.off": "关",
	"about.compass.on": "开",

	// AboutModal — Install card
	"about.install.heading": "安装为应用",
	"about.install.btn": "安装 Púca",
	"about.install.iphone.platform": "iPhone · Safari",
	"about.install.iphone.s1": "点击分享按钮。",
	"about.install.iphone.s2": "滚动至<strong>添加到主屏幕</strong>。",
	"about.install.iphone.s3": "点击<strong>添加</strong>。",
	"about.install.android.platform": "Android · Chrome",
	"about.install.android.s1": "点击菜单（⋮）。",
	"about.install.android.s2":
		"点击<strong>安装应用</strong>或<strong>添加到主屏幕</strong>。",
	"about.install.note": "为了更好的体验，建议添加到主屏幕。",

	"about.feedback.btn": "发送反馈",

	// AboutModal — footer
	"about.footer.line1":
		"数据来源：Irish Rail 与 National Transport Authority。",
	"about.footer.line2": "本应用与两者均无关联。",

	// Error boundary
	"error.title": "糟糕，Púca 出了点问题",
	"error.body": "代码里溜进了一只小精灵。再试一次？",
	"error.btn": "再试一次",

	// OnboardingTour
	"tour.aria": "引导教程",
	"tour.skip": "跳过",
	"tour.back": "上一步",
	"tour.next": "下一步",
	"tour.gotit": "完成",
	"tour.welcome.title": "欢迎使用 Púca",
	"tour.welcome.body":
		"爱尔兰列车与公交实时地图，支持线路、站点、到站与收藏。快速引导，20 秒搞定。",
	"tour.mode.title": "切换模式",
	"tour.mode.body": "在列车、公交和电车间切换。",
	"tour.search.title": "搜索",
	"tour.search.body": "查找两站之间的列车，或按线路、站号、站名搜索公交。",
	"tour.tap.title": "点击车辆",
	"tour.tap.body": "点击任意车辆，查看实时详情、延误、停靠站与线路信息。",
	"tour.settings.title": "设置与帮助",
	"tour.settings.body": "切换语言、开关指南针，查看安装提示，或重温引导。",
	"tour.favs.title": "保存收藏",
	"tour.favs.body": "收藏公交线路、公交站或列车搜索，下次可从这里直接打开。",
	"tour.locate.title": "定位我",
	"tour.locate.body":
		"将地图定位到你的位置，查看附近车辆和站点。一切准备就绪！",

	// InfoPanel
	"info.mode.train": "列车",
	"info.mode.bus": "公交",
	"info.mode.luas": "电车",
	"info.running.bus": "{n} 辆公交运行中",
	"info.kip": "Púca 在打盹",
	"info.offhours.status": "非营运",
	"info.updated": "更新于 {time}",
	"info.updated.justnow": "刚刚",
	"info.updated.seconds": "{n} 秒前",
	"info.updated.empty": "更新于 —",
	"info.updated.timetable": "时刻表",
	"info.stop.noarrivals": "暂无即将到站的公交",
	"luas.line.green": "绿线",
	"luas.line.red": "红线",
	"luas.line.both": "电车",

	// Map overlays
	"map.empty.trains.title": "暂无实时列车位置",
	"map.empty.trains.body": "列车位置数据暂时不可用，请稍后再试。",

	// SearchPanel (train)
	"train.search.placeholder.from": "出发站...",
	"train.search.placeholder.to": "到达站...",
	"train.search.swap.title": "交换站点",
	"train.search.btn.search": "搜索",
	"train.search.btn.searching": "搜索中...",
	"train.search.btn.clear": "清除",
	"train.search.fab.aria": "搜索",
	"train.search.results.found.one": "找到 1 班列车",
	"train.search.results.found.many": "找到 {n} 班列车",
	"train.search.results.empty": "该线路暂无运行中的列车",
	"train.search.station.empty": "未找到匹配站点",
	"train.focus.direction": "开往 {station}",
	"train.focus.departsIn": "{n} 分钟后发车",
	"train.focus.departing": "即将发车",
	"train.status.running": "运行中",
	"train.status.ready": "待发",
	"train.status.unmapped": "暂无定位",
	"train.status.scheduled": "尚未运行",
	"train.status.unconfirmed": "发车未确认",
	"train.search.departure.unconfirmed": "已过发车时间，请留意车站公告。",
	"train.toast.noLocation.title": "这班车暂无实时位置",
	"train.toast.scheduled.body": "请参考搜索结果里的发车时间。",
	"train.toast.unmapped.body": "这班车正在运行。",

	// App — back-to-all-buses button
	"bus.back.all": "全部公交",
	"bus.back.stops": "全部站点",
	"train.back.all": "全部列车",
	"luas.back.all": "全部站点",
	"bus.map.view.live": "公交车",
	"bus.map.view.stops": "站点",
	"bus.map.view.close": "关闭地图焦点",
	"bus.map.view.focus": "地图焦点",
	"bus.map.view.liveStatus": "实时",
	"bus.map.view.layers": "地图图层",
	"bus.map.stops.error": "无法加载公交站点",

	// BusSearchPanel
	"bus.search.placeholder.any": "线路或站点...",
	"bus.search.group.routes": "线路",
	"bus.search.group.stops": "站点",
	"bus.search.empty.any": "未找到匹配线路或站点",
	"bus.search.fab.aria": "搜索",
	"bus.search.going": "终到 {dest}",
	"bus.search.btn.change": "更改",
	"bus.search.loading.stop": "加载站点…",
	"bus.search.arrivals.loading": "加载中…",
	"bus.search.arrivals.error": "无法加载到站信息",
	"bus.search.arrivals.empty": "暂无即将到站的公交。",
	"bus.search.arrivals.unavailable": "实时到站信息暂时不可用，请稍后再来查看。",
	"bus.search.arrivals.checking": "正在确认位置…",
	"bus.search.arrivals.maybePassed": "可能已过站",
	"bus.search.eta.due": "即将到站",
	"bus.search.eta.min": "{n} 分钟",
	"bus.search.stops.away": "还有 {n} 站",
	"bus.search.toast.notonmap.title": "暂未上图",

	// LuasSearchPanel
	"luas.search.placeholder": "电车站...",
	"luas.search.empty": "未找到匹配电车站",
	"luas.search.fab.aria": "搜索电车站",
	"luas.search.btn.change": "更改",
	"luas.search.arrivals.loading": "加载中…",
	"luas.search.arrivals.error": "无法加载电车到站信息",
	"luas.search.arrivals.empty": "暂无即将到站的电车。",
	"luas.search.eta.due": "即将到站",
	"luas.search.eta.min": "{n} 分钟",

	// FavoritesModal
	"favs.dialog.aria": "收藏",
	"favs.title": "收藏",
	"favs.empty":
		"还没有收藏。点击公交方向、列车搜索、公交站或电车站旁的星标即可保存。",
	"favs.section.buses": "公交",
	"favs.section.stops": "公交站",
	"favs.section.luasStops": "电车站",
	"favs.section.trains": "列车",
	"favs.section.moveUp.title": "上移",
	"favs.section.moveDown.title": "下移",
	"favs.section.moveUp.aria": "上移{name}模块",
	"favs.section.moveDown.aria": "下移{name}模块",
	"favs.section.edit": "编辑",
	"favs.section.edit.done": "完成",
	"favs.remove.title": "移除",
	"favs.remove.confirm": "移除",
	"favs.remove.cancel": "取消",
	"favs.remove.bus.aria": "从收藏中移除 {name}",
	"favs.remove.bus.confirm.aria": "确认从收藏中移除 {name}",
	"favs.remove.stop.aria": "从收藏中移除 {name}",
	"favs.remove.stop.confirm.aria": "确认从收藏中移除 {name}",
	"favs.remove.luasStop.aria": "从收藏中移除 {name}",
	"favs.remove.luasStop.confirm.aria": "确认从收藏中移除 {name}",
	"favs.remove.train.aria": "从收藏中移除 {from} 到 {to}",
	"favs.remove.train.confirm.aria": "确认从收藏中移除 {from} 到 {to}",

	// App-level toasts
	"toast.location.off.title": "定位已关闭",
	"toast.location.off.body": "请在设备设置中开启",
	"toast.location.unavailable.title": "无法获取定位",
	"toast.location.unavailable.body": "请稍后再试",
	"toast.location.timeout.title": "请求超时",
	"toast.location.timeout.body": "请重试",
	"toast.location.unknown.title": "无法获取你的位置",
	"toast.location.lowAccuracy.title": "定位精度较低",
	"toast.location.lowAccuracy.body": "请稍等片刻，或开启精确定位。",
	"toast.fav.full": "收藏已满（最多 {max} 个）。请先移除一个。",

	// FAB buttons
	"fab.locate.aria": "定位我",
	"fab.favs.aria": "收藏",
	"fab.about.aria": "关于 Púca",
	"alerts.title": "服务公告",
	"alerts.updated": "更新于",
	"alerts.unread": "服务公告，有未读通知",
	"alerts.empty": "暂无服务公告。",
	"alerts.loading": "正在加载服务公告…",
	"alerts.error": "暂时无法获取服务公告。",
	"alerts.filter.all": "全部",
	"alerts.filter.general": "通用",
	"alerts.filter.mode": "交通方式",
	"alerts.filter.empty": "没有符合筛选条件的公告。",
	"alerts.relevant": "与当前选择相关",
	"alerts.period": "公告展示期 · {date}",
	"alerts.details.source": "打开官方公告",
	"alerts.region.dublin": "都柏林地区",
	"alerts.region.cork": "科克地区",
	"alerts.region.galway": "戈尔韦地区",
	"alerts.region.limerick": "利默里克地区",
	"alerts.region.waterford": "沃特福德地区",
	"alerts.region.kilkenny": "基尔肯尼地区",
	"alerts.region.ennis": "恩尼斯地区",
	"alerts.region.drogheda": "德罗赫达地区",
	"alerts.region.sligo": "斯莱戈地区",
	"alerts.region.athlone": "阿斯隆地区",

	// Popup — shared status (train + bus)
	"popup.status.ontime": "准点",
	"popup.status.early.one": "准点（早 1 分钟）",
	"popup.status.early.many": "准点（早 {n} 分钟）",
	"popup.status.late.one": "晚 1 分钟",
	"popup.status.late.many": "晚 {n} 分钟",

	// Popup — train
	"popup.train.status.notrunning": "尚未发车",
	"popup.train.status.terminated": "已终止",
	"popup.train.status.running": "运行中",
	"popup.train.loading": "加载站点…",
	"popup.train.error": "无法加载车次数据。",
	"popup.train.col.station": "车站",
	"popup.train.col.type": "备注",
	"popup.train.col.arr": "到站",
	"popup.train.col.dep": "发车",
	"popup.train.stoptype.O": "起点",
	"popup.train.stoptype.T": "终点",
	"popup.train.stoptype.C": "当前",
	"popup.train.stoptype.N": "下站",
	"popup.train.stoptype.S": "经停",
	"popup.train.stoptype.D": "终到",
	"popup.train.stoptype.P": "通过不停",
	"popup.train.stoptype.PC": "正在通过",

	// Popup — bus
	"popup.bus.loading": "加载站点…",
	"popup.bus.empty": "暂无即将到站的数据。",
	"popup.bus.showall": "显示全部 {route}",
	"popup.bus.vehicle": "车辆 {label}",
	"popup.bus.stale.title": "Púca 把这辆公交开跑了",
	"popup.bus.stale.body": "嘿嘿，下面的时间可能不准。",
	"popup.bus.col.num": "#",
	"popup.bus.col.stop": "站点",
	"popup.bus.col.sched": "计划",
	"popup.bus.col.exp": "预计",
	"popup.bus.skipped": "不停靠",
	"release.title": "更新内容",
	"release.history": "历史更新",
	"release.dismiss": "知道了",
	"release.feature": "地图新发现",
	"release.preview": "站点列表会这样显示 · 示例",
	"release.stop.skipped": "不停靠的站点",
	"release.stop.next": "下一停靠站",

	// Offline
	"offline.banner": "离线 — 显示缓存数据",
	"bus.realtime.unavailable": "实时公交数据暂时不可用，请稍后再来查看。",
	"bus.realtime.routeMismatch":
		"部分实时公交位置可能暂时缺失，请稍后再来查看。",
};

const STRINGS: Record<Locale, Record<Key, string>> = { en: EN, zh: ZH };

export function t(key: Key, params?: Record<string, string | number>): string {
	let s: string = STRINGS[currentLocale][key] ?? STRINGS.en[key] ?? key;
	if (params) {
		for (const [k, v] of Object.entries(params)) {
			s = s.split(`{${k}}`).join(String(v));
		}
	}
	return s;
}

export function useLocale(): {
	locale: Locale;
	setLocale: (l: Locale) => void;
	t: typeof t;
} {
	const [, force] = useReducer((x: number) => x + 1, 0);
	useEffect(() => {
		const sub = () => force(0);
		subscribers.add(sub);
		return () => {
			subscribers.delete(sub);
		};
	}, []);
	return { locale: currentLocale, setLocale, t };
}
