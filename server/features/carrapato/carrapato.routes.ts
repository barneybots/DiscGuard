import { Router } from 'express'
import { z } from 'zod'
import { validate } from '../../middleware'
import { asyncHandler, requireConnected } from '../_shared'
import { carrapato, stopCarrapatoTask } from './carrapato.service'

const router = Router()

const carrapatoSchema = z.object({
  tokenId: z.string(),
  guildId: z.string().min(1),
  userId: z.string().min(1),
})

router.post('/carrapato', validate(carrapatoSchema), asyncHandler(async (req, res) => {
  await requireConnected(req.body.tokenId)
  const result = await carrapato(req.body)
  res.status(201).json({ success: true, data: result, timestamp: new Date().toISOString() })
}))

router.delete('/carrapato/:taskId', asyncHandler(async (req, res) => {
  const stopped = await stopCarrapatoTask(req.params.taskId)
  res.json({ success: true, stopped })
}))

export default router
