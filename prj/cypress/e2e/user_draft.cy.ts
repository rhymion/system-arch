// Hand-written (kept in prj/): the user_draft pages.
//
// user_draft has x-generate.test: false (json_schema.yaml): its layout is shown and edited by
// the board (components/user_draft/layout.tsx → components/puzzle/BoardEditor.tsx), not by a
// text field the generated tests could fill. The list / delete / required-field tests follow
// the generated UI spec; create and edit drive the board itself. Data:
// prj/cypress/support/user_draft_fixtures.ts (stages with a 3 × 2 grid, the source part locked
// at the top left as "src", and the server part available once).
import { TEST_API_KEY, TEST_CREDENTIALS } from '../support/test-credentials';
import { assertDataGridEmpty, getDataGridTotalRowCount } from '../support/datagrid-helpers';

// cy.contains() matches substrings; anchor the names looked up in the list.
function exactRe(text: string): RegExp {
  return new RegExp('^' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$');
}

// What the board shows (messages/en.json PuzzleBoard, BoardSvg aria-labels).
const BOARD = '[role="group"][aria-label="Board"]';
const SOURCE_NODE = '[aria-label="Test Source src"]';
const SERVER_NODE = '[aria-label="Test Server test-server-1"]';
const NO_STAGE = 'Choose a stage and save to edit the board.';

function openEditOf(stageCode: string) {
  cy.visit('/en/user_draft');
  cy.get('.MuiDataGrid-virtualScroller').scrollTo('bottom', { ensureScrollable: false });
  cy.contains(exactRe(stageCode)).click();
  cy.get('a[aria-label="Edit"]').click();
  cy.url().should('include', '/user_draft/edit');
}

function saveAndBackToList() {
  cy.clickButton('Save');
  cy.url().should('include', '/user_draft');
  cy.url().should('not.include', '/user_draft/');
}

/** The id of the only draft, through the API (the UI tests create one at a time). */
function onlyDraftId() {
  return cy.request({ url: '/api/user_draft', headers: { 'X-API-Key': TEST_API_KEY } }).then((res) => {
    expect(res.body.total).to.eq(1);
    return res.body.rows[0].id as string;
  });
}

describe('Testing User Draft pages and their behavior', () => {
  beforeEach(() => {
    cy.task('db:reset');
    cy.task('db:seed');
    cy.task('db:grantAllPermissions');
    // Not covered by db:grantAllPermissions: see prj/cypress/support/user_draft_fixtures.ts.
    cy.task('db:grantUserDraftPermission');
    Cypress.session.clearAllSavedSessions();
    cy.clearCookies();
    cy.clearLocalStorage();
    cy.visit('/en/');
    cy.window().then((win) => { win.sessionStorage.clear(); });
    cy.login(TEST_CREDENTIALS.email, TEST_CREDENTIALS.password);
  });

  describe('Display list', () => {
    it('1.1 shows empty state with no items', () => {
      cy.visit('/en/user_draft');
      assertDataGridEmpty();
    });

    it('1.2 shows list with one item', () => {
      cy.task('db:populateUserDraft', 1);
      cy.visit('/en/user_draft');
      cy.get('.MuiDataGrid-virtualScroller').scrollTo('bottom', { ensureScrollable: false });
      cy.contains(exactRe('Draft Stage 1')).scrollIntoView().should('be.visible');
      getDataGridTotalRowCount().should('eq', 1);
    });

    it('1.3 shows list with multiple items', () => {
      cy.task('db:populateUserDraft', 3);
      cy.visit('/en/user_draft');
      cy.get('.MuiDataGrid-virtualScroller').scrollTo('bottom', { ensureScrollable: false });
      cy.contains(exactRe('Draft Stage 1')).scrollIntoView().should('be.visible');
      getDataGridTotalRowCount().should('eq', 3);
    });
  });

  describe('Create', () => {
    it('2.1 creates with a stage only: the board starts from the stage\'s pre-placed parts', () => {
      cy.task<any>('db:populateUserDraftDependencies').then((deps) => {
        cy.visit('/en/user_draft');
        cy.clickButton('Create New User Draft');
        cy.url().should('include', '/user_draft/new');
        // Before a stage is saved the board asks for one; the layout's text ("{}") is not shown.
        cy.contains(NO_STAGE).should('be.visible');
        cy.get('input, textarea')
          .filter((_, el) => (el as HTMLInputElement).value === '{}')
          .should('have.length', 0);
        cy.selectAutocomplete('Stage', deps.stage.name);
        saveAndBackToList();
        cy.contains('.MuiDataGrid-cell', exactRe(deps.stage.name)).scrollIntoView().should('be.visible');
        onlyDraftId().then((id) => {
          cy.task<any>('db:readUserDraftBoard', id).then((saved) => {
            expect(saved.layout.stageId).to.eq(deps.stage.id);
            expect(saved.nodes.map((n: any) => n.name)).to.deep.eq(['src']);
          });
        });
        // View page: the stage and its board, read-only.
        cy.contains('.MuiDataGrid-cell', exactRe(deps.stage.name)).find('a').first().click();
        cy.url().should('include', '/user_draft/view');
        cy.checkField('Stage', deps.stage.name);
        cy.get(BOARD).should('be.visible');
        cy.get(SOURCE_NODE).should('exist');
        cy.get('[aria-label^="Test Server "]').should('not.exist'); // no palette on the view page
      });
    });
  });

  describe('Edit', () => {
    it('3.1 places a part on the board and saves it', () => {
      cy.task<any[]>('db:populateUserDraft', 1).then((records) => {
        openEditOf('Draft Stage 1');
        cy.get(BOARD).should('be.visible');
        cy.get('button[aria-label="Test Server 1 left"]').click();
        cy.get('[aria-label="2-1"]').click();
        cy.get(SERVER_NODE).should('exist');
        cy.get('button[aria-label="Test Server 0 left"]').should('be.disabled');
        saveAndBackToList();
        cy.task<any>('db:readUserDraftBoard', records[0].id).then((saved) => {
          expect(saved.nodes.map((n: any) => [n.name, n.col, n.row])).to.deep.eq([['src', 0, 0], ['test-server-1', 1, 0]]);
        });
        // View page shows the saved board.
        cy.contains(exactRe('Draft Stage 1')).click();
        cy.url().should('include', '/user_draft/view');
        cy.get(SERVER_NODE).should('exist');
      });
    });

    it('3.2 removes a placed part and saves it', () => {
      cy.task<any[]>('db:populateUserDraft', 1).then((records) => {
        openEditOf('Draft Stage 1');
        cy.get('button[aria-label="Test Server 1 left"]').click();
        cy.get('[aria-label="2-1"]').click();
        saveAndBackToList();
        openEditOf('Draft Stage 1');
        cy.get(SERVER_NODE).click();
        cy.contains('button', exactRe('Delete')).click();
        cy.get(SERVER_NODE).should('not.exist');
        saveAndBackToList();
        cy.task<any>('db:readUserDraftBoard', records[0].id).then((saved) => {
          expect(saved.nodes.map((n: any) => n.name)).to.deep.eq(['src']);
        });
      });
    });

    it('3.3 moves the draft to another stage: the board starts over from that stage', () => {
      cy.task<any>('db:populateUserDraftDependencies').then((deps) => {
        cy.task<any[]>('db:populateUserDraft', 1).then((records) => {
          openEditOf('Draft Stage 1');
          cy.selectAutocomplete('Stage', deps.stage.name);
          saveAndBackToList();
          cy.contains(exactRe(deps.stage.name)).scrollIntoView().should('be.visible');
          cy.task<any>('db:readUserDraftBoard', records[0].id).then((saved) => {
            expect(saved.layout.stageId).to.eq(deps.stage.id);
            expect(saved.board.id).to.eq(records[0].board_id);
          });
          cy.contains(exactRe(deps.stage.name)).click();
          cy.url().should('include', '/user_draft/view');
          cy.checkField('Stage', deps.stage.name);
        });
      });
    });
  });

  describe('Delete', () => {
    it('4.1 deletes a single item from list view', () => {
      cy.task('db:populateUserDraft', 2);
      cy.visit('/en/user_draft');
      cy.contains(exactRe('Draft Stage 1')).should('be.visible');
      cy.selectDataGridRows([0]);
      cy.get('div').find('button[aria-label="Delete Selected"]').first().click();
      cy.get('div[role="dialog"]').find('button').contains('Delete').first().click();
      cy.contains(exactRe('Draft Stage 1')).should('not.exist');
      getDataGridTotalRowCount().should('eq', 1);
    });

    it('4.2 deletes multiple items from list view', () => {
      cy.task('db:populateUserDraft', 3);
      cy.visit('/en/user_draft');
      cy.contains(exactRe('Draft Stage 1')).should('be.visible');
      cy.selectDataGridRows([0, 1]);
      cy.get('div').find('button[aria-label="Delete Selected"]').first().click();
      cy.get('div[role="dialog"]').find('button').contains('Delete').first().click();
      cy.contains(exactRe('Draft Stage 1')).should('not.exist');
      getDataGridTotalRowCount().should('eq', 1);
    });

    it('4.3 deletes an item from edit page', () => {
      cy.task('db:populateUserDraft', 1);
      openEditOf('Draft Stage 1');
      cy.clickButton('Delete User Draft');
      cy.get('div[role="dialog"]').find('button').contains('Delete').first().click();
      cy.url().should('not.include', '/edit');
      cy.url().should('include', '/user_draft');
      cy.url().should('not.include', '/user_draft/');
      cy.contains(exactRe('Draft Stage 1')).should('not.exist');
    });
  });

  describe('Fail create', () => {
    it('5.1 fails when required parent field is missing', () => {
      cy.task('db:populateUserDraftDependencies');
      cy.visit('/en/user_draft/new');
      cy.get('button[aria-label="Save"]').should('be.visible');
      cy.clickButton('Save');
      cy.url().should('include', '/user_draft/new');
    });
  });

  describe('Fail edit', () => {
    it('6.1 fails when required parent field is cleared', () => {
      cy.task('db:populateUserDraft', 1);
      openEditOf('Draft Stage 1');
      cy.clearAutocomplete('Stage');
      cy.clickButton('Save');
      cy.url().should('include', '/user_draft/edit');
    });
  });
});
