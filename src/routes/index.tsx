import { createFileRoute } from "@tanstack/react-router";
import { useState,useEffect } from "react";
import webSocket from 'socket.io-client'

export const Route = createFileRoute("/")({ component: App });

function App() {
  const [ws, setWs] = useState(null);

  useEffect(() => {
    const socket = webSocket("http://localhost:7474");
    setWs(socket);

    socket.onopen = () => {
      console.log("WebSocket connection established");
    };

    socket.onmessage = (event) => {
      console.log("Received message:", event.data);
    };

    socket.onclose = () => {
      console.log("WebSocket connection closed");
    };

    return () => {
      socket.close();
    };
  }, []);



return (
  <div className="">
    <div className="">
      <h1 className="">Game Score Board</h1>
      <button
        className=""
        onClick={() => {
          if (ws) {
            ws.send("Hello from the client!");
          }
        }}
      >
        Send Message
      </button>
    </div>
  </div>
);
}