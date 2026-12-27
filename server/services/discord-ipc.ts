import net from 'net'
import { randomUUID } from 'crypto'

const ABRIR = 0
const QUADRO = 1
const FECHAR = 2
const PING = 3
const PONG = 4

const CANAIS = 10
// O Discord aceita cerca de uma conexão a cada 30 s e põe as outras em fila, sem avisar.
const ESPERA = 75_000
const ID_INVALIDO = 4000

export type MotivoRpc = 'fechado' | 'id-invalido' | 'sem-conta' | 'sem-resposta'

export class ErroRpc extends Error {
  constructor(public motivo: MotivoRpc, detalhe: string = motivo) {
    super(detalhe)
  }
}

function caminho(canal: number): string {
  if (process.platform === 'win32') return `\\\\?\\pipe\\discord-ipc-${canal}`
  const { XDG_RUNTIME_DIR, TMPDIR, TMP, TEMP } = process.env
  return `${(XDG_RUNTIME_DIR || TMPDIR || TMP || TEMP || '/tmp').replace(/\/$/, '')}/discord-ipc-${canal}`
}

function empacotar(op: number, dados: unknown): Buffer {
  const corpo = Buffer.from(JSON.stringify(dados))
  const cabeca = Buffer.alloc(8)
  cabeca.writeInt32LE(op, 0)
  cabeca.writeInt32LE(corpo.length, 4)
  return Buffer.concat([cabeca, corpo])
}

/** Conexão local com o Discord do computador, usada só para o Rich Presence. */
export class ConexaoDiscord {
  private resto = Buffer.alloc(0)
  aoFechar: (() => void) | null = null
  aoErrar: ((mensagem: string) => void) | null = null

  private constructor(private socket: net.Socket) {}

  /** Usa o primeiro Discord aberto que aceitar o ID (normal, PTB ou Canary). */
  static async abrir(appId: string, sinal: AbortSignal): Promise<ConexaoDiscord> {
    let falha = new ErroRpc('fechado')
    for (let canal = 0; canal < CANAIS; canal++) {
      try {
        return await ConexaoDiscord.tentar(canal, appId, sinal)
      } catch (e) {
        const erro = e as ErroRpc
        if (sinal.aborted || erro.motivo === 'id-invalido') throw erro
        if (erro.motivo !== 'fechado') falha = erro
      }
    }
    throw falha
  }

  private static tentar(canal: number, appId: string, sinal: AbortSignal): Promise<ConexaoDiscord> {
    return new Promise((resolve, reject) => {
      const socket = net.createConnection(caminho(canal))
      const conexao = new ConexaoDiscord(socket)
      let pronta = false
      const falhar = (erro: ErroRpc) => {
        clearTimeout(limite)
        sinal.removeEventListener('abort', cancelar)
        reject(erro)
        socket.destroy()
      }
      const cancelar = () => falhar(new ErroRpc('sem-resposta'))
      const limite = setTimeout(cancelar, ESPERA)
      sinal.addEventListener('abort', cancelar)

      socket.on('connect', () => socket.write(empacotar(ABRIR, { v: 1, client_id: appId })))
      socket.on('error', () => { if (!pronta) falhar(new ErroRpc('fechado')) })
      socket.on('close', () => {
        if (pronta) conexao.aoFechar?.()
        else falhar(new ErroRpc('sem-resposta'))
      })
      socket.on('data', (pedaco) => conexao.ler(pedaco, (op, dados) => {
        if (op === PING) socket.write(empacotar(PONG, dados))
        else if (op === FECHAR) {
          if (pronta) socket.destroy()
          else falhar(new ErroRpc(dados?.code === ID_INVALIDO ? 'id-invalido' : 'sem-conta', dados?.message))
        } else if (op === QUADRO && dados?.evt === 'READY') {
          pronta = true
          clearTimeout(limite)
          sinal.removeEventListener('abort', cancelar)
          resolve(conexao)
        } else if (op === QUADRO && dados?.evt === 'ERROR') conexao.aoErrar?.(dados.data?.message || 'erro')
      }))
    })
  }

  /** O Discord pode juntar ou partir mensagens; só entrega as que chegaram inteiras. */
  private ler(pedaco: Buffer, entregar: (op: number, dados: any) => void) {
    this.resto = Buffer.concat([this.resto, pedaco])
    while (this.resto.length >= 8) {
      const fim = 8 + this.resto.readInt32LE(4)
      if (this.resto.length < fim) return
      const op = this.resto.readInt32LE(0)
      const texto = this.resto.subarray(8, fim).toString('utf-8')
      this.resto = this.resto.subarray(fim)
      try { entregar(op, JSON.parse(texto)) } catch { /* mensagem estragada: ignora só ela */ }
    }
  }

  /** `null` apaga o status e mantém a conexão. */
  mostrar(activity: unknown) {
    this.socket.write(empacotar(QUADRO, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity }, nonce: randomUUID() }))
  }

  fechar() {
    this.aoFechar = null
    this.socket.destroy()
  }
}
