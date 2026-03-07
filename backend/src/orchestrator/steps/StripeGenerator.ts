interface CheckoutConfig {
  publishableKey: string;
  productName: string;
  priceAmount: number; // cents
  currency: string;
}

interface WorkerConfig {
  secretKey: string;
}

/**
 * StripeGenerator — generates Stripe checkout UI and Worker endpoint code.
 *
 * Approach: generates static HTML checkout page + a Cloudflare Worker
 * PaymentIntent handler. The generated Worker runs as a new route on
 * the preview Worker (POST /api/payments/create-intent).
 *
 * Assumption: The user's Stripe keys are collected via in-chat flow
 * before this step runs and stored in the per-app D1 as encrypted secrets.
 * Key decryption is handled by the orchestrator before calling this generator.
 */
export class StripeGenerator {
  generateCheckoutPage(config: CheckoutConfig): string {
    const { publishableKey, productName, priceAmount, currency } = config;
    const formatted = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.toUpperCase(),
    }).format(priceAmount / 100);

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Pay — ${productName}</title>
  <script src="https://js.stripe.com/v3/stripe.js"></script>
  <style>
    body { font-family: monospace; background: #F0ECE6; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
    .card { border: 2px solid #0A0A0A; padding: 2rem; max-width: 400px; width: 100%; background: white; }
    h1 { font-size: 1.25rem; margin: 0 0 0.5rem; font-weight: 900; letter-spacing: -0.03em; }
    .price { font-size: 2rem; font-weight: 900; letter-spacing: -0.04em; margin-bottom: 1.5rem; }
    #payment-element { margin-bottom: 1.5rem; }
    button { width: 100%; padding: 0.75rem; background: #C4463A; color: white; border: none; font-family: monospace; font-size: 11px; text-transform: uppercase; letter-spacing: 0.2em; cursor: pointer; }
    button:disabled { opacity: 0.5; }
    #error { color: #C4463A; font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em; margin-top: 0.5rem; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${productName}</h1>
    <p class="price">${formatted}</p>
    <form id="payment-form">
      <div id="payment-element"></div>
      <button id="submit-btn" type="submit">Pay ${formatted}</button>
      <p id="error"></p>
    </form>
  </div>
  <script>
    const stripe = Stripe('${publishableKey}');
    let elements;
    (async () => {
      const res = await fetch('/api/payments/create-intent', { method: 'POST' });
      const { clientSecret } = await res.json();
      elements = stripe.elements({ clientSecret });
      const paymentElement = elements.create('payment');
      paymentElement.mount('#payment-element');
    })();
    document.getElementById('payment-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      document.getElementById('submit-btn').disabled = true;
      const { error } = await stripe.confirmPayment({
        elements,
        confirmParams: { return_url: window.location.origin + '/payment-success.html' },
      });
      if (error) {
        document.getElementById('error').textContent = error.message;
        document.getElementById('submit-btn').disabled = false;
      }
    });
  </script>
</body>
</html>`;
  }

  generateWorkerEndpoint(config: WorkerConfig): string {
    return `// Generated PaymentIntent Worker endpoint
// POST /api/payments/create-intent
export async function handleCreatePaymentIntent(request, env) {
  const stripe = require('stripe')(${JSON.stringify(config.secretKey)});
  const paymentIntent = await stripe.paymentIntents.create({
    amount: env.PAYMENT_AMOUNT, // Set in Worker env vars
    currency: env.PAYMENT_CURRENCY || 'usd',
    automatic_payment_methods: { enabled: true },
  });
  return Response.json({ clientSecret: paymentIntent.client_secret });
}`;
  }
}
