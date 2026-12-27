import type { CSSProperties, ReactNode } from 'react'

const TRACOS = Array.from({ length: 72 }, (_, i) => i)

/** Anéis do HUD. O pai precisa ter a classe hud-nucleo e o data-fase, que definem cor e ritmo. */
export function Disco({ preenchido, pulso = 0, children }: { preenchido: number; pulso?: number; children: ReactNode }) {
  return (
    <div className="hud-nucleo-disco">
      {pulso > 0 && <span key={pulso} className="hud-nucleo-pulso" aria-hidden="true" />}
      <svg viewBox="0 0 320 320" aria-hidden="true">
        <g className="hud-tracos">
          {TRACOS.map((i) => (
            <line key={i} x1="160" y1="8" x2="160" y2={i % 6 === 0 ? 22 : 16}
              transform={`rotate(${i * 5} 160 160)`} style={{ '--i': i } as CSSProperties} data-aceso={(i / 72) * 100 < preenchido || undefined} />
          ))}
        </g>
        <circle className="hud-orbita hud-orbita-1" cx="160" cy="160" r="128" pathLength={100} />
        <circle className="hud-orbita hud-orbita-2" cx="160" cy="160" r="116" pathLength={100} />
        <circle className="hud-arco-base" cx="160" cy="160" r="100" />
        <circle className="hud-arco" cx="160" cy="160" r="100" pathLength={100} strokeDasharray={`${preenchido} 100`} transform="rotate(-90 160 160)" data-vazio={preenchido === 0 || undefined} />
      </svg>
      <div className="hud-nucleo-centro">{children}</div>
    </div>
  )
}
