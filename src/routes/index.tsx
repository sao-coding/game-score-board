import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { io, Socket } from "socket.io-client";

const API = "http://192.168.2.10:7474";

type RoomPayload = {
  id: string;
  hostId: string;
  createdAt: string;
  members: { userId: string; score: number }[];
};

type ServerToClient = {
  "room:update": (room: RoomPayload) => void;
  "room:error": (msg: string) => void;
  "room:cleared": () => void;
};

type ClientToServer = {
  "join-room": (payload: { roomId: string; userId: string }) => void;
  "leave-room": (payload: { roomId: string }) => void;
};

export const Route = createFileRoute("/")({ component: App });

function App() {
  const navigate = useNavigate();
  const [userId, setUserId] = useState(() => localStorage.getItem("userId") ?? "");
  const [roomId, setRoomId] = useState(() => localStorage.getItem("roomId") ?? "");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [socket, setSocket] = useState<Socket<ServerToClient, ClientToServer> | null>(null);

  useEffect(() => {
    if (userId) {
      localStorage.setItem("userId", userId);
    }
  }, [userId]);

  useEffect(() => {
    if (roomId) {
      localStorage.setItem("roomId", roomId);
    }
  }, [roomId]);

  useEffect(() => {
    const s = io(API) as Socket<ServerToClient, ClientToServer>;
    setSocket(s);
    return () => {
      s.disconnect();
    };
  }, []);

  useEffect(() => {
    const savedRoomId = localStorage.getItem("roomId");
    if (savedRoomId) {
      navigate({ to: `/room/${savedRoomId}` });
    }
  }, [navigate]);

  const withMessage = (msg: string) => {
    setMessage(msg);
    setTimeout(() => setMessage(null), 3000);
  };

  async function ensureUser() {
    if (!userId.trim()) {
      withMessage("請先輸入使用者 ID");
      return false;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API}/users`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: userId.trim() }),
      });
      if (!res.ok && res.status !== 200) {
        const data = await res.json();
        withMessage(data.message ?? "使用者註冊失敗");
        return false;
      }
      return true;
    } catch (err) {
      console.error(err);
      withMessage("連線失敗");
      return false;
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateRoom() {
    if (!(await ensureUser())) return;
    setLoading(true);
    try {
      const res = await fetch(`${API}/rooms`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: userId.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        withMessage(data.message ?? "建立房間失敗");
        return;
      }
      const newRoomId = data.room.id as string;
      localStorage.setItem("roomId", newRoomId);
      socket?.emit("join-room", { roomId: newRoomId, userId: userId.trim() });
      navigate({ to: `/room/${newRoomId}` });
    } catch (err) {
      console.error(err);
      withMessage("建立房間失敗");
    } finally {
      setLoading(false);
    }
  }

  async function handleJoinRoom() {
    if (!(await ensureUser())) return;
    if (!roomId.trim()) {
      withMessage("請輸入房間 ID");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API}/rooms/${roomId.trim()}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: userId.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        withMessage(data.message ?? "加入房間失敗");
        return;
      }
      const joinedId = roomId.trim();
      localStorage.setItem("roomId", joinedId);
      socket?.emit("join-room", { roomId: joinedId, userId: userId.trim() });
      navigate({ to: `/room/${joinedId}` });
    } catch (err) {
      console.error(err);
      withMessage("加入房間失敗");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="p-6 space-y-4">
      <h1 className="text-2xl font-bold">Game Score Board</h1>
      <div className="space-y-2">
        <label className="block text-sm font-medium">使用者 ID</label>
        <input
          className="border rounded px-3 py-2 w-64"
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
          placeholder="輸入唯一 ID"
        />
      </div>

      <div className="flex gap-3">
        <button
          className="px-4 py-2 bg-blue-600 text-white rounded disabled:opacity-60"
          onClick={handleCreateRoom}
          disabled={loading}
        >
          創建房間
        </button>
        <input
          className="border rounded px-3 py-2 w-40"
          value={roomId}
          onChange={(e) => setRoomId(e.target.value)}
          placeholder="房間 ID"
        />
        <button
          className="px-4 py-2 bg-green-600 text-white rounded disabled:opacity-60"
          onClick={handleJoinRoom}
          disabled={loading}
        >
          加入房間
        </button>
      </div>

      {message && <p className="text-sm text-red-600">{message}</p>}
    </div>
  );
}
