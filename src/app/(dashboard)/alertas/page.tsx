import { useState, useEffect, useRef, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { api } from "@/lib/api-client"
import { useWSEvent } from "@/hooks/use-websocket"
import { Bell, BellRing, ExternalLink, Inbox, Loader2, Plus, Search, Trash2, X } from "lucide-react"
import { Painel, Aviso, Campo, Confirmar, Opcoes, Opcao, Vazio } from "@/components/hud/kit"
import { Foto, Local } from "@/components/hud/monitor"
import type { KeywordAlertConfig, KeywordAlertMatch, KeywordAlertStatus } from "@/types/keyword-alerts"
import type { AppSettings } from "@/types/api"

const DEFAULT_CONFIG: KeywordAlertConfig = {
  enabled: false,
  keywords: [],
  ignoreOwn: true,
  ignoreBots: false,
  caseSensitive: false,
  wholeWord: false,
  dmOnly: false,
}

function notify(title: string, body: string, icon?: string) {
  try { window.electronAPI?.notification.show({ title, body, icon }) } catch {}
}

function timeAgo(ts: string): string {
  const diff = Date.now() - new Date(ts).getTime()
  const s = Math.floor(diff / 1000)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}min`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h`
  return `${Math.floor(h / 24)}d`
}

function highlight(content: string, keyword: string) {
  if (!keyword) return content
  const idx = content.toLowerCase().indexOf(keyword.toLowerCase())
  if (idx === -1) return content
  return (
    <>
      {content.slice(0, idx)}
      <mark className="rounded bg-primary/25 px-0.5 text-primary">{content.slice(idx, idx + keyword.length)}</mark>
      {content.slice(idx + keyword.length)}
    </>
  )
}

export default function PaginaAlertas() {
  const [config, setConfig] = useState<KeywordAlertConfig>(DEFAULT_CONFIG)
  const [connected, setConnected] = useState(false)
  const [matches, setMatches] = useState<KeywordAlertMatch[]>([])
  const [keywordInput, setKeywordInput] = useState("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const notificationsRef = useRef(true)
  const configRef = useRef(config)
  useEffect(() => { configRef.current = config }, [config])

  useEffect(() => {
    api.getSettings().then((res) => {
      const data = res.data as AppSettings
      notificationsRef.current = data?.general?.notifications ?? true
    }).catch(() => {})

    Promise.all([
      api.getKeywordAlerts(),
      api.getKeywordAlertHistory(),
    ]).then(([statusRes, histRes]) => {
      const status = statusRes.data as KeywordAlertStatus
      setConfig(status.config)
      setConnected(status.connected)
      setMatches((histRes.data as KeywordAlertMatch[]) || [])
    }).catch(() => {}).finally(() => setLoading(false))
  }, [])

  useWSEvent<KeywordAlertMatch>("keyword-alert:match", (match) => {
    setMatches((prev) => [match, ...prev].slice(0, 500))
    if (notificationsRef.current) {
      notify(
        `"${match.keyword}" • ${match.authorUsername}`,
        `${match.guildName} › ${match.channelName}\n${match.content}`,
        match.authorAvatarUrl || undefined,
      )
    }
  })

  const persist = useCallback(async (patch: Partial<KeywordAlertConfig>) => {
    setSaving(true)
    try {
      const res = await api.updateKeywordAlerts(patch)
      const status = res.data as KeywordAlertStatus
      setConfig(status.config)
      setConnected(status.connected)
    } catch {
      setConfig(configRef.current)
    } finally {
      setSaving(false)
    }
  }, [])

  const addKeywords = () => {
    const novas = keywordInput.split(",").map((k) => k.trim()).filter(Boolean)
    if (novas.length === 0) return
    const merged = Array.from(new Set([...config.keywords, ...novas]))
    setKeywordInput("")
    setConfig((c) => ({ ...c, keywords: merged }))
    persist({ keywords: merged })
  }

  const removeKeyword = (kw: string) => {
    const merged = config.keywords.filter((k) => k !== kw)
    setConfig((c) => ({ ...c, keywords: merged }))
    persist({ keywords: merged })
  }

  const toggle = (key: keyof KeywordAlertConfig, value: boolean) => {
    setConfig((c) => ({ ...c, [key]: value }))
    persist({ [key]: value })
  }

  const openMessage = (url: string) => {
    window.electronAPI?.shell.openExternal(url).catch(() => {})
  }

  const handleClearHistory = async () => {
    setMatches([])
    await api.clearKeywordAlertHistory().catch(() => {})
  }

  if (loading) return <Vazio icone={Bell} titulo="Carregando" />

  const active = config.enabled && config.keywords.length > 0

  return (
    <div className="hud-tela">
      <Painel icone={active ? BellRing : Bell} titulo={active ? `De olho em ${config.keywords.length} ${config.keywords.length === 1 ? "palavra" : "palavras"}` : "Alertas desligados"}
        descricao="Avisa quando alguém escreve uma das palavras em um servidor ou DM da conta ativa"
        acoes={<>{saving && <Loader2 size={15} className="animate-spin" />}<Switch checked={config.enabled} onCheckedChange={(v) => toggle("enabled", v)} aria-label="Ligar alertas" /></>}>
        {config.enabled && !connected && <Aviso>Conecte uma conta para começar a receber os alertas.</Aviso>}
      </Painel>

      <div className="hud-lado" data-inverso>
        <div className="hud-tela">
          <Painel>
            <Campo rotulo="Palavras" dica="Separe por vírgula para adicionar várias de uma vez">
              <form className="hud-campo-linha" onSubmit={(e) => { e.preventDefault(); addKeywords() }}>
                <Input placeholder="Digite uma palavra" aria-label="Nova palavra" value={keywordInput} onChange={(e) => setKeywordInput(e.target.value)} className="h-11 border-border bg-secondary/40 text-sm" />
                <Button type="submit" className="h-11" disabled={!keywordInput.trim()}><Plus size={16} />Adicionar</Button>
              </form>
            </Campo>
            {config.keywords.length > 0 && (
              <ul className="hud-etiquetas">
                {config.keywords.map((kw) => <li key={kw}>{kw}<button className="hud-icone-botao" aria-label={`Remover ${kw}`} onClick={() => removeKeyword(kw)}><X size={13} /></button></li>)}
              </ul>
            )}
          </Painel>

          <Painel titulo="Detecções" descricao={matches.length ? `${matches.length} no histórico` : undefined}
            acoes={matches.length > 0 && <Confirmar titulo="Limpar o histórico de alertas?" texto="Todos os alertas encontrados até agora serão apagados deste computador." acao="Limpar" onConfirmar={handleClearHistory}><Button variant="outline"><Trash2 size={15} />Limpar</Button></Confirmar>}>
            {matches.length === 0 ? (
              <Vazio icone={active ? Search : Inbox} titulo={active ? "Nada encontrado ainda" : "Sem detecções"}>{active ? "As mensagens aparecem aqui assim que chegarem." : "Ligue os alertas e adicione uma palavra."}</Vazio>
            ) : (
              <ul className="hud-mensagens">
                {matches.map((m) => (
                  <li key={m.id} className="hud-mensagem">
                    <Foto nome={m.authorUsername} url={m.authorAvatarUrl} />
                    <div className="hud-mensagem-corpo">
                      <strong>{m.authorUsername}</strong>
                      <p>{highlight(m.content, m.keyword)}</p>
                      <Local canal={m.channelName} servidor={m.isDM ? undefined : m.guildName} icone={m.guildIcon} />
                    </div>
                    <div className="hud-mensagem-lado">
                      <time dateTime={m.timestamp}>há {timeAgo(m.timestamp)}</time>
                      {m.channelId && <Button variant="outline" size="sm" onClick={() => openMessage(m.messageUrl)}>Abrir<ExternalLink size={13} /></Button>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Painel>
        </div>

        <Painel titulo="Filtros">
          <Opcoes>
            <Opcao titulo="Ignorar minhas mensagens" ativo={config.ignoreOwn} onChange={(v) => toggle("ignoreOwn", v)} />
            <Opcao titulo="Ignorar bots" ativo={config.ignoreBots} onChange={(v) => toggle("ignoreBots", v)} />
            <Opcao titulo="Diferenciar maiúsculas" descricao="Bola e bola contam como diferentes" ativo={config.caseSensitive} onChange={(v) => toggle("caseSensitive", v)} />
            <Opcao titulo="Palavra inteira" descricao="ola não acha olaf" ativo={config.wholeWord} onChange={(v) => toggle("wholeWord", v)} />
            <Opcao titulo="Só mensagens diretas" ativo={config.dmOnly} onChange={(v) => toggle("dmOnly", v)} />
          </Opcoes>
        </Painel>
      </div>
    </div>
  )
}
