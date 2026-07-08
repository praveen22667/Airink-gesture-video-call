const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

// roomId -> array of socket ids currently in that room (max 2)
const rooms = {};

io.on('connection', (socket) => {
  let currentRoom = null;

  socket.on('join-room', (roomId) => {
    roomId = String(roomId || '').trim();
    if (!roomId) {
      socket.emit('join-error', 'Room code cannot be empty.');
      return;
    }

    const occupants = rooms[roomId] || [];

    if (occupants.length >= 2) {
      socket.emit('join-error', 'That room already has two people in it.');
      return;
    }

    occupants.push(socket.id);
    rooms[roomId] = occupants;
    currentRoom = roomId;
    socket.join(roomId);

    const otherUsers = occupants.filter((id) => id !== socket.id);

    // Tell the new user who is already here (they will initiate the WebRTC offer)
    socket.emit('joined', { roomId, otherUsers });

    // Tell the existing user someone new arrived
    socket.to(roomId).emit('user-joined', { id: socket.id });
  });

  // Relay WebRTC signaling data (offers, answers, ICE candidates) directly to the peer
  socket.on('signal', ({ to, data }) => {
    if (to) io.to(to).emit('signal', { from: socket.id, data });
  });

  // Relay a single drawn stroke segment (from mouse, touch, or hand-gesture input) to the peer
  socket.on('draw', (payload) => {
    if (currentRoom) socket.to(currentRoom).emit('draw', payload);
  });

  // Relay a full canvas clear
  socket.on('clear-canvas', () => {
    if (currentRoom) socket.to(currentRoom).emit('clear-canvas');
  });

  // Relay an undo of the other user's last stroke
  socket.on('undo-stroke', () => {
    if (currentRoom) socket.to(currentRoom).emit('undo-stroke');
  });

  socket.on('leave-room', () => cleanup());
  socket.on('disconnect', () => cleanup());

  function cleanup() {
    if (currentRoom && rooms[currentRoom]) {
      rooms[currentRoom] = rooms[currentRoom].filter((id) => id !== socket.id);
      if (rooms[currentRoom].length === 0) delete rooms[currentRoom];
      socket.to(currentRoom).emit('user-left', { id: socket.id });
      socket.leave(currentRoom);
      currentRoom = null;
    }
  }
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`AirInk Call running at http://localhost:${PORT}`);
});
