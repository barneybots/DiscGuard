import { Suspense, useEffect, useState } from "react"
import { Outlet, useLocation } from "react-router-dom"
import { ErrorBoundary } from "@/components/layout/error-boundary"
import { FundoBloom } from "@/components/layout/fundo-bloom"
import { Onboarding } from "@/components/layout/onboarding"
import { CommandPalette } from "@/components/layout/command-palette"
import { PonyAtmosphere } from "@/components/layout/pony-atmosphere"
import { Entrada } from "@/components/hud/entrada"
import { Sinal } from "@/components/hud/sinal"
import { Topo } from "@/components/hud/topo"
import { Trilho } from "@/components/hud/trilho"
import { api } from "@/lib/api-client"
import { usePonteiro } from "@/lib/efeitos"
import { iniciarHud, useHud } from "@/lib/hud-store"
import { useCorPainel } from "@/hooks/use-cor-painel"
import { useRpcPresence } from "@/hooks/use-rpc"
import { useTokens } from "@/hooks/use-tokens"

/** Vale enquanto a janela existir: recarregar a página não pergunta de novo, abrir o app sim. */
const JA_ENTROU = "dg-entrou"

function Carregando() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center" role="status" aria-label="Carregando">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
    </div>
  )
}

export default function LayoutDashboard() {
  const [temConta, setTemConta] = useState<boolean | null>(null)
  const [entrou, setEntrou] = useState(() => sessionStorage.getItem(JA_ENTROU) === "1")
  /** Já passou da capa nesta janela: daqui em diante, vai direto para a escolha. */
  const [passouCapa, setPassouCapa] = useState(entrou)
  const { tokens, activeToken, loading, erro, refetch } = useTokens()

  useCorPainel()
  useEffect(iniciarHud, [])

  useEffect(() => {
    if (loading && temConta !== null) return
    if (tokens.length > 0) { setTemConta(true); return }
    api.hasAccounts()
      .then((r) => setTemConta((r.data as { hasAccounts: boolean }).hasAccounts))
      .catch(() => setTemConta(true))
  }, [loading, tokens.length, temConta])

  if (temConta === null || (entrou && loading)) {
    return <div className="relative min-h-screen bg-background"><FundoBloom /><Carregando /></div>
  }

  if (!temConta) {
    return <Onboarding onComplete={() => { setPassouCapa(true); setEntrou(false); void refetch() }} />
  }

  // Sem conta ativa (ex.: a que estava em uso foi removida), volta para a escolha.
  if (!entrou || (!activeToken && !erro)) {
    return (
      <Entrada
        key={passouCapa ? "contas" : "capa"}
        inicio={passouCapa ? "contas" : "capa"}
        onEntrar={() => {
          sessionStorage.setItem(JA_ENTROU, "1")
          setPassouCapa(true)
          setEntrou(true)
        }}
      />
    )
  }

  return <PainelApp />
}

function PainelApp() {
  const { pathname } = useLocation()
  const { fase } = useHud()
  useRpcPresence()
  usePonteiro()

  return (
    <div className="hud-raiz" data-fase={fase}>
      <div className="hud-fundo" aria-hidden="true">
        <i /><i />
        <div className="theme-bg-overlay absolute inset-0" />
        <PonyAtmosphere />
      </div>
      <Trilho />
      <Topo />
      <span key={pathname} className="hud-varredura" aria-hidden="true" />
      <main className="hud-main">
        <div className="app-content">
          <ErrorBoundary key={pathname}>
            <Suspense fallback={<Carregando />}><Outlet /></Suspense>
          </ErrorBoundary>
        </div>
      </main>
      <Sinal />
      <CommandPalette />
    </div>
  )
}
