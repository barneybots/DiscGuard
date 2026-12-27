import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useTokens } from "@/hooks/use-tokens"
import { api } from "@/lib/api-client"
import { Loader2, Terminal } from "lucide-react"
import { Switch } from "@/components/ui/switch"
import { Painel, Aviso, Campo } from "@/components/hud/kit"

interface PrefixStatus {
  enabled: boolean
  prefix: string
  activeTasks: string[]
}

const COMANDOS: Array<{ grupo: string; itens: Array<[string, string, string]> }> = [
  { grupo: "Geral", itens: [
    ["cl", "", "Apaga todas as suas mensagens no canal atual"],
    ["stop", "", "Para de apagar mensagens"],
    ["stopall", "", "Para todos os comandos ativos"],
  ] },
  { grupo: "Voz", itens: [
    ["mic", "@id", "Muta o microfone da pessoa"],
    ["rmic", "@id", "Desmuta o microfone da pessoa"],
    ["mute", "@id", "Muta e ensurdece a pessoa"],
    ["rmute", "@id", "Desfaz o mute e o ensurdecer"],
    ["silence", "", "Silencia todos da sua call"],
    ["rsilence", "", "Devolve a voz para todos da call"],
    ["block", "@id", "Desconecta a pessoa da call e apaga as mensagens dela"],
    ["rblock", "@id", "Desbloqueia a pessoa"],
  ] },
  { grupo: "Call", itens: [
    ["farm", "canal?", "Fica na call contando horas. Sem canal, usa a call atual"],
    ["rfarm", "", "Para o farm e sai da call"],
    ["coleira", "@id", "Puxa a pessoa de volta para a sua call"],
    ["rcoleira", "@id", "Solta a pessoa"],
    ["elevador", "@id", "Move a pessoa entre calls sem parar"],
    ["relevador", "@id", "Para o elevador"],
    ["proteger", "@id", "Desmuta a pessoa sempre que ela for mutada"],
    ["rproteger", "@id", "Remove a proteção"],
    ["stalkear", "@id", "Envia em qual call a pessoa está a cada 10s"],
    ["rstalkear", "@id", "Para de acompanhar a pessoa"],
    ["link", "", "Envia no chat o link da sua call"],
  ] },
  { grupo: "Apelidos", itens: [
    ["apelido", "@id nome", "Mantém um apelido na pessoa, mesmo se ela trocar"],
    ["rapelido", "@id", "Devolve o apelido original"],
  ] },
]

export default function PaginaPrefixCommands() {
  const { activeToken } = useTokens()
  const [status, setStatus] = useState<PrefixStatus | null>(null)
  const [loading, setLoading] = useState(false)
  const [toggling, setToggling] = useState(false)
  const [savingPrefix, setSavingPrefix] = useState(false)
  const [newPrefix, setNewPrefix] = useState("")
  const [error, setError] = useState("")

  const fetchStatus = async () => {
    setLoading(true)
    try {
      const res = await api.runTool("prefix-commands", {
        tokenId: activeToken?.id ?? "",
        action: "status",
      })
      const data = res.data as PrefixStatus
      setStatus(data)
      setNewPrefix(data.prefix)
    } catch {
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchStatus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeToken?.id])

  const handleToggle = async () => {
    if (!activeToken) return
    setToggling(true)
    setError("")
    try {
      const action = status?.enabled ? "disable" : "enable"
      const res = await api.runTool("prefix-commands", {
        tokenId: activeToken.id,
        action,
        ...(action === "enable" && newPrefix ? { prefix: newPrefix } : {}),
      })
      const data = res.data as PrefixStatus
      setStatus((prev) => ({ ...prev!, enabled: data.enabled, prefix: data.prefix ?? prev?.prefix ?? ";" }))
      await fetchStatus()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erro")
    } finally {
      setToggling(false)
    }
  }

  const handleSavePrefix = async () => {
    if (!activeToken || !newPrefix.trim()) return
    setSavingPrefix(true)
    setError("")
    try {
      const res = await api.runTool("prefix-commands", {
        tokenId: activeToken.id,
        action: "set-prefix",
        prefix: newPrefix.trim(),
      })
      const data = res.data as { prefix: string }
      setStatus((prev) => prev ? { ...prev, prefix: data.prefix } : null)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erro")
    } finally {
      setSavingPrefix(false)
    }
  }

  const p = status?.prefix ?? ";"
  const ligado = status?.enabled ?? false

  return (
    <div className="hud-tela">
      <Painel icone={Terminal} titulo={ligado ? "Comandos ligados" : "Comandos desligados"} descricao="Escreva o comando em qualquer chat, com o prefixo na frente"
        acoes={<>{toggling && <Loader2 size={15} className="animate-spin" />}<Switch checked={ligado} onCheckedChange={handleToggle} disabled={toggling || loading || !activeToken} aria-label="Ligar comandos" /></>}>
        {!activeToken && <Aviso>Conecte uma conta para ligar os comandos.</Aviso>}
        {error && <Aviso tom="erro">{error}</Aviso>}
        <Campo rotulo="Prefixo">
          <form className="hud-campo-linha" onSubmit={(e) => { e.preventDefault(); handleSavePrefix() }}>
            <Input value={newPrefix} onChange={(e) => setNewPrefix(e.target.value)} placeholder=";" aria-label="Prefixo" disabled={!activeToken} className="h-11 max-w-24 border-border bg-secondary/40 text-center font-mono text-base" />
            {newPrefix !== (status?.prefix ?? "") && <Button type="submit" variant="outline" className="h-11" disabled={savingPrefix || !newPrefix.trim() || !activeToken}>{savingPrefix && <Loader2 size={16} className="animate-spin" />}Salvar</Button>}
          </form>
        </Campo>
      </Painel>

      {!!status?.activeTasks?.length && (
        <Painel titulo="Rodando agora">
          <ul className="hud-etiquetas mt-0">{status.activeTasks.map((t, i) => <li key={i} className="pr-3 font-mono">{t}</li>)}</ul>
        </Painel>
      )}

      <div className="hud-comandos">
        {COMANDOS.map(({ grupo, itens }) => (
          <Painel key={grupo} titulo={grupo}>
            <dl>{itens.map(([cmd, uso, desc]) => <div key={cmd}><dt>{p}{cmd}{uso && <span> {uso}</span>}</dt><dd>{desc}</dd></div>)}</dl>
          </Painel>
        ))}
      </div>
    </div>
  )
}
