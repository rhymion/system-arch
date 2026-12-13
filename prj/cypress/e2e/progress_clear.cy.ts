// Hand-written (kept in prj/): the clear record pages (user_stage_progress; its generated specs are
// off, x-generate.test: false, because the record's save check refuses their made-up clears).
//
// The board of a clear is shown read-only by components/user_stage_progress/cleared_layout.tsx.
// Data: prj/cypress/support/progress_fixtures.ts (demo stage 1-2 under its own code, with a
// board that clears it).
import { TEST_CREDENTIALS } from '../support/test-credentials';

// What the pages show (messages/en.json, BoardSvg aria-label).
const BOARD = '[role="group"][aria-label="Board"]';

function exactRe(text: string): RegExp {
  return new RegExp('^' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$');
}

describe('Clear record pages', () => {
  beforeEach(() => {
    cy.task('db:reset');
    cy.task('db:seed');
    cy.task('db:grantAllPermissions');
    Cypress.session.clearAllSavedSessions();
    cy.clearCookies();
    cy.clearLocalStorage();
    cy.visit('/en/');
    cy.window().then((win) => { win.sessionStorage.clear(); });
    cy.login(TEST_CREDENTIALS.email, TEST_CREDENTIALS.password);
  });

  // A clear as the drill save records it: the time of the save, to the millisecond.
  const recordedClear = (d: any) => ({
    cleared_at: new Date().toISOString(), best_cost: d.cost, cleared_stage_revision: d.stage.revision, cleared_layout: d.clearing,
  });

  it('U1 lists a clear and shows its board read-only on the view page', () => {
    cy.task<any>('db:populateClearStage').then((d) => {
      cy.task('db:populateProgress', { stageId: d.stage.id, data: recordedClear(d) });
      cy.visit('/en/user_stage_progress');
      cy.contains(exactRe(d.label)).click();
      cy.url().should('include', '/user_stage_progress/view');
      cy.contains('Board of the clear').should('be.visible');
      cy.get(BOARD).should('be.visible');
      cy.contains('button', 'Lock').should('not.exist');
    });
  });

  it('U2 shows that a record without a clear is not cleared yet', () => {
    cy.task<any>('db:populateClearStage').then((d) => {
      cy.task('db:populateProgress', { stageId: d.stage.id, data: { card_seen_at: new Date().toISOString() } });
      cy.visit('/en/user_stage_progress');
      cy.contains(exactRe(d.label)).click();
      cy.contains('Not cleared yet.').should('be.visible');
      cy.get(BOARD).should('not.exist');
    });
  });

  it('U3 saves the edit form of a clear unchanged: the clear passes the save check as it was', () => {
    cy.task<any>('db:populateClearStage').then((d) => {
      cy.task<any>('db:populateProgress', { stageId: d.stage.id, data: recordedClear(d) }).then((row) => {
        cy.visit(`/en/user_stage_progress/edit/${row.id}`);
        cy.get(BOARD).should('be.visible');
        cy.clickButton('Save');
        cy.url().should('not.include', '/edit/');
        cy.task<any[]>('db:readProgress', d.stage.id).then((rows) => {
          expect(rows[0].cleared_layout).to.eq(d.clearing);
          expect(rows[0].best_cost).to.eq(d.cost);
          expect(Math.abs(Date.parse(rows[0].cleared_at) - Date.parse(row.cleared_at))).to.be.at.most(60_000);
        });
      });
    });
  });
});
