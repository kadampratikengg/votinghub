import { Helmet } from 'react-helmet-async';

const PageTitle = ({ title }) => {
  if (!title) return null;

  return (
    <Helmet htmlAttributes={{ lang: 'en' }}>
      <title>{title}</title>
      <meta name='robots' content='noindex,nofollow' />
    </Helmet>
  );
};

export default PageTitle;
