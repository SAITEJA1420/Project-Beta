export default function Missing() {
  return (
    <main className="auth">
      <section className="auth-side band-dark" aria-hidden="true">
        <a className="auth-brand" href="/">
          Project
          <br />
          Beta
        </a>
        <div>
          <p className="auth-wordmark">404</p>
        </div>
        <p className="label">Page not found</p>
      </section>
      <div className="auth-main">
        <div className="auth-card">
          <div className="auth-top">
            <a className="auth-brand" href="/" aria-label="Project Beta home">
              Project
              <br />
              Beta
            </a>
          </div>
          <p className="eyebrow">Error 404</p>
          <h1 className="auth-title" style={{ marginTop: "1.25rem" }}>
            This page doesn&rsquo;t exist.
          </h1>
          <p className="auth-sub">
            The link may be old, or the address has a typo.
          </p>
          <div className="done-actions">
            <a className="button button--buy" href="/">
              Go to the home page
            </a>
            <a className="button button--quiet" href="/dashboard">
              Your dashboard
            </a>
          </div>
        </div>
      </div>
    </main>
  );
}
