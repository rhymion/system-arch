// Hand-written (kept in prj/): what the drill API does with the layout on save.
//
// The generated API spec (cypress/e2e/api/drill.cy.ts) covers the CRUD, bulk, permission and
// export tests. This spec covers what the save hooks do with the layout: start from the stage's
// pre-placed board, write the layout to the drill's board, reject a layout that breaks the
// stage's placement rules (lib/puzzle/board_sync.ts, lib/drill/service_validation_custom.ts).
// Data: prj/cypress/support/drill_fixtures.ts.
import { TEST_API_KEY } from '../../support/test-credentials';

const API_BASE = '/api/drill';

describe('API: Drill layout', () => {
  beforeEach(() => {
    cy.task('db:reset');
    cy.task('db:seed');
    cy.task('db:grantAllPermissions');
    Cypress.session.clearAllSavedSessions();
  });

  describe('L. Layout on save', () => {
    // A new drill starts from the stage's pre-placed board, whatever layout it was sent with.
    const expectStartingBoard = (layoutFor: (deps: any) => string) => {
      cy.task<any>('db:populateDrillLayoutDependencies').then((deps) => {
        cy.request({
          method: 'POST',
          url: API_BASE,
          headers: { 'X-API-Key': TEST_API_KEY },
          body: { stage_id: deps.stage.id, layout: layoutFor(deps) },
        }).then((res) => {
          expect(res.status).to.eq(201);
          cy.task<any>('db:readDrillBoard', res.body.id).then((saved) => {
            expect(saved.layout).to.deep.eq({
              stageId: deps.stage.id,
              nodes: [{ key: 'src', partTypeId: deps.source.id, col: 0, row: 0, locked: true }],
              edges: [],
            });
            expect(saved.board.kind).to.eq('draft');
            expect(saved.nodes).to.deep.eq([{ name: 'src', part_type_id: deps.source.id, col: 0, row: 0, locked: true }]);
          });
        });
      });
    };

    it('L1.1 an empty layout ({}, the form\'s default) becomes the stage\'s starting board', () => {
      expectStartingBoard(() => '{}');
    });

    it('L1.2 text that is not a layout becomes the stage\'s starting board', () => {
      expectStartingBoard(() => 'not a layout');
    });

    it('L1.3 a layout for another stage becomes this stage\'s starting board', () => {
      expectStartingBoard((deps) => JSON.stringify({ stageId: deps.stage2.id, nodes: [], edges: [] }));
    });

    it('L2 a layout for the drill\'s stage is saved and written to its board', () => {
      cy.task<any>('db:populateDrillLayoutDependencies').then((deps) => {
        const layout = {
          stageId: deps.stage.id,
          nodes: [
            { key: 'src', partTypeId: deps.source.id, col: 0, row: 0, locked: true },
            { key: 'test-server-1', partTypeId: deps.server.id, col: 1, row: 0 },
          ],
          edges: [],
        };
        cy.request({
          method: 'POST',
          url: API_BASE,
          headers: { 'X-API-Key': TEST_API_KEY },
          body: { stage_id: deps.stage.id, layout: JSON.stringify(layout) },
        }).then((res) => {
          expect(res.status).to.eq(201);
          cy.task<any>('db:readDrillBoard', res.body.id).then((saved) => {
            expect(saved.layout).to.deep.eq(layout);
            expect(saved.nodes.map((n: any) => [n.name, n.col, n.row])).to.deep.eq([['src', 0, 0], ['test-server-1', 1, 0]]);
          });
        });
      });
    });

    it('L3 rejects a layout that breaks the stage\'s placement rules and stores nothing', () => {
      cy.task<any>('db:populateDrillLayoutDependencies').then((deps) => {
        const outOfGrid = {
          stageId: deps.stage.id,
          nodes: [
            { key: 'src', partTypeId: deps.source.id, col: 0, row: 0, locked: true },
            { key: 'test-server-1', partTypeId: deps.server.id, col: 9, row: 9 },
          ],
          edges: [],
        };
        cy.request({
          method: 'POST',
          url: API_BASE,
          headers: { 'X-API-Key': TEST_API_KEY },
          body: { stage_id: deps.stage.id, layout: JSON.stringify(outOfGrid) },
          failOnStatusCode: false,
        }).then((res) => {
          expect(res.status).to.be.gte(400).and.lt(500);
        });
        cy.request({ url: API_BASE, headers: { 'X-API-Key': TEST_API_KEY } }).its('body.total').should('eq', 0);
      });
    });

    it('L4 moving a drill to another stage starts its board over from that stage, on the same board', () => {
      cy.task<any>('db:populateDrillLayoutDependencies').then((deps) => {
        cy.task<any[]>('db:populateDrillLayout', 1).then((records) => {
          cy.request({
            method: 'PUT',
            url: `${API_BASE}/${records[0].id}`,
            headers: { 'X-API-Key': TEST_API_KEY },
            body: { stage_id: deps.stage2.id, layout: records[0].layout },
          }).then((res) => {
            expect(res.status).to.eq(200);
            cy.task<any>('db:readDrillBoard', records[0].id).then((saved) => {
              expect(saved.layout.stageId).to.eq(deps.stage2.id);
              expect(saved.board.id, 'the drill keeps its board').to.eq(records[0].board_id);
              expect(saved.nodes).to.have.length(1);
            });
          });
        });
      });
    });
  });
});
