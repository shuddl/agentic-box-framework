import { describe, it, expect } from 'vitest';
import { StripeGenerator } from './StripeGenerator';

describe('StripeGenerator', () => {
  it('generates checkout page HTML with Stripe publishable key embedded', () => {
    const gen = new StripeGenerator();
    const html = gen.generateCheckoutPage({
      publishableKey: 'pk_test_abc',
      productName: 'Consultation',
      priceAmount: 15000, // $150.00 in cents
      currency: 'usd',
    });
    expect(html).toContain('pk_test_abc');
    expect(html).toContain('Consultation');
    expect(html).toContain('stripe.js');
  });

  it('generates PaymentIntent Worker endpoint code', () => {
    const gen = new StripeGenerator();
    const code = gen.generateWorkerEndpoint({ secretKey: 'sk_test_xyz' });
    expect(code).toContain('PaymentIntent');
    expect(code).toContain('sk_test_xyz');
  });
});
