// Hand-written API spec for clear records (user_stage_progress; its generated specs are off,
// x-generate.test: false). Covers:
// - C: a drill save records the clear through the checked entry points, in its transaction, also
//   for a user with only a player's rights;
// - V: the record's save check (lib/user_stage_progress/service_validation_custom.ts) refuses any
//   clear the server cannot play through, whichever path writes it;
// - P: the permission-denied cells of the security matrix, as the generated spec had them.
import { TEST_API_KEY } from '../../support/test-credentials';

const API_BASE = '/api/user_stage_progress';
const DRILL_API = '/api/drill';

const asAdmin = { 'X-API-Key': TEST_API_KEY };

describe('API: Clear records', () => {
  beforeEach(() => {
    cy.task('db:reset');
    cy.task('db:seed');
    cy.task('db:grantAllPermissions');
  });

  describe('C. Recorded by the drill save', () => {
    it('C1 a drill saved with a clearing board records the clear: cost, revision, board and time', () => {
      cy.task<any>('db:populateClearStage').then((d) => {
        cy.request({ method: 'POST', url: DRILL_API, headers: asAdmin, body: { stage_id: d.stage.id, layout: d.clearing } })
          .its('status').should('eq', 201);
        cy.task<any[]>('db:readProgress', d.stage.id).then((rows) => {
          expect(rows).to.have.length(1);
          expect(rows[0].best_cost).to.eq(d.cost);
          expect(rows[0].cleared_stage_revision).to.eq(d.stage.revision);
          expect(rows[0].cleared_layout).to.eq(d.clearing);
          expect(Math.abs(Date.parse(rows[0].cleared_at) - Date.now())).to.be.lessThan(120_000);
        });
      });
    });

    it('C2 saving the same clear again, or a board that does not clear, leaves the record as it was', () => {
      cy.task<any>('db:populateClearStage').then((d) => {
        cy.request({ method: 'POST', url: DRILL_API, headers: asAdmin, body: { stage_id: d.stage.id, layout: d.clearing } }).then((created) => {
          cy.task<any[]>('db:readProgress', d.stage.id).then((before) => {
            for (const layout of [d.clearing, d.failing]) {
              cy.request({ method: 'PUT', url: `${DRILL_API}/${created.body.id}`, headers: asAdmin, body: { stage_id: d.stage.id, layout } })
                .its('status').should('eq', 200);
            }
            cy.task<any[]>('db:readProgress', d.stage.id).should('deep.eq', before);
          });
        });
      });
    });

    it('C3 a player records their own clear, and a new drill gets the stage\'s board, through the checked entry points', () => {
      cy.task<any>('db:populateClearStage').then((d) => {
        cy.task<any>('db:createPlayerApiUser', 'c3').then((player) => {
          const asPlayer = { 'X-API-Key': player.apiKey };
          cy.request({ method: 'POST', url: DRILL_API, headers: asPlayer, body: { stage_id: d.stage.id, layout: '{}' } }).then((res) => {
            expect(res.status).to.eq(201);
            cy.task<any>('db:readDrillBoard', res.body.id).its('layout.stageId').should('eq', d.stage.id);
            cy.request({ method: 'PUT', url: `${DRILL_API}/${res.body.id}`, headers: asPlayer, body: { stage_id: d.stage.id, layout: d.clearing } })
              .its('status').should('eq', 200);
          });
          cy.task<any[]>('db:readProgress', d.stage.id).then((rows) => {
            expect(rows).to.have.length(1);
            expect(rows[0].creator_id).to.eq(player.userId);
            expect(rows[0].best_cost).to.eq(d.cost);
          });
        });
      });
    });
  });

  describe('V. Only a clear the server can play through is stored', () => {
    const clearBody = (d: any, over: Record<string, unknown> = {}) => ({
      stage_id: d.stage.id,
      cleared_at: new Date().toISOString(),
      best_cost: d.cost,
      cleared_stage_revision: d.stage.revision,
      cleared_layout: d.clearing,
      ...over,
    });
    const expectRefused = (body: (d: any) => Record<string, unknown>) => {
      cy.task<any>('db:populateClearStage').then((d) => {
        cy.request({ method: 'POST', url: API_BASE, headers: asAdmin, body: body(d), failOnStatusCode: false })
          .its('status').should('eq', 422);
        cy.task<any[]>('db:readProgress', d.stage.id).should('have.length', 0);
      });
    };

    it('V1 refuses a board that does not clear the stage', () => {
      expectRefused((d) => clearBody(d, { cleared_layout: d.failing }));
    });

    it('V2 refuses a cost or a revision other than the board\'s', () => {
      expectRefused((d) => clearBody(d, { best_cost: 1 }));
      expectRefused((d) => clearBody(d, { cleared_stage_revision: d.stage.revision + 1 }));
    });

    it('V3 refuses a new clear dated other than now, and a clear given only in part', () => {
      expectRefused((d) => clearBody(d, { cleared_at: '2026-01-01T00:00:00.000Z' }));
      expectRefused((d) => ({ stage_id: d.stage.id, cleared_at: new Date().toISOString(), best_cost: 100 }));
    });

    it('V4 stores a genuine clear, and a record without one', () => {
      cy.task<any>('db:populateClearStage').then((d) => {
        cy.request({ method: 'POST', url: API_BASE, headers: asAdmin, body: clearBody(d) }).its('status').should('eq', 201);
      });
      cy.task<any>('db:populateClearStage').then((d) => {
        cy.request({ method: 'POST', url: API_BASE, headers: asAdmin, body: { stage_id: d.stage.id, card_seen_at: new Date().toISOString() } })
          .its('status').should('eq', 201);
      });
    });

    it('V5 keeps a recorded clear: the card seen may change, the clear may not be taken away', () => {
      cy.task<any>('db:populateClearStage').then((d) => {
        const recorded = {
          cleared_at: '2026-12-01T10:00:00.000Z', best_cost: d.cost, cleared_stage_revision: d.stage.revision, cleared_layout: d.clearing,
        };
        cy.task<any>('db:populateProgress', { stageId: d.stage.id, data: recorded }).then((row) => {
          const url = `${API_BASE}/${row.id}`;
          cy.request({ method: 'PUT', url, headers: asAdmin, body: { stage_id: d.stage.id, card_seen_at: new Date().toISOString(), ...recorded } })
            .its('status').should('eq', 200);
          cy.request({
            method: 'PUT', url, headers: asAdmin, failOnStatusCode: false,
            body: { stage_id: d.stage.id, cleared_at: null, best_cost: null, cleared_stage_revision: null, cleared_layout: null },
          }).its('status').should('eq', 422);
          cy.task<any[]>('db:readProgress', d.stage.id).then((rows) => {
            expect(rows[0].cleared_layout).to.eq(d.clearing);
            expect(rows[0].card_seen_at).to.not.eq(null);
          });
        });
      });
    });
  });

  describe('P. Permission errors', () => {
    const withRecord = (fn: (rows: any[], limitedKey: string) => void) => {
      cy.task<any>('db:populateClearStage').then((d) => {
        cy.task<any>('db:populateProgress', { stageId: d.stage.id, data: { card_seen_at: new Date().toISOString() } }).then((row) => {
          cy.task<string>('db:createLimitedApiUser', 'user_stage_progress').then((limitedKey) => fn([row], limitedKey));
        });
      });
    };
    const denied = (req: Partial<Cypress.RequestOptions>, key: string) =>
      cy.request({ ...req, headers: { 'X-API-Key': key }, failOnStatusCode: false }).its('status').should('eq', 403);

    it('P1 refuses list, export and options', () => {
      // security-cell: entity=user_stage_progress operation=list case=permission_denied
      // security-cell: entity=user_stage_progress operation=export case=permission_denied
      // security-cell: entity=user_stage_progress operation=options case=permission_denied
      withRecord((_rows, key) => {
        denied({ url: API_BASE }, key);
        denied({ url: `${API_BASE}/export` }, key);
        denied({ url: `${API_BASE}/options` }, key);
      });
    });

    it('P2 refuses detail', () => {
      // security-cell: entity=user_stage_progress operation=detail case=permission_denied
      withRecord(([row], key) => denied({ url: `${API_BASE}/${row.id}` }, key));
    });

    it('P3 refuses create and bulk create, and creates nothing', () => {
      // security-cell: entity=user_stage_progress operation=create case=permission_denied
      // security-cell: entity=user_stage_progress operation=bulk_create case=permission_denied
      withRecord(([row], key) => {
        denied({ method: 'POST', url: API_BASE, body: { stage_id: row.stage_id } }, key);
        denied({ method: 'POST', url: `${API_BASE}/bulk`, body: [{ stage_id: row.stage_id }] }, key);
        cy.task<any[]>('db:readProgress', row.stage_id).should('have.length', 1);
      });
    });

    it('P4 refuses update and bulk update, and writes nothing', () => {
      // security-cell: entity=user_stage_progress operation=update case=permission_denied
      // security-cell: entity=user_stage_progress operation=bulk_update case=permission_denied
      withRecord(([row], key) => {
        denied({ method: 'PUT', url: `${API_BASE}/${row.id}`, body: { stage_id: row.stage_id, card_seen_at: null } }, key);
        denied({ method: 'PUT', url: `${API_BASE}/bulk`, body: [{ id: row.id, card_seen_at: null }] }, key);
        cy.task<any[]>('db:readProgress', row.stage_id).its('0.card_seen_at').should('eq', row.card_seen_at);
      });
    });

    it('P5 refuses delete and bulk delete, and keeps the record', () => {
      // security-cell: entity=user_stage_progress operation=delete case=permission_denied
      // security-cell: entity=user_stage_progress operation=bulk_delete case=permission_denied
      withRecord(([row], key) => {
        denied({ method: 'DELETE', url: `${API_BASE}/${row.id}` }, key);
        denied({ method: 'DELETE', url: `${API_BASE}/bulk`, body: [{ id: row.id }] }, key);
        cy.task<any[]>('db:readProgress', row.stage_id).should('have.length', 1);
      });
    });
  });
});
