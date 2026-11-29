// Hand-written (kept in prj/): GET /api/puzzle/stage/:id (prj/app/api/puzzle/stage/[id]/route.ts),
// the stage as the mobile app's board reads it.
import { TEST_API_KEY } from '../../support/test-credentials';

const API_BASE = '/api/puzzle/stage';

describe('API: Puzzle stage', () => {
  beforeEach(() => {
    cy.task('db:reset');
    cy.task('db:seed');
    cy.task('db:grantAllPermissions');
    Cypress.session.clearAllSavedSessions();
  });

  it('returns the stage config and the after-clear information', () => {
    cy.task<any[]>('db:populateStage', 1).then((records) => {
      cy.request({ url: `${API_BASE}/${records[0].id}`, headers: { 'X-API-Key': TEST_API_KEY } }).then((res) => {
        expect(res.status).to.eq(200);
        expect(res.body.config.stageId).to.eq(records[0].id);
        expect(res.body.config.gridCols).to.eq(records[0].grid_cols);
        expect(res.body.config.preplaced.stageId).to.eq(records[0].id);
        expect(res.body.afterClear).to.have.all.keys('quiz', 'progress', 'nextStage');
      });
    });
  });

  it('returns 404 for an unknown stage', () => {
    cy.request({ url: `${API_BASE}/non-existent-id`, headers: { 'X-API-Key': TEST_API_KEY }, failOnStatusCode: false })
      .its('status').should('eq', 404);
  });

  it('returns 401 without credentials', () => {
    cy.task<any[]>('db:populateStage', 1).then((records) => {
      cy.request({ url: `${API_BASE}/${records[0].id}`, failOnStatusCode: false }).its('status').should('eq', 401);
    });
  });

  for (const entity of ['stage', 'part_type']) {
    it(`returns 403 to a caller who may not read ${entity}`, () => {
      cy.task<any[]>('db:populateStage', 1).then((records) => {
        cy.task<string>('db:createLimitedApiUser', entity).then((limitedKey) => {
          cy.request({ url: `${API_BASE}/${records[0].id}`, headers: { 'X-API-Key': limitedKey }, failOnStatusCode: false })
            .then((res) => {
              expect(res.status).to.eq(403);
              expect(res.body).not.to.have.property('config');
            });
        });
      });
    });
  }
});
