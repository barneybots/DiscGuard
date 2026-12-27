/**
 * Rotas de controle do Discord Rich Presence (RPC)
 * @returns {Router} Toggle, restart, config e presence do RPC
 */
import { Router } from 'express'
import { z } from 'zod'
import { validate } from '../middleware/validation.middleware'
import { storage } from '../services/storage.service'
import {
  desligarRPC,
  restartRPC,
  updatePresence,
  updatePagePresence,
  isRPCActive,
  getStatus,
  fetchAppInfo,
  idEmUso,
} from '../services/rpc.service'

const router = Router()

/** Responde logo à tela; se o Discord puser na fila, a conexão segue por trás. */
const esperarPouco = (conexao: Promise<boolean>) =>
  Promise.race([conexao, new Promise<boolean>((r) => setTimeout(() => r(false), 2500))])

/**
 * Retorna o status atual do RPC
 * @returns {Object} Estado do RPC com configurações
 */
router.get('/status', (_req, res) => {
  const status = getStatus()
  const settings = storage.getSettings()
  res.json({
    success: true,
    data: { ...status, config: { ...settings.rpc, applicationId: idEmUso() } },
    timestamp: new Date().toISOString(),
  })
})

/**
 * Liga ou desliga o Rich Presence
 * @returns {Object} Estado ativo/inativo do RPC
 */
router.post('/toggle', async (req, res) => {
  const ligar = typeof req.body?.ligar === 'boolean' ? req.body.ligar : !isRPCActive()
  if (!ligar) {
    const settings = storage.getSettings()
    storage.saveSettings({ rpc: { ...settings.rpc, desativado: true } })
    desligarRPC()
    res.json({ success: true, data: { active: false }, timestamp: new Date().toISOString() })
  } else {
    const settings = storage.getSettings()
    storage.saveSettings({ rpc: { ...settings.rpc, desativado: false } })
    const ok = isRPCActive() || await esperarPouco(restartRPC())
    res.json({ success: true, data: { active: ok }, timestamp: new Date().toISOString() })
  }
})

/**
 * Reinicia a conexão do RPC
 * @returns {Object} Estado após reinicialização
 */
router.post('/restart', async (_req, res) => {
  const ok = await esperarPouco(restartRPC())
  res.json({ success: true, data: { active: ok }, timestamp: new Date().toISOString() })
})

const updateConfigSchema = z.object({
  applicationId: z.string().optional(),
  detalhes: z.string().optional(),
  estado: z.string().optional(),
  nome: z.string().optional(),
  imagemUrl: z.string().optional(),
  botoes: z.array(z.object({ label: z.string(), url: z.string() })).optional(),
})

/**
 * Atualiza as configurações do RPC
 * @returns {Object} Nova configuração aplicada
 */
router.patch('/config', validate(updateConfigSchema), async (req, res) => {
  const settings = storage.getSettings()
  const idAnterior = idEmUso()
  const newRpc = { ...settings.rpc, ...req.body }
  newRpc.applicationId = newRpc.applicationId.trim()
  // Voltar para o app padrão também volta o nome, senão ficaria o do app anterior.
  if (req.body.applicationId !== undefined && !newRpc.applicationId) newRpc.nome = 'DiscGuard'
  storage.saveSettings({ rpc: newRpc })

  // Reconecta mesmo se estava caído: o ID anterior podia estar errado.
  if (!newRpc.desativado && (idEmUso() !== idAnterior || !isRPCActive())) await esperarPouco(restartRPC())

  if (isRPCActive()) {
    await updatePresence()
  }

  res.json({ success: true, data: newRpc, timestamp: new Date().toISOString() })
})

const presenceSchema = z.object({
  page: z.string().optional(),
  details: z.string().optional(),
  state: z.string().optional(),
})

/**
 * Atualiza a presence exibida no Discord
 * @returns {Object} Confirmação de atualização
 */
router.post('/presence', validate(presenceSchema), async (req, res) => {
  if (req.body.page) {
    await updatePagePresence(req.body.page)
  } else {
    await updatePresence(req.body)
  }
  res.json({ success: true, timestamp: new Date().toISOString() })
})

/**
 * Busca informações de um app Discord pelo ID
 * @returns {Object} Dados do aplicativo
 */
router.get('/app-info/:appId', async (req, res) => {
  const { appId } = req.params
  if (!/^\d{17,20}$/.test(appId)) {
    res.status(400).json({ success: false, error: 'ID inválido', timestamp: new Date().toISOString() })
    return
  }
  const info = await fetchAppInfo(appId)
  res.json({ success: true, data: info, timestamp: new Date().toISOString() })
})

export default router
