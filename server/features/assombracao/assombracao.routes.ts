import { Router } from 'express'
import { z } from 'zod'
import { validate } from '../../middleware'
import { asyncHandler, requireConnected } from '../_shared'
import { assombracao, stopAssombracaoTask } from './assombracao.service'

const router = Router()

const assombracaoSchema = z.object({
  tokenId: z.string(),
  mode: z.enum(['dm', 'channel']),
  userId: z.string().optional(),
  channelId: z.string().optional(),
}).refine((data) => (data.mode === 'dm' ? !!data.userId?.trim() : !!data.channelId?.trim()), {
  message: 'Informe o usuário (DM) ou o canal de texto',
})

router.post('/assombracao', validate(assombracaoSchema), asyncHandler(async (req, res) => {
  await requireConnected(req.body.tokenId)
  const result = await assombracao(req.body)
  res.status(201).json({ success: true, data: result, timestamp: new Date().toISOString() })
}))

router.delete('/assombracao/:taskId', asyncHandler(async (req, res) => {
  const stopped = await stopAssombracaoTask(req.params.taskId)
  res.json({ success: true, stopped })
}))

export default router
