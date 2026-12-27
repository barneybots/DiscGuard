/** Níveis de tempo de Nitro e de boost, usados na Visão Geral e no Perfil. */

export interface Nivel { dias: number; nome: string; img: string }

const MES = 30.44

export const NIVEIS_NITRO: Nivel[] = ([
  [30, 'Bronze', 'bronze'], [90, 'Prata', 'prata'], [180, 'Ouro', 'ouro'], [365, 'Platina', 'platina'],
  [730, 'Diamante', 'diamante'], [1095, 'Esmeralda', 'esmeralda'], [1825, 'Rubi', 'rubi'], [2190, 'Opala', 'opala'],
] as const).map(([dias, nome, id]) => ({ dias, nome, img: `/emblemas/nitro-${id}.svg` }))

export const NIVEIS_BOOST: Nivel[] = [1, 2, 3, 6, 9, 12, 15, 18, 24]
  .map((m, i) => ({ dias: m * MES, nome: m === 1 ? '1 mês' : `${m} meses`, img: `/emblemas/boost-${i + 1}.svg` }))

export function progressoNivel(desde: string, niveis: Nivel[]) {
  const dias = (Date.now() - new Date(desde).getTime()) / 86_400_000
  const i = niveis.findIndex((n) => dias < n.dias)
  const proximo = i === -1 ? null : niveis[i]
  const atual = i === -1 ? niveis[niveis.length - 1] : i > 0 ? niveis[i - 1] : null
  const inicio = atual && proximo ? atual.dias : 0
  return {
    dias: Math.floor(dias),
    atual,
    proximo,
    faltam: proximo ? Math.ceil(proximo.dias - dias) : 0,
    progresso: proximo ? (dias - inicio) / (proximo.dias - inicio) : 1,
    quando: proximo ? new Date(new Date(desde).getTime() + proximo.dias * 86_400_000) : null,
  }
}
