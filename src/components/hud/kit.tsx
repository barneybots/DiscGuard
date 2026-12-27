import { useCallback, useState, type ComponentType, type DragEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Ban, Check, FileArchive, Loader2, Play, RotateCcw, Upload, X } from 'lucide-react'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { useTokens } from '@/hooks/use-tokens'
import { nomeConta, useHud } from '@/lib/hud-store'
import { cn } from '@/lib/utils'
import { Contador } from './contador'
import { Disco } from './disco'

/**
 * Peças das telas internas. Usam as cores do tema ativo (ver o fim de hud.css),
 * então servem tanto ao HUD quanto aos temas decorativos.
 */

type Icone = ComponentType<{ size?: number | string; className?: string }>

const PAINEL = 'hud-bloco rounded-xl border border-border bg-card/40'

export function Painel({ icone: I, titulo, descricao, acoes, className, children }: {
  icone?: Icone
  titulo?: ReactNode
  descricao?: ReactNode
  acoes?: ReactNode
  className?: string
  children?: ReactNode
}) {
  return (
    <section className={cn(PAINEL, className)}>
      {(titulo || acoes) && (
        <header className="hud-bloco-topo">
          {I && <I size={18} />}
          <div>
            {titulo && <h2>{titulo}</h2>}
            {descricao && <p>{descricao}</p>}
          </div>
          {acoes && <div className="hud-bloco-acoes">{acoes}</div>}
        </header>
      )}
      {children}
    </section>
  )
}

/** Ferramenta parada: o que configurar à esquerda, a partida à direita. */
export function Ferramenta({ icone: I, descricao, partida, children, depois }: {
  icone: Icone
  descricao: string
  partida: ReactNode
  children: ReactNode
  depois?: ReactNode
}) {
  return (
    <div className="hud-tela">
      <div className="hud-ferramenta">
        <section className={cn(PAINEL, 'hud-ferramenta-form')}>
          <p className="hud-ferramenta-intro"><I size={18} /><span>{descricao}</span></p>
          {children}
        </section>
        {partida}
      </div>
      {depois}
    </div>
  )
}

export interface Pergunta { titulo: string; texto: ReactNode; acao: string }

/** Pergunta antes de fazer algo que não volta. O botão passado em children abre a pergunta. */
export function Confirmar({ titulo, texto, acao, onConfirmar, children }: Pergunta & { onConfirmar: () => void; children: ReactNode }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{titulo}</AlertDialogTitle>
          <AlertDialogDescription>{texto}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirmar} className="bg-destructive text-white hover:bg-destructive/90">{acao}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function Partida({ confirmar, rotulo, rotuloCarregando, icone: I = Play, onIniciar, desativado, carregando, perigo, semConta, aviso, erro, delay, children }: {
  /** Pergunta antes de iniciar. */
  confirmar?: Pergunta | false
  rotulo: string
  rotuloCarregando?: string
  icone?: Icone
  onIniciar: () => void
  desativado?: boolean
  carregando?: boolean
  perigo?: boolean
  /** A ferramenta funciona sem conta conectada. */
  semConta?: boolean
  aviso?: ReactNode
  erro?: string | null
  delay?: number
  children?: ReactNode
}) {
  const { activeToken } = useTokens()
  const botao = (
    <Button onClick={confirmar ? undefined : onIniciar} disabled={desativado || carregando || (!semConta && !activeToken)} variant={perigo ? 'destructive' : 'default'} className="hud-partida-botao">
      {carregando ? <Loader2 size={18} className="animate-spin" /> : <I size={18} />}
      {carregando ? rotuloCarregando ?? 'Iniciando...' : rotulo}
    </Button>
  )
  return (
    <aside className={cn(PAINEL, 'hud-partida')}>
      {semConta ? null : activeToken ? (
        <div className="hud-partida-conta">
          <Avatar className="h-11 w-11">
            <AvatarImage src={activeToken.avatarUrl} alt="" />
            <AvatarFallback>{nomeConta(activeToken).charAt(0).toUpperCase()}</AvatarFallback>
          </Avatar>
          <div><small>Executar com</small><strong>{nomeConta(activeToken)}</strong></div>
        </div>
      ) : (
        <Aviso>Conecte uma conta para usar esta ferramenta.</Aviso>
      )}
      {delay !== undefined && (
        <p className="hud-partida-linha">
          <span>Delay</span><strong>{delay} ms</strong><Link to="/configuracoes">Alterar</Link>
        </p>
      )}
      {children}
      {aviso && <Aviso tom={perigo ? 'erro' : 'aviso'}>{aviso}</Aviso>}
      {erro && <Aviso tom="erro">{erro}</Aviso>}
      {confirmar ? (
        <Confirmar {...confirmar} texto={<>{confirmar.texto}{activeToken && !semConta && <> Conta usada: <strong>{nomeConta(activeToken)}</strong>.</>}</>} onConfirmar={onIniciar}>{botao}</Confirmar>
      ) : botao}
    </aside>
  )
}

export function Aviso({ tom = 'aviso', children, acao }: { tom?: 'aviso' | 'erro' | 'ok' | 'neutro'; children: ReactNode; acao?: ReactNode }) {
  return (
    <div className="hud-aviso" data-tom={{ aviso: 'warn', erro: 'error', ok: 'success', neutro: 'info' }[tom]} role={tom === 'erro' ? 'alert' : undefined}>
      {tom === 'ok' ? <Check size={16} /> : <AlertTriangle size={16} />}
      <div>{children}</div>
      {acao}
    </div>
  )
}

export function Campo({ rotulo, dica, children }: { rotulo: string; dica?: ReactNode; children: ReactNode }) {
  return (
    <div className="hud-campo">
      <label>{rotulo}</label>
      {children}
      {dica && <p>{dica}</p>}
    </div>
  )
}

/** Campo de ID do Discord, com um botão opcional para escolher da lista. */
export function CampoId({ rotulo, dica, valor, onChange, placeholder, desativado, children }: {
  rotulo: string
  dica?: ReactNode
  valor: string
  onChange: (v: string) => void
  placeholder?: string
  desativado?: boolean
  children?: ReactNode
}) {
  return (
    <Campo rotulo={rotulo} dica={dica}>
      <div className="hud-campo-linha">
        <Input value={valor} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} disabled={desativado} aria-label={rotulo} className="h-11 border-border bg-secondary/40 font-mono text-sm" />
        {children}
      </div>
    </Campo>
  )
}

export function Opcoes({ children }: { children: ReactNode }) {
  return <div className="hud-opcoes">{children}</div>
}

export function Opcao({ icone: I, titulo, descricao, ativo, onChange, dentro, desativado }: {
  icone?: Icone
  titulo: string
  descricao?: string
  ativo: boolean
  onChange: (v: boolean) => void
  dentro?: boolean
  desativado?: boolean
}) {
  return (
    <label className="hud-opcao" data-dentro={dentro || undefined} data-ativo={ativo || undefined}>
      {I && <I size={17} />}
      <span><strong>{titulo}</strong>{descricao && <small>{descricao}</small>}</span>
      <Switch checked={ativo} onCheckedChange={onChange} disabled={desativado} aria-label={titulo} />
    </label>
  )
}

export function Escolhas<T extends string>({ rotulo, valor, onChange, opcoes, desativado }: {
  rotulo: string
  valor: T
  onChange: (v: T) => void
  opcoes: ReadonlyArray<{ id: T; titulo: string; desc?: string; icone?: ReactNode }>
  desativado?: boolean
}) {
  return (
    <div className="hud-escolhas" role="radiogroup" aria-label={rotulo}>
      {opcoes.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={o.id === valor} disabled={desativado} onClick={() => onChange(o.id)}>
          <span>{o.icone}{o.titulo}</span>
          {o.desc && <small>{o.desc}</small>}
        </button>
      ))}
    </div>
  )
}

export function SoltarZip({ caminho, onChange }: { caminho: string; onChange: (caminho: string) => void }) {
  const [sobre, setSobre] = useState(false)

  const arrastar = useCallback((e: DragEvent, dentro: boolean) => {
    e.preventDefault()
    e.stopPropagation()
    setSobre(dentro)
  }, [])

  const soltar = (e: DragEvent) => {
    arrastar(e, false)
    const arquivo = e.dataTransfer.files[0]
    if (!arquivo?.name.endsWith('.zip')) return
    const p = window.electronAPI?.webUtils.getPathForFile(arquivo)
    if (p) onChange(p)
  }

  const escolher = async () => {
    const p = await window.electronAPI?.dialog.openFile([{ name: 'ZIP files', extensions: ['zip'] }])
    if (p) onChange(p)
  }

  return (
    <div className="hud-zip" data-sobre={sobre || undefined} data-cheio={!!caminho || undefined}
      onDragOver={(e) => arrastar(e, true)} onDragLeave={(e) => arrastar(e, false)} onDrop={soltar}>
      {caminho ? (
        <>
          <FileArchive size={24} />
          <div><strong>{caminho.split(/[/\\]/).pop()}</strong><small title={caminho}>{caminho}</small></div>
          <Button variant="ghost" size="icon" onClick={() => onChange('')} aria-label="Remover arquivo"><X size={15} /></Button>
        </>
      ) : (
        <button type="button" onClick={escolher}>
          <Upload size={26} />
          <strong>Arraste o arquivo ZIP aqui</strong>
          <small>ou clique para selecionar</small>
        </button>
      )}
    </div>
  )
}

export const ComoObterPackage = () => (
  <p className="hud-nota"><strong>Como obter:</strong> Discord → Configurações → Dados e privacidade → Solicitar dados. Marque "Mensagens" e aguarde o ZIP no e-mail.</p>
)

export interface Numero {
  rotulo: string
  valor: ReactNode
  sufixo?: ReactNode
  tom?: 'info' | 'success' | 'warn' | 'error'
}

export function Numeros({ itens, className }: { itens: Array<Numero | false | null | undefined>; className?: string }) {
  return (
    <dl className={cn('hud-dados', className)}>
      {itens.filter((n): n is Numero => !!n).map((n) => (
        <div key={n.rotulo} data-tom={n.tom}>
          <dt>{n.rotulo}</dt>
          <dd>{typeof n.valor === 'number' ? <Contador valor={n.valor} duracao={450} /> : n.valor}{n.sufixo && <small>{n.sufixo}</small>}</dd>
        </div>
      ))}
    </dl>
  )
}

export function Vazio({ icone: I, titulo, children, acao }: { icone: Icone; titulo: string; children?: ReactNode; acao?: ReactNode }) {
  return (
    <div className="hud-nada">
      <I size={30} />
      <strong>{titulo}</strong>
      {children && <p>{children}</p>}
      {acao}
    </div>
  )
}

/** Ferramenta em andamento ou terminada: o núcleo mostra o progresso, os números ficam ao lado. */
export function Execucao({ estado, titulo, detalhe, pct, avatar, icone: I, numeros, onCancelar, cancelar = 'Cancelar', onReiniciar, reiniciar = 'Voltar', avisos, acoes, children }: {
  estado: 'rodando' | 'concluido' | 'erro'
  titulo: ReactNode
  detalhe?: ReactNode
  /** null = sem total conhecido */
  pct?: number | null
  avatar?: { nome: string; url?: string | null } | null
  icone: Icone
  numeros?: Array<Numero | false | null | undefined>
  onCancelar?: () => void
  cancelar?: string
  avisos?: string[]
  /** Botões extras no rodapé, enquanto roda */
  acoes?: ReactNode
  onReiniciar?: () => void
  reiniciar?: string
  children?: ReactNode
}) {
  const { pulso } = useHud()
  const cancelada = estado === 'erro' && typeof detalhe === 'string' && /cancelad/i.test(detalhe)
  const fase = estado === 'rodando' ? 'working' : estado === 'concluido' ? 'success' : cancelada ? 'offline' : 'error'
  const rodando = estado === 'rodando'

  return (
    <div className="hud-tela">
      <section className={cn(PAINEL, 'hud-execucao')} data-fase={fase}>
        <div className="hud-nucleo" data-fase={fase}>
          <Disco preenchido={estado === 'concluido' ? 100 : pct ?? 0} pulso={rodando ? pulso : 0}>
            {avatar ? (
              <Avatar className="h-full w-full">
                <AvatarImage src={avatar.url || undefined} alt="" />
                <AvatarFallback className="text-3xl">{avatar.nome.charAt(0).toUpperCase() || '?'}</AvatarFallback>
              </Avatar>
            ) : fase === 'success' ? <Check size={46} /> : fase === 'error' ? <X size={46} /> : fase === 'offline' ? <Ban size={42} /> : <I size={42} />}
          </Disco>
        </div>
        <div className="hud-execucao-info">
          <header role="status">
            <h2>{cancelada ? 'Cancelada' : titulo}</h2>
            {rodando && pct != null && <output>{pct}%</output>}
            {detalhe && <p>{cancelada ? 'Você interrompeu antes do fim.' : detalhe}</p>}
          </header>
          {numeros && <Numeros itens={numeros} />}
          {children}
          {avisos?.map((a) => <Aviso key={a}>{a}</Aviso>)}
          <footer>
            {rodando && acoes}
            {rodando && onCancelar && <Button variant="outline" onClick={onCancelar}><Ban size={16} />{cancelar}</Button>}
            {!rodando && onReiniciar && (
              <Button onClick={onReiniciar}><RotateCcw size={16} />{estado === 'erro' && !cancelada ? 'Tentar novamente' : reiniciar}</Button>
            )}
          </footer>
        </div>
      </section>
    </div>
  )
}

export const velocidade = (feitos: number, segundos: number) => (segundos > 0 ? (feitos / segundos).toFixed(1) : '0')

/** Troca de aba ou filtro em uma linha. */
export function Abas<T extends string>({ rotulo, valor, onChange, opcoes }: {
  rotulo: string
  valor: T
  onChange: (v: T) => void
  opcoes: ReadonlyArray<{ id: T; titulo: string; icone?: Icone; total?: number }>
}) {
  return (
    <div className="hud-abas" role="group" aria-label={rotulo}>
      {opcoes.map(({ id, titulo, icone: I, total }) => (
        <button key={id} type="button" aria-pressed={id === valor} onClick={() => onChange(id)}>
          {I && <I size={15} />}{titulo}{total !== undefined && <small>{total}</small>}
        </button>
      ))}
    </div>
  )
}
