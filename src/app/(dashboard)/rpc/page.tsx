import { useState, useEffect, useCallback, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { api } from "@/lib/api-client"
import { Gamepad2, Loader2, Plus, RefreshCw, Save, Search, Trash2 } from "lucide-react"
import { Switch } from "@/components/ui/switch"
import { Painel, Campo, Vazio } from "@/components/hud/kit"
import { hora } from "@/components/hud/monitor"

const DEFAULT_IMAGE = ""
const APP_VERSION = import.meta.env.VITE_APP_VERSION || "1.0.0"

function resolverPlaceholders(texto: string): string {
  return texto.replace(/\{\{versao\}\}/gi, APP_VERSION)
}

const ERROS = {
  fechado: "Abra o Discord do computador e tente de novo.",
  "id-invalido": "O Discord não reconhece esse ID. Confira o número ou deixe vazio para usar o do DiscGuard.",
  "sem-conta": "Entre na sua conta no Discord do computador e tente de novo.",
  "sem-resposta": "O Discord do computador não respondeu. Tente de novo.",
}

interface RpcConfig {
  applicationId: string
  detalhes: string
  estado: string
  nome: string
  imagemUrl: string
  botoes: Array<{ label: string; url: string }>
  desativado: boolean
}

interface RpcStatus {
  active: boolean
  startedAt: string | null
  conectando?: boolean
  erro?: keyof typeof ERROS | null
  config: RpcConfig
}

interface AppInfo {
  name: string
  icon: string | null
}

const RPC_DEFAULTS: RpcConfig = {
  applicationId: "",
  detalhes: ">.<",
  estado: "",
  nome: "DiscGuard",
  imagemUrl: "",
  botoes: [],
  desativado: false,
}

export default function PaginaRPC() {
  const [status, setStatus] = useState<RpcStatus | null>(null)
  const [config, setConfig] = useState<RpcConfig>(RPC_DEFAULTS)
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [salvando, setSalvando] = useState(false)
  const [toggling, setToggling] = useState(false)
  const [buscandoApp, setBuscandoApp] = useState(false)
  const [elapsed, setElapsed] = useState("00:00")
  const elapsedRef = useRef<ReturnType<typeof setInterval>>(undefined)

  const fetchStatus = useCallback(async () => {
    try {
      const res = await api.getRpcStatus()
      const data = res.data as RpcStatus
      setStatus(data)
      const merged = { ...RPC_DEFAULTS } as RpcConfig
      const c = data.config
      if (c.applicationId) merged.applicationId = c.applicationId
      if (c.detalhes) merged.detalhes = c.detalhes
      if (c.estado) merged.estado = c.estado
      if (c.nome) merged.nome = c.nome
      if (c.imagemUrl) merged.imagemUrl = c.imagemUrl
      if (c.botoes?.length) merged.botoes = c.botoes
      merged.desativado = !!c.desativado
      setConfig(merged)
      if (data.config.applicationId && /^\d{17,20}$/.test(data.config.applicationId)) {
        try {
          const appRes = await api.getRpcAppInfo(data.config.applicationId)
          const info = appRes.data as AppInfo
          setAppInfo(info)
        } catch {}
      }
    } catch {}
  }, [])

  useEffect(() => {
    fetchStatus().finally(() => setCarregando(false))
  }, [fetchStatus])

  useEffect(() => {
    if (elapsedRef.current) clearInterval(elapsedRef.current)
    elapsedRef.current = setInterval(() => {
      if (status?.startedAt) {
        setElapsed(formatElapsed(new Date(status.startedAt)))
      } else {
        setElapsed((prev) => {
          const [m, s] = prev.split(":").map(Number)
          const total = m * 60 + s + 1
          return `${Math.floor(total / 60).toString().padStart(2, "0")}:${(total % 60).toString().padStart(2, "0")}`
        })
      }
    }, 1000)
    return () => clearInterval(elapsedRef.current)
  }, [status?.startedAt])

  const isActive = status?.active ?? false

  useEffect(() => {
    if (!status?.conectando) return
    const id = setInterval(async () => {
      try {
        const novo = (await api.getRpcStatus()).data as RpcStatus
        // Só o estado: não mexe no que a pessoa está digitando.
        setStatus((s) => s && { ...s, active: novo.active, startedAt: novo.startedAt, conectando: novo.conectando, erro: novo.erro })
      } catch {}
    }, 2000)
    return () => clearInterval(id)
  }, [status?.conectando])

  const buscarAppInfo = async (id?: string) => {
    const appId = id || config.applicationId
    if (!appId || !/^\d{17,20}$/.test(appId)) return
    setBuscandoApp(true)
    try {
      const res = await api.getRpcAppInfo(appId)
      const data = res.data as AppInfo
      setAppInfo(data)
      if (data.name && data.name !== "Unknown") {
        setConfig((c) => ({ ...c, nome: data.name }))
      }
    } catch {} finally {
      setBuscandoApp(false)
    }
  }

  const handleToggle = async () => {
    setToggling(true)
    try {
      // Ao ligar, vale o que está na tela, mesmo sem ter clicado em Salvar.
      const ligar = !isActive && !status?.conectando
      if (ligar) await gravar()
      await api.toggleRpc(ligar)
      await fetchStatus()
    } catch {} finally {
      setToggling(false)
    }
  }

  const gravar = () => {
    const { desativado: _, ...configToSave } = config
    return api.updateRpcConfig(configToSave)
  }

  const handleSave = async () => {
    setSalvando(true)
    try {
      await gravar()
      await fetchStatus()
    } catch {} finally {
      setSalvando(false)
    }
  }

  const handleRestart = async () => {
    setToggling(true)
    try {
      await api.restartRpc()
      await fetchStatus()
    } catch {} finally {
      setToggling(false)
    }
  }

  const addBotao = () => {
    if (config.botoes.length >= 2) return
    setConfig((c) => ({ ...c, botoes: [...c.botoes, { label: "", url: "" }] }))
  }

  const removeBotao = (i: number) => {
    setConfig((c) => ({ ...c, botoes: c.botoes.filter((_, idx) => idx !== i) }))
  }

  const updateBotao = (i: number, field: "label" | "url", value: string) => {
    setConfig((c) => ({
      ...c,
      botoes: c.botoes.map((b, idx) => (idx === i ? { ...b, [field]: value } : b)),
    }))
  }

  const erro = !config.desativado && status?.erro ? ERROS[status.erro] : null
  const nomeApp = !config.applicationId.trim() ? "DiscGuard" : appInfo && appInfo.name !== "Unknown" ? appInfo.name : config.nome || "DiscGuard"
  const previewImage = config.imagemUrl || appInfo?.icon || DEFAULT_IMAGE
  const previewDetalhes = resolverPlaceholders(config.detalhes)
  const previewEstado = resolverPlaceholders(config.estado)

  if (carregando) return <Vazio icone={Gamepad2} titulo="Carregando" />

  const imagem = previewImage || "/icon.png"
  const botoes = config.botoes.filter((b) => b.label)

  return (
    <div className="hud-tela">
      <Painel icone={Gamepad2} titulo={isActive ? "Aparecendo no seu perfil" : status?.conectando ? "Conectando" : erro ? "Não conectou" : "Desligado"}
        descricao={isActive && status?.startedAt ? `Desde ${hora(status.startedAt)}` : status?.conectando ? "O Discord limita conexões seguidas. Pode levar até um minuto." : erro || "Mostra um status personalizado no seu perfil do Discord"}
        acoes={<>
          <button type="button" className="hud-icone-botao" onClick={handleRestart} disabled={toggling || config.desativado} title="Reiniciar" aria-label="Reiniciar"><RefreshCw size={16} className={toggling ? "animate-spin" : ""} /></button>
          <Switch checked={isActive || !!status?.conectando} onCheckedChange={handleToggle} disabled={toggling} aria-label="Mostrar no perfil" />
        </>} />

      <div className="hud-lado" data-inverso>
        <Painel>
          <div className="grid gap-5">
            <Campo rotulo="ID da aplicação" dica={<>O nome e o ícone vêm dela. Para usar a sua, crie no <button type="button" className="underline" onClick={() => window.electronAPI?.shell?.openPath("https://discord.com/developers/applications")}>portal do Discord</button>.</>}>
              <form className="hud-campo-linha" onSubmit={(e) => { e.preventDefault(); buscarAppInfo() }}>
                <Input placeholder="Vazio usa a do DiscGuard" aria-label="ID da aplicação" value={config.applicationId} onChange={(e) => setConfig((c) => ({ ...c, applicationId: e.target.value }))} className="h-11 border-border bg-secondary/40 font-mono text-sm" />
                <Button type="submit" variant="outline" className="h-11" disabled={buscandoApp || !config.applicationId}>{buscandoApp ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}Buscar</Button>
              </form>
            </Campo>
            <div className="hud-par">
              <Campo rotulo="Primeira linha">
                <Input aria-label="Primeira linha" value={config.detalhes} onChange={(e) => setConfig((c) => ({ ...c, detalhes: e.target.value }))} className="h-11 border-border bg-secondary/40 text-sm" />
              </Campo>
              <Campo rotulo="Segunda linha">
                <Input aria-label="Segunda linha" value={config.estado} onChange={(e) => setConfig((c) => ({ ...c, estado: e.target.value }))} className="h-11 border-border bg-secondary/40 text-sm" />
              </Campo>
            </div>
            <p className="hud-nota">Escreva {"{{versao}}"} para mostrar a versão do app, hoje {APP_VERSION}.</p>
            <Campo rotulo="Imagem" dica="Deixe vazio para usar o ícone da aplicação">
              <Input placeholder="https://exemplo.com/imagem.png" aria-label="Endereço da imagem" value={config.imagemUrl} onChange={(e) => setConfig((c) => ({ ...c, imagemUrl: e.target.value }))} className="h-11 border-border bg-secondary/40 text-sm" />
            </Campo>
            <Campo rotulo="Botões" dica="No máximo dois. Você não vê os seus próprios botões, só as outras pessoas.">
              <div className="grid gap-2">
                {config.botoes.map((b, i) => (
                  <div key={i} className="hud-campo-linha">
                    <Input placeholder="Texto" aria-label={`Texto do botão ${i + 1}`} value={b.label} onChange={(e) => updateBotao(i, "label", e.target.value)} className="h-11 max-w-44 border-border bg-secondary/40 text-sm" />
                    <Input placeholder="https://exemplo.com" aria-label={`Link do botão ${i + 1}`} value={b.url} onChange={(e) => updateBotao(i, "url", e.target.value)} className="h-11 border-border bg-secondary/40 text-sm" />
                    <button type="button" className="hud-icone-botao" aria-label={`Remover botão ${i + 1}`} title="Remover" onClick={() => removeBotao(i)}><Trash2 size={15} /></button>
                  </div>
                ))}
                {config.botoes.length < 2 && <Button variant="outline" className="h-11 justify-self-start" onClick={addBotao}><Plus size={16} />Adicionar botão</Button>}
              </div>
            </Campo>
          </div>
        </Painel>

        <Painel titulo="Como vai aparecer">
          <div className="hud-presenca">
            <small>Jogando</small>
            <div>
              <img key={imagem} src={imagem} alt="" onError={(e) => { e.currentTarget.style.visibility = "hidden" }} />
              <p>
                <strong>{nomeApp}</strong>
                {previewDetalhes && <span>{previewDetalhes}</span>}
                {previewEstado && <span>{previewEstado}</span>}
                <span>{elapsed} decorrido</span>
              </p>
            </div>
            {botoes.map((b, i) => <b key={i}>{b.label}</b>)}
          </div>
          <Button className="mt-4 h-11 w-full" onClick={handleSave} disabled={salvando}>{salvando ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}Salvar</Button>
        </Painel>
      </div>
    </div>
  )
}

function formatElapsed(start: Date): string {
  const diff = Math.floor((Date.now() - start.getTime()) / 1000)
  const h = Math.floor(diff / 3600)
  const m = Math.floor((diff % 3600) / 60)
  const s = diff % 60
  if (h > 0) return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`
}
