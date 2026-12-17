import { Card, theme } from 'antd'
import { useSessionStore } from '@/entities/session/model'
import { PageHeader } from '@/shared/ui'
import { ChatAlerts } from './chat-alerts'
import { ChatComposer } from './chat-composer'
import { ChatMessageList } from './chat-message-list'
import { ChatStatus, OnlineUsersBar, TypingIndicator } from './chat-presence'
import { useChat } from './use-chat'

export function ChatPage() {
  const currentUser = useSessionStore((s) => s.user)
  const { token } = theme.useToken()
  const {
    messages,
    onlineUsers,
    typingUsers,
    connected,
    connectionError,
    historyLoading,
    historyIsError,
    historyError,
    retryHistory,
    addLiveMessage,
    emitTyping,
    sendMessage,
  } = useChat()

  return (
    <>
      <PageHeader
        title="Team Chat"
        subtitle="Real-time messaging over Socket.IO with persisted history from GET /api/v1/chat/messages."
        extra={<ChatStatus onlineCount={onlineUsers.length} connected={connected} />}
      />

      <ChatAlerts
        connectionError={connectionError}
        historyIsError={historyIsError}
        historyError={historyError}
        onRetryHistory={retryHistory}
      />

      <Card className="page-card" styles={{ body: { padding: 0 } }}>
        <OnlineUsersBar users={onlineUsers} currentUserId={currentUser?.id} borderColor={token.colorBorderSecondary} />
        <ChatMessageList
          messages={messages}
          loading={historyLoading}
          currentUserId={currentUser?.id}
          currentUserName={currentUser?.name}
          currentUserEmail={currentUser?.email}
        />
        <TypingIndicator users={typingUsers} currentUserId={currentUser?.id} borderColor={token.colorBorderSecondary} />
        <ChatComposer
          connected={connected}
          sendMessage={sendMessage}
          onMessageCreated={addLiveMessage}
          onTyping={emitTyping}
        />
      </Card>
    </>
  )
}
