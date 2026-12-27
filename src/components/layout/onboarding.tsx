import type { CSSProperties } from "react"
import { Minus, Square, X } from "lucide-react"
import { AdicionarConta } from "./adicionar-conta"

const regiao = (v: "drag" | "no-drag") => ({ WebkitAppRegion: v }) as CSSProperties

export function Onboarding({ onComplete }: { onComplete: () => void }) {
  const janela = window.electronAPI?.window
  return (
    <div className="hud-raiz hud-boas">
      <div className="hud-fundo" aria-hidden="true"><i /><i /></div>
      <div className="hud-boas-barra" style={regiao("drag")}>
        {janela && (
          <div className="hud-janela" role="group" aria-label="Controles da janela" style={regiao("no-drag")}>
            <button type="button" onClick={() => janela.minimize()} aria-label="Minimizar"><Minus size={15} /></button>
            <button type="button" onClick={() => janela.maximize()} aria-label="Maximizar"><Square size={12} /></button>
            <button type="button" onClick={() => janela.close()} aria-label="Fechar"><X size={15} /></button>
          </div>
        )}
      </div>
      <main>
        <img src="/icon.png" alt="" width={104} height={104} />
        <h1>Bem-vindo ao DiscGuard</h1>
        <p>Conecte uma conta do Discord para começar.</p>
        <section className="hud-vidro"><AdicionarConta onPronto={onComplete} /></section>
      </main>
    </div>
  )
}
