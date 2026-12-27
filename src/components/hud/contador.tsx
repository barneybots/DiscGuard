import { useEffect, useRef, useState } from 'react'
import { semMovimento } from '@/lib/efeitos'

const ptBR = (n: number) => n.toLocaleString('pt-BR')

/** Número que corre do valor anterior até o novo. */
export function Contador({ valor, formatar = ptBR, duracao = 900 }: { valor: number; formatar?: (n: number) => string; duracao?: number }) {
  // Frações (ex.: 1,5/s) não correm: arredondar no caminho mostraria um número errado.
  const direto = !Number.isInteger(valor)
  const [visivel, setVisivel] = useState(0)
  const atual = useRef(0)
  useEffect(() => {
    const de = atual.current
    if (direto || de === valor) return
    if (semMovimento() || document.hidden) {
      atual.current = valor
      setVisivel(valor)
      return
    }
    const inicio = performance.now()
    let quadro = requestAnimationFrame(function passo(t) {
      const p = Math.min(1, Math.max(0, (t - inicio) / duracao))
      atual.current = Math.round(de + (valor - de) * (1 - (1 - p) ** 4))
      setVisivel(atual.current)
      if (p < 1) quadro = requestAnimationFrame(passo)
    })
    return () => cancelAnimationFrame(quadro)
  }, [valor, direto, duracao])
  return <>{formatar(direto ? valor : visivel)}</>
}
