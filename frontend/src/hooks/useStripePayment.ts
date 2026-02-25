'use client';

import { useState } from 'react';
import { useStripe, useElements, CardElement } from '@stripe/react-stripe-js';

export function useStripePayment() {
  const stripe = useStripe();
  const elements = useElements();
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  const confirmPayment = async (clientSecret: string): Promise<string | null> => {
    if (!stripe || !elements) return null;
    setProcessing(true);
    setError(null);

    const cardElement = elements.getElement(CardElement);
    if (!cardElement) {
      setProcessing(false);
      return null;
    }

    const { error: stripeError, paymentIntent } = await stripe.confirmCardPayment(clientSecret, {
      payment_method: { card: cardElement },
    });

    setProcessing(false);
    if (stripeError) {
      setError(stripeError.message ?? 'Payment failed');
      return null;
    }
    return paymentIntent?.id ?? null;
  };

  return { confirmPayment, error, processing };
}
