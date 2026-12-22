import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import PrivacyPage from '@/app/privacy/page';
import TermsPage from '@/app/terms/page';

describe('Phase 5 public legal pages', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders /privacy with Data Deletion section and Google compliance notice', () => {
    render(<PrivacyPage />);
    expect(
      screen.getByRole('heading', { name: /Privacy Policy/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /Data Deletion/i })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Google API Services User Data Policy/i)
    ).toBeInTheDocument();
  });

  it('renders /terms with YouTube and Meta platform references', () => {
    render(<TermsPage />);
    expect(
      screen.getByRole('heading', { name: /Terms of Service/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/YouTube Terms of Service/i)).toBeInTheDocument();
    expect(screen.getByText(/Meta Platform Terms/i)).toBeInTheDocument();
  });
});
