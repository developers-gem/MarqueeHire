// @vitest-environment jsdom
/**
 * Component tests (Testing Library): what a visitor sees and can do, asserted through roles and labels.
 */
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// Next.js navigation is mocked: components read the current path/query through next/navigation
const nav = vi.hoisted(() => ({ path: '/', search: '' }));
vi.mock('next/navigation', () => ({
  usePathname: () => nav.path,
  useSearchParams: () => new URLSearchParams(nav.search),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  useParams: () => ({}),
}));
import { Pagination } from '@/web/components/ui/Pagination.jsx';
import { Price } from '@/web/components/ui/Price.jsx';
import { Breadcrumbs } from '@/web/components/ui/Breadcrumbs.jsx';
import { Img } from '@/web/components/ui/Img.jsx';

const basketAdd = vi.fn();
vi.mock('@/web/hooks/basket.jsx', () => ({ useBasket: () => ({ add: basketAdd }) }));
const { AddToBasket, AvailabilityBadge, QuantityStepper } = await import('@/web/components/catalogue/Cards.jsx');

const inRouter = (ui, path = '/') => { [nav.path, nav.search] = path.split('?'); nav.search = nav.search || ''; return render(ui); };

describe('Pagination', () => {
  test('renders crawlable links, marks the current page and keeps filters', () => {
    inRouter(<Pagination page={3} pages={9} basePath="/news/" params={{ sort: 'newest' }} />);
    const nav = screen.getByRole('navigation', { name: 'Pagination' });
    expect(within(nav).getByRole('link', { current: 'page' })).toHaveProperty('textContent', '3');
    expect(within(nav).getByRole('link', { name: /Previous/ }).getAttribute('href')).toBe('/news/?sort=newest&page=2');
    expect(within(nav).getByRole('link', { name: /Next/ }).getAttribute('href')).toBe('/news/?sort=newest&page=4');
    // page 1 never carries ?page=1 (no duplicate URL for the first page)
    expect(within(nav).getByRole('link', { name: '1' }).getAttribute('href')).toBe('/news/?sort=newest');
    expect(nav.textContent).toContain('…');
  });
  test('nothing for a single page', () => {
    const { container } = inRouter(<Pagination page={1} pages={1} basePath="/news/" />);
    expect(container.innerHTML).toBe('');
  });
});

describe('Price', () => {
  test('ex-VAT with inc-VAT and unit', () => {
    render(<Price exVat={150} incVat={185} unit="per item" />);
    expect(screen.getByText('€1.50')).toBeTruthy();
    expect(screen.getByText(/€1\.85 inc VAT/)).toBeTruthy();
    expect(screen.getByText('per item')).toBeTruthy();
  });
  test('price on request when no price', () => {
    render(<Price exVat={null} />);
    expect(screen.getByText('Price on request')).toBeTruthy();
  });
});

describe('Breadcrumbs', () => {
  test('links every level except the current page', () => {
    inRouter(<Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Product Hire', href: '/product-hire/' }, { label: 'Glassware', href: '/product-hire/glassware/' }]} />);
    const nav = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(nav).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/', '/product-hire/']);
    expect(within(nav).getByText('Glassware').getAttribute('aria-current')).toBe('page');
  });
});

describe('Img', () => {
  const media = { src: '/media/a.webp', width: 2400, height: 1600, alt: 'A marquee at dusk' };
  test('lazy by default with alt, dimensions (no layout shift) and srcset', () => {
    render(<Img media={media} />);
    const img = screen.getByRole('img', { name: 'A marquee at dusk' });
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('width')).toBe('2400');
    expect(img.getAttribute('srcset')).toMatch(/w=320 320w/);
  });
  test('priority images load eagerly with high fetch priority (LCP)', () => {
    render(<Img media={media} priority />);
    const img = screen.getByRole('img');
    expect(img.getAttribute('loading')).toBe('eager');
    expect(img.getAttribute('fetchpriority')).toBe('high');
  });
  test('decorative images get an empty alt; missing media renders a placeholder', () => {
    const { container } = render(<><Img media={{ ...media, alt: '' }} /><Img media={null} /></>);
    expect(container.querySelector('img').getAttribute('alt')).toBe('');
    expect(container.querySelector('[aria-hidden="true"]')).toBeTruthy();
  });
});

describe('ordering controls', () => {
  beforeEach(() => basketAdd.mockReset());
  test('quantity stepper respects min/max and has labelled buttons', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<QuantityStepper id="q" value={2} min={2} max={3} onChange={onChange} />);
    expect(screen.getByRole('button', { name: 'Decrease quantity' }).disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Increase quantity' }));
    expect(onChange).toHaveBeenLastCalledWith(3);
    expect(screen.getByLabelText('Quantity').value).toBe('2');
  });
  test('online product: add to basket with the chosen quantity; errors are announced', async () => {
    basketAdd.mockResolvedValueOnce({ ok: false, error: { message: 'Only 5 available online' } });
    const user = userEvent.setup();
    inRouter(<AddToBasket product={{ id: 'p1', name: 'Wine glass', mode: 'order', minQty: 10 }} />);
    expect(screen.getByText(/Minimum 10/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Add to basket' }));
    expect(basketAdd).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }), 10);
    expect((await screen.findByRole('alert')).textContent).toBe('Only 5 available online');
  });
  test('quote product goes on the quote request; unavailable product offers alternatives', () => {
    inRouter(<><AddToBasket product={{ id: 'q', name: 'Marquee', mode: 'quote' }} /><AddToBasket product={{ id: 'u', name: 'Old chair', mode: 'unavailable' }} /></>);
    expect(screen.getByRole('button', { name: 'Add to quote request' })).toBeTruthy();
    expect(screen.getByText('Currently unavailable')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Ask about alternatives/ }).getAttribute('href')).toBe('/contact-us/?product=Old%20chair');
  });
  test('availability badge is quiet when available', () => {
    const { container } = render(<AvailabilityBadge p={{ availability: 'available' }} />);
    expect(container.innerHTML).toBe('');
    render(<AvailabilityBadge p={{ availability: 'limited' }} />);
    expect(screen.getByText('Limited stock')).toBeTruthy();
  });
});
