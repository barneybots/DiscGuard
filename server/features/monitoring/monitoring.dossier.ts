import fs from 'fs'
import path from 'path'
import { config } from '../../config'
import { logger } from '../../core/logger'
import { monitoringStorage } from '../../services/monitoring-storage.service'
import type { CallSession, MediaItem, MonitoredMessage, MonitoringDossierResult } from '../../../src/types/monitoring'

/** Arquivos acima disso não são copiados para a pasta do dossiê — ficam só com o link original. */
const MAX_MEDIA_COPY_BYTES = 250 * 1024 * 1024

function toMs(iso?: string | null): number {
  if (!iso) return 0
  const t = new Date(iso).getTime()
  return Number.isFinite(t) ? t : 0
}

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function safeSegment(s: string): string {
  return s.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 60) || 'usuario'
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function dayKey(iso?: string | null): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

function dayLabel(key: string): string {
  const [y, m, d] = key.split('-').map(Number)
  if (!y || !m || !d) return key
  return new Date(y, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })
}

function dt(iso?: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function hora(iso?: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

function fmtDur(ms: number): string {
  if (!ms || ms < 0) return '0s'
  const total = Math.floor(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m ${s}s`
  return `${s}s`
}

function fmtBytes(n: number): string {
  if (!n || n < 0) return '0 B'
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`
}

const CSS = `
:root { --ink:#111827; --muted:#6b7280; --line:#e5e7eb; --soft:#f9fafb; --paper:#ffffff; --accent:#4338ca; --danger:#b91c1c; --warn:#92400e; --ok:#166534; }
* { box-sizing: border-box; }
html { background:#eef0f4; }
body { margin:0; color:var(--ink); background:#eef0f4; font-family:"Segoe UI",system-ui,-apple-system,Roboto,sans-serif; font-size:14px; line-height:1.5; }
.pagina { max-width: 1020px; margin: 0 auto; padding: 28px 18px 64px; }
a { color: var(--accent); }
.capa { display:flex; gap:20px; align-items:center; padding:26px 28px; border-radius:16px; background:linear-gradient(135deg,#0f172a,#1e293b); color:#fff; }
.capa .foto { width:88px; height:88px; border-radius:20px; object-fit:cover; flex:none; background:#334155; display:flex; align-items:center; justify-content:center; font-size:34px; font-weight:700; overflow:hidden; }
.capa .foto img { width:100%; height:100%; object-fit:cover; }
.capa h1 { margin:0 0 2px; font-size:26px; line-height:1.15; letter-spacing:-.01em; }
.capa .apelido { color:#cbd5e1; font-size:14px; }
.capa .id { font-family:Consolas,monospace; color:#94a3b8; font-size:12px; margin-top:4px; }
.capa .meta { margin-left:auto; text-align:right; font-size:12px; color:#cbd5e1; }
.capa .meta strong { color:#fff; display:block; font-size:13px; }
.secao { background:var(--paper); border:1px solid var(--line); border-radius:14px; padding:22px 24px; margin-top:18px; }
.secao > h2 { margin:0 0 4px; font-size:17px; display:flex; align-items:center; gap:8px; }
.secao > h2 small { font-weight:400; color:var(--muted); font-size:12px; }
.secao > p.intro { margin:0 0 14px; color:var(--muted); font-size:12.5px; }
.cards { display:grid; grid-template-columns:repeat(auto-fit,minmax(140px,1fr)); gap:10px; }
.card { background:var(--soft); border:1px solid var(--line); border-radius:11px; padding:12px 14px; }
.card b { display:block; font-size:21px; line-height:1.2; }
.card span { color:var(--muted); font-size:11px; text-transform:uppercase; letter-spacing:.04em; }
.card.destaque b { color:var(--danger); }
.info { display:grid; grid-template-columns:repeat(auto-fit,minmax(260px,1fr)); gap:4px 24px; margin-top:16px; font-size:13px; }
.info div { display:flex; justify-content:space-between; gap:12px; border-bottom:1px dashed var(--line); padding:6px 0; }
.info span:first-child { color:var(--muted); }
.info span:last-child { text-align:right; }
.subtitulo { font-size:11.5px; text-transform:uppercase; letter-spacing:.05em; color:var(--muted); margin:0 0 8px; }
table { width:100%; border-collapse:collapse; font-size:12.5px; }
th { text-align:left; color:var(--muted); font-weight:600; font-size:11px; text-transform:uppercase; letter-spacing:.04em; padding:7px 8px; border-bottom:1px solid var(--line); }
td { padding:8px; border-bottom:1px solid var(--line); vertical-align:top; }
tr:last-child td { border-bottom:none; }
.nowrap { white-space:nowrap; }
.mudo { color:var(--muted); }
details summary { cursor:pointer; color:var(--accent); }
ul.participantes { margin:6px 0 0; padding-left:16px; }
ul.participantes li { margin:3px 0; }
ul.participantes span { color:var(--muted); font-size:11.5px; }
.ferramentas { display:flex; flex-wrap:wrap; gap:10px; align-items:center; margin:4px 0 16px; }
.ferramentas input[type=search] { flex:1; min-width:220px; height:36px; padding:0 12px; border:1px solid var(--line); border-radius:9px; font-size:13px; outline:none; }
.ferramentas label { display:flex; align-items:center; gap:5px; font-size:12.5px; color:var(--muted); }
.dia { margin:18px 0 8px; font-size:13px; color:var(--ink); border-bottom:2px solid var(--ink); padding-bottom:4px; }
.dia small { color:var(--muted); font-weight:400; margin-left:6px; }
.msg { padding:9px 12px; border:1px solid var(--line); border-left:3px solid #cbd5e1; border-radius:8px; margin-bottom:7px; background:#fff; }
.msg.apagada { border-left-color:var(--danger); background:#fef2f2; }
.msg-topo { display:flex; flex-wrap:wrap; align-items:center; gap:8px; font-size:11.5px; color:var(--muted); margin-bottom:3px; }
.msg-topo time { font-family:Consolas,monospace; color:var(--ink); }
.msg-topo .canal { font-weight:600; color:var(--ink); }
.msg-texto { font-size:13.5px; word-break:break-word; white-space:normal; }
.msg-texto .voz, .msg-texto .vazio-txt { color:var(--muted); }
.msg-original { margin-top:5px; padding:5px 8px; border-radius:6px; background:var(--soft); border:1px dashed var(--line); font-size:12px; color:var(--muted); }
.anexos { margin-top:5px; display:flex; flex-wrap:wrap; gap:6px; }
.anexo { font-size:11.5px; background:var(--soft); border:1px solid var(--line); border-radius:6px; padding:2px 7px; text-decoration:none; }
.tag { display:inline-block; font-size:10.5px; font-weight:600; border-radius:999px; padding:1px 7px; background:#e0e7ff; color:var(--accent); }
.tag-apagada { background:#fee2e2; color:var(--danger); }
.tag-editada { background:#fef3c7; color:var(--warn); }
.tag-mencao { background:#dcfce7; color:var(--ok); }
.grade-midia { display:grid; grid-template-columns:repeat(auto-fill,minmax(220px,1fr)); gap:12px; }
.midia { margin:0; border:1px solid var(--line); border-radius:11px; overflow:hidden; background:var(--soft); display:flex; flex-direction:column; }
.midia img, .midia video { width:100%; max-height:240px; object-fit:cover; display:block; background:#000; }
.midia audio { width:100%; padding:10px; }
.midia .doc { padding:22px 12px; font-weight:600; display:block; text-decoration:none; background:#fff; }
.midia figcaption { padding:9px 11px 11px; display:flex; flex-direction:column; gap:2px; font-size:11.5px; }
.midia figcaption strong { font-size:12px; word-break:break-all; }
.midia figcaption span { color:var(--muted); }
.vazia { color:var(--muted); font-size:13px; padding:8px 0; }
.dupla { display:grid; grid-template-columns:1fr 1fr; gap:22px; }
.rodape { text-align:center; color:var(--muted); font-size:11.5px; margin-top:20px; }
@media (max-width: 720px) {
  .capa { flex-direction:column; text-align:center; }
  .capa .meta { margin-left:0; text-align:center; }
  .dupla { grid-template-columns:1fr; }
}
@media print {
  html, body { background:#fff; }
  .pagina { max-width:none; padding:0; }
  .ferramentas { display:none; }
  .secao { border:none; padding:14px 0; }
  .msg, .midia, tr, .card { break-inside:avoid; }
}
`

const FILTRO_JS = `<script>
(function () {
  var busca = document.getElementById('busca');
  if (!busca) return;
  var soApagadas = document.getElementById('soApagadas');
  var soMencoes = document.getElementById('soMencoes');
  var itens = Array.prototype.slice.call(document.querySelectorAll('.msg'));
  var grupos = Array.prototype.slice.call(document.querySelectorAll('.grupo-dia'));
  var vazio = document.getElementById('semMsg');
  function aplicar() {
    var q = (busca.value || '').toLowerCase().trim();
    var visiveis = 0;
    for (var i = 0; i < itens.length; i++) {
      var el = itens[i];
      var txt = el.getAttribute('data-texto') || '';
      var ok = (!q || txt.indexOf(q) !== -1)
        && (!soApagadas.checked || el.getAttribute('data-deleted') === '1')
        && (!soMencoes.checked || el.getAttribute('data-mention') === '1');
      el.hidden = !ok;
      if (ok) visiveis++;
    }
    for (var g = 0; g < grupos.length; g++) {
      var filhos = grupos[g].querySelectorAll('.msg');
      var algum = false;
      for (var j = 0; j < filhos.length; j++) { if (!filhos[j].hidden) { algum = true; break; } }
      grupos[g].hidden = !algum;
    }
    if (vazio) vazio.hidden = visiveis > 0;
  }
  busca.addEventListener('input', aplicar);
  soApagadas.addEventListener('change', aplicar);
  soMencoes.addEventListener('change', aplicar);
})();
</script>`

/**
 * Monta o dossiê de um usuário monitorado: uma pasta com relatório HTML
 * (abre em qualquer navegador, pronto para imprimir/PDF), dados.json com
 * tudo em formato bruto e a subpasta midia/ com as mídias baixadas.
 */
export async function gerarDossie(userId: string, opts?: { targetDir?: string }): Promise<MonitoringDossierResult> {
  const user = monitoringStorage.getUserByUserId(userId)
  if (!user) throw Object.assign(new Error('Este usuário não está na lista de monitorados'), { statusCode: 404 })

  const sessions = monitoringStorage.getUserSessions(userId, 100000)
    .slice()
    .sort((a, b) => toMs(a.startedAt) - toMs(b.startedAt))

  const unicos = new Map<string, MonitoredMessage>()
  for (const m of monitoringStorage.getUserMessages(userId, undefined, 200000)) unicos.set(m.id, m)
  const messages = Array.from(unicos.values()).sort((a, b) => toMs(a.timestamp) - toMs(b.timestamp))

  const media = monitoringStorage.getUserMedia(userId, undefined, 100000)
    .slice()
    .sort((a, b) => toMs(a.timestamp) - toMs(b.timestamp))

  const displayName = user.globalName || user.username || `Usuário ${user.userId}`

  const generatedAt = new Date()
  const stamp = `${generatedAt.getFullYear()}-${pad2(generatedAt.getMonth() + 1)}-${pad2(generatedAt.getDate())} ${pad2(generatedAt.getHours())}h${pad2(generatedAt.getMinutes())}`
  const baseDir = opts?.targetDir?.trim()
    ? path.resolve(opts.targetDir.trim())
    : path.join(config.storage.dataPath, 'dossies')
  try {
    fs.mkdirSync(baseDir, { recursive: true })
  } catch (err: any) {
    throw Object.assign(new Error(`Não foi possível usar a pasta de destino: ${err?.message || err}`), { statusCode: 400 })
  }

  const folderBase = `Dossie - ${safeSegment(displayName)} (${user.userId}) - ${stamp}`
  let folder = path.join(baseDir, folderBase)
  let sufixo = 2
  while (fs.existsSync(folder)) folder = path.join(baseDir, `${folderBase} (${sufixo++})`)
  fs.mkdirSync(folder, { recursive: true })

  // ---- mídia: copia para a pasta do dossiê o que ainda existe em disco ----
  const mediaDir = path.join(folder, 'midia')
  const mediaLinks = new Map<string, string | null>()
  let mediaCopied = 0
  let mediaExternal = 0
  for (const item of media) {
    const local = item.attachment?.localPath
    let rel: string | null = null
    if (local) {
      const src = monitoringStorage.getMediaFilePath(userId, path.basename(local))
      if (src) {
        try {
          const st = fs.statSync(src)
          if (st.size <= MAX_MEDIA_COPY_BYTES) {
            if (!fs.existsSync(mediaDir)) fs.mkdirSync(mediaDir, { recursive: true })
            const fname = path.basename(src)
            fs.copyFileSync(src, path.join(mediaDir, fname))
            rel = `midia/${fname}`
            mediaCopied++
          } else {
            mediaExternal++
          }
        } catch {
          mediaExternal++
        }
      } else {
        mediaExternal++
      }
    } else {
      mediaExternal++
    }
    mediaLinks.set(item.id, rel)
  }

  // ---- números ----
  const msgsProprias = messages.filter(m => m.eventType === 'create' && !m.isMention).length
  const deletedCount = messages.filter(m => m.deleted).length
  const mentionCount = messages.filter(m => m.isMention).length
  const editCount = messages.filter(m => m.eventType === 'edit').length

  const pessoas = new Map<string, { nome: string; tempo: number; encontros: number }>()
  let callTimeMs = 0
  for (const s of sessions) {
    callTimeMs += s.active ? Math.max(s.totalDuration || 0, Date.now() - toMs(s.startedAt)) : (s.totalDuration || 0)
    for (const p of s.participants || []) {
      if (p.userId === userId) continue
      const cur = pessoas.get(p.userId) || { nome: p.globalName || p.username || p.userId, tempo: 0, encontros: 0 }
      cur.tempo += p.totalTime || 0
      cur.encontros += 1
      pessoas.set(p.userId, cur)
    }
  }
  const companheirosOrdenados = Array.from(pessoas.entries())
    .map(([id, p]) => ({ userId: id, nome: p.nome, tempo: p.tempo, encontros: p.encontros }))
    .sort((a, b) => b.tempo - a.tempo || b.encontros - a.encontros)

  const porServidor = new Map<string, { id: string; nome: string; msgs: number; callMs: number; sessoes: number }>()
  const registrarServidor = (id?: string, nome?: string) => {
    if (!id) return
    if (!porServidor.has(id)) porServidor.set(id, { id, nome: nome || id, msgs: 0, callMs: 0, sessoes: 0 })
  }
  for (const s of sessions) registrarServidor(s.guildId, s.guildName)
  for (const m of messages) registrarServidor(m.guildId, m.guildName)
  for (const m of messages) if (m.guildId && porServidor.has(m.guildId)) porServidor.get(m.guildId)!.msgs++
  for (const s of sessions) {
    if (s.guildId && porServidor.has(s.guildId)) {
      const e = porServidor.get(s.guildId)!
      e.callMs += s.active ? Math.max(s.totalDuration || 0, Date.now() - toMs(s.startedAt)) : (s.totalDuration || 0)
      e.sessoes++
    }
  }
  const servidoresOrdenados = Array.from(porServidor.values()).sort((a, b) => (b.msgs + b.sessoes) - (a.msgs + a.sessoes))

  const mediaImages = media.filter(m => m.type === 'image').length
  const mediaVideos = media.filter(m => m.type === 'video').length
  const mediaAudios = media.filter(m => m.type === 'audio').length
  const mediaDocuments = media.filter(m => m.type === 'document').length

  const tempos = [
    ...sessions.map(s => toMs(s.startedAt)).filter(Boolean),
    ...messages.map(m => toMs(m.timestamp)).filter(Boolean),
    ...media.map(m => toMs(m.timestamp)).filter(Boolean),
  ]
  const period = {
    from: tempos.length ? new Date(Math.min(...tempos)).toISOString() : null,
    to: tempos.length ? new Date(Math.max(...tempos)).toISOString() : null,
  }

  const counts = {
    messages: msgsProprias,
    deleted: deletedCount,
    mentions: mentionCount,
    edits: editCount,
    sessions: sessions.length,
    callTimeMs,
    participants: pessoas.size,
    servers: porServidor.size,
    media: media.length,
    mediaImages,
    mediaVideos,
    mediaAudios,
    mediaDocuments,
    mediaCopied,
    mediaExternal,
  }

  const dias = new Map<string, { msgs: number; apagadas: number; mencoes: number; callMs: number }>()
  const diaDe = (iso: string | undefined, mapa: typeof dias) => {
    const k = dayKey(iso)
    if (!k) return null
    if (!mapa.has(k)) mapa.set(k, { msgs: 0, apagadas: 0, mencoes: 0, callMs: 0 })
    return mapa.get(k)!
  }
  for (const m of messages) {
    const e = diaDe(m.timestamp, dias)
    if (!e) continue
    e.msgs++
    if (m.deleted) e.apagadas++
    if (m.isMention) e.mencoes++
  }
  for (const s of sessions) {
    const e = diaDe(s.startedAt, dias)
    if (!e) continue
    e.callMs += s.active ? Math.max(s.totalDuration || 0, Date.now() - toMs(s.startedAt)) : (s.totalDuration || 0)
  }
  const diasOrdenados = Array.from(dias.entries()).sort((a, b) => a[0].localeCompare(b[0]))

  // ---- HTML ----
  const renderMensagem = (m: MonitoredMessage): string => {
    const badges: string[] = []
    if (m.deleted) badges.push(`<span class="tag tag-apagada">apagada${m.deletedAt ? ` em ${esc(dt(m.deletedAt))}` : ''}</span>`)
    if (m.eventType === 'edit' || m.editedAt) badges.push('<span class="tag tag-editada">editada</span>')
    if (m.isMention) badges.push(`<span class="tag tag-mencao">${m.mentionedByUsername ? `menção de ${esc(m.mentionedByUsername)}` : 'menção'}</span>`)
    const atts = (m.attachments || [])
      .map(a => `<a class="anexo" href="${esc(a.url)}" target="_blank" rel="noreferrer">${esc(a.filename)} · ${esc(fmtBytes(a.size))}</a>`)
      .join('')
    const texto = m.content
      ? esc(m.content).replace(/\n/g, '<br>')
      : (m.isVoiceMessage ? '<em class="voz">mensagem de voz</em>' : '<em class="vazio-txt">sem texto</em>')
    const original = m.originalContent
      ? `<div class="msg-original">Antes: ${esc(m.originalContent).replace(/\n/g, '<br>')}</div>`
      : ''
    const busca = `${m.content || ''} ${m.channelName || ''} ${m.guildName || ''}`.toLowerCase().slice(0, 800)
    return `<article class="msg${m.deleted ? ' apagada' : ''}" data-deleted="${m.deleted ? '1' : '0'}" data-mention="${m.isMention ? '1' : '0'}" data-texto="${esc(busca)}">
      <div class="msg-topo"><time>${esc(hora(m.timestamp))}</time><span class="canal">#${esc(m.channelName || 'canal')}</span><span class="servidor">${esc(m.guildName || 'DM')}</span>${badges.join('')}</div>
      <div class="msg-texto">${texto}</div>
      ${original}
      ${atts ? `<div class="anexos">${atts}</div>` : ''}
    </article>`
  }

  const renderSessao = (s: CallSession): string => {
    const parts = (s.participants || []).filter(p => p.userId !== userId)
    const partHtml = parts.length === 0
      ? '<span class="mudo">sozinho</span>'
      : `<details><summary>${parts.length} pessoa${parts.length > 1 ? 's' : ''}</summary><ul class="participantes">${parts
          .map(p => `<li><strong>${esc(p.globalName || p.username || p.userId)}</strong> <span>${esc(fmtDur(p.totalTime || 0))}</span></li>`)
          .join('')}</ul></details>`
    const duracao = s.active
      ? `${esc(fmtDur(Math.max(s.totalDuration || 0, Date.now() - toMs(s.startedAt))))} <span class="tag">em andamento</span>`
      : esc(fmtDur(s.totalDuration || 0))
    return `<tr>
      <td>${esc(dt(s.startedAt))}</td>
      <td>${s.endedAt ? esc(dt(s.endedAt)) : '—'}</td>
      <td class="nowrap"><strong>${duracao}</strong></td>
      <td>${esc(s.guildName || '—')}</td>
      <td>${esc(s.channelName || '—')}</td>
      <td>${partHtml}</td>
    </tr>`
  }

  const renderMidia = (item: MediaItem): string => {
    const rel = mediaLinks.get(item.id) || null
    const url = item.attachment?.url || ''
    const src = rel ? rel.split('/').map(encodeURIComponent).join('/') : url
    let corpo: string
    if (item.type === 'image') {
      corpo = `<a href="${esc(src)}" target="_blank" rel="noreferrer"><img loading="lazy" src="${esc(src)}" alt="${esc(item.attachment?.filename || 'imagem')}"></a>`
    } else if (item.type === 'video') {
      corpo = `<video controls preload="metadata" src="${esc(src)}"></video>`
    } else if (item.type === 'audio') {
      corpo = `<audio controls preload="none" src="${esc(src)}"></audio>`
    } else {
      corpo = `<a class="doc" href="${esc(src)}" target="_blank" rel="noreferrer">${esc(item.attachment?.filename || 'arquivo')}</a>`
    }
    return `<figure class="midia">
      ${corpo}
      <figcaption>
        <strong>${esc(item.attachment?.filename || 'arquivo')}</strong>
        <span>${esc(dt(item.timestamp))} · #${esc(item.channelName || 'canal')} · ${esc(item.guildName || 'DM')}</span>
        <span>${rel ? 'salva na pasta midia/' : 'não copiada (tamanho ou ausente) — use o link original'}${url ? ` · <a href="${esc(url)}" target="_blank" rel="noreferrer">link original</a>` : ''}</span>
      </figcaption>
    </figure>`
  }

  const p: string[] = []
  p.push('<!DOCTYPE html>')
  p.push('<html lang="pt-BR">')
  p.push('<head>')
  p.push('<meta charset="utf-8">')
  p.push('<meta name="viewport" content="width=device-width, initial-scale=1">')
  p.push(`<title>Dossiê — ${esc(displayName)}</title>`)
  p.push(`<style>${CSS}</style>`)
  p.push('</head>')
  p.push('<body>')
  p.push('<div class="pagina">')

  // capa
  const foto = user.avatarUrl
    ? `<div class="foto"><img src="${esc(user.avatarUrl)}" alt=""></div>`
    : `<div class="foto">${esc(displayName.charAt(0).toUpperCase())}</div>`
  p.push('<header class="capa">')
  p.push(foto)
  p.push('<div>')
  p.push(`<h1>${esc(displayName)}</h1>`)
  p.push(`<div class="apelido">@${esc(user.username || 'desconhecido')}${user.globalName && user.globalName !== user.username ? ` · ${esc(user.globalName)}` : ''}</div>`)
  p.push(`<div class="id">ID ${esc(user.userId)}</div>`)
  p.push('</div>')
  p.push(`<div class="meta"><strong>Dossiê</strong>gerado em ${esc(dt(generatedAt.toISOString()))}</div>`)
  p.push('</header>')

  // resumo
  const cards: Array<{ rotulo: string; valor: string; classe?: string }> = [
    { rotulo: 'Mensagens', valor: String(counts.messages) },
    { rotulo: 'Apagadas', valor: String(counts.deleted), classe: counts.deleted ? 'destaque' : undefined },
    { rotulo: 'Menções recebidas', valor: String(counts.mentions) },
    { rotulo: 'Edições', valor: String(counts.edits) },
    { rotulo: 'Sessões de call', valor: String(counts.sessions) },
    { rotulo: 'Tempo em call', valor: fmtDur(counts.callTimeMs) },
    { rotulo: 'Companheiros de call', valor: String(counts.participants) },
    { rotulo: 'Mídias', valor: String(counts.media) },
    { rotulo: 'Servidores', valor: String(counts.servers) },
  ]
  const infoLinhas: Array<[string, string]> = [
    ['Monitorado desde', dt(user.addedAt)],
    ['Última atividade registrada', dt(user.lastSeen)],
    ['Período coberto', period.from ? `${dt(period.from)} → ${dt(period.to)}` : 'sem registros'],
    ['Dossiê gerado em', dt(generatedAt.toISOString())],
  ]
  p.push('<section class="secao">')
  p.push('<h2>Resumo</h2>')
  p.push(`<p class="intro">Tudo o que o radar registrou sobre ${esc(displayName)} até o momento da exportação.</p>`)
  p.push('<div class="cards">')
  for (const c of cards) p.push(`<div class="card${c.classe ? ` ${c.classe}` : ''}"><b>${esc(c.valor)}</b><span>${esc(c.rotulo)}</span></div>`)
  p.push('</div>')
  p.push('<div class="info">')
  for (const [k, v] of infoLinhas) p.push(`<div><span>${esc(k)}</span><span>${esc(v)}</span></div>`)
  p.push('</div>')
  p.push('</section>')

  // onde e com quem
  if (servidoresOrdenados.length > 0 || companheirosOrdenados.length > 0) {
    p.push('<section class="secao"><h2>Onde e com quem</h2><div class="dupla">')
    p.push('<div><p class="subtitulo">Servidores</p>')
    if (servidoresOrdenados.length === 0) p.push('<p class="vazia">Nenhum servidor registrado.</p>')
    else {
      p.push('<ul class="participantes">')
      for (const s of servidoresOrdenados.slice(0, 15)) {
        p.push(`<li><strong>${esc(s.nome)}</strong> <span>${s.msgs} msg(s) · ${esc(fmtDur(s.callMs))} em call · ${s.sessoes} sessão(ões)</span></li>`)
      }
      p.push('</ul>')
    }
    p.push('</div><div><p class="subtitulo">Companheiros de call</p>')
    if (companheirosOrdenados.length === 0) p.push('<p class="vazia">Nenhuma call com outras pessoas registrada.</p>')
    else {
      p.push('<ul class="participantes">')
      for (const c of companheirosOrdenados.slice(0, 15)) {
        p.push(`<li><strong>${esc(c.nome)}</strong> <span>${esc(fmtDur(c.tempo))} juntos · ${c.encontros} encontro(s)</span></li>`)
      }
      p.push('</ul>')
    }
    p.push('</div></div></section>')
  }

  // sessões
  p.push('<section class="secao">')
  p.push(`<h2>Sessões de call <small>${sessions.length}</small></h2>`)
  if (sessions.length === 0) p.push('<p class="vazia">Nenhuma sessão de call registrada.</p>')
  else {
    p.push('<table><thead><tr><th>Início</th><th>Fim</th><th>Duração</th><th>Servidor</th><th>Canal</th><th>Participantes</th></tr></thead><tbody>')
    for (const s of sessions) p.push(renderSessao(s))
    p.push('</tbody></table>')
  }
  p.push('</section>')

  // mensagens
  const grupos = new Map<string, MonitoredMessage[]>()
  for (const m of messages) {
    const k = dayKey(m.timestamp) || 'sem-data'
    if (!grupos.has(k)) grupos.set(k, [])
    grupos.get(k)!.push(m)
  }
  const gruposOrdenados = Array.from(grupos.entries()).sort((a, b) => a[0].localeCompare(b[0]))

  p.push('<section class="secao">')
  p.push(`<h2>Mensagens <small>${messages.length} registro(s)</small></h2>`)
  p.push('<p class="intro">Ordem cronológica. As apagadas aparecem destacadas em vermelho com o texto original preservado.</p>')
  if (messages.length === 0) p.push('<p class="vazia">Nenhuma mensagem registrada.</p>')
  else {
    p.push('<div class="ferramentas"><input type="search" id="busca" placeholder="Filtrar por texto, canal ou servidor..." aria-label="Filtrar mensagens">')
    p.push('<label><input type="checkbox" id="soApagadas"> Só apagadas</label>')
    p.push('<label><input type="checkbox" id="soMencoes"> Só menções</label></div>')
    p.push('<p class="vazia" id="semMsg" hidden>Nada encontrado com esse filtro.</p>')
    for (const [k, arr] of gruposOrdenados) {
      p.push(`<section class="grupo-dia"><h3 class="dia">${esc(dayLabel(k))}<small>${arr.length} registro${arr.length > 1 ? 's' : ''}</small></h3>`)
      for (const m of arr) p.push(renderMensagem(m))
      p.push('</section>')
    }
  }
  p.push('</section>')

  // mídias
  p.push('<section class="secao">')
  p.push(`<h2>Mídias <small>${media.length} · ${mediaImages} imagem(ns), ${mediaVideos} vídeo(s), ${mediaAudios} áudio(s), ${mediaDocuments} documento(s)</small></h2>`)
  if (media.length === 0) p.push('<p class="vazia">Nenhuma mídia registrada.</p>')
  else {
    p.push('<p class="intro">As mídias disponíveis em disco foram copiadas para a pasta <strong>midia/</strong> ao lado deste arquivo.</p>')
    p.push('<div class="grade-midia">')
    for (const item of media) p.push(renderMidia(item))
    p.push('</div>')
  }
  p.push('</section>')

  // atividade por dia
  p.push('<section class="secao">')
  p.push('<h2>Atividade por dia</h2>')
  if (diasOrdenados.length === 0) p.push('<p class="vazia">Sem atividade registrada.</p>')
  else {
    p.push('<table><thead><tr><th>Dia</th><th>Mensagens</th><th>Apagadas</th><th>Menções</th><th>Tempo em call</th></tr></thead><tbody>')
    for (const [k, d] of diasOrdenados) {
      p.push(`<tr><td>${esc(dayLabel(k))}</td><td>${d.msgs}</td><td>${d.apagadas}</td><td>${d.mencoes}</td><td class="nowrap">${esc(fmtDur(d.callMs))}</td></tr>`)
    }
    p.push('</tbody></table>')
  }
  p.push('</section>')

  p.push('<p class="rodape">Dossiê gerado pelo DiscGuard · Radar — documento local, feito a partir dos registros salvos neste computador.</p>')
  p.push('</div>')
  p.push(FILTRO_JS)
  p.push('</body>')
  p.push('</html>')

  const file = path.join(folder, 'dossie.html')
  const dataFile = path.join(folder, 'dados.json')
  fs.writeFileSync(file, p.join('\n'), 'utf-8')

  const dados = {
    geradoEm: generatedAt.toISOString(),
    usuario: {
      userId: user.userId,
      nome: displayName,
      username: user.username,
      globalName: user.globalName || null,
      avatarUrl: user.avatarUrl || null,
      monitoradoDesde: user.addedAt,
      ultimaAtividade: user.lastSeen || null,
    },
    periodo: period,
    resumo: counts,
    companheiros: companheirosOrdenados,
    servidores: servidoresOrdenados,
    atividadePorDia: diasOrdenados.map(([data, d]) => ({ data, mensagens: d.msgs, apagadas: d.apagadas, mencoes: d.mencoes, tempoEmCallMs: d.callMs })),
    sessoes: sessions,
    mensagens: messages,
    midias: media.map(item => ({ ...item, arquivoNoDossie: mediaLinks.get(item.id) || null })),
  }
  fs.writeFileSync(dataFile, JSON.stringify(dados, null, 2), 'utf-8')

  logger.success('Monitoring', `Dossiê gerado para ${displayName} (${user.userId}): ${folder}`)

  return {
    folder,
    file,
    dataFile,
    user: { userId: user.userId, name: displayName, username: user.username },
    counts,
    period,
    generatedAt: generatedAt.toISOString(),
  }
}