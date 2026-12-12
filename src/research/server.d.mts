import type { Server } from 'node:http'
export function createCollector(options: {
  database: string
  password: string
  origins: string[]
  staticDir?: string
}): Server
