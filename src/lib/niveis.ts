/** Níveis de tempo de Nitro e de boost, contados por mês de calendário, como no Discord. */

export interface Nivel { meses: number; nome: string; img: string; cor: string }

export const NIVEIS_NITRO: Nivel[] = ([
  [1, 'Bronze', 'bronze', '#e07a30'], [3, 'Prata', 'prata', '#a9b8c2'], [6, 'Ouro', 'ouro', '#f8a012'], [12, 'Platina', 'platina', '#3aa9ff'],
  [24, 'Diamante', 'diamante', '#9a6bff'], [36, 'Esmeralda', 'esmeralda', '#43cf1c'], [60, 'Rubi', 'rubi', '#ff3f72'], [72, 'Opala', 'opala', '#7d9bff'],
] as const).map(([meses, nome, id, cor]) => ({ meses, nome, cor, img: `/emblemas/nitro-${id}.svg` }))

export const NIVEIS_BOOST: Nivel[] = [1, 2, 3, 6, 9, 12, 15, 18, 24]
  .map((meses, i) => ({ meses, nome: meses === 1 ? '1 mês' : `${meses} meses`, cor: '#f26fee', img: `/emblemas/boost-${i + 1}.svg` }))

/** Mesmo dia, meses depois. 31 de janeiro + 1 mês = último dia de fevereiro. */
export function somarMeses(data: Date, meses: number): Date {
  const d = new Date(data)
  const dia = d.getDate()
  d.setDate(1)
  d.setMonth(d.getMonth() + meses)
  d.setDate(Math.min(dia, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))
  return d
}

export function progressoNivel(desde: string, niveis: Nivel[], agora = Date.now()) {
  const inicio = new Date(desde)
  const datas = niveis.map((n) => somarMeses(inicio, n.meses))
  const i = datas.findIndex((d) => d.getTime() > agora)
  /** Quantos níveis já foram alcançados. */
  const feitos = i === -1 ? niveis.length : i
  const quando = datas[feitos] ?? null
  const partida = (datas[feitos - 1] ?? inicio).getTime()
  return {
    datas,
    feitos,
    atual: niveis[feitos - 1] ?? null,
    proximo: niveis[feitos] ?? null,
    quando,
    faltam: quando ? Math.ceil((quando.getTime() - agora) / 86_400_000) : 0,
    progresso: quando ? Math.max(0, (agora - partida) / (quando.getTime() - partida)) : 1,
  }
}
