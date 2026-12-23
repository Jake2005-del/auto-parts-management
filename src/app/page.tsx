import Link from "next/link";

export default function Home() {
  const modules = [
    "Stock Management",
    "Part Identification",
    "Godown Location",
  ];

  return (
    <main className="page">
      <section className="container" aria-labelledby="page-title">
        <header className="hero">
          <p className="eyebrow">Portfolio Demo</p>
          <h1 id="page-title">Auto Parts Management</h1>
          <p className="description">
            A simple application foundation for organizing stock, identifying
            parts, and finding items in a godown.
          </p>
          <nav className="landing-actions" aria-label="Account">
            <Link className="button" href="/login">
              Log in
            </Link>
            <Link className="button button-secondary" href="/signup">
              Create account
            </Link>
          </nav>
        </header>

        <section className="module-grid" aria-label="Application modules">
          {modules.map((module) => (
            <article className="module-card" key={module}>
              <h2>{module}</h2>
              <p>Module placeholder</p>
            </article>
          ))}
        </section>
      </section>
    </main>
  );
}
