import { lazy, Suspense, useEffect, useState } from 'react';
import {
  BrowserRouter as Router,
  useLocation,
} from 'react-router-dom';
import HomePage from './pages/public/HomePage';

const SecondaryRoutes = lazy(() => import('./SecondaryRoutes'));

const hasSession = () =>
  localStorage.getItem('isAuthenticated') === 'true' &&
  !!localStorage.getItem('token');

const RouteFallback = () => (
  <div
    className='site-shell'
    aria-busy='true'
    style={{
      display: 'grid',
      placeItems: 'center',
      minHeight: '100vh',
      background: 'linear-gradient(180deg, #f8f5ee 0%, #eef4e9 100%)',
    }}
  >
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '14px',
        textAlign: 'center',
      }}
    >
      <img
        src='/logo-sm.webp'
        alt='PrivateVoting logo'
        width='96'
        height='96'
        style={{
          width: '96px',
          height: '96px',
          borderRadius: '24px',
          objectFit: 'cover',
          boxShadow: '0 18px 40px rgba(31, 122, 77, 0.18)',
          animation: 'pulse 1.8s ease-in-out infinite',
        }}
      />
      <div
        style={{
          color: '#13432c',
          fontWeight: 700,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
        }}
      >
        Loading...
      </div>
    </div>
  </div>
);

const AppRoutes = ({ setIsAuthenticated, handleLogin }) => {
  const location = useLocation();

  useEffect(() => {
    // Scroll to top on route change
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, left: 0 });
    }
  }, [location.pathname]);

  if (location.pathname === '/' && !hasSession()) {
    return <HomePage />;
  }

  return (
    <Suspense fallback={<RouteFallback />}>
      <SecondaryRoutes
        setIsAuthenticated={setIsAuthenticated}
        handleLogin={handleLogin}
        homeElement={<HomePage />}
        fallback={<RouteFallback />}
      />
    </Suspense>
  );
};

const App = () => {
  const [, setIsAuthenticated] = useState(false);

  useEffect(() => {
    setIsAuthenticated(hasSession());
  }, []);

  const handleLogin = () => {
    setIsAuthenticated(true);
    localStorage.setItem('isAuthenticated', 'true');
  };

  return (
    <Router>
      <div className='App'>
        <AppRoutes
          setIsAuthenticated={setIsAuthenticated}
          handleLogin={handleLogin}
        />
      </div>
    </Router>
  );
};

export default App;
