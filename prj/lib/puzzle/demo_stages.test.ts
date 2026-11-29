import { describe, expect, it } from 'vitest';
import { DEMO_PARTS, DEMO_STAGES, toLayout, toStageConfig } from './demo_stages';
import { validateLayout } from './rules';
import { simulate } from './simulate';

// requirements §14: every stage has at least one configuration that clears, and an obviously
// bad configuration does not clear.
describe('demo stages', () => {
  it('has the 10 stages of requirements §9', () => {
    expect(DEMO_STAGES.map((s) => s.code)).toEqual(['1-1', '1-2', '1-3', '1-4', '2-1', '2-2', '2-3', '3-1', '3-2', '3-3']);
  });

  it('only refers to parts that exist', () => {
    const codes = new Set(DEMO_PARTS.map((p) => p.code));
    for (const s of DEMO_STAGES) {
      for (const code of Object.keys(s.available)) expect(codes, `${s.code}: ${code}`).toContain(code);
      if (s.unlock) expect(codes).toContain(s.unlock);
    }
  });

  it('pre-placed boards follow the placement rules', () => {
    for (const s of DEMO_STAGES) {
      const config = toStageConfig(s);
      expect(validateLayout(config.preplaced, config), s.code).toEqual([]);
    }
  });

  for (const stage of DEMO_STAGES) {
    describe(stage.code, () => {
      const config = toStageConfig(stage);
      for (const check of stage.checks) {
        it(`${check.expected}: ${check.note}`, () => {
          const layout = toLayout(check.board, config.stageId, (code) => code);
          expect(validateLayout(layout, config)).toEqual([]);
          const result = simulate(layout, config);
          expect(result.cleared, JSON.stringify(result.goals)).toBe(check.expected === 'clear');
        });
      }

      it('has one clear and one fail check', () => {
        expect(stage.checks.map((c) => c.expected).sort()).toEqual(['clear', 'fail']);
      });

      it('has a quiz with exactly one correct choice', () => {
        expect(stage.quiz.choices).toHaveLength(3);
        expect(stage.quiz.choices.filter(([, ok]) => ok)).toHaveLength(1);
      });
    });
  }
});
