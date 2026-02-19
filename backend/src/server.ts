import express from 'express'
import http from 'http'
import cors from 'cors'
import { customAlphabet } from 'nanoid'
import { Server } from 'socket.io'

const PORT = 7474

const app = express()
app.use(express.json())
app.use(
  cors({
    origin: '*',
  }),
)

const server = http.createServer(app)

server.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`)
})

const io = new Server(server, {
  cors: {
    origin: '*',
  },
})

// ==== In-memory store ====
type Room = {
  id: string
  hostId: string
  createdAt: string
  members: Map<string, number>
}

const users = new Set<string>() // 已註冊的使用者 ID
const userRoom = new Map<string, string>() // userId -> roomId
const rooms = new Map<string, Room>()

function generateId(len = 6) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  const nanoid = customAlphabet(alphabet, len)
  return nanoid()
}

function getRoomSafe(roomId: string) {
  const room = rooms.get(roomId)
  if (!room) return null
  return room
}

function serializeRoom(room: Room) {
  return {
    id: room.id,
    hostId: room.hostId,
    createdAt: room.createdAt,
    members: Array.from(room.members.entries()).map(([userId, score]) => ({
      userId,
      score,
    })),
  }
}

function broadcastRoom(roomId: string) {
  const room = getRoomSafe(roomId)
  if (!room) return
  io.to(roomId).emit('room:update', serializeRoom(room))
}

// ==== REST APIs ====
app.post('/users', (req, res) => {
  const { userId } = req.body || {}
  if (!userId || typeof userId !== 'string') {
    return res.status(400).json({ message: '缺少 userId' })
  }
  if (users.has(userId)) {
    return res.status(200).json({ message: '使用者已存在', userId })
  }
  users.add(userId)
  return res.status(201).json({ message: '使用者建立成功', userId })
})

app.post('/rooms', (req, res) => {
  const { userId } = req.body || {}
  if (!userId || typeof userId !== 'string') {
    return res.status(400).json({ message: '缺少 userId' })
  }
  if (!users.has(userId)) {
    return res.status(400).json({ message: '請先註冊使用者' })
  }
  if (userRoom.has(userId)) {
    return res.status(400).json({ message: '使用者已在房間中' })
  }

  let roomId = generateId(6)
  while (rooms.has(roomId)) {
    roomId = generateId(6)
  }

  const room: Room = {
    id: roomId,
    hostId: userId,
    createdAt: new Date().toISOString(),
    members: new Map([[userId, 0]]),
  }

  rooms.set(roomId, room)
  userRoom.set(userId, roomId)

  broadcastRoom(roomId)
  return res.status(201).json({ message: '房間建立成功', room: serializeRoom(room) })
})

app.post('/rooms/:roomId/join', (req, res) => {
  const { userId } = req.body || {}
  const { roomId } = req.params
  if (!userId || typeof userId !== 'string') {
    return res.status(400).json({ message: '缺少 userId' })
  }
  if (!users.has(userId)) {
    return res.status(400).json({ message: '請先註冊使用者' })
  }
  const room = getRoomSafe(roomId)
  if (!room) {
    return res.status(404).json({ message: '房間不存在' })
  }
  if (userRoom.has(userId) && userRoom.get(userId) !== roomId) {
    return res.status(400).json({ message: '使用者已在其他房間' })
  }

  room.members.set(userId, room.members.get(userId) ?? 0)
  userRoom.set(userId, roomId)
  broadcastRoom(roomId)
  return res.status(200).json({ message: '加入成功', room: serializeRoom(room) })
})

app.post('/rooms/:roomId/score', (req, res) => {
  const { userId, score } = req.body || {}
  const { roomId } = req.params
  if (!userId || typeof userId !== 'string') {
    return res.status(400).json({ message: '缺少 userId' })
  }
  if (typeof score !== 'number') {
    return res.status(400).json({ message: '缺少分數或格式錯誤' })
  }
  const room = getRoomSafe(roomId)
  if (!room) {
    return res.status(404).json({ message: '房間不存在' })
  }
  if (!room.members.has(userId)) {
    return res.status(403).json({ message: '使用者不在此房間' })
  }
  room.members.set(userId, score)
  broadcastRoom(roomId)
  return res.status(200).json({ message: '分數更新成功', room: serializeRoom(room) })
})

app.post('/rooms/:roomId/leave', (req, res) => {
  const { userId } = req.body || {}
  const { roomId } = req.params
  if (!userId || typeof userId !== 'string') {
    return res.status(400).json({ message: '缺少 userId' })
  }
  const room = getRoomSafe(roomId)
  if (!room) {
    return res.status(404).json({ message: '房間不存在' })
  }
  if (!room.members.has(userId)) {
    return res.status(403).json({ message: '使用者不在此房間' })
  }

  room.members.delete(userId)
  userRoom.delete(userId)

  if (room.members.size === 0) {
    rooms.delete(roomId)
    io.to(roomId).emit('room:cleared')
    io.in(roomId).socketsLeave(roomId)
    return res.status(200).json({ message: '房間已清除 (無成員)', roomCleared: true })
  }

  broadcastRoom(roomId)
  return res.status(200).json({ message: '已離開房間', room: serializeRoom(room) })
})

app.get('/rooms/:roomId', (req, res) => {
  const { roomId } = req.params
  const room = getRoomSafe(roomId)
  console.log('GET /rooms/:roomId', { roomId, room })
  if (!room) {
    return res.status(404).json({ message: '房間不存在' })
  }
  return res.status(200).json({ room: serializeRoom(room) })
})

io.on('connection', (socket) => {
  console.log('socket connected', socket.id)

  socket.on('join-room', ({ roomId, userId }: { roomId: string; userId: string }) => {
    const room = getRoomSafe(roomId)
    if (!room) {
      socket.emit('room:error', '房間不存在')
      return
    }
    if (!room.members.has(userId)) {
      socket.emit('room:error', '請先加入房間')
      return
    }
    socket.join(roomId)
    socket.emit('room:update', serializeRoom(room))
  })

  socket.on('leave-room', ({ roomId }: { roomId: string }) => {
    socket.leave(roomId)
  })
})
