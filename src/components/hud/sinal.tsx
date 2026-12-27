import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useHud, type HudEstado } from '@/lib/hud-store'

const PASSO = 3 // px entre amostras

/**
 * Linha de sinal: tarefa rodando vira uma onda contínua e cada evento real, um pico.
 * Sem nada acontecendo ela fica reta e o desenho para, sem gastar CPU.
 */
function Onda({ pulso, fase }: Pick<HudEstado, 'pulso' | 'fase'>) {
  const ref = useRef<HTMLCanvasElement>(null)
  const pico = useRef(0)
  const forca = useRef(0)
  const acordar = useRef<() => void>(() => {})

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const reduzido = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let amostras: number[] = []
    let quadro = 0
    let ultimo = 0
    let amplitude = 0
    let passo = 0

    const desenhar = () => {
      const { clientWidth: w, clientHeight: h } = canvas
      ctx.clearRect(0, 0, w, h)
      const y = (a: number) => h / 2 - Math.max(-1, Math.min(1, a)) * (h / 2 - 2)
      ctx.beginPath()
      // Curva pelos pontos médios: a linha sai lisa, sem quinas.
      amostras.forEach((a, i) => {
        const prox = amostras[i + 1] ?? a
        ctx.quadraticCurveTo(i * PASSO, y(a), (i + 0.5) * PASSO, (y(a) + y(prox)) / 2)
      })
      ctx.strokeStyle = getComputedStyle(canvas).color
      ctx.lineWidth = 1.5
      ctx.lineJoin = 'round'
      ctx.stroke()
    }

    const medir = () => {
      const { clientWidth: w, clientHeight: h } = canvas
      const dpr = window.devicePixelRatio || 1
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const n = Math.ceil(w / PASSO) + 1
      amostras = [...Array(Math.max(0, n - amostras.length)).fill(0), ...amostras.slice(-n)]
      desenhar()
    }

    const animar = (t: number) => {
      quadro = 0
      if (t - ultimo > 28) {
        ultimo = t
        const e = pico.current
        pico.current = Math.abs(e) < 0.04 ? 0 : -e * 0.72
        amostras.shift()
        amplitude += (forca.current - amplitude) * 0.06
        if (!forca.current && amplitude < 0.01) amplitude = 0
        passo++
        amostras.push(e + amplitude * Math.sin(passo * 0.3) * (0.7 + 0.3 * Math.sin(passo * 0.07)))
        desenhar()
      }
      if (forca.current || amplitude || pico.current !== 0 || amostras.some((a) => a !== 0)) quadro = requestAnimationFrame(animar)
    }

    acordar.current = () => {
      if (!reduzido && !quadro) quadro = requestAnimationFrame(animar)
    }
    medir()
    const obs = new ResizeObserver(medir)
    obs.observe(canvas)
    return () => { obs.disconnect(); cancelAnimationFrame(quadro) }
  }, [])

  useEffect(() => {
    if (!pulso) return
    pico.current = fase === 'error' ? 1 : 0.8
    acordar.current()
  }, [pulso, fase])

  useEffect(() => {
    forca.current = fase === 'working' ? 0.55 : 0
    acordar.current()
  }, [fase])

  return <canvas ref={ref} className="hud-onda" aria-hidden="true" />
}

function Relogio() {
  const [agora, setAgora] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setAgora(new Date()), 10_000)
    return () => clearInterval(t)
  }, [])
  return <time>{agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time>
}

/** Faixa inferior: último evento, linha de sinal e tarefas em andamento. */
export function Sinal() {
  const { eventos, tarefas, pulso, fase } = useHud()
  const ultimo = eventos[0]
  return (
    <footer className="hud-sinal hud-vidro">
      <div className="hud-sinal-evento" data-tom={ultimo?.tom} aria-live="polite">
        <i aria-hidden="true" />
        <span key={ultimo?.id ?? 0} title={ultimo?.detalhe}>
          {ultimo ? <>{ultimo.titulo}{ultimo.detalhe && <small>{ultimo.detalhe}</small>}</> : 'Nenhum evento nesta sessão'}
        </span>
      </div>
      <Onda pulso={pulso} fase={fase} />
      <Link to="/tasks">{tarefas.length === 0 ? 'Nenhuma tarefa' : `${tarefas.length} ${tarefas.length === 1 ? 'tarefa' : 'tarefas'}`}</Link>
      <Relogio />
    </footer>
  )
}
