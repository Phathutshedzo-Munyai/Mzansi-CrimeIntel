import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div style={{ maxWidth: 560, margin: '15vh auto', padding: '0 1rem' }}>
      <p className="kicker">404</p>
      <h1 style={{ fontSize: '2rem' }}>There is no page at this address.</h1>
      <p className="muted">
        It may have moved. <Link to="/">Go to the station map</Link>.
      </p>
    </div>
  );
}
