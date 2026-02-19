import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { io, Socket } from 'socket.io-client'

const API = 'http://192.168.2.10:7474'

type Member = {
  userId: string
  score: number
}

type Room = {
  id: string
  hostId: string
  createdAt: string
  members: Member[]
}

type ServerToClient = {
  'room:update': (room: Room) => void
  'room:error': (msg: string) => void
  'room:cleared': () => void
}

type ClientToServer = {
  'join-room': (payload: { roomId: string; userId: string }) => void
  'leave-room': (payload: { roomId: string }) => void
}

export const Route = createFileRoute('/room/{$roomId}')({
  component: RouteComponent,
})

function RouteComponent() {
  const { roomId } = Route.useParams()
  const navigate = useNavigate()
  const [userId] = useState(() => localStorage.getItem('userId') ?? '')
  const [room, setRoom] = useState<Room | null>(null)
  const [score, setScore] = useState<number>(0)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [socket, setSocket] = useState<Socket<ServerToClient, ClientToServer> | null>(null)
  const leavingRef = useRef(false)

  const isMember = useMemo(() => room?.members.some((m) => m.userId === userId) ?? false, [room, userId])

  const withMessage = (msg: string) => {
    setMessage(msg)
    setTimeout(() => setMessage(null), 3000)
  }

  const markLeaving = () => {
    if (leavingRef.current) return true
    leavingRef.current = true
    return false
  }

  async function fetchRoom() {
    try {
      const res = await fetch(`${API}/rooms/${roomId}`)
      if (!res.ok) {
        withMessage('房間不存在或已清除')
        return
      }
      const data = await res.json()
      setRoom(data.room)
    } catch (err) {
      console.error(err)
      withMessage('取得房間失敗')
    }
  }

  useEffect(() => {
    localStorage.setItem('roomId', roomId)
  }, [roomId])

  useEffect(() => {
    const s = io(API) as Socket<ServerToClient, ClientToServer>
    setSocket(s)

    s.on('room:update', (nextRoom) => setRoom(nextRoom))
    s.on('room:error', (msg) => withMessage(msg))
    s.on('room:cleared', () => {
      withMessage('房間已清除')
      navigate({ to: '/' })
    })

    const onBeforeUnload = () => {
      if (!userId) return
      if (markLeaving()) return
      const url = `${API}/rooms/${roomId}/leave`
      const payload = JSON.stringify({ userId })
      navigator.sendBeacon(url, new Blob([payload], { type: 'application/json' }))
      s.emit('leave-room', { roomId })
    }

    const onPopState = () => {
      if (!userId) return
      if (markLeaving()) return
      leaveRoom(false, s)
        .catch(() => {})
        .finally(() => navigate({ to: '/' }))
    }

    window.addEventListener('beforeunload', onBeforeUnload)
    window.addEventListener('popstate', onPopState)

    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      window.removeEventListener('popstate', onPopState)
      s.emit('leave-room', { roomId })
      s.disconnect()
    }
  }, [roomId, navigate, userId])

  useEffect(() => {
    fetchRoom()
  }, [roomId])

  useEffect(() => {
    if (!socket || !userId) return
    socket.emit('join-room', { roomId, userId })
  }, [socket, roomId, userId])

  async function handleScoreSubmit() {
    if (!userId) {
      withMessage('請先回首頁輸入使用者 ID')
      return
    }
    setLoading(true)
    try {
      const res = await fetch(`${API}/rooms/${roomId}/score`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, score }),
      })
      const data = await res.json()
      if (!res.ok) {
        withMessage(data.message ?? '送出分數失敗')
        return
      }
      setRoom(data.room)
      withMessage('分數已更新')
    } catch (err) {
      console.error(err)
      withMessage('送出分數失敗')
    } finally {
      setLoading(false)
    }
  }

  async function leaveRoom(redirect: boolean, currentSocket?: Socket<ServerToClient, ClientToServer> | null) {
    if (!userId) {
      if (redirect) navigate({ to: '/' })
      return
    }
    if (markLeaving()) {
      if (redirect) navigate({ to: '/' })
      return
    }
    setLoading(true)
    try {
      const res = await fetch(`${API}/rooms/${roomId}/leave`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId }),
      })
      const data = await res.json()
      currentSocket?.emit('leave-room', { roomId })
      socket?.emit('leave-room', { roomId })
      if (!res.ok) {
        withMessage(data.message ?? '離開失敗')
      } else {
        if (data.roomCleared) {
          withMessage('房間已清除')
        }
      }
    } catch (err) {
      console.error(err)
      withMessage('離開失敗')
    } finally {
      localStorage.removeItem('roomId')
      if (redirect) navigate({ to: '/' })
      setLoading(false)
    }
  }

  async function handleLeave() {
    await leaveRoom(true)
  }

  if (!room) {
    return (
      <div className="p-6 space-y-3">
        <h1 className="text-xl font-bold">房間 {roomId}</h1>
        <p>載入中或房間不存在</p>
        {message && <p className="text-sm text-red-600">{message}</p>}
        <button className="px-3 py-2 bg-gray-200 rounded" onClick={() => navigate({ to: '/' })}>
          回首頁
        </button>
      </div>
    )
  }

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">房間 {room.id}</h1>
        <button className="px-3 py-2 bg-gray-200 rounded" onClick={handleLeave} disabled={loading}>
          離開房間
        </button>
      </div>
      <p>建立者: {room.hostId}</p>
      <p>建立時間: {new Date(room.createdAt).toLocaleString()}</p>

      <div className="space-y-2">
        <h2 className="text-lg font-semibold">成員分數</h2>
        <ul className="space-y-1">
          {room.members.map((m) => (
            <li key={m.userId} className="flex justify-between border-b pb-1">
              <span>{m.userId}</span>
              <span className="font-mono">{m.score}</span>
            </li>
          ))}
        </ul>
      </div>

      {isMember ? (
        <div className="space-y-2">
          <label className="block text-sm font-medium">我的分數</label>
          <input
            type="number"
            className="border rounded px-3 py-2 w-32"
            value={score}
            onChange={(e) => setScore(Number(e.target.value))}
          />
          <div className="flex gap-2">
            <button
              className="px-4 py-2 bg-blue-600 text-white rounded disabled:opacity-60"
              onClick={handleScoreSubmit}
              disabled={loading}
            >
              送出分數
            </button>
            <button className="px-3 py-2 bg-gray-200 rounded" onClick={fetchRoom} disabled={loading}>
              重新整理
            </button>
          </div>
        </div>
      ) : (
        <p className="text-sm text-red-600">你不在此房間，請回首頁重新加入</p>
      )}

      {message && <p className="text-sm text-red-600">{message}</p>}
    </div>
  )
}
