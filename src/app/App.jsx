"use client";
import {activeSmoke} from "../lib/lineups.js";
import {prepareSeries} from "../lib/preparation.js";
import {Lab, ContextStats, Preparation, Review, HalfReport, MapMoment} from "./Review";
import {TacticalDesk, PlayerStyle, FlowLine, MovementChart} from "./MatchDesk";
import {scouting,period} from "../lib/scouting.js";
import {effect,weaponFrame,priorClutches} from "../lib/broadcast.js";
import { createPortal } from "react-dom";
import { roundStats } from "../lib/roundStats.js";
import { clearLine, location } from "../lib/navigation.js";
import { Component, createContext, useContext, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  AlertTriangle,
  Bomb,
  Maximize,
  Skull,
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  Clock3,
  Crosshair,
  Download,
  FileUp,
  Filter,
  Flame,
  Cloud,
  History,
  House,
  Play,
  Plus,
  Save,
  Search,
  Shield,
  Sparkles,
  Sword,
  Target,
  Trash2,
  Trophy,
  Upload,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  STORAGE_KEY,
  MAP_POOL,
  REGIONS,
  ROLES,
  MATCH_FORMATS,
  SPEED_OPTIONS,
  MAP_CONFIGS,
  EVENT_TYPES,
  TOURNAMENT_STAGES,
  clamp,
  compositeRating,
  createBlankCoach,
  createBlankPlayer,
  createBlankTeam,
  createInitialAppData,
  deepClone,
  deriveBannedMaps,
  formatMoney,
  getCompositeColor,
  getMapPriority,
  getMapModifier,
  getRatingColor,
  getTeamStrength,
  normalizeTeam,
  createMatchFromSetup,
  startMatch,
  stepMatch,
  simulateEntireMatch,
  buildHistoryEntry,
  buildResultsData,
} from "@/lib/simulation";
import { Observer, MapBreak, BroadcastIntro, palettes } from "./Observer";
import { buildMovement, positionAt } from "../lib/movement.js";
import { streamTime, streamPlan, streamState, duelCamera, directorPlan } from "../lib/stream.js";
import { RADAR_ASSETS } from "../lib/radarData.js";
import { spawnInRadarRegion, buildRadarMarkers, getRadarViewBox, normalizeRadarLookupKey, resolveRadarZoneLabel, resolveRadarPosition, isRadarPointInRegion } from "../lib/radar.js";
import {archiveCache} from "../lib/archiveCache.js";
import { createArchiveSync, restorePendingHistory, OUTBOX_KEY } from "../lib/archiveSync.js";
import { validateImport } from "../lib/historyValidation.js";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  aggregateMapStats,
  aggregatePlayerStats,
  aggregateTeamStats,
  aggregateTournamentStats,
  buildArchiveOptions,
  buildArchiveOverview,
  createArchiveFilters,
  filterArchiveEntries,
  normalizeHistoryEntry,
  normalizeResultsDataShape,
  sanitizeMatchHistoryEntries,
} from "@/lib/archiveStats";

import {WeaponIcon,Grenades,Spectator} from "./Arena.jsx";
import {reelMs,studioMs} from "../lib/studio.js";
import {crowdBed,crowdCue,playCrowd,silenceArena} from "../lib/arena.js";
import League from "./League.jsx";
import { slimEntryForSync } from "@/lib/archivePayload.js";

const LOCAL_PREVIEW = process.env.NEXT_PUBLIC_CS2_LOCAL_ONLY === "1";

const NAV_ITEMS = [
  { id: "home", label: "Home", icon: House },
  { id: "teams", label: "Teams", icon: Users },
  { id: "match-setup", label: "Match Setup", icon: Sword },
  { id: "live", label: "Live Match", icon: Crosshair },
  { id: "results", label: "Results", icon: Trophy },
  { id: "league",label:"Tournaments",icon:Trophy },
  { id: "history", label: "History", icon: History },
  { id: "stats", label: "Stats", icon: BarChart3 },
];

const LanguageContext = createContext(null);

const COPY = {
  en: {
    nav_league:"Tournaments",
    nav_home: "Home",
    nav_teams: "Teams",
    nav_match_setup: "Match Setup",
    nav_live: "Live Match",
    nav_results: "Results",
    nav_history: "History",
    nav_stats: "Stats",
    app_title: "CS2 Pro Match Simulator",
    app_tagline: "Dark server room. Full series control.",
    language: "Language",
    last_saved: "Last saved",
    not_saved: "Not saved yet",
    export_all_data: "Export All Data",
    import_data: "Import Data",
    dashboard: "Dashboard",
    quick_start: "Quick Start",
    top_teams: "Top Teams",
    recent_results: "Recent Results",
    open_team_manager: "Open Team Manager",
    open_history: "Open History",
    team_manager: "Team Manager",
    new_team: "New Team",
    save_team: "Save Team",
    delete_team: "Delete",
    match_setup: "Match Setup",
    start_veto: "Start Veto",
    series_rules: "Series Rules",
    checklist: "Checklist",
    veto_screen: "Veto Screen",
    series_order: "Series Order",
    round_history: "Round History",
    live_match: "Live Match",
    round_hud: "Round HUD",
    live_feed: "Live Feed",
    economy_graph: "Economy Graph",
    series_results: "Series Results",
    highlights: "Highlights",
    map_breakdown: "Map Breakdown",
    full_player_stats: "Full Player Stats",
    history: "History",
    clear_history: "Clear History",
    filter_by_team: "Filter by team",
    combined: "Combined",
    by_team: "By Team",
    player: "Player",
    team: "Team",
    rating: "Rating",
    open_team_manager_short: "Open Team Manager",
  },
  ru: {
    nav_league:"Турниры",
    nav_home: "Главная",
    nav_teams: "Команды",
    nav_match_setup: "Настройка матча",
    nav_live: "Live матч",
    nav_results: "Результаты",
    nav_history: "История",
    app_title: "CS2 Pro Match Simulator",
    app_tagline: "Темная серверная. Полный контроль серии.",
    language: "Язык",
    last_saved: "Последнее сохранение",
    not_saved: "Еще не сохранено",
    export_all_data: "Экспортировать все данные",
    import_data: "Импортировать данные",
    dashboard: "Дашборд",
    quick_start: "Быстрый старт",
    top_teams: "Топ команд",
    recent_results: "Последние результаты",
    open_team_manager: "Открыть менеджер команд",
    open_history: "Открыть историю",
    team_manager: "Менеджер команд",
    new_team: "Новая команда",
    save_team: "Сохранить команду",
    delete_team: "Удалить",
    match_setup: "Настройка матча",
    start_veto: "Начать veto",
    series_rules: "Правила серии",
    checklist: "Чеклист",
    veto_screen: "Экран veto",
    series_order: "Порядок карт",
    round_history: "История раундов",
    live_match: "Live матч",
    round_hud: "HUD раунда",
    live_feed: "Live лента",
    economy_graph: "График экономики",
    series_results: "Итоги серии",
    highlights: "Хайлайты",
    map_breakdown: "Разбор карт",
    full_player_stats: "Полная статистика игроков",
    history: "История",
    clear_history: "Очистить историю",
    filter_by_team: "Фильтр по команде",
    combined: "Все вместе",
    by_team: "По командам",
    player: "Игрок",
    team: "Команда",
    rating: "Рейтинг",
    open_team_manager_short: "Менеджер команд",
  },
};

const COPY_RU = { ...COPY.ru, nav_stats: "Статистика", nav_live: "В эфире", app_tagline: "Каждый раунд имеет значение" };



function useI18n() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error("LanguageContext is missing");
  }
  return context;
}

function defaultSetup(teams) {
  return {
    teamAId: teams[0]?.id ?? "",
    teamBId: teams[1]?.id ?? teams[0]?.id ?? "",
    format: "BO3",
    speed: "live",
    streamMinutes: 10, streamPalette:"classic", streamIntro:true, singleMap: "", reserveFor: "",
    showDetailedLogs: true,
    tournamentName: "Custom Event",
    stage: "Group Stage",
    eventType: "Online",
    matchDate: new Date().toISOString().slice(0, 10),
  };
}

const SNAPSHOT_VERSION = 3;
const VALID_SITE_MODES = new Set([null, "desktop", "mobile"]);
const VALID_LIVE_LAYOUT_MODES = new Set(["broadcast", "overlay", "coach", "phone", "stream"]);
const VALID_PRESENTATION_MODES = new Set(["semi", "live"]);

function sanitizeMatchHistory(entries) {
  return sanitizeMatchHistoryEntries(entries);
}

function sanitizeMatchSetup(setup, teams) {
  const base = defaultSetup(teams);
  if (!setup || typeof setup !== "object") {
    return base;
  }

  const teamAId = teams.some((team) => team.id === setup.teamAId) ? setup.teamAId : base.teamAId;
  const teamBId =
    teams.some((team) => team.id === setup.teamBId && team.id !== teamAId)
      ? setup.teamBId
      : teams.find((team) => team.id !== teamAId)?.id ?? base.teamBId;

  return {
    teamAId,
    teamBId,
    format: MATCH_FORMATS.includes(setup.format) ? setup.format : base.format,
    streamMinutes: [5,10,15,20].includes(setup.streamMinutes) ? setup.streamMinutes : 10,
    streamIntro: setup.streamIntro!==false,
    streamPalette: ["mint","violet"].includes(setup.streamPalette)?setup.streamPalette:"classic",
    singleMap: [...MAP_POOL,"Overpass"].includes(setup.singleMap) ? setup.singleMap : "",
    reserveFor: MAP_POOL.includes(setup.reserveFor) ? setup.reserveFor : "",
    speed: SPEED_OPTIONS.some((option) => option.id === setup.speed) ? setup.speed : base.speed,
    showDetailedLogs:
      typeof setup.showDetailedLogs === "boolean" ? setup.showDetailedLogs : base.showDetailedLogs,
    tournamentName: typeof setup.tournamentName === "string" && setup.tournamentName.trim() ? setup.tournamentName : base.tournamentName,
    stage: TOURNAMENT_STAGES.includes(setup.stage) ? setup.stage : base.stage,
    eventType: EVENT_TYPES.includes(setup.eventType) ? setup.eventType : base.eventType,
    matchDate: typeof setup.matchDate === "string" && setup.matchDate ? setup.matchDate : base.matchDate,
  };
}


function recoverResultsData(currentMatch, resultsData) {
  if (resultsData) {
    return normalizeResultsDataShape(resultsData);
  }

  if (currentMatch?.status === "finished") {
    return normalizeResultsDataShape(currentMatch.results ?? buildResultsData(currentMatch));
  }

  return null;
}

function isRenderableMatch(match) {
  return Boolean(
    match &&
      typeof match === "object" &&
      Array.isArray(match.maps) &&
      match.maps.length &&
      match.teamA &&
      match.teamB &&
      typeof match.status === "string"
  );
}

function isRenderableResultsData(resultsData) {
  return Boolean(
    resultsData &&
      typeof resultsData === "object" &&
      Array.isArray(resultsData.maps) &&
      resultsData.maps.length &&
      Array.isArray(resultsData.players) &&
      resultsData.teamA &&
      resultsData.teamB
  );
}

function sanitizeRestoredSession(snapshotState) {
  const restoredMatch = isRenderableMatch(snapshotState?.currentMatch) ? snapshotState.currentMatch : null;
  const restoredResultsCandidate = recoverResultsData(restoredMatch, snapshotState?.resultsData ?? null);
  const restoredResults = isRenderableResultsData(restoredResultsCandidate) ? restoredResultsCandidate : null;
  const currentMatch = restoredMatch?.status === "finished" ? null : restoredMatch;
  let activeView = snapshotState?.activeView ?? "home";

  if ((activeView === "live" || activeView === "veto") && !currentMatch) {
    activeView = restoredResults ? "results" : activeView === "veto" ? "match-setup" : "home";
  }

  if (activeView === "results" && !restoredResults) {
    activeView = currentMatch ? (currentMatch.status === "veto" ? "veto" : "live") : "home";
  }

  if (activeView === "live" && currentMatch?.status === "veto") {
    activeView = "veto";
  }

  if (activeView === "veto" && currentMatch?.status === "live") {
    activeView = "live";
  }

  return {
    activeView,
    currentMatch,
    resultsData: restoredResults,
  };
}

function loadStoredSnapshot() {
  const fallback = createInitialAppData();
  const baseState = {
    teams: fallback.teams,
    matchHistory: typeof window === "undefined" ? fallback.matchHistory : restorePendingHistory(fallback.matchHistory, window.localStorage),
    activeView: "home",
    selectedTeamId: fallback.teams[0]?.id ?? null,
    currentMatch: null,
    resultsData: null,
  };

  if (typeof window === "undefined") {
    return {
      state: baseState,
      setup: defaultSetup(fallback.teams),
      lastSavedAt: null,
      language: "en",
      siteMode: null,
      liveLayoutMode: "broadcast",
      livePresentationMode: "semi",
      livePlaybackRate: 1.25,
      soundDesignEnabled: false,
    };
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        state: baseState,
        setup: defaultSetup(fallback.teams),
        lastSavedAt: null,
        language: "en",
        siteMode: null,
        liveLayoutMode: "broadcast",
        livePresentationMode: "semi",
        livePlaybackRate: 1.25,
        soundDesignEnabled: false,
      };
    }

    const parsed = JSON.parse(raw);
    const parsedVersion = Number(parsed.snapshotVersion ?? 0);
    const storedTeams = (Array.isArray(parsed.state?.teams) ? parsed.state.teams : parsed.teams ?? fallback.teams).map(normalizeTeam);
    const teams = storedTeams;
    const matchHistory = sanitizeMatchHistory(restorePendingHistory(parsed.state?.matchHistory ?? parsed.matchHistory ?? [], window.localStorage));
    const restoredSession =
      parsedVersion >= SNAPSHOT_VERSION ? sanitizeRestoredSession(parsed.state ?? {}) : sanitizeRestoredSession({});
    const siteMode = VALID_SITE_MODES.has(parsed.siteMode ?? null) ? parsed.siteMode ?? null : null;
    const liveLayoutMode = VALID_LIVE_LAYOUT_MODES.has(parsed.liveLayoutMode) ? parsed.liveLayoutMode : "broadcast";
    const livePresentationMode = VALID_PRESENTATION_MODES.has(parsed.livePresentationMode) ? parsed.livePresentationMode : "semi";
    const livePlaybackRate =
      Number.isFinite(parsed.livePlaybackRate) && parsed.livePlaybackRate >= 0.35 && parsed.livePlaybackRate <= 2.5
        ? parsed.livePlaybackRate
        : 1.25;
    return {
      state: {
        teams,
        matchHistory,
        activeView: restoredSession.activeView,
        selectedTeamId:
          teams.some((team) => team.id === parsed.state?.selectedTeamId)
            ? parsed.state?.selectedTeamId
            : teams[0]?.id ?? null,
        // Never resume an in-progress match across reloads. The Instant-mode
        // effect would otherwise re-fire on every page load and create
        // duplicate matches (same teams, new random id, new random result).
        currentMatch: null,
        resultsData: restoredSession.resultsData,
      },
      setup: sanitizeMatchSetup(parsed.matchSetup, teams),
      lastSavedAt: parsed.lastSavedAt ?? null,
      language: parsed.language === "ru" ? "ru" : "en",
      siteMode,
      liveLayoutMode,
      livePresentationMode,
      livePlaybackRate,
      soundDesignEnabled: parsed.soundDesignEnabled ?? false,
    };
  } catch {
    // Block automatic writes until the user explicitly resets the unreadable snapshot.
    return {
      restoreFailed: true,
      state: baseState,
      setup: defaultSetup(fallback.teams),
      lastSavedAt: null,
      language: "en",
      siteMode: null,
      liveLayoutMode: "broadcast",
      livePresentationMode: "semi",
      livePlaybackRate: 1.25,
      soundDesignEnabled: false,
    };
  }
}

function mergeImportedTeams(existingTeams, importedTeams) {
  const map = new Map(
    existingTeams.map((team) => [`${team.name.toLowerCase()}::${team.tag.toLowerCase()}`, team])
  );

  importedTeams.map(normalizeTeam).forEach((team) => {
    map.set(`${team.name.toLowerCase()}::${team.tag.toLowerCase()}`, team);
  });

  return [...map.values()].sort((left, right) => left.name.localeCompare(right.name));
}

function appReducer(state, action) {
  switch (action.type) {
    case "NAVIGATE":
      return { ...state, activeView: action.payload };
    case "ADD_VRS": return {...state,teams:[...state.teams,...action.payload]};
    case "SELECT_TEAM":
      return { ...state, selectedTeamId: action.payload, activeView: "teams" };
    case "UPSERT_TEAM": {
      const nextTeam = normalizeTeam(action.payload);
      const existingIndex = state.teams.findIndex((team) => team.id === nextTeam.id);
      const nextTeams =
        existingIndex === -1
          ? [...state.teams, nextTeam]
          : state.teams.map((team) => (team.id === nextTeam.id ? nextTeam : team));
      nextTeams.sort((left, right) => left.name.localeCompare(right.name));
      return {
        ...state,
        teams: nextTeams,
        selectedTeamId: nextTeam.id,
        activeView: "teams",
      };
    }
    case "DELETE_TEAM": {
      const nextTeams = state.teams.filter((team) => team.id !== action.payload);
      return {
        ...state,
        teams: nextTeams,
        selectedTeamId: nextTeams[0]?.id ?? null,
      };
    }
    case "SET_MATCH":
      return {
        ...state,
        currentMatch: action.payload,
      };
    case "START_VETO":
      return {
        ...state,
        currentMatch: action.payload,
        resultsData: null,
        activeView: "veto",
      };
    case "START_MATCH":
      if (!state.currentMatch) {
        return state.resultsData
          ? { ...state, activeView: "results" }
          : { ...state, activeView: "match-setup" };
      }
      return {
        ...state,
        currentMatch: startMatch(state.currentMatch),
        activeView: "live",
      };
    case "FINISH_MATCH": {
      const finishedMatch = action.payload;
      const results = normalizeResultsDataShape(finishedMatch.results ?? buildResultsData(finishedMatch));
      const historyEntry = normalizeHistoryEntry(buildHistoryEntry(results));
      if(!historyEntry.id?.startsWith("series4_")){
        const id="match_"+crypto.randomUUID();
        historyEntry.id=id;
        historyEntry.data.id=id;
      }
      return {
        ...state,
        currentMatch: null,
        resultsData: results,
        matchHistory: sanitizeMatchHistory([
          historyEntry,
          ...state.matchHistory.filter((entry) => entry.id !== historyEntry.id),
        ]),
        activeView: "results",
      };
    }
    case "VIEW_HISTORY_RESULT":
      return {
        ...state,
        currentMatch: null,
        resultsData: normalizeResultsDataShape(action.payload),
        activeView: "results",
      };
    case "TOGGLE_HISTORY_STATS":
      return {
        ...state,
        matchHistory: sanitizeMatchHistory(
          state.matchHistory.map((entry) =>
            entry.id === action.payload
              ? { ...entry, includedInStats: entry.includedInStats === false }
              : entry
          )
        ),
      };
    case "DELETE_HISTORY_MATCH":
      return {
        ...state,
        matchHistory: sanitizeMatchHistory(state.matchHistory.filter((entry) => entry.id !== action.payload)),
      };
    case "IMPORT_DATA": {
      const importedTeams = (action.payload.data.teams ?? []).map(normalizeTeam);
      const importedHistory = sanitizeMatchHistory(action.payload.data.matchHistory ?? []);
      if (action.payload.mode === "replace") {
        return {
          ...state,
          teams: importedTeams,
          matchHistory: importedHistory,
          selectedTeamId: importedTeams[0]?.id ?? null,
          currentMatch: null,
          resultsData: null,
          activeView: "home",
        };
      }

      return {
        ...state,
        teams: mergeImportedTeams(state.teams, importedTeams),
        matchHistory: sanitizeMatchHistory([
          ...importedHistory,
          ...state.matchHistory.filter(
            (entry) => !importedHistory.some((incoming) => incoming.id === entry.id)
          ),
        ]),
      };
    }
    case "CLEAR_HISTORY":
      return {
        ...state,
        matchHistory: [],
      };
    case "SET_HISTORY":
      return {
        ...state,
        matchHistory: sanitizeMatchHistory(action.payload ?? []),
      };
    case "MERGE_HISTORY": {
      // Merge DB-loaded entries with the current local matchHistory without
      // losing anything: DB entries take precedence (they are authoritative),
      // but local-only entries (e.g. just-simulated, not yet synced) are kept.
      const incoming = Array.isArray(action.payload) ? action.payload : [];
      const incomingIds = new Set(incoming.map((e) => e?.id).filter(Boolean));
      const localOnly = state.matchHistory.filter(
        (entry) => !incomingIds.has(entry.id)
      );
      return {
        ...state,
        matchHistory: sanitizeMatchHistory([...incoming, ...localOnly]),
      };
    }
    case "CLEAR_ACTIVE_MATCH":
      return {
        ...state,
        currentMatch: null,
        activeView: isRenderableResultsData(state.resultsData) ? "results" : "home",
      };
    default:
      return state;
  }
}

function isImageLogo(value) {
  return /^https?:\/\//i.test(value) || /^data:image/i.test(value);
}

function ensureExactlyOneCaptain(players, captainId) {
  return players.map((player) => ({
    ...player,
    isCaptain: player.id === captainId,
  }));
}

function App(){
 const event=new URLSearchParams(window.location.search).get("event");
 return event?<Spectator id={event} local={LOCAL_PREVIEW}/>:<MatchApp/>;
}
function MatchApp() {
  const initialSnapshot = useMemo(() => loadStoredSnapshot(), []);
  const [state, dispatch] = useReducer(appReducer, initialSnapshot.state);
  const [matchSetup, setMatchSetup] = useState(initialSnapshot.setup);
  const [lastSavedAt, setLastSavedAt] = useState(initialSnapshot.lastSavedAt);
  const [language, setLanguage] = useState(initialSnapshot.language ?? "en");
  const [siteMode, setSiteMode] = useState(initialSnapshot.siteMode ?? null);
  const [viewportNarrow, setViewportNarrow] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches);
  const [liveLayoutMode, setLiveLayoutMode] = useState(initialSnapshot.liveLayoutMode ?? "broadcast");
  const [livePresentationMode, setLivePresentationMode] = useState(initialSnapshot.livePresentationMode ?? "semi");
  const [livePlaybackRate, setLivePlaybackRate] = useState(initialSnapshot.livePlaybackRate ?? 1.25);
  const [arenaVolume,setArenaVolume]=useState(.65);
  useEffect(()=>()=>silenceArena(),[arenaVolume,state.activeView]);
  const [soundDesignEnabled, setSoundDesignEnabled] = useState(initialSnapshot.soundDesignEnabled ?? false);
  const [roundPlayback, setRoundPlayback] = useState(null);
  const [teamDraft, setTeamDraft] = useState(
    deepClone(state.teams.find((team) => team.id === state.selectedTeamId) ?? createBlankTeam())
  );
  const [isNewTeam, setIsNewTeam] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [syncStatus, setSyncStatus] = useState({ state: LOCAL_PREVIEW ? "local" : "loading", pending: 0, error: null });
  const [snapshotError, setSnapshotError] = useState(initialSnapshot.restoreFailed ? "restore" : null);
  const [snapshotRetry, setSnapshotRetry] = useState(0);
  const [confirmState, setConfirmState] = useState(null);
  const [pendingImport, setPendingImport] = useState(null);
  const [historyFilters, setHistoryFilters] = useState(createArchiveFilters());
  const [vetoRevealCount, setVetoRevealCount] = useState(0);
  const [roundProgress, setRoundProgress] = useState(0);
  const [selectedPlayerKey, setSelectedPlayerKey] = useState(null);
  const importInputRef = useRef(null);
  const archiveSyncRef = useRef(null);
  const historyRef = useRef(state.matchHistory);
  historyRef.current = state.matchHistory;
  const liveMatchRef = useRef(state.currentMatch);
  const roundIntervalRef = useRef(null);
  const progressIntervalRef = useRef(null);
  const roundStartedAtRef = useRef(Date.now());
  const vetoStartTimeoutRef = useRef(null);

  const playbackTimersRef = useRef([]);
  const audioContextRef = useRef(null);
  const lastSoundCueRef = useRef(null);
  const t = (key) => (language === "ru" ? COPY_RU[key] : COPY[language]?.[key]) ?? COPY.en[key] ?? key;
  const effectiveMobile = siteMode === "mobile" || (siteMode === null && viewportNarrow);

  const recoverFromRenderCrash = () => {
    if (initialSnapshot.restoreFailed) { window.location.reload(); return; }
    try {
      const safeSnapshot = {
        snapshotVersion: SNAPSHOT_VERSION,
        state: {
          teams: state.teams,
          matchHistory: sanitizeMatchHistory(state.matchHistory),
          activeView: isRenderableResultsData(state.resultsData) ? "results" : "home",
          selectedTeamId: state.teams.some((team) => team.id === state.selectedTeamId)
            ? state.selectedTeamId
            : state.teams[0]?.id ?? null,
          currentMatch: null,
          resultsData: isRenderableResultsData(state.resultsData) ? state.resultsData : null,
        },
        matchSetup: sanitizeMatchSetup(matchSetup, state.teams),
        language: language === "ru" ? "ru" : "en",
        siteMode,
        liveLayoutMode,
        livePresentationMode,
        livePlaybackRate,
        soundDesignEnabled,
        lastSavedAt: new Date().toISOString(),
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(safeSnapshot));
    } catch {
      // Preserve the previous snapshot when recovery cannot be saved.
    }
    window.location.reload();
  };

  const resetSavedState = () => {
    window.localStorage.removeItem(STORAGE_KEY);
    window.location.reload();
  };

  const pushToast = (message, tone = "success") => {
    const id = `${Date.now()}_${Math.random()}`;
    setToasts((current) => [...current, { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, 3200);
  };

  const handleMatchRuntimeFailure = (error, message = "Live session recovered after a runtime issue.") => {
    console.error("Live match runtime failure", error);
    setRoundPlayback(null);
    dispatch({ type: "CLEAR_ACTIVE_MATCH" });
    pushToast(message, "error");
  };

  const handleSiteModeChange = (mode) => {
    setSiteMode(mode);
    setLiveLayoutMode(mode === "mobile" ? "coach" : "broadcast");
  };

  const playSoundCue = async (cue, options = {}) => {
    const { force = false } = options;
    if ((!soundDesignEnabled && !force) || typeof window === "undefined") {
      return;
    }

    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) {
      return;
    }

    audioContextRef.current ??= new AudioContextCtor();
    const ctx = audioContextRef.current;

    if (ctx.state === "suspended") {
      try {
        await ctx.resume();
      } catch {
        return;
      }
    }

    if(options.crowd)void playCrowd(ctx,options.crowd,arenaVolume);
    if(cue==="crowd" || effect(ctx,cue))return;
    const presets = {
      kill: [
        { frequency: 760, duration: 0.05, type: "triangle", gain: 0.05 },
        { frequency: 620, duration: 0.06, type: "sine", gain: 0.034, delay: 0.05 },
      ],
      plant: [
        { frequency: 420, duration: 0.1, type: "square", gain: 0.042 },
        { frequency: 520, duration: 0.1, type: "triangle", gain: 0.03, delay: 0.1 },
      ],
      defuse: [
        { frequency: 520, duration: 0.08, type: "triangle", gain: 0.04 },
        { frequency: 760, duration: 0.1, type: "triangle", gain: 0.032, delay: 0.08 },
      ],
      clutch: [
        { frequency: 660, duration: 0.08, type: "sawtooth", gain: 0.038 },
        { frequency: 880, duration: 0.09, type: "triangle", gain: 0.038, delay: 0.08 },
        { frequency: 1040, duration: 0.11, type: "triangle", gain: 0.034, delay: 0.17 },
      ],
      preview: [
        { frequency: 520, duration: 0.08, type: "triangle", gain: 0.05 },
        { frequency: 760, duration: 0.1, type: "triangle", gain: 0.042, delay: 0.1 },
      ],
    };

    (presets[cue] ?? []).forEach((tone) => {
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();
      const startAt = ctx.currentTime + (tone.delay ?? 0);
      oscillator.type = tone.type;
      oscillator.frequency.setValueAtTime(tone.frequency, startAt);
      gainNode.gain.setValueAtTime(0.0001, startAt);
      gainNode.gain.exponentialRampToValueAtTime(tone.gain, startAt + 0.01);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, startAt + tone.duration);
      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);
      oscillator.start(startAt);
      oscillator.stop(startAt + tone.duration + 0.02);
    });
  };

  const handleSoundDesignChange = (nextEnabled) => {
    setSoundDesignEnabled(nextEnabled);
    if(!nextEnabled)silenceArena();
    if (nextEnabled) {
      void playSoundCue("preview", { force: true });
    }
  };

  useEffect(() => {
    liveMatchRef.current = state.currentMatch;
  }, [state.currentMatch]);

  const crowdPlan=roundPlayback?.plan, crowdRound=roundPlayback?.summary, crowdStart=roundPlayback?.started;
  useEffect(()=>{
    if(!soundDesignEnabled||!arenaVolume||!crowdPlan||state.activeView!=="live")return;
    const movement=buildMovement(crowdRound);
    const id=setInterval(()=>{
      const ms=Date.now()-crowdStart,ctx=audioContextRef.current;
      if(!ctx||ms<crowdPlan.intro||ms>=crowdPlan.replayStart)return;
      crowdBed(ctx,crowdRound,movement,streamTime(crowdPlan,ms),arenaVolume);
    },180);
    return ()=>clearInterval(id);
  },[soundDesignEnabled,arenaVolume,crowdPlan,crowdRound,crowdStart,state.activeView]);

  useEffect(() => {
    if (!soundDesignEnabled || state.activeView !== "live" || livePresentationMode !== "live") {
      lastSoundCueRef.current = null;
      return;
    }

    const currentEvent =
      roundPlayback?.summary?.timeline?.[
        Math.max(0, Math.min((roundPlayback?.summary?.timeline?.length ?? 1) - 1, roundPlayback?.frameIndex ?? -1))
      ] ?? null;

    if (!currentEvent || roundPlayback.frameIndex<0) {
      return;
    }

    const crowd=crowdCue(roundPlayback.summary,roundPlayback.frameIndex);
    const cue =
      currentEvent.bombExploded?"blast":
      currentEvent.gunHit?"shot":
      currentEvent.kind==="smoke"?"smoke":
      currentEvent.grenade==="flash"?"flash":
      currentEvent.grenade==="he"?"grenade":
      currentEvent.grenade==="molotov"||currentEvent.grenade==="incendiary"?"fire":
      currentEvent.kind === "kill"
        ? "kill"
        : currentEvent.bombPlanted
          ? "plant"
          : currentEvent.defuse
            ? "defuse"
            : currentEvent.kind === "clutch"
              ? "clutch"
              : crowd?"crowd":null;

    if (!cue) {
      return;
    }

    const cueId = `${roundPlayback?.summary?.roundNumber}:${currentEvent.id}:${cue}`;
    if (lastSoundCueRef.current === cueId) {
      return;
    }

    lastSoundCueRef.current = cueId;
    void playSoundCue(cue,{crowd});
  }, [soundDesignEnabled, state.activeView, livePresentationMode, roundPlayback]);

  useEffect(() => {
    if (isNewTeam) {
      return;
    }

    const selected = state.teams.find((team) => team.id === state.selectedTeamId);
    if (selected) {
      setTeamDraft(deepClone(selected));
    }
  }, [state.selectedTeamId, state.teams, isNewTeam]);

  useEffect(() => {
    if (!state.teams.length) {
      return;
    }

    setMatchSetup((current) => {
      const next = { ...current };
      if (!state.teams.some((team) => team.id === next.teamAId)) {
        next.teamAId = state.teams[0]?.id ?? "";
      }
      if (!state.teams.some((team) => team.id === next.teamBId) || next.teamBId === next.teamAId) {
        next.teamBId =
          state.teams.find((team) => team.id !== next.teamAId)?.id ?? state.teams[0]?.id ?? "";
      }
      return next;
    });
  }, [state.teams]);

  useEffect(() => { document.documentElement.lang = language; }, [language]);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 1023px)");
    const update = () => setViewportNarrow(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const queue = createArchiveSync({
      incremental:true,cacheStore:archiveCache,
      initialEntries: historyRef.current, storage: window.localStorage,
      request: (...args) => fetch(...args), slim: slimEntryForSync,
      onMerge: entries => dispatch({ type: "SET_HISTORY", payload: entries }),
      onStatus: setSyncStatus, localOnly: LOCAL_PREVIEW,
    });
    archiveSyncRef.current = queue;
    queue.start();
    const online = () => queue.retry();
    const changed = event => { if (event.key === OUTBOX_KEY) queue.refreshFromStorage(); };
    window.addEventListener("online", online);
    window.addEventListener("storage", changed);
    return () => { queue.stop(); window.removeEventListener("online", online); window.removeEventListener("storage", changed); };
  }, []);

  useEffect(() => {
    archiveSyncRef.current?.observe(state.matchHistory);
    if (initialSnapshot.restoreFailed) return;
    const savedAt = new Date().toISOString();
    try {
      const snapshot = { snapshotVersion: SNAPSHOT_VERSION, state: { ...state, currentMatch: null, matchHistory: state.matchHistory.filter(e=>LOCAL_PREVIEW||!e.remoteRevision).map(slimEntryForSync), resultsData: state.resultsData ? slimEntryForSync({ data: state.resultsData }).data : null }, matchSetup, language, siteMode, liveLayoutMode, livePresentationMode, livePlaybackRate, soundDesignEnabled, lastSavedAt: savedAt };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
      setLastSavedAt(savedAt);
      setSnapshotError(null);
    } catch {
      setSnapshotError("storage");
    }
  }, [state, matchSetup, language, siteMode, liveLayoutMode, livePresentationMode, livePlaybackRate, soundDesignEnabled, initialSnapshot.restoreFailed, snapshotRetry]);

  // Debug: surface any uncaught render/runtime error to the console + window
  useEffect(() => {
    const onError = (e) => {
      const stack = e.error?.stack || e.message;
      console.error("[uncaught]", stack);
      window.__caughtError = stack;
    };
    const onReject = (e) => {
      const stack = e.reason?.stack || String(e.reason);
      console.error("[unhandled]", stack);
      window.__caughtError = stack;
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onReject);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onReject);
    };
  }, []);

  useEffect(() => {
    const phoneLiveMode =
      state.activeView === "live" &&
      state.currentMatch &&
      (effectiveMobile || liveLayoutMode === "phone");
    document.documentElement.classList.toggle("phone-live", Boolean(phoneLiveMode));
    document.body.classList.toggle("phone-live", Boolean(phoneLiveMode));

    return () => {
      document.documentElement.classList.remove("phone-live");
      document.body.classList.remove("phone-live");
    };
  }, [state.activeView, state.currentMatch, liveLayoutMode, effectiveMobile]);

  useEffect(() => {
    if (!state.currentMatch || state.currentMatch.status !== "veto" || state.activeView !== "veto") {
      return;
    }

    window.clearTimeout(vetoStartTimeoutRef.current);
    setVetoRevealCount(0);
    let reveal = 0;
    const intervalId = window.setInterval(() => {
      reveal += 1;
      setVetoRevealCount(Math.min(reveal, state.currentMatch.veto.steps.length));
      if (reveal >= state.currentMatch.veto.steps.length) {
        window.clearInterval(intervalId);
        vetoStartTimeoutRef.current = window.setTimeout(() => {
          dispatch({ type: "START_MATCH" });
          pushToast("Veto complete. Knife rounds are in and the series is live.");
        }, 900);
      }
    }, 650);

    return () => {
      window.clearInterval(intervalId);
      window.clearTimeout(vetoStartTimeoutRef.current);
    };
  }, [state.currentMatch, state.activeView]);

  useEffect(() => {
    window.clearInterval(roundIntervalRef.current);
    window.clearInterval(progressIntervalRef.current);
    playbackTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    playbackTimersRef.current = [];
    setRoundProgress(0);

    if (!state.currentMatch || state.currentMatch.status !== "live") {

      setRoundPlayback(null);
      return undefined;
    }

    if (state.currentMatch.speed === "instant") {
      let job;
      const finish=results=>dispatch({type:"FINISH_MATCH",payload:{results}});
      const fallback=()=>{
        job?.terminate();
        try{finish(simulateEntireMatch(state.currentMatch).results)}
        catch(error){handleMatchRuntimeFailure(error,"Could not simulate this series.")}
      };
      try{
        job=new Worker(new URL("./analysis.worker.js",import.meta.url),{type:"module"});
        job.onmessage=({data})=>data.error?fallback():finish(data.results);
        job.onerror=fallback;
        job.postMessage({instant:state.currentMatch});
      }catch{fallback()}
      return ()=>job?.terminate();
    }

    const baseSpeed = SPEED_OPTIONS.find((option) => option.id === state.currentMatch.speed)?.intervalMs ?? 5000;
    const speed = Math.round(baseSpeed * livePlaybackRate);
    const startProgressTimer = (durationMs) => {
      roundStartedAtRef.current = Date.now();
      progressIntervalRef.current = window.setInterval(() => {
        setRoundProgress(
          clamp((Date.now() - roundStartedAtRef.current) / Math.max(1, durationMs), 0, 1)
        );
      }, 100);
    };
    setRoundPlayback(null);

    if (livePresentationMode === "live") {
      const currentMatch = liveMatchRef.current;
      if (!currentMatch || currentMatch.status !== "live") {
        return undefined;
      }

      let nextMatch;
      try {
        nextMatch = stepMatch(currentMatch);
      } catch (error) {
        handleMatchRuntimeFailure(error);
        return undefined;
      }
      const playbackSummary = nextMatch.latestRound;
      const playbackFrames = playbackSummary?.timeline ?? [];
      const playbackPreset =
        currentMatch.speed === "slow"
          ? { preRollMs: 520, postRollMs: 760, minFrameMs: 300, maxFrameMs: 520, extraBudgetMs: 1200 }
          : { preRollMs: 900, postRollMs: 1100, minFrameMs: 520, maxFrameMs: 900, extraBudgetMs: 2200 };
      const scaledPreset = {
        preRollMs: Math.round(playbackPreset.preRollMs * livePlaybackRate),
        postRollMs: Math.round(playbackPreset.postRollMs * livePlaybackRate),
        minFrameMs: Math.round(playbackPreset.minFrameMs * livePlaybackRate),
        maxFrameMs: Math.round(playbackPreset.maxFrameMs * livePlaybackRate),
        extraBudgetMs: Math.round(playbackPreset.extraBudgetMs * livePlaybackRate),
      };
      const frameDelay = clamp(
        Math.floor((speed + scaledPreset.extraBudgetMs) / Math.max(1, playbackFrames.length || 1)),
        scaledPreset.minFrameMs,
        scaledPreset.maxFrameMs
      );
      const liveRoundDuration =
        scaledPreset.preRollMs + playbackFrames.length * frameDelay + scaledPreset.postRollMs;
      const completed = nextMatch.maps[currentMatch.currentMapIndex].finished ? nextMatch : null;
      const intro=currentMatch.streamIntro===false ? 0 : playbackSummary.roundNumber===1 ? (playbackSummary.rules17 ? 11500 : 5400) : playbackSummary.roundNumber===13 ? 4500 : playbackSummary.timeoutCalled ? 2400 : 0;
      const plan = liveLayoutMode==="stream" ? streamPlan(playbackSummary, currentMatch.streamMinutes ?? 10, Boolean(completed),intro) : null;
      const commitDelay = plan?.duration ?? Math.max(speed, liveRoundDuration);

      startProgressTimer(commitDelay);

      setRoundPlayback({
        summary: playbackSummary, plan, completed, started: roundStartedAtRef.current,
        frameIndex: -1,
        totalFrames: playbackFrames.length,
      });

      playbackFrames.forEach((frame, index) => {
        const timerId = window.setTimeout(() => {
          setRoundPlayback((current) =>
            current?.summary?.roundNumber === playbackSummary?.roundNumber
              ? { ...current, frameIndex: index }
              : current
          );
        }, plan?.frames[index] ?? scaledPreset.preRollMs + frameDelay * index);
        playbackTimersRef.current.push(timerId);
      });

      roundIntervalRef.current = window.setTimeout(() => {
        setRoundPlayback(null);
        if (nextMatch.status === "finished") {
          dispatch({ type: "FINISH_MATCH", payload: nextMatch });
          pushToast("Series complete.");
        } else {
          dispatch({ type: "SET_MATCH", payload: nextMatch });
        }
      }, commitDelay);

      return () => {
        window.clearTimeout(roundIntervalRef.current);
        window.clearInterval(progressIntervalRef.current);
        playbackTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
        playbackTimersRef.current = [];
      };
    }

    startProgressTimer(speed);

    roundIntervalRef.current = window.setInterval(() => {
      const currentMatch = liveMatchRef.current;
      if (!currentMatch || currentMatch.status !== "live") {
        return;
      }

      roundStartedAtRef.current = Date.now();
      setRoundProgress(0);
      let nextMatch;
      try {
        nextMatch = stepMatch(currentMatch);
      } catch (error) {
        window.clearInterval(roundIntervalRef.current);
        window.clearInterval(progressIntervalRef.current);
        handleMatchRuntimeFailure(error);
        return;
      }
      if (nextMatch.status === "finished") {
        dispatch({ type: "FINISH_MATCH", payload: nextMatch });
        pushToast("Series complete.");
        window.clearInterval(roundIntervalRef.current);
        window.clearInterval(progressIntervalRef.current);
      } else {
        dispatch({ type: "SET_MATCH", payload: nextMatch });
      }
    }, speed);

    return () => {
      window.clearInterval(roundIntervalRef.current);
      window.clearInterval(progressIntervalRef.current);
      playbackTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
      playbackTimersRef.current = [];
    };
  }, [state.currentMatch, livePresentationMode, livePlaybackRate, liveLayoutMode]);

  const selectedTeam = state.teams.find((team) => team.id === state.selectedTeamId) ?? null;
  const archiveOptions = useMemo(() => buildArchiveOptions(state.matchHistory), [state.matchHistory]);
  const filteredHistory = useMemo(
    () => filterArchiveEntries(state.matchHistory, historyFilters),
    [state.matchHistory, historyFilters]
  );
  const statsEntries = useMemo(
    () => filterArchiveEntries(state.matchHistory, historyFilters, { statsOnly: true }),
    [state.matchHistory, historyFilters]
  );
  const archiveOverview = useMemo(() => buildArchiveOverview(state.matchHistory), [state.matchHistory]);
  const statsViewModel = useMemo(
    () => ({
      overview: buildArchiveOverview(statsEntries),
      players: aggregatePlayerStats(statsEntries),
      teams: aggregateTeamStats(statsEntries),
      maps: aggregateMapStats(statsEntries),
      tournaments: aggregateTournamentStats(statsEntries),
    }),
    [statsEntries]
  );

  const canStartMatch =
    matchSetup.teamAId &&
    matchSetup.teamBId &&
    matchSetup.teamAId !== matchSetup.teamBId &&
    state.teams.find((team) => team.id === matchSetup.teamAId)?.players.length === 5 &&
    state.teams.find((team) => team.id === matchSetup.teamBId)?.players.length === 5;

  const handleSaveTeam = () => {
    if (teamDraft.players.length !== 5) {
      pushToast("Teams need exactly 5 players before they can be saved.", "error");
      return;
    }

    const captain = teamDraft.players.find((player) => player.isCaptain);
    if (!captain) {
      pushToast("Choose a captain before saving the team.", "error");
      return;
    }

    dispatch({ type: "UPSERT_TEAM", payload: normalizeTeam(teamDraft) });
    setIsNewTeam(false);
    pushToast("Team saved.");
  };

  const handleStartVeto = (stream = false, matchSetupOverride=null) => {
    const setup=matchSetupOverride??matchSetup;
    const teamA = state.teams.find((team) => team.id === setup.teamAId);
    const teamB = state.teams.find((team) => team.id === setup.teamBId);
    if (!teamA || !teamB) {
      return;
    }

    if (stream) {
      setLiveLayoutMode("stream");
      setLivePresentationMode("live");
    }
    const reports=prepareSeries(teamA,teamB,state.matchHistory,setup.matchDate||undefined);
    const match=createMatchFromSetup(teamA,teamB,{...setup,speed:stream?"live":setup.speed,reports,seed:crypto.randomUUID()});
    match.id="series4_"+(setup.competition?setup.competition.event.id+"_"+setup.competition.slot:match.rng.seed);
    dispatch({ type: "START_VETO", payload: match });
    pushToast("Veto started.");
  };

  const handleExport = () => {
    const payload = {
      version: "1.0",
      exportedAt: new Date().toISOString(),
      teams: state.teams,
      matchHistory: state.matchHistory,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `cs2sim_data_${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
    pushToast("Data exported.");
  };

  const handleImport = async (event) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || Array.isArray(parsed) || !Array.isArray(parsed.teams) || !Array.isArray(parsed.matchHistory) || parsed.teams.some(team => !team || typeof team.name !== "string" || !Array.isArray(team.players) || team.players.length !== 5) || !validateImport(parsed.matchHistory).ok || parsed.matchHistory.some(entry => !isRenderableResultsData(entry.data))) {
        throw new Error("Invalid simulator export");
      }
      setPendingImport(parsed);
    } catch {
      pushToast("That JSON file could not be imported.", "error");
    } finally {
      event.target.value = "";
    }
  };

  return (
    <LanguageContext.Provider value={{ audioContextRef,arenaVolume,setArenaVolume,language, setLanguage, t, syncStatus, snapshotError, lastSavedAt, onRetrySync: () => { setSnapshotRetry(value => value + 1); archiveSyncRef.current?.retry(); }, onExport: handleExport, onImport: () => importInputRef.current?.click() }}>
      <AppErrorBoundary onRecover={recoverFromRenderCrash} onResetState={resetSavedState}>
        <div className="min-h-screen text-text">{renderApp()}</div>
      </AppErrorBoundary>
    </LanguageContext.Provider>
  );

  function renderApp() {

    const resolvedCurrentMatch = isRenderableMatch(state.currentMatch) ? state.currentMatch : null;
    const resultsCandidate = recoverResultsData(resolvedCurrentMatch, state.resultsData);
    const resolvedResultsData = isRenderableResultsData(resultsCandidate) ? resultsCandidate : null;
    const resolvedActiveView =
      (state.activeView === "live" || state.activeView === "veto") && !resolvedCurrentMatch
        ? resolvedResultsData
          ? "results"
          : state.activeView === "veto"
            ? "match-setup"
            : "home"
        : state.activeView === "results" && !resolvedResultsData
          ? "home"
          : state.activeView;
    const liveFocus = resolvedActiveView === "live" && resolvedCurrentMatch;
    const effectiveLiveLayout =
      effectiveMobile
        ? liveLayoutMode === "coach"
          ? "coach"
          : "phone"
        : liveLayoutMode;
    const mobileSite = siteMode === "mobile" || (siteMode === null && viewportNarrow);
    const phoneLiveMode =
      liveFocus && (effectiveLiveLayout === "phone" || (mobileSite && effectiveLiveLayout === "coach"));
    return (
      <div className={classNames(phoneLiveMode ? "h-[100dvh] overflow-hidden bg-hero-grid" : "min-h-screen bg-hero-grid")}>
        {!phoneLiveMode &&
          (mobileSite ? (
              <MobileHeader
              activeView={resolvedActiveView}
              siteMode={siteMode}
              onSiteModeChange={handleSiteModeChange}
              language={language}
              onLanguageChange={setLanguage}
            />
          ) : (
            <TopNav
              activeView={resolvedActiveView}
              onNavigate={(view) => dispatch({ type: "NAVIGATE", payload: view })}
              siteMode={siteMode}
              onSiteModeChange={handleSiteModeChange}
            />
          ))}
        {!phoneLiveMode && <SyncBanner />}
        <div
          className={classNames(
            "mx-auto flex gap-6",
            phoneLiveMode
              ? "h-[100dvh] w-screen overflow-hidden px-0 py-0"
              : mobileSite
                ? "w-screen px-3 py-3 pb-24"
              : liveFocus
                ? "w-[min(1840px,99vw)] px-3 py-3"
                : "w-[min(1600px,95vw)] px-4 py-6"
          )}
        >
          <div className="min-w-0 flex-1">
            {resolvedActiveView==="league" && <League addTeams={payload=>dispatch({type:"ADD_VRS",payload})} teams={state.teams} history={state.matchHistory} ru={language==="ru"} disabled={!!state.currentMatch}
              open={e=>dispatch({type:"VIEW_HISTORY_RESULT",payload:e.data})}
              launch={(event,g,stream)=>handleStartVeto(stream,{...defaultSetup(state.teams),teamAId:g.a,teamBId:g.b,format:g.series,matchDate:g.date,eventType:"LAN",stage:g.stage,tournamentName:event.name,competition:{event,slot:g.slot},speed:"instant",streamMinutes:matchSetup.streamMinutes,streamPalette:matchSetup.streamPalette})}/>}
            {resolvedActiveView === "home" && (
              <HomeView
                teams={state.teams}
                history={state.matchHistory}
                mobile={mobileSite}
                onQuickStart={() => dispatch({ type: "NAVIGATE", payload: "match-setup" })}
                onOpenTeams={() => dispatch({ type: "NAVIGATE", payload: "teams" })}
                onOpenHistory={() => dispatch({ type: "NAVIGATE", payload: "history" })}
                onOpenResult={entry => dispatch({ type: "VIEW_HISTORY_RESULT", payload: entry.data })}
              />
            )}
            {resolvedActiveView === "teams" && (
              <TeamsView
                teams={state.teams}
                mobile={mobileSite}
                selectedTeamId={state.selectedTeamId}
                teamDraft={teamDraft}
                isNewTeam={isNewTeam}
                onSelectTeam={(teamId) => {
                  setIsNewTeam(false);
                  dispatch({ type: "SELECT_TEAM", payload: teamId });
                }}
                onDraftChange={setTeamDraft}
                onNewTeam={() => {
                  setIsNewTeam(true);
                  setTeamDraft(createBlankTeam());
                }}
                onSaveTeam={handleSaveTeam}
                onDeleteTeam={() =>
                  setConfirmState({
                    type: "delete-team",
                    title: "Delete Team",
                    message: `Delete ${teamDraft.name || teamDraft.tag || "this team"}?`,
                    payload: teamDraft.id,
                  })
                }
                onExport={handleExport}
                onImport={() => importInputRef.current?.click()}
              />
            )}
            {resolvedActiveView === "match-setup" && (
              <MatchSetupView
                teams={state.teams}
                mobile={mobileSite}
                setup={matchSetup}
                onSetupChange={setMatchSetup}
                onStartVeto={handleStartVeto}
                canStartMatch={canStartMatch}
                matchHistory={state.matchHistory}
              />
            )}
            {resolvedActiveView === "veto" && resolvedCurrentMatch && (
              <VetoView match={resolvedCurrentMatch} revealedCount={vetoRevealCount} mobile={mobileSite} />
            )}
            {resolvedActiveView === "live" && resolvedCurrentMatch && (
              <LiveMatchView
                match={resolvedCurrentMatch}
                roundProgress={roundProgress}
                mobileSite={mobileSite}
                layoutMode={effectiveLiveLayout}
                onLayoutModeChange={(mode) => {
                  setLiveLayoutMode(mode);
                  if (mode === "stream") setLivePresentationMode("live");
                }}
                presentationMode={livePresentationMode}
                onPresentationModeChange={setLivePresentationMode}
                playbackRate={livePlaybackRate}
                onPlaybackRateChange={setLivePlaybackRate}
                soundDesignEnabled={soundDesignEnabled}
                onSoundDesignChange={handleSoundDesignChange}
                roundPlayback={roundPlayback}
                fullscreen={phoneLiveMode}
                siteMode={siteMode}
                onSiteModeChange={handleSiteModeChange}
              />
            )}
            {resolvedActiveView === "results" && resolvedResultsData && (
              <ResultsView results={resolvedResultsData} mobile={mobileSite} onSelectPlayer={setSelectedPlayerKey} />
            )}
            {resolvedActiveView === "history" && (
              <HistoryView
                mobile={mobileSite}
                filters={historyFilters}
                onFiltersChange={setHistoryFilters}
                options={archiveOptions}
                overview={archiveOverview}
                entries={filteredHistory}
                onOpen={(entry) =>
                  dispatch({ type: "VIEW_HISTORY_RESULT", payload: entry.data })
                }
                onToggleStats={(matchId) => dispatch({ type: "TOGGLE_HISTORY_STATS", payload: matchId })}
                onDeleteMatch={(matchId) =>
                  setConfirmState({
                    type: "delete-history-match",
                    title: "Delete Match",
                    message: "Remove this match from the archive and all stats?",
                    payload: matchId,
                  })
                }
                onClear={() =>
                  setConfirmState({
                    type: "clear-history",
                    title: "Clear History",
                    message: "Remove all stored match history?",
                  })
                }
              />
            )}
            {resolvedActiveView === "stats" && (
              <StatsView
                mobile={mobileSite}
                filters={historyFilters}
                onFiltersChange={setHistoryFilters}
                options={archiveOptions}
                overview={statsViewModel.overview}
                stats={statsViewModel}
                onSelectPlayer={setSelectedPlayerKey}
                matchHistory={statsEntries}
                teams={state.teams}
              />
            )}
          </div>
          <aside className={classNames("hidden w-[300px] xl:block", (liveFocus||resolvedActiveView==="league") && "xl:hidden", phoneLiveMode && "hidden", mobileSite && "xl:hidden")}>
            <SideRail
              selectedTeam={selectedTeam}
              currentMatch={resolvedCurrentMatch}
              lastSavedAt={lastSavedAt}
              onExport={handleExport}
              onImport={() => importInputRef.current?.click()}
            />
          </aside>
        </div>
        {!liveFocus && !mobileSite && (
          <footer className="border-t border-border bg-surface/80 px-6 py-3 text-sm text-muted">
            {t("last_saved")}: {lastSavedAt ? new Date(lastSavedAt).toLocaleString() : t("not_saved")}
          </footer>
        )}
        {mobileSite && !phoneLiveMode && (
            <MobileBottomNav
              activeView={resolvedActiveView}
              onNavigate={(view) => dispatch({ type: "NAVIGATE", payload: view })}
            />
          )}
        <input
          ref={importInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={handleImport}
        />
        {!(liveFocus && effectiveLiveLayout === "stream") && <ToastStack toasts={toasts} onDismiss={(id) => setToasts((current) => current.filter((toast) => toast.id !== id))} />}
        {confirmState && (
          <ConfirmModal
            title={confirmState.title}
            message={confirmState.message}
            onCancel={() => setConfirmState(null)}
            onConfirm={() => {
              if (confirmState.type === "delete-team") {
                dispatch({ type: "DELETE_TEAM", payload: confirmState.payload });
                setIsNewTeam(false);
                pushToast("Team deleted.");
              }
              if (confirmState.type === "clear-history") {
                dispatch({ type: "CLEAR_HISTORY" });
                pushToast("History cleared.");
              }
              if (confirmState.type === "delete-history-match") {
                dispatch({ type: "DELETE_HISTORY_MATCH", payload: confirmState.payload });
                pushToast("Match deleted from archive.");
              }
              setConfirmState(null);
            }}
          />
        )}
        {pendingImport && (
          <ImportModal
            counts={{ teams: pendingImport.teams.length, matches: pendingImport.matchHistory.length }}
            onMerge={() => {
              archiveSyncRef.current?.allowRestore(pendingImport.matchHistory.map(entry => entry.id));
              dispatch({ type: "IMPORT_DATA", payload: { mode: "merge", data: pendingImport } });
              setPendingImport(null);
              pushToast("Data merged.");
            }}
            onReplace={() => {
              try { window.localStorage.setItem(`${STORAGE_KEY}_before_import`, JSON.stringify({ teams: state.teams, matchHistory: state.matchHistory.map(slimEntryForSync) })); }
              catch { pushToast(language === "ru" ? "Не удалось создать резервную копию. Освободи место или экспортируй данные." : "Backup failed. Free storage or export your data first.", "error"); return; }
              archiveSyncRef.current?.allowRestore(pendingImport.matchHistory.map(entry => entry.id));
              dispatch({ type: "IMPORT_DATA", payload: { mode: "replace", data: pendingImport } });
              setPendingImport(null);
              pushToast("Data replaced.");
            }}
            onCancel={() => setPendingImport(null)}
          />
        )}
        {selectedPlayerKey && (
          <PlayerDetailModal
            playerKey={selectedPlayerKey}
            matchHistory={state.matchHistory}
            onClose={() => setSelectedPlayerKey(null)}
          />
        )}
        {/* Layout follows the viewport by default; the header keeps the manual override. */}
      </div>
    );
  }
}

export default App;

class AppErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.error("App render crash", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-hero-grid px-6 py-10 text-text">
          <div className="mx-auto flex min-h-[70vh] max-w-2xl items-center justify-center">
            <div className="panel w-full rounded-3xl border border-red-500/25 bg-card/90 p-8 text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-red-500/30 bg-red-500/10 text-red-300">
                <AlertTriangle size={30} />
              </div>
              <h1 className="mt-5 font-display text-4xl text-text">Live session crashed</h1>
              <p className="mt-3 text-base leading-7 text-muted">
                The simulator hit a render error. You can recover the saved teams and history, or fully reset the local snapshot.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={this.props.onRecover}
                  className="rounded-xl border border-accent bg-accent/10 px-5 py-3 text-sm font-semibold uppercase tracking-[0.16em] text-accent transition hover:bg-accent/15"
                >
                  Recover Session
                </button>
                <button
                  type="button"
                  onClick={this.props.onResetState}
                  className="rounded-xl border border-border bg-surface px-5 py-3 text-sm font-semibold uppercase tracking-[0.16em] text-text transition hover:border-red-400/40 hover:text-red-300"
                >
                  Reset Local State
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

function renderLogo(logo, fallback = "T") {
  if (!logo) {
    return <span className="text-2xl">{fallback}</span>;
  }

  if (isImageLogo(logo)) {
    return <img src={logo} alt="" className="h-10 w-10 rounded-lg object-cover" />;
  }

  return <span className="text-2xl">{logo}</span>;
}

function classNames(...values) {
  return values.filter(Boolean).join(" ");
}

function roundMetric(value, digits = 0) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}



function weaponExpectancyWeight(weaponType) {
  switch (weaponType) {
    case "awp":
      return 1.26;
    case "rifle":
      return 1.08;
    case "smg":
      return 0.93;
    case "shotgun":
      return 0.88;
    case "pistol":
      return 0.76;
    default:
      return 0.72;
  }
}

function estimateTeamSnapshotScore(players, side, mapName, clockSeconds, bombPlanted) {
  const alivePlayers = players.filter((player) => player.alive);
  if (!alivePlayers.length) {
    return 0.02;
  }

  const mapConfig = MAP_CONFIGS[mapName] ?? { baseT: 0.5, baseCT: 0.5 };
  const sideBase = side === "CT" ? mapConfig.baseCT : mapConfig.baseT;
  const structuralBias = side === "CT" ? 1.04 : 1;
  const lateClockBias =
    clockSeconds <= 24 ? (side === "CT" && !bombPlanted ? 1.11 : side === "T" ? 0.94 : 1) : 1;
  const objectiveBias = bombPlanted ? (side === "T" ? 1.17 : 0.89) : 1;
  const aliveRatio = alivePlayers.length / 5;

  const power = alivePlayers.reduce((total, player) => {
    const hpFactor = 0.34 + player.hp / 120;
    const armorFactor = player.armor ? (player.helmet ? 1.12 : 1.06) : 0.94;
    const utilityFactor = 0.94 + player.utilityCount * 0.05;
    const ratingFactor = clamp((player.rating ?? 1) * 0.92, 0.64, 1.48);
    const weaponFactor = weaponExpectancyWeight(player.weaponType);
    return total + hpFactor * armorFactor * utilityFactor * ratingFactor * weaponFactor;
  }, 0);

  return power * (0.72 + aliveRatio * 0.72) * sideBase * structuralBias * lateClockBias * objectiveBias;
}

function estimateWinExpectancyFromSnapshot({
  snapshot,
  mapName,
  sides,
  clockLabel = "1:55",
  bombPlanted = false,
}) {
  if (!snapshot?.teamA || !snapshot?.teamB) {
    return {
      teamA: 50,
      teamB: 50,
    };
  }

  const clockSeconds = clockLabelToSeconds(clockLabel);
  const teamAScore = estimateTeamSnapshotScore(snapshot.teamA, sides.teamA, mapName, clockSeconds, bombPlanted);
  const teamBScore = estimateTeamSnapshotScore(snapshot.teamB, sides.teamB, mapName, clockSeconds, bombPlanted);
  const teamAWin = clamp(teamAScore / Math.max(0.01, teamAScore + teamBScore), 0.03, 0.97);

  return {
    teamA: roundMetric(teamAWin * 100, 0),
    teamB: roundMetric((1 - teamAWin) * 100, 0),
  };
}

function buildExpectancySeries(summary, mapName) {
  if (!summary) {
    return [];
  }

  const sides = summary.sides ?? { teamA: "CT", teamB: "T" };
  const points = [];

  if (summary.startLoadouts) {
    const startExpectancy =
      summary.preRoundExpectancy
        ? {
            teamA: roundMetric(summary.preRoundExpectancy.teamA * 100, 0),
            teamB: roundMetric(summary.preRoundExpectancy.teamB * 100, 0),
          }
        : estimateWinExpectancyFromSnapshot({
            snapshot: summary.startLoadouts,
            mapName,
            sides,
            clockLabel: "1:55",
            bombPlanted: false,
          });

    points.push({
      id: `${summary.roundNumber}_start`,
      label: "Freeze / buys locked",
      clock: "1:55",
      kind: "start",
      teamA: startExpectancy.teamA,
      teamB: startExpectancy.teamB,
    });
  }

  let bombActive = false;
  (summary.timeline ?? []).forEach((entry) => {
    if (!entry.snapshot) {
      return;
    }

    if (entry.bombPlanted) {
      bombActive = true;
    }

    const expectancy = estimateWinExpectancyFromSnapshot({
      snapshot: entry.snapshot,
      mapName,
      sides,
      clockLabel: entry.clock,
      bombPlanted: bombActive || entry.bombPlanted,
    });

    points.push({
      id: entry.id,
      label: entry.label,
      clock: entry.clock,
      kind: entry.kind,
      teamA: expectancy.teamA,
      teamB: expectancy.teamB,
      openingKill: entry.openingKill,
    });

    if (entry.defuse || entry.bombExploded) {
      bombActive = false;
    }
  });

  return points;
}

function buildRoundSequence(rounds, pendingSummary = null) {
  if (!pendingSummary) {
    return rounds;
  }

  if (rounds.some((round) => round.roundNumber === pendingSummary.roundNumber)) {
    return rounds;
  }

  return [...rounds, pendingSummary];
}

function buildPlayerFormLookup(rounds, pendingSummary = null) {
  const lookup = {};
  const relevantRounds = buildRoundSequence(rounds, pendingSummary).slice(-5);

  relevantRounds.forEach((round) => {
    ["teamA", "teamB"].forEach((teamKey) => {
      (round.playerRoundStats?.[teamKey] ?? []).forEach((playerRound) => {
        lookup[playerRound.id] ??= [];
        lookup[playerRound.id].push(playerRound.formScore ?? 0);
      });
    });
  });

  Object.values(lookup).forEach((series) => {
    while (series.length < 5) {
      series.unshift(null);
    }
  });

  return lookup;
}

function attachPlayerForm(players, lookup) {
  return players.map((player) => ({
    ...player,
    formSeries: lookup[player.id] ?? [null, null, null, null, null],
  }));
}

function averageForm(series = []) {
  const values = series.filter((value) => value != null);
  return values.length ? roundMetric(values.reduce((sumValue, value) => sumValue + value, 0) / values.length, 2) : 0;
}

function buildHeatmapClusters(map, sideFilter = "all") {
  const markers = buildRadarMarkers(
    map.rounds.flatMap((round) => round.timeline ?? []),
    map.mapName
  ).filter((marker) => marker.positioned !== false && Number.isFinite(marker.x) && Number.isFinite(marker.y) && (sideFilter === "all" || marker.victimSide === sideFilter));

  const grouped = {};
  markers.forEach((marker) => {
    const zoneKey = normalizeRadarLookupKey(marker.zone ?? marker.site ?? "unknown");
    const key = `${marker.level}:${zoneKey}:${marker.site ?? "unknown"}:${marker.victimSide ?? "UNK"}`;
    grouped[key] ??= {
      id: key,
      level: marker.level,
      side: marker.victimSide ?? "UNK",
      zone: marker.zone ?? marker.site ?? "unknown",
      region: resolveRadarPosition(map.mapName, marker.zone, marker.site),
      points: [],
      x: 0,
      y: 0,
      count: 0,
      labels: [],
    };
    grouped[key].x += marker.x;
    grouped[key].y += marker.y;
    grouped[key].count += 1;
    grouped[key].points.push([marker.x, marker.y]);
    grouped[key].labels.push(marker.label);
  });

  return Object.values(grouped)
    .map((cluster) => {
      const center = [cluster.x / cluster.count, cluster.y / cluster.count];
      const point = isRadarPointInRegion(center, cluster.region, map.mapName) ? center : cluster.points.reduce((nearest, candidate) => Math.hypot(candidate[0] - center[0], candidate[1] - center[1]) < Math.hypot(nearest[0] - center[0], nearest[1] - center[1]) ? candidate : nearest);
      return { ...cluster, x: point[0], y: point[1], title: `${cluster.zone} · ${cluster.count} deaths (approximate)` };
    })
    .sort((left, right) => right.count - left.count);
}

function buildHighlightCards(results) {
  const cards = [];

  if (results.mvp) {
    cards.push({
      id: `mvp_${results.mvp.id}`,
      weight: 9,
      eyebrow: "Series MVP",
      title: `${results.mvp.nickname} led the server`,
      detail: `${results.mvp.teamTag} · ${results.mvp.kills} kills · ${results.mvp.rating} rating`,
    });
  }

  results.maps.forEach((map) => {
    map.rounds.forEach((round) => {
      if (round.clutch) {
        cards.push({
          id: `${map.id}_clutch_${round.roundNumber}`,
          weight: 8,
          eyebrow: map.mapName,
          title: `${round.clutch.nickname} closes a 1v${round.clutch.size}`,
          detail: `Round ${round.displayRound} · ${round.winnerKey === "teamA" ? results.teamA.tag : results.teamB.tag} win the clutch round`,
        });
      }

      const bestRoundPlayer = [...(round.playerRoundStats?.teamA ?? []), ...(round.playerRoundStats?.teamB ?? [])]
        .sort((left, right) => right.kills - left.kills || right.damage - left.damage)[0];
      if (bestRoundPlayer?.kills >= 3) {
        cards.push({
          id: `${map.id}_burst_${round.roundNumber}_${bestRoundPlayer.id}`,
          weight: bestRoundPlayer.kills >= 4 ? 7 : 5,
          eyebrow: map.mapName,
          title: `${bestRoundPlayer.nickname} posts ${bestRoundPlayer.kills} in ${round.displayRound}`,
          detail: `${bestRoundPlayer.damage} damage · ${round.strategy}`,
        });
      }

      if (round.timeoutCalled) {
        cards.push({
          id: `${map.id}_timeout_${round.roundNumber}`,
          weight: 4,
          eyebrow: map.mapName,
          title: `Tactical timeout before ${round.displayRound}`,
          detail: `${round.timeoutCalled === "teamA" ? results.teamA.tag : results.teamB.tag} halt the slide and reset the callbook`,
        });
      }

      if (["force", "eco"].includes(round.roundType?.[round.winnerKey])) {
        cards.push({
          id: `${map.id}_upset_${round.roundNumber}`,
          weight: 6,
          eyebrow: map.mapName,
          title: `${round.winnerKey === "teamA" ? results.teamA.tag : results.teamB.tag} steal a ${round.roundType[round.winnerKey]} round`,
          detail: `${round.displayRound} · ${reasonLabel(round.reason)}`,
        });
      }
    });

    const mapPlayers = [
      ...(Array.isArray(map.teamAPlayers) ? map.teamAPlayers : []),
      ...(Array.isArray(map.teamBPlayers) ? map.teamBPlayers : []),
    ];
    const topMapPlayer = mapPlayers
      .filter((p) => p?.stats?.rating != null)
      .sort((left, right) => (right.stats?.rating ?? 0) - (left.stats?.rating ?? 0))[0];
    if (topMapPlayer) {
      cards.push({
        id: `${map.id}_map_star_${topMapPlayer.id}`,
        weight: 5,
        eyebrow: map.mapName,
        title: `${topMapPlayer.nickname} owned ${map.mapName}`,
        detail: `${topMapPlayer.stats?.kills ?? 0} kills · ${topMapPlayer.stats?.rating ?? 0} rating`,
      });
    }
  });

  return cards
    .sort((left, right) => right.weight - left.weight)
    .filter((card, index, source) => source.findIndex((entry) => entry.title === card.title) === index)
    .slice(0, 8);
}

function buildMapExpectancyCurve(map) {
  return map.rounds.map((round) => ({
    label: round.displayRound,
    teamA: roundMetric((round.preRoundExpectancy?.teamA ?? 0.5) * 100, 0),
    teamB: roundMetric((round.preRoundExpectancy?.teamB ?? 0.5) * 100, 0),
    winner: round.winnerKey,
  }));
}

function buildRoundSwing(roundSummary, mapName) {
  const series = buildExpectancySeries(roundSummary, mapName);
  if (!series.length) {
    return null;
  }

  const values = series.map((point) => point.teamA);
  const maxValue = Math.max(...values);
  const minValue = Math.min(...values);
  return {
    roundNumber: roundSummary.roundNumber,
    displayRound: roundSummary.displayRound,
    mapName,
    swing: roundMetric(maxValue - minValue, 0),
    start: values[0],
    finish: roundSummary.winnerKey === "teamA" ? 100 : 0,
  };
}

function buildAnalystDesk(results) {
  const rounds = results.maps.flatMap((map) =>
    map.rounds
      .map((roundSummary) => {
        const swing = buildRoundSwing(roundSummary, map.mapName);
        return swing ? { ...swing, summary: roundSummary } : null;
      })
      .filter(Boolean)
  );

  const biggestSwing = [...rounds].sort((left, right) => right.swing - left.swing)[0] ?? null;
  const clutchLeader = [...results.players].sort(
    (left, right) => right.clutchesWon - left.clutchesWon || right.rating - left.rating
  )[0] ?? null;
  const entryLeader = [...results.players].sort(
    (left, right) => right.openingKills - left.openingKills || right.rating - left.rating
  )[0] ?? null;

  const pistols = results.maps.flatMap((map) =>
    map.rounds.filter((round) => round.roundType?.teamA === "pistol" || round.roundType?.teamB === "pistol")
  );
  const pistolConversions = pistols.reduce(
    (totals, pistolRound) => {
      const map = results.maps.find((entry) => entry.mapName === pistolRound.mapName);
      const followupRound = map?.rounds.find((round) => round.roundNumber === pistolRound.roundNumber + 1);
      if (!followupRound) {
        return totals;
      }

      totals.total += 1;
      if (followupRound.winnerKey === pistolRound.winnerKey) {
        totals.converted += 1;
      }
      return totals;
    },
    { converted: 0, total: 0 }
  );

  return {
    biggestSwing,
    clutchLeader,
    entryLeader,
    pistolConversions,
  };
}

function formatRoundClock(totalSeconds) {
  const safeSeconds = Math.max(0, totalSeconds);
  return `${Math.floor(safeSeconds / 60)}:${String(safeSeconds % 60).padStart(2, "0")}`;
}

function clockLabelToSeconds(label) {
  if (!label || typeof label !== "string") {
    return 115;
  }

  const [minutes, seconds] = label.split(":").map((value) => Number.parseInt(value, 10));
  if (Number.isNaN(minutes) || Number.isNaN(seconds)) {
    return 115;
  }

  return minutes * 60 + seconds;
}

function useIsLandscape(enabled = true) {
  const getValue = () => (typeof window !== "undefined" ? window.innerWidth > window.innerHeight : true);
  const [isLandscape, setIsLandscape] = useState(getValue);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") {
      return undefined;
    }

    const syncOrientation = () => {
      setIsLandscape(window.innerWidth > window.innerHeight);
    };

    syncOrientation();
    window.addEventListener("resize", syncOrientation);
    window.addEventListener("orientationchange", syncOrientation);

    return () => {
      window.removeEventListener("resize", syncOrientation);
      window.removeEventListener("orientationchange", syncOrientation);
    };
  }, [enabled]);

  return isLandscape;
}

function MetricCard({ icon: Icon, label, value, tone = "default" }) {
  return <div className={classNames("rounded-lg border border-border bg-card/60 p-4", tone === "accent" && "border-accent/40")}><div className="mb-2 flex items-center gap-2 text-xs text-muted"><Icon size={15}/><span>{label}</span></div><div className="font-display text-3xl font-semibold text-text">{value}</div></div>;
}

function Panel({ title, subtitle, action, children, className = "", headerClassName = "" }) {
  return (
    <section className={classNames("panel rounded-xl p-5", className)}>
      {(title || subtitle || action) && (
        <div className={classNames("mb-4 flex flex-wrap items-start justify-between gap-4", headerClassName)}>
          <div>
            {title && <h2 className="font-display text-xl font-semibold text-text">{title}</h2>}
            {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

function SyncBanner() {
  const { language, syncStatus, snapshotError, lastSavedAt, onRetrySync, onExport, onImport } = useI18n();
  const ru = language === "ru";
  const labels = ru ? { loading: "Загрузка архива", pending: "Ожидает отправки", syncing: "Синхронизация с Neon", synced: "Архив сохранён в Neon", local: "Локальная проверка: Neon отключена", error: "Не удалось синхронизировать архив" } : { loading: "Loading archive", pending: "Waiting to sync", syncing: "Syncing with Neon", synced: "Archive saved to Neon", local: "Local preview: Neon disconnected", error: "Archive sync failed" };
  const failed = Boolean(snapshotError || syncStatus.error || syncStatus.storageFailed);
  return <div className="sync-banner" data-error={failed}><div role="status" aria-live="polite" className="flex min-w-0 flex-wrap items-center gap-2">{failed ? <AlertTriangle size={14}/> : <Save size={14}/>}<span>{snapshotError === "restore" ? (ru ? "Не удалось прочитать локальные данные; исходная копия сохранена без изменений." : "Local data could not be read; the original snapshot has been preserved.") : snapshotError || syncStatus.storageFailed ? (ru ? "Не удалось сохранить данные на устройстве. Экспортируй данные перед выходом." : "Could not save data on this device. Export your data before leaving.") : labels[syncStatus.state]}</span>{syncStatus.pending > 0 && <span className="text-muted">({syncStatus.pending})</span>}{lastSavedAt && !failed && <span className="hidden text-muted sm:inline">{ru ? "На устройстве" : "On device"}: {new Date(lastSavedAt).toLocaleTimeString(ru ? "ru-RU" : "en-GB", { hour: "2-digit", minute: "2-digit" })}</span>}</div><div className="flex items-center gap-2">{failed && <button type="button" onClick={onRetrySync} className="quiet-action">{ru ? "Повторить" : "Retry"}</button>}<button type="button" onClick={onExport} className="quiet-action"><Download size={14}/>{ru ? "Экспорт" : "Export"}</button><button type="button" onClick={onImport} className="quiet-action"><Upload size={14}/>{ru ? "Импорт" : "Import"}</button></div></div>;
}

function TopNav({ activeView, onNavigate, siteMode, onSiteModeChange }) {
  const { language, setLanguage, t } = useI18n();
  return <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-md"><div className="mx-auto flex max-w-[1760px] flex-wrap items-center gap-4 px-5 py-3"><button type="button" onClick={() => onNavigate("home")} className="flex shrink-0 items-center gap-3" aria-label={t("nav_home")}><span className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent text-bg"><Crosshair size={23}/></span><span className="text-left"><span className="block font-display text-lg font-semibold">CS2 Match Desk</span><span className="block text-xs text-muted">{language === "ru" ? "Каждый раунд имеет значение" : "Every round matters"}</span></span></button><nav aria-label={language === "ru" ? "Основная навигация" : "Main navigation"} className="desk-nav flex-1">{NAV_ITEMS.map(item => { const Icon = item.icon; return <button type="button" key={item.id} onClick={() => onNavigate(item.id)} aria-current={activeView === item.id || (activeView === "veto" && item.id === "match-setup") ? "page" : undefined} aria-label={t("nav_" + item.id.replaceAll("-", "_"))}><Icon size={17}/><span>{t("nav_" + item.id.replaceAll("-", "_"))}</span></button>; })}</nav><div className="flex items-center gap-3"><SiteModeSwitch siteMode={siteMode} onChange={onSiteModeChange} compact/><button type="button" className="quiet-action" onClick={() => setLanguage(language === "ru" ? "en" : "ru")} aria-label={language === "ru" ? "Switch to English" : "Переключить на русский"}>{language.toUpperCase()}</button></div></div></header>;
}

function MobileHeader({ activeView, siteMode, onSiteModeChange, language, onLanguageChange }) {
  const { t } = useI18n();
  const nav = activeView === "veto" ? "match-setup" : activeView;
  return <header className="sticky top-0 z-30 border-b border-border bg-surface/95 px-4 py-3 backdrop-blur-md"><div className="flex items-center justify-between gap-3"><div className="min-w-0"><div className="text-xs text-muted">CS2 Match Desk</div><div className="truncate font-display text-xl font-semibold">{t("nav_" + nav.replaceAll("-", "_"))}</div></div><div className="flex items-center gap-2"><SiteModeSwitch siteMode={siteMode} onChange={onSiteModeChange} compact/><button type="button" onClick={() => onLanguageChange(language === "ru" ? "en" : "ru")} className="quiet-action" aria-label={language === "ru" ? "Switch to English" : "Переключить на русский"}>{language.toUpperCase()}</button></div></div></header>;
}

function MobileBottomNav({ activeView, onNavigate }) {
  const { t, language } = useI18n();
  const [more, setMore] = useState(false);
  const primary = NAV_ITEMS.filter(item => ["home", "teams", "match-setup", "history"].includes(item.id));
  return <><nav aria-label={language === "ru" ? "Основная навигация" : "Main navigation"} className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 px-2 pt-2 backdrop-blur-md" style={{ paddingBottom: "max(.5rem, env(safe-area-inset-bottom))" }}><div className="grid grid-cols-5 gap-1">{primary.map(item => { const Icon = item.icon; return <button type="button" key={item.id} onClick={() => onNavigate(item.id)} aria-current={activeView === item.id ? "page" : undefined} className={classNames("flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg p-1 text-[11px]", activeView === item.id ? "bg-card text-accent" : "text-muted")}><Icon size={18}/><span>{t("nav_" + item.id.replaceAll("-", "_"))}</span></button>; })}<button type="button" aria-haspopup="dialog" onClick={() => setMore(true)} className="flex min-h-12 flex-col items-center justify-center gap-1 text-[11px] text-muted"><Plus size={18}/>{language === "ru" ? "Ещё" : "More"}</button></div></nav><Dialog open={more} onOpenChange={setMore}><DialogContent><DialogHeader><DialogTitle>{language === "ru" ? "Разделы" : "More sections"}</DialogTitle><DialogDescription>{language === "ru" ? "Трансляция, результаты и статистика" : "Live match, results and statistics"}</DialogDescription></DialogHeader><div className="grid gap-2">{NAV_ITEMS.filter(item => !primary.includes(item)).map(item => { const Icon = item.icon; return <button key={item.id} type="button" onClick={() => { onNavigate(item.id); setMore(false); }} className="flex items-center gap-3 rounded-lg border border-border p-4 text-left"><Icon size={20}/>{t("nav_" + item.id.replaceAll("-", "_"))}</button>; })}</div></DialogContent></Dialog></>;
}



function HomeView({ teams, history, mobile = false, onQuickStart, onOpenTeams, onOpenHistory, onOpenResult }) {
  const { language } = useI18n();
  const ru = language === "ru";
  const topTeams = [...teams].sort((a, b) => getTeamStrength(b) - getTeamStrength(a)).slice(0, 4);
  const contenders = topTeams.slice(0, 2);
  return (
    <div className="space-y-6">
      <section className="match-desk overflow-hidden rounded-2xl border border-border">
        <div className="match-desk-heading flex flex-wrap items-start justify-between gap-4 p-5 sm:p-8">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm text-muted"><Crosshair size={16} />{ru ? "Матч-центр" : "Match centre"}</div>
            <h1 className="font-display text-4xl font-semibold leading-tight sm:text-5xl">{ru ? "Следующая серия — твоя." : "Your next series starts here."}</h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-muted">{ru ? "Собери составы, проведи veto и проследи за каждым раундом. От первой пистолетки до последнего клатча." : "Build your lineups, run the veto and follow every round. From the opening pistol to the final clutch."}</p>
          </div>
          <span className="rounded-full border border-border px-3 py-1 text-xs text-muted">MR12 · BO1 / BO3 / BO5</span>
        </div>
        <div className="grid items-center gap-5 px-5 py-6 sm:grid-cols-[1fr_auto_1fr] sm:px-8">
          {contenders.length < 2 ? <p className="text-muted">{ru ? "Создай две команды, чтобы начать серию." : "Create two teams to start a series."}</p> : contenders.map((team, index) => (
            <div key={team.id} className={classNames("flex min-w-0 items-center gap-4", index === 1 && "sm:col-start-3")}>
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-border bg-surface">{renderLogo(team.logo, team.tag?.slice(0, 2))}</div>
              <div className="min-w-0"><div className="text-sm text-muted">{team.region} / {team.tag}</div><div className="truncate font-display text-3xl font-semibold">{team.name}</div><div className="mt-1 text-xs text-muted">{team.players.length} {ru ? "игроков" : "players"} · {ru ? "сила" : "strength"} {getTeamStrength(team)}</div></div>
              {index === 0 && <span className="hidden text-2xl text-muted sm:absolute sm:left-1/2 sm:block sm:-translate-x-1/2" aria-hidden="true">vs</span>}
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border bg-surface/70 px-5 py-5 sm:px-8">
          <div className="flex items-center gap-2 text-sm text-muted"><Shield size={16} />{ru ? "Экономика, тактика и форма решают вместе" : "Economy, tactics and form all play a part"}</div>
          <button type="button" onClick={contenders.length < 2 ? onOpenTeams : onQuickStart} className="primary-action"><Play size={17} />{contenders.length < 2 ? (ru ? "Создать команды" : "Build teams") : (ru ? "Настроить матч" : "Set up a match")}</button>
        </div>
      </section>
      <div className={classNames("grid gap-6", !mobile && "lg:grid-cols-[1fr_1.1fr]")}>
        <Panel title={ru ? "Команды в игре" : "The contenders"} subtitle={ru ? "Твои составы, отсортированные по силе" : "Your lineups, ranked by strength"} action={<button type="button" onClick={onOpenTeams} className="quiet-action">{ru ? "Управление" : "Manage"}<Users size={16} /></button>}>
          <div className="divide-y divide-border">
            {topTeams.map((team, index) => <div key={team.id} className="flex items-center gap-3 py-4"><span className="w-5 text-sm text-muted">{index + 1}</span><div className="flex h-10 w-10 items-center justify-center rounded-lg bg-surface">{renderLogo(team.logo, team.tag)}</div><div className="min-w-0 flex-1"><div className="truncate font-semibold">{team.name}</div><div className="text-xs text-muted">{team.players.find(p => p.isCaptain)?.nickname ?? team.coach.nickname} · {team.region}</div></div><span className="numbers text-xl">{getTeamStrength(team)}</span></div>)}
            {!topTeams.length && <p className="py-6 text-sm text-muted">{ru ? "Добавь первый состав в менеджере команд." : "Add your first lineup in team management."}</p>}
          </div>
        </Panel>
        <Panel title={ru ? "Последние серии" : "Recent series"} subtitle={ru ? "Результаты и разбор сыгранных матчей" : "Results and analysis from your archive"} action={<button type="button" onClick={onOpenHistory} className="quiet-action"><History size={16} />{ru ? "Весь архив" : "All matches"}</button>}>
          {!history.length ? <div className="flex min-h-52 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border p-6 text-center"><Trophy size={30} className="text-muted"/><div className="font-semibold">{ru ? "Первая серия ещё впереди" : "The first series is still to come"}</div><p className="max-w-xs text-sm text-muted">{ru ? "Заверши матч — здесь появятся счёт, MVP и подробная статистика." : "Finish a match to see its score, MVP and detailed statistics here."}</p></div> : <div className="divide-y divide-border">{history.slice(0, 5).map(entry => <button type="button" key={entry.id} onClick={() => onOpenResult?.(entry)} className="match-result-row"><div className="min-w-0"><div className="truncate font-semibold">{entry.teams}</div><div className="mt-1 text-xs text-muted">{new Date(entry.date).toLocaleDateString(ru ? "ru-RU" : "en-GB")} · {entry.data?.format ?? "BO3"} · MVP {entry.mvp}</div></div><span className="numbers shrink-0 text-2xl">{entry.score}</span></button>)}</div>}
        </Panel>
      </div>
    </div>
  );
}

function SideRail({ selectedTeam, currentMatch, lastSavedAt, onExport, onImport }) {
  const { t } = useI18n();
  return (
    <div className="space-y-6">
      <Panel title="Control Rail" subtitle="Fast access to save, export, import, and current live status.">
        <div className="space-y-3">
          <button type="button" onClick={onExport} className="flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-card/70 px-4 py-3 text-sm text-text hover:border-accent/40">
            <Download size={16} />
            {t("export_all_data")}
          </button>
          <button type="button" onClick={onImport} className="flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-card/70 px-4 py-3 text-sm text-text hover:border-accent/40">
            <Upload size={16} />
            {t("import_data")}
          </button>
          <div className="rounded-xl border border-border bg-surface/80 p-4 text-sm text-muted">
            <div className="mb-1 uppercase tracking-[0.2em] text-xs">Autosave</div>
            <div>{lastSavedAt ? new Date(lastSavedAt).toLocaleString() : t("not_saved")}</div>
          </div>
        </div>
      </Panel>
      {selectedTeam && (
        <Panel title="Selected Team" subtitle="Live quick glance for the active roster.">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-surface">{renderLogo(selectedTeam.logo)}</div>
            <div>
              <div className="font-display text-2xl text-text">{selectedTeam.name}</div>
              <div className="text-sm text-muted">
                {selectedTeam.region} · {selectedTeam.players.length} players
              </div>
            </div>
          </div>
          <div className="mt-4 space-y-3">
            {selectedTeam.players.map((player) => (
              <div key={player.id} className="rounded-xl border border-border bg-card/60 p-3">
                <div className="flex items-center justify-between">
                  <div className="font-display text-lg text-text">{player.nickname}</div>
                  <div className="numbers text-sm">{compositeRating(player)}</div>
                </div>
                <div className="text-xs uppercase tracking-[0.2em] text-muted">{player.role}</div>
              </div>
            ))}
          </div>
        </Panel>
      )}
      {currentMatch && (
        <Panel title="Live Status" subtitle="Series state follows the current match snapshot.">
          <div className="space-y-3 text-sm text-muted">
            <div className="flex items-center justify-between">
              <span>Status</span>
              <span className="rounded-full border border-accent/40 bg-accent/10 px-3 py-1 text-accent">
                {currentMatch.status}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Format</span>
              <span className="numbers text-text">{currentMatch.format}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Series Score</span>
              <span className="numbers text-text">
                {currentMatch.seriesScore.teamA}-{currentMatch.seriesScore.teamB}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Timeouts</span>
              <span className="numbers text-text">
                {currentMatch.timeoutsRemaining.teamA} / {currentMatch.timeoutsRemaining.teamB}
              </span>
            </div>
          </div>
        </Panel>
      )}
    </div>
  );
}

function ToastStack({ toasts, onDismiss }) {
  return (
    <div className="fixed right-4 top-20 z-50 flex w-[calc(100vw-2rem)] max-w-[360px] flex-col gap-3">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={classNames(
            "glass animate-float-in rounded-2xl border px-4 py-3 shadow-glow",
            toast.tone === "error" ? "border-red-500/40" : "border-accent/30"
          )}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              {toast.tone === "error" ? <AlertTriangle size={18} className="text-red-400" /> : <Check size={18} className="text-accent" />}
              <span className="text-sm text-text">{toast.message}</span>
            </div>
            <button type="button" onClick={() => onDismiss(toast.id)} className="text-muted hover:text-text">
              <X size={16} />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

function ConfirmModal({ title, message, onCancel, onConfirm }) {
  const { language } = useI18n();
  return <Dialog open onOpenChange={open => { if (!open) onCancel(); }}><DialogContent><DialogHeader><DialogTitle className="flex items-center gap-2"><AlertTriangle size={20}/>{title}</DialogTitle><DialogDescription>{message}</DialogDescription></DialogHeader><div className="mt-4 flex justify-end gap-3"><button type="button" onClick={onCancel} className="quiet-action">{language === "ru" ? "Отмена" : "Cancel"}</button><button type="button" onClick={onConfirm} className="rounded-lg border border-red-400/50 bg-red-500/10 px-4 py-3 text-sm text-red-200">{language === "ru" ? "Подтвердить" : "Confirm"}</button></div></DialogContent></Dialog>;
}

function ImportModal({ onMerge, onReplace, onCancel, counts }) {
  const { language } = useI18n();
  const ru = language === "ru";
  return <Dialog open onOpenChange={open => { if (!open) onCancel(); }}><DialogContent><DialogHeader><DialogTitle>{ru ? "Импорт данных" : "Import data"}</DialogTitle><DialogDescription>{ru ? "Объединение сохраняет текущие данные. Замена удалит команды и матчи, отсутствующие в файле; перед ней создаётся локальная резервная копия." : "Merge keeps existing data. Replace removes teams and matches not in this file; a local backup is created first."}</DialogDescription></DialogHeader><p className="text-sm text-muted">{ru ? "Команд" : "Teams"}: {counts?.teams ?? 0} · {ru ? "Матчей" : "Matches"}: {counts?.matches ?? 0}</p><div className="flex flex-wrap gap-3"><button type="button" onClick={onMerge} className="primary-action">{ru ? "Объединить" : "Merge"}</button><button type="button" onClick={onReplace} className="rounded-lg border border-red-400/50 px-4 py-3 text-sm text-red-200">{ru ? "Заменить данные" : "Replace data"}</button><button type="button" onClick={onCancel} className="quiet-action">{ru ? "Отмена" : "Cancel"}</button></div></DialogContent></Dialog>;
}

function RatingBar({ value }) {
  const tone = getCompositeColor(value);
  const colorClass =
    tone === "green"
      ? "bg-emerald-400"
      : tone === "yellow"
        ? "bg-amber-400"
        : "bg-red-400";
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-sm">
        <span className="uppercase tracking-[0.2em] text-muted">Composite Rating</span>
        <span className="numbers">{value}</span>
      </div>
      <div className="stat-track h-2 overflow-hidden rounded-full">
        <div className={classNames("h-full rounded-full", colorClass)} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

const skillHints = {
  Aim: ["Точность стрельбы и шанс хедшота", "Duel accuracy and headshots"],
  "Game Sense": ["Чтение игры, особенно на фланге и ретейке", "Reads, especially on flanks and retakes"],
  Clutch: ["Шанс выиграть дуэль последним в живых", "Duel odds when last alive"],
  Utility: ["Запас гранат, урон и помощь флешками", "Grenade loadout, damage and flashes"],
  "Entry Fragging": ["Первые дуэли и выходы на точку", "Opening duels and site entries"],
  Consistency: ["Снижает разброс формы на карте и в дуэлях", "Reduces variation across maps and duels"],
};

function StatSlider({ label, value, onChange }) {
  const { language } = useI18n();
  const hint = skillHints[label]?.[language === "ru" ? 0 : 1];
  return (
    <label className="block">
      <div className="mb-1 flex items-center justify-between text-sm">
        <span className="text-muted">{label}</span>
        <span className="numbers">{value}</span>
      </div>
      <div className="flex items-center gap-3">
        <input
          type="range"
          min="0"
          max="100"
          value={value}
          onChange={(event) => onChange(clamp(Number(event.target.value), 0, 100))}
          className="h-2 flex-1 cursor-pointer accent-[#f5a623]"
        />
        <input
          type="number"
          min="0"
          max="100"
          value={value}
          onChange={(event) => onChange(clamp(Number(event.target.value || 0), 0, 100))}
          className="numbers w-16 rounded-lg border border-border bg-surface px-2 py-1 text-sm text-text"
        />
      </div>
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

function MapPreferenceEditor({ title, maps, onChange }) {
  const available = MAP_POOL.filter((map) => !maps.includes(map));

  const move = (index, direction) => {
    const next = [...maps];
    const target = index + direction;
    if (target < 0 || target >= next.length) {
      return;
    }
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };

  return (
    <div className="rounded-2xl border border-border bg-card/60 p-4">
      <div className="mb-3 font-display text-xl text-text">{title}</div>
      <div className="space-y-2">
        {maps.map((map, index) => (
          <div key={map} className="flex items-center justify-between rounded-xl border border-border bg-surface/70 px-3 py-2">
            <div className="flex items-center gap-3">
              <span className="numbers text-sm text-accent">{index + 1}</span>
              <span className="font-display text-lg text-text">{map}</span>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => move(index, -1)} className="rounded-lg border border-border p-1 text-muted hover:text-text">
                <ChevronUp size={16} />
              </button>
              <button type="button" onClick={() => move(index, 1)} className="rounded-lg border border-border p-1 text-muted hover:text-text">
                <ChevronDown size={16} />
              </button>
              <button
                type="button"
                onClick={() => onChange(maps.filter((value) => value !== map))}
                className="rounded-lg border border-border p-1 text-muted hover:text-red-300"
              >
                <X size={16} />
              </button>
            </div>
          </div>
        ))}
      </div>
      {available.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {available.map((map) => (
            <button
              key={map}
              type="button"
              onClick={() => onChange([...maps, map])}
              className="rounded-full border border-border px-3 py-1 text-sm text-muted hover:border-accent/40 hover:text-text"
            >
              + {map}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function PlayerEditorCard({ player, players, onChange, onRemove, onSetCaptain }) {
  const {language}=useI18n();
  const totalRating = compositeRating(player);
  return (
    <div className="rounded-2xl border border-border bg-card/70 p-4">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <div className="font-display text-2xl text-text">{player.nickname || "New Player"}</div>
          <div className="text-sm text-muted">{player.role}</div>
          <input type="url" maxLength={500} placeholder={language==="ru"?"Фото для эфира · https://":"Portrait · https://"} className="mt-2 w-full bg-surface rounded-lg p-2 text-sm" value={player.portrait??""} onChange={e=>onChange({...player,portrait:e.target.value})}/>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-muted">
            <input
              type="radio"
              name="captain"
              checked={player.isCaptain}
              onChange={() => onSetCaptain(player.id)}
            />
            Captain
          </label>
          <button
            type="button"
            onClick={onRemove}
            disabled={players.length <= 1}
            className="rounded-lg border border-border p-2 text-muted hover:text-red-300 disabled:opacity-40"
          >
            <Trash2 size={16} />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm text-muted">
          Real Name
          <input
            type="text"
            value={player.name}
            onChange={(event) => onChange({ ...player, name: event.target.value })}
            className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-text"
          />
        </label>
        <label className="text-sm text-muted">
          Nickname
          <input
            type="text"
            value={player.nickname}
            onChange={(event) => onChange({ ...player, nickname: event.target.value })}
            className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-text"
          />
        </label>
        <label className="text-sm text-muted">
          Role
          <select
            value={player.role}
            onChange={(event) => onChange({ ...player, role: event.target.value })}
            className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-text"
          >
            {ROLES.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-muted">
          Nationality
          <input
            type="text"
            value={player.nationality}
            onChange={(event) => onChange({ ...player, nationality: event.target.value })}
            className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-text"
          />
        </label>
        <label className="text-sm text-muted">
          Age
          <input
            type="number"
            min="16"
            max="45"
            value={player.age}
            onChange={(event) => onChange({ ...player, age: clamp(Number(event.target.value || 16), 16, 45) })}
            className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-text"
          />
        </label>
      </div>
      <div className="mt-4">
        <RatingBar value={totalRating} />
      </div>
      <div className="mt-4 grid grid-cols-2 gap-4">
        <StatSlider label="Aim" value={player.aim} onChange={(value) => onChange({ ...player, aim: value })} />
        <StatSlider label="Game Sense" value={player.gameSense} onChange={(value) => onChange({ ...player, gameSense: value })} />
        <StatSlider label="Clutch" value={player.clutch} onChange={(value) => onChange({ ...player, clutch: value })} />
        <StatSlider label="Utility" value={player.utility} onChange={(value) => onChange({ ...player, utility: value })} />
        <StatSlider label="Entry Fragging" value={player.entry} onChange={(value) => onChange({ ...player, entry: value })} />
        <StatSlider label="Consistency" value={player.consistency} onChange={(value) => onChange({ ...player, consistency: value })} />
      </div>
      <PlayerStyle player={player} onChange={onChange} ru={language==="ru"}/>
    </div>
  );
}

function TeamsView({
  teams,
  mobile = false,
  selectedTeamId,
  teamDraft,
  isNewTeam,
  onSelectTeam,
  onDraftChange,
  onNewTeam,
  onSaveTeam,
  onDeleteTeam,
  onExport,
  onImport,
}) {
  const { t,language } = useI18n();
  const logoInputRef = useRef(null);
  const rosterWarning = teamDraft.players.length !== 5 ? "Teams must have exactly 5 players to enter match setup." : null;

  const updateDraft = (updater) => {
    onDraftChange((current) => (typeof updater === "function" ? updater(current) : updater));
  };

  const setCaptain = (captainId) => {
    updateDraft((current) => ({
      ...current,
      captainId,
      players: ensureExactlyOneCaptain(current.players, captainId),
    }));
  };

  const onLogoFile = async (event) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    updateDraft((current) => ({ ...current, logo: String(dataUrl) }));
    event.target.value = "";
  };

  return (
    <div className={classNames("grid gap-6", mobile ? "grid-cols-1" : "grid-cols-[320px_1fr]")}>
      <Panel
        title={t("team_manager")}
        subtitle="Create, edit, and tune rosters, coaches, captains, and map pools."
        className="h-fit"
        action={
          <button
            type="button"
            onClick={onNewTeam}
            className="flex items-center gap-2 rounded-xl border border-accent bg-accent/10 px-3 py-2 text-sm text-accent"
          >
            <Plus size={16} />
            {t("new_team")}
          </button>
        }
      >
        <div className="mb-4 flex gap-2">
          <button type="button" onClick={onExport} className="flex-1 rounded-xl border border-border bg-card/70 px-3 py-2 text-sm text-text hover:border-accent/40">
            Export
          </button>
          <button type="button" onClick={onImport} className="flex-1 rounded-xl border border-border bg-card/70 px-3 py-2 text-sm text-text hover:border-accent/40">
            Import
          </button>
        </div>
        <div className="space-y-3">
          {teams.map((team) => (
            <button
              key={team.id}
              type="button"
              onClick={() => onSelectTeam(team.id)}
              className={classNames(
                "w-full rounded-2xl border p-4 text-left transition",
                selectedTeamId === team.id
                  ? "border-accent bg-accent/10"
                  : "border-border bg-card/60 hover:border-accent/30"
              )}
            >
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-surface">
                  {renderLogo(team.logo)}
                </div>
                <div>
                  <div className="font-display text-2xl text-text">
                    {team.name} <span className="text-sm text-muted">[{team.tag}]</span>
                  </div>
                  <div className="text-sm text-muted">
                    {team.region} · Strength {getTeamStrength(team)}
                  </div>
                </div>
              </div>
            </button>
          ))}
        </div>
      </Panel>
      <div className="space-y-6">
        <Panel
          title={isNewTeam ? "New Team" : "Team Detail"}
          subtitle="Every change updates the full simulation profile: economy tendencies, vetoes, and map performance."
          action={
            <div className="flex gap-2">
              <button type="button" onClick={onSaveTeam} className="flex items-center gap-2 rounded-xl border border-accent bg-accent/10 px-4 py-2 text-sm text-accent">
                <Save size={16} />
                {t("save_team")}
              </button>
              {!isNewTeam && (
                <button type="button" onClick={onDeleteTeam} className="flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm text-red-300">
                  <Trash2 size={16} />
                  {t("delete_team")}
                </button>
              )}
            </div>
          }
        >
          <div className={classNames("grid gap-6", mobile ? "grid-cols-1" : "grid-cols-[1fr_320px]")}>
            <div className="space-y-5">
              <div className={classNames("grid gap-4", mobile ? "grid-cols-1" : "grid-cols-2")}>
                <label className="text-sm text-muted">
                  Team Name
                  <input
                    type="text"
                    value={teamDraft.name}
                    onChange={(event) => updateDraft((current) => ({ ...current, name: event.target.value }))}
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-text"
                  />
                </label>
                <label className="text-sm text-muted">
                  Tag
                  <input
                    type="text"
                    maxLength="5"
                    value={teamDraft.tag}
                    onChange={(event) => updateDraft((current) => ({ ...current, tag: event.target.value.toUpperCase().slice(0, 5) }))}
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-text"
                  />
                </label>
                <label className="text-sm text-muted">
                  Region
                  <select
                    value={teamDraft.region}
                    onChange={(event) => updateDraft((current) => ({ ...current, region: event.target.value }))}
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-text"
                  >
                    {REGIONS.map((region) => (
                      <option key={region} value={region}>
                        {region}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm text-muted">
                    Logo / Emoji / Image URL / PNG
                    <div className="mt-1 flex gap-2">
                      <input
                        type="text"
                        value={teamDraft.logo}
                        onChange={(event) => updateDraft((current) => ({ ...current, logo: event.target.value }))}
                        className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-text"
                      />
                      <button type="button" onClick={() => logoInputRef.current?.click()} className="rounded-xl border border-border px-3 py-2 text-sm text-text">
                        Upload PNG
                      </button>
                      <input
                        ref={logoInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        className="hidden"
                        onChange={onLogoFile}
                      />
                    </div>
                    <span className="mt-2 block text-xs text-muted">
                      PNG, JPG, SVG, and WebP logos are converted to a local data URL and saved in browser storage.
                    </span>
                </label>
              </div>
              <div className={classNames("grid gap-4", mobile ? "grid-cols-1" : "grid-cols-2")}>
                <label className="text-sm text-muted">
                  Coach Name
                  <input
                    type="text"
                    value={teamDraft.coach.name}
                    onChange={(event) =>
                      updateDraft((current) => ({
                        ...current,
                        coach: { ...current.coach, name: event.target.value },
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-text"
                  />
                </label>
                <label className="text-sm text-muted">
                  Coach Nickname
                  <input
                    type="text"
                    value={teamDraft.coach.nickname}
                    onChange={(event) =>
                      updateDraft((current) => ({
                        ...current,
                        coach: { ...current.coach, nickname: event.target.value },
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-text"
                  />
                </label>
              </div>
              <div className={classNames("grid gap-4", mobile ? "grid-cols-1" : "grid-cols-3")}>
                <StatSlider
                  label="Tactical Rating"
                  value={teamDraft.coach.tacticalRating}
                  onChange={(value) =>
                    updateDraft((current) => ({
                      ...current,
                      coach: { ...current.coach, tacticalRating: value },
                    }))
                  }
                />
                <StatSlider
                  label="Motivation Rating"
                  value={teamDraft.coach.motivationRating}
                  onChange={(value) =>
                    updateDraft((current) => ({
                      ...current,
                      coach: { ...current.coach, motivationRating: value },
                    }))
                  }
                />
                <StatSlider
                  label="Map Knowledge"
                  value={teamDraft.coach.mapKnowledge}
                  onChange={(value) =>
                    updateDraft((current) => ({
                      ...current,
                      coach: { ...current.coach, mapKnowledge: value },
                    }))
                  }
                />
              </div>
            </div>
            <div className="rounded-2xl border border-border bg-card/60 p-4">
              <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-border bg-surface">
                {renderLogo(teamDraft.logo)}
              </div>
              <div className="mt-4 font-display text-3xl text-text">
                {teamDraft.name || "Unnamed Team"}
              </div>
              <div className="mt-1 text-sm text-muted">
                {teamDraft.region} · {teamDraft.tag}
              </div>
              <div className="mt-4 space-y-4">
                <RatingBar
                  value={Math.round(
                    teamDraft.players.length
                      ? teamDraft.players.reduce((sum, player) => sum + compositeRating(player), 0) /
                          teamDraft.players.length
                      : 0
                  )}
                />
                <div className="rounded-xl border border-border bg-surface/80 p-4">
                  <div className="mb-2 text-xs uppercase tracking-[0.2em] text-muted">Derived Bans</div>
                  <div className="flex flex-wrap gap-2">
                    {deriveBannedMaps(teamDraft).length === 0 && <span className="text-sm text-muted">None</span>}
                    {deriveBannedMaps(teamDraft).map((map) => (
                      <span key={map} className="rounded-full border border-border px-3 py-1 text-sm text-muted">
                        {map}
                      </span>
                    ))}
                  </div>
                </div>
                {rosterWarning && (
                  <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
                    {rosterWarning}
                  </div>
                )}
              </div>
            </div>
          </div>
        </Panel>
        <TacticalDesk team={teamDraft} update={updateDraft} ru={language==="ru"}/>
        <div className={classNames("grid gap-6", mobile ? "grid-cols-1" : "grid-cols-2")}>
          <MapPreferenceEditor
            title="Captain / Team Preferred Maps"
            maps={teamDraft.preferredMaps}
            onChange={(maps) => updateDraft((current) => ({ ...current, preferredMaps: maps }))}
          />
          <MapPreferenceEditor
            title="Coach Preferred Maps"
            maps={teamDraft.coach.preferredMaps}
            onChange={(maps) =>
              updateDraft((current) => ({
                ...current,
                coach: { ...current.coach, preferredMaps: maps },
              }))
            }
          />
        </div>
        <Panel
          title="Roster"
          subtitle="Exactly five players are required for match simulation."
          action={
            <button
              type="button"
              disabled={teamDraft.players.length >= 5}
              onClick={() =>
                updateDraft((current) => ({
                  ...current,
                  players: [...current.players, createBlankPlayer(current.players.length + 1)],
                }))
              }
              className="flex items-center gap-2 rounded-xl border border-border px-4 py-2 text-sm text-text disabled:opacity-40"
            >
              <Plus size={16} />
              Add Player
            </button>
          }
        >
          <div className="space-y-4">
            {teamDraft.players.map((player) => (
              <PlayerEditorCard
                key={player.id}
                player={player}
                players={teamDraft.players}
                onSetCaptain={setCaptain}
                onRemove={() =>
                  updateDraft((current) => ({
                    ...current,
                    players: current.players.filter((candidate) => candidate.id !== player.id),
                  }))
                }
                onChange={(nextPlayer) =>
                  updateDraft((current) => ({
                    ...current,
                    players: current.players.map((candidate) =>
                      candidate.id === player.id ? nextPlayer : candidate
                    ),
                  }))
                }
              />
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}

function TeamSetupPreview({ team }) {
  if (!team) {
    return (
      <div className="rounded-2xl border border-dashed border-border p-5 text-sm text-muted">
        Select a team.
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-border bg-card/70 p-5">
      <div className="flex items-center gap-4">
        <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-border bg-surface">
          {renderLogo(team.logo)}
        </div>
        <div>
          <div className="font-display text-3xl text-text">
            {team.name} <span className="text-sm text-muted">[{team.tag}]</span>
          </div>
          <div className="text-sm text-muted">
            {team.region} · Coach {team.coach.nickname} · Strength {getTeamStrength(team)}
          </div>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {team.preferredMaps.slice(0, 4).map((map, index) => (
          <span key={map} className="rounded-full border border-border px-3 py-1 text-sm text-muted">
            #{index + 1} {map}
          </span>
        ))}
      </div>
    </div>
  );
}

function MatchSetupView({ teams, setup, mobile = false, onSetupChange, onStartVeto, canStartMatch, matchHistory = [] }) {
  const { t, language } = useI18n();
  const ru = language === "ru";
  const teamA = teams.find((team) => team.id === setup.teamAId);
  const teamB = teams.find((team) => team.id === setup.teamBId);

  return (
    <div className="space-y-6">
      <Panel
        title={t("match_setup")}
        subtitle={ru ? "Выбери соперников, формат и скорость. Затем начнётся veto." : "Pick the lineups, format and speed, then start the veto."}
        action={
          <div className="flex flex-wrap items-center gap-3">
            {!mobile && <button type="button" disabled={!canStartMatch} onClick={() => onStartVeto(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-sky-300/50 bg-sky-300/10 px-4 py-3 font-semibold text-sky-200 disabled:opacity-40">
              <Maximize size={16} />{ru ? "Запустить Stream" : "Start Stream"}
            </button>}
            <button type="button" onClick={() => onStartVeto()} disabled={!canStartMatch} className="primary-action">
              <Play size={16} />{t("start_veto")}
            </button>
          </div>
        }
      >
        <div className={classNames("grid gap-6", mobile ? "grid-cols-1" : "grid-cols-2")}>
          <div className="space-y-4">
            <label className="block text-sm text-muted">{ru ? "Команда A" : "Team A"}<select
                value={setup.teamAId}
                onChange={(event) => onSetupChange((current) => ({ ...current, teamAId: event.target.value }))}
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-text"
              >
                {teams.map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </select>
            </label>
            <TeamSetupPreview team={teamA} />
          </div>
          <div className="space-y-4">
            <label className="block text-sm text-muted">{ru ? "Команда B" : "Team B"}<select
                value={setup.teamBId}
                onChange={(event) => onSetupChange((current) => ({ ...current, teamBId: event.target.value }))}
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-text"
              >
                {teams.map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </select>
            </label>
            <TeamSetupPreview team={teamB} />
          </div>
        </div>
      </Panel>
      <Panel title={ru ? "Событие" : "Event context"} subtitle={ru ? "Сохраняется в архиве. Необязательные параметры для фильтров статистики." : "Saved with the match for archive and statistics filters."}>
        <div className={classNames("grid gap-4", mobile ? "grid-cols-1" : "grid-cols-2")}>
          <label className="block text-sm text-muted">{ru ? "Турнир" : "Tournament"}<input
              type="text"
              value={setup.tournamentName}
              onChange={(event) => onSetupChange((current) => ({ ...current, tournamentName: event.target.value }))}
              className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-text"
            />
          </label>
          <label className="block text-sm text-muted">{ru ? "Стадия" : "Stage"}<select
              value={setup.stage}
              onChange={(event) => onSetupChange((current) => ({ ...current, stage: event.target.value }))}
              className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-text"
            >
              {TOURNAMENT_STAGES.map((stage) => (
                <option key={stage} value={stage}>
                  {stage}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm text-muted">{ru ? "Тип события" : "Event Type"}<div className="mt-1 flex gap-2">
              {EVENT_TYPES.map((eventType) => (
                <button
                  key={eventType}
                  type="button"
                  onClick={() => onSetupChange((current) => ({ ...current, eventType }))}
                  className={classNames(
                    "rounded-xl border px-4 py-2 text-sm",
                    setup.eventType === eventType
                      ? "border-accent bg-accent/10 text-accent"
                      : "border-border bg-card/70 text-muted"
                  )}
                >
                  {eventType}
                </button>
              ))}
            </div>
          </label>
          <label className="block text-sm text-muted">{ru ? "Дата матча" : "Match Date"}<input
              type="date"
              value={setup.matchDate}
              onChange={(event) => onSetupChange((current) => ({ ...current, matchDate: event.target.value }))}
              className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-text"
            />
          </label>
        </div>
      </Panel>
      <Preparation a={teamA} b={teamB} entries={matchHistory} setup={setup} ru={ru}/>
      <div className={classNames("grid gap-6", mobile ? "grid-cols-1" : "grid-cols-[1fr_360px]")}>
        <Panel title={t("series_rules")} subtitle={ru ? "MR12, экономика и овертаймы. Формат определяет число карт для победы." : "MR12, economy and overtime. The format determines the maps needed to win."}>
          <div className={classNames("grid gap-4", mobile ? "grid-cols-1" : "grid-cols-3")}>
            <div>
              <div className="mb-2 text-xs uppercase tracking-[0.2em] text-muted">{ru ? "Формат" : "Format"}</div>
              <div className="flex gap-2">
                {MATCH_FORMATS.map((format) => (
                  <button
                    key={format}
                    type="button"
                    onClick={() => onSetupChange((current) => ({ ...current, format }))}
                    className={classNames(
                      "rounded-xl border px-4 py-2 text-sm",
                      setup.format === format
                        ? "border-accent bg-accent/10 text-accent"
                        : "border-border bg-card/70 text-muted"
                    )}
                  >
                    {format}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-2 text-xs uppercase tracking-[0.2em] text-muted">{ru ? "Скорость" : "Simulation Speed"}</div>
              <div className="flex gap-2">
                {SPEED_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => onSetupChange((current) => ({ ...current, speed: option.id }))}
                    className={classNames(
                      "rounded-xl border px-4 py-2 text-sm",
                      setup.speed === option.id
                        ? "border-accent bg-accent/10 text-accent"
                        : "border-border bg-card/70 text-muted"
                    )}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
            <label className="block text-sm text-muted">
              {ru ? "Stream · ориентир на карту" : "Stream · target per map"}
              <select className="mt-2 block w-full rounded-xl border border-border bg-card p-2 text-text"
                value={setup.streamMinutes ?? 10} onChange={e=>onSetupChange({...setup,streamMinutes:Number(e.target.value)})}>
                {[5,10,15,20].map(n=><option key={n} value={n}>{n} {ru?"мин":"min"}</option>)}
              </select>
            </label>
            <div className="flex items-center gap-4 flex-wrap">
              <label className="grid gap-1 text-sm text-muted">{ru?"Цвета эфира":"Broadcast colours"}
                <select className="rounded-xl border border-border bg-card p-2 text-text"
                  value={setup.streamPalette??"classic"} onChange={e=>onSetupChange({...setup,streamPalette:e.target.value})}>
                  <option value="classic">{ru?"Голубой и золотой":"Blue & gold"}</option>
                  <option value="mint">{ru?"Мята и коралл":"Mint & coral"}</option>
                  <option value="violet">{ru?"Сиреневый и лайм":"Violet & lime"}</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={setup.streamIntro!==false}
                onChange={e=>onSetupChange({...setup,streamIntro:e.target.checked})}/>{ru?"Заставки карт и пауз":"Map & timeout intros"}</label>
            </div>
            <label className="block text-sm text-muted">
              {setup.format==="BO1" ? (ru?"Карта":"Map") : (ru?"Пул карт":"Map pool")}
              <select className="mt-2 block w-full rounded-xl border border-border bg-card p-2 text-text"
                value={(setup.format==="BO1" ? setup.singleMap : setup.reserveFor) || ""}
                onChange={e=>onSetupChange({...setup,[setup.format==="BO1"?"singleMap":"reserveFor"]:e.target.value})}>
                <option value="">{setup.format==="BO1"?"Auto · Veto":(ru?"Основной пул":"Active pool")}</option>
                {(setup.format==="BO1"?[...MAP_POOL,"Overpass"]:MAP_POOL).map(m=>
                  <option key={m} value={m}>{setup.format==="BO1"?m:"− "+m+"   + Overpass"}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-3 rounded-2xl border border-border bg-card/70 px-4 py-3 text-sm text-text">
              <input
                type="checkbox"
                checked={setup.showDetailedLogs}
                onChange={(event) =>
                  onSetupChange((current) => ({
                    ...current,
                    showDetailedLogs: event.target.checked,
                  }))
                }
              />{ru ? "Подробные события" : "Show detailed logs"}</label>
          </div>
          <div className={classNames("mt-6 grid gap-4", mobile ? "grid-cols-2" : "grid-cols-3")}>
            {(setup.format==="BO1" && setup.singleMap ? [setup.singleMap] : MAP_POOL.map(m=>setup.format!=="BO1" && setup.reserveFor===m ? "Overpass" : m)).map((map) => (
              <div key={map} className="rounded-2xl border border-border bg-card/60 p-4">
                <div className="font-display text-2xl text-text">{map}</div>
                <div className="mt-1 text-sm text-muted">
                  T {Math.round(MAP_CONFIGS[map].baseT * 100)}% · CT {Math.round(MAP_CONFIGS[map].baseCT * 100)}%
                </div>
                <div className="mt-2 text-xs uppercase tracking-[0.16em] text-muted">
                  {MAP_CONFIGS[map].traits[0]}
                </div>
              </div>
            ))}
          </div>
        </Panel>
        <Panel title={t("checklist")} subtitle={ru ? "Для старта нужны две разные команды по пять игроков." : "Select two different five-player lineups to start."}>
          <div className="space-y-3 text-sm">
            <ChecklistRow label={ru ? "Выбраны разные команды" : "Different teams selected"} passed={setup.teamAId !== setup.teamBId} />
            <ChecklistRow label={ru ? "В команде A пять игроков" : "Team A has 5 players"} passed={teamA?.players.length === 5} />
            <ChecklistRow label={ru ? "В команде B пять игроков" : "Team B has 5 players"} passed={teamB?.players.length === 5} />
            <ChecklistRow label={ru ? "Капитаны назначены (рекомендация)" : "Captains assigned"} passed={Boolean(teamA?.players.some((player) => player.isCaptain) && teamB?.players.some((player) => player.isCaptain))} />
            <ChecklistRow label={ru ? "Тренеры заполнены (рекомендация)" : "Coach profiles present"} passed={Boolean(teamA?.coach.nickname && teamB?.coach.nickname)} />
          </div>
          {!canStartMatch && (
            <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
              {ru ? "Проверь составы и выбор команд перед veto." : "Check the lineups and team selection before starting veto."}
            </div>
          )}
        </Panel>
      </div>
      {teamA && teamB && teamA.id !== teamB.id && <TacticalPreview teamA={teamA} teamB={teamB} format={setup.format} matchHistory={matchHistory} />}
    </div>
  );
}

function TacticalPreview({ teamA, teamB, format, matchHistory = [] }) {
  const { t } = useI18n();
  const strengthA = getTeamStrength(teamA);
  const strengthB = getTeamStrength(teamB);

  // Map veto prediction — which maps each team would pick/ban
  const mapAnalysis = MAP_POOL.map((map) => {
    const prioA = getMapPriority(teamA, map) * getMapModifier(teamA, map);
    const prioB = getMapPriority(teamB, map) * getMapModifier(teamB, map);
    const edge = prioA - prioB;
    const cfg = MAP_CONFIGS[map];
    return {
      map,
      edge,
      teamAPref: prioA,
      teamBPref: prioB,
      favored: edge > 0.05 ? teamA.tag : edge < -0.05 ? teamB.tag : "Even",
      sideBias: cfg.baseCT >= 0.52 ? "CT-sided" : cfg.baseT >= 0.52 ? "T-sided" : "Balanced",
      ctPercent: Math.round(cfg.baseCT * 100),
      tPercent: Math.round(cfg.baseT * 100),
    };
  }).sort((a, b) => Math.abs(b.edge) - Math.abs(a.edge));

  const bestMapA = mapAnalysis.find((m) => m.edge > 0);
  const bestMapB = [...mapAnalysis].reverse().find((m) => m.edge < 0);
  const worstMapA = [...mapAnalysis].reverse().find((m) => m.edge < 0);

  // Role breakdown
  const roleBreakdown = (team) => {
    const roles = {};
    team.players.forEach((p) => { roles[p.role] = (roles[p.role] || 0) + 1; });
    return Object.entries(roles).map(([role, count]) => `${count}× ${role}`).join(" · ");
  };

  // Side swap effect: show how CT/T sidedness affects each team
  const sideAnalysis = MAP_POOL.slice(0, 4).map((map) => {
    const cfg = MAP_CONFIGS[map];
    const teamAStartCT = strengthA * cfg.baseCT + strengthB * cfg.baseT;
    const teamAStartT = strengthA * cfg.baseT + strengthB * cfg.baseCT;
    const ctAdvantage = teamAStartCT - teamAStartT;
    return {
      map,
      ctPercent: Math.round(cfg.baseCT * 100),
      tPercent: Math.round(cfg.baseT * 100),
      teamAShouldStart: ctAdvantage > 0 ? "CT" : "T",
      advantage: Math.abs(Math.round(ctAdvantage / (teamAStartCT + teamAStartT) * 100)),
    };
  });

  // Head-to-Head from matchHistory
  const h2h = useMemo(() => {
    const nameA = teamA.name.toLowerCase();
    const nameB = teamB.name.toLowerCase();
    const meetings = matchHistory
      .filter((e) => {
        if (!e.data) return false;
        const ta = e.data.teamA?.name?.toLowerCase();
        const tb = e.data.teamB?.name?.toLowerCase();
        return (ta === nameA && tb === nameB) || (ta === nameB && tb === nameA);
      })
      .sort((a, b) => new Date(b.date) - new Date(a.date));
    let winsA = 0, winsB = 0;
    const recent = meetings.slice(0, 5).map((e) => {
      const aIsA = e.data.teamA.name.toLowerCase() === nameA;
      const winnerKey = e.data.winnerKey;
      const aWon = (aIsA && winnerKey === "teamA") || (!aIsA && winnerKey === "teamB");
      if (aWon) winsA++; else winsB++;
      return { date: e.matchDate, score: e.score, aWon, teams: e.teams };
    });
    return { total: meetings.length, winsA, winsB, recent };
  }, [matchHistory, teamA.name, teamB.name]);

  // Team Form — last 5 matches for each team
  const teamForm = useMemo(() => {
    const getForm = (teamName) => {
      const name = teamName.toLowerCase();
      return matchHistory
        .filter((e) => {
          if (!e.data) return false;
          return e.data.teamA?.name?.toLowerCase() === name || e.data.teamB?.name?.toLowerCase() === name;
        })
        .sort((a, b) => new Date(b.date) - new Date(a.date))
        .slice(0, 5)
        .map((e) => {
          const isA = e.data.teamA.name.toLowerCase() === name;
          const winnerKey = e.data.winnerKey;
          const won = (isA && winnerKey === "teamA") || (!isA && winnerKey === "teamB");
          return { won, score: e.score, opp: isA ? e.data.teamB?.tag : e.data.teamA?.tag };
        });
    };
    return { formA: getForm(teamA.name), formB: getForm(teamB.name) };
  }, [matchHistory, teamA.name, teamB.name]);

  return (
    <div className="space-y-6">
      {/* Head-to-Head */}
      {h2h.total > 0 && (
        <Panel title="Head-to-Head" subtitle={`Previous meetings: ${h2h.total} series`}>
          <div className="flex items-center justify-between rounded-2xl border border-border bg-card/60 p-4">
            <div className="text-center">
              <div className="font-display text-3xl text-emerald-300">{h2h.winsA}</div>
              <div className="text-xs uppercase tracking-wide text-muted">{teamA.tag}</div>
            </div>
            <div className="text-center text-muted">
              <div className="text-sm">All-time</div>
              <div className="text-xs">{h2h.winsA + h2h.winsB > 0 ? `${Math.round(h2h.winsA / (h2h.winsA + h2h.winsB) * 100)}% - ${Math.round(h2h.winsB / (h2h.winsA + h2h.winsB) * 100)}%` : "—"}</div>
            </div>
            <div className="text-center">
              <div className="font-display text-3xl text-red-300">{h2h.winsB}</div>
              <div className="text-xs uppercase tracking-wide text-muted">{teamB.tag}</div>
            </div>
          </div>
          {h2h.recent.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {h2h.recent.map((m, i) => (
                <span key={i} className={classNames("rounded-md px-2 py-1 text-xs font-bold", m.aWon ? "bg-emerald-500/15 text-emerald-300" : "bg-red-500/15 text-red-300")}>
                  {m.aWon ? "W" : "L"} {m.score}
                </span>
              ))}
            </div>
          )}
        </Panel>
      )}

      {/* Team Form */}
      {(teamForm.formA.length > 0 || teamForm.formB.length > 0) && (
        <Panel title="Recent Form" subtitle="Last 5 matches for each team">
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-2xl border border-border bg-card/60 p-4">
              <div className="mb-2 flex items-center gap-2">
                <span className="text-lg">{teamA.logo}</span>
                <span className="font-display text-text">{teamA.tag}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {teamForm.formA.map((m, i) => (
                  <span key={i} className={classNames("rounded-md px-2 py-1 text-xs font-bold", m.won ? "bg-emerald-500/15 text-emerald-300" : "bg-red-500/15 text-red-300")}>
                    {m.won ? "W" : "L"} vs {m.opp} {m.score}
                  </span>
                ))}
                {teamForm.formA.length === 0 && <span className="text-xs text-muted">No matches yet</span>}
              </div>
            </div>
            <div className="rounded-2xl border border-border bg-card/60 p-4">
              <div className="mb-2 flex items-center gap-2">
                <span className="text-lg">{teamB.logo}</span>
                <span className="font-display text-text">{teamB.tag}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {teamForm.formB.map((m, i) => (
                  <span key={i} className={classNames("rounded-md px-2 py-1 text-xs font-bold", m.won ? "bg-emerald-500/15 text-emerald-300" : "bg-red-500/15 text-red-300")}>
                    {m.won ? "W" : "L"} vs {m.opp} {m.score}
                  </span>
                ))}
                {teamForm.formB.length === 0 && <span className="text-xs text-muted">No matches yet</span>}
              </div>
            </div>
          </div>
        </Panel>
      )}

      <Panel title="Сравнение / Lineup comparison" subtitle="Ratings, map preferences and roles — not a guaranteed result.">
        <p className="rounded-xl border border-border bg-card/60 p-4 text-sm leading-6 text-muted">Сравнение состава, а не вероятность победы. Исход также зависит от оружия, экономики, карты, тактики и формы. / Lineup comparison, not a calibrated win probability.</p>

        {/* Role & strength breakdown */}
        <div className={classNames("mt-4 grid gap-4", "grid-cols-2")}>
          <div className="rounded-2xl border border-border bg-card/60 p-4">
            <div className="mb-2 flex items-center gap-2">
              <span className="text-lg">{teamA.logo}</span>
              <span className="font-display text-text">{teamA.tag}</span>
            </div>
            <div className="text-xs uppercase tracking-[0.16em] text-muted">Strength</div>
            <div className="numbers text-2xl font-bold text-accent">{strengthA}</div>
            <div className="mt-2 text-xs text-muted">{roleBreakdown(teamA)}</div>
            {bestMapA && <div className="mt-2 text-xs text-emerald-300">Best map: {bestMapA.map} (+{Math.round(bestMapA.edge * 100)}%)</div>}
            {worstMapA && <div className="text-xs text-red-300/70">Worst map: {worstMapA.map} ({Math.round(worstMapA.edge * 100)}%)</div>}
          </div>
          <div className="rounded-2xl border border-border bg-card/60 p-4">
            <div className="mb-2 flex items-center gap-2">
              <span className="text-lg">{teamB.logo}</span>
              <span className="font-display text-text">{teamB.tag}</span>
            </div>
            <div className="text-xs uppercase tracking-[0.16em] text-muted">Strength</div>
            <div className="numbers text-2xl font-bold text-accent">{strengthB}</div>
            <div className="mt-2 text-xs text-muted">{roleBreakdown(teamB)}</div>
            {bestMapB && <div className="mt-2 text-xs text-emerald-300">Best map: {bestMapB.map} ({Math.round(bestMapB.edge * 100)}%)</div>}
          </div>
        </div>
      </Panel>

      {/* Map pool analysis with side swap effect */}
      <Panel title="Map Pool & Side Swap" subtitle="Which maps favor each team and which side to pick after knife.">
        <div className="overflow-x-auto cs2-scroll">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-muted">
                <th className="px-3 pb-3 font-semibold">Map</th>
                <th className="px-2 pb-3 text-center font-semibold">Side Bias</th>
                <th className="px-2 pb-3 text-center font-semibold">{teamA.tag} Pref</th>
                <th className="px-2 pb-3 text-center font-semibold">{teamB.tag} Pref</th>
                <th className="px-2 pb-3 text-center font-semibold">Favored</th>
                <th className="px-3 pb-3 text-center font-semibold">{teamA.tag} Should Start</th>
              </tr>
            </thead>
            <tbody>
              {mapAnalysis.map((m) => (
                <tr key={m.map} className="border-t border-border/40">
                  <td className="px-3 py-2.5 font-display text-lg text-text">{m.map}</td>
                  <td className="px-2 py-2.5 text-center">
                    <span className={classNames("rounded-md px-2 py-0.5 text-xs font-semibold", m.ctPercent >= 52 ? "bg-sky-500/15 text-sky-300" : m.tPercent >= 52 ? "bg-amber-500/15 text-amber-300" : "bg-zinc-500/15 text-zinc-300")}>
                      CT {m.ctPercent}% / T {m.tPercent}%
                    </span>
                  </td>
                  <td className="px-2 py-2.5 text-center numbers" style={{ color: m.edge > 0 ? "#34d399" : "#6b7280" }}>
                    {Math.round(m.teamAPref * 100)}
                  </td>
                  <td className="px-2 py-2.5 text-center numbers" style={{ color: m.edge < 0 ? "#34d399" : "#6b7280" }}>
                    {Math.round(m.teamBPref * 100)}
                  </td>
                  <td className="px-2 py-2.5 text-center font-semibold" style={{ color: m.favored === teamA.tag ? "#34d399" : m.favored === teamB.tag ? "#f87171" : "#6b7280" }}>
                    {m.favored}
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    {(() => {
                      const sa = sideAnalysis.find((s) => s.map === m.map);
                      if (!sa) return "—";
                      return (
                        <span className={classNames("rounded-md px-2 py-0.5 text-xs font-bold", sa.teamAShouldStart === "CT" ? "bg-sky-500/15 text-sky-300" : "bg-amber-500/15 text-amber-300")}>
                          {sa.teamAShouldStart} {sa.advantage > 0 ? `(+${sa.advantage}%)` : ""}
                        </span>
                      );
                    })()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

function ChecklistRow({ label, passed }) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-border bg-card/60 px-3 py-2">
      <span className="text-muted">{label}</span>
      <span className={classNames("rounded-full px-3 py-1 text-xs uppercase tracking-[0.18em]", passed ? "bg-emerald-400/10 text-emerald-300" : "bg-red-500/10 text-red-300")}>
        {passed ? "Ready" : "Needs work"}
      </span>
    </div>
  );
}

function VetoView({ match, revealedCount, mobile = false }) {
  const { t } = useI18n();
  const revealed = match.veto.steps.slice(0, revealedCount);
  return (
    <div className="space-y-6">
      <Panel title={t("veto_screen")} subtitle="Cards reveal in sequence with weighted bans, picks, and the decider map.">
        <div className={classNames("mb-5 rounded-2xl border border-border bg-card/70 p-5", mobile ? "space-y-4" : "flex items-center justify-between")}>
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-border bg-surface">{renderLogo(match.teamA.logo)}</div>
            <div>
              <div className="font-display text-3xl text-text">{match.teamA.name}</div>
              <div className="text-sm text-muted">{match.teamA.tag}</div>
            </div>
          </div>
          <div className={classNames("font-display text-4xl text-accent", mobile && "text-center")}>VETO</div>
          <div className={classNames("flex items-center gap-4", mobile && "justify-end")}>
            <div className="text-right">
              <div className="font-display text-3xl text-text">{match.teamB.name}</div>
              <div className="text-sm text-muted">{match.teamB.tag}</div>
            </div>
            <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-border bg-surface">{renderLogo(match.teamB.logo)}</div>
          </div>
        </div>
        <div className={classNames("grid gap-4", mobile ? "grid-cols-1" : "grid-cols-3")}>
          {revealed.map((step) => (
            <div
              key={step.id}
              className={classNames(
                "animate-float-in rounded-2xl border p-4",
                step.action === "ban"
                  ? "border-red-500/30 bg-red-500/10"
                  : step.action === "pick"
                    ? "border-accent/40 bg-accent/10"
                    : "border-sky-500/30 bg-sky-500/10"
              )}
            >
              <div className="text-xs uppercase tracking-[0.22em] text-muted">
                {step.action === "ban" ? "Ban" : step.action === "pick" ? "Pick" : "Decider"}
              </div>
              <div className="mt-2 font-display text-3xl text-text">{step.map}</div>
              <div className="mt-1 text-sm text-muted">
                {step.teamName} {step.action === "decider" ? "leaves it for the server" : step.action === "ban" ? "remove it" : "lock it in"}
              </div>
            </div>
          ))}
        </div>
      </Panel>
      <Panel title={t("series_order")} subtitle="Starting sides come from the weighted knife round / side-choice model.">
        <div className={classNames("grid gap-4", mobile ? "grid-cols-1" : "grid-cols-3")}>
          {match.maps.map((map) => (
            <div key={map.id} className="rounded-2xl border border-border bg-card/70 p-4">
              <div className="text-xs uppercase tracking-[0.2em] text-muted">
                Map {map.order} · {map.isDecider ? "Decider" : map.pickedBy === "teamA" ? match.teamA.tag : match.teamB.tag}
              </div>
              <div className="mt-2 font-display text-3xl text-text">{map.mapName}</div>
              <div className="mt-2 text-sm text-muted">
                Knife: {(map.knifeWinner === "teamA" ? match.teamA : match.teamB).tag} · Start sides {map.startSides.teamA}/{map.startSides.teamB}
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function liveRowsFromTeam(teamState) {
  return teamState.players.map((player) => ({
    id: player.id,
    nickname: player.nickname,
    role: player.role,
    weaponLabel: player.roundLoadout.weaponLabel,
    weaponType: player.roundLoadout.weaponType,
    armor: player.roundLoadout.armor,
    helmet: player.roundLoadout.helmet,
    utilityCount: player.roundLoadout.utilityItems.length,
    hp: player.hp,
    alive: player.alive,
    kills: player.stats.kills,
    deaths: player.stats.deaths,
    assists: player.stats.assists,
    rating: player.stats.rating,
    money: player.money,
  }));
}

function reasonLabel(reason) {
  if (reason === "bomb exploded") {
    return "Bomb Exploded";
  }

  if (reason === "defuse") {
    return "Defuse";
  }

  if (reason === "time") {
    return "Time";
  }

  return "Elimination";
}

function LiveMatchView({
  match,
  roundProgress,
  mobileSite = false,
  layoutMode = "broadcast",
  onLayoutModeChange,
  presentationMode = "semi",
  onPresentationModeChange,
  playbackRate = 1.25,
  onPlaybackRateChange,
  soundDesignEnabled = false,
  onSoundDesignChange,
  roundPlayback = null,
  fullscreen = false,
  siteMode = "desktop",
  onSiteModeChange,
}) {
  const { t } = useI18n();
  const [radarExpanded, setRadarExpanded] = useState(false);
  if (!isRenderableMatch(match)) {
    return (
      <Panel title={t("live_match")} className="p-4">
        <div className="flex min-h-[320px] items-center justify-center rounded-2xl border border-dashed border-border px-6 text-center text-sm text-muted">
          Live session data is unavailable right now. Return to match setup or reload the page to recover the stream.
        </div>
      </Panel>
    );
  }
  const activeMap = match.maps[match.currentMapIndex] ?? match.maps[match.maps.length - 1];
  const playbackSummary = roundPlayback?.summary ?? null;
  const playbackTotalFrames = roundPlayback?.totalFrames ?? playbackSummary?.timeline?.length ?? 0;
  const playbackFrame =
    playbackSummary && roundPlayback.frameIndex >= 0
      ? playbackSummary.timeline?.[Math.min(roundPlayback.frameIndex, (playbackSummary.timeline?.length ?? 1) - 1)] ?? null
      : null;
  const playbackSnapshot = playbackFrame?.snapshot ?? playbackSummary?.startLoadouts ?? null;
  const latestRound = playbackSummary ?? activeMap.lastRoundSummary;
  const rawTeamAPlayers = playbackSnapshot?.teamA ?? latestRound?.loadouts.teamA ?? liveRowsFromTeam(activeMap.teamAState);
  const rawTeamBPlayers = playbackSnapshot?.teamB ?? latestRound?.loadouts.teamB ?? liveRowsFromTeam(activeMap.teamBState);
  const teamAState = activeMap.teamAState;
  const teamBState = activeMap.teamBState;
  const roundClock =
    playbackSummary
      ? clockLabelToSeconds(playbackFrame?.clock ?? "1:55")
      : Math.max(0, Math.round(115 * (1 - roundProgress)));
  const roundClockLabel = playbackSummary ? playbackFrame?.clock ?? "1:55" : formatRoundClock(roundClock);
  const economyData = activeMap.economyHistory.map((entry) => ({
    ...entry,
    label: entry.label,
  }));
  const roundTimelineEvents = playbackSummary
    ? (playbackSummary.timeline ?? []).slice(0, Math.max(0, roundPlayback.frameIndex + 1))
    : latestRound?.timeline ?? [];
  const radarMarkers = buildRadarMarkers(roundTimelineEvents, activeMap.mapName);
  const latestRadarMarker = radarMarkers[radarMarkers.length - 1] ?? null;
  const playerFormLookup = useMemo(
    () => buildPlayerFormLookup(activeMap.rounds, playbackSummary),
    [activeMap.rounds, playbackSummary]
  );
  const teamAPlayers = useMemo(
    () => attachPlayerForm(rawTeamAPlayers, playerFormLookup),
    [rawTeamAPlayers, playerFormLookup]
  );
  const teamBPlayers = useMemo(
    () => attachPlayerForm(rawTeamBPlayers, playerFormLookup),
    [rawTeamBPlayers, playerFormLookup]
  );
  const expectancySeries = useMemo(
    () => buildExpectancySeries(playbackSummary ?? latestRound, activeMap.mapName),
    [playbackSummary, latestRound, activeMap.mapName]
  );
  const currentExpectancyPoint =
    expectancySeries[
      playbackSummary
        ? Math.max(0, Math.min(expectancySeries.length - 1, roundPlayback.frameIndex + 1))
        : expectancySeries.length - 1
    ] ?? expectancySeries[expectancySeries.length - 1] ?? null;
  const killFeedEntries = roundTimelineEvents
    .filter((entry) => entry.kind === "kill")
    .map((entry) => ({
      ...entry,
      weaponLabel: entry.weaponLabel ?? "UTIL",
      zoneLabel: resolveRadarZoneLabel(activeMap.mapName, entry.zone, entry.victimSite ?? entry.site),
    }))
    .reverse();
  const feedEntries = playbackSummary
    ? (playbackSummary.timeline ?? [])
        .slice(0, Math.max(0, roundPlayback.frameIndex + 1))
        .map((entry) => ({
          ...entry,
          roundNumber: playbackSummary.roundNumber,
          mapName: activeMap.mapName,
        }))
        .reverse()
    : activeMap.allLogs.slice(0, 20);
  const currentPlaybackEvent = playbackFrame ?? null;
  const playbackStepLabel =
    playbackSummary && playbackTotalFrames
      ? `${Math.max(0, Math.min(playbackTotalFrames, roundPlayback.frameIndex + 1))}/${playbackTotalFrames}`
      : null;
  const liveStatusLabel = playbackSummary
    ? currentPlaybackEvent?.openingKill
      ? "Opening frag"
      : currentPlaybackEvent?.bombPlanted
        ? "Bomb planted"
        : currentPlaybackEvent?.defuse
          ? "Defuse attempt"
          : currentPlaybackEvent?.kind === "clutch"
            ? "Clutch live"
            : "Round live"
    : null;

  if (layoutMode === "coach") {
    return (
      <CoachLiveMatchView
        match={match}
        activeMap={activeMap}
        latestRound={latestRound}
        teamAPlayers={teamAPlayers}
        teamBPlayers={teamBPlayers}
        teamAState={teamAState}
        teamBState={teamBState}
        roundClock={roundClock}
        roundProgress={roundProgress}
        roundClockLabel={roundClockLabel}
        layoutMode={layoutMode}
        onLayoutModeChange={onLayoutModeChange}
        presentationMode={presentationMode}
        onPresentationModeChange={onPresentationModeChange}
        currentPlaybackEvent={currentPlaybackEvent}
        feedEntries={feedEntries}
        liveStatusLabel={liveStatusLabel}
        playbackStepLabel={playbackStepLabel}
        mobileSite={mobileSite}
        siteMode={siteMode}
        onSiteModeChange={onSiteModeChange}
        radarMarkers={radarMarkers}
        latestRadarMarker={latestRadarMarker}
        killFeedEntries={killFeedEntries}
        playbackRate={playbackRate}
        onPlaybackRateChange={onPlaybackRateChange}
        soundDesignEnabled={soundDesignEnabled}
        onSoundDesignChange={onSoundDesignChange}
        expectancySeries={expectancySeries}
        currentExpectancyPoint={currentExpectancyPoint}
      />
    );
  }

  if (layoutMode === "overlay") {
    return (
      <OverlayLiveMatchView
        match={match}
        activeMap={activeMap}
        latestRound={latestRound}
        teamAPlayers={teamAPlayers}
        teamBPlayers={teamBPlayers}
        teamAState={teamAState}
        teamBState={teamBState}
        roundClock={roundClock}
        roundProgress={roundProgress}
        roundClockLabel={roundClockLabel}
        layoutMode={layoutMode}
        onLayoutModeChange={onLayoutModeChange}
        presentationMode={presentationMode}
        onPresentationModeChange={onPresentationModeChange}
        currentPlaybackEvent={currentPlaybackEvent}
        feedEntries={feedEntries}
        liveStatusLabel={liveStatusLabel}
        playbackStepLabel={playbackStepLabel}
        mobileSite={mobileSite}
        siteMode={siteMode}
        onSiteModeChange={onSiteModeChange}
        radarMarkers={radarMarkers}
        latestRadarMarker={latestRadarMarker}
        killFeedEntries={killFeedEntries}
        playbackRate={playbackRate}
        onPlaybackRateChange={onPlaybackRateChange}
        soundDesignEnabled={soundDesignEnabled}
        onSoundDesignChange={onSoundDesignChange}
        expectancySeries={expectancySeries}
        currentExpectancyPoint={currentExpectancyPoint}
      />
    );
  }

  if (layoutMode === "stream") {
    return (
      <StreamMatchView
        playback={roundPlayback} progress={roundProgress} odds={currentExpectancyPoint?.teamA ?? 50}
        match={match}
        activeMap={activeMap}
        latestRound={latestRound}
        teamAPlayers={teamAPlayers}
        teamBPlayers={teamBPlayers}
        visibleEvents={roundTimelineEvents}
        playing={Boolean(playbackSummary)}
        layoutMode={layoutMode}
        onLayoutModeChange={onLayoutModeChange}
        presentationMode={presentationMode}
        onPresentationModeChange={onPresentationModeChange}
        killFeedEntries={killFeedEntries}
        playbackRate={playbackRate}
        onPlaybackRateChange={onPlaybackRateChange}
        soundDesignEnabled={soundDesignEnabled}
        onSoundDesignChange={onSoundDesignChange}
        radarMarkers={radarMarkers}
        latestRadarMarker={latestRadarMarker}
      />
    );
  }

  if (mobileSite || layoutMode === "phone") {
    return (
      <PhoneLandscapeLiveMatchView
        match={match}
        activeMap={activeMap}
        latestRound={latestRound}
        teamAPlayers={teamAPlayers}
        teamBPlayers={teamBPlayers}
        teamAState={teamAState}
        teamBState={teamBState}
        roundClock={roundClock}
        roundProgress={roundProgress}
        layoutMode={layoutMode}
        onLayoutModeChange={onLayoutModeChange}
        presentationMode={presentationMode}
        onPresentationModeChange={onPresentationModeChange}
        currentPlaybackEvent={currentPlaybackEvent}
        feedEntries={feedEntries}
        liveStatusLabel={liveStatusLabel}
        playbackStepLabel={playbackStepLabel}
        fullscreen={fullscreen}
        mobileSite={mobileSite}
        siteMode={siteMode}
        onSiteModeChange={onSiteModeChange}
        radarMarkers={radarMarkers}
        latestRadarMarker={latestRadarMarker}
        playbackRate={playbackRate}
        onPlaybackRateChange={onPlaybackRateChange}
        soundDesignEnabled={soundDesignEnabled}
        onSoundDesignChange={onSoundDesignChange}
      />
    );
  }

  return (
    <div className="grid h-[calc(100vh-102px)] min-h-0 grid-cols-[minmax(250px,300px)_minmax(0,1fr)_minmax(250px,300px)] gap-3 overflow-hidden 2xl:grid-cols-[minmax(280px,320px)_minmax(0,1fr)_minmax(280px,320px)]">
      <BroadcastTeamColumn
        team={match.teamA}
        score={activeMap.score.teamA}
        side={teamAState.side}
        players={teamAPlayers}
        coach={match.teamA.coach}
        timeoutsRemaining={match.timeoutsRemaining.teamA}
      />
      <div className="flex min-h-0 flex-col gap-4 overflow-hidden">
        <Panel
          title={t("live_match")}
          action={
            <div className="flex max-w-full flex-wrap items-center justify-end gap-2">
              <SiteModeSwitch siteMode={siteMode} onChange={onSiteModeChange} compact />
              <PresentationModeSwitch mode={presentationMode} onChange={onPresentationModeChange} />
              <PlaybackSpeedSwitch value={playbackRate} onChange={onPlaybackRateChange} compact />
              <SoundDesignSwitch enabled={soundDesignEnabled} onToggle={onSoundDesignChange} />
              <LayoutModeSwitch layoutMode={layoutMode} onChange={onLayoutModeChange} mobileSite={mobileSite} />
            </div>
          }
          className="p-4"
          headerClassName="mb-2"
        >
          <div className="rounded-2xl border border-border bg-card/70 p-4">
            <div className="flex items-center justify-between gap-6">
              <TeamHeader team={match.teamA} score={activeMap.score.teamA} side={activeMap.teamAState.side} />
              <div className="min-w-0 flex-1 text-center">
                <div className="truncate font-display text-2xl text-accent xl:text-3xl">{activeMap.mapName}</div>
                <div className="mt-1 text-xs text-muted">
                  {latestRound?.displayRound ?? `R${activeMap.roundNumber}`} · {activeMap.overtimeNumber ? `OT ${activeMap.overtimeNumber}` : "Regulation"}
                </div>
                <div className={classNames("mt-2 numbers text-xl", roundClock <= 10 ? "text-red-400" : "text-text")}>
                  {roundClockLabel}
                </div>
              </div>
              <TeamHeader team={match.teamB} score={activeMap.score.teamB} side={activeMap.teamBState.side} reverse />
            </div>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-surface">
              <div
                className={classNames("h-full rounded-full transition-all", roundClock <= 10 ? "bg-red-500" : "bg-accent")}
                style={{ width: `${Math.max(4, roundProgress * 100)}%` }}
              />
            </div>
          </div>
        </Panel>
        <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1.08fr)_340px] gap-3 overflow-hidden">
          <div className="grid min-h-0 grid-cols-[minmax(180px,210px)_minmax(0,1fr)_minmax(320px,390px)] gap-3 overflow-hidden">
            <Panel title={t("round_history")} subtitle="Every round stays visible in a compact timeline." className="flex min-h-0 flex-col overflow-hidden p-3">
              <div className="scrollbar-thin min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                {[...activeMap.rounds].reverse().map((roundSummary) => (
                  <div
                    key={`${roundSummary.roundNumber}_${roundSummary.mapName}`}
                    className={classNames(
                      "rounded-xl border px-3 py-2",
                      roundSummary.winnerSide === "CT"
                        ? "border-sky-500/25 bg-sky-500/10"
                        : "border-accent/25 bg-accent/10"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-display text-lg text-text">{roundSummary.displayRound}</div>
                      <div className="numbers text-xs text-text">
                        {roundSummary.scoreAfter.teamA}-{roundSummary.scoreAfter.teamB}
                      </div>
                    </div>
                    <div className="mt-1 text-[11px] uppercase tracking-[0.16em] text-muted">
                      {roundSummary.winnerSide} · A {roundTypeLabel(roundSummary.roundType.teamA)} / B {roundTypeLabel(roundSummary.roundType.teamB)}
                    </div>
                    <div className="mt-1 text-[11px] text-muted">
                      {roundSummary.bombPlanted ? "Plant" : "No plant"} · {reasonLabel(roundSummary.reason)}
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
            <Panel title={t("round_hud")} subtitle="Latest call, leaders, clutch state, and live expectancy." className="min-h-0 overflow-hidden p-3">
              {latestRound ? (
                <div className="grid h-full min-h-0 grid-rows-[auto_auto_1fr] gap-3">
                  <div className="rounded-2xl border border-border bg-card/60 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-[11px] uppercase tracking-[0.2em] text-muted">
                          {playbackSummary ? "Live Round" : "Latest Round"}
                        </div>
                        <div className="font-display text-3xl text-text">{latestRound.strategy}</div>
                        <div className="mt-1 text-sm text-muted">
                          {playbackSummary
                            ? currentPlaybackEvent?.label ?? "Freeze time, buys locked in, waiting for the first duel."
                            : `${latestRound.winnerKey === "teamA" ? match.teamA.tag : match.teamB.tag} win by ${reasonLabel(latestRound.reason)}`}
                        </div>
                      </div>
                      <div className="rounded-full border border-border px-3 py-1 text-[11px] uppercase tracking-[0.18em] text-muted">
                        {playbackSummary
                          ? `${liveStatusLabel ?? "Live"}${playbackStepLabel ? ` · ${playbackStepLabel}` : ""}`
                          : latestRound.displayRound}
                      </div>
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-2 text-xs text-muted">
                      <div className="rounded-xl border border-border bg-surface/70 px-3 py-2">
                        A buy: <span className="ml-1 uppercase text-text">{roundTypeLabel(latestRound.roundType.teamA)}</span>
                      </div>
                      <div className="rounded-xl border border-border bg-surface/70 px-3 py-2">
                        B buy: <span className="ml-1 uppercase text-text">{roundTypeLabel(latestRound.roundType.teamB)}</span>
                      </div>
                      <div className="rounded-xl border border-border bg-surface/70 px-3 py-2">
                        {latestRound.bombPlanted ? `Plant ${latestRound.plantSite ?? ""}` : "No plant"}
                      </div>
                    </div>
                    {latestRound.timeoutCalled && (
                      <div className="mt-3 rounded-xl border border-accent/30 bg-accent/10 px-3 py-2 text-sm text-accent">
                        Tactical timeout: {latestRound.timeoutCalled === "teamA" ? match.teamA.coach.nickname : match.teamB.coach.nickname}
                      </div>
                    )}
                    {playbackSummary && currentPlaybackEvent?.openingKill && (
                      <div className="mt-3 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
                        First death of the round just landed.
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <LeaderCard
                      title={match.teamA.tag}
                      nickname={latestRound.spectatorLeaders.teamA.nickname}
                      rating={latestRound.spectatorLeaders.teamA.rating}
                      side={teamAState.side}
                    />
                    <LeaderCard
                      title={match.teamB.tag}
                      nickname={latestRound.spectatorLeaders.teamB.nickname}
                      rating={latestRound.spectatorLeaders.teamB.rating}
                      side={teamBState.side}
                    />
                  </div>
                  <div className="grid min-h-0 grid-cols-2 gap-3">
                    <div className="rounded-2xl border border-border bg-card/60 p-4">
                      <div className="text-[11px] uppercase tracking-[0.2em] text-muted">
                        {playbackSummary ? "Current Event" : "Spotlight"}
                      </div>
                      <div className="mt-2 font-display text-2xl text-text">
                        {playbackSummary
                          ? currentPlaybackEvent?.label ?? "Freeze time"
                          : latestRound.clutch
                            ? `${latestRound.clutch.nickname} 1v${latestRound.clutch.size}`
                            : "Structured round"}
                      </div>
                      <div className="mt-2 text-sm text-muted">
                        {playbackSummary
                          ? "The round is being played event by event for full-stream coverage."
                          : latestRound.highlight ?? "No special swing moment on the latest round."}
                      </div>
                    </div>
                    <WinExpectancyCard
                      currentExpectancyPoint={currentExpectancyPoint}
                      expectancySeries={expectancySeries}
                      teamA={match.teamA}
                      teamB={match.teamB}
                    />
                  </div>
                </div>
              ) : (
                <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-border px-6 text-center text-sm text-muted">
                  Waiting for the first round to resolve.
                </div>
              )}
            </Panel>
            <div className="grid min-h-0 grid-rows-[minmax(0,1.55fr)_minmax(0,0.85fr)] gap-3 overflow-hidden">
              <KillFeedPanel
                entries={killFeedEntries}
                title="Kill Feed"
                subtitle=""
                limit={10}
                emphasized
                className="min-h-[250px]"
              />
              <Panel title={t("live_feed")} subtitle="Newest play-by-play stays on top for casting." className="flex min-h-0 flex-col overflow-hidden p-3">
                <div className="scrollbar-thin min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                  {feedEntries.map((log, index) => (
                    <div key={log.id} className={classNames("rounded-xl border px-3 py-2.5", playbackSummary && index === 0 ? "border-accent/40 bg-accent/10" : "border-border bg-card/60")}>
                      <div className="numbers text-[11px] text-accent">[{log.clock}] {log.mapName} {`R${log.roundNumber}`}</div>
                      <div className="mt-1 text-sm leading-5 text-text">{log.label}</div>
                    </div>
                  ))}
                </div>
              </Panel>
            </div>
          </div>
          <div className="grid min-h-0 grid-cols-[minmax(300px,380px)_minmax(0,1fr)] gap-3 overflow-hidden">
            <Panel title="Radar" subtitle="Death markers stay on the map for the whole round." className="overflow-hidden p-3">
              <div className="mb-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => setRadarExpanded(true)}
                  className="rounded-xl border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs uppercase tracking-[0.16em] text-accent transition hover:border-accent hover:bg-accent/15"
                >
                  Open Radar
                </button>
              </div>
              <RadarPanel
                mapName={activeMap.mapName}
                markers={radarMarkers}
                latestMarker={latestRadarMarker}
                sideLookup={{ teamA: teamAState.side, teamB: teamBState.side }}
                showSidebar={false}
              />
            </Panel>
            <Panel title={t("economy_graph")} subtitle="Equipment value by round." className="overflow-hidden p-3">
              <div className="h-full min-h-0">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={economyData}>
                    <CartesianGrid stroke="rgba(255,255,255,0.08)" />
                    <XAxis dataKey="label" stroke="#6b7280" tick={{ fill: "#6b7280", fontSize: 11 }} />
                    <YAxis stroke="#6b7280" tick={{ fill: "#6b7280", fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        background: "#111318",
                        border: "1px solid #2a2d36",
                        borderRadius: 16,
                        color: "#e8eaf0",
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="teamA"
                      stroke="#f5a623"
                      strokeWidth={2.5}
                      dot={economyData.length <= 2 ? { r: 4, fill: "#f5a623", strokeWidth: 0 } : false}
                    />
                    <Line
                      type="monotone"
                      dataKey="teamB"
                      stroke="#5b8dd9"
                      strokeWidth={2.5}
                      dot={economyData.length <= 2 ? { r: 4, fill: "#5b8dd9", strokeWidth: 0 } : false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>
        </div>
      </div>
      <BroadcastTeamColumn
        team={match.teamB}
        score={activeMap.score.teamB}
        side={teamBState.side}
        players={teamBPlayers}
        coach={match.teamB.coach}
        timeoutsRemaining={match.timeoutsRemaining.teamB}
        reverse
      />
      {radarExpanded && (
        <RadarExpandedModal
          mapName={activeMap.mapName}
          markers={radarMarkers}
          latestMarker={latestRadarMarker}
          sideLookup={{ teamA: teamAState.side, teamB: teamBState.side }}
          onClose={() => setRadarExpanded(false)}
        />
      )}
    </div>
  );
}

function CoachLiveMatchView({
  match,
  activeMap,
  latestRound,
  teamAPlayers,
  teamBPlayers,
  teamAState,
  teamBState,
  roundClock,
  roundProgress,
  roundClockLabel,
  layoutMode,
  onLayoutModeChange,
  presentationMode,
  onPresentationModeChange,
  currentPlaybackEvent = null,
  feedEntries = [],
  killFeedEntries = [],
  liveStatusLabel = null,
  playbackStepLabel = null,
  playbackRate = 1.25,
  onPlaybackRateChange,
  soundDesignEnabled = false,
  onSoundDesignChange,
  mobileSite = false,
  siteMode = "desktop",
  onSiteModeChange,
  radarMarkers = [],
  latestRadarMarker = null,
  expectancySeries = [],
  currentExpectancyPoint = null,
}) {
  const isLandscape = useIsLandscape(mobileSite);
  const [radarExpanded, setRadarExpanded] = useState(false);
  const teamAAlive = teamAPlayers.filter((player) => player.alive).length;
  const teamBAlive = teamBPlayers.filter((player) => player.alive).length;

  if (mobileSite && !isLandscape) {
    return <RotatePhonePrompt match={match} activeMap={activeMap} siteMode={siteMode} onSiteModeChange={onSiteModeChange} />;
  }

  return (
    <div
      className={classNames(
        "grid h-[100dvh] min-h-0 overflow-hidden",
        mobileSite ? "grid-rows-[84px_minmax(0,1fr)] gap-2 px-0 py-0" : "grid-rows-[108px_minmax(0,1fr)] gap-4"
      )}
    >
      <div className={classNames("panel flex items-center justify-between gap-3", mobileSite ? "rounded-none border-x-0 border-t-0 px-2 py-2" : "px-4 py-4")}>
        <div className="flex items-center gap-3">
          <div className="text-center">
            <div className="numbers text-2xl text-text sm:text-3xl">{teamAAlive}</div>
            <div className="text-[10px] uppercase tracking-[0.18em] text-muted">Alive</div>
          </div>
          <div className="numbers text-3xl text-accent sm:text-4xl xl:text-5xl">{activeMap.score.teamA}</div>
          <div className="min-w-0">
            <div className="font-display text-xl text-text sm:text-2xl">{match.teamA.tag}</div>
            <div className={classNames("text-[10px] uppercase tracking-[0.18em]", sideToneClasses(teamAState.side).text)}>{teamAState.side}</div>
          </div>
        </div>
        <div className="min-w-0 flex-1 text-center">
          <div className="font-display text-lg text-accent sm:text-2xl">{activeMap.mapName}</div>
          <div className="mt-1 text-[11px] uppercase tracking-[0.18em] text-muted">
            {latestRound?.displayRound ?? `R${activeMap.roundNumber}`} · {liveStatusLabel ?? "Coach View"}{playbackStepLabel ? ` · ${playbackStepLabel}` : ""}
          </div>
          <div className={classNames("mt-1 numbers text-xl sm:text-2xl", roundClock <= 10 ? "text-red-400" : "text-text")}>{roundClockLabel}</div>
        </div>
        <div className="flex items-center gap-3">
          <div className="min-w-0 text-right">
            <div className="font-display text-xl text-text sm:text-2xl">{match.teamB.tag}</div>
            <div className={classNames("text-[10px] uppercase tracking-[0.18em]", sideToneClasses(teamBState.side).text)}>{teamBState.side}</div>
          </div>
          <div className="numbers text-3xl text-sky-300 sm:text-4xl xl:text-5xl">{activeMap.score.teamB}</div>
          <div className="text-center">
            <div className="numbers text-2xl text-text sm:text-3xl">{teamBAlive}</div>
            <div className="text-[10px] uppercase tracking-[0.18em] text-muted">Alive</div>
          </div>
        </div>
      </div>
      <div
        className={classNames(
          "grid min-h-0 overflow-hidden",
          mobileSite ? "grid-cols-[138px_minmax(0,1fr)_138px] gap-2 px-2 pb-2" : "grid-cols-[minmax(230px,280px)_minmax(0,1fr)_minmax(230px,280px)] gap-4"
        )}
      >
        <CoachRosterColumn team={match.teamA} players={teamAPlayers} side={teamAState.side} mobile={mobileSite} />
        <div className={classNames("grid min-h-0 gap-3 overflow-hidden", mobileSite ? "grid-rows-[auto_minmax(0,1fr)_280px_200px]" : "grid-rows-[auto_minmax(0,1fr)_230px]")}>
          <div className={classNames("panel flex flex-wrap items-center justify-between gap-2", mobileSite ? "rounded-none border-x-0 px-2 py-2" : "px-3 py-3")}>
            <div className="flex flex-wrap items-center gap-2">
              {!mobileSite && <SiteModeSwitch siteMode={siteMode} onChange={onSiteModeChange} compact />}
              <LayoutModeSwitch layoutMode={layoutMode} onChange={onLayoutModeChange} compact mobileSite={mobileSite} />
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <PresentationModeSwitch mode={presentationMode} onChange={onPresentationModeChange} />
              <PlaybackSpeedSwitch value={playbackRate} onChange={onPlaybackRateChange} compact />
              <SoundDesignSwitch enabled={soundDesignEnabled} onToggle={onSoundDesignChange} />
            </div>
          </div>
          <div className={classNames("grid min-h-0 gap-3 overflow-hidden", mobileSite ? "grid-rows-[minmax(0,1fr)_280px]" : "grid-cols-[minmax(0,1fr)_minmax(320px,430px)]")}>
            <Panel
              title={mobileSite ? "" : "Coach View"}
              subtitle=""
              className={classNames("min-h-0 overflow-hidden", mobileSite ? "rounded-none border-x-0 p-2" : "p-3")}
              headerClassName={mobileSite ? "mb-0" : "mb-2"}
              action={
                <button
                  type="button"
                  onClick={() => setRadarExpanded(true)}
                  className="rounded-xl border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs uppercase tracking-[0.16em] text-accent transition hover:border-accent hover:bg-accent/15"
                >
                  Open Radar
                </button>
              }
            >
              <RadarPanel
                mapName={activeMap.mapName}
                markers={radarMarkers}
                latestMarker={latestRadarMarker}
                sideLookup={{ teamA: teamAState.side, teamB: teamBState.side }}
                showSidebar={false}
                showSummary={false}
              />
            </Panel>
            <KillFeedPanel
              entries={killFeedEntries}
              title={mobileSite ? "" : "Kill Feed"}
              subtitle=""
              limit={mobileSite ? 8 : 14}
              emphasized={!mobileSite}
              compact={mobileSite}
              className={classNames("min-h-0 overflow-hidden", mobileSite ? "rounded-none border-x-0 p-2" : "p-3")}
            />
          </div>
          <div className={classNames("grid gap-3", mobileSite ? "grid-cols-[minmax(0,1fr)_280px]" : "grid-cols-[minmax(0,1fr)_minmax(320px,430px)]")}>
            <Panel title={mobileSite ? "" : "Round Read"} subtitle={mobileSite ? "" : "Current call, bomb state, and pacing."} className="overflow-hidden p-3">
              <div className="grid h-full gap-3">
                <div className="rounded-2xl border border-border bg-card/60 px-3 py-3">
                  <div className="font-display text-2xl text-text">{latestRound?.strategy ?? "Freeze time"}</div>
                  <div className="mt-1 text-sm text-muted">
                    {currentPlaybackEvent?.label ??
                      `${latestRound?.winnerKey === "teamA" ? match.teamA.tag : match.teamB.tag} win by ${reasonLabel(latestRound?.reason)}`}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-xl border border-border bg-surface/70 px-3 py-2 text-muted">
                    {match.teamA.tag}: <span className="text-text">{roundTypeLabel(latestRound?.roundType?.teamA)}</span>
                  </div>
                  <div className="rounded-xl border border-border bg-surface/70 px-3 py-2 text-muted">
                    {match.teamB.tag}: <span className="text-text">{roundTypeLabel(latestRound?.roundType?.teamB)}</span>
                  </div>
                  <div className="rounded-xl border border-border bg-surface/70 px-3 py-2 text-muted">
                    Bomb: <span className="text-text">{latestRound?.bombPlanted ? latestRound?.plantSite ?? "Planted" : "No plant"}</span>
                  </div>
                </div>
                <div className="rounded-2xl border border-border bg-surface/70 px-3 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Round Win Expectancy</div>
                    <div className="numbers text-sm text-text">
                      {match.teamA.tag} {currentExpectancyPoint?.teamA ?? 50}% · {match.teamB.tag} {currentExpectancyPoint?.teamB ?? 50}%
                    </div>
                  </div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-card">
                    <div className="flex h-full">
                      <div className="bg-accent" style={{ width: `${currentExpectancyPoint?.teamA ?? 50}%` }} />
                      <div className="bg-sky-400" style={{ width: `${currentExpectancyPoint?.teamB ?? 50}%` }} />
                    </div>
                  </div>
                  <div className="mt-2 text-xs text-muted">
                    {expectancySeries.length
                      ? `${expectancySeries.length} checkpoints tracked through the round playback.`
                      : "Expectancy will update once the round timeline begins."}
                  </div>
                </div>
                <div className="rounded-2xl border border-border bg-card/60 px-3 py-3 text-sm text-muted">
                  {latestRound?.highlight ?? "Round is unfolding zone by zone on the radar."}
                </div>
              </div>
            </Panel>
            <Panel title={mobileSite ? "" : "Live Feed"} subtitle={mobileSite ? "" : "Recent calls for casting."} className="flex min-h-0 flex-col overflow-hidden p-3">
              <div className="scrollbar-thin min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                {(feedEntries.length ? feedEntries : activeMap.allLogs.slice(0, 8)).slice(0, mobileSite ? 5 : 8).map((log) => (
                  <div key={log.id} className="rounded-xl border border-border bg-card/60 px-3 py-2">
                    <div className="numbers text-[11px] text-accent">[{log.clock}] {`R${log.roundNumber}`}</div>
                    <div className="mt-1 text-sm leading-5 text-text">{log.label}</div>
                  </div>
                ))}
              </div>
            </Panel>
          </div>
        </div>
        <CoachRosterColumn team={match.teamB} players={teamBPlayers} side={teamBState.side} reverse mobile={mobileSite} />
      </div>
      {radarExpanded && (
        <RadarExpandedModal
          mapName={activeMap.mapName}
          markers={radarMarkers}
          latestMarker={latestRadarMarker}
          sideLookup={{ teamA: teamAState.side, teamB: teamBState.side }}
          onClose={() => setRadarExpanded(false)}
        />
      )}
    </div>
  );
}

function OverlayLiveMatchView({
  match,
  activeMap,
  latestRound,
  teamAPlayers,
  teamBPlayers,
  teamAState,
  teamBState,
  roundClock,
  roundProgress,
  roundClockLabel,
  layoutMode,
  onLayoutModeChange,
  presentationMode,
  onPresentationModeChange,
  currentPlaybackEvent = null,
  feedEntries = [],
  killFeedEntries = [],
  liveStatusLabel = null,
  playbackStepLabel = null,
  playbackRate = 1.25,
  onPlaybackRateChange,
  soundDesignEnabled = false,
  onSoundDesignChange,
  siteMode = "desktop",
  onSiteModeChange,
  radarMarkers = [],
  latestRadarMarker = null,
  expectancySeries = [],
  currentExpectancyPoint = null,
}) {
  const [radarExpanded, setRadarExpanded] = useState(false);
  const currentFrameIndex = Math.max(0, expectancySeries.length - 1);

  return (
    <div className="grid h-[calc(100vh-102px)] min-h-0 grid-rows-[96px_minmax(0,1fr)_260px] gap-3 overflow-hidden">
      <div className="panel flex items-center justify-between gap-4 px-4 py-4">
        <div className="flex items-center gap-4">
          <div className="numbers text-3xl text-accent xl:text-4xl">{activeMap.score.teamA}</div>
          <div>
            <div className="font-display text-2xl text-text">{match.teamA.tag}</div>
            <div className={classNames("text-[11px] uppercase tracking-[0.18em]", sideToneClasses(teamAState.side).text)}>
              {teamAState.side} · {teamAPlayers.filter((player) => player.alive).length} alive
            </div>
          </div>
        </div>
        <div className="min-w-0 flex-1 text-center">
          <div className="truncate font-display text-2xl text-accent xl:text-3xl">{activeMap.mapName}</div>
          <div className="mt-1 text-[11px] uppercase tracking-[0.18em] text-muted">
            {latestRound?.displayRound ?? `R${activeMap.roundNumber}`} · {liveStatusLabel ?? "Broadcast Overlay"}{playbackStepLabel ? ` · ${playbackStepLabel}` : ""}
          </div>
          <div className={classNames("mt-2 numbers text-2xl", roundClock <= 10 ? "text-red-400" : "text-text")}>{roundClockLabel}</div>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <div className="font-display text-2xl text-text">{match.teamB.tag}</div>
            <div className={classNames("text-[11px] uppercase tracking-[0.18em]", sideToneClasses(teamBState.side).text)}>
              {teamBState.side} · {teamBPlayers.filter((player) => player.alive).length} alive
            </div>
          </div>
          <div className="numbers text-3xl text-sky-300 xl:text-4xl">{activeMap.score.teamB}</div>
        </div>
      </div>
      <div className="grid min-h-0 grid-cols-[minmax(210px,240px)_minmax(0,1fr)_minmax(280px,340px)] gap-3 overflow-hidden">
        <CoachRosterColumn team={match.teamA} players={teamAPlayers} side={teamAState.side} />
        <Panel
          title="Broadcast Overlay"
          subtitle="Radar-first stream layout with expectancy, timeline, and clean kill calls."
          className="min-h-0 overflow-hidden p-3"
          headerClassName="mb-3 flex-wrap"
          action={
            <div className="flex max-w-full flex-wrap items-center justify-end gap-2">
              <SiteModeSwitch siteMode={siteMode} onChange={onSiteModeChange} compact />
              <PresentationModeSwitch mode={presentationMode} onChange={onPresentationModeChange} />
              <PlaybackSpeedSwitch value={playbackRate} onChange={onPlaybackRateChange} compact />
              <SoundDesignSwitch enabled={soundDesignEnabled} onToggle={onSoundDesignChange} />
              <LayoutModeSwitch layoutMode={layoutMode} onChange={onLayoutModeChange} />
              <button
                type="button"
                onClick={() => setRadarExpanded(true)}
                className="rounded-xl border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs uppercase tracking-[0.16em] text-accent transition hover:border-accent hover:bg-accent/15"
              >
                Open Radar
              </button>
            </div>
          }
          >
          <div className="grid h-full min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-3">
            <RadarPanel
              mapName={activeMap.mapName}
              markers={radarMarkers}
              latestMarker={latestRadarMarker}
              sideLookup={{ teamA: teamAState.side, teamB: teamBState.side }}
              showSidebar={false}
              showSummary={false}
            />
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(300px,380px)] gap-3">
              <ObserverTimelinePanel
                summary={latestRound}
                currentFrameIndex={currentFrameIndex}
                title="Observer Timeline"
                subtitle="Overlay checkpoints for the current round."
              />
              <WinExpectancyCard
                currentExpectancyPoint={currentExpectancyPoint}
                expectancySeries={expectancySeries}
                teamA={match.teamA}
                teamB={match.teamB}
              />
            </div>
          </div>
        </Panel>
        <div className="grid min-h-0 grid-rows-[300px_minmax(0,1fr)] gap-3 overflow-hidden">
          <CoachRosterColumn team={match.teamB} players={teamBPlayers} side={teamBState.side} reverse />
          <div className="grid min-h-0 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-3 overflow-hidden">
            <Panel title="Kill Feed" subtitle="Latest frags, weapons, and side losses." className="flex min-h-0 flex-col overflow-hidden p-3">
              <div className="scrollbar-thin min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                {killFeedEntries.length ? (
                  killFeedEntries.slice(0, 10).map((entry) => (
                    <div key={entry.id} className="rounded-xl border border-border bg-card/60 px-3 py-2">
                      <div className="flex items-center justify-between gap-3">
                        <div className="numbers text-[11px] text-accent">[{entry.clock}]</div>
                        <div
                          className={classNames(
                            "rounded-full px-2 py-0.5 text-[10px] uppercase tracking-[0.16em]",
                            entry.victimSide === "CT" ? "bg-sky-500/10 text-sky-300" : "bg-accent/10 text-accent"
                          )}
                        >
                          {entry.victimSide === "CT" ? "CT down" : "T down"}
                        </div>
                      </div>
                      <div className="mt-1 text-sm text-text">
                        <span className="font-semibold">{entry.killerNickname ?? "Unknown"}</span>{" "}
                        <span className="text-accent">[{entry.weaponLabel ?? "UTIL"}]</span>{" "}
                        <span className="text-muted">vs</span>{" "}
                        <span className="font-semibold">{entry.victimNickname ?? "Unknown"}</span>
                      </div>
                      <div className="mt-1 text-[11px] uppercase tracking-[0.16em] text-muted">{entry.zone ?? entry.site ?? "mid"}</div>
                    </div>
                  ))
                ) : (
                  <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-border px-4 text-center text-sm text-muted">
                    Waiting for the first frag.
                  </div>
                )}
              </div>
            </Panel>
            <Panel title="Live Feed" subtitle="Caster-ready round narration." className="flex min-h-0 flex-col overflow-hidden p-3">
              <div className="scrollbar-thin min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                {feedEntries.slice(0, 10).map((log) => (
                  <div key={log.id} className="rounded-xl border border-border bg-card/60 px-3 py-2">
                    <div className="numbers text-[11px] text-accent">[{log.clock}] {log.mapName} {`R${log.roundNumber}`}</div>
                    <div className="mt-1 text-sm leading-5 text-text">{log.label}</div>
                  </div>
                ))}
              </div>
            </Panel>
          </div>
        </div>
      </div>
      <div className="rounded-2xl border border-border bg-card/60 px-4 py-3">
        <div className="mb-2 text-[11px] uppercase tracking-[0.18em] text-muted">Round Progress</div>
        <div className="h-2 overflow-hidden rounded-full bg-surface">
          <div className={classNames("h-full rounded-full transition-all", roundClock <= 10 ? "bg-red-500" : "bg-accent")} style={{ width: `${Math.max(4, roundProgress * 100)}%` }} />
        </div>
        <div className="mt-2 text-sm text-muted">{currentPlaybackEvent?.label ?? latestRound?.highlight ?? "Overlay tracks the round event by event."}</div>
      </div>
      {radarExpanded && (
        <RadarExpandedModal
          mapName={activeMap.mapName}
          markers={radarMarkers}
          latestMarker={latestRadarMarker}
          sideLookup={{ teamA: teamAState.side, teamB: teamBState.side }}
          onClose={() => setRadarExpanded(false)}
        />
      )}
    </div>
  );
}

// OBS Window Capture can use a separate same-origin clean output. Both
// windows share one clock, simulation and archive queue via a React portal.
function StreamMatchView(props) {
  const [output,setOutput]=useState(null);
  const [blocked,setBlocked]=useState(false);
  const [zoom,setZoom]=useState(true);
  const [vision,setVision]=useState("");
  const [xray,setXray]=useState(false);
  useEffect(()=>{
    if(!output)return;
    const closed=()=>setOutput(null);
    output.addEventListener("pagehide",closed);
    return ()=>{
      output.removeEventListener("pagehide",closed);
      if(!output.closed)output.close();
    };
  },[output]);
  function toggleOutput(){
    if(output){setOutput(null);return;}
    const popup=window.open("","_blank","popup,width=1280,height=720");
    setBlocked(!popup);
    if(!popup)return;
    popup.document.title="CS2 Match Desk · OBS";
    popup.document.documentElement.lang=document.documentElement.lang;
    for(const style of document.querySelectorAll('link[rel="stylesheet"],style')){
      popup.document.head.append(style.cloneNode(true));
    }
    popup.document.body.style.margin="0";
    popup.document.body.style.background="#070d15";
    setOutput(popup);
  }
  return <>
    <StreamFeed {...props} vision={vision} setVision={setVision} xray={xray} toggleXray={()=>setXray(v=>!v)} zoom={zoom} toggleZoom={()=>setZoom(!zoom)} output={output} blocked={blocked} toggleOutput={toggleOutput}/>
    {output && !output.closed && createPortal(<StreamFeed {...props} vision={vision} xray={xray} cleanOutput zoom={zoom}/>,output.document.body)}
  </>;
}

function StreamFeed({
  cleanOutput=false,vision,setVision,xray,toggleXray,zoom,toggleZoom,output,blocked,toggleOutput,
  match, activeMap, latestRound, teamAPlayers, teamBPlayers, visibleEvents, playing,
  layoutMode, onLayoutModeChange, presentationMode, onPresentationModeChange,
  killFeedEntries, playbackRate, onPlaybackRateChange, soundDesignEnabled, onSoundDesignChange,
  radarMarkers, latestRadarMarker, playback, progress, odds,
}) {
  const { language } = useI18n();
  const ru = language === "ru";
  const [clean, setClean] = useState(cleanOutput);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if(cleanOutput)return;
    const keyboard = (event) => {
      if (event.repeat || event.altKey || event.metaKey || event.ctrlKey) return;
      if (event.code === "Escape") {
        if (expanded) setExpanded(false);
        else setClean(false);
      }
      if (event.code === "KeyF" && !expanded) setClean((value) => !value);
    };
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, [expanded]);

  const plan = playback?.plan;
  const movement = useMemo(()=>plan ? buildMovement(latestRound) : null,[plan,latestRound]);

  const ms = plan ? progress*plan.duration : 0;
  const elapsed = plan ? streamTime(plan,ms) : 0;
  const replay = plan?.decisive && ms>=plan.replayStart && ms<plan.replayEnd;
  const {audioContextRef,arenaVolume,setArenaVolume}=useI18n();
  const palette=palettes[match.streamPalette]??palettes.classic;
  const graph=useMemo(()=>buildExpectancySeries(latestRound,activeMap.mapName),[latestRound,activeMap.mapName]);
  const cuts=useMemo(()=>directorPlan(latestRound,plan),[latestRound,plan]);
  const cut=cuts.find(c=>ms>=c.start && ms<c.end);
  const focus=cut?.focus;
  const individual=vision?.startsWith("p/");
  const subject=individual && movement?.tracks.find(t=>"p/"+t.id===vision);
  const names=Object.values(latestRound?.startLoadouts??{}).flat();
  const pov=names.find(p=>"p/"+p.id===vision);
  const subjectLevel=subject && positionAt(subject,Math.min(elapsed,subject.death)).level;
  const motion = movement && { movement, round:latestRound, palette, plan, vision, xray:xray&&!vision, started:playback.started,
    focus: !zoom||vision?null:replay?plan.decisive:focus,
    live:!replay };
  const intermission = playback?.completed && plan && ms>=plan.replayEnd;
  const replayEvents = replay ? latestRound.timeline.filter(e=>e.elapsed<=elapsed) : null;
  const inCombat=plan && latestRound.bursts?.find(b=>elapsed>=b.from && elapsed<=b.until);
  const activeAreas = plan && (replay || !intermission) ?
    (replayEvents ?? visibleEvents).filter(e=>e.pos && !e.blocked && e.until>elapsed && e.elapsed<=elapsed && (e.kind!=="smoke"||activeSmoke(e,elapsed))) : [];
  const displayedMarkers = vision ? [] : replay ? buildRadarMarkers(replayEvents,activeMap.mapName) : radarMarkers;
  const state = streamState(latestRound, visibleEvents, playing);
  const replayFrame = replay && (replayEvents.at(-1)?.snapshot ?? latestRound.startLoadouts);
  const feed = replay ? killFeedEntries.filter(e=>e.elapsed<=elapsed) : killFeedEntries;
  const chance = replay ? graph[replayEvents.length]?.teamA ?? odds
    : state.finished ? (state.winner==="teamA"?100:0) : odds;
  const plant = (replayEvents ?? visibleEvents).find(e=>e.bombPlanted);
  const bomb = replay ? plant?.plantSite : state.bomb;
  const planting = !state.finished && movement?.plant && !plant && elapsed>=movement.plant.elapsed-3;
  const clock = plan && (replay || !state.finished) ? Math.ceil(Math.max(0,(plant?.detonationAt??115)-elapsed)) : state.seconds;
  const mvp = plan && state.finished && [...latestRound.playerRoundStats[state.winner]].sort((p,q)=>q.formScore-p.formScore)[0];
  const score = state.score ?? activeMap.score;
  const sides = latestRound?.sides ?? { teamA: activeMap.teamAState.side, teamB: activeMap.teamBState.side };
  const teams = ["teamA", "teamB"].map((key, index) => {
    const players = replayFrame ? replayFrame[key] : index ? teamBPlayers : teamAPlayers;
    return {
      key, team: match[key], players, economy:latestRound?.economy, side: sides[key], score: score[key],
      bank: players.reduce((sum, player) => sum + player.money, 0),
      alive: players.filter((p) => p.alive).length, series: match.seriesScore[key],
      buy: roundTypeLabel(latestRound?.roundType[key]),
    };
  });
  const [a, b] = teams;
  const round = latestRound?.roundNumber ?? activeMap.roundNumber;
  const title = round > 24 ? latestRound.displayRound : (ru ? "Раунд " : "Round ") + round + " / 24";
  const latest = feed[0];
  const winner = teams.find((team) => team.key === state.winner);
  const clutch = teams.find((team) => team.alive === 1);
  const solo = clutch?.players.find((p) => p.alive);
  const record = priorClutches(activeMap.rounds, round, clutch?.key, solo);
  const reason = ru ? ({ "bomb exploded": "Взрыв", defuse: "Обезвреживание", time: "Время", elimination: "Ликвидация" })[latestRound?.reason]
    : reasonLabel(latestRound?.reason);
  const streak = latest && feed.filter(e=>e.killerId===latest.killerId).length;
  const status = replay ? (ru?"Повтор · ":"Replay · ")+plan.decisive.killerNickname+"  /  "+plan.decisive.weaponLabel
    : planting ? (ru?"Установка C4":"Planting C4")
    : visibleEvents.at(-1)?.kind==="save" ? (ru?"Сохранение оружия":"Saving equipment")
    : winner ? winner.team.tag + (ru ? " берут раунд" : " win the round") + "  /  " + reason
    : state.defusing ? (ru ? "Обезвреживание" : "Defusing")
    : state.bomb ? (ru ? "Бомба на " : "Bomb planted on ") + state.bomb
    : visibleEvents.at(-1)?.kind==="timeout" ? (ru?"Тайм-аут":"Timeout")+" · "+match[latestRound.timeoutCalled].tag
    : activeAreas.some(e=>e.grenade==="flash") ? (ru?"Световая · ":"Flash · ")+activeAreas.findLast(e=>e.grenade==="flash").site
    : activeAreas.some(e=>e.grenade==="he") ? "HE"
    : activeAreas.some(e=>e.kind!=="smoke") ? (ru?"Зажигательная · ":"Fire · ")+activeAreas.findLast(e=>e.kind!=="smoke").site
    : activeAreas.some(e=>e.kind==="smoke") && visibleEvents.at(-1)?.kind==="smoke" ? (ru?"Дым · ":"Smoke · ")+visibleEvents.at(-1).zone
    : state.strategy ?? (plan ? (ru?"Выход со спавна":"Deployment") : (ru?"Закупка":"Freeze time"));
  const assets = RADAR_ASSETS[activeMap.mapName];
  const level = subjectLevel || (zoom && !vision && !replay && cut ? cut.level : null) || (!vision && replay && assets.lower ? plan.decisive.victimPositionSeed.level : !vision && inCombat && assets.lower ? inCombat.a.level
    : bomb && assets.lower ? (bomb === "B" ? "lower" : "upper")
    : displayedMarkers.at(-1)?.level ?? "upper");
  const ninja = winner && latestRound.reason==="defuse" && teams.find(team=>team.side==="T").alive>=2;
  const highlight = winner && (mvp?.kills===5 ? "ACE" : mvp?.kills===4 ? "4K" : latestRound.roundType[winner.key]==="eco" ? "ECO WIN" : ninja ? "NINJA DEFUSE" : latestRound.clutch ?
    "CLUTCH  ·  1v"+latestRound.clutch.size : winner.alive===5 ? "FLAWLESS" : null);
  const levels = assets.lower ? [level, level === "lower" ? "upper" : "lower"] : ["upper"];
  return (
    <section className="cast" style={{"--ct-tone":palette.CT,"--t-tone":palette.T}} data-clean={clean} aria-label="Stream">
      {!clean && <div className="cast-tools">
        <LayoutModeSwitch compact layoutMode={layoutMode} onChange={onLayoutModeChange} />
        <PresentationModeSwitch mode={presentationMode} onChange={onPresentationModeChange} />
        {plan ? <small>≈ {match.streamMinutes ?? 10} {ru?"мин / карта":"min / map"}</small>
          : <PlaybackSpeedSwitch compact value={playbackRate} onChange={onPlaybackRateChange} />}
        <SoundDesignSwitch enabled={soundDesignEnabled} onToggle={onSoundDesignChange} />
        {soundDesignEnabled&&<label className="inline-flex items-center gap-1">{ru?"Зал":"Crowd"}<input aria-label="Arena volume" type="range" min="0" max="1" step=".05" className="w-16 accent-emerald-400" value={arenaVolume} onChange={e=>setArenaVolume(+e.target.value)}/></label>}
        {plan&&<select aria-label={ru?"Обзор радара":"Radar vision"} className="cast-output" value={vision} onChange={e=>setVision(e.target.value)}>
          <option value="">{ru?"Все игроки":"All players"}</option>
          <option value="teamA">{match.teamA.tag} · POV</option><option value="teamB">{match.teamB.tag} · POV</option>
          {names.map(p=><option key={p.id} value={"p/"+p.id}>{p.nickname} · POV</option>)}
        </select>}
        {plan&&!vision&&<button type="button" className="cast-output" onClick={toggleXray} aria-pressed={xray}>X-ray {xray?"✓":"–"}</button>}
        <button className="cast-output" type="button" aria-pressed={zoom} onClick={toggleZoom}>{ru?"Зум":"Zoom"} {zoom?"✓":"–"}</button>
        <button className="cast-output" type="button" aria-pressed={!!output} onClick={toggleOutput}>
          {output?(ru?"Закрыть OBS":"Close OBS"):(ru?"Окно OBS":"OBS window")}
        </button>
        {blocked && <small role="alert">{ru?"Разрешите всплывающие окна":"Allow pop-ups"}</small>}
        <button type="button" className="cast-clean" onClick={() => setClean(true)}>
          <Maximize size={15} />{ru ? "Чистый эфир" : "Clean feed"} · F
        </button>
      </div>}
      {clean && !cleanOutput && <button type="button" className="cast-exit" onClick={() => setClean(false)}>
        {ru ? "Управление" : "Controls"} · Esc
      </button>}
      <header className="cast-board">
        <StreamTeam team={a} />
        <div className="cast-clock" data-bomb={Boolean(bomb)} data-danger={clock <= 10}>
          <small>{title}</small>
          <strong>{bomb && <Bomb size={24} />}{formatRoundClock(clock)}</strong>
          <div><b data-side={a.side}>{a.alive}</b> vs <b data-side={b.side}>{b.alive}</b></div>
          <i style={{ width: (clock / (bomb ? 40 : 115)) * 100 + "%" }} />
        </div>
        <StreamTeam team={b} />
      </header>
      <div className="cast-stage">
        <StreamRoster elapsed={elapsed} round={latestRound} data={a} latest={latest} feed={feed} />
        <div className="cast-center">
          <div className="cast-meta">
            <strong>{activeMap.mapName}</strong>
            <div className="cast-odds">
              <b data-side={a.side}>{chance}%</b>
              <div data-side={b.side}><i data-side={a.side} style={{width:chance+"%"}}/></div>
              <b data-side={b.side}>{100-chance}%</b>
            </div>
            <FlowLine points={graph.slice(0,1+(replayEvents??visibleEvents).length)} side={a.side}/>
            <span className="cast-history">{activeMap.rounds.slice(-12).map(r=>
              <i key={r.roundNumber} data-side={r.winnerSide} title={r.displayRound+" · "+match[r.winnerKey].tag}/>)}</span>
            <span className="cast-live">{replay ? "Replay" : playing ? "Live" : "Semi-live"}</span>
          </div>
          <div className="cast-radar" onDoubleClick={() => !clean && setExpanded(true)}>
            {levels.map((floor, i) => (
              <div key={floor} className={i ? "cast-inset" : "cast-floor"}>
                <RadarImageStage src={assets[floor]} alt={activeMap.mapName + " " + floor}
                  mapName={activeMap.mapName} level={floor} sideLookup={sides}
                  motion={motion} markers={displayedMarkers.filter((marker) => marker.level === floor)}
                  bombSite={bomb} label={assets.lower ? floor : null} compact={Boolean(i)} />
              </div>
            ))}
            <div className="cast-utility">
              {!individual && activeAreas.slice(-5).reverse().map(e=>{
                const smoke=e.kind==="smoke",instant=e.grenade==="flash"?"FLASH":e.grenade==="he"?"HE":null;
                return <span key={e.id} data-kind={instant??(smoke?"smoke":"fire")}>
                  {instant?"✦":smoke?<Cloud size={15}/>:<Flame size={15}/>}
                  <span>{instant??(smoke ? (ru?"Дым":"Smoke") : (ru?"Огонь":"Fire"))}{e.lineup!=null?" · PRO":e.sample!=null?" · PRO 26":""}</span>
                  <b>{e.site}</b><time>{Math.ceil(e.until-elapsed)}{ru?"с":"s"}</time>
                </span>;
              })}
            </div>
            {winner && plan && !replay && !intermission && <div className="cast-win" data-side={winner.side}>
              <small>{reason} · {score.teamA} – {score.teamB}</small>
              {highlight && <b className="cast-medal">{highlight}</b>}
              <strong>{winner.team.tag} {ru?"берут раунд":"win the round"}</strong>
              <div>★ {mvp.nickname} &nbsp; {mvp.kills+"K"} · {mvp.damage} DMG</div>
              {!playback.completed && ![12,24].includes(round) && !(round>24 && round%3===0) && <small>{ru?"Цена закупки":"Buy cost"} &nbsp; {a.team.tag} {formatMoney(a.economy.nextBuy.teamA)} &nbsp; / &nbsp; {b.team.tag} {formatMoney(b.economy.nextBuy.teamB)}</small>}
            </div>}
            {replay && <div className="cast-replay">↺ &nbsp; {ru?"Повтор":"Replay"} · {plan.decisive.killerNickname}</div>}
            {!clean && <button type="button" aria-label="Expand radar" onClick={() => setExpanded(true)}><Maximize size={16} /></button>}
          </div>
          <div className="cast-status" data-side={winner?.side} data-bomb={Boolean(bomb)}>
            <strong>{individual ? (pov?.nickname??"POV")+" · "+(subject && elapsed>=subject.death ? (ru?"Выбыл":"Eliminated") : ru?"Личный радар":"Player radar") : (vision?match[vision].tag+" · ":"")+status}</strong>
            {!winner && clutch && <span>{a.alive === b.alive ? "1 v 1" :
              (solo.nickname + "  1 v " + Math.max(a.alive, b.alive))}
              {record && a.alive !== b.alive && (ru ? " · Клатчи " : " · Clutches ") + record}</span>}
            {!individual && !winner && !clutch && latest && <span>{streak>1 ? latest.killerNickname+" · "+(streak===5?"ACE":streak+"K") : latest.zoneLabel}</span>}
            {winner && latestRound.clutch && <span>{latestRound.clutch.nickname} · 1 v {latestRound.clutch.size}</span>}
          </div>
        </div>
        <StreamRoster elapsed={elapsed} round={latestRound} data={b} latest={latest} feed={feed} />
      </div>
      <footer className="cast-feed">
        <div className="cast-feed-title"><Crosshair size={18} />{ru ? "Фраги" : "Kill feed"}</div>
        {!latest && <span>{inCombat ? (ru?"Перестрелка":"Engaged") :
          ru ? "Ожидание первого фрага" : "Waiting for first kill"}</span>}
        {feed.slice(0, 3).map((kill) => (
          <div className="cast-frag" key={kill.id}>
            <div><b data-side={sides[kill.killerTeamKey]}>{kill.killerNickname}</b>
              <em>{kill.throughSmoke?"SMOKE · ":kill.throughCover?"COVER · ":""}{kill.weaponLabel}{kill.headshot ? " · HS" : ""}</em>
              <b data-side={kill.victimSide}>{kill.victimNickname}</b>
            </div>
            <small>{kill.clock} · {kill.zoneLabel}
              {kill.traded ? "  /  TRADE" : kill.openingKill ? "  /  OPEN" : ""}</small>
          </div>
        ))}
      </footer>
      {plan?.intro>0 && ms<plan.intro && (round===13 ? <HalfReport rounds={activeMap.rounds.slice(0,12)} ru={ru}/> : <BroadcastIntro match={match} round={latestRound} ru={ru} sides={sides} />)}
      {intermission && (ms-plan.replayEnd<reelMs+studioMs?<MapMoment ms={ms-plan.replayEnd} audio={!cleanOutput && soundDesignEnabled?audioContextRef:null} volume={arenaVolume} map={playback.completed.maps.filter(m=>m.finished).at(-1)} ru={ru}/>:<MapBreak match={playback.completed} ru={ru} />)}
      {expanded && <RadarExpandedModal motion={motion} mapName={activeMap.mapName} markers={displayedMarkers}
        latestMarker={latestRadarMarker} sideLookup={sides} onClose={() => setExpanded(false)} />}
    </section>
  );
}

function StreamTeam({ team: data }) {
  const { key, team, side, score, series, alive } = data;
  return (
    <div className="cast-team" data-side={side} data-reverse={key === "teamB"}>
      <div className="cast-logo" data-badge={Boolean(team.vrs && /^[A-Z0-9]{2,3}$/.test(team.logo))}>{renderLogo(team.logo, team.tag.slice(0, 2))}</div>
      <div className="cast-name">
        <strong>{team.name}</strong>
        <div>{side} <span>{Array.from({ length: 5 }, (_, i) => <i key={i} data-on={i < alive} />)}</span></div>
      </div>
      <div className="cast-series"><small>Maps</small><b>{series}</b></div>
      <strong className="cast-score">{score}</strong>
    </div>
  );
}

function StreamRoster({ data, latest, feed,elapsed,round }) {
  const { team, key, side, players, bank, buy } = data;
  return (
    <div className="cast-roster" data-side={side} data-reverse={key === "teamB"}>
      <div className="cast-bank"><b>{team.tag} &nbsp; / &nbsp; {buy}</b><span>{formatMoney(bank)}</span></div>
      {players.map((player,index) => {
        const gun=weaponFrame(round,player.id,elapsed);
        const image=team.players.find(p=>p.id===player.id)?.portrait;
        const weapon=gun.weapon==="GLOCK"?"Glock":gun.weapon==="USP"?"USP":gun.picked ? (gun.weapon==="AK47"?"AK":gun.weapon) : player.weaponLabel;
        const kills = feed.filter((kill) => kill.killerId === player.id).length;
        return (
          <div key={player.id} className="cast-player" data-loot={gun.picked&&player.alive} data-dead={!player.alive} data-hot={latest?.killerId === player.id}>
            {player.alive&&(gun.reload||gun.flash)&&<i className="cast-action" data-flash={gun.flash} style={{width:gun.progress*100+"%"}}/>}
            <div className="cast-row">
              {typeof image==="string" && /^https:\/\//.test(image)&&<img loading="lazy" referrerPolicy="no-referrer" className="cast-photo" src={image} alt="" onError={e=>e.currentTarget.hidden=true}/>}
              <i className="cast-number">{index+(key==="teamA"?1:6)}</i>
              <strong>{player.nickname}</strong>
              {data.economy?.hero?.[key]===player.id ? <em>HERO</em> :
                data.economy?.drops?.[key]?.some(d=>d.to===player.id) && <em>↓</em>}
              {kills > 0 && <em>{kills}K</em>}
              {player.alive&&<WeaponIcon id={weapon}/>}
              <b>{player.alive ? gun.flash?"FLASH":gun.reload?"RELOAD":(gun.picked?"↑ ":gun.zoom?gun.zoom+"× ":"")+weapon+(gun.rounds!=null?" · "+gun.rounds:"") : <Skull size={18} />}</b>
            </div>
            <div className="cast-details">
              <span>{team.players.find((p) => p.id === player.id)?.isCaptain ? "★ " : ""}{shortRoleLabel(player.role)}</span>
              <span>{player.kills} / {player.deaths}</span>
              {player.alive&&<Grenades round={round} player={player} elapsed={elapsed} team={key}/>}
              {Math.abs(player.confidence)>.2 && <span style={{color:player.confidence>0?"#6ce6bd":"#ff9484"}}>{player.confidence>0?"▲":"▼"}</span>}
              {player.alive && player.armor && <Shield size={14} fill={player.helmet ? "currentColor" : "none"} />}
              {player.alive && player.defuseKit && <span>KIT</span>}
              <span>{formatMoney(player.money)}</span>
            </div>
            <div className="cast-health"><div><i style={{ width: player.hp + "%" }} /></div><b>{player.hp}</b></div>
          </div>
        );
      })}
    </div>
  );
}

function CoachRosterColumn({ team, players, side, reverse = false, mobile = false }) {
  const tone = sideToneClasses(side);
  return (
    <section className={classNames("panel min-h-0 overflow-hidden", mobile ? "rounded-none border-x-0 p-2" : "p-3")}>
      <div className={classNames("mb-3 flex items-center justify-between rounded-2xl border px-3 py-3", tone.border, tone.bg, reverse && "flex-row-reverse text-right")}>
        <div className="min-w-0">
          <div className="font-display text-2xl text-text">{team.tag}</div>
          <div className="text-[11px] uppercase tracking-[0.18em] text-muted">{team.coach.nickname}</div>
        </div>
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-surface">{renderLogo(team.logo, team.tag[0])}</div>
      </div>
      <div className="scrollbar-thin grid min-h-0 gap-2 overflow-y-auto pr-1">
        {players.map((player) => (
          <CoachPlayerRow key={player.id} player={player} side={side} reverse={reverse} mobile={mobile} />
        ))}
      </div>
    </section>
  );
}

function CoachPlayerRow({ player, side, reverse = false, mobile = false }) {
  const tone = sideToneClasses(side);
  return (
    <div className={classNames("rounded-2xl border px-3 py-2.5", player.alive ? tone.border : "border-border bg-surface/60 opacity-75")}>
      <div className={classNames("flex items-center justify-between gap-3", reverse && "flex-row-reverse text-right")}>
        <div className="min-w-0">
          <div className="truncate font-display text-lg text-text">{player.nickname}</div>
          <div className="numbers text-xs text-muted">{player.kills}/{player.deaths}/{player.assists}</div>
        </div>
        <div className={classNames("rounded-lg px-2 py-1 text-[11px] font-semibold", weaponBadgeClasses(player.weaponType))}>
          [{player.weaponLabel}]
        </div>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface">
        <div className={classNames("h-full rounded-full", tone.bar)} style={{ width: `${player.alive ? player.hp : 0}%` }} />
      </div>
      <PlayerFormStrip series={player.formSeries} reverse={reverse} compact={mobile} />
      <div className={classNames("mt-2 flex items-center justify-between gap-2 text-[11px]", reverse && "flex-row-reverse")}>
        <span className="text-muted">{player.alive ? `${player.hp} HP` : "OUT"}</span>
        <span className="text-muted">{player.armor ? (player.helmet ? "Armor+H" : "Armor") : "No Armor"} · U {player.utilityCount}</span>
        {!mobile && <span className="numbers text-emerald-300">{formatMoney(player.money)}</span>}
      </div>
    </div>
  );
}

function TeamHeader({ team, score, side, reverse = false }) {
  return (
    <div className={classNames("flex items-center gap-4", reverse && "flex-row-reverse text-right")}>
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-border bg-surface">
        {renderLogo(team.logo)}
      </div>
      <div>
        <div className="font-display text-4xl text-text">{score}</div>
        <div className="font-display text-2xl text-text">{team.tag}</div>
        <div className={classNames("text-xs uppercase tracking-[0.2em]", side === "CT" ? "text-sky-300" : "text-accent")}>
          {side}-Side
        </div>
      </div>
    </div>
  );
}

function LayoutModeSwitch({ layoutMode, onChange, compact = false, mobileSite = false }) {
  const modes = mobileSite
    ? [
        { id: "broadcast", label: compact ? "Detail" : "Detailed" },
        { id: "coach", label: "Coach" },
      ]
    : [
        { id: "broadcast", label: compact ? "Desk" : "Broadcast" },
        { id: "overlay", label: "Overlay" },
        { id: "coach", label: "Coach" },
        { id: "stream", label: "Stream" },
        { id: "phone", label: "Phone" },
      ];

  return (
    <div className="flex items-center gap-2 rounded-xl border border-border bg-card/70 p-1">
      {modes.map((mode) => (
        <button
          key={mode.id}
          type="button"
          onClick={() => onChange?.(mode.id)}
          className={classNames(
            "rounded-lg border px-3 py-1.5 transition",
            compact ? "text-[11px]" : "text-xs uppercase tracking-[0.16em]",
            layoutMode === mode.id
              ? "border-accent bg-accent/10 text-accent"
              : "border-transparent text-muted hover:text-text"
          )}
        >
          {mode.label}
        </button>
      ))}
    </div>
  );
}

function SiteModeSwitch({ siteMode, onChange }) {
  const { language } = useI18n();
  return <select aria-label={language === "ru" ? "Режим интерфейса" : "Interface layout"} value={siteMode ?? "auto"} onChange={e => onChange(e.target.value === "auto" ? null : e.target.value)} className="max-w-28 rounded-lg border border-border bg-card px-2 text-xs"><option value="auto">{language === "ru" ? "Авто" : "Auto"}</option><option value="desktop">PC</option><option value="mobile">{language === "ru" ? "Телефон" : "Phone"}</option></select>;
}

function PresentationModeSwitch({ mode, onChange }) {
  return (
    <div className="flex items-center gap-1 rounded-xl border border-border bg-card/70 p-1">
      {[
        { id: "semi", label: "Semi-Live" },
        { id: "live", label: "Live" },
      ].map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onChange?.(item.id)}
          className={classNames(
            "rounded-lg border px-3 py-1.5 text-xs uppercase tracking-[0.14em] transition",
            mode === item.id
              ? "border-accent bg-accent/10 text-accent"
              : "border-transparent text-muted hover:text-text"
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

function PlaybackSpeedSwitch({ value, onChange, compact = false }) {
  const options = [
    { value: 0.85, label: "Fast" },
    { value: 1, label: "1x" },
    { value: 1.25, label: "Slow" },
    { value: 1.55, label: "Slower" },
    { value: 1.85, label: "Slowest" },
  ];

  return (
    <div className="flex items-center gap-1 rounded-xl border border-border bg-card/70 p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange?.(option.value)}
          className={classNames(
            "rounded-lg border px-3 py-1.5 transition",
            compact ? "text-[11px]" : "text-xs uppercase tracking-[0.14em]",
            Math.abs(value - option.value) < 0.001
              ? "border-accent bg-accent/10 text-accent"
              : "border-transparent text-muted hover:text-text"
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function SoundDesignSwitch({ enabled, onToggle }) {
  return (
    <button
      type="button"
      onClick={() => onToggle?.(!enabled)}
      className={classNames(
        "inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs uppercase tracking-[0.14em] transition",
        enabled
          ? "border-accent bg-accent/10 text-accent"
          : "border-border bg-card/70 text-muted hover:text-text"
      )}
    >
      {enabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
      {enabled ? "Sound On" : "Sound Off"}
    </button>
  );
}

function PhoneLandscapeLiveMatchView({
  match,
  activeMap,
  latestRound,
  teamAPlayers,
  teamBPlayers,
  teamAState,
  teamBState,
  roundClock,
  roundProgress,
  layoutMode,
  onLayoutModeChange,
  presentationMode = "semi",
  onPresentationModeChange,
  playbackRate = 1.25,
  onPlaybackRateChange,
  soundDesignEnabled = false,
  onSoundDesignChange,
  currentPlaybackEvent = null,
  feedEntries = [],
  liveStatusLabel = null,
  playbackStepLabel = null,
  fullscreen,
  mobileSite = false,
  siteMode = "desktop",
  onSiteModeChange,
  radarMarkers = [],
  latestRadarMarker = null,
}) {
  const { t } = useI18n();
  const isLandscape = useIsLandscape(mobileSite);
  const [mobilePane, setMobilePane] = useState("round");
  const economyData = activeMap.economyHistory.map((entry) => ({
    ...entry,
    label: entry.label,
  }));

  if (mobileSite && !isLandscape) {
    return <RotatePhonePrompt match={match} activeMap={activeMap} siteMode={siteMode} onSiteModeChange={onSiteModeChange} />;
  }

  if (mobileSite) {
    return (
      <MobileLiveMatchView
        match={match}
        activeMap={activeMap}
        latestRound={latestRound}
        teamAPlayers={teamAPlayers}
        teamBPlayers={teamBPlayers}
        teamAState={teamAState}
        teamBState={teamBState}
        roundClock={roundClock}
        roundProgress={roundProgress}
        economyData={economyData}
        mobilePane={mobilePane}
        onPaneChange={setMobilePane}
        presentationMode={presentationMode}
        onPresentationModeChange={onPresentationModeChange}
        currentPlaybackEvent={currentPlaybackEvent}
        feedEntries={feedEntries}
        liveStatusLabel={liveStatusLabel}
        playbackStepLabel={playbackStepLabel}
        siteMode={siteMode}
        onSiteModeChange={onSiteModeChange}
        radarMarkers={radarMarkers}
        latestRadarMarker={latestRadarMarker}
        playbackRate={playbackRate}
        onPlaybackRateChange={onPlaybackRateChange}
        soundDesignEnabled={soundDesignEnabled}
        onSoundDesignChange={onSoundDesignChange}
      />
    );
  }

  return (
    <div
      className={classNames(
        "grid min-h-0 grid-cols-[126px_minmax(0,1fr)_126px] gap-1.5 overflow-hidden sm:grid-cols-[145px_minmax(0,1fr)_145px]",
        fullscreen ? "h-[100dvh] w-screen" : "h-[calc(100dvh-98px)]"
      )}
    >
      <CompactTeamColumn
        team={match.teamA}
        score={activeMap.score.teamA}
        side={teamAState.side}
        players={teamAPlayers}
      />
      <div className="grid min-h-0 grid-rows-[76px_minmax(0,1fr)] gap-1.5 overflow-hidden">
        <div className="panel overflow-hidden rounded-none border-x-0 border-t-0 p-2 sm:rounded-2xl sm:border sm:p-2.5">
          <div className="rounded-xl border border-border bg-card/70 px-3 py-2">
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
              <div>
                <div className="font-display text-sm text-text sm:text-lg">{match.teamA.tag}</div>
                <div className="numbers text-2xl text-accent sm:text-3xl">{activeMap.score.teamA}</div>
              </div>
              <div className="text-center">
                <div className="font-display text-lg text-accent sm:text-xl">{activeMap.mapName}</div>
                <div className="mt-0.5 text-[10px] uppercase tracking-[0.16em] text-muted">
                  {latestRound?.displayRound ?? `R${activeMap.roundNumber}`} · {activeMap.overtimeNumber ? `OT ${activeMap.overtimeNumber}` : "Reg"}
                </div>
                <div className={classNames("numbers text-base", roundClock <= 10 ? "text-red-400" : "text-text")}>
                  {formatRoundClock(roundClock)}
                </div>
              </div>
              <div className="text-right">
                <div className="font-display text-sm text-text sm:text-lg">{match.teamB.tag}</div>
                <div className="numbers text-2xl text-sky-300 sm:text-3xl">{activeMap.score.teamB}</div>
              </div>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface">
              <div
                className={classNames("h-full rounded-full transition-all", roundClock <= 10 ? "bg-red-500" : "bg-accent")}
                style={{ width: `${Math.max(4, roundProgress * 100)}%` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-end gap-2">
              <PresentationModeSwitch mode={presentationMode} onChange={onPresentationModeChange} />
              <PlaybackSpeedSwitch value={playbackRate} onChange={onPlaybackRateChange} compact />
              <SoundDesignSwitch enabled={soundDesignEnabled} onToggle={onSoundDesignChange} />
              <LayoutModeSwitch layoutMode={layoutMode} onChange={onLayoutModeChange} compact mobileSite={mobileSite} />
            </div>
          </div>
        </div>
        <div className="grid min-h-0 grid-cols-[minmax(0,1fr)_164px] gap-1.5 overflow-hidden sm:grid-cols-[minmax(0,1fr)_190px]">
          <Panel title={mobileSite ? "" : t("round_hud")} subtitle={mobileSite ? "" : "Core round context."} className="min-h-0 overflow-hidden rounded-none border-x-0 p-2 sm:rounded-2xl sm:border sm:p-2.5">
            {latestRound ? (
              <div className="grid h-full min-h-0 grid-rows-[auto_auto_1fr] gap-2">
                <div className="rounded-2xl border border-border bg-card/60 px-3 py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="font-display text-2xl text-text">{latestRound.strategy}</div>
                      <div className="text-xs text-muted">
                        {currentPlaybackEvent?.label ??
                          `${latestRound.winnerKey === "teamA" ? match.teamA.tag : match.teamB.tag} win by ${reasonLabel(latestRound.reason)}`}
                      </div>
                    </div>
                    <div className="rounded-full border border-border px-2.5 py-1 text-[10px] uppercase tracking-[0.16em] text-muted">
                      {liveStatusLabel ? `${liveStatusLabel}${playbackStepLabel ? ` · ${playbackStepLabel}` : ""}` : latestRound.displayRound}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-xl border border-border bg-surface/80 px-3 py-2">
                    <div className="text-[10px] uppercase tracking-[0.16em] text-muted">{match.teamA.tag}</div>
                    <div className="mt-1 text-xs text-text">{roundTypeLabel(latestRound.roundType.teamA)}</div>
                  </div>
                  <div className="rounded-xl border border-border bg-surface/80 px-3 py-2">
                    <div className="text-[10px] uppercase tracking-[0.16em] text-muted">{match.teamB.tag}</div>
                    <div className="mt-1 text-xs text-text">{roundTypeLabel(latestRound.roundType.teamB)}</div>
                  </div>
                  <div className="rounded-xl border border-border bg-surface/80 px-3 py-2">
                    <div className="text-[10px] uppercase tracking-[0.16em] text-muted">Bomb</div>
                    <div className="mt-1 text-xs text-text">{latestRound.bombPlanted ? latestRound.plantSite ?? "Planted" : "No plant"}</div>
                  </div>
                </div>
                <div className="grid min-h-0 grid-cols-2 gap-2">
                  <div className="rounded-2xl border border-border bg-card/60 px-3 py-2.5">
                    <div className="text-[10px] uppercase tracking-[0.16em] text-muted">Top {match.teamA.tag}</div>
                    <div className="mt-1 font-display text-xl text-text">{latestRound.spectatorLeaders.teamA.nickname}</div>
                    <div className="numbers text-sm" style={{ color: getRatingColor(latestRound.spectatorLeaders.teamA.rating) }}>
                      {latestRound.spectatorLeaders.teamA.rating}
                    </div>
                    <div className="mt-2 numbers text-xs text-muted">{formatMoney(latestRound.economy.teamATotalMoney)}</div>
                  </div>
                  <div className="rounded-2xl border border-border bg-card/60 px-3 py-2.5">
                    <div className="text-[10px] uppercase tracking-[0.16em] text-muted">Top {match.teamB.tag}</div>
                    <div className="mt-1 font-display text-xl text-text">{latestRound.spectatorLeaders.teamB.nickname}</div>
                    <div className="numbers text-sm" style={{ color: getRatingColor(latestRound.spectatorLeaders.teamB.rating) }}>
                      {latestRound.spectatorLeaders.teamB.rating}
                    </div>
                    <div className="mt-2 numbers text-xs text-muted">{formatMoney(latestRound.economy.teamBTotalMoney)}</div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-border px-4 text-center text-xs text-muted">
                Waiting for the first round.
              </div>
            )}
          </Panel>
          <Panel title={mobileSite ? "" : t("live_feed")} subtitle={mobileSite ? "" : "Recent calls."} className="flex min-h-0 flex-col overflow-hidden rounded-none border-x-0 p-2 sm:rounded-2xl sm:border sm:p-2.5">
            <div className="scrollbar-thin min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
              {(feedEntries.length ? feedEntries : activeMap.allLogs.slice(0, 8)).map((log, index) => (
                <div key={log.id} className="rounded-xl border border-border bg-card/60 px-2.5 py-2">
                  <div className="numbers text-[10px] text-accent">[{log.clock}] {`R${log.roundNumber}`}</div>
                  <div className="mt-1 text-[11px] leading-4 text-text">{log.label}</div>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>
      <CompactTeamColumn
        team={match.teamB}
        score={activeMap.score.teamB}
        side={teamBState.side}
        players={teamBPlayers}
        reverse
      />
    </div>
  );
}

function CompactTeamColumn({ team, score, side, players, reverse = false }) {
  const tone = sideToneClasses(side);

  return (
    <section className="panel page-enter grid h-full min-h-0 grid-rows-[48px_repeat(5,minmax(0,1fr))] gap-1 rounded-none border-y-0 p-1.5 sm:rounded-2xl sm:border sm:p-2">
      <div className={classNames("flex items-center justify-between rounded-xl border px-2.5 py-2", tone.border, tone.bg, reverse && "flex-row-reverse text-right")}>
        <div className="min-w-0">
          <div className="truncate font-display text-base text-text sm:text-xl">{team.tag}</div>
          <div className={classNames("text-[10px] uppercase tracking-[0.16em]", tone.text)}>{side}</div>
        </div>
        <div className="numbers text-2xl text-text sm:text-3xl">{score}</div>
      </div>
      {players.map((player) => (
        <CompactTeamPlayerCard key={player.id} player={player} side={side} reverse={reverse} />
      ))}
    </section>
  );
}

function CompactTeamPlayerCard({ player, side, reverse = false }) {
  const tone = sideToneClasses(side);

  return (
    <div className={classNames("rounded-lg border px-1.5 py-1", player.alive ? tone.border : "border-border bg-surface/60 opacity-70")}>
      <div className={classNames("flex items-center justify-between gap-1", reverse && "flex-row-reverse text-right")}>
        <div className="min-w-0">
          <div className="truncate font-display text-[13px] text-text sm:text-sm">{player.nickname}</div>
          <div className="numbers text-[10px] text-muted">
            {player.kills}/{player.deaths}/{player.assists}
          </div>
        </div>
        <div className={classNames("rounded-md px-1.5 py-0.5 text-[10px] font-semibold", weaponBadgeClasses(player.weaponType))}>
          [{player.weaponLabel}]
        </div>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface">
        <div
          className={classNames("h-full rounded-full", tone.bar)}
          style={{ width: `${player.alive ? player.hp : 0}%` }}
        />
      </div>
      <div className={classNames("mt-1 flex items-center justify-between text-[10px]", reverse && "flex-row-reverse")}>
        <span className="text-muted">{player.alive ? `${player.hp} HP` : "OUT"}</span>
        <span className="text-muted">U {player.utilityCount}</span>
        <span style={{ color: getRatingColor(player.rating) }} className="numbers">
          {player.rating}
        </span>
      </div>
    </div>
  );
}

function RotatePhonePrompt({ match, activeMap, siteMode, onSiteModeChange }) {
  return (
    <div className="flex h-[100dvh] w-screen items-center justify-center overflow-hidden px-4 py-5">
      <div className="panel w-full max-w-sm rounded-3xl p-6 text-center">
        <div className="text-xs uppercase tracking-[0.24em] text-accent">Mobile Live</div>
        <div className="mt-3 font-display text-4xl text-text">Rotate Phone</div>
        <div className="mt-3 text-sm text-muted">
          The mobile live HUD is tuned for landscape so all 10 players, the score, and round context stay visible.
        </div>
        <div className="mt-5 rounded-2xl border border-border bg-card/70 px-4 py-3">
          <div className="flex items-center justify-between">
            <div className="text-left">
              <div className="font-display text-xl text-text">{match.teamA.tag}</div>
              <div className="numbers text-2xl text-accent">{activeMap.score.teamA}</div>
            </div>
            <div className="text-center">
              <div className="font-display text-xl text-accent">{activeMap.mapName}</div>
              <div className="text-[10px] uppercase tracking-[0.18em] text-muted">Landscape</div>
            </div>
            <div className="text-right">
              <div className="font-display text-xl text-text">{match.teamB.tag}</div>
              <div className="numbers text-2xl text-sky-300">{activeMap.score.teamB}</div>
            </div>
          </div>
        </div>
        <div className="mt-5 flex justify-center">
          <SiteModeSwitch siteMode={siteMode} onChange={onSiteModeChange} />
        </div>
      </div>
    </div>
  );
}

function MobileLiveMatchView({
  match,
  activeMap,
  latestRound,
  teamAPlayers,
  teamBPlayers,
  teamAState,
  teamBState,
  roundClock,
  roundProgress,
  economyData,
  mobilePane,
  onPaneChange,
  presentationMode = "semi",
  onPresentationModeChange,
  playbackRate = 1.25,
  onPlaybackRateChange,
  soundDesignEnabled = false,
  onSoundDesignChange,
  currentPlaybackEvent = null,
  feedEntries = [],
  liveStatusLabel = null,
  playbackStepLabel = null,
  siteMode = "mobile",
  onSiteModeChange,
  radarMarkers = [],
  latestRadarMarker = null,
}) {
  const tabs = [
    { id: "round", label: "Round" },
    { id: "feed", label: "Feed" },
    { id: "map", label: "Map" },
    { id: "econ", label: "Economy" },
  ];

  return (
    <div className="grid h-[100dvh] w-screen grid-cols-[112px_minmax(0,1fr)_112px] gap-1 overflow-hidden bg-hero-grid px-1 py-1 sm:grid-cols-[124px_minmax(0,1fr)_124px]">
      <MobileCompactTeamColumn team={match.teamA} score={activeMap.score.teamA} side={teamAState.side} players={teamAPlayers} />
      <div className="grid min-h-0 grid-rows-[38px_58px_32px_minmax(0,1fr)] gap-1 overflow-hidden">
        <div className="panel rounded-2xl p-1.5">
          <div className="flex items-center justify-between gap-1">
            <SiteModeSwitch siteMode={siteMode} onChange={onSiteModeChange} compact />
            <PresentationModeSwitch mode={presentationMode} onChange={onPresentationModeChange} />
            <PlaybackSpeedSwitch value={playbackRate} onChange={onPlaybackRateChange} compact />
            <SoundDesignSwitch enabled={soundDesignEnabled} onToggle={onSoundDesignChange} />
          </div>
        </div>
        <div className="panel rounded-2xl p-2">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card/80 px-3 py-2">
            <div className="min-w-0">
              <div className="font-display text-sm text-text">{match.teamA.tag}</div>
              <div className={classNames("text-[9px] uppercase tracking-[0.18em]", sideToneClasses(teamAState.side).text)}>{teamAState.side}</div>
            </div>
            <div className="numbers text-3xl text-accent">{activeMap.score.teamA}</div>
            <div className="min-w-0 text-center">
              <div className="font-display text-lg text-accent">{activeMap.mapName}</div>
              <div className="text-[10px] uppercase tracking-[0.16em] text-muted">{latestRound?.displayRound ?? `R${activeMap.roundNumber}`}</div>
              <div className="numbers text-sm text-text">{formatRoundClock(roundClock)}</div>
            </div>
            <div className="numbers text-3xl text-sky-300">{activeMap.score.teamB}</div>
            <div className="min-w-0 text-right">
              <div className="font-display text-sm text-text">{match.teamB.tag}</div>
              <div className={classNames("text-[9px] uppercase tracking-[0.18em]", sideToneClasses(teamBState.side).text)}>{teamBState.side}</div>
            </div>
          </div>
          <div className="mt-1 h-1 overflow-hidden rounded-full bg-surface">
            <div className={classNames("h-full rounded-full transition-all", roundClock <= 10 ? "bg-red-500" : "bg-accent")} style={{ width: `${Math.max(4, roundProgress * 100)}%` }} />
          </div>
        </div>
        <div className="panel rounded-2xl p-1">
          <div className="grid h-full grid-cols-4 gap-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onPaneChange(tab.id)}
                className={classNames(
                  "rounded-xl border text-[10px] uppercase tracking-[0.18em] transition",
                  mobilePane === tab.id ? "border-accent bg-accent/10 text-accent" : "border-border bg-card/50 text-muted"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
        <div className="panel min-h-0 overflow-hidden rounded-2xl p-2">
          {mobilePane === "feed" ? (
            <MobileFeedPanel logs={feedEntries.length ? feedEntries : activeMap.allLogs} limit={7} />
          ) : mobilePane === "map" ? (
            <RadarPanel
              mapName={activeMap.mapName}
              markers={radarMarkers}
              latestMarker={latestRadarMarker}
              sideLookup={{ teamA: teamAState.side, teamB: teamBState.side }}
              compact
            />
          ) : mobilePane === "econ" ? (
            <MobileEconomyPanel economyData={economyData} latestRound={latestRound} teamA={match.teamA} teamB={match.teamB} timeoutsRemaining={match.timeoutsRemaining} />
          ) : (
            <MobileRoundContext
              match={match}
              latestRound={latestRound}
              fallbackRound={activeMap.roundNumber}
              currentPlaybackEvent={currentPlaybackEvent}
              liveStatusLabel={liveStatusLabel}
              playbackStepLabel={playbackStepLabel}
            />
          )}
        </div>
      </div>
      <MobileCompactTeamColumn team={match.teamB} score={activeMap.score.teamB} side={teamBState.side} players={teamBPlayers} reverse />
    </div>
  );
}

function MobileRoundContext({
  match,
  latestRound,
  fallbackRound,
  currentPlaybackEvent = null,
  liveStatusLabel = null,
  playbackStepLabel = null,
}) {
  if (!latestRound) {
    return (
      <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-border px-4 text-center text-xs text-muted">
        Waiting for round {fallbackRound}.
      </div>
    );
  }

  return (
    <div className="grid h-full min-h-0 grid-rows-[auto_auto_1fr] gap-2">
      <div className="rounded-2xl border border-border bg-card/60 px-3 py-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="font-display text-xl text-text">{latestRound.strategy}</div>
            <div className="truncate text-[11px] text-muted">
              {currentPlaybackEvent?.label ??
                `${latestRound.winnerKey === "teamA" ? match.teamA.tag : match.teamB.tag} win by ${reasonLabel(latestRound.reason)}`}
            </div>
          </div>
          <div className="rounded-full border border-border px-2 py-1 text-[10px] uppercase tracking-[0.16em] text-muted">
            {liveStatusLabel ? `${liveStatusLabel}${playbackStepLabel ? ` · ${playbackStepLabel}` : ""}` : latestRound.displayRound}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-border bg-surface/80 px-2.5 py-2">
          <div className="text-[10px] uppercase tracking-[0.14em] text-muted">{match.teamA.tag}</div>
          <div className="mt-1 text-xs text-text">{roundTypeLabel(latestRound.roundType.teamA)}</div>
        </div>
        <div className="rounded-xl border border-border bg-surface/80 px-2.5 py-2">
          <div className="text-[10px] uppercase tracking-[0.14em] text-muted">Bomb</div>
          <div className="mt-1 text-xs text-text">{latestRound.bombPlanted ? latestRound.plantSite ?? "Planted" : "No plant"}</div>
        </div>
        <div className="rounded-xl border border-border bg-surface/80 px-2.5 py-2">
          <div className="text-[10px] uppercase tracking-[0.14em] text-muted">{match.teamB.tag}</div>
          <div className="mt-1 text-xs text-text">{roundTypeLabel(latestRound.roundType.teamB)}</div>
        </div>
      </div>
      <div className="grid min-h-0 grid-cols-2 gap-2">
        <div className="rounded-2xl border border-border bg-card/60 px-3 py-2.5">
          <div className="text-[10px] uppercase tracking-[0.16em] text-muted">Top {match.teamA.tag}</div>
          <div className="mt-1 truncate font-display text-lg text-text">{latestRound.spectatorLeaders.teamA.nickname}</div>
          <div className="numbers text-sm" style={{ color: getRatingColor(latestRound.spectatorLeaders.teamA.rating) }}>
            {latestRound.spectatorLeaders.teamA.rating}
          </div>
          <div className="mt-1 numbers text-[11px] text-muted">{formatMoney(latestRound.economy.teamATotalMoney)}</div>
        </div>
        <div className="rounded-2xl border border-border bg-card/60 px-3 py-2.5">
          <div className="text-[10px] uppercase tracking-[0.16em] text-muted">Top {match.teamB.tag}</div>
          <div className="mt-1 truncate font-display text-lg text-text">{latestRound.spectatorLeaders.teamB.nickname}</div>
          <div className="numbers text-sm" style={{ color: getRatingColor(latestRound.spectatorLeaders.teamB.rating) }}>
            {latestRound.spectatorLeaders.teamB.rating}
          </div>
          <div className="mt-1 numbers text-[11px] text-muted">{formatMoney(latestRound.economy.teamBTotalMoney)}</div>
        </div>
      </div>
    </div>
  );
}

function MobileFeedPanel({ logs, limit = 7 }) {
  return (
    <div className="scrollbar-thin min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
      {logs.slice(0, limit).map((log) => (
        <div key={log.id} className="rounded-xl border border-border bg-card/60 px-2.5 py-2">
          <div className="numbers text-[10px] text-accent">[{log.clock}] R{log.roundNumber}</div>
          <div className="mt-1 text-[11px] leading-4 text-text">{log.label}</div>
        </div>
      ))}
    </div>
  );
}

function MobileEconomyPanel({ economyData, latestRound, teamA, teamB, timeoutsRemaining }) {
  return (
    <div className="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-2">
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl border border-border bg-card/60 px-3 py-2.5">
          <div className="text-[10px] uppercase tracking-[0.16em] text-muted">{teamA.tag} Bank</div>
          <div className="mt-1 numbers text-sm text-accent">{formatMoney(latestRound?.economy.teamATotalMoney ?? 0)}</div>
          <div className="mt-1 text-[10px] text-muted">TO {timeoutsRemaining.teamA}</div>
        </div>
        <div className="rounded-2xl border border-border bg-card/60 px-3 py-2.5">
          <div className="text-[10px] uppercase tracking-[0.16em] text-muted">{teamB.tag} Bank</div>
          <div className="mt-1 numbers text-sm text-sky-300">{formatMoney(latestRound?.economy.teamBTotalMoney ?? 0)}</div>
          <div className="mt-1 text-[10px] text-muted">TO {timeoutsRemaining.teamB}</div>
        </div>
      </div>
      <div className="min-h-0 rounded-2xl border border-border bg-card/60 p-2">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={economyData}>
            <CartesianGrid stroke="#1f232c" strokeDasharray="3 3" />
            <XAxis dataKey="label" tick={{ fill: "#6b7280", fontSize: 10 }} tickLine={false} axisLine={false} />
            <YAxis tick={{ fill: "#6b7280", fontSize: 10 }} tickLine={false} axisLine={false} width={34} />
            <Tooltip
              contentStyle={{
                background: "#111318",
                border: "1px solid #2a2d36",
                borderRadius: 12,
                color: "#e8eaf0",
              }}
            />
            <Line
              type="monotone"
              dataKey="teamA"
              stroke="#f5a623"
              strokeWidth={2.2}
              dot={economyData.length <= 2 ? { r: 3, fill: "#f5a623", strokeWidth: 0 } : false}
            />
            <Line
              type="monotone"
              dataKey="teamB"
              stroke="#5b8dd9"
              strokeWidth={2.2}
              dot={economyData.length <= 2 ? { r: 3, fill: "#5b8dd9", strokeWidth: 0 } : false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function MobileCompactTeamColumn({ team, score, side, players, reverse = false }) {
  const tone = sideToneClasses(side);

  return (
    <section className="panel page-enter grid h-full min-h-0 grid-rows-[42px_repeat(5,minmax(0,1fr))] gap-1 overflow-hidden rounded-none border-y-0 p-1">
      <div className={classNames("flex items-center justify-between rounded-xl border px-2 py-1.5", tone.border, tone.bg, reverse && "flex-row-reverse text-right")}>
        <div className="min-w-0">
          <div className="truncate font-display text-sm text-text">{team.tag}</div>
          <div className={classNames("text-[9px] uppercase tracking-[0.16em]", tone.text)}>{side}</div>
        </div>
        <div className="numbers text-2xl text-text">{score}</div>
      </div>
      {players.map((player) => (
        <MobileCompactPlayerCard key={player.id} player={player} side={side} reverse={reverse} />
      ))}
    </section>
  );
}

function MobileCompactPlayerCard({ player, side, reverse = false }) {
  const tone = sideToneClasses(side);

  return (
    <div className={classNames("rounded-lg border px-1.5 py-1", player.alive ? tone.border : "border-border bg-surface/60 opacity-70")}>
      <div className={classNames("flex items-center justify-between gap-1", reverse && "flex-row-reverse text-right")}>
        <div className="min-w-0">
          <div className="truncate font-display text-[12px] text-text">{player.nickname}</div>
          <div className="numbers text-[10px] text-muted">{player.kills}/{player.deaths}/{player.assists}</div>
        </div>
        <div className={classNames("shrink-0 rounded-md px-1 py-0.5 text-[9px] font-semibold", weaponBadgeClasses(player.weaponType))}>
          [{player.weaponLabel}]
        </div>
      </div>
      <div className="mt-1 h-1 overflow-hidden rounded-full bg-surface">
        <div className={classNames("h-full rounded-full", tone.bar)} style={{ width: `${player.alive ? player.hp : 0}%` }} />
      </div>
      <div className={classNames("mt-1 flex items-center justify-between gap-1 text-[10px]", reverse && "flex-row-reverse")}>
        <span className="text-muted">{player.alive ? `${player.hp} HP` : "OUT"}</span>
        <span style={{ color: getRatingColor(player.rating) }} className="numbers">{player.rating}</span>
      </div>
    </div>
  );
}

function sideToneClasses(side) {
  return side === "CT"
    ? {
        border: "border-sky-500/25",
        bg: "bg-sky-500/10",
        text: "text-sky-300",
        bar: "bg-sky-400",
      }
    : {
        border: "border-accent/25",
        bg: "bg-accent/10",
        text: "text-accent",
        bar: "bg-accent",
      };
}

function shortRoleLabel(role) {
  switch (role) {
    case "Entry Fragger":
      return "ENTRY";
    case "AWPer":
      return "AWP";
    case "Lurker":
      return "LURK";
    case "Support":
      return "SUP";
    case "IGL":
      return "IGL";
    default:
      return role.toUpperCase();
  }
}

function roundTypeLabel(value) {
  switch (value) {
    case "antiEco":
      return "anti";
    case "full":
      return "full";
    case "force":
      return "force";
    case "eco":
      return "eco";
    case "pistol":
      return "pistol";
    default:
      return value ?? "n/a";
  }
}

function weaponBadgeClasses(weaponType) {
  if (weaponType === "rifle") {
    return "bg-accent/15 text-accent";
  }

  if (weaponType === "awp") {
    return "bg-teal-500/15 text-teal-300";
  }

  if (weaponType === "smg") {
    return "bg-emerald-500/15 text-emerald-300";
  }

  return "bg-white/10 text-white";
}

function formBarTone(value) {
  if (value == null) {
    return "bg-white/8";
  }

  if (value >= 2) {
    return "bg-emerald-400";
  }

  if (value >= 1.2) {
    return "bg-accent";
  }

  if (value >= 0.7) {
    return "bg-sky-400";
  }

  return "bg-red-400";
}

function PlayerFormStrip({ series = [], reverse = false, compact = false }) {
  const averageValue = series.some((value) => value != null) ? averageForm(series) : null;

  return (
    <div className={classNames("mt-2 flex items-center justify-between gap-3", reverse && "flex-row-reverse")}>
      <div className="flex items-end gap-1">
        {series.map((value, index) => (
          <div
            key={`${index}_${value ?? "empty"}`}
            className={classNames("w-2 rounded-full transition-all", formBarTone(value))}
            style={{ height: `${value == null ? 5 : clamp(6 + value * 8, 6, compact ? 18 : 24)}px` }}
          />
        ))}
      </div>
      <div className="numbers text-[10px] uppercase tracking-[0.16em] text-muted">
        Form {averageValue != null ? averageValue : "--"}
      </div>
    </div>
  );
}

function BroadcastTeamColumn({ team, score, side, players, coach, timeoutsRemaining, reverse = false }) {
  const tone = sideToneClasses(side);
  const totalMoney = players.reduce((sum, player) => sum + player.money, 0);

  return (
    <section className="panel page-enter flex h-full min-h-0 flex-col overflow-hidden rounded-2xl p-3">
      <div className={classNames("rounded-2xl border px-4 py-3", tone.border, tone.bg)}>
        <div className={classNames("flex items-center justify-between gap-3", reverse && "flex-row-reverse text-right")}>
          <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-border bg-surface">
            {renderLogo(team.logo, team.tag.slice(0, 1))}
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-display text-3xl text-text">{team.tag}</div>
            <div className={classNames("text-[11px] uppercase tracking-[0.22em]", tone.text)}>{side}-Side</div>
          </div>
          <div className={classNames("shrink-0 text-right", reverse && "text-left")}>
            <div className="numbers text-4xl text-text">{score}</div>
            <div className="text-[11px] uppercase tracking-[0.2em] text-muted">TO {timeoutsRemaining}</div>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-border bg-surface/80 px-3 py-2">
            <div className="text-[10px] uppercase tracking-[0.18em] text-muted">Bank</div>
            <div className="mt-1 numbers text-sm text-text">{formatMoney(totalMoney)}</div>
          </div>
          <div className="rounded-xl border border-border bg-surface/80 px-3 py-2">
            <div className="text-[10px] uppercase tracking-[0.18em] text-muted">Coach</div>
            <div className="mt-1 truncate text-sm text-text">{coach.nickname}</div>
          </div>
        </div>
      </div>
      <div className="mt-3 grid min-h-0 flex-1 grid-rows-5 gap-2">
        {players.map((player) => (
          <BroadcastPlayerCard key={player.id} player={player} side={side} reverse={reverse} />
        ))}
      </div>
    </section>
  );
}

function BroadcastPlayerCard({ player, side, reverse = false }) {
  const tone = sideToneClasses(side);

  return (
    <div
      className={classNames(
        "flex min-h-0 flex-col rounded-2xl border px-3 py-2.5",
        player.alive ? classNames(tone.border, "bg-card/75") : "border-border bg-surface/60 opacity-70"
      )}
    >
      <div className={classNames("flex items-start justify-between gap-2", reverse && "flex-row-reverse text-right")}>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <div className="truncate font-display text-xl text-text">{player.nickname}</div>
            <span className="rounded-full border border-border px-2 py-0.5 text-[10px] uppercase tracking-[0.18em] text-muted">
              {shortRoleLabel(player.role)}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted">
            <span>HP {player.alive ? player.hp : "OUT"}</span>
            <span>Armor {player.armor ? (player.helmet ? "H+K" : "K") : "No"}</span>
            <span>Util {player.utilityCount}</span>
          </div>
        </div>
        <div className={classNames("shrink-0 text-right", reverse && "text-left")}>
          <div className={classNames("rounded-lg px-2.5 py-1 text-[11px] font-semibold", weaponBadgeClasses(player.weaponType))}>
            [{player.weaponLabel}]
          </div>
          <div className="mt-2 numbers text-xs text-text">{formatMoney(player.money)}</div>
        </div>
      </div>
      <div className="mt-2 flex-1">
        <div className="h-2 overflow-hidden rounded-full bg-surface">
          <div
            className={classNames("h-full rounded-full transition-all", tone.bar)}
            style={{ width: `${player.alive ? player.hp : 0}%` }}
          />
        </div>
        <PlayerFormStrip series={player.formSeries} reverse={reverse} />
      </div>
      <div className={classNames("mt-2 flex items-center justify-between gap-3 text-[11px]", reverse && "flex-row-reverse")}>
        <span className="numbers text-text">
          {player.kills}/{player.deaths}/{player.assists}
        </span>
        <span className="numbers text-muted">{player.alive ? `${player.hp} HP` : "Eliminated"}</span>
        <span style={{ color: getRatingColor(player.rating) }} className="numbers text-text">
          {player.rating}
        </span>
      </div>
    </div>
  );
}

function LeaderCard({ title, nickname, rating, side }) {
  const tone = sideToneClasses(side);

  return (
    <div className={classNames("rounded-2xl border p-3", tone.border, "bg-card/60")}>
      <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Top Rating {title}</div>
      <div className="mt-1 font-display text-2xl text-text">{nickname}</div>
      <div className="numbers text-lg" style={{ color: getRatingColor(rating) }}>{rating}</div>
    </div>
  );
}

function WinExpectancyCard({ currentExpectancyPoint, expectancySeries = [], teamA, teamB }) {
  return (
    <div className="rounded-2xl border border-border bg-card/60 p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="text-[11px] uppercase tracking-[0.2em] text-muted">Round Win Expectancy</div>
        <div className="numbers text-xs text-muted">
          {expectancySeries.length ? `${expectancySeries.length} nodes` : "Live"}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-border bg-surface/70 px-3 py-2">
          <div className="text-[11px] uppercase tracking-[0.16em] text-muted">{teamA.tag}</div>
          <div className="mt-1 numbers text-2xl text-accent">{currentExpectancyPoint?.teamA ?? 50}%</div>
        </div>
        <div className="rounded-xl border border-border bg-surface/70 px-3 py-2">
          <div className="text-[11px] uppercase tracking-[0.16em] text-muted">{teamB.tag}</div>
          <div className="mt-1 numbers text-2xl text-sky-300">{currentExpectancyPoint?.teamB ?? 50}%</div>
        </div>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface">
        <div className="flex h-full">
          <div className="bg-accent" style={{ width: `${currentExpectancyPoint?.teamA ?? 50}%` }} />
          <div className="bg-sky-400" style={{ width: `${currentExpectancyPoint?.teamB ?? 50}%` }} />
        </div>
      </div>
      <div className="mt-3 h-[110px]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={expectancySeries}>
            <CartesianGrid stroke="rgba(255,255,255,0.05)" />
            <XAxis dataKey="clock" hide />
            <YAxis domain={[0, 100]} hide />
            <Line type="monotone" dataKey="teamA" stroke="#f5a623" strokeWidth={2.2} dot={false} />
            <Line type="monotone" dataKey="teamB" stroke="#5b8dd9" strokeWidth={2.2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function KillFeedPanel({
  entries = [],
  title = "Kill Feed",
  subtitle = "Latest frags, weapons, and side losses.",
  limit = 8,
  compact = false,
  emphasized = false,
  className = "",
}) {
  const visibleEntries = entries.slice(0, limit);
  const leadEntry = emphasized ? visibleEntries[0] ?? null : null;
  const tailEntries = emphasized ? visibleEntries.slice(1) : visibleEntries;

  return (
    <Panel title={title} subtitle={subtitle} className={classNames("flex min-h-0 flex-col overflow-hidden p-3", className)}>
      <div className="scrollbar-thin min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
        {!visibleEntries.length && (
          <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-border px-4 text-center text-sm text-muted">
            Waiting for the first frag.
          </div>
        )}
        {leadEntry && (
          <div className="rounded-2xl border border-accent/35 bg-accent/10 px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="numbers text-sm text-accent">[{leadEntry.clock}]</div>
              <div
                className={classNames(
                  "rounded-full px-2.5 py-1 text-[10px] uppercase tracking-[0.16em]",
                  leadEntry.victimSide === "CT" ? "bg-sky-500/10 text-sky-300" : "bg-accent/10 text-accent"
                )}
              >
                {leadEntry.victimSide === "CT" ? "CT down" : "T down"}
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-base leading-6 text-text">
              <span className="font-display text-2xl text-text">{leadEntry.killerNickname ?? "Unknown"}</span>
              <span className="rounded-lg border border-accent/30 bg-surface/80 px-2 py-1 text-xs uppercase tracking-[0.16em] text-accent">
                {leadEntry.weaponLabel ?? "UTIL"}
              </span>
              <span className="text-muted">vs</span>
              <span className="font-display text-2xl text-text">{leadEntry.victimNickname ?? "Unknown"}</span>
            </div>
            <div className="mt-2 text-xs uppercase tracking-[0.16em] text-muted">
              {leadEntry.zoneLabel ?? leadEntry.zone ?? leadEntry.site ?? "mid"}
            </div>
          </div>
        )}
        {tailEntries.map((entry) => (
          <div key={entry.id} className={classNames("rounded-xl border border-border bg-card/60", compact ? "px-3 py-2" : "px-3 py-2.5")}>
            <div className="flex items-center justify-between gap-3">
              <div className="numbers text-[11px] text-accent">[{entry.clock}]</div>
              <div
                className={classNames(
                  "rounded-full px-2 py-0.5 text-[10px] uppercase tracking-[0.16em]",
                  entry.victimSide === "CT" ? "bg-sky-500/10 text-sky-300" : "bg-accent/10 text-accent"
                )}
              >
                {entry.victimSide === "CT" ? "CT down" : "T down"}
              </div>
            </div>
            <div className={classNames("mt-1 text-text", compact ? "text-sm leading-5" : "text-[15px] leading-6")}>
              <span className="font-semibold text-text">{entry.killerNickname ?? "Unknown"}</span>{" "}
              <span className="text-accent">[{entry.weaponLabel ?? "UTIL"}]</span>{" "}
              <span className="text-muted">vs</span>{" "}
              <span className="font-semibold text-text">{entry.victimNickname ?? "Unknown"}</span>
            </div>
            <div className="mt-1 text-[11px] uppercase tracking-[0.16em] text-muted">
              {entry.zoneLabel ?? entry.zone ?? entry.site ?? "mid"}
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function ObserverTimelinePanel({
  summary,
  currentFrameIndex = 0,
  onFrameChange = null,
  title = "Observer Timeline",
  subtitle = "Key checkpoints through the round.",
}) {
  const events = (summary?.timeline ?? []).filter((entry) => entry.snapshot);
  const maxIndex = Math.max(0, events.length - 1);
  const safeIndex = Math.max(0, Math.min(maxIndex, currentFrameIndex));
  const activeEvent = events[safeIndex] ?? null;

  return (
    <Panel title={title} subtitle={subtitle} className="overflow-hidden p-3">
      {events.length ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3 text-xs text-muted">
            <span>{activeEvent?.clock ?? "1:55"}</span>
            <span className="numbers text-text">
              {safeIndex + 1}/{events.length}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={maxIndex}
            value={safeIndex}
            onChange={(event) => onFrameChange?.(Number(event.target.value))}
            disabled={!onFrameChange}
            className="w-full accent-[#f5a623]"
          />
          <div className="scrollbar-thin flex gap-2 overflow-x-auto pb-1">
            {events.map((entry, index) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => onFrameChange?.(index)}
                disabled={!onFrameChange}
                className={classNames(
                  "min-w-[160px] rounded-xl border px-3 py-2 text-left transition",
                  index === safeIndex ? "border-accent bg-accent/10" : "border-border bg-card/60"
                )}
              >
                <div className="numbers text-[11px] text-accent">[{entry.clock}]</div>
                <div className="mt-1 line-clamp-2 text-sm text-text">{entry.label}</div>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted">
          Timeline becomes available once the round has event snapshots.
        </div>
      )}
    </Panel>
  );
}

function RadarImageStage({
  src,
  alt,
  mapName,
  level = "upper",
  markers,
  heatClusters = [],
  sideLookup,
  compact = false,
  expanded = false,
  label = "Upper",
  bombSite = null, motion = null,
}) {
  const areaRef = useRef(null);
  const viewBox = getRadarViewBox(mapName, level);
  const bomb = bombSite && (motion?.movement?.site ?? location(mapName,"site",bombSite,"plant"));
  const camera = motion?.focus?.victimPositionSeed?.level===level && !compact ? duelCamera(motion.focus, viewBox,motion.live?motion.focus.zoom??1.32:1.95):null;
  const [imageFrame, setImageFrame] = useState({ left: 0, top: 0, width: 0, height: 0 });

  useLayoutEffect(() => {
    const areaNode = areaRef.current;
    if (!areaNode || typeof window === "undefined") {
      return undefined;
    }

    const syncFrame = () => {
      const areaRect = areaNode.getBoundingClientRect();
      const aspectRatio = viewBox.width / viewBox.height;
      let width = areaRect.width;
      let height = width / aspectRatio;

      if (height > areaRect.height) {
        height = areaRect.height;
        width = height * aspectRatio;
      }

      setImageFrame({
        left: (areaRect.width - width) / 2,
        top: (areaRect.height - height) / 2,
        width,
        height,
      });
    };

    syncFrame();
    const display=areaNode.ownerDocument.defaultView;
    const observer = new display.ResizeObserver(syncFrame);
    observer.observe(areaNode);
    display.addEventListener("resize", syncFrame);

    return () => {
      observer.disconnect();
      display.removeEventListener("resize", syncFrame);
    };
  }, [compact, expanded, markers.length, viewBox.height, viewBox.width]);

  return (
    <div ref={areaRef} className="relative h-full w-full">
      <div
        className="absolute overflow-hidden rounded-xl"
        style={{
          left: imageFrame.left,
          top: imageFrame.top,
          width: imageFrame.width,
          height: imageFrame.height,
          transition: motion?.vision?"none":"transform 520ms cubic-bezier(.22,.62,.32,1), transform-origin 480ms ease-out",
          ...camera,
        }}
      >
        <img
          src={src}
          alt={alt}
          draggable="false"
          className="pointer-events-none absolute select-none"
          style={{
            left: `${(-viewBox.left / viewBox.width) * 100}%`,
            top: `${(-viewBox.top / viewBox.height) * 100}%`,
            width: `${(1 / viewBox.width) * 100}%`,
            height: `${(1 / viewBox.height) * 100}%`,
            maxWidth: "none",
          }}
        />
        {heatClusters.map((cluster) => (
          <RadarHeatmapMarker
            key={cluster.id}
            cluster={cluster}
            compact={compact}
            expanded={expanded}
            imageFrame={{ left: 0, top: 0, width: imageFrame.width, height: imageFrame.height }}
            viewBox={viewBox}
          />
        ))}
        {bomb && bomb.level === level && <div className="cast-bomb" style={{
          left: ((bomb.x - viewBox.left) / viewBox.width) * 100 + "%",
          top: ((bomb.y - viewBox.top) / viewBox.height) * 100 + "%",
        }}><Bomb size={14} />{bombSite}</div>}
        {motion && <Observer motion={motion} view={viewBox} frame={imageFrame} level={level} />}
        {!motion && markers.filter((m) => m.recent && !m.grenadeKill && m.spatial && m.origin && m.positioned && clearLine(mapName,m.origin,m)).map((m) => (
          <svg key={m.id} className="cast-path" aria-hidden="true"
            viewBox={[viewBox.left, viewBox.top, viewBox.width, viewBox.height].join(" ")}>
            <line x1={m.origin.x} y1={m.origin.y} x2={m.displayX} y2={m.displayY} />
            <circle cx={m.origin.x} cy={m.origin.y} r=".006" />
          </svg>
        ))}
        {markers.map((marker) => (
          <RadarDeathMarker
            key={marker.id}
            marker={marker}
            victimSide={marker.victimSide ?? sideLookup[marker.victimTeamKey]}
            compact={compact}
            expanded={expanded}
            imageFrame={{ left: 0, top: 0, width: imageFrame.width, height: imageFrame.height }}
            viewBox={viewBox}
          />
        ))}
      </div>
      {label && <div className="pointer-events-none absolute left-3 top-3 rounded-full border border-border bg-surface/80 px-2 py-1 text-[10px] uppercase tracking-[0.18em] text-muted">
        {label}
      </div>}
    </div>
  );
}

function RadarPanel({
  motion = null,
  mapName,
  markers,
  latestMarker,
  sideLookup,
  compact = false,
  expanded = false,
  showSidebar = !compact,
  showSummary = true,
}) {
  const assets = RADAR_ASSETS[mapName];
  const upperMarkers = markers.filter((marker) => marker.positioned !== false && marker.level !== "lower");
  const lowerMarkers = markers.filter((marker) => marker.positioned !== false && marker.level === "lower");
  const compactStage = compact;
  const splitLevels = Boolean(assets?.lower);

  if (!assets?.upper) {
    return (
      <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-border px-4 text-center text-sm text-muted">
        Radar asset is missing for {mapName}.
      </div>
    );
  }

  return (
    <div
      className={classNames(
        "grid h-full min-h-0 gap-3",
        compact || !showSidebar
          ? showSummary
            ? "grid-cols-1 grid-rows-[minmax(0,1fr)_auto]"
            : "grid-cols-1"
          : expanded
            ? "grid-cols-[minmax(0,1fr)_260px]"
            : "grid-cols-[minmax(0,1fr)_176px]"
      )}
    >
      <div className="flex min-h-0 items-center justify-center overflow-hidden rounded-2xl border border-border bg-[#050608] p-3">
        <div
          className={classNames(
            "grid h-full w-full min-h-0 gap-3",
            splitLevels
              ? expanded
                ? "grid-cols-[minmax(0,1fr)_300px]"
                : compactStage
                  ? "grid-cols-[minmax(0,1fr)_140px]"
                  : "grid-cols-[minmax(0,1fr)_180px]"
              : "grid-cols-1",
            compactStage ? "max-w-[560px]" : "",
            expanded ? "max-h-[78vh]" : ""
          )}
        >
          <div className="min-h-0 overflow-hidden rounded-xl">
            <RadarImageStage
              src={assets.upper}
              alt={`${mapName} radar`}
              mapName={mapName}
              level="upper"
              motion={motion} markers={upperMarkers}
              sideLookup={sideLookup}
              compact={compact}
              expanded={expanded}
              label="Upper"
            />
          </div>
          {splitLevels && (
            <div
              className={classNames(
                "overflow-hidden rounded-xl border border-border bg-[#050608]",
                expanded
                  ? "self-center aspect-[0.82/1] h-auto max-h-[340px]"
                  : compactStage
                    ? "self-center aspect-[0.82/1] h-auto max-h-[170px]"
                    : "self-center aspect-[0.82/1] h-auto max-h-[210px]"
              )}
            >
              <RadarImageStage
                src={assets.lower}
                alt={`${mapName} lower radar`}
                mapName={mapName}
                level="lower"
                motion={motion} markers={lowerMarkers}
                sideLookup={sideLookup}
                compact
                expanded={expanded}
                label="Lower"
              />
            </div>
          )}
        </div>
      </div>
      {(compact || !showSidebar) && showSummary && (
        <div className="rounded-2xl border border-border bg-card/60 px-3 py-2">
          <div className="flex items-center justify-between gap-3">
            <div className="text-[10px] uppercase tracking-[0.18em] text-muted">Last Frag</div>
            <div className="numbers text-xs text-accent">{latestMarker?.clock ?? "Waiting"}</div>
          </div>
          <div className="mt-1 text-sm leading-5 text-text">
            {latestMarker?.label ?? "Kill markers will stay on the radar during live playback."}
          </div>
        </div>
      )}
      {!compact && showSidebar && (
      <div className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-3">
        <div className="rounded-2xl border border-border bg-card/60 px-3 py-3">
          <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Last Frag</div>
          <div className="mt-1 font-display text-2xl text-text">{latestMarker?.clock ?? "Waiting"}</div>
          <div className="mt-2 text-sm leading-5 text-muted">
            {latestMarker?.label ?? "Kill markers appear here through the round playback."}
          </div>
        </div>
        <div className="min-h-0 rounded-2xl border border-border bg-card/60 p-3">
          <div className="mb-2 flex items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-muted">
            <span className="rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-accent">T Frag</span>
            <span className="rounded-full border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 text-sky-300">CT Frag</span>
          </div>
          <div className="scrollbar-thin h-full space-y-2 overflow-y-auto pr-1">
            {markers.length ? (
              [...markers].reverse().map((marker) => (
                <div key={`${marker.id}_line`} className="rounded-xl border border-border bg-surface/70 px-3 py-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="numbers text-xs text-accent">{marker.clock}</div>
                    <div
                      className={classNames(
                        "rounded-full px-2 py-0.5 text-[10px] uppercase tracking-[0.16em]",
                        marker.victimSide === "CT" ? "bg-sky-500/10 text-sky-300" : "bg-accent/10 text-accent"
                      )}
                    >
                      {marker.victimSide === "CT" ? "CT down" : "T down"}
                    </div>
                  </div>
                  <div className="mt-1 text-sm text-text">{marker.zoneLabel ?? marker.zone ?? marker.site ?? "unknown"}</div>
                </div>
              ))
            ) : (
              <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-border px-4 text-center text-sm text-muted">
                No deaths yet on this round.
              </div>
            )}
          </div>
        </div>
      </div>
      )}
    </div>
  );
}

function RadarDeathMarker({ marker, victimSide, compact = false, expanded = false, imageFrame, viewBox }) {
  const victimTone =
    victimSide === "CT"
      ? "text-sky-300 drop-shadow-[0_0_10px_rgba(91,141,217,0.75)]"
      : "text-accent drop-shadow-[0_0_10px_rgba(245,166,35,0.75)]";
  const width = imageFrame?.width ?? 0;
  const height = imageFrame?.height ?? 0;
  if (!width || !height) {
    return null;
  }
  const rawNormalizedX = ((marker.displayX ?? marker.x) - viewBox.left) / viewBox.width;
  const rawNormalizedY = ((marker.displayY ?? marker.y) - viewBox.top) / viewBox.height;
  if (marker.positioned === false || !Number.isFinite(rawNormalizedX) || !Number.isFinite(rawNormalizedY)) return null;
  if (rawNormalizedX < 0 || rawNormalizedX > 1 || rawNormalizedY < 0 || rawNormalizedY > 1) {
    return null;
  }
  const normalizedX = marker.spatial ? rawNormalizedX : clamp(rawNormalizedX, 0.02, 0.98);
  const normalizedY = marker.spatial ? rawNormalizedY : clamp(rawNormalizedY, 0.02, 0.98);

  return (
    <div
      className="pointer-events-auto absolute"
      style={{
        left: imageFrame.left + normalizedX * width,
        top: imageFrame.top + normalizedY * height,
        transform: "translate(-50%, -50%)",
      }}
      title={`${marker.label} — approximate simulated position`}
      role="img"
      aria-label={`${marker.zoneLabel ?? marker.zone}: ${marker.label}. Approximate simulated position.`}
      tabIndex={0}
    >
      <div
        className={classNames(
          "rounded-full border border-white/10 bg-black/45 backdrop-blur-sm",
          marker.recent ? "scale-110 cast-recent" : "opacity-80"
        )}
      >
        <X
          size={expanded ? (marker.recent ? 28 : 24) : compact ? 15 : marker.recent ? 20 : 17}
          strokeWidth={expanded ? 3.4 : compact ? 2.7 : 3.1}
          className={victimTone}
        />
      </div>
    </div>
  );
}

function RadarHeatmapMarker({ cluster, compact = false, expanded = false, imageFrame, viewBox }) {
  const width = imageFrame?.width ?? 0;
  const height = imageFrame?.height ?? 0;
  if (!width || !height) {
    return null;
  }

  const rawNormalizedX = (cluster.x - viewBox.left) / viewBox.width;
  const rawNormalizedY = (cluster.y - viewBox.top) / viewBox.height;
  if (rawNormalizedX < 0 || rawNormalizedX > 1 || rawNormalizedY < 0 || rawNormalizedY > 1) {
    return null;
  }
  const normalizedX = marker.spatial ? rawNormalizedX : clamp(rawNormalizedX, 0.02, 0.98);
  const normalizedY = marker.spatial ? rawNormalizedY : clamp(rawNormalizedY, 0.02, 0.98);
  const size = expanded ? clamp(18 + cluster.count * 5, 18, 54) : compact ? clamp(12 + cluster.count * 4, 12, 32) : clamp(16 + cluster.count * 4, 16, 42);
  const tone =
    cluster.side === "CT"
      ? "bg-sky-400/35 shadow-[0_0_24px_rgba(91,141,217,0.55)]"
      : cluster.side === "T"
        ? "bg-accent/35 shadow-[0_0_24px_rgba(245,166,35,0.55)]"
        : "bg-white/20 shadow-[0_0_18px_rgba(255,255,255,0.25)]";

  return (
    <div
      className="pointer-events-auto absolute"
      style={{
        left: imageFrame.left + normalizedX * width,
        top: imageFrame.top + normalizedY * height,
        transform: "translate(-50%, -50%)",
      }}
      title={cluster.title}
      role="img"
      aria-label={cluster.title}
      tabIndex={0}
    >
      <div className={classNames("rounded-full border border-white/10 backdrop-blur-sm", tone)} style={{ width: size, height: size }} />
    </div>
  );
}

function RadarExpandedModal({ motion = null, mapName, markers, latestMarker, sideLookup, onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6 backdrop-blur-md">
      <div className="panel flex h-[92vh] w-[min(1520px,96vw)] flex-col rounded-3xl p-5">
        <div className="mb-4 flex items-center justify-between gap-4">
          <div>
            <div className="text-xs uppercase tracking-[0.22em] text-accent">Expanded Radar</div>
            <div className="font-display text-3xl text-text">{mapName}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl border border-border bg-card/70 p-3 text-muted transition hover:border-accent/40 hover:text-text"
            aria-label="Close radar"
          >
            <X size={20} />
          </button>
        </div>
        <div className="min-h-0 flex-1">
          <RadarPanel motion={motion}
            mapName={mapName}
            markers={markers}
            latestMarker={latestMarker}
            sideLookup={sideLookup}
            expanded
          />
        </div>
      </div>
    </div>
  );
}

function RadarHeatmapPanel({ mapName, clusters, sideFilter = "all" }) {
  const assets = RADAR_ASSETS[mapName];
  const upperClusters = clusters.filter((cluster) => cluster.level !== "lower");
  const lowerClusters = clusters.filter((cluster) => cluster.level === "lower");
  const splitLevels = Boolean(assets?.lower);

  if (!assets?.upper) {
    return (
      <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-border px-4 text-center text-sm text-muted">
        Radar asset is missing for {mapName}.
      </div>
    );
  }

  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_220px] gap-3">
      <div className="flex min-h-0 items-center justify-center overflow-hidden rounded-2xl border border-border bg-[#050608] p-3">
        <div className={classNames("grid h-full w-full min-h-0 gap-3", splitLevels ? "grid-cols-[minmax(0,1fr)_220px]" : "grid-cols-1")}>
          <div className="min-h-0 overflow-hidden rounded-xl">
            <RadarImageStage
              src={assets.upper}
              alt={`${mapName} heatmap`}
              mapName={mapName}
              level="upper"
              markers={[]}
              heatClusters={upperClusters}
              sideLookup={{}}
              expanded
              label="Upper"
            />
          </div>
          {splitLevels && (
            <div className="min-h-0 overflow-hidden rounded-xl border border-border bg-[#050608]">
              <RadarImageStage
                src={assets.lower}
                alt={`${mapName} lower heatmap`}
                mapName={mapName}
                level="lower"
                markers={[]}
                heatClusters={lowerClusters}
                sideLookup={{}}
                compact
                expanded
                label="Lower"
              />
            </div>
          )}
        </div>
      </div>
      <div className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-3">
        <div className="rounded-2xl border border-border bg-card/60 px-3 py-3">
          <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Heatmap Filter</div>
          <div className="mt-2 text-sm text-text">{sideFilter === "all" ? "All deaths" : sideFilter === "CT" ? "CT deaths" : "T deaths"}</div>
        </div>
        <div className="min-h-0 rounded-2xl border border-border bg-card/60 p-3">
          <div className="mb-2 text-[11px] uppercase tracking-[0.18em] text-muted">Hot Zones</div>
          <div className="scrollbar-thin h-full space-y-2 overflow-y-auto pr-1">
            {clusters.length ? (
              clusters.slice(0, 10).map((cluster) => (
                <div key={cluster.id} className="rounded-xl border border-border bg-surface/70 px-3 py-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="truncate text-sm text-text">{cluster.zone}</div>
                    <div className="numbers text-xs text-accent">{cluster.count}</div>
                  </div>
                  <div className="mt-1 text-[11px] uppercase tracking-[0.16em] text-muted">
                    {cluster.side === "CT" ? "CT deaths" : cluster.side === "T" ? "T deaths" : "mixed"}
                  </div>
                </div>
              ))
            ) : (
              <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-border px-4 text-center text-sm text-muted">
                No kill clusters available for this filter.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ResultsModeSwitch({ mode, onChange }) {
  const modes = [
    { id: "overview", label: "Overview" },
    { id: "analyst", label: "Analyst Desk" },
    { id: "heatmaps", label: "Heatmaps" },
  ];

  return (
    <div className="flex items-center gap-2 rounded-xl border border-border bg-card/70 p-1">
      {modes.map((entry) => (
        <button
          key={entry.id}
          type="button"
          onClick={() => onChange(entry.id)}
          className={classNames(
            "rounded-lg border px-4 py-2 text-xs uppercase tracking-[0.16em] transition",
            mode === entry.id ? "border-accent bg-accent/10 text-accent" : "border-transparent text-muted hover:text-text"
          )}
        >
          {entry.label}
        </button>
      ))}
    </div>
  );
}

function PlayerFormBoard({ map }) {
  const formLookup = useMemo(() => buildPlayerFormLookup(map.rounds), [map.rounds]);
  const rows = useMemo(
    () =>
      [
        ...(Array.isArray(map.teamAPlayers) ? map.teamAPlayers : []),
        ...(Array.isArray(map.teamBPlayers) ? map.teamBPlayers : []),
      ]
        .map((player) => ({
          id: player.id,
          nickname: player.nickname,
          teamTag: player.teamTag ?? "",
          role: player.role,
          formSeries: formLookup[player.id] ?? [null, null, null, null, null],
          formAverage: averageForm(formLookup[player.id] ?? []),
        }))
        .sort((left, right) => right.formAverage - left.formAverage)
        .slice(0, 10),
    [formLookup, map.teamAPlayers, map.teamBPlayers]
  );

  return (
    <Panel title="Player Form" subtitle="Last five rounds on the selected map." className="overflow-hidden p-3">
      <div className="space-y-2">
        {rows.map((player) => (
          <div key={player.id} className="rounded-xl border border-border bg-card/60 px-3 py-2">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="font-display text-xl text-text">{player.nickname}</div>
                <div className="text-[11px] uppercase tracking-[0.16em] text-muted">{player.role}</div>
              </div>
              <div className="numbers text-sm text-accent">{player.formAverage}</div>
            </div>
            <PlayerFormStrip series={player.formSeries} />
          </div>
        ))}
      </div>
    </Panel>
  );
}

function AnalystDeskView({ results, mobile = false }) {
  const analyst = useMemo(() => buildAnalystDesk(results), [results]);
  const [selectedMapId, setSelectedMapId] = useState(results.maps[0]?.id ?? null);
  const selectedMap = results.maps.find((map) => map.id === selectedMapId) ?? results.maps[0];
  const [selectedRoundNumber, setSelectedRoundNumber] = useState(selectedMap?.rounds.at(-1)?.roundNumber ?? null);

  useEffect(() => {
    setSelectedRoundNumber(selectedMap?.rounds.at(-1)?.roundNumber ?? null);
  }, [selectedMap?.id]);

  const selectedRound =
    selectedMap?.rounds.find((roundSummary) => roundSummary.roundNumber === selectedRoundNumber) ??
    selectedMap?.rounds.at(-1) ??
    null;
  const observerEvents = useMemo(
    () => (selectedRound?.timeline ?? []).filter((entry) => entry.snapshot),
    [selectedRound]
  );
  const [observerFrameIndex, setObserverFrameIndex] = useState(Math.max(0, observerEvents.length - 1));

  useEffect(() => {
    setObserverFrameIndex(Math.max(0, observerEvents.length - 1));
  }, [selectedRound?.roundNumber, observerEvents.length]);

  const activeObserverEvent = observerEvents[Math.max(0, Math.min(observerEvents.length - 1, observerFrameIndex))] ?? null;
  const observerMarkers = useMemo(
    () =>
      buildRadarMarkers(
        observerEvents.slice(0, Math.max(0, Math.min(observerEvents.length, observerFrameIndex + 1))),
        selectedMap?.mapName ?? "Mirage"
      ),
    [observerEvents, observerFrameIndex, selectedMap?.mapName]
  );
  const observerLatestMarker = observerMarkers[observerMarkers.length - 1] ?? null;
  const roundExpectancySeries = useMemo(
    () => buildExpectancySeries(selectedRound, selectedMap?.mapName ?? "Mirage"),
    [selectedRound, selectedMap?.mapName]
  );
  const observerExpectancy =
    roundExpectancySeries[
      Math.max(0, Math.min(roundExpectancySeries.length - 1, observerFrameIndex + 1))
    ] ?? roundExpectancySeries[roundExpectancySeries.length - 1] ?? null;
  const mapExpectancyCurve = useMemo(() => buildMapExpectancyCurve(selectedMap), [selectedMap]);
  const mapSwings = useMemo(
    () =>
      selectedMap.rounds
        .map((roundSummary) => buildRoundSwing(roundSummary, selectedMap.mapName))
        .filter(Boolean)
        .sort((left, right) => right.swing - left.swing)
        .slice(0, 5),
    [selectedMap]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        {results.maps.map((map) => (
          <button
            key={map.id}
            type="button"
            onClick={() => setSelectedMapId(map.id)}
            className={classNames(
              "rounded-xl border px-4 py-2 text-sm transition",
              selectedMap.id === map.id ? "border-accent bg-accent/10 text-accent" : "border-border text-muted"
            )}
          >
            {map.mapName}
          </button>
        ))}
      </div>
      <div className={classNames("grid gap-3", mobile ? "grid-cols-1" : "grid-cols-4")}>
        <div className="rounded-2xl border border-border bg-card/60 p-4">
          <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Biggest Swing</div>
          <div className="mt-2 font-display text-2xl text-text">
            {analyst.biggestSwing ? `${analyst.biggestSwing.mapName} ${analyst.biggestSwing.displayRound}` : "n/a"}
          </div>
          <div className="mt-1 text-sm text-muted">{analyst.biggestSwing ? `${analyst.biggestSwing.swing}% expectancy swing` : "Waiting for played rounds."}</div>
        </div>
        <div className="rounded-2xl border border-border bg-card/60 p-4">
          <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Clutch Leader</div>
          <div className="mt-2 font-display text-2xl text-text">{analyst.clutchLeader?.nickname ?? "n/a"}</div>
          <div className="mt-1 text-sm text-muted">{analyst.clutchLeader ? `${analyst.clutchLeader.clutchesWon} clutches won` : "No clutches recorded."}</div>
        </div>
        <div className="rounded-2xl border border-border bg-card/60 p-4">
          <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Opening Edge</div>
          <div className="mt-2 font-display text-2xl text-text">{analyst.entryLeader?.nickname ?? "n/a"}</div>
          <div className="mt-1 text-sm text-muted">{analyst.entryLeader ? `${analyst.entryLeader.openingKills} opening kills` : "No opener data yet."}</div>
        </div>
        <div className="rounded-2xl border border-border bg-card/60 p-4">
          <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Pistol Conversion</div>
          <div className="mt-2 font-display text-2xl text-text">
            {analyst.pistolConversions.total ? `${Math.round((analyst.pistolConversions.converted / analyst.pistolConversions.total) * 100)}%` : "n/a"}
          </div>
          <div className="mt-1 text-sm text-muted">
            {analyst.pistolConversions.total
              ? `${analyst.pistolConversions.converted}/${analyst.pistolConversions.total} pistol follow-ups converted`
              : "No pistols recorded."}
          </div>
        </div>
      </div>
      <div className={classNames("grid gap-6", mobile ? "grid-cols-1" : "grid-cols-[1.15fr_0.85fr]")}>
        <div className="space-y-6">
          <Panel title="Round Review" subtitle="Replay any played round from the selected map." className="overflow-hidden p-3">
            <div className="mb-3 flex flex-wrap gap-2">
              {[...selectedMap.rounds].reverse().slice(0, 15).map((roundSummary) => (
                <button
                  key={`${selectedMap.id}_${roundSummary.roundNumber}`}
                  type="button"
                  onClick={() => setSelectedRoundNumber(roundSummary.roundNumber)}
                  className={classNames(
                    "rounded-xl border px-3 py-1.5 text-xs uppercase tracking-[0.16em] transition",
                    selectedRound?.roundNumber === roundSummary.roundNumber
                      ? "border-accent bg-accent/10 text-accent"
                      : "border-border text-muted"
                  )}
                >
                  {roundSummary.displayRound}
                </button>
              ))}
            </div>
            {selectedRound ? (
              <div className="grid gap-3">
                <RadarPanel
                  mapName={selectedMap.mapName}
                  markers={observerMarkers}
                  latestMarker={observerLatestMarker}
                  sideLookup={selectedRound.sides ?? { teamA: "CT", teamB: "T" }}
                  showSidebar={false}
                  showSummary={false}
                />
                <div className={classNames("grid gap-3", mobile ? "grid-cols-1" : "grid-cols-[minmax(0,1fr)_320px]")}>
                  <ObserverTimelinePanel
                    summary={selectedRound}
                    currentFrameIndex={observerFrameIndex}
                    onFrameChange={setObserverFrameIndex}
                    title="Observer Timeline"
                    subtitle="Scrub through the round event by event."
                  />
                  <div className="rounded-2xl border border-border bg-card/60 p-4">
                    <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Selected Event</div>
                    <div className="mt-2 font-display text-2xl text-text">{activeObserverEvent?.clock ?? "1:55"}</div>
                    <div className="mt-2 text-sm leading-6 text-text">{activeObserverEvent?.label ?? selectedRound.highlight ?? "Move the timeline to inspect the round."}</div>
                    <div className="mt-4 rounded-xl border border-border bg-surface/70 px-3 py-2">
                      <div className="text-[11px] uppercase tracking-[0.16em] text-muted">Round Win Expectancy</div>
                      <div className="mt-1 numbers text-lg text-text">
                        {results.teamA.tag} {observerExpectancy?.teamA ?? 50}% · {results.teamB.tag} {observerExpectancy?.teamB ?? 50}%
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted">
                No played rounds available for review on this map yet.
              </div>
            )}
          </Panel>
          <PlayerFormBoard map={selectedMap} />
        </div>
        <div className="space-y-6">
          <Panel title="Round Win Expectancy" subtitle="Pre-round expectation curve across the selected map." className="overflow-hidden p-3">
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={mapExpectancyCurve}>
                  <CartesianGrid stroke="rgba(255,255,255,0.08)" />
                  <XAxis dataKey="label" stroke="#6b7280" tick={{ fill: "#6b7280", fontSize: 11 }} />
                  <YAxis domain={[0, 100]} stroke="#6b7280" tick={{ fill: "#6b7280", fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      background: "#111318",
                      border: "1px solid #2a2d36",
                      borderRadius: 16,
                      color: "#e8eaf0",
                    }}
                  />
                  <Line type="monotone" dataKey="teamA" stroke="#f5a623" strokeWidth={2.5} dot={false} />
                  <Line type="monotone" dataKey="teamB" stroke="#5b8dd9" strokeWidth={2.5} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-3 grid gap-2">
              {mapSwings.map((swing) => (
                <div key={`${swing.mapName}_${swing.roundNumber}`} className="rounded-xl border border-border bg-surface/70 px-3 py-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="font-display text-lg text-text">{swing.displayRound}</div>
                    <div className="numbers text-sm text-accent">{swing.swing}%</div>
                  </div>
                  <div className="text-xs text-muted">{swing.mapName} · start {swing.start}% · finish {swing.finish}%</div>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function MapHeatmapsView({ results, mobile = false }) {
  const [selectedMapId, setSelectedMapId] = useState(results.maps[0]?.id ?? null);
  const [sideFilter, setSideFilter] = useState("all");
  const selectedMap = results.maps.find((map) => map.id === selectedMapId) ?? results.maps[0];
  const heatClusters = useMemo(
    () => buildHeatmapClusters(selectedMap, sideFilter === "all" ? "all" : sideFilter.toUpperCase()),
    [selectedMap, sideFilter]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        {results.maps.map((map) => (
          <button
            key={map.id}
            type="button"
            onClick={() => setSelectedMapId(map.id)}
            className={classNames(
              "rounded-xl border px-4 py-2 text-sm transition",
              selectedMap.id === map.id ? "border-accent bg-accent/10 text-accent" : "border-border text-muted"
            )}
          >
            {map.mapName}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-2 rounded-xl border border-border bg-card/70 p-1">
          {[
            { id: "all", label: "All" },
            { id: "ct", label: "CT Deaths" },
            { id: "t", label: "T Deaths" },
          ].map((filter) => (
            <button
              key={filter.id}
              type="button"
              onClick={() => setSideFilter(filter.id)}
              className={classNames(
                "rounded-lg border px-3 py-1.5 text-xs uppercase tracking-[0.16em] transition",
                sideFilter === filter.id ? "border-accent bg-accent/10 text-accent" : "border-transparent text-muted"
              )}
            >
              {filter.label}
            </button>
          ))}
        </div>
      </div>
      <Panel
        title="Map Heatmaps"
        subtitle="Aggregated death clusters on the selected map for review and analyst reads."
      >
        <div className={classNames("grid gap-6", mobile ? "grid-cols-1" : "grid-cols-[minmax(0,1fr)_320px]")}>
          <RadarHeatmapPanel mapName={selectedMap.mapName} clusters={heatClusters} sideFilter={sideFilter === "all" ? "all" : sideFilter.toUpperCase()} />
          <div className="space-y-3">
            <div className="rounded-2xl border border-border bg-card/60 p-4">
              <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Heatmap Read</div>
              <div className="mt-2 font-display text-2xl text-text">{selectedMap.mapName}</div>
              <div className="mt-2 text-sm text-muted">
                {heatClusters.length
                  ? `${heatClusters[0].zone} is the hottest zone with ${heatClusters[0].count} deaths in the selected filter.`
                  : "No deaths recorded for this filter."}
              </div>
            </div>
            <div className="rounded-2xl border border-border bg-card/60 p-4">
              <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Top Clusters</div>
              <div className="mt-3 space-y-2">
                {heatClusters.slice(0, 8).map((cluster) => (
                  <div key={cluster.id} className="rounded-xl border border-border bg-surface/70 px-3 py-2">
                    <div className="flex items-center justify-between gap-3">
                      <div className="text-sm text-text">{cluster.zone}</div>
                      <div className="numbers text-sm text-accent">{cluster.count}</div>
                    </div>
                    <div className="text-[11px] uppercase tracking-[0.16em] text-muted">
                      {cluster.side === "CT" ? "CT deaths" : cluster.side === "T" ? "T deaths" : "mixed"}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </Panel>
    </div>
  );
}

function ArchiveFilters({ filters, onChange, options, mobile = false }) {
  return (
    <div className={classNames("mb-4 grid gap-3", mobile ? "grid-cols-1" : "grid-cols-4")}>
      <div className="flex items-center gap-3 rounded-2xl border border-border bg-card/70 px-4 py-3">
        <Search size={16} className="text-muted" />
        <input
          type="text"
          placeholder="Search teams, tournaments, maps"
          value={filters.search}
          onChange={(event) => onChange("search", event.target.value)}
          className="w-full bg-transparent text-sm text-text outline-none placeholder:text-muted"
        />
      </div>
      <select value={filters.team} onChange={(event) => onChange("team", event.target.value)} className="rounded-2xl border border-border bg-card/70 px-4 py-3 text-sm text-text">
        <option value="all">All Teams</option>
        {options.teams.map((team) => <option key={team} value={team}>{team}</option>)}
      </select>
      <select value={filters.tournament} onChange={(event) => onChange("tournament", event.target.value)} className="rounded-2xl border border-border bg-card/70 px-4 py-3 text-sm text-text">
        <option value="all">All Tournaments</option>
        {options.tournaments.map((tournament) => <option key={tournament} value={tournament}>{tournament}</option>)}
      </select>
      <select value={filters.stage} onChange={(event) => onChange("stage", event.target.value)} className="rounded-2xl border border-border bg-card/70 px-4 py-3 text-sm text-text">
        <option value="all">All Stages</option>
        {options.stages.map((stage) => <option key={stage} value={stage}>{stage}</option>)}
      </select>
      <select value={filters.eventType} onChange={(event) => onChange("eventType", event.target.value)} className="rounded-2xl border border-border bg-card/70 px-4 py-3 text-sm text-text">
        <option value="all">LAN + Online</option>
        {options.eventTypes.map((eventType) => <option key={eventType} value={eventType}>{eventType}</option>)}
      </select>
      <select value={filters.map} onChange={(event) => onChange("map", event.target.value)} className="rounded-2xl border border-border bg-card/70 px-4 py-3 text-sm text-text">
        <option value="all">All Maps</option>
        {options.maps.map((map) => <option key={map} value={map}>{map}</option>)}
      </select>
      <input type="date" value={filters.from} onChange={(event) => onChange("from", event.target.value)} className="rounded-2xl border border-border bg-card/70 px-4 py-3 text-sm text-text" />
      <input type="date" value={filters.to} onChange={(event) => onChange("to", event.target.value)} className="rounded-2xl border border-border bg-card/70 px-4 py-3 text-sm text-text" />
      <select value={filters.status} onChange={(event) => onChange("status", event.target.value)} className="rounded-2xl border border-border bg-card/70 px-4 py-3 text-sm text-text">
        <option value="all">All Entries</option>
        <option value="included">Included in Stats</option>
        <option value="excluded">Excluded from Stats</option>
      </select>
    </div>
  );
}

function StatsDataTable({ columns, rows, rowKey, onRowClick, sortBy, sortDir, onSort }) {
  return (
    <div className="overflow-x-auto cs2-scroll">
      <table className="min-w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-[0.18em] text-muted">
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                className={classNames("px-3 pb-3", column.align === "right" && "text-right", column.sortable && onSort && "cursor-pointer select-none hover:text-text")}
                onClick={column.sortable && onSort ? () => onSort(column.key) : undefined}
              >
                {column.label}
                {column.sortable && sortBy === column.key && (
                  <span className="ml-1 text-accent">{sortDir === "desc" ? "↓" : "↑"}</span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr
              key={row[rowKey] ?? rowIndex}
              className={classNames(
                "border-t border-border",
                onRowClick && "cursor-pointer transition-colors hover:bg-accent/10"
              )}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
            >
              {columns.map((column) => (
                <td key={column.key} className={classNames("px-3 py-3 text-text", column.align === "right" && "text-right numbers", column.className)}>
                  {column.render ? column.render(row) : row[column.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RatingTrend({ row }) {
  const values=row.scores.map(s=>s.rating);
  const low=Math.min(.85,...values),high=Math.max(1.15,...values);
  const y=v=>3+(high-v)*26/(high-low);
  const x=i=>4+i*124/Math.max(1,values.length-1);
  const color=row.delta>=0?"#62deba":"#ff8b89";
  return <svg role="img" aria-label={row.nickname+" · "+values.join(" / ")} viewBox="0 0 132 32" width="132" height="32">
    <path d={`M0 ${y(1)}h132`} stroke="#435565" strokeDasharray="3 4"/>
    <polyline fill="none" stroke={color} strokeWidth="2" points={values.map((v,i)=>x(i)+","+y(v)).join(" ")} />
    {row.scores.map((s,i)=><circle key={i} cx={x(i)} cy={y(s.rating)} r="2.7" fill={color}><title>{s.date} · {s.rating}</title></circle>)}
  </svg>
}

function StatsView({ filters, onFiltersChange, options, overview, stats, mobile = false, onSelectPlayer, matchHistory = [], teams = [] }) {
  const { language } = useI18n();
  const ru=language==="ru";
  const [tab, setTab] = useState("players");
  const [compareOpen, setCompareOpen] = useState(false);
  const [roleFilter, setRoleFilter] = useState("all");
  const [sortBy, setSortBy] = useState("rating");
  const [sortDir, setSortDir] = useState("desc");
  const [ratingRoleFilter, setRatingRoleFilter] = useState("all");
  const [ratingSortBy, setRatingSortBy] = useState("composite");
  const [ratingSortDir, setRatingSortDir] = useState("desc");
  const setFilter = (key, value) => onFiltersChange((current) => ({ ...current, [key]: value }));
  const tabs = [
    { id: "players", label: "Players" },
    { id: "teams", label: "Teams" },
    { id: "maps", label: "Maps" },
    { id: "tournaments", label: "Tournaments" },
    { id: "clutches", label: "Clutches" },
    { id: "openings", label: ru?"Первые дуэли":"Openings" },
    { id: "positions", label: ru?"Позиции":"Positions" },
    { id: "utility", label: ru?"Гранаты и размены":"Utility & trades" },
    { id: "duels", label: ru?"Личные встречи":"Head to head" },
    { id:"leaders",label:"Top 20" },
    { id:"splits",label:ru?"Стороны и топ-5":"Sides & Top 5" },
    { id:"arms",label:ru?"Оружие":"Weapons" },
    { id:"routes",label:ru?"Маршруты":"Routes" },
    { id:"context",label:ru?"Влияние":"Impact" },
    { id:"lab",label:ru?"Лаборатория":"Lab" },
    { id: "form", label: ru?"Форма":"Form" },
  ];

  const playersColumns = [
    { key: "nickname", label: "Player", sortable: true },
    { key: "role", label: "Role", sortable: true },
    { key: "teamLabel", label: "Team", sortable: true },
    { key: "seriesPlayed", label: "Series", align: "right", sortable: true },
    { key: "rating", label: "Rating", align: "right", sortable: true, render: (row) => <span style={{ color: getRatingColor(row.rating) }}>{row.rating.toFixed(2)}</span> },
    { key: "kd", label: "K/D", align: "right", sortable: true, render: (row) => row.kd?.toFixed(2) },
    { key: "adr", label: "ADR", align: "right", sortable: true },
    { key: "kastPercent", label: "KAST%", align: "right", sortable: true, render: (row) => `${row.kastPercent}%` },
    { key: "hsPercent", label: "HS%", align: "right", sortable: true, render: (row) => `${row.hsPercent}%` },
    { key: "impact", label: "Impact", align: "right", sortable: true, render: (row) => row.impact?.toFixed(2) },
  ];

  const roleOptions = ["all", "AWPer", "Entry Fragger", "Lurker", "Support", "IGL"];

  // Filter and sort players
  const filteredSortedPlayers = useMemo(() => {
    let players = [...(stats.players ?? [])];
    if (roleFilter !== "all") {
      players = players.filter((p) => p.role === roleFilter);
    }
    players.sort((a, b) => {
      let aVal = a[sortBy];
      let bVal = b[sortBy];
      if (typeof aVal === "string") {
        aVal = aVal.toLowerCase();
        bVal = (bVal ?? "").toLowerCase();
      }
      aVal = aVal ?? 0;
      bVal = bVal ?? 0;
      if (sortDir === "desc") return bVal > aVal ? 1 : bVal < aVal ? -1 : 0;
      return aVal > bVal ? 1 : aVal < bVal ? -1 : 0;
    });
    return players;
  }, [stats.players, roleFilter, sortBy, sortDir]);

  // Top 5 players by rating (for Top Players panel — match performance)
  const topPlayers = useMemo(() => {
    return [...(stats.players ?? [])]
      .sort((a, b) => b.rating - a.rating)
      .slice(0, 5);
  }, [stats.players]);

  // Player Ratings — built from team rosters (NOT match history), so every
  // player shows up even with 0 matches played. Uses compositeRating from
  // simulation.js (same formula as team strength).
  const allPlayers = useMemo(() => {
    const seen = new Map();
    teams.forEach((team) => {
      (team.players ?? []).forEach((p) => {
        const key = p.nickname.toLowerCase();
        if (!seen.has(key)) {
          seen.set(key, {
            ...p,
            teamName: team.name,
            teamTag: team.tag,
            teamLogo: team.logo,
            composite: Math.round(
              (p.aim ?? 0) * 0.25 + (p.gameSense ?? 0) * 0.22 + (p.clutch ?? 0) * 0.15 +
              (p.utility ?? 0) * 0.13 + (p.entry ?? 0) * 0.15 + (p.consistency ?? 0) * 0.1
            ),
          });
        }
      });
    });
    return [...seen.values()];
  }, [teams]);

  const ratingRoleOptions = ["all", "AWPer", "Entry Fragger", "Lurker", "Support", "IGL"];
  const ratingColumns = [
    { key: "nickname", label: "Player", sortable: true },
    { key: "role", label: "Role", sortable: true },
    { key: "teamTag", label: "Team", sortable: true },
    { key: "composite", label: "OVR", align: "right", sortable: true, render: (row) => <span className="font-bold" style={{ color: getRatingColor(row.composite / 100) }}>{row.composite}</span> },
    { key: "aim", label: "Aim", align: "right", sortable: true },
    { key: "gameSense", label: "Sense", align: "right", sortable: true },
    { key: "clutch", label: "Clutch", align: "right", sortable: true },
    { key: "utility", label: "Utility", align: "right", sortable: true },
    { key: "entry", label: "Entry", align: "right", sortable: true },
    { key: "consistency", label: "Cons", align: "right", sortable: true },
  ];

  const filteredRatedPlayers = useMemo(() => {
    let players = [...allPlayers];
    if (ratingRoleFilter !== "all") {
      players = players.filter((p) => p.role === ratingRoleFilter);
    }
    players.sort((a, b) => {
      let aVal = a[ratingSortBy];
      let bVal = b[ratingSortBy];
      if (typeof aVal === "string") {
        aVal = aVal.toLowerCase();
        bVal = (bVal ?? "").toLowerCase();
      }
      aVal = aVal ?? 0;
      bVal = bVal ?? 0;
      if (ratingSortDir === "desc") return bVal > aVal ? 1 : bVal < aVal ? -1 : 0;
      return aVal > bVal ? 1 : aVal < bVal ? -1 : 0;
    });
    return players;
  }, [allPlayers, ratingRoleFilter, ratingSortBy, ratingSortDir]);

  const handleRatingSort = (key) => {
    if (ratingSortBy === key) {
      setRatingSortDir(ratingSortDir === "desc" ? "asc" : "desc");
    } else {
      setRatingSortBy(key);
      setRatingSortDir("desc");
    }
  };

  // Top 5 by composite rating
  const topRatedPlayers = useMemo(() => {
    return [...allPlayers].sort((a, b) => b.composite - a.composite).slice(0, 5);
  }, [allPlayers]);

  const handleSort = (key) => {
    if (sortBy === key) {
      setSortDir(sortDir === "desc" ? "asc" : "desc");
    } else {
      setSortBy(key);
      setSortDir("desc");
    }
  };

  const teamsColumns = [
    { key: "name", label: "Team" },
    { key: "seriesRecord", label: "Series", align: "right", render: (row) => row.seriesWins + "-" + row.seriesLosses },
    { key: "mapsRecord", label: "Maps", align: "right", render: (row) => row.mapsWon + "-" + row.mapsLost },
    { key: "seriesWinRate", label: "Series WR%", align: "right" },
    { key: "mapWinRate", label: "Map WR%", align: "right" },
    { key: "roundDiff", label: "Round Diff", align: "right" },
    { key: "ctWinRate", label: "CT WR%", align: "right" },
    { key: "tWinRate", label: "T WR%", align: "right" },
    { key: "streak", label: "Streak", align: "right", render: (row) => {
      const s = row.streak;
      if (!s) return "—";
      const icon = s.type === "W" ? "🔥" : "❄️";
      return `${icon} ${s.count}${s.type}`;
    }},
  ];

  const mapsColumns = [
    { key: "mapName", label: "Map" },
    { key: "played", label: "Played", align: "right" },
    { key: "averageRounds", label: "Avg Rounds", align: "right" },
    { key: "overtimeCount", label: "OT", align: "right" },
    { key: "ctRoundWinRate", label: "CT WR%", align: "right" },
    { key: "tRoundWinRate", label: "T WR%", align: "right" },
    { key: "topTeam", label: "Best Team" },
    { key: "topTeamWins", label: "Wins", align: "right" },
  ];

  const tournamentsColumns = [
    { key: "name", label: "Tournament" },
    { key: "matches", label: "Matches", align: "right" },
    { key: "maps", label: "Maps", align: "right" },
    { key: "participantsCount", label: "Teams", align: "right" },
    { key: "lanMatches", label: "LAN", align: "right" },
    { key: "onlineMatches", label: "Online", align: "right" },
    { key: "stagesLabel", label: "Stages" },
    { key: "topTeam", label: "Winner", render: (row) => row.hasFinal ? row.topTeam : "—" },
    { key: "topMvp", label: "Final MVP", render: (row) => row.hasFinal && row.topMvp !== "-" ? `${row.topMvp}${row.topMvpRating != null ? ` (${row.topMvpRating})` : ""}` : "—" },
  ];

  const selectedYear=options.years.find(y=>filters.from===y+"-01-01" && filters.to===y+"-12-31");
  const breakdown = useMemo(()=>({...roundStats(matchHistory,filters.map),...scouting(matchHistory,filters.map)}),[matchHistory,filters.map]);
  const numeric=(key,label,render)=>({key,label,align:"right",render});
  const playerName={key:"nickname",label:ru?"Игрок":"Player"};
  const notes={
    leaders:ru?"Рейтинг по раундам выбранного периода. За серию присуждается MVP, до двух следующих игроков с рейтингом от 1,10 получают EVP. Награды доступны для целых серий.":"Period rating from individual rounds. One MVP per series and up to two EVPs for runners-up with rating ≥ 1.10. Awards require all maps.",
    splits:ru?"Top 5 — матчи против пяти лидеров по победам в сериях в этой выборке. Trade % — доля смертей, за которые ответил союзник.":"Top 5 uses opponents with most series wins in the selection. Trade % is the share of deaths traded by teammates.",
    arms:ru?"Выстрелы, попадания и урон доступны с обновления стрельбы. В старых матчах учитываются только убийства.":"Shots, hits and damage are available for new matches. Older matches contribute kills only.",
    openings:ru?"Конверсия — доля выигранных раундов после первого фрага игрока.":"Conversion is the share of rounds won after the player took the opening kill.",
    utility:ru?"Урон от HE и огня. Высота — фраги с преимуществом более 64 игровых единиц по модели карты.":"Damage from HE and fire. High ground counts kills from over 64 simulated units above the victim.",
    positions:ru?"Фраги по позиции стрелка, смерти по позиции жертвы. В старых матчах зоны приблизительные.":"Kills use the shooter's position and deaths the victim's. Older matches use approximate zones.",
    duels:ru?"Счёт в порядке команд слева направо. Фильтр карты ограничивает счёт по картам.":"Scores follow team order. The map filter applies to the map score.",
    form:filters.map==="all"?(ru?"Рейтинг за период взвешен по раундам. График показывает до 10 последних серий.":"Round-weighted series rating for this period. Trend covers the last ten series."):(ru?"Для рейтинга серий выберите все карты.":"Choose all maps to view series ratings."),
  };
  const clutchesColumns = [
    { key: "nickname", label: "Player" },
    { key: "won", label: "Won", align: "right" },
    { key: "lost", label: "Lost", align: "right" },
    { key: "total", label: "Total", align: "right" },
    { key: "winRate", label: "Win%", align: "right" },
    { key: "bySize", label: "By Size", align: "right", render: (row) => {
      const sizes = Object.entries(row.bySize).sort((a, b) => parseInt(a[0]) - parseInt(b[0]));
      return sizes.map(([size, count]) => `1v${size}:${count}`).join("  ");
    }},
  ];

  const openingsColumns = [playerName, numeric("kills","Opening K"),numeric("deaths","Opening D"),
    numeric("success",ru?"Победы":"Win %",row=>row.success+"%"),
    numeric("conversion",ru?"Конверсия":"Conversion",row=>row.conversion===null?"—":row.conversion+"%"),
    numeric("bestMap",ru?"Фраги на карте":"Best map",row=>row.bestMapKills?row.bestMap+" · "+row.bestMapKills:"—")];

  const rowsByTab = {
    players: filteredSortedPlayers,
    teams: stats.teams,
    maps: stats.maps,
    tournaments: stats.tournaments,
    ...breakdown,
  };

  const columnsByTab = {
    players: playersColumns,
    teams: teamsColumns,
    maps: mapsColumns,
    tournaments: tournamentsColumns,
    clutches: clutchesColumns,
    openings: openingsColumns,
    leaders:[numeric("rank","#"),playerName,numeric("rounds","R"),numeric("rating","RTG"),numeric("adr","ADR"),numeric("kastPercent","KAST %"),numeric("mvp","MVP"),numeric("evp","EVP")],
    splits:[playerName,{key:"section",label:ru?"Срез":"Group"},numeric("rounds","R"),numeric("rating","RTG"),numeric("kills","K"),numeric("deaths","D"),numeric("adr","ADR"),numeric("traded","Trade %")],
    arms:[playerName,{key:"weapon",label:ru?"Оружие":"Gun"},numeric("kills","K"),numeric("hs","HS"),numeric("shots",ru?"Пули":"Shots",r=>r.shots||"—"),numeric("hits",ru?"Попадания":"Hits",r=>r.shots?r.hits:"—"),numeric("accuracy",ru?"Точность":"Accuracy"),numeric("damage","DMG",r=>r.shots?r.damage:"—")],
    utility:[playerName,numeric("rounds","R"),numeric("smokes",ru?"Дым":"Smokes"),numeric("fire",ru?"Огонь":"Fire"),numeric("flashes","Flash"),numeric("flashAssists","FA"),numeric("utilityDamage","UD"),numeric("traded",ru?"Размены":"Trades"),numeric("high",ru?"Высота":"High ground")],
    positions:[{key:"map",label:ru?"Карта":"Map"},{key:"zone",label:ru?"Позиция":"Position"},numeric("kills","K"),numeric("deaths","D"),numeric("firstDeaths",ru?"Первые смерти":"Opening deaths")],
    duels:[{key:"name",label:ru?"Команды":"Teams"},numeric("meetings",ru?"Встречи":"Meetings"),numeric("left",ru?"Серии":"Series",r=>r.left+" – "+r.right),numeric("leftMaps",ru?"Карты":"Maps",r=>r.leftMaps+" – "+r.rightMaps)],
    form:[playerName,numeric("series",ru?"Серии":"Series"),numeric("rounds",ru?"Раунды":"Rounds"),numeric("rating","RTG",r=>r.rating.toFixed(2)),{key:"scores",label:ru?"Динамика":"Trend",render:r=><RatingTrend row={r}/>},numeric("last",ru?"Последняя":"Last",r=>r.last.toFixed(2)),numeric("delta","Δ",r=>(r.delta>0?"+":"")+r.delta.toFixed(2))],
  };

  return (
    <div className="space-y-6">
      <Panel title="Stats" subtitle="All tables recalculate from the saved archive and respect every filter below.">
        <div className={classNames("grid gap-4", mobile ? "grid-cols-2" : "grid-cols-6")}>
          <MetricCard icon={History} label="Matches" value={overview.includedMatches} tone="accent" />
          <MetricCard icon={Trophy} label="Maps" value={overview.totalMaps} />
          <MetricCard icon={BarChart3} label="Tournaments" value={overview.totalTournaments} />
          <MetricCard icon={Users} label="Players" value={stats.players.length} />
          <MetricCard icon={Shield} label="LAN" value={overview.lanMatches} />
          <MetricCard icon={Clock3} label="Online" value={overview.onlineMatches} />
        </div>
        <div className="mt-4">
          <ArchiveFilters filters={filters} onChange={setFilter} options={options} mobile={mobile} />
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted">
            {[3,6,12].map(months=><button className="rounded-lg border border-border px-3 py-1 hover:text-accent" type="button" key={months}
              onClick={()=>onFiltersChange(f=>({...f,...period(months)}))}>{months} {ru?"мес.":"mo"}</button>)}
            <span>{ru?"Рейтинг за год":"Yearly ranking"}</span>
            {["",...options.years].map(y=><button type="button" key={y} aria-pressed={y?selectedYear===y:!filters.from&&!filters.to}
              className="rounded-lg border border-border px-3 py-1 aria-pressed:border-accent aria-pressed:text-accent"
              onClick={()=>onFiltersChange(f=>({...f,from:y?y+"-01-01":"",to:y?y+"-12-31":""}))}>
              {y||(ru?"Всё время":"All time")}</button>)}
          </div>
        </div>
      </Panel>
      {/* Player Ratings — from team rosters, not match history */}
      {allPlayers.length > 0 && (
        <Panel title="Player Ratings" subtitle="Overall ratings from team rosters — all players, even with 0 matches played.">
          {/* Top 5 by OVR */}
          {topRatedPlayers.length > 0 && (
            <div className={classNames("mb-4 grid gap-3", mobile ? "grid-cols-1" : "grid-cols-5")}>
              {topRatedPlayers.map((p, i) => (
                <div
                  key={p.id ?? p.nickname}
                  className={classNames(
                    "rounded-2xl border p-4 text-center",
                    i === 0 ? "border-amber-500/40 bg-amber-500/5" : "border-border bg-card/60"
                  )}
                >
                  <div className="text-xs uppercase tracking-wide text-muted">#{i + 1}</div>
                  <div className="mt-1 font-display text-xl text-text">{p.nickname}</div>
                  <div className="text-xs text-muted">{p.teamTag} · {p.role}</div>
                  <div className="numbers mt-2 text-3xl font-bold" style={{ color: getRatingColor(p.composite / 100) }}>
                    {p.composite}
                  </div>
                  {i === 0 && <div className="mt-1 text-xs text-amber-300">👑 Top Rated</div>}
                </div>
              ))}
            </div>
          )}
          {/* Role filter for ratings */}
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="text-xs uppercase tracking-[0.16em] text-muted">Role:</span>
            {ratingRoleOptions.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRatingRoleFilter(r)}
                className={classNames(
                  "rounded-lg border px-3 py-1.5 text-xs font-semibold",
                  ratingRoleFilter === r ? "border-accent bg-accent/10 text-accent" : "border-border bg-card/60 text-muted hover:text-text"
                )}
              >
                {r === "all" ? "All" : r}
              </button>
            ))}
            <span className="ml-auto text-xs text-muted">
              {filteredRatedPlayers.length} player(s) · sorted by <span className="text-accent">{ratingSortBy}</span> {ratingSortDir === "desc" ? "↓" : "↑"}
            </span>
          </div>
          {/* Ratings table */}
          <StatsDataTable
            columns={ratingColumns}
            rows={filteredRatedPlayers}
            rowKey="nickname"
            sortBy={ratingSortBy}
            sortDir={ratingSortDir}
            onSort={handleRatingSort}
          />
        </Panel>
      )}
      {/* Top Players — match performance */}
      {topPlayers.length > 0 && (
        <Panel title="Top Performers" subtitle="Best match rating across all filtered matches.">
          <div className={classNames("grid gap-3", mobile ? "grid-cols-1" : "grid-cols-5")}>
            {topPlayers.map((p, i) => (
              <div
                key={p.key}
                className={classNames(
                  "rounded-2xl border p-4 text-center cursor-pointer transition-colors hover:bg-accent/5",
                  i === 0 ? "border-amber-500/40 bg-amber-500/5" : "border-border bg-card/60"
                )}
                onClick={() => onSelectPlayer ? onSelectPlayer(p.key) : undefined}
              >
                <div className="text-xs uppercase tracking-wide text-muted">#{i + 1}</div>
                <div className="mt-1 font-display text-xl text-text">{p.nickname}</div>
                <div className="text-xs text-muted">{p.teamLabel} · {p.role}</div>
                <div className="numbers mt-2 text-3xl font-bold" style={{ color: getRatingColor(p.rating) }}>
                  {p.rating.toFixed(2)}
                </div>
                {i === 0 && <div className="mt-1 text-xs text-amber-300">🏆 MVP</div>}
              </div>
            ))}
          </div>
        </Panel>
      )}
      {/* Role filter (only on players tab) */}
      {tab === "players" && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs uppercase tracking-[0.16em] text-muted">Role:</span>
          {roleOptions.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRoleFilter(r)}
              className={classNames(
                "rounded-lg border px-3 py-1.5 text-xs font-semibold",
                roleFilter === r ? "border-accent bg-accent/10 text-accent" : "border-border bg-card/60 text-muted hover:text-text"
              )}
            >
              {r === "all" ? "All" : r}
            </button>
          ))}
          <span className="ml-auto text-xs text-muted">
            {filteredSortedPlayers.length} player(s) · sorted by <span className="text-accent">{sortBy}</span> {sortDir === "desc" ? "↓" : "↑"}
          </span>
        </div>
      )}
      <Panel
        title="Breakdowns"
        subtitle="Players, teams, maps, and tournaments built from the filtered archive."
        action={
          <div className="flex flex-wrap gap-2">
            {tabs.map((tabItem) => (
              <button key={tabItem.id} type="button" onClick={() => setTab(tabItem.id)} className={classNames("rounded-xl border px-4 py-2 text-sm", tab === tabItem.id ? "border-accent bg-accent/10 text-accent" : "border-border text-muted")}>
                {tabItem.label}
              </button>
            ))}
            {tab === "players" && stats.players.length >= 2 && (
              <button type="button" onClick={() => setCompareOpen(true)} className="flex items-center gap-1.5 rounded-xl border border-accent/40 bg-accent/10 px-4 py-2 text-sm text-accent">
                <Sword size={14} /> Compare
              </button>
            )}
          </div>
        }
      >
        {notes[tab] && <p className="mb-4 text-sm text-muted">{notes[tab]}</p>}
        {rowsByTab[tab]?.length===0 && <p className="my-4 text-center text-muted">{ru?"Нет данных по выбранным фильтрам":"No data for these filters"}</p>}
        {tab==="lab"?<Lab teams={teams} ru={ru}/>:tab==="context"?<ContextStats entries={matchHistory} map={filters.map} ru={ru}/>:tab==="routes"?<MovementChart entries={matchHistory} mapFilter={filters.map} ru={ru}/>:<StatsDataTable
          columns={columnsByTab[tab]}
          rows={rowsByTab[tab]}
          rowKey={tab === "players" ? "key" : tab === "maps" ? "mapName" : ["clutches","openings","utility","form"].includes(tab) ? "nickname" : ["positions","duels","leaders","splits","arms"].includes(tab)?"key":"name"}
          onRowClick={tab === "players" && onSelectPlayer ? (row) => onSelectPlayer(row.key) : undefined}
          sortBy={tab === "players" ? sortBy : undefined}
          sortDir={tab === "players" ? sortDir : undefined}
          onSort={tab === "players" ? handleSort : undefined}
        />}
      </Panel>
      {compareOpen && (
        <ComparePlayersModal players={stats.players} onClose={() => setCompareOpen(false)} />
      )}
      <div className={tab==="routes"?"hidden":"flex justify-end"}>
        <button
          type="button"
          onClick={() => {
            const rows = rowsByTab[tab];
            if (!rows || rows.length === 0) return;
            const headers = Object.keys(rows[0]).filter((k) => typeof rows[0][k] !== "object" && rows[0][k] !== undefined);
            const csv = [headers.join(","), ...rows.map((r) => headers.map((h) => {
              const v = r[h];
              if (v == null) return "";
              if (typeof v === "string") return `"${v.replaceAll('"','""')}"`;
              return v;
            }).join(","))].join("\n");
            const blob = new Blob([csv], { type: "text/csv" });
            const link = document.createElement("a");
            link.href = URL.createObjectURL(blob);
            link.download = `cs2_${tab}_stats_${new Date().toISOString().slice(0, 10)}.csv`;
            link.click();
            URL.revokeObjectURL(link.href);
          }}
          className="flex items-center gap-1.5 rounded-xl border border-border bg-card/70 px-4 py-2 text-sm text-muted hover:text-accent"
        >
          <Download size={14} /> Export CSV
        </button>
      </div>
    </div>
  );
}

function ComparePlayersModal({ players, onClose }) {
  const [playerAKey, setPlayerAKey] = useState(players[0]?.key ?? "");
  const [playerBKey, setPlayerBKey] = useState(players[1]?.key ?? "");
  const playerA = players.find((p) => p.key === playerAKey);
  const playerB = players.find((p) => p.key === playerBKey);

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!playerA || !playerB) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={onClose}>
        <div className="panel max-w-md rounded-2xl p-6 text-center" onClick={(e) => e.stopPropagation()}>
          <div className="font-display text-2xl text-text">Need 2+ players</div>
          <button type="button" onClick={onClose} className="mt-4 rounded-xl border border-border bg-card/70 px-4 py-2 text-sm text-text hover:bg-accent/10">Close</button>
        </div>
      </div>
    );
  }

  const statsList = [
    { label: "Series", key: "seriesPlayed", higher: "A" },
    { label: "Rounds", key: "roundsPlayed", higher: "A" },
    { label: "Kills", key: "kills", higher: "A" },
    { label: "Deaths", key: "deaths", higher: "B" },
    { label: "K/D", key: "kd", format: (v) => v?.toFixed(2), higher: "A" },
    { label: "ADR", key: "adr", higher: "A" },
    { label: "KAST%", key: "kastPercent", format: (v) => `${v}%`, higher: "A" },
    { label: "HS%", key: "hsPercent", format: (v) => `${v}%`, higher: "A" },
    { label: "Impact", key: "impact", format: (v) => v?.toFixed(2), higher: "A" },
    { label: "Rating", key: "rating", format: (v) => v?.toFixed(2), higher: "A" },
    { label: "Openings", key: "openingKills", higher: "A" },
    { label: "Clutches", key: "clutchesWon", format: (v) => `${v}`, higher: "A" },
  ];

  const getVal = (p, stat) => stat.format ? stat.format(p[stat.key]) : p[stat.key];
  const isWinner = (stat) => {
    const a = playerA[stat.key] ?? 0;
    const b = playerB[stat.key] ?? 0;
    if (stat.higher === "A") return a > b ? "A" : b > a ? "B" : "tie";
    return a < b ? "A" : b < a ? "B" : "tie";
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="panel max-h-[90vh] w-full max-w-3xl overflow-hidden rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-border bg-gradient-to-r from-accent/10 to-transparent px-6 py-4">
          <div className="font-display text-2xl text-text">Compare Players</div>
          <button type="button" onClick={onClose} className="rounded-xl border border-border bg-card/70 px-3 py-2 text-sm text-text hover:bg-accent/10">✕</button>
        </div>
        <div className="max-h-[calc(90vh-80px)] overflow-y-auto scrollbar-thin p-6">
          <div className="mb-6 grid grid-cols-2 gap-4">
            <div>
              <div className="mb-1 text-xs uppercase tracking-[0.16em] text-muted">Player A</div>
              <select value={playerAKey} onChange={(e) => setPlayerAKey(e.target.value)} className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-text">
                {players.map((p) => <option key={p.key} value={p.key}>{p.nickname} ({p.teamLabel})</option>)}
              </select>
            </div>
            <div>
              <div className="mb-1 text-xs uppercase tracking-[0.16em] text-muted">Player B</div>
              <select value={playerBKey} onChange={(e) => setPlayerBKey(e.target.value)} className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-text">
                {players.map((p) => <option key={p.key} value={p.key}>{p.nickname} ({p.teamLabel})</option>)}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto cs2-scroll">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-muted">
                  <th className="px-3 pb-3 font-semibold">Stat</th>
                  <th className="px-3 pb-3 text-center font-display text-lg text-text">{playerA.nickname}</th>
                  <th className="px-3 pb-3 text-center font-display text-lg text-text">{playerB.nickname}</th>
                  <th className="px-3 pb-3 text-center font-semibold">Edge</th>
                </tr>
              </thead>
              <tbody>
                {statsList.map((stat) => {
                  const winner = isWinner(stat);
                  return (
                    <tr key={stat.key} className="border-t border-border/40">
                      <td className="px-3 py-2.5 text-muted">{stat.label}</td>
                      <td className={classNames("px-3 py-2.5 text-center numbers font-bold", winner === "A" ? "text-emerald-300" : "text-text")}>
                        {getVal(playerA, stat)}
                      </td>
                      <td className={classNames("px-3 py-2.5 text-center numbers font-bold", winner === "B" ? "text-emerald-300" : "text-text")}>
                        {getVal(playerB, stat)}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        {winner === "tie" ? <span className="text-muted">—</span> :
                          <span className={classNames("text-xs font-bold uppercase", winner === "A" ? "text-emerald-300" : "text-sky-300")}>
                            {winner === "A" ? playerA.nickname.slice(0, 4) : playerB.nickname.slice(0, 4)}
                          </span>
                        }
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {(playerA.teamHistory?.length > 1 || playerB.teamHistory?.length > 1) && (
            <div className="mt-6 grid grid-cols-2 gap-4">
              <div className="rounded-2xl border border-border bg-card/60 p-4">
                <div className="mb-2 text-xs uppercase tracking-[0.16em] text-muted">{playerA.nickname} teams</div>
                {(playerA.teamHistory ?? []).map((t) => (
                  <div key={t.teamTag} className="flex justify-between text-sm">
                    <span className="text-accent">{t.teamTag}</span>
                    <span className="numbers text-muted">{t.seriesPlayed} series · {(t.rating ?? 1).toFixed(2)}</span>
                  </div>
                ))}
              </div>
              <div className="rounded-2xl border border-border bg-card/60 p-4">
                <div className="mb-2 text-xs uppercase tracking-[0.16em] text-muted">{playerB.nickname} teams</div>
                {(playerB.teamHistory ?? []).map((t) => (
                  <div key={t.teamTag} className="flex justify-between text-sm">
                    <span className="text-accent">{t.teamTag}</span>
                    <span className="numbers text-muted">{t.seriesPlayed} series · {(t.rating ?? 1).toFixed(2)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ResultsView({ results, mobile = false, onSelectPlayer }) {
  const { t,language } = useI18n();
  const [statsMode, setStatsMode] = useState("combined");
  const [resultsMode, setResultsMode] = useState("overview");
  const teamAPlayers = results.players.filter((player) => player.teamKey === "teamA");
  const teamBPlayers = results.players.filter((player) => player.teamKey === "teamB");
  const highlightCards = useMemo(() => buildHighlightCards(results), [results]);
  return (
    <div className="space-y-6">
      <Panel title={t("series_results")} subtitle="Final scores, player leaders, map breakdowns, and highlight moments.">
        <div className={classNames("grid gap-6", mobile ? "grid-cols-1" : "grid-cols-[1fr_320px]")}>
          <div className="rounded-2xl border border-border bg-card/70 p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-border bg-surface">{renderLogo(results.teamA.logo)}</div>
                <div>
                  <div className="font-display text-4xl text-text">{results.teamA.name}</div>
                  <div className="text-sm text-muted">{results.teamA.tag}</div>
                </div>
              </div>
              <div className="numbers text-5xl text-accent">
                {results.seriesScore.teamA}-{results.seriesScore.teamB}
              </div>
              <div className="flex items-center gap-4">
                <div>
                  <div className="font-display text-right text-4xl text-text">{results.teamB.name}</div>
                  <div className="text-right text-sm text-muted">{results.teamB.tag}</div>
                </div>
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-border bg-surface">{renderLogo(results.teamB.logo)}</div>
              </div>
            </div>
          </div>
          <div className="rounded-2xl border border-accent/30 bg-accent/10 p-5">
            <div className="text-xs uppercase tracking-[0.2em] text-muted">Series MVP</div>
            <div className="mt-2 font-display text-4xl text-text">{results.mvp?.nickname ?? "n/a"}</div>
            <div className="mt-1 text-sm text-muted">
              {results.mvp?.teamTag} · {results.mvp?.role}
            </div>
            <div className="mt-4 numbers text-3xl text-accent">{results.mvp?.rating ?? "0.00"}</div>
          </div>
        </div>
      </Panel>
      <Review key={results.id} results={results} ru={language==="ru"}/>
      <div className="flex justify-end">
        <ResultsModeSwitch mode={resultsMode} onChange={setResultsMode} />
      </div>
      {resultsMode === "overview" ? (
        <>
          <div className={classNames("grid gap-6", mobile ? "grid-cols-1" : "grid-cols-[0.8fr_1.2fr]")}>
            <Panel title={t("highlights")} subtitle="Auto-generated storylines, momentum swings, and star rounds.">
              <div className="space-y-3">
                {highlightCards.map((highlight) => (
                  <div key={highlight.id} className="rounded-2xl border border-border bg-card/60 p-4">
                    <div className="text-[11px] uppercase tracking-[0.18em] text-accent">{highlight.eyebrow}</div>
                    <div className="mt-2 font-display text-2xl text-text">{highlight.title}</div>
                    <div className="mt-2 text-sm text-muted">{highlight.detail}</div>
                  </div>
                ))}
              </div>
            </Panel>
            <Panel title={t("map_breakdown")} subtitle="Each map keeps half scores, economy spent, and round-type wins.">
              <div className="space-y-4">
                {results.maps.map((map) => (
                  <div key={map.id} className="rounded-2xl border border-border bg-card/60 p-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-display text-3xl text-text">{map.mapName}</div>
                        <div className="text-sm text-muted">
                          Winner: {map.winnerKey === "teamA" ? results.teamA.tag : results.teamB.tag}
                        </div>
                      </div>
                      <div className="numbers text-3xl">
                        {map.score.teamA}-{map.score.teamB}
                      </div>
                    </div>
                    <div className={classNames("mt-4 grid gap-3 text-sm", mobile ? "grid-cols-1" : "grid-cols-3")}>
                      <div className="rounded-xl border border-border bg-surface/80 p-3">
                        <div className="text-xs uppercase tracking-[0.18em] text-muted">Halves</div>
                        <div className="mt-1">
                          1H {map.halfBreakdown.firstHalf.teamA}-{map.halfBreakdown.firstHalf.teamB}
                        </div>
                        <div>
                          2H {map.halfBreakdown.secondHalf.teamA}-{map.halfBreakdown.secondHalf.teamB}
                        </div>
                        {map.halfBreakdown.overtimes.map((ot) => (
                          <div key={ot.label}>
                            {ot.label} {ot.score.teamA}-{ot.score.teamB}
                          </div>
                        ))}
                      </div>
                      <div className="rounded-xl border border-border bg-surface/80 p-3">
                        <div className="text-xs uppercase tracking-[0.18em] text-muted">Economy Spent</div>
                        <div className="mt-1 numbers">{formatMoney(map.economySpent.teamA)}</div>
                        <div className="numbers">{formatMoney(map.economySpent.teamB)}</div>
                      </div>
                      <div className="rounded-xl border border-border bg-surface/80 p-3">
                        <div className="text-xs uppercase tracking-[0.18em] text-muted">Buy Wins</div>
                        <div className="mt-1 text-muted">
                          Eco {map.roundTypeWins.teamA.eco}/{map.roundTypeWins.teamB.eco}
                        </div>
                        <div className="text-muted">
                          Force {map.roundTypeWins.teamA.force}/{map.roundTypeWins.teamB.force}
                        </div>
                        <div className="text-muted">
                          Full {map.roundTypeWins.teamA.full}/{map.roundTypeWins.teamB.full}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
          </div>
          <Panel
            title={t("full_player_stats")}
            subtitle="Series aggregate scoreboard with ratings, ADR, KAST, HS, clutches, and openings."
            action={
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setStatsMode("combined")}
                  className={classNames(
                    "rounded-xl border px-4 py-2 text-sm",
                    statsMode === "combined" ? "border-accent bg-accent/10 text-accent" : "border-border text-muted"
                  )}
                >
                  {t("combined")}
                </button>
                <button
                  type="button"
                  onClick={() => setStatsMode("team")}
                  className={classNames(
                    "rounded-xl border px-4 py-2 text-sm",
                    statsMode === "team" ? "border-accent bg-accent/10 text-accent" : "border-border text-muted"
                  )}
                >
                  {t("by_team")}
                </button>
              </div>
            }
          >
            {statsMode === "combined" ? (
              <StatsTable players={results.players} showTeam onSelectPlayer={onSelectPlayer} />
            ) : (
              <div className={classNames("grid gap-8", mobile ? "grid-cols-1" : "grid-cols-2")}>
                <div className="min-w-0">
                  <div className="mb-3 font-display text-2xl text-text">{results.teamA.name}</div>
                  <StatsTable players={teamAPlayers} onSelectPlayer={onSelectPlayer} />
                </div>
                <div className="min-w-0">
                  <div className="mb-3 font-display text-2xl text-text">{results.teamB.name}</div>
                  <StatsTable players={teamBPlayers} onSelectPlayer={onSelectPlayer} />
                </div>
              </div>
            )}
          </Panel>
        </>
      ) : resultsMode === "analyst" ? (
        <AnalystDeskView results={results} mobile={mobile} />
      ) : (
        <MapHeatmapsView results={results} mobile={mobile} />
      )}
    </div>
  );
}

function StatsTable({ players, showTeam = false, onSelectPlayer }) {
  const { t } = useI18n();
  const columns = showTeam
    ? ["22%", "8%", "13%", "9%", "9%", "10%", "7%", "10%", "6%", "6%"]
    : ["27%", "15%", "10%", "10%", "11%", "8%", "10%", "5%", "4%"];

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full table-fixed text-[13px]">
        <colgroup>
          {columns.map((width, index) => (
            <col key={index} style={{ width }} />
          ))}
        </colgroup>
        <thead className="text-left text-xs uppercase tracking-[0.2em] text-muted">
          <tr>
            <th className="px-3 pb-3">{t("player")}</th>
            {showTeam && <th className="px-3 pb-3">{t("team")}</th>}
            <th className="px-3 pb-3 text-right">K / D / A</th>
            <th className="px-3 pb-3 text-right">{t("rating")}</th>
            <th className="px-3 pb-3 text-right">ADR</th>
            <th className="px-3 pb-3 text-right">KAST%</th>
            <th className="px-3 pb-3 text-right">HS%</th>
            <th className="px-3 pb-3 text-right">Clutches</th>
            <th className="px-3 pb-3 text-right">Openings</th>
            <th className="px-3 pb-3 text-right">Best Round</th>
          </tr>
        </thead>
        <tbody>
          {players.map((player) => (
            <tr
              key={`${player.teamKey}_${player.id}`}
              className={classNames(
                "border-t border-border",
                onSelectPlayer && "cursor-pointer transition-colors hover:bg-accent/10"
              )}
              onClick={onSelectPlayer ? () => onSelectPlayer(player.nickname) : undefined}
            >
              <td className="truncate px-3 py-3 font-display text-xl text-text">
                <span className="inline-flex items-center gap-2">
                  {onSelectPlayer && <span className="text-[10px] uppercase tracking-wider text-muted hover:text-accent">▾</span>}
                  {player.nickname}
                </span>
              </td>
              {showTeam && <td className="px-3 py-3 text-muted">{player.teamTag}</td>}
              <td className="px-3 py-3 text-right numbers">
                {player.kills}/{player.deaths}/{player.assists}
              </td>
              <td className="px-3 py-3 text-right numbers" style={{ color: getRatingColor(player.rating) }}>
                {player.rating}
              </td>
              <td className="px-3 py-3 text-right numbers">{player.adr}</td>
              <td className="px-3 py-3 text-right numbers">{player.kastPercent}%</td>
              <td className="px-3 py-3 text-right numbers">{player.hsPercent}%</td>
              <td className="px-3 py-3 text-right numbers">
                {player.clutchesWon}/{player.clutchAttempts}
              </td>
              <td className="px-3 py-3 text-right numbers">{player.openingKills}</td>
              <td className="px-3 py-3 text-right numbers">{player.bestRoundKills}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function HistoryView({ filters, onFiltersChange, options, overview, entries, onOpen, onToggleStats, onDeleteMatch, onClear, mobile = false }) {
  const { t } = useI18n();
  const setFilter = (key, value) => onFiltersChange((current) => ({ ...current, [key]: value }));
  return (
    <div className="space-y-6">
      <Panel
        title={t("history")}
        subtitle="Full local match archive with tournament metadata, period filters, and stat inclusion control."
        action={
          <button type="button" onClick={onClear} className="flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm text-red-300">
            <Trash2 size={16} />
            {t("clear_history")}
          </button>
        }
      >
        <div className={classNames("mb-4 grid gap-4", mobile ? "grid-cols-1" : "grid-cols-4")}>
          <MetricCard icon={History} label="Archive Matches" value={overview.totalMatches} tone="accent" />
          <MetricCard icon={Check} label="In Stats" value={overview.includedMatches} />
          <MetricCard icon={Filter} label="Excluded" value={overview.excludedMatches} />
          <MetricCard icon={Trophy} label="Tournaments" value={overview.totalTournaments} />
        </div>
        <ArchiveFilters filters={filters} onChange={setFilter} options={options} mobile={mobile} />
        <div className="space-y-3">
          {entries.length === 0 && (
            <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted">
              No history entries match the current filter.
            </div>
          )}
          {entries.map((entry) => (
            <div key={entry.id} className="rounded-2xl border border-border bg-card/60 p-4">
              <div className={classNames("gap-4", mobile ? "space-y-3" : "flex items-center justify-between")}>
                <button type="button" onClick={() => onOpen(entry)} className="min-w-0 flex-1 text-left">
                  <div className="font-display text-2xl text-text">{entry.teams}</div>
                  <div className="mt-1 text-sm text-muted">
                    {entry.matchDate} ? {entry.tournamentName} ? {entry.stage} ? {entry.eventType} ? MVP {entry.mvp}
                  </div>
                  <div className="mt-2 text-xs uppercase tracking-[0.18em] text-muted">{entry.mapsPlayed}</div>
                </button>
                <div className={classNames("flex items-center gap-2", mobile && "justify-between")}>
                  <div className={classNames("numbers text-3xl text-accent", mobile && "text-left")}>{entry.score}</div>
                  <button type="button" onClick={() => onToggleStats(entry.id)} className="rounded-xl border border-border px-3 py-2 text-xs text-text">
                    {entry.includedInStats === false ? "Include" : "Exclude"}
                  </button>
                  <button type="button" onClick={() => onDeleteMatch(entry.id)} className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                    Delete
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------------------
// PlayerDetailModal — click any player (in Stats or Results) to open a full
// breakdown: aggregated career stats + per-match log. Reads matchHistory from
// the DB-backed state, so it respects include/exclude toggles.
// ---------------------------------------------------------------------------
function PlayerDetailModal({ playerKey, matchHistory, onClose }) {
  const [tab, setTab] = useState("overview");

  // playerKey is now just the nickname (case-insensitive). The old format
  // `${id}::${nickname}` is still supported for backwards compat.
  const playerNickname = useMemo(() => {
    const sep = playerKey.indexOf("::");
    if (sep === -1) return playerKey;
    return playerKey.slice(sep + 2);
  }, [playerKey]);
  const playerNicknameLower = playerNickname.toLowerCase();
  const safeNick = (v) => (typeof v === "string" ? v : "");

  // Collect every match where this player appeared (matched by nickname only
  // so transfers — different player.id, same nickname — are all included).
  const matches = useMemo(() => {
    return (matchHistory ?? [])
      .filter((entry) => entry.includedInStats !== false && entry.data)
      .map((entry) => {
        const player = (entry.data.players ?? []).find(
          (p) => safeNick(p.nickname).toLowerCase() === playerNicknameLower
        );
        if (!player) return null;
        return {
          entry,
          player,
          teamA: entry.data.teamA,
          teamB: entry.data.teamB,
          winnerKey: entry.data.winnerKey,
        };
      })
      .filter(Boolean)
      .sort((a, b) => new Date(b.entry.date) - new Date(a.entry.date));
  }, [matchHistory, playerNicknameLower]);

  // Aggregate career totals
  const career = useMemo(() => {
    const agg = {
      nickname: playerNickname,
      role: matches[0]?.player.role ?? "-",
      teams: new Set(),
      seriesPlayed: matches.length,
      kills: 0, deaths: 0, assists: 0, damage: 0, headshots: 0,
      openingKills: 0, entriesWon: 0, clutchesWon: 0, clutchAttempts: 0,
      flashAssists: 0, roundsPlayed: 0, kastRounds: 0, survivedRounds: 0,
      bestRoundKills: 0, wins: 0, losses: 0, mvpCount: 0,
    };
    for (const m of matches) {
      const p = m.player;
      agg.teams.add(p.teamTag ?? p.teamName ?? "");
      agg.kills += p.kills ?? 0;
      agg.deaths += p.deaths ?? 0;
      agg.assists += p.assists ?? 0;
      agg.damage += p.damage ?? 0;
      agg.headshots += p.headshots ?? 0;
      agg.openingKills += p.openingKills ?? 0;
      agg.entriesWon += p.entriesWon ?? 0;
      agg.clutchesWon += p.clutchesWon ?? 0;
      agg.clutchAttempts += p.clutchAttempts ?? 0;
      agg.flashAssists += p.flashAssists ?? 0;
      agg.roundsPlayed += p.roundsPlayed ?? 0;
      agg.kastRounds += p.kastRounds ?? 0;
      agg.survivedRounds += p.survivedRounds ?? 0;
      agg.bestRoundKills = Math.max(agg.bestRoundKills, p.bestRoundKills ?? 0);
      if (p.teamKey === m.winnerKey) agg.wins += 1;
      else agg.losses += 1;
      const mvp = m.entry?.data?.mvp;
      if (mvp && safeNick(mvp.nickname).toLowerCase() === playerNicknameLower) agg.mvpCount += 1;
    }
    const rp = Math.max(1, agg.roundsPlayed);
    const kpr = agg.kills / rp;
    const dpr = agg.deaths / rp;
    const adr = agg.damage / rp;
    const kast = agg.kastRounds / rp;
    const impact = (2 * kpr + 2.5 * (agg.entriesWon / rp) + agg.openingKills / rp) / 3;
    const rawRating =
      (kpr * 0.73 + (0.44 - dpr) * 0.54 + (adr / 100) * 0.38 + kast * 0.16 + impact * 0.1) * 1.08;
    const sampleWeight = Math.min(1, Math.max(0.14, (rp - 1) / 8));
    agg.rating = Math.round((1 + (rawRating - 1) * sampleWeight) * 100) / 100;
    agg.kd = Math.round((agg.kills / Math.max(1, agg.deaths)) * 100) / 100;
    agg.adr = Math.round(adr * 10) / 10;
    agg.kastPercent = Math.round(kast * 100);
    agg.hsPercent = Math.round((agg.headshots / Math.max(1, agg.kills)) * 100);
    agg.impact = Math.round(impact * 100) / 100;
    agg.teamLabel = agg.teams.size === 1 ? [...agg.teams][0] : ([...agg.teams].filter(Boolean).join(", ") || "Multi");
    return agg;
  }, [matches, playerNicknameLower]);

  // Close on Escape + lock scroll
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  if (matches.length === 0) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={onClose}>
        <div className="panel max-w-md rounded-2xl p-6 text-center" onClick={(e) => e.stopPropagation()}>
          <div className="font-display text-2xl text-text">{playerNickname || "Player"}</div>
          <div className="mt-2 text-sm text-muted">No matches found for this player in the archive.</div>
          <button type="button" onClick={onClose} className="mt-4 rounded-xl border border-border bg-card/70 px-4 py-2 text-sm text-text hover:bg-accent/10">Close</button>
        </div>
      </div>
    );
  }

  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "matches", label: `Matches (${matches.length})` },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        className="panel max-h-[90vh] w-full max-w-4xl overflow-hidden rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border bg-gradient-to-r from-accent/10 to-transparent px-6 py-4">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-accent/40 bg-accent/10 font-display text-2xl text-accent">
              {playerNickname.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <div className="font-display text-3xl text-text">{playerNickname}</div>
              <div className="text-sm text-muted">
                {career.role} · {career.teamLabel} · {career.seriesPlayed} series · {career.wins}W {career.losses}L
              </div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs uppercase tracking-[0.2em] text-muted">Career Rating</div>
            <div className="numbers text-4xl font-bold" style={{ color: getRatingColor(career.rating) }}>
              {career.rating.toFixed(2)}
            </div>
            {career.mvpCount > 0 && (
              <div className="mt-1 text-xs text-accent">{career.mvpCount}× Match MVP</div>
            )}
          </div>
          <button type="button" onClick={onClose} className="ml-4 rounded-xl border border-border bg-card/70 px-3 py-2 text-sm text-text hover:bg-accent/10">
            ✕
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 border-b border-border px-6 py-3">
          {tabs.map((tabItem) => (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => setTab(tabItem.id)}
              className={classNames(
                "rounded-xl border px-4 py-2 text-sm",
                tab === tabItem.id ? "border-accent bg-accent/10 text-accent" : "border-border text-muted hover:text-text"
              )}
            >
              {tabItem.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="max-h-[calc(90vh-180px)] overflow-y-auto scrollbar-thin p-6">
          {tab === "overview" ? (
            <div className="space-y-6">
              {/* Core stats grid */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <PlayerStatTile label="Kills" value={career.kills} tone="emerald" />
                <PlayerStatTile label="Deaths" value={career.deaths} tone="red" />
                <PlayerStatTile label="Assists" value={career.assists} tone="muted" />
                <PlayerStatTile label="K/D" value={career.kd.toFixed(2)} tone="accent" />
                <PlayerStatTile label="ADR" value={career.adr} tone="accent" />
                <PlayerStatTile label="Rounds" value={career.roundsPlayed} tone="muted" />
                <PlayerStatTile label="KAST%" value={`${career.kastPercent}%`} tone="emerald" />
                <PlayerStatTile label="HS%" value={`${career.hsPercent}%`} tone="muted" />
                <PlayerStatTile label="Impact" value={career.impact.toFixed(2)} tone="accent" />
                <PlayerStatTile label="Openings" value={career.openingKills} tone="amber" />
                <PlayerStatTile label="Clutches" value={`${career.clutchesWon}/${career.clutchAttempts}`} tone="amber" />
                <PlayerStatTile label="Best Round" value={`${career.bestRoundKills}K`} tone="amber" />
              </div>

              {/* Win rate bar */}
              <div className="rounded-2xl border border-border bg-card/60 p-4">
                <div className="mb-2 flex items-center justify-between text-sm">
                  <span className="text-muted">Series win rate</span>
                  <span className="numbers text-accent">
                    {career.seriesPlayed > 0 ? Math.round((career.wins / career.seriesPlayed) * 100) : 0}%
                    <span className="ml-2 text-muted">{career.wins}W / {career.losses}L</span>
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-surface">
                  <div
                    className="h-full bg-gradient-to-r from-accent to-amber-300"
                    style={{ width: `${career.seriesPlayed > 0 ? (career.wins / career.seriesPlayed) * 100 : 0}%` }}
                  />
                </div>
              </div>

              {/* Teams played for — per-team stats breakdown */}
              <div className="rounded-2xl border border-border bg-card/60 p-4">
                <div className="mb-3 text-xs uppercase tracking-[0.18em] text-muted">
                  Teams represented ({career.teamsCount ?? career.teams.size})
                </div>
                {(career.teamHistory ?? []).length > 1 ? (
                  <div className="overflow-x-auto cs2-scroll">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-[11px] uppercase tracking-wide text-muted">
                          <th className="px-2 py-1.5 font-semibold">Team</th>
                          <th className="px-2 py-1.5 text-center font-semibold">Series</th>
                          <th className="px-2 py-1.5 text-center font-semibold">K</th>
                          <th className="px-2 py-1.5 text-center font-semibold">D</th>
                          <th className="px-2 py-1.5 text-center font-semibold">KD</th>
                          <th className="px-2 py-1.5 text-center font-semibold">ADR</th>
                          <th className="px-2 py-1.5 text-center font-semibold">Rating</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(career.teamHistory ?? []).map((t) => (
                          <tr key={t.teamTag} className="border-t border-border/40">
                            <td className="px-2 py-1.5 font-semibold text-accent">{t.teamTag || "—"}</td>
                            <td className="px-2 py-1.5 text-center numbers text-muted">{t.seriesPlayed}</td>
                            <td className="px-2 py-1.5 text-center numbers text-emerald-300">{t.kills}</td>
                            <td className="px-2 py-1.5 text-center numbers text-red-300/80">{t.deaths}</td>
                            <td className="px-2 py-1.5 text-center numbers">{t.kd?.toFixed(2) ?? "—"}</td>
                            <td className="px-2 py-1.5 text-center numbers">{t.adr ?? "—"}</td>
                            <td className="px-2 py-1.5 text-center numbers font-bold" style={{ color: getRatingColor(t.rating ?? 1) }}>
                              {(t.rating ?? 1).toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {[...career.teams].filter(Boolean).map((t) => (
                      <span key={t} className="rounded-lg border border-border bg-surface px-3 py-1 text-sm text-text">{t}</span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {matches.map(({ entry, player, teamA, teamB, winnerKey }) => {
                const playerWon = player.teamKey === winnerKey;
                const date = entry.matchDate || (entry.date ? entry.date.slice(0, 10) : "");
                return (
                  <div key={entry.id} className="rounded-2xl border border-border bg-card/60 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className={classNames("rounded-md px-2 py-0.5 text-xs font-bold uppercase", playerWon ? "bg-emerald-500/15 text-emerald-300" : "bg-red-500/15 text-red-300")}>
                            {playerWon ? "WIN" : "LOSS"}
                          </span>
                          <span className="font-display text-xl text-text">{teamA.name} vs {teamB.name}</span>
                        </div>
                        <div className="mt-1 text-sm text-muted">
                          {date} · {entry.tournamentName} · {entry.stage} · {entry.eventType}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="numbers text-2xl" style={{ color: getRatingColor(player.rating) }}>
                          {player.rating.toFixed(2)}
                        </div>
                        <div className="text-xs text-muted">rating</div>
                      </div>
                    </div>
                    <div className="mt-3 grid grid-cols-4 gap-2 text-center sm:grid-cols-6 lg:grid-cols-8">
                      <PlayerMiniStat label="K" value={player.kills} tone="emerald" />
                      <PlayerMiniStat label="D" value={player.deaths} tone="red" />
                      <PlayerMiniStat label="A" value={player.assists} />
                      <PlayerMiniStat label="ADR" value={player.adr} />
                      <PlayerMiniStat label="KAST" value={`${player.kastPercent}%`} />
                      <PlayerMiniStat label="HS" value={`${player.hsPercent}%`} />
                      <PlayerMiniStat label="OpK" value={player.openingKills} />
                      <PlayerMiniStat label="Clutch" value={`${player.clutchesWon}/${player.clutchAttempts}`} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function PlayerStatTile({ label, value, tone = "muted" }) {
  const toneClass = {
    emerald: "text-emerald-300",
    red: "text-red-300",
    accent: "text-accent",
    amber: "text-amber-300",
    muted: "text-text",
  }[tone] || "text-text";
  return (
    <div className="rounded-2xl border border-border bg-card/60 p-3 text-center">
      <div className="text-[10px] uppercase tracking-[0.18em] text-muted">{label}</div>
      <div className={classNames("numbers mt-1 text-2xl font-bold", toneClass)}>{value}</div>
    </div>
  );
}

function PlayerMiniStat({ label, value, tone }) {
  const toneClass = tone === "emerald" ? "text-emerald-300" : tone === "red" ? "text-red-300" : "text-text";
  return (
    <div className="rounded-lg border border-border bg-surface/60 px-2 py-1.5">
      <div className="text-[9px] uppercase tracking-wider text-muted">{label}</div>
      <div className={classNames("numbers text-sm font-semibold", toneClass)}>{value}</div>
    </div>
  );
}


// match-desk integration complete
