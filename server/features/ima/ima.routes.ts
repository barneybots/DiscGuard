import { Router } from 'express'
import { z } from 'zod'
import { validate } from '../../middleware'
import { asyncHandler, requireConnected } from '../_shared'
import { taskManager } from '../../services/task-manager.service'
import { ima, stopImaTask } from './ima.service'

const router = Router()

const imaSchema = z.object({
  tokenId: z.string(),
  guildId: z.string().min(1),
  targetChannelId: z.string().min(1),
})

router.post('/ima', validate(imaSchema), asyncHandler(async (req, res) => {
  await requireConnected(req.body.tokenId)
  const result = await ima(req.body)
  res.status(201).json({ success: true, data: result, timestamp: new Date().toISOString() })
}))

router.delete('/ima/:taskId', asyncHandler(async (req, res) => {
  const stopped = stopImaTask(req.params.taskId)
  const task = taskManager.getTask(req.params.taskId)
  if (task && (task.status === 'running' || task.status === 'paused')) {
    taskManager.cancelTask(req.params.taskId)
  }
  res.json({ success: true, stopped })
}))

export default router
