const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');

const app = express();
const server = http.createServer(app);

// Настройка CORS для Socket.IO
const io = socketIo(server, {
  cors: {
    origin: "*", // Разрешаем запросы с любых доменов
    methods: ["GET", "POST"]
  }
});

// Middleware для обработки CORS
app.use(cors());

// Для хранения данных о комнатах и пользователях
const rooms = new Map(); // roomId -> Set(socketIds)
const users = new Map(); // socketId -> {roomId, userName}

// Обработка обычных HTTP запросов
app.get('/', (req, res) => {
  res.send('Сервер семейного чата работает!');
});

// Обработка подключений через Socket.IO
io.on('connection', (socket) => {
  console.log('Новый пользователь подключился:', socket.id);

  // Присоединение к комнате
  socket.on('join-room', (data) => {
    const { roomId, userName } = data;
    
    // Сохраняем информацию о пользователе
    users.set(socket.id, { roomId, userName });
    
    // Добавляем пользователя в комнату
    if (!rooms.has(roomId)) {
      rooms.set(roomId, new Set());
    }
    rooms.get(roomId).add(socket.id);
    
    // Присоединяем сокет к комнате
    socket.join(roomId);
    
    console.log(`Пользователь ${userName} (${socket.id}) присоединился к комнате ${roomId}`);
    
    // Уведомляем других участников комнаты
    socket.to(roomId).emit('user-connected', {
      userId: socket.id,
      userName: userName
    });
    
    // Отправляем новому пользователю список текущих участников
    const roomUsers = Array.from(rooms.get(roomId))
      .filter(id => id !== socket.id)
      .map(id => ({
        userId: id,
        userName: users.get(id).userName
      }));
    
    socket.emit('current-users', roomUsers);
  });

  // Отправка текстового сообщения
  socket.on('send-message', (data) => {
    const userData = users.get(socket.id);
    if (!userData) return;
    
    const { roomId } = userData;
    
    socket.to(roomId).emit('receive-message', {
      text: data.text,
      senderId: socket.id,
      senderName: userData.userName,
      timestamp: new Date().toISOString()
    });
  });

  // WebRTC: Отправка offer
  socket.on('webrtc-offer', (data) => {
    const userData = users.get(socket.id);
    if (!userData) return;
    
    socket.to(data.targetUserId).emit('webrtc-offer', {
      offer: data.offer,
      senderId: socket.id,
      senderName: userData.userName
    });
  });

  // WebRTC: Отправка answer
  socket.on('webrtc-answer', (data) => {
    const userData = users.get(socket.id);
    if (!userData) return;
    
    socket.to(data.targetUserId).emit('webrtc-answer', {
      answer: data.answer,
      senderId: socket.id,
      senderName: userData.userName
    });
  });

  // WebRTC: Отправка ICE candidate
  socket.on('ice-candidate', (data) => {
    socket.to(data.targetUserId).emit('ice-candidate', {
      candidate: data.candidate,
      senderId: socket.id
    });
  });

  // Отключение пользователя
  socket.on('disconnect', () => {
    const userData = users.get(socket.id);
    if (!userData) return;
    
    const { roomId, userName } = userData;
    
    // Удаляем пользователя из комнаты
    if (rooms.has(roomId)) {
      rooms.get(roomId).delete(socket.id);
      
      // Если комната пустая, удаляем её
      if (rooms.get(roomId).size === 0) {
        rooms.delete(roomId);
      }
    }
    
    // Удаляем пользователя
    users.delete(socket.id);
    
    console.log(`Пользователь ${userName} (${socket.id}) отключился`);
    
    // Уведомляем других участников
    socket.to(roomId).emit('user-disconnected', {
      userId: socket.id,
      userName: userName
    });
  });

  // Ошибки соединения
  socket.on('error', (error) => {
    console.error('Ошибка сокета:', error);
  });
});

// Запуск сервера
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Сервер семейного чата запущен на порту ${PORT}`);
  console.log(`URL: http://localhost:${PORT}`);
});
