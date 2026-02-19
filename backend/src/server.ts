import express from 'express'
import http from 'http'
import cors from 'cors'
import { Server } from 'socket.io'
// has been blocked by CORS policy: No 'Access-Control-Allow-Origin' header is present on the requested resource.
const PORT = 7474

const app = express()

app.use(
  cors({
    origin: 'http://localhost:5173',
  }),
)

const server = http.createServer(app)

server.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`)
})

const io = new Server(server, {
  cors: {
    origin: 'http://localhost:5173',
    },
})

io.on('connection', (socket) => {
  console.log('success connect!')

  socket.on('getMessage', (message) => {
    socket.emit('getMessage', message)
  })
})
