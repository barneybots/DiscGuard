import { useState, useEffect, useCallback, useMemo } from "react"
import { useParams } from "react-router-dom"
import { api } from "@/lib/api-client"
import { useWSEvent } from "@/hooks/use-websocket"
import { Download, ExternalLink, FileIcon, Grid3X3, Headphones, ImageIcon, List, Video } from "lucide-react"
import { Painel, Numeros, Vazio, Abas } from "@/components/hud/kit"
import { hora, dia, tamanho, Local, CopiarId, Busca } from "@/components/hud/monitor"
import type { MediaItem } from "@/types/monitoring"

export default function MidiaPage() {
  const { userId = "" } = useParams()
  const [loading, setLoading] = useState(true)
  const [media, setMedia] = useState<MediaItem[]>([])
  const [search, setSearch] = useState("")
  const [typeFilter, setTypeFilter] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid")

  const fetchData = useCallback(async () => {
    try {
      const res = await api.getUserMediaList(userId, undefined, 500)
      setMedia((res.data || []) as MediaItem[])
    } catch {
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => { fetchData() }, [fetchData])

  useWSEvent<MediaItem>("monitoring:media", (item) => {
    if (item.userId === userId) {
      setMedia(prev => [item, ...prev].slice(0, 500))
    }
  })

  const filtered = useMemo(() =>
    media
      .filter(m => !typeFilter || m.type === typeFilter)
      .filter(m => !search || m.attachment.filename.toLowerCase().includes(search.toLowerCase()) || m.channelName.toLowerCase().includes(search.toLowerCase())),
    [media, typeFilter, search]
  )

  const images = useMemo(() => media.filter(m => m.type === "image"), [media])
  const videos = useMemo(() => media.filter(m => m.type === "video"), [media])
  const audios = useMemo(() => media.filter(m => m.type === "audio"), [media])
  const docs = useMemo(() => media.filter(m => m.type === "document"), [media])

  const totalSize = useMemo(() => media.reduce((acc, m) => acc + m.attachment.size, 0), [media])

  const today = new Date().toISOString().split("T")[0]
  const todayCount = useMemo(() => media.filter(m => m.timestamp.startsWith(today)).length, [media, today])

  if (loading) return <Vazio icone={ImageIcon} titulo="Carregando" />

  const url = (m: MediaItem) => m.attachment.localPath ? api.getMediaFileUrl(userId, m.attachment.localPath) : m.attachment.proxyUrl || m.attachment.url
  const icones = { image: ImageIcon, video: Video, audio: Headphones, document: FileIcon }
  const acoes = (m: MediaItem) => (
    <span className="hud-midia-acoes">
      <a className="hud-icone-botao" href={url(m)} target="_blank" rel="noopener noreferrer" title="Abrir" aria-label={`Abrir ${m.attachment.filename}`}><ExternalLink size={14} /></a>
      <a className="hud-icone-botao" href={url(m)} download={m.attachment.filename} title="Baixar" aria-label={`Baixar ${m.attachment.filename}`}><Download size={14} /></a>
      <CopiarId id={m.messageId} rotulo="Copiar ID da mensagem" />
    </span>
  )

  return (
    <div className="hud-tela">
      <Painel>
        <Numeros itens={[
          { rotulo: "Mídias", valor: media.length },
          { rotulo: "Hoje", valor: todayCount },
          { rotulo: "Tamanho", valor: tamanho(totalSize) },
        ]} />
      </Painel>

      <Painel>
        <div className="hud-barra-filtros">
          <Busca valor={search} onChange={setSearch} placeholder="Buscar por arquivo ou canal" />
          <Abas rotulo="Tipo" valor={typeFilter ?? ""} onChange={(v) => setTypeFilter(v || null)} opcoes={[
            { id: "", titulo: "Tudo", total: media.length },
            { id: "image", titulo: "Imagens", total: images.length },
            { id: "video", titulo: "Vídeos", total: videos.length },
            { id: "audio", titulo: "Áudios", total: audios.length },
            { id: "document", titulo: "Arquivos", total: docs.length },
          ]} />
          <Abas rotulo="Exibição" valor={viewMode} onChange={setViewMode} opcoes={[{ id: "grid", titulo: "Grade", icone: Grid3X3 }, { id: "list", titulo: "Lista", icone: List }]} />
        </div>

        {filtered.length === 0 ? <Vazio icone={ImageIcon} titulo="Nenhuma mídia encontrada" /> : viewMode === "grid" ? (
          <ul className="hud-midias">
            {filtered.map((m) => {
              const I = icones[m.type]
              return (
                <li key={m.id}>
                  <a href={url(m)} target="_blank" rel="noopener noreferrer" className="hud-midia-capa">
                    {m.type === "image" ? <img src={url(m)} alt={m.attachment.filename} loading="lazy" /> : <I size={30} />}
                  </a>
                  <div className="hud-lista-texto">
                    <strong title={m.attachment.filename}>{m.attachment.filename}</strong>
                    <small>{tamanho(m.attachment.size)}, {dia(m.timestamp)}</small>
                    <Local canal={m.channelName} icone={m.guildIcon} />
                  </div>
                  {acoes(m)}
                </li>
              )
            })}
          </ul>
        ) : (
          <ul className="hud-lista mt-4">
            {filtered.map((m) => {
              const I = icones[m.type]
              return (
                <li key={m.id}>
                  {m.type === "image" ? <img src={url(m)} alt="" loading="lazy" className="h-10 w-10 flex-none rounded-lg object-cover" /> : <I size={22} className="mx-2 flex-none text-muted-foreground" />}
                  <div className="hud-lista-texto"><strong>{m.attachment.filename}</strong><Local canal={m.channelName} servidor={m.guildName} icone={m.guildIcon} /></div>
                  <small className="flex-none text-xs text-muted-foreground">{tamanho(m.attachment.size)}, {dia(m.timestamp)} {hora(m.timestamp)}</small>
                  {acoes(m)}
                </li>
              )
            })}
          </ul>
        )}
      </Painel>
    </div>
  )
}
