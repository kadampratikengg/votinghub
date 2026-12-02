import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import Footer from './components/Footer';
import PageTitle from './components/site/PageTitle';

const LoginPage = lazy(() => import('./components/LoginPage'));
const CreateAccountPage = lazy(() => import('./components/create-account'));
const ForgotPasswordPage = lazy(() => import('./components/forgot-password'));
const ResetPasswordPage = lazy(() => import('./components/reset-password'));
const PlansPage = lazy(() => import('./components/PlansPage'));
const Dashboard = lazy(() => import('./pages/user/dashboard'));
const Bids = lazy(() => import('./pages/bids'));
const Settings = lazy(() => import('./pages/user/settings'));
const Profile = lazy(() => import('./pages/user/profile'));

const CreateEvent = lazy(() => import('./pages/user/CreateEvent'));
const Voters = lazy(() => import('./pages/user/Voters'));
const Sessions = lazy(() => import('./pages/user/Sessions'));
const Results = lazy(() => import('./pages/user/Results'));

const Voting = lazy(() => import('./pages/user/Voting'));
const CandidateApply = lazy(() => import('./pages/user/CandidateApply'));
const Start = lazy(() => import('./pages/user/start'));
const Result = lazy(() => import('./pages/user/result'));
const AdminLogin = lazy(() => import('./pages/admin/AdminLogin'));
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));

const FeaturesPage = lazy(() => import('./pages/public/FeaturesPage'));
const SecurityPage = lazy(() => import('./pages/public/SecurityPage'));
const FaqPage = lazy(() => import('./pages/public/FaqPage'));
const AboutUsPage = lazy(() => import('./pages/static/AboutUsPage'));
const ContactPage = lazy(() => import('./pages/static/ContactPage'));
const PrivacyPolicyPage = lazy(() => import('./pages/static/PrivacyPolicyPage'));
const TermsPage = lazy(() => import('./pages/static/TermsPage'));
const CookiePolicyPage = lazy(() => import('./pages/static/CookiePolicyPage'));

const getStoredRole = () => localStorage.getItem('role') || 'admin';
const getStoredSubUserRole = () => localStorage.getItem('subUserRole') || '';
const getStoredPermissions = () => {
  try {
    return JSON.parse(localStorage.getItem('permissions') || '[]');
  } catch (error) {
    return [];
  }
};

const canAccessManage = (role, subUserRole, permissions) =>
  role === 'admin' ||
  (role === 'subuser' &&
    (subUserRole === 'admin' || permissions.includes('/manage')));

const getDefaultPrivateRoute = () => '/dashboard';

const hasSession = () =>
  localStorage.getItem('isAuthenticated') === 'true' &&
  !!localStorage.getItem('token');

const hasAdminSession = () => !!localStorage.getItem('companyAdminToken');

const AdminProtectedRoute = ({ children }) => {
  if (!hasAdminSession()) {
    return <Navigate to='/admin' replace />;
  }

  return children;
};

const WithFooter = ({ children }) => (
  <>
    {children}
    <Footer />
  </>
);

const ProtectedRoute = ({ children, allowedRoles, requiredPermissions }) => {
  const location = useLocation();
  const isAuthenticated = hasSession();
  const role = getStoredRole();
  const subUserRole = getStoredSubUserRole();
  const permissions = getStoredPermissions();

  if (!isAuthenticated) {
    return <Navigate to='/login' replace state={{ from: location }} />;
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    return <Navigate to={getDefaultPrivateRoute(role)} replace />;
  }

  if (
    role === 'subuser' &&
    requiredPermissions &&
    requiredPermissions.includes('/manage') &&
    !canAccessManage(role, subUserRole, permissions)
  ) {
    return <Navigate to='/dashboard' replace />;
  }

  if (
    role === 'subuser' &&
    requiredPermissions &&
    requiredPermissions.some((permission) => permission !== '/manage') &&
    !requiredPermissions.every((permission) => permissions.includes(permission))
  ) {
    return <Navigate to='/dashboard' replace />;
  }

  return children;
};

const PublicRedirect = ({ children }) => {
  if (hasSession()) {
    return <Navigate to={getDefaultPrivateRoute(getStoredRole())} replace />;
  }

  return children;
};

const STATIC_ROUTE_TITLES = {
  '/dashboard': 'Dashboard | PrivateVoting',
  '/voters': 'Voting Events | PrivateVoting',
  '/sessions': 'Voting Sessions | PrivateVoting',
  '/results': 'Results | PrivateVoting',
  '/bids': 'Bids | PrivateVoting',
  '/profile': 'Profile | PrivateVoting',
  '/settings': 'Settings | PrivateVoting',
  '/admin': 'Admin Login | PrivateVoting',
  '/admin/dashboard': 'Admin Dashboard | PrivateVoting',
};

const getRoutePageTitle = (pathname, state) => {
  if (!pathname) return null;
  if (pathname === '/planspage' && hasSession()) {
    return 'Subscription Plans | PrivateVoting';
  }
  if (pathname === '/create-event') {
    return state?.editEventId
      ? 'Edit Voting Event | PrivateVoting'
      : 'Create Event | PrivateVoting';
  }
  if (STATIC_ROUTE_TITLES[pathname]) {
    return STATIC_ROUTE_TITLES[pathname];
  }
  if (/^\/results\/[^/]+$/.test(pathname)) {
    return 'Event Results | PrivateVoting';
  }
  if (/^\/voting\/[^/]+\/start$/.test(pathname)) {
    return 'Live Voting | PrivateVoting';
  }
  if (/^\/voting\/[^/]+$/.test(pathname)) {
    return 'Voting Event | PrivateVoting';
  }
  if (/^\/apply\/[^/]+$/.test(pathname)) {
    return 'Candidate Enrollment | PrivateVoting';
  }
  return null;
};

const SecondaryRoutes = ({ setIsAuthenticated, handleLogin, homeElement, fallback }) => {
  const defaultPrivateRoute = getDefaultPrivateRoute();
  const location = useLocation();
  const routeTitle = getRoutePageTitle(location.pathname, location.state);

  return (
    <HelmetProvider>
      <PageTitle title={routeTitle} />
      <Suspense fallback={fallback}>
        <Routes>
          <Route
            path='/'
            element={
              hasSession() ? (
                <Navigate to={defaultPrivateRoute} replace />
              ) : (
                homeElement
              )
            }
          />
          <Route
            path='/login'
            element={
              <PublicRedirect>
                <WithFooter>
                  <LoginPage onLogin={handleLogin} />
                </WithFooter>
              </PublicRedirect>
            }
          />
          <Route
            path='/create-account'
            element={
              <PublicRedirect>
                <WithFooter>
                  <CreateAccountPage />
                </WithFooter>
              </PublicRedirect>
            }
          />
          <Route path='/about-us' element={<AboutUsPage />} />
          <Route path='/features' element={<FeaturesPage />} />
          <Route path='/security' element={<SecurityPage />} />
          <Route
            path='/pricing'
            element={<PlansPage setIsAuthenticated={setIsAuthenticated} />}
          />
          <Route path='/faq' element={<FaqPage />} />
          <Route path='/contact' element={<ContactPage />} />
          <Route path='/privacy-policy' element={<PrivacyPolicyPage />} />
          <Route path='/terms-of-service' element={<TermsPage />} />
          <Route path='/cookie-policy' element={<CookiePolicyPage />} />
          <Route
            path='/forgot-password'
            element={
              <WithFooter>
                <ForgotPasswordPage />
              </WithFooter>
            }
          />
          <Route
            path='/reset-password/:token'
            element={
              <WithFooter>
                <ResetPasswordPage />
              </WithFooter>
            }
          />
          <Route path='/admin' element={<AdminLogin />} />
          <Route
            path='/admin/dashboard'
            element={
              <AdminProtectedRoute>
                <AdminDashboard />
              </AdminProtectedRoute>
            }
          />
          <Route
            path='/planspage'
            element={<PlansPage setIsAuthenticated={setIsAuthenticated} />}
          />
          <Route
            path='/dashboard'
            element={
              <ProtectedRoute allowedRoles={['admin', 'subuser']}>
                <Dashboard setIsAuthenticated={setIsAuthenticated} />
              </ProtectedRoute>
            }
          />
          <Route path='/manage' element={<Navigate to='/voters' replace />} />
          <Route
            path='/create-event'
            element={
              <ProtectedRoute
                allowedRoles={['admin', 'subuser']}
                requiredPermissions={['/manage']}
              >
                <CreateEvent setIsAuthenticated={setIsAuthenticated} />
              </ProtectedRoute>
            }
          />
          <Route
            path='/voters'
            element={
              <ProtectedRoute
                allowedRoles={['admin', 'subuser']}
                requiredPermissions={['/manage']}
              >
                <Voters setIsAuthenticated={setIsAuthenticated} />
              </ProtectedRoute>
            }
          />
          <Route
            path='/sessions'
            element={
              <ProtectedRoute
                allowedRoles={['admin', 'subuser']}
                requiredPermissions={['/manage']}
              >
                <Sessions setIsAuthenticated={setIsAuthenticated} />
              </ProtectedRoute>
            }
          />
          <Route
            path='/results'
            element={
              <ProtectedRoute
                allowedRoles={['admin', 'subuser']}
                requiredPermissions={['/manage']}
              >
                <Results setIsAuthenticated={setIsAuthenticated} />
              </ProtectedRoute>
            }
          />
          <Route
            path='/bids'
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <WithFooter>
                  <Bids setIsAuthenticated={setIsAuthenticated} />
                </WithFooter>
              </ProtectedRoute>
            }
          />
          <Route
            path='/profile'
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <Profile setIsAuthenticated={setIsAuthenticated} />
              </ProtectedRoute>
            }
          />
          <Route
            path='/settings'
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <Settings setIsAuthenticated={setIsAuthenticated} />
              </ProtectedRoute>
            }
          />
          <Route
            path='/results/:eventId'
            element={
              <ProtectedRoute
                allowedRoles={['admin', 'subuser']}
                requiredPermissions={['/manage']}
              >
                <Result setIsAuthenticated={setIsAuthenticated} />
              </ProtectedRoute>
            }
          />
          <Route
            path='/voting/:eventId'
            element={<Voting setIsAuthenticated={setIsAuthenticated} />}
          />
          <Route path='/apply/:eventId' element={<CandidateApply />} />
          <Route
            path='/voting/:eventId/start'
            element={
              <ProtectedRoute
                allowedRoles={['admin', 'subuser']}
                requiredPermissions={['/voting/:eventId']}
              >
                <WithFooter>
                  <Start setIsAuthenticated={setIsAuthenticated} />
                </WithFooter>
              </ProtectedRoute>
            }
          />
        </Routes>
      </Suspense>
    </HelmetProvider>
  );
};

export default SecondaryRoutes;
