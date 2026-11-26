import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import AppLayout, { RequireAuth } from './components/layout/AppLayout.jsx';
import { Spinner } from './components/ui/index.jsx';
import { useAuthStore } from './stores/authStore.js';
import { useChatStore, wireChatSocket } from './stores/chatStore.js';
import { connectSocket, disconnectSocket } from './sockets/socketClient.js';
import FeedPage from './pages/FeedPage.jsx';

// Le feed est chargé immédiatement ; le reste à la demande (bundle initial léger en 3G)
const ExplorePage = lazy(() => import('./pages/ExplorePage.jsx'));
const PublishPage = lazy(() => import('./pages/PublishPage.jsx'));
const ConversationsPage = lazy(() => import('./pages/ConversationsPage.jsx'));
const ChatRoomPage = lazy(() => import('./pages/ChatRoomPage.jsx'));
const ProfilePage = lazy(() => import('./pages/ProfilePage.jsx'));
const LoginPage = lazy(() => import('./pages/LoginPage.jsx'));
const RegisterPage = lazy(() => import('./pages/RegisterPage.jsx'));
const VideoPage = lazy(() => import('./pages/VideoPage.jsx'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage.jsx'));

function Loading() {
  return (
    <div className="center">
      <Spinner />
    </div>
  );
}

/** Connecte Socket.IO tant qu'un utilisateur est authentifié. */
function useRealtime(userId) {
  useEffect(() => {
    if (!userId) return undefined;
    const unwire = wireChatSocket();
    connectSocket();
    useChatStore.getState().loadConversations().catch(() => {});
    return () => {
      unwire();
      disconnectSocket();
      useChatStore.getState().reset();
    };
  }, [userId]);
}

export default function App() {
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const userId = useAuthStore((s) => s.user?.id);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  useRealtime(userId);

  return (
    <BrowserRouter>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route index element={<FeedPage />} />
            <Route path="explore" element={<ExplorePage />} />
            <Route path="v/:id" element={<VideoPage />} />
            <Route path="u/:username" element={<ProfilePage />} />
            <Route path="publish" element={<RequireAuth><PublishPage /></RequireAuth>} />
            <Route path="messages" element={<RequireAuth><ConversationsPage /></RequireAuth>} />
            <Route path="messages/:id" element={<RequireAuth><ChatRoomPage /></RequireAuth>} />
            <Route path="profile" element={<RequireAuth><ProfilePage self /></RequireAuth>} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
          <Route path="login" element={<LoginPage />} />
          <Route path="register" element={<RegisterPage />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
