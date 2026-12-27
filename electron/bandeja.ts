/** Menu que abre ao clicar com o botão direito no ícone da bandeja. */

export interface TarefaBandeja {
  id: string
  tool: string
  status: string
  progress: number
  total: number
  phase?: string
  lastMessage?: string
  subAction?: string
}

export interface DadosBandeja {
  tasks: TarefaBandeja[]
  monitoredUsers: number
  activeSessions: number
  connectedTokens: number
  totalTokens: number
}

const FERRAMENTAS: Record<string, string> = {
  'limpar-dm': 'Limpar DM',
  'limpar-dm-amigos': 'Limpar DM dos Amigos',
  'limpar-dms-abertas': 'Limpar DMs Abertas',
  'limpar-package': 'Limpar Package',
  'abrir-dms': 'Abrir DMs',
  'fechar-dms': 'Fechar DMs',
  'backup': 'Backup',
  'remover-amigos': 'Remover Amigos',
  'remover-servidores': 'Sair de Servidores',
  'clonar-servidor': 'Clonar Servidor',
  'scraper-icons': 'Scraper Ícones',
  'call-utils': 'Ferramenta de Call',
  'package-analytics': 'Análise de Package',
  'prefix-commands': 'Prefix Commands',
}

const COMANDOS: Record<string, string> = {
  cl: 'Apagar mensagens',
  coleira: 'Coleira',
  proteger: 'Proteger',
  apelido: 'Apelido',
  elevador: 'Elevador',
  stalkear: 'Stalkear',
  farm: 'Farm',
}

const FASES: Record<string, string> = {
  fetching: 'Buscando',
  deleting: 'Apagando',
  backup: 'Salvando backup',
  'backup-media': 'Baixando mídia',
  'backup-saving': 'Salvando backup',
}

export const LARGURA = 272
const MAX_TAREFAS = 4

export function nomeTarefa(t: TarefaBandeja): string {
  if (t.tool === 'prefix-commands' && t.subAction) return COMANDOS[t.subAction] ?? t.subAction
  return FERRAMENTAS[t.tool] ?? t.tool
}

export const porcentagemTarefa = (t: TarefaBandeja) => Math.min(100, Math.round((t.progress / t.total) * 100))

const emAndamento = (d: DadosBandeja) => d.tasks.filter((t) => t.status === 'running' || t.status === 'paused')

/** As mensagens trazem nomes de outras pessoas, e esta janela tem acesso ao Node. */
const texto = (v: unknown) =>
  String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** Tem que bater com as alturas do CSS abaixo. */
export function alturaBandeja(d: DadosBandeja): number {
  const n = emAndamento(d).length
  const lista = n === 0 ? 40 : Math.min(n, MAX_TAREFAS) * 58 + (n > MAX_TAREFAS ? 26 : 0) + 8
  return 2 + 56 + 58 + lista + 1 + 88
}

export function htmlBandeja(d: DadosBandeja, icone: string, versao: string, animar = true): string {
  const tarefas = emAndamento(d)
  const linhas = tarefas.slice(0, MAX_TAREFAS).map((t) => {
    const continua = !(t.total > 0)
    const pausada = t.status === 'paused'
    const pct = continua ? 0 : porcentagemTarefa(t)
    const detalhe = pausada ? 'Pausada'
      : continua ? t.lastMessage || 'Rodando'
      : `${FASES[t.phase ?? ''] ? FASES[t.phase ?? ''] + ', ' : ''}${t.progress.toLocaleString('pt-BR')} de ${t.total.toLocaleString('pt-BR')}`
    return `<li${pausada ? ' class="pausada"' : ''}>
      <div><strong>${texto(nomeTarefa(t))}</strong><b>${continua ? '<i class="vivo"></i>' : `${pct}%`}</b></div>
      <span>${texto(detalhe)}</span>
      ${continua ? '' : `<div class="barra"><i style="transform:scaleX(${pct / 100})"></i></div>`}
    </li>`
  }).join('')

  const numero = (valor: string, rotulo: string, ativo: boolean) =>
    `<div><b${ativo ? ' class="ativo"' : ''}>${valor}</b><span>${rotulo}</span></div>`

  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><style>
*{margin:0;padding:0;box-sizing:border-box}
html,body{background:transparent;overflow:hidden}
body{font:13px/1.3 'Segoe UI Variable Text','Segoe UI',system-ui,sans-serif;color:#f4f5f8;user-select:none}
.menu{border:1px solid rgba(255,255,255,.13);border-radius:16px;overflow:hidden;background:linear-gradient(160deg,#20222f,#12131b 60%)}
.entra{animation:entra .22s cubic-bezier(.16,1,.3,1)}
@keyframes entra{from{opacity:0;transform:translateY(8px)}}
header{height:56px;display:flex;align-items:center;gap:10px;padding:0 14px}
header img{width:28px;height:28px}
header strong{flex:1;font-size:14px;font-weight:600}
header span{font-size:12px;color:#9a9eac}
.numeros{height:58px;display:grid;grid-template-columns:repeat(3,1fr);padding:4px 14px 0;border-bottom:1px solid rgba(255,255,255,.09)}
.numeros b{display:block;font-size:17px;font-weight:600;font-variant-numeric:tabular-nums}
.numeros b.ativo{color:#46d9a0}
.numeros span{font-size:12px;color:#9a9eac}
ul{list-style:none;padding:4px 14px}
li{height:58px;padding-top:8px}
li>div:first-child{display:flex;justify-content:space-between;align-items:center;gap:10px}
li strong{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
li b{font-weight:600;font-variant-numeric:tabular-nums;color:#a5abff}
li>span{display:block;font-size:12px;color:#9a9eac;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.barra{height:3px;margin-top:6px;border-radius:2px;background:rgba(255,255,255,.12);overflow:hidden}
.barra i{display:block;height:100%;background:#8b93ff;transform-origin:left}
.pausada b{color:#f5b95a}.pausada .barra i{background:#f5b95a}
.vivo{display:block;width:8px;height:8px;border-radius:50%;background:#46d9a0;animation:pulsa 1.6s ease-in-out infinite}
.pausada .vivo{background:#f5b95a;animation:none}
@keyframes pulsa{50%{opacity:.35}}
p{height:40px;display:grid;place-items:center;font-size:12px;color:#9a9eac}
.mais{height:26px;margin-top:-4px}
nav{border-top:1px solid rgba(255,255,255,.09);padding:6px}
button{width:100%;height:38px;display:flex;align-items:center;gap:10px;padding:0 10px;border:0;border-radius:10px;background:none;color:inherit;font:inherit;cursor:pointer}
button:hover,button:focus-visible{background:rgba(255,255,255,.09);outline:0}
button.sair:hover,button.sair:focus-visible{background:rgba(255,107,112,.16);color:#ff8e92}
svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;opacity:.75}
@media (prefers-reduced-motion:reduce){.entra,.vivo{animation:none}}
</style></head><body>
<div class="menu${animar ? ' entra' : ''}">
  <header><img src="${icone}" alt=""><strong>DiscGuard</strong><span>${texto(versao)}</span></header>
  <div class="numeros">
    ${numero(`${d.connectedTokens}/${d.totalTokens}`, 'Contas', d.connectedTokens > 0)}
    ${numero(String(d.monitoredUsers), 'Monitorados', false)}
    ${numero(String(d.activeSessions), 'Em call', d.activeSessions > 0)}
  </div>
  ${linhas ? `<ul>${linhas}</ul>${tarefas.length > MAX_TAREFAS ? `<p class="mais">Mais ${tarefas.length - MAX_TAREFAS} rodando</p>` : ''}` : '<p>Nenhuma tarefa rodando</p>'}
  <nav>
    <button onclick="enviar('show')"><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18"/></svg>Abrir painel</button>
    <button class="sair" onclick="enviar('quit')"><svg viewBox="0 0 24 24"><path d="M9 21H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3h3M16 17l5-5-5-5M21 12H9"/></svg>Sair</button>
  </nav>
</div>
<script>function enviar(acao){require('electron').ipcRenderer.send('tray-action',acao)}</script>
</body></html>`
}
