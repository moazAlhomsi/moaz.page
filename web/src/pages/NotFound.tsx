import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <section className="shell flex min-h-[60vh] flex-col justify-center py-20">
      <p className="mono-label">404</p>
      <h1 className="mt-4 text-4xl font-semibold">That page is not here.</h1>
      <p className="mt-3 max-w-md text-[14px] leading-relaxed text-muted">
        The URL may have changed when the site was rebuilt. The two pages worth opening are below.
      </p>
      <div className="mt-7 flex gap-3">
        <Link className="btn btn-primary" to="/projects">
          Projects
        </Link>
        <Link className="btn btn-ghost" to="/analysis">
          Analysis
        </Link>
      </div>
    </section>
  );
}
