// Hand-written (kept in prj/): the board editor on the pre-placed board pages.
//
// The generated board spec (cypress/e2e/board.cy.ts) covers the list, create, edit, delete and
// required-field tests, and leaves the layout alone: it is shown and edited by the board editor
// (components/board/layout.tsx → components/puzzle/LayoutEditor.tsx), not by a field it could
// fill. This spec drives the editor. Data: prj/cypress/support/drill_fixtures.ts
// (populateBoardLayoutDependencies): a 3 × 2 stage whose board holds the source part locked at
// the top left as "src"; the source may connect to the server.
import { TEST_CREDENTIALS } from '../support/test-credentials';

function exactRe(text: string): RegExp {
  return new RegExp('^' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$');
}

// What the editor shows (messages/en.json PuzzleBoard, BoardSvg aria-labels).
const BOARD = '[role="group"][aria-label="Board"]';
const SOURCE_NODE = '[aria-label="Test Source src"]';
const SERVER_NODE = '[aria-label="Test Server test-server-1"]';

function openEditOf(boardName: string) {
  cy.visit('/en/board');
  cy.contains(exactRe(boardName)).click();
  cy.get('a[aria-label="Edit"]').click();
  cy.url().should('include', '/board/edit');
}

function saveAndBackToList() {
  cy.clickButton('Save');
  cy.url().should('include', '/board');
  cy.url().should('not.include', '/board/');
}

describe('Board pages: the board editor', () => {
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

  it('B4.1 shows the stages that use the board, places and connects a part, and saves the board', () => {
    cy.task<any>('db:populateBoardLayoutDependencies').then((deps) => {
      openEditOf(deps.board.name);
      cy.contains('Stages using this board: Test Stage A Test Stage A title').should('be.visible');
      cy.get(BOARD).should('be.visible');
      cy.get(SOURCE_NODE).should('exist');
      cy.contains('button', exactRe('Test Server')).click();
      cy.get('[aria-label="2-1"]').click();
      cy.get(SERVER_NODE).should('exist');
      cy.get(SOURCE_NODE).click();
      cy.get(SERVER_NODE).click();
      cy.get('[aria-label="src → test-server-1"]').should('exist');
      saveAndBackToList();
      cy.task<any>('db:readBoardLayout', deps.board.id).then((layout) => {
        expect(layout.nodes.map((n: any) => [n.key, n.col, n.row])).to.deep.eq([['src', 0, 0], ['test-server-1', 1, 0]]);
        expect(layout.edges).to.deep.eq([{ from: 'src', to: 'test-server-1' }]);
      });
    });
  });

  it('B4.2 locks and unlocks a part', () => {
    cy.task<any>('db:populateBoardLayoutDependencies').then((deps) => {
      openEditOf(deps.board.name);
      cy.get(SOURCE_NODE).click();
      cy.contains('button', exactRe('Unlock')).click();
      saveAndBackToList();
      cy.task<any>('db:readBoardLayout', deps.board.id).its('nodes.0.locked').should('be.undefined');
      openEditOf(deps.board.name);
      cy.get(SOURCE_NODE).click();
      cy.contains('button', exactRe('Lock')).click();
      saveAndBackToList();
      cy.task<any>('db:readBoardLayout', deps.board.id).its('nodes.0.locked').should('eq', true);
    });
  });

  it('B4.3 shows the board read-only on the view page', () => {
    cy.task<any>('db:populateBoardLayoutDependencies').then((deps) => {
      cy.visit('/en/board');
      cy.contains(exactRe(deps.board.name)).click();
      cy.url().should('include', '/board/view');
      cy.get(BOARD).should('be.visible');
      cy.get(SOURCE_NODE).should('exist');
      cy.contains('button', exactRe('Test Server')).should('not.exist');
      cy.get('[aria-label="2-1"]').should('not.exist');
    });
  });
});
