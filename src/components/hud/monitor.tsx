import { useState, type ComponentType, type ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  Activity, ArrowRight, BarChart3, Camera, CameraOff, Check, ChevronRight, Copy, FileText, Hash, Mic, MicOff, Monitor, MonitorOff,
  Phone, PhoneOff, Reply, Search, Sticker, Volume2, VolumeX,
} from 'lucide-react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api-client'
import type { CallParticipant, CallSession, MonitoredAttachment, MonitoredMessage, VoiceEvent, VoiceEventType } from '@/types/monitoring'
import { Vazio } from './kit'

/** Peças das telas de Monitoramento e Analytics. */

type Icone = ComponentType<{ size?: number | string; className?: string }>
type Tom = 'info' | 'success' | 'warn' | 'error'

export const EVENTOS: Record<VoiceEventType, { rotulo: string; icone: Icone; tom?: Tom }> = {
  join: { rotulo: 'entrou na call', icone: Phone, tom: 'success' },
  leave: { rotulo: 'saiu da call', icone: PhoneOff, tom: 'error' },
  move: { rotulo: 'mudou de canal', icone: ArrowRight, tom: 'info' },
  camera_on: { rotulo: 'ligou a câmera', icone: Camera, tom: 'info' },
  camera_off: { rotulo: 'desligou a câmera', icone: CameraOff },
  screen_on: { rotulo: 'compartilhou a tela', icone: Monitor, tom: 'info' },
  screen_off: { rotulo: 'parou de compartilhar', icone: MonitorOff },
  mute: { rotulo: 'mutou', icone: MicOff, tom: 'warn' },
  unmute: { rotulo: 'desmutou', icone: Mic },
  deaf: { rotulo: 'ensurdeceu', icone: VolumeX, tom: 'warn' },
  undeaf: { rotulo: 'voltou a ouvir', icone: Volume2 },
  server_mute: { rotulo: 'foi mutado pelo servidor', icone: MicOff, tom: 'error' },
  server_unmute: { rotulo: 'foi desmutado pelo servidor', icone: Mic, tom: 'success' },
  server_deaf: { rotulo: 'foi ensurdecido pelo servidor', icone: VolumeX, tom: 'error' },
  server_undeaf: { rotulo: 'voltou a ouvir pelo servidor', icone: Volume2, tom: 'success' },
}

export function tempo(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(s / 60)
  const h = Math.floor(m / 60)
  const d = Math.floor(h / 24)
  if (d > 0) return `${d}d ${h % 24}h`
  if (h > 0) return `${h}h ${m % 60}m`
  if (m > 0) return `${m}m ${s % 60}s`
  return `${s}s`
}

export const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
export const dia = (iso: string) => new Date(iso).toLocaleDateString('pt-BR')
export const desde = (iso: string) => Date.now() - new Date(iso).getTime()
export const duracaoSessao = (s: CallSession) => (s.active ? desde(s.startedAt) : s.totalDuration)

export function tamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`
}

/** Soma o tempo entre pares de eventos (ligou → desligou). Um par ainda aberto conta até agora. */
export function tempoEntre(inicio: VoiceEventType, fim: VoiceEventType, eventos: VoiceEvent[], userId?: string): number {
  let total = 0
  let aberto: number | null = null
  for (const e of eventos) {
    if (userId && e.userId !== userId) continue
    const t = new Date(e.timestamp).getTime()
    if (e.type === inicio && aberto === null) aberto = t
    else if (e.type === fim && aberto !== null) { total += t - aberto; aberto = null }
  }
  return aberto === null ? total : total + Date.now() - aberto
}

const ligado = (eventos: VoiceEvent[], on: VoiceEventType, off: VoiceEventType) =>
  [...eventos].reverse().find((e) => e.type === on || e.type === off)?.type === on

export function Foto({ nome, url, tam = 36, online }: { nome?: string | null; url?: string | null; tam?: number; online?: boolean }) {
  return (
    <span className="hud-foto" data-online={online} style={{ width: tam, height: tam }}>
      <Avatar className="h-full w-full">
        <AvatarImage src={url || undefined} alt="" />
        <AvatarFallback style={{ fontSize: tam * 0.4 }}>{nome?.charAt(0).toUpperCase() || '?'}</AvatarFallback>
      </Avatar>
    </span>
  )
}

export function Rostos({ pessoas, max = 5 }: { pessoas: Array<{ userId: string; username: string; globalName?: string | null; avatarUrl?: string }>; max?: number }) {
  if (!pessoas.length) return null
  return (
    <span className="hud-rostos">
      {pessoas.slice(0, max).map((p) => <span key={p.userId} title={p.globalName || p.username}><Foto nome={p.globalName || p.username} url={p.avatarUrl} tam={26} /></span>)}
      {pessoas.length > max && <b>+{pessoas.length - max}</b>}
    </span>
  )
}

export const Local = ({ canal, servidor, icone }: { canal: string; servidor?: string; icone?: string | null }) => (
  <span className="hud-local">
    <Hash size={12} /><span>{canal}</span>
    {servidor && <>{icone && <img src={icone} alt="" />}<span>{servidor}</span></>}
  </span>
)

export function CopiarId({ id, rotulo = 'Copiar ID' }: { id: string; rotulo?: string }) {
  const [feito, setFeito] = useState(false)
  const copiar = () => {
    navigator.clipboard.writeText(id)
    setFeito(true)
    setTimeout(() => setFeito(false), 1500)
  }
  return (
    <button type="button" className="hud-icone-botao" onClick={copiar} title={rotulo} aria-label={rotulo}>
      {feito ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
    </button>
  )
}

export const Busca = ({ valor, onChange, placeholder }: { valor: string; onChange: (v: string) => void; placeholder: string }) => (
  <div className="hud-busca">
    <Search size={15} />
    <Input value={valor} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="h-10 border-border bg-secondary/40 pl-10 text-sm" />
  </div>
)

/** Barras de uma série só, na cor do painel. */
export function Grafico({ dados, x, y, rotulo, formato = (n) => n.toLocaleString('pt-BR'), altura = 190 }: {
  dados: Array<Record<string, string | number>>
  x: string
  y: string
  rotulo: string
  formato?: (n: number) => string
  altura?: number
}) {
  if (!dados.some((d) => Number(d[y]) > 0)) return <Vazio icone={BarChart3} titulo="Sem dados no período" />
  const texto = { fontSize: 12, fill: 'var(--hud-suave)' }
  return (
    <figure className="hud-grafico" aria-label={rotulo}>
      <ResponsiveContainer width="100%" height={altura}>
        <BarChart data={dados} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--hud-linha)" />
          <XAxis dataKey={x} tick={texto} tickLine={false} axisLine={false} minTickGap={12} />
          <YAxis tick={texto} tickLine={false} axisLine={false} width={64} allowDecimals={false} tickFormatter={formato} />
          <Tooltip cursor={{ fill: 'var(--hud-linha)' }} content={({ active, payload, label }) =>
            active && payload?.length ? <div className="hud-dica"><strong>{formato(Number(payload[0].value))}</strong><span>{label}</span></div> : null} />
          <Bar dataKey={y} fill="var(--hud-idle, #8b93ff)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
      <table className="sr-only">
        <caption>{rotulo}</caption>
        <tbody>{dados.map((d, i) => <tr key={i}><th>{d[x]}</th><td>{formato(Number(d[y]))}</td></tr>)}</tbody>
      </table>
    </figure>
  )
}

export interface ItemRanking {
  id: string
  nome: string
  valor: number
  texto?: ReactNode
  detalhe?: ReactNode
  url?: string | null
  icone?: Icone
  marca?: ReactNode
  copiar?: boolean
  /** Posição original, quando a lista está filtrada. */
  pos?: number
}

export function Ranking({ itens, vazio = 'Sem dados ainda', maior, onAbrir }: { itens: ItemRanking[]; vazio?: string; maior?: number; onAbrir?: (id: string) => void }) {
  if (!itens.length) return <Vazio icone={BarChart3} titulo={vazio} />
  const teto = maior ?? Math.max(...itens.map((i) => i.valor), 1)
  return (
    <ol className="hud-ranking">
      {itens.map((item, i) => {
        const linha = (
          <>
            <em>{(item.pos ?? i) + 1}</em>
            {item.marca ?? (item.icone ? <item.icone size={16} /> : item.url !== undefined && <Foto nome={item.nome} url={item.url} tam={32} />)}
            <div className="hud-ranking-meio">
              <div><strong title={item.nome}>{item.nome}</strong>{item.detalhe && <small>{item.detalhe}</small>}</div>
              <div className="hud-barra"><i style={{ transform: `scaleX(${item.valor / teto})` }} /></div>
            </div>
            <b>{item.texto ?? item.valor.toLocaleString('pt-BR')}</b>
          </>
        )
        return (
          <li key={item.id}>
            {onAbrir ? <button type="button" onClick={() => onAbrir(item.id)}>{linha}<ChevronRight size={15} /></button> : linha}
            {item.copiar && <CopiarId id={item.id} />}
          </li>
        )
      })}
    </ol>
  )
}

/** Ranking longo: busca e "mostrar mais". */
export function RankingBusca({ itens, passo = 10, buscar, vazio, onAbrir }: { itens: ItemRanking[]; passo?: number; buscar?: string; vazio?: string; onAbrir?: (id: string) => void }) {
  const [texto, setTexto] = useState('')
  const [total, setTotal] = useState(passo)
  const termo = texto.trim().toLowerCase()
  const achados = itens.map((item, pos) => ({ ...item, pos })).filter((i) => !termo || i.nome.toLowerCase().includes(termo))
  const maior = Math.max(...itens.slice(0, 1).map((i) => i.valor), 1)
  return (
    <div className="grid gap-4">
      {buscar && itens.length > passo && <Busca valor={texto} onChange={(v) => { setTexto(v); setTotal(passo) }} placeholder={buscar} />}
      <Ranking itens={achados.slice(0, total)} vazio={termo ? 'Nada encontrado' : vazio} maior={maior} onAbrir={onAbrir} />
      {achados.length > total && (
        <Button variant="outline" className="justify-self-center" onClick={() => setTotal((t) => t + passo * 2)}>Mostrar mais, faltam {(achados.length - total).toLocaleString('pt-BR')}</Button>
      )}
    </div>
  )
}

export function LinhaEvento({ evento, nota, semNome }: { evento: VoiceEvent; nota?: string; semNome?: boolean }) {
  const { rotulo, icone: I, tom } = EVENTOS[evento.type] ?? { rotulo: evento.type, icone: Activity }
  return (
    <li className="hud-evento" data-tom={tom}>
      <i><I size={15} /></i>
      <div className="hud-lista-texto">
        <p>{!semNome && <strong>{evento.username} </strong>}{rotulo}{nota && <span> {nota}</span>}</p>
        <Local canal={evento.channelName} servidor={evento.guildName} icone={evento.guildIcon} />
      </div>
      <time dateTime={evento.timestamp}>{hora(evento.timestamp)}</time>
    </li>
  )
}

const PARES: Partial<Record<VoiceEventType, VoiceEventType>> = { camera_on: 'camera_off', screen_on: 'screen_off', mute: 'unmute', deaf: 'undeaf' }

export function LinhaDoTempo({ sessao }: { sessao: CallSession }) {
  const { events, active } = sessao
  if (!events.length) return <Vazio icone={Activity} titulo="Nenhum evento registrado" />

  const nota = (e: VoiceEvent, i: number) => {
    const t = new Date(e.timestamp).getTime()
    if (e.type === 'leave') {
      const entrada = events.slice(0, i).reverse().find((o) => o.userId === e.userId && o.type === 'join')
      return entrada && `depois de ${tempo(t - new Date(entrada.timestamp).getTime())}`
    }
    const par = PARES[e.type]
    if (!par) return
    const fim = events.slice(i + 1).find((o) => o.userId === e.userId && o.type === par)
    if (fim) return `por ${tempo(new Date(fim.timestamp).getTime() - t)}`
    return active ? `há ${tempo(Date.now() - t)}` : undefined
  }

  return (
    <ul className="hud-linha-tempo">
      {events.map((e, i) => <LinhaEvento key={e.id || i} evento={e} nota={nota(e, i)} />)}
    </ul>
  )
}

/** Quem esteve na call, com tempo total e o que ligou. */
export function Participante({ p, aoVivo }: { p: CallParticipant; aoVivo: boolean }) {
  const dentro = aoVivo && !p.leftAt
  const camera = p.cameraTime ?? tempoEntre('camera_on', 'camera_off', p.events)
  const tela = p.screenTime ?? tempoEntre('screen_on', 'screen_off', p.events)
  const mutes = p.events.filter((e) => e.type === 'mute').length
  return (
    <li>
      <Foto nome={p.globalName || p.username} url={p.avatarUrl || (p.avatar ? `https://cdn.discordapp.com/avatars/${p.userId}/${p.avatar}.png?size=64` : null)} online={dentro} />
      <div className="hud-lista-texto">
        <strong>{p.globalName || p.username}</strong>
        <small>{hora(p.joinedAt)} até {p.leftAt ? hora(p.leftAt) : 'agora'}</small>
        {(camera > 0 || tela > 0 || mutes > 0) && (
          <small className="hud-usos">
            {camera > 0 && <span data-ativo={dentro && ligado(p.events, 'camera_on', 'camera_off')} title="Tempo de câmera"><Camera size={12} />{tempo(camera)}</span>}
            {tela > 0 && <span data-ativo={dentro && ligado(p.events, 'screen_on', 'screen_off')} title="Tempo de tela"><Monitor size={12} />{tempo(tela)}</span>}
            {mutes > 0 && <span title="Vezes que mutou"><MicOff size={12} />{mutes}</span>}
          </small>
        )}
      </div>
      <span className="hud-lista-valor">{tempo(dentro ? p.totalTime + desde(p.joinedAt) : p.totalTime)}</span>
      <CopiarId id={p.userId} />
    </li>
  )
}

export function Anexos({ userId, itens }: { userId: string; itens: MonitoredAttachment[] }) {
  if (!itens.length) return null
  return (
    <div className="hud-anexos">
      {itens.map((a) => {
        const url = a.localPath ? api.getMediaFileUrl(userId, a.localPath) : a.proxyUrl || a.url
        const tipo = a.contentType?.toLowerCase() || ''
        if (tipo.startsWith('image/')) return <a key={a.id} href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt={a.filename} loading="lazy" /></a>
        if (tipo.startsWith('video/')) return <video key={a.id} src={url} controls preload="metadata" />
        if (tipo.startsWith('audio/') || a.filename?.endsWith('.ogg')) return <audio key={a.id} src={url} controls preload="metadata" />
        return <a key={a.id} href={url} target="_blank" rel="noopener noreferrer" className="hud-arquivo"><FileText size={15} /><span>{a.filename}</span><small>{tamanho(a.size)}</small></a>
      })}
    </div>
  )
}

export function Mensagem({ m, autor, apagada }: { m: MonitoredMessage; autor?: boolean; apagada?: boolean }) {
  return (
    <li className="hud-mensagem" data-apagada={apagada || undefined}>
      <div className="hud-mensagem-corpo">
        {autor && <strong>{m.mentionedByUsername || 'Desconhecido'}{m.mentionedBy && <CopiarId id={m.mentionedBy} rotulo="Copiar ID de quem mencionou" />}</strong>}
        {m.replyTo && <small><Reply size={12} />Respondeu a uma mensagem</small>}
        {m.isVoiceMessage && <small><Mic size={12} />Mensagem de voz{m.voiceDuration ? `, ${m.voiceDuration}s` : ''}</small>}
        {m.content ? <p>{m.content}</p> : !m.attachments.length && !m.sticker && !m.isVoiceMessage && <p className="hud-sem-texto">Sem texto</p>}
        {apagada && m.originalContent && m.originalContent !== m.content && <small>Antes da edição: {m.originalContent}</small>}
        {m.sticker && <small><Sticker size={12} />{m.sticker.name}</small>}
        <Anexos userId={m.userId} itens={m.attachments} />
        <Local canal={m.channelName} servidor={m.guildName} icone={m.guildIcon} />
      </div>
      <div className="hud-mensagem-lado">
        <time dateTime={m.timestamp}>{dia(m.timestamp)} {hora(m.timestamp)}</time>
        {apagada && m.deletedAt && <span data-tom="error">Apagada após {tempo(new Date(m.deletedAt).getTime() - new Date(m.timestamp).getTime())}</span>}
        {m.editedAt && <span>Editada</span>}
        <CopiarId id={m.messageId} rotulo="Copiar ID da mensagem" />
      </div>
    </li>
  )
}
