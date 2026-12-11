// Hand-written (kept in prj/): what the board does on the drill pages.
//
// The generated drill spec (cypress/e2e/drill.cy.ts) covers the list, create, edit, delete and
// required-field tests, and leaves the layout alone: it is shown and edited by the board
// (components/drill/layout.tsx → components/puzzle/BoardEditor.tsx), not by a field it could
// fill. This spec drives the board itself. Data: prj/cypress/support/drill_fixtures.ts (stages
// with a 3 × 2 grid, the source part locked at the top left as "src", and the server part
// available once).
import { TEST_API_KEY, TEST_CREDENTIALS } from '../support/test-credentials';

// cy.contains() matches substrings; anchor the names looked up in the list.
function exactRe(text: string): RegExp {
  return new RegExp('^' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$');
}

// What the board shows (messages/en.json PuzzleBoard, BoardSvg aria-labels).
const BOARD = '[role="group"][aria-label="Board"]';
const SOURCE_NODE = '[aria-label="Test Source src"]';
const SERVER_NODE = '[aria-label="Test Server test-server-1"]';
const NO_STAGE = 'Choose a stage and save to edit the board.';

function openEditOf(stageLabel: string) {
  cy.visit('/en/drill');
  cy.get('.MuiDataGrid-virtualScroller').scrollTo('bottom', { ensureScrollable: false });
  cy.contains(exactRe(stageLabel)).click();
  cy.get('a[aria-label="Edit"]').click();
  cy.url().should('include', '/drill/edit');
}

function saveAndBackToList() {
  cy.clickButton('Save');
  cy.url().should('include', '/drill');
  cy.url().should('not.include', '/drill/');
}

/** The id of the only drill, through the API (the tests create one at a time). */
function onlyDrillId() {
  return cy.request({ url: '/api/drill', headers: { 'X-API-Key': TEST_API_KEY } }).then((res) => {
    expect(res.body.total).to.eq(1);
    return res.body.rows[0].id as string;
  });
}

describe('Drill pages: the board', () => {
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

  describe('Create', () => {
    it('L2.1 creates with a stage only: the board starts from the stage\'s pre-placed parts', () => {
      cy.task<any>('db:populateDrillLayoutDependencies').then((deps) => {
        cy.visit('/en/drill');
        cy.clickButton('Create New Drill');
        cy.url().should('include', '/drill/new');
        // Before a stage is saved the board asks for one; the layout's text ("{}") is not shown.
        cy.contains(NO_STAGE).should('be.visible');
        cy.get('input, textarea')
          .filter((_, el) => (el as HTMLInputElement).value === '{}')
          .should('have.length', 0);
        cy.selectAutocomplete('Stage', deps.stage.name);
        saveAndBackToList();
        cy.contains('.MuiDataGrid-cell', exactRe(deps.stage.name)).scrollIntoView().should('be.visible');
        onlyDrillId().then((id) => {
          cy.task<any>('db:readDrillBoard', id).then((saved) => {
            expect(saved.layout.stageId).to.eq(deps.stage.id);
            expect(saved.nodes.map((n: any) => n.name)).to.deep.eq(['src']);
          });
        });
        // View page: the stage and its board, read-only.
        cy.contains('.MuiDataGrid-cell', exactRe(deps.stage.name)).find('a').first().click();
        cy.url().should('include', '/drill/view');
        cy.checkField('Stage', deps.stage.name);
        cy.get(BOARD).should('be.visible');
        cy.get(SOURCE_NODE).should('exist');
        cy.get('[aria-label^="Test Server "]').should('not.exist'); // no palette on the view page
      });
    });
  });

  describe('Edit', () => {
    it('L3.1 places a part on the board and saves it', () => {
      cy.task<any[]>('db:populateDrillLayout', 1).then((records) => {
        openEditOf(records[0].stage_label);
        cy.get(BOARD).should('be.visible');
        cy.get('button[aria-label="Test Server 1 left"]').click();
        cy.get('[aria-label="2-1"]').click();
        cy.get(SERVER_NODE).should('exist');
        cy.get('button[aria-label="Test Server 0 left"]').should('be.disabled');
        saveAndBackToList();
        cy.task<any>('db:readDrillBoard', records[0].id).then((saved) => {
          expect(saved.nodes.map((n: any) => [n.name, n.col, n.row])).to.deep.eq([['src', 0, 0], ['test-server-1', 1, 0]]);
        });
        // View page shows the saved board.
        cy.contains(exactRe(records[0].stage_label)).click();
        cy.url().should('include', '/drill/view');
        cy.get(SERVER_NODE).should('exist');
      });
    });

    it('L3.2 removes a placed part and saves it', () => {
      cy.task<any[]>('db:populateDrillLayout', 1).then((records) => {
        openEditOf(records[0].stage_label);
        cy.get('button[aria-label="Test Server 1 left"]').click();
        cy.get('[aria-label="2-1"]').click();
        saveAndBackToList();
        openEditOf(records[0].stage_label);
        cy.get(SERVER_NODE).click();
        cy.contains('button', exactRe('Delete')).click();
        cy.get(SERVER_NODE).should('not.exist');
        saveAndBackToList();
        cy.task<any>('db:readDrillBoard', records[0].id).then((saved) => {
          expect(saved.nodes.map((n: any) => n.name)).to.deep.eq(['src']);
        });
      });
    });

    it('L3.3 moves the drill to another stage: the board starts over from that stage', () => {
      cy.task<any>('db:populateDrillLayoutDependencies').then((deps) => {
        cy.task<any[]>('db:populateDrillLayout', 1).then((records) => {
          openEditOf(records[0].stage_label);
          cy.selectAutocomplete('Stage', deps.stage.name);
          saveAndBackToList();
          cy.contains(exactRe(deps.stage.name)).scrollIntoView().should('be.visible');
          cy.task<any>('db:readDrillBoard', records[0].id).then((saved) => {
            expect(saved.layout.stageId).to.eq(deps.stage.id);
            expect(saved.board.id).to.eq(records[0].board_id);
          });
          cy.contains(exactRe(deps.stage.name)).click();
          cy.url().should('include', '/drill/view');
          cy.checkField('Stage', deps.stage.name);
        });
      });
    });
  });
});
