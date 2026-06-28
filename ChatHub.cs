using Microsoft.AspNetCore.SignalR;
using System.Collections.Concurrent;

namespace SignalRChatApp
{
    public sealed class ChatHub : Hub
    {
        // Thread-safe dictionaries — ConnectionId → value
        private static readonly ConcurrentDictionary<string, string> ConnectedUsers = new();
        private static readonly ConcurrentDictionary<string, string> ConnectionRoom  = new();

        private readonly ILogger<ChatHub> _logger;

        public ChatHub(ILogger<ChatHub> logger)
        {
            _logger = logger;
        }

        // ─── Lifecycle ──────────────────────────────────────────────────────

        public override async Task OnConnectedAsync()
        {
            var ctx      = Context.GetHttpContext()!;
            string user  = ctx.Request.Query["user"].ToString();
            string room  = ctx.Request.Query["room"].ToString();

            if (string.IsNullOrWhiteSpace(user)) user = "Anonymous";
            if (string.IsNullOrWhiteSpace(room)) room = "General";

            ConnectedUsers[Context.ConnectionId] = user;
            ConnectionRoom[Context.ConnectionId]  = room;

            await Groups.AddToGroupAsync(Context.ConnectionId, room);

            _logger.LogInformation("User '{User}' connected → room '{Room}' (conn: {Id})",
                user, room, Context.ConnectionId);

            await UpdateUserList(room);
            await Clients.Group(room).SendAsync("ReceiveMessage", "System",
                $"{user} has joined #{room}");

            await base.OnConnectedAsync();
        }

        public override async Task OnDisconnectedAsync(Exception? exception)
        {
            // TryRemove first — avoids KeyNotFoundException if connection was never registered
            if (ConnectedUsers.TryRemove(Context.ConnectionId, out string? user))
            {
                ConnectionRoom.TryRemove(Context.ConnectionId, out string? room);
                room ??= "General";

                _logger.LogInformation("User '{User}' disconnected from room '{Room}' (conn: {Id})",
                    user, room, Context.ConnectionId);

                await Groups.RemoveFromGroupAsync(Context.ConnectionId, room);
                await Clients.Group(room).SendAsync("ReceiveMessage", "System",
                    $"{user} has left #{room}");
                await UpdateUserList(room);
            }

            await base.OnDisconnectedAsync(exception);
        }

        // ─── Room management ────────────────────────────────────────────────

        /// <summary>Moves the caller from their current room into <paramref name="newRoom"/>.</summary>
        public async Task JoinRoom(string newRoom)
        {
            if (string.IsNullOrWhiteSpace(newRoom)) return;

            if (!ConnectedUsers.TryGetValue(Context.ConnectionId, out string? user)) return;

            // Leave old room
            if (ConnectionRoom.TryGetValue(Context.ConnectionId, out string? oldRoom) &&
                !string.Equals(oldRoom, newRoom, StringComparison.OrdinalIgnoreCase))
            {
                await Groups.RemoveFromGroupAsync(Context.ConnectionId, oldRoom);
                await Clients.Group(oldRoom).SendAsync("ReceiveMessage", "System",
                    $"{user} has left #{oldRoom}");
                await UpdateUserList(oldRoom);
            }

            ConnectionRoom[Context.ConnectionId] = newRoom;
            await Groups.AddToGroupAsync(Context.ConnectionId, newRoom);

            _logger.LogInformation("User '{User}' joined room '{Room}'", user, newRoom);

            await Clients.Group(newRoom).SendAsync("ReceiveMessage", "System",
                $"{user} has joined #{newRoom}");
            await UpdateUserList(newRoom);
            await Clients.Caller.SendAsync("RoomJoined", newRoom);
        }

        // ─── Messaging ──────────────────────────────────────────────────────

        /// <summary>Broadcasts a message to everyone in the caller's current room.</summary>
        public async Task Broadcast(string user, string message)
        {
            if (!ConnectionRoom.TryGetValue(Context.ConnectionId, out string? room)) return;

            _logger.LogDebug("Broadcast | room='{Room}' | user='{User}' | msg='{Message}'",
                room, user, message);

            await Clients.Group(room).SendAsync("ReceiveMessage", user, message);
        }

        /// <summary>Sends a private message directly to a single named user.</summary>
        public async Task SendPrivate(string fromUser, string toUser, string message)
        {
            string? toConnId = ConnectedUsers
                .FirstOrDefault(kv => kv.Value == toUser).Key;

            if (toConnId is null)
            {
                await Clients.Caller.SendAsync("ReceiveMessage", "System",
                    $"'{toUser}' is not connected.");
                return;
            }

            _logger.LogDebug("Private | from='{From}' → to='{To}'", fromUser, toUser);

            await Clients.Client(toConnId).SendAsync("ReceiveMessage", fromUser, message);
            await Clients.Caller.SendAsync("PrivateMessageDelivered", toUser);
        }

        // ─── Typing indicator ───────────────────────────────────────────────

        /// <summary>Notifies other room members that the caller started or stopped typing.</summary>
        public async Task Typing(bool isTyping)
        {
            if (!ConnectedUsers.TryGetValue(Context.ConnectionId, out string? user)) return;
            if (!ConnectionRoom.TryGetValue(Context.ConnectionId, out string? room)) return;

            await Clients.OthersInGroup(room).SendAsync("UserTyping", user, isTyping);
        }

        // ─── Helpers ────────────────────────────────────────────────────────

        private Task UpdateUserList(string room)
        {
            var members = ConnectedUsers
                .Where(kv => ConnectionRoom.TryGetValue(kv.Key, out string? r) && r == room)
                .Select(kv => kv.Value)
                .ToList();

            return Clients.Group(room).SendAsync("UpdateUserList", members);
        }
    }
}
