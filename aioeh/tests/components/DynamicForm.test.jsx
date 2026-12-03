// @vitest-environment jsdom
/**
 * Form validation and submission (the CMS-defined contact and estimate forms, as served by the API).
 */
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// Next.js navigation is mocked: components read the current path/query through next/navigation
const nav = vi.hoisted(() => ({ path: '/', search: '' }));
vi.mock('next/navigation', () => ({
  usePathname: () => nav.path,
  useSearchParams: () => new URLSearchParams(nav.search),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  useParams: () => ({}),
}));
import contact from './fixtures/form-contact.json';
import estimate from './fixtures/form-estimate.json';

const submit = vi.fn();
vi.mock('@/web/lib/api/services.js', () => ({ formsApi: { submit: (...a) => submit(...a) } }));
const { DynamicForm } = await import('@/web/components/forms/DynamicForm.jsx');
const show = (form, path = '/contact-us/') => { [nav.path, nav.search] = path.split('?'); nav.search = nav.search || ''; return render(<DynamicForm form={form} />); };

describe('contact form', () => {
  beforeEach(() => submit.mockReset());
  test('required fields show accessible inline errors and nothing is sent', async () => {
    const user = userEvent.setup();
    show(contact);
    await user.click(screen.getByRole('button', { name: /Send message/ }));
    const name = screen.getByLabelText(/Full name/);
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(name.getAttribute('aria-describedby').split(' ').find((x) => x.endsWith('-error')))?.textContent).toBeTruthy();
    expect(submit).not.toHaveBeenCalled();
  });
  test('invalid email and short message are rejected client-side', async () => {
    const user = userEvent.setup();
    show(contact);
    await user.type(screen.getByLabelText(/Full name/), 'Aoife Byrne');
    await user.type(screen.getByLabelText(/Email address/), 'not-an-email');
    await user.selectOptions(screen.getByLabelText(/What is it about/), 'Payments');
    await user.type(screen.getByLabelText(/^Message/), 'short');
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: /Send message/ }));
    expect(screen.getByLabelText(/Email address/).getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText(/^Message/).getAttribute('aria-invalid')).toBe('true');
    expect(submit).not.toHaveBeenCalled();
  });
  test('valid submission is sent once and shows the CMS success message; server field errors are shown inline', async () => {
    submit.mockRejectedValueOnce({ isAxiosError: true, response: { status: 422, data: { error: { code: 'validation_failed', message: 'Please check the form', details: [{ path: 'email', message: 'This email domain does not accept mail' }] } } } });
    submit.mockResolvedValueOnce({ successTitle: 'Thanks — message received', successMessage: 'We’ll get back to you.' });
    const user = userEvent.setup();
    show(contact, '/contact-us/?utm_source=google');
    await user.type(screen.getByLabelText(/Full name/), 'Aoife Byrne');
    await user.type(screen.getByLabelText(/Email address/), 'aoife@example.ie');
    await user.selectOptions(screen.getByLabelText(/What is it about/), 'Payments');
    await user.type(screen.getByLabelText(/^Message/), 'Hello, I would like to pay a deposit.');
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: /Send message/ }));
    expect(await screen.findByText('This email domain does not accept mail')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Send message/ }));
    expect(await screen.findByRole('status')).toBeTruthy();
    expect(screen.getByText('Thanks — message received')).toBeTruthy();
    expect(submit).toHaveBeenCalledTimes(2);
    expect(submit.mock.calls[1][0]).toBe('contact');
    expect(submit.mock.calls[1][1]).toMatchObject({ name: 'Aoife Byrne', email: 'aoife@example.ie', utm: { utm_source: 'google' }, page: '/contact-us/' });
  });
});

describe('estimate form (multi-step, conditional fields)', () => {
  beforeEach(() => submit.mockReset());
  test('step 1 validates before moving on; date fields appear only when the visitor has a date', async () => {
    const user = userEvent.setup();
    show(estimate, '/receive-an-estimate/?type=Wedding');
    expect(screen.queryByLabelText(/When does your event start/)).toBeNull();
    const next = screen.getByRole('button', { name: /Next|Continue/ });
    await user.click(next);
    expect(submit).not.toHaveBeenCalled();
    await user.click(screen.getByRole('radio', { name: 'Yes' }));
    expect(screen.getByLabelText(/When does your event start/)).toBeTruthy();
    await user.click(screen.getByRole('radio', { name: 'No' }));
    expect(screen.queryByLabelText(/When does your event start/)).toBeNull();
  });
});
