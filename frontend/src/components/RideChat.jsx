import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';

function RideChat({ bookingId, onClose }) {
  const { user } = useAuth();

  const [messages, setMessages] = useState([]);
  const [chatInfo, setChatInfo] = useState(null);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sendError, setSendError] = useState('');

  const isSendingRef = useRef(false);
  const messagesEndRef = useRef(null);
  const prevCountRef = useRef(0);

  const markAsRead = async () => {
    try {
      await axios.patch(`/api/messages/${bookingId}/read`);
      window.dispatchEvent(new Event('chat-updated'));
    } catch {
      // Non-fatal
    }
  };

  const fetchMessages = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const res = await axios.get(`/api/messages/${bookingId}`);
      const loadedMessages = res.data.messages || [];
      setMessages(loadedMessages);
      setChatInfo(res.data.chatInfo || null);
      setError('');

      // Check if there are unread incoming messages for current user
      const hasUnreadIncoming = loadedMessages.some(
        (m) => !m.isRead && String(m.receiver) === String(user?.id)
      );
      if (hasUnreadIncoming || !silent) {
        await markAsRead();
      }
    } catch (err) {
      if (!silent) {
        setError(err.response?.data?.message || 'Could not load chat.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  // Load initial messages and poll every 5 seconds while chat is open
  useEffect(() => {
    if (!bookingId) return undefined;

    prevCountRef.current = 0;
    fetchMessages();

    const intervalId = setInterval(() => {
      fetchMessages({ silent: true });
    }, 5000);

    return () => {
      clearInterval(intervalId);
    };
  }, [bookingId]);

  // Scroll to the latest message when messages first load or new ones arrive
  useEffect(() => {
    if (messages.length > prevCountRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: prevCountRef.current === 0 ? 'auto' : 'smooth' });
    }
    prevCountRef.current = messages.length;
  }, [messages]);

  const handleSend = async (e) => {
    e.preventDefault();
    if (isSendingRef.current || sending) return;

    const trimmed = text.trim();
    if (!trimmed) {
      setSendError('Please enter a message.');
      return;
    }
    if (trimmed.length > 1000) {
      setSendError('Message cannot exceed 1000 characters.');
      return;
    }

    isSendingRef.current = true;
    setSending(true);
    setSendError('');

    try {
      const res = await axios.post(`/api/messages/${bookingId}`, { message: trimmed });
      setMessages((prev) => [...prev, res.data.message]);
      setText('');
    } catch (err) {
      setSendError(err.response?.data?.message || 'Failed to send message.');
    } finally {
      isSendingRef.current = false;
      setSending(false);
    }
  };

  if (!bookingId) return null;

  return (
    <div className="chat-backdrop" onClick={onClose}>
      <div className="chat-modal" onClick={(e) => e.stopPropagation()}>
        <div className="chat-header">
          <div>
            <h3>
              {chatInfo?.otherParticipant
                ? `Chat with ${chatInfo.otherParticipant.name}`
                : 'Ride Chat'}
            </h3>
            {chatInfo?.ride && (
              <p className="chat-subtitle">
                {chatInfo.ride.from} → {chatInfo.ride.to} • {chatInfo.ride.date} ({chatInfo.ride.time})
              </p>
            )}
          </div>
          <button
            type="button"
            className="chat-close-btn"
            onClick={onClose}
            aria-label="Close chat"
          >
            ×
          </button>
        </div>

        <div className="chat-messages">
          {loading ? (
            <div className="chat-empty">Loading conversation...</div>
          ) : error ? (
            <div className="error-msg">{error}</div>
          ) : messages.length === 0 ? (
            <div className="chat-empty">
              No messages yet. Say hello to coordinate your pickup!
            </div>
          ) : (
            messages.map((msg) => {
              const senderId = String(msg.sender?._id || msg.sender);
              const isMine = user && senderId === String(user.id);

              return (
                <div
                  key={msg._id}
                  className={`chat-bubble-row ${isMine ? 'chat-bubble-mine' : 'chat-bubble-theirs'}`}
                >
                  <div className="chat-bubble">
                    <p>{msg.message}</p>
                    <div className="chat-bubble-time">
                      {new Date(msg.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {!error && (
          <div>
            {sendError && (
              <div className="error-msg" style={{ margin: '8px 14px 0' }}>
                {sendError}
              </div>
            )}
            <form onSubmit={handleSend} className="chat-input-bar">
              <input
                type="text"
                placeholder="Type a message..."
                value={text}
                maxLength={1000}
                onChange={(e) => setText(e.target.value)}
                disabled={loading || sending}
              />
              <button type="submit" className="btn btn-primary" disabled={loading || sending}>
                {sending ? 'Sending...' : 'Send'}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

export default RideChat;
