'use client';
import { ButtonLink } from '@/web/components/ui/Button.jsx';

function Body({ notFound, onRetry }) {
  return (
    <section className="bg-ivory">
      <div className="container-narrow py-24 text-center lg:py-32">
        <p className="eyebrow">{notFound ? 'Error 404' : 'Error'}</p>
        <h1 className="text-h1 mt-4">{notFound ? 'We can’t find that page' : 'Something went wrong'}</h1>
        <div className="rule rule-center" />
        <p className="text-lead mx-auto mt-6 max-w-xl">
          {notFound ? 'The page may have moved during our website update. Try the links below or search the site.' : 'Please try again in a moment. If the problem continues, call us on 053 918 4535.'}
        </p>
        <form action="/search" method="get" className="mx-auto mt-8 flex max-w-md gap-2" role="search">
          <label htmlFor="err-search" className="sr-only">Search the site</label>
          <input id="err-search" name="q" type="search" placeholder="Search…" className="field-input" />
          <button className="btn btn-primary" type="submit">Search</button>
        </form>
        <div className="mt-10 flex flex-wrap justify-center gap-3">
          {onRetry && <button type="button" className="btn btn-primary" onClick={onRetry}>Try again</button>}
          <ButtonLink href="/" variant={onRetry ? 'secondary' : 'primary'}>Home</ButtonLink>
          <ButtonLink href="/marquee-hire/" variant="secondary">Marquee hire</ButtonLink>
          <ButtonLink href="/product-hire/" variant="secondary">Product hire</ButtonLink>
          <ButtonLink href="/contact-us/" variant="secondary">Contact us</ButtonLink>
        </div>
      </div>
    </section>
  );
}
export const NotFoundView = () => <Body notFound />;
export const ErrorView = ({ onRetry }) => <Body onRetry={onRetry} />;
