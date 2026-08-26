# Socket Manager

import socketio
from fastapi.encoders import jsonable_encoder
from src.config.logger import logger

# Create the Socket.IO server
sio = socketio.AsyncServer(
    async_mode="asgi",
    cors_allowed_origins="*",
    logger=False,
    engineio_logger=False,
    ping_timeout=60,
    ping_interval=25,
)

# ASGI app WITHOUT custom socketio_path
# Default path is "socket.io" which matches what socket.io-client uses
socket_app = socketio.ASGIApp(sio)


class ConnectionManager:
    """Manages socket rooms and broadcasting."""

    def __init__(self, server: socketio.AsyncServer):
        self.sio = server

    @staticmethod
    def _safe_data(data):
        """Convert UUID, datetime, Decimal, etc. into JSON-safe values."""
        return jsonable_encoder(data)
    
    async def emit_to_dashboard(self, event: str, data: dict):
        safe_data = self._safe_data(data)
        await self.sio.emit(event, safe_data, room="dashboard")

    async def emit_to_user(self, user_id, event: str, data: dict):
        safe_data = self._safe_data(data)
        await self.sio.emit(event, safe_data, room=f"user_{str(user_id)}")

    async def emit_to_all(self, event: str, data: dict):
        safe_data = self._safe_data(data)

        await self.sio.emit(event, safe_data)


manager = ConnectionManager(sio)


# Event handlers 
@sio.event
async def connect(sid, environ, auth=None):
    logger.info(f"Client connected: {sid}")


@sio.event
async def join_dashboard(sid):
    await sio.enter_room(sid, "dashboard")
    logger.debug(f"{sid} joined dashboard")


@sio.event
async def join_user(sid, user_id):
    user_id = str(user_id)
    await sio.enter_room(sid, f"user_{user_id}")
    logger.debug(f"{sid} joined user room: {user_id}")


@sio.event
async def disconnect(sid):
    logger.info(f"Client disconnected: {sid}")