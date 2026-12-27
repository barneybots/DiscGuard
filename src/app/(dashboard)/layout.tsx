import { useState, useEffect } from "react"
import { Outlet, useLocation } from "react-router-dom"
import { ErrorBoundary } from "@/components/layout/error-boundary"
import { FundoBloom } from "@/components/layout/fundo-bloom"
import { Onboarding } from "@/components/layout/onboarding"
import { CommandPalette } from "@/components/layout/command-palette"
import { PonyAtmosphere } from "@/components/layout/pony-atmosphere"
import { Sinal } from "@/components/hud/sinal"
import { Topo } from "@/components/hud/topo"
import { Trilho } from "@/components/hud/trilho"
import { api } from "@/lib/api-client"
import { iniciarHud, useHud } from "@/lib/hud-store"
import { useCorPainel } from "@/hooks/use-cor-painel"
import { useRpcPresence } from "@/hooks/use-rpc"
import { useTokens } from "@/hooks/use-tokens"

export default function LayoutDashboard() {
  const [checking, setChecking] = useState(true)
  const [hasAccounts, setHasAccounts] = useState(true)

  const { tokens, loading, refetch } = useTokens()
  const location = useLocation()
  const { fase } = useHud()

  useCorPainel()
  useRpcPresence()

  useEffect(iniciarHud, [])

  useEffect(() => {
    api.hasAccounts()
      .then((res) => {
        const data = res.data as { hasAccounts: boolean; count: number }
        setHasAccounts(data.hasAccounts)
      })
      .catch(() => setHasAccounts(true))
      .finally(() => setChecking(false))
  }, [])

  useEffect(() => {
    if (!loading && tokens.length === 0 && !checking) {
      api.hasAccounts()
        .then((res) => {
          const data = res.data as { hasAccounts: boolean; count: number }
          setHasAccounts(data.hasAccounts)
        })
        .catch(() => {})
    }
  }, [loading, tokens.length, checking])

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <FundoBloom />
        <div className="relative z-10 flex flex-col items-center gap-4">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <span className="text-sm text-muted-foreground">Carregando...</span>
        </div>
      </div>
    )
  }

  if (!hasAccounts) {
    return (
      <Onboarding
        onComplete={() => {
          setHasAccounts(true)
          refetch()
        }}
      />
    )
  }

  return (
    <div className="hud-raiz" data-fase={fase}>
      <div className="hud-fundo" aria-hidden="true">
        <i /><i />
        <div className="theme-bg-overlay absolute inset-0" />
        <PonyAtmosphere />
      </div>
      <Trilho />
      <Topo />
      <main className="hud-main">
        <div className="app-content">
          <ErrorBoundary key={location.pathname}>
            <Outlet />
          </ErrorBoundary>
        </div>
      </main>
      <Sinal />
      <CommandPalette />
    </div>
  )
}
