import { useState, useRef, useCallback, useEffect, useMemo } from "react"

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useWSEvent } from "@/hooks/use-websocket"
import { api } from "@/lib/api-client"
import { Activity, BadgeCheck,  Check, Download, Eye, EyeOff, Globe, Hash, Link2, Loader2, MessageSquare, PieChart, RotateCcw, Save, Server, Smile, Trash2, Users } from "lucide-react"
import { Emblema } from "@/components/hud/emblema"
import { Painel, Confirmar, Ferramenta, Partida, Campo, Opcoes, Opcao, SoltarZip, ComoObterPackage, Numeros, Vazio, Execucao, Abas } from "@/components/hud/kit"
import { Foto, Grafico, Ranking, RankingBusca,   type ItemRanking } from "@/components/hud/monitor"

import type { PackageStats, KV, TopEntry, CustomEmojiStat, WordPlace, SavedAnalysisMeta } from "@/types/package-analytics"

type Phase = "idle" | "analyzing" | "done" | "error"
interface PkgProgress { taskId: string; tool: string; progress: number; total: number; message: string; phase?: string; messagesParsed?: number; eventsParsed?: number }

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]
const WEEKDAYS_FULL = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"]
const MONTHS_ABBR = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]
/** "2020-12" → "dez. 2020" (full) ou "dez/20" (curto, p/ eixos). */
function fmtMonth(ym: string, full = false): string {
  const [y, mo] = (ym || "").split("-")
  const idx = parseInt(mo, 10) - 1
  if (!y || isNaN(idx) || idx < 0 || idx > 11) return ym
  return full ? `${MONTHS_ABBR[idx]}. ${y}` : `${MONTHS_ABBR[idx]}/${y.slice(2)}`
}
const LS_TOKEN = "pkg_bot_token"
const LS_LAST_TASK = "pkg_last_task"

const fmt = (n: number | null | undefined) => (n ?? 0).toLocaleString("pt-BR")
function fmtDate(iso: string | null): string { if (!iso) return "—"; try { return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" }) } catch { return "—" } }
function fmtMoney(value: number, currency: string): string {
  try {
    return value.toLocaleString("pt-BR", { style: "currency", currency })
  } catch {
    const code = (currency || "").replace(/_/g, " ").toUpperCase()
    return `${value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${code}`.trim()
  }
}
function fmtBirthday(v: string | null): string | null {
  if (!v) return null
  let y: number, mo: number, d: number
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(v.trim())
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3] }
  else { const dt = new Date(v); if (isNaN(dt.getTime())) return null; y = dt.getFullYear(); mo = dt.getMonth() + 1; d = dt.getDate() }
  if (y < 1920 || y > new Date().getFullYear()) return null
  return new Date(y, mo - 1, d).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" })
}
function humanDuration(days: number | null): string { if (!days) return "—"; const y = Math.floor(days / 365); const mo = Math.floor((days % 365) / 30); if (y > 0) return `${y} ano${y > 1 ? "s" : ""}${mo > 0 ? ` e ${mo} m` : ""}`; return `${days} dias` }
function humanMinutes(min: number): string { if (min < 60) return `${min}min`; const h = Math.floor(min / 60); if (h < 24) return `${h}h`; return `${Math.floor(h / 24)}d ${h % 24}h` }
function emojiUrl(e: CustomEmojiStat): string { return `https://cdn.discordapp.com/emojis/${e.id}.webp?size=48&animated=true` }
function notify(title: string, body: string) { try { window.electronAPI?.notification.show({ title, body }) } catch {} }

const LOCALE_INFO: Record<string, { name: string; cc: string }> = {
  "en-us": { name: "Inglês (EUA)", cc: "us" }, "en-gb": { name: "Inglês (Reino Unido)", cc: "gb" },
  "pt-br": { name: "Português (Brasil)", cc: "br" }, "pt-pt": { name: "Português (Portugal)", cc: "pt" },
  "es-es": { name: "Espanhol", cc: "es" }, "es-419": { name: "Espanhol (América Latina)", cc: "mx" },
  "fr": { name: "Francês", cc: "fr" }, "de": { name: "Alemão", cc: "de" }, "it": { name: "Italiano", cc: "it" },
  "ja": { name: "Japonês", cc: "jp" }, "ko": { name: "Coreano", cc: "kr" },
  "zh-cn": { name: "Chinês (Simplificado)", cc: "cn" }, "zh-tw": { name: "Chinês (Tradicional)", cc: "tw" },
  "ru": { name: "Russo", cc: "ru" }, "nl": { name: "Holandês", cc: "nl" }, "pl": { name: "Polonês", cc: "pl" },
  "tr": { name: "Turco", cc: "tr" }, "vi": { name: "Vietnamita", cc: "vn" }, "th": { name: "Tailandês", cc: "th" },
  "uk": { name: "Ucraniano", cc: "ua" }, "hi": { name: "Hindi", cc: "in" }, "ar": { name: "Árabe", cc: "sa" },
  "cs": { name: "Tcheco", cc: "cz" }, "da": { name: "Dinamarquês", cc: "dk" }, "fi": { name: "Finlandês", cc: "fi" },
  "el": { name: "Grego", cc: "gr" }, "hu": { name: "Húngaro", cc: "hu" }, "no": { name: "Norueguês", cc: "no" },
  "ro": { name: "Romeno", cc: "ro" }, "sv-se": { name: "Sueco", cc: "se" }, "bg": { name: "Búlgaro", cc: "bg" },
  "hr": { name: "Croata", cc: "hr" }, "lt": { name: "Lituano", cc: "lt" }, "id": { name: "Indonésio", cc: "id" },
}
function localeInfo(code: string): { name: string; cc: string } {
  const k = code.toLowerCase()
  if (LOCALE_INFO[k]) return LOCALE_INFO[k]
  const base = k.split(/[-_]/)[0]
  if (LOCALE_INFO[base]) return LOCALE_INFO[base]
  const found = Object.entries(LOCALE_INFO).find(([key]) => key.startsWith(base))
  return found ? found[1] : { name: code, cc: "" }
}

const COUNTRY_NAMES: Record<string, string> = {
  br: "Brasil", us: "Estados Unidos", pt: "Portugal", gb: "Reino Unido", de: "Alemanha", fr: "França",
  es: "Espanha", it: "Itália", nl: "Holanda", ca: "Canadá", au: "Austrália", jp: "Japão", kr: "Coreia do Sul",
  cn: "China", ru: "Rússia", mx: "México", ar: "Argentina", cl: "Chile", co: "Colômbia", pe: "Peru",
  in: "Índia", id: "Indonésia", tr: "Turquia", pl: "Polônia", se: "Suécia", no: "Noruega", fi: "Finlândia",
  dk: "Dinamarca", ie: "Irlanda", be: "Bélgica", ch: "Suíça", at: "Áustria", cz: "Tchéquia", ua: "Ucrânia",
  gr: "Grécia", ro: "Romênia", hu: "Hungria", pk: "Paquistão", ph: "Filipinas", vn: "Vietnã", th: "Tailândia",
  za: "África do Sul", nz: "Nova Zelândia", sg: "Singapura", ae: "Emirados Árabes", sa: "Arábia Saudita",
}
function countryName(code: string): string { return COUNTRY_NAMES[code.toLowerCase()] || code.toUpperCase() }

const OS_LABELS: Record<string, string> = {
  windows: "Windows", win32: "Windows", "windows 10": "Windows", "windows 11": "Windows",
  android: "Android", ios: "iOS", iphone: "iOS", ipados: "iPadOS",
  linux: "Linux", macos: "macOS", "mac os x": "macOS", darwin: "macOS", osx: "macOS",
  other: "Outro", unknown: "Desconhecido", "": "Desconhecido",
}
const BROWSER_LABELS: Record<string, string> = {
  "discord client": "App para computador", "discord desktop": "App para computador",
  "used desktop client": "App para computador", "desktop client": "App para computador",
  "discord android": "App no Android", "discord ios": "App no iPhone",
  "used mobile client": "App no celular", "mobile client": "App no celular",
  "discord embedded": "App integrado", "android chrome": "Chrome (Android)",
  chrome: "Chrome", firefox: "Firefox", safari: "Safari", edge: "Microsoft Edge", opera: "Opera",
  "discord.js": "Bot (discord.js)", "discord.py": "Bot (discord.py)", eris: "Bot (Eris)",
  other: "Outro", unknown: "Desconhecido", "": "Desconhecido",
}
function osLabel(v: string): string { return OS_LABELS[(v || "").toLowerCase().trim()] || v }
function browserLabel(v: string): string { return BROWSER_LABELS[(v || "").toLowerCase().trim()] || v }
function relabelKV(data: KV[], fn: (k: string) => string): KV[] {
  const m = new Map<string, number>()
  for (const d of data) { const k = fn(d.key); m.set(k, (m.get(k) || 0) + d.value) }
  return [...m.entries()].map(([key, value]) => ({ key, value })).sort((a, b) => b.value - a.value)
}


/** valor sensível: borrado com botão de revelar. */
function Secret({ value, mono }: { value: string | null; mono?: boolean }) {
  const [show, setShow] = useState(false)
  if (!value) return <span className="font-medium text-foreground">—</span>
  return (
    <span className="inline-flex items-center gap-2">
      <span className={`font-medium text-foreground transition-all ${mono ? "font-mono text-xs" : ""} ${show ? "" : "select-none blur-[5px]"}`}>{value}</span>
      <button onClick={() => setShow((s) => !s)} className="shrink-0 text-muted-foreground transition-colors hover:text-primary" title={show ? "Ocultar" : "Revelar"}>{show ? <EyeOff size={13} /> : <Eye size={13} />}</button>
    </span>
  )
}

/** bandeira via imagem (emoji de bandeira não renderiza no Windows). */
function Flag({ code, size = 22 }: { code: string; size?: number }) {
  const cc = (code || "").toLowerCase()
  const [err, setErr] = useState(false)
  const h = Math.round(size * 0.72)
  if (!/^[a-z]{2}$/.test(cc)) return <Globe size={14} className="text-muted-foreground/70" />
  if (err) return <span className="inline-flex items-center justify-center rounded-[3px] bg-secondary/60 text-[11px] font-bold text-muted-foreground" style={{ width: size, height: h }}>{cc.toUpperCase()}</span>
  return <img src={`https://flagcdn.com/w40/${cc}.png`} srcSet={`https://flagcdn.com/w80/${cc}.png 2x`} alt={cc.toUpperCase()} width={size} height={h} loading="lazy" className="inline-block rounded-[3px] object-cover ring-1 ring-border/50" style={{ width: size, height: h }} onError={() => setErr(true)} />
}

const brandIcon = (slug: string) => `https://cdn.jsdelivr.net/npm/simple-icons@13/icons/${slug}.svg`

const CONNECTION_SVG: Record<string, string> = {
  roblox: "M5.164 0 .001 18.928 18.836 24 24 5.072 5.164 0Zm9.875 14.309-4.906-1.32 1.32-4.907 4.907 1.32-1.321 4.907z",
}

const CONNECTION_INFO: Record<string, { slug: string; color: string; label: string }> = {
  spotify:         { slug: "spotify",         color: "#1DB954", label: "Spotify" },
  steam:           { slug: "steam",           color: "#1B2838", label: "Steam" },
  twitch:          { slug: "twitch",          color: "#9146FF", label: "Twitch" },
  youtube:         { slug: "youtube",         color: "#FF0000", label: "YouTube" },
  twitter:         { slug: "x",               color: "#000000", label: "X (Twitter)" },
  x:               { slug: "x",               color: "#000000", label: "X (Twitter)" },
  github:          { slug: "github",          color: "#181717", label: "GitHub" },
  reddit:          { slug: "reddit",          color: "#FF4500", label: "Reddit" },
  xbox:            { slug: "xbox",            color: "#107C10", label: "Xbox" },
  playstation:     { slug: "playstation",     color: "#0070D1", label: "PlayStation" },
  battlenet:       { slug: "battledotnet",    color: "#148EFF", label: "Battle.net" },
  epicgames:       { slug: "epicgames",       color: "#2A2A2A", label: "Epic Games" },
  riotgames:       { slug: "riotgames",       color: "#EB0029", label: "Riot Games" },
  leagueoflegends: { slug: "leagueoflegends", color: "#C28F2C", label: "League of Legends" },
  facebook:        { slug: "facebook",        color: "#1877F2", label: "Facebook" },
  instagram:       { slug: "instagram",       color: "#E4405F", label: "Instagram" },
  tiktok:          { slug: "tiktok",          color: "#000000", label: "TikTok" },
  ebay:            { slug: "ebay",            color: "#E53238", label: "eBay" },
  paypal:          { slug: "paypal",          color: "#003087", label: "PayPal" },
  crunchyroll:     { slug: "crunchyroll",     color: "#F47521", label: "Crunchyroll" },
  skype:           { slug: "skype",           color: "#00AFF0", label: "Skype" },
  soundcloud:      { slug: "soundcloud",      color: "#FF5500", label: "SoundCloud" },
  "amazon-music":  { slug: "amazonmusic",     color: "#00A8E1", label: "Amazon Music" },
  roblox:          { slug: "roblox",          color: "#232527", label: "Roblox" },
  bungie:          { slug: "bungie",          color: "#1A1A1A", label: "Bungie.net" },
  samsung:         { slug: "samsung",         color: "#1428A0", label: "Samsung" },
  mastodon:        { slug: "mastodon",        color: "#6364FF", label: "Mastodon" },
  bluesky:         { slug: "bluesky",         color: "#0285FF", label: "Bluesky" },
  domain:          { slug: "",                color: "#4b5563", label: "Site" },
}
function connectionInfo(type: string) { return CONNECTION_INFO[(type || "").toLowerCase()] || null }

function ConnectionCard({ type, name, verified }: { type: string; name: string; verified?: boolean }) {
  const info = connectionInfo(type)
  const [err, setErr] = useState(false)
  const color = info?.color || "var(--primary)"
  const label = info?.label || type
  const inlineSvg = CONNECTION_SVG[(type || "").toLowerCase()]
  const initial = (name || label || "?").charAt(0).toUpperCase()
  return (
    <li>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] shadow-sm ring-1 ring-black/10" style={{ background: color }}>
        {inlineSvg
          ? <svg viewBox="0 0 24 24" width={20} height={20} fill="#fff" role="img" aria-label={label}><path fillRule="evenodd" clipRule="evenodd" d={inlineSvg} /></svg>
          : info?.slug && !err
            ? <img src={brandIcon(info.slug)} alt={label} width={20} height={20} className="h-5 w-5 object-contain" style={{ filter: "brightness(0) invert(1)" }} onError={() => setErr(true)} />
            : info && !info.slug
              ? <Globe size={18} className="text-white" />
              : name
                ? <span className="text-sm font-bold text-white">{initial}</span>
                : <Link2 size={18} className="text-white" />}
      </span>
      <div className="hud-lista-texto">
        <strong>{name || label}{verified && <BadgeCheck size={14} className="ml-1 inline align-[-2px] text-emerald-400" />}</strong>
        <small>{label}</small>
      </div>
    </li>
  )
}

const FLAG_ICONS: Record<string, { file: string; label: string }> = {
  STAFF: { file: "discordstaff.svg", label: "Equipe do Discord" },
  DISCORD_EMPLOYEE: { file: "discordstaff.svg", label: "Equipe do Discord" },
  PARTNER: { file: "discordpartner.svg", label: "Parceiro do Discord" },
  PARTNERED_SERVER_OWNER: { file: "discordpartner.svg", label: "Dono de servidor parceiro" },
  HYPESQUAD: { file: "hypesquadevents.svg", label: "HypeSquad Events" },
  HYPESQUAD_EVENTS: { file: "hypesquadevents.svg", label: "HypeSquad Events" },
  BUG_HUNTER_LEVEL_1: { file: "discordbughunter1.svg", label: "Caçador de Bugs Nível 1" },
  BUG_HUNTER_LEVEL_2: { file: "discordbughunter2.svg", label: "Caçador de Bugs Nível 2" },
  HYPESQUAD_ONLINE_HOUSE_1: { file: "hypesquadbravery.svg", label: "HypeSquad Bravery" },
  HYPESQUAD_ONLINE_HOUSE_2: { file: "hypesquadbrilliance.svg", label: "HypeSquad Brilliance" },
  HYPESQUAD_ONLINE_HOUSE_3: { file: "hypesquadbalance.svg", label: "HypeSquad Balance" },
  PREMIUM_EARLY_SUPPORTER: { file: "discordearlysupporter.svg", label: "Apoiador Inicial" },
  EARLY_SUPPORTER: { file: "discordearlysupporter.svg", label: "Apoiador Inicial" },
  VERIFIED_DEVELOPER: { file: "discordbotdev.svg", label: "Desenvolvedor de Bot Verificado" },
  EARLY_VERIFIED_BOT_DEVELOPER: { file: "discordbotdev.svg", label: "Desenvolvedor de Bot Verificado" },
  VERIFIED_BOT_DEVELOPER: { file: "discordbotdev.svg", label: "Desenvolvedor de Bot Verificado" },
  CERTIFIED_MODERATOR: { file: "discordmod.svg", label: "Moderador Certificado" },
  DISCORD_CERTIFIED_MODERATOR: { file: "discordmod.svg", label: "Moderador Certificado" },
  MODERATOR_PROGRAMS_ALUMNI: { file: "discordmod.svg", label: "Ex-Moderador Certificado" },
  ACTIVE_DEVELOPER: { file: "activedeveloper.svg", label: "Desenvolvedor Ativo" },
  PREMIUM: { file: "discordnitro.svg", label: "Nitro" },
  NITRO: { file: "discordnitro.svg", label: "Nitro" },
}
const FLAG_LABELS: Record<string, string> = {
  SPAMMER: "Marcada como spammer",
  QUARANTINED: "Conta em quarentena",
  MFA_SMS: "2FA por SMS",
  VERIFIED_BOT: "Bot verificado",
  SYSTEM: "Conta de sistema",
  TEAM_USER: "Conta de equipe",
  BOT_HTTP_INTERACTIONS: "Bot (interações HTTP)",
  HAS_UNREAD_URGENT_MESSAGES: "Mensagens urgentes não lidas",
  UNDERAGE_DELETED: "Marcada p/ exclusão (menor de idade)",
  DISABLE_PREMIUM: "Nitro desativado",
}
function prettyFlag(f: string): string {
  return FLAG_LABELS[f.toUpperCase()] || f.replace(/_/g, " ").toLowerCase().replace(/(^|\s)\w/g, (c) => c.toUpperCase())
}
function Selo({ nome, img }: { nome: string; img?: string }) {
  return <li className="hud-selo">{img && <Emblema url={img} />}{nome}</li>
}

/** codepoints de um emoji no formato do emoji-datasource (hex, minúsculo, unido por "-"). */
function emojiCodepoints(str: string): string {
  const cps: string[] = []
  for (const ch of str) { const cp = ch.codePointAt(0); if (cp) cps.push(cp.toString(16)) }
  return cps.join("-")
}
/** emoji estilo Apple (imagem), com fallback pro emoji nativo se a imagem faltar. */
function AppleEmoji({ char, size = 18 }: { char: string; size?: number }) {
  const [err, setErr] = useState(false)
  const cp = useMemo(() => emojiCodepoints(char), [char])
  if (err || !cp) return <span style={{ fontSize: size, lineHeight: 1 }}>{char}</span>
  return <img src={`https://cdn.jsdelivr.net/npm/emoji-datasource-apple@15/img/apple/64/${cp}.png`} alt={char} width={size} height={size} loading="lazy" className="inline-block align-[-0.15em]" style={{ width: size, height: size }} onError={() => setErr(true)} />
}

const EMOJI_SEQ_RE = /\p{RI}\p{RI}|[#*0-9]️⃣|\p{Extended_Pictographic}(?:️|[\u{1F3FB}-\u{1F3FF}])?(?:‍\p{Extended_Pictographic}(?:️|[\u{1F3FB}-\u{1F3FF}])?)*/gu

/** renderiza um texto trocando os emojis unicode por emojis Apple. */
function EmojiText({ text, size = 16, className }: { text: string; size?: number; className?: string }) {
  const parts = useMemo(() => {
    const out: { t: string; emoji: boolean }[] = []
    const re = new RegExp(EMOJI_SEQ_RE)
    let last = 0, m: RegExpExecArray | null
    while ((m = re.exec(text)) !== null) {
      if (m.index > last) out.push({ t: text.slice(last, m.index), emoji: false })
      out.push({ t: m[0], emoji: true })
      last = m.index + m[0].length
    }
    if (last < text.length) out.push({ t: text.slice(last), emoji: false })
    return out
  }, [text])
  return <span className={className}>{parts.map((p, i) => p.emoji ? <AppleEmoji key={i} char={p.t} size={size} /> : <span key={i}>{p.t}</span>)}</span>
}

export default function PaginaAnalisePackage() {
  const [zipPath, setZipPath] = useState("")
  const [phase, setPhase] = useState<Phase>("idle")
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState("")
  const [pct, setPct] = useState(0)
  const [statusMsg, setStatusMsg] = useState("")
  const [phaseLabel, setPhaseLabel] = useState("")
  const [msgsParsed, setMsgsParsed] = useState(0)
  const [eventsParsed, setEventsParsed] = useState(0)
  const [stats, setStats] = useState<PackageStats | null>(null)
  const taskIdRef = useRef<string | null>(null)
  const [botToken, setBotToken] = useState("")
  const [useBotToken, setUseBotToken] = useState(false)
  const [saved, setSaved] = useState<SavedAnalysisMeta[]>([])
  const [savedId, setSavedId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [cancelling, setCancelling] = useState(false)

  useEffect(() => { const s = localStorage.getItem(LS_TOKEN); if (s) { setBotToken(s); setUseBotToken(true) } }, [])

  const loadSavedList = useCallback(async () => {
    try { const res = await api.listarPackagesSalvos<SavedAnalysisMeta[]>(); setSaved((res.data as SavedAnalysisMeta[]) || []) } catch { /* ignore */ }
  }, [])
  useEffect(() => { loadSavedList() }, [loadSavedList])

  const PHASE_LABELS: Record<string, string> = { starting: "Preparando", account: "Lendo conta", servers: "Servidores", messages: "Mensagens", activity: "Atividade", finishing: "Finalizando" }

  useEffect(() => {
    let cancelled = false
    const recover = async () => {
      try {
        const running = await api.getRunningTasks()
        const tasks = (running.data || []) as Array<{ id: string; tool: string; phase?: string; progress: number }>
        const active = tasks.find((t) => t.tool === "package-analytics")
        if (active && !cancelled) { taskIdRef.current = active.id; setPct(active.progress || 0); setPhaseLabel(PHASE_LABELS[active.phase || ""] || "Analisando"); setPhase("analyzing"); return }
      } catch { /* ignore */ }
      const last = localStorage.getItem(LS_LAST_TASK)
      if (last && !cancelled) { try { const res = await api.getPackageResultado<PackageStats>(last); if (res.data && !cancelled) { taskIdRef.current = last; setStats(res.data as PackageStats); setPhase("done") } } catch { /* expirado */ } }
    }
    recover(); return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useWSEvent<PkgProgress>("tool:progress", (data) => {
    if (data.tool !== "package-analytics" || data.taskId !== taskIdRef.current) return
    setPct(data.progress); if (data.message) setStatusMsg(data.message); if (data.phase) setPhaseLabel(PHASE_LABELS[data.phase] || data.phase)
    if (typeof data.messagesParsed === "number") setMsgsParsed(data.messagesParsed); if (typeof data.eventsParsed === "number") setEventsParsed(data.eventsParsed)
    if (phase !== "analyzing") setPhase("analyzing")
  })
  useWSEvent<{ taskId: string; tool: string }>("tool:completed", async (data) => {
    if (data.tool !== "package-analytics" || data.taskId !== taskIdRef.current) return
    try { const res = await api.getPackageResultado<PackageStats>(data.taskId); setStats(res.data as PackageStats); setPhase("done"); notify("DiscGuard", "Análise do package concluída!") }
    catch { setError("Falha ao carregar o resultado da análise"); setPhase("error") }
  })
  useWSEvent<{ taskId: string; tool: string; error: string }>("tool:error", (data) => {
    if (data.tool !== "package-analytics" || data.taskId !== taskIdRef.current) return
    setError(data.error || "Erro desconhecido"); setPhase("error")
  })

  const handleAnalyze = async () => {
    if (!zipPath.trim()) return
    setStarting(true); setError(""); setPct(0); setMsgsParsed(0); setEventsParsed(0); setStatusMsg("Iniciando..."); setPhaseLabel("Preparando")
    if (useBotToken && botToken.trim()) localStorage.setItem(LS_TOKEN, botToken.trim()); else localStorage.removeItem(LS_TOKEN)
    try {
      const res = await api.analisarPackageDados(zipPath.trim(), useBotToken ? botToken.trim() : undefined)
      const tid = (res.data as { taskId: string }).taskId; taskIdRef.current = tid; localStorage.setItem(LS_LAST_TASK, tid); setPhase("analyzing")
    } catch (err) { setError(err instanceof Error ? err.message : "Erro ao iniciar análise"); setPhase("error") } finally { setStarting(false) }
  }
  const reset = () => { setPhase("idle"); setStats(null); setZipPath(""); setError(""); setPct(0); setSavedId(null); taskIdRef.current = null; localStorage.removeItem(LS_LAST_TASK); loadSavedList() }
  const downloadJson = () => { if (!stats) return; const blob = new Blob([JSON.stringify(stats, null, 2)], { type: "application/json" }); const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = `analise-${stats.account.username || "package"}.json`; a.click(); URL.revokeObjectURL(url) }

  const handleCancel = async () => {
    const tid = taskIdRef.current
    setCancelling(true)
    try { if (tid) await api.cancelTask(tid) } catch { /* ignore */ }
    taskIdRef.current = null; localStorage.removeItem(LS_LAST_TASK)
    setPhase("idle"); setPct(0); setMsgsParsed(0); setEventsParsed(0); setStatusMsg(""); setError(""); setCancelling(false)
  }

  const handleSave = async () => {
    if (!taskIdRef.current || !stats) return
    setSaving(true)
    try {
      const res = await api.salvarPackage(taskIdRef.current, stats.account.displayName)
      const meta = res.data as SavedAnalysisMeta
      setSavedId(meta.id); notify("DiscGuard", "Análise salva! Acesse depois sem reanalisar.")
      loadSavedList()
    } catch (err) { notify("DiscGuard", err instanceof Error ? err.message : "Falha ao salvar análise") } finally { setSaving(false) }
  }

  const handleLoadSaved = async (id: string) => {
    setStarting(true); setError("")
    try {
      const res = await api.getPackageSalvo<PackageStats>(id)
      if (res.data) { setStats(res.data as PackageStats); setSavedId(id); taskIdRef.current = null; setPhase("done") }
    } catch { setError("Não foi possível carregar a análise salva") } finally { setStarting(false) }
  }
  const handleDeleteSaved = async (id: string) => {
    try { await api.deletarPackageSalvo(id) } catch { /* ignore */ }
    loadSavedList()
  }

  if (phase === "done" && stats) return <Resultado stats={stats} onReset={reset} onDownload={downloadJson} onSave={handleSave} saving={saving} isSaved={!!savedId} canSave={!savedId && !!taskIdRef.current} />

  if (phase === "analyzing") {
    return (
      <Execucao estado="rodando" icone={PieChart} titulo="Analisando seu package" detalhe={statusMsg || phaseLabel} pct={pct}
        numeros={[
          { rotulo: "Mensagens lidas", valor: msgsParsed },
          { rotulo: "Eventos lidos", valor: eventsParsed },
          { rotulo: "Etapa", valor: phaseLabel || "Preparando" },
        ]}
        onCancelar={cancelling ? undefined : handleCancel}>
        <p className="hud-nota">Pacotes grandes levam alguns minutos. Pode usar outras telas enquanto isso.</p>
      </Execucao>
    )
  }

  return (
    <Ferramenta icone={PieChart} descricao="Transforma o pacote de dados do Discord em gráficos. Tudo é lido neste computador."
      partida={
        <Partida rotulo="Analisar package" rotuloCarregando="Iniciando" semConta icone={PieChart} onIniciar={handleAnalyze} carregando={starting} desativado={!zipPath.trim()} erro={error}
          aviso={!zipPath.trim() ? "Escolha o arquivo ZIP do seu pacote." : undefined} />
      }
      depois={saved.length > 0 && (
        <Painel titulo="Análises salvas">
          <ul className="hud-lista">
            {saved.map((s) => (
              <li key={s.id}>
                <button type="button" className="hud-linha-abrir" onClick={() => handleLoadSaved(s.id)}>
                  <Foto nome={s.displayName || s.name} url={s.avatar} />
                  <span className="hud-lista-texto"><strong>{s.name}</strong><small>@{s.username}, salva em {fmtDate(s.savedAt)}</small></span>
                  <span className="hud-lista-valor">{fmt(s.totalMessages)} mensagens</span>
                </button>
                <Confirmar titulo={`Excluir a análise ${s.name}?`} texto="Ela será apagada deste computador. O pacote original não é alterado." acao="Excluir" onConfirmar={() => handleDeleteSaved(s.id)}><button type="button" className="hud-icone-botao" title="Excluir" aria-label={`Excluir análise ${s.name}`}><Trash2 size={15} /></button></Confirmar>
              </li>
            ))}
          </ul>
        </Painel>
      )}>
      <SoltarZip caminho={zipPath} onChange={(p) => { setZipPath(p); setError("") }} />
      <ComoObterPackage />
      <Opcoes>
        <Opcao titulo="Buscar fotos e nomes" descricao="Usa o token de um bot seu para completar quem aparece nas DMs. Demora mais." ativo={useBotToken} onChange={setUseBotToken} />
      </Opcoes>
      {useBotToken && (
        <Campo rotulo="Token do bot" dica="Fica salvo só neste computador">
          <Input type="password" placeholder="Cole o token do seu bot" aria-label="Token do bot" value={botToken} onChange={(e) => setBotToken(e.target.value)} className="h-11 border-border bg-secondary/40 font-mono text-sm" />
        </Campo>
      )}
    </Ferramenta>
  )
}

type Recorte = "hour" | "weekday" | "month" | "year"

function NoTempo({ byHour, byWeekday, byMonth }: { byHour: number[]; byWeekday: number[]; byMonth: { month: string; count: number }[] }) {
  const [recorte, setRecorte] = useState<Recorte>(byMonth.length > 1 ? "month" : "hour")
  const dados = useMemo(() => {
    if (recorte === "hour") return byHour.map((valor, i) => ({ nome: `${i}h`, valor }))
    if (recorte === "weekday") return byWeekday.map((valor, i) => ({ nome: WEEKDAYS[i], valor }))
    if (recorte === "month") return byMonth.map((b) => ({ nome: fmtMonth(b.month), valor: b.count }))
    const anos = new Map<string, number>()
    for (const b of byMonth) anos.set(b.month.slice(0, 4), (anos.get(b.month.slice(0, 4)) || 0) + b.count)
    return [...anos].sort().map(([nome, valor]) => ({ nome, valor }))
  }, [recorte, byHour, byWeekday, byMonth])
  return (
    <div className="grid gap-4">
      <Abas rotulo="Agrupar por" valor={recorte} onChange={setRecorte} opcoes={[
        { id: "month", titulo: "Mês" }, { id: "year", titulo: "Ano" }, { id: "weekday", titulo: "Dia da semana" }, { id: "hour", titulo: "Hora" },
      ]} />
      <Grafico dados={dados} x="nome" y="valor" rotulo="Mensagens no período" />
      {recorte === "hour" && <p className="hud-nota">Horário UTC, três horas à frente de Brasília.</p>}
    </div>
  )
}

const ranking = (dados: KV[], sufixo = ""): ItemRanking[] => dados.map((d) => ({ id: d.key, nome: d.key, valor: d.value, texto: fmt(d.value) + sufixo }))

/** Cada parte com sua porcentagem do total. */
function partes(dados: KV[]): ItemRanking[] {
  const total = dados.reduce((t, d) => t + d.value, 0) || 1
  return dados.map((d) => ({ id: d.key, nome: d.key, valor: d.value, detalhe: fmt(d.value), texto: `${Math.round((d.value / total) * 100)}%` }))
}

function Emojis({ itens }: { itens: { id: string; nome: string; valor: number; img: React.ReactNode }[] }) {
  const [total, setTotal] = useState(24)
  if (!itens.length) return <Vazio icone={Smile} titulo="Nenhum emoji" />
  return (
    <div className="grid gap-4">
      <ul className="hud-emojis">{itens.slice(0, total).map((e) => <li key={e.id} title={e.nome}>{e.img}<small>{fmt(e.valor)}</small></li>)}</ul>
      {itens.length > total && <Button variant="outline" className="justify-self-center" onClick={() => setTotal((t) => t + 48)}>Mostrar mais, faltam {fmt(itens.length - total)}</Button>}
    </div>
  )
}
const emojisNativos = (dados: KV[]) => dados.map((e) => ({ id: e.key, nome: e.key, valor: e.value, img: <AppleEmoji char={e.key} size={28} /> }))

const Citacao = ({ m }: { m: { length: number; preview: string } }) => (
  <blockquote className="hud-citacao"><EmojiText text={m.preview} size={15} />{m.length > 280 && "…"}</blockquote>
)

function DialogoConversa({ conversa, onFechar }: { conversa: TopEntry | null; onFechar: () => void }) {
  const d = conversa?.detail
  return (
    <Dialog open={!!conversa} onOpenChange={(aberto) => { if (!aberto) onFechar() }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        {conversa && (
          <div className="grid min-w-0 gap-6">
            <div className="hud-pessoa">
              <Foto nome={conversa.name} url={conversa.avatar} tam={48} />
              <div className="hud-lista-texto">
                <DialogTitle>{conversa.name}</DialogTitle>
                <DialogDescription>{d?.firstAt ? `De ${fmtDate(d.firstAt)} a ${fmtDate(d.lastAt)}` : "Suas mensagens nesta conversa"}</DialogDescription>
              </div>
            </div>
            <Numeros itens={[
              { rotulo: "Mensagens", valor: conversa.value },
              { rotulo: "Tamanho médio", valor: d?.avgLength ?? 0, sufixo: " letras" },
              { rotulo: "Links", valor: conversa.metrics?.links ?? 0 },
              { rotulo: "Menções", valor: conversa.metrics?.mentions ?? 0 },
              { rotulo: "Emojis", valor: conversa.metrics?.emojis ?? 0 },
              { rotulo: "Anexos", valor: conversa.metrics?.attachments ?? 0 },
              { rotulo: "Palavrões", valor: conversa.metrics?.curses ?? 0 },
            ]} />
            {d && <>
              <NoTempo byHour={d.byHour} byWeekday={d.byWeekday} byMonth={d.byMonth} />
              {d.longest && d.longest.length > 0 && <section><h3 className="hud-subtitulo">Mensagem mais longa, {fmt(d.longest.length)} caracteres</h3><Citacao m={d.longest} /></section>}
              <section><h3 className="hud-subtitulo">Palavras mais usadas</h3><RankingBusca itens={ranking(d.topWords, "x")} passo={8} /></section>
              <section><h3 className="hud-subtitulo">Emojis mais usados</h3><Emojis itens={emojisNativos(d.topEmojis)} /></section>
            </>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

function DialogoPalavra({ palavra, lugares, onFechar }: { palavra: string | null; lugares: WordPlace[]; onFechar: () => void }) {
  return (
    <Dialog open={!!palavra} onOpenChange={(aberto) => { if (!aberto) onFechar() }}>
      <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-lg">
        <DialogTitle>Onde você escreveu “{palavra}”</DialogTitle>
        <DialogDescription>{fmt(lugares.reduce((t, l) => t + l.value, 0))} vezes em {fmt(lugares.length)} {lugares.length === 1 ? "conversa" : "conversas"}</DialogDescription>
        <Ranking itens={lugares.map((l, i) => ({ id: String(i), nome: l.name, detalhe: l.sub, valor: l.value, texto: `${fmt(l.value)}x`, ...(l.kind === "dm" ? { url: l.avatar } : { icone: l.kind === "channel" ? Hash : Users }) }))} />
      </DialogContent>
    </Dialog>
  )
}

const GRUPOS_ATIVIDADE: { titulo: string; icones: string[] }[] = [
  { titulo: "Voz", icones: ["phone", "phone-call", "phone-off", "mic", "video"] },
  { titulo: "Mensagens e reações", icones: ["send", "heart", "check"] },
  { titulo: "Servidores e canais", icones: ["server", "server-off", "eye", "hash", "plus", "trash"] },
  { titulo: "Sessões", icones: ["power", "activity", "login", "key"] },
  { titulo: "Convites e amizades", icones: ["link", "user-plus", "users"] },
  { titulo: "Uso do app", icones: ["search", "user", "square", "keyboard", "graduation", "gamepad", "terminal", "bell"] },
]

const ABAS = [
  { id: "resumo", titulo: "Resumo", icone: PieChart },
  { id: "mensagens", titulo: "Mensagens", icone: MessageSquare },
  { id: "atividade", titulo: "Atividade", icone: Activity },
  { id: "lugares", titulo: "Lugares", icone: Globe },
  { id: "servidores", titulo: "Servidores", icone: Server },
  { id: "conta", titulo: "Conta", icone: Users },
] as const

function Resultado({ stats, onReset, onDownload, onSave, saving, isSaved, canSave }: { stats: PackageStats; onReset: () => void; onDownload: () => void; onSave: () => void; saving: boolean; isSaved: boolean; canSave: boolean }) {
  const { account: acc, messages: m, activity: act } = stats
  const [aba, setAba] = useState<(typeof ABAS)[number]["id"]>("resumo")
  const [conversa, setConversa] = useState<TopEntry | null>(null)
  const [palavra, setPalavra] = useState<string | null>(null)

  const dias = m.firstMessageAt && m.lastMessageAt ? Math.max(1, Math.round((new Date(m.lastMessageAt).getTime() - new Date(m.firstMessageAt).getTime()) / 86400000)) : null
  const pico = (v: number[]) => v.some((n) => n > 0) ? v.indexOf(Math.max(...v)) : null
  const picoHora = pico(m.byHour)
  const picoDia = pico(m.byWeekday)
  const picoMes = m.byMonth.length ? m.byMonth.reduce((a, b) => (b.count > a.count ? b : a)) : null
  const linhas = (itens: TopEntry[]): ItemRanking[] => itens.map((e) => ({ id: e.id, nome: e.name, url: e.avatar ?? null, valor: e.value, detalhe: e.isBot ? "bot" : e.sub }))
  const canais = (itens: TopEntry[]): ItemRanking[] => itens.map((e) => ({ id: e.id, nome: e.name, icone: Hash, valor: e.value, detalhe: e.sub }))
  const agrupados = new Set(GRUPOS_ATIVIDADE.flatMap((g) => g.icones))
  const grupos = [
    ...GRUPOS_ATIVIDADE.map((g) => ({ titulo: g.titulo, itens: act.stats.filter((s) => g.icones.includes(s.icon)) })),
    { titulo: "Outros", itens: act.stats.filter((s) => !agrupados.has(s.icon)) },
  ].filter((g) => g.itens.length > 0)

  return (
    <div className="hud-tela">
      <DialogoConversa conversa={conversa} onFechar={() => setConversa(null)} />
      <DialogoPalavra palavra={palavra} lugares={palavra ? m.wordPlaces?.[palavra] ?? [] : []} onFechar={() => setPalavra(null)} />

      <Painel className="hud-pessoa-topo">
        <div className="hud-pessoa">
          <Foto nome={acc.displayName} url={acc.avatarDataUri} tam={56} />
          <div className="hud-lista-texto">
            <strong>{acc.displayName}</strong>
            <small>@{acc.username}, conta criada em {fmtDate(acc.createdAt)}</small>
          </div>
          <Button variant="outline" onClick={onDownload}><Download size={15} />JSON</Button>
          {(canSave || isSaved) && <Button variant="outline" onClick={onSave} disabled={saving || isSaved}>{saving ? <Loader2 size={15} className="animate-spin" /> : isSaved ? <Check size={15} /> : <Save size={15} />}{isSaved ? "Salva" : "Salvar"}</Button>}
          <Button onClick={onReset}><RotateCcw size={15} />Nova análise</Button>
        </div>
        <Abas rotulo="Seção" valor={aba} onChange={setAba} opcoes={ABAS} />
      </Painel>

      {aba === "resumo" && <>
        <Painel>
          <Numeros itens={[
            { rotulo: "Mensagens guardadas", valor: m.totalMessages },
            { rotulo: "Enviadas no total", valor: act.messagesSent },
            { rotulo: "Conversas", valor: m.totalChannels },
            { rotulo: "Amigos", valor: acc.friendsCount },
            { rotulo: "Servidores", valor: stats.servers.total },
            { rotulo: "Vezes que abriu o app", valor: act.appOpens },
          ]} />
          <p className="hud-nota mt-4">O total enviado inclui mensagens que você já apagou.</p>
        </Painel>
        <Painel titulo="Suas mensagens no tempo"><NoTempo byHour={m.byHour} byWeekday={m.byWeekday} byMonth={m.byMonth} /></Painel>
        {stats.funFacts.length > 0 && (
          <Painel titulo="Curiosidades"><ul className="hud-curiosidades">{stats.funFacts.map((f, i) => <li key={i}><EmojiText text={f} size={17} /></li>)}</ul></Painel>
        )}
      </>}

      {aba === "mensagens" && <>
        <Painel>
          <Numeros itens={[
            { rotulo: "Mensagens", valor: m.totalMessages },
            dias !== null && { rotulo: "Por dia", valor: Math.round(m.totalMessages / dias) },
            { rotulo: "Tamanho médio", valor: m.avgLength, sufixo: " letras" },
            { rotulo: "Palavras", valor: m.totalWords },
            { rotulo: "Links", valor: m.totalLinks },
            { rotulo: "Menções", valor: m.totalMentions },
            { rotulo: "Anexos", valor: m.totalAttachments },
            { rotulo: "Emojis", valor: m.totalEmojisUsed },
            { rotulo: "Palavrões", valor: m.curseWords },
            picoHora !== null && { rotulo: "Hora mais ativa", valor: `${picoHora}h`, sufixo: " UTC" },
            picoDia !== null && { rotulo: "Dia mais ativo", valor: WEEKDAYS_FULL[picoDia] },
            !!picoMes && { rotulo: "Mês mais ativo", valor: fmtMonth(picoMes.month, true) },
            { rotulo: "Primeira", valor: m.firstMessageAt ? new Date(m.firstMessageAt).toLocaleDateString("pt-BR") : "-" },
            { rotulo: "Última", valor: m.lastMessageAt ? new Date(m.lastMessageAt).toLocaleDateString("pt-BR") : "-" },
          ]} />
        </Painel>
        <Painel titulo="Pessoas com quem mais falou" descricao="Abra uma conversa para ver horários, palavras e emojis">
          <RankingBusca itens={linhas(m.topDMs)} buscar="Buscar pessoa" onAbrir={(id) => setConversa(m.topDMs.find((e) => e.id === id) ?? null)} />
        </Painel>
        <div className="hud-colunas">
          <Painel titulo="Servidores onde mais escreveu"><RankingBusca itens={linhas(m.topGuilds)} buscar="Buscar servidor" /></Painel>
          <Painel titulo="Canais onde mais escreveu"><RankingBusca itens={canais(m.topChannels)} buscar="Buscar canal" onAbrir={(id) => setConversa(m.topChannels.find((e) => e.id === id) ?? null)} /></Painel>
          <Painel titulo="Palavras mais usadas" descricao="Abra uma palavra para ver onde você a escreveu"><RankingBusca itens={ranking(m.topWords, "x")} buscar="Buscar palavra" onAbrir={setPalavra} /></Painel>
          {m.topCurses?.length > 0 && <Painel titulo="Palavrões mais usados"><RankingBusca itens={ranking(m.topCurses, "x")} buscar="Buscar palavrão" /></Painel>}
          <Painel titulo="Emojis favoritos"><Emojis itens={emojisNativos(m.topEmojis)} /></Painel>
          <Painel titulo="Emojis de servidores"><Emojis itens={m.topCustomEmojis.map((e) => ({ id: e.id, nome: `:${e.name}:`, valor: e.value, img: <img src={emojiUrl(e)} alt={e.name} loading="lazy" onError={(ev) => { ev.currentTarget.style.visibility = "hidden" }} /> }))} /></Painel>
        </div>
        {m.longestMessage && <Painel titulo="Mensagem mais longa" descricao={`${fmt(m.longestMessage.length)} caracteres`}><Citacao m={m.longestMessage} /></Painel>}
      </>}

      {(aba === "atividade" || aba === "lugares") && !act.hasData && <Painel><Vazio icone={Activity} titulo="Este pacote não tem dados de atividade">Peça um novo pacote ao Discord com a opção de atividade marcada.</Vazio></Painel>}

      {aba === "atividade" && act.hasData && <>
        {act.byMonth.length > 1 && <Painel titulo="Uso do Discord por mês" descricao="Tudo o que o Discord registrou: cliques, aberturas, calls e mensagens"><Grafico dados={act.byMonth.map((b) => ({ nome: fmtMonth(b.month), valor: b.count }))} x="nome" y="valor" rotulo="Eventos por mês" /></Painel>}
        <div className="hud-colunas">
          {grupos.map((g) => (
            <Painel key={g.titulo} titulo={g.titulo}>
              <dl className="hud-ficha">{g.itens.map((s) => <div key={s.label}><dt>{s.label}</dt><dd>{fmt(s.value)}</dd></div>)}</dl>
            </Painel>
          ))}
          <Painel titulo="Jogos mais jogados">
            <RankingBusca vazio="Nenhum jogo detectado" buscar="Buscar jogo" itens={stats.games.map((g) => ({ id: g.id, nome: /^\d+$/.test(g.name) ? `Aplicativo ${g.id.slice(-6)}` : g.name, url: g.iconUrl, valor: g.totalMinutes, texto: humanMinutes(g.totalMinutes) }))} />
          </Painel>
          {stats.bots.length > 0 && (
            <Painel titulo="Seus aplicativos">
              <ul className="hud-lista">{stats.bots.map((b) => <li key={b.id}><Foto nome={b.name} url={b.iconUrl} /><div className="hud-lista-texto"><strong>{b.name}</strong><small>{b.public ? "Público" : "Privado"}{b.verified && ", verificado"}</small></div></li>)}</ul>
            </Painel>
          )}
        </div>
        <Painel titulo="Tudo o que foi registrado"><RankingBusca itens={act.eventTypes.map((e, i) => ({ id: `${e.key}${i}`, nome: e.phrase ? e.phrase.charAt(0).toUpperCase() + e.phrase.slice(1) : e.key, valor: e.value, texto: `${fmt(e.value)}x` }))} buscar="Buscar ação" passo={12} /></Painel>
      </>}

      {aba === "lugares" && act.hasData && <>
        <Painel>
          <Numeros itens={[{ rotulo: "Logins feitos", valor: act.successfulLogins }, { rotulo: "Tentativas de login", valor: act.attemptedLogins }, { rotulo: "Países", valor: act.topCountries.length }, { rotulo: "Cidades", valor: act.topCities.length }]} />
          <p className="hud-nota mt-4">As listas abaixo contam quanto você usou o Discord em cada lugar ou aparelho, não quantas vezes entrou.</p>
        </Painel>
        <div className="hud-colunas">
          <Painel titulo="Países"><RankingBusca itens={act.topCountries.map((d) => ({ id: d.key, nome: countryName(d.key), marca: <Flag code={d.key} />, valor: d.value }))} buscar="Buscar país" /></Painel>
          <Painel titulo="Cidades"><RankingBusca itens={ranking(act.topCities)} buscar="Buscar cidade" /></Painel>
          <Painel titulo="Sistemas"><RankingBusca itens={partes(relabelKV(act.osBreakdown, osLabel))} /></Painel>
          <Painel titulo="Aplicativos e navegadores"><RankingBusca itens={partes(relabelKV(act.browserBreakdown, browserLabel))} /></Painel>
          <Painel titulo="Idiomas do app"><RankingBusca itens={act.locales.map((d) => { const l = localeInfo(d.key); return { id: d.key, nome: l.name, marca: <Flag code={l.cc} />, valor: d.value } })} /></Painel>
          <Painel titulo="Provedores de internet"><RankingBusca itens={ranking(act.topISPs)} buscar="Buscar provedor" /></Painel>
        </div>
      </>}

      {aba === "servidores" && <>
        <Painel>
          <Numeros itens={[{ rotulo: "Servidores", valor: stats.servers.total }, { rotulo: "Mensagens em servidores", valor: stats.servers.list.reduce((t, s) => t + s.messages, 0) }, { rotulo: "Canais usados", valor: m.totalGuildChannels }]} />
        </Painel>
        <Painel titulo="Todos os servidores"><RankingBusca itens={stats.servers.list.map((s) => ({ id: s.id, nome: s.name, url: null, valor: s.messages, detalhe: `${fmt(s.channels)} canais`, copiar: true }))} passo={18} buscar="Buscar servidor" /></Painel>
      </>}

      {aba === "conta" && <>
        <Painel>
          <Numeros itens={[
            { rotulo: "Amigos", valor: acc.friendsCount },
            { rotulo: "Bloqueados", valor: acc.blockedCount },
            { rotulo: "Pedidos pendentes", valor: acc.pendingCount },
            { rotulo: "Orbs", valor: acc.orbs },
            acc.payments && { rotulo: `Gasto em ${acc.payments.count} compras`, valor: fmtMoney(acc.payments.totalSpent, acc.payments.currency) },
          ]} />
        </Painel>
        <div className="hud-colunas">
          <Painel titulo="Dados da conta" descricao="O que é pessoal fica borrado até você revelar">
            <dl className="hud-ficha">
              <div><dt>E-mail</dt><dd><Secret value={acc.email} /></dd></div>
              <div><dt>Telefone</dt><dd><Secret value={acc.phone} /></dd></div>
              <div><dt>Último IP</dt><dd><Secret value={acc.ip} /></dd></div>
              <div><dt>Nascimento</dt><dd><Secret value={fmtBirthday(acc.dateOfBirth)} /></dd></div>
              {acc.predictedAge && <div><dt>Idade estimada pelo Discord</dt><dd>{acc.predictedAge}</dd></div>}
              <div><dt>E-mail verificado</dt><dd>{acc.verified ? "Sim" : "Não"}</dd></div>
              <div><dt>Nitro</dt><dd>{acc.hasNitro ? (acc.premiumUntil ? `Até ${fmtDate(acc.premiumUntil)}` : "Ativo") : "Não"}</dd></div>
              <div><dt>Tempo de conta</dt><dd>{humanDuration(acc.accountAgeDays)}</dd></div>
              <div><dt>Pedidos de suporte</dt><dd>{fmt(acc.supportTickets)}</dd></div>
            </dl>
          </Painel>
          <Painel titulo="Contas conectadas">
            {acc.connections.length ? <ul className="hud-lista">{acc.connections.map((c, i) => <ConnectionCard key={i} type={c.type} name={c.name} verified={c.verified} />)}</ul> : <Vazio icone={Link2} titulo="Nenhuma conexão" />}
          </Painel>
          {(acc.badges.length > 0 || acc.flags.length > 0) && (
            <Painel titulo="Emblemas e marcações">
              <ul className="hud-etiquetas mt-0">
                {acc.badges.map((b) => <Selo key={b.name} nome={b.name} img={b.url} />)}
                {acc.flags.map((f) => { const ic = FLAG_ICONS[f.toUpperCase()]; return <Selo key={f} nome={ic?.label ?? prettyFlag(f)} img={ic && `/emblemas/${ic.file}`} /> })}
              </ul>
            </Painel>
          )}
        </div>
      </>}
    </div>
  )
}
