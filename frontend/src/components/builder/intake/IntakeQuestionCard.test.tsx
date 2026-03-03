import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import IntakeQuestionCard from './IntakeQuestionCard';

describe('IntakeQuestionCard', () => {
  afterEach(() => cleanup());

  it('shows fallback text when philosophy question has no options', () => {
    render(
      <IntakeQuestionCard
        questions={[{
          id: 'q1',
          question: 'Pick a design direction',
          type: 'philosophy',
          required: false,
          options: [],
        }]}
        round={1}
        totalRounds={1}
        onSubmit={vi.fn()}
      />
    );
    expect(screen.getByText(/design options are being generated/i)).toBeDefined();
  });

  it('shows fallback text when single_choice question has no options', () => {
    render(
      <IntakeQuestionCard
        questions={[{
          id: 'q2',
          question: 'Choose one',
          type: 'single_choice',
          required: false,
          options: [],
        }]}
        round={1}
        totalRounds={1}
        onSubmit={vi.fn()}
      />
    );
    expect(screen.getByText(/no options available/i)).toBeDefined();
  });

  it('shows fallback text when multi_choice question has no options', () => {
    render(
      <IntakeQuestionCard
        questions={[{
          id: 'q3',
          question: 'Select many',
          type: 'multi_choice',
          required: false,
          options: [],
        }]}
        round={1}
        totalRounds={1}
        onSubmit={vi.fn()}
      />
    );
    expect(screen.getByText(/no options available/i)).toBeDefined();
  });

  it('shows fallback text when options is undefined', () => {
    render(
      <IntakeQuestionCard
        questions={[{
          id: 'q4',
          question: 'Pick a design direction',
          type: 'philosophy',
          required: false,
        }]}
        round={1}
        totalRounds={1}
        onSubmit={vi.fn()}
      />
    );
    expect(screen.getByText(/design options are being generated/i)).toBeDefined();
  });
});
