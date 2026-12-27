import { Emblema } from "@/components/hud/emblema"
import { useState } from "react"
import { ArrowLeft, Check, KeyRound, Loader2, Plus, ScanLine, SearchX } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Aviso, Campo, Vazio } from "@/components/hud/kit"
import { Foto } from "@/components/hud/monitor"
import { api } from "@/lib/api-client"
import type { Badge } from "@/types/discord"

interface ContaEncontrada {
  token: string
  fullToken?: string
  source: string
  username?: string
  avatarUrl?: string | null
  badges?: Badge[]
  selected: boolean
}

type Etapa = "escolha" | "buscando" | "resultados" | "manual"

const contas = (n: number) => `${n} ${n === 1 ? "conta" : "contas"}`

/** Passos para conectar uma conta, usados na boas-vindas e no diálogo. */
export function AdicionarConta({ onPronto }: { onPronto: () => unknown }) {
  const [etapa, setEtapa] = useState<Etapa>("escolha")
  const [encontradas, setEncontradas] = useState<ContaEncontrada[]>([])
  const [nome, setNome] = useState("")
  const [token, setToken] = useState("")
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState("")

  const ir = (e: Etapa) => { setErro(""); setEtapa(e) }
  const marcadas = encontradas.filter((c) => c.selected)

  const buscar = async () => {
    ir("buscando")
    try {
      const res = await api.scanTokens() as { data?: ContaEncontrada[]; _internal?: Array<{ token: string }> }
      setEncontradas((res.data ?? []).map((c, i) => ({ ...c, fullToken: res._internal?.[i]?.token || c.token, selected: true })))
    } catch (e) {
      setEncontradas([])
      setErro(e instanceof Error ? e.message : "Não deu para buscar as contas")
    }
    setEtapa("resultados")
  }

  const salvar = async (acao: () => Promise<unknown>) => {
    setSalvando(true)
    setErro("")
    try {
      await acao()
      await onPronto()
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu para adicionar a conta")
    } finally {
      setSalvando(false)
    }
  }

  if (etapa === "escolha") {
    return (
      <div className="hud-passos">
        <button type="button" className="hud-passo" onClick={buscar}>
          <ScanLine size={20} />
          <span><strong>Buscar neste computador</strong><small>Usa as contas já abertas no Discord instalado</small></span>
        </button>
        <button type="button" className="hud-passo" onClick={() => ir("manual")}>
          <KeyRound size={20} />
          <span><strong>Colar um token</strong><small>Para uma conta que não está neste computador</small></span>
        </button>
      </div>
    )
  }

  if (etapa === "buscando") {
    return (
      <div className="hud-buscando" role="status">
        <Loader2 size={30} className="animate-spin" />
        <strong>Procurando contas</strong>
        <small>Discord, Canary e PTB</small>
      </div>
    )
  }

  const voltar = <Button type="button" variant="ghost" onClick={() => ir("escolha")}><ArrowLeft size={16} />Voltar</Button>

  if (etapa === "manual") {
    return (
      <form className="hud-passos" onSubmit={(e) => { e.preventDefault(); if (nome.trim() && token.trim()) salvar(() => api.addToken(nome.trim(), token.trim())) }}>
        <Campo rotulo="Nome da conta">
          <Input autoFocus aria-label="Nome da conta" placeholder="Ex: Principal" value={nome} onChange={(e) => setNome(e.target.value)} className="h-11 border-border bg-secondary/40" />
        </Campo>
        <Campo rotulo="Token" dica="Fica salvo só neste computador">
          <Input type="password" autoComplete="off" aria-label="Token" placeholder="Cole o token aqui" value={token} onChange={(e) => setToken(e.target.value)} className="h-11 border-border bg-secondary/40 font-mono" />
        </Campo>
        {erro && <Aviso tom="erro">{erro}</Aviso>}
        <footer>
          {voltar}
          <Button type="submit" disabled={salvando || !nome.trim() || !token.trim()}>
            {salvando ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}Adicionar conta
          </Button>
        </footer>
      </form>
    )
  }

  return (
    <div className="hud-passos">
      {encontradas.length > 0 ? (
        <ul className="hud-contas">
          {encontradas.map((c, i) => (
            <li key={i}>
              <button type="button" role="checkbox" aria-checked={c.selected} onClick={() => setEncontradas((l) => l.map((x, j) => (j === i ? { ...x, selected: !x.selected } : x)))}>
                <i>{c.selected && <Check size={13} strokeWidth={3} />}</i>
                <Foto nome={c.username || "?"} url={c.avatarUrl ?? null} />
                <span className="hud-lista-texto"><strong>{c.username || "Conta sem nome"}</strong><small>{c.source}</small></span>
                {c.badges?.map((b) => <Emblema key={b.name} url={b.url} nome={b.tooltip} className="h-[18px] w-[18px]" />)}
              </button>
            </li>
          ))}
        </ul>
      ) : !erro && <Vazio icone={SearchX} titulo="Nenhuma conta nova encontrada">Abra o Discord e entre na conta, ou cole o token.</Vazio>}
      {erro && <Aviso tom="erro">{erro}</Aviso>}
      <footer>
        {voltar}
        {encontradas.length > 0 ? (
          <Button disabled={salvando || !marcadas.length} onClick={() => salvar(() => api.addScannedTokens(marcadas.map((c) => ({ token: c.fullToken || c.token, username: c.username }))))}>
            {salvando ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}Adicionar {contas(marcadas.length)}
          </Button>
        ) : <Button onClick={() => ir("manual")}><KeyRound size={16} />Colar um token</Button>}
      </footer>
    </div>
  )
}
