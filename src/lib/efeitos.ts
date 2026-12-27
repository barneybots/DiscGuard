import { useEffect } from 'react'
import { flushSync } from 'react-dom'

export const semMovimento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Troca de tela contínua: elementos com o mesmo view-transition-name viajam de um lugar ao outro. */
export function transicao(mudar: () => void) {
  if (semMovimento() || document.hidden || !('startViewTransition' in document)) { mudar(); return }
  document.startViewTransition(() => flushSync(mudar)).ready.catch(() => {})
}

const PAINEIS = '.hud-painel, .hud-bloco, .hud-cartao'

/** A borda do painel acende perto do mouse e os anéis do núcleo inclinam na direção dele. */
export function usePonteiro() {
  useEffect(() => {
    if (semMovimento()) return
    let quadro = 0
    let ultimo: PointerEvent | null = null

    const aplicar = () => {
      quadro = 0
      const e = ultimo
      if (!e) return
      const painel = (e.target as Element | null)?.closest?.<HTMLElement>(PAINEIS)
      if (painel) {
        const r = painel.getBoundingClientRect()
        painel.style.setProperty('--lx', `${e.clientX - r.left}px`)
        painel.style.setProperty('--ly', `${e.clientY - r.top}px`)
      }
      // Só nos próprios anéis: uma variável na raiz recalcularia a página inteira a cada movimento.
      const disco = document.querySelector<HTMLElement>('.hud-nucleo-disco')
      if (disco) {
        disco.style.setProperty('--mx', ((e.clientX / window.innerWidth) * 2 - 1).toFixed(3))
        disco.style.setProperty('--my', ((e.clientY / window.innerHeight) * 2 - 1).toFixed(3))
      }
    }
    const mover = (e: PointerEvent) => {
      ultimo = e
      if (!quadro) quadro = requestAnimationFrame(aplicar)
    }
    window.addEventListener('pointermove', mover, { passive: true })
    return () => { window.removeEventListener('pointermove', mover); cancelAnimationFrame(quadro) }
  }, [])
}
