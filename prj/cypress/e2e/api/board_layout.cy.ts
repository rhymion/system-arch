// Hand-written (kept in prj/): what the board API does with a pre-placed board's layout on save,
// and the part type delete check that stands in for the old board_node FK.
//
// The generated API spec (cypress/e2e/api/board.cy.ts) covers the CRUD, bulk, permission and
// export tests and leaves the layout at its default. This spec covers the rules of
// lib/board/service_validation_custom.ts and lib/part_type/service_validation_delete.ts.
// Data: prj/cypress/support/drill_fixtures.ts (populateBoardLayoutDependencies): a 3 × 2 stage
// whose board holds the source part locked at (0, 0) as "src"; the source may connect to the
// server.
import { TEST_API_KEY } from '../../support/test-credentials';

const API_BASE = '/api/board';
const headers = { 'X-API-Key': TEST_API_KEY };

type Node = { key: string; partTypeId: string; col: number; row: number; locked?: boolean };
const layoutOf = (nodes: Node[], edges: { from: string; to: string }[] = []) => ({ stageId: null, nodes, edges });

describe('API: Board layout', () => {
  beforeEach(() => {
    cy.task('db:reset');
    cy.task('db:seed');
    cy.task('db:grantAllPermissions');
    Cypress.session.clearAllSavedSessions();
  });

  describe('B1. A board on its own', () => {
    it('B1.1 saves a well-formed board as it was sent', () => {
      cy.task<any>('db:populateBoardLayoutDependencies').then((deps) => {
        const layout = layoutOf(
          [
            { key: 'a', partTypeId: deps.source.id, col: 0, row: 0, locked: true },
            { key: 'b', partTypeId: deps.server.id, col: 5, row: 5 },
          ],
          [{ from: 'a', to: 'b' }],
        );
        cy.request({ method: 'POST', url: API_BASE, headers, body: { name: 'Free board', layout: JSON.stringify(layout) } })
          .then((res) => {
            expect(res.status).to.eq(201);
            cy.task('db:readBoardLayout', res.body.id).should('deep.eq', layout);
          });
      });
    });

    it('B1.2 rejects text that is not a layout', () => {
      cy.request({
        method: 'POST', url: API_BASE, headers, failOnStatusCode: false,
        body: { name: 'Broken board', layout: 'not a layout' },
      }).its('status').should('eq', 422);
    });

    it('B1.3 rejects a connection the parts do not allow, and two parts in one cell', () => {
      cy.task<any>('db:populateBoardLayoutDependencies').then((deps) => {
        const wrongWay = layoutOf(
          [
            { key: 'a', partTypeId: deps.source.id, col: 0, row: 0 },
            { key: 'b', partTypeId: deps.server.id, col: 1, row: 0 },
          ],
          [{ from: 'b', to: 'a' }],
        );
        const sameCell = layoutOf([
          { key: 'a', partTypeId: deps.source.id, col: 0, row: 0 },
          { key: 'b', partTypeId: deps.server.id, col: 0, row: 0 },
        ]);
        for (const layout of [wrongWay, sameCell]) {
          cy.request({
            method: 'POST', url: API_BASE, headers, failOnStatusCode: false,
            body: { name: 'Bad board', layout: JSON.stringify(layout) },
          }).its('status').should('eq', 422);
        }
      });
    });
  });

  describe('B2. A board a stage uses', () => {
    it('B2.1 rejects a change that no longer fits the stage\'s grid, and keeps the board', () => {
      cy.task<any>('db:populateBoardLayoutDependencies').then((deps) => {
        const outside = layoutOf([{ key: 'src', partTypeId: deps.source.id, col: 5, row: 0, locked: true }]);
        cy.request({
          method: 'PUT', url: `${API_BASE}/${deps.board.id}`, headers, failOnStatusCode: false,
          body: { name: deps.board.name, layout: JSON.stringify(outside) },
        }).its('status').should('eq', 422);
        cy.task<any>('db:readBoardLayout', deps.board.id).its('nodes.0.col').should('eq', 0);
      });
    });

    it('B2.2 rejects removing a part a failure event of the stage names', () => {
      cy.task<any>('db:populateBoardLayoutDependencies', true).then((deps) => {
        const renamed = layoutOf([{ key: 'renamed', partTypeId: deps.source.id, col: 0, row: 0, locked: true }]);
        cy.request({
          method: 'PUT', url: `${API_BASE}/${deps.board.id}`, headers, failOnStatusCode: false,
          body: { name: deps.board.name, layout: JSON.stringify(renamed) },
        }).its('status').should('eq', 422);
      });
    });

    it('B2.3 accepts a change that still fits the stage', () => {
      cy.task<any>('db:populateBoardLayoutDependencies', true).then((deps) => {
        const moved = layoutOf([{ key: 'src', partTypeId: deps.source.id, col: 2, row: 1, locked: true }]);
        cy.request({
          method: 'PUT', url: `${API_BASE}/${deps.board.id}`, headers,
          body: { name: deps.board.name, layout: JSON.stringify(moved) },
        }).its('status').should('eq', 200);
        cy.task('db:readBoardLayout', deps.board.id).should('deep.eq', moved);
      });
    });
  });

  describe('B3. Part types on boards', () => {
    it('B3.1 refuses to delete a part type a board holds', () => {
      cy.task<any>('db:populateBoardLayoutDependencies').then((deps) => {
        cy.request({
          method: 'DELETE', url: `/api/part_type/${deps.source.id}`, headers, failOnStatusCode: false,
        }).its('status').should('eq', 422);
        cy.request({ url: `/api/part_type/${deps.source.id}`, headers }).its('status').should('eq', 200);
      });
    });
  });
});
