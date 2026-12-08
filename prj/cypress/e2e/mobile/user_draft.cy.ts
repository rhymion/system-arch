// Hand-written (kept in prj/): user_draft at a phone-sized viewport. user_draft has
// x-generate.test: false (its layout is a board the generated tests cannot drive); this follows
// the generated mobile spec, with the data from prj/cypress/support/user_draft_fixtures.ts.
//
// Mobile-viewport spec (User Draft). The list page renders a different
// component below 768px: ResponsiveListClient swaps in CardListClient (cards
// with per-row Checkboxes and CardActions) instead of the desktop DataGrid.
// The selectors and interactions below target that mobile DOM directly —
// `assertDataGridEmpty` / `getDataGridRowCount` / `selectDataGridRows` don't
// apply here because there is no DataGrid in the tree at this viewport.
//
// Forms (`/new`, `/edit`) keep the same FormUpsert at every viewport, so this
// spec exercises the form via the desktop fill helpers — what's different at
// mobile is the *list* view and how the user gets in and out of it.
import { TEST_CREDENTIALS } from '../../support/test-credentials';

const MOBILE = { width: 375, height: 667 }; // iPhone SE

// A card's primary/title text isn't always unique across seed + populated
// rows (e.g. permission's 'Name' is a resource type shared by many rows) --
// cy.contains() is substring-based on top of that, so an unscoped
// 'Draft Stage 1' can tap the wrong card (mirrors the desktop spec's
// identical exactRe()).
function exactRe(text: string): RegExp {
  return new RegExp('^' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$');
}

describe('Testing User Draft pages and their behavior [mobile]', () => {
  beforeEach(() => {
    cy.viewport(MOBILE.width, MOBILE.height);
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

  describe('Card list', () => {
    it('1.1 shows the empty state when there are no items', () => {
      cy.visit('/en/user_draft');
      cy.contains('No items found.').should('be.visible');
      // Sanity: no cards when the list is empty.
      cy.get('[data-testid="mobile-card-list"] .MuiCard-root').should('not.exist');
    });

    it('1.2 renders one card per item with the primary value as title', () => {
      cy.task('db:populateUserDraft', 1);
      cy.visit('/en/user_draft');
      cy.contains(exactRe('Draft Stage 1')).should('be.visible');
      cy.get('[data-testid="mobile-card-list"] .MuiCard-root').should('have.length', 1);
    });

    it('1.3 renders multiple cards', () => {
      cy.task('db:populateUserDraft', 3);
      cy.visit('/en/user_draft');
      cy.get('[data-testid="mobile-card-list"] .MuiCard-root').should('have.length', 3);
    });

    it('1.4 opens the view page when the card title is tapped', () => {
      cy.task('db:populateUserDraft', 1);
      cy.visit('/en/user_draft');
      cy.contains(exactRe('Draft Stage 1')).click();
      cy.url().should('include', '/user_draft/view');
    });
  });

  describe('Create from card list', () => {
    it('2.1 navigates to the new page via the toolbar add button', () => {
      cy.visit('/en/user_draft');
      // The list page's server content sits behind a Suspense boundary
      // (TableSkeleton fallback) *above* ResponsiveListClient, and
      // ResponsiveListClient's own `useMediaQuery` returns false during its
      // first client render (SSR-safe default, no window yet) before a
      // post-hydration effect swaps it to CardListClient at mobile widths.
      // That is two independent async gaps the toolbar Add button click has
      // to clear, not one: (1) TableSkeleton → real content, (2) desktop
      // DataGrid → CardListClient.
      //
      // A `not.exist` wait on any desktop-only marker (checkbox count /
      // "No items found" text / `.MuiDataGrid-root`) is satisfied just as
      // trivially by TableSkeleton — nothing has rendered yet either — as by
      // an actual mobile swap, so it is not a real hydration wait at all; it
      // just narrows *which* premature state slips through. Both were tried
      // and both let a click land on a button mid-transition whose handler
      // either wasn't wired up yet or got unmounted before navigating,
      // producing `cy.click() ... contained 2 elements` (cmd_653, original
      // markers) or a silent `cy.url()` no-op (cmd_653, `.MuiDataGrid-root`
      // marker) depending on which transition the click raced.
      //
      // The only marker that can't be satisfied by a state earlier than the
      // one we actually want is a positive one owned by the target itself:
      // CardListClient's own root carries `data-testid="mobile-card-list"`
      // unconditionally, so waiting for it to *exist* (not for something
      // else to be gone) proves CardListClient has actually mounted, and
      // scoping the click inside it rules out ever landing on the desktop
      // toolbar's identically-labelled button even if both were somehow
      // transiently present.
      cy.get('[data-testid="mobile-card-list"]').should('exist');
      // CardListClient renders the toolbar add as an IconButton with the same
      // aria-label as the desktop variant ("Create New User Draft") —
      // scope the selector to the mobile container so it can only match
      // CardListClient's own button.
      cy.get('[data-testid="mobile-card-list"] button[aria-label="Create New User Draft"]').click();
      cy.url().should('include', '/user_draft/new');
    });
  });

  describe('Edit from card', () => {
    it('3.1 navigates to the edit page via the card action button', () => {
      cy.task('db:populateUserDraft', 1);
      cy.visit('/en/user_draft');
      // CardActions renders an Edit IconButton per card with aria-label="Edit".
      cy.get('[aria-label="Edit"]').first().click();
      cy.url().should('include', '/user_draft/edit');
    });
  });

  describe('Delete from card list', () => {
    it('4.1 deletes a single item via the card checkbox + toolbar', () => {
      cy.task('db:populateUserDraft', 2);
      cy.visit('/en/user_draft');
      // Select the first card via its Checkbox (aria-label="Select <title>").
      cy.get('input[type="checkbox"][aria-label^="Select "]').first().check();
      // Toolbar delete only enables once at least one card is selected.
      cy.get('button[aria-label="Delete Selected"]').should('not.be.disabled').click();
      // Confirmation Dialog — the Delete button carries aria-label="Delete".
      cy.get('div[role="dialog"]').find('button[aria-label="Delete"]').click();
      // 2 populated − 1 deleted = 1 remaining.
      cy.get('input[type="checkbox"][aria-label^="Select "]').should('have.length', 1);
    });

    it('4.2 deletes multiple items in one toolbar action', () => {
      cy.task('db:populateUserDraft', 3);
      cy.visit('/en/user_draft');
      cy.get('input[type="checkbox"][aria-label^="Select "]').eq(0).check();
      cy.get('input[type="checkbox"][aria-label^="Select "]').eq(1).check();
      cy.get('button[aria-label="Delete Selected"]').click();
      cy.get('div[role="dialog"]').find('button[aria-label="Delete"]').click();
      // 3 populated − 2 deleted = 1 remaining.
      cy.get('input[type="checkbox"][aria-label^="Select "]').should('have.length', 1);
    });

    it('4.3 toolbar delete button is disabled when no card is selected', () => {
      cy.task('db:populateUserDraft', 1);
      cy.visit('/en/user_draft');
      cy.get('button[aria-label="Delete Selected"]').should('be.disabled');
    });
  });
});
